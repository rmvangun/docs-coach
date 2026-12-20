# Writing Coach

Writing Coach is a Claude Code plugin. It opens a writing pane beside
the chat. You write the doc in your own words. A coach caret in the
accent color reads your draft when you stop typing and gives notes.
Claude does not write the text.

## Install

In Claude Code 2.1.347 or later, run:

```
/plugin install writing-coach --marketplace rmvangun/writing-coach
```

The plugin uses the model of your Claude Code session. It needs no API
key.

## Use

Say "writing coach" in a session, or ask to write a doc yourself with
the coach. Claude reads the sources, writes a short fact sheet, and
opens the pane on the file. The file MUST be in a working folder of the
session.

To open a file with no fact sheet, type `/write <path>`.

The pane shows one section at a time. Each H2 heading starts a section.

| Key | Action |
| --- | --- |
| `ctrl+a` | Accept the fix that the note gives |
| `ctrl+n` | Dismiss the note |
| `ctrl+g` | Go to the line that the note opens for your answer |
| `ctrl+z`, `ctrl+y` | Undo, redo |
| `ctrl+f` | Show the pane in full, or dock it again |
| `pageup`, `pagedown` | Go to the previous or next section |

The editor accepts typed keys only. It refuses a paste and text that
comes faster than a person types. Writing Coach saves the draft in the
plugin store and in `~/writing-coach/drafts/`.

## Develop

```
claude plugin validate .
claude plugin test .
claude --plugin-dir .
```

After a session loads the plugin, Claude Code writes the API types to
`.claude-plugin/types/`. Then run `npx -p typescript tsc -p .`.
