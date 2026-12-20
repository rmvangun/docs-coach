// The hooks module of Writing Coach. It opens the writing pane, loads and
// saves drafts, and takes the editor's messages. The editor itself runs in
// `editor.tsx` on the drawing thread.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer, ToolCallResult } from 'claude-code'

import type { Draft, DraftSection, Link } from '../types'
import { ASK_SYSTEM, NOTE_SYSTEM, parseReply, prompt } from './lib/check'
import { LINK_SYSTEM, anchorLink, isUrl, linkId, linkPrompt, parseLinks } from './lib/links'
import type { LinkCandidate } from './lib/links'
import { DESKTOP_KEYS, KEYS, isSyncMessage, keyLabel } from './lib/protocol'
import type { EditorProps, KeyMap, SyncMessage, TraceEntry } from './lib/protocol'
import { draftName, isUnder, realPathOf, resolvePath } from './lib/paths'
import type { Look } from './lib/paths'
import { findQuote, joinSections, splitSections } from './lib/text'

const PANE = 'writing-coach'
const TITLE = 'Writing Coach'
// The accent color: the theme's suggestion color, so it suits light and
// dark themes.
const ACCENT = 'suggestion'
const TOOL = 'write_open'
const TOOL_NAME = 'mcp__writing-coach__write_open'
const DRAFTS = 'writing-coach/drafts'
const TRACE_FILE = 'writing-coach/trace.json'

// How long the hooks module waits before it runs the coach check. A new
// section, a new mode, or a skipped question gets a check soon. After an
// edit, the check waits for the person to stop: the editor sends the text
// 500 ms after the last key. An answer gets a longer wait, so that a short
// stop in an answer does not change the question.
const CHECK_SOON = 300
const CHECK_AFTER_EDIT = 1500
const CHECK_AFTER_ANSWER = 3000
const CHECK_AFTER_NOTE = 800
// The link check waits longer, so that it does not read a name that the
// person still types.
const LINK_AFTER_EDIT = 2500
// The most files of the doc's folder that the link check shows the model.
const LINK_FILES = 60

// The line that shows in the ask mode when the model has no question.
const NO_QUESTION = 'The section has what its reader needs. Change to notes for notes on the text.'

// Change the tag when the fields of Draft change: it declines what an
// earlier version stored, which outlives a reload.
const draft = atom({ plugin: 'writing-coach', key: 'draft' } as const, null, {
  shape: 'draft-3',
})

type OpenRequest = { path: string; facts: string; sources: string[] }

type Opened =
  | { isOpened: true; draft: Draft; isNew: boolean }
  | { isOpened: false; reason: string }

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    tracing.isOn = (await $.env.get('WRITING_COACH_TRACE')) === '1'
    await $.command.register({
      name: 'write',
      description: 'Open a Markdown file in the Writing Coach pane: /write [--full] [--trace] <path>',
    })
    await $.tool.register({
      name: TOOL,
      description: [
        'Open the Writing Coach pane on a Markdown file, so that Ryan writes it himself',
        'with the coach. Use it when Ryan says "writing coach", or asks to write a doc',
        'himself with the coach. Do not write the doc for him.',
        '`path` is the file to write. It MUST be under a working folder of this session.',
        'A file that does not exist opens empty. Each H2 heading is one section.',
        '`facts` is a fact sheet: short lines of facts that the doc must hold, which you',
        'take from the sources. `sources` lists the folders that hold the source material.',
      ].join(' '),
      inputSchema: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'The Markdown file to write.' },
          facts: { type: 'string', description: 'The fact sheet, one fact on each line.' },
          sources: {
            type: 'array',
            items: { type: 'string' },
            description: 'The folders that hold the source material.',
          },
        },
        required: ['path'],
        additionalProperties: false,
      },
    })

    return next(e)
  })

  on('command.run', { command: 'write' }, async ($, e) => {
    // `--full` seats the pane in the whole window. The engine seats a pane
    // full only for an open that the person asked for, so the flag is on
    // the command and not on a key in the editor.
    const { path, isFull, isTrace } = parseWriteArgs(e.args)
    if (isTrace) {
      tracing.isOn = true
      tracing.entries = []
      await log($, `trace on: /write ${e.args.trim()}`)
    }
    const traced = isTrace ? ` The trace goes to ~/${TRACE_FILE}.` : ''
    if (path === '') {
      const open = await update($, draft, one => (one === null ? one : { ...one, isFull }))
      if (open === null) return { text: 'Give a file: /write [--full] <path>' }
      await show($, open.isFull)
      return { text: `Writing Coach: ${open.path}.${traced}` }
    }
    const opened = await openDraft($, { path, facts: '', sources: [] }, isFull)
    if (!opened.isOpened) return { text: opened.reason }
    await show($, opened.draft.isFull)
    schedule($, CHECK_SOON)
    scheduleLinks($, CHECK_SOON)
    return { text: `Writing Coach: ${opened.draft.path}.${traced}` }
  })

  on('tool.call', { tool: TOOL_NAME }, async ($, e): Promise<ToolCallResult> => {
    const input = e as unknown as Record<string, unknown>
    const path = input.path
    const facts = input.facts
    const sources = input.sources
    if (typeof path !== 'string' || path.trim() === '') return { deny: '`path` is required.' }
    if (facts !== undefined && typeof facts !== 'string') return { deny: '`facts` must be a string.' }
    if (
      sources !== undefined &&
      !(Array.isArray(sources) && sources.every(one => typeof one === 'string'))
    ) {
      return { deny: '`sources` must be a list of strings.' }
    }
    const opened = await openDraft($, {
      path: path.trim(),
      facts: facts ?? '',
      sources: (sources as string[] | undefined) ?? [],
    })
    if (!opened.isOpened) return { deny: opened.reason }
    const placed = await show($, opened.draft.isFull)
    schedule($, CHECK_SOON)
    scheduleLinks($, CHECK_SOON)
    const headings = opened.draft.sections.map(one => one.heading || '(no heading)')
    return {
      result: {
        path: opened.draft.abs,
        isNew: opened.isNew,
        isPlaced: placed,
        sections: headings,
        note: 'The pane is open. Ryan writes in it. Do not write the text for him.',
      },
    }
  })

  on('ui.message', async ($, e, next) => {
    if (e.requestId !== PANE || e.element !== 'editor') return next(e)
    if (!isSyncMessage(e.data)) return {}
    const message = e.data
    if (tracing.isOn && message.trace.length > 0) {
      await writeTrace($, message.trace.map(cleanTrace))
    }
    let before: Draft | null = null
    let saved: Draft | null = null
    await update($, draft, open => {
      if (open === null) return open
      const changed = takeSync(open, message)
      before = open
      saved = changed
      return changed
    })
    if (before === null || saved === null) return {}
    await saveDraft($, saved)
    const wait = checkDelay(before, saved)
    if (wait !== undefined) schedule($, wait)
    const linkWait = linkDelay(before, saved)
    if (linkWait !== undefined) scheduleLinks($, linkWait)
    return {}
  })

  // Writes each press and focus move on the pane to the trace. The desktop
  // app does not give the return key to the editor, and these show where it goes.
  on('ui.press', { requestId: PANE }, async ($, e, next) => {
    await log($, `press: ${e.element} on ${e.surface}`)
    return next(e)
  })

  on('ui.focus', { requestId: PANE }, async ($, e, next) => {
    await log($, `focus: ${e.element ?? '(none)'}`)
    return next(e)
  })

  on('ui.fault', async ($, e, next) => {
    if (e.requestId === PANE) $.ui.log(`writing-coach: the editor failed: ${JSON.stringify(e)}`)
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    const open = await read($, draft)
    if (open === null) {
      return (
        <Box flexDirection="column">
          <Text dimColor>No file is open. Run /write &lt;path&gt;.</Text>
        </Box>
      )
    }
    const section = open.sections[open.current] ?? { heading: '', body: '', kinds: '' }
    const name = open.path.split('/').pop() ?? open.path
    const props: EditorProps = {
      docId: `${open.abs}#${open.current}#${open.generation}`,
      doc: section.body,
      kinds: section.kinds,
      coach: { note: open.mode === 'revise' ? open.note : null, isRevise: open.mode === 'revise' },
      links: open.links,
      keys: e.surface === 'terminal' ? KEYS : DESKTOP_KEYS,
      ack: open.ack,
      trace: tracing.isOn,
      isWindowed: e.surface === 'terminal',
      isRich: e.surface !== 'terminal',
    }
    const Client = 'Client' in elements ? elements.Client : undefined
    // On the terminal a click gives the editor the keys, but only the
    // fullscreen layout sends clicks. A pane seated full has the keys.
    const isTerminal = e.surface === 'terminal'
    const isMainScreen = isTerminal && e.viewport?.isFullscreen === false
    const isClickNeeded = isTerminal && !isMainScreen && e.props.placement !== 'full'
    if (!isTerminal) {
      return (
        <Box flexDirection="column" flexGrow={1} padding="md" gap="md">
          <Box flexDirection="row" alignItems="center" gap="sm">
            <Text weight="semibold">{name}</Text>
            {section.heading !== '' && <Text dimColor>{`·  ${section.heading}`}</Text>}
            <Box flexGrow={1} />
            <Button key="mode" plain dimColor={open.mode !== 'ask'} label="Questions" onPress={() => press($, d => setMode(d, 'ask'))} />
            <Button key="notes" plain dimColor={open.mode !== 'revise'} label="Notes" onPress={() => press($, d => setMode(d, 'revise'))} />
          </Box>
          {open.sections.length > 1 && (
            <Box flexDirection="row" flexWrap="wrap" columnGap="md">
              {open.sections.map((one, i) => (
                <Button key={`section-${i}`} plain dimColor={i !== open.current} label={one.heading || '(top)'} onPress={() => press($, d => goSection(d, i))} />
              ))}
            </Box>
          )}
          {open.mode === 'ask' && (
            <Box flexDirection="row" gap="sm" alignItems="flex-start">
              <Text size="heading" color={ACCENT}>
                ▎
              </Text>
              <Box flexGrow={1}>
                <Text size="heading">{open.question ?? 'The coach reads the section…'}</Text>
              </Box>
              {open.question !== null && open.question !== NO_QUESTION && (
                <Button key="skip" dimColor label="Skip" onPress={() => press($, skipQuestion)} />
              )}
            </Box>
          )}
          <Box flexDirection="column" flexGrow={1} paddingX="lg" paddingY="md" borderStyle="round" borderColor="subtle">
            <Box mono flexDirection="column" flexGrow={1}>
              {Client !== undefined ? (
                <Client key="editor" module="./editor.tsx" props={props} flexGrow={1} autoFocus />
              ) : (
                <Text>{section.body}</Text>
              )}
            </Box>
          </Box>
          <Text size="caption" dimColor>
            {hint(open, false)}
          </Text>
        </Box>
      )
    }
    return (
      <Box flexDirection="column" flexGrow={1}>
        <Box>
          <Text>
            <Text dimColor>{name}</Text>
            {section.heading !== '' && <Text bold>{`  ${section.heading}`}</Text>}
            {isClickNeeded && <Text dimColor>{'  Click the text to write in it.'}</Text>}
          </Text>
        </Box>
        {open.sections.length > 1 && (
          <Box>
            <Text wrap="truncate">
              {open.sections.map((one, i) => (
                <Text dimColor={i !== open.current}>{`${one.heading || '(top)'}   `}</Text>
              ))}
            </Text>
          </Box>
        )}
        <Box>
          <Text dimColor>{hint(open, e.surface === 'terminal')}</Text>
        </Box>
        {open.mode === 'ask' && (
          <Box>
            <Text bold color={ACCENT}>
              {open.question ?? 'The coach reads the section…'}
            </Text>
          </Box>
        )}
        <Box>
          <Text> </Text>
        </Box>
        {isMainScreen ? (
          <Box flexDirection="column">
            <Text>{section.body}</Text>
            <Text dimColor>
              The editor needs the fullscreen layout. Start Claude Code with
              CLAUDE_CODE_NO_FLICKER=1.
            </Text>
          </Box>
        ) : Client !== undefined ? (
          <Client key="editor" module="./editor.tsx" props={props} flexGrow={1} autoFocus />
        ) : (
          <Box flexDirection="column">
            <Text>{section.body}</Text>
            <Text dimColor>The editor draws in the terminal and the desktop app.</Text>
          </Box>
        )}
      </Box>
    )
  })
}

type Dollar = EngineInterface

let timer: Timer | undefined
let running: AbortController | undefined
let linkTimer: Timer | undefined
let linking: AbortController | undefined
// The names that the link check gave for each doc, with a URL that
// answered or not, so that it does not look them up again.
const linked = new Map<string, string[]>()
// The notes and questions that the coach gave, for each section, so that
// it does not give the same one again.
const given = new Map<string, { notes: string[]; questions: string[] }>()

// Runs the coach check `ms` from now. A later call moves the check.
function schedule($: Dollar, ms: number) {
  timer?.cancel()
  timer = $.clock.after(ms, () => {
    timer = undefined
    void check($).catch(error => $.ui.log(`writing-coach: the check failed: ${String(error)}`))
  })
}

// Runs the link check `ms` from now. A later call moves the check.
function scheduleLinks($: Dollar, ms: number) {
  linkTimer?.cancel()
  linkTimer = $.clock.after(ms, () => {
    linkTimer = undefined
    void checkLinks($).catch(error => $.ui.log(`writing-coach: the link check failed: ${String(error)}`))
  })
}

// The key help line under the editor. The note line in the editor shows
// the accept key when the note has a fix.
const hint = (open: Draft, isTerminal: boolean): string => {
  const map: KeyMap = isTerminal ? KEYS : DESKTOP_KEYS
  const undo = `${keyLabel(map.undo)} undo  ${keyLabel(map.redo)} redo`
  const keys = `${keyLabel(map.previous)}/${keyLabel(map.next)} section  ${undo}`
  const mode = keyLabel(map.mode)
  const dismiss = keyLabel(map.dismiss)
  const line = isTerminal ? '' : 'ctrl+j new line  '
  return open.mode === 'ask'
    ? `Answer each question in the text, in your own words.  ${dismiss} skip  ${mode} notes  ${line}${keys}`
    : `The coach gives notes on the text.  ${dismiss} dismiss  ${mode} questions  ${line}${keys}`
}

// The trace: with `/write --trace` or WRITING_COACH_TRACE=1, the editor
// sends each key, and the hooks module adds each coach check. Both go to
// TRACE_FILE, one entry on each line, so that a person can show what
// they did and what the plugin did.
type HooksEntry = { at: string; hooks: string }
type Entry = (TraceEntry & { at: string }) | HooksEntry

const tracing: { isOn: boolean; entries: Entry[] } = { isOn: false, entries: [] }

const log = async ($: Dollar, text: string) => {
  if (!tracing.isOn) return
  await writeTrace($, [], text)
}

const writeTrace = async ($: Dollar, keys: TraceEntry[], hooks?: string) => {
  const at = new Date(await $.clock.now()).toISOString().slice(11, 23)
  const added: Entry[] = keys.map(one => ({ at, ...one }))
  if (hooks !== undefined) added.push({ at, hooks: hooks.replace(/\s+/g, ' ').slice(0, 400) })
  tracing.entries = [...tracing.entries, ...added].slice(-1000)
  const lines = tracing.entries.map(one => JSON.stringify(one)).join(',\n')
  await $.fs.write(`${await home($)}/${TRACE_FILE}`, `[\n${lines}\n]\n`)
}

// Asks the session model for a question (the ask mode) or a note (the
// revise mode) on the current section. The reply is used only when the
// section text and the mode did not change while the model read it.
const check = async ($: Dollar) => {
  const open = await read($, draft)
  if (open === null) return
  const section = open.sections[open.current]
  if (section === undefined) return
  const key = `${open.abs}#${open.current}`
  const seen = given.get(key) ?? { notes: [], questions: [] }
  running?.abort()
  const stop = new AbortController()
  running = stop
  const model: string = await $.session.model()
  const current = open.question === NO_QUESTION ? null : open.question
  await log($, `check: ${open.mode} mode, section ${open.current}, ${section.body.length} characters, question ${JSON.stringify(current)}`)
  const reply = await $.model.complete(
    {
      model,
      system: open.mode === 'ask' ? ASK_SYSTEM : NOTE_SYSTEM,
      prompt: prompt({
        path: open.path,
        heading: section.heading,
        headings: open.sections.map(one => one.heading),
        facts: open.facts,
        body: section.body,
        notes: seen.notes,
        questions: seen.questions,
        ...(open.mode === 'ask' ? { current } : {}),
      }),
      maxTokens: 600,
      effort: 'low',
      timeoutMs: 30000,
    },
    { signal: stop.signal },
  )
  if (running === stop) running = undefined
  if (!reply.isAnswered) {
    await log($, `check: no reply from the model: ${reply.reason}`)
    return
  }
  await log($, `reply: ${reply.text}`)
  const result = parseReply(reply.text, section.body)
  if (result === undefined) {
    await log($, 'check: the reply is not valid, so nothing changes')
    return
  }
  const isAsk = open.mode === 'ask'
  // The question stays on the screen until the text answers it.
  if (isAsk && !result.isAnswered && current !== null) {
    await log($, 'check: the text does not answer the question, so it stays')
    return
  }
  const note =
    !isAsk && result.note !== null && !seen.notes.includes(result.note.text) ? result.note : null
  const question =
    isAsk && result.question !== null && !seen.questions.includes(result.question)
      ? result.question
      : null
  const isDone = isAsk && question === null && result.isDone
  if (note === null && question === null && !isDone) {
    await log($, 'check: no new note or question, so nothing changes')
    return
  }
  let isApplied = false
  await update($, draft, now => {
    if (now === null || now.abs !== open.abs || now.generation !== open.generation) return now
    if (now.current !== open.current || now.sections[now.current]?.body !== section.body) return now
    if (now.mode !== open.mode) return now
    isApplied = true
    if (isAsk) return { ...now, question: question ?? NO_QUESTION }
    return { ...now, note: note ?? now.note }
  })
  if (!isApplied) {
    await log($, 'check: the text or mode changed while the model read it, so the reply is not used')
    return
  }
  await log(
    $,
    isAsk
      ? `check: shows question ${JSON.stringify(question ?? NO_QUESTION)}`
      : `check: gives note on ${JSON.stringify(note?.quote)}: ${note?.text}${note?.fix === undefined ? '' : `, fix ${JSON.stringify(note.fix)}`}`,
  )
  given.set(key, {
    notes: note === null ? seen.notes : [...seen.notes, note.text].slice(-20),
    questions: question === null ? seen.questions : [...seen.questions, question].slice(-20),
  })
}

// Asks the session model for links in the current section, checks each
// one, and gives the editor the links that passed. A link to the web
// passes when its URL answers with a 2xx status. A link to a file passes
// when the file is in the doc's folder or under it.
const checkLinks = async ($: Dollar) => {
  const open = await read($, draft)
  if (open === null) return
  const section = open.sections[open.current]
  if (section === undefined || section.body.trim() === '') return
  const seen = linked.get(open.abs) ?? []
  linking?.abort()
  const stop = new AbortController()
  linking = stop
  const folder = open.abs.slice(0, open.abs.lastIndexOf('/'))
  const files = await folderFiles($, folder)
  const model: string = await $.session.model()
  await log($, `links: section ${open.current}, ${section.body.length} characters`)
  const reply = await $.model.complete(
    {
      model,
      system: LINK_SYSTEM,
      prompt: linkPrompt({ path: open.path, body: section.body, files, linked: seen }),
      maxTokens: 500,
      effort: 'low',
      timeoutMs: 30000,
    },
    { signal: stop.signal },
  )
  if (linking === stop) linking = undefined
  if (!reply.isAnswered) {
    await log($, `links: no reply from the model: ${reply.reason}`)
    return
  }
  await log($, `links: reply: ${reply.text}`)
  const found = parseLinks(reply.text, section.body).filter(one => !seen.includes(one.text))
  if (found.length === 0) {
    await log($, 'links: no new link')
    return
  }
  const passed: Link[] = []
  for (const one of found) {
    if (stop.signal.aborted) return
    const isGood = await isReachable($, one, folder)
    await log($, `links: ${JSON.stringify(one.text)} to ${one.url}: ${isGood ? 'passed' : 'failed'}`)
    if (isGood) {
      passed.push({ id: linkId(one.text, one.url), from: one.from, to: one.from + one.text.length, quote: one.text, url: one.url })
    }
  }
  linked.set(open.abs, [...seen, ...found.map(one => one.text)].slice(-100))
  if (passed.length === 0) return
  await update($, draft, now => {
    if (now === null || now.abs !== open.abs || now.generation !== open.generation) return now
    if (now.current !== open.current) return now
    const text = now.sections[now.current]?.body ?? ''
    const added = passed
      .map(one => anchorLink(one, text))
      .filter((one): one is Link => one !== null && !now.links.some(other => other.id === one.id))
    return added.length === 0 ? now : { ...now, links: [...now.links, ...added] }
  })
}

const isReachable = async ($: Dollar, link: LinkCandidate, folder: string): Promise<boolean> => {
  if (!isUrl(link.url)) return $.fs.exists(`${folder}/${link.url}`).catch(() => false)
  try {
    const response = await $.http.fetch(link.url, { timeoutMs: 8000 })
    return response.ok
  } catch {
    return false
  }
}

// The files and folders in `folder` and one level under it, as paths from
// `folder`. Hidden entries are left out.
const folderFiles = async ($: Dollar, folder: string): Promise<string[]> => {
  const list = async (path: string) => {
    try {
      return (await $.fs.list(path)).filter(one => !one.name.startsWith('.'))
    } catch {
      return []
    }
  }
  const found: string[] = []
  for (const one of await list(folder)) {
    if (one.kind !== 'dir') {
      found.push(one.name)
      continue
    }
    found.push(`${one.name}/`)
    for (const inner of await list(`${folder}/${one.name}`)) {
      found.push(`${one.name}/${inner.name}${inner.kind === 'dir' ? '/' : ''}`)
    }
  }
  return found.slice(0, LINK_FILES)
}

const parseWriteArgs = (args: string): { path: string; isFull: boolean; isTrace: boolean } => {
  const words = args.trim().split(/\s+/).filter(Boolean)
  const flags = ['--full', '--trace']
  return {
    path: words.filter(one => !flags.includes(one)).join(' '),
    isFull: words.includes('--full'),
    isTrace: words.includes('--trace'),
  }
}

const home = async ($: Dollar): Promise<string> => (await $.env.get('HOME')) ?? '~'

// Opens (or seats again) the writing pane. Gives true when a surface
// placed it.
const show = async ($: Dollar, isFull: boolean): Promise<boolean> => {
  const opened = await $.ui.open({
    id: PANE,
    title: TITLE,
    focus: true,
    ...(isFull ? { placement: 'full' as const } : {}),
  })
  return opened.isPlaced === true
}

// Loads a draft for `request.path` into the pane state. A draft that the
// store holds for the same file wins over the file, so that work that
// Ryan did not save to the file comes back.
const openDraft = async ($: Dollar, request: OpenRequest, isFull = false): Promise<Opened> => {
  const cwd: string = await $.session.cwd()
  const root: string = await $.session.root()
  const userHome = await home($)
  const abs = resolvePath(cwd, request.path, userHome)
  const folders = [cwd, root, ...(await addedFolders($))]
  // Compare where the path and the folders land, so that a symbolic link
  // in a working folder cannot open a file outside all of them.
  const look: Look = {
    stat: (path, options) => $.fs.stat(path, options),
    exists: path => $.fs.exists(path),
  }
  const real = await realPathOf(look, abs)
  const realFolders = await Promise.all(folders.map(one => realPathOf(look, resolvePath('/', one, userHome))))
  const isInside =
    real !== undefined && realFolders.some(folder => folder !== undefined && isUnder(real, folder))
  if (!isInside) {
    return {
      isOpened: false,
      reason: `${request.path} is not under a working folder of this session (${folders.join(', ')}).`,
    }
  }
  if (!/\.(md|markdown|mdx|txt)$/i.test(abs) || !/\.(md|markdown|mdx|txt)$/i.test(real)) {
    return { isOpened: false, reason: `${request.path} is not a Markdown file.` }
  }
  const before = await read($, draft)
  const stored = (await $.store.get(storeKey(abs))) as StoredDraft | undefined
  let sections: DraftSection[]
  let current = 0
  let isNew = false
  if (isStoredDraft(stored)) {
    sections = stored.sections
    current = Math.min(stored.current, sections.length - 1)
  } else if (await $.fs.exists(real)) {
    const text: string = await $.fs.read(real)
    sections = splitSections(text).map(one => ({ ...one, kinds: '-'.repeat(one.body.length) }))
  } else {
    sections = [{ heading: '', body: '', kinds: '' }]
    isNew = true
  }
  const loaded: Draft = {
    path: request.path,
    abs,
    sections,
    current,
    generation: (before?.generation ?? 0) + 1,
    ack: before?.ack ?? 0,
    facts: request.facts,
    sources: request.sources,
    mode: 'ask',
    note: null,
    question: null,
    links: [],
    isFull,
  }
  await update($, draft, () => loaded)
  return { isOpened: true, draft: loaded, isNew }
}

const addedFolders = async ($: Dollar): Promise<string[]> => {
  try {
    const { value } = await $.state.get({ plugin: 'engine', key: 'rules' })
    const rules = value as { directories?: { path: string }[] } | undefined
    return (rules?.directories ?? []).map(one => one.path)
  } catch {
    return []
  }
}

type StoredDraft = { abs: string; sections: DraftSection[]; current: number }

const storeKey = (abs: string) => `draft:${abs}`

const isStoredDraft = (value: unknown): value is StoredDraft => {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.abs === 'string' &&
    typeof v.current === 'number' &&
    Array.isArray(v.sections) &&
    v.sections.length > 0 &&
    v.sections.every(
      (one: unknown) =>
        typeof one === 'object' &&
        one !== null &&
        typeof (one as DraftSection).heading === 'string' &&
        typeof (one as DraftSection).body === 'string' &&
        typeof (one as DraftSection).kinds === 'string' &&
        (one as DraftSection).body.length === (one as DraftSection).kinds.length,
    )
  )
}

// Saves the draft to the store and to a Markdown file under
// `~/writing-coach/drafts/`. The file that Ryan opened stays as it was.
const saveDraft = async ($: Dollar, open: Draft) => {
  const stored: StoredDraft = { abs: open.abs, sections: open.sections, current: open.current }
  await $.store.set(storeKey(open.abs), stored)
  await $.fs.write(`${await home($)}/${DRAFTS}/${draftName(open.abs)}.md`, joinSections(open.sections))
}

// Takes one sync message from the editor into the draft: the text of the
// current section, then the events that the draft has not taken.
const takeSync = (open: Draft, message: SyncMessage): Draft => {
  const docId = `${open.abs}#${open.current}#${open.generation}`
  let out: Draft = open
  if (message.docId === docId) {
    const sections = open.sections.map((one, i) =>
      i === open.current ? { ...one, body: message.text, kinds: message.kinds } : one,
    )
    const links = open.links.map(one => anchorLink(one, message.text)).filter((one): one is Link => one !== null)
    out = { ...out, sections, note: anchorNote(open.note, message.text), links }
  }
  for (const event of message.events) {
    if (typeof event !== 'object' || event === null || typeof event.id !== 'number') continue
    if (event.id <= out.ack) continue
    out = { ...out, ack: event.id }
    if (message.docId !== docId) continue
    if (event.type === 'section' && (event.way === 1 || event.way === -1)) {
      out = goSection(out, out.current + event.way)
    } else if (event.type === 'note') {
      out = { ...out, note: null }
    } else if (event.type === 'mode') {
      out = setMode(out, out.mode === 'ask' ? 'revise' : 'ask')
    } else if (event.type === 'skip') {
      out = skipQuestion(out)
    }
  }
  return out
}

// Goes to section `index`, kept in range.
const goSection = (open: Draft, index: number): Draft => {
  const current = Math.max(0, Math.min(open.sections.length - 1, index))
  if (current === open.current) return open
  return { ...open, current, generation: open.generation + 1, note: null, question: null, links: [] }
}

const setMode = (open: Draft, mode: Draft['mode']): Draft =>
  mode === open.mode ? open : { ...open, mode, note: null, question: null }

const skipQuestion = (open: Draft): Draft => (open.mode === 'ask' ? { ...open, question: null } : open)

// Changes the draft for a button press, saves it, and starts the checks
// that the change needs.
const press = async ($: Dollar, change: (open: Draft) => Draft) => {
  let before: Draft | null = null
  let saved: Draft | null = null
  await update($, draft, open => {
    if (open === null) return open
    before = open
    saved = change(open)
    return saved
  })
  if (before === null || saved === null || saved === before) return
  await log($, `press: mode ${(saved as Draft).mode}, section ${(saved as Draft).current}`)
  await saveDraft($, saved)
  const wait = checkDelay(before, saved)
  if (wait !== undefined) schedule($, wait)
  const linkWait = linkDelay(before, saved)
  if (linkWait !== undefined) scheduleLinks($, linkWait)
}

// Moves the note to its quote in the new text, or gives null when the
// quote is not there.
const anchorNote = (note: Draft['note'], text: string): Draft['note'] => {
  if (note === null || note.quote === undefined) return note
  const from = findQuote(text, note.quote, note.from)
  return from < 0 ? null : { ...note, from, to: from + note.quote.length }
}

// Gives the wait before the next coach check, or undefined when the sync
// changed nothing that the coach reads.
const checkDelay = (before: Draft, after: Draft): number | undefined => {
  if (after.current !== before.current || after.generation !== before.generation) return CHECK_SOON
  if (after.mode !== before.mode) return CHECK_SOON
  if (before.question !== null && after.question === null) return CHECK_SOON
  if (before.note !== null && after.note === null) return CHECK_AFTER_NOTE
  const was = before.sections[before.current]?.body
  const is = after.sections[after.current]?.body
  if (was === is) return undefined
  return after.mode === 'ask' ? CHECK_AFTER_ANSWER : CHECK_AFTER_EDIT
}

// Gives the wait before the next link check, or undefined when the text
// of the section did not change.
const linkDelay = (before: Draft, after: Draft): number | undefined => {
  if (after.current !== before.current || after.generation !== before.generation) return CHECK_SOON
  const was = before.sections[before.current]?.body
  const is = after.sections[after.current]?.body
  return was === is ? undefined : LINK_AFTER_EDIT
}

const cleanTrace = (entry: TraceEntry): TraceEntry => ({
  key: String(entry.key).slice(0, 24),
  length: Number(entry.length) || 0,
  mods: String(entry.mods).slice(0, 24),
  gap: Number(entry.gap) || 0,
  verdict: entry.verdict,
  ...(typeof entry.draw === 'number' ? { draw: entry.draw } : {}),
  ...(typeof entry.did === 'string' ? { did: entry.did.slice(0, 200) } : {}),
  ...(typeof entry.coach === 'string' ? { coach: entry.coach.slice(0, 12) } : {}),
  ...(isChange(entry.change)
    ? {
        change: {
          at: entry.change.at,
          removed: entry.change.removed.slice(0, 60),
          added: entry.change.added.slice(0, 60),
        },
      }
    : {}),
})

const isChange = (value: unknown): value is NonNullable<TraceEntry['change']> => {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return typeof v.at === 'number' && typeof v.removed === 'string' && typeof v.added === 'string'
}
