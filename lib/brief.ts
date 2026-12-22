// The brief: the list of topics that the main session builds from the
// repository and gives to the editor. This module checks its shape and
// builds the text blocks that the editor offers.

import { isUrl, readLinks } from './links'
import { MAX_TEMPLATE_HEADINGS } from './template'
import type { Brief, Code, Level, RelatedRepo, Template, Topic } from './types'

export const MAX_TOPICS = 12
export const MAX_FACTS = 6
export const MAX_KNOWN_LINKS = 40
export const MAX_REPOS = 8
export const MAX_ANSWER_CHARS = 200
export const MAX_CODE_LINES = 40
export const MAX_CODE_CHARS = 2000

// The first word of a Mermaid diagram.
const DIAGRAM = /^(graph|flowchart|sequenceDiagram|classDiagram|stateDiagram(-v2)?|erDiagram|journey|gantt|pie|gitGraph|mindmap|timeline|quadrantChart|requirementDiagram|C4Context|C4Container|C4Component|C4Dynamic|C4Deployment|sankey-beta|xychart-beta|block-beta|architecture-beta)\b/

const HEADING = /^#{1,4} \S.{0,78}$/
const LANG = /^[a-z0-9+#-]{0,20}$/i
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/
const REPO_NAME = /^[A-Za-z0-9][\w.-]{0,39}$/

// The fields of the brief that hold the answers of the person.
const ANSWERS = ['kind', 'reader', 'goal', 'scope', 'voice'] as const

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
  let template: Template | undefined
  if (input.template !== undefined) {
    const checked = parseTemplate(input.template)
    if (typeof checked === 'string') return bad(checked)
    template = checked
  }
  let links: Brief['links']
  if (input.links !== undefined) {
    if (!Array.isArray(input.links) || input.links.length > MAX_KNOWN_LINKS) {
      return bad(`\`brief.links\` must be a list of at most ${MAX_KNOWN_LINKS} entries.`)
    }
    const read = readLinks(input.links, MAX_KNOWN_LINKS).filter(one => isUrl(one.url))
    if (read.length !== input.links.length) return bad('`brief.links` must hold `text` (1 to 6 words) and an `https` `url`.')
    links = read
  }
  let repos: RelatedRepo[] | undefined
  if (input.repos !== undefined) {
    if (!Array.isArray(input.repos) || input.repos.length > MAX_REPOS) {
      return bad(`\`brief.repos\` must be a list of at most ${MAX_REPOS} entries.`)
    }
    repos = []
    for (const raw of input.repos) {
      if (!isRecord(raw) || typeof raw.name !== 'string' || !REPO_NAME.test(raw.name)) {
        return bad('Each entry of `brief.repos` must have a `name` of letters, digits, `.`, `_`, and `-`.')
      }
      if (typeof raw.path !== 'string' || raw.path.trim() === '' || raw.path.length > 300 || /[\r\n]/.test(raw.path)) {
        return bad(`\`brief.repos\`: the \`path\` of ${raw.name} must be a folder path.`)
      }
      if (repos.some(one => one.name === raw.name)) return bad(`\`brief.repos\` names ${raw.name} two times.`)
      repos.push({ name: raw.name, path: raw.path.trim() })
    }
  }
  if (input.web !== undefined && typeof input.web !== 'boolean') return bad('`brief.web` must be true or false.')
  const answers: Pick<Brief, (typeof ANSWERS)[number]> = {}
  for (const name of ANSWERS) {
    const value = input[name]
    if (value === undefined) continue
    if (typeof value !== 'string' || value.trim() === '' || value.length > MAX_ANSWER_CHARS || /[\r\n]/.test(value)) {
      return bad(`\`brief.${name}\` must be one line of 1 to ${MAX_ANSWER_CHARS} characters.`)
    }
    answers[name] = value.trim()
  }
  if (input.topics.length === 0) return bad('`brief.topics` is empty.')
  if (input.topics.length > MAX_TOPICS) return bad(`\`brief.topics\` has more than ${MAX_TOPICS} topics.`)
  const topics: Topic[] = []
  for (const [index, raw] of input.topics.entries()) {
    const at = `topic ${index + 1}`
    if (!isRecord(raw)) return bad(`${at} is not an object.`)
    const { title, source, level, facts, heading, code, mermaid, ask } = raw
    if (typeof title !== 'string' || title.trim() === '' || title.length > 80) {
      return bad(`${at}: \`title\` must be 1 to 80 characters.`)
    }
    if (source !== undefined && (typeof source !== 'string' || source.trim() === '' || source.length > 300)) {
      return bad(`${at}: \`source\` must be a file path.`)
    }
    if (source === undefined && (code !== undefined || mermaid !== undefined)) {
      return bad(`${at}: a topic with \`code\` or \`mermaid\` must have a \`source\`.`)
    }
    if (level !== 'required' && level !== 'suggested') {
      return bad(`${at}: \`level\` must be "required" or "suggested".`)
    }
    const id = typeof raw.id === 'string' ? raw.id : slug(title)
    if (!ID.test(id)) return bad(`${at}: \`id\` must be lower case letters, digits, and "-".`)
    if (topics.some(one => one.id === id)) return bad(`${at}: the id "${id}" is not unique.`)
    const found: Topic = { id, title: title.trim(), level: level as Level, facts: [] }
    if (source !== undefined) found.source = source.trim()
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
      if (template !== undefined && template.headings.length > 0 && !template.headings.includes(heading)) {
        return bad(`${at}: \`heading\` "${heading}" is not a section of the template ${template.source}.`)
      }
      found.heading = heading
    }
    if (code !== undefined) {
      const checked = parseCode(code)
      if (typeof checked === 'string') return bad(`${at}: ${checked}`)
      found.code = checked
    }
    if (mermaid !== undefined) {
      const checked = parseMermaid(mermaid)
      if ('reason' in checked) return bad(`${at}: ${checked.reason}`)
      if (template !== undefined && template.headings.length > 0) {
        if (found.heading === undefined || !template.diagrams.includes(found.heading)) {
          return bad(`${at}: the template ${template.source} has no diagram in the section of this topic.`)
        }
      }
      found.mermaid = checked.text
    }
    if (ask !== undefined) {
      if (typeof ask !== 'string' || ask.length === 0 || ask.length > 200) {
        return bad(`${at}: \`ask\` must be 1 to 200 characters.`)
      }
      found.ask = ask
    }
    topics.push(found)
  }
  if (template !== undefined && template.headings.length > 0) topics.sort((a, b) => placeOf(template, a) - placeOf(template, b))
  const brief: Brief = { topics, ...answers }
  if (template !== undefined) brief.template = template
  if (links !== undefined && links.length > 0) brief.links = links
  if (repos !== undefined && repos.length > 0) brief.repos = repos
  if (input.web === true) brief.web = true
  return { isValid: true, brief }
}

// Where a topic goes in the template: the place of its header. A topic with
// no header of the template goes last. The sort is stable.
const placeOf = (template: Template, topic: Topic): number => {
  const at = topic.heading === undefined ? -1 : template.headings.indexOf(topic.heading)
  return at < 0 ? template.headings.length : at
}

// The hooks module reads `headings` and `diagrams` from the file. A brief
// from the session may hold only `source`.
const parseTemplate = (value: unknown): Template | string => {
  if (!isRecord(value) || typeof value.source !== 'string' || value.source.trim() === '' || value.source.length > 300) {
    return '`brief.template.source` must be a file path.'
  }
  const headings = value.headings ?? []
  const diagrams = value.diagrams ?? []
  const isList = (list: unknown): list is string[] =>
    Array.isArray(list) && list.length <= MAX_TEMPLATE_HEADINGS && list.every(one => typeof one === 'string' && HEADING.test(one))
  if (!isList(headings) || !isList(diagrams) || !diagrams.every(one => headings.includes(one))) {
    return '`brief.template` has a list of headers that is not valid.'
  }
  return { source: value.source.trim(), headings, diagrams }
}

// Gives the text of the diagram, or the reason that it is not valid.
const parseMermaid = (value: unknown): { text: string } | { reason: string } => {
  if (typeof value !== 'string') return { reason: '`mermaid` must be a string.' }
  const text = value.replace(/\r\n/g, '\n').replace(/^\n+|\n+$/g, '')
  if (text.trim() === '') return { reason: '`mermaid` is empty.' }
  if (text.length > MAX_CODE_CHARS || text.split('\n').length > MAX_CODE_LINES) {
    return { reason: `\`mermaid\` is longer than ${MAX_CODE_LINES} lines or ${MAX_CODE_CHARS} characters.` }
  }
  if (text.includes('```') || text.includes('~~~')) return { reason: '`mermaid` has a code fence.' }
  const first = text.split('\n').find(line => line.trim() !== '' && !line.trim().startsWith('%%'))
  if (first === undefined || !DIAGRAM.test(first.trim())) {
    return { reason: '`mermaid` does not start with a diagram type, such as `flowchart TD`.' }
  }
  return { text }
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

// The words that a diagram shows: node and edge labels, quoted text, the
// names of the actors of a sequence diagram, and the text of its messages.
// An id with no label, such as `A` in `A --> B`, shows no word.
export const diagramLabels = (text: string): string[] => {
  const labels: string[] = []
  const add = (raw: string | undefined): void => {
    const label = raw?.replace(/<br\s*\/?>/gi, ' ').replace(/[\s"'`]+/g, ' ').trim()
    if (label !== undefined && label !== '') labels.push(label)
  }
  for (const line of text.split('\n')) {
    if (line.trim().startsWith('%%')) continue
    for (const found of line.matchAll(/"([^"]*)"|\[+([^\]]*)\]+|\(+([^)]*)\)+|\{+([^}]*)\}+|\|([^|]*)\|/g)) add(found[1] ?? found[2] ?? found[3] ?? found[4] ?? found[5])
    const actor = /^\s*(?:participant|actor)\s+(\S+)(?:\s+as\s+(.+))?$/.exec(line)
    if (actor !== null) add(actor[2] ?? actor[1])
    const message = /^\s*\S+\s*(?:-->>|->>|--x|-x|--\)|-\)|-->|->)\s*[+-]?\S+\s*:\s*(.+)$/.exec(line)
    if (message !== null) add(message[1])
  }
  return labels
}

// True when each label of the diagram is a part of `source`, in any case.
export const isDrawnFrom = (diagram: string, source: string): boolean => {
  const base = squash(source).toLowerCase().replace(/\s+/g, ' ')
  return diagramLabels(diagram).every(label => base.includes(label.toLowerCase()))
}

export const codeBlock = (code: Code): string => `\`\`\`${code.lang}\n${code.text}\n\`\`\``

export const mermaidBlock = (text: string): string => `\`\`\`mermaid\n${text}\n\`\`\``

// The parts of a topic that the editor can offer, as Markdown.
export type Parts = { heading?: string; mermaid?: string; code?: string }

// The parts of `topic` that `doc` does not hold yet.
export const missingParts = (topic: Topic, doc: string): Parts => {
  const parts: Parts = {}
  if (topic.heading !== undefined && !hasHeading(doc, topic.heading)) parts.heading = topic.heading
  if (topic.mermaid !== undefined && !doc.includes(topic.mermaid)) parts.mermaid = mermaidBlock(topic.mermaid)
  if (topic.code !== undefined && !doc.includes(topic.code.text)) parts.code = codeBlock(topic.code)
  return parts
}

// True when a line of `doc` is `heading`, in the same level and words.
export const hasHeading = (doc: string, heading: string): boolean =>
  doc.split('\n').some(line => line.trim() === heading.trim())

// The text that the editor puts at the end of `doc` for `parts`. It adds
// the blank lines that keep the block apart from the text above.
export const insertionFor = (doc: string, parts: Parts): string => {
  const blocks = [parts.heading, parts.mermaid, parts.code].filter((one): one is string => one !== undefined)
  if (blocks.length === 0) return ''
  const body = blocks.join('\n\n') + '\n'
  if (doc === '') return body
  if (doc.endsWith('\n\n')) return body
  return (doc.endsWith('\n') ? '\n' : '\n\n') + body
}
