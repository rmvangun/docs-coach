// The review tracker. The coach reads a paragraph after the person leaves
// it, never while the person types in it. The tracker remembers which
// paragraph the last change touched, and gives it back once the caret is
// outside it.

import { hashText } from './paths'
import { paragraphAt } from './text'

// The fewest characters that a paragraph needs before the coach reads it.
export const REVIEW_MIN = 40

const EMPTY_MARKUP = /^[ \t>]*(?:[-*+]|\d{1,9}[.)])?[ \t]*(?:\[[ xX]\][ \t]*)?$/

// True when a change only breaks a line, with the empty list or quote
// marker that the break continues, or removes that empty marker. The
// paragraph that the person was in stays the one to read. `deleted` and
// `inserted` are the texts of one change.
export const isBreakChange = (deleted: string, inserted: string): boolean =>
  EMPTY_MARKUP.test(deleted) &&
  (inserted === '' ? deleted !== '' : inserted.includes('\n') && inserted.split('\n').every(line => EMPTY_MARKUP.test(line)))

export type Reviewed = { paragraph: string; start: number }

export class Tracker {
  private at: number | undefined
  private seen = new Set<string>()

  // Records that a change ended at `pos`, a position of the text after
  // the change. For a paste of several paragraphs this is the paragraph
  // where the caret lands.
  edited(pos: number): void {
    this.at = pos
  }

  // Gives the paragraph to read when the caret at `head` has left the
  // paragraph of the last change, once for each text of the paragraph.
  leave(doc: string, head: number): Reviewed | undefined {
    if (this.at === undefined) return undefined
    const range = paragraphAt(doc, Math.min(this.at, doc.length))
    if (head >= range.start && head <= range.end) return undefined
    this.at = undefined
    const paragraph = doc.slice(range.start, range.end)
    if (paragraph.trim().length < REVIEW_MIN) return undefined
    if (/^\s{0,3}#/.test(paragraph) || paragraph.includes('```') || paragraph.includes('~~~')) return undefined
    const key = hashText(paragraph)
    if (this.seen.has(key)) return undefined
    this.seen.add(key)
    return { paragraph, start: range.start }
  }

  // Lets the coach read the paragraph again, for a request that it refused.
  forget(paragraph: string): void {
    this.seen.delete(hashText(paragraph))
  }
}
