// Lays the editor's text out in rows of styled cells. The editor draws
// the rows, and uses their offsets to move the caret up and down.

export type Style =
  | 'text'
  | 'faint'
  | 'caret'
  | 'mark'
  // A marked quote that the fix replaces.
  | 'cut'
  | 'select'
  // The words of a Markdown link, and the markup around them.
  | 'link'
  | 'markup'

export type Cell = {
  ch: string
  // The text offset the cell stands at. The caret after the end of a line
  // has the offset of the line end.
  at: number
  style: Style
}

export type Row = {
  cells: Cell[]
  // The first and the last offset that the caret can have on the row.
  start: number
  end: number
}

export type LayoutInput = {
  text: string
  caret: number
  selection: { from: number; to: number }
  // The span of the note that shows. It is underlined, or struck
  // through when `isCut` is true.
  mark: { from: number; to: number; isCut: boolean } | null
  // The current paragraph. Text outside it is faint.
  paragraph: { start: number; end: number }
  // The Markdown links in the text. Their words are drawn as a link, and
  // their markup faint.
  links?: readonly LinkMarkup[]
  columns: number
}

export type LinkMarkup = { open: number; text: number; close: number; end: number }

export const layout = (input: LayoutInput): Row[] => {
  const columns = Math.max(8, input.columns)
  const lines = cellLines(input)
  const rows: Row[] = []
  for (const line of lines) rows.push(...wrap(line.cells, line.start, line.end, columns))
  return rows
}

// Wraps a line of plain text at word edges to rows of `columns` or fewer
// characters.
export const wrapText = (line: string, columns: number): string[] => {
  const cells = Array.from(line).map((ch, at) => ({ ch, at, style: 'text' as const }))
  return wrap(cells, 0, cells.length, Math.max(8, columns)).map(row =>
    row.cells.map(cell => cell.ch).join('').trimEnd(),
  )
}

// Gives the caret offset at a point over the rows. `row` is an index in
// `rows`, and `column` is the cell edge before the point. A point above
// the rows gives the first offset, and a point below them the last.
export const offsetAt = (rows: readonly Row[], row: number, column: number): number => {
  const first = rows[0]
  const last = rows[rows.length - 1]
  if (first === undefined || last === undefined) return 0
  if (row < 0) return first.start
  const found = rows[row]
  if (found === undefined) return last.end
  if (column <= 0) return found.start
  const cell = found.cells[column]
  return cell === undefined ? found.end : Math.min(cell.at, found.end)
}

// Gives the index of the text row that holds the caret.
export const caretRow = (rows: readonly Row[], caret: number): number => {
  let found = 0
  rows.forEach((row, i) => {
    if (row.start <= caret && caret <= row.end) found = i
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
  const row = rows[caretRow(rows, caret) + way]
  if (row === undefined) return undefined
  return Math.min(row.start + goal, row.end)
}

type Line = { cells: Cell[]; start: number; end: number }

const cellLines = (input: LayoutInput): Line[] => {
  const { text, caret, selection, mark, paragraph } = input
  const links = input.links ?? []
  const lines: Line[] = []
  let cells: Cell[] = []
  let start = 0
  const styleAt = (i: number): Style => {
    if (i === caret && selection.from === selection.to) return 'caret'
    if (i >= selection.from && i < selection.to) return 'select'
    if (mark !== null && i >= mark.from && i < mark.to) return mark.isCut ? 'cut' : 'mark'
    if (i < paragraph.start || i > paragraph.end) return 'faint'
    const link = links.find(one => i >= one.open && i < one.end)
    if (link !== undefined) return i >= link.text && i < link.close ? 'link' : 'markup'
    return 'text'
  }
  const pushGap = (i: number) => {
    if (i === caret && selection.from === selection.to) {
      cells.push({ ch: ' ', at: i, style: 'caret' })
    }
  }
  for (let i = 0; i <= text.length; i++) {
    if (i === text.length) {
      pushGap(i)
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
    rows.push({ cells: head, start: rowStart, end: Math.max(rowStart, nextStart - 1) })
    rowStart = nextStart
  }
  rows.push({ cells: rest, start: rowStart, end })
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
