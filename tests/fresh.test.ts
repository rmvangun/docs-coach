import { describe, expect, mock, test, type Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import type { OpenRequest } from '../lib/spool'

const HOME = '/home/a'
const REPO = `${HOME}/repo`
const CODE = 'npm ci\nnpm run build'
const BRIEF = {
  topics: [{ id: 'install', title: 'Install', source: 'install.sh', level: 'required', code: { lang: 'bash', text: CODE } }],
}

// A session with files in memory. `cwd` is the folder of the session, and
// `links` maps a path to the place that a symbolic link leads to.
type World = { cwd: string; files: Map<string, string>; links: Map<string, string> }

const start = (on: On): World => {
  const world: World = { cwd: REPO, files: new Map([[`${REPO}/install.sh`, `#!/bin/sh\n${CODE}\n`]]), links: new Map() }
  const isFolder = (path: string) => path === '/' || [...world.files.keys()].some(one => one.startsWith(`${path}/`))
  mock.env(on, { HOME })
  on('session.cwd', () => ({ value: world.cwd }))
  on('session.root', () => ({ value: REPO }))
  on('session.id', () => ({ value: 's1' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.register', (_, e) => ({ value: { tool: e.name } }))
  on('state.get', () => ({ value: { value: { directories: [{ path: HOME }] }, version: 1 } }))
  on('fs.exists', (_, e) => ({ value: world.files.has(e.path) || isFolder(e.path) }))
  on('fs.read', (_, e) => {
    const text = world.files.get(e.path)
    return text === undefined ? { deny: `No file ${e.path}.` } : { value: text }
  })
  on('fs.write', (_, e) => {
    world.files.set(e.path, e.text)
    return { value: undefined }
  })
  on('fs.remove', (_, e) => {
    world.files.delete(e.path)
    return { value: undefined }
  })
  on('fs.list', (_, e) => ({
    value: [...world.files.keys()]
      .filter(one => one.slice(0, one.lastIndexOf('/')) === e.path)
      .map(one => ({ name: one.slice(e.path.length + 1), kind: 'file' as const, size: 1, mtimeMs: 0, isLink: false })),
  }))
  on('fs.stat', (_, e) => {
    if (!world.files.has(e.path) && !isFolder(e.path)) return { deny: `No file ${e.path}.` }
    return {
      value: {
        kind: isFolder(e.path) ? 'dir' : 'file',
        size: 1,
        mtimeMs: 0,
        isLink: world.links.has(e.path),
        realPath: world.links.get(e.path) ?? e.path,
      },
    }
  })
  return world
}

const take = (world: World, name: RegExp): { path: string; body: unknown } => {
  const path = [...world.files.keys()].find(one => name.test(one))
  if (path === undefined) throw new Error(`No file ${String(name)} in ${[...world.files.keys()].join(', ')}.`)
  const body: unknown = JSON.parse(world.files.get(path) ?? '')
  world.files.delete(path)
  return { path, body }
}

type Clock = ReturnType<typeof mock.clock>

// Opens the doc and gives the request that the editor server gets.
const open = async ($: Engine, clock: Clock, world: World): Promise<{ dir: string; request: OpenRequest }> => {
  await $.session.start({ cwd: REPO, surface: null, isInteractive: false })
  const call = $.tool.call({ tool: 'mcp__docs-coach__write_open', path: 'README.md', brief: BRIEF })
  await clock.settle()
  const { path, body } = take(world, /\/open-\w+\.json$/)
  world.files.set(path.replace('/open-', '/url-'), JSON.stringify({ url: 'http://127.0.0.1:1/' }))
  await clock.advance(100)
  await call
  return { dir: path.slice(0, path.lastIndexOf('/')), request: body as OpenRequest }
}

// Sends the freshness check of the block to the hooks module.
const check = async (clock: Clock, world: World, dir: string, request: OpenRequest): Promise<unknown> => {
  const block = { kind: 'code', lang: 'bash', text: CODE, source: 'install.sh', file: request.files['install.sh'] }
  world.files.set(`${dir}/req-fresh-1.json`, JSON.stringify({ id: 'fresh-1', kind: 'fresh', abs: request.abs, blocks: [block] }))
  await clock.advance(400)
  return take(world, /\/rep-fresh-1\.json$/).body
}

describe('the freshness check after the session changes its folder', () => {
  test('finds the file of a relative source', async ($, on) => {
    const clock = mock.clock(on)
    const world = start(on)
    const { dir, request } = await open($, clock, world)
    world.cwd = HOME
    expect(await check(clock, world, dir, request)).toEqual({ id: 'fresh-1', ok: true, kind: 'fresh', stale: [] })
  })
  test('names the short path of a file that is gone', async ($, on) => {
    const clock = mock.clock(on)
    const world = start(on)
    const { dir, request } = await open($, clock, world)
    world.cwd = HOME
    world.files.delete(`${REPO}/install.sh`)
    expect(await check(clock, world, dir, request)).toMatchObject({ stale: [{ source: 'install.sh', isGone: true }] })
  })

  test('does not read a file that a new link puts outside the working folders', async ($, on) => {
    const clock = mock.clock(on)
    const world = start(on)
    const { dir, request } = await open($, clock, world)
    world.files.set('/etc/other', 'other text')
    world.links.set(`${REPO}/install.sh`, '/etc/other')
    expect(await check(clock, world, dir, request)).toMatchObject({ ok: true, stale: [] })
  })
})
