// The prompts of the coach and the readers of the model's replies. The
// hooks module calls the model with these. The editor and the server do
// not call it.

import { LINK_MAX, LINK_WORDS, readLinks, type RawLink } from './links'
import { MAX_VISIBLE, NOTE_KINDS, NOTE_MAX, QUOTE_WORDS, type RawNote } from './notes'
import { SCAFFOLD_MARK } from './text'
import type { Brief, NoteKind } from './types'

const TEXT_MAX = 12_000

// The most characters of a doc that one model call reads in rework. A longer
// doc goes in parts, each of this size or less.
export const REWORK_TEXT_MAX = 40_000

const list = (items: string[]): string => (items.length === 0 ? '(none)' : items.map(one => `- ${one}`).join('\n'))

const briefText = (brief: Brief): string =>
  brief.topics
    .map(topic => {
      const facts = topic.facts.length === 0 ? '' : `\n${topic.facts.map(f => `    fact: ${f}`).join('\n')}`
      return `- id: ${topic.id}; title: ${topic.title}; source: ${topic.source ?? 'the person'}${facts}`
    })
    .join('\n')

// The answers of the person about the doc, or '' when the brief has none.
const readerText = (brief: Brief): string =>
  [
    brief.kind === undefined ? '' : `Kind of text: ${brief.kind}`,
    brief.reader === undefined ? '' : `Reader: ${brief.reader}`,
    brief.goal === undefined ? '' : `What the reader does next: ${brief.goal}`,
    brief.scope === undefined ? '' : `Out of scope: ${brief.scope}`,
    brief.voice === undefined ? '' : `Voice: ${brief.voice}`,
  ]
    .filter(line => line !== '')
    .join('\n')

// Joins the parts of a prompt and drops an empty part.
const parts = (items: string[]): string => items.filter(one => one !== '').join('\n\n')

const READER_RULE = [
  'When the prompt has a "Reader:" line, judge for that reader: a topic is "covered" when the',
  'text tells that reader what they need for their next step. Never ask for a detail that the',
  '"Out of scope:" line names. When the prompt has a "Kind of text:" line, judge by what that',
  'kind needs: a how-to needs each step, a reference needs each option, and a blog post needs',
  'its point and the facts that support it.',
]

const clip = (text: string): string => (text.length > TEXT_MAX ? text.slice(-TEXT_MAX) : text)

export const COVER_SYSTEM = [
  'You check a draft that a person writes against a list of topics. For each topic,',
  'say how much of it the draft tells the reader.',
  '',
  'Reply with one JSON object and no other text:',
  '{"topics": [{"id": "...", "state": "open|partly|covered|check", "evidence": "...", "detail": "..."}]}',
  '',
  '"open": the draft says nothing about the topic. "partly": the draft says some of it.',
  '"covered": the draft tells the reader what the topic needs. "check": the draft states a',
  'detail that contradicts a fact of the topic.',
  '',
  '"evidence" is an exact quote of the draft, copied character for character, 8 to 200',
  'characters, that shows the state. Give it for every state except "open". Without an',
  'exact quote, the state is "open".',
  '"detail" is for "partly" and "check". For "partly", at most 160 characters that name the',
  'part of the topic that the draft does not tell yet. Name only a fact that the draft lacks.',
  'If the draft holds every fact of the topic, the state is "covered". For "check", at most',
  '160 characters that name the detail to check. Never write a sentence that the person could',
  'copy into the draft.',
  '',
  'A detail that the facts of a topic do not name is not a contradiction: the state is not',
  '"check" for it. The prompt may list "Confirmed facts", which a search of the repositories',
  'found. A detail that agrees with a confirmed fact is never "check".',
  '',
  ...READER_RULE,
  '',
  `The line "${SCAFFOLD_MARK}" marks a block that the person did not write. It tells the`,
  'reader no fact. Do not say that the draft lacks a block; say what the person still has to',
  'write in their own words.',
  '',
  'Judge only the text that you get. Write no text for the person. Give one entry for each',
  'topic of the list.',
].join('\n')

// The facts that research confirmed in the repositories, or '' for none.
const knownText = (known: string[]): string => (known.length === 0 ? '' : `Confirmed facts:\n${list(known)}`)

export const coverPrompt = (brief: Brief, text: string, known: string[] = []): string =>
  parts([readerText(brief), `Topics:\n${briefText(brief)}`, knownText(known), `Draft text (the person's own words):\n<<<\n${clip(text)}\n>>>`])

export const REVIEW_SYSTEM = [
  'You read one paragraph of a draft that a person writes. You leave at most two short notes',
  'in the margin about how the paragraph is phrased, and you find names in the paragraph',
  'that a reader can follow to learn more.',
  '',
  'Reply with one JSON object and no other text:',
  '{"notes": [{"kind": "...", "text": "...", "quote": "...", "rephrase": "..."}], "links": [{"text": "...", "url": "..."}]}',
  '',
  '"notes" lists the phrasing problems of the paragraph, worst first, or [] when the',
  'paragraph reads well. Most paragraphs read well. Look for a long sentence, a run-on',
  'sentence, an awkward or unclear word, the passive voice, a vague term, and a claim that',
  'the reader cannot check.',
  '"kind" is one of: long, run-on, word, passive, vague, claim, other.',
  `"text" is at most ${NOTE_MAX} characters on one line. It says what is wrong, for example "This`,
  'sentence has two ideas." It never gives replacement words and never copies more than',
  `${QUOTE_WORDS} words in a row from the paragraph.`,
  `"quote" is the exact words of the paragraph that the note is about, 1 to ${QUOTE_WORDS} words.`,
  '"rephrase" is only for kind "long" or "run-on", for a sentence of 20 words or more. It is',
  'the whole sentence, written again as one sentence on one line, in the same facts and the',
  'same voice as the person, no longer than the original. It adds no fact, no link, and no',
  'markup, and it keeps each `code span` as it is. Leave "rephrase" out for every other kind.',
  '',
  `"links": the first mention of a name that has a home page, docs, or a source repository:`,
  `software, a project, a product, a standard, or a file of the repository. "text" is the exact`,
  `name, copied from the paragraph, 1 to ${LINK_WORDS} words. "url" is the official page, or for`,
  'a file of the repository its path from the list of files. Give only a URL that you know',
  `is correct. Give ${LINK_MAX} links or fewer, none in a name already linked, and [] when`,
  'there is nothing to link.',
  '',
  'When the prompt has a "Reader:" line, judge an unclear word or a vague term for that reader.',
  'When the prompt has a "Voice:" line, the person chose that voice. Leave no note on wording',
  'that fits it, note a sentence that breaks it, and write each "rephrase" in it.',
  '',
  'The prompt may list "Confirmed facts", which a search of the repositories found. Leave no',
  '"claim" note on a statement that a confirmed fact supports. The topics and the confirmed',
  'facts are not all that is true of the project. Leave no note on a statement only because',
  'they do not name it.',
  '',
  'When the prompt says "Notes: none", give "notes": [].',
].join('\n')

export type ReviewInput = {
  path: string
  brief: Brief
  paragraph: string
  // The text before the paragraph, for context.
  before: string
  files: string[]
  linked: string[]
  // URLs that the research pass knows, to link when the paragraph names them.
  known: RawLink[]
  // False when the board of notes is full.
  wantNotes: boolean
  // The facts that research confirmed.
  confirmed?: string[]
}

export const reviewPrompt = (input: ReviewInput): string =>
  parts([
    `File: ${input.path}`,
    readerText(input.brief),
    `Topics and facts of the repository:\n${briefText(input.brief)}`,
    knownText(input.confirmed ?? []),
    `Files of the repository:\n${list(input.files)}`,
    `URLs that the research found:\n${list(input.known.map(one => `${one.text}: ${one.url}`))}`,
    `Names already linked:\n${list(input.linked)}`,
    input.wantNotes ? 'Notes: up to two' : 'Notes: none',
    `Text before the paragraph:\n<<<\n${input.before.slice(-2000)}\n>>>`,
    `Paragraph:\n<<<\n${input.paragraph}\n>>>`,
  ])

export type Review = { notes: RawNote[]; links: RawLink[] }

const readNote = (value: unknown): RawNote | undefined => {
  if (typeof value !== 'object' || value === null) return undefined
  const { text, quote, kind, rephrase } = value as Record<string, unknown>
  if (typeof text !== 'string' || typeof quote !== 'string') return undefined
  const note: RawNote = { text, quote }
  if (typeof kind === 'string' && (NOTE_KINDS as string[]).includes(kind)) note.kind = kind as NoteKind
  if (typeof rephrase === 'string') note.rephrase = rephrase
  return note
}

// Reads the model's reply to a review. Gives no notes and no links when
// the reply is not valid. A reply with one `note` instead of `notes` is
// read too.
export const parseReview = (reply: string): Review => {
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')
  if (start < 0 || end <= start) return { notes: [], links: [] }
  let value: unknown
  try {
    value = JSON.parse(reply.slice(start, end + 1))
  } catch {
    return { notes: [], links: [] }
  }
  const body = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const raw = Array.isArray(body.notes) ? body.notes : body.note === undefined ? [] : [body.note]
  const notes = raw.slice(0, MAX_VISIBLE).map(readNote).filter((one): one is RawNote => one !== undefined)
  return { notes, links: readLinks(body.links) }
}

export const REWORK_SYSTEM = [
  'You read a doc that a person already wrote, and you check it against a list of topics. For',
  'each topic, say how much of it the doc tells the reader.',
  '',
  'Reply with one JSON object and no other text:',
  '{"topics": [{"id": "...", "state": "covered|partly|missing", "evidence": "...", "detail": "..."}]}',
  '',
  '"missing": the doc says nothing about the topic. "partly": the doc says some of it.',
  '"covered": the doc tells the reader what the topic needs. A section may cover a topic under',
  'a heading with another name, so read the text and not only the headings.',
  '',
  '"evidence" is an exact quote of the doc, copied character for character, 8 to 200',
  'characters, from the text under a heading, never from a heading line. Give it for "covered"',
  'and "partly". Without an exact quote, the state is "missing".',
  '"detail" is for "partly": at most 160 characters that name the part of the topic that the',
  'doc does not tell yet. Name only a fact that the doc lacks. Never write a sentence that the',
  'person could copy into the doc.',
  '',
  ...READER_RULE,
  '',
  'Judge only the text that you get. Write no text for the person. Give one entry for each',
  'topic of the list.',
].join('\n')

export const reworkPrompt = (brief: Brief, ids: string[], text: string): string =>
  parts([
    readerText(brief),
    `Topics:\n${briefText({ ...brief, topics: brief.topics.filter(topic => ids.includes(topic.id)) })}`,
    `Doc text (the person's own words):\n<<<\n${text}\n>>>`,
  ])
