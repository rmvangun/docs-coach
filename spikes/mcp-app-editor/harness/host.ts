import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";

// Stand-in host. It is NOT the Claude desktop app. It only shows that the page speaks the protocol.
const log = document.getElementById("hostlog")!;
const events: string[] = [];
(window as unknown as { hostEvents: string[] }).hostEvents = events;
function say(line: string): void {
  events.push(line);
  const d = document.createElement("div");
  d.textContent = line;
  log.prepend(d);
}

const html = await (await fetch("/editor.html")).text();
const frame = document.getElementById("frame") as HTMLIFrameElement;
frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
const bridge = new AppBridge(
  null,
  { name: "stand-in-host", version: "0.0.0" },
  { serverTools: {}, message: { text: {} }, updateModelContext: { text: {} } },
);
bridge.oninitialized = () => {
  say("host: view initialized");
  bridge.sendToolInput({ arguments: {} });
  bridge.sendToolResult({ content: [{ type: "text", text: "The editor is open." }] });
};
bridge.onmessage = async ({ role, content }) => {
  say(`host: ui/message role=${role} first-line=${JSON.stringify((content[0] as { text: string }).text.split("\n")[0])}`);
  return {};
};
bridge.onupdatemodelcontext = async ({ content }) => {
  say(`host: ui/update-model-context ${JSON.stringify(((content?.[0] as { text?: string })?.text ?? "").length)} chars`);
  return {};
};
bridge.oncalltool = async (params) => {
  say(`host: tools/call ${params.name}`);
  return { content: [{ type: "text", text: "stand-in ok" }] };
};
bridge.onsizechange = ({ height }) => {
  if (height) frame.style.height = `${Math.ceil(height)}px`;
  say(`host: size-changed height=${height}`);
};
bridge.onrequestdisplaymode = async ({ mode }) => {
  say(`host: request-display-mode ${mode}`);
  return { mode: "inline" as const };
};
await bridge.connect(new PostMessageTransport(frame.contentWindow!, frame.contentWindow!));
frame.srcdoc = html;
