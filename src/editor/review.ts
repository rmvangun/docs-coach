// Applies the reply to a review: the notes for the board and the link
// suggestions that the coach found. A reply waits while the caret is in the
// paragraph that it is about, and it is dropped when the paragraph changed.
// A link shows as a ghost over the person's words; the accept key applies it.

import type { Transaction } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'

import { firstFree, isLinkable, placeLinks, type RawLink } from '../../lib/links'
import { makeNote, type RawNote } from '../../lib/notes'
import { paragraphAt } from '../../lib/text'
import { addLinkEffect, addNoteEffect, dismissLinkEffect, linksField } from './core'

export type ReviewReply = { paragraph: string; notes: RawNote[]; links: RawLink[] }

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

  reply.notes.forEach((raw, index) => {
    const note = makeNote(`${id}-${index}`, raw, doc, start)
    if (typeof note !== 'string') view.dispatch({ effects: addNoteEffect.of(note) })
  })
  reply.links.forEach((link, index) => {
    const text = view.state.doc.toString()
    const from = firstFree(text, link.text, start, start + reply.paragraph.length)
    if (from < 0 || !isLinkable(text, from, from + link.text.length)) return
    view.dispatch({ effects: addLinkEffect.of({ id: `${id}-l${index}`, from, to: from + link.text.length, url: link.url }) })
  })
  return true
}

// The names of the link suggestions that `transactions` dismissed. A ghost
// that an edit removed, or that the accept key used, is not a dismissal.
export const dismissedBy = (transactions: readonly Transaction[]): string[] => {
  const names: string[] = []
  for (const tr of transactions) {
    for (const effect of tr.effects) {
      if (!effect.is(dismissLinkEffect)) continue
      const link = tr.startState.field(linksField).find(one => one.id === effect.value)
      if (link !== undefined) names.push(tr.startState.sliceDoc(link.from, link.to))
    }
  }
  return names
}

// Shows the known links of a whole draft as ghosts. A link whose first free
// mention is in the paragraph of the caret waits. Returns the links that
// wait and the names that now show, which the caller keeps from showing twice.
export const applyKnownLinks = (
  view: Pick<EditorView, 'state' | 'dispatch'>,
  links: RawLink[],
  id: string,
): { waiting: RawLink[]; shown: string[] } => {
  const doc = view.state.doc.toString()
  const taken = view.state.field(linksField)
  const { placed, waiting } = placeLinks(doc, links, view.state.selection.main.head, taken)
  placed.forEach((one, index) => {
    view.dispatch({ effects: addLinkEffect.of({ id: `${id}-k${index}`, from: one.from, to: one.to, url: one.url }) })
  })
  return { waiting, shown: placed.map(one => one.text) }
}
