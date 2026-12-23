// Builds the files that the plugin runs: the editor server, the editor page,
// and the two chunks that the page loads on demand. Also writes the notices
// for the third-party code in `server/`. The marketplace install
// has no build step, so the built files are in the repository. CI builds
// again and checks for a difference.
import { build } from 'esbuild'
import fs from 'node:fs/promises'
import { readLicenses, renderNotices } from './notices.mjs'

const server = await build({
  entryPoints: ['src/server/server.ts'],
  bundle: true,
  write: false,
  metafile: true,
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
  metafile: true,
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
  metafile: true,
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

/** Returns the folder of each npm package that has code in the built files. */
function bundledPackages(results) {
  const folders = new Set()
  for (const { metafile } of results) {
    for (const { inputs } of Object.values(metafile.outputs)) {
      for (const [file, { bytesInOutput }] of Object.entries(inputs)) {
        const folder = file.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0]
        if (folder && bytesInOutput > 0) folders.add(folder)
      }
    }
  }
  return [...folders]
}

const packages = await Promise.all(
  bundledPackages([server, client, chunks]).map(async (folder) => {
    const { name, version, license } = JSON.parse(
      await fs.readFile(`${folder}/package.json`, 'utf-8'),
    )
    const url = `https://www.npmjs.com/package/${name}/v/${version}`
    return { name, version, license, url, texts: readLicenses(folder) }
  }),
)
const harper = packages.find((p) => p.name === 'harper.js')
if (!harper) throw new Error('The built files contain no code from harper.js.')
const harperNotices = await fs.readFile('server/HARPER_NOTICES.txt', 'utf-8')
if (!harperNotices.startsWith(`Code in harper.js ${harper.version}\n`)) {
  throw new Error(
    `server/HARPER_NOTICES.txt is not for harper.js ${harper.version}. Run \`npm run notices:harper\`.`,
  )
}
const notices = `Third-party notices for Docs Coach

The files in this folder contain code from the packages below. Each license
text shows the packages that it applies to. HARPER_NOTICES.txt has the
notices for the code inside harper.js and harper.wasm.br.

${renderNotices(packages)}`
await fs.writeFile('server/THIRD_PARTY_NOTICES.txt', notices)
console.log(`server/THIRD_PARTY_NOTICES.txt ${notices.length} bytes`)
