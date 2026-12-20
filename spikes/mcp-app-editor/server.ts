import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(HERE, "..", "out");
const RESOURCE_URI = "ui://editor/editor.html";

// stdout carries the MCP protocol, so all diagnostics go to a file.
async function note(line: string): Promise<void> {
  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.appendFile(
    path.join(OUT_DIR, "server.log"),
    `${new Date().toISOString()} ${line}\n`,
  );
}

const server = new McpServer({ name: "mcp-app-editor-spike", version: "0.0.0" });

registerAppTool(
  server,
  "open_editor",
  {
    title: "Open editor",
    description:
      "Opens a Markdown text editor in the conversation. Call it when the user wants to edit text.",
    inputSchema: z.object({}),
    _meta: { ui: { resourceUri: RESOURCE_URI } },
  },
  async () => {
    await note("tool open_editor called");
    return {
      content: [
        {
          type: "text",
          text: "The editor is open. The user edits the text there. Wait for the user to send it.",
        },
      ],
    };
  },
);

// The page calls it with tools/call. Visible to the model too, to test whether the host refuses app-only tools.
registerAppTool(
  server,
  "save_text",
  {
    title: "Save editor text",
    description: "Stores the editor text on disk. Called by the editor page.",
    inputSchema: z.object({ text: z.string() }),
    _meta: { ui: { resourceUri: RESOURCE_URI, visibility: ["model", "app"] } },
  },
  async ({ text }) => {
    await fs.mkdir(OUT_DIR, { recursive: true });
    await fs.writeFile(path.join(OUT_DIR, "last-text.md"), text);
    await note(`tool save_text called, ${text.length} chars`);
    return { content: [{ type: "text", text: `Saved ${text.length} characters.` }] };
  },
);

// Model-visible tool: lets the model read what the page saved.
server.registerTool(
  "read_saved_text",
  {
    title: "Read saved editor text",
    description: "Returns the text that the editor page last saved with save_text.",
    inputSchema: z.object({}),
  },
  async () => {
    await note("tool read_saved_text called");
    try {
      const text = await fs.readFile(path.join(OUT_DIR, "last-text.md"), "utf-8");
      return { content: [{ type: "text", text }] };
    } catch {
      return { content: [{ type: "text", text: "Nothing saved yet." }] };
    }
  },
);

registerAppResource(
  server,
  "Editor",
  RESOURCE_URI,
  { mimeType: RESOURCE_MIME_TYPE },
  async () => {
    const html = await fs.readFile(path.join(HERE, "editor.html"), "utf-8");
    await note(`resource read, ${html.length} bytes`);
    return {
      contents: [{ uri: RESOURCE_URI, mimeType: RESOURCE_MIME_TYPE, text: html }],
    };
  },
);

await server.connect(new StdioServerTransport());
await note("server started");
