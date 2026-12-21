"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
var strict_1 = require("node:assert/strict");
var node_test_1 = require("node:test");
var commands_1 = require("@codemirror/commands");
var state_1 = require("@codemirror/state");
var core_1 = require("../src/editor/core");
var diagram_1 = require("../src/editor/diagram");
var languages_1 = require("../src/editor/languages");
var preview_1 = require("../src/editor/preview");
var extensions = [(0, languages_1.markdownLanguage)(), preview_1.preview, (0, core_1.editRules)(function () { }), (0, commands_1.history)()];
var make = function (doc, at) {
    if (at === void 0) { at = 0; }
    return state_1.EditorState.create({ doc: doc, selection: { anchor: at }, extensions: extensions });
};
var kinds = function (state, kind) { return (0, preview_1.describePreview)(state).filter(function (one) { return one.kind === kind; }); };
var palette = { bg: '#fff', surface: '#eee', text: '#111', muted: '#666', line: '#ccc', accent: '#06c', font: 'sans-serif' };
var mermaidDoc = '# Title\n\n```mermaid\ngraph TD\n  A --> B\n```\n\nAfter.\n';
(0, node_test_1.describe)('the preview never changes the draft', function () {
    var doc = '## Heading\n\nSome **bold** and `code` and [a link](https://example.com).\n\n- one\n- [x] done\n\n```ts\nconst a = 1\n```\n\n' + mermaidDoc;
    (0, node_test_1.test)('building decorations leaves the text as it is', function () {
        var state = make(doc);
        strict_1.default.equal(state.doc.toString(), doc);
        strict_1.default.ok((0, preview_1.describePreview)(state).length > 0);
    });
    (0, node_test_1.test)('moving the caret and changing the theme are not edits', function () {
        var state = make(doc);
        for (var _i = 0, _a = [0, 20, 40, doc.length]; _i < _a.length; _i++) {
            var at = _a[_i];
            var tr = state.update({ selection: { anchor: at } });
            strict_1.default.equal(tr.docChanged, false);
            state = tr.state;
        }
        var themed = state.update({ effects: preview_1.setTheme.of('dark') });
        strict_1.default.equal(themed.docChanged, false);
        strict_1.default.equal(themed.state.doc.toString(), doc);
        strict_1.default.equal((0, commands_1.undoDepth)(themed.state), 0);
    });
    (0, node_test_1.test)('a click on a diagram only moves the caret', function () {
        var spec = (0, preview_1.revealSpec)(10);
        strict_1.default.equal(spec.changes, undefined);
        var tr = make(doc).update(spec);
        strict_1.default.equal(tr.docChanged, false);
        strict_1.default.equal((0, commands_1.undoDepth)(tr.state), 0);
    });
    (0, node_test_1.test)('the edit filter still refuses a paste', function () {
        var state = make('abc');
        var tr = state.update({ changes: { from: 0, insert: 'pasted text' }, userEvent: 'input.paste' });
        strict_1.default.equal(tr.state.doc.toString(), 'abc');
    });
});
(0, node_test_1.describe)('marks show on the caret line only', function () {
    var doc = '## Heading\n\nSome **bold** text.\n';
    var heading = function (state) { return (0, preview_1.describePreview)(state).filter(function (one) { return one.text.startsWith('##'); }); };
    (0, node_test_1.test)('a heading mark is hidden while the caret is elsewhere', function () {
        var marks = heading(make(doc, doc.indexOf('Some')));
        strict_1.default.deepEqual(marks.map(function (one) { return one.kind; }), ['hidden']);
    });
    (0, node_test_1.test)('a heading mark is shown while the caret is on its line', function () {
        var marks = heading(make(doc, 3));
        strict_1.default.deepEqual(marks.map(function (one) { return one.kind; }), ['shown']);
    });
    (0, node_test_1.test)('bold marks follow the caret line', function () {
        var away = (0, preview_1.describePreview)(make(doc, 0)).filter(function (one) { return one.text === '**'; });
        strict_1.default.deepEqual(away.map(function (one) { return one.kind; }), ['hidden', 'hidden']);
        var on = (0, preview_1.describePreview)(make(doc, doc.indexOf('bold'))).filter(function (one) { return one.text === '**'; });
        strict_1.default.deepEqual(on.map(function (one) { return one.kind; }), ['shown', 'shown']);
    });
    (0, node_test_1.test)('a link hides its brackets and URL away from the caret', function () {
        var text = 'Go to [the site](https://example.com) now.\n\nOther line.\n';
        var away = (0, preview_1.describePreview)(make(text, text.indexOf('Other')));
        var hidden = away.filter(function (one) { return one.kind === 'hidden'; }).map(function (one) { return one.text; });
        strict_1.default.deepEqual(hidden, ['[', '](https://example.com)']);
        var on = (0, preview_1.describePreview)(make(text, 3));
        strict_1.default.equal(on.filter(function (one) { return one.kind === 'hidden'; }).length, 0);
        strict_1.default.equal(on.filter(function (one) { return one.kind === 'shown'; }).length, 2);
    });
    (0, node_test_1.test)('inline code marks follow the caret line', function () {
        var text = 'Run `npm ci` now.\n\nOther line.\n';
        var away = (0, preview_1.describePreview)(make(text, text.indexOf('Other'))).filter(function (one) { return one.text === '`'; });
        strict_1.default.deepEqual(away.map(function (one) { return one.kind; }), ['hidden', 'hidden']);
        var on = (0, preview_1.describePreview)(make(text, 6)).filter(function (one) { return one.text === '`'; });
        strict_1.default.deepEqual(on.map(function (one) { return one.kind; }), ['shown', 'shown']);
    });
    (0, node_test_1.test)('a selection over two lines shows the marks of both', function () {
        var text = '**a**\n**b**\n**c**\n';
        var state = state_1.EditorState.create({ doc: text, selection: { anchor: 1, head: 8 }, extensions: extensions });
        var marks = (0, preview_1.describePreview)(state).filter(function (one) { return one.text === '**'; });
        strict_1.default.deepEqual(marks.map(function (one) { return one.kind; }), ['shown', 'shown', 'shown', 'shown', 'hidden', 'hidden']);
    });
});
(0, node_test_1.describe)('a mermaid block', function () {
    (0, node_test_1.test)('is a diagram widget while the caret is outside it', function () {
        var found = kinds(make(mermaidDoc, 0), 'diagram');
        strict_1.default.equal(found.length, 1);
        strict_1.default.ok(found[0].text.startsWith('```mermaid'));
    });
    (0, node_test_1.test)('turns back into source when the caret enters', function () {
        var state = make(mermaidDoc, mermaidDoc.indexOf('A -->'));
        strict_1.default.equal(kinds(state, 'diagram').length, 0);
        strict_1.default.equal(state.doc.toString(), mermaidDoc);
    });
    (0, node_test_1.test)('stays source when the fence is not closed', function () {
        var state = make('```mermaid\ngraph TD\n  A --> B\n');
        strict_1.default.equal((0, preview_1.diagramsOf)(state).length, 0);
        strict_1.default.equal(kinds(state, 'diagram').length, 0);
    });
    (0, node_test_1.test)('is not a diagram when the language is not mermaid', function () {
        strict_1.default.equal((0, preview_1.diagramsOf)(make('```ts\nconst a = 1\n```\n')).length, 0);
    });
    (0, node_test_1.test)('falls back to an error with the source when the syntax is bad', function () { return __awaiter(void 0, void 0, void 0, function () {
        var api, outcome;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    (0, diagram_1.clearDiagramCache)();
                    api = {
                        initialize: function () { return undefined; },
                        parse: function () { return __awaiter(void 0, void 0, void 0, function () {
                            return __generator(this, function (_a) {
                                throw new Error('Parse error on line 2:\n  A -->\nExpecting a node');
                            });
                        }); },
                        render: function () { return __awaiter(void 0, void 0, void 0, function () {
                            return __generator(this, function (_a) {
                                throw new Error('render must not run after a parse error');
                            });
                        }); },
                    };
                    return [4 /*yield*/, (0, diagram_1.renderDiagram)('graph TD\n  A -->', 'light', palette, function () { return __awaiter(void 0, void 0, void 0, function () { return __generator(this, function (_a) {
                            return [2 /*return*/, api];
                        }); }); })];
                case 1:
                    outcome = _a.sent();
                    strict_1.default.equal(outcome.isOk, false);
                    if (!outcome.isOk)
                        strict_1.default.equal(outcome.error, 'Parse error on line 2:');
                    return [2 /*return*/];
            }
        });
    }); });
    (0, node_test_1.test)('falls back when the library cannot load', function () { return __awaiter(void 0, void 0, void 0, function () {
        var outcome;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0: return [4 /*yield*/, (0, diagram_1.renderDiagram)('graph TD\n  A --> B', 'dark', palette, function () { return __awaiter(void 0, void 0, void 0, function () {
                        return __generator(this, function (_a) {
                            throw new Error('Failed to fetch');
                        });
                    }); })];
                case 1:
                    outcome = _a.sent();
                    strict_1.default.deepEqual(outcome, { isOk: false, error: 'Failed to fetch' });
                    return [2 /*return*/];
            }
        });
    }); });
    (0, node_test_1.test)('reports an empty diagram as an error', function () { return __awaiter(void 0, void 0, void 0, function () {
        var outcome;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0: return [4 /*yield*/, (0, diagram_1.renderDiagram)('  \n', 'light', palette, function () { return __awaiter(void 0, void 0, void 0, function () {
                        return __generator(this, function (_a) {
                            throw new Error('must not load');
                        });
                    }); })];
                case 1:
                    outcome = _a.sent();
                    strict_1.default.equal(outcome.isOk, false);
                    return [2 /*return*/];
            }
        });
    }); });
    (0, node_test_1.test)('renders with strict security and the page palette', function () { return __awaiter(void 0, void 0, void 0, function () {
        var config, api, outcome;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    config = {};
                    api = {
                        initialize: function (next) {
                            config = next;
                        },
                        parse: function () { return __awaiter(void 0, void 0, void 0, function () { return __generator(this, function (_a) {
                            return [2 /*return*/, true];
                        }); }); },
                        render: function (id) { return __awaiter(void 0, void 0, void 0, function () { return __generator(this, function (_a) {
                            return [2 /*return*/, ({ svg: "<svg id=\"".concat(id, "\"></svg>") })];
                        }); }); },
                    };
                    return [4 /*yield*/, (0, diagram_1.renderDiagram)('graph TD\n  A --> B', 'dark', palette, function () { return __awaiter(void 0, void 0, void 0, function () { return __generator(this, function (_a) {
                            return [2 /*return*/, api];
                        }); }); })];
                case 1:
                    outcome = _a.sent();
                    strict_1.default.equal(outcome.isOk, true);
                    strict_1.default.equal(config.securityLevel, 'strict');
                    strict_1.default.equal(config.startOnLoad, false);
                    return [2 /*return*/];
            }
        });
    }); });
    (0, node_test_1.test)('shortens an error to one line', function () {
        strict_1.default.equal((0, diagram_1.shortError)(new Error('\n\nfirst   line\nsecond')), 'first line');
        strict_1.default.equal((0, diagram_1.shortError)(new Error('x'.repeat(300))).length <= 120, true);
        strict_1.default.equal((0, diagram_1.shortError)(new Error('')), 'The diagram has an error.');
    });
});
(0, node_test_1.describe)('the ghost block and the code colors', function () {
    (0, node_test_1.test)('splits a scaffold into heading, code and diagram parts', function () {
        var parts = (0, preview_1.ghostParts)('## Install\n\n```bash\nnpm ci\n```\n\n```mermaid\ngraph TD\n  A --> B\n```\n');
        strict_1.default.deepEqual(parts.map(function (one) { return one.kind; }), ['heading', 'code', 'mermaid']);
    });
    (0, node_test_1.test)('finds a language for common info strings only', function () {
        strict_1.default.ok((0, languages_1.languageFor)('ts'));
        strict_1.default.ok((0, languages_1.languageFor)('bash'));
        strict_1.default.ok((0, languages_1.languageFor)('yaml title="x"'));
        strict_1.default.equal((0, languages_1.languageFor)('nonsense'), undefined);
        strict_1.default.ok(languages_1.codeColors);
    });
});
