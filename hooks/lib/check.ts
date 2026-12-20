// The coach check: the prompts that the hooks module sends to the session
// model, and the checks on the reply. In the ask mode the model asks one
// question that gets the next fact of the section from the person. In the
// revise mode it gives one note on the section text. The model never
// writes the doc: a reply that breaks a guardrail is dropped.

import type { Note } from '../../types'
import { findQuote, isWordChar } from './text'

export const NOTE_MAX = 160
export const QUESTION_MAX = 120
export const QUOTE_WORDS = 6
const TEXT_MAX = 8000

const RULES = [
  `Never copy more than ${QUOTE_WORDS} consecutive words of the section into your reply.`,
  'Never write a sentence that the person can paste into the doc.',
]

// The ask mode: the coach interviews the person. The person answers each
// question in the section, in their own words, so the answers become the
// draft.
export const ASK_SYSTEM = [
  'You are a writing coach. A person writes a Markdown doc in their own words.',
  'You MUST NOT write the doc for them. You interview them: you ask one question at',
  'a time, and they answer it by writing in the section.',
  '',
  'The prompt gives the current question: the one that the person sees now. First',
  'decide if the section text answers it. The person can delete or change other',
  'text while they answer, and that is not an answer. When the text does not answer',
  'it yet, reply {"answered": false} and nothing more, so the question stays.',
  '',
  'When the text answers the current question, or there is no current question, ask',
  'about the next fact that the reader of this section needs: a name, a number, a',
  'step, an example, or a',
  `reason. Ask one plain question of ${QUESTION_MAX} characters or fewer that they can`,
  'answer in one or two sentences without research. Do not ask about a fact that',
  'the text already gives, or a question from the list of questions already asked.',
  'When the section is empty, ask who reads it and what it must tell them.',
  '',
  'Reply with one JSON object and no other text: {"answered": false}, or',
  '{"answered": true, "question": "..."}, or {"answered": true, "question": null}',
  'when the section has all that its reader needs.',
  '',
  ...RULES,
].join('\n')

// The revise mode: the coach gives one note on the text.
export const NOTE_SYSTEM = [
  'You are a writing coach. A person writes a Markdown doc in their own words.',
  'You MUST NOT write the doc for them. You read one section and give one note.',
  'Reply with one JSON object and no other text:',
  '{"note": null or {"quote": "...", "text": "...", "fix": "...", "ask": "..."}}',
  '',
  'note: one problem in the section text, for example a sentence that is not clear,',
  'a wrong or missing fact, too many words, or the passive voice. "quote" is the exact',
  'text of the problem, copied from the section, 1 to 6 words. "text" tells what is',
  `wrong, in ${NOTE_MAX} characters or fewer. "fix" is optional: a short replacement for`,
  'the quote only, with no new sentence. "ask" is optional: a question that makes the',
  'person add a missing fact. Give null when there is no clear problem, and do not',
  'give a note that is in the list of notes already given. The person can still be',
  'typing, so the text can stop in the middle of a word: do not give a note on that',
  'last word.',
  '',
  ...RULES,
].join('\n')

export type CheckInput = {
  path: string
  heading: string
  headings: string[]
  facts: string
  body: string
  notes: string[]
  questions: string[]
  // The question that the person sees now, in the ask mode.
  current?: string | null
}

export const prompt = (input: CheckInput): string => {
  const body = input.body.length > TEXT_MAX ? input.body.slice(-TEXT_MAX) : input.body
  const list = (items: string[]) => (items.length === 0 ? '(none)' : items.map(one => `- ${one}`).join('\n'))
  return [
    `File: ${input.path}`,
    `Section: ${input.heading || '(the text before the first heading)'}`,
    `All sections: ${input.headings.map(one => one || '(top)').join(' | ')}`,
    `Facts that the doc must hold:\n${input.facts.trim() || '(none)'}`,
    `Notes already given:\n${list(input.notes)}`,
    `Questions already asked:\n${list(input.questions)}`,
    ...(input.current === undefined ? [] : [`Current question: ${input.current ?? '(none)'}`]),
    `Section text:\n<<<\n${body}\n>>>`,
  ].join('\n\n')
}

// `isDone` is true when the model gave a null question: the section has
// all that its reader needs. `isAnswered` is false when the model found no
// answer to the current question in the text.
export type CheckResult = {
  note: Note | null
  question: string | null
  isDone: boolean
  isAnswered: boolean
}

// Reads the model's reply. Gives undefined when the reply is not JSON in
// the expected form. A note or a question that breaks a guardrail becomes
// null.
export const parseReply = (reply: string, body: string): CheckResult | undefined => {
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')
  if (start < 0 || end <= start) return undefined
  let value: unknown
  try {
    value = JSON.parse(reply.slice(start, end + 1))
  } catch {
    return undefined
  }
  if (typeof value !== 'object' || value === null) return undefined
  const v = value as Record<string, unknown>
  return {
    note: noteOf(v.note, body),
    question: questionOf(v.question, body),
    isDone: v.question === null,
    isAnswered: v.answered !== false,
  }
}

const noteOf = (value: unknown, body: string): Note | null => {
  if (typeof value !== 'object' || value === null) return null
  const v = value as Record<string, unknown>
  if (typeof v.quote !== 'string' || typeof v.text !== 'string') return null
  const quote = v.quote
  const text = v.text.trim()
  const words = wordsOf(quote)
  if (words.length === 0 || words.length > QUOTE_WORDS) return null
  if (text === '' || text.length > NOTE_MAX || quotesTooMuch(text, body)) return null
  const from = findQuote(body, quote, 0)
  if (from < 0) return null
  const to = from + quote.length
  // A quote at the end of a text that stops in a word can be a word that
  // the person did not finish.
  if (to === body.length && isWordChar(body[body.length - 1])) return null
  const note: Note = { id: noteId(quote, text), from, to, quote, text }
  if (typeof v.fix === 'string' && v.fix !== quote && isShortFix(v.fix, words.length)) {
    note.fix = v.fix
  }
  if (typeof v.ask === 'string') {
    const ask = v.ask.trim()
    if (ask !== '' && ask.length <= NOTE_MAX && !quotesTooMuch(ask, body)) note.ask = ask
  }
  return note
}

const questionOf = (value: unknown, body: string): string | null => {
  if (typeof value !== 'string') return null
  const question = value.trim()
  if (question === '' || question.length > QUESTION_MAX) return null
  if (question.includes('\n') || quotesTooMuch(question, body)) return null
  return question
}

// A fix replaces the quote. It may not be much longer, so that the coach
// does not write new text for the person.
const isShortFix = (fix: string, quoteWords: number): boolean =>
  !fix.includes('\n') && wordsOf(fix).length <= quoteWords + 2

const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}']+/u)
    .filter(Boolean)

// True when `text` holds more than QUOTE_WORDS consecutive words of `body`.
export const quotesTooMuch = (text: string, body: string): boolean => {
  const n = QUOTE_WORDS + 1
  const source = wordsOf(body)
  if (source.length < n) return false
  const runs = new Set<string>()
  for (let i = 0; i + n <= source.length; i++) runs.add(source.slice(i, i + n).join(' '))
  const words = wordsOf(text)
  for (let i = 0; i + n <= words.length; i++) {
    if (runs.has(words.slice(i, i + n).join(' '))) return true
  }
  return false
}

// A short, stable id, so that the editor knows a note that it handled.
export const noteId = (quote: string, text: string): string => {
  let hash = 5381
  for (const ch of `${quote}\u0000${text}`) hash = ((hash * 33) ^ ch.charCodeAt(0)) >>> 0
  return `n${hash.toString(36)}`
}
