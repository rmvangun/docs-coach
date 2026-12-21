# Docs Coach

Docs Coach is a Claude Code plugin. It opens a live editor on your
machine, where you write a section of a document. A
coach next to the editor asks questions, tracks what the document still
has to cover, and leaves short notes. The coach does not write your text.

## Install

```
/plugin install docs-coach --marketplace rmvangun/docs-coach
```

The plugin needs Node 20 or later. It needs no API key. The checks use the
model of your Claude Code session.

## Use

Run `/docs-coach:write <path>` with the path of a Markdown file in a
working folder of the session. The file may not exist yet.

1. Claude reads the repository and makes a list of topics that the
   document has to cover. Each topic names the repository file that holds
   its facts, and is required or suggested.
2. Claude opens the editor in the Browser pane. The editor is a Markdown
   editor on the left (60% of the width). The coach column is on the right
   (40%).
3. You write. The coach column shows one question at a time, the list of
   topics with their state, and at most two notes.

### The coach column

- **Question.** The coach asks one question at a time and keeps it until
  you answer it or skip it. Deleting a sentence does not remove a question.
  You answer in your own words, in the draft.
- **Coverage.** After you pause, the coach checks each topic against the
  draft. A topic is open, partly covered, covered, or marked for a check
  when the text seems to contradict the facts in the repository. Press
  "Not needed" to skip a topic; it stays in the list as skipped. The draft
  is complete when each required topic is covered or skipped. When the
  document follows a template, the column also lists the template sections
  that the draft does not hold yet.
- **Notes.** A note is 160 characters or fewer and quotes 6 or fewer
  words of your draft. It appears after you leave the paragraph, and it
  goes when you edit its sentence. A note offers a fix and never applies
  it. Technical details are checked against the facts that Claude read in
  the repository.

### Suggested blocks

When the repository has a section header, a Mermaid diagram, or a block of
code for the topic of the current question, the editor shows it as a faded
block at the end of the draft. The block is not in your file. Click it once to select it.
Press Tab, or click again, to add it. One undo removes it. A topic that
got only its header shows "Heading added", not "Covered". A diagram or
a block that you type yourself counts as your text. A block that you add
with the key does not.

### Templates

A document can follow a template: an example document in the repository,
such as a blueprint doc. Claude names it in the brief with the path of the
file. The editor reads the `##` to `####` headers of the example, in order.
The topics follow that order, the questions come in that order, and each
topic header MUST be one of the headers of the example. A topic MAY carry a
Mermaid diagram only when the example has a diagram in that section. Claude
draws the diagram from the repository: each label MUST be words of the
source file of the topic. The editor offers it like any other block.

### Links

When your own words name something that has a URL or a file, the editor
may turn those words into a Markdown link. The coach checks the link
first: the URL must answer with a 2xx status, or the file must exist in
the folder of the document. One undo removes the link.

### Copy, cut, paste, and drop

Copy, cut, paste, and drop work as in any editor, with the keyboard, the
context menu, or the mouse. You can paste text from the draft or from
another place, with no length limit. One undo removes a whole paste. The
coach reads pasted text as it reads typed text.

### What the editor refuses

The editor refuses any change that does not come from your own input:
typing, deleting, cut, paste, drop, undo, redo, or a line break. The
plugin cannot write text in the draft in any other way. The accept key
adds a block, and a checked link adds markup only.

### Save

Press the Save button, or Cmd/Ctrl+S, to write the draft to the file. The
editor keeps a draft copy as you type, one file for each document, so you
can close the page and come back. If the file changes outside the editor,
the next open starts again from the file.

## Safety

- The editor server listens on `127.0.0.1` only. Each request needs the
  token in the URL, and the server checks the `Host` and `Origin`
  headers.
- `write_open` refuses a path that is not in a working folder of the
  session.
- The plugin holds no key. The server has no model: it passes each check
  to the hooks module of the session.

## Develop

```bash
npm ci
npm run check
```

`npm run build` bundles `src/server/server.ts` into `server/server.mjs`
and `src/editor/` into `server/editor.html`. It also builds
`server/mermaid.js` and `server/dictionary.js` from `src/chunks/`. The
page loads those two files when it needs them: Mermaid when a diagram
renders, and the word list after the first paint. The built files are in
the repository, because a marketplace install has no build step. CI
builds again and fails if the files differ.

To try a change, start Claude Code with `claude --plugin-dir .`.

| Path | Content |
| --- | --- |
| `hooks/register.ts` | The `write_open` tool, the model checks, and the save. |
| `lib/` | Pure logic: brief, template, coverage, notes, edit rules, links, scaffold. |
| `src/server/` | The editor server. |
| `src/editor/` | The editor page and its rules. |
| `skills/write/` | The `/write` skill. |
| `tests/` | Tests for `lib/`, run by `claude plugin test .`. |
| `editor-tests/` | Tests with the real CodeMirror state, run by `npm test`. |
