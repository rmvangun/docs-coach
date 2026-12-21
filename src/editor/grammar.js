"use strict";
// The grammar check: the editor underlines a phrase that Harper marks, such
// as a wrong article, a repeated word, or a verb that does not agree. Harper
// is an open source grammar checker (`harper.js`, Apache-2.0) that runs in
// the page as WebAssembly. No text leaves the machine and no model is called.
//
// A diagnostic changes the draft only on a click of a suggestion in its
// tooltip, or on the accept key while the tooltip is open. Harper gives the
// suggestion, and it replaces the flagged phrase only.
//
// - The editor server sends the WebAssembly file on the first check, after
//   the page has drawn. If the file does not load, the check stays off.
// - A problem that touches the caret is not shown while the editor has
//   focus, so the underline does not flicker under the phrase that the
//   person is typing. Other problems stay on the screen.
// - The spelling check owns misspellings, so spelling lints are dropped here.
//   Code, URLs, and HTML are left out, as in the spelling check.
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
exports.grammar = exports.grammarDiagnostics = exports.findGrammar = exports.MAX_MESSAGE = void 0;
var lint_1 = require("@codemirror/lint");
var core_1 = require("./core");
var spelling_1 = require("./spelling");
exports.MAX_MESSAGE = 160;
var MAX_SUGGESTIONS = 3;
// The suggestion kinds of Harper: replace, remove, insert after.
var REMOVE = 1;
var INSERT_AFTER = 2;
var suggestionText = function (one) { return (one.kind() === REMOVE ? 'delete it' : one.get_replacement_text()); };
// Gives the text that takes the place of the flagged phrase.
var insertOf = function (one, flagged) {
    if (one.kind() === REMOVE)
        return '';
    return one.kind() === INSERT_AFTER ? flagged + one.get_replacement_text() : one.get_replacement_text();
};
// Finds the grammar problems of the text in the state. `skip` is a range to
// leave out, such as the caret.
var findGrammar = function (state_1, harper_1) {
    var args_1 = [];
    for (var _i = 2; _i < arguments.length; _i++) {
        args_1[_i - 2] = arguments[_i];
    }
    return __awaiter(void 0, __spreadArray([state_1, harper_1], args_1, true), void 0, function (state, harper, options) {
        var text, lints, left, found, _loop_1, _a, lints_1, lint;
        var _b;
        if (options === void 0) { options = {}; }
        return __generator(this, function (_c) {
            switch (_c.label) {
                case 0:
                    text = state.doc.toString();
                    return [4 /*yield*/, harper.lint(text, { language: 'markdown' })];
                case 1:
                    lints = _c.sent();
                    left = (0, spelling_1.skippedSpans)(state);
                    found = [];
                    _loop_1 = function (lint) {
                        var kind = lint.lint_kind();
                        var span = lint.span();
                        // Harper gives offsets in UTF-16 units, as the editor does.
                        var from = span.start, to = span.end;
                        var message = lint.message().slice(0, exports.MAX_MESSAGE);
                        var flagged = state.doc.sliceString(from, to);
                        var choices = lint.suggestions().slice(0, MAX_SUGGESTIONS);
                        var suggestions = choices.map(suggestionText);
                        var fixes = flagged.includes('\n')
                            ? []
                            : choices.map(function (one) { return ({ label: suggestionText(one), insert: insertOf(one, flagged) }); }).filter(function (fix) { return !fix.insert.includes('\n'); });
                        (_b = lint.free) === null || _b === void 0 ? void 0 : _b.call(lint);
                        if (kind === 'Spelling' || to <= from)
                            return "continue";
                        var skip = options.skip;
                        if (skip !== undefined && from <= skip.to && to >= skip.from)
                            return "continue";
                        if (left.some(function (one) { return from >= one.from && to <= one.to; }))
                            return "continue";
                        found.push({ from: from, to: to, kind: kind, message: message, suggestions: suggestions, fixes: fixes });
                    };
                    for (_a = 0, lints_1 = lints; _a < lints_1.length; _a++) {
                        lint = lints_1[_a];
                        _loop_1(lint);
                    }
                    return [2 /*return*/, found];
            }
        });
    });
};
exports.findGrammar = findGrammar;
// Gives one diagnostic for each problem. The tooltip shows one button for
// each suggestion of Harper.
var grammarDiagnostics = function (found) {
    return found.map(function (one) { return ({
        from: one.from,
        to: one.to,
        severity: 'info',
        source: 'grammar',
        markClass: 'cm-grammar',
        message: one.message,
        actions: (0, core_1.fixActions)(one.fixes),
        fixes: one.fixes,
    }); });
};
exports.grammarDiagnostics = grammarDiagnostics;
// ---- the extension -------------------------------------------------------
var harper;
// Loads Harper on the first check, after the page has drawn. The editor
// server sends the WebAssembly file at `/harper.wasm`.
var harperOf = function () {
    harper !== null && harper !== void 0 ? harper : (harper = new Promise(function (resolve) { return setTimeout(resolve, 0); })
        .then(function () { return __awaiter(void 0, void 0, void 0, function () {
        var _a, LocalLinter, createBinaryModuleFromUrl, token, binary, local;
        var _b;
        return __generator(this, function (_c) {
            switch (_c.label) {
                case 0: return [4 /*yield*/, Promise.resolve().then(function () { return require('harper.js'); })];
                case 1:
                    _a = _c.sent(), LocalLinter = _a.LocalLinter, createBinaryModuleFromUrl = _a.createBinaryModuleFromUrl;
                    token = (_b = new URLSearchParams(location.search).get('t')) !== null && _b !== void 0 ? _b : '';
                    binary = createBinaryModuleFromUrl("/harper.wasm?t=".concat(encodeURIComponent(token)), 'full');
                    local = new LocalLinter({ binary: binary });
                    return [4 /*yield*/, local.setup()];
                case 2:
                    _c.sent();
                    return [2 /*return*/, local];
            }
        });
    }); })
        .catch(function () { return undefined; }));
    return harper;
};
exports.grammar = (0, lint_1.linter)(function (view) { return __awaiter(void 0, void 0, void 0, function () {
    var ready, state, skip, _a;
    return __generator(this, function (_b) {
        switch (_b.label) {
            case 0: return [4 /*yield*/, harperOf()];
            case 1:
                ready = _b.sent();
                if (ready === undefined)
                    return [2 /*return*/, []];
                state = view.state;
                skip = view.hasFocus ? (0, spelling_1.caretSpan)(state) : undefined;
                _a = exports.grammarDiagnostics;
                return [4 /*yield*/, (0, exports.findGrammar)(state, ready, skip === undefined ? {} : { skip: skip })];
            case 2: return [2 /*return*/, _a.apply(void 0, [_b.sent()])];
        }
    });
}); }, {
    delay: 700,
    needsRefresh: function (update) { return update.docChanged || update.focusChanged || update.selectionSet || update.startState.field(core_1.modelField) !== update.state.field(core_1.modelField); },
});
