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

- The plugin MUST NOT write text into the draft, except on the accept key
  and for a checked link. The accept key adds a section header, a block
  of code, or a Mermaid diagram, as one change that one undo removes. The
  code is a verbatim part of a repository file. Each label of the diagram
  is a part of a repository file.
  A note can offer a fix and MUST NOT apply it.
- The editor MAY turn the person's own words into a Markdown link with no
  key. The hooks module MUST check the link first: a URL must answer with
  a 2xx status, and a file must exist in the folder of the doc. The link
  adds markup only, never words, and one undo removes it.
- The edit filter in `lib/rules.ts` MUST refuse any change that does not
  come from the person's own input (typing, deleting, cut, paste, drop,
  undo, redo, a line break), so the plugin cannot write text except
  through the accept key.
- A note is 160 characters or fewer. A note quotes 6 or fewer consecutive
  words of the draft. At most 2 notes show. A note waits until the person
  leaves the paragraph, and it goes when the person edits its sentence.
- Model calls use the session model through `$.model`. The plugin MUST NOT
  hold an API key.
- Checks that call the model run in the hooks module, never in the editor
  or in the server.
- `write_open` MUST refuse a path that is not in a working folder of the
  session.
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
