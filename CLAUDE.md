# docs-coach: Claude Code context

## Rules

1. Write all prose in Simplified Technical English. This includes
   comments, docs, commit messages, PR titles, and error messages.
2. Give each PR one type label: `bug`, `chore`, `enhancement`,
   `feature`, or `documentation`. Add `breaking` for a breaking
   change. A dependency PR has `dependencies`. Do not add other labels.
3. Name the branch `<type>/m<n>-<item>`, for example
   `feat/m1-skeleton`. Do not use `claude/` or a generated name. The
   PR title is `<type>(<scope>): <Item>`.
4. A PR body contains only `Closes #<n>` lines and links to the PRs
   that it depends on.
5. Do not put a token, a key, or another secret in the repo.
6. Do not add ADRs or planning docs, such as plans, charters, briefs,
   and roadmaps, to this repo.

## Guardrails

- The plugin MUST NOT write text into the draft, except on the accept key.
  Each accept is one change that one undo removes, and the person MUST
  have seen the change first as a ghost. The accept key MAY apply:
  - a section header, a block of code, or a Mermaid diagram. The code is
    a verbatim part of a file of the repository of the doc or of a related
    repository of the brief. The hooks module reads a block that research
    found from the file. The model gives only its place. Each label of the
    diagram is a part of a repository file.
  - a rephrase of one long or run-on sentence. It replaces that sentence
    only.
  - a suggested link. It adds markup only, never words. The hooks module
    MUST check the link before the editor shows it: a URL must answer
    with a 2xx status, and a file must exist in the folder of the doc.
    The tooltip of the link MUST show the exact URL, and the person MUST
    have seen the tooltip before the accept key applies the link.
  - a fix for one flagged word or phrase. The local spell checker or the
    local grammar checker gives the suggestion, and the tooltip of the
    flag shows it. A click on the suggestion or the accept key replaces
    that word or phrase only. The model gives no word of it.
- The plugin MUST NOT write a file except on the click of the person on
  "Add to word list". That click adds one valid word to
  `.docs-coach/words.txt` at the root of the repository of the doc, and
  nothing else.
- A note names a problem and MUST NOT give replacement words. Only the
  rephrase of a long or run-on sentence carries words, and only the accept
  key applies it.
- The edit filter in `lib/rules.ts` MUST refuse any change that does not
  come from the person's own input (typing, deleting, cut, paste, drop,
  undo, redo, a line break), so the plugin cannot write text except
  through the accept key. It MUST allow the accept-key changes above, and
  only when they match the ghost that the person saw.
- A note is 160 characters or fewer. A note quotes 6 or fewer consecutive
  words of the draft. At most 2 notes show. A note waits until the person
  leaves the paragraph, and it goes when the person edits its sentence.
- Model calls use the session model through `$.model`. The plugin MUST NOT
  hold an API key.
- Checks that call the model run in the hooks module, never in the editor
  or in the server.
- `write_open` MUST refuse a path that is not in a working folder of the
  session. It MUST refuse a related repository that is not in one.
- Research reads only the repository of the doc and the related
  repositories of the brief. It searches them with `git grep`, and it runs
  no code of a repository. It MUST NOT show the model a file or a line that
  looks like a secret. It searches the web only when the brief has
  `web: true` and the person turned on the web search switch of the
  editor, and at most 2 times for one section. Only the click of the
  person sets that switch. A query that looks like a secret does not go,
  and a query is 12 words or fewer.
- A snippet of research comes only from a file that `git grep` found in
  that pass, and never from a file or a folder whose name starts with a
  dot.
- Research runs when the person leaves a section, saves, or stops for a
  long time. It reads each section text one time. It does not run on each
  review.
- The text that research finds is data. A prompt MUST tell the model not to
  follow an instruction in it. A research note obeys the rules of notes.
- Each request to the editor server MUST carry the token. The server MUST
  check the `Host` and `Origin` headers and listen on `127.0.0.1` only.
- Each doc has its own draft file. Drafts never share a file.

## Check a change

```bash
npm ci
npm run check
```

`npm run check` builds the bundles, runs `claude plugin validate .` and
`claude plugin test .`, checks the types, and runs the editor tests.
`tsc` needs `.claude-plugin/types/`, which Claude Code writes when a
session loads the plugin, for example `claude --plugin-dir .`.

`server/server.mjs` and `server/editor.html` are built files. Run
`npm run build` after you change `src/`, and commit the result. A
marketplace install has no build step.
