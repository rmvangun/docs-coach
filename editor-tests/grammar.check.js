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
var node_crypto_1 = require("node:crypto");
var node_fs_1 = require("node:fs");
var node_path_1 = require("node:path");
var node_test_1 = require("node:test");
var node_url_1 = require("node:url");
var node_zlib_1 = require("node:zlib");
var state_1 = require("@codemirror/state");
var harper_js_1 = require("harper.js");
var grammar_1 = require("../src/editor/grammar");
var languages_1 = require("../src/editor/languages");
var make = function (doc) { return state_1.EditorState.create({ doc: doc, extensions: [(0, languages_1.markdownLanguage)()] }); };
// Harper runs here from the same WebAssembly file that the page loads.
var wasmPath = node_path_1.default.resolve('node_modules/harper.js/dist/harper_wasm_bg.wasm');
var harper = new harper_js_1.LocalLinter({ binary: (0, harper_js_1.createBinaryModuleFromUrl)((0, node_url_1.pathToFileURL)(wasmPath).href, 'full') });
var fake = function (kind, start, end, message) {
    if (message === void 0) { message = 'A message.'; }
    return ({
        lint_kind: function () { return kind; },
        message: function () { return message; },
        span: function () { return ({ start: start, end: end }); },
        suggestions: function () { return []; },
    });
};
(0, node_test_1.describe)('the compressed Harper file', function () {
    (0, node_test_1.test)('holds the file of the harper.js package', function () {
        var packed = node_fs_1.default.readFileSync('server/harper.wasm.br');
        var sum = function (data) { return node_crypto_1.default.createHash('sha256').update(data).digest('hex'); };
        strict_1.default.equal(sum(node_zlib_1.default.brotliDecompressSync(packed)), sum(node_fs_1.default.readFileSync(wasmPath)));
    });
});
(0, node_test_1.describe)('the grammar check finds problems', function () {
    (0, node_test_1.test)('flags a wrong article, a repeated word, and a verb that does not agree', function () { return __awaiter(void 0, void 0, void 0, function () {
        var doc, found;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    doc = 'This is an test of the the editor. They was happy.';
                    return [4 /*yield*/, (0, grammar_1.findGrammar)(make(doc), harper)];
                case 1:
                    found = _a.sent();
                    strict_1.default.deepEqual(found.map(function (one) { return doc.slice(one.from, one.to); }), ['an', 'the the', 'was']);
                    return [2 /*return*/];
            }
        });
    }); });
    (0, node_test_1.test)('gives the text that replaces the flagged phrase for each kind of suggestion', function () { return __awaiter(void 0, void 0, void 0, function () {
        var doc, found, apply, repeated;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    doc = 'This is an test of the the editor.';
                    return [4 /*yield*/, (0, grammar_1.findGrammar)(make(doc), harper)];
                case 1:
                    found = _a.sent();
                    apply = function (one, index) { var _a, _b; return doc.slice(0, one.from) + ((_b = (_a = one.fixes[index]) === null || _a === void 0 ? void 0 : _a.insert) !== null && _b !== void 0 ? _b : '') + doc.slice(one.to); };
                    strict_1.default.equal(apply(found[0], 0), 'This is a test of the the editor.');
                    repeated = found.find(function (one) { return doc.slice(one.from, one.to) === 'the the'; });
                    strict_1.default.ok(repeated.fixes.some(function (fix) { return doc.slice(0, repeated.from) + fix.insert + doc.slice(repeated.to) === 'This is an test of the editor.'; }));
                    return [2 /*return*/];
            }
        });
    }); });
    (0, node_test_1.test)('gives each problem a message of 160 characters or fewer and suggestions as words', function () { return __awaiter(void 0, void 0, void 0, function () {
        var one;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0: return [4 /*yield*/, (0, grammar_1.findGrammar)(make('This is an test.'), harper)];
                case 1:
                    one = (_a.sent())[0];
                    strict_1.default.ok(one !== undefined);
                    strict_1.default.ok(one.message.length > 0 && one.message.length <= grammar_1.MAX_MESSAGE);
                    strict_1.default.deepEqual(one.suggestions, ['a']);
                    return [2 /*return*/];
            }
        });
    }); });
    (0, node_test_1.test)('leaves out spelling, which the spelling check owns', function () { return __awaiter(void 0, void 0, void 0, function () {
        var found;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0: return [4 /*yield*/, (0, grammar_1.findGrammar)(make('Thisis cool and kubectl too.'), harper)];
                case 1:
                    found = _a.sent();
                    strict_1.default.deepEqual(found.filter(function (one) { return one.kind === 'Spelling'; }), []);
                    return [2 /*return*/];
            }
        });
    }); });
    (0, node_test_1.test)('gives offsets in UTF-16 units after a character outside the basic plane', function () { return __awaiter(void 0, void 0, void 0, function () {
        var doc, one;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    doc = 'Fine 😀 and a apple.';
                    return [4 /*yield*/, (0, grammar_1.findGrammar)(make(doc), harper)];
                case 1:
                    one = (_a.sent())[0];
                    strict_1.default.equal(doc.slice(one === null || one === void 0 ? void 0 : one.from, one === null || one === void 0 ? void 0 : one.to), 'a');
                    return [2 /*return*/];
            }
        });
    }); });
    (0, node_test_1.test)('leaves out code', function () { return __awaiter(void 0, void 0, void 0, function () {
        var doc, _a, _b;
        return __generator(this, function (_c) {
            switch (_c.label) {
                case 0:
                    doc = 'Run `an test` now.\n\n```text\nan test of the the code\n```\n';
                    _b = (_a = strict_1.default).deepEqual;
                    return [4 /*yield*/, (0, grammar_1.findGrammar)(make(doc), harper)];
                case 1:
                    _b.apply(_a, [_c.sent(), []]);
                    return [2 /*return*/];
            }
        });
    }); });
    (0, node_test_1.test)('leaves out the problem at the caret and keeps the others', function () { return __awaiter(void 0, void 0, void 0, function () {
        var doc, found;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    doc = 'This is an test of the the editor.';
                    return [4 /*yield*/, (0, grammar_1.findGrammar)(make(doc), harper, { skip: { from: 10, to: 10 } })];
                case 1:
                    found = _a.sent();
                    strict_1.default.deepEqual(found.map(function (one) { return doc.slice(one.from, one.to); }), ['the the']);
                    return [2 /*return*/];
            }
        });
    }); });
});
(0, node_test_1.describe)('the grammar diagnostics', function () {
    (0, node_test_1.test)('cut a long message and drop spelling and empty ranges', function () { return __awaiter(void 0, void 0, void 0, function () {
        var harperFake, found;
        var _a;
        return __generator(this, function (_b) {
            switch (_b.label) {
                case 0:
                    harperFake = {
                        lint: function () { return __awaiter(void 0, void 0, void 0, function () { return __generator(this, function (_a) {
                            return [2 /*return*/, [fake('Grammar', 0, 4, 'x'.repeat(400)), fake('Spelling', 5, 9), fake('Grammar', 3, 3)]];
                        }); }); },
                    };
                    return [4 /*yield*/, (0, grammar_1.findGrammar)(make('Some text here.'), harperFake)];
                case 1:
                    found = _b.sent();
                    strict_1.default.equal(found.length, 1);
                    strict_1.default.equal((_a = found[0]) === null || _a === void 0 ? void 0 : _a.message.length, grammar_1.MAX_MESSAGE);
                    return [2 /*return*/];
            }
        });
    }); });
    (0, node_test_1.test)('hold a message and one button for each suggestion, and the doc stays as it was', function () { return __awaiter(void 0, void 0, void 0, function () {
        var doc, state, diagnostics, _a, _i, diagnostics_1, one;
        var _b;
        return __generator(this, function (_c) {
            switch (_c.label) {
                case 0:
                    doc = 'This is an test.';
                    state = make(doc);
                    _a = grammar_1.grammarDiagnostics;
                    return [4 /*yield*/, (0, grammar_1.findGrammar)(state, harper)];
                case 1:
                    diagnostics = _a.apply(void 0, [_c.sent()]);
                    strict_1.default.equal(diagnostics.length, 1);
                    for (_i = 0, diagnostics_1 = diagnostics; _i < diagnostics_1.length; _i++) {
                        one = diagnostics_1[_i];
                        strict_1.default.equal((_b = one.actions) === null || _b === void 0 ? void 0 : _b.length, one.fixes.length);
                        strict_1.default.equal(one.source, 'grammar');
                        strict_1.default.ok(one.message.length <= grammar_1.MAX_MESSAGE);
                    }
                    strict_1.default.equal(state.doc.toString(), doc);
                    return [2 /*return*/];
            }
        });
    }); });
});
