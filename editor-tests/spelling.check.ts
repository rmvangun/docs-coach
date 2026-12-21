import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { EditorState } from '@codemirror/state'

import aff from '../node_modules/dictionary-en/index.aff'
import dic from '../node_modules/dictionary-en/index.dic'
import { markdownLanguage } from '../src/editor/languages'
import { addWordOrReport, briefWords, diagnosticsFor, knownOf, findMisspellings, caretSpan, lazyChecker, makeChecker } from '../src/editor/spelling'
import { failureText } from '../lib/answers'
import type { Brief } from '../lib/types'

const checker = makeChecker(aff, dic)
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

describe('the word at the caret', () => {
  const doc = 'First has a wrnog word.\n\nSecond has a bda one.\n'

  test('the check leaves out the word that touches the caret and keeps the others', () => {
    const state = make(doc)
    const end = doc.indexOf('wrnog') + 5
    assert.deepEqual(words(doc, { skip: caretSpan(state) }), ['wrnog', 'bda'])
    assert.deepEqual(words(doc, { skip: { from: end, to: end } }), ['bda'])
    assert.deepEqual(words(doc, { skip: { from: end - 2, to: end - 2 } }), ['bda'])
  })

  test('a caret in another line leaves every word underlined', () => {
    const at = doc.indexOf('Second')
    assert.deepEqual(words(doc, { skip: { from: at, to: at } }), ['wrnog', 'bda'])
  })
})

describe('the diagnostics never change the draft', () => {
  const doc = 'Thisis cool\n'
  const state = make(doc)
  const diagnostics = diagnosticsFor(state, checker)

  test('there is one for the misspelling, with one button for each suggestion', () => {
    assert.equal(diagnostics.length, 1)
    const fixes = diagnostics[0]?.fixes ?? []
    assert.ok(fixes.length > 0 && fixes.length <= 3)
    assert.deepEqual(diagnostics[0]?.actions?.map(one => one.name), fixes.map(one => one.label))
    assert.ok(fixes.every(one => one.insert === one.label))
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

describe('the checker load', () => {
  test('loads once, and loads again after a failure', async () => {
    let calls = 0
    const next = lazyChecker(async () => {
      calls += 1
      if (calls === 1) throw new Error('The server did not answer.')
      return checker
    })
    assert.equal(await next(), undefined)
    assert.equal(await next(), checker)
    assert.equal(await next(), checker)
    assert.equal(calls, 2)
  })
})

describe('the word list', () => {
  const brief: Brief = { topics: [], links: [{ text: 'Proxmox', url: 'https://example.com/proxmox' }] }

  test('a word of the list counts as correct, in any case', () => {
    const known = knownOf({ topics: [] }, ['Jellyfin', 'frig-ate'])
    assert.deepEqual(words('Jellyfin and jellyfin, frig and ate. Zzyzx wrong.', { known }), ['Zzyzx'])
  })

  test('the text of a known link counts as correct', () => {
    assert.deepEqual(words('Proxmox runs it. Qwzxv does not.', { known: knownOf(brief) }), ['Qwzxv'])
  })

  test('without the list the name is flagged', () => {
    assert.deepEqual(words('Proxmox runs it.'), ['Proxmox'])
  })

  test('the tooltip gets an "Add to word list" action after the fixes', async () => {
    const added: string[] = []
    const [diagnostic] = diagnosticsFor(make('Thisis cool'), checker, { addWord: async word => (added.push(word), [word]) })
    const names = diagnostic?.actions?.map(one => one.name) ?? []
    assert.equal(names.at(-1), 'Add to word list')
    assert.equal(diagnostic?.fixes.length, names.length - 1)
  })

  test('no action shows when the page gives no handler', () => {
    const [diagnostic] = diagnosticsFor(make('Thisis cool'), checker)
    assert.ok(!(diagnostic?.actions ?? []).some(one => one.name === 'Add to word list'))
  })
})

describe('the "Add to word list" action', () => {
  test('gives the new list when the add works', async () => {
    const reported: string[] = []
    const result = await addWordOrReport('Proxmox', async word => [word], text => reported.push(text))
    assert.deepEqual(result, ['Proxmox'])
    assert.deepEqual(reported, [])
  })

  test('shows the reason of a failure and keeps the text of the server', async () => {
    const reported: string[] = []
    const result = await addWordOrReport(
      'Proxmox',
      async () => {
        throw new Error('The word list is full (5000 words).')
      },
      text => reported.push(text),
    )
    assert.equal(result, undefined)
    assert.deepEqual(reported, ['"Proxmox" was not added to the word list. The word list is full (5000 words).'])
  })

  test('shows the advice of an old plugin in the session', async () => {
    const reported: string[] = []
    await addWordOrReport(
      'Proxmox',
      async () => {
        throw new Error(failureText('The request kind is not known.'))
      },
      text => reported.push(text),
    )
    assert.match(reported[0] ?? '', /\/reload-plugins/)
  })

  test('the mark of the word goes at once, in plain text and in a link', () => {
    const doc = 'Proxmox runs it. See [Proxmox](https://www.proxmox.com) and proxmox again.'
    assert.deepEqual(words(doc), ['Proxmox', 'Proxmox', 'proxmox'])
    assert.deepEqual(words(doc, { known: knownOf({ topics: [] }, ['Proxmox']) }), [])
  })
})
