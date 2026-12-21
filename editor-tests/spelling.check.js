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
var state_1 = require("@codemirror/state");
var index_aff_1 = require("../node_modules/dictionary-en/index.aff");
var index_dic_1 = require("../node_modules/dictionary-en/index.dic");
var languages_1 = require("../src/editor/languages");
var spelling_1 = require("../src/editor/spelling");
var checker = (0, spelling_1.makeChecker)(index_aff_1.default, index_dic_1.default);
var make = function (doc) { return state_1.EditorState.create({ doc: doc, extensions: [(0, languages_1.markdownLanguage)()] }); };
var words = function (doc, options) {
    return (0, spelling_1.findMisspellings)(make(doc), checker, options).map(function (one) { return one.word; });
};
(0, node_test_1.describe)('the spelling check finds words', function () {
    (0, node_test_1.test)('flags the misspelling of the bug report', function () {
        var found = (0, spelling_1.findMisspellings)(make('Thisis cool'), checker);
        strict_1.default.deepEqual(found, [{ from: 0, to: 6, word: 'Thisis' }]);
    });
    (0, node_test_1.test)('accepts correct English, contractions, and possessives', function () {
        strict_1.default.deepEqual(words("It's the writer's draft, and we don't change it."), []);
    });
    (0, node_test_1.test)('reads curly apostrophes as straight ones', function () {
        strict_1.default.deepEqual(words('We don’t change it.'), []);
    });
    (0, node_test_1.test)('gives the offset of each word in a later line', function () {
        var doc = 'Fine line.\n\nA wrnog word.';
        var found = (0, spelling_1.findMisspellings)(make(doc), checker)[0];
        strict_1.default.equal(doc.slice(found === null || found === void 0 ? void 0 : found.from, found === null || found === void 0 ? void 0 : found.to), 'wrnog');
    });
});
(0, node_test_1.describe)('the spelling check leaves out what is not prose', function () {
    (0, node_test_1.test)('fenced code, inline code, and URLs', function () {
        var doc = 'Run `kubectl` now, see https://example.com/xyzzy and [docs](https://example.com/qwzx).\n\n```bash\nfrobnicate --zzz\n```\n';
        strict_1.default.deepEqual(words(doc), []);
    });
    (0, node_test_1.test)('mermaid fences', function () {
        strict_1.default.deepEqual(words('```mermaid\ngraph TD\n  Zxq --> Wvb\n```\n'), []);
    });
    (0, node_test_1.test)('names, paths, numbers, and acronyms', function () {
        strict_1.default.deepEqual(words('Use fooBar, snake_case, src/editor, README.md, v0.9, and the CLI or API.'), []);
    });
    (0, node_test_1.test)('the text of a link is checked', function () {
        strict_1.default.deepEqual(words('Read [the dcos](https://example.com) now.'), ['dcos']);
    });
    (0, node_test_1.test)('a word of the brief counts as correct', function () {
        var brief = {
            topics: [{ id: 'a', title: 'Install Windsor', source: 'README.md', level: 'required', facts: ['kubectl applies the blueprint'] }],
        };
        var known = (0, spelling_1.briefWords)(brief);
        strict_1.default.deepEqual(words('Windsor and kubectl work. Thisis wrong.', { known: known }), ['Thisis']);
    });
});
(0, node_test_1.describe)('the word at the caret', function () {
    var doc = 'First has a wrnog word.\n\nSecond has a bda one.\n';
    (0, node_test_1.test)('the check leaves out the word that touches the caret and keeps the others', function () {
        var state = make(doc);
        var end = doc.indexOf('wrnog') + 5;
        strict_1.default.deepEqual(words(doc, { skip: (0, spelling_1.caretSpan)(state) }), ['wrnog', 'bda']);
        strict_1.default.deepEqual(words(doc, { skip: { from: end, to: end } }), ['bda']);
        strict_1.default.deepEqual(words(doc, { skip: { from: end - 2, to: end - 2 } }), ['bda']);
    });
    (0, node_test_1.test)('a caret in another line leaves every word underlined', function () {
        var at = doc.indexOf('Second');
        strict_1.default.deepEqual(words(doc, { skip: { from: at, to: at } }), ['wrnog', 'bda']);
    });
});
(0, node_test_1.describe)('the diagnostics never change the draft', function () {
    var doc = 'Thisis cool\n';
    var state = make(doc);
    var diagnostics = (0, spelling_1.diagnosticsFor)(state, checker);
    (0, node_test_1.test)('there is one for the misspelling, with one button for each suggestion', function () {
        var _a, _b, _c, _d, _e, _f, _g;
        strict_1.default.equal(diagnostics.length, 1);
        var fixes = (_b = (_a = diagnostics[0]) === null || _a === void 0 ? void 0 : _a.fixes) !== null && _b !== void 0 ? _b : [];
        strict_1.default.ok(fixes.length > 0 && fixes.length <= 3);
        strict_1.default.deepEqual((_d = (_c = diagnostics[0]) === null || _c === void 0 ? void 0 : _c.actions) === null || _d === void 0 ? void 0 : _d.map(function (one) { return one.name; }), fixes.map(function (one) { return one.label; }));
        strict_1.default.ok(fixes.every(function (one) { return one.insert === one.label; }));
        strict_1.default.equal((_e = diagnostics[0]) === null || _e === void 0 ? void 0 : _e.source, 'spelling');
        strict_1.default.ok(((_g = (_f = diagnostics[0]) === null || _f === void 0 ? void 0 : _f.message.length) !== null && _g !== void 0 ? _g : 999) <= 160);
    });
    (0, node_test_1.test)('building them leaves the text as it is', function () {
        strict_1.default.equal(state.doc.toString(), doc);
    });
    (0, node_test_1.test)('the checker offers suggestions as words only', function () {
        strict_1.default.ok(checker.suggest('wrnog').every(function (word) { return typeof word === 'string'; }));
    });
});
(0, node_test_1.describe)('the checker load', function () {
    (0, node_test_1.test)('loads once, and loads again after a failure', function () { return __awaiter(void 0, void 0, void 0, function () {
        var calls, next, _a, _b, _c, _d, _e, _f;
        return __generator(this, function (_g) {
            switch (_g.label) {
                case 0:
                    calls = 0;
                    next = (0, spelling_1.lazyChecker)(function () { return __awaiter(void 0, void 0, void 0, function () {
                        return __generator(this, function (_a) {
                            calls += 1;
                            if (calls === 1)
                                throw new Error('The server did not answer.');
                            return [2 /*return*/, checker];
                        });
                    }); });
                    _b = (_a = strict_1.default).equal;
                    return [4 /*yield*/, next()];
                case 1:
                    _b.apply(_a, [_g.sent(), undefined]);
                    _d = (_c = strict_1.default).equal;
                    return [4 /*yield*/, next()];
                case 2:
                    _d.apply(_c, [_g.sent(), checker]);
                    _f = (_e = strict_1.default).equal;
                    return [4 /*yield*/, next()];
                case 3:
                    _f.apply(_e, [_g.sent(), checker]);
                    strict_1.default.equal(calls, 2);
                    return [2 /*return*/];
            }
        });
    }); });
});
