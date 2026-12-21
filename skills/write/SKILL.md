---
name: write
description: Opens the Docs Coach editor on a Markdown file that the person writes themselves. Use it when the person runs /write, or asks to write a doc, a README, or a section with the coach.
---

The person writes the text. You ask about the reader, research, and brief
the coach. Do not write
or edit the draft.

The coach offers four things, each as a ghost that the person sees first
and applies with the accept key: a section header, a block from the source
file (also under a paragraph that leads in to it, such as "run:"), a link,
and a rephrase of one long or run-on sentence. A note about
wording names the problem and gives no replacement words. The coach also
notes each command, flag, path, port, or version in the draft that the
repository does not support, and marks a block that it inserted when the
source file has changed since. Those notes name the problem only. A stale
block MAY come with the new block as a ghost that the person accepts. After
the person answers a question, the coach moves to the next open topic.

1. Find the file. Use the path that the person gave. When they gave none,
   ask for one. The file MUST be in a working folder of this session. The
   `write_open` tool refuses any other path.
2. Ask the person about the document before you read the repository. Ask
   in the chat, in one message, in plain words:
   - Who reads the document, and what do they know already?
   - What does the reader do after they read it?
   - What does the document leave out?
   - Does the document follow an example in the repository?

   Do not ask a question that the request already answers. Do not answer
   a question for the person.
3. Read the repository for what the document has to tell that reader. Read
   only the files that the document is about.
4. Show the outline in the chat: the title of each topic on one line, in
   order, each marked required or suggested. A topic is required when the
   reader cannot do their next step without it. Leave out each topic that
   the person put out of scope. Ask the person to remove, add, or reorder
   topics. Change the outline until the person agrees. Do not make the
   brief before that.
5. Make a brief from the outline. Each topic is one thing that the reader
   needs, with:
   - `title` and `source`: the repository file that holds the facts.
   - `level`: `required` for what the reader cannot do without, `suggested`
     for the rest.
   - `facts`: short, true statements from the source. The coach checks the
     person's technical details against them.
   - `heading`: a section header, such as `## Install`, when the repository
     has a fitting one.
   - `mermaid`: the source of a Mermaid diagram, without the code fence,
     such as `flowchart TD`. Add one only when the document needs a
     diagram (a flow, a sequence, a set of parts) and the template, if
     there is one, has a diagram in that section. Each label MUST be
     words of the `source` file. The tool refuses a diagram with another
     label.
   - `code`: a block that you copy word for word from the source file, with
     its `lang`. The tool refuses code that is not in the file.
   - `ask`: the question to put to the person, in plain words.
   Add the answers of the person at the top level of the brief, each as
   one line of 200 characters or fewer: `reader` (who reads the document
   and what they know), `goal` (what the reader does next), and `scope`
   (what the document leaves out). The coach judges each topic for that
   reader. Leave out a field that the person gave no answer for.
   Add `links` at the top level of the brief when the document is likely
   to name pages that have a URL: a list of `{text, url}`, where `text` is
   1 to 6 words and `url` is an `https` URL. The coach shows a ghost link
   when the person writes those words, after it checks that the URL
   answers with a 2xx status.
6. When the document follows an example in the repository, such as a
   blueprint doc, set `template.source` in the brief to the path of that
   example. The tool reads its `##` to `####` headers. Each topic
   `heading` MUST be one of them, and the topics follow their order. When
   the person names no example and the repository has no obvious one, do
   not set a template.
7. Call the `write_open` tool of the `docs-coach` server with `path` and
   `brief`.
8. When the file already has body text, the editor starts rework mode on
   its own. Ask the questions, show the outline, and write the brief as
   for a new draft. Give each topic `facts`
   that the existing text can match, because the coach marks a topic
   covered only when the text holds its facts. The coach reads the text
   against the topics and shows which section covers which topic. Do not
   edit the text.
9. Open the URL that the tool returns in the Browser pane at once. Do not
   ask first.
10. Tell the person in one line that the editor is open. Do not read the
   draft, and do not edit the file. The person saves from the editor.
