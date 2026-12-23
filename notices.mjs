// Shared code for the third-party notices. `build.mjs` uses it for the npm
// packages, and `harper-notices.mjs` uses it for the Harper WebAssembly file.
import fs from 'node:fs'
import path from 'node:path'

const LICENSE_FILE = /^(un)?licen[cs]e|^copying|^copyright|^(third[-_]party[-_])?notices?(\.|$)/i
const SKIP_FOLDER = /^(node_modules|target|tests?|examples?|benches|\.git)$/
// No license text has this line, so it always starts or ends a header.
const RULE = '#'.repeat(78)

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

/** Returns true for the name of a file that holds a license or a notice. */
export function isLicenseFile(name) {
  return LICENSE_FILE.test(name) && !/\.(rs|js|ts|json|html)$/i.test(name)
}

/** Returns the text of each license and notice file in `dir` and its folders. */
export function readLicenses(dir) {
  const texts = []
  const walk = (folder) => {
    const entries = fs.readdirSync(folder, { withFileTypes: true })
    for (const entry of entries.sort((a, b) => compare(a.name, b.name))) {
      const file = path.join(folder, entry.name)
      if (entry.isDirectory()) {
        if (!SKIP_FOLDER.test(entry.name)) walk(file)
      } else if (isLicenseFile(entry.name)) {
        texts.push(fs.readFileSync(file, 'utf-8'))
      }
    }
  }
  walk(dir)
  return texts
}

/**
 * Returns a list of the packages, then each license text one time with the
 * packages that it applies to. Texts that differ only in white space count
 * as one text. Throws if a package has no license text.
 *
 * Each package is `{ name, version, license, url, texts }`.
 */
export function renderNotices(packages) {
  const sorted = [...packages].sort(
    (a, b) => compare(a.name, b.name) || compare(a.version, b.version),
  )
  const missing = sorted.filter((p) => !p.texts.some((text) => text.trim()))
  if (missing.length) {
    const names = missing.map((p) => `${p.name}@${p.version}`).join(', ')
    throw new Error(`These packages have no license text: ${names}`)
  }
  const blocks = new Map()
  for (const p of sorted) {
    for (const text of p.texts) {
      const key = text.replace(/\s+/g, ' ').trim()
      if (!key) continue
      if (!blocks.has(key)) blocks.set(key, { text: clean(text), names: new Set() })
      blocks.get(key).names.add(`${p.name} ${p.version}`)
    }
  }
  const list = sorted.map((p) => `${p.name} ${p.version}\n  ${p.license}\n  ${p.url}`)
  const texts = [...blocks.values()].map(
    ({ text, names }) => `${RULE}\n${[...names].join('\n')}\n${RULE}\n\n${text}`,
  )
  return `${list.join('\n')}\n\n${texts.join('\n\n')}\n`
}

function clean(text) {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f]+$/gm, '')
    .replace(/^\n+|\n+$/g, '')
}
