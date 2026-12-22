---
name: write
description: Opens the Docs Coach editor on a Markdown file that the person writes themselves. Use it when the person runs /write, or asks to write a doc, a README, a blog post, or a section with the coach.
---

The person writes the text. You plan it with the person, gather the
facts, and brief the coach. Do not write or edit the draft. The text can
be any technical writing: a doc, a README, a how-to, a blog post.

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

When the person leaves a section, the coach researches it. It searches
the repository of the doc and the related repositories of the brief for
what the section states, and the web when the person allowed that. A
statement that the search confirms becomes a fact for the later checks. A
statement that the search contradicts gets a note. A block of code that
the search finds can show as a ghost under a paragraph that leads in to it.

1. Find the file. Use the path that the person gave. When they gave none,
   ask for one. The file MUST be in a working folder of this session. The
   `write_open` tool refuses any other path.
2. Plan the text with the person before you read the repository. Ask in
   the chat, in one message, in plain words:
   - What kind of text is it: a tutorial, a how-to, a reference, an
     explanation, a blog post, or another kind?
   - Who reads it, and what do they know already?
   - What does the reader do after they read it?
   - What does it leave out?
   - How does it sound? The person can describe the voice, such as "first
     person, informal", or name a text that has it.
   - Does it follow an example in the repository?
   - Which other repositories does the text tell facts about, such as a
     project that this one builds on?
   - May the coach search the web to check the draft? A search query
     holds words of the draft, and it goes to the search service.

   Do not ask a question that the request already answers. Do not answer
   a question for the person.
3. Gather the facts. Read the repository for what the text has to tell
   that reader. Read only the files that the text is about. While you
   read, keep a list of open questions: each thing that the reader needs
   and the repository does not answer, and each place where two files
   disagree.
   Then write the voice as one line: the grammatical person, how formal
   it is, how long the sentences are, and the rules for words. When the
   person named a text, read it and describe its voice. When the
   repository has rules for prose, such as a style guide or a
   `CLAUDE.md`, add them.
4. Show the plan in the chat:
   - The outline: the title of each topic in order, marked required or
     suggested, with its facts under it. Give the file of each fact. A
     topic is required when the reader cannot do their next step without
     it. Leave out each topic that the person put out of scope.
   - The voice line.
   - The open questions.

   Ask the person to strike each fact that is wrong or out of date, to
   answer the open questions, and to remove, add, or reorder topics. An
   answer of the person is a fact of its topic. A topic can hold only
   facts that the person gave, such as the reason for a decision in a
   blog post. Change the plan until the person agrees. Do not make the
   brief before that.
5. Make a brief from the plan. Each topic is one thing that the reader
   needs, with:
   - `title`.
   - `source`: the repository file that holds the facts. Leave it out
     when each fact of the topic came from the person. A topic without a
     `source` has no `code` and no `mermaid`.
   - `level`: `required` for what the reader cannot do without, `suggested`
     for the rest.
   - `facts`: the short, true statements that the person agreed to. The
     coach checks the person's technical details against them.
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
   Add the agreed answers at the top level of the brief, each as one line
   of 200 characters or fewer: `kind` (the kind of text), `reader` (who
   reads it and what they know), `goal` (what the reader does next),
   `scope` (what it leaves out), and `voice`. The coach judges each topic
   for that kind and that reader, and it judges wording against the
   voice. Leave out a field that the person gave no answer for.
   Add `links` at the top level of the brief when the document is likely
   to name pages that have a URL: a list of `{text, url}`, where `text` is
   1 to 6 words and `url` is an `https` URL. The coach shows a ghost link
   when the person writes those words, after it checks that the URL
   answers with a 2xx status.
   Add `repos` at the top level of the brief for the related
   repositories: a list of `{name, path}` of 8 or fewer, where `path` is
   the folder of a local checkout. Look for a checkout next to the
   repository of the doc before you ask for a path. Each folder MUST be
   in a working folder of this session. When the tool refuses one, ask
   the person to add the folder to the session, or leave it out. Do not
   clone a repository.
   Set `web` to true only when the person said yes to web search. The
   editor then shows a "Web search" switch that starts off. Tell the
   person that the coach searches the web only after they turn it on.
6. When the document follows an example in the repository, such as a
   blueprint doc, set `template.source` in the brief to the path of that
   example. The tool reads its `##` to `####` headers. Each topic
   `heading` MUST be one of them, and the topics follow their order. When
   the person names no example and the repository has no obvious one, do
   not set a template.
7. Call the `write_open` tool of the `docs-coach` server with `path` and
   `brief`.
8. When the file already has body text, the editor starts rework mode on
   its own. Plan the text and write the brief as for a new draft. Give each topic `facts`
   that the existing text can match, because the coach marks a topic
   covered only when the text holds its facts. The coach reads the text
   against the topics and shows which section covers which topic. Do not
   edit the text.
9. Open the URL that the tool returns in the Browser pane at once. Do not
   ask first.
10. Tell the person in one line that the editor is open. Do not read the
   draft, and do not edit the file. The person saves from the editor.
