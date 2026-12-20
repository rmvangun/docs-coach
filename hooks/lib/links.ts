// The link check: the prompt that asks the session model for links, the
// checks on its reply, and the Markdown link helpers that the editor uses.
// A link is the one change that the plugin makes to the text without the
// accept key. It puts the person's own words in a Markdown link and adds
// no other words.

import type { Link } from '../../types'
import type { LinkMarkup } from './layout'
import { findQuote, isWordChar } from './text'

export const LINK_WORDS = 6
export const LINK_MAX = 5
const TEXT_MAX = 8000

export const LINK_SYSTEM = [
  'You add links to a Markdown doc that a person writes. You read one section and',
  'find the names in it that a reader can follow to learn more: software, a project,',
  'a product, a standard, an organization, or a file of the repository.',
  '',
  'Reply with one JSON object and no other text: {"links": [{"text": "...", "url": "..."}]}.',
  `"text" is the exact name, copied from the section, 1 to ${LINK_WORDS} words. Give its first`,
  'mention only. "url" is the official home page, the docs, or the source repository',
  'of the name. For a file of the repository, "url" is its path from the list of',
  'files, as the list gives it.',
  '',
  `Give ${LINK_MAX} links or fewer. Give only a URL that you know is correct, and give no`,
  'link when you are not sure. Do not link text that is already in a link, in code,',
  'or in a heading, or a name in the list of names already linked. Give {"links": []}',
  'when there is no name to link.',
].join('\n')

export type LinkInput = {
  path: string
  body: string
  // Paths of files near the doc, from the doc's folder.
  files: string[]
  // Names that the check gave before, in this doc.
  linked: string[]
}

export const linkPrompt = (input: LinkInput): string => {
  const body = input.body.length > TEXT_MAX ? input.body.slice(-TEXT_MAX) : input.body
  const list = (items: string[]) => (items.length === 0 ? '(none)' : items.map(one => `- ${one}`).join('\n'))
  return [
    `File: ${input.path}`,
    `Files of the repository:\n${list(input.files)}`,
    `Names already linked:\n${list(input.linked)}`,
    `Section text:\n<<<\n${body}\n>>>`,
  ].join('\n\n')
}

// One link that the model gave, before the hooks module checks its URL.
export type LinkCandidate = { text: string; from: number; url: string }

// Reads the model's reply. Gives the links whose text is in the section
// at a place that can take a link. Gives [] for a reply that is not valid.
export const parseLinks = (reply: string, body: string): LinkCandidate[] => {
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')
  if (start < 0 || end <= start) return []
  let value: unknown
  try {
    value = JSON.parse(reply.slice(start, end + 1))
  } catch {
    return []
  }
  const links = (value as { links?: unknown } | null)?.links
  if (!Array.isArray(links)) return []
  const found: LinkCandidate[] = []
  for (const one of links.slice(0, LINK_MAX)) {
    if (typeof one !== 'object' || one === null) continue
    const { text, url } = one as Record<string, unknown>
    if (typeof text !== 'string' || typeof url !== 'string') continue
    const words = text.trim().split(/\s+/).filter(Boolean)
    if (text.trim() !== text || words.length === 0 || words.length > LINK_WORDS || text.includes('\n')) continue
    if (!isUrl(url) && !isLocalPath(url)) continue
    const from = firstFree(body, text)
    if (from < 0 || found.some(other => other.text === text)) continue
    found.push({ text, from, url })
  }
  return found
}

// Gives the first place of `text` in `body` that can take a link, or -1.
const firstFree = (body: string, text: string): number => {
  let at = body.indexOf(text)
  while (at >= 0) {
    if (isLinkable(body, at, at + text.length)) return at
    at = body.indexOf(text, at + 1)
  }
  return -1
}

export const isUrl = (url: string): boolean => /^https?:\/\/[^\s()<>]+$/.test(url)

// A path from the doc's folder, with no parent step and no scheme.
export const isLocalPath = (path: string): boolean =>
  /^[\w.@-][\w./@-]*$/.test(path) && !path.split('/').includes('..') && !path.includes('//')

// True when `from`..`to` is whole words, on a line that is not a heading,
// and not in a link, in code, or in a fenced block.
export const isLinkable = (text: string, from: number, to: number): boolean => {
  if (from < 0 || to > text.length || from >= to) return false
  if (isWordChar(text[from - 1]) || isWordChar(text[to])) return false
  if (text.slice(from, to).includes('\n')) return false
  const lineStart = text.lastIndexOf('\n', from - 1) + 1
  if (/^\s{0,3}#/.test(text.slice(lineStart, from + 1))) return false
  return !closed(text).some(range => from < range.end && to > range.start)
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
  add(/\[[^\]\n]*\]\([^)\n]*\)/g)
  add(/<https?:\/\/[^>\s]+>/g)
  return found
}

// The markup of each Markdown link in `text`: the `[` before its words,
// and the `](url)` after them. The editor draws the markup faint.
export const linkMarkup = (text: string): LinkMarkup[] =>
  Array.from(text.matchAll(/\[([^\]\n]+)\]\(([^)\s]+)\)/g), match => {
    const open = match.index
    const words = match[1] ?? ''
    return { open, text: open + 1, close: open + 1 + words.length, end: open + match[0].length }
  })

// Gives the link at its quote in `text`, nearest to where it was, or null
// when the quote is gone or can no longer take a link.
export const anchorLink = (link: Link, text: string): Link | null => {
  const from = findQuote(text, link.quote, link.from)
  if (from < 0) return null
  const to = from + link.quote.length
  return isLinkable(text, from, to) ? { ...link, from, to } : null
}

// A short, stable id, so that the editor knows a link that it handled.
export const linkId = (quote: string, url: string): string => {
  let hash = 5381
  for (const ch of `${quote}\u0000${url}`) hash = ((hash * 33) ^ ch.charCodeAt(0)) >>> 0
  return `l${hash.toString(36)}`
}
