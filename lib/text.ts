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

// Marks the place where the coach inserted a block, in text that the coach
// reads.
export const SCAFFOLD_MARK = '[inserted block]'

type ScaffoldCut = { at: number; removed: number }

// Takes the blocks that the accept key inserted out of `text`. Each block
// that is still whole in the text gives way to the mark. A block that the
// person typed, or changed after the insert, stays. `cuts` lists each cut
// in order, with its place in the text as it was before that cut.
const cutScaffolds = (text: string, scaffolds: string[]): { own: string; cuts: ScaffoldCut[] } => {
  let own = text
  const cuts: ScaffoldCut[] = []
  for (const scaffold of scaffolds) {
    if (scaffold.trim() === '') continue
    const at = own.indexOf(scaffold)
    if (at < 0) continue
    own = `${own.slice(0, at)}\n${SCAFFOLD_MARK}\n${own.slice(at + scaffold.length)}`
    cuts.push({ at, removed: scaffold.length })
  }
  return { own, cuts }
}

// Gives `text` without the blocks that the accept key inserted. Each block
// that is still whole in the text gives way to the mark. A block that the
// person typed, or changed after the insert, stays.
export const withoutScaffolds = (text: string, scaffolds: string[]): string => cutScaffolds(text, scaffolds).own

// Gives, for each line of `withoutScaffolds(text, scaffolds)`, the number of
// the same line in `text`. Index 0 is line 1. A line of the mark gives the
// line where its block starts.
export const scaffoldLineMap = (text: string, scaffolds: string[]): number[] => {
  const { own, cuts } = cutScaffolds(text, scaffolds)
  const markLength = SCAFFOLD_MARK.length + 2
  const starts = [0]
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1)
  const lineAt = (offset: number): number => {
    let low = 0
    let high = starts.length - 1
    while (low < high) {
      const mid = Math.ceil((low + high) / 2)
      if (starts[mid]! <= offset) low = mid
      else high = mid - 1
    }
    return low + 1
  }
  const toText = (offset: number): number => {
    let at = offset
    for (const cut of [...cuts].reverse()) {
      if (at >= cut.at + markLength) at += cut.removed - markLength
      else if (at >= cut.at) at = cut.at
    }
    return at
  }
  const map: number[] = []
  let start = 0
  for (let end = own.indexOf('\n'); ; end = own.indexOf('\n', start)) {
    map.push(lineAt(toText(start)))
    if (end < 0) break
    start = end + 1
  }
  return map
}

// Gives `text` without heading lines. Each removed line leaves a blank
// line, so that the paragraphs stay apart. Text in a fenced code block
// stays, and a `#` line in a block is not a heading. A header that the
// editor inserted is not the person's own words, and the coach reads this
// text.
export const proseOf = (text: string): string => {
  let fence: string | undefined
  return text
    .split('\n')
    .map(line => {
      const mark = /^\s{0,3}(```+|~~~+)/.exec(line)?.[1]
      if (fence !== undefined) {
        if (mark !== undefined && mark[0] === fence[0] && mark.length >= fence.length) fence = undefined
        return line
      }
      if (mark !== undefined) {
        fence = mark
        return line
      }
      return /^\s{0,3}#{1,6}(\s|$)/.test(line) ? '' : line
    })
    .join('\n')
}
