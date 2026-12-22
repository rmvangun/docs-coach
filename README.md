# Docs Coach

Docs Coach is a Claude Code plugin. It opens a live editor on your
machine, where you write a section of a document. A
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
working folder of the session. The file may not exist yet. A file that
already has text starts rework mode.

1. Claude asks you in the chat what kind of text it is, who reads it,
   what the reader does next, what it leaves out, how it sounds, and
   whether it follows an example.
2. Claude reads the repository and shows a plan in the chat: the topics
   that the text has to cover, each required or suggested, with the facts
   of each topic and the file that each fact came from, the voice in one
   line, and the questions that the repository does not answer. You
   strike wrong facts, answer the questions, and remove, add, or reorder
   topics until the plan is right. A topic can hold only facts that you
   gave, so the text can be a blog post as well as a doc.
3. Claude opens the editor in the Browser pane. The editor is a Markdown
   editor on the left (60% of the width). The coach column is on the right
   (40%).
4. You write. The coach column shows the open question and the list of
   topics with their state. Notes, links, and flags show as marks in the
   text.

### The question and the coach column

- **Question.** The coach asks one question at a time and keeps it until
  you answer it or mark its topic "Not needed". Deleting a sentence does not
  remove a question. The coach column shows the open question with its
  topic, at the top of the coverage list. The text holds no question. You
  answer in your own words, in the draft. When your text answers the
  question, the next open question appears with no key press.
- **Coverage.** After you pause, the coach checks each topic against the
  draft. A topic is open, partly covered, covered, or marked for a check
  when the text seems to contradict the facts in the repository. Press
  "Not needed" to skip a topic; it stays in the list as skipped. The draft
  is complete when each required topic is covered or skipped. When the
  document follows a template, the column also lists the template sections
  that the draft does not hold yet.
- **Marks.** Each note, link suggestion, and flag is a colored underline
  on its words, and its tooltip holds the message and the actions. The tooltip
  opens when the mouse is on the words, when the caret is in them, or when
  you select them. One color and one line style mark one purpose:

  | Mark | Purpose |
  | --- | --- |
  | Red, wavy | An error to fix: spelling and grammar. |
  | Amber, wavy | A fact to check: a command, a flag, a path, a port, or a version that the repository does not support, and a stale block. |
  | Blue, dashed | A recommendation that Tab applies: a link or a rephrase. |
  | Violet, dotted | A note about the writing. It has nothing to apply. |

  When marks overlap, the tooltip lists each one. The button with the Tab
  badge is the one that Tab applies: the fix of a flag first, then a
  recommendation, then a fact to check.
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
- **Research.** When you leave a section, save, or stop for about 75
  seconds, the coach researches the new text of one section. It searches
  the repository of the doc and the related repositories of the brief
  with `git grep`, and it runs no code of a repository. When the plan
  allows web search and you turned on the "Web search" switch of the
  editor, it also searches the web, at most 2 times for
  one section. A statement that the search confirms becomes a fact for
  the later checks, so the coach does not ask you to check it. A
  statement that the search contradicts gets a note that names the
  problem. A statement that the search cannot settle gets nothing. The
  coach reads each section text one time, and it waits 30 seconds between
  two sections.
- **Stale blocks.** The editor marks a block that the accept key added when
  its source file has changed since. The mark is a bar beside the block,
  with a note. The note names the file and gives no words. The new block
  shows as a ghost under the old one. Press Tab with the caret in the
  block, or press "Use new block" in the tooltip, to replace the old block.
  One undo restores it. An edit inside the block removes the mark.
- **Rephrase.** A note about a long or run-on sentence MAY also offer a
  rephrase of that sentence. The rephrase shows as a faded block under the
  sentence. Press Tab with the caret in the paragraph, or click the block
  twice, or press "Use rephrase" in the tooltip of the note. The rephrase replaces the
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
document, or a URL that the research pass knows, the editor underlines the
words in blue. The tooltip shows the full URL. The link is not in your
file. Press Tab with the caret in those words or with those words selected,
or press "Add link" in the tooltip, to apply it. One undo removes it.
"Dismiss" removes the suggestion. A link adds markup only, never words. The coach checks the
link before it shows: the URL must answer with a 2xx status, or the file
must exist in the folder of the document. A brief MAY list known links in
`links`, each with `text` (1 to 6 words) and an `https` `url`.

A word that the spell checker flags, or a phrase that the grammar checker
flags, has a red mark and a tooltip with one button for each suggestion. Both
checkers run in the page, and no model gives a suggestion. Click a button,
or press Tab with the caret in the word to take the first one. The suggestion replaces
the flagged word or phrase only, and one undo restores it.

### The word list

The spell checker flags a name that it does not know, such as a product
name. To stop that, add the word to `.docs-coach/words.txt` at the root of
the repository that holds the document. The file has one word per line.
A line that starts with `#` is a comment. A missing file is normal. The
tooltip of a spelling flag has an "Add to word list" button. A click adds
the word to the file, creates the file when it is missing, and clears the
mark at once. The plugin writes the file only on that click, only a single
word, and only to that file. The words of the `links` of the brief count as
known without the list.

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

Research adds blocks to this set. When the search finds a block of code
for a statement of the section, in the repository of the doc or in a
related repository, the hooks module reads that block from the file, and
the editor can show it under a lead-in paragraph.

### Copy, cut, paste, and drop

Copy, cut, paste, and drop work as in any editor, with the keyboard, the
context menu, or the mouse. You can paste text from the draft or from
another place, with no length limit. One undo removes a whole paste. The
coach reads pasted text as it reads typed text.

### Rework mode

When the file already has body text, the coach reads it against the
topics before you write. A file has body text when it holds at least 15
words outside its headings. A blank file, or a file with a title and a
line or two, keeps the flow for a new draft.

The hooks module matches the headings and facts of each topic against
the text first. It calls the model only for the topics that this match
leaves unclear, and it keeps the result by a hash of the text, so a
pause on text that the coach already read costs no model call. The
result gives each topic one state:

- Covered: the text holds each fact of the topic.
- Partly covered: the text names the topic or holds some of its facts.
- Missing: the text holds none of it.

The coverage column shows the state of each topic and, for a covered or
partly covered topic, the heading and the line range of the section that
holds it. It also lists the sections that match no topic. The count of open required
topics comes from the same result. After you edit and pause, the coach
reads the text again.

The question flow asks only about topics that are missing or partly
covered. The coach never edits the text that is already there. Notes,
ghost blocks, and the accept key work as for a new draft.

### What the editor refuses

The editor refuses any change that does not come from your own input:
typing, deleting, cut, paste, drop, undo, redo, or a line break. The
plugin cannot write text in the draft in any other way. The accept key
adds a block, a checked link adds markup only, and the word list takes one word on your click.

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
  session, and a related repository that is not in one.
- Research reads only the repository of the doc and the related
  repositories of the brief. It does not show the model a file or a line
  that looks like a secret.
- A web search sends words of the draft to the search service. The coach
  searches the web only after you turned on the "Web search" switch,
  which shows when the plan allows web search and starts off.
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
| `lib/` | Pure logic: brief, template, coverage, rework, notes, claims, research, stale blocks, edit rules, links, scaffold. |
| `src/server/` | The editor server. |
| `src/editor/` | The editor page and its rules. |
| `skills/write/` | The `/write` skill. |
| `tests/` | Tests for `lib/`, run by `claude plugin test .`. |
| `editor-tests/` | Tests with the real CodeMirror state, run by `npm test`. |
