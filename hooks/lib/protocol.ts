// The data that goes between the hooks module and the editor: the editor's
// props, and the messages that the editor posts.

import type { Note } from './coach'

// The editor commands. Each value is a key name with optional `ctrl+`,
// `meta+` and `shift+` prefixes, as in `ctrl+a` or `pagedown`.
export type KeyMap = {
  accept: string
  dismiss: string
  go: string
  undo: string
  redo: string
  focus: string
  next: string
  previous: string
}

// Escape, ctrl+c, ctrl+d, ctrl+o, ctrl+t and ctrl+x never reach the
// editor, and Tab does not reach it in a full pane.
export const KEYS: KeyMap = {
  accept: 'ctrl+a',
  dismiss: 'ctrl+n',
  go: 'ctrl+g',
  undo: 'ctrl+z',
  redo: 'ctrl+y',
  focus: 'ctrl+f',
  next: 'pagedown',
  previous: 'pageup',
}

export type EditorProps = {
  // A new value makes the editor load `doc` and `kinds` again. The same
  // value keeps the editor's own text.
  docId: string
  doc: string
  kinds: string
  coach: { note: Note | null; question: string | null }
  keys: KeyMap
  // The id of the last event that the hooks module took in. The editor
  // sends each event again until it sees its id here.
  ack: number
  // When true, the editor sends a record of each key and draw time.
  trace: boolean
}

export type EditorEvent =
  | { id: number; type: 'note'; note: string; action: 'accept' | 'dismiss' | 'go' }
  | { id: number; type: 'section'; way: -1 | 1 }
  | { id: number; type: 'focus' }

// One key as the editor got it, for the trace.
export type TraceEntry = {
  // The key name, cut to 24 characters.
  key: string
  // The count of characters in the key name.
  length: number
  mods: string
  // Milliseconds since the key before, on the editor's frame clock.
  gap: number
  verdict: 'text' | 'command' | 'move' | 'multi' | 'burst' | 'locked' | 'ignored'
  // Milliseconds from the key to the editor's next draw, where the
  // surface has `performance.now()`.
  draw?: number
}

// The editor posts one message at most each 50 ms. It holds the text and
// every event that the hooks module has not taken in.
export type SyncMessage = {
  type: 'sync'
  docId: string
  text: string
  kinds: string
  events: EditorEvent[]
  trace: TraceEntry[]
}

export const isSyncMessage = (data: unknown): data is SyncMessage => {
  if (typeof data !== 'object' || data === null) return false
  const m = data as Record<string, unknown>
  return (
    m.type === 'sync' &&
    typeof m.docId === 'string' &&
    typeof m.text === 'string' &&
    typeof m.kinds === 'string' &&
    m.text.length === m.kinds.length &&
    Array.isArray(m.events) &&
    Array.isArray(m.trace)
  )
}

// True when the key event matches a key name such as `ctrl+a`.
export const matches = (
  name: string,
  e: { key: string; ctrl?: boolean; meta?: boolean; shift?: boolean },
): boolean => {
  const parts = name.toLowerCase().split('+')
  const key = parts.pop() ?? ''
  const want = new Set(parts)
  return (
    e.key.toLowerCase() === key &&
    (e.ctrl === true) === want.has('ctrl') &&
    (e.meta === true) === want.has('meta') &&
    (e.shift === true) === want.has('shift')
  )
}
