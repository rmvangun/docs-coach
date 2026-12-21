import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { history, undo } from '@codemirror/commands'
import { EditorState, Transaction, type TransactionSpec } from '@codemirror/state'

import {
  acceptSpec,
  addNoteEffect,
  editRules,
  ghostSelected,
  linksField,
  markOf,
  modelField,
  notesField,
  refreshId,
  refreshSpec,
  scaffoldsField,
  selectGhost,
} from '../src/editor/core'
import { setStaleEffect, staleField } from '../src/editor/stale'
import type { Note } from '../lib/types'

const old = '```bash\nnpm ci\nnpm run build\n```'
const fresh = '```bash\nnpm ci\nnpm run compile\n```'
const doc = `Intro text.\n\n${old}\n\nAfter.`
const from = doc.indexOf(old)
const to = from + old.length

const note = (extra: Partial<Note> = {}): Note => ({
  id: 's1',
  text: 'This block came from `README.md`, and that file has changed since.',
  quote: 'npm ci',
  from,
  to,
  qFrom: from + 8,
  qTo: from + 14,
  refresh: fresh,
  ...extra,
})

type Harness = { state: EditorState; refused: string[] }

const make = (text = doc): Harness => {
  const refused: string[] = []
  const first = EditorState.create({
    doc: text,
    extensions: [modelField, notesField, linksField, staleField, scaffoldsField, ghostSelected, editRules(reason => refused.push(reason)), history()],
  })
  return { state: first, refused }
}
const apply = (h: Harness, spec: TransactionSpec): void => {
  h.state = h.state.update(spec).state
}

describe('stale block', () => {
  test('the accept key with the caret in the block replaces it with the new block', () => {
    const h = make()
    apply(h, { effects: addNoteEffect.of(note()), selection: { anchor: from + 10 } })
    const spec = acceptSpec(h.state)
    assert.ok(spec)
    apply(h, spec)
    assert.equal(h.state.doc.toString(), doc.replace(old, fresh))
    assert.deepEqual(h.refused, [])
  })

  test('one undo restores the old block', () => {
    const h = make()
    apply(h, { effects: addNoteEffect.of(note()), selection: { anchor: from + 10 } })
    const spec = acceptSpec(h.state)
    assert.ok(spec)
    apply(h, spec)
    undo({ state: h.state, dispatch: tr => (h.state = tr.state) })
    assert.equal(h.state.doc.toString(), doc)
  })

  test('a click on the ghost selects it, and the accept key then applies it', () => {
    const h = make()
    apply(h, { effects: [addNoteEffect.of(note()), selectGhost.of(refreshId('s1'))], selection: { anchor: 0 } })
    const spec = acceptSpec(h.state)
    assert.ok(spec)
    apply(h, spec)
    assert.equal(h.state.doc.toString(), doc.replace(old, fresh))
  })

  test('the new block counts as an inserted block', () => {
    const h = make()
    apply(h, { effects: addNoteEffect.of(note()), selection: { anchor: from + 10 } })
    const spec = acceptSpec(h.state)
    assert.ok(spec)
    apply(h, spec)
    assert.deepEqual(h.state.field(scaffoldsField), [fresh])
  })

  test('a refresh that differs from the offered block is refused', () => {
    const h = make()
    apply(h, { effects: addNoteEffect.of(note()) })
    apply(h, { ...refreshSpec(note({ refresh: '```bash\nrm -rf /\n```' })), annotations: [markOf.of('refresh'), Transaction.userEvent.of('input.refresh')] })
    assert.equal(h.state.doc.toString(), doc)
    assert.equal(h.refused.length, 1)
  })

  test('a note without a refresh gives no replacement', () => {
    const { refresh: _drop, ...bare } = note()
    assert.equal(refreshSpec(bare), undefined)
    const h = make()
    apply(h, { effects: addNoteEffect.of(bare), selection: { anchor: from + 10 } })
    assert.equal(acceptSpec(h.state), undefined)
  })

  test('an edit inside the block drops the note', () => {
    const h = make()
    apply(h, { effects: addNoteEffect.of(note()) })
    apply(h, { changes: { from: from + 10, insert: 'x' }, annotations: Transaction.userEvent.of('input.type') })
    assert.deepEqual(h.state.field(notesField), [])
  })

  test('the mark follows the block when the person types above it, and goes when they edit it', () => {
    const h = make()
    apply(h, { effects: setStaleEffect.of([{ from, to }]) })
    apply(h, { changes: { from: 0, insert: 'Hi. ' }, annotations: Transaction.userEvent.of('input.type') })
    assert.deepEqual(h.state.field(staleField), [{ from: from + 4, to: to + 4 }])
    apply(h, { changes: { from: from + 4 + 12, insert: 'x' }, annotations: Transaction.userEvent.of('input.type') })
    assert.deepEqual(h.state.field(staleField), [])
  })
})
