// The draft of one document: the text in the editor and the coverage state
// of each topic. The editor server keeps it, and `src/server/store.ts`
// writes it to disk.

import { initStatuses, markHeadings } from './coverage'
import { hashText } from './paths'
import { keysOf, withoutDocFacts, type Snippet } from './research'
import type { Brief, TopicStatus } from './types'

export type Draft = {
  abs: string
  // The hash of the document file when the draft began. The draft is
  // stale when the file has another hash now.
  baseHash: string
  text: string
  brief: Brief
  statuses: TopicStatus[]
  skippedQuestions: string[]
  // The names of link suggestions that the person dismissed. A suggestion
  // that only showed is not here, so it shows again after a reload. A draft
  // from before this field has none; its old `tried` list mixed shown and
  // dismissed names and is dropped.
  dismissed: string[]
  // The blocks that the accept key inserted. A draft from before this field has none.
  scaffolds?: string[]
  // The facts that research confirmed, each with its source.
  facts?: string[]
  // The blocks of code that research found.
  snippets?: Snippet[]
  // True after the person turned web search on in the editor.
  web?: boolean
  // The keys of the sections that research read, or that were in the text
  // when the draft began.
  researched?: string[]
}

// Tells if the document file has the same text as when the draft began.
export const isFresh = (draft: Draft, fileText: string | null): boolean => draft.baseHash === hashText(fileText ?? '')

// Makes the draft that the editor opens with. It keeps `kept` only when the
// file did not change since `kept` began. When the file changed outside the
// editor, the draft starts again from the file: the statuses, the skipped
// topics, and the scaffolds of the old text do not apply to the new text.
// A kept fact whose source is the doc itself goes, and research then reads
// each section again, because the plan skips a statement that a fact confirms.
export const startDraft = (abs: string, brief: Brief, fileText: string | null, kept: Draft | undefined): Draft => {
  const base = kept !== undefined && isFresh(kept, fileText) ? kept : undefined
  const text = base?.text ?? fileText ?? ''
  const keptFacts = base?.facts ?? []
  const facts = withoutDocFacts(keptFacts, abs)
  return {
    abs,
    baseHash: hashText(fileText ?? ''),
    text,
    brief,
    statuses: markHeadings(initStatuses(brief, base?.statuses ?? []), brief, text),
    skippedQuestions: base?.skippedQuestions ?? [],
    dismissed: base?.dismissed ?? [],
    scaffolds: base?.scaffolds ?? [],
    facts,
    snippets: base?.snippets ?? [],
    web: base?.web === true,
    researched: facts.length < keptFacts.length ? [] : (base?.researched ?? keysOf(text)),
  }
}
