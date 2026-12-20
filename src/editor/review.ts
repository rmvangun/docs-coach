// Applies the reply to a review: one note on the board and the links that
// the coach found. A reply waits while the caret is in the paragraph that
// it is about, and it is dropped when the paragraph changed.

import type { EditorView } from '@codemirror/view'

import { firstFree, isLinkable, type RawLink } from '../../lib/links'
import { makeNote, type RawNote } from '../../lib/notes'
import { paragraphAt } from '../../lib/text'
import { addNoteEffect, linkSpec } from './core'

export type ReviewReply = { paragraph: string; note: RawNote | null; links: RawLink[] }

// Returns true when the reply is done: used, or dropped. Returns false
// when it has to wait for the caret to leave the paragraph.
export const applyReview = (view: EditorView, reply: ReviewReply, id: string): boolean => {
  const doc = view.state.doc.toString()
  const start = doc.indexOf(reply.paragraph)
  if (start < 0) return true
  const end = start + reply.paragraph.length
  const head = view.state.selection.main.head
  const range = paragraphAt(doc, start)
  if (head >= range.start && head <= Math.max(range.end, end)) return false

  if (reply.note !== null) {
    const note = makeNote(id, reply.note, doc, start)
    if (typeof note !== 'string') view.dispatch({ effects: addNoteEffect.of(note) })
  }
  for (const link of reply.links) {
    const text = view.state.doc.toString()
    const from = firstFree(text, link.text, start, start + reply.paragraph.length)
    if (from < 0 || !isLinkable(text, from, from + link.text.length)) continue
    view.dispatch(linkSpec(from, from + link.text.length, link.url))
    break
  }
  return true
}
