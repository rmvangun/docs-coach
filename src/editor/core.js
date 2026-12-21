"use strict";
// The editor core: the rules that make the editor a place where the person
// writes. It has no DOM code at load, so that a Node test can run it with
// the real CodeMirror state and history.
//
// - A filter refuses each change that the person did not type, except the
//   five that the plugin may make on the accept key or a click, each after
//   the person saw it: a scaffold, a block under a lead-in, a rephrase of
//   one sentence, a link, and the fix of a flagged word.
// - The ghost block shows the section header, the Mermaid diagram, and the
//   code that the repository holds. It is not in the text until the person accepts it.
// - A paragraph that leads in to a block, such as "To install the plugin,
//   run:", gets the matching block as a ghost under it.
// - The notes sit in the margin of the sentence they are about. An edit of
//   that sentence removes the note. A note about a long sentence may come
//   with a rephrase, which shows as a ghost block under the sentence.
// - A link suggestion shows as the brackets and the URL around the
//   person's own words. It adds markup and no words.
// - When the person starts a new paragraph, the open question shows on the
//   blank line. It is a display only and is never part of the text.
var __extends = (this && this.__extends) || (function () {
    var extendStatics = function (d, b) {
        extendStatics = Object.setPrototypeOf ||
            ({ __proto__: [] } instanceof Array && function (d, b) { d.__proto__ = b; }) ||
            function (d, b) { for (var p in b) if (Object.prototype.hasOwnProperty.call(b, p)) d[p] = b[p]; };
        return extendStatics(d, b);
    };
    return function (d, b) {
        if (typeof b !== "function" && b !== null)
            throw new TypeError("Class extends value " + String(b) + " is not a constructor or null");
        extendStatics(d, b);
        function __() { this.constructor = d; }
        d.prototype = b === null ? Object.create(b) : (__.prototype = b.prototype, new __());
    };
})();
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
exports.sectionMarks = exports.askDecorations = exports.isNewParagraph = exports.notesField = exports.dismissNoteEffect = exports.addNoteEffect = exports.editRules = exports.acceptGhost = exports.accept = exports.acceptSpec = exports.fixActions = exports.fixSpec = exports.linkSpec = exports.linksField = exports.dismissLinkEffect = exports.addLinkEffect = exports.rephraseSpec = exports.rephraseOf = exports.leadInSpec = exports.leadInDecorations = exports.leadInOf = exports.acceptScaffold = exports.scaffoldSpec = exports.ghostDecorations = exports.ghostSelected = exports.selectGhost = exports.rephraseId = exports.LEADIN_ID = exports.SCAFFOLD_ID = exports.ghostOf = exports.questionOf = exports.scaffoldsField = exports.setScaffolds = exports.modelField = exports.setModel = exports.offerOf = exports.markOf = void 0;
var commands_1 = require("@codemirror/commands");
var lint_1 = require("@codemirror/lint");
var state_1 = require("@codemirror/state");
var view_1 = require("@codemirror/view");
var preview_1 = require("./preview");
var links_1 = require("../../lib/links");
var notes_1 = require("../../lib/notes");
var rules_1 = require("../../lib/rules");
var text_1 = require("../../lib/text");
var leadin_1 = require("../../lib/leadin");
var scaffold_1 = require("../../lib/scaffold");
var questions_1 = require("../../lib/questions");
var rework_1 = require("../../lib/rework");
exports.markOf = state_1.Annotation.define();
// The id of the suggestion that a marked change accepts.
exports.offerOf = state_1.Annotation.define();
exports.setModel = state_1.StateEffect.define();
var emptyModel = { brief: { topics: [] }, statuses: [], skippedQuestions: [] };
exports.modelField = state_1.StateField.define({
    create: function () { return emptyModel; },
    update: function (model, tr) {
        for (var _i = 0, _a = tr.effects; _i < _a.length; _i++) {
            var effect = _a[_i];
            if (effect.is(exports.setModel))
                return effect.value;
        }
        return model;
    },
});
// ---- the blocks that the accept key inserted -----------------------------
exports.setScaffolds = state_1.StateEffect.define();
// The text of each block that the accept key inserted and that is still
// whole in the draft. Undo or an edit inside a block removes it from the
// list, and the block then counts as the person's text.
exports.scaffoldsField = state_1.StateField.define({
    create: function () { return []; },
    update: function (list, tr) {
        var next = list;
        for (var _i = 0, _a = tr.effects; _i < _a.length; _i++) {
            var effect = _a[_i];
            if (effect.is(exports.setScaffolds))
                next = effect.value;
        }
        if (!tr.docChanged)
            return next;
        if (tr.annotation(exports.markOf) === 'scaffold' || tr.annotation(exports.markOf) === 'leadin') {
            tr.changes.iterChanges(function (_fromA, _toA, _fromB, _toB, inserted) {
                next = __spreadArray(__spreadArray([], next, true), [inserted.toString()], false);
            });
        }
        var doc = tr.newDoc.toString();
        var kept = next.filter(function (text) { return doc.includes(text); });
        return kept.length === next.length ? next : kept;
    },
});
var questionOf = function (state) {
    var model = state.field(exports.modelField);
    return (0, questions_1.nextQuestion)(model.brief, model.statuses, model.skippedQuestions, model.isRework === true);
};
exports.questionOf = questionOf;
// Gives the scaffold that the editor offers now: the header and the code
// that the draft lacks for the topic of the current question.
var ghostOf = function (state) {
    if ((0, exports.leadInOf)(state) !== undefined)
        return undefined;
    var question = (0, exports.questionOf)(state);
    if (question === undefined)
        return undefined;
    var topic = state.field(exports.modelField).brief.topics.find(function (one) { return one.id === question.topicId; });
    var doc = state.doc.toString();
    var offer = (0, scaffold_1.offerFor)(topic, doc);
    return offer === undefined ? undefined : { offer: offer, text: (0, scaffold_1.offerText)(offer, doc) };
};
exports.ghostOf = ghostOf;
// The id of the ghost that the person clicked once, or undefined. The id is
// `scaffold`, `leadin`, or `rephrase:<note id>`.
exports.SCAFFOLD_ID = 'scaffold';
exports.LEADIN_ID = 'leadin';
var rephraseId = function (noteId) { return "rephrase:".concat(noteId); };
exports.rephraseId = rephraseId;
exports.selectGhost = state_1.StateEffect.define();
exports.ghostSelected = state_1.StateField.define({
    create: function () { return undefined; },
    update: function (selected, tr) {
        for (var _i = 0, _a = tr.effects; _i < _a.length; _i++) {
            var effect = _a[_i];
            if (effect.is(exports.selectGhost))
                return effect.value;
        }
        return tr.docChanged ? undefined : selected;
    },
});
var GhostWidget = /** @class */ (function (_super) {
    __extends(GhostWidget, _super);
    function GhostWidget(text, isSelected, theme) {
        var _this = _super.call(this) || this;
        _this.text = text;
        _this.isSelected = isSelected;
        _this.theme = theme;
        return _this;
    }
    GhostWidget.prototype.eq = function (other) {
        return other.text === this.text && other.isSelected === this.isSelected && other.theme === this.theme;
    };
    GhostWidget.prototype.toDOM = function (view) {
        var box = document.createElement('div');
        box.className = this.isSelected ? 'ghost ghost-selected' : 'ghost';
        box.dataset.ghost = exports.SCAFFOLD_ID;
        box.setAttribute('role', 'button');
        box.setAttribute('aria-label', 'Suggested block from the repository. Press Tab to add it.');
        var code = (0, preview_1.ghostDom)(this.text, this.theme, function () { return view.requestMeasure(); });
        var hint = document.createElement('div');
        hint.className = 'ghost-hint';
        hint.textContent = this.isSelected ? 'Press Tab or click again to add this to your draft.' : 'From the repository. Click to select.';
        box.append(code, hint);
        return box;
    };
    GhostWidget.prototype.ignoreEvent = function () {
        return false;
    };
    return GhostWidget;
}(view_1.WidgetType));
exports.ghostDecorations = state_1.StateField.define({
    create: function (state) { return buildGhost(state); },
    update: function (old, tr) { return (tr.docChanged || tr.effects.length > 0 ? buildGhost(tr.state) : old); },
    provide: function (field) { return view_1.EditorView.decorations.from(field); },
});
var buildGhost = function (state) {
    var _a;
    var ghost = (0, exports.ghostOf)(state);
    if (ghost === undefined)
        return view_1.Decoration.none;
    var widget = new GhostWidget(ghost.text, state.field(exports.ghostSelected) === exports.SCAFFOLD_ID, (_a = state.field(preview_1.themeField, false)) !== null && _a !== void 0 ? _a : 'light');
    return view_1.Decoration.set([view_1.Decoration.widget({ widget: widget, block: true, side: 1 }).range(state.doc.length)]);
};
// Gives the transaction that adds the offered block at the end of the
// draft, as one step that one undo removes.
var scaffoldSpec = function (state) {
    var ghost = (0, exports.ghostOf)(state);
    if (ghost === undefined)
        return undefined;
    var end = state.doc.length;
    return {
        changes: { from: end, insert: ghost.text },
        selection: { anchor: end + ghost.text.length },
        annotations: [exports.markOf.of('scaffold'), state_1.Transaction.userEvent.of('input.scaffold'), commands_1.isolateHistory.of('full')],
        scrollIntoView: true,
    };
};
exports.scaffoldSpec = scaffoldSpec;
var acceptScaffold = function (view) {
    var spec = (0, exports.scaffoldSpec)(view.state);
    if (spec === undefined)
        return false;
    view.dispatch(spec);
    return true;
};
exports.acceptScaffold = acceptScaffold;
// ---- the block under a lead-in -------------------------------------------
// Gives the block that a lead-in paragraph of the draft asks for. The
// ghost of the end of the draft waits while one is on offer.
var leadInOf = function (state) {
    var model = state.field(exports.modelField);
    if (model.brief.topics.length === 0)
        return undefined;
    var skipped = new Set(model.statuses.filter(function (one) { return one.skipped; }).map(function (one) { return one.id; }));
    return (0, leadin_1.leadInFor)(model.brief, skipped, state.doc.toString(), state.selection.main.head);
};
exports.leadInOf = leadInOf;
var LeadInWidget = /** @class */ (function (_super) {
    __extends(LeadInWidget, _super);
    function LeadInWidget(block, kind, isSelected, theme) {
        var _this = _super.call(this) || this;
        _this.block = block;
        _this.kind = kind;
        _this.isSelected = isSelected;
        _this.theme = theme;
        return _this;
    }
    LeadInWidget.prototype.eq = function (other) {
        return other.block === this.block && other.isSelected === this.isSelected && other.theme === this.theme;
    };
    LeadInWidget.prototype.toDOM = function (view) {
        var box = document.createElement('div');
        box.className = this.isSelected ? 'ghost ghost-selected' : 'ghost';
        box.dataset.ghost = exports.LEADIN_ID;
        box.setAttribute('role', 'button');
        box.setAttribute('aria-label', 'Suggested block from the repository. Press Tab to add it.');
        var code = (0, preview_1.ghostDom)(this.block, this.theme, function () { return view.requestMeasure(); });
        var hint = document.createElement('div');
        hint.className = 'ghost-hint';
        var what = this.kind === 'mermaid' ? 'diagram' : 'code';
        hint.textContent = this.isSelected
            ? "Press Tab or click again to add this ".concat(what, " to your draft.")
            : "The ".concat(what, " for this paragraph, from the repository. Click to select.");
        box.append(code, hint);
        return box;
    };
    LeadInWidget.prototype.ignoreEvent = function () {
        return false;
    };
    return LeadInWidget;
}(view_1.WidgetType));
exports.leadInDecorations = state_1.StateField.define({
    create: function (state) { return buildLeadIn(state); },
    update: function (old, tr) { return (tr.docChanged || tr.selection !== undefined || tr.effects.length > 0 ? buildLeadIn(tr.state) : old); },
    provide: function (field) { return view_1.EditorView.decorations.from(field); },
});
var buildLeadIn = function (state) {
    var _a;
    var lead = (0, exports.leadInOf)(state);
    if (lead === undefined)
        return view_1.Decoration.none;
    var widget = new LeadInWidget(lead.block, lead.kind, state.field(exports.ghostSelected) === exports.LEADIN_ID, (_a = state.field(preview_1.themeField, false)) !== null && _a !== void 0 ? _a : 'light');
    var side = lead.at < state.doc.length ? -1 : 1;
    return view_1.Decoration.set([view_1.Decoration.widget({ widget: widget, block: true, side: side }).range(lead.at)]);
};
// Gives the transaction that adds the block under the lead-in, as one step
// that one undo removes.
var leadInSpec = function (state) {
    var lead = (0, exports.leadInOf)(state);
    if (lead === undefined)
        return undefined;
    return {
        changes: { from: lead.at, insert: lead.insert },
        selection: { anchor: lead.anchor },
        annotations: [exports.markOf.of('leadin'), state_1.Transaction.userEvent.of('input.leadin'), commands_1.isolateHistory.of('full')],
        scrollIntoView: true,
    };
};
exports.leadInSpec = leadInSpec;
// ---- the rephrase ghost --------------------------------------------------
// Gives the note with a rephrase whose id is `id`.
var rephraseOf = function (state, noteId) {
    return state.field(exports.notesField).find(function (one) { return one.id === noteId && one.rephrase !== undefined; });
};
exports.rephraseOf = rephraseOf;
// Gives the transaction that replaces the sentence of `note` with its
// rephrase, as one step that one undo removes.
var rephraseSpec = function (note) {
    if (note.rephrase === undefined)
        return undefined;
    return {
        changes: { from: note.from, to: note.to, insert: note.rephrase },
        selection: { anchor: note.from + note.rephrase.length },
        annotations: [exports.markOf.of('rephrase'), exports.offerOf.of(note.id), state_1.Transaction.userEvent.of('input.rephrase'), commands_1.isolateHistory.of('full')],
        scrollIntoView: true,
    };
};
exports.rephraseSpec = rephraseSpec;
var RephraseWidget = /** @class */ (function (_super) {
    __extends(RephraseWidget, _super);
    function RephraseWidget(id, text, isSelected) {
        var _this = _super.call(this) || this;
        _this.id = id;
        _this.text = text;
        _this.isSelected = isSelected;
        return _this;
    }
    RephraseWidget.prototype.eq = function (other) {
        return other.id === this.id && other.text === this.text && other.isSelected === this.isSelected;
    };
    RephraseWidget.prototype.toDOM = function () {
        var box = document.createElement('div');
        box.className = this.isSelected ? 'ghost ghost-rephrase ghost-selected' : 'ghost ghost-rephrase';
        box.dataset.ghost = (0, exports.rephraseId)(this.id);
        box.setAttribute('role', 'button');
        box.setAttribute('aria-label', "Suggested rephrase of the sentence above: ".concat(this.text, " Press Tab to use it."));
        var label = document.createElement('div');
        label.className = 'ghost-label';
        label.textContent = 'A rephrase of the sentence above';
        var body = document.createElement('div');
        body.className = 'wc-ghost-text';
        body.textContent = this.text;
        var hint = document.createElement('div');
        hint.className = 'ghost-hint';
        hint.textContent = this.isSelected
            ? 'Press Tab or click again to replace the sentence.'
            : 'Click to select, or press Tab with the cursor in this paragraph.';
        box.append(label, body, hint);
        return box;
    };
    RephraseWidget.prototype.ignoreEvent = function () {
        return false;
    };
    return RephraseWidget;
}(view_1.WidgetType));
exports.addLinkEffect = state_1.StateEffect.define();
exports.dismissLinkEffect = state_1.StateEffect.define();
exports.linksField = state_1.StateField.define({
    create: function () { return []; },
    update: function (list, tr) {
        var next = list;
        if (tr.docChanged) {
            var deltas_1 = deltasOf(tr);
            next = next
                .filter(function (one) { return !(0, notes_1.isEdited)(one.from, one.to, deltas_1); })
                .map(function (one) { return (__assign(__assign({}, one), { from: (0, notes_1.mapPos)(one.from, deltas_1), to: (0, notes_1.mapPos)(one.to, deltas_1) })); });
        }
        var _loop_1 = function (effect) {
            if (effect.is(exports.addLinkEffect)) {
                var one_1 = effect.value;
                var isTaken = next.some(function (other) { return other.id === one_1.id || (other.from < one_1.to && other.to > one_1.from); });
                if (!isTaken)
                    next = __spreadArray(__spreadArray([], next, true), [one_1], false).slice(-links_1.LINK_MAX);
            }
            if (effect.is(exports.dismissLinkEffect))
                next = next.filter(function (one) { return one.id !== effect.value; });
        };
        for (var _i = 0, _a = tr.effects; _i < _a.length; _i++) {
            var effect = _a[_i];
            _loop_1(effect);
        }
        return next;
    },
    provide: function (field) {
        return view_1.EditorView.decorations.from(field, function (list) {
            return view_1.Decoration.set(list.map(function (one) { return view_1.Decoration.mark({ class: 'cm-link-ghost', attributes: { 'data-url': one.url, 'data-link': one.id } }).range(one.from, one.to); }), true);
        });
    },
});
// Gives the transaction that turns the words of `link` into a Markdown
// link, as one step that one undo removes.
var linkSpec = function (link) { return ({
    changes: (0, links_1.linkEdits)(link.from, link.to, link.url),
    annotations: [exports.markOf.of('link'), exports.offerOf.of(link.id), commands_1.isolateHistory.of('full')],
}); };
exports.linkSpec = linkSpec;
var fixId = function (from, to, index) { return "".concat(from, ":").concat(to, ":").concat(index); };
// Gives the transaction that replaces the range with the suggestion, as one
// step that one undo removes.
var fixSpec = function (from, to, index, fix) { return ({
    changes: { from: from, to: to, insert: fix.insert },
    annotations: [exports.markOf.of('fix'), exports.offerOf.of(fixId(from, to, index)), state_1.Transaction.userEvent.of('input.fix'), commands_1.isolateHistory.of('full')],
}); };
exports.fixSpec = fixSpec;
// Gives the tooltip buttons of a flag, one for each suggestion.
var fixActions = function (fixes) {
    return fixes.map(function (fix, index) { return ({
        name: fix.label,
        apply: function (view, from, to) {
            view.dispatch((0, exports.fixSpec)(from, to, index, fix));
        },
    }); });
};
exports.fixActions = fixActions;
// Finds the suggestion that the id names among the flags of the state.
var fixOffered = function (state, id) {
    var found;
    (0, lint_1.forEachDiagnostic)(state, function (diagnostic, from, to) {
        var _a;
        var fixes = (_a = diagnostic.fixes) !== null && _a !== void 0 ? _a : [];
        fixes.forEach(function (fix, index) {
            if (fixId(from, to, index) === id)
                found = { kind: 'fix', from: from, to: to, text: fix.insert };
        });
    });
    return found;
};
// ---- the accept key ------------------------------------------------------
// Gives the transaction that the accept key makes now, or undefined. The
// ghost that the person clicked comes first. Then a rephrase of the paragraph
// that holds the caret, then a link on the words that hold the caret, then
// the scaffold when the caret is at the end of the draft.
var acceptSpec = function (state) {
    var selected = state.field(exports.ghostSelected);
    var head = state.selection.main.head;
    if (selected === exports.SCAFFOLD_ID)
        return (0, exports.scaffoldSpec)(state);
    if (selected === exports.LEADIN_ID)
        return (0, exports.leadInSpec)(state);
    if ((selected === null || selected === void 0 ? void 0 : selected.startsWith('rephrase:')) === true) {
        var note = (0, exports.rephraseOf)(state, selected.slice('rephrase:'.length));
        return note === undefined ? undefined : (0, exports.rephraseSpec)(note);
    }
    var doc = state.doc.toString();
    for (var _i = 0, _a = state.field(exports.notesField); _i < _a.length; _i++) {
        var note = _a[_i];
        if (note.rephrase === undefined)
            continue;
        var range = (0, text_1.paragraphAt)(doc, note.from);
        if (head >= range.start && head <= range.end)
            return (0, exports.rephraseSpec)(note);
    }
    var link = state.field(exports.linksField).find(function (one) { return head >= one.from && head <= one.to; });
    if (link !== undefined)
        return (0, exports.linkSpec)(link);
    var lead = (0, exports.leadInOf)(state);
    if (lead !== undefined && (0, leadin_1.isCaretNear)(lead, head))
        return (0, exports.leadInSpec)(state);
    if (head === state.doc.length)
        return (0, exports.scaffoldSpec)(state);
    return undefined;
};
exports.acceptSpec = acceptSpec;
var accept = function (view) {
    var spec = (0, exports.acceptSpec)(view.state);
    if (spec === undefined)
        return false;
    view.dispatch(spec);
    return true;
};
exports.accept = accept;
// Accepts the ghost with `id`, for a click on it.
var acceptGhost = function (view, id) {
    var spec = id === exports.SCAFFOLD_ID
        ? (0, exports.scaffoldSpec)(view.state)
        : id === exports.LEADIN_ID
            ? (0, exports.leadInSpec)(view.state)
            : id.startsWith('rephrase:')
                ? (function () {
                    var note = (0, exports.rephraseOf)(view.state, id.slice('rephrase:'.length));
                    return note === undefined ? undefined : (0, exports.rephraseSpec)(note);
                })()
                : undefined;
    if (spec === undefined)
        return false;
    view.dispatch(spec);
    return true;
};
exports.acceptGhost = acceptGhost;
var editsOf = function (tr) {
    var edits = [];
    tr.changes.iterChanges(function (from, to, _fromB, _toB, inserted) {
        edits.push({ from: from, to: to, insert: inserted.toString() });
    });
    return edits;
};
// The filter. `onRefuse` gets the reason, to show to the person.
var editRules = function (onRefuse) {
    return state_1.EditorState.transactionFilter.of(function (tr) {
        if (!tr.docChanged)
            return tr;
        var mark = tr.annotation(exports.markOf);
        var needsBefore = mark === 'scaffold' || mark === 'leadin' || mark === 'rephrase' || mark === 'link' || mark === 'fix';
        var verdict = (0, rules_1.classifyEdit)(__assign(__assign({ event: tr.annotation(state_1.Transaction.userEvent) }, (mark === undefined ? {} : { mark: mark })), { edits: editsOf(tr), before: needsBefore ? tr.startState.doc.toString() : '' }), mark === undefined ? undefined : offeredFor(tr.startState, mark, tr.annotation(exports.offerOf)));
        if (verdict.isAllowed)
            return tr;
        onRefuse(verdict.reason);
        return [];
    });
};
exports.editRules = editRules;
// Gives what the editor offers for a marked change, as the edit rules read it.
var offeredFor = function (state, mark, id) {
    var _a;
    if (mark === 'scaffold') {
        var text = (_a = (0, exports.ghostOf)(state)) === null || _a === void 0 ? void 0 : _a.text;
        return text === undefined ? undefined : { kind: 'scaffold', text: text };
    }
    if (mark === 'leadin') {
        var lead = (0, exports.leadInOf)(state);
        return lead === undefined ? undefined : { kind: 'leadin', at: lead.at, text: lead.insert };
    }
    if (mark === 'rephrase') {
        var note = id === undefined ? undefined : (0, exports.rephraseOf)(state, id);
        return (note === null || note === void 0 ? void 0 : note.rephrase) === undefined ? undefined : { kind: 'rephrase', from: note.from, to: note.to, text: note.rephrase };
    }
    if (mark === 'fix')
        return fixOffered(state, id);
    if (mark === 'link') {
        var link = state.field(exports.linksField).find(function (one) { return one.id === id; });
        return link === undefined ? undefined : { kind: 'link', from: link.from, to: link.to, url: link.url };
    }
    return undefined;
};
// ---- the notes -----------------------------------------------------------
exports.addNoteEffect = state_1.StateEffect.define();
exports.dismissNoteEffect = state_1.StateEffect.define();
var deltasOf = function (tr) {
    var deltas = [];
    tr.changes.iterChanges(function (from, to, _fromB, _toB, inserted) {
        deltas.push({ from: from, to: to, length: inserted.length });
    });
    return deltas;
};
exports.notesField = state_1.StateField.define({
    create: function () { return []; },
    update: function (notes, tr) {
        var next = tr.docChanged ? (0, notes_1.stepNotes)(notes, deltasOf(tr)) : notes;
        for (var _i = 0, _a = tr.effects; _i < _a.length; _i++) {
            var effect = _a[_i];
            if (effect.is(exports.addNoteEffect))
                next = (0, notes_1.addNote)(next, effect.value);
            if (effect.is(exports.dismissNoteEffect))
                next = (0, notes_1.dismissNote)(next, effect.value);
        }
        return next;
    },
    provide: function (field) { return [
        view_1.EditorView.decorations.from(field, function (notes) {
            return view_1.Decoration.set(notes
                .filter(function (note) { return note.qTo > note.qFrom; })
                .map(function (note) { return view_1.Decoration.mark({ class: 'cm-note-quote', attributes: { 'data-note': note.id } }).range(note.qFrom, note.qTo); }), true);
        }),
        view_1.EditorView.decorations.compute([field, exports.ghostSelected], function (state) {
            var selected = state.field(exports.ghostSelected);
            return view_1.Decoration.set(state.field(field)
                .filter(function (note) { return note.rephrase !== undefined; })
                .map(function (note) {
                var _a;
                return view_1.Decoration.widget({
                    widget: new RephraseWidget(note.id, (_a = note.rephrase) !== null && _a !== void 0 ? _a : '', selected === (0, exports.rephraseId)(note.id)),
                    block: true,
                    side: 1,
                }).range(state.doc.lineAt(Math.min(note.to, state.doc.length)).to);
            }), true);
        }),
    ]; },
});
// ---- the question on a new paragraph -------------------------------------
var AskWidget = /** @class */ (function (_super) {
    __extends(AskWidget, _super);
    function AskWidget(id, text) {
        var _this = _super.call(this) || this;
        _this.id = id;
        _this.text = text;
        return _this;
    }
    AskWidget.prototype.eq = function (other) {
        return other.id === this.id && other.text === this.text;
    };
    AskWidget.prototype.toDOM = function () {
        var node = document.createElement('span');
        node.className = 'cm-ask';
        node.append(this.text);
        return node;
    };
    AskWidget.prototype.ignoreEvent = function () {
        return true;
    };
    return AskWidget;
}(view_1.WidgetType));
// True when the caret is on a blank line that follows a blank line: the
// person started a new paragraph.
var isNewParagraph = function (state) {
    var _a = state.selection.main, head = _a.head, empty = _a.empty;
    if (!empty || head < 2)
        return false;
    return state.doc.lineAt(head).length === 0 && state.doc.sliceString(head - 2, head) === '\n\n';
};
exports.isNewParagraph = isNewParagraph;
exports.askDecorations = state_1.StateField.define({
    create: function () { return view_1.Decoration.none; },
    update: function (old, tr) {
        if (!tr.docChanged && !tr.selection && tr.effects.length === 0)
            return old;
        if (!(0, exports.isNewParagraph)(tr.state))
            return view_1.Decoration.none;
        var question = (0, exports.questionOf)(tr.state);
        if (question === undefined)
            return view_1.Decoration.none;
        return view_1.Decoration.set([view_1.Decoration.widget({ widget: new AskWidget(question.id, question.text), side: 1 }).range(tr.state.selection.main.head)]);
    },
    provide: function (field) { return view_1.EditorView.decorations.from(field); },
});
// ---- the topic of a section, in the margin -------------------------------
var CoversWidget = /** @class */ (function (_super) {
    __extends(CoversWidget, _super);
    function CoversWidget(text) {
        var _this = _super.call(this) || this;
        _this.text = text;
        return _this;
    }
    CoversWidget.prototype.eq = function (other) {
        return other.text === this.text;
    };
    CoversWidget.prototype.toDOM = function () {
        var node = document.createElement('span');
        node.className = 'cm-covers';
        node.append(this.text);
        return node;
    };
    CoversWidget.prototype.ignoreEvent = function () {
        return true;
    };
    return CoversWidget;
}(view_1.WidgetType));
// After the heading of a section that covers a topic, a quiet mark names
// the topic. It adds no text to the draft.
exports.sectionMarks = view_1.EditorView.decorations.compute(['doc', exports.modelField], function (state) {
    var model = state.field(exports.modelField);
    if (model.rework === undefined)
        return view_1.Decoration.none;
    var marks = (0, rework_1.labelsFor)(model.rework, model.brief, state.doc.toString()).filter(function (mark) { return mark.line >= 1 && mark.line <= state.doc.lines; });
    return view_1.Decoration.set(marks.map(function (mark) { return view_1.Decoration.widget({ widget: new CoversWidget(mark.text), side: 1 }).range(state.doc.line(mark.line).to); }), true);
});
