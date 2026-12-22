// The facts of a repository that the claim check needs. The hooks module
// reads them with the session's file tools. Nothing here runs a command of
// the repository.

import { nodeMinOf, pathsOf, portsIn, type Claim, type Repo } from './claims'

// The part of `$.fs` that the scan uses.
export type Files = {
  read: (path: string) => Promise<string>
  list: (path: string) => Promise<{ name: string; kind: string }[]>
  exists: (path: string) => Promise<boolean>
}

const SKIP = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'target', 'vendor', '.git', '.next', '.cache', '__pycache__', '.venv', 'venv'])
const SOURCE = /\.(ts|tsx|mts|js|jsx|mjs|cjs|py|go|rs|rb|sh|bash|java|kt|json|ya?ml|toml|ini|cfg)$|(^|\/)(Makefile|Dockerfile|Containerfile|justfile)$/
// A data file with a name that suggests a credential stays out of the text.
export const SECRET_FILE = /(^|\/)[^/]*(secret|credential|token|passw|private|auth|\.pem|\.key)[^/]*\.(json|ya?ml|toml|ini|cfg|pem|key)$/i
// A file or a folder whose name starts with a dot, a private key, or a
// file that tools keep credentials in. Research reads no such path.
export const SECRET_PATH = /(^|\/)\.[^/]|(^|\/)(id_(rsa|dsa|ecdsa|ed25519)[^/]*|_netrc|htpasswd|credentials)$|\.(pem|key|p12|pfx|jks|keystore|kdbx|asc|gpg)$/i
const SKIP_FILE = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|tsconfig[\w.-]*\.json|.*\.min\.js|.*\.d\.ts)$/
const MAX_FILES = 2000
const MAX_DEPTH = 4
const MAX_TEXT_FILES = 80
const MAX_FILE = 100_000
const MAX_TEXT = 600_000

// Goes up from `folder` to the nearest folder that holds `.git` or
// `package.json`, at most six levels. Gives `fallback` when there is none.
export const repoRootOf = async (files: Files, folder: string, fallback: string): Promise<string> => {
  let dir = folder
  for (let i = 0; i < 6; i++) {
    if ((await files.exists(`${dir}/.git`).catch(() => false)) || (await files.exists(`${dir}/package.json`).catch(() => false))) return dir
    const cut = dir.lastIndexOf('/')
    if (cut <= 0) break
    dir = dir.slice(0, cut)
  }
  return fallback
}

// Lists the files of the repository to a fixed depth. A folder has `/` at
// the end. `isComplete` is false when the limits cut the list.
export const indexOf = async (files: Files, root: string): Promise<{ list: string[]; isComplete: boolean }> => {
  const list: string[] = []
  let isComplete = true
  const walk = async (dir: string, prefix: string, depth: number): Promise<void> => {
    const entries = await files.list(dir).catch(() => [])
    for (const entry of entries) {
      if (list.length >= MAX_FILES) {
        isComplete = false
        return
      }
      if (entry.name.startsWith('.') && entry.name !== '.github') continue
      if (entry.kind === 'dir') {
        list.push(`${prefix}${entry.name}/`)
        if (SKIP.has(entry.name)) continue
        if (depth >= MAX_DEPTH) isComplete = false
        else await walk(`${dir}/${entry.name}`, `${prefix}${entry.name}/`, depth + 1)
      } else {
        list.push(`${prefix}${entry.name}`)
      }
    }
  }
  await walk(root, '', 1)
  return { list, isComplete }
}

type Manifest = {
  name?: unknown
  version?: unknown
  bin?: unknown
  scripts?: unknown
  engines?: { node?: unknown }
}

const readJson = async (files: Files, path: string): Promise<Manifest | undefined> => {
  try {
    const value: unknown = JSON.parse(await files.read(path))
    return typeof value === 'object' && value !== null ? (value as Manifest) : undefined
  } catch {
    return undefined
  }
}

const targetsOf = (text: string): string[] => {
  const found = new Set<string>()
  for (const one of text.matchAll(/^([A-Za-z0-9_][\w.-]*(?:\s+[A-Za-z0-9_][\w.-]*)*)\s*:(?![=:])/gm)) {
    for (const name of (one[1] ?? '').split(/\s+/)) found.add(name)
  }
  return [...found]
}

const portsOfRepo = (text: string): number[] => {
  const found = new Set(portsIn(text))
  const patterns = [/\blisten\(\s*(\d{4,5})\b/g, /^\s*EXPOSE\s+(\d{4,5})\b/gm, /["']?(\d{4,5}):\d{2,5}["']?/g, /\bport["']?\s*[:=]\s*["']?(\d{4,5})\b/gi]
  for (const pattern of patterns) {
    for (const one of text.matchAll(pattern)) {
      const port = Number(one[1])
      if (port >= 1024 && port <= 65535) found.add(port)
    }
  }
  return [...found].sort((a, b) => a - b)
}

// Collects the facts of the repository at `root` for `claims`. `folder` is
// the folder of the doc, where a relative path may start.
export const gatherRepo = async (files: Files, root: string, folder: string, claims: Claim[]): Promise<Repo> => {
  const { list, isComplete: isIndexComplete } = await indexOf(files, root)
  const manifest = await readJson(files, `${root}/package.json`)
  const name = typeof manifest?.name === 'string' ? manifest.name : undefined
  const bins =
    typeof manifest?.bin === 'string'
      ? [name?.replace(/^@[^/]+\//, '') ?? '']
      : typeof manifest?.bin === 'object' && manifest.bin !== null
        ? Object.keys(manifest.bin)
        : []
  const scripts =
    typeof manifest?.scripts === 'object' && manifest.scripts !== null
      ? (Object.fromEntries(Object.entries(manifest.scripts).filter(([, value]) => typeof value === 'string')) as Record<string, string>)
      : manifest === undefined
        ? undefined
        : {}
  const makefile = ['Makefile', 'makefile', 'GNUmakefile'].find(one => list.includes(one))
  const makeTargets = makefile === undefined ? undefined : targetsOf(await files.read(`${root}/${makefile}`).catch(() => ''))
  const nvmrc = await files.read(`${root}/.nvmrc`).catch(() => files.read(`${root}/.node-version`).catch(() => undefined))
  const engines = typeof manifest?.engines?.node === 'string' ? manifest.engines.node : undefined
  const found: string[] = []
  for (const path of pathsOf(claims)) {
    const bare = path.replace(/^\.\//, '').replace(/\/$/, '')
    if (bare.startsWith('/') || bare.split('/').includes('..')) continue
    const places = [`${root}/${bare}`, `${folder}/${bare}`]
    for (const place of places) {
      if (await files.exists(place).catch(() => false)) {
        found.push(path)
        break
      }
    }
  }
  const needsText = claims.some(one => one.kind === 'flag' || one.kind === 'env' || one.kind === 'port')
  let text = ''
  let isComplete = isIndexComplete
  if (needsText) {
    const candidates = list
      .filter(one => !one.endsWith('/') && SOURCE.test(one) && !SKIP_FILE.test(one) && !SECRET_FILE.test(one))
      .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b))
    if (candidates.length > MAX_TEXT_FILES) isComplete = false
    const parts: string[] = []
    let size = 0
    for (const path of candidates.slice(0, MAX_TEXT_FILES)) {
      const body = await files.read(`${root}/${path}`).catch(() => '')
      if (body.length > MAX_FILE) {
        isComplete = false
        continue
      }
      if (size + body.length > MAX_TEXT) {
        isComplete = false
        break
      }
      size += body.length
      parts.push(body)
    }
    text = parts.join('\n')
  }
  return {
    bins,
    found,
    files: list,
    isComplete,
    text,
    ports: needsText ? portsOfRepo(text) : [],
    usesEnv: /process\.env|os\.environ|os\.Getenv|std::env|getenv\(|\bENV\[|\$\{?[A-Z][A-Z0-9]*_[A-Z0-9_]+\}?/.test(text),
    ...(name === undefined ? {} : { name }),
    ...(scripts === undefined ? {} : { scripts }),
    ...(makeTargets === undefined ? {} : { makeTargets }),
    ...(typeof manifest?.version === 'string' ? { version: manifest.version } : {}),
    ...(nodeMinOf(engines, nvmrc?.trim()) === undefined ? {} : { nodeMin: nodeMinOf(engines, nvmrc?.trim()) as number }),
  }
}

// A short account of the facts, for the model.
export const factsText = (repo: Repo): string =>
  [
    repo.name === undefined ? undefined : `package: ${repo.name}${repo.version === undefined ? '' : ` ${repo.version}`}`,
    repo.scripts === undefined ? undefined : `scripts: ${Object.keys(repo.scripts).join(', ') || '(none)'}`,
    repo.bins.length === 0 ? undefined : `commands: ${repo.bins.join(', ')}`,
    repo.makeTargets === undefined ? undefined : `make targets: ${repo.makeTargets.join(', ')}`,
    repo.nodeMin === undefined ? undefined : `node: ${repo.nodeMin} or later`,
    repo.ports.length === 0 ? undefined : `ports: ${repo.ports.join(', ')}`,
  ]
    .filter((one): one is string => one !== undefined)
    .join('\n') || '(no manifest)'

// The name of the package at `root`, or undefined.
export const packageName = async (files: Files, root: string): Promise<string | undefined> => {
  const manifest = await readJson(files, `${root}/package.json`)
  return typeof manifest?.name === 'string' ? manifest.name : undefined
}
