"use strict";
// Applies the reply to a review: the notes for the board and the link
// suggestions that the coach found. A reply waits while the caret is in the
// paragraph that it is about, and it is dropped when the paragraph changed.
// A link shows as a ghost over the person's words; the accept key applies it.
Object.defineProperty(exports, "__esModule", { value: true });
exports.applyReview = void 0;
var links_1 = require("../../lib/links");
var notes_1 = require("../../lib/notes");
var text_1 = require("../../lib/text");
var core_1 = require("./core");
// Returns true when the reply is done: used, or dropped. Returns false
// when it has to wait for the caret to leave the paragraph.
var applyReview = function (view, reply, id) {
    var doc = view.state.doc.toString();
    var start = doc.indexOf(reply.paragraph);
    if (start < 0)
        return true;
    var end = start + reply.paragraph.length;
    var head = view.state.selection.main.head;
    var range = (0, text_1.paragraphAt)(doc, start);
    if (head >= range.start && head <= Math.max(range.end, end))
        return false;
    reply.notes.forEach(function (raw, index) {
        var note = (0, notes_1.makeNote)("".concat(id, "-").concat(index), raw, doc, start);
        if (typeof note !== 'string')
            view.dispatch({ effects: core_1.addNoteEffect.of(note) });
    });
    reply.links.forEach(function (link, index) {
        var text = view.state.doc.toString();
        var from = (0, links_1.firstFree)(text, link.text, start, start + reply.paragraph.length);
        if (from < 0 || !(0, links_1.isLinkable)(text, from, from + link.text.length))
            return;
        view.dispatch({ effects: core_1.addLinkEffect.of({ id: "".concat(id, "-l").concat(index), from: from, to: from + link.text.length, url: link.url }) });
    });
    return true;
};
exports.applyReview = applyReview;
