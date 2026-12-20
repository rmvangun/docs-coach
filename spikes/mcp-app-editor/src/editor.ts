import { App } from "@modelcontextprotocol/ext-apps";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, drawSelection, highlightActiveLine } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { syntaxHighlighting, defaultHighlightStyle } from "@codemirror/language";

const SEED = `# Widget CLI

A small command line tool that renders widgets.

## Install

Run \`npm install -g widget-cli\`.

## Use

1. Run \`widget init\`.
2. Edit \`widget.yaml\`.
3. Run \`widget build\`.
`;

const $ = (id: string) => document.getElementById(id)!;
const bootedAt = new Date();
const keyLog = $("keylog");
const evLog = $("evlog");
let keyCount = 0;

function flags(e: KeyboardEvent): string {
  return (
    (e.metaKey ? "cmd+" : "") + (e.ctrlKey ? "ctrl+" : "") +
    (e.altKey ? "alt+" : "") + (e.shiftKey ? "shift+" : "")
  );
}
function logKey(line: string): void {
  keyCount++;
  const div = document.createElement("div");
  div.textContent = `${String(keyCount).padStart(3, "0")} ${line}`;
  keyLog.prepend(div);
  while (keyLog.childElementCount > 60) keyLog.lastElementChild!.remove();
}
function logEv(line: string): void {
  const div = document.createElement("div");
  div.textContent = `${new Date().toISOString().slice(11, 23)} ${line}`;
  evLog.prepend(div);
  while (evLog.childElementCount > 60) evLog.lastElementChild!.remove();
}

// Log every key at the document, in the capture phase, before CodeMirror sees it.
// "defaultPrevented" is read again after the event finishes, to show who handled it.
for (const type of ["keydown", "keyup"] as const) {
  document.addEventListener(
    type,
    (e) => {
      const ke = e as KeyboardEvent;
      const row = `${type} key=${JSON.stringify(ke.key)} code=${ke.code} ${flags(ke)}${ke.isComposing ? " composing" : ""}${ke.repeat ? " repeat" : ""}`;
      queueMicrotask(() => logKey(`${row} prevented=${ke.defaultPrevented}`));
    },
    true,
  );
}
for (const type of ["beforeinput", "compositionstart", "compositionupdate", "compositionend"]) {
  document.addEventListener(
    type,
    (e) => {
      const ie = e as InputEvent;
      logKey(`${type} ${ie.inputType ?? ""} data=${JSON.stringify(ie.data ?? "")}`);
    },
    true,
  );
}

const status = $("status");
function updateStatus(view: EditorView): void {
  const s = view.state.selection.main;
  const line = view.state.doc.lineAt(s.head);
  status.textContent =
    `anchor=${s.anchor} head=${s.head} line=${line.number} col=${s.head - line.from + 1} ` +
    `chars=${view.state.doc.length} focus=${view.hasFocus}`;
}

const LS_KEY = "editor-spike-text";
let restored: string | null = null;
try {
  restored = window.localStorage.getItem(LS_KEY);
  logEv(restored === null ? "localStorage ok, nothing stored" : `localStorage restored ${restored.length} chars`);
} catch (err) {
  logEv(`localStorage blocked on read: ${String(err)}`);
}
function saveLocal(text: string): void {
  try {
    window.localStorage.setItem(LS_KEY, text);
  } catch (err) {
    logEv(`localStorage blocked on write: ${String(err)}`);
  }
}

const view = new EditorView({
  parent: $("editor"),
  state: EditorState.create({
    doc: restored ?? SEED,
    extensions: [
      history(),
      drawSelection(),
      highlightActiveLine(),
      syntaxHighlighting(defaultHighlightStyle),
      markdown(),
      EditorView.lineWrapping,
      keymap.of([...defaultKeymap, ...historyKeymap]),
      EditorView.updateListener.of((u) => {
        updateStatus(u.view);
        if (u.docChanged) {
          saveLocal(u.state.doc.toString());
          scheduleAutoContext();
        }
      }),
      EditorView.domEventHandlers({
        focus: () => updateStatus(view),
        blur: () => updateStatus(view),
      }),
    ],
  }),
});
updateStatus(view);
(window as unknown as { cmView: EditorView }).cmView = view;

// Page lifetime marker: if this changes after a scroll or collapse, the page reloaded.
$("boot").textContent = `page loaded ${bootedAt.toISOString().slice(11, 23)} id=${Math.random().toString(36).slice(2, 8)}`;
setInterval(() => {
  $("uptime").textContent = `uptime ${Math.round((Date.now() - bootedAt.getTime()) / 1000)}s`;
}, 1000);
new IntersectionObserver((entries) => {
  for (const en of entries) logEv(`visibility intersecting=${en.isIntersecting} ratio=${en.intersectionRatio.toFixed(2)}`);
}).observe($("editor"));
document.addEventListener("visibilitychange", () => logEv(`document.visibilityState=${document.visibilityState}`));
window.addEventListener("pagehide", () => logEv("pagehide"));

// MCP Apps wiring
const app = new App({ name: "editor-spike", version: "0.0.0" }, {}, { autoResize: false });

app.ontoolinput = (p) => logEv(`ontoolinput ${JSON.stringify(p.arguments ?? {})}`);
app.ontoolresult = (r) => logEv(`ontoolresult ${JSON.stringify(r.content?.[0] ?? null).slice(0, 120)}`);
app.onhostcontextchanged = (ctx) => {
  logEv(`hostcontext ${JSON.stringify(ctx).slice(0, 300)}`);
  logModes("change");
};

function logModes(when: string): void {
  const c = (app.getHostContext?.() ?? {}) as Record<string, unknown>;
  logEv(
    `display modes (${when}): current=${JSON.stringify(c.displayMode ?? null)} ` +
      `available=${JSON.stringify(c.availableDisplayModes ?? null)} ` +
      `container=${JSON.stringify(c.containerDimensions ?? null)} platform=${JSON.stringify(c.platform ?? null)}`,
  );
}
app.onteardown = async () => {
  logEv("onteardown (host asked to close)");
  return {};
};

async function run(label: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    const r = await fn();
    logEv(`${label} -> ${JSON.stringify(r).slice(0, 200)}`);
  } catch (err) {
    logEv(`${label} FAILED ${String(err)}`);
  }
}
const text = () => view.state.doc.toString();

$("btn-message").addEventListener("click", () =>
  run("ui/message", () =>
    app.sendMessage({
      role: "user",
      content: [{ type: "text", text: `Here is my edited text:\n\n${text()}` }],
    }),
  ),
);
$("btn-context").addEventListener("click", () =>
  run("ui/update-model-context", () =>
    app.updateModelContext({
      content: [{ type: "text", text: `Editor text (${new Date().toISOString()}):\n\n${text()}` }],
    }),
  ),
);
$("btn-tool").addEventListener("click", () =>
  run("tools/call save_text", () =>
    app.callServerTool({ name: "save_text", arguments: { text: text() } }),
  ),
);
$("btn-size").addEventListener("click", () => {
  const h = document.documentElement.scrollHeight;
  run("size-changed", () => app.sendSizeChanged({ height: h }));
});
$("btn-fs").addEventListener("click", () =>
  run("ui/request-display-mode fullscreen", () => app.requestDisplayMode({ mode: "fullscreen" })).then(() =>
    logModes("after fullscreen request"),
  ),
);
$("btn-pip").addEventListener("click", () =>
  run("ui/request-display-mode pip", () => app.requestDisplayMode({ mode: "pip" })).then(() =>
    logModes("after pip request"),
  ),
);

let timer: number | undefined;
function scheduleAutoContext(): void {
  if (!(document.getElementById("auto") as HTMLInputElement).checked) return;
  clearTimeout(timer);
  timer = window.setTimeout(
    () => run("auto ui/update-model-context", () =>
      app.updateModelContext({ content: [{ type: "text", text: `Editor text (auto):\n\n${text()}` }] })),
    800,
  );
}

try {
  await app.connect();
  logEv(`connected; host=${JSON.stringify(app.getHostVersion?.() ?? null)} caps=${JSON.stringify(app.getHostCapabilities?.() ?? null).slice(0, 300)}`);
  logEv(`hostContext ${JSON.stringify(app.getHostContext?.() ?? null).slice(0, 400)}`);
  logModes("load");
  app.sendSizeChanged({ height: document.documentElement.scrollHeight });
  // Test: ask for the side pane with no click. The log shows whether the host grants it.
  await run("auto ui/request-display-mode fullscreen (no click)", () =>
    app.requestDisplayMode({ mode: "fullscreen" }),
  );
  logModes("after auto fullscreen request");
} catch (err) {
  logEv(`connect FAILED ${String(err)}`);
}
