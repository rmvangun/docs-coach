# Docs Coach

Docs Coach is a Claude Code plugin. It opens a live editor on your
machine, where you write a section of a document in your own words. A
coach next to the editor asks questions, tracks what the document still
has to cover, and leaves short notes. You write the text. The accept key adds only a
section header, a block from the repository, a link, or a rephrase of one
sentence that you have seen first.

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
3. You write. The editor shows one question at a time in faint type on the
   blank line of a new paragraph. The coach column shows the list of topics
   with their state, and at most two notes.

### The question and the coach column

- **Question.** The coach asks one question at a time and keeps it until
  you answer it or mark its topic "Not needed". Deleting a sentence does not
  remove a question. When you start a new paragraph (a blank line after a
  blank line), the editor shows the open question in faint type on the
  blank line. You answer in your own words, in the draft. When your text
  answers the question, the next open question appears with no key press.
- **Coverage.** After you pause, the coach checks each topic against the
  draft. A topic is open, partly covered, covered, or marked for a check
  when the text seems to contradict the facts in the repository. Press
  "Not needed" to skip a topic; it stays in the list as skipped. The draft
  is complete when each required topic is covered or skipped. When the
  document follows a template, the column also lists the template sections
  that the draft does not hold yet.
- **Notes.** A note is 160 characters or fewer and quotes 6 or fewer
  words of your draft. It appears about 1.5 seconds after you leave the
  paragraph, and it goes when you edit its sentence. A note names the
  problem, such as awkward wording, a run-on, or a long sentence, and
  gives no replacement words. Technical details are checked against the
  facts that Claude read in the repository.
- **Claim checks.** A sentence that names a command, a flag, a path, a
  port, or a version gets a note when the repository does not support it.
  The coach reads `package.json`, the files of the repository, and the
  ports in the source, and it never runs a command. When a check is
  unsure, it gives no note. A note about a claim comes before a note about
  wording, and at most 2 notes show.
- **Stale blocks.** The editor marks a block that the accept key added when
  its source file has changed since. The mark is a bar beside the block,
  with a note. The note names the file and gives no words. The new block
  shows as a ghost under the old one. Press Tab with the caret in the
  block, or press "Use new block" on the note, to replace the old block.
  One undo restores it. An edit inside the block removes the mark.
- **Rephrase.** A note about a long or run-on sentence MAY also offer a
  rephrase of that sentence. The rephrase shows as a faded block under the
  sentence. Press Tab with the caret in the paragraph, or click the block
  twice, or press "Use rephrase" on the note. The rephrase replaces the
  sentence, and one undo restores it. The editor refuses a rephrase that
  is much longer than the sentence or that changes a code span.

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

When your own words name a file of the repository, a heading of the
document, or a URL that the research pass knows, the editor shows a ghost
link: the words get brackets and the target in faint type. The link is not
in your file. Press Tab with the caret in those words, or press "Add link"
in the links list, to apply it. One undo removes it. "Dismiss" removes the
suggestion. A link adds markup only, never words. The coach checks the
link before it shows: the URL must answer with a 2xx status, or the file
must exist in the folder of the document. A brief MAY list known links in
`links`, each with `text` (1 to 6 words) and an `https` `url`.

A word that the spell checker flags, or a phrase that the grammar checker
flags, has a tooltip with one button for each suggestion. Both checkers run
in the page, and no model gives a suggestion. Click a button, or press Tab
while the tooltip is open to take the first one. The suggestion replaces
the flagged word or phrase only, and one undo restores it.

### Blocks under a lead-in

When a paragraph of your draft leads in to a block, the editor shows the
matching code block or Mermaid diagram of the brief as a ghost under it.
A paragraph that ends in a colon, such as "To install the plugin, run:",
gets the ghost at once. A paragraph that ends in a comma, or in a cue such
as "run", "below", "for example", or "the flow", gets it after the caret
leaves the paragraph. The editor pairs the words of the paragraph with the
title, the facts, and the code of one topic, and it shows nothing when no
topic or two topics match. A paragraph with text after it, a topic that
you skipped, and a block that is already in the draft give no ghost. Press
Tab with the caret in the paragraph or in the blank line under it, or
click the ghost twice, to add it. One undo removes it. The block is a
verbatim part of a repository file, so the coach does not write commands.

### What the editor refuses

The editor takes text that you type. It refuses paste and drop, and it
shows a short message. This keeps the words in the draft your own.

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
| `lib/` | Pure logic: brief, template, coverage, notes, claims, stale blocks, edit rules, links, scaffold. |
| `src/server/` | The editor server. |
| `src/editor/` | The editor page and its rules. |
| `skills/write/` | The `/write` skill. |
| `tests/` | Tests for `lib/`, run by `claude plugin test .`. |
| `editor-tests/` | Tests with the real CodeMirror state, run by `npm test`. |
