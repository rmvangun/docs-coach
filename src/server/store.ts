// The draft of one document, kept on disk. There is one file for each
// document, named from the path of the document, so that two documents
// never share a draft. The draft file is a copy that lets the person leave
// and come back. It is never the document file: only a save writes that.

import fs from 'node:fs'
import path from 'node:path'

import { isFresh, type Draft } from '../../lib/draft'
import { draftName } from '../../lib/paths'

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
    return isFresh(value, fileText) ? value : undefined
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
