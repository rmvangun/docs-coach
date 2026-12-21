import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { describe, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import zlib from 'node:zlib'

import { EditorState } from '@codemirror/state'
import { LocalLinter, createBinaryModuleFromUrl } from 'harper.js'

import { findGrammar, grammarDiagnostics, MAX_MESSAGE, type Harper, type HarperLint } from '../src/editor/grammar'
import { markdownLanguage } from '../src/editor/languages'

const make = (doc: string): EditorState => EditorState.create({ doc, extensions: [markdownLanguage()] })

// Harper runs here from the same WebAssembly file that the page loads.
const wasmPath = path.resolve('node_modules/harper.js/dist/harper_wasm_bg.wasm')
const harper = new LocalLinter({ binary: createBinaryModuleFromUrl(pathToFileURL(wasmPath).href, 'full') }) as unknown as Harper

const fake = (kind: string, start: number, end: number, message = 'A message.'): HarperLint => ({
  lint_kind: () => kind,
  message: () => message,
  span: () => ({ start, end }),
  suggestions: () => [],
})

describe('the compressed Harper file', () => {
  test('holds the file of the harper.js package', () => {
    const packed = fs.readFileSync('server/harper.wasm.br')
    const sum = (data: Buffer): string => crypto.createHash('sha256').update(data).digest('hex')
    assert.equal(sum(zlib.brotliDecompressSync(packed)), sum(fs.readFileSync(wasmPath)))
  })
})

describe('the grammar check finds problems', () => {
  test('flags a wrong article, a repeated word, and a verb that does not agree', async () => {
    const doc = 'This is an test of the the editor. They was happy.'
    const found = await findGrammar(make(doc), harper)
    assert.deepEqual(
      found.map(one => doc.slice(one.from, one.to)),
      ['an', 'the the', 'was'],
    )
  })

  test('gives the text that replaces the flagged phrase for each kind of suggestion', async () => {
    const doc = 'This is an test of the the editor.'
    const found = await findGrammar(make(doc), harper)
    const apply = (one: (typeof found)[number], index: number): string =>
      doc.slice(0, one.from) + (one.fixes[index]?.insert ?? '') + doc.slice(one.to)
    assert.equal(apply(found[0]!, 0), 'This is a test of the the editor.')
    const repeated = found.find(one => doc.slice(one.from, one.to) === 'the the')!
    assert.ok(repeated.fixes.some(fix => doc.slice(0, repeated.from) + fix.insert + doc.slice(repeated.to) === 'This is an test of the editor.'))
  })

  test('gives each problem a message of 160 characters or fewer and suggestions as words', async () => {
    const [one] = await findGrammar(make('This is an test.'), harper)
    assert.ok(one !== undefined)
    assert.ok(one.message.length > 0 && one.message.length <= MAX_MESSAGE)
    assert.deepEqual(one.suggestions, ['a'])
  })

  test('leaves out spelling, which the spelling check owns', async () => {
    const found = await findGrammar(make('Thisis cool and kubectl too.'), harper)
    assert.deepEqual(found.filter(one => one.kind === 'Spelling'), [])
  })

  test('gives offsets in UTF-16 units after a character outside the basic plane', async () => {
    const doc = 'Fine 😀 and a apple.'
    const [one] = await findGrammar(make(doc), harper)
    assert.equal(doc.slice(one?.from, one?.to), 'a')
  })

  test('leaves out code', async () => {
    const doc = 'Run `an test` now.\n\n```text\nan test of the the code\n```\n'
    assert.deepEqual(await findGrammar(make(doc), harper), [])
  })

  test('leaves out the problem at the caret and keeps the others', async () => {
    const doc = 'This is an test of the the editor.'
    const found = await findGrammar(make(doc), harper, { skip: { from: 10, to: 10 } })
    assert.deepEqual(
      found.map(one => doc.slice(one.from, one.to)),
      ['the the'],
    )
  })
})

describe('the grammar diagnostics', () => {
  test('cut a long message and drop spelling and empty ranges', async () => {
    const harperFake: Harper = {
      lint: async () => [fake('Grammar', 0, 4, 'x'.repeat(400)), fake('Spelling', 5, 9), fake('Grammar', 3, 3)],
    }
    const found = await findGrammar(make('Some text here.'), harperFake)
    assert.equal(found.length, 1)
    assert.equal(found[0]?.message.length, MAX_MESSAGE)
  })

  test('hold a message and one button for each suggestion, and the doc stays as it was', async () => {
    const doc = 'This is an test.'
    const state = make(doc)
    const diagnostics = grammarDiagnostics(await findGrammar(state, harper))
    assert.equal(diagnostics.length, 1)
    for (const one of diagnostics) {
      assert.equal(one.actions?.length, one.fixes.length)
      assert.equal(one.source, 'grammar')
      assert.ok(one.message.length <= MAX_MESSAGE)
    }
    assert.equal(state.doc.toString(), doc)
  })
})
