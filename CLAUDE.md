# writing-coach: Claude Code context

Writing Coach is a Claude Code plugin. `hooks/register.tsx` is the
hooks module: the `/write` command, the `write_open` tool, the pane,
and the drafts. `hooks/editor.tsx` is the editor. It runs on the
drawing surface and has the edit gate and the coach.
`hooks/lib/` has the logic that has no engine calls. `types/index.d.ts`
is the state contract. `skills/writing-coach/` is the skill that opens
the pane.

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

- The plugin MUST NOT write text into the draft for the person. A note
  can offer a fix. Only the accept key applies it.
- One exception: the editor MAY put the person's own words in a
  Markdown link with no key. The hooks module MUST check the link first:
  a URL must answer with a 2xx status, and a file must exist in the
  doc's folder. The link adds markup only, never words, and one undo
  removes it.
- The edit gate MUST refuse a key event with more than one character,
  and keys that come faster than a person types.
- A note is 160 characters or fewer. A note quotes 6 or fewer
  consecutive words of the draft.
- Model calls use the session model through `$.model`. The plugin MUST
  NOT hold an API key.
- Checks that call the model run in the hooks module, never in the
  editor.
- `write_open` MUST refuse a path that is not in a working folder of
  the session.

## Check a change

```
claude plugin validate .
claude plugin test .
npx -p typescript tsc -p .
```

`tsc` needs `.claude-plugin/types/`, which Claude Code writes when a
session loads the plugin, for example `claude --plugin-dir .`.
