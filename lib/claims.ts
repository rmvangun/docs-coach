// Technical claims: the commands, flags, paths, ports, and versions that a
// paragraph names, and the check of each against facts of the repository.
// The extraction and the checks are plain code. The hooks module gathers
// the facts with the session's file tools and never runs a command of the
// repository. A claim that the facts cannot decide is `unknown`, and the
// coach shows no note for it unless the model finds a mismatch.

import { NOTE_MAX, QUOTE_WORDS } from './notes'
import { wordsOf } from './text'

export type ClaimKind = 'script' | 'path' | 'flag' | 'env' | 'port' | 'version'

export type Claim = {
  kind: ClaimKind
  // The claim as the note names it: a command, a path, a flag, a name, a number.
  shown: string
  // At most six words of the paragraph that hold the claim.
  quote: string
  // For a script: the tool that runs it, and the script name.
  tool?: string
  name?: string
  // For a flag or a bare path: the command line that holds it, when there is one.
  line?: string
}

// What the hooks module knows about the repository.
export type Repo = {
  // The package name, and the names that the package installs as commands.
  name?: string
  bins: string[]
  // The scripts of package.json, or undefined when the repository has none.
  scripts?: Record<string, string>
  // The targets of the Makefile, or undefined when the repository has none.
  makeTargets?: string[]
  version?: string
  // The lowest major version of Node that the repository allows.
  nodeMin?: number
  // The paths of the claims that exist, as the claims write them.
  found: string[]
  // Paths of the repository, for a hint about a path that does not exist.
  files: string[]
  // False when the scan stopped before the end of the repository.
  isComplete: boolean
  // The text of the source and config files of the repository.
  text: string
  ports: number[]
  usesEnv: boolean
}

export type Verdict = { state: 'ok' } | { state: 'unknown' } | { state: 'mismatch'; text: string }

const ok: Verdict = { state: 'ok' }
const unknown: Verdict = { state: 'unknown' }

export const CLAIMS_MAX = 8

const EXTENSIONS =
  'md|mdx|txt|json|jsonc|yaml|yml|toml|ini|env|lock|ts|tsx|mts|cts|js|jsx|mjs|cjs|py|rb|go|rs|java|kt|swift|c|h|cc|cpp|cs|php|sh|bash|zsh|html|css|scss|sql|tf|proto|xml|gradle'
const PATH_EXT = new RegExp(`\\.(${EXTENSIONS})$`, 'i')
const GENERATED = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'tmp', 'target', '.next', '.cache', '.git', 'vendor'])
const SHELL_LANGS = new Set(['', 'bash', 'sh', 'shell', 'zsh', 'console', 'terminal', 'shell-session', 'shellsession'])
const COMMON_ENV = new Set([
  'PATH', 'HOME', 'USER', 'SHELL', 'PWD', 'TERM', 'LANG', 'TZ', 'EDITOR', 'NODE_ENV', 'NODE_OPTIONS', 'CI', 'DEBUG',
  'NO_COLOR', 'FORCE_COLOR', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'LOG_LEVEL', 'VIRTUAL_ENV', 'PYTHONPATH',
])
const COMMON_ENV_PREFIX = /^(AWS|GITHUB|GITLAB|ANTHROPIC|CLAUDE|OPENAI|GOOGLE|AZURE|XDG|LC|npm|NPM|HOMEBREW)_/
const NPM_BUILTIN = new Set([
  'install', 'i', 'ci', 'init', 'publish', 'pack', 'link', 'update', 'up', 'audit', 'exec', 'x', 'cache', 'config', 'login',
  'logout', 'whoami', 'version', 'help', 'ls', 'list', 'outdated', 'uninstall', 'remove', 'rm', 'add', 'dlx', 'create',
  'pkg', 'prune', 'rebuild', 'root', 'view', 'info', 'set', 'get', 'run', 'run-script', 'test', 't', 'start', 'stop',
  'restart', 'prefix', 'bin', 'doctor', 'fund', 'search', 'star', 'team', 'token', 'unpublish', 'why', 'workspace',
  'workspaces', 'upgrade', 'dedupe', 'explain', 'store', 'env', 'self-update', 'completion', 'edit', 'repo', 'bugs',
  'docs', 'home', 'ping', 'query', 'sbom', 'diff', 'deprecate', 'dist-tag', 'hook', 'org', 'owner', 'profile', 'stars',
  'unlink', 'use', 'import', 'patch', 'rebuild', 'licenses', 'nx', 'node', 'global', 'cli', 'tag', 'unplug', 'constraints',
])
const LIFECYCLE = new Set(['test', 't', 'start', 'stop', 'restart'])
const RUNNERS = new Set(['node', 'python', 'python3', 'tsx', 'ts-node', 'bun', 'deno', 'ruby', 'bash', 'sh', 'npx'])

type Fence = { lang: string; lines: string[] }
type Piece = { kind: 'prose' | 'fence'; text: string; lang: string }

// Splits a paragraph into prose and fenced code. A fence that does not
// close holds the rest of the paragraph.
const piecesOf = (paragraph: string): Piece[] => {
  const pieces: Piece[] = []
  let prose: string[] = []
  let fence: Fence | undefined
  const flush = (): void => {
    if (prose.length > 0) pieces.push({ kind: 'prose', text: prose.join('\n'), lang: '' })
    prose = []
  }
  for (const line of paragraph.split('\n')) {
    const open = /^\s{0,3}(`{3,}|~{3,})\s*([\w+#.-]*)/.exec(line)
    if (fence === undefined) {
      if (open === null) {
        prose.push(line)
        continue
      }
      flush()
      fence = { lang: (open[2] ?? '').toLowerCase(), lines: [] }
    } else if (open !== null && (open[2] ?? '') === '') {
      pieces.push({ kind: 'fence', text: fence.lines.join('\n'), lang: fence.lang })
      fence = undefined
    } else {
      fence.lines.push(line)
    }
  }
  if (fence !== undefined) pieces.push({ kind: 'fence', text: fence.lines.join('\n'), lang: fence.lang })
  flush()
  return pieces
}

// Gives at most six words of `text` that stand in `paragraph` as written.
const quoteOf = (text: string, paragraph: string): string | undefined => {
  const words = wordsOf(text).slice(0, QUOTE_WORDS)
  for (let count = words.length; count > 0; count--) {
    const quote = words.slice(0, count).join(' ')
    if (paragraph.includes(quote)) return quote
  }
  return undefined
}

const looksLikePath = (raw: string, isProse: boolean): string | undefined => {
  const text = raw.replace(/:\d+(-\d+)?$/, '').replace(/[.,;:)]+$/, '')
  if (text === '' || /[\s*<>${}~|&=?#@]|:\/\/|\.\.\.|^\/|\\/.test(text)) return undefined
  if (text.split('/').includes('..')) return undefined
  const first = text.replace(/^\.\//, '').split('/')[0] ?? ''
  if (/^\.env/.test(text.replace(/^\.\//, '').split('/').pop() ?? '')) return undefined
  if (first === '' || GENERATED.has(first) || first.startsWith('..')) return undefined
  const hasSlash = text.replace(/\/$/, '').includes('/')
  if (isProse) return hasSlash && PATH_EXT.test(text) ? text : undefined
  if (hasSlash) return PATH_EXT.test(text) || text.endsWith('/') || /^[\w.-]+(\/[\w.-]+)+$/.test(text) ? text : undefined
  return PATH_EXT.test(text) && !/^[A-Z][a-z]+\.js$/.test(text) ? text : undefined
}

const scriptOf = (words: string[]): { tool: string; name: string } | undefined => {
  const [tool, one, two] = words
  if (tool === undefined || one === undefined) return undefined
  if (tool === 'make') return /^[\w][\w.-]*$/.test(one) ? { tool, name: one } : undefined
  if (!['npm', 'pnpm', 'yarn', 'bun'].includes(tool)) return undefined
  if (one === 'run' || one === 'run-script') return two !== undefined && /^[\w:.@/-]+$/.test(two) ? { tool, name: two } : undefined
  if (LIFECYCLE.has(one)) return { tool, name: one }
  if (tool === 'npm' || NPM_BUILTIN.has(one) || !/^[\w][\w:.-]*$/.test(one)) return undefined
  return { tool, name: one }
}

type Segment = { words: string[]; text: string }

const segmentsOf = (line: string): Segment[] =>
  line
    .replace(/^\s*[$>#]\s+/, '')
    .split(/\s*(?:&&|\|\||;|\|)\s*/)
    .map(part => part.trim())
    .filter(part => part !== '' && !part.startsWith('#'))
    .map(part => ({ text: part, words: part.split(/\s+/) }))

const PORT_AT = /(?:localhost|127\.0\.0\.1|0\.0\.0\.0):(\d{2,5})\b/g
const PORT_FLAG = /(?:--port|\bPORT)[= ](\d{2,5})\b/g
const PORT_WORD = /\bport\s+(\d{2,5})\b/gi

export const portsIn = (text: string): number[] => {
  const found = new Set<number>()
  for (const pattern of [PORT_AT, PORT_FLAG, PORT_WORD]) {
    for (const one of text.matchAll(pattern)) {
      const port = Number(one[1])
      if (port >= 1024 && port <= 65535) found.add(port)
    }
  }
  return [...found]
}

// Finds the claims of a paragraph. Code that the plugin inserted from a
// file, and Mermaid diagrams, hold no claims here.
export const extractClaims = (paragraph: string, projectName?: string): Claim[] => {
  const claims: Claim[] = []
  const add = (claim: Claim | undefined): void => {
    if (claim === undefined) return
    if (claims.some(one => one.kind === claim.kind && one.shown === claim.shown)) return
    claims.push(claim)
  }
  const fromLine = (segment: Segment, paragraph: string, isFence: boolean): void => {
    const [first = '', second] = segment.words
    const script = scriptOf(segment.words)
    const quote = quoteOf(segment.text, paragraph)
    if (script !== undefined && quote !== undefined) {
      const shown = script.tool === 'make' || LIFECYCLE.has(segment.words[1] ?? '') ? `${script.tool} ${script.name}` : `${script.tool} run ${script.name}`
      add({ kind: 'script', shown, quote, tool: script.tool, name: script.name })
      return
    }
    const assign = /^(?:export\s+)?([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)=/.exec(segment.text)
    if (assign?.[1] !== undefined && quote !== undefined) add({ kind: 'env', shown: assign[1], quote })
    const target = RUNNERS.has(first) ? second : first
    const run = target !== undefined && /^\.{0,2}\/?[\w.-]+(\/[\w.-]+)+$/.test(target) ? looksLikePath(target, false) : undefined
    if (run !== undefined && isFence) add({ kind: 'path', shown: run, quote: quoteOf(run, paragraph) ?? run, line: segment.text })
    if (/\s/.test(segment.text)) {
      for (const flag of segment.words.filter(word => /^--[a-z][\w-]*$/i.test(word))) {
        const q = quoteOf(flag, paragraph)
        if (q !== undefined) add({ kind: 'flag', shown: flag, quote: q, line: segment.text })
      }
    }
    for (const port of portsIn(segment.text)) {
      if (quote !== undefined) add({ kind: 'port', shown: String(port), quote })
    }
  }
  for (const piece of piecesOf(paragraph)) {
    if (piece.kind === 'fence') {
      if (!SHELL_LANGS.has(piece.lang)) continue
      for (const line of piece.text.split('\n')) for (const segment of segmentsOf(line)) fromLine(segment, paragraph, true)
      continue
    }
    const plain = piece.text.replace(/`[^`\n]+`/g, ' ')
    for (const span of piece.text.matchAll(/`([^`\n]+)`/g)) {
      const content = (span[1] ?? '').trim()
      if (content === '') continue
      const words = content.split(/\s+/)
      if (words.length > 1 || /^(npm|pnpm|yarn|make)$/.test(content)) {
        for (const segment of segmentsOf(content)) fromLine(segment, paragraph, false)
        continue
      }
      const env = /^([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)(=.*)?$/.exec(content)
      if (env?.[1] !== undefined) {
        add({ kind: 'env', shown: env[1], quote: env[1] })
        continue
      }
      if (/^--[a-z][\w-]*$/i.test(content)) {
        add({ kind: 'flag', shown: content, quote: content })
        continue
      }
      const ports = portsIn(content)
      if (ports.length > 0) {
        for (const port of ports) add({ kind: 'port', shown: String(port), quote: content })
        continue
      }
      const path = looksLikePath(content, false)
      if (path !== undefined) add({ kind: 'path', shown: path, quote: quoteOf(content, paragraph) ?? content })
    }
    for (const found of plain.matchAll(/\b(?:npm|pnpm|yarn|bun) (?:run(?:-script)? )?[\w:.@/-]+/g)) {
      for (const segment of segmentsOf(found[0].replace(/[.:/-]+$/, ''))) fromLine(segment, paragraph, false)
    }
    for (const token of plain.split(/\s+/)) {
      const path = looksLikePath(token, true)
      if (path !== undefined) add({ kind: 'path', shown: path, quote: path })
    }
    for (const port of portsIn(plain)) {
      const word = new RegExp(`\\b[Pp]ort ${port}\\b|:${port}\\b`).exec(plain)?.[0]
      if (word !== undefined) add({ kind: 'port', shown: String(port), quote: word })
    }
    for (const one of plain.matchAll(/\bnode(?:\.js)?\s+v?(\d{1,2})(?:\.\d+)*\b/gi)) {
      add({ kind: 'version', shown: `Node ${one[1]}`, quote: one[0].split(/\s+/).slice(0, QUOTE_WORDS).join(' '), name: 'node' })
    }
    if (projectName !== undefined && projectName !== '') {
      for (const sentence of plain.split(/(?<=[.!?])\s+/)) {
        if (!sentence.toLowerCase().includes(projectName.toLowerCase())) continue
        const found = /\b(?:version\s+|v)(\d+\.\d+\.\d+)\b/i.exec(sentence)
        if (found?.[1] !== undefined) add({ kind: 'version', shown: found[1], quote: found[0], name: 'project' })
      }
    }
  }
  return claims.slice(0, CLAIMS_MAX)
}

// The paths that the hooks module has to look for before the check.
export const pathsOf = (claims: Claim[]): string[] => claims.filter(one => one.kind === 'path').map(one => one.shown)

const list = (items: string[]): string => items.map(one => `\`${one}\``).join(', ')

// Cuts the list of facts at the end of `head` until the note fits.
const fit = (head: string, items: string[], tail: (shown: string) => string): string => {
  for (let count = Math.min(items.length, 6); count > 0; count--) {
    const text = `${head} ${tail(list(items.slice(0, count)))}`
    if (text.length <= NOTE_MAX) return text
  }
  return head.length <= NOTE_MAX ? head : head.slice(0, NOTE_MAX)
}

const nodeMajor = (range: string): number | undefined => {
  const found = /(?:>=?\s*|\^|~|v|^)\s*(\d{1,2})(?:\.\d+)*/.exec(range.trim())
  return found?.[1] === undefined ? undefined : Number(found[1])
}

export const nodeMinOf = (engines: string | undefined, nvmrc: string | undefined): number | undefined => {
  if (engines !== undefined && /^\s*(>=?|\^|~)/.test(engines)) return nodeMajor(engines)
  return nvmrc === undefined ? undefined : nodeMajor(nvmrc)
}

const hasName = (text: string, flag: string): boolean => {
  const bare = flag.replace(/^-+/, '')
  const camel = bare.replace(/-([a-z])/g, (_all, letter: string) => letter.toUpperCase())
  const snake = bare.replace(/-/g, '_')
  return [flag, bare, camel, snake].some(form => form !== '' && text.includes(form))
}

// True when `claim`'s command line belongs to the repository: a command that
// the package installs, or a script or file of the repository.
const isOwnCommand = (line: string | undefined, repo: Repo): boolean => {
  if (line === undefined) return repo.bins.length > 0
  const [first = '', second = ''] = line.split(/\s+/)
  if (repo.bins.includes(first) || first.startsWith('./')) return true
  if (first === 'npx') return repo.bins.includes(second) || second === repo.name
  return RUNNERS.has(first) && (repo.found.includes(second) || repo.files.includes(second.replace(/^\.\//, '')))
}

// Checks one claim against the facts of the repository.
export const checkClaim = (claim: Claim, repo: Repo): Verdict => {
  const mismatch = (text: string): Verdict => ({ state: 'mismatch', text: text.length <= NOTE_MAX ? text : text.slice(0, NOTE_MAX) })
  if (claim.kind === 'script') {
    const name = claim.name ?? ''
    if (claim.tool === 'make') {
      if (repo.makeTargets === undefined) return unknown
      if (repo.makeTargets.includes(name)) return ok
      return mismatch(fit(`\`${claim.shown}\` has no target in the Makefile.`, repo.makeTargets, shown => `The targets are ${shown}.`))
    }
    if (repo.scripts === undefined) return unknown
    if (name in repo.scripts) return ok
    if (name === 'start' && repo.files.some(one => /^server\.(js|mjs|cjs)$/.test(one))) return ok
    const names = Object.keys(repo.scripts)
    if (names.length === 0) return mismatch(`\`${claim.shown}\` is not a script. package.json has no scripts.`)
    return mismatch(fit(`\`${claim.shown}\` is not a script in package.json.`, names, shown => `The scripts are ${shown}.`))
  }
  if (claim.kind === 'path') {
    if (repo.found.includes(claim.shown)) return ok
    const name = claim.shown.replace(/\/$/, '').split('/').pop() ?? ''
    const same = repo.files.filter(one => one.replace(/\/$/, '').split('/').pop() === name)
    if (!claim.shown.includes('/') && repo.isComplete === false) return unknown
    if (!claim.shown.includes('/') && same.length > 0) return ok
    const head = `\`${claim.shown}\` does not exist in the repository.`
    return mismatch(same.length === 1 ? fit(head, same, shown => `${shown} does.`) : head)
  }
  if (claim.kind === 'flag') {
    if (['--help', '--version', '--'].includes(claim.shown) || !isOwnCommand(claim.line, repo)) return unknown
    if (hasName(repo.text, claim.shown)) return ok
    if (!repo.isComplete || repo.text === '') return unknown
    const own = claim.line?.split(/\s+/)[0] ?? repo.bins[0] ?? 'the command'
    return mismatch(`\`${claim.shown}\` does not appear in the source of \`${own.replace(/^\.\//, '')}\`.`)
  }
  if (claim.kind === 'env') {
    if (COMMON_ENV.has(claim.shown) || COMMON_ENV_PREFIX.test(claim.shown)) return ok
    if (repo.text.includes(claim.shown)) return ok
    if (!repo.usesEnv || !repo.isComplete) return unknown
    return mismatch(`\`${claim.shown}\` is not read anywhere in the repository.`)
  }
  if (claim.kind === 'port') {
    const port = Number(claim.shown)
    if (repo.ports.includes(port)) return ok
    if (repo.ports.length === 0 || !repo.isComplete) return unknown
    return mismatch(fit(`Port ${port} does not appear in the repository.`, repo.ports.slice(0, 3).map(String), shown => `It uses ${shown}.`))
  }
  if (claim.name === 'node') {
    const major = Number(/\d+/.exec(claim.shown)?.[0])
    if (repo.nodeMin === undefined) return unknown
    if (major >= repo.nodeMin) return ok
    return mismatch(`${claim.shown} is below the lowest Node that the repository allows: ${repo.nodeMin}.`)
  }
  if (repo.version === undefined) return unknown
  if (claim.shown === repo.version) return ok
  return mismatch(`The version in package.json is \`${repo.version}\`, not \`${claim.shown}\`.`)
}

export const CLAIM_SYSTEM = [
  'You check claims of a draft against facts of a repository. The draft names commands, flags,',
  'environment variables, ports, and versions. A deterministic check could not decide each claim',
  'of the list, so you read the excerpts of the repository for it.',
  '',
  'Reply with one JSON object and no other text:',
  '{"mismatches": [{"claim": "...", "text": "..."}]}',
  '',
  '"claim" is the claim exactly as the list gives it. "text" is one line of at most 160',
  'characters. It says what the claim gets wrong and gives the fact of the repository that',
  'contradicts it, from the excerpts only. It never gives replacement prose for the draft and',
  'never copies more than 6 words in a row from the draft.',
  '',
  'Name a claim only when an excerpt shows that the repository contradicts it. When the excerpts',
  'do not decide the claim, leave it out. Most claims are right or undecided, so [] is a common',
  'reply.',
].join('\n')

const clipLine = (line: string): string => (line.length > 200 ? `${line.slice(0, 200)}...` : line.trim())

// A line that may hold a credential. The excerpts that go to the model
// never include one.
export const SECRET_LINE = /secret|token|passw|credential|api[_-]?key|private[_-]?key|auth|\b(AKIA|ghp_|gho_|github_pat_|sk-|xox[abp]-)|[A-Za-z0-9+/=_-]{32,}/i

// The lines of `text` that hold a word of the claim, for the model to read.
export const excerptsFor = (claim: Claim, text: string): string[] => {
  const stem = claim.shown.replace(/^-+/, '').replace(/^(npm|pnpm|yarn|bun) (run )?/, '')
  const stems = [stem, stem.replace(/-/g, '_')].filter(one => one.length >= 3).map(one => one.toLowerCase())
  if (stems.length === 0) return []
  return text
    .split('\n')
    .filter(line => stems.some(one => line.toLowerCase().includes(one)) && !SECRET_LINE.test(line))
    .slice(0, 6)
    .map(clipLine)
}

export const claimPrompt = (claims: { claim: Claim; excerpts: string[] }[], facts: string): string =>
  [
    `Facts of the repository:\n${facts}`,
    ...claims.map(
      ({ claim, excerpts }, index) =>
        `Claim ${index + 1}: ${claim.shown} (${claim.kind})\nExcerpts:\n${excerpts.length === 0 ? '(none)' : excerpts.map(one => `- ${one}`).join('\n')}`,
    ),
  ].join('\n\n')

// Reads the model's reply to a claim check. Gives no mismatch when the reply
// is not valid.
export const parseClaimReply = (reply: string): { claim: string; text: string }[] => {
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')
  if (start < 0 || end <= start) return []
  let value: unknown
  try {
    value = JSON.parse(reply.slice(start, end + 1))
  } catch {
    return []
  }
  const raw = (value as { mismatches?: unknown }).mismatches
  if (!Array.isArray(raw)) return []
  const found: { claim: string; text: string }[] = []
  for (const one of raw) {
    const { claim, text } = (one ?? {}) as Record<string, unknown>
    if (typeof claim === 'string' && typeof text === 'string') found.push({ claim, text: text.trim() })
  }
  return found
}
