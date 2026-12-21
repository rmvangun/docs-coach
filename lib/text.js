"use strict";
// Text helpers that the hooks module, the server, and the editor share.
// They are pure functions with no access to `$` or to a surface.
Object.defineProperty(exports, "__esModule", { value: true });
exports.proseOf = exports.withoutScaffolds = exports.SCAFFOLD_MARK = exports.longestSharedRun = exports.wordsOf = exports.paragraphAt = exports.sentenceAround = exports.sentences = exports.isWordChar = void 0;
var isWordChar = function (ch) { return ch !== undefined && /[\p{L}\p{N}_]/u.test(ch); };
exports.isWordChar = isWordChar;
// Gives the sentences of `text` in order. A sentence ends after `.`, `!`
// or `?` (with any closing quotes or brackets) that is followed by white
// space, at a blank line, or at the end of the text. The range excludes
// the white space between sentences.
var sentences = function (text) {
    var _a, _b, _c;
    var found = [];
    var skipSpace = function (from) {
        var _a;
        var at = from;
        while (at < text.length && /\s/.test((_a = text[at]) !== null && _a !== void 0 ? _a : ''))
            at++;
        return at;
    };
    var trimEnd = function (from, to) {
        var _a;
        var at = to;
        while (at > from && /\s/.test((_a = text[at - 1]) !== null && _a !== void 0 ? _a : ''))
            at--;
        return at;
    };
    var start = skipSpace(0);
    var at = start;
    while (at < text.length) {
        var ch = (_a = text[at]) !== null && _a !== void 0 ? _a : '';
        if (ch === '\n' && text[at + 1] === '\n') {
            if (at > start)
                found.push({ start: start, end: trimEnd(start, at) });
            start = skipSpace(at);
            at = start;
            continue;
        }
        if (ch === '.' || ch === '!' || ch === '?') {
            var end = at + 1;
            while (end < text.length && /[.!?"')\]]/.test((_b = text[end]) !== null && _b !== void 0 ? _b : ''))
                end++;
            if (end >= text.length || /\s/.test((_c = text[end]) !== null && _c !== void 0 ? _c : '')) {
                found.push({ start: start, end: end });
                start = skipSpace(end);
                at = start;
                continue;
            }
            at = end;
            continue;
        }
        at++;
    }
    if (start < text.length) {
        var end = trimEnd(start, text.length);
        if (end > start)
            found.push({ start: start, end: end });
    }
    return found;
};
exports.sentences = sentences;
// Gives the sentence of `text` that holds `offset`, or undefined.
var sentenceAround = function (text, offset) {
    return (0, exports.sentences)(text).find(function (one) { return offset >= one.start && offset <= one.end; });
};
exports.sentenceAround = sentenceAround;
// Gives the paragraph range that holds `offset`. Paragraphs are separated
// by one or more blank lines.
var paragraphAt = function (text, offset) {
    var start = text.lastIndexOf('\n\n', Math.max(0, offset - 1));
    start = start === -1 ? 0 : start + 2;
    if (start > offset)
        start = offset;
    var end = text.indexOf('\n\n', offset);
    end = end === -1 ? text.length : end;
    return { start: start, end: end };
};
exports.paragraphAt = paragraphAt;
var wordsOf = function (text) { return text.split(/\s+/).filter(Boolean); };
exports.wordsOf = wordsOf;
var normal = function (word) { return word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''); };
// Gives the length, in words, of the longest run of consecutive words
// that `a` and `b` share. Case and the punctuation around a word do not
// count.
var longestSharedRun = function (a, b) {
    var _a, _b, _c;
    var left = (0, exports.wordsOf)(a).map(normal).filter(Boolean);
    var right = (0, exports.wordsOf)(b).map(normal).filter(Boolean);
    var best = 0;
    var row = new Array(right.length + 1).fill(0);
    for (var i = 1; i <= left.length; i++) {
        var next = new Array(right.length + 1).fill(0);
        for (var j = 1; j <= right.length; j++) {
            if (left[i - 1] === right[j - 1]) {
                next[j] = ((_a = row[j - 1]) !== null && _a !== void 0 ? _a : 0) + 1;
                if (((_b = next[j]) !== null && _b !== void 0 ? _b : 0) > best)
                    best = (_c = next[j]) !== null && _c !== void 0 ? _c : 0;
            }
        }
        row = next;
    }
    return best;
};
exports.longestSharedRun = longestSharedRun;
// Marks the place where the coach inserted a block, in text that the coach
// reads.
exports.SCAFFOLD_MARK = '[inserted block]';
// Gives `text` without the blocks that the accept key inserted. Each block
// that is still whole in the text gives way to the mark. A block that the
// person typed, or changed after the insert, stays.
var withoutScaffolds = function (text, scaffolds) {
    var result = text;
    for (var _i = 0, scaffolds_1 = scaffolds; _i < scaffolds_1.length; _i++) {
        var scaffold = scaffolds_1[_i];
        if (scaffold.trim() === '')
            continue;
        var at = result.indexOf(scaffold);
        if (at >= 0)
            result = "".concat(result.slice(0, at), "\n").concat(exports.SCAFFOLD_MARK, "\n").concat(result.slice(at + scaffold.length));
    }
    return result;
};
exports.withoutScaffolds = withoutScaffolds;
// Gives `text` without heading lines. Each removed line leaves a blank
// line, so that the paragraphs stay apart. Text in a fenced code block
// stays, and a `#` line in a block is not a heading. A header that the
// editor inserted is not the person's own words, and the coach reads this
// text.
var proseOf = function (text) {
    var fence;
    return text
        .split('\n')
        .map(function (line) {
        var _a;
        var mark = (_a = /^\s{0,3}(```+|~~~+)/.exec(line)) === null || _a === void 0 ? void 0 : _a[1];
        if (fence !== undefined) {
            if (mark !== undefined && mark[0] === fence[0] && mark.length >= fence.length)
                fence = undefined;
            return line;
        }
        if (mark !== undefined) {
            fence = mark;
            return line;
        }
        return /^\s{0,3}#{1,6}(\s|$)/.test(line) ? '' : line;
    })
        .join('\n');
};
exports.proseOf = proseOf;
