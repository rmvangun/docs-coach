// Notes: short remarks in the margin of the draft. A note quotes at most
// six words of the draft, asks or points, and never writes the fix. The
// board keeps at most two notes, drops a note when its sentence changes,
// and the gate limits how often the coach asks the model for one.

import { longestSharedRun, paragraphAt, sentenceAround, wordsOf } from './text'
import type { Note, NoteKind } from './types'

export const NOTE_MAX = 160
export const QUOTE_WORDS = 6
export const MAX_VISIBLE = 2

export const NOTE_KINDS: NoteKind[] = ['long', 'run-on', 'word', 'passive', 'vague', 'claim', 'other']

// The fewest words that a sentence needs before the coach may offer a
// rephrase for it.
export const REPHRASE_MIN_WORDS = 20
// A rephrase may be a little longer than its sentence, never much longer.
export const REPHRASE_GROWTH = 1.1

export type RawNote = { text: string; quote: string; kind?: NoteKind; rephrase?: string }

const spans = (text: string): string[] => [...text.matchAll(/`[^`\n]+`/g)].map(one => one[0])

// Gives a reason when `rephrase` may not replace `sentence`, else
// undefined. A rephrase is one line of plain words. It holds no link, no
// header, no fence, and no new code, and it keeps every code span of the
// sentence. The sentence has to be long, on one line, and plain.
export const rephraseProblem = (rephrase: string, sentence: string): string | undefined => {
  const text = rephrase.trim()
  if (text === '') return 'The rephrase is empty.'
  if (text.includes('\n')) return 'The rephrase has more than one line.'
  if (text === sentence.trim()) return 'The rephrase is the same as the sentence.'
  if (wordsOf(sentence).length < REPHRASE_MIN_WORDS) return 'The sentence is not long enough for a rephrase.'
  if (text.length > sentence.length * REPHRASE_GROWTH) return 'The rephrase is longer than the sentence.'
  if (/\]\(|https?:|^\s{0,3}(#|>|[-*+]\s|\d+[.)]\s|```|~~~|\|)/.test(text)) return 'The rephrase holds markup.'
  if (sentence.includes('\n')) return 'The sentence has more than one line.'
  if (/\]\(|https?:|^\s{0,3}(#|>|[-*+]\s|\d+[.)]\s|```|~~~|\|)|[<>]/.test(sentence)) return 'The sentence holds markup.'
  const before = spans(sentence)
  const after = spans(text)
  if (!before.every(one => after.includes(one))) return 'The rephrase drops a code span.'
  if (!after.every(one => before.includes(one))) return 'The rephrase adds code.'
  return undefined
}

// Gives a reason when the note is not allowed in `paragraph`, else
// undefined. A note is allowed when it is one line of 160 characters or
// fewer, its quote is words of the paragraph, and no run of more than six
// consecutive words of the paragraph appears in it.
export const noteProblem = (raw: RawNote, paragraph: string): string | undefined => {
  const text = raw.text.trim()
  const quote = raw.quote.trim()
  if (text === '') return 'The note is empty.'
  if (text.length > NOTE_MAX) return `The note is longer than ${NOTE_MAX} characters.`
  if (text.includes('\n')) return 'The note has more than one line.'
  if (quote === '' || wordsOf(quote).length > QUOTE_WORDS) return `The quote is not 1 to ${QUOTE_WORDS} words.`
  if (!paragraph.includes(quote)) return 'The quote is not in the paragraph.'
  if (longestSharedRun(text, paragraph) > QUOTE_WORDS) return `The note quotes more than ${QUOTE_WORDS} words in a row.`
  return undefined
}

// Builds the note for `raw`, placed in `doc`, where the paragraph that the
// model read starts at `start`. Gives a reason when the note is refused.
export const makeNote = (
  id: string,
  raw: RawNote,
  doc: string,
  start: number,
): Note | string => {
  const end = paragraphAt(doc, start).end
  const paragraph = doc.slice(start, end)
  const problem = noteProblem(raw, paragraph)
  if (problem !== undefined) return problem
  const quote = raw.quote.trim()
  const qFrom = start + paragraph.indexOf(quote)
  const sentence = sentenceAround(doc, qFrom)
  const from = sentence?.start ?? qFrom
  const to = sentence?.end ?? qFrom + quote.length
  const note: Note = { id, text: raw.text.trim(), quote, from, to, qFrom, qTo: qFrom + quote.length }
  if (raw.kind !== undefined) note.kind = raw.kind
  const isLong = raw.kind === 'long' || raw.kind === 'run-on'
  if (isLong && sentence !== undefined && raw.rephrase !== undefined && rephraseProblem(raw.rephrase, doc.slice(from, to)) === undefined) {
    note.rephrase = raw.rephrase.trim()
  }
  return note
}

// One change of the text, in the coordinates of the text before it.
export type Delta = { from: number; to: number; length: number }

export const mapPos = (pos: number, deltas: Delta[]): number => {
  let shift = 0
  for (const d of deltas) if (d.to <= pos) shift += d.length - (d.to - d.from)
  return pos + shift
}

// True when a change touches the range, or ends or starts at its edge.
export const isEdited = (from: number, to: number, deltas: Delta[]): boolean =>
  deltas.some(d => d.from <= to && d.to >= from)

// Moves the notes through a change. A note whose sentence the change
// touches is dropped.
export const stepNotes = (notes: Note[], deltas: Delta[]): Note[] =>
  notes
    .filter(note => !isEdited(note.from, note.to, deltas))
    .map(note => ({
      ...note,
      from: mapPos(note.from, deltas),
      to: mapPos(note.to, deltas),
      qFrom: mapPos(note.qFrom, deltas),
      qTo: mapPos(note.qTo, deltas),
    }))

// Adds a note. The board holds at most `MAX_VISIBLE`, and the oldest goes
// first. A note with the same text as one on the board is not added.
export const addNote = (notes: Note[], note: Note): Note[] =>
  notes.some(one => one.text === note.text) ? notes : [...notes, note].slice(-MAX_VISIBLE)

export const dismissNote = (notes: Note[], id: string): Note[] => notes.filter(one => one.id !== id)

export type GateOptions = { minGapMs: number; windowMs: number; maxPerWindow: number }

export const GATE: GateOptions = { minGapMs: 8_000, windowMs: 10 * 60_000, maxPerWindow: 10 }

// The review rate limit. A request is allowed when none is in flight, the
// last request is old enough, and the window holds fewer than the maximum.
// A full board does not stop a request: the server then asks for links
// only.
export class NoteGate {
  private times: number[] = []
  private busy = false
  constructor(private readonly options: GateOptions = GATE) {}

  canAsk(now: number): boolean {
    this.times = this.times.filter(t => now - t < this.options.windowMs)
    if (this.busy) return false
    const last = this.times[this.times.length - 1]
    if (last !== undefined && now - last < this.options.minGapMs) return false
    return this.times.length < this.options.maxPerWindow
  }

  start(now: number): void {
    this.times.push(now)
    this.busy = true
  }

  finish(): void {
    this.busy = false
  }
}
