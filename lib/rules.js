"use strict";
// The edit rules. The editor refuses a change to the text unless the
// person made it with the keyboard, or it is one of the four changes that
// the plugin may make on the accept key. Each is a change that the person
// saw as a ghost first:
//
// - a scaffold: a header, a code block, or a diagram at the end of the draft;
// - a rephrase: the words of one long sentence, replaced by the words that
//   the ghost block showed;
// - a link: the person's own words, put in a Markdown link;
// - a fix: the words of one flagged word or phrase, replaced by the
//   suggestion that the tooltip of the flag showed.
//
// This module decides on a plain description of the change, so that the
// rules have a test that needs no editor.
Object.defineProperty(exports, "__esModule", { value: true });
exports.classifyEdit = exports.TYPE_MAX = void 0;
var links_1 = require("./links");
// The most characters that one typing event may add. Longer text came
// from somewhere other than the keys.
exports.TYPE_MAX = 200;
var yes = { isAllowed: true };
var no = function (reason) { return ({ isAllowed: false, reason: reason }); };
// A line break, list marker, or indent that the editor adds for Enter.
var LAYOUT = /^\s*([-*+>]|\d{1,9}[.)])?[ \t]*(\[[ xX]\][ \t]*)?$/;
// Decides on a change. `offered` is the ghost that the change claims to
// accept, or undefined when the editor offers none. A marked change has to
// match that ghost exactly.
var classifyEdit = function (info, offered) {
    var _a;
    if (info.edits.length === 0)
        return yes;
    if (info.mark === 'load')
        return yes;
    if (info.mark === 'scaffold') {
        var one = info.edits[0];
        var isEnd = one !== undefined && one.from === info.before.length && one.to === info.before.length;
        if (info.edits.length === 1 && isEnd && (offered === null || offered === void 0 ? void 0 : offered.kind) === 'scaffold' && one.insert === offered.text)
            return yes;
        return no('The text is not the offered block.');
    }
    if (info.mark === 'leadin') {
        var one = info.edits[0];
        if (info.edits.length === 1 &&
            one !== undefined &&
            (offered === null || offered === void 0 ? void 0 : offered.kind) === 'leadin' &&
            one.from === offered.at &&
            one.to === offered.at &&
            one.insert === offered.text) {
            return yes;
        }
        return no('The text is not the offered block.');
    }
    if (info.mark === 'rephrase') {
        var one = info.edits[0];
        if (info.edits.length === 1 &&
            one !== undefined &&
            (offered === null || offered === void 0 ? void 0 : offered.kind) === 'rephrase' &&
            one.from === offered.from &&
            one.to === offered.to &&
            one.insert === offered.text &&
            !offered.text.includes('\n') &&
            !info.before.slice(one.from, one.to).includes('\n')) {
            return yes;
        }
        return no('The text is not the offered rephrase.');
    }
    if (info.mark === 'fix') {
        var one = info.edits[0];
        if (info.edits.length === 1 &&
            one !== undefined &&
            (offered === null || offered === void 0 ? void 0 : offered.kind) === 'fix' &&
            one.from === offered.from &&
            one.to === offered.to &&
            one.insert === offered.text &&
            !offered.text.includes('\n') &&
            !info.before.slice(one.from, one.to).includes('\n')) {
            return yes;
        }
        return no('The text is not the offered fix.');
    }
    if (info.mark === 'link') {
        if ((offered === null || offered === void 0 ? void 0 : offered.kind) !== 'link' || !(0, links_1.isLinkMarkupOnly)(info.before, info.edits))
            return no('The change adds more than a link.');
        var want = (0, links_1.linkEdits)(offered.from, offered.to, offered.url);
        var isSame = info.edits.length === want.length && want.every(function (one) { return info.edits.some(function (edit) { return edit.from === one.from && edit.to === one.to && edit.insert === one.insert; }); });
        return isSame ? yes : no('The change is not the offered link.');
    }
    var event = (_a = info.event) !== null && _a !== void 0 ? _a : '';
    if (event.startsWith('delete') || event === 'undo' || event === 'redo' || event.startsWith('move'))
        return yes;
    if (event.startsWith('input.type')) {
        return info.edits.every(function (one) { return one.insert.length <= exports.TYPE_MAX; }) ? yes : no('That is too much text for typing.');
    }
    if (event === 'input') {
        return info.edits.every(function (one) { return LAYOUT.test(one.insert); }) ? yes : no('Only a line break or a list marker is allowed.');
    }
    if (event.startsWith('input.paste'))
        return no('Paste is off. Write it in your own words.');
    if (event.startsWith('input.drop'))
        return no('Dropped text is off. Write it in your own words.');
    return no('The editor takes only text that you type.');
};
exports.classifyEdit = classifyEdit;
