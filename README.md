# Writing Coach

Writing Coach is a Claude Code plugin. It opens a writing pane beside
the chat. The coach asks you questions, and you answer them in the doc
in your own words. When you have a draft, the coach gives notes on it.
Claude does not write the text. The one change that the coach makes
by itself is a link around a name that you wrote.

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

Click the text to move the caret there. Drag to select text,
shift-click to select up to a point, and double-click to select a word.

The pane shows one section at a time. Each H2 heading starts a section.

The coach has two modes. It starts in the ask mode. When you open a
section, and each time you stop after an answer, the coach sends the
section to your session model. The model asks one question about the
next fact that the reader needs. The question shows above the text.
Write your answer in the text, then stop and wait for the next
question. When the section has what its reader needs, the coach tells
you so.

Press `ctrl+r`, or click Notes in the desktop app, to go to the revise
mode. Each time you stop typing, the model gives one note on the text.
The note shows in an area above the text when you stop typing, and
stays while you type. In the desktop app an accent bar marks the note
area. The words of the note are underlined in the accent color. A note
can offer a fix. Then the words that the fix replaces have a line
through them, and the area shows the fix. Only the accept key applies
the fix, and only while the note shows it. A note can also ask a
question. Then the accept key opens a line for your answer after the
sentence. Press `ctrl+r`, or click Questions, to go back to questions.

The desktop app uses Mac keys. The terminal keys also work there.

| Desktop | Terminal | Action |
| --- | --- | --- |
| `tab` | `ctrl+a` | Accept the fix that the note gives. When the note asks a question, open a line for your answer. |
| `cmd+.` | `ctrl+n` | Skip the question, or dismiss the note |
| `cmd+z`, `cmd+shift+z` | `ctrl+u`, `ctrl+y` | Undo, redo |
| `cmd+[`, `cmd+]` | `pageup`, `pagedown` | Go to the previous or next section |
| `ctrl+r` | `ctrl+r` | Change between questions and notes |
| `return`, `ctrl+j` | `return`, `ctrl+j` | Start a new line. Use `ctrl+j` where the app keeps `return`. |
| `cmd+left`, `cmd+right` | `home`, `end` | Go to the start or end of the row |
| `cmd+up`, `cmd+down` | | Go to the start or end of the text |
| `cmd+backspace` | | Remove the text from the row's start to the caret |

In the desktop app you can also click a section name to go to it, and
click Skip to skip a question.

In both modes the coach looks for names that a reader can follow, such
as a tool, a project, or a file next to the doc. It checks each link
first: a web page must answer, and a file must exist in the doc's
folder. When the caret is away from the name, the editor puts the name
in a Markdown link, as in `[Talos](https://www.talos.dev)`. It adds the
markup only, never words, and it links the first mention of a name.
Press undo to take a link away. The coach does not add it again.

The editor accepts typed keys only. It refuses a paste and text that
comes faster than a person types.

Half a second after your last key, Writing Coach saves the draft in the
plugin store and in `~/writing-coach/drafts/`. When you open the same
file again, the pane shows the saved draft. Writing Coach does not
change the file itself. To keep the draft, copy it from
`~/writing-coach/drafts/` to the file.

To record what the editor and the coach do, add `--trace`, as in
`/write --trace README.md`. Writing Coach then writes each key, what
the key did, and each model check to `~/writing-coach/trace.json`. Use
the trace to report a problem.

## Develop

```
claude plugin validate .
claude plugin test .
claude --plugin-dir .
```

After a session loads the plugin, Claude Code writes the API types to
`.claude-plugin/types/`. Then run `npx -p typescript tsc -p .`.
