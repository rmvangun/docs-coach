// Links: the editor shows a link as a ghost over the person's own words,
// and the accept key turns those words into a Markdown link. The link adds
// markup and no words. This module checks the candidates and builds the
// two small edits that make a link.

import { isWordChar, paragraphAt, wordsOf } from './text'

export const LINK_WORDS = 6
export const LINK_MAX = 5
// The most link ghosts that the editor holds at once. A review adds at most
// `LINK_MAX`; the pass over a whole draft may add more.
export const LINK_SHOWN_MAX = 40

// The most dismissed names that the draft remembers. It is well above the
// number of ghosts that one pass shows.
export const DISMISSED_MAX = 200

// The names that the coach must not offer: names already linked in `text`,
// names that the person dismissed, and names that the page shows now. The
// linked names come first and are never cut; only the other two lists are capped.
export const linkedNames = (text: string, dismissed: string[], offered: string[] = []): string[] => {
  const names = [...text.matchAll(/\[([^\]\n]{1,80})\]\([^)\n]*\)/g)].map(one => one[1] ?? '')
  return [...new Set([...names, ...dismissed.slice(-DISMISSED_MAX), ...offered.slice(-DISMISSED_MAX)])]
}

export const isUrl = (url: string): boolean => /^https?:\/\/[^\s()<>]+$/.test(url)

// A path from the doc's folder, with no parent step and no scheme.
export const isLocalPath = (path: string): boolean =>
  /^[\w.@-][\w./@-]*$/.test(path) && !path.split('/').includes('..') && !path.includes('//')

// A link to a heading of the doc: `#` and the slug of the heading.
export const isAnchor = (url: string): boolean => /^#[a-z0-9][a-z0-9-]*$/.test(url)

export const isLinkTarget = (url: string): boolean => isUrl(url) || isLocalPath(url) || isAnchor(url)

// The slug that a Markdown viewer gives to a heading: lower case words
// joined with `-`.
export const headingSlug = (heading: string): string =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')

// The text and slug of each heading of `doc`, outside fenced blocks.
export const headingsOf = (doc: string): { text: string; slug: string }[] => {
  const found: { text: string; slug: string }[] = []
  let fence: string | undefined
  for (const line of doc.split('\n')) {
    const mark = /^\s{0,3}(```+|~~~+)/.exec(line)?.[1]
    if (mark !== undefined) {
      if (fence === undefined) fence = mark
      else if (mark[0] === fence[0] && mark.length >= fence.length) fence = undefined
      continue
    }
    if (fence !== undefined) continue
    const text = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)?.[1]
    if (text !== undefined && headingSlug(text) !== '') found.push({ text, slug: headingSlug(text) })
  }
  return found
}

export type RawLink = { text: string; url: string }

// Reads the `links` of a model reply. Gives only well formed entries.
export const readLinks = (value: unknown, max = LINK_MAX): RawLink[] => {
  if (!Array.isArray(value)) return []
  const found: RawLink[] = []
  for (const one of value.slice(0, max)) {
    if (typeof one !== 'object' || one === null) continue
    const { text, url } = one as Record<string, unknown>
    if (typeof text !== 'string' || typeof url !== 'string') continue
    const words = wordsOf(text)
    if (text.trim() !== text || words.length === 0 || words.length > LINK_WORDS || text.includes('\n')) continue
    if (!isLinkTarget(url)) continue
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
  if (!isLinkTarget(url)) return false
  const words = wordsOf(before.slice(open.from, close.from))
  if (words.length === 0 || words.length > LINK_WORDS) return false
  return isLinkable(before, open.from, close.from)
}

// Gives the entries of `known` whose text is in `paragraph`, in a place
// that can take a link. The entries come from the file list, the headings
// of the doc, and the URLs of the research pass. A caller checks each
// target before it offers the link.
export const knownLinks = (paragraph: string, known: RawLink[]): RawLink[] => {
  const found: RawLink[] = []
  for (const one of readLinks(known, 400)) {
    if (firstFree(paragraph, one.text) >= 0) found.push(one)
  }
  return found
}

// Gives the links to offer for `text`: the entries of `known`, then
// `extra`, whose name has a free mention in `text`, is not in `linked`, and
// has a target that `isReachable` accepts. At most `max`, one for each name,
// in the order of the candidates. The checks of the targets run together.
export const pickLinks = async (
  text: string,
  known: RawLink[],
  extra: RawLink[],
  linked: string[],
  max: number,
  isReachable: (url: string) => Promise<boolean>,
): Promise<RawLink[]> => {
  const seen = new Set<string>()
  const candidates: RawLink[] = []
  for (const link of [...knownLinks(text, known), ...extra]) {
    if (seen.has(link.text) || linked.includes(link.text) || firstFree(text, link.text) < 0) continue
    seen.add(link.text)
    candidates.push(link)
  }
  const reachable = await Promise.all(candidates.map(one => isReachable(one.url).catch(() => false)))
  return candidates.filter((_, index) => reachable[index]).slice(0, max)
}

export type PlacedLink = { text: string; url: string; from: number; to: number }

// Splits `links` into the ones that can show as a ghost now and the ones
// that wait. A link goes at the first free mention of its name in `doc`.
// It waits when that mention is in the paragraph of the caret at `head`. A
// link with no free mention, or whose mention is under a ghost of `taken`,
// is dropped.
export const placeLinks = (
  doc: string,
  links: RawLink[],
  head: number,
  taken: { from: number; to: number }[],
): { placed: PlacedLink[]; waiting: RawLink[] } => {
  const placed: PlacedLink[] = []
  const waiting: RawLink[] = []
  const range = paragraphAt(doc, Math.min(Math.max(head, 0), doc.length))
  for (const link of links) {
    const from = firstFree(doc, link.text)
    if (from < 0) continue
    const to = from + link.text.length
    if (taken.some(one => from < one.to && to > one.from) || placed.some(one => from < one.to && to > one.from)) continue
    if (from <= range.end && to >= range.start) waiting.push(link)
    else placed.push({ ...link, from, to })
  }
  return { placed, waiting }
}
