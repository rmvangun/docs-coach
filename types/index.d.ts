// The values that the writing-coach plugin keeps in `$.state`.

// A note that the coach caret stops on.
export type Note = {
  id: string
  // The span of the note, as offsets in the section text.
  from: number
  to: number
  text: string
  // Replacement text for the span. The accept key applies it.
  fix?: string
  // A question that asks Ryan to write more. The go key opens a line for
  // the answer after the sentence.
  ask?: string
}

export type DraftSection = {
  heading: string
  body: string
  // One provenance letter for each character of `body`: `t` typed, `d`
  // dictated, `c` corrected, `-` text that the file held before.
  kinds: string
}

export type Draft = {
  // The path as Ryan or the model gave it.
  path: string
  // The absolute path. It is under one of the session's working folders.
  abs: string
  sections: DraftSection[]
  // The index of the section in the editor.
  current: number
  // A new value makes the editor load the current section again.
  generation: number
  // The id of the last editor event that the hooks module took in.
  ack: number
  // The fact sheet and the source folders that `write_open` got. `/write`
  // gives none.
  facts: string
  sources: string[]
  // The note that the coach caret reads to. Null until the check gives one.
  note: Note | null
  // The gray question that shows after the end of the text.
  question: string | null
  // True when the pane asks for the whole window.
  isFull: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'writing-coach': { draft: Shaped<Draft | null> }
  }
}
