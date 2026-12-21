"use strict";
// Lead-ins: a paragraph that points at a block that is not there yet, such
// as "To install the plugin, run:". The editor offers the matching block of
// code or Mermaid diagram from the brief as a ghost under that paragraph.
// The block is a verbatim part of a repository file, and the match is made
// from the words of the paragraph and the topics of the brief, with no
// model call.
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
exports.isCaretNear = exports.leadInFor = exports.blocksOf = void 0;
var brief_1 = require("./brief");
var FENCE = /^\s*(```|~~~)/;
var HEADING = /^#{1,6}\s/;
// Splits `doc` into blocks: paragraphs, fenced blocks, and heading lines.
var blocksOf = function (doc) {
    var blocks = [];
    var open;
    var isFenced = false;
    var offset = 0;
    for (var _i = 0, _a = doc.split('\n'); _i < _a.length; _i++) {
        var line = _a[_i];
        var end = offset + line.length;
        if (isFenced) {
            if (open !== undefined)
                open.end = end;
            if (FENCE.test(line)) {
                isFenced = false;
                open = undefined;
            }
        }
        else if (FENCE.test(line)) {
            isFenced = true;
            open = { start: offset, end: end, text: '', kind: 'fence' };
            blocks.push(open);
        }
        else if (line.trim() === '') {
            open = undefined;
        }
        else if (HEADING.test(line)) {
            open = undefined;
            blocks.push({ start: offset, end: end, text: line, kind: 'heading' });
        }
        else if (open === undefined) {
            open = { start: offset, end: end, text: line, kind: 'prose' };
            blocks.push(open);
        }
        else {
            open.end = end;
        }
        offset = end + 1;
    }
    for (var _b = 0, blocks_1 = blocks; _b < blocks_1.length; _b++) {
        var block = blocks_1[_b];
        block.text = doc.slice(block.start, block.end);
    }
    return blocks;
};
exports.blocksOf = blocksOf;
// Words that carry no topic.
var STOP = new Set('the a an to of and or in on for with this that it its is are be you your can will then here there as at by from now so if we our just also below following example instance like follows shown'.split(' '));
// A word reduced to a stem, so that "install", "installing" and
// "installation" match.
var stem = function (word) {
    var base = word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    var cut = base.replace(/(ation|ing|ed|es|s)$/, '');
    return (cut.length >= 3 ? cut : base).replace(/([^aeiou])\1$/, '$1');
};
var stemsOf = function (text) {
    return new Set(text
        .split(/[^\p{L}\p{N}]+/u)
        .filter(function (word) { return word.length >= 3 && !STOP.has(word.toLowerCase()); })
        .map(stem)
        .filter(function (word) { return word.length >= 3; }));
};
var DIAGRAM = /\b(diagram|flow|flowchart|sequence|architecture|graph|chart|how it works|overview)\b/i;
// The end of a paragraph that leads in to a block. A colon always does. A
// comma, or a phrase such as "run" or "as shown below", does when the
// person has left the paragraph.
var COLON = /:\s*$/;
var SOFT = /(,|\b(run|runs|execute|type|enter|below|following|as follows|for example|for instance|like this|looks like this|e\.g\.))[.:,]?\s*$/i;
// The last sentence of a paragraph, with the one before it when the last is
// short.
var lastSentences = function (text) {
    var _a;
    var parts = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/);
    var last = (_a = parts[parts.length - 1]) !== null && _a !== void 0 ? _a : '';
    return last.split(' ').length < 4 && parts.length > 1 ? "".concat(parts[parts.length - 2], " ").concat(last) : last;
};
var hitsOf = function (lead, text) {
    var hits = 0;
    for (var _i = 0, _a = stemsOf(text); _i < _a.length; _i++) {
        var one = _a[_i];
        if (lead.has(one))
            hits += 1;
    }
    return hits;
};
var scoreOf = function (lead, topic) {
    var _a, _b, _c, _d, _e, _f;
    var title = hitsOf(lead, "".concat(topic.title, " ").concat((_a = topic.heading) !== null && _a !== void 0 ? _a : ''));
    var facts = hitsOf(lead, __spreadArray(__spreadArray([], (_b = topic.facts) !== null && _b !== void 0 ? _b : [], true), [(_c = topic.ask) !== null && _c !== void 0 ? _c : ''], false).join(' '));
    var code = hitsOf(lead, "".concat((_e = (_d = topic.code) === null || _d === void 0 ? void 0 : _d.text) !== null && _e !== void 0 ? _e : '', " ").concat((_f = topic.mermaid) !== null && _f !== void 0 ? _f : ''));
    if (title === 0 && facts < 2)
        return 0;
    return title * 3 + facts + code;
};
// Gives the block to offer under a paragraph of `doc` that leads in to it,
// or undefined. Only a paragraph that ends its section is a lead-in: the
// draft has nothing after it, or a heading. The one nearest the caret wins.
// `skipped` holds the ids of the topics that the person marked as not
// needed.
var leadInFor = function (brief, skipped, doc, head) {
    var blocks = (0, exports.blocksOf)(doc);
    var best;
    blocks.forEach(function (block, index) {
        var _a, _b, _c, _d;
        var next = blocks[index + 1];
        if (block.kind !== 'prose' || (next !== undefined && next.kind !== 'heading'))
            return;
        if (/^\s*[|>]/.test(block.text))
            return;
        var isInside = head >= block.start && head <= block.end;
        var isLeadIn = COLON.test(block.text) || (!isInside && SOFT.test(block.text));
        if (!isLeadIn)
            return;
        var lead = stemsOf(lastSentences(block.text));
        var wantsDiagram = DIAGRAM.test(lastSentences(block.text));
        var scored = [];
        for (var _i = 0, _e = brief.topics; _i < _e.length; _i++) {
            var topic = _e[_i];
            if (skipped.has(topic.id))
                continue;
            var kind = wantsDiagram && topic.mermaid !== undefined ? 'mermaid' : topic.code !== undefined ? 'code' : topic.mermaid !== undefined ? 'mermaid' : undefined;
            if (kind === undefined)
                continue;
            if (kind === 'code' ? doc.includes((_b = (_a = topic.code) === null || _a === void 0 ? void 0 : _a.text) !== null && _b !== void 0 ? _b : '') : doc.includes((_c = topic.mermaid) !== null && _c !== void 0 ? _c : ''))
                continue;
            var score = scoreOf(lead, topic);
            if (score > 0)
                scored.push({ topic: topic, kind: kind, score: score });
        }
        scored.sort(function (a, b) { return b.score - a.score; });
        var top = scored[0], second = scored[1];
        if (top === undefined || (second !== undefined && second.score === top.score))
            return;
        var text = top.kind === 'code' ? top.topic.code : undefined;
        var block_ = top.kind === 'code' && text !== undefined ? (0, brief_1.codeBlock)(text) : (0, brief_1.mermaidBlock)((_d = top.topic.mermaid) !== null && _d !== void 0 ? _d : '');
        var place = placeFor(doc, block.end, block_);
        var distance = head < block.start ? block.start - head : head > place.at ? head - place.at : 0;
        var lead_ = __assign({ topicId: top.topic.id, kind: top.kind, start: block.start, end: block.end, block: block_ }, place);
        if (best === undefined || distance < best.distance)
            best = { lead: lead_, distance: distance };
    });
    return best === null || best === void 0 ? void 0 : best.lead;
};
exports.leadInFor = leadInFor;
// Gives the place and the text for a block under the paragraph that ends at
// `end`. The text adds the blank lines that keep the block apart from its
// neighbors.
var placeFor = function (doc, end, block) {
    var _a, _b;
    var gap = (_b = (_a = /^\n{0,2}/.exec(doc.slice(end))) === null || _a === void 0 ? void 0 : _a[0].length) !== null && _b !== void 0 ? _b : 0;
    var at = end + gap;
    var rest = doc.slice(at);
    var before = '\n'.repeat(2 - gap);
    var after = rest.trim() === '' || rest.startsWith('\n') ? '\n' : '\n\n';
    return { at: at, insert: before + block + after, anchor: at + before.length + block.length + 1 };
};
// True when the caret is in the lead-in paragraph or in the gap under it.
var isCaretNear = function (lead, head) { return head >= lead.start && head <= lead.at; };
exports.isCaretNear = isCaretNear;
