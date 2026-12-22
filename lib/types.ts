// Types that the hooks module, the editor server, and the editor share.

export type Level = 'required' | 'suggested'

// A block of code that the repository holds. `text` is a verbatim part of
// the topic's source file.
export type Code = { lang: string; text: string }

// One thing that the doc has to tell the reader.
export type Topic = {
  id: string
  title: string
  // The repository file that holds the facts of the topic. A topic without
  // one holds facts that the person gave, and it has no code and no diagram.
  source?: string
  level: Level
  // Short facts from the source. The coach checks details against them.
  facts: string[]
  // A section header that the person can insert, such as `## Install`.
  heading?: string
  code?: Code
  // The source text of a Mermaid diagram, without the fence. The editor
  // offers it as a `mermaid` block when the template has a diagram in the
  // same section.
  mermaid?: string
  // The question to ask. When it is absent, the coach asks from the title.
  ask?: string
}

// The example doc or format that the doc follows. `source` is a repository
// file. `headings` are its section headers (levels 2 to 4) in order, and
// `diagrams` are the headers of the sections that hold a `mermaid` block.
// The hooks module reads both from the file.
export type Template = { source: string; headings: string[]; diagrams: string[] }

// A name that the research pass knows a URL for. The editor offers it as a
// link when the person writes the name.
export type KnownLink = { text: string; url: string }

// A repository that the doc tells facts about, other than its own. `path`
// is a folder in a working folder of the session. The research pass reads
// it to check what the person wrote.
export type RelatedRepo = { name: string; path: string }

// The last five fields are the answers that the person gave before the
// research. `kind` is the kind of text, such as a how-to or a blog post.
// `reader` is who reads the doc and what they know. `goal` is what the
// reader does next. `scope` is what the doc leaves out. `voice` is how the
// text sounds. Each is one line.
export type Brief = {
  topics: Topic[]
  template?: Template
  links?: KnownLink[]
  // The related repositories that the research pass may read.
  repos?: RelatedRepo[]
  // True when the person allowed the research pass to search the web.
  web?: boolean
  kind?: string
  reader?: string
  goal?: string
  scope?: string
  voice?: string
}

// How much of a topic the draft holds.
export type CoverState = 'open' | 'partly' | 'covered' | 'check'

export type TopicStatus = {
  id: string
  state: CoverState
  // The person marked the topic as not needed.
  skipped: boolean
  // The draft holds the topic's header, and the check found no more.
  headingAdded: boolean
  // For `check`: the fact that the text seems to contradict.
  detail: string
}

export type QuestionState = 'open' | 'answered' | 'skipped'

export type Question = { id: string; topicId: string; text: string; state: QuestionState }

// What is wrong with a sentence. Only `long` and `run-on` may come with a
// rephrase.
export type NoteKind = 'long' | 'run-on' | 'word' | 'passive' | 'vague' | 'claim' | 'other'

// A note on the draft. `from` to `to` is the sentence that the note is
// about. `qFrom` to `qTo` is the quoted words inside that sentence.
// `rephrase` is a replacement for that whole sentence. The editor shows it
// as a ghost block, and the accept key applies it.
export type Note = {
  id: string
  text: string
  quote: string
  from: number
  to: number
  qFrom: number
  qTo: number
  rephrase?: string
  // For a stale block of code: the block as its source file has it now,
  // from its opening fence to its closing fence. `from` to `to` is the
  // block as the draft holds it.
  refresh?: string
  kind?: NoteKind
}

export type Link = { text: string; url: string }
