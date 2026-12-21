"use strict";
// The editor server. Claude Code starts it as a stdio MCP server with no
// tools of its own. It serves the editor page on 127.0.0.1, keeps the draft
// of each document, and passes each model check and each save to the hooks
// module through the spool. The server has no API key and no model.
var __extends = (this && this.__extends) || (function () {
    var extendStatics = function (d, b) {
        extendStatics = Object.setPrototypeOf ||
            ({ __proto__: [] } instanceof Array && function (d, b) { d.__proto__ = b; }) ||
            function (d, b) { for (var p in b) if (Object.prototype.hasOwnProperty.call(b, p)) d[p] = b[p]; };
        return extendStatics(d, b);
    };
    return function (d, b) {
        if (typeof b !== "function" && b !== null)
            throw new TypeError("Class extends value " + String(b) + " is not a constructor or null");
        extendStatics(d, b);
        function __() { this.constructor = d; }
        d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
    };
})();
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
var _a, _b, _c;
Object.defineProperty(exports, "__esModule", { value: true });
var node_crypto_1 = require("node:crypto");
var node_fs_1 = require("node:fs");
var node_http_1 = require("node:http");
var node_os_1 = require("node:os");
var node_path_1 = require("node:path");
var node_url_1 = require("node:url");
var brief_1 = require("../../lib/brief");
var coverage_1 = require("../../lib/coverage");
var draft_1 = require("../../lib/draft");
var links_1 = require("../../lib/links");
var notes_1 = require("../../lib/notes");
var paths_1 = require("../../lib/paths");
var rework_1 = require("../../lib/rework");
var text_1 = require("../../lib/text");
var store_1 = require("./store");
var HERE = node_path_1.default.dirname((0, node_url_1.fileURLToPath)(import.meta.url));
var ROOT = (_a = process.env.CLAUDE_PLUGIN_ROOT) !== null && _a !== void 0 ? _a : node_path_1.default.resolve(HERE, '..');
var SESSION = ((_b = process.env.CLAUDE_CODE_SESSION_ID) !== null && _b !== void 0 ? _b : 'nosession').replace(/[^\w-]/g, '');
var DATA = (_c = process.env.CLAUDE_PLUGIN_DATA) !== null && _c !== void 0 ? _c : node_path_1.default.join(node_os_1.default.homedir(), '.claude', 'plugins', 'data', 'docs-coach');
var SPOOL = node_path_1.default.join(ROOT, 'spool', SESSION);
// The files that the page loads on demand, by request path.
var CHUNKS = new Map([
    ['/mermaid.js', 'mermaid.js'],
    ['/dictionary.js', 'dictionary.js'],
]);
var BODY_MAX = 3000000;
var COVER_PAUSE_MS = 3000;
var COVER_GAP_MS = 8000;
var COVER_URGENT_MS = 1000;
var COVER_URGENT_GAP_MS = 3000;
var COVER_MIN_CHARS = 20;
var WAIT_MODEL_MS = 70000;
var WAIT_SAVE_MS = 15000;
node_fs_1.default.mkdirSync(SPOOL, { recursive: true });
var token = node_crypto_1.default.randomBytes(16).toString('hex');
var port = 0;
var sleep = function (ms) { return new Promise(function (resolve) { return setTimeout(resolve, ms); }); };
var isSame = function (a, b) {
    var left = Buffer.from(a !== null && a !== void 0 ? a : '');
    var right = Buffer.from(b);
    return left.length === right.length && node_crypto_1.default.timingSafeEqual(left, right);
};
// ---- the spool ----------------------------------------------------------
var writeAtomic = function (file, value) {
    node_fs_1.default.writeFileSync("".concat(file, ".tmp"), JSON.stringify(value));
    node_fs_1.default.renameSync("".concat(file, ".tmp"), file);
};
// Sends a request to the hooks module and waits for its answer.
var ask = function (request, timeoutMs) { return __awaiter(void 0, void 0, void 0, function () {
    var reply, end, answer;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                reply = node_path_1.default.join(SPOOL, "rep-".concat(request.id, ".json"));
                writeAtomic(node_path_1.default.join(SPOOL, "req-".concat(request.id, ".json")), request);
                end = Date.now() + timeoutMs;
                _a.label = 1;
            case 1:
                if (!(Date.now() < end)) return [3 /*break*/, 3];
                if (node_fs_1.default.existsSync(reply)) {
                    try {
                        answer = JSON.parse(node_fs_1.default.readFileSync(reply, 'utf8'));
                        node_fs_1.default.rmSync(reply, { force: true });
                        return [2 /*return*/, answer];
                    }
                    catch (_b) {
                        // The file is not complete yet. Read it again.
                    }
                }
                return [4 /*yield*/, sleep(100)];
            case 2:
                _a.sent();
                return [3 /*break*/, 1];
            case 3:
                node_fs_1.default.rmSync(node_path_1.default.join(SPOOL, "req-".concat(request.id, ".json")), { force: true });
                return [2 /*return*/, { id: request.id, ok: false, error: 'The plugin did not answer. Check that the session still runs.' }];
        }
    });
}); };
var newId = function (kind) { return "".concat(kind, "-").concat(node_crypto_1.default.randomBytes(5).toString('hex')); };
var docs = new Map();
var send = function (doc, event, data) {
    var message = "event: ".concat(event, "\ndata: ").concat(JSON.stringify(data), "\n\n");
    for (var _i = 0, _a = doc.clients; _i < _a.length; _i++) {
        var client = _a[_i];
        client.write(message);
    }
};
var persist = function (doc) {
    try {
        (0, store_1.writeDraft)(DATA, doc.draft);
    }
    catch (_a) {
        // The draft copy is a convenience. A failed write must not stop the editor.
    }
};
var openDoc = function (request) {
    var _a;
    var parsed = (0, brief_1.parseBrief)(request.brief);
    if (!parsed.isValid)
        return { error: parsed.reason };
    var key = (0, paths_1.draftName)(request.abs);
    var old = docs.get(key);
    var fileText = request.text;
    var draft = (0, draft_1.startDraft)(request.abs, parsed.brief, fileText, (_a = old === null || old === void 0 ? void 0 : old.draft) !== null && _a !== void 0 ? _a : (0, store_1.readDraft)(DATA, request.abs, fileText));
    var doc = old !== null && old !== void 0 ? old : {
        key: key,
        path: request.path,
        abs: request.abs,
        brief: parsed.brief,
        draft: draft,
        gate: new notes_1.NoteGate(notes_1.GATE),
        clients: new Set(),
        lastChecked: '',
        lastCheckAt: 0,
        isChecking: false,
        coverTimer: undefined,
        isSaving: false,
        isRework: false,
        rework: undefined,
    };
    // A new base text needs a new coverage check, even when the text is the
    // same as the text that the last check read.
    if (old !== undefined && old.draft.baseHash !== draft.baseHash)
        doc.lastChecked = '';
    doc.isRework = (0, rework_1.isRework)(fileText !== null && fileText !== void 0 ? fileText : '');
    if (!doc.isRework)
        doc.rework = undefined;
    doc.path = request.path;
    doc.brief = parsed.brief;
    doc.draft = draft;
    docs.set(key, doc);
    persist(doc);
    scheduleCoverage(doc, doc.isRework && doc.rework === undefined);
    send(doc, 'state', stateOf(doc));
    return { url: "http://127.0.0.1:".concat(port, "/?t=").concat(token, "&d=").concat(key) };
};
var stateOf = function (doc) {
    var _a, _b;
    return ({
        path: doc.path,
        text: doc.draft.text,
        brief: doc.brief,
        statuses: doc.draft.statuses,
        skippedQuestions: doc.draft.skippedQuestions,
        scaffolds: (_a = doc.draft.scaffolds) !== null && _a !== void 0 ? _a : [],
        isRework: doc.isRework,
        rework: (_b = doc.rework) !== null && _b !== void 0 ? _b : null,
        isSaved: (0, paths_1.hashText)(doc.draft.text) === doc.draft.baseHash,
    });
};
var errorText = function (error) { return (error instanceof Error ? error.message : 'The check failed.'); };
// ---- coverage -----------------------------------------------------------
// `isUrgent` is for a new paragraph: the person is about to write about the
// next topic, so the check runs after a shorter pause.
var scheduleCoverage = function (doc, isUrgent) {
    if (isUrgent === void 0) { isUrgent = false; }
    if (doc.coverTimer !== undefined)
        clearTimeout(doc.coverTimer);
    var pause = isUrgent ? COVER_URGENT_MS : COVER_PAUSE_MS;
    var gap = isUrgent ? COVER_URGENT_GAP_MS : COVER_GAP_MS;
    var wait = Math.max(pause, doc.lastCheckAt + gap - Date.now());
    doc.coverTimer = setTimeout(function () { return void checkCoverage(doc); }, wait);
};
var checkCoverage = function (doc) { return __awaiter(void 0, void 0, void 0, function () {
    var text, own, kind, answer, replies, next, error_1;
    var _a, _b;
    return __generator(this, function (_c) {
        switch (_c.label) {
            case 0:
                doc.coverTimer = undefined;
                text = doc.draft.text;
                own = (0, text_1.withoutScaffolds)(text, (_a = doc.draft.scaffolds) !== null && _a !== void 0 ? _a : []);
                if (doc.isChecking)
                    return [2 /*return*/, scheduleCoverage(doc)];
                if (text === doc.lastChecked || (0, text_1.proseOf)(own).trim().length < COVER_MIN_CHARS)
                    return [2 /*return*/];
                doc.isChecking = true;
                doc.lastCheckAt = Date.now();
                send(doc, 'busy', { what: 'coverage' });
                _c.label = 1;
            case 1:
                _c.trys.push([1, 3, 4, 5]);
                kind = doc.isRework ? 'rework' : 'coverage';
                return [4 /*yield*/, ask({ id: newId('cov'), kind: kind, brief: doc.brief, text: own }, WAIT_MODEL_MS)];
            case 2:
                answer = _c.sent();
                if (answer.ok && answer.kind === 'rework' && (0, rework_1.isReworkShape)(answer.rework, doc.brief)) {
                    doc.lastChecked = text;
                    doc.rework = answer.rework;
                    doc.draft.statuses = (0, coverage_1.markHeadings)((0, rework_1.statusesFromRework)(doc.draft.statuses, answer.rework), doc.brief, doc.draft.text);
                    persist(doc);
                    send(doc, 'rework', { rework: doc.rework, statuses: doc.draft.statuses });
                }
                else if (answer.ok && answer.kind === 'coverage') {
                    doc.lastChecked = text;
                    replies = answer.topics;
                    next = (0, coverage_1.applyCoverage)(doc.draft.statuses, replies, (0, text_1.withoutScaffolds)(doc.draft.text, (_b = doc.draft.scaffolds) !== null && _b !== void 0 ? _b : []));
                    doc.draft.statuses = (0, coverage_1.markHeadings)(next, doc.brief, doc.draft.text);
                    persist(doc);
                    send(doc, 'statuses', { statuses: doc.draft.statuses });
                }
                else {
                    send(doc, 'problem', { what: 'coverage', error: answer.ok ? 'The answer is not valid.' : answer.error });
                }
                return [3 /*break*/, 5];
            case 3:
                error_1 = _c.sent();
                send(doc, 'problem', { what: 'coverage', error: errorText(error_1) });
                return [3 /*break*/, 5];
            case 4:
                doc.isChecking = false;
                send(doc, 'idle', { what: 'coverage' });
                if (doc.draft.text !== doc.lastChecked)
                    scheduleCoverage(doc);
                return [7 /*endfinally*/];
            case 5: return [2 /*return*/];
        }
    });
}); };
// ---- review -------------------------------------------------------------
var linkedNames = function (doc) {
    var names = __spreadArray([], doc.draft.text.matchAll(/\[([^\]\n]{1,80})\]\([^)\n]*\)/g), true).map(function (one) { var _a; return (_a = one[1]) !== null && _a !== void 0 ? _a : ''; });
    return __spreadArray([], new Set(__spreadArray(__spreadArray([], names, true), doc.draft.tried, true)), true).slice(-60);
};
var review = function (doc, body) { return __awaiter(void 0, void 0, void 0, function () {
    var now;
    return __generator(this, function (_a) {
        now = Date.now();
        if (!doc.gate.canAsk(now))
            return [2 /*return*/, false];
        doc.gate.start(now);
        void (function () { return __awaiter(void 0, void 0, void 0, function () {
            var answer, error_2;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0:
                        _a.trys.push([0, 2, 3, 4]);
                        return [4 /*yield*/, ask({
                                id: newId('rev'),
                                kind: 'review',
                                abs: doc.abs,
                                brief: doc.brief,
                                paragraph: body.paragraph,
                                before: body.before,
                                linked: linkedNames(doc),
                                headings: (0, links_1.headingsOf)(doc.draft.text),
                                wantNotes: body.visible < notes_1.MAX_VISIBLE,
                            }, WAIT_MODEL_MS)];
                    case 1:
                        answer = _a.sent();
                        if (answer.ok && answer.kind === 'review') {
                            doc.draft.tried = __spreadArray(__spreadArray([], doc.draft.tried, true), answer.links.map(function (one) { return one.text; }), true).slice(-60);
                            persist(doc);
                            send(doc, 'review', { paragraph: body.paragraph, notes: answer.notes, links: answer.links });
                        }
                        else {
                            send(doc, 'problem', { what: 'review', error: answer.ok ? 'The answer is not valid.' : answer.error });
                        }
                        return [3 /*break*/, 4];
                    case 2:
                        error_2 = _a.sent();
                        send(doc, 'problem', { what: 'review', error: errorText(error_2) });
                        return [3 /*break*/, 4];
                    case 3:
                        doc.gate.finish();
                        return [7 /*endfinally*/];
                    case 4: return [2 /*return*/];
                }
            });
        }); })();
        return [2 /*return*/, true];
    });
}); };
// ---- save ---------------------------------------------------------------
var save = function (doc, text) { return __awaiter(void 0, void 0, void 0, function () {
    var answer;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                if (doc.isSaving)
                    return [2 /*return*/, { ok: false, error: 'A save is running.' }];
                doc.isSaving = true;
                _a.label = 1;
            case 1:
                _a.trys.push([1, , 3, 4]);
                return [4 /*yield*/, ask({ id: newId('save'), kind: 'save', abs: doc.abs, text: text }, WAIT_SAVE_MS)];
            case 2:
                answer = _a.sent();
                if (!answer.ok)
                    return [2 /*return*/, { ok: false, error: answer.error }];
                doc.draft.text = text;
                doc.draft.baseHash = (0, paths_1.hashText)(text);
                persist(doc);
                return [2 /*return*/, { ok: true }];
            case 3:
                doc.isSaving = false;
                return [7 /*endfinally*/];
            case 4: return [2 /*return*/];
        }
    });
}); };
// ---- http ---------------------------------------------------------------
var BodyTooBig = /** @class */ (function (_super) {
    __extends(BodyTooBig, _super);
    function BodyTooBig() {
        return _super !== null && _super.apply(this, arguments) || this;
    }
    return BodyTooBig;
}(Error));
// Reads the body as bytes and stops at BODY_MAX: the request stops
// delivering data, and the promise settles once.
var readBody = function (req) {
    return new Promise(function (resolve, reject) {
        var parts = [];
        var size = 0;
        var onData = function (chunk) {
            size += chunk.length;
            if (size > BODY_MAX) {
                req.off('data', onData);
                req.pause();
                reject(new BodyTooBig('The body is too big.'));
                return;
            }
            parts.push(chunk);
        };
        req.on('data', onData);
        req.on('end', function () { return resolve(Buffer.concat(parts).toString('utf8')); });
        req.on('error', reject);
    });
};
var json = function (res, status, value) {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(JSON.stringify(value));
};
var isString = function (value) { return typeof value === 'string'; };
var handle = function (req, res) { return __awaiter(void 0, void 0, void 0, function () {
    var url, deny, hosts, origin, headers, file, chunk, file, doc, beat_1, body, _a, _b, error_3, scaffolds, rest, isAccepted, _c, _d;
    var _e, _f, _g, _h;
    return __generator(this, function (_j) {
        switch (_j.label) {
            case 0:
                url = new URL((_e = req.url) !== null && _e !== void 0 ? _e : '/', 'http://x');
                deny = function (status, message) {
                    res.writeHead(status, { 'content-type': 'text/plain' });
                    res.end(message);
                };
                hosts = ["127.0.0.1:".concat(port), "localhost:".concat(port)];
                if (!hosts.includes((_f = req.headers.host) !== null && _f !== void 0 ? _f : ''))
                    return [2 /*return*/, deny(403, 'The host is not allowed.')];
                origin = req.headers.origin;
                if (origin !== undefined && !hosts.some(function (host) { return origin === "http://".concat(host); }))
                    return [2 /*return*/, deny(403, 'The origin is not allowed.')];
                if (!isSame(url.searchParams.get('t'), token))
                    return [2 /*return*/, deny(401, 'A token is required.')];
                headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
                if (url.pathname === '/' && req.method === 'GET') {
                    res.writeHead(200, __assign(__assign({}, headers), { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; connect-src 'self'" }));
                    return [2 /*return*/, void res.end(node_fs_1.default.readFileSync(node_path_1.default.join(HERE, 'editor.html')))];
                }
                // The grammar check loads Harper as WebAssembly. The file is stored
                // compressed with Brotli, and the browser expands it.
                if (url.pathname === '/harper.wasm' && req.method === 'GET') {
                    file = void 0;
                    try {
                        file = node_fs_1.default.readFileSync(node_path_1.default.join(HERE, 'harper.wasm.br'));
                    }
                    catch (_k) {
                        return [2 /*return*/, deny(404, 'The grammar file is missing.')];
                    }
                    res.writeHead(200, __assign(__assign({}, headers), { 'content-type': 'application/wasm', 'content-encoding': 'br', 'content-length': file.length }));
                    return [2 /*return*/, void res.end(file)];
                }
                chunk = req.method === 'GET' ? CHUNKS.get(url.pathname) : undefined;
                if (chunk !== undefined) {
                    file = void 0;
                    try {
                        file = node_fs_1.default.readFileSync(node_path_1.default.join(HERE, chunk));
                    }
                    catch (_l) {
                        return [2 /*return*/, deny(404, 'The file is missing.')];
                    }
                    res.writeHead(200, __assign(__assign({}, headers), { 'content-type': 'text/javascript; charset=utf-8', 'content-length': file.length }));
                    return [2 /*return*/, void res.end(file)];
                }
                doc = docs.get((_g = url.searchParams.get('d')) !== null && _g !== void 0 ? _g : '');
                if (doc === undefined)
                    return [2 /*return*/, deny(404, 'This document is not open.')];
                if (url.pathname === '/api/doc' && req.method === 'GET')
                    return [2 /*return*/, json(res, 200, stateOf(doc))];
                if (url.pathname === '/api/events' && req.method === 'GET') {
                    res.writeHead(200, __assign(__assign({}, headers), { 'content-type': 'text/event-stream', connection: 'keep-alive' }));
                    res.write('retry: 2000\n\n');
                    doc.clients.add(res);
                    beat_1 = setInterval(function () { return res.write(': beat\n\n'); }, 15000);
                    req.on('close', function () {
                        clearInterval(beat_1);
                        doc.clients.delete(res);
                    });
                    return [2 /*return*/];
                }
                if (req.method !== 'POST')
                    return [2 /*return*/, deny(404, 'Not found.')];
                _j.label = 1;
            case 1:
                _j.trys.push([1, 3, , 4]);
                _b = (_a = JSON).parse;
                return [4 /*yield*/, readBody(req)];
            case 2:
                body = _b.apply(_a, [_j.sent()]);
                return [3 /*break*/, 4];
            case 3:
                error_3 = _j.sent();
                if (error_3 instanceof BodyTooBig) {
                    res.writeHead(413, { 'content-type': 'text/plain', connection: 'close' });
                    res.end('The body is too big.', function () { return req.destroy(); });
                    return [2 /*return*/];
                }
                return [2 /*return*/, deny(400, 'The body is not valid JSON.')];
            case 4:
                if (url.pathname === '/api/text') {
                    if (!isString(body.text))
                        return [2 /*return*/, deny(400, 'text is required.')];
                    scaffolds = (_h = body.scaffolds) !== null && _h !== void 0 ? _h : [];
                    if (!Array.isArray(scaffolds) || scaffolds.length > 40 || scaffolds.some(function (one) { return !isString(one) || one.length > 20000; })) {
                        return [2 /*return*/, deny(400, 'scaffolds must be a list of text.')];
                    }
                    doc.draft.text = body.text;
                    doc.draft.scaffolds = scaffolds;
                    doc.draft.statuses = (0, coverage_1.markHeadings)(doc.draft.statuses, doc.brief, body.text);
                    persist(doc);
                    scheduleCoverage(doc, body.urgent === true);
                    return [2 /*return*/, json(res, 200, { ok: true, statuses: doc.draft.statuses })];
                }
                if (url.pathname === '/api/topic') {
                    if (!isString(body.id) || typeof body.skipped !== 'boolean')
                        return [2 /*return*/, deny(400, 'id and skipped are required.')];
                    doc.draft.statuses = (0, coverage_1.setSkipped)(doc.draft.statuses, body.id, body.skipped);
                    persist(doc);
                    return [2 /*return*/, json(res, 200, { ok: true, statuses: doc.draft.statuses })];
                }
                if (url.pathname === '/api/question') {
                    if (!isString(body.id) || typeof body.skipped !== 'boolean')
                        return [2 /*return*/, deny(400, 'id and skipped are required.')];
                    rest = doc.draft.skippedQuestions.filter(function (one) { return one !== body.id; });
                    doc.draft.skippedQuestions = body.skipped ? __spreadArray(__spreadArray([], rest, true), [body.id], false) : rest;
                    persist(doc);
                    return [2 /*return*/, json(res, 200, { ok: true, skippedQuestions: doc.draft.skippedQuestions })];
                }
                if (!(url.pathname === '/api/review')) return [3 /*break*/, 6];
                if (!isString(body.paragraph) || !isString(body.before) || typeof body.visible !== 'number') {
                    return [2 /*return*/, deny(400, 'paragraph, before, and visible are required.')];
                }
                return [4 /*yield*/, review(doc, { paragraph: body.paragraph, before: body.before, visible: body.visible })];
            case 5:
                isAccepted = _j.sent();
                return [2 /*return*/, json(res, 200, { ok: true, isAccepted: isAccepted })];
            case 6:
                if (!(url.pathname === '/api/save')) return [3 /*break*/, 8];
                if (!isString(body.text))
                    return [2 /*return*/, deny(400, 'text is required.')];
                _c = json;
                _d = [res, 200];
                return [4 /*yield*/, save(doc, body.text)];
            case 7: return [2 /*return*/, _c.apply(void 0, _d.concat([_j.sent()]))];
            case 8:
                deny(404, 'Not found.');
                return [2 /*return*/];
        }
    });
}); };
var server = node_http_1.default.createServer(function (req, res) {
    handle(req, res).catch(function () {
        if (!res.headersSent)
            res.writeHead(500);
        res.end();
    });
});
await new Promise(function (resolve) { return server.listen(0, '127.0.0.1', resolve); });
port = server.address().port;
// The hooks module writes `open-<key>.json` when `write_open` runs. The
// server answers with `url-<key>.json`.
setInterval(function () {
    var names = [];
    try {
        names = node_fs_1.default.readdirSync(SPOOL);
    }
    catch (_a) {
        return;
    }
    for (var _i = 0, names_1 = names; _i < names_1.length; _i++) {
        var name_1 = names_1[_i];
        var match = /^open-([\w-]+)\.json$/.exec(name_1);
        if (match === null)
            continue;
        var file = node_path_1.default.join(SPOOL, name_1);
        var answer = void 0;
        try {
            answer = openDoc(JSON.parse(node_fs_1.default.readFileSync(file, 'utf8')));
            node_fs_1.default.rmSync(file, { force: true });
        }
        catch (error) {
            node_fs_1.default.rmSync(file, { force: true });
            answer = { error: error instanceof Error ? error.message : 'The request failed.' };
        }
        writeAtomic(node_path_1.default.join(SPOOL, "url-".concat(match[1], ".json")), answer);
    }
}, 50);
// ---- stdio MCP ----------------------------------------------------------
// The server has no tools. It answers the handshake so that Claude Code
// keeps it running.
var reply = function (message) { return void process.stdout.write("".concat(JSON.stringify(message), "\n")); };
var buffer = '';
process.stdin.on('data', function (chunk) {
    var _a, _b;
    buffer += chunk.toString('utf8');
    for (var end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
        var line = buffer.slice(0, end);
        buffer = buffer.slice(end + 1);
        if (line.trim() === '')
            continue;
        var message = void 0;
        try {
            message = JSON.parse(line);
        }
        catch (_c) {
            continue;
        }
        if (message.id === undefined)
            continue;
        if (message.method === 'initialize') {
            reply({
                jsonrpc: '2.0',
                id: message.id,
                result: {
                    protocolVersion: (_b = (_a = message.params) === null || _a === void 0 ? void 0 : _a.protocolVersion) !== null && _b !== void 0 ? _b : '2025-06-18',
                    capabilities: { tools: {} },
                    serverInfo: { name: 'editor', version: '0.1.0' },
                },
            });
        }
        else if (message.method === 'tools/list') {
            reply({ jsonrpc: '2.0', id: message.id, result: { tools: [] } });
        }
        else {
            reply({ jsonrpc: '2.0', id: message.id, result: {} });
        }
    }
});
var quit = function () {
    node_fs_1.default.rmSync(SPOOL, { recursive: true, force: true });
    process.exit(0);
};
process.stdin.on('end', quit);
process.on('SIGTERM', quit);
process.on('SIGINT', quit);
