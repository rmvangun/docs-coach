// The editor: a surface module that runs on the drawing thread. It holds
// the text, Ryan's caret and the coach, and takes keys through the edit
// gate. It reaches the hooks module only by `surface.post`.

import type { ClientKeyEvent, ClientModule, ClientPointerEvent, ClientSurface, RenderElement } from 'claude-code'
import * as B from './lib/buffer'
import type { Buffer } from './lib/buffer'
import * as C from './lib/coach'
import type { Coach } from './lib/coach'
import { GATE, isSpecial, judge, startGate } from './lib/gate'
import type { GateState } from './lib/gate'
import { caretRow, layout, offsetAt, runs, verticalMove, wrapText } from './lib/layout'
import type { Row, Style } from './lib/layout'
import { anchorLink, linkMarkup } from './lib/links'
import { keyLabel, matches } from './lib/protocol'
import type { EditorEvent, EditorProps, TraceEntry } from './lib/protocol'
import type { Link } from '../types'
import { paragraphAt, sentences } from './lib/text'

// The frame clock step. Each tick moves the editor's time on by this
// step, so that a test that moves the frame clock moves the editor's time.
// A live frame clock can fire less often than asked, so the real clock
// sets the time when it is ahead (see `catchUp`).
const TICK = 10
const SAVE_AFTER = 500
const POST_EVERY = 50
const ACCENT = 'suggestion'
// The widest text row on the desktop, in cells. A short row is easier
// to read.
const RICH_COLUMNS = 72
// The caret must be this many characters away from a name before the
// editor puts the name in a link, so that a link does not land in a word
// that the person types.
const LINK_GAP = 2

type Model = {
  props: EditorProps
  docId: string
  buf: Buffer
  gate: GateState
  coach: Coach
  now: number
  // The real clock at the start, or undefined where there is no real clock.
  startedAt: number | undefined
  lastKey: number
  lastEdit: number
  lastPost: number
  isDirty: boolean
  nextEvent: number
  events: EditorEvent[]
  trace: TraceEntry[]
  // Trace entries that wait for the next draw to get their draw time.
  undrawn: { entry: TraceEntry; at: number }[]
  rows: Row[]
  top: number
  // The row of the region where the text starts, under the note area.
  textTop: number
  // True while the left button is down after a press on the text.
  isDragging: boolean
  // The last press, to find a double click.
  lastPress: { at: number; time: number }
  // The checked links that wait for the caret to move away.
  links: Link[]
  // The ids of the links that the editor applied, so that an Undo of a
  // link does not bring it back.
  linksDone: string[]
}

type State = { m: Model; v: number }

const Editor: ClientModule<EditorProps, State> = (props, surface) => {
  const m = surface.state?.m ?? start(props, surface)
  take(m, props)
  drawn(m)
  return draw(m, surface)
}

export default Editor

const start = (props: EditorProps, surface: ClientSurface<State>): Model => {
  const m: Model = {
    props,
    docId: props.docId,
    buf: B.createBuffer(props.doc, props.kinds),
    gate: startGate(),
    coach: C.startCoach(0),
    now: 0,
    startedAt: clock(),
    lastKey: -Infinity,
    lastEdit: 0,
    lastPost: -Infinity,
    isDirty: false,
    nextEvent: props.ack + 1,
    events: [],
    trace: [],
    undrawn: [],
    rows: [],
    top: 0,
    textTop: 0,
    isDragging: false,
    lastPress: { at: -1, time: -Infinity },
    links: [],
    linksDone: [],
  }
  record(m, '(start)', 'start', `${props.doc.length} characters`)
  let version = 0
  const bump = () => surface.setState({ m, v: ++version })
  surface.every(TICK, () => {
    if (tick(m, surface)) bump()
  })
  surface.onKey(e => {
    if (key(m, e)) bump()
  })
  surface.onPointer(e => {
    if (pointer(m, e)) bump()
  })
  return m
}

// Takes new props. A new `docId` loads the text again.
const take = (m: Model, props: EditorProps) => {
  m.props = props
  m.events = m.events.filter(e => e.id > props.ack)
  if (props.docId !== m.docId) {
    m.docId = props.docId
    m.buf = B.createBuffer(props.doc, props.kinds)
    m.coach = C.startCoach(m.now)
    m.isDirty = false
    m.top = 0
    record(m, '(load)', 'start', `${props.doc.length} characters`)
  }
  const before = m.coach.note
  m.coach = C.takeNote(m.coach, props.coach.note, m.buf.text)
  const note = m.coach.note
  if (note !== null && note.id !== before?.id) {
    const fix = note.fix === undefined ? 'no fix' : `fix ${JSON.stringify(note.fix)}`
    record(m, '(note)', 'note', `${JSON.stringify(note.quote)} at ${note.from}, ${fix}`)
  }
  m.links = props.links
    .filter(one => !m.linksDone.includes(one.id))
    .map(one => anchorLink(one, m.buf.text))
    .filter((one): one is Link => one !== null)
  applyLinks(m)
}

// Puts each waiting link in the text when the caret and the selection are
// away from its name. This is the one edit that the coach makes without
// the accept key: it adds the Markdown link markup around the person's
// own words, and adds no words. One Undo takes it away. Gives true when
// the text changed.
const applyLinks = (m: Model): boolean => {
  if (m.links.length === 0 || m.isDragging) return false
  const { from: selFrom, to: selTo } = B.selection(m.buf)
  let isChanged = false
  for (const waiting of m.links) {
    const link = anchorLink(waiting, m.buf.text)
    if (link === null) continue
    if (selTo >= link.from - LINK_GAP && selFrom <= link.to + LINK_GAP) continue
    edit(m, B.wrapRange(m.buf, link.from, link.to, '[', `](${link.url})`, 'l'))
    m.linksDone = [...m.linksDone, link.id].slice(-100)
    record(m, '(link)', 'link', `${JSON.stringify(link.quote)} to ${link.url}`)
    isChanged = true
  }
  m.links = m.links.filter(one => !m.linksDone.includes(one.id))
  return isChanged
}

// Adds a trace entry that no key made.
const record = (m: Model, name: string, verdict: TraceEntry['verdict'], did: string) => {
  if (!m.props.trace) return
  m.trace.push({ key: name, length: 0, mods: '', gap: -1, verdict, did, coach: m.coach.mode })
  if (m.trace.length > 200) m.trace.shift()
}

// Gives each trace entry that waits for a draw the time from its key to
// this draw.
const drawn = (m: Model) => {
  if (m.undrawn.length === 0) return
  const now = clock()
  for (const one of m.undrawn) {
    if (now !== undefined) one.entry.draw = Math.round((now - one.at) * 10) / 10
  }
  m.undrawn = []
}

const clock = (): number | undefined =>
  typeof performance === 'undefined' ? undefined : performance.now()

// Sets the editor's time to the real clock when the real clock is ahead.
const catchUp = (m: Model) => {
  const now = clock()
  if (now === undefined || m.startedAt === undefined) return
  m.now = Math.max(m.now, now - m.startedAt)
}

// Moves time on. Gives true when the drawing changed.
const tick = (m: Model, surface: ClientSurface<State>): boolean => {
  m.now += TICK
  catchUp(m)
  const before = m.coach
  m.coach = C.tick(m.coach, m.now, C.TIMING)
  const isLinked = applyLinks(m)
  const isSaveDue = m.isDirty && m.now - m.lastEdit >= SAVE_AFTER
  const hasNews = isSaveDue || m.events.length > 0 || m.trace.length > 0
  if (hasNews && m.now - m.lastPost >= POST_EVERY) {
    surface.post({
      type: 'sync',
      docId: m.docId,
      text: m.buf.text,
      kinds: m.buf.kinds,
      events: m.events,
      trace: m.trace.filter(e => !isWaiting(m, e)),
    })
    m.trace = m.trace.filter(e => isWaiting(m, e))
    m.isDirty = false
    m.lastPost = m.now
  }
  return m.coach !== before || isLinked
}

const isWaiting = (m: Model, entry: TraceEntry): boolean =>
  m.undrawn.some(one => one.entry === entry)

// Handles one key and records it in the trace. Gives true when the
// drawing changed.
const key = (m: Model, e: ClientKeyEvent): boolean => {
  catchUp(m)
  const entry = traceEntry(m, e)
  const text = m.buf.text
  const isChanged = handle(m, e, entry)
  if (m.buf.text !== text) entry.change = changeOf(text, m.buf.text)
  const at = clock()
  if (m.props.trace) {
    m.trace.push(entry)
    if (m.trace.length > 200) m.trace.shift()
    if (isChanged && at !== undefined) m.undrawn.push({ entry, at })
  }
  return isChanged
}

const traceEntry = (m: Model, e: ClientKeyEvent): TraceEntry => {
  const gap = m.now - m.lastKey
  m.lastKey = m.now
  const entry: TraceEntry = {
    key: e.key.slice(0, 24),
    length: Array.from(e.key).length,
    mods: [e.ctrl ? 'ctrl' : '', e.meta ? 'meta' : '', e.shift ? 'shift' : '']
      .filter(Boolean)
      .join('+'),
    gap: Number.isFinite(gap) ? Math.round(gap) : -1,
    verdict: 'ignored',
    coach: m.coach.mode,
  }
  return entry
}

const changeOf = (before: string, after: string): TraceEntry['change'] => {
  const { from, to, length } = diff(before, after)
  return {
    at: from,
    removed: before.slice(from, to).slice(0, 60),
    added: after.slice(from, from + length).slice(0, 60),
  }
}

const handle = (m: Model, e: ClientKeyEvent, entry: TraceEntry): boolean => {
  const isLocked = m.now < m.gate.lockedUntil
  const command = isLocked ? undefined : commandOf(m, e)
  if (command !== undefined) {
    entry.verdict = 'command'
    const result = runCommand(m, command)
    entry.did = `${command}: ${result.did}`
    return result.isChanged
  }
  const move = isLocked ? undefined : moveOf(m, e)
  if (move !== undefined) {
    entry.verdict = 'move'
    return edit(m, move)
  }
  const text = textOf(e)
  if (text === undefined) {
    if (isLocked) {
      entry.verdict = 'locked'
      m.gate = { ...m.gate, lockedUntil: m.now + GATE.lockMs }
    }
    return false
  }
  const verdict = judge(GATE, m.gate, text === '\n' ? 'return' : text, m.now)
  m.gate = verdict.state
  if (!verdict.isAccepted) {
    entry.verdict = isLocked ? 'locked' : verdict.reason
    if (verdict.undo === 0) return false
    return edit(m, B.takeBack(m.buf, verdict.undo))
  }
  entry.verdict = 'text'
  const isEdited = edit(m, text === '\n' ? lineBreak(m) : B.insert(m.buf, text, 't'))
  m.coach = C.onKey(m.coach, m.now)
  return isEdited
}

// The most time between two presses of a double click, in milliseconds.
const DOUBLE_CLICK = 400

// Takes a pointer event. A press puts the caret at the point, a drag
// selects, a press with shift selects to the point, and a double click
// selects the word. Gives true when the drawing changed.
const pointer = (m: Model, e: ClientPointerEvent): boolean => {
  if (e.type === 'up' || e.type === 'leave') {
    m.isDragging = false
    return false
  }
  const isPress = e.type === 'down' && e.button === 'left'
  const isDrag = e.type === 'move' && e.button === 'left' && m.isDragging
  if (!isPress && !isDrag) return false
  const y = Math.floor(e.fine?.y ?? e.y)
  if (isPress && y < m.textTop) return false
  const column = e.fine === undefined ? e.x : Math.round(e.fine.x)
  const at = offsetAt(m.rows, m.top + y - m.textTop, column)
  catchUp(m)
  let buf: Buffer
  if (isPress) {
    const isDouble = at === m.lastPress.at && m.now - m.lastPress.time < DOUBLE_CLICK
    m.lastPress = { at, time: m.now }
    m.isDragging = true
    buf = isDouble ? B.selectWord(m.buf, at) : B.moveTo(m.buf, at, e.shift === true)
  } else {
    buf = B.moveTo(m.buf, at, true)
  }
  if (buf.caret === m.buf.caret && buf.anchor === m.buf.anchor) return false
  m.buf = buf
  if (isPress) record(m, '(click)', 'move', `caret at ${at}`)
  return true
}

// Gives the text after the return key. At the start of a row that wraps,
// a break alone leaves the rows as they are. There the key takes the space
// at the wrap and leaves an empty row, as it does at the start of a line.
const lineBreak = (m: Model): Buffer => {
  const { text, caret } = m.buf
  const row = m.rows[caretRow(m.rows, caret)]
  const isWrap = !B.hasSelection(m.buf) && row?.start === caret && caret > 0 && text[caret - 1] === ' '
  if (!isWrap) return B.insert(m.buf, '\n', 't')
  return B.insert(B.moveTo(B.moveTo(m.buf, caret - 1, false), caret, true), '\n\n', 't')
}

type Command = keyof EditorProps['keys']

const COMMANDS: Command[] = ['accept', 'dismiss', 'undo', 'redo', 'next', 'previous', 'mode']

const commandOf = (m: Model, e: ClientKeyEvent): Command | undefined =>
  COMMANDS.find(name => matches(m.props.keys[name], e))

// Runs a command. `did` says what it did, for the trace.
const runCommand = (m: Model, command: Command): { isChanged: boolean; did: string } => {
  const note = m.coach.note
  const isShown = m.coach.mode === 'stop' || m.coach.mode === 'offer'
  const noNote = note === null ? 'no note' : `the note is not shown (${m.coach.mode})`
  const done = (isChanged: boolean, did: string) => ({ isChanged, did })
  switch (command) {
    case 'undo':
    case 'redo': {
      const buf = command === 'undo' ? B.undo(m.buf) : B.redo(m.buf)
      return buf === m.buf ? done(false, 'nothing to do') : done(edit(m, buf), 'done')
    }
    case 'next':
    case 'previous':
      queue(m, { type: 'section', way: command === 'next' ? 1 : -1 })
      return done(false, 'sent')
    case 'mode':
      queue(m, { type: 'mode' })
      return done(false, 'sent')
    case 'dismiss': {
      if (note === null || !isShown) {
        queue(m, { type: 'skip' })
        return done(false, `skip (${noNote})`)
      }
      queue(m, { type: 'note', note: note.id, action: 'dismiss' })
      m.coach = C.finishNote(m.coach)
      return done(true, 'dismissed')
    }
    // The accept key applies the fix of the note. When the note has no
    // fix and asks a question, the key opens a line for the answer.
    case 'accept': {
      if (note === null || !isShown) return done(false, noNote)
      if (note.fix !== undefined) {
        queue(m, { type: 'note', note: note.id, action: 'accept' })
        const buf = B.replaceRange(m.buf, note.from, note.to, note.fix, 'c')
        m.coach = C.finishNote(m.coach)
        return done(edit(m, buf), 'applied')
      }
      if (note.ask === undefined) return done(false, 'the note has no fix and no question')
      queue(m, { type: 'note', note: note.id, action: 'go' })
      const end = sentences(m.buf.text).find(s => s.end >= note.to)?.end ?? m.buf.text.length
      const moved = B.moveTo(m.buf, end, false)
      const buf = B.insert(moved, '\n\n', 't')
      m.coach = C.finishNote(m.coach)
      return done(edit(m, buf), 'opened a line')
    }
  }
}

type Unsent = {
  [K in EditorEvent['type']]: Omit<Extract<EditorEvent, { type: K }>, 'id'>
}[EditorEvent['type']]

const queue = (m: Model, event: Unsent) => {
  m.events.push({ ...event, id: m.nextEvent++ } as EditorEvent)
}

const moveOf = (m: Model, e: ClientKeyEvent): Buffer | undefined => {
  const b = m.buf
  const isExtend = e.shift === true
  const mac = m.props.isRich && e.meta === true ? macMoveOf(m, e) : undefined
  if (mac !== undefined) return mac
  const isWord = e.meta === true || e.ctrl === true
  switch (e.key) {
    case 'left':
      return isWord ? B.wordLeft(b, isExtend) : B.left(b, isExtend)
    case 'right':
      return isWord ? B.wordRight(b, isExtend) : B.right(b, isExtend)
    case 'up':
    case 'down': {
      const row = m.rows[caretRow(m.rows, b.caret)]
      const goal = b.goal ?? b.caret - (row?.start ?? 0)
      const at = verticalMove(m.rows, b.caret, e.key === 'up' ? -1 : 1, goal)
      const edge = e.key === 'up' ? 0 : b.text.length
      return B.moveTo(b, at ?? edge, isExtend, goal)
    }
    case 'home': {
      const row = m.rows[caretRow(m.rows, b.caret)]
      return B.moveTo(b, row?.start ?? 0, isExtend)
    }
    case 'end': {
      const row = m.rows[caretRow(m.rows, b.caret)]
      return B.moveTo(b, row?.end ?? b.text.length, isExtend)
    }
    case 'backspace':
      return e.meta === true || e.ctrl === true
        ? B.remove(B.wordLeft(b, true), 'back')
        : B.remove(b, 'back')
    case 'delete':
      return B.remove(b, 'forward')
    default:
      return undefined
  }
}

// Gives the move of a cmd key on the desktop, as in a Mac app: cmd+left
// and cmd+right go to the row's start and end, cmd+up and cmd+down to the
// start and end of the text, and cmd+backspace removes to the row's start.
const macMoveOf = (m: Model, e: ClientKeyEvent): Buffer | undefined => {
  const b = m.buf
  const isExtend = e.shift === true
  const row = m.rows[caretRow(m.rows, b.caret)]
  switch (e.key) {
    case 'left':
      return B.moveTo(b, row?.start ?? 0, isExtend)
    case 'right':
      return B.moveTo(b, row?.end ?? b.text.length, isExtend)
    case 'up':
      return B.moveTo(b, 0, isExtend)
    case 'down':
      return B.moveTo(b, b.text.length, isExtend)
    case 'backspace': {
      const start = row?.start ?? 0
      if (b.anchor !== b.caret || b.caret === start) return B.remove(b, 'back')
      return B.remove(B.moveTo(b, start, true), 'back')
    }
    default:
      return undefined
  }
}

// Names that hosts give the return key.
const RETURN_KEYS = new Set(['return', 'enter', '\r', '\n', '\r\n'])

// Gives the text that a key types, or undefined for a key that types none.
// `ctrl+j` also types a line break, for a host that keeps the return key.
const textOf = (e: ClientKeyEvent): string | undefined => {
  if (e.ctrl === true && e.meta !== true && e.key.toLowerCase() === 'j') return '\n'
  if (e.ctrl === true || e.meta === true) return undefined
  if (RETURN_KEYS.has(e.key.toLowerCase())) return '\n'
  if (e.key === 'space') return ' '
  if (isSpecial(e.key)) return undefined
  if (/[\u0000-\u0008\u000b-\u001f\u007f]/.test(e.key)) return undefined
  return e.key
}

// Takes a new buffer. Keeps the note on its text.
const edit = (m: Model, buf: Buffer): boolean => {
  if (buf === m.buf) return false
  if (buf.text !== m.buf.text) {
    const { from, to, length } = diff(m.buf.text, buf.text)
    m.coach = C.shift(m.coach, from, to, length, buf.text)
    m.isDirty = true
    m.lastEdit = m.now
  }
  m.buf = buf
  return true
}

// Gives the one range of `before` that an edit replaced to make `after`.
const diff = (before: string, after: string) => {
  let from = 0
  const most = Math.min(before.length, after.length)
  while (from < most && before[from] === after[from]) from++
  let tail = 0
  while (
    tail < most - from &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) {
    tail++
  }
  return { from, to: before.length - tail, length: after.length - tail - from }
}

const draw = (m: Model, surface: ClientSurface<State>): RenderElement => {
  const { Box, Text } = surface.elements
  const { buf, coach } = m
  const note = coach.note
  const isNoteShown = note !== null && (coach.mode === 'stop' || coach.mode === 'offer')
  const isRich = m.props.isRich
  const width = surface.columns > 0 ? surface.columns : 60
  const columns = isRich ? Math.min(width, RICH_COLUMNS) : width
  const panel = m.props.coach.isRevise ? panelRows(m, isNoteShown, isRich ? columns - 2 : columns, isRich) : []
  m.textTop = panel.length
  m.rows = layout({
    text: buf.text,
    caret: buf.caret,
    selection: B.selection(buf),
    mark:
      isNoteShown && note !== null
        ? { from: note.from, to: note.to, isCut: coach.mode === 'offer' && note.fix !== undefined }
        : null,
    paragraph: paragraphAt(buf.text, buf.caret),
    links: linkMarkup(buf.text),
    columns,
  })
  const room = Math.max(1, surface.rows - panel.length)
  const height = m.props.isWindowed && surface.rows > 0 ? room : m.rows.length
  const at = caretRow(m.rows, buf.caret)
  if (at < m.top) m.top = at
  if (at >= m.top + height) m.top = at - height + 1
  m.top = Math.max(0, Math.min(m.top, Math.max(0, m.rows.length - height)))
  const shown = m.rows.slice(m.top, m.top + height)
  if (isRich) return drawRich(m, surface, panel, shown)
  return (
    <Box flexDirection="column" flexGrow={1}>
      {panel.map((row, i) => (
        <Box key={`panel-${i}`}>
          <Text wrap="clip" mono {...PANEL_STYLES[row.style]}>
            {row.text === '' ? ' ' : row.text}
          </Text>
        </Box>
      ))}
      {shown.map((row, i) => (
        <Box key={`row-${m.top + i}`}>
          <Text wrap="clip" mono>
            {row.cells.length === 0
              ? ' '
              : runs(row.cells).map(run => (
                  <Text mono {...STYLES[run.style]}>{run.text}</Text>
                ))}
          </Text>
        </Box>
      ))}
    </Box>
  )
}

// Draws the editor on the desktop. The pane puts it on the monospaced
// grid, so that a pointer cell is one character. The note is in a block
// with an accent bar, and the caret is a thin bar over the text, so the
// letters do not move when the caret moves.
const drawRich = (
  m: Model,
  surface: ClientSurface<State>,
  panel: readonly PanelRow[],
  shown: readonly Row[],
): RenderElement => {
  const { Box, Text } = surface.elements
  const text = m.buf.text
  const caret = m.buf.caret
  const isCaretShown = !B.hasSelection(m.buf)
  return (
    <Box flexDirection="column" flexGrow={1}>
      {panel.map((row, i) => (
        <Box key={`panel-${i}`} flexDirection="row">
          <Text color={ACCENT}>{i === panel.length - 1 ? '  ' : '▎ '}</Text>
          <Text wrap="clip" {...PANEL_STYLES[row.style]}>
            {row.text === '' ? ' ' : row.text}
          </Text>
        </Box>
      ))}
      {shown.map((row, i) => {
        const isHeading = text.startsWith('#', text.lastIndexOf('\n', row.start - 1) + 1)
        const column = row.cells.findIndex(cell => cell.at === caret)
        const isCaretHere = isCaretShown && column >= 0 && caretRow(m.rows, caret) === m.top + i
        return (
          <Box key={`row-${m.top + i}`}>
            <Text wrap="clip" {...(isHeading ? { weight: 'semibold' } : {})}>
              {row.cells.length === 0
                ? ' '
                : runs(row.cells).map(run => <Text {...RICH_STYLES[run.style]}>{run.text}</Text>)}
            </Text>
            {isCaretHere && (
              <Box position="absolute" top={0} left={column - 0.08} width={0.16} height={1} backgroundColor={ACCENT} />
            )}
          </Box>
        )
      })}
    </Box>
  )
}

const RICH_STYLES: Record<Style, Record<string, unknown>> = {
  text: {},
  faint: { dimColor: true },
  caret: {},
  mark: { color: ACCENT, underline: true },
  cut: { strikethrough: true, dimColor: true },
  select: { backgroundColor: 'subtle' },
  link: { color: ACCENT, underline: true },
  markup: { dimColor: true },
}

// The rows that the note area above the text has in the revise mode. It
// has the same height for every note that fits in it, so the text below
// does not move when a note comes or goes. A line closes it.
const PANEL_ROWS = 4

type PanelStyle = 'note' | 'ask' | 'fix' | 'hint' | 'rule'

type PanelRow = { text: string; style: PanelStyle }

// On the desktop an empty row closes the area in place of the line.
const panelRows = (m: Model, isNoteShown: boolean, columns: number, isRich: boolean): PanelRow[] => {
  const note = m.coach.note
  const rows: PanelRow[] = []
  const add = (line: string, style: PanelStyle) => {
    for (const text of wrapText(line, columns)) rows.push({ text, style })
  }
  if (isNoteShown && note !== null) {
    add(note.text, 'note')
    if (note.ask !== undefined) add(note.ask, 'ask')
    if (note.fix !== undefined) add(`Replace "${m.buf.text.slice(note.from, note.to)}" with "${note.fix}".`, 'fix')
    add(hints(m), 'hint')
  } else {
    add('Notes show here when you stop typing.', 'hint')
  }
  rows.splice(PANEL_ROWS)
  while (rows.length < PANEL_ROWS) rows.push({ text: '', style: 'hint' })
  rows.push({ text: isRich ? '' : '─'.repeat(Math.max(8, columns)), style: 'rule' })
  return rows
}

const PANEL_STYLES: Record<PanelStyle, Record<string, unknown>> = {
  note: { bold: true, color: ACCENT },
  ask: { color: ACCENT },
  fix: {},
  hint: { dimColor: true },
  rule: { dimColor: true },
}

const hints = (m: Model): string => {
  const note = m.coach.note
  const parts: string[] = []
  const keys = m.props.keys
  if (m.coach.mode === 'offer' && note !== null) {
    const action = note.fix !== undefined ? 'accept' : 'answer'
    parts.push(`${keyLabel(keys.accept)} ${action}`)
  }
  parts.push(`${keyLabel(keys.dismiss)} dismiss`)
  return parts.join('   ')
}

const STYLES: Record<Style, Record<string, unknown>> = {
  text: {},
  faint: { dimColor: true },
  caret: { inverse: true },
  mark: { color: ACCENT, underline: true },
  cut: { color: ACCENT, strikethrough: true },
  select: { inverse: true, dimColor: true },
  link: { color: ACCENT },
  markup: { dimColor: true },
}
