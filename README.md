# Docs Coach

Docs Coach is a Claude Code plugin that coaches you while you write a
document. You write the text in a live editor, and the coach asks
questions, checks your facts against the repository, and tracks what the
document still has to cover.

![The editor with a draft on the left. The coach column on the right shows the next question and the state of each topic.](docs/images/editor.png)

## Install

```
/plugin install docs-coach --marketplace rmvangun/docs-coach
```

To install one release, add its tag:

```
/plugin install docs-coach --marketplace rmvangun/docs-coach#v0.1.0
```

To change to a different release, save your drafts and run
`/plugin marketplace remove docs-coach`. This command also uninstalls the
plugin and deletes its data, which includes drafts that you did not save.
Then run the install command again with the new tag.

The plugin needs Node 20 or later. It needs no API key, because the checks
use the model of your Claude Code session.

## Use

```
/docs-coach:write docs/getting-started.md
```

1. Claude interviews you with question cards about the reader, the scope,
   and the voice.
2. Claude reads the repository and shows a plan of topics and facts. You
   correct the plan in the chat.
3. The editor opens in the Browser pane, and you write.
4. Press Cmd/Ctrl+S to save the draft to the file. Until then, the editor
   keeps a draft copy, so you can close the page and come back.

The path MUST be in a working folder of the session. The file MAY be new.
When it already has 15 or more words of body text, the coach first reads
that text and then asks only about the topics that it does not cover.

## Features

A faded or marked suggestion is not part of your draft. Press Tab to accept
it, and undo once to remove it.

### Code from the repository

End a paragraph with a colon, and the editor offers the matching block of
a repository file.

<img src="docs/images/lead-in.png" width="680" alt="A paragraph that ends in &quot;run:&quot; with a faded block of two install commands under it.">

### Diagrams

The editor offers a Mermaid diagram in the same place. Its labels come from
the repository.

<img src="docs/images/diagram.png" width="680" alt="A paragraph about an alert with a faded diagram of four connected boxes under it.">

### Fact checks

The coach compares commands, flags, paths, ports, and versions with the
repository.

<img src="docs/images/claim-check.png" width="680" alt="A tooltip on &quot;listens on port 8080&quot; that says the repository uses port 4180.">

### Rephrases

A long or run-on sentence can get a rephrase. Other notes name a problem
and leave the words to you.

<img src="docs/images/rephrase.png" width="680" alt="A run-on sentence with a faded, shorter version under it.">

### Links

The coach checks that a URL answers, or that a file exists, before it
suggests the link.

<img src="docs/images/link.png" width="680" alt="A tooltip on &quot;NOAA API&quot; that shows the full URL, an Add link button, and a Dismiss button.">

## Marks

Point at a mark, or put the caret in it, to see its message and actions.

| Mark | Meaning |
| --- | --- |
| Red, wavy | A spelling or grammar error. |
| Amber, wavy | A fact that the repository does not support. |
| Amber bar beside a block | The source file of the block changed or is gone. |
| Blue, dashed | A link or a rephrase that Tab applies. |
| Violet, dotted | A note about the writing. |

## Options

- Word list: click "Add to word list" on a spelling mark to add a name to
  `.docs-coach/words.txt` in the repository of the document. The file has
  one word per line, and a line that starts with `#` is a comment.
- Template: name an example document in the interview. The topics then
  follow its headings.
- Related repositories: name them in the interview, and the coach also
  searches them for facts and code. Each one MUST be in a working folder of
  the session.
- Web search: allow it in the interview, then turn on the "Web search"
  switch in the editor. The switch starts off. A search sends words of the
  draft to the search service.

## Safety

- The editor changes the draft only on your own input or when you accept a
  suggestion that you have seen.
- The plugin writes to your repository only when you save the document or
  click "Add to word list".
- The editor server listens on `127.0.0.1` only. Each request needs the
  token in the URL, and the server checks the `Host` and `Origin` headers.
- Research reads only the repository of the document and the related
  repositories. It runs no code from them, and it does not show the model a
  file or a line that looks like a secret.

## Develop

```bash
npm ci
npm run check
```

To try a change, start Claude Code with `claude --plugin-dir .`.

After you change `src/`, run `npm run build` and commit the built files in
`server/`. A marketplace install has no build step, so CI builds again and
fails if the files differ. After the version of `harper.js` changes, also run
`npm run build:wasm` and `npm run notices:harper` before the build.

Release Drafter keeps a draft release on GitHub. Before you publish it, set
the version in `package.json`, `package-lock.json`, and
`.claude-plugin/plugin.json`, and update the tag in the install command
[above](#install). The versions MUST match the tag of the draft, without the
`v`. Claude Code compares the version in `plugin.json`, so a person who has
the plugin does not get the update if that version stays the same.

| Path | Content |
| --- | --- |
| `hooks/register.ts` | The `write_open` tool, the model checks, and the save. |
| `lib/` | Pure logic, such as coverage, claims, research, and edit rules. |
| `src/server/` | The editor server. |
| `src/editor/` | The editor page. |
| `skills/write/` | The `/docs-coach:write` skill. |
| `tests/` | Tests for `lib/`, run by `claude plugin test .`. |
| `editor-tests/` | Tests with the real CodeMirror state, run by `npm test`. |

## License

Docs Coach has the [MIT license](LICENSE).
