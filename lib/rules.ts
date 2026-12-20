// The edit rules. The editor refuses a change to the text unless the
// person made it with the keyboard, or it is one of the two changes that
// the plugin may make: a scaffold that the person accepted, and a link.
// This module decides on a plain description of the change, so that the
// rules have a test that needs no editor.

import { isLinkMarkupOnly, type Edit } from './links'

// The most characters that one typing event may add. Longer text came
// from somewhere other than the keys.
export const TYPE_MAX = 200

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
  if (event.startsWith('delete') || event === 'undo' || event === 'redo' || event.startsWith('move')) return yes
  if (event.startsWith('input.type')) {
    return info.edits.every(one => one.insert.length <= TYPE_MAX) ? yes : no('That is too much text for typing.')
  }
  if (event === 'input') {
    return info.edits.every(one => LAYOUT.test(one.insert)) ? yes : no('Only a line break or a list marker is allowed.')
  }
  if (event.startsWith('input.paste')) return no('Paste is off. Write it in your own words.')
  if (event.startsWith('input.drop')) return no('Dropped text is off. Write it in your own words.')
  return no('The editor takes only text that you type.')
}
