// The editor server. Claude Code starts it as a stdio MCP server with no
// tools of its own. It serves the editor page on 127.0.0.1, keeps the draft
// of each document, and passes each model check and each save to the hooks
// module through the spool. The server has no API key and no model.

import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseBrief } from '../../lib/brief'
import { applyCoverage, markHeadings, setSkipped } from '../../lib/coverage'
import { blockText, insertedBlocks, trackBlocks, type Origin, type Staleness } from '../../lib/fresh'
import { failureText } from '../../lib/answers'
import { isValidWord } from '../../lib/words'
import { startDraft, type Draft } from '../../lib/draft'
import { DISMISSED_MAX, headingsOf, linkedNames } from '../../lib/links'
import { GATE, MAX_VISIBLE, NoteGate } from '../../lib/notes'
import { draftName, hashText } from '../../lib/paths'
import { firstDiff, mergeFacts, mergeSnippets, nextSection, readSnippets, sectionKey, type Section } from '../../lib/research'
import type { Answer, OpenRequest, Request } from '../../lib/spool'
import { isRework, isReworkShape, mapReworkLines, statusesFromRework, type Rework } from '../../lib/rework'
import { proseOf, scaffoldLineMap, withoutScaffolds } from '../../lib/text'
import type { Brief, TopicStatus } from '../../lib/types'
import { readDraft, writeDraft } from './store'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = process.env.CLAUDE_PLUGIN_ROOT ?? path.resolve(HERE, '..')
const SESSION = (process.env.CLAUDE_CODE_SESSION_ID ?? 'nosession').replace(/[^\w-]/g, '')
const DATA = process.env.CLAUDE_PLUGIN_DATA ?? path.join(os.homedir(), '.claude', 'plugins', 'data', 'docs-coach')
const SPOOL = path.join(ROOT, 'spool', SESSION)

// The files that the page loads on demand, by request path.
const CHUNKS = new Map([
  ['/mermaid.js', 'mermaid.js'],
  ['/dictionary.js', 'dictionary.js'],
])

const BODY_MAX = 3_000_000
const COVER_PAUSE_MS = 3000
const COVER_GAP_MS = 8000
const COVER_URGENT_MS = 1000
const COVER_URGENT_GAP_MS = 3000
const COVER_MIN_CHARS = 20
const WAIT_MODEL_MS = 70_000
const WAIT_SAVE_MS = 15_000
// Research waits this long between two passes, and it reads the section
// that the person writes after this long with no edit.
const RESEARCH_GAP_MS = 30_000
const RESEARCH_PAUSE_MS = 75_000
const WAIT_RESEARCH_MS = 150_000
const RESEARCHED_MAX = 400
const FRESH_PAUSE_MS = 1500
const FRESH_EVERY_MS = 5000

fs.mkdirSync(SPOOL, { recursive: true })

const token = crypto.randomBytes(16).toString('hex')
let port = 0

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))

const isSame = (a: string | null, b: string): boolean => {
  const left = Buffer.from(a ?? '')
  const right = Buffer.from(b)
  return left.length === right.length && crypto.timingSafeEqual(left, right)
}

// ---- the spool ----------------------------------------------------------

const writeAtomic = (file: string, value: unknown): void => {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value))
  fs.renameSync(`${file}.tmp`, file)
}

// Sends a request to the hooks module and waits for its answer.
const ask = async (request: Request, timeoutMs: number): Promise<Answer> => {
  const reply = path.join(SPOOL, `rep-${request.id}.json`)
  writeAtomic(path.join(SPOOL, `req-${request.id}.json`), request)
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    if (fs.existsSync(reply)) {
      try {
        const answer = JSON.parse(fs.readFileSync(reply, 'utf8')) as Answer
        fs.rmSync(reply, { force: true })
        return answer.ok ? answer : { ...answer, error: failureText(answer.error) }
      } catch {
        // The file is not complete yet. Read it again.
      }
    }
    await sleep(100)
  }
  fs.rmSync(path.join(SPOOL, `req-${request.id}.json`), { force: true })
  return { id: request.id, ok: false, error: 'The plugin did not answer. Check that the session still runs.' }
}

const newId = (kind: string): string => `${kind}-${crypto.randomBytes(5).toString('hex')}`

// ---- documents ----------------------------------------------------------

type Doc = {
  key: string
  path: string
  abs: string
  brief: Brief
  draft: Draft
  gate: NoteGate
  clients: Set<http.ServerResponse>
  lastChecked: string
  lastCheckAt: number
  isChecking: boolean
  coverTimer: NodeJS.Timeout | undefined
  isSaving: boolean
  // The absolute path of the source of each topic, by the source.
  files: Record<string, string>
  // The source file of each block that a refresh put in the draft, by the
  // text of the block.
  codeSources: Map<string, Origin>
  // The texts in `codeSources` that are Mermaid diagrams.
  diagramTexts: Set<string>
  // The text of the code and the diagram of each topic, as the brief gave them.
  topicTexts: Map<string, { code?: string; mermaid?: string }>
  freshTimer: NodeJS.Timeout | undefined
  isFreshing: boolean
  // The last list of stale blocks that the page got, as text.
  staleSent: string
  // True when the file had text before the coach began. The coach then
  // reads the doc against the topics instead of waiting for the person
  // to write.
  isRework: boolean
  // The last result of the reading, for a doc in rework mode.
  rework: Rework | undefined
  // The words of the word list of the repository.
  words: string[]
  isScanning: boolean
  isRescan: boolean
  // The names that the page showed when it asked for the newest pass.
  offered: string[]
  isResearching: boolean
  lastResearchAt: number
  researchTimer: NodeJS.Timeout | undefined
  // The place of the newest edit, for the research pass.
  lastEditAt: number | undefined
}

const docs = new Map<string, Doc>()

const send = (doc: Doc, event: string, data: unknown): void => {
  const message = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  for (const client of doc.clients) client.write(message)
}

const persist = (doc: Doc): void => {
  try {
    writeDraft(DATA, doc.draft)
  } catch {
    // The draft copy is a convenience. A failed write must not stop the editor.
  }
}

const openDoc = (request: OpenRequest): { url: string } | { error: string } => {
  const parsed = parseBrief(request.brief)
  if (!parsed.isValid) return { error: parsed.reason }
  const key = draftName(request.abs)
  const old = docs.get(key)
  const fileText = request.text
  const draft = startDraft(request.abs, parsed.brief, fileText, old?.draft ?? readDraft(DATA, request.abs, fileText))
  const doc: Doc = old ?? {
    key,
    path: request.path,
    abs: request.abs,
    brief: parsed.brief,
    draft,
    gate: new NoteGate(GATE),
    clients: new Set(),
    lastChecked: '',
    lastCheckAt: 0,
    isChecking: false,
    coverTimer: undefined,
    isSaving: false,
    files: {},
    codeSources: new Map(),
    diagramTexts: new Set(),
    topicTexts: new Map(),
    freshTimer: undefined,
    isFreshing: false,
    staleSent: '',
    isRework: false,
    rework: undefined,
    words: [],
    isScanning: false,
    isRescan: false,
    offered: [],
    isResearching: false,
    lastResearchAt: 0,
    researchTimer: undefined,
    lastEditAt: undefined,
  }
  // A new base text needs a new coverage check, even when the text is the
  // same as the text that the last check read.
  if (old !== undefined && old.draft.baseHash !== draft.baseHash) doc.lastChecked = ''
  doc.isRework = isRework(fileText ?? '')
  if (!doc.isRework) doc.rework = undefined
  doc.words = Array.isArray(request.words) ? request.words.filter(isValidWord) : []
  doc.path = request.path
  doc.brief = parsed.brief
  doc.files = request.files ?? {}
  doc.draft = draft
  docs.set(key, doc)
  persist(doc)
  scheduleCoverage(doc, doc.isRework && doc.rework === undefined)
  send(doc, 'state', stateOf(doc))
  return { url: `http://127.0.0.1:${port}/?t=${token}&d=${key}` }
}

const stateOf = (doc: Doc) => ({
  path: doc.path,
  text: doc.draft.text,
  brief: doc.brief,
  statuses: doc.draft.statuses,
  skippedQuestions: doc.draft.skippedQuestions,
  scaffolds: doc.draft.scaffolds ?? [],
  isRework: doc.isRework,
  rework: doc.rework ?? null,
  words: doc.words,
  snippets: doc.draft.snippets ?? [],
  web: doc.draft.web === true,
  isSaved: hashText(doc.draft.text) === doc.draft.baseHash,
})

const errorText = (error: unknown): string => (error instanceof Error ? error.message : 'The check failed.')

// ---- coverage -----------------------------------------------------------

// `isUrgent` is for a new paragraph: the person is about to write about the
// next topic, so the check runs after a shorter pause.
const scheduleCoverage = (doc: Doc, isUrgent = false): void => {
  if (doc.coverTimer !== undefined) clearTimeout(doc.coverTimer)
  const pause = isUrgent ? COVER_URGENT_MS : COVER_PAUSE_MS
  const gap = isUrgent ? COVER_URGENT_GAP_MS : COVER_GAP_MS
  const wait = Math.max(pause, doc.lastCheckAt + gap - Date.now())
  doc.coverTimer = setTimeout(() => void checkCoverage(doc), wait)
}

const checkCoverage = async (doc: Doc): Promise<void> => {
  doc.coverTimer = undefined
  const text = doc.draft.text
  const own = withoutScaffolds(text, doc.draft.scaffolds ?? [])
  if (doc.isChecking) return scheduleCoverage(doc)
  if (text === doc.lastChecked || proseOf(own).trim().length < COVER_MIN_CHARS) return
  doc.isChecking = true
  doc.lastCheckAt = Date.now()
  send(doc, 'busy', { what: 'coverage' })
  try {
    const id = newId('cov')
    const answer = await ask(
      doc.isRework ? { id, kind: 'rework', brief: doc.brief, text: own } : { id, kind: 'coverage', brief: doc.brief, text: own, known: doc.draft.facts ?? [] },
      WAIT_MODEL_MS,
    )
    if (answer.ok && answer.kind === 'rework' && isReworkShape(answer.rework, doc.brief)) {
      doc.lastChecked = text
      // The result counts the lines of `own`. The editor shows `text`.
      doc.rework = mapReworkLines(answer.rework, scaffoldLineMap(text, doc.draft.scaffolds ?? []))
      doc.draft.statuses = markHeadings(statusesFromRework(doc.draft.statuses, answer.rework), doc.brief, doc.draft.text)
      persist(doc)
      send(doc, 'rework', { rework: doc.rework, statuses: doc.draft.statuses })
    } else if (answer.ok && answer.kind === 'coverage') {
      doc.lastChecked = text
      // Read the reply against the text that it checked. Later typing
      // moves the evidence, so a stale reply may lose a state, never gain one.
      const replies = answer.topics as Parameters<typeof applyCoverage>[1]
      const next = applyCoverage(doc.draft.statuses, replies, withoutScaffolds(doc.draft.text, doc.draft.scaffolds ?? []))
      doc.draft.statuses = markHeadings(next, doc.brief, doc.draft.text)
      persist(doc)
      send(doc, 'statuses', { statuses: doc.draft.statuses })
    } else {
      send(doc, 'problem', { what: 'coverage', error: answer.ok ? 'The answer is not valid.' : answer.error })
    }
  } catch (error) {
    send(doc, 'problem', { what: 'coverage', error: errorText(error) })
  } finally {
    doc.isChecking = false
    send(doc, 'idle', { what: 'coverage' })
    if (doc.draft.text !== doc.lastChecked) scheduleCoverage(doc)
  }
}

// ---- research -----------------------------------------------------------

// Starts a research pass on the first section that is ready, or sets a
// timer for it. `editAt` is the place of the newest edit. The section that
// holds it waits, because the person still writes it. Without `editAt`,
// each section is ready: the person saved, or stopped for a long time.
const scheduleResearch = (doc: Doc, editAt?: number): void => {
  if (doc.researchTimer !== undefined) clearTimeout(doc.researchTimer)
  doc.researchTimer = undefined
  const later = (wait: number, at?: number): void => {
    doc.researchTimer = setTimeout(() => scheduleResearch(doc, at), wait)
    doc.researchTimer.unref()
  }
  const done = new Set(doc.draft.researched ?? [])
  const section = nextSection(doc.draft.text, done, editAt)
  if (section === undefined) {
    if (editAt !== undefined && nextSection(doc.draft.text, done) !== undefined) later(RESEARCH_PAUSE_MS)
    return
  }
  // A pass that runs now calls this function again when it ends.
  if (doc.isResearching) return
  const wait = doc.lastResearchAt + RESEARCH_GAP_MS - Date.now()
  if (wait > 0) return later(wait, editAt)
  void research(doc, section)
}

const research = async (doc: Doc, section: Section): Promise<void> => {
  doc.isResearching = true
  doc.lastResearchAt = Date.now()
  // A section is read one time, also when the pass fails.
  doc.draft.researched = [...(doc.draft.researched ?? []), sectionKey(section)].slice(-RESEARCHED_MAX)
  try {
    const answer = await ask(
      { id: newId('res'), kind: 'research', abs: doc.abs, brief: doc.brief, heading: section.heading, section: section.text, known: doc.draft.facts ?? [], web: doc.draft.web === true },
      WAIT_RESEARCH_MS,
    )
    if (!answer.ok || answer.kind !== 'research') return
    const facts = Array.isArray(answer.facts) ? answer.facts.filter(isString) : []
    doc.draft.facts = mergeFacts(doc.draft.facts ?? [], facts)
    doc.draft.snippets = mergeSnippets(doc.draft.snippets ?? [], readSnippets(answer.snippets))
    const notes = (Array.isArray(answer.notes) ? answer.notes : []).filter(
      one => isString(one?.paragraph) && isString(one.text) && isString(one.quote),
    )
    send(doc, 'research', { notes, snippets: doc.draft.snippets })
    if (facts.length > 0) {
      // A new fact can clear a "check" state, so the coverage check runs again.
      doc.lastChecked = ''
      scheduleCoverage(doc)
    }
  } catch {
    // Research is an extra check. A pass that fails gives no note.
  } finally {
    doc.isResearching = false
    doc.lastResearchAt = Date.now()
    persist(doc)
    if (docs.get(doc.key) === doc) scheduleResearch(doc, doc.lastEditAt)
  }
}

// ---- review -------------------------------------------------------------

// The names that the page shows now, from the body of a request.
const offeredOf = (body: Record<string, unknown>): string[] =>
  Array.isArray(body.offered) ? body.offered.filter(isString).slice(0, 200) : []

type ReviewBody = { paragraph: string; before: string; visible: number; offered: string[] }

const review = async (doc: Doc, body: ReviewBody): Promise<boolean> => {
  const now = Date.now()
  if (!doc.gate.canAsk(now)) return false
  doc.gate.start(now)
  void (async () => {
    try {
      const answer = await ask(
        {
          id: newId('rev'),
          kind: 'review',
          abs: doc.abs,
          brief: doc.brief,
          paragraph: body.paragraph,
          before: body.before,
          linked: linkedNames(doc.draft.text, doc.draft.dismissed, body.offered),
          headings: headingsOf(doc.draft.text),
          wantNotes: body.visible < MAX_VISIBLE,
          checkClaims: !(doc.draft.scaffolds ?? []).some(one => one.includes(body.paragraph.trim())),
          known: doc.draft.facts ?? [],
        },
        WAIT_MODEL_MS,
      )
      if (answer.ok && answer.kind === 'review') {
        send(doc, 'review', { paragraph: body.paragraph, notes: answer.notes, links: answer.links })
      } else {
        send(doc, 'problem', { what: 'review', error: answer.ok ? 'The answer is not valid.' : answer.error })
      }
    } catch (error) {
      send(doc, 'problem', { what: 'review', error: errorText(error) })
    } finally {
      doc.gate.finish()
    }
  })()
  return true
}

// ---- known links --------------------------------------------------------

// Asks for the known links of the brief over the whole draft and sends them
// to the page. The pass makes no model call and does not use the gate. A
// call during a pass makes the pass run again once, with the newest text.
const scanLinks = async (doc: Doc, offered: string[]): Promise<void> => {
  doc.offered = offered
  if (doc.isScanning) {
    doc.isRescan = true
    return
  }
  doc.isScanning = true
  try {
    const answer = await ask(
      {
        id: newId('lnk'),
        kind: 'links',
        abs: doc.abs,
        brief: doc.brief,
        text: doc.draft.text,
        linked: linkedNames(doc.draft.text, doc.draft.dismissed, doc.offered),
        headings: headingsOf(doc.draft.text),
      },
      WAIT_MODEL_MS,
    )
    if (answer.ok && answer.kind === 'links') send(doc, 'links', { links: answer.links })
    else send(doc, 'problem', { what: 'links', error: answer.ok ? 'The answer is not valid.' : answer.error })
  } catch (error) {
    send(doc, 'problem', { what: 'links', error: errorText(error) })
  } finally {
    doc.isScanning = false
    if (doc.isRescan) {
      doc.isRescan = false
      void scanLinks(doc, doc.offered)
    }
  }
}

// ---- stale blocks -------------------------------------------------------

// An edit can remove a mark, and an undo can bring the stale text back. So
// a check after an edit always sends its result.
const scheduleFresh = (doc: Doc): void => {
  doc.staleSent = ''
  if (doc.freshTimer !== undefined) clearTimeout(doc.freshTimer)
  doc.freshTimer = setTimeout(() => void checkFresh(doc), FRESH_PAUSE_MS)
}

// A refresh puts the new text of a block in the draft. The topic of the
// block takes the new text then, so the editor does not offer the old block
// again. An undo of the refresh gives the old text back to the topic.
const followRefresh = (doc: Doc): boolean => {
  let isChanged = false
  for (const topic of doc.brief.topics) {
    const file = topic.source === undefined ? undefined : doc.files[topic.source]
    const old = doc.topicTexts.get(topic.id) ?? { code: topic.code?.text, mermaid: topic.mermaid }
    doc.topicTexts.set(topic.id, old)
    if (topic.code !== undefined && old.code !== undefined && !doc.draft.text.includes(topic.code.text)) {
      const next = doc.draft.text.includes(old.code)
        ? old.code
        : [...doc.codeSources].find(([text, origin]) => origin.file === file && !doc.diagramTexts.has(text) && doc.draft.text.includes(text))?.[0]
      if (next !== undefined) {
        topic.code = { ...topic.code, text: next }
        isChanged = true
      }
    }
    if (topic.mermaid !== undefined && old.mermaid !== undefined && !doc.draft.text.includes(topic.mermaid)) {
      const next = doc.draft.text.includes(old.mermaid)
        ? old.mermaid
        : [...doc.codeSources].find(([text, origin]) => origin.file === file && doc.diagramTexts.has(text) && doc.draft.text.includes(text))?.[0]
      if (next !== undefined) {
        topic.mermaid = next
        isChanged = true
      }
    }
  }
  return isChanged
}

// Compares each block that the plugin inserted with the file that it came
// from, and tells the page when the list of stale blocks changes.
const checkFresh = async (doc: Doc): Promise<void> => {
  doc.freshTimer = undefined
  if (doc.isFreshing || doc.clients.size === 0) return
  if (followRefresh(doc)) send(doc, 'state', stateOf(doc))
  const blocks = trackBlocks(
    insertedBlocks(doc.draft.scaffolds ?? []).filter(one => doc.draft.text.includes(blockText(one))),
    doc.brief,
    doc.files,
    Object.fromEntries(doc.codeSources),
  )
  doc.isFreshing = true
  try {
    let stale: Staleness[] = []
    if (blocks.length > 0) {
      const answer = await ask({ id: newId('fresh'), kind: 'fresh', abs: doc.abs, blocks }, WAIT_SAVE_MS)
      if (!answer.ok || answer.kind !== 'fresh') return
      stale = answer.stale
    }
    for (const one of stale) {
      const inner = one.fresh === undefined ? undefined : insertedBlocks([one.fresh])[0]
      const origin = blocks.find(block => blockText(block) === one.block)
      if (inner === undefined || origin === undefined) continue
      doc.codeSources.set(inner.text, { source: origin.source, file: origin.file })
      if (inner.kind === 'mermaid') doc.diagramTexts.add(inner.text)
    }
    const key = JSON.stringify(stale)
    if (key === doc.staleSent) return
    doc.staleSent = key
    send(doc, 'stale', { blocks: stale })
  } catch {
    // The check is a convenience. The next pass tries again.
  } finally {
    doc.isFreshing = false
  }
}

setInterval(() => {
  for (const doc of docs.values()) if (doc.clients.size > 0) void checkFresh(doc)
}, FRESH_EVERY_MS)

// ---- save ---------------------------------------------------------------

const save = async (doc: Doc, text: string): Promise<{ ok: true } | { ok: false; error: string }> => {
  if (doc.isSaving) return { ok: false, error: 'A save is running.' }
  doc.isSaving = true
  try {
    const answer = await ask({ id: newId('save'), kind: 'save', abs: doc.abs, text }, WAIT_SAVE_MS)
    if (!answer.ok) return { ok: false, error: answer.error }
    doc.draft.text = text
    doc.draft.baseHash = hashText(text)
    persist(doc)
    return { ok: true }
  } finally {
    doc.isSaving = false
  }
}

// ---- word list ----------------------------------------------------------

const addToWordList = async (doc: Doc, word: string): Promise<{ ok: true; words: string[] } | { ok: false; error: string }> => {
  if (!isValidWord(word)) return { ok: false, error: 'The word is not valid.' }
  const answer = await ask({ id: newId('word'), kind: 'word', abs: doc.abs, word }, WAIT_SAVE_MS)
  if (!answer.ok) return { ok: false, error: answer.error }
  if (answer.kind !== 'word') return { ok: false, error: 'The answer is not valid.' }
  doc.words = answer.words
  return { ok: true, words: doc.words }
}

// ---- http ---------------------------------------------------------------

class BodyTooBig extends Error {}

// Reads the body as bytes and stops at BODY_MAX: the request stops
// delivering data, and the promise settles once.
const readBody = (req: http.IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    const parts: Buffer[] = []
    let size = 0
    const onData = (chunk: Buffer): void => {
      size += chunk.length
      if (size > BODY_MAX) {
        req.off('data', onData)
        req.pause()
        reject(new BodyTooBig('The body is too big.'))
        return
      }
      parts.push(chunk)
    }
    req.on('data', onData)
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')))
    req.on('error', reject)
  })

const json = (res: http.ServerResponse, status: number, value: unknown): void => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' })
  res.end(JSON.stringify(value))
}

const isString = (value: unknown): value is string => typeof value === 'string'

const handle = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
  const url = new URL(req.url ?? '/', 'http://x')
  const deny = (status: number, message: string): void => {
    res.writeHead(status, { 'content-type': 'text/plain' })
    res.end(message)
  }
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`]
  if (!hosts.includes(req.headers.host ?? '')) return deny(403, 'The host is not allowed.')
  const origin = req.headers.origin
  if (origin !== undefined && !hosts.some(host => origin === `http://${host}`)) return deny(403, 'The origin is not allowed.')
  if (!isSame(url.searchParams.get('t'), token)) return deny(401, 'A token is required.')
  const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' }

  if (url.pathname === '/' && req.method === 'GET') {
    res.writeHead(200, {
      ...headers,
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; connect-src 'self'",
    })
    return void res.end(fs.readFileSync(path.join(HERE, 'editor.html')))
  }

  // The grammar check loads Harper as WebAssembly. The file is stored
  // compressed with Brotli, and the browser expands it.
  if (url.pathname === '/harper.wasm' && req.method === 'GET') {
    let file: Buffer
    try {
      file = fs.readFileSync(path.join(HERE, 'harper.wasm.br'))
    } catch {
      return deny(404, 'The grammar file is missing.')
    }
    res.writeHead(200, { ...headers, 'content-type': 'application/wasm', 'content-encoding': 'br', 'content-length': file.length })
    return void res.end(file)
  }

  // The page loads these files with `import()`. The name comes from a fixed
  // list, never from the request, so no path can leave the folder.
  const chunk = req.method === 'GET' ? CHUNKS.get(url.pathname) : undefined
  if (chunk !== undefined) {
    let file: Buffer
    try {
      file = fs.readFileSync(path.join(HERE, chunk))
    } catch {
      return deny(404, 'The file is missing.')
    }
    res.writeHead(200, { ...headers, 'content-type': 'text/javascript; charset=utf-8', 'content-length': file.length })
    return void res.end(file)
  }

  const doc = docs.get(url.searchParams.get('d') ?? '')
  if (doc === undefined) return deny(404, 'This document is not open.')

  if (url.pathname === '/api/doc' && req.method === 'GET') return json(res, 200, stateOf(doc))

  if (url.pathname === '/api/events' && req.method === 'GET') {
    res.writeHead(200, { ...headers, 'content-type': 'text/event-stream', connection: 'keep-alive' })
    res.write('retry: 2000\n\n')
    doc.clients.add(res)
    doc.staleSent = ''
    scheduleFresh(doc)
    const beat = setInterval(() => res.write(': beat\n\n'), 15_000)
    req.on('close', () => {
      clearInterval(beat)
      doc.clients.delete(res)
    })
    return
  }

  if (req.method !== 'POST') return deny(404, 'Not found.')
  let body: Record<string, unknown>
  try {
    body = JSON.parse(await readBody(req)) as Record<string, unknown>
  } catch (error) {
    if (error instanceof BodyTooBig) {
      res.writeHead(413, { 'content-type': 'text/plain', connection: 'close' })
      res.end('The body is too big.', () => req.destroy())
      return
    }
    return deny(400, 'The body is not valid JSON.')
  }

  if (url.pathname === '/api/text') {
    if (!isString(body.text)) return deny(400, 'text is required.')
    const scaffolds = body.scaffolds ?? []
    if (!Array.isArray(scaffolds) || scaffolds.length > 40 || scaffolds.some(one => !isString(one) || one.length > 20_000)) {
      return deny(400, 'scaffolds must be a list of text.')
    }
    const editAt = firstDiff(doc.draft.text, body.text)
    doc.draft.text = body.text
    doc.draft.scaffolds = scaffolds as string[]
    doc.draft.statuses = markHeadings(doc.draft.statuses, doc.brief, body.text)
    persist(doc)
    scheduleFresh(doc)
    scheduleCoverage(doc, body.urgent === true)
    if (editAt >= 0) {
      doc.lastEditAt = editAt
      scheduleResearch(doc, editAt)
    }
    return json(res, 200, { ok: true, statuses: doc.draft.statuses })
  }
  if (url.pathname === '/api/topic') {
    if (!isString(body.id) || typeof body.skipped !== 'boolean') return deny(400, 'id and skipped are required.')
    doc.draft.statuses = setSkipped(doc.draft.statuses, body.id, body.skipped)
    persist(doc)
    return json(res, 200, { ok: true, statuses: doc.draft.statuses })
  }
  if (url.pathname === '/api/question') {
    if (!isString(body.id) || typeof body.skipped !== 'boolean') return deny(400, 'id and skipped are required.')
    const rest = doc.draft.skippedQuestions.filter(one => one !== body.id)
    doc.draft.skippedQuestions = body.skipped ? [...rest, body.id] : rest
    persist(doc)
    return json(res, 200, { ok: true, skippedQuestions: doc.draft.skippedQuestions })
  }
  if (url.pathname === '/api/review') {
    if (!isString(body.paragraph) || !isString(body.before) || typeof body.visible !== 'number') {
      return deny(400, 'paragraph, before, and visible are required.')
    }
    const isAccepted = await review(doc, { paragraph: body.paragraph, before: body.before, visible: body.visible, offered: offeredOf(body) })
    return json(res, 200, { ok: true, isAccepted })
  }
  if (url.pathname === '/api/links') {
    void scanLinks(doc, offeredOf(body))
    return json(res, 200, { ok: true })
  }
  if (url.pathname === '/api/dismissed') {
    if (!Array.isArray(body.names) || !body.names.every(isString)) return deny(400, 'names are required.')
    doc.draft.dismissed = [...new Set([...doc.draft.dismissed, ...body.names])].slice(-DISMISSED_MAX)
    persist(doc)
    return json(res, 200, { ok: true })
  }
  // Only this request turns web search on. It comes from the click of the
  // person in the editor, so the model cannot set it.
  if (url.pathname === '/api/web') {
    if (typeof body.on !== 'boolean') return deny(400, 'on is required.')
    doc.draft.web = body.on && doc.brief.web === true
    persist(doc)
    return json(res, 200, { ok: true, web: doc.draft.web })
  }
  if (url.pathname === '/api/save') {
    if (!isString(body.text)) return deny(400, 'text is required.')
    const saved = await save(doc, body.text)
    if (saved.ok) scheduleResearch(doc)
    return json(res, 200, saved)
  }
  if (url.pathname === '/api/word') {
    if (!isString(body.word) || !isValidWord(body.word)) return deny(400, 'A valid word is required.')
    return json(res, 200, await addToWordList(doc, body.word))
  }
  deny(404, 'Not found.')
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500)
    res.end()
  })
})
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
port = (server.address() as { port: number }).port

// The hooks module writes `open-<key>.json` when `write_open` runs. The
// server answers with `url-<key>.json`.
setInterval(() => {
  let names: string[] = []
  try {
    names = fs.readdirSync(SPOOL)
  } catch {
    return
  }
  for (const name of names) {
    const match = /^open-([\w-]+)\.json$/.exec(name)
    if (match === null) continue
    const file = path.join(SPOOL, name)
    let answer: { url: string } | { error: string }
    try {
      answer = openDoc(JSON.parse(fs.readFileSync(file, 'utf8')) as OpenRequest)
      fs.rmSync(file, { force: true })
    } catch (error) {
      fs.rmSync(file, { force: true })
      answer = { error: error instanceof Error ? error.message : 'The request failed.' }
    }
    writeAtomic(path.join(SPOOL, `url-${match[1]}.json`), answer)
  }
}, 50)

// ---- stdio MCP ----------------------------------------------------------
// The server has no tools. It answers the handshake so that Claude Code
// keeps it running.

const reply = (message: unknown): void => void process.stdout.write(`${JSON.stringify(message)}\n`)
let buffer = ''
process.stdin.on('data', (chunk: Buffer) => {
  buffer += chunk.toString('utf8')
  for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
    const line = buffer.slice(0, end)
    buffer = buffer.slice(end + 1)
    if (line.trim() === '') continue
    let message: { id?: number | string; method?: string; params?: { protocolVersion?: string } }
    try {
      message = JSON.parse(line)
    } catch {
      continue
    }
    if (message.id === undefined) continue
    if (message.method === 'initialize') {
      reply({
        jsonrpc: '2.0',
        id: message.id,
        result: {
          protocolVersion: message.params?.protocolVersion ?? '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'editor', version: '0.1.0' },
        },
      })
    } else if (message.method === 'tools/list') {
      reply({ jsonrpc: '2.0', id: message.id, result: { tools: [] } })
    } else {
      reply({ jsonrpc: '2.0', id: message.id, result: {} })
    }
  }
})

const quit = (): void => {
  fs.rmSync(SPOOL, { recursive: true, force: true })
  process.exit(0)
}
process.stdin.on('end', quit)
process.on('SIGTERM', quit)
process.on('SIGINT', quit)
