// The data that goes between the hooks module and the editor: the editor's
// props, and the messages that the editor posts.

import type { Link } from '../../types'
import type { Note } from './coach'

// The editor commands. Each value is one or more key names, with a space
// between them. A key name has optional `ctrl+`, `meta+` and `shift+`
// prefixes, as in `ctrl+a` or `pagedown`. The help lines show the first.
export type KeyMap = {
  accept: string
  dismiss: string
  undo: string
  redo: string
  next: string
  previous: string
  mode: string
}

// Escape, ctrl+c, ctrl+d, ctrl+o, ctrl+t and ctrl+x never reach the
// editor, and Tab does not reach it in a full pane. On the terminal,
// ctrl+z stops Claude Code, so undo is ctrl+u. The desktop app sends
// cmd as meta. Each map has the keys of the other, so that a key that
// one surface keeps has a second key.
export const KEYS: KeyMap = {
  accept: 'ctrl+a tab',
  dismiss: 'ctrl+n meta+.',
  undo: 'ctrl+u meta+z',
  redo: 'ctrl+y meta+shift+z',
  next: 'pagedown meta+]',
  previous: 'pageup meta+[',
  mode: 'ctrl+r',
}

// The keys on the desktop app: the Mac keys first.
export const DESKTOP_KEYS: KeyMap = {
  accept: 'tab ctrl+a',
  dismiss: 'meta+. ctrl+n',
  undo: 'meta+z ctrl+u',
  redo: 'meta+shift+z ctrl+y',
  next: 'meta+] pagedown',
  previous: 'meta+[ pageup',
  mode: 'ctrl+r',
}

export type EditorProps = {
  // A new value makes the editor load `doc` and `kinds` again. The same
  // value keeps the editor's own text.
  docId: string
  doc: string
  kinds: string
  // `isRevise` is true in the revise mode. Then the editor shows the note
  // above the text.
  coach: { note: Note | null; isRevise: boolean }
  // Checked links for the current section. The editor puts each quote in a
  // Markdown link once the caret is away from it.
  links: Link[]
  keys: KeyMap
  // The id of the last event that the hooks module took in. The editor
  // sends each event again until it sees its id here.
  ack: number
  // When true, the editor sends a record of each key and draw time.
  trace: boolean
  // When true, the editor draws only the rows that fit in its region and
  // scrolls to keep the caret in view. The terminal sets it. On another
  // surface the editor draws all rows and the pane scrolls.
  isWindowed: boolean
  // When true, the editor draws in the desktop look: the body face, a thin
  // caret, and the note in a card. Otherwise it draws a grid of cells.
  isRich: boolean
}

export type EditorEvent =
  | { id: number; type: 'note'; note: string; action: 'accept' | 'dismiss' | 'go' }
  | { id: number; type: 'section'; way: -1 | 1 }
  // The mode key: change between questions and notes.
  | { id: number; type: 'mode' }
  // The dismiss key with no note on the text: ask a different question.
  | { id: number; type: 'skip' }

// One key as the editor got it, for the trace.
export type TraceEntry = {
  // The key name, cut to 24 characters.
  key: string
  // The count of characters in the key name.
  length: number
  mods: string
  // Milliseconds since the key before, on the editor's frame clock.
  gap: number
  verdict: 'text' | 'command' | 'move' | 'multi' | 'burst' | 'locked' | 'ignored' | 'start' | 'note' | 'link'
  // What a command did, such as `accept: no fix`, or what the editor took
  // in, such as a new note.
  did?: string
  // The mode of the coach when the key came.
  coach?: string
  // The text that the key removed and added at `at`, each cut to 60
  // characters.
  change?: { at: number; removed: string; added: string }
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

// Gives the first key name of a KeyMap value, for a help line.
// The desktop app sends cmd as meta, so the label says cmd.
export const keyLabel = (names: string): string => (names.trim().split(/\s+/)[0] ?? '').replace(/^meta\+/, 'cmd+')

// True when the key event matches one of the key names in `names`, such
// as `ctrl+u meta+z`.
export const matches = (
  names: string,
  e: { key: string; ctrl?: boolean; meta?: boolean; shift?: boolean },
): boolean => names.trim().split(/\s+/).some(name => matchesOne(name, e))

const matchesOne = (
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
