// The editor's text buffer: the text, Ryan's caret, the selection, the
// provenance of each character, and Undo and Redo. Every function is pure
// and gives a new buffer.

// The provenance of one character, one letter per character in `kinds`:
// `t` typed, `d` dictated, `c` corrected (a coach fix that Ryan accepted),
// `l` the markup of a link that the coach added, and `-` for text that the
// file held before the editor opened it.
export type Kind = 't' | 'd' | 'c' | 'l' | '-'

export type ProvenanceKind = 'typed' | 'dictated' | 'corrected' | 'linked'

export type Span = { from: number; to: number; kind: ProvenanceKind }

type Snapshot = { text: string; kinds: string; caret: number; anchor: number }

export type Buffer = Snapshot & {
  // The column that up and down keep while they move through short lines.
  goal: number | undefined
  undo: Snapshot[]
  redo: Snapshot[]
  // True while the last edit was typing that a next key can join, so one
  // Undo removes a run of typed text and not one character.
  isJoinable: boolean
}

const UNDO_LIMIT = 200

export const createBuffer = (text: string, kinds?: string): Buffer => ({
  text,
  kinds:
    kinds !== undefined && kinds.length === text.length
      ? kinds
      : '-'.repeat(text.length),
  caret: text.length,
  anchor: text.length,
  goal: undefined,
  undo: [],
  redo: [],
  isJoinable: false,
})

export const selection = (b: Buffer): { from: number; to: number } => ({
  from: Math.min(b.caret, b.anchor),
  to: Math.max(b.caret, b.anchor),
})

export const hasSelection = (b: Buffer): boolean => b.caret !== b.anchor

const snap = (b: Buffer): Snapshot => ({
  text: b.text,
  kinds: b.kinds,
  caret: b.caret,
  anchor: b.anchor,
})

const pushUndo = (b: Buffer, isJoin: boolean): Snapshot[] =>
  isJoin && b.isJoinable ? b.undo : [...b.undo, snap(b)].slice(-UNDO_LIMIT)

// Replaces the selection (or inserts at the caret) with `text` of one
// provenance kind, and puts the caret after it.
export const insert = (b: Buffer, text: string, kind: Kind): Buffer => {
  const { from, to } = selection(b)
  const isWordEnd = /\s/.test(text)
  return {
    text: b.text.slice(0, from) + text + b.text.slice(to),
    kinds: b.kinds.slice(0, from) + kind.repeat(text.length) + b.kinds.slice(to),
    caret: from + text.length,
    anchor: from + text.length,
    goal: undefined,
    undo: pushUndo(b, from === to && !isWordEnd),
    redo: [],
    isJoinable: !isWordEnd,
  }
}

// Replaces the range `from`..`to` with `text`, and keeps Ryan's caret on
// the same character when the range is before it.
export const replaceRange = (
  b: Buffer,
  from: number,
  to: number,
  text: string,
  kind: Kind,
): Buffer => {
  const delta = text.length - (to - from)
  const move = (at: number) => (at >= to ? at + delta : at > from ? from : at)
  return {
    text: b.text.slice(0, from) + text + b.text.slice(to),
    kinds: b.kinds.slice(0, from) + kind.repeat(text.length) + b.kinds.slice(to),
    caret: move(b.caret),
    anchor: move(b.anchor),
    goal: undefined,
    undo: pushUndo(b, false),
    redo: [],
    isJoinable: false,
  }
}

// Puts `before` in front of the range `from`..`to` and `after` behind it,
// as one Undo step. The characters of the range keep their kinds, and the
// caret stays on the same character.
export const wrapRange = (
  b: Buffer,
  from: number,
  to: number,
  before: string,
  after: string,
  kind: Kind,
): Buffer => {
  const move = (at: number) =>
    at >= to ? at + before.length + after.length : at > from ? at + before.length : at
  return {
    text: b.text.slice(0, from) + before + b.text.slice(from, to) + after + b.text.slice(to),
    kinds:
      b.kinds.slice(0, from) +
      kind.repeat(before.length) +
      b.kinds.slice(from, to) +
      kind.repeat(after.length) +
      b.kinds.slice(to),
    caret: move(b.caret),
    anchor: move(b.anchor),
    goal: undefined,
    undo: pushUndo(b, false),
    redo: [],
    isJoinable: false,
  }
}

// Removes the selection, or the character before the caret (`back`) or
// after it (`forward`).
export const remove = (b: Buffer, way: 'back' | 'forward'): Buffer => {
  let { from, to } = selection(b)
  if (from === to) {
    if (way === 'back') from = Math.max(0, from - charWidthBefore(b.text, from))
    else to = Math.min(b.text.length, to + charWidthAfter(b.text, to))
  }
  if (from === to) return b
  return {
    text: b.text.slice(0, from) + b.text.slice(to),
    kinds: b.kinds.slice(0, from) + b.kinds.slice(to),
    caret: from,
    anchor: from,
    goal: undefined,
    undo: pushUndo(b, false),
    redo: [],
    isJoinable: false,
  }
}

// Removes `count` characters before the caret. The gate uses this to take
// back the start of a burst that it accepted before it saw the burst.
export const takeBack = (b: Buffer, count: number): Buffer => {
  const from = Math.max(0, b.caret - count)
  if (from === b.caret) return b
  return {
    ...b,
    text: b.text.slice(0, from) + b.text.slice(b.caret),
    kinds: b.kinds.slice(0, from) + b.kinds.slice(b.caret),
    caret: from,
    anchor: from,
    goal: undefined,
  }
}

export const undo = (b: Buffer): Buffer => {
  const last = b.undo[b.undo.length - 1]
  if (last === undefined) return b
  return {
    ...last,
    goal: undefined,
    undo: b.undo.slice(0, -1),
    redo: [...b.redo, snap(b)],
    isJoinable: false,
  }
}

export const redo = (b: Buffer): Buffer => {
  const next = b.redo[b.redo.length - 1]
  if (next === undefined) return b
  return {
    ...next,
    goal: undefined,
    undo: [...b.undo, snap(b)],
    redo: b.redo.slice(0, -1),
    isJoinable: false,
  }
}

// Moves the caret to `at`. With `isExtend`, the anchor stays and the
// selection grows or shrinks.
export const moveTo = (
  b: Buffer,
  at: number,
  isExtend: boolean,
  goal?: number,
): Buffer => {
  const caret = Math.max(0, Math.min(b.text.length, at))
  return {
    ...b,
    caret,
    anchor: isExtend ? b.anchor : caret,
    goal,
    isJoinable: false,
  }
}

export const left = (b: Buffer, isExtend: boolean): Buffer =>
  !isExtend && hasSelection(b)
    ? moveTo(b, selection(b).from, false)
    : moveTo(b, b.caret - charWidthBefore(b.text, b.caret), isExtend)

export const right = (b: Buffer, isExtend: boolean): Buffer =>
  !isExtend && hasSelection(b)
    ? moveTo(b, selection(b).to, false)
    : moveTo(b, b.caret + charWidthAfter(b.text, b.caret), isExtend)

// Moves the caret back to the start of the word before it.
export const wordLeft = (b: Buffer, isExtend: boolean): Buffer => {
  let at = b.caret
  while (at > 0 && /\s/.test(b.text[at - 1] ?? '')) at--
  while (at > 0 && !/\s/.test(b.text[at - 1] ?? '')) at--
  return moveTo(b, at, isExtend)
}

// Moves the caret on to the end of the word after it.
export const wordRight = (b: Buffer, isExtend: boolean): Buffer => {
  let at = b.caret
  while (at < b.text.length && /\s/.test(b.text[at] ?? '')) at++
  while (at < b.text.length && !/\s/.test(b.text[at] ?? '')) at++
  return moveTo(b, at, isExtend)
}

// Selects the word at `at`: the run of characters that are not space
// around it.
export const selectWord = (b: Buffer, at: number): Buffer => {
  let from = Math.max(0, Math.min(b.text.length, at))
  let to = from
  while (from > 0 && !/\s/.test(b.text[from - 1] ?? '')) from--
  while (to < b.text.length && !/\s/.test(b.text[to] ?? '')) to++
  return { ...b, anchor: from, caret: to, goal: undefined, isJoinable: false }
}

export const selectAll = (b: Buffer): Buffer => ({
  ...b,
  anchor: 0,
  caret: b.text.length,
  goal: undefined,
  isJoinable: false,
})

// Gives the provenance spans of the text: one span for each run of
// characters of one kind that the editor took in. Text that the file held
// before has no span.
export const spans = (b: Pick<Buffer, 'kinds'>): Span[] => {
  const found: Span[] = []
  let at = 0
  while (at < b.kinds.length) {
    const kind = b.kinds[at] as Kind
    let end = at + 1
    while (end < b.kinds.length && b.kinds[end] === kind) end++
    const name = KIND_NAMES[kind]
    if (name !== undefined) found.push({ from: at, to: end, kind: name })
    at = end
  }
  return found
}

const KIND_NAMES: Record<Kind, ProvenanceKind | undefined> = {
  t: 'typed',
  d: 'dictated',
  c: 'corrected',
  l: 'linked',
  '-': undefined,
}

const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff
const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff

const charWidthBefore = (text: string, at: number): number =>
  at >= 2 &&
  isLowSurrogate(text.charCodeAt(at - 1)) &&
  isHighSurrogate(text.charCodeAt(at - 2))
    ? 2
    : 1

const charWidthAfter = (text: string, at: number): number =>
  isHighSurrogate(text.charCodeAt(at)) && isLowSurrogate(text.charCodeAt(at + 1))
    ? 2
    : 1
