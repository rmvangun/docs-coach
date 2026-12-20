# writing-gym: Claude Code context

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
