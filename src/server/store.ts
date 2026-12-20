// The draft of one document, kept on disk. There is one file for each
// document, named from the path of the document, so that two documents
// never share a draft. The draft file is a copy that lets the person leave
// and come back. It is never the document file: only a save writes that.

import fs from 'node:fs'
import path from 'node:path'

import { draftName, hashText } from '../../lib/paths'
import type { Brief, TopicStatus } from '../../lib/types'

export type Draft = {
  abs: string
  // The hash of the document file when the draft began. The draft is
  // stale when the file has another hash now.
  baseHash: string
  text: string
  brief: Brief
  statuses: TopicStatus[]
  skippedQuestions: string[]
  // The names that the coach already offered as a link.
  tried: string[]
  // The blocks that the accept key inserted. A draft from before this field has none.
  scaffolds?: string[]
}

export const draftFile = (dir: string, abs: string): string => path.join(dir, 'docs', `${draftName(abs)}.json`)

const isDraft = (value: unknown): value is Draft => {
  if (typeof value !== 'object' || value === null) return false
  const draft = value as Record<string, unknown>
  return (
    typeof draft.abs === 'string' &&
    typeof draft.baseHash === 'string' &&
    typeof draft.text === 'string' &&
    Array.isArray(draft.statuses) &&
    Array.isArray(draft.skippedQuestions) &&
    Array.isArray(draft.tried)
  )
}

// Reads the draft of a document. Gives undefined when there is none, when
// it is damaged, or when the document file changed since the draft began.
export const readDraft = (dir: string, abs: string, fileText: string | null): Draft | undefined => {
  try {
    const value: unknown = JSON.parse(fs.readFileSync(draftFile(dir, abs), 'utf8'))
    if (!isDraft(value) || value.abs !== abs) return undefined
    if (value.baseHash !== hashText(fileText ?? '')) return undefined
    return value
  } catch {
    return undefined
  }
}

export const writeDraft = (dir: string, draft: Draft): void => {
  const file = draftFile(dir, draft.abs)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = `${file}.tmp`
  fs.writeFileSync(temp, JSON.stringify(draft))
  fs.renameSync(temp, file)
}
