import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { history, undoDepth } from '@codemirror/commands'
import { EditorState, type Extension } from '@codemirror/state'

import { editRules } from '../src/editor/core'
import { renderDiagram, shortError, clearDiagramCache, type MermaidApi, type Palette } from '../src/editor/diagram'
import { codeColors, languageFor, markdownLanguage } from '../src/editor/languages'
import { describePreview, diagramsOf, ghostParts, preview, revealSpec, setTheme } from '../src/editor/preview'

const extensions: Extension[] = [markdownLanguage(), preview, editRules(() => {}), history()]
const make = (doc: string, at = 0): EditorState => EditorState.create({ doc, selection: { anchor: at }, extensions })
const kinds = (state: EditorState, kind: string) => describePreview(state).filter(one => one.kind === kind)
const palette: Palette = { bg: '#fff', surface: '#eee', text: '#111', muted: '#666', line: '#ccc', accent: '#06c', font: 'sans-serif' }
const mermaidDoc = '# Title\n\n```mermaid\ngraph TD\n  A --> B\n```\n\nAfter.\n'

describe('the preview never changes the draft', () => {
  const doc = '## Heading\n\nSome **bold** and `code` and [a link](https://example.com).\n\n- one\n- [x] done\n\n```ts\nconst a = 1\n```\n\n' + mermaidDoc
  test('building decorations leaves the text as it is', () => {
    const state = make(doc)
    assert.equal(state.doc.toString(), doc)
    assert.ok(describePreview(state).length > 0)
  })

  test('moving the caret and changing the theme are not edits', () => {
    let state = make(doc)
    for (const at of [0, 20, 40, doc.length]) {
      const tr = state.update({ selection: { anchor: at } })
      assert.equal(tr.docChanged, false)
      state = tr.state
    }
    const themed = state.update({ effects: setTheme.of('dark') })
    assert.equal(themed.docChanged, false)
    assert.equal(themed.state.doc.toString(), doc)
    assert.equal(undoDepth(themed.state), 0)
  })

  test('a click on a diagram only moves the caret', () => {
    const spec = revealSpec(10)
    assert.equal(spec.changes, undefined)
    const tr = make(doc).update(spec)
    assert.equal(tr.docChanged, false)
    assert.equal(undoDepth(tr.state), 0)
  })

  test('the edit filter takes a paste', () => {
    const state = make('abc')
    const tr = state.update({ changes: { from: 0, insert: 'pasted text' }, userEvent: 'input.paste' })
    assert.equal(tr.state.doc.toString(), 'pasted textabc')
  })
})

describe('marks show on the caret line only', () => {
  const doc = '## Heading\n\nSome **bold** text.\n'
  const heading = (state: EditorState) => describePreview(state).filter(one => one.text.startsWith('##'))

  test('a heading mark is hidden while the caret is elsewhere', () => {
    const marks = heading(make(doc, doc.indexOf('Some')))
    assert.deepEqual(marks.map(one => one.kind), ['hidden'])
  })

  test('a heading mark is shown while the caret is on its line', () => {
    const marks = heading(make(doc, 3))
    assert.deepEqual(marks.map(one => one.kind), ['shown'])
  })

  test('bold marks follow the caret line', () => {
    const away = describePreview(make(doc, 0)).filter(one => one.text === '**')
    assert.deepEqual(away.map(one => one.kind), ['hidden', 'hidden'])
    const on = describePreview(make(doc, doc.indexOf('bold'))).filter(one => one.text === '**')
    assert.deepEqual(on.map(one => one.kind), ['shown', 'shown'])
  })

  test('a link hides its brackets and URL away from the caret', () => {
    const text = 'Go to [the site](https://example.com) now.\n\nOther line.\n'
    const away = describePreview(make(text, text.indexOf('Other')))
    const hidden = away.filter(one => one.kind === 'hidden').map(one => one.text)
    assert.deepEqual(hidden, ['[', '](https://example.com)'])
    const on = describePreview(make(text, 3))
    assert.equal(on.filter(one => one.kind === 'hidden').length, 0)
    assert.equal(on.filter(one => one.kind === 'shown').length, 2)
  })

  test('inline code marks follow the caret line', () => {
    const text = 'Run `npm ci` now.\n\nOther line.\n'
    const away = describePreview(make(text, text.indexOf('Other'))).filter(one => one.text === '`')
    assert.deepEqual(away.map(one => one.kind), ['hidden', 'hidden'])
    const on = describePreview(make(text, 6)).filter(one => one.text === '`')
    assert.deepEqual(on.map(one => one.kind), ['shown', 'shown'])
  })

  test('a selection over two lines shows the marks of both', () => {
    const text = '**a**\n**b**\n**c**\n'
    const state = EditorState.create({ doc: text, selection: { anchor: 1, head: 8 }, extensions })
    const marks = describePreview(state).filter(one => one.text === '**')
    assert.deepEqual(marks.map(one => one.kind), ['shown', 'shown', 'shown', 'shown', 'hidden', 'hidden'])
  })
})

describe('a mermaid block', () => {
  test('is a diagram widget while the caret is outside it', () => {
    const found = kinds(make(mermaidDoc, 0), 'diagram')
    assert.equal(found.length, 1)
    assert.ok(found[0]!.text.startsWith('```mermaid'))
  })

  test('turns back into source when the caret enters', () => {
    const state = make(mermaidDoc, mermaidDoc.indexOf('A -->'))
    assert.equal(kinds(state, 'diagram').length, 0)
    assert.equal(state.doc.toString(), mermaidDoc)
  })

  test('stays source when the fence is not closed', () => {
    const state = make('```mermaid\ngraph TD\n  A --> B\n')
    assert.equal(diagramsOf(state).length, 0)
    assert.equal(kinds(state, 'diagram').length, 0)
  })

  test('is not a diagram when the language is not mermaid', () => {
    assert.equal(diagramsOf(make('```ts\nconst a = 1\n```\n')).length, 0)
  })

  test('falls back to an error with the source when the syntax is bad', async () => {
    clearDiagramCache()
    const api: MermaidApi = {
      initialize: () => undefined,
      parse: async () => {
        throw new Error('Parse error on line 2:\n  A -->\nExpecting a node')
      },
      render: async () => {
        throw new Error('render must not run after a parse error')
      },
    }
    const outcome = await renderDiagram('graph TD\n  A -->', 'light', palette, async () => api)
    assert.equal(outcome.isOk, false)
    if (!outcome.isOk) assert.equal(outcome.error, 'Parse error on line 2:')
  })

  test('falls back when the library cannot load', async () => {
    const outcome = await renderDiagram('graph TD\n  A --> B', 'dark', palette, async () => {
      throw new Error('Failed to fetch')
    })
    assert.deepEqual(outcome, { isOk: false, error: 'Failed to fetch' })
  })

  test('reports an empty diagram as an error', async () => {
    const outcome = await renderDiagram('  \n', 'light', palette, async () => {
      throw new Error('must not load')
    })
    assert.equal(outcome.isOk, false)
  })

  test('renders with strict security and the page palette', async () => {
    let config: Record<string, unknown> = {}
    const api: MermaidApi = {
      initialize: next => {
        config = next
      },
      parse: async () => true,
      render: async id => ({ svg: `<svg id="${id}"></svg>` }),
    }
    const outcome = await renderDiagram('graph TD\n  A --> B', 'dark', palette, async () => api)
    assert.equal(outcome.isOk, true)
    assert.equal(config.securityLevel, 'strict')
    assert.equal(config.startOnLoad, false)
  })

  test('shortens an error to one line', () => {
    assert.equal(shortError(new Error('\n\nfirst   line\nsecond')), 'first line')
    assert.equal(shortError(new Error('x'.repeat(300))).length <= 120, true)
    assert.equal(shortError(new Error('')), 'The diagram has an error.')
  })
})

describe('the ghost block and the code colors', () => {
  test('splits a scaffold into heading, code and diagram parts', () => {
    const parts = ghostParts('## Install\n\n```bash\nnpm ci\n```\n\n```mermaid\ngraph TD\n  A --> B\n```\n')
    assert.deepEqual(parts.map(one => one.kind), ['heading', 'code', 'mermaid'])
  })

  test('finds a language for common info strings only', () => {
    assert.ok(languageFor('ts'))
    assert.ok(languageFor('bash'))
    assert.ok(languageFor('yaml title="x"'))
    assert.equal(languageFor('nonsense'), undefined)
    assert.ok(codeColors)
  })
})
