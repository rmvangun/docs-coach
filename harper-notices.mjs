// Writes `licenses/harper.txt`: the notices for the code that `harper.js`
// contains but that npm does not install. This is the Rust code in the
// WebAssembly file and the npm packages in the JavaScript bundle of Harper.
// `npm run build` adds the file to `server/THIRD_PARTY_NOTICES.txt`.
//
// Run `npm run notices:harper` after the version of `harper.js` changes. It
// needs `git`, `cargo`, `tar`, and a network connection.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isLicenseFile, readLicenses, renderNotices } from './notices.mjs'

const HARPER = 'node_modules/harper.js'
const TARGET = 'wasm32-unknown-unknown'
// The crates that the Rust standard library uses for this target.
const STD_CRATES = ['cfg-if', 'dlmalloc', 'hashbrown', 'rustc-demangle']
const STD_FILES = [
  'COPYRIGHT',
  'LICENSE-APACHE',
  'LICENSE-MIT',
  'library/compiler-builtins/LICENSE.txt',
]

const { version } = JSON.parse(fs.readFileSync(`${HARPER}/package.json`, 'utf-8'))
const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'harper-notices-')))

async function get(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} answered with status ${response.status}`)
  return response
}

const getText = async (url) => (await get(url)).text()

async function unpack(url) {
  const dir = fs.mkdtempSync(path.join(temp, 'package-'))
  const archive = path.join(dir, 'archive.tgz')
  fs.writeFileSync(archive, Buffer.from(await (await get(url)).arrayBuffer()))
  execFileSync('tar', ['xzf', archive, '-C', dir, '--strip-components', '1'])
  return dir
}

async function npmPackages() {
  const found = new Set()
  for (const file of fs.readdirSync(`${HARPER}/dist`)) {
    if (!file.endsWith('.js')) continue
    const code = fs.readFileSync(`${HARPER}/dist/${file}`, 'utf-8')
    for (const [, id] of code.matchAll(/\/\.pnpm\/([^/\s]+@[\d.]+)/g)) found.add(id)
  }
  return Promise.all(
    [...found].map(async (id) => {
      const at = id.lastIndexOf('@')
      const name = id.slice(0, at).replace('+', '/')
      const npmVersion = id.slice(at + 1)
      const file = `${name.split('/').pop()}-${npmVersion}.tgz`
      const dir = await unpack(`https://registry.npmjs.org/${name}/-/${file}`)
      const { license } = JSON.parse(fs.readFileSync(`${dir}/package.json`, 'utf-8'))
      const url = `https://www.npmjs.com/package/${name}/v/${npmVersion}`
      return { name, version: npmVersion, license, url, texts: readLicenses(dir) }
    }),
  )
}

/**
 * Reads the license files at the root of the repository of a crate. Skips a
 * Creative Commons license, because it applies to the docs only.
 */
async function repositoryLicenses(crate, dir) {
  const { git } = JSON.parse(fs.readFileSync(`${dir}/.cargo_vcs_info.json`, 'utf-8'))
  const repo = crate.repository?.match(/github\.com\/([^/]+\/[^/#]+?)(\.git)?(\/|$)/)?.[1]
  if (!repo) return []
  const api = `https://api.github.com/repos/${repo}/contents?ref=${git.sha1}`
  const entries = await (await get(api)).json()
  const files = entries.filter(
    (e) => e.type === 'file' && isLicenseFile(e.name) && !e.name.includes('CC-BY'),
  )
  return Promise.all(files.map((e) => getText(e.download_url)))
}

async function harperCrates() {
  const src = path.join(temp, 'harper')
  const repo = 'https://github.com/Automattic/harper'
  execFileSync('git', ['-c', 'advice.detachedHead=false', 'clone', '-q', '--depth', '1', '--branch', `v${version}`, repo, src])
  // The working folder stays outside the clone, because `rust-toolchain.toml`
  // of Harper makes `rustup` update the toolchain of the person.
  const cargo = (command, ...args) =>
    execFileSync('cargo', [command, '--manifest-path', `${src}/Cargo.toml`, ...args], {
      encoding: 'utf-8',
      maxBuffer: 1 << 28,
    })
  const metadata = JSON.parse(
    cargo('metadata', '--locked', '--format-version', '1', '--filter-platform', TARGET),
  )
  const crates = new Map(metadata.packages.map((p) => [`${p.name} v${p.version}`, p]))
  const tree = cargo(
    ...['tree', '--locked', '-p', 'harper-wasm', '--target', TARGET],
    ...['-e', 'normal,no-proc-macro', '--prefix', 'none', '--format', '{p}'],
  )
  const ids = new Set(tree.split('\n').flatMap((line) => line.match(/^\S+ v\S+/) ?? []))
  const packages = []
  for (const id of ids) {
    const crate = crates.get(id)
    const dir = path.dirname(crate.manifest_path)
    const local = crate.source === null
    if (!local && !crate.source.startsWith('registry+')) {
      throw new Error(`${id} does not come from crates.io`)
    }
    let texts = local ? [fs.readFileSync(`${src}/LICENSE`, 'utf-8')] : readLicenses(dir)
    if (!texts.length) texts = await repositoryLicenses(crate, dir)
    packages.push({
      name: crate.name,
      version: crate.version,
      license: local ? 'Apache-2.0' : crate.license,
      url: local
        ? `${repo}/tree/v${version}/${path.relative(src, dir)}`
        : `https://crates.io/crates/${crate.name}/${crate.version}`,
      texts,
    })
  }
  return packages
}

async function standardLibrary() {
  const wasm = fs.readFileSync(`${HARPER}/dist/harper_wasm_bg.wasm`, 'latin1')
  const commit = wasm.match(/\/rustc\/([0-9a-f]{40})\//)?.[1]
  if (!commit) throw new Error('The WebAssembly file does not name its Rust commit')
  const raw = `https://raw.githubusercontent.com/rust-lang/rust/${commit}`
  const lock = await getText(`${raw}/library/Cargo.lock`)
  const crates = STD_CRATES.map(async (name) => {
    const crateVersion = lock.match(new RegExp(`name = "${name}"\nversion = "(.+)"`))[1]
    const file = `${name}-${crateVersion}.crate`
    const dir = await unpack(`https://static.crates.io/crates/${name}/${file}`)
    const manifest = fs.readFileSync(`${dir}/Cargo.toml`, 'utf-8')
    return {
      name,
      version: crateVersion,
      license: manifest.match(/^license = "(.+)"/m)[1],
      url: `https://crates.io/crates/${name}/${crateVersion}`,
      texts: readLicenses(dir),
    }
  })
  const std = {
    name: 'Rust standard library',
    version: commit.slice(0, 9),
    license: 'MIT OR Apache-2.0',
    url: `https://github.com/rust-lang/rust/tree/${commit}/library`,
    texts: await Promise.all(STD_FILES.map((file) => getText(`${raw}/${file}`))),
  }
  return [std, ...(await Promise.all(crates))]
}

try {
  const [npm, crates, std] = await Promise.all([
    npmPackages(),
    harperCrates(),
    standardLibrary(),
  ])
  const unique = new Map([...npm, ...crates, ...std].map((p) => [`${p.name} ${p.version}`, p]))
  fs.mkdirSync('licenses', { recursive: true })
  fs.writeFileSync(
    'licenses/harper.txt',
    `Code in harper.js ${version}

harper.js and its WebAssembly file (harper.wasm.br) contain the npm packages
and the Rust crates in this list. The URL of each package gives its source
code. This includes the crates under the Mozilla Public License 2.0, which
Harper uses without changes.

The WebAssembly file also contains a dictionary, a thesaurus, and trained
language models. The Harper repository is under Apache-2.0 and gives no
separate notice for this data.

${renderNotices(unique.values())}`,
  )
  console.log(`licenses/harper.txt lists ${unique.size} packages`)
} finally {
  fs.rmSync(temp, { recursive: true, force: true })
}
