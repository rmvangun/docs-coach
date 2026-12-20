// Builds the files that the plugin runs: the editor server, the editor page,
// and the two chunks that the page loads on demand. The marketplace install
// has no build step, so the built files are in the repository. CI builds
// again and checks for a difference.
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
  // The grammar check loads Harper on demand. Its code never runs in Node.
  external: ['fs'],
})
const js = client.outputFiles[0].text.replaceAll('</script', '<\\/script')
const template = await fs.readFile('src/editor.html', 'utf-8')
const html = template.replace('/*BUNDLE*/', () => js)
await fs.writeFile('server/editor.html', html)

// Each chunk is one file with no imports of its own, so the server needs
// one route for each and the page needs one request for each. The Mermaid
// diagram packages load inside `mermaid.js` as code of the same file.
const chunks = await build({
  entryPoints: { mermaid: 'src/chunks/mermaid.ts', dictionary: 'src/chunks/dictionary.ts' },
  bundle: true,
  write: false,
  outdir: 'server',
  format: 'esm',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  // The dictionary is two Hunspell files that the build reads as text.
  loader: { '.aff': 'text', '.dic': 'text' },
  external: ['fs'],
})
for (const file of chunks.outputFiles) {
  await fs.writeFile(file.path, file.contents)
  console.log(`server/${file.path.split('/').pop()} ${file.contents.length} bytes`)
}
console.log(`server/server.mjs ${server.outputFiles[0].text.length} bytes`)
console.log(`server/editor.html ${html.length} bytes`)
