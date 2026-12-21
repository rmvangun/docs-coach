// Marks the blocks that the accept key inserted and whose source file has
// changed since. The mark is a line style on the block. The note for the
// block waits while the caret is in the block, like every other note. The
// mark and the note never change the text.

import { StateEffect, StateField, type Range } from '@codemirror/state'
import { Decoration, EditorView } from '@codemirror/view'

import { staleNoteText, type Staleness } from '../../lib/fresh'
import { QUOTE_WORDS } from '../../lib/notes'
import type { Note } from '../../lib/types'
import { addNoteEffect } from './core'

export type StaleReply = { blocks: Staleness[] }

type Mark = { from: number; to: number }

export const setStaleEffect = StateEffect.define<Mark[]>()

// The ranges of the stale blocks. An edit inside a block takes the block
// out of the list, because the text is then the person's own.
export const staleField = StateField.define<Mark[]>({
  create: () => [],
  update(marks, tr) {
    let next = marks
    if (tr.docChanged) {
      next = []
      for (const mark of marks) {
        let isEdited = false
        tr.changes.iterChangedRanges((fromA, toA) => {
          if (fromA <= mark.to && toA >= mark.from) isEdited = true
        })
        if (!isEdited) next.push({ from: tr.changes.mapPos(mark.from, 1), to: tr.changes.mapPos(mark.to, -1) })
      }
    }
    for (const effect of tr.effects) if (effect.is(setStaleEffect)) next = effect.value
    return next
  },
  provide: field =>
    EditorView.decorations.compute([field], state => {
      const lines: Range<Decoration>[] = []
      for (const mark of state.field(field)) {
        const last = state.doc.lineAt(Math.min(mark.to, state.doc.length)).number
        for (let number = state.doc.lineAt(Math.min(mark.from, state.doc.length)).number; number <= last; number += 1) {
          lines.push(Decoration.line({ class: 'cm-stale' }).range(state.doc.line(number).from))
        }
      }
      return Decoration.set(lines, true)
    }),
})

// The first words of the first line of code, as the quote of the note.
const quoteOf = (block: string, at: number): { quote: string; qFrom: number; qTo: number } => {
  const open = block.indexOf('\n') + 1
  const line = (block.slice(open).split('\n')[0] ?? '').trimEnd()
  const lead = line.length - line.trimStart().length
  const words = line.trim().split(/\s+/).slice(0, QUOTE_WORDS)
  const quote = words.join(' ')
  const qFrom = at + open + lead
  return { quote, qFrom, qTo: qFrom + quote.length }
}

// Marks the stale blocks and adds a note for each block that has none yet.
// Returns false when a note has to wait because the caret is in its block.
// `noted` holds the keys of the blocks that already got a note.
export const applyStale = (view: EditorView, reply: StaleReply, noted: Set<string>): boolean => {
  const text = view.state.doc.toString()
  const marks: Mark[] = []
  const found: { stale: Staleness; from: number; to: number }[] = []
  for (const stale of reply.blocks) {
    const from = text.indexOf(stale.block)
    if (from < 0) continue
    found.push({ stale, from, to: from + stale.block.length })
    marks.push({ from, to: from + stale.block.length })
  }
  view.dispatch({ effects: setStaleEffect.of(marks) })
  const head = view.state.selection.main.head
  let isWaiting = false
  for (const one of found) {
    const key = `${one.stale.source}\n${one.stale.block}`
    if (noted.has(key)) continue
    if (head >= one.from && head <= one.to) {
      isWaiting = true
      continue
    }
    noted.add(key)
    const { quote, qFrom, qTo } = quoteOf(one.stale.block, one.from)
    if (quote === '') continue
    const note: Note = {
      id: `s${Date.now().toString(36)}-${one.from}`,
      text: staleNoteText(one.stale),
      quote,
      from: one.from,
      to: one.to,
      qFrom,
      qTo,
      ...(one.stale.fresh === undefined ? {} : { refresh: one.stale.fresh }),
    }
    view.dispatch({ effects: addNoteEffect.of(note) })
  }
  return !isWaiting
}
