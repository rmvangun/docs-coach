// Text helpers that the hooks module, the editor, and the tests share.
// They are pure functions with no access to `$` or to a surface.

export type Range = { start: number; end: number }

export type Section = { heading: string; body: string }

// Gives the sentences of `text` in order. A sentence ends after `.`, `!`
// or `?` (with any closing quotes or brackets) that is followed by white
// space, at a blank line, or at the end of the text. The range excludes
// the white space between sentences.
export const sentences = (text: string): Range[] => {
  const found: Range[] = []
  let start = skipSpace(text, 0)
  let at = start
  while (at < text.length) {
    const ch = text[at] ?? ''
    if (ch === '\n' && text[at + 1] === '\n') {
      if (at > start) found.push({ start, end: trimEnd(text, start, at) })
      start = skipSpace(text, at)
      at = start
      continue
    }
    if (ch === '.' || ch === '!' || ch === '?') {
      let end = at + 1
      while (end < text.length && /[.!?"')\]]/.test(text[end] ?? '')) end++
      if (end >= text.length || /\s/.test(text[end] ?? '')) {
        found.push({ start, end })
        start = skipSpace(text, end)
        at = start
        continue
      }
      at = end
      continue
    }
    at++
  }
  if (start < text.length) {
    const end = trimEnd(text, start, text.length)
    if (end > start) found.push({ start, end })
  }
  return found
}

// Gives the index of the sentence that holds `offset`, or of the sentence
// after it when `offset` is in the space between two sentences. Gives the
// count of sentences when `offset` is after the last one.
export const sentenceAt = (list: Range[], offset: number): number => {
  for (let i = 0; i < list.length; i++) {
    const one = list[i]
    if (one !== undefined && offset < one.end) return i
    if (one !== undefined && offset === one.end) return i
  }
  return list.length
}

// Gives the start of the sentence that holds `offset`. When `offset` is
// after the last sentence, gives `offset`.
export const sentenceStart = (text: string, offset: number): number => {
  const list = sentences(text)
  for (const one of list) {
    if (offset >= one.start && offset <= one.end) return one.start
  }
  return offset
}

// Gives the paragraph range that holds `offset`. Paragraphs are separated
// by one or more blank lines.
export const paragraphAt = (text: string, offset: number): Range => {
  let start = text.lastIndexOf('\n\n', Math.max(0, offset - 1))
  start = start === -1 ? 0 : start + 2
  if (start > offset) start = offset
  let end = text.indexOf('\n\n', offset)
  end = end === -1 ? text.length : end
  return { start, end }
}

// Splits a Markdown document into its H2 sections. Text before the first
// H2 is a section with an empty heading. A document with no H2 is one
// section with an empty heading.
export const splitSections = (markdown: string): Section[] => {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const found: Section[] = []
  let heading = ''
  let body: string[] = []
  let isFenced = false
  const flush = () => {
    const text = body.join('\n').replace(/^\n+/, '').replace(/\s+$/, '')
    if (heading !== '' || text !== '') found.push({ heading, body: text })
  }
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) isFenced = !isFenced
    const match = isFenced ? null : /^##\s+(.*?)\s*#*\s*$/.exec(line)
    if (match !== null && !line.startsWith('###')) {
      flush()
      heading = match[1] ?? ''
      body = []
      continue
    }
    body.push(line)
  }
  flush()
  return found.length > 0 ? found : [{ heading: '', body: '' }]
}

// Joins sections back into one Markdown document.
export const joinSections = (sections: readonly Section[]): string =>
  sections
    .map(one =>
      one.heading === '' ? one.body : `## ${one.heading}\n\n${one.body}`,
    )
    .map(one => one.replace(/\s+$/, ''))
    .filter(one => one !== '')
    .join('\n\n')
    .concat('\n')

const skipSpace = (text: string, at: number): number => {
  let next = at
  while (next < text.length && /\s/.test(text[next] ?? '')) next++
  return next
}

const trimEnd = (text: string, start: number, end: number): number => {
  let next = end
  while (next > start && /\s/.test(text[next - 1] ?? '')) next--
  return next
}

export const isWordChar = (ch: string | undefined): boolean =>
  ch !== undefined && /[\p{L}\p{N}]/u.test(ch)

// True when `quote` is in `text` at `at` and does not start or end in the
// middle of a word. "may still chang" is not at a word end in "may still
// change.".
export const isQuoteAt = (text: string, quote: string, at: number): boolean =>
  quote !== '' &&
  at >= 0 &&
  text.startsWith(quote, at) &&
  !(isWordChar(quote[0]) && isWordChar(text[at - 1])) &&
  !(isWordChar(quote[quote.length - 1]) && isWordChar(text[at + quote.length]))

// Gives the offset of the match of `quote` in `text` that is nearest to
// `near` and that `isQuoteAt` accepts, or -1 when there is none.
export const findQuote = (text: string, quote: string, near: number): number => {
  if (quote === '') return -1
  let best = -1
  for (let at = text.indexOf(quote); at >= 0; at = text.indexOf(quote, at + 1)) {
    if (!isQuoteAt(text, quote, at)) continue
    if (best < 0 || Math.abs(at - near) < Math.abs(best - near)) best = at
  }
  return best
}
