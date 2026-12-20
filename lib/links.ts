// Links: the one change to the text that the editor makes without the
// accept key. The editor puts the person's own words in a Markdown link
// and adds no other words. This module checks the model's candidates and
// builds the two small edits that make a link.

import { isWordChar, wordsOf } from './text'

export const LINK_WORDS = 6
export const LINK_MAX = 5

export const isUrl = (url: string): boolean => /^https?:\/\/[^\s()<>]+$/.test(url)

// A path from the doc's folder, with no parent step and no scheme.
export const isLocalPath = (path: string): boolean =>
  /^[\w.@-][\w./@-]*$/.test(path) && !path.split('/').includes('..') && !path.includes('//')

export type RawLink = { text: string; url: string }

// Reads the `links` of a model reply. Gives only well formed entries.
export const readLinks = (value: unknown): RawLink[] => {
  if (!Array.isArray(value)) return []
  const found: RawLink[] = []
  for (const one of value.slice(0, LINK_MAX)) {
    if (typeof one !== 'object' || one === null) continue
    const { text, url } = one as Record<string, unknown>
    if (typeof text !== 'string' || typeof url !== 'string') continue
    const words = wordsOf(text)
    if (text.trim() !== text || words.length === 0 || words.length > LINK_WORDS || text.includes('\n')) continue
    if (!isUrl(url) && !isLocalPath(url)) continue
    if (found.some(other => other.text === text)) continue
    found.push({ text, url })
  }
  return found
}

// The ranges that may not take a link: Markdown links, code spans, and
// fenced blocks.
const closed = (text: string): { start: number; end: number }[] => {
  const found: { start: number; end: number }[] = []
  const add = (pattern: RegExp) => {
    for (const match of text.matchAll(pattern)) {
      found.push({ start: match.index, end: match.index + match[0].length })
    }
  }
  add(/^(```|~~~)[^\n]*\n[\s\S]*?(^\1|$(?![\s\S]))/gm)
  add(/`[^`\n]+`/g)
  add(/!?\[[^\]\n]*\]\([^)\n]*\)/g)
  add(/<https?:\/\/[^>\s]+>/g)
  add(/https?:\/\/[^\s)]+/g)
  return found
}

// True when `from`..`to` is whole words, on one line that is not a
// heading, and not in a link, in code, or in a fenced block.
export const isLinkable = (text: string, from: number, to: number): boolean => {
  if (from < 0 || to > text.length || from >= to) return false
  if (isWordChar(text[from - 1]) || isWordChar(text[to])) return false
  if (isWordChar(text[from]) === false || isWordChar(text[to - 1]) === false) return false
  if (text.slice(from, to).includes('\n')) return false
  const lineStart = text.lastIndexOf('\n', from - 1) + 1
  if (/^\s{0,3}#/.test(text.slice(lineStart, from + 1))) return false
  return !closed(text).some(range => from < range.end && to > range.start)
}

// Gives the first place at or after `from` where `text` can take a link,
// and before `limit`, or -1.
export const firstFree = (doc: string, text: string, from = 0, limit = doc.length): number => {
  let at = doc.indexOf(text, from)
  while (at >= 0 && at + text.length <= limit) {
    if (isLinkable(doc, at, at + text.length)) return at
    at = doc.indexOf(text, at + 1)
  }
  return -1
}

export type Edit = { from: number; to: number; insert: string }

// Gives the two edits that turn `from`..`to` into a link to `url`. The
// edits are in the coordinates of the text before the change.
export const linkEdits = (from: number, to: number, url: string): Edit[] => [
  { from, to: from, insert: '[' },
  { from: to, to, insert: `](${url})` },
]

// True when `edits` do no more than turn whole words of `before` into a
// link: one `[` in front and one `](url)` behind, with 1 to 6 words
// between them, in a place that can take a link.
export const isLinkMarkupOnly = (before: string, edits: Edit[]): boolean => {
  if (edits.length !== 2) return false
  const [open, close] = [...edits].sort((a, b) => a.from - b.from)
  if (open === undefined || close === undefined) return false
  if (open.insert !== '[' || open.from !== open.to) return false
  if (close.from !== close.to || !close.insert.startsWith('](') || !close.insert.endsWith(')')) return false
  const url = close.insert.slice(2, -1)
  if (!isUrl(url) && !isLocalPath(url)) return false
  const words = wordsOf(before.slice(open.from, close.from))
  if (words.length === 0 || words.length > LINK_WORDS) return false
  return isLinkable(before, open.from, close.from)
}
