// Text helpers that the hooks module, the server, and the editor share.
// They are pure functions with no access to `$` or to a surface.

export type Range = { start: number; end: number }

export const isWordChar = (ch: string | undefined): boolean => ch !== undefined && /[\p{L}\p{N}_]/u.test(ch)

// Gives the sentences of `text` in order. A sentence ends after `.`, `!`
// or `?` (with any closing quotes or brackets) that is followed by white
// space, at a blank line, or at the end of the text. The range excludes
// the white space between sentences.
export const sentences = (text: string): Range[] => {
  const found: Range[] = []
  const skipSpace = (from: number) => {
    let at = from
    while (at < text.length && /\s/.test(text[at] ?? '')) at++
    return at
  }
  const trimEnd = (from: number, to: number) => {
    let at = to
    while (at > from && /\s/.test(text[at - 1] ?? '')) at--
    return at
  }
  let start = skipSpace(0)
  let at = start
  while (at < text.length) {
    const ch = text[at] ?? ''
    if (ch === '\n' && text[at + 1] === '\n') {
      if (at > start) found.push({ start, end: trimEnd(start, at) })
      start = skipSpace(at)
      at = start
      continue
    }
    if (ch === '.' || ch === '!' || ch === '?') {
      let end = at + 1
      while (end < text.length && /[.!?"')\]]/.test(text[end] ?? '')) end++
      if (end >= text.length || /\s/.test(text[end] ?? '')) {
        found.push({ start, end })
        start = skipSpace(end)
        at = start
        continue
      }
      at = end
      continue
    }
    at++
  }
  if (start < text.length) {
    const end = trimEnd(start, text.length)
    if (end > start) found.push({ start, end })
  }
  return found
}

// Gives the sentence of `text` that holds `offset`, or undefined.
export const sentenceAround = (text: string, offset: number): Range | undefined =>
  sentences(text).find(one => offset >= one.start && offset <= one.end)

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

export const wordsOf = (text: string): string[] => text.split(/\s+/).filter(Boolean)

const normal = (word: string): string => word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')

// Gives the length, in words, of the longest run of consecutive words
// that `a` and `b` share. Case and the punctuation around a word do not
// count.
export const longestSharedRun = (a: string, b: string): number => {
  const left = wordsOf(a).map(normal).filter(Boolean)
  const right = wordsOf(b).map(normal).filter(Boolean)
  let best = 0
  let row = new Array<number>(right.length + 1).fill(0)
  for (let i = 1; i <= left.length; i++) {
    const next = new Array<number>(right.length + 1).fill(0)
    for (let j = 1; j <= right.length; j++) {
      if (left[i - 1] === right[j - 1]) {
        next[j] = (row[j - 1] ?? 0) + 1
        if ((next[j] ?? 0) > best) best = next[j] ?? 0
      }
    }
    row = next
  }
  return best
}

// Gives `text` without heading lines and fenced code blocks. Each removed
// line leaves a blank line, so that the paragraphs stay apart. The coach
// reads this text, because a header or a block that the editor inserted
// is not the person's own words. With `blockMark`, the opening line of each
// removed block becomes that mark, so a reader sees that a block is there.
export const proseOf = (text: string, blockMark = ''): string => {
  let fence: string | undefined
  return text
    .split('\n')
    .map(line => {
      const mark = /^\s{0,3}(```+|~~~+)/.exec(line)?.[1]
      if (fence !== undefined) {
        if (mark !== undefined && mark[0] === fence[0] && mark.length >= fence.length) fence = undefined
        return ''
      }
      if (mark !== undefined) {
        fence = mark
        return blockMark
      }
      return /^\s{0,3}#{1,6}(\s|$)/.test(line) ? '' : line
    })
    .join('\n')
}
