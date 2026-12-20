// Builds the two files that the plugin runs: the editor server and the
// editor page. The marketplace install has no build step, so the built
// files are in the repository. CI builds again and checks for a difference.
import { build } from 'esbuild'
import fs from 'node:fs/promises'

const server = await build({
  entryPoints: ['src/server/server.ts'],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  legalComments: 'none',
  banner: { js: '// Built from src/server by build.mjs. Do not edit.' },
})
await fs.mkdir('server', { recursive: true })
await fs.writeFile('server/server.mjs', server.outputFiles[0].text)

const client = await build({
  entryPoints: ['src/editor/main.ts'],
  bundle: true,
  write: false,
  format: 'esm',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  // The spelling check holds the English word list as text.
  loader: { '.aff': 'text', '.dic': 'text' },
  // The grammar check loads Harper on demand. Its code never runs in Node.
  external: ['fs'],
})
const js = client.outputFiles[0].text.replaceAll('</script', '<\\/script')
const template = await fs.readFile('src/editor.html', 'utf-8')
const html = template.replace('/*BUNDLE*/', () => js)
await fs.writeFile('server/editor.html', html)
console.log(`server/server.mjs ${server.outputFiles[0].text.length} bytes`)
console.log(`server/editor.html ${html.length} bytes`)
