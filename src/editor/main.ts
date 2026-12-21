// The editor page. It builds the editor on the left and the coach column
// on the right. The page reads and writes only through the editor server.
// It never writes to the document file by itself: the Save button asks the
// plugin to do it.

import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { syntaxHighlighting } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView, drawSelection, keymap } from '@codemirror/view'

import { codeColors, markdownLanguage } from './languages'
import { preview, setTheme } from './preview'
import { grammar } from './grammar'
import { spelling } from './spelling'
import { applyReview, type ReviewReply } from './review'
import {
  acceptScaffold,
  dismissNoteEffect,
  editRules,
  ghostDecorations,
  ghostOf,
  ghostSelected,
  scaffoldsField,
  setScaffolds,
  modelField,
  notesField,
  questionOf,
  selectGhost,
  setModel,
  type Model,
} from './core'
import { label, isComplete, missingSections, remaining } from '../../lib/coverage'
import { Tracker } from '../../lib/tracker'
import type { TopicStatus } from '../../lib/types'

const params = new URLSearchParams(location.search)
const token = params.get('t') ?? ''
const doc = params.get('d') ?? ''
const api = (path: string): string => `${path}?t=${encodeURIComponent(token)}&d=${encodeURIComponent(doc)}`

const byId = (id: string): HTMLElement => {
  const found = document.getElementById(id)
  if (found === null) throw new Error(`The page has no #${id}.`)
  return found
}

const el = (tag: string, className?: string, text?: string): HTMLElement => {
  const node = document.createElement(tag)
  if (className !== undefined) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

const button = (text: string, onClick: () => void, className = 'btn'): HTMLButtonElement => {
  const node = el('button', className, text) as HTMLButtonElement
  node.type = 'button'
  node.addEventListener('click', onClick)
  return node
}

const post = async (path: string, body: unknown): Promise<Record<string, unknown>> => {
  const reply = await fetch(api(path), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!reply.ok) throw new Error(`The server answered ${reply.status}.`)
  return (await reply.json()) as Record<string, unknown>
}

type DocState = {
  path: string
  text: string
  brief: Model['brief']
  statuses: TopicStatus[]
  skippedQuestions: string[]
  scaffolds?: string[]
  isSaved: boolean
}

// ---- the state of the page ----------------------------------------------

let message = ''
let isSaved = true
let isDirty = false
let isBusy = false
let problem = ''
let view: EditorView

const tracker = new Tracker()
let pendingReview: { reply: ReviewReply } | undefined

const setMessage = (text: string): void => {
  message = text
  renderStatus()
}

const modelOf = (): Model => view.state.field(modelField)

const setStatuses = (statuses: TopicStatus[]): void => {
  view.dispatch({ effects: setModel.of({ ...modelOf(), statuses }) })
}

// ---- saving the draft copy and the file ----------------------------------

let draftTimer: number | undefined
let isSending = false

const sendText = async (): Promise<void> => {
  if (isSending) {
    isDirty = true
    return
  }
  isSending = true
  isDirty = false
  try {
    const reply = await post('/api/text', { text: view.state.doc.toString(), scaffolds: view.state.field(scaffoldsField) })
    if (Array.isArray(reply.statuses)) setStatuses(reply.statuses as TopicStatus[])
    problem = ''
  } catch {
    problem = 'The editor cannot reach the server. Your text stays on this page.'
    isDirty = true
  } finally {
    isSending = false
    renderStatus()
    if (isDirty) draftTimer = window.setTimeout(() => void sendText(), 1000)
  }
}

const queueText = (): void => {
  isSaved = false
  if (draftTimer !== undefined) window.clearTimeout(draftTimer)
  draftTimer = window.setTimeout(() => void sendText(), 500)
}

const saveFile = async (): Promise<void> => {
  setMessage('Saving to the file...')
  try {
    const result = await post('/api/save', { text: view.state.doc.toString() })
    if (result.ok === true) {
      isSaved = true
      setMessage('Saved to the file.')
    } else {
      setMessage(`The file was not saved. ${String(result.error ?? '')}`)
    }
  } catch {
    setMessage('The file was not saved. The server did not answer.')
  }
}

// ---- the coach column ----------------------------------------------------

const renderStatus = (): void => {
  const node = byId('status')
  node.textContent = problem !== '' ? problem : message !== '' ? message : isBusy ? 'The coach is reading.' : ''
  byId('save').textContent = isSaved ? 'Saved' : 'Save to file'
}

const renderQuestion = (): void => {
  const box = byId('question')
  box.replaceChildren()
  const question = questionOf(view.state)
  const model = modelOf()
  if (question === undefined) {
    box.append(el('h2', 'cap', 'Question'))
    box.append(el('p', undefined, model.brief.topics.length === 0 ? 'Waiting for the research.' : 'No question is left.'))
    return
  }
  box.append(el('h2', 'cap', 'Question'))
  box.append(el('p', 'question-text', question.text))
  const topic = model.brief.topics.find(one => one.id === question.topicId)
  if (topic !== undefined) box.append(el('p', 'meta', `From ${topic.source}`))
  box.append(
    button('Skip question', () => {
      void post('/api/question', { id: question.id, skipped: true }).then(reply => {
        view.dispatch({ effects: setModel.of({ ...modelOf(), skippedQuestions: reply.skippedQuestions as string[] }) })
      })
    }),
  )
}

const renderCoverage = (): void => {
  const box = byId('coverage')
  box.replaceChildren()
  const model = modelOf()
  box.append(el('h2', 'cap', 'Coverage'))
  const list = el('ul', 'topics')
  for (const topic of model.brief.topics) {
    const status = model.statuses.find(one => one.id === topic.id)
    if (status === undefined) continue
    const row = el('li', `topic state-${status.skipped ? 'skipped' : status.state}`)
    const head = el('div', 'topic-head')
    head.append(el('span', 'topic-title', topic.title), el('span', 'topic-state', label(status)))
    row.append(head)
    row.append(el('div', 'meta', `${topic.level === 'required' ? 'Required' : 'Suggested'} · ${topic.source}`))
    if ((status.state === 'check' || status.state === 'partly') && status.detail !== '' && !status.skipped) {
      const detail = el('div', 'detail')
      detail.append(el('b', '', status.state === 'check' ? 'Check: ' : 'Missing: '), document.createTextNode(status.detail))
      row.append(detail)
    }
    row.append(
      button(status.skipped ? 'Needed' : 'Not needed', () => {
        void post('/api/topic', { id: topic.id, skipped: !status.skipped }).then(reply => {
          setStatuses(reply.statuses as TopicStatus[])
        })
      }, 'btn small'),
    )
    list.append(row)
  }
  box.append(list)
  const gaps = missingSections(model.brief, view.state.doc.toString())
  if (model.brief.template !== undefined) {
    box.append(
      el(
        'p',
        'meta',
        gaps.length === 0
          ? `Every section of the template ${model.brief.template.source} is in the draft.`
          : `Missing from the draft, by the template ${model.brief.template.source}: ${gaps.join(', ')}`,
      ),
    )
  }
  const left = remaining(model.statuses, model.brief)
  box.append(
    el(
      'p',
      isComplete(model.statuses, model.brief) ? 'done' : 'meta',
      model.brief.topics.length === 0
        ? ''
        : isComplete(model.statuses, model.brief)
          ? 'Every required topic is covered or skipped. The draft is complete.'
          : `${left.length} required ${left.length === 1 ? 'topic is' : 'topics are'} still open.`,
    ),
  )
}

const renderNotes = (): void => {
  const box = byId('notes')
  box.replaceChildren()
  const notes = view.state.field(notesField)
  if (notes.length === 0) return
  box.append(el('h2', 'cap', 'Notes'))
  for (const note of notes) {
    const card = el('div', 'note')
    card.append(el('p', undefined, note.text))
    card.append(el('p', 'meta', `About: ${note.quote}`))
    card.append(
      button('Dismiss', () => view.dispatch({ effects: dismissNoteEffect.of(note.id) }), 'btn small'),
    )
    box.append(card)
  }
}

const renderAll = (): void => {
  renderQuestion()
  renderCoverage()
  renderNotes()
  renderStatus()
}

// ---- reviews: notes and links --------------------------------------------

const requestReview = (paragraph: string): void => {
  void post('/api/review', { paragraph, before: '', visible: view.state.field(notesField).length }).then(reply => {
    // The gate refused. Read the paragraph again when the caret leaves it next time.
    if (reply.isAccepted !== true) tracker.forget(paragraph)
  })
}

const tryReply = (): void => {
  if (pendingReview === undefined) return
  const done = applyReview(view, pendingReview.reply, `n${Date.now().toString(36)}`)
  if (done) pendingReview = undefined
}

// ---- start ---------------------------------------------------------------

const refuse = (reason: string): void => setMessage(reason)

const start = async (): Promise<void> => {
  const reply = await fetch(api('/api/doc'))
  if (!reply.ok) {
    byId('status').textContent = 'This document is not open. Ask Claude to open it again.'
    return
  }
  const state = (await reply.json()) as DocState
  byId('path').textContent = state.path
  isSaved = state.isSaved

  const accept = (target: EditorView): boolean => {
    const head = target.state.selection.main.head
    const isSelected = target.state.field(ghostSelected)
    if (ghostOf(target.state) === undefined) return false
    if (!isSelected && head !== target.state.doc.length) return false
    return acceptScaffold(target)
  }

  view = new EditorView({
    parent: byId('editor'),
    state: EditorState.create({
      doc: state.text,
      extensions: [
        modelField,
        scaffoldsField,
        ghostSelected,
        ghostDecorations,
        notesField,
        editRules(refuse),
        history(),
        drawSelection(),
        markdownLanguage(),
        syntaxHighlighting(codeColors),
        preview,
        spelling,
        grammar,
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' }),
        keymap.of([
          { key: 'Tab', run: accept },
          { key: 'Escape', run: target => (target.state.field(ghostSelected) ? (target.dispatch({ effects: selectGhost.of(false) }), true) : false) },
          { key: 'Mod-s', preventDefault: true, run: () => (void saveFile(), true) },
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.domEventHandlers({
          mousedown: (event, target) => {
            const hit = (event.target as HTMLElement).closest('.ghost')
            if (hit === null) return false
            event.preventDefault()
            target.focus()
            if (target.state.field(ghostSelected)) acceptScaffold(target)
            else target.dispatch({ effects: selectGhost.of(true) })
            return true
          },
        }),
        EditorView.updateListener.of(update => {
          if (update.docChanged) {
            message = ''
            let at = 0
            update.changes.iterChangedRanges((_fromA, _toA, _fromB, toB) => {
              at = toB
            })
            tracker.edited(at)
            queueText()
          }
          if (update.docChanged || update.selectionSet) {
            const text = update.state.doc.toString()
            const found = tracker.leave(text, update.state.selection.main.head)
            if (found !== undefined) requestReview(found.paragraph.slice(0, 4000))
            tryReply()
          }
          const before = update.startState
          const changed =
            update.docChanged ||
            before.field(modelField) !== update.state.field(modelField) ||
            before.field(notesField) !== update.state.field(notesField) ||
            before.field(ghostSelected) !== update.state.field(ghostSelected)
          if (changed) renderAll()
        }),
      ],
    }),
  })
  const dark = window.matchMedia('(prefers-color-scheme: dark)')
  const themeOf = (): 'light' | 'dark' => (dark.matches ? 'dark' : 'light')
  dark.addEventListener('change', () => view.dispatch({ effects: setTheme.of(themeOf()) }))
  view.dispatch({
    effects: [setTheme.of(themeOf()), setScaffolds.of(state.scaffolds ?? []), setModel.of({ brief: state.brief, statuses: state.statuses, skippedQuestions: state.skippedQuestions })],
  })
  byId('save').addEventListener('click', () => void saveFile())
  renderAll()
  connect()
}

const connect = (): void => {
  const source = new EventSource(api('/api/events'))
  source.addEventListener('statuses', event => {
    setStatuses((JSON.parse((event as MessageEvent<string>).data) as { statuses: TopicStatus[] }).statuses)
  })
  source.addEventListener('state', event => {
    const next = JSON.parse((event as MessageEvent<string>).data) as DocState
    view.dispatch({ effects: setModel.of({ brief: next.brief, statuses: next.statuses, skippedQuestions: next.skippedQuestions }) })
  })
  source.addEventListener('busy', () => {
    isBusy = true
    renderStatus()
  })
  source.addEventListener('idle', () => {
    isBusy = false
    renderStatus()
  })
  source.addEventListener('problem', event => {
    const data = JSON.parse((event as MessageEvent<string>).data) as { error: string }
    problem = data.error
    renderStatus()
    window.setTimeout(() => {
      problem = ''
      renderStatus()
    }, 8000)
  })
  source.addEventListener('review', event => {
    pendingReview = { reply: JSON.parse((event as MessageEvent<string>).data) as ReviewReply }
    tryReply()
  })
}

start().catch(() => {
  byId('status').textContent = 'The editor could not start.'
})
