"use strict";
// The spelling check: the editor underlines a word that the English
// dictionary does not hold. It checks in the page with the `nspell` library
// and the `dictionary-en` word list, so no text leaves the machine, and it
// calls no model.
//
// A diagnostic changes the draft only on a click of a suggestion in its
// tooltip, or on the accept key while the tooltip is open. The suggestion
// comes from the local checker and replaces the flagged word only.
//
// - A word that touches the caret is not checked while the editor has
//   focus, so the underline does not flicker under the word that the person
//   is typing. Other words stay underlined.
// - Code (fences, indented blocks, inline code), URLs, HTML, and tokens that
//   look like names (`camelCase`, `snake_case`, paths, `a.b`, digits) are not
//   checked, nor are acronyms in capitals.
// - The words of the brief count as correct: the titles, the facts, and the
//   code of the topics.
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.spelling = exports.lazyChecker = exports.diagnosticsFor = exports.findMisspellings = exports.briefWords = exports.caretSpan = exports.skippedSpans = exports.makeChecker = void 0;
var language_1 = require("@codemirror/language");
var lint_1 = require("@codemirror/lint");
var nspell_1 = require("nspell");
var chunks_1 = require("./chunks");
var core_1 = require("./core");
// Builds the checker from the text of a Hunspell word list.
var makeChecker = function (aff, dic) { return (0, nspell_1.default)(aff, dic); };
exports.makeChecker = makeChecker;
// Loads the English word list from the server and builds the checker.
var loadChecker = function () { return __awaiter(void 0, void 0, void 0, function () {
    var _a, aff, dic;
    return __generator(this, function (_b) {
        switch (_b.label) {
            case 0: return [4 /*yield*/, (0, chunks_1.importAsset)('dictionary.js')];
            case 1:
                _a = (_b.sent()), aff = _a.aff, dic = _a.dic;
                return [2 /*return*/, (0, exports.makeChecker)(aff, dic)];
        }
    });
}); };
// ---- what the check leaves out -------------------------------------------
var SKIPPED = new Set([
    'FencedCode',
    'CodeBlock',
    'InlineCode',
    'CodeInfo',
    'URL',
    'Autolink',
    'HTMLBlock',
    'HTMLTag',
    'CommentBlock',
    'Comment',
    'ProcessingInstruction',
    'ProcessingInstructionBlock',
    'Entity',
]);
var skippedSpans = function (state) {
    var spans = [];
    var tree = (0, language_1.ensureSyntaxTree)(state, state.doc.length, 200);
    tree === null || tree === void 0 ? void 0 : tree.iterate({
        enter: function (node) {
            if (!SKIPPED.has(node.name))
                return undefined;
            spans.push({ from: node.from, to: node.to });
            return false;
        },
    });
    return spans;
};
exports.skippedSpans = skippedSpans;
// The range of the caret, to leave out the word that touches it.
var caretSpan = function (state) {
    var head = state.selection.main.head;
    return { from: head, to: head };
};
exports.caretSpan = caretSpan;
// ---- the words -----------------------------------------------------------
var WORD = /\p{L}[\p{L}\p{M}'’]*/gu;
// A token that is a name, a path, or a number more than a word.
var isNameLike = function (core) {
    return /[\p{N}_/\\@#$%=<>]/u.test(core) ||
        /\p{L}[.:]\p{L}/u.test(core) ||
        /\p{Ll}\p{Lu}/u.test(core);
};
var isAcronym = function (word) { return word.length > 1 && word === word.toUpperCase() && word !== word.toLowerCase(); };
// Gives the words of the brief that count as correct, in lower case.
var briefWords = function (brief) {
    var _a, _b, _c;
    var known = new Set();
    var add = function (text) {
        for (var _i = 0, _a = (text !== null && text !== void 0 ? text : '').matchAll(/\p{L}[\p{L}\p{N}'’]*/gu); _i < _a.length; _i++) {
            var match = _a[_i];
            known.add(match[0].toLowerCase());
        }
    };
    for (var _i = 0, _d = brief.topics; _i < _d.length; _i++) {
        var topic = _d[_i];
        add(topic.title);
        add(topic.source);
        add(topic.heading);
        add((_a = topic.code) === null || _a === void 0 ? void 0 : _a.text);
        add(topic.mermaid);
        for (var _e = 0, _f = topic.facts; _e < _f.length; _e++) {
            var fact = _f[_e];
            add(fact);
        }
    }
    for (var _g = 0, _h = (_c = (_b = brief.template) === null || _b === void 0 ? void 0 : _b.headings) !== null && _c !== void 0 ? _c : []; _g < _h.length; _g++) {
        var heading = _h[_g];
        add(heading);
    }
    return known;
};
exports.briefWords = briefWords;
// Finds the misspelled words of the text in the state. `skip` is a range to
// leave out, such as the paragraph of the caret.
var findMisspellings = function (state, checker, options) {
    var _a, _b, _c;
    if (options === void 0) { options = {}; }
    var text = state.doc.toString();
    var blank = text.split('');
    for (var _i = 0, _d = (0, exports.skippedSpans)(state); _i < _d.length; _i++) {
        var span = _d[_i];
        for (var at = span.from; at < span.to; at++)
            if (blank[at] !== '\n')
                blank[at] = ' ';
    }
    var clean = blank.join('');
    var found = [];
    for (var _e = 0, _f = clean.matchAll(/\S+/g); _e < _f.length; _e++) {
        var token = _f[_e];
        var start = (_a = token.index) !== null && _a !== void 0 ? _a : 0;
        if (isNameLike(token[0]))
            continue;
        for (var _g = 0, _h = token[0].matchAll(WORD); _g < _h.length; _g++) {
            var match = _h[_g];
            var from = start + ((_b = match.index) !== null && _b !== void 0 ? _b : 0);
            var to = from + match[0].length;
            var skip = options.skip;
            if (skip !== undefined && from <= skip.to && to >= skip.from)
                continue;
            var word = match[0].replaceAll('’', "'").replace(/^'+|'+$/g, '');
            if (word.length < 2 || isAcronym(word))
                continue;
            if ((_c = options.known) === null || _c === void 0 ? void 0 : _c.has(word.toLowerCase()))
                continue;
            if (checker.correct(word))
                continue;
            found.push({ from: from, to: to, word: word });
        }
    }
    return found;
};
exports.findMisspellings = findMisspellings;
// ---- the diagnostics -----------------------------------------------------
var MAX_SUGGESTIONS = 3;
// Gives one diagnostic for each misspelled word. The tooltip shows one
// button for each suggestion of the checker.
var diagnosticsFor = function (state, checker, options) {
    if (options === void 0) { options = {}; }
    return (0, exports.findMisspellings)(state, checker, options).map(function (one) {
        var fixes = checker
            .suggest(one.word)
            .slice(0, MAX_SUGGESTIONS)
            .map(function (word) { return ({ label: word, insert: word }); });
        return {
            from: one.from,
            to: one.to,
            severity: 'warning',
            source: 'spelling',
            markClass: 'cm-spell',
            message: "\"".concat(one.word, "\" may be misspelled."),
            actions: (0, core_1.fixActions)(fixes),
            fixes: fixes,
        };
    });
};
exports.diagnosticsFor = diagnosticsFor;
// ---- the extension -------------------------------------------------------
// Gives a function that loads the checker once, after the page has drawn.
// It answers `undefined` when the load fails, and the check stays off for
// that run. The next run loads again, so a short server fault heals itself.
var lazyChecker = function (load) {
    var pending;
    return function () {
        pending !== null && pending !== void 0 ? pending : (pending = new Promise(function (resolve) { return setTimeout(resolve, 0); })
            .then(load)
            .catch(function () {
            pending = undefined;
            return undefined;
        }));
        return pending;
    };
};
exports.lazyChecker = lazyChecker;
var checkerOf = (0, exports.lazyChecker)(loadChecker);
var knownCache = new WeakMap();
var knownOf = function (brief) {
    var known = knownCache.get(brief);
    if (known === undefined) {
        known = (0, exports.briefWords)(brief);
        knownCache.set(brief, known);
    }
    return known;
};
exports.spelling = (0, lint_1.linter)(function (view) { return __awaiter(void 0, void 0, void 0, function () {
    var ready, state, skip;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0: return [4 /*yield*/, checkerOf()];
            case 1:
                ready = _a.sent();
                if (ready === undefined)
                    return [2 /*return*/, []];
                state = view.state;
                skip = view.hasFocus ? (0, exports.caretSpan)(state) : undefined;
                return [2 /*return*/, (0, exports.diagnosticsFor)(state, ready, __assign(__assign({}, (skip === undefined ? {} : { skip: skip })), { known: knownOf(state.field(core_1.modelField).brief) }))];
        }
    });
}); }, {
    delay: 500,
    needsRefresh: function (update) { return update.docChanged || update.focusChanged || update.selectionSet || update.startState.field(core_1.modelField) !== update.state.field(core_1.modelField); },
});
