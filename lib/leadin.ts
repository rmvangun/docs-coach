// Lead-ins: a paragraph that points at a block that is not there yet, such
// as "To install the plugin, run:". The editor offers the matching block of
// code or Mermaid diagram from the brief as a ghost under that paragraph.
// The block is a verbatim part of a repository file, and the match is made
// from the words of the paragraph and the topics of the brief, with no
// model call.

import { codeBlock, mermaidBlock } from './brief'
import type { Brief, Topic } from './types'

export type LeadIn = {
  topicId: string
  kind: 'code' | 'mermaid'
  // The paragraph that leads in to the block.
  start: number
  end: number
  // Where the block goes, the text that goes in, and where the caret goes.
  at: number
  insert: string
  anchor: number
  // The block as Markdown, for the ghost.
  block: string
}

type Block = { start: number; end: number; text: string; kind: 'prose' | 'fence' | 'heading' }

const FENCE = /^\s*(```|~~~)/
const HEADING = /^#{1,6}\s/

// Splits `doc` into blocks: paragraphs, fenced blocks, and heading lines.
export const blocksOf = (doc: string): Block[] => {
  const blocks: Block[] = []
  let open: Block | undefined
  let isFenced = false
  let offset = 0
  for (const line of doc.split('\n')) {
    const end = offset + line.length
    if (isFenced) {
      if (open !== undefined) open.end = end
      if (FENCE.test(line)) {
        isFenced = false
        open = undefined
      }
    } else if (FENCE.test(line)) {
      isFenced = true
      open = { start: offset, end, text: '', kind: 'fence' }
      blocks.push(open)
    } else if (line.trim() === '') {
      open = undefined
    } else if (HEADING.test(line)) {
      open = undefined
      blocks.push({ start: offset, end, text: line, kind: 'heading' })
    } else if (open === undefined) {
      open = { start: offset, end, text: line, kind: 'prose' }
      blocks.push(open)
    } else {
      open.end = end
    }
    offset = end + 1
  }
  for (const block of blocks) block.text = doc.slice(block.start, block.end)
  return blocks
}

// Words that carry no topic.
const STOP = new Set(
  'the a an to of and or in on for with this that it its is are be you your can will then here there as at by from now so if we our just also below following example instance like follows shown'.split(
    ' ',
  ),
)

// A word reduced to a stem, so that "install", "installing" and
// "installation" match.
const stem = (word: string): string => {
  const base = word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const cut = base.replace(/(ation|ing|ed|es|s)$/, '')
  return (cut.length >= 3 ? cut : base).replace(/([^aeiou])\1$/, '$1')
}

const stemsOf = (text: string): Set<string> =>
  new Set(
    text
      .split(/[^\p{L}\p{N}]+/u)
      .filter(word => word.length >= 3 && !STOP.has(word.toLowerCase()))
      .map(stem)
      .filter(word => word.length >= 3),
  )

const DIAGRAM = /\b(diagram|flow|flowchart|sequence|architecture|graph|chart|how it works|overview)\b/i

// The end of a paragraph that leads in to a block. A colon always does. A
// comma, or a phrase such as "run" or "as shown below", does when the
// person has left the paragraph.
const COLON = /:\s*$/
const SOFT = /(,|\b(run|runs|execute|type|enter|below|following|as follows|for example|for instance|like this|looks like this|e\.g\.))[.:,]?\s*$/i

// The last sentence of a paragraph, with the one before it when the last is
// short.
const lastSentences = (text: string): string => {
  const parts = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/)
  const last = parts[parts.length - 1] ?? ''
  return last.split(' ').length < 4 && parts.length > 1 ? `${parts[parts.length - 2]} ${last}` : last
}

const hitsOf = (lead: Set<string>, text: string): number => {
  let hits = 0
  for (const one of stemsOf(text)) if (lead.has(one)) hits += 1
  return hits
}

const scoreOf = (lead: Set<string>, topic: Topic): number => {
  const title = hitsOf(lead, `${topic.title} ${topic.heading ?? ''}`)
  const facts = hitsOf(lead, [...topic.facts ?? [], topic.ask ?? ''].join(' '))
  const code = hitsOf(lead, `${topic.code?.text ?? ''} ${topic.mermaid ?? ''}`)
  if (title === 0 && facts < 2) return 0
  return title * 3 + facts + code
}

// Gives the block to offer under a paragraph of `doc` that leads in to it,
// or undefined. Only a paragraph that ends its section is a lead-in: the
// draft has nothing after it, or a heading. The one nearest the caret wins.
// `skipped` holds the ids of the topics that the person marked as not
// needed.
export const leadInFor = (brief: Brief, skipped: ReadonlySet<string>, doc: string, head: number): LeadIn | undefined => {
  const blocks = blocksOf(doc)
  let best: { lead: LeadIn; distance: number } | undefined
  blocks.forEach((block, index) => {
    const next = blocks[index + 1]
    if (block.kind !== 'prose' || (next !== undefined && next.kind !== 'heading')) return
    if (/^\s*[|>]/.test(block.text)) return
    const isInside = head >= block.start && head <= block.end
    const isLeadIn = COLON.test(block.text) || (!isInside && SOFT.test(block.text))
    if (!isLeadIn) return
    const lead = stemsOf(lastSentences(block.text))
    const wantsDiagram = DIAGRAM.test(lastSentences(block.text))
    const scored: { topic: Topic; kind: 'code' | 'mermaid'; score: number }[] = []
    for (const topic of brief.topics) {
      if (skipped.has(topic.id)) continue
      const kind: 'code' | 'mermaid' | undefined =
        wantsDiagram && topic.mermaid !== undefined ? 'mermaid' : topic.code !== undefined ? 'code' : topic.mermaid !== undefined ? 'mermaid' : undefined
      if (kind === undefined) continue
      if (kind === 'code' ? doc.includes(topic.code?.text ?? '') : doc.includes(topic.mermaid ?? '')) continue
      const score = scoreOf(lead, topic)
      if (score > 0) scored.push({ topic, kind, score })
    }
    scored.sort((a, b) => b.score - a.score)
    const [top, second] = scored
    if (top === undefined || (second !== undefined && second.score === top.score)) return
    const text = top.kind === 'code' ? top.topic.code : undefined
    const block_ = top.kind === 'code' && text !== undefined ? codeBlock(text) : mermaidBlock(top.topic.mermaid ?? '')
    const place = placeFor(doc, block.end, block_)
    const distance = head < block.start ? block.start - head : head > place.at ? head - place.at : 0
    const lead_: LeadIn = { topicId: top.topic.id, kind: top.kind, start: block.start, end: block.end, block: block_, ...place }
    if (best === undefined || distance < best.distance) best = { lead: lead_, distance }
  })
  return best?.lead
}

// Gives the place and the text for a block under the paragraph that ends at
// `end`. The text adds the blank lines that keep the block apart from its
// neighbors.
const placeFor = (doc: string, end: number, block: string): { at: number; insert: string; anchor: number } => {
  const gap = /^\n{0,2}/.exec(doc.slice(end))?.[0].length ?? 0
  const at = end + gap
  const rest = doc.slice(at)
  const before = '\n'.repeat(2 - gap)
  const after = rest.trim() === '' || rest.startsWith('\n') ? '\n' : '\n\n'
  return { at, insert: before + block + after, anchor: at + before.length + block.length + 1 }
}

// True when the caret is in the lead-in paragraph or in the gap under it.
export const isCaretNear = (lead: LeadIn, head: number): boolean => head >= lead.start && head <= lead.at
