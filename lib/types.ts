// Types that the hooks module, the editor server, and the editor share.

export type Level = 'required' | 'suggested'

// A block of code that the repository holds. `text` is a verbatim part of
// the topic's source file.
export type Code = { lang: string; text: string }

// One thing that the doc has to tell the reader.
export type Topic = {
  id: string
  title: string
  // The repository file that holds the facts of the topic.
  source: string
  level: Level
  // Short facts from the source. The coach checks details against them.
  facts: string[]
  // A section header that the person can insert, such as `## Install`.
  heading?: string
  code?: Code
  // The question to ask. When it is absent, the coach asks from the title.
  ask?: string
}

export type Brief = { topics: Topic[] }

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

// A note on the draft. `from` to `to` is the sentence that the note is
// about. `qFrom` to `qTo` is the quoted words inside that sentence.
export type Note = {
  id: string
  text: string
  quote: string
  from: number
  to: number
  qFrom: number
  qTo: number
}

export type Link = { text: string; url: string }
