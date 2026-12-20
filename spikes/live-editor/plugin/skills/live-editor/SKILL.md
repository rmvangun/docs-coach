---
name: live-editor
description: Opens the live editor page for the person to write in. Use when the person asks to write with the coach or to open the editor.
---

1. Call the `open_editor` tool of the `live-editor` MCP server. It returns a URL on 127.0.0.1.
2. At once, open that URL in the Claude desktop app browser pane with the `mcp__Claude_Browser__navigate` tool. Do not ask the person first.
3. Tell the person in one line that the editor is open. Do not read or edit the draft.
