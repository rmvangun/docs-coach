// Rework: the coach reads a doc that already has text and says which
// topic of the brief each section covers. The matching is deterministic
// where it can be: a heading that names the topic, and the facts of the
// topic that the section states. The session model decides the topics
// that the matching leaves unclear. This module holds the matching and
// the reader of the model's reply. The hooks module calls the model.

import { proseOf } from './text'
import { DETAIL_MAX } from './coverage'
import type { Brief, Topic, TopicStatus } from './types'

// A doc has body text beyond a title when its prose has this many words.
// A shorter doc starts the flow for a new draft.
export const REWORK_MIN_WORDS = 15

// A section with a matching heading needs this many words of body text to
// count as a section that tells something.
const BODY_MIN_WORDS = 8

// A fact counts as found when this share of its significant words is in
// the section, and all of its distinctive words are.
const FACT_SHARE = 0.75

export type ReworkState = 'covered' | 'partly' | 'missing'

// A mark that a later check may set on a section, for example `stale` for
// text that the repository no longer supports. Rework never sets one.
export type SectionMark = { kind: 'stale'; detail: string }

// One section of the doc: a heading line and the lines up to the next
// heading. `from` and `to` are 1-based line numbers. The text before the
// first heading is a section with the heading ''. `topics` holds the ids
// of the topics that the section covers in whole or in part. A section
// with no topic matches none of them.
export type ReworkSection = {
  heading: string
  level: number
  from: number
  to: number
  topics: string[]
  marks?: SectionMark[]
}

// What the doc holds of one topic. `heading`, `from`, and `to` name the
// section that covers it best; they are '', 0, and 0 for a missing topic.
// `detail` is for `partly`: what the doc does not tell yet.
export type ReworkTopic = {
  id: string
  state: ReworkState
  heading: string
  from: number
  to: number
  detail: string
}

export type Rework = { hash: string; topics: ReworkTopic[]; sections: ReworkSection[] }

const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length

// True when `text` has body text beyond a title.
export const isRework = (text: string): boolean => wordCount(proseOf(text)) >= REWORK_MIN_WORDS

const HEADING = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/

// Splits `text` at its headings. A `#` line in a fenced block is not a
// heading.
export const sectionsOf = (text: string): ReworkSection[] => {
  const lines = text.split('\n')
  const found: ReworkSection[] = []
  let fence: string | undefined
  lines.forEach((line, index) => {
    const mark = /^\s{0,3}(```+|~~~+)/.exec(line)?.[1]
    if (mark !== undefined) {
      if (fence === undefined) fence = mark
      else if (mark[0] === fence[0] && mark.length >= fence.length) fence = undefined
      return
    }
    if (fence !== undefined) return
    const match = HEADING.exec(line)
    if (match === null) return
    found.push({ heading: match[2]!, level: match[1]!.length, from: index + 1, to: index + 1, topics: [] })
  })
  const first = found[0]?.from ?? lines.length + 1
  const lead = lines.slice(0, first - 1).join('\n')
  const sections = lead.trim() === '' ? found : [{ heading: '', level: 0, from: 1, to: first - 1, topics: [] }, ...found]
  return sections.map((section, index) => ({
    ...section,
    to: index + 1 < sections.length ? sections[index + 1]!.from - 1 : lines.length,
  }))
}

// The body of a section: its lines without the heading line.
const bodyOf = (text: string, section: ReworkSection): string => {
  const lines = text.split('\n').slice(section.from - 1, section.to)
  return (section.level > 0 ? lines.slice(1) : lines).join('\n')
}

const normal = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const wordsIn = (text: string): string[] => normal(text).split(' ').filter(Boolean)

// Words of a fact that carry meaning: a number, or a word of four letters
// or more.
const significant = (fact: string): string[] => wordsIn(fact).filter(word => /\d/.test(word) || word.length >= 4)

// Words that a doc has to hold as they are: a number, a word in a code
// span, and a name with a dot, a slash, or an underscore.
const distinctive = (fact: string): string[] => {
  const found = new Set<string>()
  for (const span of fact.matchAll(/`([^`]+)`/g)) for (const word of wordsIn(span[1]!)) found.add(word)
  for (const token of fact.split(/\s+/)) {
    if (/\d|[/._]/.test(token)) for (const word of wordsIn(token)) found.add(word)
  }
  return [...found]
}

const hasFact = (fact: string, words: Set<string>): boolean => {
  const need = significant(fact)
  if (need.length === 0) return false
  if (!distinctive(fact).every(word => words.has(word))) return false
  return need.filter(word => words.has(word)).length / need.length >= FACT_SHARE
}

// The first line of the code of a topic that the doc has to hold.
const codeKey = (topic: Topic): string =>
  normal(topic.code?.text.split('\n').find(line => normal(line).length >= 6) ?? '')

const headingWords = (topic: Topic): string[] =>
  [topic.title, topic.heading?.replace(/^#+\s*/, '') ?? ''].map(normal).filter(one => one.length >= 3)

const isNamed = (topic: Topic, heading: string): boolean => {
  const name = normal(heading)
  return name !== '' && headingWords(topic).some(one => one === name || name.includes(one) || one.includes(name))
}

export type Match = {
  // One entry for each topic of the brief. An entry of an unclear topic
  // holds the best guess of the matching.
  topics: ReworkTopic[]
  // The ids that the matching leaves for the model.
  unclear: string[]
}

const missing = (id: string): ReworkTopic => ({ id, state: 'missing', heading: '', from: 0, to: 0, detail: '' })

const at = (id: string, state: ReworkState, section: ReworkSection, detail = ''): ReworkTopic => ({
  id,
  state,
  heading: section.heading,
  from: section.from,
  to: section.to,
  detail,
})

// Matches the topics of `brief` to the sections of `text` by heading and
// by fact. A topic is covered when each of its facts is in the doc, or,
// for a topic with no facts, when a heading names it and the section has
// text. Any other topic is unclear. Its guess is `partly` when a heading
// or a fact matches, and `missing` otherwise.
export const matchTopics = (brief: Brief, text: string): Match => {
  const sections = sectionsOf(text)
  const bodies = sections.map(section => bodyOf(text, section))
  const sets = bodies.map(body => new Set(wordsIn(body)))
  const squashed = bodies.map(body => normal(body))
  const topics: ReworkTopic[] = []
  const unclear: string[] = []
  for (const topic of brief.topics) {
    const key = codeKey(topic)
    const parts = [...topic.facts.map(fact => ({ fact, code: false })), ...(key === '' ? [] : [{ fact: key, code: true }])]
    const hits = sections.map((_, index) =>
      parts.map(part => (part.code ? squashed[index]!.includes(part.fact) : hasFact(part.fact, sets[index]!))),
    )
    const found = parts.filter((_, i) => hits.some(row => row[i])).length
    let best = -1
    let score = 0
    sections.forEach((section, index) => {
      const named = section.level > 0 && isNamed(topic, section.heading)
      const own = hits[index]!.filter(Boolean).length + (named ? parts.length + 1 : 0)
      if (own > score) {
        score = own
        best = index
      }
    })
    const section = best < 0 ? undefined : sections[best]
    if (section === undefined) {
      topics.push(missing(topic.id))
      unclear.push(topic.id)
      continue
    }
    const named = section.level > 0 && isNamed(topic, section.heading)
    const hasBody = wordCount(bodies[best]!) >= BODY_MIN_WORDS
    const isCovered = parts.length > 0 ? found === parts.length : named && hasBody
    if (isCovered) {
      topics.push(at(topic.id, 'covered', section))
    } else {
      topics.push(at(topic.id, 'partly', section))
      unclear.push(topic.id)
    }
  }
  return { topics, unclear }
}

// What the model says about one topic. `evidence` is words of the doc.
export type ReworkReply = { id: string; state: ReworkState; evidence: string; detail: string }

const STATES: ReworkState[] = ['covered', 'partly', 'missing']

// Reads the model's reply, which is one JSON object:
// {"topics": [{"id", "state", "evidence", "detail"}]}. Gives [] when the
// reply is not valid.
export const parseReworkReply = (reply: string): ReworkReply[] => {
  const start = reply.indexOf('{')
  const end = reply.lastIndexOf('}')
  if (start < 0 || end <= start) return []
  let value: unknown
  try {
    value = JSON.parse(reply.slice(start, end + 1))
  } catch {
    return []
  }
  const list = (value as { topics?: unknown } | null)?.topics
  if (!Array.isArray(list)) return []
  const found: ReworkReply[] = []
  for (const one of list) {
    if (typeof one !== 'object' || one === null) continue
    const { id, state, evidence, detail } = one as Record<string, unknown>
    if (typeof id !== 'string' || typeof state !== 'string' || !STATES.includes(state as ReworkState)) continue
    found.push({
      id,
      state: state as ReworkState,
      evidence: typeof evidence === 'string' ? evidence : '',
      detail: typeof detail === 'string' ? detail.replace(/\s+/g, ' ').trim().slice(0, DETAIL_MAX) : '',
    })
  }
  return found
}

const squash = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase()

// Gives the index of the section whose body holds `evidence`, or -1. The
// evidence needs 8 characters or more, and a heading line is not evidence.
const sectionOfEvidence = (evidence: string, text: string, sections: ReworkSection[]): number => {
  const quote = squash(evidence)
  if (quote.length < 8) return -1
  return sections.findIndex(section => squash(proseOf(bodyOf(text, section))).includes(quote))
}

// Applies the model's reply to the unclear topics of `match`. A claim of
// `partly` or `covered` needs evidence in a section, and that section
// becomes the place of the topic. Without evidence, or when the model says
// `missing`, the guess of the matching stands.
export const applyReworkReplies = (match: Match, replies: ReworkReply[], text: string): ReworkTopic[] => {
  const sections = sectionsOf(text)
  return match.topics.map(topic => {
    if (!match.unclear.includes(topic.id)) return topic
    const reply = replies.find(one => one.id === topic.id)
    if (reply === undefined || reply.state === 'missing') return topic
    const index = sectionOfEvidence(reply.evidence, text, sections)
    if (index < 0) return topic
    return at(topic.id, reply.state, sections[index]!, reply.state === 'partly' ? reply.detail : '')
  })
}

// Splits `text` at line ends into parts of `max` characters or fewer. A line
// that is longer than `max` is cut at `max`.
export const chunksOf = (text: string, max: number): string[] => {
  const parts: string[] = []
  let current = ''
  for (const line of text.split('\n')) {
    const piece = `${line}\n`
    if (current.length + piece.length > max && current !== '') {
      parts.push(current)
      current = ''
    }
    let rest = piece
    while (rest.length > max) {
      parts.push(rest.slice(0, max))
      rest = rest.slice(max)
    }
    current += rest
  }
  if (current !== '') parts.push(current)
  return parts
}

// Joins the replies for the parts of one doc. For each topic the best state
// wins: covered, then partly, then missing.
export const mergeReworkReplies = (replies: ReworkReply[]): ReworkReply[] => {
  const rank = { covered: 2, partly: 1, missing: 0 }
  const best = new Map<string, ReworkReply>()
  for (const reply of replies) {
    const held = best.get(reply.id)
    if (held === undefined || rank[reply.state] > rank[held.state]) best.set(reply.id, reply)
  }
  return [...best.values()]
}

// Gives `rework` with its line numbers read through `map`. `map[n - 1]` is
// the line to show for line `n`. A line that `map` does not hold stays.
export const mapReworkLines = (rework: Rework, map: number[]): Rework => {
  const line = (n: number): number => (n >= 1 ? (map[n - 1] ?? n) : n)
  return {
    ...rework,
    topics: rework.topics.map(one => ({ ...one, from: line(one.from), to: line(one.to) })),
    sections: rework.sections.map(one => ({ ...one, from: line(one.from), to: line(one.to) })),
  }
}

// Builds the result: the topics, and the sections with the ids of the
// topics that each one covers.
export const buildRework = (hash: string, text: string, topics: ReworkTopic[]): Rework => {
  const sections = sectionsOf(text).map(section => ({
    ...section,
    topics: topics.filter(one => one.state !== 'missing' && one.from === section.from).map(one => one.id),
  }))
  return { hash, topics, sections }
}

// Gives `statuses` with the states of the result. A topic that the person
// skipped stays skipped.
export const statusesFromRework = (statuses: TopicStatus[], rework: Rework): TopicStatus[] =>
  statuses.map(status => {
    const topic = rework.topics.find(one => one.id === status.id)
    if (topic === undefined) return status
    return {
      ...status,
      state: topic.state === 'missing' ? 'open' : topic.state,
      detail: topic.state === 'partly' ? topic.detail : '',
    }
  })

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0

// Tells if `value` has the shape of a result for `brief`. The editor server
// reads the result from a file, so it checks the shape before it trusts it.
export const isReworkShape = (value: unknown, brief: Brief): value is Rework => {
  if (typeof value !== 'object' || value === null) return false
  const { hash, topics, sections } = value as Record<string, unknown>
  if (typeof hash !== 'string' || !Array.isArray(topics) || !Array.isArray(sections)) return false
  const ids = new Set(brief.topics.map(topic => topic.id))
  const topicsOk = topics.every(one => {
    const t = one as Record<string, unknown> | null
    return (
      typeof t === 'object' &&
      t !== null &&
      typeof t.id === 'string' &&
      ids.has(t.id) &&
      STATES.includes(t.state as ReworkState) &&
      typeof t.heading === 'string' &&
      isCount(t.from) &&
      isCount(t.to) &&
      typeof t.detail === 'string'
    )
  })
  const sectionsOk = sections.every(one => {
    const t = one as Record<string, unknown> | null
    return (
      typeof t === 'object' &&
      t !== null &&
      typeof t.heading === 'string' &&
      isCount(t.level) &&
      isCount(t.from) &&
      isCount(t.to) &&
      Array.isArray(t.topics) &&
      t.topics.every(id => typeof id === 'string')
    )
  })
  return topicsOk && sectionsOk
}

// A quiet mark at the end of a heading line: the topics that the section
// covers. `line` is the 1-based line of the heading.
export type SectionLabel = { line: number; text: string }

const LABEL_MAX = 90

// Gives the label of each heading of `doc` that covers a topic of `rework`.
// A heading is found by its text, so a label follows the heading while the
// person types, until the next result arrives.
export const labelsFor = (rework: Rework | undefined, brief: Brief, doc: string): SectionLabel[] => {
  if (rework === undefined) return []
  const labels: SectionLabel[] = []
  for (const section of sectionsOf(doc)) {
    if (section.level === 0) continue
    const mine = rework.topics.filter(one => one.state !== 'missing' && one.heading === section.heading)
    if (mine.length === 0) continue
    const name = (state: ReworkState): string =>
      mine
        .filter(one => one.state === state)
        .map(one => brief.topics.find(topic => topic.id === one.id)?.title ?? one.id)
        .join(', ')
    const whole = name('covered')
    const part = name('partly')
    const text = [whole === '' ? '' : `Covers: ${whole}`, part === '' ? '' : `Covers in part: ${part}`]
      .filter(Boolean)
      .join('; ')
    labels.push({ line: section.from, text: text.length > LABEL_MAX ? `${text.slice(0, LABEL_MAX - 1)}…` : text })
  }
  return labels
}

// The results of rework, by a key that the caller builds from the brief
// and the text. A typing pause on text that the coach already read finds the
// stored result, and the model is not called again. The oldest result goes
// first when the cache is full.
export class ReworkCache {
  private readonly entries = new Map<string, Rework>()

  constructor(private readonly max = 16) {}

  get(key: string): Rework | undefined {
    return this.entries.get(key)
  }

  set(key: string, value: Rework): void {
    this.entries.delete(key)
    this.entries.set(key, value)
    while (this.entries.size > this.max) this.entries.delete(this.entries.keys().next().value as string)
  }
}
