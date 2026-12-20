// Lays the editor's text out in rows of styled cells. The editor draws
// the rows, and uses their offsets to move the caret up and down.

export type Style =
  | 'text'
  | 'faint'
  | 'caret'
  | 'coach'
  | 'mark'
  | 'select'
  | 'ghost'
  | 'note'

export type Cell = {
  ch: string
  // The text offset the cell stands at. A cell that the text does not hold
  // (the fix, the question, a caret after the end) has the offset of the
  // character after it.
  at: number
  style: Style
}

export type Row = {
  cells: Cell[]
  // The first and the last offset that the caret can have on the row.
  start: number
  end: number
  isNote: boolean
}

export type LayoutInput = {
  text: string
  caret: number
  selection: { from: number; to: number }
  coachAt: number | null
  mark: { from: number; to: number } | null
  // Gray replacement text that shows after the marked span.
  fix: string | null
  // A gray question that shows after the end of the text.
  question: string | null
  // Lines that show below the row that holds the end of the marked span.
  noteLines: string[]
  // The current paragraph. Text outside it is faint.
  paragraph: { start: number; end: number }
  columns: number
}

export const layout = (input: LayoutInput): Row[] => {
  const columns = Math.max(8, input.columns)
  const lines = cellLines(input)
  const rows: Row[] = []
  for (const line of lines) rows.push(...wrap(line.cells, line.start, line.end, columns))
  if (input.mark === null || input.noteLines.length === 0) return rows
  const last = Math.max(input.mark.from, input.mark.to - 1)
  let after = -1
  rows.forEach((row, i) => {
    if (row.start <= last) after = i
  })
  const notes: Row[] = []
  for (const line of input.noteLines) {
    const cells = Array.from(line).map(ch => ({ ch, at: -1, style: 'note' as const }))
    for (const row of wrap(cells, -1, -1, columns)) notes.push({ ...row, isNote: true })
  }
  rows.splice(after + 1, 0, ...notes)
  return rows
}

// Gives the index of the text row that holds the caret.
export const caretRow = (rows: readonly Row[], caret: number): number => {
  let found = 0
  rows.forEach((row, i) => {
    if (!row.isNote && row.start <= caret && caret <= row.end) found = i
  })
  return found
}

// Gives the caret offset one text row up (`-1`) or down (`1`) at the
// column `goal`, or undefined at the first or last row.
export const verticalMove = (
  rows: readonly Row[],
  caret: number,
  way: -1 | 1,
  goal: number,
): number | undefined => {
  let i = caretRow(rows, caret) + way
  while (i >= 0 && i < rows.length && rows[i]?.isNote === true) i += way
  const row = rows[i]
  if (row === undefined) return undefined
  return Math.min(row.start + goal, row.end)
}

type Line = { cells: Cell[]; start: number; end: number }

const cellLines = (input: LayoutInput): Line[] => {
  const { text, caret, selection, coachAt, mark, fix, question, paragraph } = input
  const lines: Line[] = []
  let cells: Cell[] = []
  let start = 0
  const styleAt = (i: number): Style => {
    if (i === caret && selection.from === selection.to) return 'caret'
    if (i === coachAt) return 'coach'
    if (i >= selection.from && i < selection.to) return 'select'
    if (mark !== null && i >= mark.from && i < mark.to) return 'mark'
    if (i < paragraph.start || i > paragraph.end) return 'faint'
    return 'text'
  }
  const pushGap = (i: number) => {
    if (i === caret && selection.from === selection.to) {
      cells.push({ ch: ' ', at: i, style: 'caret' })
    }
    if (i === coachAt) cells.push({ ch: ' ', at: i, style: 'coach' })
  }
  for (let i = 0; i <= text.length; i++) {
    if (fix !== null && mark !== null && i === mark.to) {
      for (const ch of Array.from(` ${fix}`)) cells.push({ ch, at: i, style: 'ghost' })
    }
    if (i === text.length) {
      pushGap(i)
      if (question !== null && question !== '') {
        for (const ch of Array.from(` ${question}`)) {
          cells.push({ ch, at: i, style: 'ghost' })
        }
      }
      lines.push({ cells, start, end: i })
      break
    }
    const ch = text[i] ?? ''
    if (ch === '\n') {
      pushGap(i)
      lines.push({ cells, start, end: i })
      cells = []
      start = i + 1
      continue
    }
    cells.push({ ch: ch === '\t' || ch < ' ' ? ' ' : ch, at: i, style: styleAt(i) })
  }
  return lines
}

const wrap = (cells: Cell[], start: number, end: number, columns: number): Row[] => {
  const rows: Row[] = []
  let rest = cells
  let rowStart = start
  while (rest.length > columns) {
    let cut = columns
    for (let k = columns; k > 0; k--) {
      if (rest[k - 1]?.ch === ' ') {
        cut = k
        break
      }
    }
    const head = rest.slice(0, cut)
    rest = rest.slice(cut)
    const nextStart = rest[0]?.at ?? end
    rows.push({ cells: head, start: rowStart, end: Math.max(rowStart, nextStart - 1), isNote: false })
    rowStart = nextStart
  }
  rows.push({ cells: rest, start: rowStart, end, isNote: false })
  return rows
}

// Groups the cells of a row into runs of one style, so the editor draws a
// few Text elements and not one for each cell.
export const runs = (cells: readonly Cell[]): { style: Style; text: string }[] => {
  const found: { style: Style; text: string }[] = []
  for (const cell of cells) {
    const last = found[found.length - 1]
    if (last !== undefined && last.style === cell.style) last.text += cell.ch
    else found.push({ style: cell.style, text: cell.ch })
  }
  return found
}
