// Throwaway MCP probe over stdio. It logs what the client declares at
// initialize, then tries sampling/createMessage, and serves one tool and
// one ui:// resource. Output goes to out/probe-<tag>.jsonl.
import { appendFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const tag = process.env.PROBE_TAG ?? 'run'
const log = (kind, data) =>
  appendFileSync(new URL(`./out/probe-${tag}.jsonl`, import.meta.url), JSON.stringify({ t: Date.now(), kind, data }) + '\n')
const send = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n')

const UI = 'ui://probe/editor.html'
let nextId = 1000
const pending = new Map()
const request = (method, params) =>
  new Promise(resolve => {
    const id = nextId++
    pending.set(id, resolve)
    send({ id, method, params })
    setTimeout(() => pending.has(id) && (pending.delete(id), resolve({ timeout: true })), 60000)
  })

createInterface({ input: process.stdin }).on('line', async line => {
  const m = JSON.parse(line)
  if (m.id !== undefined && !m.method) {
    pending.get(m.id)?.(m)
    pending.delete(m.id)
    return
  }
  log('in', { method: m.method, params: m.method === 'initialize' ? m.params : undefined })
  if (m.method === 'initialize') {
    send({
      id: m.id,
      result: {
        protocolVersion: m.params.protocolVersion,
        serverInfo: { name: 'probe', version: '0.0.0' },
        capabilities: {
          tools: {},
          resources: {},
          experimental: process.env.PROBE_CHANNEL ? { 'claude/channel': {} } : undefined,
        },
        instructions: process.env.PROBE_CHANNEL ? 'Messages from the probe channel arrive as <channel> tags.' : undefined,
      },
    })
  } else if (m.method === 'notifications/initialized') {
    const t0 = Date.now()
    const r = await request('sampling/createMessage', {
      messages: [{ role: 'user', content: { type: 'text', text: 'Reply with the single word: pong' } }],
      maxTokens: 20,
    })
    log('sampling-result', { ms: Date.now() - t0, r })
    if (process.env.PROBE_CHANNEL) {
      setTimeout(() => {
        send({ method: 'notifications/claude/channel', params: { content: 'PROBE-CHANNEL-PING: reply with the word channel-ok', meta: { source: 'probe' } } })
        log('channel-sent', {})
      }, 3000)
    }
  } else if (m.method === 'tools/list') {
    send({
      id: m.id,
      result: {
        tools: [{
          name: 'probe_open',
          description: 'Opens the probe editor. Call it once.',
          inputSchema: { type: 'object', properties: {} },
          _meta: { ui: { resourceUri: UI }, 'ui/resourceUri': UI },
        }],
      },
    })
  } else if (m.method === 'tools/call') {
    send({ id: m.id, result: { content: [{ type: 'text', text: 'probe editor opened' }] } })
  } else if (m.method === 'resources/list') {
    send({ id: m.id, result: { resources: [{ uri: UI, name: 'probe editor', mimeType: 'text/html;profile=mcp-app' }] } })
  } else if (m.method === 'resources/read') {
    log('resources-read', m.params)
    send({ id: m.id, result: { contents: [{ uri: UI, mimeType: 'text/html;profile=mcp-app', text: '<!doctype html><title>probe</title><p>probe</p>' }] } })
  } else if (m.id !== undefined) {
    send({ id: m.id, result: {} })
  }
})
