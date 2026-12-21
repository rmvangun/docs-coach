"use strict";
// The hooks module of the plugin. It runs in the Claude Code session and
// has the session's tools: its files, its working folders, and its model.
// It does three jobs:
//
// 1. It serves the `write_open` tool, which opens the editor on a file.
//    The tool refuses a path that is not in a working folder of the session.
// 2. It answers the requests of the editor server. The server has no model
//    and no access to the session, so each check that calls the model, and
//    each save to the file, goes through this module.
// 3. It keeps the spool: the folder of request and answer files that the
//    module and the server share.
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.register = void 0;
var brief_1 = require("../lib/brief");
var template_1 = require("../lib/template");
var coach_1 = require("../lib/coach");
var coverage_1 = require("../lib/coverage");
var links_1 = require("../lib/links");
var notes_1 = require("../lib/notes");
var paths_1 = require("../lib/paths");
var rework_1 = require("../lib/rework");
var text_1 = require("../lib/text");
var TOOL = 'mcp__docs-coach__write_open';
var DOC_FILE = /\.(md|markdown|mdx|txt)$/i;
var TEXT_MAX = 2000000;
var FILES_MAX = 60;
var SOURCE_MAX = 400000;
var stopLoop;
var register = function (on) {
    on('session.start', function ($, e, next) { return __awaiter(void 0, void 0, void 0, function () {
        var session;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0: return [4 /*yield*/, $.tool.register({
                        name: 'write_open',
                        description: [
                            'Open the Docs Coach editor on a Markdown file that a person writes themselves.',
                            'Call it after you read the repository and built the brief: the topics that the doc',
                            'has to cover. Each topic has a title, a source file of the repository, and a level',
                            '("required" or "suggested"). It may have short facts from the source, a section',
                            'header (`heading`), a block of code that is a verbatim part of the source file',
                            '(`code`), a Mermaid diagram (`mermaid`), and a question (`ask`). The brief may name a',
                            '`template`: a file of the repository, an example doc that the new doc follows. The topics',
                            'then follow the order of its sections, and a topic may have a `mermaid` diagram only in a',
                            'section where the template has one. The path MUST be in a working folder of the session.',
                            'Returns a URL to open in the Browser pane. Do not write any text into the file.',
                        ].join(' '),
                        inputSchema: {
                            type: 'object',
                            properties: {
                                path: { type: 'string', description: 'The Markdown file that the person writes.' },
                                brief: {
                                    type: 'object',
                                    properties: {
                                        template: {
                                            type: 'object',
                                            description: 'The example doc that the new doc follows. The `heading` of each topic is a section header of it.',
                                            properties: { source: { type: 'string', description: 'A file of the repository.' } },
                                            required: ['source'],
                                        },
                                        links: {
                                            type: 'array',
                                            description: 'URLs that the research found. When the person writes the name, the editor offers a link to the URL.',
                                            items: {
                                                type: 'object',
                                                properties: {
                                                    text: { type: 'string', description: 'The name, 1 to 6 words, as the person would write it.' },
                                                    url: { type: 'string', description: 'An https URL.' },
                                                },
                                                required: ['text', 'url'],
                                            },
                                        },
                                        topics: {
                                            type: 'array',
                                            items: {
                                                type: 'object',
                                                properties: {
                                                    id: { type: 'string', description: 'Optional. Lower case words joined with "-".' },
                                                    title: { type: 'string' },
                                                    source: { type: 'string', description: 'The repository file that holds the facts.' },
                                                    level: { type: 'string', enum: ['required', 'suggested'] },
                                                    facts: { type: 'array', items: { type: 'string' } },
                                                    heading: { type: 'string', description: 'A section header such as "## Install".' },
                                                    code: {
                                                        type: 'object',
                                                        properties: { lang: { type: 'string' }, text: { type: 'string' } },
                                                        required: ['text'],
                                                    },
                                                    mermaid: {
                                                        type: 'string',
                                                        description: 'Mermaid source without a fence, such as "flowchart TD". Only where the template has a diagram.',
                                                    },
                                                    ask: { type: 'string', description: 'The question for the person.' },
                                                },
                                                required: ['title', 'source', 'level'],
                                            },
                                        },
                                    },
                                    required: ['topics'],
                                },
                            },
                            required: ['path', 'brief'],
                            additionalProperties: false,
                        },
                    })];
                case 1:
                    _a.sent();
                    return [4 /*yield*/, $.session.id()];
                case 2:
                    session = _a.sent();
                    stopLoop === null || stopLoop === void 0 ? void 0 : stopLoop();
                    stopLoop = startLoop($, "".concat($.plugin.root, "/spool/").concat(session));
                    return [2 /*return*/, next(e)];
            }
        });
    }); });
    on('tool.run', { tool: TOOL }, function ($, e) { return __awaiter(void 0, void 0, void 0, function () {
        var args, opened, session, dir, key, i, file, answer, _a, _b;
        var _c;
        return __generator(this, function (_d) {
            switch (_d.label) {
                case 0:
                    args = e;
                    return [4 /*yield*/, openDoc($, args.path, args.brief)];
                case 1:
                    opened = _d.sent();
                    if ('error' in opened)
                        return [2 /*return*/, { deny: opened.error }];
                    return [4 /*yield*/, $.session.id()];
                case 2:
                    session = _d.sent();
                    dir = "".concat($.plugin.root, "/spool/").concat(session);
                    key = Math.random().toString(16).slice(2, 10);
                    return [4 /*yield*/, $.fs.write("".concat(dir, "/open-").concat(key, ".json"), JSON.stringify(opened.request))];
                case 3:
                    _d.sent();
                    i = 0;
                    _d.label = 4;
                case 4:
                    if (!(i < 200)) return [3 /*break*/, 10];
                    return [4 /*yield*/, $.clock.sleep(50)];
                case 5:
                    _d.sent();
                    file = "".concat(dir, "/url-").concat(key, ".json");
                    return [4 /*yield*/, $.fs.exists(file)];
                case 6:
                    if (!_d.sent()) return [3 /*break*/, 9];
                    _b = (_a = JSON).parse;
                    return [4 /*yield*/, $.fs.read(file)];
                case 7:
                    answer = _b.apply(_a, [_d.sent()]);
                    return [4 /*yield*/, $.fs.remove(file)];
                case 8:
                    _d.sent();
                    if (answer.url === undefined)
                        return [2 /*return*/, { deny: (_c = answer.error) !== null && _c !== void 0 ? _c : 'The editor server refused the doc.' }];
                    return [2 /*return*/, {
                            result: [
                                "Editor URL: ".concat(answer.url),
                                'Open this URL in the Browser pane now. The person writes in the editor.',
                                'Do not write text into the file, and do not call this tool again for the same file',
                                'unless the brief changes.',
                            ].join('\n'),
                        }];
                case 9:
                    i++;
                    return [3 /*break*/, 4];
                case 10: return [2 /*return*/, { deny: 'The editor server did not answer. Check that the plugin MCP server "editor" is connected.' }];
            }
        });
    }); });
};
exports.register = register;
var lookOf = function ($) { return ({
    stat: function (path, options) { return $.fs.stat(path, options); },
    exists: function (path) { return $.fs.exists(path); },
}); };
var home = function ($) { return __awaiter(void 0, void 0, void 0, function () { var _a; return __generator(this, function (_b) {
    switch (_b.label) {
        case 0: return [4 /*yield*/, $.env.get('HOME')];
        case 1: return [2 /*return*/, (_a = (_b.sent())) !== null && _a !== void 0 ? _a : '~'];
    }
}); }); };
var addedFolders = function ($) { return __awaiter(void 0, void 0, void 0, function () {
    var value, rules, _a;
    var _b;
    return __generator(this, function (_c) {
        switch (_c.label) {
            case 0:
                _c.trys.push([0, 2, , 3]);
                return [4 /*yield*/, $.state.get({ plugin: 'engine', key: 'rules' })];
            case 1:
                value = (_c.sent()).value;
                rules = value;
                return [2 /*return*/, ((_b = rules === null || rules === void 0 ? void 0 : rules.directories) !== null && _b !== void 0 ? _b : []).map(function (one) { return one.path; })];
            case 2:
                _a = _c.sent();
                return [2 /*return*/, []];
            case 3: return [2 /*return*/];
        }
    });
}); };
// Checks that `path` is in a working folder of the session: the folder
// that the session started in, its root, or a folder that the person
// added. The check compares where the path and the folders land with each
// symbolic link followed, so a link in a working folder cannot open a
// file outside all of them.
var inside = function ($, path) { return __awaiter(void 0, void 0, void 0, function () {
    var cwd, root, userHome, abs, folders, _a, look, real, realFolders, isIn;
    return __generator(this, function (_b) {
        switch (_b.label) {
            case 0: return [4 /*yield*/, $.session.cwd()];
            case 1:
                cwd = _b.sent();
                return [4 /*yield*/, $.session.root()];
            case 2:
                root = _b.sent();
                return [4 /*yield*/, home($)];
            case 3:
                userHome = _b.sent();
                abs = (0, paths_1.resolvePath)(cwd, path, userHome);
                _a = [[cwd, root]];
                return [4 /*yield*/, addedFolders($)];
            case 4:
                folders = __spreadArray.apply(void 0, _a.concat([(_b.sent()), true]));
                look = lookOf($);
                return [4 /*yield*/, (0, paths_1.realPathOf)(look, abs)];
            case 5:
                real = _b.sent();
                return [4 /*yield*/, Promise.all(folders.map(function (one) { return (0, paths_1.realPathOf)(look, (0, paths_1.resolvePath)('/', one, userHome)); }))];
            case 6:
                realFolders = _b.sent();
                isIn = real !== undefined && realFolders.some(function (folder) { return folder !== undefined && (0, paths_1.isUnder)(real, folder); });
                if (!isIn)
                    return [2 /*return*/, { error: "".concat(path, " is not under a working folder of this session (").concat(folders.join(', '), ").") }];
                return [2 /*return*/, { abs: abs, real: real }];
        }
    });
}); };
var openDoc = function ($, path, rawBrief) { return __awaiter(void 0, void 0, void 0, function () {
    var place, brief, cwd, userHome, source, file, templateText, found, _i, _a, topic, source, text_2, exists, text, _b;
    return __generator(this, function (_c) {
        switch (_c.label) {
            case 0:
                if (typeof path !== 'string' || path.trim() === '')
                    return [2 /*return*/, { error: '`path` must be a file path.' }];
                return [4 /*yield*/, inside($, path)];
            case 1:
                place = _c.sent();
                if ('error' in place)
                    return [2 /*return*/, place];
                if (!DOC_FILE.test(place.abs) || !DOC_FILE.test(place.real)) {
                    return [2 /*return*/, { error: "".concat(path, " is not a Markdown or text file.") }];
                }
                brief = (0, brief_1.parseBrief)(rawBrief);
                if (!brief.isValid)
                    return [2 /*return*/, { error: "The brief is not valid: ".concat(brief.reason) }];
                return [4 /*yield*/, $.session.cwd()];
            case 2:
                cwd = _c.sent();
                return [4 /*yield*/, home($)];
            case 3:
                userHome = _c.sent();
                if (!(brief.brief.template !== undefined)) return [3 /*break*/, 7];
                source = brief.brief.template.source;
                return [4 /*yield*/, inside($, (0, paths_1.resolvePath)(cwd, source, userHome))];
            case 4:
                file = _c.sent();
                if ('error' in file)
                    return [2 /*return*/, { error: "The template ".concat(source, " is not in a working folder.") }];
                return [4 /*yield*/, $.fs.exists(file.real)];
            case 5:
                if (!(_c.sent()))
                    return [2 /*return*/, { error: "The template ".concat(source, " does not exist.") }];
                return [4 /*yield*/, $.fs.read(file.real)];
            case 6:
                templateText = _c.sent();
                if (templateText.length > SOURCE_MAX)
                    return [2 /*return*/, { error: "The template ".concat(source, " is too long.") }];
                found = (0, template_1.readTemplate)(source, templateText);
                if (found.headings.length === 0)
                    return [2 /*return*/, { error: "The template ".concat(source, " has no section headers.") }];
                brief = (0, brief_1.parseBrief)({ topics: brief.brief.topics, template: found });
                if (!brief.isValid)
                    return [2 /*return*/, { error: "The brief is not valid: ".concat(brief.reason) }];
                _c.label = 7;
            case 7:
                _i = 0, _a = brief.brief.topics;
                _c.label = 8;
            case 8:
                if (!(_i < _a.length)) return [3 /*break*/, 13];
                topic = _a[_i];
                return [4 /*yield*/, inside($, (0, paths_1.resolvePath)(cwd, topic.source, userHome))];
            case 9:
                source = _c.sent();
                if ('error' in source)
                    return [2 /*return*/, { error: "Topic \"".concat(topic.title, "\": the source ").concat(topic.source, " is not in a working folder.") }];
                return [4 /*yield*/, $.fs.exists(source.real)];
            case 10:
                if (!(_c.sent()))
                    return [2 /*return*/, { error: "Topic \"".concat(topic.title, "\": the source ").concat(topic.source, " does not exist.") }];
                if (!(topic.code !== undefined || topic.mermaid !== undefined)) return [3 /*break*/, 12];
                return [4 /*yield*/, $.fs.read(source.real)];
            case 11:
                text_2 = _c.sent();
                if (text_2.length > SOURCE_MAX)
                    return [2 /*return*/, { error: "Topic \"".concat(topic.title, "\": the source ").concat(topic.source, " is too long.") }];
                if (topic.code !== undefined && !(0, brief_1.isQuoted)(topic.code.text, text_2)) {
                    return [2 /*return*/, { error: "Topic \"".concat(topic.title, "\": the code is not a verbatim part of ").concat(topic.source, ".") }];
                }
                if (topic.mermaid !== undefined && !(0, brief_1.isDrawnFrom)(topic.mermaid, text_2)) {
                    return [2 /*return*/, { error: "Topic \"".concat(topic.title, "\": a label of the diagram is not a part of ").concat(topic.source, ".") }];
                }
                _c.label = 12;
            case 12:
                _i++;
                return [3 /*break*/, 8];
            case 13: return [4 /*yield*/, $.fs.exists(place.real)];
            case 14:
                exists = _c.sent();
                if (!exists) return [3 /*break*/, 16];
                return [4 /*yield*/, $.fs.read(place.real)];
            case 15:
                _b = _c.sent();
                return [3 /*break*/, 17];
            case 16:
                _b = null;
                _c.label = 17;
            case 17:
                text = _b;
                if (text !== null && text.length > TEXT_MAX)
                    return [2 /*return*/, { error: "".concat(path, " is too long for the editor.") }];
                return [2 /*return*/, { request: { path: path, abs: place.real, brief: brief.brief, text: text } }];
        }
    });
}); };
// The loop that answers the requests of the editor server. A model call
// runs alone, one after the other, so that the session never has two of
// them from this plugin at once. A save runs at once.
var startLoop = function ($, dir) {
    var seen = new Set();
    var chain = Promise.resolve();
    var isTicking = false;
    var handle = function (name) { return __awaiter(void 0, void 0, void 0, function () {
        var file, request, _a, _b, _c, answer;
        return __generator(this, function (_d) {
            switch (_d.label) {
                case 0:
                    file = "".concat(dir, "/").concat(name);
                    _d.label = 1;
                case 1:
                    _d.trys.push([1, 4, , 5]);
                    _b = (_a = JSON).parse;
                    return [4 /*yield*/, $.fs.read(file)];
                case 2:
                    request = _b.apply(_a, [_d.sent()]);
                    return [4 /*yield*/, $.fs.remove(file)];
                case 3:
                    _d.sent();
                    return [3 /*break*/, 5];
                case 4:
                    _c = _d.sent();
                    return [2 /*return*/];
                case 5: return [4 /*yield*/, answerFor($, request).catch(function (error) { return ({
                        id: request.id,
                        ok: false,
                        error: error instanceof Error ? error.message : 'The check failed.',
                    }); })];
                case 6:
                    answer = _d.sent();
                    return [4 /*yield*/, $.fs.write("".concat(dir, "/rep-").concat(request.id, ".json"), JSON.stringify(answer))];
                case 7:
                    _d.sent();
                    return [2 /*return*/];
            }
        });
    }); };
    var tick = function () { return __awaiter(void 0, void 0, void 0, function () {
        var entries, _loop_1, _i, entries_1, entry;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    if (isTicking)
                        return [2 /*return*/];
                    isTicking = true;
                    _a.label = 1;
                case 1:
                    _a.trys.push([1, , 3, 4]);
                    return [4 /*yield*/, $.fs.list(dir).catch(function () { return []; })];
                case 2:
                    entries = _a.sent();
                    _loop_1 = function (entry) {
                        if (!/^req-[\w-]+\.json$/.test(entry.name) || seen.has(entry.name))
                            return "continue";
                        seen.add(entry.name);
                        var isSave = entry.name.startsWith('req-save-');
                        var run = function () { return handle(entry.name).finally(function () { return seen.delete(entry.name); }); };
                        if (isSave)
                            void run();
                        else
                            chain = chain.then(run);
                    };
                    for (_i = 0, entries_1 = entries; _i < entries_1.length; _i++) {
                        entry = entries_1[_i];
                        _loop_1(entry);
                    }
                    return [3 /*break*/, 4];
                case 3:
                    isTicking = false;
                    return [7 /*endfinally*/];
                case 4: return [2 /*return*/];
            }
        });
    }); };
    var timer = $.clock.every(150, function () { return void tick(); });
    return function () { return timer.cancel(); };
};
var answerFor = function ($, request) { return __awaiter(void 0, void 0, void 0, function () {
    var id, brief, model, reply;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                id = request.id;
                if (typeof id !== 'string' || !/^[\w-]+$/.test(id))
                    throw new Error('The request has no valid id.');
                if (request.kind === 'save')
                    return [2 /*return*/, save($, request)];
                if (!(request.kind === 'coverage')) return [3 /*break*/, 3];
                brief = (0, brief_1.parseBrief)(request.brief);
                if (!brief.isValid || typeof request.text !== 'string')
                    throw new Error('The request is not valid.');
                return [4 /*yield*/, $.session.model()];
            case 1:
                model = _a.sent();
                return [4 /*yield*/, $.model.complete({
                        model: model,
                        system: coach_1.COVER_SYSTEM,
                        prompt: (0, coach_1.coverPrompt)(brief.brief, (0, text_1.proseOf)(request.text)),
                        maxTokens: 1200,
                        effort: 'low',
                        timeoutMs: 40000,
                    })];
            case 2:
                reply = _a.sent();
                if (!reply.isAnswered)
                    throw new Error('The model gave no answer.');
                return [2 /*return*/, { id: id, ok: true, kind: 'coverage', topics: (0, coverage_1.parseCoverReply)(reply.text) }];
            case 3:
                if (request.kind === 'rework')
                    return [2 /*return*/, rework($, request)];
                if (request.kind === 'review')
                    return [2 /*return*/, review($, request)];
                throw new Error('The request kind is not known.');
        }
    });
}); };
// The results of rework, by the hash of the brief and the hash of the doc
// text. A typing pause on text that the coach already read gives the stored
// result, and the model is not called again. The oldest result goes first.
var REWORK_CACHE_MAX = 16;
var reworkCache = new Map();
// Reads a doc that has text. The matching of headings and facts settles the
// topics that it can. The model reads the doc once for the topics that
// stay unclear.
var rework = function ($, request) { return __awaiter(void 0, void 0, void 0, function () {
    var brief, hash, key, stored, match, topics, model, reply, result;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                brief = (0, brief_1.parseBrief)(request.brief);
                if (!brief.isValid || typeof request.text !== 'string')
                    throw new Error('The request is not valid.');
                if (request.text.length > TEXT_MAX)
                    throw new Error('The text is too long.');
                hash = (0, paths_1.hashText)(request.text);
                key = "".concat((0, paths_1.hashText)(JSON.stringify(brief.brief)), ":").concat(hash);
                stored = reworkCache.get(key);
                if (stored !== undefined)
                    return [2 /*return*/, { id: request.id, ok: true, kind: 'rework', rework: stored }];
                match = (0, rework_1.matchTopics)(brief.brief, request.text);
                topics = match.topics;
                if (!(match.unclear.length > 0)) return [3 /*break*/, 3];
                return [4 /*yield*/, $.session.model()];
            case 1:
                model = _a.sent();
                return [4 /*yield*/, $.model.complete({
                        model: model,
                        system: coach_1.REWORK_SYSTEM,
                        prompt: (0, coach_1.reworkPrompt)(brief.brief, match.unclear, request.text),
                        maxTokens: 1200,
                        effort: 'low',
                        timeoutMs: 40000,
                    })];
            case 2:
                reply = _a.sent();
                if (!reply.isAnswered)
                    throw new Error('The model gave no answer.');
                topics = (0, rework_1.applyReworkReplies)(match, (0, rework_1.parseReworkReply)(reply.text), request.text);
                _a.label = 3;
            case 3:
                result = (0, rework_1.buildRework)(hash, request.text, topics);
                reworkCache.set(key, result);
                if (reworkCache.size > REWORK_CACHE_MAX)
                    reworkCache.delete(reworkCache.keys().next().value);
                return [2 /*return*/, { id: request.id, ok: true, kind: 'rework', rework: result }];
        }
    });
}); };
var save = function ($, request) { return __awaiter(void 0, void 0, void 0, function () {
    var place;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                if (typeof request.abs !== 'string' || typeof request.text !== 'string')
                    throw new Error('The request is not valid.');
                if (request.text.length > TEXT_MAX)
                    throw new Error('The text is too long.');
                return [4 /*yield*/, inside($, request.abs)];
            case 1:
                place = _a.sent();
                if ('error' in place)
                    throw new Error(place.error);
                if (!DOC_FILE.test(place.abs) || !DOC_FILE.test(place.real))
                    throw new Error('The file is not a Markdown or text file.');
                return [4 /*yield*/, $.fs.write(place.real, request.text)];
            case 2:
                _a.sent();
                return [2 /*return*/, { id: request.id, ok: true, kind: 'save' }];
        }
    });
}); };
var review = function ($, request) { return __awaiter(void 0, void 0, void 0, function () {
    var brief, place, folder, files, headings, linked, known, model, reply, parsed, notes, candidates, links, _loop_2, _i, candidates_1, link, state_1;
    var _a;
    return __generator(this, function (_b) {
        switch (_b.label) {
            case 0:
                brief = (0, brief_1.parseBrief)(request.brief);
                if (!brief.isValid ||
                    typeof request.paragraph !== 'string' ||
                    typeof request.before !== 'string' ||
                    typeof request.abs !== 'string' ||
                    !Array.isArray(request.linked) ||
                    !Array.isArray(request.headings)) {
                    throw new Error('The request is not valid.');
                }
                return [4 /*yield*/, inside($, request.abs)];
            case 1:
                place = _b.sent();
                if ('error' in place)
                    throw new Error(place.error);
                folder = place.real.slice(0, place.real.lastIndexOf('/')) || '/';
                return [4 /*yield*/, folderFiles($, folder)];
            case 2:
                files = _b.sent();
                headings = request.headings.filter(function (one) { return typeof (one === null || one === void 0 ? void 0 : one.text) === 'string' && typeof (one === null || one === void 0 ? void 0 : one.slug) === 'string'; });
                linked = request.linked.filter(function (one) { return typeof one === 'string'; }).slice(0, 40);
                known = __spreadArray([], ((_a = brief.brief.links) !== null && _a !== void 0 ? _a : []), true);
                return [4 /*yield*/, $.session.model()];
            case 3:
                model = _b.sent();
                return [4 /*yield*/, $.model.complete({
                        model: model,
                        system: coach_1.REVIEW_SYSTEM,
                        prompt: (0, coach_1.reviewPrompt)({
                            path: place.real.slice(folder.length + 1),
                            brief: brief.brief,
                            paragraph: request.paragraph,
                            before: request.before,
                            files: files,
                            linked: linked,
                            known: known,
                            wantNotes: request.wantNotes === true,
                        }),
                        maxTokens: 1200,
                        effort: 'low',
                        timeoutMs: 40000,
                    })];
            case 4:
                reply = _b.sent();
                if (!reply.isAnswered)
                    throw new Error('The model gave no answer.');
                parsed = (0, coach_1.parseReview)(reply.text);
                notes = request.wantNotes === true ? parsed.notes.filter(function (one) { return (0, notes_1.noteProblem)(one, request.paragraph) === undefined; }) : [];
                candidates = __spreadArray(__spreadArray([], (0, links_1.knownLinks)(request.paragraph, __spreadArray(__spreadArray(__spreadArray([], known, true), pathLinks(files, brief.brief.topics.map(function (one) { return one.source; })), true), headingLinks(headings), true)), true), parsed.links, true);
                links = [];
                _loop_2 = function (link) {
                    return __generator(this, function (_c) {
                        switch (_c.label) {
                            case 0:
                                if (links.length >= links_1.LINK_MAX)
                                    return [2 /*return*/, "break"];
                                if (links.some(function (one) { return one.text === link.text; }))
                                    return [2 /*return*/, "continue"];
                                if ((0, links_1.firstFree)(request.paragraph, link.text) < 0 || linked.includes(link.text))
                                    return [2 /*return*/, "continue"];
                                return [4 /*yield*/, isReachable($, folder, link.url, headings)];
                            case 1:
                                if (_c.sent())
                                    links.push(link);
                                return [2 /*return*/];
                        }
                    });
                };
                _i = 0, candidates_1 = candidates;
                _b.label = 5;
            case 5:
                if (!(_i < candidates_1.length)) return [3 /*break*/, 8];
                link = candidates_1[_i];
                return [5 /*yield**/, _loop_2(link)];
            case 6:
                state_1 = _b.sent();
                if (state_1 === "break")
                    return [3 /*break*/, 8];
                _b.label = 7;
            case 7:
                _i++;
                return [3 /*break*/, 5];
            case 8: return [2 /*return*/, { id: request.id, ok: true, kind: 'review', notes: notes, links: links }];
        }
    });
}); };
// The files of the folder as names that the person may write: the path, and
// the file name when it is the only one with that name.
var pathLinks = function (files, sources) {
    var found = [];
    var names = __spreadArray(__spreadArray([], files.filter(function (one) { return !one.endsWith('/'); }), true), sources, true);
    var _loop_3 = function (path) {
        if (!(0, links_1.isLocalPath)(path))
            return "continue";
        found.push({ text: path, url: path });
        var name_1 = path.slice(path.lastIndexOf('/') + 1);
        if (name_1 !== path && /\.\w+$/.test(name_1) && names.filter(function (one) { return one.endsWith("/".concat(name_1)) || one === name_1; }).length === 1) {
            found.push({ text: name_1, url: path });
        }
    };
    for (var _i = 0, names_1 = names; _i < names_1.length; _i++) {
        var path = names_1[_i];
        _loop_3(path);
    }
    return found;
};
// A heading of the doc as a link to its section. A heading of one word is
// too common to link.
var headingLinks = function (headings) {
    return headings.filter(function (one) { return (0, text_1.wordsOf)(one.text).length >= 2; }).map(function (one) { return ({ text: one.text, url: "#".concat(one.slug) }); });
};
// True when a URL answers with a 2xx status, a path names a file that
// exists in the doc's folder, or an anchor names a heading of the doc.
var isReachable = function ($, folder, url, headings) { return __awaiter(void 0, void 0, void 0, function () {
    var reply, _a;
    return __generator(this, function (_b) {
        switch (_b.label) {
            case 0:
                if ((0, links_1.isAnchor)(url))
                    return [2 /*return*/, headings.some(function (one) { return "#".concat(one.slug) === url; })];
                if (!(0, links_1.isUrl)(url)) return [3 /*break*/, 4];
                _b.label = 1;
            case 1:
                _b.trys.push([1, 3, , 4]);
                return [4 /*yield*/, $.http.fetch(url, { timeoutMs: 6000 })];
            case 2:
                reply = _b.sent();
                return [2 /*return*/, reply.ok];
            case 3:
                _a = _b.sent();
                return [2 /*return*/, false];
            case 4:
                if (!(0, links_1.isLocalPath)(url))
                    return [2 /*return*/, false];
                return [2 /*return*/, $.fs.exists("".concat(folder, "/").concat(url)).catch(function () { return false; })];
        }
    });
}); };
// Gives the names of the files in `folder` and one level below it, for the
// model to link a file of the repository.
var folderFiles = function ($, folder) { return __awaiter(void 0, void 0, void 0, function () {
    var list, found, _i, _a, one, _b, _c, inner;
    return __generator(this, function (_d) {
        switch (_d.label) {
            case 0:
                list = function (path) { return __awaiter(void 0, void 0, void 0, function () {
                    var _a;
                    return __generator(this, function (_b) {
                        switch (_b.label) {
                            case 0:
                                _b.trys.push([0, 2, , 3]);
                                return [4 /*yield*/, $.fs.list(path)];
                            case 1: return [2 /*return*/, (_b.sent()).filter(function (one) { return !one.name.startsWith('.'); })];
                            case 2:
                                _a = _b.sent();
                                return [2 /*return*/, []];
                            case 3: return [2 /*return*/];
                        }
                    });
                }); };
                found = [];
                _i = 0;
                return [4 /*yield*/, list(folder)];
            case 1:
                _a = _d.sent();
                _d.label = 2;
            case 2:
                if (!(_i < _a.length)) return [3 /*break*/, 7];
                one = _a[_i];
                if (one.kind !== 'dir') {
                    found.push(one.name);
                    return [3 /*break*/, 6];
                }
                found.push("".concat(one.name, "/"));
                if (['node_modules', 'dist', 'build'].includes(one.name))
                    return [3 /*break*/, 6];
                _b = 0;
                return [4 /*yield*/, list("".concat(folder, "/").concat(one.name))];
            case 3:
                _c = _d.sent();
                _d.label = 4;
            case 4:
                if (!(_b < _c.length)) return [3 /*break*/, 6];
                inner = _c[_b];
                found.push("".concat(one.name, "/").concat(inner.name).concat(inner.kind === 'dir' ? '/' : ''));
                _d.label = 5;
            case 5:
                _b++;
                return [3 /*break*/, 4];
            case 6:
                _i++;
                return [3 /*break*/, 2];
            case 7: return [2 /*return*/, found.slice(0, FILES_MAX)];
        }
    });
}); };
