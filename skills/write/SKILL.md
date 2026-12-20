---
name: write
description: Opens the Writing Coach editor on a Markdown file that the person writes themselves. Use it when the person runs /write, or asks to write a doc, a README, or a section with the coach.
---

The person writes the text. You research and brief the coach. Do not write
or edit the draft.

1. Find the file. Use the path that the person gave. When they gave none,
   ask for one. The file MUST be in a working folder of this session. The
   `write_open` tool refuses any other path.
2. Read the repository for what the document has to tell the reader. Read
   only the files that the document is about.
3. Make a brief. Each topic is one thing that the reader needs, with:
   - `title` and `source`: the repository file that holds the facts.
   - `level`: `required` for what the reader cannot do without, `suggested`
     for the rest.
   - `facts`: short, true statements from the source. The coach checks the
     person's technical details against them.
   - `heading`: a section header, such as `## Install`, when the repository
     has a fitting one.
   - `code`: a block that you copy word for word from the source file, with
     its `lang`. The tool refuses code that is not in the file.
   - `ask`: the question to put to the person, in plain words.
4. Call the `write_open` tool of the `writing-coach` server with `path` and
   `brief`.
5. Open the URL that the tool returns in the Browser pane at once. Do not
   ask first.
6. Tell the person in one line that the editor is open. Do not read the
   draft, and do not edit the file. The person saves from the editor.
