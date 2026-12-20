import { EditorState } from "@codemirror/state";
import { EditorView, keymap, drawSelection } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";

const token = new URLSearchParams(location.search).get("t") ?? "";
const $ = (id: string) => document.getElementById(id)!;
const api = (path: string) => `${path}${path.includes("?") ? "&" : "?"}t=${encodeURIComponent(token)}`;

type Note = { rev: number; text: string; model: string; keyAt: number; timings: Record<string, number>; error?: string };
const live = ((window as any).__live = {
  rev: 0, saves: 0, loadedChars: 0, notes: [] as Note[], latencies: [] as number[],
  keys: { down: 0, up: 0, inputs: {} as Record<string, number> },
  conn: "connecting", loadId: Math.random().toString(36).slice(2, 8),
});

let lastKeyAt = 0;
let dirty = false;
let saving = false;
let timer: number | undefined;
let isLoading = true;

function setBanner(text: string) {
  const b = $("banner");
  b.textContent = text;
  b.style.display = text ? "block" : "none";
}

async function save() {
  if (saving) { dirty = true; return; }
  saving = true; dirty = false;
  const text = view.state.doc.toString();
  const sentAt = Date.now();
  try {
    const r = await fetch(api("/api/draft"), {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, keyAt: lastKeyAt, sentAt }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    live.rev = j.rev; live.saves++;
    $("save").textContent = `save: ok rev ${j.rev} (${Date.now() - sentAt} ms)`;
    $("pending").textContent = text.trim().length >= 20 ? "Coach is reading..." : "";
  } catch (err) {
    $("save").textContent = `save: FAILED ${err}`;
    setBanner("Cannot reach the server. The session may have ended. Your text is still on this page; the server copy is the last saved one.");
    dirty = true;
  } finally {
    saving = false;
    if (dirty) { timer = window.setTimeout(save, 400); }
  }
}

const view = new EditorView({
  parent: $("editor"),
  state: EditorState.create({
    doc: "",
    extensions: [
      history(), drawSelection(), markdown(), EditorView.lineWrapping,
      keymap.of([...defaultKeymap, ...historyKeymap]),
      EditorView.updateListener.of(u => {
        $("chars").textContent = `${u.state.doc.length} chars`;
        if (!u.docChanged || isLoading) return;
        lastKeyAt = Date.now();
        $("save").textContent = "save: pending";
        clearTimeout(timer);
        timer = window.setTimeout(save, 400);
      }),
    ],
  }),
});
(window as any).__view = view;
view.focus();

function logKey(kind: string, e: KeyboardEvent) {
  live.keys[kind === "down" ? "down" : "up"]++;
  const log = $("keylog");
  const mods = [e.metaKey && "cmd", e.ctrlKey && "ctrl", e.altKey && "alt", e.shiftKey && "shift"].filter(Boolean).join("+");
  log.textContent = `${kind} ${mods ? mods + "+" : ""}${e.key}\n` + log.textContent!.split("\n").slice(0, 3).join("\n");
}
addEventListener("keydown", e => logKey("down", e), true);
addEventListener("keyup", e => logKey("up", e), true);
addEventListener("beforeinput", e => { const t = (e as InputEvent).inputType; live.keys.inputs[t] = (live.keys.inputs[t] ?? 0) + 1; }, true);

function showNote(n: Note, isNew: boolean) {
  const el = document.createElement("div");
  el.className = "note" + (isNew ? " new" : "");
  const p = document.createElement("div");
  p.textContent = n.error ? `(no note: ${n.error})` : n.text;
  const s = document.createElement("small");
  s.textContent = `rev ${n.rev} | ${n.model || "?"} | model ${n.timings.modelMs ?? "?"} ms`;
  el.append(p, s);
  $("notes").prepend(el);
}

async function load() {
  const r = await fetch(api("/api/draft"));
  if (!r.ok) { setBanner(`Cannot load the draft: HTTP ${r.status}`); return; }
  const j = await r.json();
  live.rev = j.rev; live.loadedChars = j.text.length;
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: j.text } });
  isLoading = false;
  $("save").textContent = `save: loaded rev ${j.rev}`;
  connect();
}

let es: EventSource | undefined;
function connect() {
  es = new EventSource(api("/events"));
  es.onopen = () => { live.conn = "open"; $("conn").textContent = "server: connected"; setBanner(""); };
  es.onerror = () => {
    live.conn = "error"; $("conn").textContent = "server: DISCONNECTED";
    setBanner("The server is not reachable. If the Claude Code session ended, the server stopped. Edits cannot be saved until the session runs again.");
  };
  es.addEventListener("note", ev => {
    const n: Note = JSON.parse((ev as MessageEvent).data);
    const isReplay = n.keyAt === 0;
    const latency = Date.now() - n.keyAt;
    live.notes.push(n);
    $("pending").textContent = "";
    showNote(n, !isReplay);
    if (!isReplay && n.rev === live.rev) {
      live.latencies.push(latency);
      $("lat").textContent = `last note: ${latency} ms after last key`;
      fetch(api("/api/metric"), { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ rev: n.rev, latencyMs: latency, loadId: live.loadId, model: n.model, timings: n.timings }) }).catch(() => {});
    }
  });
}
load();
