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
//   wait   It sits after the end of the text. A question, if there is
//          one, shows there in gray until the next key.

import { sentenceAt, sentences, sentenceStart } from './text'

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
  isQuestionShown: boolean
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
  isQuestionShown: true,
})

// Takes a note from the props. A note that Ryan has handled, or one whose
// span is not in the text, is ignored. A new note while the coach caret
// waits or reads sends it to that note.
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
  if (note.from < 0 || note.to > text.length || note.from >= note.to) {
    return coach
  }
  const next = { ...coach, note }
  if (coach.mode === 'trail') return next
  return { ...next, mode: 'read', target: note.from, nextStep: now }
}

// Keeps the coach caret and the note on the same characters after an edit
// that replaced `from`..`to` with `length` characters. An edit inside the
// note's span drops the note.
export const shift = (
  coach: Coach,
  from: number,
  to: number,
  length: number,
): Coach => {
  const delta = length - (to - from)
  const move = (at: number) => (at >= to ? at + delta : at > from ? from : at)
  let note = coach.note
  if (note !== null) {
    if (from < note.to && to > note.from) note = null
    else if (from === to && from > note.from && from < note.to) note = null
    else note = { ...note, from: move(note.from), to: move(note.to) }
  }
  return { ...coach, at: move(coach.at), target: move(coach.target), note }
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
    isQuestionShown: false,
  }
}

// Marks the note as handled. The coach caret goes back to waiting and
// shows the question, if there is one.
export const finishNote = (coach: Coach, text: string, question: string | null): Coach => ({
  ...coach,
  mode: 'wait',
  at: text.length,
  done:
    coach.note === null ? coach.done : [...coach.done, coach.note.id].slice(-50),
  note: null,
  isQuestionShown: question !== null,
})

// Takes a new question from the props. While the coach caret waits, a new
// question shows at once.
export const takeQuestion = (coach: Coach, question: string | null): Coach =>
  question !== null && coach.mode === 'wait' && !coach.isQuestionShown
    ? { ...coach, isQuestionShown: true }
    : coach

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
    return { ...coach, mode: 'wait', at: text.length, isQuestionShown: true }
  }
  const mode = note.fix !== undefined || note.ask !== undefined ? 'offer' : 'stop'
  return { ...coach, mode, at: note.from }
}
