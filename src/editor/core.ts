// The editor core: the rules that make the editor a place where the person
// writes. It has no DOM code at load, so that a Node test can run it with
// the real CodeMirror state and history.
//
// - A filter refuses each change that the person did not type, except the
//   two that the plugin may make: the scaffold that the person accepted,
//   and a link.
// - The ghost block shows the section header, the Mermaid diagram, and the
//   code that the repository holds. It is not in the text until the person accepts it.
// - The notes sit in the margin of the sentence they are about. An edit of
//   that sentence removes the note.

import { isolateHistory } from '@codemirror/commands'
import {
  Annotation,
  EditorState,
  StateEffect,
  StateField,
  Transaction,
  type TransactionSpec,
} from '@codemirror/state'
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view'

import { ghostDom, themeField } from './preview'
import { linkEdits, type Edit } from '../../lib/links'
import { addNote, dismissNote, stepNotes, type Delta } from '../../lib/notes'
import { classifyEdit } from '../../lib/rules'
import { offerFor, offerText, type Offer } from '../../lib/scaffold'
import { nextQuestion } from '../../lib/questions'
import type { Theme } from './diagram'
import type { Brief, Note, Question, TopicStatus } from '../../lib/types'

// ---- the marks of the plugin's own changes ------------------------------

export type Mark = 'scaffold' | 'link' | 'load'
export const markOf = Annotation.define<Mark>()

// ---- the model: the brief and the state of its topics -------------------

export type Model = { brief: Brief; statuses: TopicStatus[]; skippedQuestions: string[] }

export const setModel = StateEffect.define<Model>()

const emptyModel: Model = { brief: { topics: [] }, statuses: [], skippedQuestions: [] }

export const modelField = StateField.define<Model>({
  create: () => emptyModel,
  update(model, tr) {
    for (const effect of tr.effects) if (effect.is(setModel)) return effect.value
    return model
  },
})

// ---- the blocks that the accept key inserted -----------------------------

export const setScaffolds = StateEffect.define<string[]>()

// The text of each block that the accept key inserted and that is still
// whole in the draft. Undo or an edit inside a block removes it from the
// list, and the block then counts as the person's text.
export const scaffoldsField = StateField.define<string[]>({
  create: () => [],
  update(list, tr) {
    let next = list
    for (const effect of tr.effects) if (effect.is(setScaffolds)) next = effect.value
    if (!tr.docChanged) return next
    if (tr.annotation(markOf) === 'scaffold') {
      tr.changes.iterChanges((_fromA, _toA, _fromB, _toB, inserted) => {
        next = [...next, inserted.toString()]
      })
    }
    const doc = tr.newDoc.toString()
    const kept = next.filter(text => doc.includes(text))
    return kept.length === next.length ? next : kept
  },
})

export const questionOf = (state: EditorState): Question | undefined => {
  const model = state.field(modelField)
  return nextQuestion(model.brief, model.statuses, model.skippedQuestions)
}

// ---- the ghost block -----------------------------------------------------

export type Ghost = { offer: Offer; text: string }

// Gives the scaffold that the editor offers now: the header and the code
// that the draft lacks for the topic of the current question.
export const ghostOf = (state: EditorState): Ghost | undefined => {
  const question = questionOf(state)
  if (question === undefined) return undefined
  const topic = state.field(modelField).brief.topics.find(one => one.id === question.topicId)
  const doc = state.doc.toString()
  const offer = offerFor(topic, doc)
  return offer === undefined ? undefined : { offer, text: offerText(offer, doc) }
}

// True after the person clicked the ghost block once.
export const selectGhost = StateEffect.define<boolean>()

export const ghostSelected = StateField.define<boolean>({
  create: () => false,
  update(isSelected, tr) {
    for (const effect of tr.effects) if (effect.is(selectGhost)) return effect.value
    return tr.docChanged ? false : isSelected
  },
})

class GhostWidget extends WidgetType {
  constructor(
    readonly text: string,
    readonly isSelected: boolean,
    readonly theme: Theme,
  ) {
    super()
  }

  eq(other: GhostWidget): boolean {
    return other.text === this.text && other.isSelected === this.isSelected && other.theme === this.theme
  }

  toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('div')
    box.className = this.isSelected ? 'ghost ghost-selected' : 'ghost'
    box.setAttribute('role', 'button')
    box.setAttribute('aria-label', 'Suggested block from the repository. Press Tab to add it.')
    const code = ghostDom(this.text, this.theme, () => view.requestMeasure())
    const hint = document.createElement('div')
    hint.className = 'ghost-hint'
    hint.textContent = this.isSelected ? 'Press Tab or click again to add this to your draft.' : 'From the repository. Click to select.'
    box.append(code, hint)
    return box
  }

  ignoreEvent(): boolean {
    return false
  }
}

export const ghostDecorations = StateField.define<DecorationSet>({
  create: state => buildGhost(state),
  update: (old, tr) => (tr.docChanged || tr.effects.length > 0 ? buildGhost(tr.state) : old),
  provide: field => EditorView.decorations.from(field),
})

const buildGhost = (state: EditorState): DecorationSet => {
  const ghost = ghostOf(state)
  if (ghost === undefined) return Decoration.none
  const widget = new GhostWidget(ghost.text, state.field(ghostSelected), state.field(themeField, false) ?? 'light')
  return Decoration.set([Decoration.widget({ widget, block: true, side: 1 }).range(state.doc.length)])
}

// Gives the transaction that adds the offered block at the end of the
// draft, as one step that one undo removes.
export const scaffoldSpec = (state: EditorState): TransactionSpec | undefined => {
  const ghost = ghostOf(state)
  if (ghost === undefined) return undefined
  const end = state.doc.length
  return {
    changes: { from: end, insert: ghost.text },
    selection: { anchor: end + ghost.text.length },
    annotations: [markOf.of('scaffold'), Transaction.userEvent.of('input.scaffold'), isolateHistory.of('full')],
    scrollIntoView: true,
  }
}

export const acceptScaffold = (view: EditorView): boolean => {
  const spec = scaffoldSpec(view.state)
  if (spec === undefined) return false
  view.dispatch(spec)
  return true
}

// Gives the transaction that turns `from`..`to` into a link, as one step
// that one undo removes.
export const linkSpec = (from: number, to: number, url: string): TransactionSpec => ({
  changes: linkEdits(from, to, url),
  annotations: [markOf.of('link'), isolateHistory.of('full')],
})

// ---- the filter ----------------------------------------------------------

export type Refuse = (reason: string) => void

const editsOf = (tr: Transaction): Edit[] => {
  const edits: Edit[] = []
  tr.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    edits.push({ from, to, insert: inserted.toString() })
  })
  return edits
}

// A paste, a drop, and a cut are each their own undo step, so that one undo
// removes the whole paste even when the person types right after it.
const ownStep = EditorState.transactionExtender.of(tr =>
  tr.docChanged && /^(input\.paste|input\.drop|move\.drop|delete\.cut)/.test(tr.annotation(Transaction.userEvent) ?? '')
    ? { annotations: isolateHistory.of('full') }
    : null,
)

// The filter. `onRefuse` gets the reason, to show to the person.
export const editRules = (onRefuse: Refuse) => [
  ownStep,
  EditorState.transactionFilter.of(tr => {
    if (!tr.docChanged) return tr
    const mark = tr.annotation(markOf)
    const needsBefore = mark === 'scaffold' || mark === 'link'
    const offered = mark === 'scaffold' ? ghostOf(tr.startState)?.text : undefined
    const verdict = classifyEdit(
      {
        event: tr.annotation(Transaction.userEvent),
        ...(mark === undefined ? {} : { mark }),
        edits: editsOf(tr),
        before: needsBefore ? tr.startState.doc.toString() : '',
      },
      offered,
    )
    if (verdict.isAllowed) return tr
    onRefuse(verdict.reason)
    return []
  }),
]

// ---- the notes -----------------------------------------------------------

export const addNoteEffect = StateEffect.define<Note>()
export const dismissNoteEffect = StateEffect.define<string>()

const deltasOf = (tr: Transaction): Delta[] => {
  const deltas: Delta[] = []
  tr.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    deltas.push({ from, to, length: inserted.length })
  })
  return deltas
}

export const notesField = StateField.define<Note[]>({
  create: () => [],
  update(notes, tr) {
    let next = tr.docChanged ? stepNotes(notes, deltasOf(tr)) : notes
    for (const effect of tr.effects) {
      if (effect.is(addNoteEffect)) next = addNote(next, effect.value)
      if (effect.is(dismissNoteEffect)) next = dismissNote(next, effect.value)
    }
    return next
  },
  provide: field =>
    EditorView.decorations.from(field, notes =>
      Decoration.set(
        notes
          .filter(note => note.qTo > note.qFrom)
          .map(note => Decoration.mark({ class: 'cm-note-quote', attributes: { 'data-note': note.id } }).range(note.qFrom, note.qTo)),
        true,
      ),
    ),
})
