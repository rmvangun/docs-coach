// The prompts of the coach and the readers of the model's replies. The
// hooks module calls the model with these. The editor and the server do
// not call it.

import { LINK_MAX, LINK_WORDS, readLinks, type RawLink } from './links'
import { NOTE_MAX, QUOTE_WORDS, type RawNote } from './notes'
import type { Brief } from './types'

const TEXT_MAX = 12_000

const list = (items: string[]): string => (items.length === 0 ? '(none)' : items.map(one => `- ${one}`).join('\n'))

const briefText = (brief: Brief): string =>
  brief.topics
    .map(topic => {
      const facts = topic.facts.length === 0 ? '' : `\n${topic.facts.map(f => `    fact: ${f}`).join('\n')}`
      return `- id: ${topic.id}; title: ${topic.title}; source: ${topic.source}${facts}`
    })
    .join('\n')

const clip = (text: string): string => (text.length > TEXT_MAX ? text.slice(-TEXT_MAX) : text)

export const BLOCK_MARK = '[code block]'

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
  `The line "${BLOCK_MARK}" marks a code block that the draft holds. The block is not part of`,
  'the text that you judge, so it does not tell the reader a fact. Do not say that the draft',
  'lacks a block; say what the person still has to write in their own words.',
  '',
  'Judge only the text that you get. Write no text for the person. Give one entry for each',
  'topic of the list.',
].join('\n')

export const coverPrompt = (brief: Brief, text: string): string =>
  [`Topics:\n${briefText(brief)}`, `Draft text (the person's own words):\n<<<\n${clip(text)}\n>>>`].join('\n\n')

export const REVIEW_SYSTEM = [
  'You read one paragraph of a draft that a person writes, and you leave at most one short',
  'note in the margin. You also find names in the paragraph that a reader can follow to',
  'learn more.',
  '',
  'Reply with one JSON object and no other text:',
  '{"note": {"text": "...", "quote": "..."} or null, "links": [{"text": "...", "url": "..."}]}',
  '',
  `"note.text" is at most ${NOTE_MAX} characters on one line. It asks a question or points to`,
  'a problem: a claim that the reader cannot check, a word that is not clear, or a technical',
  'detail that contradicts a fact of the list. It never gives a replacement sentence and never',
  `copies more than ${QUOTE_WORDS} words in a row from the paragraph.`,
  `"note.quote" is the exact words of the paragraph that the note is about, 1 to ${QUOTE_WORDS} words.`,
  'Give "note": null when the paragraph is fine. Most paragraphs are fine.',
  '',
  `"links": the first mention of a name that has a home page, docs, or a source repository:`,
  `software, a project, a product, a standard, or a file of the repository. "text" is the exact`,
  `name, copied from the paragraph, 1 to ${LINK_WORDS} words. "url" is the official page, or for`,
  'a file of the repository its path from the list of files. Give only a URL that you know',
  `is correct. Give ${LINK_MAX} links or fewer, none in a name already linked, and [] when`,
  'there is nothing to link.',
].join('\n')

export type ReviewInput = {
  path: string
  brief: Brief
  paragraph: string
  // The text before the paragraph, for context.
  before: string
  files: string[]
  linked: string[]
}

export const reviewPrompt = (input: ReviewInput): string =>
  [
    `File: ${input.path}`,
    `Topics and facts of the repository:\n${briefText(input.brief)}`,
    `Files of the repository:\n${list(input.files)}`,
    `Names already linked:\n${list(input.linked)}`,
    `Text before the paragraph:\n<<<\n${input.before.slice(-2000)}\n>>>`,
    `Paragraph:\n<<<\n${input.paragraph}\n>>>`,
  ].join('\n\n')

export type Review = { note: RawNote | null; links: RawLink[] }

// Reads the model's reply to a review. Gives no note and no links when
// the reply is not valid.
export const parseReview = (reply: string): Review => {
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')
  if (start < 0 || end <= start) return { note: null, links: [] }
  let value: unknown
  try {
    value = JSON.parse(reply.slice(start, end + 1))
  } catch {
    return { note: null, links: [] }
  }
  const body = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const note = body.note
  let found: RawNote | null = null
  if (typeof note === 'object' && note !== null) {
    const { text, quote } = note as Record<string, unknown>
    if (typeof text === 'string' && typeof quote === 'string') found = { text, quote }
  }
  return { note: found, links: readLinks(body.links) }
}
