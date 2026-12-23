// The hooks module of the plugin. It runs in the Claude Code session and
// has the session's tools: its files, its working folders, and its model.
// It does three jobs:
//
// 1. It serves the `write_open` tool, which opens the editor on a file.
//    The tool refuses a path that is not in a working folder of the session.
// 2. It answers the requests of the editor server. The server has no model
//    and no access to the session, so each check that calls the model, and
//    each save to the file, goes through this module.
// 3. It keeps the spool: the folder of request and answer files that the
//    module and the server share.

import type { EngineInterface, Register, ToolCallResult } from 'claude-code'

import { isDrawnFrom, isQuoted, parseBrief } from '../lib/brief'
import { CLAIM_SYSTEM, SECRET_LINE, checkClaim, claimPrompt, excerptsFor, extractClaims, parseClaimReply, type Claim } from '../lib/claims'
import { BLOCKS_MAX, staleOf, type Staleness } from '../lib/fresh'
import { SECRET_FILE, SECRET_PATH, factsText, gatherRepo, packageName, repoRootOf, type Files } from '../lib/repo'
import {
  MAX_KNOWN_FACTS,
  MAX_WEB,
  PLAN_SYSTEM,
  RESEARCH_SECTION_MAX,
  VERDICT_SYSTEM,
  WEB_TEXT_MAX,
  excerptText,
  factFor,
  isDocSource,
  noteFor,
  parseGrep,
  rankExcerpts,
  webQuery,
  withoutSecrets,
  parsePlan,
  parseVerdicts,
  planPrompt,
  snippetFrom,
  verdictPrompt,
  type Evidence,
  type Excerpt,
  type ResearchNote,
  type Snippet,
  type Statement,
} from '../lib/research'
import { readTemplate } from '../lib/template'
import { COVER_SYSTEM, REVIEW_SYSTEM, REWORK_SYSTEM, REWORK_TEXT_MAX, coverPrompt, parseReview, reviewPrompt, reworkPrompt } from '../lib/coach'
import { parseCoverReply } from '../lib/coverage'
import { LINK_MAX, LINK_SHOWN_MAX, isAnchor, isLocalPath, isUrl, pickLinks, type RawLink } from '../lib/links'
import { MAX_VISIBLE, noteProblem, type RawNote } from '../lib/notes'
import { hashText, isUnder, realPathOf, resolvePath, type Look } from '../lib/paths'
import {
  ReworkCache,
  applyReworkReplies,
  buildRework,
  chunksOf,
  matchTopics,
  mergeReworkReplies,
  parseReworkReply,
  type ReworkReply,
} from '../lib/rework'
import { proseOf, wordsOf } from '../lib/text'
import { UNKNOWN_KIND } from '../lib/answers'
import { WORDS_FILE, addWordToFile, isValidWord, parseWords } from '../lib/words'
import type { Answer, OpenRequest, Request } from '../lib/spool'
import type { Brief, RelatedRepo } from '../lib/types'
import type { Repo } from '../lib/claims'

type Dollar = EngineInterface

const TOOL = 'mcp__docs-coach__write_open'
const DOC_FILE = /\.(md|markdown|mdx|txt)$/i
const TEXT_MAX = 2_000_000
// The most parts of a doc that rework sends to the model, one call each.
const REWORK_PARTS_MAX = 5
const FILES_MAX = 60
const SOURCE_MAX = 400_000

let stopLoop: (() => void) | undefined

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'write_open',
      description: [
        'Open the Docs Coach editor on a Markdown file that a person writes themselves.',
        'The file can be any technical text: a doc, a README, a blog post. Call it after the',
        'person agreed to the outline and you built the brief: the topics that the text has to',
        'cover, with the answers of the person (`kind`, `reader`, `goal`, `scope`, `voice`).',
        'Each topic has a title and a level ("required" or "suggested"). It has a source file of',
        'the repository, or no source when the person gave its facts. It may have short facts, a section',
        'header (`heading`), a block of code that is a verbatim part of the source file',
        '(`code`), a Mermaid diagram (`mermaid`), and a question (`ask`). The brief may name a',
        '`template`: a file of the repository, an example doc that the new doc follows. The topics',
        'then follow the order of its sections, and a topic may have a `mermaid` diagram only in a',
        'section where the template has one. The brief may list `repos`: the related repositories',
        'that the doc tells facts about, such as the project that the doc builds on. When the person',
        'leaves a section, the coach searches them and the repository of the doc to check what the',
        'person wrote. Each is a folder in a working folder of the session. Set `web` to true only',
        'after the person agreed that the coach may search the web: a query holds words of the draft.',
        'The path MUST be in a working folder of the session.',
        'Returns a URL to open in the Browser pane. Do not write any text into the file.',
      ].join(' '),
      inputSchema: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'The Markdown file that the person writes.' },
          brief: {
            type: 'object',
            properties: {
              kind: { type: 'string', description: 'The kind of text, such as "how-to", "reference", or "blog post". One line.' },
              voice: { type: 'string', description: 'How the text sounds, as the person agreed. One line.' },
              reader: { type: 'string', description: 'Who reads the doc and what they know, in the words of the person. One line.' },
              goal: { type: 'string', description: 'What the reader does after they read the doc. One line.' },
              scope: { type: 'string', description: 'What the doc leaves out. One line.' },
              template: {
                type: 'object',
                description: 'The example doc that the new doc follows. The `heading` of each topic is a section header of it.',
                properties: { source: { type: 'string', description: 'A file of the repository.' } },
                required: ['source'],
              },
              repos: {
                type: 'array',
                description:
                  'At most 8 related repositories that the coach may search. Each is a local checkout in a working folder of the session.',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string', description: 'The short name of the repository, such as "core".' },
                    path: { type: 'string', description: 'The folder of the local checkout.' },
                  },
                  required: ['name', 'path'],
                },
              },
              web: {
                type: 'boolean',
                description: 'True when the person agreed that the coach may search the web to check the draft.',
              },
              links: {
                type: 'array',
                description:
                  'URLs that the research found. When the person writes the name, the editor offers a link to the URL.',
                items: {
                  type: 'object',
                  properties: {
                    text: { type: 'string', description: 'The name, 1 to 6 words, as the person would write it.' },
                    url: { type: 'string', description: 'An https URL.' },
                  },
                  required: ['text', 'url'],
                },
              },
              topics: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', description: 'Optional. Lower case words joined with "-".' },
                    title: { type: 'string' },
                    source: {
                      type: 'string',
                      description: 'The repository file that holds the facts. Leave it out when the person gave the facts.',
                    },
                    level: { type: 'string', enum: ['required', 'suggested'] },
                    facts: { type: 'array', items: { type: 'string' } },
                    heading: { type: 'string', description: 'A section header such as "## Install".' },
                    code: {
                      type: 'object',
                      properties: { lang: { type: 'string' }, text: { type: 'string' } },
                      required: ['text'],
                    },
                    mermaid: {
                      type: 'string',
                      description: 'Mermaid source without a fence, such as "flowchart TD". Only where the template has a diagram.',
                    },
                    ask: { type: 'string', description: 'The question for the person.' },
                  },
                  required: ['title', 'level'],
                },
              },
            },
            required: ['topics'],
          },
        },
        required: ['path', 'brief'],
        additionalProperties: false,
      },
    })
    const session: string = await $.session.id()
    stopLoop?.()
    stopLoop = startLoop($, `${$.plugin.root}/spool/${session}`)
    return next(e)
  })

  on('tool.run', { tool: TOOL }, async ($, e): Promise<ToolCallResult> => {
    const args = e as unknown as { path?: unknown; brief?: unknown }
    const opened = await openDoc($, args.path, args.brief)
    if ('error' in opened) return { deny: opened.error }
    const session: string = await $.session.id()
    const dir = `${$.plugin.root}/spool/${session}`
    const key = Math.random().toString(16).slice(2, 10)
    await $.fs.write(`${dir}/open-${key}.json`, JSON.stringify(opened.request))
    for (let i = 0; i < 200; i++) {
      await $.clock.sleep(50)
      const file = `${dir}/url-${key}.json`
      if (await $.fs.exists(file)) {
        const answer = JSON.parse(await $.fs.read(file)) as { url?: string; error?: string }
        await $.fs.remove(file)
        if (answer.url === undefined) return { deny: answer.error ?? 'The editor server refused the doc.' }
        return {
          result: [
            `Editor URL: ${answer.url}`,
            'Open this URL in the Browser pane now. The person writes in the editor.',
            'Do not write text into the file, and do not call this tool again for the same file',
            'unless the brief changes.',
          ].join('\n'),
        }
      }
    }
    return { deny: 'The editor server did not answer. Check that the plugin MCP server "editor" is connected.' }
  })
}

const filesOf = ($: Dollar): Files => ({
  read: path => $.fs.read(path),
  list: path => $.fs.list(path),
  exists: path => $.fs.exists(path),
})

const lookOf = ($: Dollar): Look => ({
  stat: (path, options) => $.fs.stat(path, options),
  exists: path => $.fs.exists(path),
})

const home = async ($: Dollar): Promise<string> => (await $.env.get('HOME')) ?? '~'

const addedFolders = async ($: Dollar): Promise<string[]> => {
  try {
    const { value } = await $.state.get({ plugin: 'engine', key: 'rules' })
    const rules = value as { directories?: { path: string }[] } | undefined
    return (rules?.directories ?? []).map(one => one.path)
  } catch {
    return []
  }
}

type Inside = { abs: string; real: string } | { error: string }

// Checks that `path` is in a working folder of the session: the folder
// that the session started in, its root, or a folder that the person
// added. The check compares where the path and the folders land with each
// symbolic link followed, so a link in a working folder cannot open a
// file outside all of them.
const inside = async ($: Dollar, path: string): Promise<Inside> => {
  const cwd: string = await $.session.cwd()
  const root: string = await $.session.root()
  const userHome = await home($)
  const abs = resolvePath(cwd, path, userHome)
  const folders = [cwd, root, ...(await addedFolders($))]
  const look = lookOf($)
  const real = await realPathOf(look, abs)
  const realFolders = await Promise.all(folders.map(one => realPathOf(look, resolvePath('/', one, userHome))))
  const isIn = real !== undefined && realFolders.some(folder => folder !== undefined && isUnder(real, folder))
  if (!isIn) return { error: `${path} is not under a working folder of this session (${folders.join(', ')}).` }
  return { abs, real }
}

// The repository files that the topics of the brief name.
const sourcesOf = (brief: Brief): string[] =>
  brief.topics.map(one => one.source).filter((one): one is string => one !== undefined)

const openDoc = async (
  $: Dollar,
  path: unknown,
  rawBrief: unknown,
): Promise<{ request: OpenRequest } | { error: string }> => {
  if (typeof path !== 'string' || path.trim() === '') return { error: '`path` must be a file path.' }
  const place = await inside($, path)
  if ('error' in place) return place
  if (!DOC_FILE.test(place.abs) || !DOC_FILE.test(place.real)) {
    return { error: `${path} is not a Markdown or text file.` }
  }
  let brief = parseBrief(rawBrief)
  if (!brief.isValid) return { error: `The brief is not valid: ${brief.reason}` }
  const cwd: string = await $.session.cwd()
  const userHome = await home($)
  if (brief.brief.template !== undefined) {
    const { source } = brief.brief.template
    const file = await inside($, resolvePath(cwd, source, userHome))
    if ('error' in file) return { error: `The template ${source} is not in a working folder.` }
    if (!(await $.fs.exists(file.real))) return { error: `The template ${source} does not exist.` }
    const templateText: string = await $.fs.read(file.real)
    if (templateText.length > SOURCE_MAX) return { error: `The template ${source} is too long.` }
    const found = readTemplate(source, templateText)
    if (found.headings.length === 0) return { error: `The template ${source} has no section headers.` }
    brief = parseBrief({ ...brief.brief, template: found })
    if (!brief.isValid) return { error: `The brief is not valid: ${brief.reason}` }
  }
  if (brief.brief.repos !== undefined) {
    const repos: RelatedRepo[] = []
    for (const one of brief.brief.repos) {
      const folder = await inside($, resolvePath(cwd, one.path, userHome))
      if ('error' in folder) {
        return { error: `The repository ${one.name} (${one.path}) is not in a working folder. Ask the person to add its folder to the session, or leave it out.` }
      }
      if (!(await $.fs.exists(folder.real))) return { error: `The repository ${one.name} (${one.path}) does not exist.` }
      repos.push({ name: one.name, path: folder.real })
    }
    brief.brief.repos = repos
  }
  const files: Record<string, string> = {}
  for (const topic of brief.brief.topics) {
    if (topic.source === undefined) continue
    const source = await inside($, resolvePath(cwd, topic.source, userHome))
    if ('error' in source) return { error: `Topic "${topic.title}": the source ${topic.source} is not in a working folder.` }
    if (!(await $.fs.exists(source.real))) return { error: `Topic "${topic.title}": the source ${topic.source} does not exist.` }
    files[topic.source] = source.abs
    if (topic.code !== undefined || topic.mermaid !== undefined) {
      const text: string = await $.fs.read(source.real)
      if (text.length > SOURCE_MAX) return { error: `Topic "${topic.title}": the source ${topic.source} is too long.` }
      if (topic.code !== undefined && !isQuoted(topic.code.text, text)) {
        return { error: `Topic "${topic.title}": the code is not a verbatim part of ${topic.source}.` }
      }
      if (topic.mermaid !== undefined && !isDrawnFrom(topic.mermaid, text)) {
        return { error: `Topic "${topic.title}": a label of the diagram is not a part of ${topic.source}.` }
      }
    }
  }
  const exists = await $.fs.exists(place.real)
  const text: string | null = exists ? await $.fs.read(place.real) : null
  if (text !== null && text.length > TEXT_MAX) return { error: `${path} is too long for the editor.` }
  const words = await wordListOf($, place.real)
  return { request: { path, abs: place.real, brief: brief.brief, files, text, words } }
}

// The place of the word list for the doc at `abs`: the root of the repository
// that holds the doc. Gives an error when the file is not in a working folder.
const wordFileFor = async ($: Dollar, abs: string): Promise<{ file: string } | { error: string }> => {
  const cwd: string = await $.session.cwd()
  const folder = abs.slice(0, abs.lastIndexOf('/')) || '/'
  const root = await repoRootOf(filesOf($), folder, cwd)
  const place = await inside($, `${root}/${WORDS_FILE}`)
  if ('error' in place) return place
  return { file: place.real }
}

// The words of the word list, or none when the file is missing.
const wordListOf = async ($: Dollar, abs: string): Promise<string[]> => {
  const place = await wordFileFor($, abs)
  if ('error' in place) return []
  try {
    if (!(await $.fs.exists(place.file))) return []
    return parseWords(await $.fs.read(place.file))
  } catch {
    return []
  }
}

// The loop that answers the requests of the editor server. The checks that
// call the model run one after the other. Research has its own line,
// because one pass takes many seconds and a review must not wait for it.
// So the session has at most two model calls from this plugin at once. A
// save and a freshness check run at once.
const startLoop = ($: Dollar, dir: string): (() => void) => {
  const seen = new Set<string>()
  let chain: Promise<void> = Promise.resolve()
  let researchChain: Promise<void> = Promise.resolve()
  let isTicking = false
  const handle = async (name: string): Promise<void> => {
    const file = `${dir}/${name}`
    let request: Request
    try {
      request = JSON.parse(await $.fs.read(file)) as Request
      await $.fs.remove(file)
    } catch {
      return
    }
    const answer = await answerFor($, request).catch(
      (error: unknown): Answer => ({
        id: request.id,
        ok: false,
        error: error instanceof Error ? error.message : 'The check failed.',
      }),
    )
    await $.fs.write(`${dir}/rep-${request.id}.json`, JSON.stringify(answer))
  }
  const tick = async () => {
    if (isTicking) return
    isTicking = true
    try {
      const entries = await $.fs.list(dir).catch(() => [])
      for (const entry of entries) {
        if (!/^req-[\w-]+\.json$/.test(entry.name) || seen.has(entry.name)) continue
        seen.add(entry.name)
        // A known-links pass makes no model call, so it does not wait behind one.
        const isQuick = ['req-save-', 'req-fresh-', 'req-lnk-', 'req-word-'].some(prefix => entry.name.startsWith(prefix))
        const run = () => handle(entry.name).finally(() => seen.delete(entry.name))
        if (isQuick) void run()
        else if (entry.name.startsWith('req-res-')) researchChain = researchChain.then(run)
        else chain = chain.then(run)
      }
    } finally {
      isTicking = false
    }
  }
  const timer = $.clock.every(150, () => void tick())
  return () => timer.cancel()
}

const answerFor = async ($: Dollar, request: Request): Promise<Answer> => {
  const id = request.id
  if (typeof id !== 'string' || !/^[\w-]+$/.test(id)) throw new Error('The request has no valid id.')
  if (request.kind === 'save') return save($, request)
  if (request.kind === 'word') return word($, request)
  if (request.kind === 'coverage') {
    const brief = parseBrief(request.brief)
    if (!brief.isValid || typeof request.text !== 'string') throw new Error('The request is not valid.')
    const model: string = await $.session.model()
    const reply = await $.model.complete({
      model,
      system: COVER_SYSTEM,
      prompt: coverPrompt(brief.brief, proseOf(request.text), knownOf(request.known)),
      maxTokens: 1200,
      effort: 'low',
      timeoutMs: 40_000,
    })
    if (!reply.isAnswered) throw new Error('The model gave no answer.')
    return { id, ok: true, kind: 'coverage', topics: parseCoverReply(reply.text) }
  }
  if (request.kind === 'rework') return rework($, request)
  if (request.kind === 'review') return review($, request)
  if (request.kind === 'links') return links($, request)
  if (request.kind === 'fresh') return fresh($, request)
  if (request.kind === 'research') return research($, request)
  throw new Error(UNKNOWN_KIND)
}

// The key is the hash of the brief and the hash of the doc text.
const reworkCache = new ReworkCache()

// Reads a doc that has text. The matching of headings and facts settles the
// topics that it can. The model reads the doc once for the topics that
// stay unclear.
const rework = async ($: Dollar, request: Extract<Request, { kind: 'rework' }>): Promise<Answer> => {
  const brief = parseBrief(request.brief)
  if (!brief.isValid || typeof request.text !== 'string') throw new Error('The request is not valid.')
  if (request.text.length > TEXT_MAX) throw new Error('The text is too long.')
  const hash = hashText(request.text)
  const key = `${hashText(JSON.stringify(brief.brief))}:${hash}`
  const stored = reworkCache.get(key)
  if (stored !== undefined) return { id: request.id, ok: true, kind: 'rework', rework: stored }
  const match = matchTopics(brief.brief, request.text)
  let topics = match.topics
  if (match.unclear.length > 0) {
    const parts = chunksOf(request.text, REWORK_TEXT_MAX)
    if (parts.length > REWORK_PARTS_MAX) throw new Error('The doc is too long for the coach to read.')
    const model: string = await $.session.model()
    const replies: ReworkReply[] = []
    for (const part of parts) {
      const reply = await $.model.complete({
        model,
        system: REWORK_SYSTEM,
        prompt: reworkPrompt(brief.brief, match.unclear, part),
        maxTokens: 1200,
        effort: 'low',
        timeoutMs: 40_000,
      })
      if (!reply.isAnswered) throw new Error('The model gave no answer.')
      replies.push(...parseReworkReply(reply.text))
    }
    topics = applyReworkReplies(match, mergeReworkReplies(replies), request.text)
  }
  const result = buildRework(hash, request.text, topics)
  reworkCache.set(key, result)
  return { id: request.id, ok: true, kind: 'rework', rework: result }
}

const save = async ($: Dollar, request: Extract<Request, { kind: 'save' }>): Promise<Answer> => {
  if (typeof request.abs !== 'string' || typeof request.text !== 'string') throw new Error('The request is not valid.')
  if (request.text.length > TEXT_MAX) throw new Error('The text is too long.')
  const place = await inside($, request.abs)
  if ('error' in place) throw new Error(place.error)
  if (!DOC_FILE.test(place.abs) || !DOC_FILE.test(place.real)) throw new Error('The file is not a Markdown or text file.')
  await $.fs.write(place.real, request.text)
  return { id: request.id, ok: true, kind: 'save' }
}

// Adds one word to the word list. It runs only for a click of the person on
// the spelling tooltip, and it writes only the word list file.
const word = async ($: Dollar, request: Extract<Request, { kind: 'word' }>): Promise<Answer> => {
  if (typeof request.abs !== 'string' || !isValidWord(request.word)) throw new Error('The word is not valid.')
  const doc = await inside($, request.abs)
  if ('error' in doc) throw new Error(doc.error)
  const place = await wordFileFor($, doc.real)
  if ('error' in place) throw new Error(place.error)
  const words = await addWordToFile(
    { exists: path => $.fs.exists(path), read: path => $.fs.read(path), write: (path, text) => $.fs.write(path, text) },
    place.file,
    request.word,
  )
  return { id: request.id, ok: true, kind: 'word', words }
}

const review = async ($: Dollar, request: Extract<Request, { kind: 'review' }>): Promise<Answer> => {
  const brief = parseBrief(request.brief)
  if (
    !brief.isValid ||
    typeof request.paragraph !== 'string' ||
    typeof request.before !== 'string' ||
    typeof request.abs !== 'string' ||
    !Array.isArray(request.linked) ||
    !Array.isArray(request.headings)
  ) {
    throw new Error('The request is not valid.')
  }
  const place = await inside($, request.abs)
  if ('error' in place) throw new Error(place.error)
  const folder = place.real.slice(0, place.real.lastIndexOf('/')) || '/'
  const files = await folderFiles($, folder)
  const headings = request.headings.filter(
    (one): one is { text: string; slug: string } => typeof one?.text === 'string' && typeof one?.slug === 'string',
  )
  const linked = request.linked.filter((one): one is string => typeof one === 'string').slice(0, 40)
  const known = [...(brief.brief.links ?? [])]
  const claimNotes = request.checkClaims === true && request.wantNotes === true ? await claimNotesFor($, request.paragraph, folder) : []
  const own = [...known, ...pathLinks(files, sourcesOf(brief.brief)), ...headingLinks(headings)]
  const reachable = (url: string) => isReachable($, folder, url, headings)
  const model: string = await $.session.model()
  // A failed or empty model reply still gives the known links and the
  // claim notes. It is an error only when it leaves nothing to give.
  const reply = await $.model
    .complete({
      model,
      system: REVIEW_SYSTEM,
      prompt: reviewPrompt({
        path: place.real.slice(folder.length + 1),
        brief: brief.brief,
        paragraph: request.paragraph,
        before: request.before,
        files,
        linked,
        known,
        wantNotes: request.wantNotes === true,
        confirmed: knownOf(request.known),
      }),
      maxTokens: 1200,
      effort: 'low',
      timeoutMs: 40_000,
    })
    .catch((error: unknown) => ({ failure: error }))
  const answered = 'failure' in reply ? undefined : reply.isAnswered ? reply : undefined
  const parsed = answered === undefined ? { notes: [], links: [] } : parseReview(answered.text)
  const links = await pickLinks(request.paragraph, own, parsed.links, linked, LINK_MAX, reachable)
  if (answered === undefined && claimNotes.length === 0 && links.length === 0) {
    if ('failure' in reply) throw reply.failure
    throw new Error('The model gave no answer.')
  }
  const phrasing: RawNote[] =
    request.wantNotes === true ? parsed.notes.filter(one => noteProblem(one, request.paragraph) === undefined) : []
  const notes: RawNote[] = [...phrasing.slice(0, Math.max(0, MAX_VISIBLE - claimNotes.length)), ...claimNotes]
  return { id: request.id, ok: true, kind: 'review', notes, links }
}

// Gives the known links of the brief for a whole draft: the URLs of the
// brief, the files of the folder, and the headings of the doc. It makes no
// model call. A caller shows a link only when its name has a free mention.
const links = async ($: Dollar, request: Extract<Request, { kind: 'links' }>): Promise<Answer> => {
  const brief = parseBrief(request.brief)
  if (
    !brief.isValid ||
    typeof request.text !== 'string' ||
    typeof request.abs !== 'string' ||
    !Array.isArray(request.linked) ||
    !Array.isArray(request.headings)
  ) {
    throw new Error('The request is not valid.')
  }
  if (request.text.length > TEXT_MAX) throw new Error('The text is too long.')
  const place = await inside($, request.abs)
  if ('error' in place) throw new Error(place.error)
  const folder = place.real.slice(0, place.real.lastIndexOf('/')) || '/'
  const files = await folderFiles($, folder)
  const headings = request.headings.filter(
    (one): one is { text: string; slug: string } => typeof one?.text === 'string' && typeof one?.slug === 'string',
  )
  const linked = request.linked.filter((one): one is string => typeof one === 'string')
  const own = [...(brief.brief.links ?? []), ...pathLinks(files, sourcesOf(brief.brief)), ...headingLinks(headings)]
  const found = await pickLinks(request.text, own, [], linked, LINK_SHOWN_MAX, url => isReachable($, folder, url, headings))
  return { id: request.id, ok: true, kind: 'links', links: found }
}

const VERDICT_MAX = 300
const MODEL_CLAIMS = 5
// What the model said about a claim, by claim and facts. An empty string
// means that the model found no mismatch.
const verdicts = new Map<string, string>()

// Checks the claims of `paragraph` against the repository and gives one
// note for each mismatch. A claim that the facts do not decide gets no
// note, unless the model reads excerpts of the repository and shows a
// fact that contradicts it. The check never runs a command of the
// repository, and it reads files only in a working folder of the session.
const claimNotesFor = async ($: Dollar, paragraph: string, folder: string): Promise<RawNote[]> => {
  try {
    const cwd: string = await $.session.cwd()
    const files = filesOf($)
    const root = await repoRootOf(files, folder, cwd)
    const place = await inside($, root)
    if ('error' in place) return []
    const name = await packageName(files, place.real)
    const claims = extractClaims(paragraph, name)
    if (claims.length === 0) return []
    const repo = await gatherRepo(files, place.real, folder, claims)
    const found: { claim: Claim; text: string }[] = []
    const unclear: Claim[] = []
    for (const claim of claims) {
      const verdict = checkClaim(claim, repo)
      if (verdict.state === 'mismatch') found.push({ claim, text: verdict.text })
      else if (verdict.state === 'unknown') unclear.push(claim)
    }
    if (found.length < MAX_VISIBLE) {
      for (const one of await modelClaims($, unclear, repo)) found.push(one)
    }
    const notes: RawNote[] = []
    for (const one of found) {
      const raw: RawNote = { text: one.text, quote: one.claim.quote, kind: 'claim' }
      if (noteProblem(raw, paragraph) === undefined && !notes.some(other => other.text === raw.text)) notes.push(raw)
    }
    return notes.slice(0, MAX_VISIBLE)
  } catch {
    return []
  }
}

// Asks the model about the claims that the facts do not decide, when the
// repository has lines that name them. The answer is cached by claim and
// by a hash of the facts.
const modelClaims = async ($: Dollar, unclear: Claim[], repo: Repo): Promise<{ claim: Claim; text: string }[]> => {
  const facts = factsText(repo)
  const stamp = hashText(`${facts}\n${repo.text}`)
  const asked: { claim: Claim; excerpts: string[] }[] = []
  const found: { claim: Claim; text: string }[] = []
  for (const claim of unclear) {
    if (!['flag', 'env', 'port', 'version'].includes(claim.kind)) continue
    const key = `${stamp}:${hashText(`${claim.kind}|${claim.shown}|${claim.line ?? ''}`)}`
    const known = verdicts.get(key)
    if (known !== undefined) {
      if (known !== '') found.push({ claim, text: known })
      continue
    }
    const excerpts = excerptsFor(claim, repo.text)
    if (excerpts.length > 0) asked.push({ claim, excerpts })
  }
  if (asked.length === 0) return found
  const batch = asked.slice(0, MODEL_CLAIMS)
  const model: string = await $.session.model()
  const reply = await $.model.complete({
    model,
    system: CLAIM_SYSTEM,
    prompt: claimPrompt(batch, facts),
    maxTokens: 800,
    effort: 'low',
    timeoutMs: 40_000,
  })
  if (!reply.isAnswered) return found
  const said = parseClaimReply(reply.text)
  if (verdicts.size > VERDICT_MAX) verdicts.clear()
  for (const { claim } of batch) {
    const key = `${stamp}:${hashText(`${claim.kind}|${claim.shown}|${claim.line ?? ''}`)}`
    const one = said.find(item => item.claim === claim.shown)
    verdicts.set(key, one?.text ?? '')
    if (one !== undefined) found.push({ claim, text: one.text })
  }
  return found
}

// The confirmed facts that a request carries.
const knownOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : []).filter((one): one is string => typeof one === 'string' && one.length <= 400).slice(0, MAX_KNOWN_FACTS)

const GREP_SKIP = ['.claude/', '.github/', 'node_modules/', 'vendor/', 'dist/', '*.lock', 'package-lock.json', 'go.sum', '*.min.js', '*.svg']

// Searches the tracked files of one repository for the terms, as literal
// text. It runs `git grep` only, which reads files and runs no code of the
// repository. A folder that is not a git repository gives nothing. It does
// not search the doc at `doc`, because the doc is not evidence for itself.
const grepRepo = async ($: Dollar, repo: RelatedRepo, terms: string[], doc: string): Promise<Excerpt[]> => {
  try {
    const argv = ['git', '-C', repo.path, 'grep', '-n', '-I', '-i', '-F', '--max-count=3', '-C', '2']
    for (const term of terms) argv.push('-e', term)
    argv.push('--', '.', ...GREP_SKIP.map(one => `:(exclude)${one}`))
    if (isUnder(doc, repo.path) && doc !== repo.path) argv.push(`:(exclude,literal)${doc.slice(repo.path.length + 1)}`)
    const ran = await $.process.run(argv, { timeoutMs: 10_000 })
    if (ran.exitCode !== 0) return []
    const found = parseGrep(repo.name, ran.stdout.slice(0, 400_000))
      .filter(one => !SECRET_FILE.test(one.path) && !SECRET_PATH.test(one.path))
      .map(one => withoutSecrets(one, SECRET_LINE))
      .filter(one => one !== undefined)
    return rankExcerpts(found, terms).slice(0, 8)
  } catch {
    return []
  }
}

// Takes excerpts from each repository in turn, so that one repository with
// many matches does not hide the others.
const interleave = (lists: Excerpt[][]): Excerpt[] => {
  const all: Excerpt[] = []
  const longest = Math.max(0, ...lists.map(one => one.length))
  for (let i = 0; i < longest; i++) for (const list of lists) if (list[i] !== undefined) all.push(list[i] as Excerpt)
  return all
}

// Searches the web for `query` with the WebSearch tool of the session.
// The call asks nobody, so the caller runs it only when the brief allows
// web search and the person turned on the switch of the editor. The
// result is data for the model.
const webText = async ($: Dollar, query: string): Promise<string> => {
  try {
    // The WebSearch input of the types that `tsc` reads needs `mode`, and
    // the types that `claude plugin validate` reads do not have it, so the
    // input has no one type that each of them accepts.
    const input = { tool: 'WebSearch', query, mode: 'standard' }
    const call = await $.tool.call(input as never)
    const results = (call.result as { results?: unknown } | null | undefined)?.results
    const parts: string[] = []
    for (const one of Array.isArray(results) ? results : []) {
      if (typeof one === 'string') parts.push(one)
      const hits = (one as { content?: unknown } | null)?.content
      for (const hit of Array.isArray(hits) ? (hits as { title?: unknown; url?: unknown; snippet?: unknown }[]) : []) {
        parts.push([hit?.title, hit?.url, hit?.snippet].filter(part => typeof part === 'string').join('\n'))
      }
    }
    return parts.join('\n').slice(0, WEB_TEXT_MAX)
  } catch {
    return ''
  }
}

// The repositories that research reads: the repository of the doc, then the
// related repositories of the brief. Each is in a working folder now.
const reposFor = async ($: Dollar, brief: Brief, folder: string): Promise<RelatedRepo[]> => {
  const cwd: string = await $.session.cwd()
  const repos: RelatedRepo[] = []
  const own = await inside($, await repoRootOf(filesOf($), folder, cwd))
  if (!('error' in own)) repos.push({ name: own.real.slice(own.real.lastIndexOf('/') + 1) || 'doc', path: own.real })
  for (const one of brief.repos ?? []) {
    const place = await inside($, one.path)
    if ('error' in place || repos.some(other => other.path === place.real)) continue
    repos.push({ name: repos.some(other => other.name === one.name) ? `${one.name}-2` : one.name, path: place.real })
  }
  return repos
}

// Reads the part of a repository file that the model picked. The text is a
// verbatim part of the file, so the model gives no word of it. It refuses
// a file or a folder whose name starts with a dot.
const snippetFor = async (
  $: Dollar,
  repo: RelatedRepo,
  pick: { path: string; from: number; to: number; title: string },
  fact: string,
): Promise<Snippet | undefined> => {
  if (SECRET_FILE.test(pick.path) || SECRET_PATH.test(pick.path)) return undefined
  const place = await inside($, `${repo.path}/${pick.path}`)
  if ('error' in place || !isUnder(place.real, repo.path) || !(await $.fs.exists(place.real))) return undefined
  const text: string = await $.fs.read(place.real)
  if (text.length > SOURCE_MAX) return undefined
  const code = snippetFrom(text, pick.path, pick.from, pick.to)
  if (code === undefined || SECRET_LINE.test(code.text)) return undefined
  return { title: pick.title, source: `${repo.name}:${pick.path}`, fact, code }
}

// Checks one section of the draft against the repository of the doc, the
// related repositories of the brief, and the web when the brief allows
// it. A confirmed statement gives a fact for the coach. A contradicted
// statement gives a note. A statement that the material does not decide
// gives nothing.
const research = async ($: Dollar, request: Extract<Request, { kind: 'research' }>): Promise<Answer> => {
  const brief = parseBrief(request.brief)
  if (!brief.isValid || typeof request.abs !== 'string' || typeof request.section !== 'string' || typeof request.heading !== 'string') {
    throw new Error('The request is not valid.')
  }
  const id = request.id
  const empty: Answer = { id, ok: true, kind: 'research', notes: [], facts: [], snippets: [] }
  const place = await inside($, request.abs)
  if ('error' in place) throw new Error(place.error)
  const folder = place.real.slice(0, place.real.lastIndexOf('/')) || '/'
  const repos = await reposFor($, brief.brief, folder)
  const section = request.section.slice(0, RESEARCH_SECTION_MAX)
  const model: string = await $.session.model()
  const plan = await $.model.complete({
    model,
    system: PLAN_SYSTEM,
    prompt: planPrompt({ heading: request.heading.slice(0, 120), section, repos: repos.map(one => one.name), known: knownOf(request.known) }),
    maxTokens: 900,
    effort: 'low',
    timeoutMs: 40_000,
  })
  if (!plan.isAnswered) throw new Error('The model gave no answer.')
  const statements: Statement[] = parsePlan(plan.text, section)
  if (statements.length === 0) return empty
  const evidence: Evidence[] = []
  let searches = 0
  // The files that the search found. A snippet comes only from one of them.
  const searched = new Set<string>()
  for (const statement of statements) {
    const found = interleave(await Promise.all(repos.map(repo => grepRepo($, repo, statement.terms, place.real))))
    for (const one of found) searched.add(`${one.repo}:${one.path}`)
    const excerpts = excerptText(found)
    let web = ''
    if (brief.brief.web === true && request.web === true && statement.web !== undefined && excerpts === '' && searches < MAX_WEB) {
      const query = webQuery(statement.web, SECRET_LINE)
      if (query !== undefined) {
        searches += 1
        web = await webText($, query)
      }
    }
    evidence.push({ statement, excerpts, web })
  }
  if (evidence.every(one => one.excerpts === '' && one.web === '')) return empty
  const reply = await $.model.complete({
    model,
    system: VERDICT_SYSTEM,
    prompt: verdictPrompt(evidence),
    maxTokens: 1500,
    effort: 'low',
    timeoutMs: 60_000,
  })
  if (!reply.isAnswered) throw new Error('The model gave no answer.')
  const { verdicts, picks } = parseVerdicts(reply.text, statements.length)
  const facts: string[] = []
  const notes: ResearchNote[] = []
  for (const verdict of verdicts) {
    const one = evidence[verdict.n - 1]
    if (one === undefined || (one.excerpts === '' && one.web === '')) continue
    if (isDocSource(verdict.source, place.real)) continue
    if (verdict.state === 'confirmed') facts.push(factFor(verdict))
    const note = noteFor(verdict, one.statement, section)
    if (note !== undefined && notes.length < MAX_VISIBLE) notes.push(note)
  }
  const snippets: Snippet[] = []
  for (const pick of picks) {
    const repo = repos.find(one => one.name === pick.repo)
    if (repo === undefined || !searched.has(`${pick.repo}:${pick.path}`)) continue
    const fact = verdicts.find(one => one.n === pick.n && one.state === 'confirmed')?.fact ?? ''
    const snippet = await snippetFor($, repo, pick, fact).catch(() => undefined)
    if (snippet !== undefined) snippets.push(snippet)
  }
  return { id, ok: true, kind: 'research', notes, facts, snippets }
}

// Compares each block that the plugin inserted with its source file now.
// It reads no file outside a working folder.
const fresh = async ($: Dollar, request: Extract<Request, { kind: 'fresh' }>): Promise<Answer> => {
  if (typeof request.abs !== 'string' || !Array.isArray(request.blocks)) throw new Error('The request is not valid.')
  const stale: Staleness[] = []
  const texts = new Map<string, string | undefined>()
  for (const tracked of request.blocks.slice(0, BLOCKS_MAX)) {
    if (typeof tracked?.source !== 'string' || typeof tracked.file !== 'string' || typeof tracked.text !== 'string') continue
    if (!texts.has(tracked.file)) {
      const file = await inside($, tracked.file)
      let text: string | undefined = ''
      if (!('error' in file)) {
        text = undefined
        if (await $.fs.exists(file.real)) {
          const body: string = await $.fs.read(file.real)
          text = body.length > SOURCE_MAX ? '' : body
        }
      }
      texts.set(tracked.file, text)
    }
    const current = texts.get(tracked.file)
    if (current === '') continue
    const one = staleOf(tracked, current)
    if (one !== undefined) stale.push(one)
  }
  return { id: request.id, ok: true, kind: 'fresh', stale }
}

// The files of the folder as names that the person may write: the path, and
// the file name when it is the only one with that name.
const pathLinks = (files: string[], sources: string[]): RawLink[] => {
  const found: RawLink[] = []
  const names = [...files.filter(one => !one.endsWith('/')), ...sources]
  for (const path of names) {
    if (!isLocalPath(path)) continue
    found.push({ text: path, url: path })
    const name = path.slice(path.lastIndexOf('/') + 1)
    if (name !== path && /\.\w+$/.test(name) && names.filter(one => one.endsWith(`/${name}`) || one === name).length === 1) {
      found.push({ text: name, url: path })
    }
  }
  return found
}

// A heading of the doc as a link to its section. A heading of one word is
// too common to link.
const headingLinks = (headings: { text: string; slug: string }[]): RawLink[] =>
  headings.filter(one => wordsOf(one.text).length >= 2).map(one => ({ text: one.text, url: `#${one.slug}` }))

// True when a URL answers with a 2xx status, a path names a file that
// exists in the doc's folder, or an anchor names a heading of the doc.
const isReachable = async (
  $: Dollar,
  folder: string,
  url: string,
  headings: { text: string; slug: string }[],
): Promise<boolean> => {
  if (isAnchor(url)) return headings.some(one => `#${one.slug}` === url)
  if (isUrl(url)) {
    try {
      const reply = await $.http.fetch(url, { timeoutMs: 6000 })
      return reply.ok
    } catch {
      return false
    }
  }
  if (!isLocalPath(url)) return false
  return $.fs.exists(`${folder}/${url}`).catch(() => false)
}

// Gives the names of the files in `folder` and one level below it, for the
// model to link a file of the repository.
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
    if (['node_modules', 'dist', 'build'].includes(one.name)) continue
    for (const inner of await list(`${folder}/${one.name}`)) {
      found.push(`${one.name}/${inner.name}${inner.kind === 'dir' ? '/' : ''}`)
    }
  }
  return found.slice(0, FILES_MAX)
}
