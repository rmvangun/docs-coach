// Checks the files that the page loads on demand: the built page holds no
// Mermaid and no dictionary, and the server sends each chunk only to a
// request with the token. The server test starts the built server.
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'

import { assetUrl } from '../src/editor/chunks'

const SERVER = path.resolve('server')
const PAGE_LIMIT = 1_000_000

describe('the built page holds only the core editor', () => {
  const page = fs.readFileSync(path.join(SERVER, 'editor.html'), 'utf8')

  test('is under the size limit', () => {
    assert.ok(page.length < PAGE_LIMIT, `editor.html is ${page.length} bytes; the limit is ${PAGE_LIMIT}`)
  })

  test('has no Mermaid code', () => {
    for (const marker of ['stateDiagram', 'sequenceDiagram', 'classDiagram']) assert.ok(!page.includes(marker), marker)
  })

  test('has no dictionary text', () => {
    for (const marker of ['SET UTF-8', 'abandonment', 'TRY esianrtol']) assert.ok(!page.includes(marker), marker)
  })

  test('each chunk is a built file with its marker', () => {
    assert.ok(fs.readFileSync(path.join(SERVER, 'mermaid.js'), 'utf8').includes('sequenceDiagram'))
    assert.ok(fs.readFileSync(path.join(SERVER, 'dictionary.js'), 'utf8').includes('abandonment'))
  })
})

describe('the address of a chunk', () => {
  test('carries the token of the page', () => {
    assert.equal(assetUrl('mermaid.js', '?t=abc&d=x'), '/mermaid.js?t=abc')
  })

  test('encodes the token', () => {
    assert.equal(assetUrl('dictionary.js', '?t=a%26b'), '/dictionary.js?t=a%26b')
  })
})

describe('the server sends the chunks', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'writing-coach-assets-'))
  const session = 'assets-check'
  const spool = path.join(root, 'spool', session)
  let child: ChildProcess
  let base = ''
  let token = ''

  before(async () => {
    fs.mkdirSync(spool, { recursive: true })
    fs.writeFileSync(
      path.join(spool, 'open-1.json'),
      JSON.stringify({
        path: 'a.md',
        abs: path.join(root, 'a.md'),
        text: null,
        brief: { topics: [{ title: 'One', source: 'a.md', level: 'required' }] },
      }),
    )
    // The server exits when its input ends, so the pipe stays open.
    child = spawn(process.execPath, [path.join(SERVER, 'server.mjs')], {
      stdio: ['pipe', 'ignore', 'ignore'],
      env: { ...process.env, CLAUDE_PLUGIN_ROOT: root, CLAUDE_PLUGIN_DATA: path.join(root, 'data'), CLAUDE_CODE_SESSION_ID: session },
    })
    const answer = path.join(spool, 'url-1.json')
    for (let tries = 0; tries < 100 && !fs.existsSync(answer); tries++) await new Promise(resolve => setTimeout(resolve, 100))
    const url = new URL((JSON.parse(fs.readFileSync(answer, 'utf8')) as { url: string }).url)
    base = url.origin
    token = url.searchParams.get('t') ?? ''
  })

  after(() => {
    child.kill()
    fs.rmSync(root, { recursive: true, force: true })
  })

  const get = (pathAndQuery: string): Promise<Response> => fetch(base + pathAndQuery)

  // `fetch` does not let a script set `Host` or `Origin`, so this uses `http`.
  const status = (pathAndQuery: string, headers: http.OutgoingHttpHeaders): Promise<number | undefined> =>
    new Promise((resolve, reject) => {
      const req = http.request(base + pathAndQuery, { headers }, res => {
        res.resume()
        resolve(res.statusCode)
      })
      req.on('error', reject)
      req.end()
    })

  for (const [route, file, marker] of [
    ['/mermaid.js', 'mermaid.js', 'sequenceDiagram'],
    ['/dictionary.js', 'dictionary.js', 'abandonment'],
  ] as const) {
    test(`${route} comes with the token`, async () => {
      const res = await get(`${route}?t=${token}`)
      assert.equal(res.status, 200)
      assert.match(res.headers.get('content-type') ?? '', /^text\/javascript/)
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
      const body = await res.text()
      assert.equal(body, fs.readFileSync(path.join(SERVER, file), 'utf8'))
      assert.ok(body.includes(marker))
    })

    test(`${route} is refused without the token or with a wrong one`, async () => {
      assert.equal((await get(route)).status, 401)
      assert.equal((await get(`${route}?t=${'0'.repeat(token.length)}`)).status, 401)
    })

    test(`${route} is refused for a foreign host or origin`, async () => {
      assert.equal(await status(`${route}?t=${token}`, { host: 'evil.example' }), 403)
      assert.equal(await status(`${route}?t=${token}`, { origin: 'http://evil.example' }), 403)
    })
  }

  test('a name outside the list gets 404, even with the token', async () => {
    for (const name of ['/server.mjs', '/editor.html.js', '/../server.mjs', '/%2e%2e/server.mjs', '/mermaid.js/', '/dictionary.js.map']) {
      assert.equal((await get(`${name}?t=${token}`)).status, 404, name)
    }
  })

  test('the page allows scripts of the same origin and nothing more', async () => {
    const res = await get(`/?t=${token}&d=x`)
    const policy = res.headers.get('content-security-policy') ?? ''
    assert.match(policy, /script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'/)
    assert.match(policy, /^default-src 'none'/)
    assert.ok(!policy.includes('*') && !policy.includes('http'))
  })
})
