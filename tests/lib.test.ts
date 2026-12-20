import { describe, expect, test } from 'claude-code/testing'

import * as B from '../hooks/lib/buffer'
import { NOTE_MAX, parseReply, prompt, quotesTooMuch } from '../hooks/lib/check'
import * as C from '../hooks/lib/coach'
import { GATE, judge, startGate } from '../hooks/lib/gate'
import { draftName, isUnder, realPathOf, resolvePath } from '../hooks/lib/paths'
import type { Look } from '../hooks/lib/paths'
import { findQuote, joinSections, sentences, splitSections } from '../hooks/lib/text'

describe('gate', () => {
  test('a key at typing speed passes', async () => {
    let state = startGate()
    for (let i = 0; i < 10; i++) {
      const verdict = judge(GATE, state, 'a', i * 100)
      expect(verdict.isAccepted).toBe(true)
      state = verdict.state
    }
  })

  test('a key event with more than one character is refused', async () => {
    const verdict = judge(GATE, startGate(), 'pasted words', 0)
    expect(verdict.isAccepted).toBe(false)
    if (!verdict.isAccepted) expect(verdict.reason).toBe('multi')
  })

  test('a named key such as return is one key', async () => {
    expect(judge(GATE, startGate(), 'return', 0).isAccepted).toBe(true)
  })

  test('a burst faster than typing is refused and takes back the keys before it', async () => {
    let state = startGate()
    const verdicts = []
    for (let i = 0; i < 4; i++) {
      const verdict = judge(GATE, state, 'x', i * 2)
      verdicts.push(verdict)
      state = verdict.state
    }
    expect(verdicts.slice(0, 3).every(one => one.isAccepted)).toBe(true)
    const fourth = verdicts[3]
    expect(fourth?.isAccepted).toBe(false)
    if (fourth !== undefined && !fourth.isAccepted) expect(fourth.undo).toBe(3)
  })

  test('the gate opens again after the lock', async () => {
    let state = startGate()
    for (let i = 0; i < 3; i++) state = judge(GATE, state, 'x', i).state
    expect(judge(GATE, state, 'y', 500).isAccepted).toBe(true)
  })
})

describe('buffer', () => {
  test('typed text is kept with its provenance', async () => {
    let b = B.createBuffer('')
    for (const ch of 'Hi there') b = B.insert(b, ch, 't')
    expect(b.text).toBe('Hi there')
    expect(B.spans(b)).toEqual([{ from: 0, to: 8, kind: 'typed' }])
  })

  test('undo takes back one word and redo puts it back', async () => {
    let b = B.createBuffer('')
    for (const ch of 'one two') b = B.insert(b, ch, 't')
    b = B.undo(b)
    expect(b.text).toBe('one ')
    b = B.redo(b)
    expect(b.text).toBe('one two')
  })

  test('a fix is recorded as corrected', async () => {
    let b = B.createBuffer('the cat sat', 'ttttttttttt')
    b = B.replaceRange(b, 4, 7, 'dog', 'c')
    expect(b.text).toBe('the dog sat')
    expect(B.spans(b).map(one => one.kind)).toEqual(['typed', 'corrected', 'typed'])
  })

  test('takeBack removes the last keys with no undo step', async () => {
    let b = B.createBuffer('')
    for (const ch of 'abc') b = B.insert(b, ch, 't')
    const steps = b.undo.length
    b = B.takeBack(b, 2)
    expect(b.text).toBe('a')
    expect(b.undo.length).toBeLessThanOrEqual(steps)
  })
})

describe('coach', () => {
  const text = 'One is here. Two is here. Three is here.'

  test('the coach caret stays at the sentence start while keys come', async () => {
    let coach = C.startCoach(text, 0, C.TIMING)
    for (let now = 0; now < 1000; now += 100) {
      coach = C.onKey(coach, text, text.length, now)
      coach = C.tick(coach, text, now + 50, C.TIMING, false)
      expect(coach.mode).toBe('trail')
      expect(coach.at).toBe(text.indexOf('Three'))
    }
  })

  test('after a pause the coach reads one sentence at a time to the note', async () => {
    let coach = C.startCoach(text, 0, C.TIMING)
    const note = { id: 'n1', from: text.indexOf('Three'), to: text.length - 1, text: 'Say why.' }
    coach = C.takeNote(coach, note, text, 0)
    const stops: number[] = []
    for (let now = 0; now <= 1000; now += 10) {
      const before = coach.at
      coach = C.tick(coach, text, now, C.TIMING, false)
      if (coach.at !== before) stops.push(coach.at)
    }
    expect(stops).toEqual([text.indexOf('Two'), text.indexOf('Three')])
    expect(coach.mode).toBe('stop')
  })

  test('with reduced motion the coach goes to the note at once', async () => {
    let coach = C.startCoach(text, 0, C.TIMING)
    const note = { id: 'n1', from: text.indexOf('Three'), to: text.length - 1, text: 'Say why.' }
    coach = C.takeNote(coach, note, text, 0)
    coach = C.tick(coach, text, 10, C.TIMING, true)
    expect(coach.at).toBe(text.indexOf('Three'))
    expect(coach.mode).toBe('stop')
  })

  test('a note is dropped when the text of its quote changes, and is not taken again', async () => {
    const draft = 'The settings may still chang'
    const from = draft.indexOf('may')
    const note = { id: 'n1', from, to: draft.length, text: 'The last word is misspelled.', fix: 'may still change' }
    let coach = C.takeNote(C.startCoach(draft, 0, C.TIMING), note, draft, 0)
    expect(coach.note?.quote).toBe('may still chang')
    const typed = `${draft}e.`
    coach = C.shift(coach, draft.length, draft.length, 2, typed)
    expect(coach.note).toBeNull()
    coach = C.takeNote(coach, note, typed, 0)
    expect(coach.note).toBeNull()
  })

  test('a note moves with its quote when text comes before it', async () => {
    const draft = 'One is here. Two is here.'
    const quote = 'Two is here'
    const note = { id: 'n2', from: draft.indexOf(quote), to: draft.indexOf(quote) + quote.length, text: 'Say why.' }
    let coach = C.takeNote(C.startCoach(draft, 0, C.TIMING), note, draft, 0)
    const typed = `Zero. ${draft}`
    coach = C.shift(coach, 0, 0, 6, typed)
    expect(coach.note).toMatchObject({ from: typed.indexOf(quote), to: typed.indexOf(quote) + quote.length })
  })
})

describe('text', () => {
  test('sentences split at end marks', async () => {
    expect(sentences('One. Two? Three!').length).toBe(3)
  })

  test('H2 headings split a file into sections and join back', async () => {
    const markdown = '# Title\n\nIntro.\n\n## Install\n\nRun it.\n\n```\n## not a heading\n```\n\n## Use\n\nType.\n'
    const sections = splitSections(markdown)
    expect(sections.map(one => one.heading)).toEqual(['', 'Install', 'Use'])
    expect(joinSections(sections)).toBe(markdown)
  })

  test('a quote is found only where it starts and ends at a word edge', async () => {
    expect(findQuote('may still change.', 'may still chang', 0)).toBe(-1)
    expect(findQuote('it may still chang', 'may still chang', 0)).toBe(3)
    expect(findQuote('one two. one two.', 'one two', 12)).toBe(9)
  })

  test('a file with no H2 is one section', async () => {
    expect(splitSections('Just text.\n')).toEqual([{ heading: '', body: 'Just text.' }])
  })
})

describe('paths', () => {
  test('a relative path resolves against the working folder', async () => {
    expect(resolvePath('/work/repo', 'docs/../README.md', '/home/r')).toBe('/work/repo/README.md')
    expect(resolvePath('/work', '~/notes.md', '/home/r')).toBe('/home/r/notes.md')
  })

  test('a path that leaves the folder is not under it', async () => {
    expect(isUnder(resolvePath('/work/repo', '../other/x.md', '/h'), '/work/repo')).toBe(false)
    expect(isUnder('/work/repo-two/x.md', '/work/repo')).toBe(false)
    expect(isUnder('/work/repo/x.md', '/work/repo')).toBe(true)
  })

  test('a draft name has only letters, digits and hyphens', async () => {
    expect(draftName('/work/repo/README.md')).toMatch(/^work-repo-README-md-[0-9a-f]{8}$/)
  })

  test('two paths with the same letters give different draft names', async () => {
    expect(draftName('/a/b-c.md')).not.toBe(draftName('/a-b/c.md'))
    expect(draftName('/a/b-c.md')).toBe(draftName('/a/b-c.md'))
  })

  // A file system with `/work`, a link `/work/out` to `/etc`, and a path
  // `/work/held` that exists but that a hook will not resolve.
  const look: Look = {
    stat: async path => {
      if (path === '/' || path === '/work' || path === '/etc') return { realPath: path }
      if (path === '/work/out') return { realPath: '/etc' }
      if (path === '/work/held') return {}
      throw new Error(`stat ${path} failed: ENOENT`)
    },
    exists: async path => ['/', '/work', '/etc', '/work/out', '/work/held'].includes(path),
  }

  test('a real path follows each link', async () => {
    expect(await realPathOf(look, '/work')).toBe('/work')
    expect(await realPathOf(look, '/work/out')).toBe('/etc')
  })

  test('a path that does not exist lands under the nearest folder that does', async () => {
    expect(await realPathOf(look, '/work/docs/new.md')).toBe('/work/docs/new.md')
    expect(await realPathOf(look, '/work/out/new.md')).toBe('/etc/new.md')
  })

  test('a path that exists but does not resolve has no real path', async () => {
    expect(await realPathOf(look, '/work/held')).toBeUndefined()
    expect(await realPathOf(look, '/work/held/x.md')).toBeUndefined()
  })
})

describe('the coach check', () => {
  const body = 'Run the install script. Then the pane opens beside the chat window when you type.'
  const reply = (value: unknown) => `Here is the result:\n${JSON.stringify(value)}`

  test('a reply gives a note on the quoted words and a question', async () => {
    const result = parseReply(
      reply({ note: { quote: 'the install script', text: 'Name the script.' }, question: 'What does the reader do next?' }),
      body,
    )
    expect(result?.question).toBe('What does the reader do next?')
    expect(result?.note).toMatchObject({ from: body.indexOf('the install'), text: 'Name the script.' })
    expect(result?.note?.to).toBe(body.indexOf('the install') + 'the install script'.length)
  })

  test('a reply that is not JSON gives nothing', async () => {
    expect(parseReply('I think the section is fine.', body)).toBeUndefined()
    expect(parseReply('{ not json }', body)).toBeUndefined()
  })

  test('a quote that is not in the text or has more than six words is dropped', async () => {
    const absent = parseReply(reply({ note: { quote: 'no such words', text: 'x' }, question: null }), body)
    expect(absent?.note).toBeNull()
    const long = parseReply(
      reply({ note: { quote: 'Then the pane opens beside the chat', text: 'Too long.' }, question: null }),
      body,
    )
    expect(long?.note).toBeNull()
  })

  test('a note or a question that copies seven words of the text is dropped', async () => {
    const copied = 'the pane opens beside the chat window'
    expect(quotesTooMuch(`Write "${copied}" here.`, body)).toBe(true)
    expect(quotesTooMuch('Say where the pane opens.', body)).toBe(false)
    const result = parseReply(
      reply({ note: { quote: 'Then', text: `Use: ${copied}.` }, question: `Is it ${copied}?` }),
      body,
    )
    expect(result).toMatchObject({ note: null, question: null, isDone: false })
  })

  test('a note on a word that the text stops in is dropped', async () => {
    const draft = 'The settings may still chang'
    const typing = parseReply(reply({ note: { quote: 'may still chang', text: 'The last word is misspelled.' } }), draft)
    expect(typing?.note).toBeNull()
    const done = parseReply(reply({ note: { quote: 'may still', text: 'Say when.' } }), draft)
    expect(done?.note).toMatchObject({ quote: 'may still', from: draft.indexOf('may') })
  })

  test('a null question tells that the section is done', async () => {
    expect(parseReply(reply({ question: null }), body)).toMatchObject({ question: null, isDone: true })
    expect(parseReply(reply({ question: 'Who reads it?' }), body)).toMatchObject({ isDone: false })
  })

  test('an answer of false keeps the current question', async () => {
    expect(parseReply(reply({ answered: false }), body)).toMatchObject({ isAnswered: false, question: null })
    expect(parseReply(reply({ answered: true, question: 'Who reads it?' }), body)).toMatchObject({
      isAnswered: true,
      question: 'Who reads it?',
    })
  })

  test('a note longer than 160 characters is dropped', async () => {
    const result = parseReply(reply({ note: { quote: 'Then', text: 'x'.repeat(NOTE_MAX + 1) } }), body)
    expect(result?.note).toBeNull()
  })

  test('a fix is kept only when it is about as short as the quote', async () => {
    const short = parseReply(reply({ note: { quote: 'when you type', text: 'Be exact.', fix: 'as you type' } }), body)
    expect(short?.note?.fix).toBe('as you type')
    const long = parseReply(
      reply({ note: { quote: 'when you type', text: 'Be exact.', fix: 'as soon as you type a key in it' } }),
      body,
    )
    expect(long?.note).not.toBeNull()
    expect(long?.note?.fix).toBeUndefined()
  })

  test('the prompt holds the section and the notes already given', async () => {
    const text = prompt({
      path: 'README.md',
      heading: 'Use',
      headings: ['', 'Use'],
      facts: '',
      body,
      notes: ['Name the script.'],
      questions: [],
    })
    expect(text).toContain('Section: Use')
    expect(text).toContain('- Name the script.')
    expect(text).toContain(body)
  })
})
