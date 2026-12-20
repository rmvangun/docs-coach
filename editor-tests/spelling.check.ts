import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { EditorState } from '@codemirror/state'

import { markdownLanguage } from '../src/editor/languages'
import { briefWords, diagnosticsFor, findMisspellings, makeChecker, paragraphAt } from '../src/editor/spelling'
import type { Brief } from '../lib/types'

const checker = makeChecker()
const make = (doc: string): EditorState => EditorState.create({ doc, extensions: [markdownLanguage()] })
const words = (doc: string, options?: Parameters<typeof findMisspellings>[2]): string[] =>
  findMisspellings(make(doc), checker, options).map(one => one.word)

describe('the spelling check finds words', () => {
  test('flags the misspelling of the bug report', () => {
    const found = findMisspellings(make('Thisis cool'), checker)
    assert.deepEqual(found, [{ from: 0, to: 6, word: 'Thisis' }])
  })

  test('accepts correct English, contractions, and possessives', () => {
    assert.deepEqual(words("It's the writer's draft, and we don't change it."), [])
  })

  test('reads curly apostrophes as straight ones', () => {
    assert.deepEqual(words('We don’t change it.'), [])
  })

  test('gives the offset of each word in a later line', () => {
    const doc = 'Fine line.\n\nA wrnog word.'
    const [found] = findMisspellings(make(doc), checker)
    assert.equal(doc.slice(found?.from, found?.to), 'wrnog')
  })
})

describe('the spelling check leaves out what is not prose', () => {
  test('fenced code, inline code, and URLs', () => {
    const doc = 'Run `kubectl` now, see https://example.com/xyzzy and [docs](https://example.com/qwzx).\n\n```bash\nfrobnicate --zzz\n```\n'
    assert.deepEqual(words(doc), [])
  })

  test('mermaid fences', () => {
    assert.deepEqual(words('```mermaid\ngraph TD\n  Zxq --> Wvb\n```\n'), [])
  })

  test('names, paths, numbers, and acronyms', () => {
    assert.deepEqual(words('Use fooBar, snake_case, src/editor, README.md, v0.9, and the CLI or API.'), [])
  })

  test('the text of a link is checked', () => {
    assert.deepEqual(words('Read [the dcos](https://example.com) now.'), ['dcos'])
  })

  test('a word of the brief counts as correct', () => {
    const brief: Brief = {
      topics: [{ id: 'a', title: 'Install Windsor', source: 'README.md', level: 'required', facts: ['kubectl applies the blueprint'] }],
    }
    const known = briefWords(brief)
    assert.deepEqual(words('Windsor and kubectl work. Thisis wrong.', { known }), ['Thisis'])
  })
})

describe('the paragraph of the caret', () => {
  const doc = 'First paragraph has a wrnog word.\nIt goes on.\n\nSecond has a bda one.\n'

  test('paragraphAt gives the run of lines around the position', () => {
    const state = make(doc)
    assert.deepEqual(paragraphAt(state, 5), { from: 0, to: 'First paragraph has a wrnog word.\nIt goes on.'.length })
  })

  test('a blank line is an empty paragraph', () => {
    const state = make(doc)
    const at = doc.indexOf('\n\n') + 1
    assert.deepEqual(paragraphAt(state, at), { from: at, to: at })
  })

  test('the check skips the paragraph of the caret and reads the others', () => {
    const state = make(doc)
    assert.deepEqual(words(doc, { skip: paragraphAt(state, 5) }), ['bda'])
    assert.deepEqual(words(doc, { skip: paragraphAt(state, doc.indexOf('Second')) }), ['wrnog'])
  })
})

describe('the diagnostics never change the draft', () => {
  const doc = 'Thisis cool\n'
  const state = make(doc)
  const diagnostics = diagnosticsFor(state, checker)

  test('there is one for the misspelling, with no action', () => {
    assert.equal(diagnostics.length, 1)
    assert.equal(diagnostics[0]?.actions, undefined)
    assert.equal(diagnostics[0]?.source, 'spelling')
    assert.ok((diagnostics[0]?.message.length ?? 999) <= 160)
  })

  test('building them leaves the text as it is', () => {
    assert.equal(state.doc.toString(), doc)
  })

  test('the checker offers suggestions as words only', () => {
    assert.ok(checker.suggest('wrnog').every(word => typeof word === 'string'))
  })
})
