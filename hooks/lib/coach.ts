// The coach. It is a pure state machine that the editor runs on its frame
// clock. The hooks module gives the editor a note in the props, and the
// coach decides when the note shows.
//
// The modes:
//   trail  Keys come and no note shows. A note that comes now waits for
//          a pause.
//   stop   The note shows. The editor underlines its span and shows the
//          note above the text. It stays while keys come.
//   offer  A stop whose note has a fix or a question. The accept key
//          applies the fix, or opens a line for the answer.
//   wait   No note shows.

import { findQuote, isQuoteAt } from './text'

import type { Note } from '../../types'

export type { Note }

export type CoachMode = 'trail' | 'stop' | 'offer' | 'wait'

export type Timing = {
  // How long no key comes before a note shows.
  pauseMs: number
}

export const TIMING: Timing = { pauseMs: 1500 }

export type Coach = {
  mode: CoachMode
  lastKey: number
  note: Note | null
  // The ids of notes that Ryan accepted or dismissed.
  done: string[]
}

// Starts the coach with no note.
export const startCoach = (now: number): Coach => ({
  mode: 'wait',
  lastKey: now,
  note: null,
  done: [],
})

// Takes a note from the props. A note that Ryan has handled, or one whose
// quote is not in the text, is ignored. The note goes to the match of its
// quote nearest to its span. A new note shows at once, unless keys come.
export const takeNote = (
  coach: Coach,
  note: Note | null | undefined,
  text: string,
): Coach => {
  if (note === null || note === undefined) {
    return coach.note === null ? coach : { ...coach, note: null }
  }
  if (coach.done.includes(note.id)) return coach
  if (coach.note?.id === note.id) return coach
  const anchored = anchor(note, text)
  if (anchored === null) return coach
  const next = { ...coach, note: anchored }
  return coach.mode === 'trail' ? next : show(next)
}

// Gives the note with its span on its quote in `text`, or null when the
// quote is not there. A note with no quote takes the text of its span.
const anchor = (note: Note, text: string): Note | null => {
  if (note.quote === undefined) {
    if (note.from < 0 || note.to > text.length || note.from >= note.to) return null
    return { ...note, quote: text.slice(note.from, note.to) }
  }
  const from = findQuote(text, note.quote, note.from)
  return from < 0 ? null : { ...note, from, to: from + note.quote.length }
}

// Keeps the note on the same characters after an edit that replaced
// `from`..`to` with `length` characters to make `text`. An edit that
// changes the note's quote, or adds letters to a word at its ends, drops
// the note and marks it as handled, so that the props do not give it
// again.
export const shift = (
  coach: Coach,
  from: number,
  to: number,
  length: number,
  text: string,
): Coach => {
  const note = coach.note
  if (note === null) return coach
  const delta = length - (to - from)
  const start = note.from >= to ? note.from + delta : note.from > from ? from : note.from
  const quote = note.quote ?? ''
  if (isQuoteAt(text, quote, start)) {
    return { ...coach, note: { ...note, from: start, to: start + quote.length } }
  }
  return { ...coach, note: null, done: [...coach.done, note.id].slice(-50) }
}

// Records a key. A note that shows stays.
export const onKey = (coach: Coach, now: number): Coach => {
  const isShown = coach.mode === 'stop' || coach.mode === 'offer'
  return { ...coach, mode: isShown ? coach.mode : 'trail', lastKey: now }
}

// Marks the note as handled.
export const finishNote = (coach: Coach): Coach => ({
  ...coach,
  mode: 'wait',
  done:
    coach.note === null ? coach.done : [...coach.done, coach.note.id].slice(-50),
  note: null,
})

// Shows the note after a pause in the keys. Gives the same object when
// nothing changed, so the editor can skip a redraw.
export const tick = (coach: Coach, now: number, timing: Timing): Coach => {
  if (coach.mode !== 'trail') return coach
  if (now - coach.lastKey < timing.pauseMs) return coach
  return show(coach)
}

const show = (coach: Coach): Coach => {
  const note = coach.note
  if (note === null) return { ...coach, mode: 'wait' }
  const mode = note.fix !== undefined || note.ask !== undefined ? 'offer' : 'stop'
  return { ...coach, mode }
}
