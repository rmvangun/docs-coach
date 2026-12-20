// The template: an example doc of the repository that the new doc follows.
// This module reads the section headers of the example, in order, and
// finds the sections that hold a Mermaid diagram.

import type { Template } from './types'

export const MAX_TEMPLATE_HEADINGS = 40

const HEADING = /^(#{2,4}) \S.{0,77}$/
const FENCE = /^\s{0,3}(```+|~~~+)\s*([A-Za-z0-9+#-]*)/

// Gives the template that `text` describes. A header inside a fenced code
// block does not count. A level 1 header is the title of the example, and
// the new doc has its own title, so it does not count either. A section
// holds a diagram when a `mermaid` fence is in it or in one of its
// subsections.
export const readTemplate = (source: string, text: string): Template => {
  const found: { heading: string; level: number; isDiagram: boolean }[] = []
  let fence: string | undefined
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const mark = FENCE.exec(line)
    if (fence !== undefined) {
      if (mark?.[1] !== undefined && mark[1][0] === fence[0] && mark[1].length >= fence.length) fence = undefined
      continue
    }
    if (mark?.[1] !== undefined) {
      fence = mark[1]
      if (mark[2]?.toLowerCase() === 'mermaid') {
        let level = found.at(-1)?.level
        for (let i = found.length - 1; i >= 0 && level !== undefined; i--) {
          const one = found[i]!
          if (one.level <= level) {
            one.isDiagram = true
            level = one.level - 1
          }
        }
      }
      continue
    }
    const heading = HEADING.exec(line.trimEnd())
    if (heading?.[1] !== undefined && found.length < MAX_TEMPLATE_HEADINGS) {
      found.push({ heading: line.trimEnd(), level: heading[1].length, isDiagram: false })
    }
  }
  return {
    source,
    headings: found.map(one => one.heading),
    diagrams: found.filter(one => one.isDiagram).map(one => one.heading),
  }
}
