// The coach check: the prompt that the hooks module sends to the session
// model, and the checks on the reply. The model gives a note on the
// section text and a question that helps the person write the next part.
// The model never writes the doc: a reply that breaks a guardrail is
// dropped.

import type { Note } from '../../types'

export const NOTE_MAX = 160
export const QUESTION_MAX = 120
export const QUOTE_WORDS = 6
const TEXT_MAX = 8000

export const SYSTEM = [
  'You are a writing coach. A person writes a Markdown doc in their own words.',
  'You MUST NOT write the doc for them. You read one section and reply with one JSON',
  'object and no other text:',
  '{"note": null or {"quote": "...", "text": "...", "fix": "...", "ask": "..."},',
  '"question": null or "..."}',
  '',
  'note: one problem in the section text, for example a sentence that is not clear,',
  'a wrong or missing fact, too many words, or the passive voice. "quote" is the exact',
  'text of the problem, copied from the section, 1 to 6 words. "text" tells what is',
  `wrong, in ${NOTE_MAX} characters or fewer. "fix" is optional: a short replacement for`,
  'the quote only, with no new sentence. "ask" is optional: a question that makes the',
  'person add a missing fact. Give null when there is no clear problem, and do not',
  'give a note that is in the list of notes already given.',
  '',
  `question: one question of ${QUESTION_MAX} characters or fewer that helps the person write`,
  'the next part of this section: what the reader must know next. When the section',
  'is empty, ask what the section must tell the reader. Do not ask a question from',
  'the list of questions already asked.',
  '',
  `Never copy more than ${QUOTE_WORDS} consecutive words of the section into "text",`,
  '"ask" or "question". Never write a sentence that the person can paste into the doc.',
].join('\n')

export type CheckInput = {
  path: string
  heading: string
  headings: string[]
  facts: string
  body: string
  notes: string[]
  questions: string[]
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
    `Section text:\n<<<\n${body}\n>>>`,
  ].join('\n\n')
}

export type CheckResult = { note: Note | null; question: string | null }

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
  return { note: noteOf(v.note, body), question: questionOf(v.question, body) }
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
  const from = body.indexOf(quote)
  if (from < 0) return null
  const note: Note = { id: noteId(quote, text), from, to: from + quote.length, text }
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
