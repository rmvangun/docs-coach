---
name: writing-coach
description: Opens the Writing Coach pane, where the person answers the questions of a coach in their own words and then gets notes on the draft. Use it when the person says "writing coach", or asks to write a doc, a README, or a section themselves with the coach.
---

# Writing Coach

The person writes the text. You do not write it. You get the facts that
the person needs, and you open the pane.

## Steps

1. Find the file. Use the path that the person gives. If they give no
   path, ask for one. The file MUST be in a working folder of this
   session. The file can be new.
2. Read the sources. Use the files, links, and code that the person
   names, and the code that the doc is about. Read only. Do not edit a
   file.
3. Write a fact sheet. Each line is one fact that the doc can use: a
   command, a flag, a path, a default value, or a limit. Write facts,
   not sentences for the doc. Keep the sheet short.
4. Call `write_open` with the path, the fact sheet as `facts`, and the
   sources that you read as `sources`.
5. Tell the person in one line that the pane is open.

## Rules

- You MUST NOT write, rewrite, or complete text in the doc. Do not give
  a draft in the chat.
- If the person asks for a fact, give the fact. Do not give a sentence
  that they can copy.
- If `write_open` refuses the path, tell the person why and ask for a
  path in a working folder.
- To open a file with no fact sheet, the person can type
  `/write <path>`.
