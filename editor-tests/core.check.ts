import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { history, isolateHistory, undo, redo } from '@codemirror/commands'
import { EditorState, Transaction, type TransactionSpec } from '@codemirror/state'

import {
  addNoteEffect,
  dismissNoteEffect,
  editRules,
  ghostOf,
  linkSpec,
  markOf,
  modelField,
  notesField,
  questionOf,
  scaffoldSpec,
  scaffoldsField,
  setModel,
} from '../src/editor/core'
import { makeNote } from '../lib/notes'
import { SCAFFOLD_MARK, withoutScaffolds } from '../lib/text'
import type { Brief, TopicStatus } from '../lib/types'

const brief: Brief = {
  topics: [
    {
      id: 'install',
      title: 'Install',
      source: 'README.md',
      level: 'required',
      facts: [],
      heading: '## Install',
      code: { lang: 'bash', text: 'npm ci' },
    },
    { id: 'use', title: 'Use', source: 'README.md', level: 'suggested', facts: [] },
  ],
}
const open = (id: string): TopicStatus => ({ id, state: 'open', skipped: false, headingAdded: false, detail: '' })

type Harness = { state: EditorState; refused: string[] }

const make = (doc: string): Harness => {
  const refused: string[] = []
  const first = EditorState.create({ doc, extensions: [modelField, notesField, editRules(r => refused.push(r)), history()] })
  const model = { brief, statuses: brief.topics.map(t => open(t.id)), skippedQuestions: [] }
  return { state: first.update({ effects: setModel.of(model) }).state, refused }
}
const apply = (h: Harness, spec: TransactionSpec): void => {
  h.state = h.state.update(spec).state
}
const run = (h: Harness, command: (target: { state: EditorState; dispatch: (tr: Transaction) => void }) => boolean): boolean =>
  command({ state: h.state, dispatch: tr => (h.state = tr.state) })

describe('typing and refused changes', () => {
  test('typing and deleting are allowed', () => {
    const h = make('Hello')
    apply(h, { changes: { from: 5, insert: '!' }, annotations: Transaction.userEvent.of('input.type') })
    assert.equal(h.state.doc.toString(), 'Hello!')
    apply(h, { changes: { from: 5, to: 6 }, annotations: Transaction.userEvent.of('delete.backward') })
    assert.equal(h.state.doc.toString(), 'Hello')
    assert.deepEqual(h.refused, [])
  })

  test('a paste and a drop are allowed, with any text', () => {
    const h = make('Hello')
    apply(h, { changes: { from: 5, insert: ' pasted text' }, annotations: Transaction.userEvent.of('input.paste') })
    assert.equal(h.state.doc.toString(), 'Hello pasted text')
    apply(h, { changes: { from: 0, insert: 'x' }, annotations: Transaction.userEvent.of('input.drop') })
    assert.equal(h.state.doc.toString(), 'xHello pasted text')
    const long = 'Word. '.repeat(5000)
    apply(h, { changes: { from: 0, insert: long }, annotations: Transaction.userEvent.of('input.paste') })
    assert.equal(h.state.doc.length, long.length + 'xHello pasted text'.length)
    assert.deepEqual(h.refused, [])
  })

  test('a change with no user event is refused', () => {
    const h = make('Hello')
    apply(h, { changes: { from: 0, insert: 'x' } })
    assert.equal(h.state.doc.toString(), 'Hello')
    assert.equal(h.refused.length, 1)
  })

  test('a cut and a paste of the same text move a paragraph, and an undo returns each step', () => {
    const doc = 'First paragraph here.\n\nSecond paragraph here.\n\nThird paragraph here.'
    const h = make(doc)
    const from = doc.indexOf('Second')
    const to = from + 'Second paragraph here.\n\n'.length
    apply(h, { changes: { from, to }, annotations: Transaction.userEvent.of('delete.cut') })
    assert.equal(h.state.doc.toString(), 'First paragraph here.\n\nThird paragraph here.')
    apply(h, { changes: { from: h.state.doc.length, insert: '\n\nSecond paragraph here.' }, annotations: Transaction.userEvent.of('input.paste') })
    assert.equal(h.state.doc.toString(), 'First paragraph here.\n\nThird paragraph here.\n\nSecond paragraph here.')
    assert.deepEqual(h.refused, [])
    assert.ok(run(h, undo))
    assert.equal(h.state.doc.toString(), 'First paragraph here.\n\nThird paragraph here.')
    assert.ok(run(h, undo))
    assert.equal(h.state.doc.toString(), doc)
  })

  test('one undo removes the whole paste, and typing after it is a separate step', () => {
    const h = make('Start')
    const pasted = '\n\nA paragraph.\n\n```bash\nnpm ci\n```\n\nAnother paragraph.'
    apply(h, { changes: { from: 5, insert: pasted }, annotations: Transaction.userEvent.of('input.paste') })
    apply(h, { changes: { from: 5 + pasted.length, insert: '!' }, annotations: Transaction.userEvent.of('input.type') })
    assert.ok(run(h, undo))
    assert.equal(h.state.doc.toString(), `Start${pasted}`)
    assert.ok(run(h, undo))
    assert.equal(h.state.doc.toString(), 'Start')
  })

  test('a paste of a section header and its code takes them off the offer', () => {
    const h = make('I wrote this.')
    assert.ok(ghostOf(h.state)?.text.includes('## Install'))
    apply(h, { changes: { from: 13, insert: '\n\n## Install\n\n```bash\nnpm ci\n```' }, annotations: Transaction.userEvent.of('input.paste') })
    assert.equal(ghostOf(h.state), undefined)
    assert.deepEqual(h.state.field(scaffoldsField, false) ?? [], [])
  })

  test('a paste before a note moves it, and a paste inside its sentence drops it', () => {
    const doc = 'First sentence is here. The server stores drafts in memory only. Last line.'
    const made = makeNote('n1', { text: 'Drafts are on disk.', quote: 'stores drafts in memory' }, doc, 0)
    assert.equal(typeof made, 'object')
    const note = made as Exclude<typeof made, string>
    const h = make(doc)
    apply(h, { effects: addNoteEffect.of(note) })
    apply(h, { changes: { from: 0, insert: 'Pasted first.\n\nAnd more.\n\n' }, annotations: Transaction.userEvent.of('input.paste') })
    const [kept] = h.state.field(notesField)
    assert.ok(kept)
    assert.equal(h.state.doc.sliceString(kept.qFrom, kept.qTo), 'stores drafts in memory')
    const at = h.state.doc.toString().indexOf('memory')
    apply(h, { changes: { from: at, insert: 'disk and ' }, annotations: Transaction.userEvent.of('input.paste') })
    assert.equal(h.state.field(notesField).length, 0)
  })


  test('a scaffold mark with other text is refused', () => {
    const h = make('Hello')
    apply(h, { changes: { from: 5, insert: '\n\n## Other\n' }, annotations: markOf.of('scaffold') })
    assert.equal(h.state.doc.toString(), 'Hello')
  })
})

describe('scaffold', () => {
  test('the ghost block is not in the text', () => {
    const h = make('I wrote this.')
    assert.equal(h.state.doc.toString(), 'I wrote this.')
    assert.equal(questionOf(h.state)?.id, 'install')
    const ghost = ghostOf(h.state)
    assert.ok(ghost?.text.includes('## Install'))
    assert.ok(ghost?.text.includes('npm ci'))
  })

  test('accept adds the block as one step and one undo removes it', () => {
    const h = make('I wrote this.')
    const spec = scaffoldSpec(h.state)
    assert.ok(spec)
    apply(h, spec)
    const added = h.state.doc.toString()
    assert.ok(added.includes('## Install') && added.includes('```bash\nnpm ci\n```'))
    assert.equal(h.refused.length, 0)
    assert.equal(h.state.selection.main.head, h.state.doc.length)
    assert.equal(ghostOf(h.state), undefined)
    assert.ok(run(h, undo))
    assert.equal(h.state.doc.toString(), 'I wrote this.')
    assert.ok(run(h, redo))
    assert.equal(h.state.doc.toString(), added)
  })

  test('typing before the accept stays a separate undo step', () => {
    const h = make('Start')
    apply(h, { changes: { from: 5, insert: '.' }, annotations: Transaction.userEvent.of('input.type') })
    const spec = scaffoldSpec(h.state)
    assert.ok(spec)
    apply(h, spec)
    run(h, undo)
    assert.equal(h.state.doc.toString(), 'Start.')
  })

  test('the offer shrinks to the missing part', () => {
    const h = make('## Install\n\nI wrote this.')
    const ghost = ghostOf(h.state)
    assert.ok(ghost)
    assert.ok(!ghost.text.includes('## Install'))
    assert.ok(ghost.text.includes('npm ci'))
  })
})

describe('link', () => {
  test('turns the person words into a link and one undo removes it', () => {
    const doc = 'Read the install guide before you start.'
    const h = make(doc)
    const from = doc.indexOf('install guide')
    apply(h, linkSpec(from, from + 'install guide'.length, 'https://example.com/guide'))
    assert.equal(h.state.doc.toString(), 'Read the [install guide](https://example.com/guide) before you start.')
    assert.equal(h.refused.length, 0)
    assert.ok(run(h, undo))
    assert.equal(h.state.doc.toString(), doc)
  })

  test('a link mark that adds other text is refused', () => {
    const h = make('Read the guide.')
    apply(h, { changes: { from: 0, insert: 'Evil text ' }, annotations: [markOf.of('link'), isolateHistory.of('full')] })
    assert.equal(h.state.doc.toString(), 'Read the guide.')
  })
})

describe('notes', () => {
  const doc = 'First sentence is here. The server stores drafts in memory only. Last line.'
  const note = () => {
    const made = makeNote('n1', { text: 'Drafts are on disk.', quote: 'stores drafts in memory' }, doc, 0)
    assert.equal(typeof made, 'object')
    return made as Exclude<typeof made, string>
  }

  test('a note stays when an edit is outside its sentence and moves with the text', () => {
    const h = make(doc)
    apply(h, { effects: addNoteEffect.of(note()) })
    apply(h, { changes: { from: 0, insert: 'Hi. ' }, annotations: Transaction.userEvent.of('input.type') })
    const [kept] = h.state.field(notesField)
    assert.ok(kept)
    assert.equal(h.state.doc.sliceString(kept.qFrom, kept.qTo), 'stores drafts in memory')
  })

  test('a note drops when its sentence is edited', () => {
    const h = make(doc)
    apply(h, { effects: addNoteEffect.of(note()) })
    const at = h.state.doc.toString().indexOf('memory')
    apply(h, { changes: { from: at, to: at + 6, insert: 'disk' }, annotations: Transaction.userEvent.of('input.type') })
    assert.equal(h.state.field(notesField).length, 0)
  })

  test('at most two notes show, and dismiss removes one', () => {
    const h = make(doc)
    for (const [i, text] of ['one', 'two', 'three'].entries()) {
      apply(h, { effects: addNoteEffect.of({ ...note(), id: `n${i}`, text }) })
    }
    assert.deepEqual(h.state.field(notesField).map(n => n.text), ['two', 'three'])
    apply(h, { effects: dismissNoteEffect.of('n1') })
    assert.deepEqual(h.state.field(notesField).map(n => n.text), ['three'])
  })
})

describe('scaffold list', () => {
  const made = (doc: string): Harness => {
    const first = EditorState.create({
      doc,
      extensions: [modelField, scaffoldsField, notesField, editRules(() => {}), history()],
    })
    const model = { brief, statuses: brief.topics.map(t => open(t.id)), skippedQuestions: [] }
    return { state: first.update({ effects: setModel.of(model) }).state, refused: [] }
  }

  test('the accepted block is on the list, and undo takes it off', () => {
    const h = made('I wrote this.')
    const spec = scaffoldSpec(h.state)
    assert.ok(spec)
    apply(h, spec)
    const list = h.state.field(scaffoldsField)
    assert.equal(list.length, 1)
    assert.ok(list[0]?.includes('npm ci'))
    run(h, undo)
    assert.deepEqual(h.state.field(scaffoldsField), [])
  })

  test('typing a block does not put it on the list', () => {
    const h = made('Run:')
    apply(h, { changes: { from: 4, insert: '\n\n```bash\nnpm ci\n```' }, annotations: Transaction.userEvent.of('input.type') })
    assert.deepEqual(h.state.field(scaffoldsField), [])
  })
})

describe('template and diagram', () => {
  const templated: Brief = {
    template: { source: 'docs/blueprint.md', headings: ['## Install', '## Design', '## Use'], diagrams: ['## Design'] },
    topics: [
      { id: 'install', title: 'Install', source: 'README.md', level: 'required', facts: [], heading: '## Install' },
      {
        id: 'design',
        title: 'Design',
        source: 'src/index.ts',
        level: 'required',
        facts: [],
        heading: '## Design',
        mermaid: 'flowchart TD\n  A --> B',
      },
    ],
  }
  const diagram = '```mermaid\nflowchart TD\n  A --> B\n```'

  const withDiagram = (doc: string): Harness => {
    const first = EditorState.create({
      doc,
      extensions: [modelField, scaffoldsField, notesField, editRules(() => {}), history()],
    })
    const model = { brief: templated, statuses: templated.topics.map(t => open(t.id)), skippedQuestions: ['install'] }
    return { state: first.update({ effects: setModel.of(model) }).state, refused: [] }
  }

  test('the ghost block holds the header and the diagram in that order', () => {
    const h = withDiagram('I wrote this.')
    const ghost = ghostOf(h.state)
    assert.ok(ghost)
    assert.ok(ghost.text.indexOf('## Design') < ghost.text.indexOf('```mermaid'))
    assert.ok(ghost.text.includes(diagram))
  })

  test('accept adds the diagram as one step and one undo removes it', () => {
    const h = withDiagram('I wrote this.')
    const spec = scaffoldSpec(h.state)
    assert.ok(spec)
    apply(h, spec)
    const added = h.state.doc.toString()
    assert.ok(added.includes(diagram))
    assert.equal(ghostOf(h.state), undefined)
    assert.equal(h.state.field(scaffoldsField).length, 1)
    assert.ok(run(h, undo))
    assert.equal(h.state.doc.toString(), 'I wrote this.')
    assert.deepEqual(h.state.field(scaffoldsField), [])
    assert.ok(run(h, redo))
    assert.equal(h.state.doc.toString(), added)
  })

  test('a diagram that is not the offered text is refused', () => {
    const h = withDiagram('I wrote this.')
    const changed = '\n\n## Design\n\n```mermaid\nflowchart TD\n  A --> C\n```\n'
    apply(h, { changes: { from: 13, insert: changed }, annotations: markOf.of('scaffold') })
    assert.equal(h.state.doc.toString(), 'I wrote this.')
  })

  test('the offer shrinks when the person typed the diagram', () => {
    const h = withDiagram('## Design\n\n' + diagram + '\n')
    assert.equal(ghostOf(h.state), undefined)
  })

  test('a typed diagram counts as text and an accepted one does not', () => {
    const typed = withDiagram('Design:')
    apply(typed, { changes: { from: 7, insert: '\n\n' + diagram }, annotations: Transaction.userEvent.of('input.type') })
    assert.deepEqual(typed.state.field(scaffoldsField), [])
    assert.ok(withoutScaffolds(typed.state.doc.toString(), typed.state.field(scaffoldsField)).includes('A --> B'))

    const accepted = withDiagram('Design:')
    const spec = scaffoldSpec(accepted.state)
    assert.ok(spec)
    apply(accepted, spec)
    const text = withoutScaffolds(accepted.state.doc.toString(), accepted.state.field(scaffoldsField))
    assert.ok(!text.includes('A --> B'))
    assert.ok(text.includes(SCAFFOLD_MARK))
  })
})
