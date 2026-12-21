// The edit rules. The editor refuses a change to the text unless it comes
// from the person's own input (typing, deleting, cut, paste, drop, undo,
// redo, or a line break), or it is one of the two changes that the plugin
// may make: a scaffold that the person accepted, and a link. The plugin
// cannot write text in any other way. This module decides on a plain
// description of the change, so that the rules have a test that needs no
// editor.

import { isLinkMarkupOnly, type Edit } from './links'

export type EditInfo = {
  // The user event of the change, such as `input.type` or `delete.backward`.
  event: string | undefined
  // The mark that the plugin put on its own change.
  mark?: 'scaffold' | 'link' | 'load'
  edits: Edit[]
  // The text before the change.
  before: string
}

export type Verdict = { isAllowed: true } | { isAllowed: false; reason: string }

const yes: Verdict = { isAllowed: true }
const no = (reason: string): Verdict => ({ isAllowed: false, reason })

// A line break, list marker, or indent that the editor adds for Enter.
const LAYOUT = /^\s*([-*+>]|\d{1,9}[.)])?[ \t]*(\[[ xX]\][ \t]*)?$/

// Decides on a change. `offered` is the text of the scaffold that the
// editor offers now, or undefined when it offers none.
export const classifyEdit = (info: EditInfo, offered: string | undefined): Verdict => {
  if (info.edits.length === 0) return yes
  if (info.mark === 'load') return yes
  if (info.mark === 'scaffold') {
    const [one] = info.edits
    const isEnd = one !== undefined && one.from === info.before.length && one.to === info.before.length
    if (info.edits.length === 1 && isEnd && offered !== undefined && one.insert === offered) return yes
    return no('The text is not the offered block.')
  }
  if (info.mark === 'link') {
    return isLinkMarkupOnly(info.before, info.edits) ? yes : no('The change adds more than a link.')
  }
  const event = info.event ?? ''
  // CodeMirror sets `input.paste` for a paste, `input.drop` for a drop of
  // outside text, `move.drop` for a drop of text from the draft, and
  // `delete.cut` for a cut. The text has no length limit.
  if (event.startsWith('delete') || event === 'undo' || event === 'redo' || event.startsWith('move')) return yes
  if (event.startsWith('input.type') || event.startsWith('input.paste') || event.startsWith('input.drop')) return yes
  if (event === 'input') {
    return info.edits.every(one => LAYOUT.test(one.insert)) ? yes : no('Only a line break or a list marker is allowed.')
  }
  return no('The editor refused a change that did not come from you.')
}
