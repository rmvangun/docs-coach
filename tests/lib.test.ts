import { describe, expect, test } from 'claude-code/testing'

import { codeBlock, diagramLabels, insertionFor, isDrawnFrom, isQuoted, mermaidBlock, missingParts, parseBrief } from '../lib/brief'
import { coverPrompt, parseReview, reworkPrompt } from '../lib/coach'
import { applyCoverage, initStatuses, isComplete, label, markHeadings, missingSections, parseCoverReply, setSkipped } from '../lib/coverage'
import { Tracker, isBreakChange } from '../lib/tracker'
import { startDraft } from '../lib/draft'
import { firstFree, headingSlug, headingsOf, isLinkMarkupOnly, isLinkable, knownLinks, linkEdits, linkedNames, pickLinks, placeLinks, readLinks, LINK_SHOWN_MAX } from '../lib/links'
import { leadInFor } from '../lib/leadin'
import { NoteGate, addNote, dismissNote, makeNote, noteProblem, rephraseProblem, stepNotes } from '../lib/notes'
import { draftName, isUnder, realPathOf, resolvePath } from '../lib/paths'
import { nextQuestion } from '../lib/questions'
import { classifyEdit, type Offered } from '../lib/rules'
import { offerFor, offerText } from '../lib/scaffold'
import {
  ReworkCache,
  applyReworkReplies,
  buildRework,
  chunksOf,
  isReworkShape,
  isRework,
  mapReworkLines,
  matchTopics,
  mergeReworkReplies,
  parseReworkReply,
  sectionsOf,
  statusesFromRework,
} from '../lib/rework'
import { readTemplate } from '../lib/template'
import { longestSharedRun, paragraphAt, proseOf, scaffoldLineMap, sentenceAround, SCAFFOLD_MARK, withoutScaffolds } from '../lib/text'

const BRIEF = {
  topics: [
    {
      title: 'Install',
      source: 'README.md',
      level: 'required',
      facts: ['The plugin installs with one command.'],
      heading: '## Install',
      code: { lang: 'sh', text: 'npm install' },
    },
    { title: 'Keys', source: 'src/keys.ts', level: 'suggested' },
    { title: 'Limits', source: 'src/limits.ts', level: 'required' },
  ],
}

const parsed = () => {
  const result = parseBrief(BRIEF)
  if (!result.isValid) throw new Error(result.reason)
  return result.brief
}

describe('brief', () => {
  test('gives each topic an id from its title', async () => {
    expect(parsed().topics.map(one => one.id)).toEqual(['install', 'keys', 'limits'])
  })

  test('keeps the answers of the person about the reader', async () => {
    const result = parseBrief({ ...BRIEF, reader: ' A new operator. ', goal: 'They install the plugin.', scope: 'No release steps.' })
    expect(result.isValid && result.brief).toMatchObject({
      reader: 'A new operator.',
      goal: 'They install the plugin.',
      scope: 'No release steps.',
    })
    expect(parsed().reader).toBe(undefined)
  })

  test('takes a topic with facts of the person and no source', async () => {
    const topic = { title: 'Why we built it', level: 'required', facts: ['The old tool lost drafts.'] }
    const result = parseBrief({ topics: [topic], kind: 'blog post', voice: 'First person, informal.' })
    if (!result.isValid) throw new Error(result.reason)
    expect(result.brief.topics[0]?.source).toBe(undefined)
    const cover = coverPrompt(result.brief, 'text')
    expect(cover.startsWith('Kind of text: blog post\nVoice: First person, informal.\n\nTopics:')).toBe(true)
    expect(cover.includes('source: the person')).toBe(true)
    expect(parseBrief({ topics: [{ ...topic, code: { lang: 'sh', text: 'ls' } }] }).isValid).toBe(false)
    expect(parseBrief({ topics: [{ ...topic, mermaid: 'flowchart TD' }] }).isValid).toBe(false)
  })

  test('refuses an answer that is empty, long, or more than one line', async () => {
    const one = (reader: unknown) => parseBrief({ ...BRIEF, reader }).isValid
    expect(one('')).toBe(false)
    expect(one('a'.repeat(201))).toBe(false)
    expect(one('one\ntwo')).toBe(false)
    expect(one(3)).toBe(false)
  })

  test('puts the reader in the prompts of the coach only when the brief has one', async () => {
    const result = parseBrief({ ...BRIEF, reader: 'A new operator.', scope: 'No release steps.' })
    if (!result.isValid) throw new Error(result.reason)
    const cover = coverPrompt(result.brief, 'text')
    expect(cover.startsWith('Reader: A new operator.\nOut of scope: No release steps.\n\nTopics:')).toBe(true)
    expect(reworkPrompt(result.brief, ['install'], 'text').includes('Reader: A new operator.')).toBe(true)
    expect(coverPrompt(parsed(), 'text').startsWith('Topics:')).toBe(true)
  })

  test('refuses a brief with no topics', async () => {
    expect(parseBrief({ topics: [] }).isValid).toBe(false)
    expect(parseBrief(null).isValid).toBe(false)
  })

  test('refuses a heading that is not one line of level 1 to 4', async () => {
    const one = (heading: string) => parseBrief({ topics: [{ ...BRIEF.topics[1], heading }] }).isValid
    expect(one('## Keys')).toBe(true)
    expect(one('##### Keys')).toBe(false)
    expect(one('## Keys\n\nMore text')).toBe(false)
    expect(one('Keys')).toBe(false)
  })

  test('refuses a code block with a fence in it, or too many lines', async () => {
    const one = (text: string) => parseBrief({ topics: [{ ...BRIEF.topics[1], code: { lang: '', text } }] }).isValid
    expect(one('a\n```\nb')).toBe(false)
    expect(one('x\n'.repeat(60))).toBe(false)
    expect(one('ok')).toBe(true)
  })

  test('refuses a repeated id', async () => {
    const topic = BRIEF.topics[1]
    expect(parseBrief({ topics: [topic, topic] }).isValid).toBe(false)
  })

  test('checks that code is a verbatim part of its source', async () => {
    expect(isQuoted('npm install', 'Run:\nnpm install\nthen go')).toBe(true)
    expect(isQuoted('npm  install', 'Run:\nnpm install\nthen go')).toBe(false)
  })

  test('offers the parts that the draft lacks, with blank lines around them', async () => {
    const topic = parsed().topics[0]!
    expect(missingParts(topic, '')).toEqual({ heading: '## Install', code: codeBlock(topic.code!) })
    expect(missingParts(topic, '## Install\n\ntext')).toEqual({ code: codeBlock(topic.code!) })
    expect(insertionFor('', { heading: '## A' })).toBe('## A\n')
    expect(insertionFor('Text', { heading: '## A' })).toBe('\n\n## A\n')
    expect(insertionFor('Text\n', { heading: '## A' })).toBe('\n## A\n')
    expect(insertionFor('Text\n\n', { heading: '## A' })).toBe('## A\n')
  })
})

describe('coverage', () => {
  const brief = parsed()
  const doc = 'The plugin installs with one command, which is npm install.\n\nIt has no keys.'

  test('a claim with evidence in the draft is kept', async () => {
    const replies = parseCoverReply(
      JSON.stringify({ topics: [{ id: 'install', state: 'covered', evidence: 'installs with one command', detail: '' }] }),
    )
    const next = applyCoverage(initStatuses(brief), replies, doc)
    expect(next[0]?.state).toBe('covered')
  })

  test('a claim without evidence in the draft is open', async () => {
    const replies = parseCoverReply(
      JSON.stringify({ topics: [{ id: 'install', state: 'covered', evidence: 'something the person never wrote', detail: '' }] }),
    )
    expect(applyCoverage(initStatuses(brief), replies, doc)[0]?.state).toBe('open')
  })

  test('evidence in a heading does not count, and a typed block does', async () => {
    const text = '## Install\n\n```sh\nnpm install\n```\n'
    const one = (evidence: string) =>
      applyCoverage(initStatuses(brief), [{ id: 'install', state: 'covered', evidence, detail: '' }], text)[0]?.state
    expect(one('## Install')).toBe('open')
    expect(one('npm install')).toBe('covered')
  })

  test('check needs evidence and a detail', async () => {
    const reply = (detail: string) => [{ id: 'install', state: 'check' as const, evidence: 'installs with one command', detail }]
    expect(applyCoverage(initStatuses(brief), reply('The plugin has two commands.'), doc)[0]).toMatchObject({
      state: 'check',
      detail: 'The plugin has two commands.',
    })
    expect(applyCoverage(initStatuses(brief), reply(''), doc)[0]?.state).toBe('partly')
  })

  test('partly keeps the detail that says what is missing', async () => {
    const reply = (state: 'partly' | 'covered', detail: string) => [
      { id: 'install', state, evidence: 'installs with one command', detail },
    ]
    expect(applyCoverage(initStatuses(brief), reply('partly', 'The README installs with npm ci.'), doc)[0]).toMatchObject({
      state: 'partly',
      detail: 'The README installs with npm ci.',
    })
    expect(applyCoverage(initStatuses(brief), reply('covered', 'ignored'), doc)[0]?.detail).toBe('')
  })

  test('a topic that the reply leaves out keeps its state', async () => {
    const before = initStatuses(brief).map(one => ({ ...one, state: 'partly' as const }))
    expect(applyCoverage(before, [], doc).map(one => one.state)).toEqual(['partly', 'partly', 'partly'])
  })

  test('a reply that is not JSON gives no change', async () => {
    expect(parseCoverReply('sorry')).toEqual([])
    expect(parseCoverReply('{"topics": 3}')).toEqual([])
  })

  test('an inserted heading shows as Heading added, not Covered', async () => {
    const marked = markHeadings(initStatuses(brief), brief, '## Install\n')
    expect(marked[0]?.headingAdded).toBe(true)
    expect(label(marked[0]!)).toBe('Heading added')
    expect(marked[0]?.state).toBe('open')
  })

  test('the draft is complete when each required topic is covered or skipped', async () => {
    let statuses = initStatuses(brief)
    expect(isComplete(statuses, brief)).toBe(false)
    statuses = statuses.map(one => (one.id === 'install' ? { ...one, state: 'covered' as const } : one))
    expect(isComplete(statuses, brief)).toBe(false)
    statuses = setSkipped(statuses, 'limits', true)
    expect(isComplete(statuses, brief)).toBe(true)
    expect(label(statuses[2]!)).toBe('Skipped')
    statuses = setSkipped(statuses, 'limits', false)
    expect(isComplete(statuses, brief)).toBe(false)
  })

  test('a suggested topic does not block completion', async () => {
    const statuses = initStatuses(brief).map(one => (one.id === 'keys' ? one : { ...one, state: 'covered' as const }))
    expect(isComplete(statuses, brief)).toBe(true)
  })
})

describe('draft', () => {
  const brief = parsed()
  const before = 'The plugin installs with one command, which is npm install.'
  const kept = () => {
    const draft = startDraft('/work/README.md', brief, before, undefined)
    draft.text = `${before}\n\nIt has no keys.`
    draft.statuses = draft.statuses.map(one => ({ ...one, state: 'covered', detail: 'Found.' }))
    draft.statuses = setSkipped(draft.statuses, 'limits', true)
    return draft
  }

  test('keeps the draft when the file did not change', async () => {
    const draft = startDraft('/work/README.md', brief, before, kept())
    expect(draft.text).toBe(`${before}\n\nIt has no keys.`)
    expect(draft.statuses.map(one => one.state)).toEqual(['covered', 'covered', 'covered'])
    expect(draft.statuses[2]?.skipped).toBe(true)
  })

  test('starts again from the file when the file changed outside the editor', async () => {
    const draft = startDraft('/work/README.md', brief, '', kept())
    expect(draft.text).toBe('')
    expect(draft.statuses.map(one => [one.state, one.detail, one.skipped])).toEqual([
      ['open', '', false],
      ['open', '', false],
      ['open', '', false],
    ])
  })

  test('keeps the dismissed names, and drops the old tried list so a lost suggestion can return', async () => {
    const old = { ...kept(), dismissed: ['Plex'], tried: ['Plex', 'Home Assistant'] }
    const draft = startDraft('/work/README.md', brief, before, old)
    expect(draft.dismissed).toEqual(['Plex'])
    expect('tried' in draft).toBe(false)
    const legacy = { ...kept(), tried: ['Plex', 'Home Assistant'] } as unknown as ReturnType<typeof kept>
    delete (legacy as { dismissed?: string[] }).dismissed
    expect(startDraft('/work/README.md', brief, before, legacy).dismissed).toEqual([])
  })

  test('web search starts off, and only a kept draft that had it on keeps it on', async () => {
    const asked = { ...brief, web: true }
    expect(startDraft('/work/README.md', asked, before, undefined).web).toBe(false)
    expect(startDraft('/work/README.md', asked, before, { ...kept(), web: true }).web).toBe(true)
    expect(startDraft('/work/README.md', asked, '', { ...kept(), web: true }).web).toBe(false)
  })

  test('starts again from the file when the file is gone', async () => {
    const draft = startDraft('/work/README.md', brief, null, kept())
    expect(draft.text).toBe('')
    expect(draft.statuses.every(one => one.state === 'open')).toBe(true)
  })
})

describe('questions', () => {
  const brief = parsed()

  test('asks the required topics first, one at a time', async () => {
    const statuses = initStatuses(brief)
    expect(nextQuestion(brief, statuses, [])?.topicId).toBe('install')
    const covered = statuses.map(one => (one.id === 'install' ? { ...one, state: 'covered' as const } : one))
    expect(nextQuestion(brief, covered, [])?.topicId).toBe('limits')
  })

  test('keeps a question until it is answered or skipped, whatever the draft does', async () => {
    const statuses = initStatuses(brief)
    expect(nextQuestion(brief, statuses, [])?.topicId).toBe('install')
    // The person types and deletes a sentence: the coverage stays open.
    expect(nextQuestion(brief, statuses, [])?.topicId).toBe('install')
    expect(nextQuestion(brief, statuses, ['install'])?.topicId).toBe('limits')
  })

  test('a question comes back when the answer is deleted', async () => {
    const covered = initStatuses(brief).map(one => (one.id === 'install' ? { ...one, state: 'covered' as const } : one))
    expect(nextQuestion(brief, covered, [])?.topicId).toBe('limits')
    const reopened = covered.map(one => (one.id === 'install' ? { ...one, state: 'open' as const } : one))
    expect(nextQuestion(brief, reopened, [])?.topicId).toBe('install')
  })

  test('a skipped topic has no question and gives none when all are done', async () => {
    let statuses = initStatuses(brief)
    for (const id of ['install', 'keys', 'limits']) statuses = setSkipped(statuses, id, true)
    expect(nextQuestion(brief, statuses, [])).toBeUndefined()
  })
})

describe('notes', () => {
  const doc = 'The editor checks each file before it saves. It is fast.\n\nSecond paragraph here.'

  test('a note is at most 160 characters', async () => {
    const quote = 'checks each file'
    expect(noteProblem({ text: 'x'.repeat(160), quote }, doc)).toBeUndefined()
    expect(noteProblem({ text: 'x'.repeat(161), quote }, doc)).toBeDefined()
  })

  test('a quote is at most six words and is in the paragraph', async () => {
    expect(noteProblem({ text: 'Which file?', quote: 'The editor checks each file before' }, doc)).toBeUndefined()
    expect(noteProblem({ text: 'Which file?', quote: 'The editor checks each file before it' }, doc)).toBeDefined()
    expect(noteProblem({ text: 'Which file?', quote: 'saves everything' }, doc)).toBeDefined()
    expect(noteProblem({ text: 'Which file?', quote: '' }, doc)).toBeDefined()
  })

  test('a note that copies more than six words in a row is refused', async () => {
    const text = 'Does "the editor checks each file before it" mean all of them?'
    expect(longestSharedRun(text, doc)).toBeGreaterThan(6)
    expect(noteProblem({ text, quote: 'checks each file' }, doc)).toBeDefined()
    expect(noteProblem({ text: 'Does "checks each file" mean all of them?', quote: 'checks each file' }, doc)).toBeUndefined()
  })

  test('a note covers the sentence of its quote', async () => {
    const note = makeNote('a', { text: 'Which file?', quote: 'each file' }, doc, 0)
    if (typeof note === 'string') throw new Error(note)
    expect(doc.slice(note.from, note.to)).toBe('The editor checks each file before it saves.')
    expect(doc.slice(note.qFrom, note.qTo)).toBe('each file')
  })

  test('a change inside the sentence drops the note, a change before it moves it', async () => {
    const note = makeNote('a', { text: 'Which file?', quote: 'each file' }, doc, 0)
    if (typeof note === 'string') throw new Error(note)
    expect(stepNotes([note], [{ from: 20, to: 20, length: 1 }])).toEqual([])
    expect(stepNotes([note], [{ from: 3, to: 5, length: 0 }])).toEqual([])
    expect(stepNotes([note], [{ from: note.to, to: note.to, length: 1 }])).toEqual([])
    const second = makeNote('b', { text: 'What is fast?', quote: 'It is fast' }, doc, 0)
    if (typeof second === 'string') throw new Error(second)
    const moved = stepNotes([second], [{ from: 0, to: 0, length: 4 }])
    expect(moved[0]?.from).toBe(second.from + 4)
    const after = stepNotes([note], [{ from: 70, to: 70, length: 4 }])
    expect(after[0]?.from).toBe(note.from)
  })

  test('the board shows at most two notes and drops the oldest', async () => {
    const make = (id: string): ReturnType<typeof makeNote> => makeNote(id, { text: `Q ${id}`, quote: 'each file' }, doc, 0)
    const [a, b, c] = ['a', 'b', 'c'].map(make)
    let board = addNote([], a as never)
    board = addNote(board, b as never)
    board = addNote(board, c as never)
    expect(board.map(one => one.id)).toEqual(['b', 'c'])
    expect(addNote(board, c as never)).toHaveLength(2)
    expect(dismissNote(board, 'b').map(one => one.id)).toEqual(['c'])
  })

  test('the gate gives one request at a time, with a gap and a cap', async () => {
    const gate = new NoteGate({ minGapMs: 1000, windowMs: 10_000, maxPerWindow: 2 })
    expect(gate.canAsk(0)).toBe(true)
    gate.start(0)
    expect(gate.canAsk(5000)).toBe(false)
    gate.finish()
    expect(gate.canAsk(500)).toBe(false)
    expect(gate.canAsk(1500)).toBe(true)
    gate.start(1500)
    gate.finish()
    expect(gate.canAsk(3000)).toBe(false)
    expect(gate.canAsk(11_000)).toBe(true)
  })

  test('reads a review reply, and a bad reply gives nothing', async () => {
    const good = parseReview(
      '{"notes": [{"kind": "long", "text": "This sentence has two ideas.", "quote": "each file"}], "links": [{"text": "Node.js", "url": "https://nodejs.org"}]}',
    )
    expect(good.notes).toHaveLength(1)
    expect(good.notes[0]?.quote).toBe('each file')
    expect(good.notes[0]?.kind).toBe('long')
    expect(good.links).toEqual([{ text: 'Node.js', url: 'https://nodejs.org' }])
    expect(parseReview('no')).toEqual({ notes: [], links: [] })
    expect(parseReview('{"notes": [], "links": [{"text": "a", "url": "javascript:x"}]}')).toEqual({ notes: [], links: [] })
  })

  test('a review reply holds at most two notes', async () => {
    const note = (text: string) => `{"kind": "word", "text": "${text}", "quote": "each file"}`
    expect(parseReview(`{"notes": [${note('a')}, ${note('b')}, ${note('c')}], "links": []}`).notes).toHaveLength(2)
  })
})

describe('rephrase', () => {
  const sentence =
    'The editor sends the draft to the server and the server saves it to a file and then the hooks module reads the file and checks it for gaps.'
  const doc = `Intro line.\n\n${sentence} Next sentence.`
  const short = 'The editor sends the draft to the server, which saves it to a file. The hooks module then reads the file and checks it for gaps.'

  test('a long sentence takes a rephrase', async () => {
    const note = makeNote('n1', { kind: 'long', text: 'This sentence has two ideas.', quote: 'sends the draft to the server', rephrase: short }, doc, doc.indexOf(sentence))
    expect(typeof note).not.toBe('string')
    if (typeof note === 'string') return
    expect(note.rephrase).toBe(short)
    expect(doc.slice(note.from, note.to)).toBe(sentence)
  })

  test('a word-choice note takes no rephrase', async () => {
    const note = makeNote('n1', { kind: 'word', text: 'This word is vague.', quote: 'sends the draft to the server', rephrase: short }, doc, doc.indexOf(sentence))
    expect(typeof note !== 'string' && note.rephrase === undefined).toBe(true)
  })

  test('a rephrase is refused when it is not safe', async () => {
    expect(rephraseProblem(short, sentence)).toBeUndefined()
    expect(rephraseProblem('', sentence)).toBeDefined()
    expect(rephraseProblem(sentence, sentence)).toBeDefined()
    expect(rephraseProblem(`${short}\n\nAnother paragraph.`, sentence)).toBeDefined()
    expect(rephraseProblem(`${short} See [it](https://example.com).`, sentence)).toBeDefined()
    expect(rephraseProblem(short + ' '.repeat(2) + short, sentence)).toBeDefined()
    expect(rephraseProblem('Short one.', 'A short sentence.')).toBeDefined()
  })

  test('the rules allow the offered rephrase and nothing else', async () => {
    const before = doc
    const from = doc.indexOf(sentence)
    const to = from + sentence.length
    const offered: Offered = { kind: 'rephrase', from, to, text: short }
    const info = (insert: string, at = from) => ({ before, event: 'input.rephrase', mark: 'rephrase' as const, edits: [{ from: at, to: at + sentence.length, insert }] })
    expect(classifyEdit(info(short), offered).isAllowed).toBe(true)
    expect(classifyEdit(info(`${short} Extra words.`), offered).isAllowed).toBe(false)
    expect(classifyEdit(info(short, from + 1), offered).isAllowed).toBe(false)
    expect(classifyEdit(info(short), undefined).isAllowed).toBe(false)
    expect(classifyEdit(info(short), { kind: 'scaffold', text: short }).isAllowed).toBe(false)
  })
})

describe('fix of a flagged word', () => {
  const before = 'The writer wrote thsi draft.'
  const from = before.indexOf('thsi')
  const offered: Offered = { kind: 'fix', from, to: from + 4, text: 'this' }
  const info = (insert: string, at = from) => ({ before, event: 'input.fix', mark: 'fix' as const, edits: [{ from: at, to: at + 4, insert }] })

  test('the rules allow the offered fix and nothing else', () => {
    expect(classifyEdit(info('this'), offered).isAllowed).toBe(true)
    expect(classifyEdit(info('thus'), offered).isAllowed).toBe(false)
    expect(classifyEdit(info('this', from + 1), offered).isAllowed).toBe(false)
    expect(classifyEdit(info('this'), undefined).isAllowed).toBe(false)
    expect(classifyEdit(info('this'), { kind: 'scaffold', text: 'this' }).isAllowed).toBe(false)
  })

  test('the rules refuse a fix that holds a line break', () => {
    expect(classifyEdit(info('a\nb'), { ...offered, text: 'a\nb' }).isAllowed).toBe(false)
  })
})

const scaffold = (text: string): Offered => ({ kind: 'scaffold', text })

describe('edit rules', () => {
  const base = { before: 'Some text', edits: [{ from: 9, to: 9, insert: 'a' }] }

  test('typing, deleting, undo, and redo pass', async () => {
    for (const event of ['input.type', 'input.type.compose', 'delete.backward', 'delete.cut', 'undo', 'redo', 'move.drop']) {
      expect(classifyEdit({ ...base, event }, undefined).isAllowed).toBe(true)
    }
  })

  test('paste and drop pass, with any text and any length', async () => {
    const texts = ['Pasted words', 'One line.\n\nTwo paragraphs.\n\n```bash\nnpm ci\n```\n', 'x'.repeat(50_000)]
    for (const event of ['input.paste', 'input.paste.cut', 'input.drop']) {
      for (const insert of texts) {
        expect(classifyEdit({ ...base, event, edits: [{ from: 9, to: 9, insert }] }, undefined).isAllowed).toBe(true)
      }
    }
  })

  test('completion and other plugin changes are refused', async () => {
    for (const event of ['input.complete', 'input.scaffold', 'plugin']) {
      expect(classifyEdit({ ...base, event, edits: [{ from: 9, to: 9, insert: 'Other words' }] }, undefined).isAllowed).toBe(false)
    }
  })

  test('a change with no user event is refused', async () => {
    expect(classifyEdit({ ...base, event: undefined }, undefined).isAllowed).toBe(false)
  })

  test('typing has no length limit', async () => {
    const edits = [{ from: 9, to: 9, insert: 'x'.repeat(201) }]
    expect(classifyEdit({ ...base, event: 'input.type', edits }, undefined).isAllowed).toBe(true)
  })

  test('Enter adds a line break or a list marker and nothing else', async () => {
    const one = (insert: string) => classifyEdit({ ...base, event: 'input', edits: [{ from: 9, to: 9, insert }] }, undefined).isAllowed
    expect(one('\n')).toBe(true)
    expect(one('\n  - ')).toBe(true)
    expect(one('\n1. ')).toBe(true)
    expect(one('\nSome words')).toBe(false)
  })

  test('a change that only moves the selection passes', async () => {
    expect(classifyEdit({ before: 'a', event: 'select', edits: [] }, undefined).isAllowed).toBe(true)
  })

  test('the scaffold must equal the offered block and go at the end', async () => {
    const info = { before: 'Text', event: 'input.scaffold', mark: 'scaffold' as const }
    const at = (from: number, insert: string) => ({ ...info, edits: [{ from, to: from, insert }] })
    expect(classifyEdit(at(4, '\n\n## A\n'), scaffold('\n\n## A\n')).isAllowed).toBe(true)
    expect(classifyEdit(at(4, '\n\n## B\n'), scaffold('\n\n## A\n')).isAllowed).toBe(false)
    expect(classifyEdit(at(2, '\n\n## A\n'), scaffold('\n\n## A\n')).isAllowed).toBe(false)
    expect(classifyEdit(at(4, '\n\n## A\n'), undefined).isAllowed).toBe(false)
  })

  test('a link adds the two markers around the person\'s words', async () => {
    const before = 'We use Node.js to run it.'
    const edits = linkEdits(7, 14, 'https://nodejs.org')
    const offered: Offered = { kind: 'link', from: 7, to: 14, url: 'https://nodejs.org' }
    expect(classifyEdit({ before, event: undefined, mark: 'link', edits }, offered).isAllowed).toBe(true)
    expect(classifyEdit({ before, event: undefined, mark: 'link', edits }, undefined).isAllowed).toBe(false)
    expect(classifyEdit({ before, event: undefined, mark: 'link', edits }, { ...offered, url: 'https://example.com' }).isAllowed).toBe(false)
    const extra = [{ ...edits[0]!, insert: '[Node' }, edits[1]!]
    expect(classifyEdit({ before, event: undefined, mark: 'link', edits: extra }, offered).isAllowed).toBe(false)
    const words = [edits[0]!, { ...edits[1]!, insert: '](https://nodejs.org) and more words' }]
    expect(classifyEdit({ before, event: undefined, mark: 'link', edits: words }, offered).isAllowed).toBe(false)
  })
})

describe('links', () => {
  test('a name in a heading, in code, or in a link cannot take a link', async () => {
    const doc = '# Node.js\n\nUse `Node.js` or [Node.js](https://nodejs.org) or Node.js here.\n\n```\nNode.js\n```\n'
    expect(firstFree(doc, 'Node.js')).toBe(doc.lastIndexOf('Node.js', doc.indexOf('here')))
    expect(isLinkable(doc, 0, 9)).toBe(false)
  })

  test('only whole words can take a link', async () => {
    expect(isLinkable('Use Nodes now', 4, 8)).toBe(false)
    expect(isLinkable('Use Node now', 4, 8)).toBe(true)
  })

  test('markup that adds more than a link is refused', async () => {
    const before = 'Use Node here.'
    expect(isLinkMarkupOnly(before, linkEdits(4, 8, 'https://nodejs.org'))).toBe(true)
    expect(isLinkMarkupOnly(before, linkEdits(4, 8, 'javascript:alert(1)'))).toBe(false)
    expect(isLinkMarkupOnly(before, [{ from: 4, to: 4, insert: '[' }])).toBe(false)
    expect(isLinkMarkupOnly('a b c d e f g h', linkEdits(0, 15, 'https://x.org'))).toBe(false)
  })

  test('links with a bad URL or a long name are dropped', async () => {
    expect(readLinks([{ text: 'a b c d e f g', url: 'https://x.org' }])).toEqual([])
    expect(readLinks([{ text: 'x', url: 'ftp://x.org' }])).toEqual([])
    expect(readLinks([{ text: 'x', url: '../up.md' }])).toEqual([])
    expect(readLinks([{ text: 'x', url: 'docs/up.md' }])).toHaveLength(1)
  })
})

describe('scaffold', () => {
  const brief = parsed()

  test('offers the heading and the code of a topic that the draft lacks', async () => {
    const offer = offerFor(brief.topics[0], 'My intro.')
    expect(offer).toBeDefined()
    expect(offerText(offer!, 'My intro.')).toBe('\n\n## Install\n\n```sh\nnpm install\n```\n')
  })

  test('offers nothing once the draft holds both parts', async () => {
    expect(offerFor(brief.topics[0], '## Install\n\n```sh\nnpm install\n```\n')).toBeUndefined()
    expect(offerFor(undefined, '')).toBeUndefined()
  })
})

describe('text', () => {
  test('finds paragraphs and sentences', async () => {
    const doc = 'One. Two.\n\nThree four.'
    expect(paragraphAt(doc, 3)).toEqual({ start: 0, end: 9 })
    expect(paragraphAt(doc, 14)).toEqual({ start: 11, end: 22 })
    expect(sentenceAround(doc, 6)).toEqual({ start: 5, end: 9 })
  })

  test('prose leaves out heading lines and keeps fenced code', async () => {
    const text = '# Title\n\nWords here.\n\n```sh\nnpm i\n# a comment\n```\n\nMore.'
    const prose = proseOf(text)
    expect(prose).toContain('Words here.')
    expect(prose).toContain('More.')
    expect(prose).toContain('npm i')
    expect(prose).toContain('# a comment')
    expect(prose).not.toContain('Title')
    expect(prose.split('\n')).toHaveLength(text.split('\n').length)
  })

  test('an inserted block gives way to a mark and a typed block stays', async () => {
    const block = '\n\n## Install\n\n```bash\nnpm ci\n```'
    const inserted = withoutScaffolds(`Then run:${block}`, [block])
    expect(inserted).toContain(SCAFFOLD_MARK)
    expect(inserted).not.toContain('npm ci')
    const typed = withoutScaffolds(`Then run:${block}`, [])
    expect(typed).toContain('npm ci')
  })

  test('a block that the person changed after the insert counts as typed', async () => {
    const block = '\n\n```bash\nnpm ci\n```'
    const changed = `Then run:${block.replace('ci', 'ci --silent')}`
    expect(withoutScaffolds(changed, [block])).toContain('npm ci --silent')
  })
})

describe('paths', () => {
  test('resolves relative, home, and parent steps', async () => {
    expect(resolvePath('/work', 'a/../b.md', '/home/r')).toBe('/work/b.md')
    expect(resolvePath('/work', '~/n.md', '/home/r')).toBe('/home/r/n.md')
    expect(resolvePath('/work', '/etc/x', '/home/r')).toBe('/etc/x')
  })

  test('a path is under a folder only on a whole name', async () => {
    expect(isUnder('/work/a.md', '/work')).toBe(true)
    expect(isUnder('/work2/a.md', '/work')).toBe(false)
    expect(isUnder('/work', '/work/')).toBe(true)
  })

  test('a symbolic link that leaves the folder lands outside it', async () => {
    const look = {
      stat: async (path: string) => ({ realPath: path.startsWith('/work/link') ? `/secret${path.slice('/work/link'.length)}` : path }),
      exists: async () => true,
    }
    const real = await realPathOf(look, '/work/link/a.md')
    expect(real).toBe('/secret/a.md')
    expect(isUnder(real!, '/work')).toBe(false)
  })

  test('draft names differ for paths that give the same characters', async () => {
    expect(draftName('/a/b-c.md')).not.toBe(draftName('/a-b/c.md'))
  })
})

const EXAMPLE = [
  '# Blueprint',
  '',
  '## Overview',
  '',
  '```md',
  '## Not a section',
  '```',
  '',
  '## Design',
  '',
  '### Flow',
  '',
  '```mermaid',
  'flowchart TD',
  '  A --> B',
  '```',
  '',
  '## Use',
].join('\n')

const DIAGRAM = 'flowchart TD\n  A --> B'

describe('template', () => {
  test('reads the headers in order and skips the title and fenced lines', async () => {
    const template = readTemplate('docs/blueprint.md', EXAMPLE)
    expect(template.source).toBe('docs/blueprint.md')
    expect(template.headings).toEqual(['## Overview', '## Design', '### Flow', '## Use'])
  })

  test('a section with a diagram, or a subsection with one, is a diagram section', async () => {
    expect(readTemplate('a.md', EXAMPLE).diagrams).toEqual(['## Design', '### Flow'])
  })

  const withTemplate = (topics: unknown[]) => parseBrief({ template: readTemplate('docs/blueprint.md', EXAMPLE), topics })
  const topic = (title: string, extra: object = {}) => ({ title, source: 'src/a.ts', level: 'suggested', ...extra })

  test('puts the topics in the order of the template', async () => {
    const result = withTemplate([
      topic('Use', { heading: '## Use' }),
      topic('Loose'),
      topic('Overview', { heading: '## Overview' }),
    ])
    if (!result.isValid) throw new Error(result.reason)
    expect(result.brief.topics.map(one => one.id)).toEqual(['overview', 'use', 'loose'])
  })

  test('refuses a header that the template does not hold', async () => {
    expect(withTemplate([topic('Keys', { heading: '## Keys' })]).isValid).toBe(false)
  })

  test('accepts a diagram only in a section where the template has one', async () => {
    expect(withTemplate([topic('Design', { heading: '## Design', mermaid: DIAGRAM })]).isValid).toBe(true)
    expect(withTemplate([topic('Use', { heading: '## Use', mermaid: DIAGRAM })]).isValid).toBe(false)
    expect(withTemplate([topic('Design', { mermaid: DIAGRAM })]).isValid).toBe(false)
  })

  test('accepts a diagram when the brief has no template', async () => {
    const result = parseBrief({ topics: [topic('Design', { mermaid: DIAGRAM })] })
    expect(result.isValid).toBe(true)
  })

  test('refuses a diagram with a fence, no type, or too many lines', async () => {
    const one = (mermaid: string) => parseBrief({ topics: [topic('Design', { mermaid })] }).isValid
    expect(one('flowchart TD\n```\nA')).toBe(false)
    expect(one('A --> B')).toBe(false)
    expect(one('  ')).toBe(false)
    expect(one('flowchart TD\n' + '  A --> B\n'.repeat(60))).toBe(false)
    expect(one('%% a comment\nsequenceDiagram\n  A->>B: Hi')).toBe(true)
  })

  test('refuses a template with a list that is not valid', async () => {
    expect(parseBrief({ template: { source: '' }, topics: [topic('A')] }).isValid).toBe(false)
    expect(parseBrief({ template: { source: 'a.md', headings: ['## A'], diagrams: ['## B'] }, topics: [topic('A')] }).isValid).toBe(false)
    expect(parseBrief({ template: { source: 'a.md' }, topics: [topic('A')] }).isValid).toBe(true)
  })

  test('the questions follow the order of the template over the required level', async () => {
    const result = withTemplate([
      topic('Use', { heading: '## Use', level: 'required' }),
      topic('Overview', { heading: '## Overview', level: 'suggested' }),
    ])
    if (!result.isValid) throw new Error(result.reason)
    expect(nextQuestion(result.brief, initStatuses(result.brief), [])?.topicId).toBe('overview')
  })

  test('lists the template sections that the draft lacks', async () => {
    const result = withTemplate([topic('Use', { heading: '## Use' })])
    if (!result.isValid) throw new Error(result.reason)
    expect(missingSections(result.brief, '## Overview\n\nText.\n\n## Use\n')).toEqual(['## Design', '### Flow'])
    expect(missingSections(parsed(), '')).toEqual([])
  })
})

describe('diagram scaffold', () => {
  const result = parseBrief({
    topics: [{ title: 'Design', source: 'src/a.ts', level: 'required', heading: '## Design', mermaid: DIAGRAM, code: { lang: 'sh', text: 'make' } }],
  })
  if (!result.isValid) throw new Error(result.reason)
  const topic = result.brief.topics[0]!
  const block = '```mermaid\nflowchart TD\n  A --> B\n```'

  test('offers the header, the diagram, and the code, in that order', async () => {
    expect(mermaidBlock(DIAGRAM)).toBe(block)
    const offer = offerFor(topic, 'Intro.')
    expect(offerText(offer!, 'Intro.')).toBe(`\n\n## Design\n\n${block}\n\n\`\`\`sh\nmake\n\`\`\`\n`)
  })

  test('offers only the diagram when the draft holds the other parts', async () => {
    const doc = '## Design\n\n```sh\nmake\n```\n'
    expect(offerText(offerFor(topic, doc)!, doc)).toBe(`\n${block}\n`)
  })

  test('offers nothing once the draft holds every part', async () => {
    expect(offerFor(topic, `## Design\n\n${block}\n\n\`\`\`sh\nmake\n\`\`\`\n`)).toBeUndefined()
  })

  test('the edit filter allows the exact offered text and nothing else', async () => {
    const offered = offerText(offerFor(topic, 'Text')!, 'Text')
    const info = (insert: string) => ({ before: 'Text', event: 'input.scaffold', mark: 'scaffold' as const, edits: [{ from: 4, to: 4, insert }] })
    expect(classifyEdit(info(offered), scaffold(offered)).isAllowed).toBe(true)
    expect(classifyEdit(info(offered.replace('A --> B', 'A --> C')), scaffold(offered)).isAllowed).toBe(false)
  })

  test('reads the labels of a flow diagram and a sequence diagram', async () => {
    expect(diagramLabels('flowchart TD\n  A[Editor] -->|spool| B("Hooks module")\n  B --> C{Model}')).toEqual(['Editor', 'spool', 'Hooks module', 'Model'])
    expect(diagramLabels('sequenceDiagram\n  participant E as Editor\n  E->>Hooks: Check draft')).toEqual(['Editor', 'Check draft'])
    expect(diagramLabels(DIAGRAM)).toEqual([])
  })

  test('a diagram is drawn from a source that holds each label', async () => {
    const source = 'The Editor writes to the spool.\nThe Hooks module reads it.'
    expect(isDrawnFrom('flowchart TD\n  A[editor] -->|spool| B[Hooks module]', source)).toBe(true)
    expect(isDrawnFrom('flowchart TD\n  A[Editor] --> B[Database]', source)).toBe(false)
    expect(isDrawnFrom(DIAGRAM, source)).toBe(true)
  })

  test('an accepted diagram gives way to a mark and a typed one stays', async () => {
    const inserted = `\n\n${block}`
    expect(withoutScaffolds(`Design:${inserted}`, [inserted])).not.toContain('A --> B')
    expect(withoutScaffolds(`Design:${inserted}`, [])).toContain('A --> B')
  })
})

describe('link suggestions', () => {
  test('makes the slug of a heading and lists the headings outside code', async () => {
    expect(headingSlug('The spool bridge')).toBe('the-spool-bridge')
    const doc = '# Title\n\n## The spool bridge\n\n```\n## Not a heading\n```\n\n### Edit rules\n'
    expect(headingsOf(doc).map(one => one.slug)).toEqual(['title', 'the-spool-bridge', 'edit-rules'])
  })

  test('matches the words of the paragraph to the known links', async () => {
    const known = [
      { text: 'Node.js', url: 'https://nodejs.org' },
      { text: 'Rust', url: 'https://www.rust-lang.org' },
    ]
    expect(knownLinks('We run it on Node.js and Go.', known)).toEqual([known[0]])
    expect(knownLinks('We run it on [Node.js](https://nodejs.org).', known)).toEqual([])
  })

  test('reads a link to an anchor', async () => {
    expect(readLinks([{ text: 'the spool bridge', url: '#the-spool-bridge' }])).toEqual([{ text: 'the spool bridge', url: '#the-spool-bridge' }])
  })

  test('a brief may list URLs that the research found', async () => {
    const good = parseBrief({ ...BRIEF, links: [{ text: 'Node.js', url: 'https://nodejs.org' }] })
    expect(good.isValid && good.brief.links).toEqual([{ text: 'Node.js', url: 'https://nodejs.org' }])
    expect(parseBrief({ ...BRIEF, links: [{ text: 'Bad', url: 'javascript:x' }] }).isValid).toBe(false)
  })
})

describe('questions after a partial answer', () => {
  test('a topic that is partly covered no longer holds the question', async () => {
    const brief = parsed()
    const statuses = initStatuses(brief).map(one => (one.id === 'install' ? { ...one, state: 'partly' as const } : one))
    expect(nextQuestion(brief, statuses, [])?.topicId).not.toBe('install')
  })
})

describe('lead-in blocks', () => {
  const brief = {
    topics: [
      { id: 'install', title: 'Install', source: 'README.md', level: 'required' as const, facts: ['Install the plugin from the marketplace.'], code: { lang: 'bash', text: 'claude plugin install docs-coach' } },
      { id: 'use', title: 'Use', source: 'README.md', level: 'suggested' as const, facts: [], code: { lang: 'bash', text: 'claude --plugin-dir .' } },
      { id: 'design', title: 'Design', source: 'src/index.ts', level: 'required' as const, facts: [], mermaid: 'flowchart TD\n  A --> B' },
    ],
  }
  const none = new Set<string>()

  test('a colon offers the code of the matching topic under the paragraph', async () => {
    const doc = 'To install the plugin, run:'
    const lead = leadInFor(brief, none, doc, doc.length)
    expect(lead?.topicId).toBe('install')
    expect(lead?.block).toBe('```bash\nclaude plugin install docs-coach\n```')
    expect(lead?.at).toBe(doc.length)
    expect(lead?.insert).toBe('\n\n```bash\nclaude plugin install docs-coach\n```\n')
  })

  test('the blank line that the person typed stays and the block goes under it', async () => {
    const doc = 'To install the plugin, run:\n\n'
    const lead = leadInFor(brief, none, doc, doc.length)
    expect(lead?.at).toBe(doc.length)
    expect(lead?.insert).toBe('```bash\nclaude plugin install docs-coach\n```\n')
  })

  test('a block before a heading keeps a blank line after it', async () => {
    const doc = 'To install the plugin, run:\n\n## Use'
    const lead = leadInFor(brief, none, doc, 0)
    expect(lead?.at).toBe(doc.indexOf('## Use'))
    expect(lead?.insert.endsWith('```\n\n')).toBe(true)
  })

  test('a comma or a phrase such as "run" counts once the caret has left the paragraph', async () => {
    const doc = 'To install the plugin,'
    expect(leadInFor(brief, none, doc, doc.length)).toBeUndefined()
    expect(leadInFor(brief, none, doc + '\n\n', doc.length + 2)?.topicId).toBe('install')
    const run = 'To install the plugin, run\n\n'
    expect(leadInFor(brief, none, run, run.length)?.topicId).toBe('install')
  })

  test('a diagram cue picks the diagram', async () => {
    const doc = 'The flow of the design looks like this:'
    const lead = leadInFor(brief, none, doc, doc.length)
    expect(lead?.kind).toBe('mermaid')
    expect(lead?.block).toBe('```mermaid\nflowchart TD\n  A --> B\n```')
  })

  test('offers nothing when the words match no topic, or match two the same', async () => {
    expect(leadInFor(brief, none, 'Here is the weather today:', 26)).toBeUndefined()
    const twins = { topics: [brief.topics[0]!, { ...brief.topics[0]!, id: 'install2' }] }
    expect(leadInFor(twins, none, 'To install the plugin, run:', 27)).toBeUndefined()
  })

  test('offers nothing for a skipped topic, a block that is in the draft, or a paragraph with text after it', async () => {
    expect(leadInFor(brief, new Set(['install']), 'To install the plugin, run:', 27)).toBeUndefined()
    expect(leadInFor(brief, none, 'To install the plugin, run:\n\nclaude plugin install docs-coach', 0)).toBeUndefined()
    expect(leadInFor(brief, none, 'To install the plugin, run:\n\n```bash\nmy own command\n```\n', 0)).toBeUndefined()
    expect(leadInFor(brief, none, 'To install the plugin, run:\n\nThen wait.', 0)).toBeUndefined()
  })

  test('the edit rules take the offered block at its place and nothing else', async () => {
    const before = 'To install the plugin, run:'
    const text = '\n\n```bash\nx\n```\n'
    const offered: Offered = { kind: 'leadin', at: before.length, text }
    const edit = (from: number, insert: string) => ({ event: 'input.leadin', mark: 'leadin' as const, before, edits: [{ from, to: from, insert }] })
    expect(classifyEdit(edit(before.length, text), offered).isAllowed).toBe(true)
    expect(classifyEdit(edit(before.length, text + 'rm -rf /'), offered).isAllowed).toBe(false)
    expect(classifyEdit(edit(0, text), offered).isAllowed).toBe(false)
    expect(classifyEdit(edit(before.length, text), undefined).isAllowed).toBe(false)
  })
})

const README = [
  '# Tool',
  '',
  'A small tool for people who write docs. It reads a folder and gives each file a short report.',
  '',
  '## Install',
  '',
  'Run `npm install` in the folder. The tool requires Node 20 or newer to run.',
  '',
  '## Getting started',
  '',
  'Open a file with the editor and write a first line.',
  '',
  '```sh',
  '# not a heading',
  '```',
  '',
  '## Limits',
  '',
  'Files can be big.',
  '',
  '## Credits',
  '',
  'Thanks to all who helped.',
].join('\n')

const REWORK_BRIEF = parseBrief({
  topics: [
    { title: 'Install', source: 'README.md', level: 'required', facts: ['The tool requires Node 20 or newer.'] },
    { title: 'Usage', source: 'src/cli.ts', level: 'required', facts: ['The tool opens a file in the editor.'] },
    { title: 'Config', source: 'src/config.ts', level: 'required', facts: ['`CONFIG_PATH` sets the config file.'] },
    { title: 'Limits', source: 'src/limits.ts', level: 'suggested', facts: ['The tool reads files up to 2 MB.'] },
  ],
})

const reworkBrief = () => {
  if (!REWORK_BRIEF.isValid) throw new Error(REWORK_BRIEF.reason)
  return REWORK_BRIEF.brief
}

describe('rework', () => {
  test('starts only for a doc with body text beyond a title', async () => {
    expect(isRework('')).toBe(false)
    expect(isRework('# Tool\n')).toBe(false)
    expect(isRework('# Tool\n\nA short line.\n')).toBe(false)
    expect(isRework(README)).toBe(true)
  })

  test('splits the doc at its headings and skips a # line in a fence', async () => {
    const sections = sectionsOf(README)
    expect(sections.map(one => one.heading)).toEqual(['Tool', 'Install', 'Getting started', 'Limits', 'Credits'])
    expect(sections[2]).toMatchObject({ level: 2, from: 9, to: 16 })
    expect(sections[4]!.to).toBe(README.split('\n').length)
  })

  test('keeps the text before the first heading as a section with no heading', async () => {
    const sections = sectionsOf('Some words first.\n\n## Install\n\nText.')
    expect(sections[0]).toMatchObject({ heading: '', level: 0, from: 1, to: 2 })
    expect(sections[1]).toMatchObject({ heading: 'Install', from: 3, to: 5 })
  })

  test('matches a topic by its facts and leaves the other topics unclear', async () => {
    const match = matchTopics(reworkBrief(), README)
    expect(match.topics[0]).toMatchObject({ id: 'install', state: 'covered', heading: 'Install', from: 5, to: 8 })
    expect(match.unclear).toEqual(['usage', 'config', 'limits'])
    expect(match.topics[1]!.state).toBe('missing')
  })

  test('guesses partly for a topic that a heading names without its facts', async () => {
    const match = matchTopics(reworkBrief(), README)
    expect(match.topics[3]).toMatchObject({ id: 'limits', state: 'partly', heading: 'Limits' })
  })

  test('covers a topic with no facts when a heading names it and the section has text', async () => {
    const brief = parseBrief({ topics: [{ title: 'Credits', source: 'README.md', level: 'suggested', facts: [] }] })
    if (!brief.isValid) throw new Error(brief.reason)
    const long = README.replace('Thanks to all who helped.', 'Thanks to all of the people who helped to build the tool.')
    expect(matchTopics(brief.brief, long).topics[0]).toMatchObject({ state: 'covered', heading: 'Credits' })
    expect(matchTopics(brief.brief, README).topics[0]).toMatchObject({ state: 'partly' })
  })

  test('finds the code of a topic in the doc', async () => {
    const brief = parseBrief({
      topics: [{ title: 'Install', source: 'README.md', level: 'required', facts: [], code: { lang: 'sh', text: 'npm install' } }],
    })
    if (!brief.isValid) throw new Error(brief.reason)
    expect(matchTopics(brief.brief, README).topics[0]).toMatchObject({ state: 'covered', heading: 'Install' })
  })

  test('reads the reply of the model', async () => {
    const reply = '```json\n{"topics":[{"id":"usage","state":"covered","evidence":"Open a file with the editor","detail":""},{"id":"x","state":"bad"}]}\n```'
    expect(parseReworkReply(reply)).toEqual([{ id: 'usage', state: 'covered', evidence: 'Open a file with the editor', detail: '' }])
    expect(parseReworkReply('no json')).toEqual([])
  })

  test('takes a claim of the model only with evidence from the body of a section', async () => {
    const match = matchTopics(reworkBrief(), README)
    const claim = (id: string, state: 'covered' | 'partly' | 'missing', evidence: string) => ({ id, state, evidence, detail: 'Names the maximum.' })
    const topics = applyReworkReplies(
      match,
      [
        claim('usage', 'covered', 'Open a file with the editor'),
        claim('config', 'covered', 'Credits'),
        claim('limits', 'missing', ''),
      ],
      README,
    )
    expect(topics[1]).toMatchObject({ id: 'usage', state: 'covered', heading: 'Getting started', from: 9, to: 16 })
    expect(topics[2]).toMatchObject({ id: 'config', state: 'missing', from: 0 })
    expect(topics[3]).toMatchObject({ id: 'limits', state: 'partly', heading: 'Limits' })
    const partly = applyReworkReplies(match, [claim('config', 'partly', 'Thanks to all who helped')], README)
    expect(partly[2]).toMatchObject({ state: 'partly', heading: 'Credits', detail: 'Names the maximum.' })
  })

  test('lists the sections that match no topic', async () => {
    const match = matchTopics(reworkBrief(), README)
    const topics = applyReworkReplies(match, [{ id: 'usage', state: 'covered', evidence: 'Open a file with the editor', detail: '' }], README)
    const result = buildRework('abc', README, topics)
    expect(result.sections.map(one => [one.heading, one.topics])).toEqual([
      ['Tool', []],
      ['Install', ['install']],
      ['Getting started', ['usage']],
      ['Limits', ['limits']],
      ['Credits', []],
    ])
  })

  test('sets the statuses from the result and keeps a skipped topic skipped', async () => {
    const brief = reworkBrief()
    const topics = applyReworkReplies(matchTopics(brief, README), [], README)
    const result = buildRework('abc', README, topics)
    const statuses = statusesFromRework(setSkipped(initStatuses(brief), 'config', true), result)
    expect(statuses.map(one => one.state)).toEqual(['covered', 'open', 'open', 'partly'])
    expect(statuses[2]!.skipped).toBe(true)
  })

  test('asks about a topic that is partly covered, in rework only', async () => {
    const brief = reworkBrief()
    const statuses = initStatuses(brief).map(one => ({ ...one, state: one.id === 'install' ? ('covered' as const) : ('partly' as const) }))
    expect(nextQuestion(brief, statuses, [])).toBeUndefined()
    expect(nextQuestion(brief, statuses, [], true)?.topicId).toBe('usage')
    expect(nextQuestion(brief, statuses, ['usage'], true)?.topicId).toBe('config')
  })

  test('asks a partly covered topic for the part that the doc lacks', async () => {
    const brief = reworkBrief()
    const title = brief.topics.find(one => one.id === 'usage')!.title
    const statuses = initStatuses(brief).map(one => ({ ...one, state: 'partly' as const, detail: one.id === 'usage' ? 'The flags of the command.' : '' }))
    const asked = nextQuestion(brief, statuses, ['install'], true)
    expect(asked?.topicId).toBe('usage')
    expect(asked?.text).toBe(`${title}: what can you tell the reader about the part that the doc lacks? The flags of the command.`)
    expect(nextQuestion(brief, statuses, ['install', 'usage'], true)?.text).toMatch(/^What more does the reader need to know about /)
  })

  test('asks first about the section of the caret, then about a topic that the doc lacks', async () => {
    const brief = reworkBrief()
    const states: Record<string, 'partly' | 'open'> = { install: 'partly', usage: 'open', config: 'open', limits: 'partly' }
    const statuses = initStatuses(brief).map(one => ({ ...one, state: states[one.id]! }))
    expect(nextQuestion(brief, statuses, [], true)?.topicId).toBe('install')
    expect(nextQuestion(brief, statuses, [], true, ['limits'])?.topicId).toBe('limits')
    expect(nextQuestion(brief, statuses, [], true, [])?.topicId).toBe('usage')
    expect(nextQuestion(brief, statuses, ['usage', 'config'], true, [])?.topicId).toBe('install')
  })

  test('checks the shape of a result that comes from a file', async () => {
    const brief = reworkBrief()
    const result = buildRework('abc', README, matchTopics(brief, README).topics)
    expect(isReworkShape(JSON.parse(JSON.stringify(result)), brief)).toBe(true)
    expect(isReworkShape({ ...result, topics: [{ ...result.topics[0], id: 'other' }] }, brief)).toBe(false)
    expect(isReworkShape({ ...result, sections: [{ heading: 1 }] }, brief)).toBe(false)
    expect(isReworkShape(null, brief)).toBe(false)
  })

  test('splits a long doc at line ends and loses no text', async () => {
    const text = Array.from({ length: 50 }, (_, i) => `Line number ${i}.`).join('\n')
    const parts = chunksOf(text, 100)
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.every(one => one.length <= 100)).toBe(true)
    expect(parts.join('').replace(/\n$/, '')).toBe(text)
    expect(chunksOf('short', 100)).toEqual(['short\n'])
    expect(chunksOf('x'.repeat(250), 100).map(one => one.length)).toEqual([100, 100, 51])
  })

  test('takes the best reply for a topic from the parts of a doc', async () => {
    const reply = (id: string, state: 'covered' | 'partly' | 'missing') => ({ id, state, evidence: `quote of ${id}`, detail: '' })
    const merged = mergeReworkReplies([reply('a', 'missing'), reply('a', 'covered'), reply('b', 'partly'), reply('b', 'missing')])
    expect(merged.map(one => [one.id, one.state])).toEqual([
      ['a', 'covered'],
      ['b', 'partly'],
    ])
  })

  test('maps the lines of the doc without scaffolds to the lines of the doc', async () => {
    const block = '\n```sh\nnpm ci\nnpm test\n```\n'
    const text = `# Title\n\nFirst.${block}\n## Next\n\nLast.`
    const own = withoutScaffolds(text, [block])
    const map = scaffoldLineMap(text, [block])
    expect(map.length).toBe(own.split('\n').length)
    const lines = text.split('\n')
    const ownLines = own.split('\n')
    for (const [index, line] of ownLines.entries()) {
      if (line === '## Next' || line === 'Last.' || line === '# Title') expect(lines[map[index]! - 1]).toBe(line)
    }
    expect(scaffoldLineMap('a\nb\nc', [])).toEqual([1, 2, 3])
  })

  test('shows the lines of a result as the editor counts them', async () => {
    const rework = {
      hash: 'h',
      topics: [
        { id: 'a', state: 'covered' as const, heading: 'One', from: 3, to: 5, detail: '' },
        { id: 'b', state: 'missing' as const, heading: '', from: 0, to: 0, detail: '' },
      ],
      sections: [{ heading: 'One', level: 2, from: 3, to: 5, topics: ['a'] }],
    }
    const moved = mapReworkLines(rework, [1, 2, 6, 7, 8])
    expect(moved.topics.map(one => [one.from, one.to])).toEqual([[6, 8], [0, 0]])
    expect(moved.sections[0]).toMatchObject({ from: 6, to: 8 })
  })

  test('keeps the newest results and drops the oldest', async () => {
    const cache = new ReworkCache(2)
    const one = { hash: '1', topics: [], sections: [] }
    cache.set('a', one)
    cache.set('b', { ...one, hash: '2' })
    cache.get('a')
    cache.set('c', { ...one, hash: '3' })
    expect(cache.get('a')).toBeUndefined()
    expect(cache.get('b')?.hash).toBe('2')
    expect(cache.get('c')?.hash).toBe('3')
  })
})

describe('links over a whole draft', () => {
  const NAMES = ['Home Assistant', 'Jellyfin', 'Immich', 'Frigate', 'Windsor', 'Plex', 'Sonarr']
  const known = NAMES.map(text => ({ text, url: `https://example.com/${text.replace(' ', '-')}` }))
  const draft = [
    '# Home',
    '',
    'Windsor runs Home Assistant and Jellyfin at home.',
    '',
    '- Immich keeps the photos.',
    '- Frigate watches the cameras.',
    '',
    'Plex and Sonarr stay on a second box. Windsor again.',
  ].join('\n')
  const yes = async () => true

  test('finds names in paragraphs and list items of a saved draft, with no model', async () => {
    const found = await pickLinks(draft, known, [], [], LINK_SHOWN_MAX, yes)
    expect(found.map(one => one.text).sort()).toEqual([...NAMES].sort())
  })

  test('gives more names than a review gives', async () => {
    expect((await pickLinks(draft, known, [], [], LINK_SHOWN_MAX, yes)).length > 5).toBe(true)
    expect((await pickLinks(draft, known, [], [], 5, yes)).length).toBe(5)
  })

  test('skips a name in a heading, in code, in a link, or already linked or tried', async () => {
    const text = '# Plex\n\nUse `Jellyfin` and [Immich](https://x.test) here. Frigate and Windsor too.'
    const found = await pickLinks(text, known, [], ['Windsor'], LINK_SHOWN_MAX, yes)
    expect(found.map(one => one.text)).toEqual(['Frigate'])
  })

  test('skips a URL that does not answer, and a check that throws', async () => {
    const found = await pickLinks(draft, known, [], [], LINK_SHOWN_MAX, async url => {
      if (url.endsWith('Plex')) throw new Error('down')
      return !url.endsWith('Immich')
    })
    expect(found.map(one => one.text)).not.toContain('Plex')
    expect(found.map(one => one.text)).not.toContain('Immich')
    expect(found.length).toBe(NAMES.length - 2)
  })

  test('a failed model reply still gives the known links', async () => {
    // A failed reply parses to no links: the known links are the whole result.
    const found = await pickLinks('We use Plex.', known, parseReview('not json').links, [], 5, yes)
    expect(found).toEqual([known[5]])
  })

  test('a new link of a reopened brief is found on text that was already there', async () => {
    const before = await pickLinks(draft, known.slice(0, 2), [], [], LINK_SHOWN_MAX, yes)
    const tried = before.map(one => one.text)
    const after = await pickLinks(draft, known, [], tried, LINK_SHOWN_MAX, yes)
    expect(after.map(one => one.text).sort()).toEqual(NAMES.filter(one => !tried.includes(one)).sort())
  })

  test('a name that only showed is not left out after a reload; a dismissed or linked name is', async () => {
    const text = 'We use [Plex](https://x.test) and Home Assistant and Jellyfin.'
    // After a reload the page offers nothing yet, so only the dismissed and linked names stay out.
    expect(linkedNames(text, ['Jellyfin']).sort()).toEqual(['Jellyfin', 'Plex'])
    // In one page load the names that show now stay out too.
    expect(linkedNames(text, ['Jellyfin'], ['Home Assistant']).sort()).toEqual(['Home Assistant', 'Jellyfin', 'Plex'])
    const found = await pickLinks(text, known, [], linkedNames(text, ['Jellyfin']), LINK_SHOWN_MAX, yes)
    expect(found.map(one => one.text)).not.toContain('Jellyfin')
    expect(found.map(one => one.text)).not.toContain('Plex')
  })

  test('a long list of dismissed names does not cut a linked name', () => {
    const many = Array.from({ length: 300 }, (_, index) => `Name ${index}`)
    const names = linkedNames('We use [Plex](https://x.test).', many, many)
    expect(names[0]).toBe('Plex')
    expect(names.length).toBe(201)
  })

  test('a name waits while the caret is in its paragraph, and goes at the first mention', () => {
    const at = draft.indexOf('Windsor')
    const first = placeLinks(draft, [known[4] ?? { text: 'Windsor', url: 'https://example.com/Windsor' }], at + 2, [])
    expect(first.placed).toEqual([])
    expect(first.waiting.length).toBe(1)
    const away = placeLinks(draft, first.waiting, draft.length, [])
    expect(away.placed.map(one => one.from)).toEqual([at])
    expect(away.waiting).toEqual([])
  })

  test('a name with a ghost already is not placed twice', () => {
    const from = draft.indexOf('Immich')
    const done = placeLinks(draft, [{ text: 'Immich', url: 'https://example.com/Immich' }], draft.length, [{ from, to: from + 6 }])
    expect(done).toEqual({ placed: [], waiting: [] })
  })
})

describe('tracker: leaving a list', () => {
  test('a line break, or the removal of an empty marker, is not an edit', () => {
    expect(isBreakChange('', '\n')).toBe(true)
    expect(isBreakChange('* ', '')).toBe(true)
    expect(isBreakChange(' ', '\n')).toBe(true)
    expect(isBreakChange('', '\n* ')).toBe(true)
    expect(isBreakChange('', '\n  1. ')).toBe(true)
    expect(isBreakChange('', '\n* word')).toBe(false)
    expect(isBreakChange('  1. ', '')).toBe(true)
    expect(isBreakChange('', 'a')).toBe(false)
    expect(isBreakChange('word', '')).toBe(false)
    expect(isBreakChange('- item', '\n')).toBe(false)
  })

  test('the list stays the paragraph to read after the marker goes', () => {
    const list = '* Jellyfin streams the media of the house.'
    const tracker = new Tracker()
    tracker.edited(list.length)
    const doc = `${list}\n\n`
    expect(tracker.leave(doc, doc.length)?.paragraph).toBe(list)
  })
})
