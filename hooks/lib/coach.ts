// The coach caret. It is a pure state machine that the editor runs on its
// frame clock. The hooks module never moves it: it gives the editor a note
// in the props, and the coach caret reads its way to that note.
//
// The moves:
//   trail  While keys come, the coach caret stays at the start of the
//          sentence where the keys began. It does not move.
//   read   After a pause, it glides one sentence at a time toward the
//          note, or to the end of the text when there is no note.
//   stop   It stops on the note's span. The editor marks the span and
//          shows the note on the line below.
//   offer  A stop whose note has a fix or a question. The accept key
//          applies the fix. The go key opens a line for the answer.
//   wait   It sits after the end of the text.

import { findQuote, isQuoteAt, sentenceAt, sentences, sentenceStart } from './text'

import type { Note } from '../../types'

export type { Note }

export type CoachMode = 'trail' | 'read' | 'stop' | 'offer' | 'wait'

export type Timing = {
  // How long no key comes before the coach caret starts to read.
  pauseMs: number
  // How long the coach caret stays on each sentence while it reads.
  readMs: number
}

export const TIMING: Timing = { pauseMs: 1500, readMs: 150 }

export type Coach = {
  mode: CoachMode
  at: number
  // The offset that a read goes to.
  target: number
  nextStep: number
  lastKey: number
  note: Note | null
  // The ids of notes that Ryan accepted or dismissed.
  done: string[]
}

// Starts the coach caret at the start of the text. After a pause, it reads
// the text from the start.
export const startCoach = (text: string, now: number, timing: Timing): Coach => ({
  mode: 'read',
  at: 0,
  target: text.length,
  nextStep: now + timing.pauseMs,
  lastKey: now,
  note: null,
  done: [],
})

// Takes a note from the props. A note that Ryan has handled, or one whose
// quote is not in the text, is ignored. The note goes to the match of its
// quote nearest to its span. A new note while the coach caret waits or
// reads sends it to that note.
export const takeNote = (
  coach: Coach,
  note: Note | null | undefined,
  text: string,
  now: number,
): Coach => {
  if (note === null || note === undefined) {
    return coach.note === null ? coach : { ...coach, note: null }
  }
  if (coach.done.includes(note.id)) return coach
  if (coach.note?.id === note.id) return coach
  const anchored = anchor(note, text)
  if (anchored === null) return coach
  const next = { ...coach, note: anchored }
  if (coach.mode === 'trail') return next
  return { ...next, mode: 'read', target: note.from, nextStep: now }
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

// Keeps the coach caret and the note on the same characters after an edit
// that replaced `from`..`to` with `length` characters to make `text`. An
// edit that changes the note's quote, or adds letters to a word at its
// ends, drops the note and marks it as handled, so that the props do not
// give it again.
export const shift = (
  coach: Coach,
  from: number,
  to: number,
  length: number,
  text: string,
): Coach => {
  const delta = length - (to - from)
  const move = (at: number) => (at >= to ? at + delta : at > from ? from : at)
  const moved = { ...coach, at: move(coach.at), target: move(coach.target) }
  const note = coach.note
  if (note === null) return moved
  const start = move(note.from)
  const quote = note.quote ?? ''
  if (isQuoteAt(text, quote, start)) {
    return { ...moved, note: { ...note, from: start, to: start + quote.length } }
  }
  return { ...moved, note: null, done: [...coach.done, note.id].slice(-50) }
}

// Records a key. The first key after a pause puts the coach caret at the
// start of the sentence that holds Ryan's caret. Later keys do not move it.
export const onKey = (
  coach: Coach,
  text: string,
  caret: number,
  now: number,
): Coach => {
  const isHolding = coach.mode === 'trail'
  return {
    ...coach,
    mode: 'trail',
    at: isHolding ? Math.min(coach.at, text.length) : sentenceStart(text, caret),
    lastKey: now,
  }
}

// Marks the note as handled. The coach caret goes back to waiting.
export const finishNote = (coach: Coach, text: string): Coach => ({
  ...coach,
  mode: 'wait',
  at: text.length,
  done:
    coach.note === null ? coach.done : [...coach.done, coach.note.id].slice(-50),
  note: null,
})

// Moves the coach caret on the frame clock. Gives the same object when
// nothing changed, so the editor can skip a redraw.
export const tick = (
  coach: Coach,
  text: string,
  now: number,
  timing: Timing,
  isMotionReduced: boolean,
): Coach => {
  if (coach.mode === 'trail') {
    if (now - coach.lastKey < timing.pauseMs) return coach
    const target = coach.note !== null ? coach.note.from : text.length
    if (isMotionReduced) return arrive({ ...coach, target }, text)
    return { ...coach, mode: 'read', target, nextStep: now + timing.readMs }
  }
  if (coach.mode !== 'read') return coach
  if (isMotionReduced) return arrive(coach, text)
  if (now < coach.nextStep) return coach
  const list = sentences(text)
  const here = sentenceAt(list, coach.at)
  const there = sentenceAt(list, coach.target)
  if (here === there) return arrive(coach, text)
  const step = here < there ? here + 1 : here - 1
  const at = list[step]?.start ?? text.length
  return { ...coach, at, nextStep: now + timing.readMs }
}

const arrive = (coach: Coach, text: string): Coach => {
  const note = coach.note
  if (note === null) {
    return { ...coach, mode: 'wait', at: text.length }
  }
  const mode = note.fix !== undefined || note.ask !== undefined ? 'offer' : 'stop'
  return { ...coach, mode, at: note.from }
}
