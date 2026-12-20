// Spike: a plugin tool answers with a text block and a resource block that
// names a ui:// MCP App view. The test reads what reaches the transcript.
import type { Register } from 'claude-code'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'open_view',
      description: 'Opens the spike view. Call it once.',
      isDeferred: false,
      inputSchema: { type: 'object', properties: {} },
    })
    return next(e)
  })
  on('tool.run', { tool: 'mcp__ui-spike__open_view' }, async () => ({
    result: 'ok',
    content: [
      { type: 'text', text: 'view opened' },
      { type: 'resource', resource: { uri: 'ui://spike/view.html', mimeType: 'text/html;profile=mcp-app', text: '<p>hi</p>' } },
    ],
  }))
}
