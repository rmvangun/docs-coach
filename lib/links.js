"use strict";
// Links: the editor shows a link as a ghost over the person's own words,
// and the accept key turns those words into a Markdown link. The link adds
// markup and no words. This module checks the candidates and builds the
// two small edits that make a link.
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
exports.knownLinks = exports.isLinkMarkupOnly = exports.linkEdits = exports.firstFree = exports.isLinkable = exports.readLinks = exports.headingsOf = exports.headingSlug = exports.isLinkTarget = exports.isAnchor = exports.isLocalPath = exports.isUrl = exports.LINK_MAX = exports.LINK_WORDS = void 0;
var text_1 = require("./text");
exports.LINK_WORDS = 6;
exports.LINK_MAX = 5;
var isUrl = function (url) { return /^https?:\/\/[^\s()<>]+$/.test(url); };
exports.isUrl = isUrl;
// A path from the doc's folder, with no parent step and no scheme.
var isLocalPath = function (path) {
    return /^[\w.@-][\w./@-]*$/.test(path) && !path.split('/').includes('..') && !path.includes('//');
};
exports.isLocalPath = isLocalPath;
// A link to a heading of the doc: `#` and the slug of the heading.
var isAnchor = function (url) { return /^#[a-z0-9][a-z0-9-]*$/.test(url); };
exports.isAnchor = isAnchor;
var isLinkTarget = function (url) { return (0, exports.isUrl)(url) || (0, exports.isLocalPath)(url) || (0, exports.isAnchor)(url); };
exports.isLinkTarget = isLinkTarget;
// The slug that a Markdown viewer gives to a heading: lower case words
// joined with `-`.
var headingSlug = function (heading) {
    return heading
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, '')
        .trim()
        .replace(/\s+/g, '-');
};
exports.headingSlug = headingSlug;
// The text and slug of each heading of `doc`, outside fenced blocks.
var headingsOf = function (doc) {
    var _a, _b;
    var found = [];
    var fence;
    for (var _i = 0, _c = doc.split('\n'); _i < _c.length; _i++) {
        var line = _c[_i];
        var mark = (_a = /^\s{0,3}(```+|~~~+)/.exec(line)) === null || _a === void 0 ? void 0 : _a[1];
        if (mark !== undefined) {
            if (fence === undefined)
                fence = mark;
            else if (mark[0] === fence[0] && mark.length >= fence.length)
                fence = undefined;
            continue;
        }
        if (fence !== undefined)
            continue;
        var text = (_b = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)) === null || _b === void 0 ? void 0 : _b[1];
        if (text !== undefined && (0, exports.headingSlug)(text) !== '')
            found.push({ text: text, slug: (0, exports.headingSlug)(text) });
    }
    return found;
};
exports.headingsOf = headingsOf;
// Reads the `links` of a model reply. Gives only well formed entries.
var readLinks = function (value, max) {
    if (max === void 0) { max = exports.LINK_MAX; }
    if (!Array.isArray(value))
        return [];
    var found = [];
    var _loop_1 = function (one) {
        if (typeof one !== 'object' || one === null)
            return "continue";
        var _b = one, text = _b.text, url = _b.url;
        if (typeof text !== 'string' || typeof url !== 'string')
            return "continue";
        var words = (0, text_1.wordsOf)(text);
        if (text.trim() !== text || words.length === 0 || words.length > exports.LINK_WORDS || text.includes('\n'))
            return "continue";
        if (!(0, exports.isLinkTarget)(url))
            return "continue";
        if (found.some(function (other) { return other.text === text; }))
            return "continue";
        found.push({ text: text, url: url });
    };
    for (var _i = 0, _a = value.slice(0, max); _i < _a.length; _i++) {
        var one = _a[_i];
        _loop_1(one);
    }
    return found;
};
exports.readLinks = readLinks;
// The ranges that may not take a link: Markdown links, code spans, and
// fenced blocks.
var closed = function (text) {
    var found = [];
    var add = function (pattern) {
        for (var _i = 0, _a = text.matchAll(pattern); _i < _a.length; _i++) {
            var match = _a[_i];
            found.push({ start: match.index, end: match.index + match[0].length });
        }
    };
    add(/^(```|~~~)[^\n]*\n[\s\S]*?(^\1|$(?![\s\S]))/gm);
    add(/`[^`\n]+`/g);
    add(/!?\[[^\]\n]*\]\([^)\n]*\)/g);
    add(/<https?:\/\/[^>\s]+>/g);
    add(/https?:\/\/[^\s)]+/g);
    return found;
};
// True when `from`..`to` is whole words, on one line that is not a
// heading, and not in a link, in code, or in a fenced block.
var isLinkable = function (text, from, to) {
    if (from < 0 || to > text.length || from >= to)
        return false;
    if ((0, text_1.isWordChar)(text[from - 1]) || (0, text_1.isWordChar)(text[to]))
        return false;
    if ((0, text_1.isWordChar)(text[from]) === false || (0, text_1.isWordChar)(text[to - 1]) === false)
        return false;
    if (text.slice(from, to).includes('\n'))
        return false;
    var lineStart = text.lastIndexOf('\n', from - 1) + 1;
    if (/^\s{0,3}#/.test(text.slice(lineStart, from + 1)))
        return false;
    return !closed(text).some(function (range) { return from < range.end && to > range.start; });
};
exports.isLinkable = isLinkable;
// Gives the first place at or after `from` where `text` can take a link,
// and before `limit`, or -1.
var firstFree = function (doc, text, from, limit) {
    if (from === void 0) { from = 0; }
    if (limit === void 0) { limit = doc.length; }
    var at = doc.indexOf(text, from);
    while (at >= 0 && at + text.length <= limit) {
        if ((0, exports.isLinkable)(doc, at, at + text.length))
            return at;
        at = doc.indexOf(text, at + 1);
    }
    return -1;
};
exports.firstFree = firstFree;
// Gives the two edits that turn `from`..`to` into a link to `url`. The
// edits are in the coordinates of the text before the change.
var linkEdits = function (from, to, url) { return [
    { from: from, to: from, insert: '[' },
    { from: to, to: to, insert: "](".concat(url, ")") },
]; };
exports.linkEdits = linkEdits;
// True when `edits` do no more than turn whole words of `before` into a
// link: one `[` in front and one `](url)` behind, with 1 to 6 words
// between them, in a place that can take a link.
var isLinkMarkupOnly = function (before, edits) {
    if (edits.length !== 2)
        return false;
    var _a = __spreadArray([], edits, true).sort(function (a, b) { return a.from - b.from; }), open = _a[0], close = _a[1];
    if (open === undefined || close === undefined)
        return false;
    if (open.insert !== '[' || open.from !== open.to)
        return false;
    if (close.from !== close.to || !close.insert.startsWith('](') || !close.insert.endsWith(')'))
        return false;
    var url = close.insert.slice(2, -1);
    if (!(0, exports.isLinkTarget)(url))
        return false;
    var words = (0, text_1.wordsOf)(before.slice(open.from, close.from));
    if (words.length === 0 || words.length > exports.LINK_WORDS)
        return false;
    return (0, exports.isLinkable)(before, open.from, close.from);
};
exports.isLinkMarkupOnly = isLinkMarkupOnly;
// Gives the entries of `known` whose text is in `paragraph`, in a place
// that can take a link. The entries come from the file list, the headings
// of the doc, and the URLs of the research pass. A caller checks each
// target before it offers the link.
var knownLinks = function (paragraph, known) {
    var found = [];
    for (var _i = 0, _a = (0, exports.readLinks)(known, 400); _i < _a.length; _i++) {
        var one = _a[_i];
        if ((0, exports.firstFree)(paragraph, one.text) >= 0)
            found.push(one);
    }
    return found;
};
exports.knownLinks = knownLinks;
