// Stale blocks: a block of code or a diagram that the accept key inserted
// from a file of the repository, when that file has changed since. The
// check compares the block with the current text of the file. The accept
// key may offer the new verbatim part of the file as a replacement.

import { codeBlock, isDrawnFrom, isQuoted, mermaidBlock } from './brief'
import { NOTE_MAX } from './notes'
import type { Brief } from './types'

export type Block = { kind: 'code' | 'mermaid'; lang: string; text: string }

// The file that a block came from. `source` is the path as the brief gives
// it, for the text of a note. `file` is the absolute path, which stays
// correct when the session changes its folder.
export type Origin = { source: string; file: string }

export type Tracked = Block & Origin

export const BLOCKS_MAX = 20

// The fenced blocks of the text that the accept key inserted.
export const insertedBlocks = (scaffolds: string[]): Block[] => {
  const found: Block[] = []
  for (const text of scaffolds) {
    for (const one of text.matchAll(/^```([\w+-]*)\n([\s\S]*?)\n```$/gm)) {
      const lang = one[1] ?? ''
      const code = one[2] ?? ''
      if (code.trim() === '') continue
      found.push({ kind: lang === 'mermaid' ? 'mermaid' : 'code', lang, text: code })
    }
  }
  return found.slice(0, BLOCKS_MAX)
}

// The block as it stands in the draft.
export const blockText = (block: Block): string =>
  block.kind === 'mermaid' ? mermaidBlock(block.text) : codeBlock({ lang: block.lang, text: block.text })

// Finds the source file of each block. A block that the brief gave has the
// file of its topic, and `files` maps the source of a topic to its absolute
// path. A block that a refresh put in place of one has the file in `known`,
// a map from the block's text to its file. A block with no file is left out.
export const trackBlocks = (
  blocks: Block[],
  brief: Brief,
  files: Record<string, string>,
  known: Record<string, Origin>,
): Tracked[] => {
  const tracked: Tracked[] = []
  for (const block of blocks) {
    const topic = brief.topics.find(one => (block.kind === 'mermaid' ? one.mermaid === block.text : one.code?.text === block.text))
    const source = topic?.source
    const file = source === undefined ? undefined : files[source]
    const origin = source !== undefined && file !== undefined ? { source, file } : known[block.text]
    if (origin !== undefined) tracked.push({ ...block, ...origin })
  }
  return tracked
}

const lines = (text: string): string[] => text.replace(/\r\n/g, '\n').split('\n')

// Gives the part of `current` that starts at the first line of `code` and
// ends at its last line, when both lines are still in the file and the part
// is not much longer than `code`. The part is verbatim, so it is a part of
// the file.
export const refreshOf = (code: string, current: string): string | undefined => {
  const old = lines(code).filter(one => one.trim() !== '')
  const first = old[0]?.trim()
  const last = old[old.length - 1]?.trim()
  if (old.length < 2 || first === undefined || last === undefined) return undefined
  const now = lines(current)
  const start = now.findIndex(one => one.trim() === first)
  if (start < 0) return undefined
  const end = now.findIndex((one, index) => index > start && one.trim() === last)
  if (end < 0 || end - start + 1 > old.length * 2 + 10) return undefined
  const part = now.slice(start, end + 1).join('\n')
  return part.trim() === '' || part === code ? undefined : part
}

// How a block stands against its file: `undefined` when the block still
// matches, else the file is gone or has changed, with a replacement when one
// can be found.
export type Staleness = { block: string; source: string; isGone: boolean; fresh?: string }

export const staleOf = (tracked: Tracked, current: string | undefined): Staleness | undefined => {
  const block = blockText(tracked)
  if (current === undefined) return { block, source: tracked.source, isGone: true }
  const isCurrent = tracked.kind === 'mermaid' ? isDrawnFrom(tracked.text, current) : isQuoted(tracked.text, current)
  if (isCurrent) return undefined
  const fresh = tracked.kind === 'code' ? refreshOf(tracked.text, current) : undefined
  return { block, source: tracked.source, isGone: false, ...(fresh === undefined ? {} : { fresh: codeBlock({ lang: tracked.lang, text: fresh }) }) }
}

// The text of the note on a stale block.
export const staleNoteText = (stale: Pick<Staleness, 'source' | 'isGone'>): string => {
  const name = stale.source.length > 80 ? `...${stale.source.slice(-77)}` : stale.source
  const text = stale.isGone ? `The file \`${name}\` is gone, and this block came from it.` : `This block came from \`${name}\`, and that file has changed since.`
  return text.length <= NOTE_MAX ? text : text.slice(0, NOTE_MAX)
}
