"use strict";
// The review tracker. The coach reads a paragraph after the person leaves
// it, never while the person types in it. The tracker remembers which
// paragraph the last change touched, and gives it back once the caret is
// outside it.
Object.defineProperty(exports, "__esModule", { value: true });
exports.Tracker = exports.REVIEW_MIN = void 0;
var paths_1 = require("./paths");
var text_1 = require("./text");
// The fewest characters that a paragraph needs before the coach reads it.
exports.REVIEW_MIN = 40;
var Tracker = /** @class */ (function () {
    function Tracker() {
        this.seen = new Set();
    }
    // Records that a change started at `pos`, a position of the text after
    // the change.
    Tracker.prototype.edited = function (pos) {
        this.at = pos;
    };
    // Gives the paragraph to read when the caret at `head` has left the
    // paragraph of the last change, once for each text of the paragraph.
    Tracker.prototype.leave = function (doc, head) {
        if (this.at === undefined)
            return undefined;
        var range = (0, text_1.paragraphAt)(doc, Math.min(this.at, doc.length));
        if (head >= range.start && head <= range.end)
            return undefined;
        this.at = undefined;
        var paragraph = doc.slice(range.start, range.end);
        if (paragraph.trim().length < exports.REVIEW_MIN)
            return undefined;
        if (/^\s{0,3}#/.test(paragraph) || paragraph.includes('```') || paragraph.includes('~~~'))
            return undefined;
        var key = (0, paths_1.hashText)(paragraph);
        if (this.seen.has(key))
            return undefined;
        this.seen.add(key);
        return { paragraph: paragraph, start: range.start };
    };
    // Lets the coach read the paragraph again, for a request that it refused.
    Tracker.prototype.forget = function (paragraph) {
        this.seen.delete((0, paths_1.hashText)(paragraph));
    };
    return Tracker;
}());
exports.Tracker = Tracker;
