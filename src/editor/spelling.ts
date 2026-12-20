// The spelling check: the editor underlines a word that the English
// dictionary does not hold. It checks in the page with the `nspell` library
// and the `dictionary-en` word list, so no text leaves the machine, and it
// calls no model.
//
// It is display only. A diagnostic holds a message and no action: it never
// changes the draft, and the person fixes the word by typing.
//
// - The paragraph that holds the caret is not checked while the editor has
//   focus. The check reads it when the person leaves the paragraph.
// - Code (fences, indented blocks, inline code), URLs, HTML, and tokens that
//   look like names (`camelCase`, `snake_case`, paths, `a.b`, digits) are not
//   checked, nor are acronyms in capitals.
// - The words of the brief count as correct: the titles, the facts, and the
//   code of the topics.

import { ensureSyntaxTree } from '@codemirror/language'
import { linter, type Diagnostic } from '@codemirror/lint'
import type { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import nspell from 'nspell'

import aff from '../../node_modules/dictionary-en/index.aff'
import dic from '../../node_modules/dictionary-en/index.dic'
import { modelField } from './core'
import type { Brief } from '../../lib/types'

export type Checker = { correct: (word: string) => boolean; suggest: (word: string) => string[] }

// Builds the checker from the English word list.
export const makeChecker = (): Checker => nspell(aff, dic)

export type Span = { from: number; to: number }

// ---- what the check leaves out -------------------------------------------

const SKIPPED = new Set([
  'FencedCode',
  'CodeBlock',
  'InlineCode',
  'CodeInfo',
  'URL',
  'Autolink',
  'HTMLBlock',
  'HTMLTag',
  'CommentBlock',
  'Comment',
  'ProcessingInstruction',
  'ProcessingInstructionBlock',
  'Entity',
])

const skippedSpans = (state: EditorState): Span[] => {
  const spans: Span[] = []
  const tree = ensureSyntaxTree(state, state.doc.length, 200)
  tree?.iterate({
    enter: node => {
      if (!SKIPPED.has(node.name)) return undefined
      spans.push({ from: node.from, to: node.to })
      return false
    },
  })
  return spans
}

// Gives the paragraph around `pos`: the run of lines that are not blank.
// A blank line has an empty range.
export const paragraphAt = (state: EditorState, pos: number): Span => {
  const doc = state.doc
  const line = doc.lineAt(pos)
  if (line.text.trim() === '') return { from: pos, to: pos }
  let first = line.number
  let last = line.number
  while (first > 1 && doc.line(first - 1).text.trim() !== '') first--
  while (last < doc.lines && doc.line(last + 1).text.trim() !== '') last++
  return { from: doc.line(first).from, to: doc.line(last).to }
}

// ---- the words -----------------------------------------------------------

const WORD = /\p{L}[\p{L}\p{M}'’]*/gu

// A token that is a name, a path, or a number more than a word.
const isNameLike = (core: string): boolean =>
  /[\p{N}_/\\@#$%=<>]/u.test(core) ||
  /\p{L}[.:]\p{L}/u.test(core) ||
  /\p{Ll}\p{Lu}/u.test(core)

const isAcronym = (word: string): boolean => word.length > 1 && word === word.toUpperCase() && word !== word.toLowerCase()

// Gives the words of the brief that count as correct, in lower case.
export const briefWords = (brief: Brief): Set<string> => {
  const known = new Set<string>()
  const add = (text: string | undefined): void => {
    for (const match of (text ?? '').matchAll(/\p{L}[\p{L}\p{N}'’]*/gu)) known.add(match[0].toLowerCase())
  }
  for (const topic of brief.topics) {
    add(topic.title)
    add(topic.source)
    add(topic.heading)
    add(topic.code?.text)
    add(topic.mermaid)
    for (const fact of topic.facts) add(fact)
  }
  for (const heading of brief.template?.headings ?? []) add(heading)
  return known
}

export type Misspelling = Span & { word: string }

// Finds the misspelled words of the text in the state. `skip` is a range to
// leave out, such as the paragraph of the caret.
export const findMisspellings = (
  state: EditorState,
  checker: Pick<Checker, 'correct'>,
  options: { skip?: Span; known?: ReadonlySet<string> } = {},
): Misspelling[] => {
  const text = state.doc.toString()
  const blank = text.split('')
  for (const span of skippedSpans(state)) for (let at = span.from; at < span.to; at++) if (blank[at] !== '\n') blank[at] = ' '
  const clean = blank.join('')
  const found: Misspelling[] = []
  for (const token of clean.matchAll(/\S+/g)) {
    const start = token.index ?? 0
    if (isNameLike(token[0])) continue
    for (const match of token[0].matchAll(WORD)) {
      const from = start + (match.index ?? 0)
      const to = from + match[0].length
      const skip = options.skip
      if (skip !== undefined && from <= skip.to && to >= skip.from) continue
      const word = match[0].replaceAll('’', "'").replace(/^'+|'+$/g, '')
      if (word.length < 2 || isAcronym(word)) continue
      if (options.known?.has(word.toLowerCase())) continue
      if (checker.correct(word)) continue
      found.push({ from, to, word })
    }
  }
  return found
}

// ---- the diagnostics -----------------------------------------------------

const MAX_SUGGESTIONS = 3

// Gives one diagnostic for each misspelled word. A diagnostic has no
// `actions`, so the editor offers no way to apply a fix.
export const diagnosticsFor = (
  state: EditorState,
  checker: Checker,
  options: { skip?: Span; known?: ReadonlySet<string> } = {},
): Diagnostic[] =>
  findMisspellings(state, checker, options).map(one => ({
    from: one.from,
    to: one.to,
    severity: 'warning',
    source: 'spelling',
    markClass: 'cm-spell',
    message: `"${one.word}" may be misspelled.`,
    renderMessage: () => {
      const box = document.createElement('div')
      box.textContent = `"${one.word}" may be misspelled.`
      const options = checker.suggest(one.word).slice(0, MAX_SUGGESTIONS)
      if (options.length > 0) {
        const hint = document.createElement('div')
        hint.className = 'cm-spell-hint'
        hint.textContent = `Maybe: ${options.join(', ')}`
        box.append(hint)
      }
      return box
    },
  }))

// ---- the extension -------------------------------------------------------

let checker: Promise<Checker> | undefined

// Builds the checker on the first check, after the page has drawn.
const checkerOf = (): Promise<Checker> => {
  checker ??= new Promise(resolve => setTimeout(() => resolve(makeChecker()), 0))
  return checker
}

const knownCache = new WeakMap<Brief, Set<string>>()
const knownOf = (brief: Brief): Set<string> => {
  let known = knownCache.get(brief)
  if (known === undefined) {
    known = briefWords(brief)
    knownCache.set(brief, known)
  }
  return known
}

export const spelling = linter(
  async (view: EditorView): Promise<Diagnostic[]> => {
    const ready = await checkerOf()
    const state = view.state
    const skip = view.hasFocus ? paragraphAt(state, state.selection.main.head) : undefined
    return diagnosticsFor(state, ready, { ...(skip === undefined ? {} : { skip }), known: knownOf(state.field(modelField).brief) })
  },
  {
    delay: 500,
    needsRefresh: update => {
      if (update.docChanged || update.focusChanged) return true
      if (update.startState.field(modelField) !== update.state.field(modelField)) return true
      if (!update.selectionSet) return false
      const before = paragraphAt(update.startState, update.startState.selection.main.head)
      const after = paragraphAt(update.state, update.state.selection.main.head)
      return before.from !== after.from || before.to !== after.to
    },
  },
)
