"use strict";
// Notes: short remarks in the margin of the draft. A note quotes at most
// six words of the draft, asks or points, and never writes the fix. The
// board keeps at most two notes, drops a note when its sentence changes,
// and the gate limits how often the coach asks the model for one.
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
exports.NoteGate = exports.GATE = exports.dismissNote = exports.addNote = exports.stepNotes = exports.isEdited = exports.mapPos = exports.makeNote = exports.noteProblem = exports.rephraseProblem = exports.REPHRASE_GROWTH = exports.REPHRASE_MIN_WORDS = exports.NOTE_KINDS = exports.MAX_VISIBLE = exports.QUOTE_WORDS = exports.NOTE_MAX = void 0;
var text_1 = require("./text");
exports.NOTE_MAX = 160;
exports.QUOTE_WORDS = 6;
exports.MAX_VISIBLE = 2;
exports.NOTE_KINDS = ['long', 'run-on', 'word', 'passive', 'vague', 'claim', 'other'];
// The fewest words that a sentence needs before the coach may offer a
// rephrase for it.
exports.REPHRASE_MIN_WORDS = 20;
// A rephrase may be a little longer than its sentence, never much longer.
exports.REPHRASE_GROWTH = 1.1;
var spans = function (text) { return __spreadArray([], text.matchAll(/`[^`\n]+`/g), true).map(function (one) { return one[0]; }); };
// Gives a reason when `rephrase` may not replace `sentence`, else
// undefined. A rephrase is one line of plain words. It holds no link, no
// header, no fence, and no new code, and it keeps every code span of the
// sentence. The sentence has to be long, on one line, and plain.
var rephraseProblem = function (rephrase, sentence) {
    var text = rephrase.trim();
    if (text === '')
        return 'The rephrase is empty.';
    if (text.includes('\n'))
        return 'The rephrase has more than one line.';
    if (text === sentence.trim())
        return 'The rephrase is the same as the sentence.';
    if ((0, text_1.wordsOf)(sentence).length < exports.REPHRASE_MIN_WORDS)
        return 'The sentence is not long enough for a rephrase.';
    if (text.length > sentence.length * exports.REPHRASE_GROWTH)
        return 'The rephrase is longer than the sentence.';
    if (/\]\(|https?:|^\s{0,3}(#|>|[-*+]\s|\d+[.)]\s|```|~~~|\|)/.test(text))
        return 'The rephrase holds markup.';
    if (sentence.includes('\n'))
        return 'The sentence has more than one line.';
    if (/\]\(|https?:|^\s{0,3}(#|>|[-*+]\s|\d+[.)]\s|```|~~~|\|)|[<>]/.test(sentence))
        return 'The sentence holds markup.';
    var before = spans(sentence);
    var after = spans(text);
    if (!before.every(function (one) { return after.includes(one); }))
        return 'The rephrase drops a code span.';
    if (!after.every(function (one) { return before.includes(one); }))
        return 'The rephrase adds code.';
    return undefined;
};
exports.rephraseProblem = rephraseProblem;
// Gives a reason when the note is not allowed in `paragraph`, else
// undefined. A note is allowed when it is one line of 160 characters or
// fewer, its quote is words of the paragraph, and no run of more than six
// consecutive words of the paragraph appears in it.
var noteProblem = function (raw, paragraph) {
    var text = raw.text.trim();
    var quote = raw.quote.trim();
    if (text === '')
        return 'The note is empty.';
    if (text.length > exports.NOTE_MAX)
        return "The note is longer than ".concat(exports.NOTE_MAX, " characters.");
    if (text.includes('\n'))
        return 'The note has more than one line.';
    if (quote === '' || (0, text_1.wordsOf)(quote).length > exports.QUOTE_WORDS)
        return "The quote is not 1 to ".concat(exports.QUOTE_WORDS, " words.");
    if (!paragraph.includes(quote))
        return 'The quote is not in the paragraph.';
    if ((0, text_1.longestSharedRun)(text, paragraph) > exports.QUOTE_WORDS)
        return "The note quotes more than ".concat(exports.QUOTE_WORDS, " words in a row.");
    return undefined;
};
exports.noteProblem = noteProblem;
// Builds the note for `raw`, placed in `doc`, where the paragraph that the
// model read starts at `start`. Gives a reason when the note is refused.
var makeNote = function (id, raw, doc, start) {
    var _a, _b;
    var end = (0, text_1.paragraphAt)(doc, start).end;
    var paragraph = doc.slice(start, end);
    var problem = (0, exports.noteProblem)(raw, paragraph);
    if (problem !== undefined)
        return problem;
    var quote = raw.quote.trim();
    var qFrom = start + paragraph.indexOf(quote);
    var sentence = (0, text_1.sentenceAround)(doc, qFrom);
    var from = (_a = sentence === null || sentence === void 0 ? void 0 : sentence.start) !== null && _a !== void 0 ? _a : qFrom;
    var to = (_b = sentence === null || sentence === void 0 ? void 0 : sentence.end) !== null && _b !== void 0 ? _b : qFrom + quote.length;
    var note = { id: id, text: raw.text.trim(), quote: quote, from: from, to: to, qFrom: qFrom, qTo: qFrom + quote.length };
    var isLong = raw.kind === 'long' || raw.kind === 'run-on';
    if (isLong && sentence !== undefined && raw.rephrase !== undefined && (0, exports.rephraseProblem)(raw.rephrase, doc.slice(from, to)) === undefined) {
        note.rephrase = raw.rephrase.trim();
    }
    return note;
};
exports.makeNote = makeNote;
var mapPos = function (pos, deltas) {
    var shift = 0;
    for (var _i = 0, deltas_1 = deltas; _i < deltas_1.length; _i++) {
        var d = deltas_1[_i];
        if (d.to <= pos)
            shift += d.length - (d.to - d.from);
    }
    return pos + shift;
};
exports.mapPos = mapPos;
// True when a change touches the range, or ends or starts at its edge.
var isEdited = function (from, to, deltas) {
    return deltas.some(function (d) { return d.from <= to && d.to >= from; });
};
exports.isEdited = isEdited;
// Moves the notes through a change. A note whose sentence the change
// touches is dropped.
var stepNotes = function (notes, deltas) {
    return notes
        .filter(function (note) { return !(0, exports.isEdited)(note.from, note.to, deltas); })
        .map(function (note) { return (__assign(__assign({}, note), { from: (0, exports.mapPos)(note.from, deltas), to: (0, exports.mapPos)(note.to, deltas), qFrom: (0, exports.mapPos)(note.qFrom, deltas), qTo: (0, exports.mapPos)(note.qTo, deltas) })); });
};
exports.stepNotes = stepNotes;
// Adds a note. The board holds at most `MAX_VISIBLE`, and the oldest goes
// first. A note with the same text as one on the board is not added.
var addNote = function (notes, note) {
    return notes.some(function (one) { return one.text === note.text; }) ? notes : __spreadArray(__spreadArray([], notes, true), [note], false).slice(-exports.MAX_VISIBLE);
};
exports.addNote = addNote;
var dismissNote = function (notes, id) { return notes.filter(function (one) { return one.id !== id; }); };
exports.dismissNote = dismissNote;
exports.GATE = { minGapMs: 8000, windowMs: 10 * 60000, maxPerWindow: 10 };
// The review rate limit. A request is allowed when none is in flight, the
// last request is old enough, and the window holds fewer than the maximum.
// A full board does not stop a request: the server then asks for links
// only.
var NoteGate = /** @class */ (function () {
    function NoteGate(options) {
        if (options === void 0) { options = exports.GATE; }
        this.options = options;
        this.times = [];
        this.busy = false;
    }
    NoteGate.prototype.canAsk = function (now) {
        var _this = this;
        this.times = this.times.filter(function (t) { return now - t < _this.options.windowMs; });
        if (this.busy)
            return false;
        var last = this.times[this.times.length - 1];
        if (last !== undefined && now - last < this.options.minGapMs)
            return false;
        return this.times.length < this.options.maxPerWindow;
    };
    NoteGate.prototype.start = function (now) {
        this.times.push(now);
        this.busy = true;
    };
    NoteGate.prototype.finish = function () {
        this.busy = false;
    };
    return NoteGate;
}());
exports.NoteGate = NoteGate;
