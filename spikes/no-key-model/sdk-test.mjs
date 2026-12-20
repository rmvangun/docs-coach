// Calls the Agent SDK with no API key in the environment and prints the model,
// the auth source the SDK reports, the seconds taken, and the first reply words.
import { query } from '/private/tmp/claude-501/s/129284881616/scratchpad/sdk/node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs'

const t0 = Date.now()
const q = query({
  prompt: 'Reply with exactly: pong',
  options: { model: 'sonnet', tools: [], maxTurns: 1, persistSession: false, settingSources: [], systemPrompt: 'Answer in one short sentence.', env: { HOME: process.env.HOME, USER: process.env.USER, PATH: process.env.PATH } },
})
for await (const m of q) {
  if (m.type === 'system' && m.subtype === 'init') console.log('init:', { model: m.model, apiKeySource: m.apiKeySource, tools: m.tools?.length })
  if (m.type === 'result') console.log('result:', { subtype: m.subtype, ms: Date.now() - t0, api_ms: m.duration_api_ms, text: String(m.result).slice(0, 40), models: Object.keys(m.modelUsage ?? {}), usd: m.total_cost_usd })
}
