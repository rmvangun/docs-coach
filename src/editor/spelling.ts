// The spelling check: the editor underlines a word that the English
// dictionary does not hold. It checks in the page with the `nspell` library
// and the `dictionary-en` word list, so no text leaves the machine, and it
// calls no model.
//
// A diagnostic changes the draft only on a click of a suggestion in its
// tooltip, or on the accept key while the tooltip is open. The suggestion
// comes from the local checker and replaces the flagged word only.
//
// - A word that touches the caret is not checked while the editor has
//   focus, so the underline does not flicker under the word that the person
//   is typing. Other words stay underlined.
// - Code (fences, indented blocks, inline code), URLs, HTML, and tokens that
//   look like names (`camelCase`, `snake_case`, paths, `a.b`, digits) are not
//   checked, nor are acronyms in capitals.
// - The words of the brief count as correct: the titles, the facts, the
//   code of the topics, and the text of its links. So do the words of the
//   word list of the repository (`.docs-coach/words.txt`).
// - The tooltip has an "Add to word list" button. A click adds the word to
//   that file through the editor server and clears the mark at once. The
//   button never changes the draft.

import { ensureSyntaxTree } from '@codemirror/language'
import { forceLinting, linter, type Action } from '@codemirror/lint'
import type { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import nspell from 'nspell'

import { importAsset } from './chunks'
import { fixActions, modelField, setModel, type Fix, type FixDiagnostic } from './core'
import type { Brief } from '../../lib/types'

export type Checker = { correct: (word: string) => boolean; suggest: (word: string) => string[] }

// Builds the checker from the text of a Hunspell word list.
export const makeChecker = (aff: string, dic: string): Checker => nspell(aff, dic)

// Loads the English word list from the server and builds the checker.
const loadChecker = async (): Promise<Checker> => {
  const { aff, dic } = (await importAsset('dictionary.js')) as { aff: string; dic: string }
  return makeChecker(aff, dic)
}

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

export const skippedSpans = (state: EditorState): Span[] => {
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

// The range of the caret, to leave out the word that touches it.
export const caretSpan = (state: EditorState): Span => {
  const head = state.selection.main.head
  return { from: head, to: head }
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
  for (const link of brief.links ?? []) add(link.text)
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

// Adds a word to the word list and gives the new list. The page sets it.
export type AddWord = (word: string) => Promise<string[]>

let addWordHandler: AddWord | undefined
let failureHandler: ((text: string) => void) | undefined

// `report` shows a failure of the action to the person.
export const setAddWord = (handler: AddWord | undefined, report?: (text: string) => void): void => {
  addWordHandler = handler
  failureHandler = report
}

// Adds the word and gives the new list, or undefined after it shows the
// reason of the failure.
export const addWordOrReport = async (word: string, add: AddWord, report: ((text: string) => void) | undefined): Promise<string[] | undefined> => {
  try {
    return await add(word)
  } catch (error) {
    const reason = error instanceof Error && error.message !== '' ? error.message : 'The check failed.'
    report?.(`"${word}" was not added to the word list. ${reason}`)
    return undefined
  }
}

const addWordAction = (word: string, add: AddWord): Action => ({
  name: 'Add to word list',
  apply: view => {
    void addWordOrReport(word, add, text => failureHandler?.(text)).then(words => {
      if (words === undefined) return
      const model = view.state.field(modelField)
      view.dispatch({ effects: setModel.of({ ...model, words }) })
      forceLinting(view)
    })
  },
})

// Gives one diagnostic for each misspelled word. The tooltip shows one
// button for each suggestion of the checker.
export const diagnosticsFor = (
  state: EditorState,
  checker: Checker,
  options: { skip?: Span; known?: ReadonlySet<string>; addWord?: AddWord } = {},
): FixDiagnostic[] =>
  findMisspellings(state, checker, options).map(one => {
    const fixes: Fix[] = checker
      .suggest(one.word)
      .slice(0, MAX_SUGGESTIONS)
      .map(word => ({ label: word, insert: word }))
    return {
      from: one.from,
      to: one.to,
      severity: 'warning',
      source: 'spelling',
      markClass: 'cm-spell',
      message: `"${one.word}" may be misspelled.`,
      actions: [...fixActions(fixes), ...(options.addWord === undefined ? [] : [addWordAction(one.word, options.addWord)])],
      fixes,
    }
  })

// ---- the extension -------------------------------------------------------

// Gives a function that loads the checker once, after the page has drawn.
// It answers `undefined` when the load fails, and the check stays off for
// that run. The next run loads again, so a short server fault heals itself.
export const lazyChecker = (load: () => Promise<Checker>): (() => Promise<Checker | undefined>) => {
  let pending: Promise<Checker | undefined> | undefined
  return () => {
    pending ??= new Promise<void>(resolve => setTimeout(resolve, 0))
      .then(load)
      .catch(() => {
        pending = undefined
        return undefined
      })
    return pending
  }
}

const checkerOf = lazyChecker(loadChecker)

const knownCache = new WeakMap<Brief, Set<string>>()
const briefKnown = (brief: Brief): Set<string> => {
  let known = knownCache.get(brief)
  if (known === undefined) {
    known = briefWords(brief)
    knownCache.set(brief, known)
  }
  return known
}

// The words of the brief and of the word list, in lower case.
export const knownOf = (brief: Brief, words: readonly string[] = []): Set<string> => {
  const known = new Set(briefKnown(brief))
  for (const word of words) for (const part of word.toLowerCase().split(/[-]/)) if (part !== '') known.add(part)
  return known
}

export const spelling = linter(
  async (view: EditorView): Promise<FixDiagnostic[]> => {
    const ready = await checkerOf()
    if (ready === undefined) return []
    const state = view.state
    const model = state.field(modelField)
    const skip = view.hasFocus ? caretSpan(state) : undefined
    return diagnosticsFor(state, ready, { ...(skip === undefined ? {} : { skip }), known: knownOf(model.brief, model.words), ...(addWordHandler === undefined ? {} : { addWord: addWordHandler }) })
  },
  {
    delay: 500,
    needsRefresh: update => update.docChanged || update.focusChanged || update.selectionSet || update.startState.field(modelField) !== update.state.field(modelField),
  },
)
