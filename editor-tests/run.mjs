// Runs the editor checks in Node. They use the real CodeMirror state and
// history, so they cannot run under `claude plugin test`, which loads no
// npm package. esbuild bundles each check, and `node --test` runs it.
import { build } from 'esbuild'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'writing-coach-editor-'))
const files = fs.readdirSync('editor-tests').filter(name => name.endsWith('.check.ts'))
await build({
  entryPoints: files.map(name => path.join('editor-tests', name)),
  outdir: out,
  bundle: true,
  format: 'esm',
  platform: 'node',
  // The page loads `mermaid` on demand. No check loads it.
  external: ['mermaid'],
  loader: { '.aff': 'text', '.dic': 'text' },
  outExtension: { '.js': '.mjs' },
  logLevel: 'warning',
})
const run = spawnSync(process.execPath, ['--test', ...files.map(name => path.join(out, name.replace(/\.ts$/, '.mjs')))], {
  stdio: 'inherit',
})
fs.rmSync(out, { recursive: true, force: true })
process.exit(run.status ?? 1)
