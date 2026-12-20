// The brief: the list of topics that the main session builds from the
// repository and gives to the editor. This module checks its shape and
// builds the text blocks that the editor offers.

import type { Brief, Code, Level, Topic } from './types'

export const MAX_TOPICS = 12
export const MAX_FACTS = 6
export const MAX_CODE_LINES = 40
export const MAX_CODE_CHARS = 2000

const HEADING = /^#{1,4} \S.{0,78}$/
const LANG = /^[a-z0-9+#-]{0,20}$/i
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/

export type BriefResult = { isValid: true; brief: Brief } | { isValid: false; reason: string }

const bad = (reason: string): BriefResult => ({ isValid: false, reason })

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

// Turns a title into an id: lower case words joined with `-`.
export const slug = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)

// Checks `input` and gives the brief that it describes. A topic without
// an `id` gets one from its title.
export const parseBrief = (input: unknown): BriefResult => {
  if (!isRecord(input) || !Array.isArray(input.topics)) return bad('`brief.topics` must be a list.')
  if (input.topics.length === 0) return bad('`brief.topics` is empty.')
  if (input.topics.length > MAX_TOPICS) return bad(`\`brief.topics\` has more than ${MAX_TOPICS} topics.`)
  const topics: Topic[] = []
  for (const [index, raw] of input.topics.entries()) {
    const at = `topic ${index + 1}`
    if (!isRecord(raw)) return bad(`${at} is not an object.`)
    const { title, source, level, facts, heading, code, ask } = raw
    if (typeof title !== 'string' || title.trim() === '' || title.length > 80) {
      return bad(`${at}: \`title\` must be 1 to 80 characters.`)
    }
    if (typeof source !== 'string' || source.trim() === '' || source.length > 300) {
      return bad(`${at}: \`source\` must be a file path.`)
    }
    if (level !== 'required' && level !== 'suggested') {
      return bad(`${at}: \`level\` must be "required" or "suggested".`)
    }
    const id = typeof raw.id === 'string' ? raw.id : slug(title)
    if (!ID.test(id)) return bad(`${at}: \`id\` must be lower case letters, digits, and "-".`)
    if (topics.some(one => one.id === id)) return bad(`${at}: the id "${id}" is not unique.`)
    const found: Topic = { id, title: title.trim(), source: source.trim(), level: level as Level, facts: [] }
    if (facts !== undefined) {
      if (!Array.isArray(facts) || facts.length > MAX_FACTS || !facts.every(f => typeof f === 'string' && f.length <= 200)) {
        return bad(`${at}: \`facts\` must be at most ${MAX_FACTS} strings of 200 characters.`)
      }
      found.facts = facts as string[]
    }
    if (heading !== undefined) {
      if (typeof heading !== 'string' || !HEADING.test(heading)) {
        return bad(`${at}: \`heading\` must be one line such as "## Install" (levels 1 to 4).`)
      }
      found.heading = heading
    }
    if (code !== undefined) {
      const checked = parseCode(code)
      if (typeof checked === 'string') return bad(`${at}: ${checked}`)
      found.code = checked
    }
    if (ask !== undefined) {
      if (typeof ask !== 'string' || ask.length === 0 || ask.length > 200) {
        return bad(`${at}: \`ask\` must be 1 to 200 characters.`)
      }
      found.ask = ask
    }
    topics.push(found)
  }
  return { isValid: true, brief: { topics } }
}

const parseCode = (value: unknown): Code | string => {
  if (!isRecord(value) || typeof value.text !== 'string') return '`code` must have a `text` string.'
  const lang = value.lang === undefined ? '' : value.lang
  if (typeof lang !== 'string' || !LANG.test(lang)) return '`code.lang` is not a language name.'
  const text = value.text.replace(/\r\n/g, '\n').replace(/\n+$/, '')
  if (text === '') return '`code.text` is empty.'
  if (text.length > MAX_CODE_CHARS || text.split('\n').length > MAX_CODE_LINES) {
    return `\`code.text\` is longer than ${MAX_CODE_LINES} lines or ${MAX_CODE_CHARS} characters.`
  }
  if (text.includes('```') || text.includes('~~~')) return '`code.text` has a code fence.'
  return { lang, text }
}

const squash = (text: string): string => text.replace(/\r\n/g, '\n')

// True when `code` is a verbatim part of `source`.
export const isQuoted = (code: string, source: string): boolean =>
  code.trim() !== '' && squash(source).includes(squash(code))

export const codeBlock = (code: Code): string => `\`\`\`${code.lang}\n${code.text}\n\`\`\``

// The parts of a topic that the editor can offer, as Markdown.
export type Parts = { heading?: string; code?: string }

// The parts of `topic` that `doc` does not hold yet.
export const missingParts = (topic: Topic, doc: string): Parts => {
  const parts: Parts = {}
  if (topic.heading !== undefined && !hasHeading(doc, topic.heading)) parts.heading = topic.heading
  if (topic.code !== undefined && !doc.includes(topic.code.text)) parts.code = codeBlock(topic.code)
  return parts
}

// True when a line of `doc` is `heading`, in the same level and words.
export const hasHeading = (doc: string, heading: string): boolean =>
  doc.split('\n').some(line => line.trim() === heading.trim())

// The text that the editor puts at the end of `doc` for `parts`. It adds
// the blank lines that keep the block apart from the text above.
export const insertionFor = (doc: string, parts: Parts): string => {
  const blocks = [parts.heading, parts.code].filter((one): one is string => one !== undefined)
  if (blocks.length === 0) return ''
  const body = blocks.join('\n\n') + '\n'
  if (doc === '') return body
  if (doc.endsWith('\n\n')) return body
  return (doc.endsWith('\n') ? '\n' : '\n\n') + body
}
