# MCP App editor spike

Throwaway spike. It tests whether an MCP App can give the Claude desktop
app's Code tab a real text editor (CodeMirror 6, Markdown mode).

## Build

```bash
npm install
npm run build
```

The build writes `dist/server.mjs` (the stdio MCP server) and
`dist/editor.html` (one file, about 750 KB, with CodeMirror and the
`ext-apps` client bundled in).

## Register the server

Local scope, no approval prompt:

```bash
claude mcp add --scope local editor-spike -- node "$PWD/dist/server.mjs"
```

Or copy `mcp.json.example` to `.mcp.json` in the project root. Claude Code
asks you to approve a project `.mcp.json` once.

Remove it with `claude mcp remove editor-spike --scope local`.

## Tools

- `open_editor` returns the `ui://editor/editor.html` resource.
- `save_text` is app-only (`visibility: ["app"]`). The page calls it with
  `tools/call`. It writes `out/last-text.md`.
- `read_saved_text` is visible to the model. It returns `out/last-text.md`.

The server writes a log to `out/server.log`.

## Stand-in host

`harness/` has a small host page that uses `AppBridge` from `ext-apps`. It is
not the Claude app. It checks that the page speaks the protocol and that
CodeMirror works in a sandboxed iframe.

```bash
node harness/serve.mjs   # then open http://127.0.0.1:8791/
```
