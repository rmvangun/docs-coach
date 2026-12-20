// The grammar check: the editor underlines a phrase that Harper marks, such
// as a wrong article, a repeated word, or a verb that does not agree. Harper
// is an open source grammar checker (`harper.js`, Apache-2.0) that runs in
// the page as WebAssembly. No text leaves the machine and no model is called.
//
// It is display only, like the spelling check. A diagnostic holds a message
// and no action: it never changes the draft.
//
// - The editor server sends the WebAssembly file on the first check, after
//   the page has drawn. If the file does not load, the check stays off.
// - A problem that touches the caret is not shown while the editor has
//   focus, so the underline does not flicker under the phrase that the
//   person is typing. Other problems stay on the screen.
// - The spelling check owns misspellings, so spelling lints are dropped here.
//   Code, URLs, and HTML are left out, as in the spelling check.

import { linter, type Diagnostic } from '@codemirror/lint'
import type { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'

import { modelField } from './core'
import { caretSpan, skippedSpans, type Span } from './spelling'

// The part of a Harper lint that the check reads.
export type HarperLint = {
  lint_kind(): string
  message(): string
  span(): { start: number; end: number }
  suggestions(): { kind(): number; get_replacement_text(): string }[]
  free?(): void
}
export type Harper = { lint(text: string, options?: { language?: 'markdown' | 'plaintext' }): Promise<HarperLint[]> }

export type Finding = Span & { kind: string; message: string; suggestions: string[] }

export const MAX_MESSAGE = 160
const MAX_SUGGESTIONS = 3
// The suggestion kinds of Harper: replace, remove, insert after.
const REMOVE = 1

const suggestionText = (one: { kind(): number; get_replacement_text(): string }): string =>
  one.kind() === REMOVE ? 'delete it' : one.get_replacement_text()

// Finds the grammar problems of the text in the state. `skip` is a range to
// leave out, such as the caret.
export const findGrammar = async (state: EditorState, harper: Harper, options: { skip?: Span } = {}): Promise<Finding[]> => {
  const text = state.doc.toString()
  const lints = await harper.lint(text, { language: 'markdown' })
  const left = skippedSpans(state)
  const found: Finding[] = []
  for (const lint of lints) {
    const kind = lint.lint_kind()
    const span = lint.span()
    // Harper gives offsets in UTF-16 units, as the editor does.
    const { start: from, end: to } = span
    const message = lint.message().slice(0, MAX_MESSAGE)
    const suggestions = lint
      .suggestions()
      .map(suggestionText)
      .slice(0, MAX_SUGGESTIONS)
    lint.free?.()
    if (kind === 'Spelling' || to <= from) continue
    const skip = options.skip
    if (skip !== undefined && from <= skip.to && to >= skip.from) continue
    if (left.some(one => from >= one.from && to <= one.to)) continue
    found.push({ from, to, kind, message, suggestions })
  }
  return found
}

// Gives one diagnostic for each problem. A diagnostic has no `actions`, so
// the editor offers no way to apply a fix.
export const grammarDiagnostics = (found: Finding[]): Diagnostic[] =>
  found.map(one => ({
    from: one.from,
    to: one.to,
    severity: 'info',
    source: 'grammar',
    markClass: 'cm-grammar',
    message: one.message,
    renderMessage: () => {
      const box = document.createElement('div')
      box.textContent = one.message
      if (one.suggestions.length > 0) {
        const hint = document.createElement('div')
        hint.className = 'cm-spell-hint'
        hint.textContent = `Maybe: ${one.suggestions.join(', ')}`
        box.append(hint)
      }
      return box
    },
  }))

// ---- the extension -------------------------------------------------------

let harper: Promise<Harper | undefined> | undefined

// Loads Harper on the first check, after the page has drawn. The editor
// server sends the WebAssembly file at `/harper.wasm`.
const harperOf = (): Promise<Harper | undefined> => {
  harper ??= new Promise<void>(resolve => setTimeout(resolve, 0))
    .then(async () => {
      const { LocalLinter, createBinaryModuleFromUrl } = await import('harper.js')
      const token = new URLSearchParams(location.search).get('t') ?? ''
      const binary = createBinaryModuleFromUrl(`/harper.wasm?t=${encodeURIComponent(token)}`, 'full')
      const local = new LocalLinter({ binary })
      await local.setup()
      return local as Harper
    })
    .catch(() => undefined)
  return harper
}

export const grammar = linter(
  async (view: EditorView): Promise<Diagnostic[]> => {
    const ready = await harperOf()
    if (ready === undefined) return []
    const state = view.state
    const skip = view.hasFocus ? caretSpan(state) : undefined
    return grammarDiagnostics(await findGrammar(state, ready, skip === undefined ? {} : { skip }))
  },
  {
    delay: 700,
    needsRefresh: update => update.docChanged || update.focusChanged || update.selectionSet || update.startState.field(modelField) !== update.state.field(modelField),
  },
)
