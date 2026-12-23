// The spool: the files that the hooks module and the editor server
// exchange. The hooks module has no network, and the server has no model.
// Each side writes a request file in `spool/<session id>/` and reads the
// answer file of the other.

import type { Staleness, Tracked } from './fresh'
import type { Brief } from './types'
import type { RawLink } from './links'
import type { RawNote } from './notes'
import type { ResearchNote, Snippet } from './research'

// A request to open a doc. The hooks module writes it after it checked
// the path and the brief.
export type OpenRequest = {
  // The path as the model gave it.
  path: string
  // The absolute path of the file, with symbolic links followed.
  abs: string
  brief: Brief
  // The absolute path of the source of each topic, by the source as the
  // brief gives it.
  files: Record<string, string>
  // The text of the file, or null when the file does not exist yet.
  text: string | null
  // The words of the word list of the repository, or none.
  words: string[]
}

export type OpenAnswer = { url: string } | { error: string }

export type Request =
  // `known` holds the facts that research confirmed.
  | { id: string; kind: 'coverage'; brief: Brief; text: string; known?: string[] }
  | { id: string; kind: 'rework'; brief: Brief; text: string }
  | {
      id: string
      kind: 'review'
      abs: string
      brief: Brief
      paragraph: string
      before: string
      linked: string[]
      // The headings of the doc, for links to a section.
      headings: { text: string; slug: string }[]
      // False when the board of notes is full: the coach then reads for links only.
      wantNotes: boolean
      // False for a paragraph that holds only a block that the plugin
      // inserted: the claim check skips it.
      checkClaims: boolean
      known?: string[]
    }
  // The known links of the brief over the whole draft, without the model.
  | {
      id: string
      kind: 'links'
      abs: string
      brief: Brief
      text: string
      linked: string[]
      headings: { text: string; slug: string }[]
    }
  | { id: string; kind: 'fresh'; abs: string; blocks: Tracked[] }
  | { id: string; kind: 'save'; abs: string; text: string }
  // Checks one section of the draft against the repositories and the web.
  | { id: string; kind: 'research'; abs: string; brief: Brief; heading: string; section: string; known: string[]; web: boolean }
  // Adds one word to the word list of the repository that holds the doc.
  | { id: string; kind: 'word'; abs: string; word: string }

export type Answer =
  | { id: string; ok: false; error: string }
  | { id: string; ok: true; kind: 'coverage'; topics: unknown[] }
  | { id: string; ok: true; kind: 'rework'; rework: unknown }
  | { id: string; ok: true; kind: 'review'; notes: RawNote[]; links: RawLink[] }
  | { id: string; ok: true; kind: 'links'; links: RawLink[] }
  | { id: string; ok: true; kind: 'fresh'; stale: Staleness[] }
  | { id: string; ok: true; kind: 'research'; notes: ResearchNote[]; facts: string[]; snippets: Snippet[] }
  | { id: string; ok: true; kind: 'save' }
  | { id: string; ok: true; kind: 'word'; words: string[] }

export const spoolDir = (root: string, session: string): string => `${root}/spool/${session}`
