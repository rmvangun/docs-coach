// Coverage: how much of each topic of the brief the draft holds. The
// session model reads the draft and says what it finds. This module keeps
// the state, and it refuses a claim that the draft does not support.

import { hasHeading } from './brief'
import { proseOf } from './text'
import type { Brief, CoverState, Topic, TopicStatus } from './types'

export const DETAIL_MAX = 160

export const initStatuses = (brief: Brief, old: TopicStatus[] = []): TopicStatus[] =>
  brief.topics.map(topic => {
    const before = old.find(one => one.id === topic.id)
    return {
      id: topic.id,
      state: before?.state ?? 'open',
      skipped: before?.skipped ?? false,
      headingAdded: false,
      detail: before?.detail ?? '',
    }
  })

// What the model says about one topic. `evidence` is words of the draft.
export type CoverReply = { id: string; state: CoverState; evidence: string; detail: string }

const STATES: CoverState[] = ['open', 'partly', 'covered', 'check']

// Reads the model's reply, which is one JSON object:
// {"topics": [{"id", "state", "evidence", "detail"}]}. Gives [] when the
// reply is not valid.
export const parseCoverReply = (reply: string): CoverReply[] => {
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
  const found: CoverReply[] = []
  for (const one of list) {
    if (typeof one !== 'object' || one === null) continue
    const { id, state, evidence, detail } = one as Record<string, unknown>
    if (typeof id !== 'string' || typeof state !== 'string' || !STATES.includes(state as CoverState)) continue
    found.push({
      id,
      state: state as CoverState,
      evidence: typeof evidence === 'string' ? evidence : '',
      detail: typeof detail === 'string' ? detail.replace(/\s+/g, ' ').trim().slice(0, DETAIL_MAX) : '',
    })
  }
  return found
}

const squash = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase()

// True when `evidence` is words of the person's own text: a part of the
// draft that is not a heading line. The caller gives a draft without the
// blocks that the accept key inserted.
export const hasEvidence = (evidence: string, doc: string): boolean => {
  const quote = squash(evidence)
  return quote.length >= 8 && squash(proseOf(doc)).includes(quote)
}

// Applies the model's reply to `statuses`. A topic that the reply leaves
// out keeps its state. A claim of `partly` or `covered` needs evidence
// in the draft, and without it the state is `open`. A `check` claim needs
// evidence and a detail, and without them the state is `partly`. Only
// `partly` and `check` keep a detail: what the draft still lacks, or the
// detail to check.
export const applyCoverage = (
  statuses: TopicStatus[],
  replies: CoverReply[],
  doc: string,
): TopicStatus[] =>
  statuses.map(status => {
    const reply = replies.find(one => one.id === status.id)
    if (reply === undefined) return status
    let state = reply.state
    const isProven = hasEvidence(reply.evidence, doc)
    if ((state === 'covered' || state === 'partly') && !isProven) state = 'open'
    if (state === 'check' && !isProven) state = 'partly'
    if (state === 'check' && reply.detail === '') state = 'partly'
    return { ...status, state, detail: state === 'check' || state === 'partly' ? reply.detail : '' }
  })

// Marks each topic whose header the draft holds. A topic with a header and
// no more shows as `headingAdded`, and it does not count as covered.
export const markHeadings = (statuses: TopicStatus[], brief: Brief, doc: string): TopicStatus[] =>
  statuses.map(status => {
    const topic = brief.topics.find(one => one.id === status.id)
    const has = topic?.heading !== undefined && hasHeading(doc, topic.heading)
    return { ...status, headingAdded: has && status.state === 'open' }
  })

// The section headers of the template that the draft does not hold, in the
// order of the template. A draft that holds a header, whoever wrote it,
// has the section.
export const missingSections = (brief: Brief, doc: string): string[] =>
  (brief.template?.headings ?? []).filter(heading => !hasHeading(doc, heading))

export const setSkipped = (statuses: TopicStatus[], id: string, skipped: boolean): TopicStatus[] =>
  statuses.map(status => (status.id === id ? { ...status, skipped } : status))

// What a row of the coverage list says.
export const label = (status: TopicStatus): string => {
  if (status.skipped) return 'Skipped'
  if (status.state === 'covered') return 'Covered'
  if (status.state === 'check') return 'Check detail'
  if (status.state === 'partly') return 'Partly'
  return status.headingAdded ? 'Heading added' : 'Open'
}

// The draft is complete when each required topic is covered or skipped.
export const isComplete = (statuses: TopicStatus[], brief: Brief): boolean =>
  remaining(statuses, brief).length === 0

export const remaining = (statuses: TopicStatus[], brief: Brief): Topic[] =>
  brief.topics.filter(topic => {
    if (topic.level !== 'required') return false
    const status = statuses.find(one => one.id === topic.id)
    return status === undefined || !(status.skipped || status.state === 'covered')
  })
