import { describe, expect, test } from 'claude-code/testing'

import { codeBlock, diagramLabels, insertionFor, isDrawnFrom, isQuoted, mermaidBlock, missingParts, parseBrief } from '../lib/brief'
import { parseReview } from '../lib/coach'
import { applyCoverage, initStatuses, isComplete, label, markHeadings, missingSections, parseCoverReply, setSkipped } from '../lib/coverage'
import { startDraft } from '../lib/draft'
import { firstFree, isLinkMarkupOnly, isLinkable, linkEdits, readLinks } from '../lib/links'
import { NoteGate, addNote, dismissNote, makeNote, noteProblem, stepNotes } from '../lib/notes'
import { draftName, isUnder, realPathOf, resolvePath } from '../lib/paths'
import { nextQuestion } from '../lib/questions'
import { classifyEdit } from '../lib/rules'
import { offerFor, offerText } from '../lib/scaffold'
import { readTemplate } from '../lib/template'
import { longestSharedRun, paragraphAt, proseOf, sentenceAround, SCAFFOLD_MARK, withoutScaffolds } from '../lib/text'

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

  test('the gate gives one request at a time, with a gap, a cap, and no room check', async () => {
    const gate = new NoteGate({ minGapMs: 1000, windowMs: 10_000, maxPerWindow: 2 })
    expect(gate.canAsk(0, 0)).toBe(true)
    gate.start(0)
    expect(gate.canAsk(5000, 0)).toBe(false)
    gate.finish()
    expect(gate.canAsk(500, 0)).toBe(false)
    expect(gate.canAsk(1500, 2)).toBe(false)
    expect(gate.canAsk(1500, 1)).toBe(true)
    gate.start(1500)
    gate.finish()
    expect(gate.canAsk(3000, 0)).toBe(false)
    expect(gate.canAsk(11_000, 0)).toBe(true)
  })

  test('reads a review reply, and a bad reply gives nothing', async () => {
    const good = parseReview('{"note": {"text": "Which file?", "quote": "each file"}, "links": [{"text": "Node.js", "url": "https://nodejs.org"}]}')
    expect(good.note?.quote).toBe('each file')
    expect(good.links).toEqual([{ text: 'Node.js', url: 'https://nodejs.org' }])
    expect(parseReview('no').note).toBeNull()
    expect(parseReview('{"note": null, "links": [{"text": "a", "url": "javascript:x"}]}')).toEqual({ note: null, links: [] })
  })
})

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
    expect(classifyEdit(at(4, '\n\n## A\n'), '\n\n## A\n').isAllowed).toBe(true)
    expect(classifyEdit(at(4, '\n\n## B\n'), '\n\n## A\n').isAllowed).toBe(false)
    expect(classifyEdit(at(2, '\n\n## A\n'), '\n\n## A\n').isAllowed).toBe(false)
    expect(classifyEdit(at(4, '\n\n## A\n'), undefined).isAllowed).toBe(false)
  })

  test('a link adds the two markers around the person\'s words', async () => {
    const before = 'We use Node.js to run it.'
    const edits = linkEdits(7, 14, 'https://nodejs.org')
    expect(classifyEdit({ before, event: undefined, mark: 'link', edits }, undefined).isAllowed).toBe(true)
    const extra = [{ ...edits[0]!, insert: '[Node' }, edits[1]!]
    expect(classifyEdit({ before, event: undefined, mark: 'link', edits: extra }, undefined).isAllowed).toBe(false)
    const words = [edits[0]!, { ...edits[1]!, insert: '](https://nodejs.org) and more words' }]
    expect(classifyEdit({ before, event: undefined, mark: 'link', edits: words }, undefined).isAllowed).toBe(false)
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
    expect(classifyEdit(info(offered), offered).isAllowed).toBe(true)
    expect(classifyEdit(info(offered.replace('A --> B', 'A --> C')), offered).isAllowed).toBe(false)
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
