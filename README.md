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

To open a file with no fact sheet, type `/write <path>`. Add `--full`
to show the pane in the whole window. Type `/write` to show the open
file again, and `/write --full` to show it in the whole window.

On the terminal, the editor gets keys only in the fullscreen layout.
Start Claude Code with `CLAUDE_CODE_NO_FLICKER=1`. In a docked pane,
click the text before you type. A pane in the whole window gets the
keys with no click.

The pane shows one section at a time. Each H2 heading starts a section.

When you open a section and each time you stop typing, the coach sends
the section to your session model. The model gives one note on the text
and one question about what the reader must know next. The coach caret
reads to the note. When there is no note, or after you handle the note,
the pane shows the question. Answer it in your own words.

| Key | Action |
| --- | --- |
| `ctrl+a` | Accept the fix that the note gives |
| `ctrl+n` | Dismiss the note |
| `ctrl+g` | Go to the line that the note opens for your answer |
| `ctrl+u`, `ctrl+y` | Undo, redo |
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
