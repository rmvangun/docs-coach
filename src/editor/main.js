"use strict";
// The editor page. It builds the editor on the left and the coach column
// on the right. The page reads and writes only through the editor server.
// It never writes to the document file by itself: the Save button asks the
// plugin to do it.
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
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
var _a, _b;
Object.defineProperty(exports, "__esModule", { value: true });
var commands_1 = require("@codemirror/commands");
var language_1 = require("@codemirror/language");
var state_1 = require("@codemirror/state");
var view_1 = require("@codemirror/view");
var languages_1 = require("./languages");
var preview_1 = require("./preview");
var grammar_1 = require("./grammar");
var spelling_1 = require("./spelling");
var review_1 = require("./review");
var core_1 = require("./core");
var notes_1 = require("../../lib/notes");
var coverage_1 = require("../../lib/coverage");
var tracker_1 = require("../../lib/tracker");
var params = new URLSearchParams(location.search);
var token = (_a = params.get('t')) !== null && _a !== void 0 ? _a : '';
var doc = (_b = params.get('d')) !== null && _b !== void 0 ? _b : '';
var api = function (path) { return "".concat(path, "?t=").concat(encodeURIComponent(token), "&d=").concat(encodeURIComponent(doc)); };
var byId = function (id) {
    var found = document.getElementById(id);
    if (found === null)
        throw new Error("The page has no #".concat(id, "."));
    return found;
};
var el = function (tag, className, text) {
    var node = document.createElement(tag);
    if (className !== undefined)
        node.className = className;
    if (text !== undefined)
        node.textContent = text;
    return node;
};
var button = function (text, onClick, className) {
    if (className === void 0) { className = 'btn'; }
    var node = el('button', className, text);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
};
var post = function (path, body) { return __awaiter(void 0, void 0, void 0, function () {
    var reply;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0: return [4 /*yield*/, fetch(api(path), {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify(body),
                })];
            case 1:
                reply = _a.sent();
                if (!reply.ok)
                    throw new Error("The server answered ".concat(reply.status, "."));
                return [4 /*yield*/, reply.json()];
            case 2: return [2 /*return*/, (_a.sent())];
        }
    });
}); };
var modelFrom = function (state) {
    var _a;
    return ({
        brief: state.brief,
        statuses: state.statuses,
        skippedQuestions: state.skippedQuestions,
        isRework: state.isRework === true,
        rework: (_a = state.rework) !== null && _a !== void 0 ? _a : undefined,
    });
};
// ---- the state of the page ----------------------------------------------
var message = '';
var isSaved = true;
var isDirty = false;
var isBusy = false;
var problem = '';
var view;
var tracker = new tracker_1.Tracker();
var pendingReview;
var setMessage = function (text) {
    message = text;
    renderStatus();
};
// Presses the first suggestion of the lint tooltip that is open, if any.
var acceptTooltip = function () {
    var button = document.querySelector('.cm-tooltip-lint .cm-diagnosticAction');
    if (button === null)
        return false;
    button.click();
    return true;
};
var modelOf = function () { return view.state.field(core_1.modelField); };
var setStatuses = function (statuses) {
    view.dispatch({ effects: core_1.setModel.of(__assign(__assign({}, modelOf()), { statuses: statuses })) });
};
// ---- saving the draft copy and the file ----------------------------------
var draftTimer;
var isSending = false;
// True when the next text that goes to the server starts a new paragraph.
var isUrgent = false;
var sendText = function () { return __awaiter(void 0, void 0, void 0, function () {
    var urgent, reply, _a;
    return __generator(this, function (_b) {
        switch (_b.label) {
            case 0:
                if (isSending) {
                    isDirty = true;
                    return [2 /*return*/];
                }
                isSending = true;
                isDirty = false;
                urgent = isUrgent;
                isUrgent = false;
                _b.label = 1;
            case 1:
                _b.trys.push([1, 3, 4, 5]);
                return [4 /*yield*/, post('/api/text', {
                        text: view.state.doc.toString(),
                        scaffolds: view.state.field(core_1.scaffoldsField),
                        urgent: urgent,
                    })];
            case 2:
                reply = _b.sent();
                if (Array.isArray(reply.statuses))
                    setStatuses(reply.statuses);
                problem = '';
                return [3 /*break*/, 5];
            case 3:
                _a = _b.sent();
                problem = 'The editor cannot reach the server. Your text stays on this page.';
                isDirty = true;
                return [3 /*break*/, 5];
            case 4:
                isSending = false;
                renderStatus();
                if (isDirty)
                    draftTimer = window.setTimeout(function () { return void sendText(); }, 1000);
                return [7 /*endfinally*/];
            case 5: return [2 /*return*/];
        }
    });
}); };
var queueText = function (urgent) {
    isSaved = false;
    if (urgent)
        isUrgent = true;
    if (draftTimer !== undefined)
        window.clearTimeout(draftTimer);
    draftTimer = window.setTimeout(function () { return void sendText(); }, urgent ? 200 : 500);
};
var saveFile = function () { return __awaiter(void 0, void 0, void 0, function () {
    var result, _a;
    var _b;
    return __generator(this, function (_c) {
        switch (_c.label) {
            case 0:
                setMessage('Saving to the file...');
                _c.label = 1;
            case 1:
                _c.trys.push([1, 3, , 4]);
                return [4 /*yield*/, post('/api/save', { text: view.state.doc.toString() })];
            case 2:
                result = _c.sent();
                if (result.ok === true) {
                    isSaved = true;
                    setMessage('Saved to the file.');
                }
                else {
                    setMessage("The file was not saved. ".concat(String((_b = result.error) !== null && _b !== void 0 ? _b : '')));
                }
                return [3 /*break*/, 4];
            case 3:
                _a = _c.sent();
                setMessage('The file was not saved. The server did not answer.');
                return [3 /*break*/, 4];
            case 4: return [2 /*return*/];
        }
    });
}); };
// ---- the coach column ----------------------------------------------------
var renderStatus = function () {
    var node = byId('status');
    node.textContent = problem !== '' ? problem : message !== '' ? message : isBusy ? 'The coach is reading.' : '';
    byId('save').textContent = isSaved ? 'Saved' : 'Save to file';
};
var renderCoverage = function () {
    var _a, _b, _c;
    var box = byId('coverage');
    box.replaceChildren();
    var model = modelOf();
    box.append(el('h2', 'cap', 'Coverage'));
    var list = el('ul', 'topics');
    var _loop_1 = function (topic) {
        var status_1 = model.statuses.find(function (one) { return one.id === topic.id; });
        if (status_1 === undefined)
            return "continue";
        var row = el('li', "topic state-".concat(status_1.skipped ? 'skipped' : status_1.state));
        var head = el('div', 'topic-head');
        head.append(el('span', 'topic-title', topic.title), el('span', 'topic-state', (0, coverage_1.label)(status_1)));
        row.append(head);
        row.append(el('div', 'meta', "".concat(topic.level === 'required' ? 'Required' : 'Suggested', " \u00B7 ").concat(topic.source)));
        var found = (_a = model.rework) === null || _a === void 0 ? void 0 : _a.topics.find(function (one) { return one.id === topic.id; });
        if (found !== undefined && found.state !== 'missing' && !status_1.skipped) {
            var where = found.heading === '' ? 'the text before the first heading' : "\"".concat(found.heading, "\"");
            row.append(el('div', 'meta', "".concat(found.state === 'covered' ? 'Covered' : 'Partly covered', " by ").concat(where, ", lines ").concat(found.from, " to ").concat(found.to)));
        }
        if ((status_1.state === 'check' || status_1.state === 'partly') && status_1.detail !== '' && !status_1.skipped) {
            var detail = el('div', 'detail');
            detail.append(el('b', '', status_1.state === 'check' ? 'Check: ' : 'Missing: '), document.createTextNode(status_1.detail));
            row.append(detail);
        }
        row.append(button(status_1.skipped ? 'Needed' : 'Not needed', function () {
            void post('/api/topic', { id: topic.id, skipped: !status_1.skipped }).then(function (reply) {
                setStatuses(reply.statuses);
            });
        }, 'btn small'));
        list.append(row);
    };
    for (var _i = 0, _d = model.brief.topics; _i < _d.length; _i++) {
        var topic = _d[_i];
        _loop_1(topic);
    }
    box.append(list);
    var loose = ((_c = (_b = model.rework) === null || _b === void 0 ? void 0 : _b.sections) !== null && _c !== void 0 ? _c : []).filter(function (one) { return one.level > 1 && one.topics.length === 0; });
    if (loose.length > 0) {
        box.append(el('p', 'meta', "No topic matches these sections: ".concat(loose.map(function (one) { return one.heading; }).join(', '))));
    }
    var gaps = (0, coverage_1.missingSections)(model.brief, view.state.doc.toString());
    if (model.brief.template !== undefined) {
        box.append(el('p', 'meta', gaps.length === 0
            ? "Every section of the template ".concat(model.brief.template.source, " is in the draft.")
            : "Missing from the draft, by the template ".concat(model.brief.template.source, ": ").concat(gaps.join(', '))));
    }
    var left = (0, coverage_1.remaining)(model.statuses, model.brief);
    box.append(el('p', (0, coverage_1.isComplete)(model.statuses, model.brief) ? 'done' : 'meta', model.brief.topics.length === 0
        ? ''
        : (0, coverage_1.isComplete)(model.statuses, model.brief)
            ? 'Every required topic is covered or skipped. The draft is complete.'
            : "".concat(left.length, " required ").concat(left.length === 1 ? 'topic is' : 'topics are', " still open.")));
};
var renderNotes = function () {
    var box = byId('notes');
    box.replaceChildren();
    var notes = view.state.field(core_1.notesField);
    if (notes.length === 0)
        return;
    box.append(el('h2', 'cap', 'Notes'));
    var _loop_2 = function (note) {
        var card = el('div', 'note');
        card.append(el('p', undefined, note.text));
        card.append(el('p', 'meta', "About: ".concat(note.quote)));
        if (note.rephrase !== undefined) {
            card.append(el('p', 'meta', 'A rephrase of this sentence shows under it.'));
            var spec_1 = (0, core_1.rephraseSpec)(note);
            if (spec_1 !== undefined)
                card.append(button('Use rephrase', function () { return view.dispatch(spec_1); }, 'btn small'));
            card.append(button('Show', function () {
                view.dispatch({ effects: core_1.selectGhost.of((0, core_1.rephraseId)(note.id)), selection: { anchor: note.to }, scrollIntoView: true });
                view.focus();
            }, 'btn small'));
        }
        card.append(button('Dismiss', function () { return view.dispatch({ effects: core_1.dismissNoteEffect.of(note.id) }); }, 'btn small'));
        box.append(card);
    };
    for (var _i = 0, notes_2 = notes; _i < notes_2.length; _i++) {
        var note = notes_2[_i];
        _loop_2(note);
    }
};
var renderLinks = function () {
    var box = byId('links');
    box.replaceChildren();
    var links = view.state.field(core_1.linksField);
    if (links.length === 0)
        return;
    box.append(el('h2', 'cap', 'Links'));
    var _loop_3 = function (link) {
        var card = el('div', 'note');
        card.append(el('p', undefined, "Link \"".concat(view.state.sliceDoc(link.from, link.to), "\" to ").concat(link.url)));
        card.append(button('Add link', function () { return view.dispatch((0, core_1.linkSpec)(link)); }, 'btn small'));
        card.append(button('Dismiss', function () { return view.dispatch({ effects: core_1.dismissLinkEffect.of(link.id) }); }, 'btn small'));
        box.append(card);
    };
    for (var _i = 0, links_1 = links; _i < links_1.length; _i++) {
        var link = links_1[_i];
        _loop_3(link);
    }
};
var renderAll = function () {
    renderCoverage();
    renderNotes();
    renderLinks();
    renderStatus();
};
// ---- reviews: notes and links --------------------------------------------
var REVIEW_PAUSE_MS = 1500;
var REVIEW_RETRY_MS = 10000;
var REVIEW_TRIES = 3;
var reviewTimer;
var waiting;
var cancelReview = function () {
    if (reviewTimer !== undefined)
        window.clearTimeout(reviewTimer);
    reviewTimer = undefined;
    if (waiting !== undefined)
        tracker.forget(waiting);
    waiting = undefined;
};
// True when the caret is inside `paragraph` in the draft.
var isCaretIn = function (paragraph) {
    var text = view.state.doc.toString();
    var start = text.indexOf(paragraph);
    var head = view.state.selection.main.head;
    return start >= 0 && head >= start && head <= start + paragraph.length;
};
// Asks the coach to read `paragraph` after the person paused. The caret
// going back into the paragraph cancels the read.
var scheduleReview = function (paragraph, tries, delay) {
    if (tries === void 0) { tries = 0; }
    if (delay === void 0) { delay = REVIEW_PAUSE_MS; }
    if (reviewTimer !== undefined)
        window.clearTimeout(reviewTimer);
    waiting = paragraph;
    reviewTimer = window.setTimeout(function () {
        reviewTimer = undefined;
        waiting = undefined;
        if (!view.state.doc.toString().includes(paragraph) || isCaretIn(paragraph)) {
            tracker.forget(paragraph);
            return;
        }
        requestReview(paragraph, tries);
    }, delay);
};
var requestReview = function (paragraph, tries) {
    var visible = view.state.field(core_1.notesField).length;
    void post('/api/review', { paragraph: paragraph, before: '', visible: Math.min(visible, notes_1.MAX_VISIBLE) })
        .then(function (reply) {
        if (reply.isAccepted === true)
            return;
        // The gate refused. Ask again a little later.
        if (tries + 1 < REVIEW_TRIES)
            scheduleReview(paragraph, tries + 1, REVIEW_RETRY_MS);
        else
            tracker.forget(paragraph);
    })
        .catch(function () { return tracker.forget(paragraph); });
};
var tryReply = function () {
    if (pendingReview === undefined)
        return;
    var done = (0, review_1.applyReview)(view, pendingReview.reply, "n".concat(Date.now().toString(36)));
    if (done)
        pendingReview = undefined;
};
// ---- start ---------------------------------------------------------------
var refuse = function (reason) { return setMessage(reason); };
var start = function () { return __awaiter(void 0, void 0, void 0, function () {
    var reply, state, dark, themeOf;
    var _a;
    return __generator(this, function (_b) {
        switch (_b.label) {
            case 0: return [4 /*yield*/, fetch(api('/api/doc'))];
            case 1:
                reply = _b.sent();
                if (!reply.ok) {
                    byId('status').textContent = 'This document is not open. Ask Claude to open it again.';
                    return [2 /*return*/];
                }
                return [4 /*yield*/, reply.json()];
            case 2:
                state = (_b.sent());
                byId('path').textContent = state.path;
                isSaved = state.isSaved;
                view = new view_1.EditorView({
                    parent: byId('editor'),
                    state: state_1.EditorState.create({
                        doc: state.text,
                        extensions: [
                            core_1.modelField,
                            core_1.scaffoldsField,
                            core_1.ghostSelected,
                            core_1.ghostDecorations,
                            core_1.leadInDecorations,
                            core_1.notesField,
                            core_1.linksField,
                            core_1.askDecorations,
                            core_1.sectionMarks,
                            (0, core_1.editRules)(refuse),
                            (0, commands_1.history)(),
                            (0, view_1.drawSelection)(),
                            (0, languages_1.markdownLanguage)(),
                            (0, language_1.syntaxHighlighting)(languages_1.codeColors),
                            preview_1.preview,
                            spelling_1.spelling,
                            grammar_1.grammar,
                            view_1.EditorView.lineWrapping,
                            view_1.EditorView.contentAttributes.of({ spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' }),
                            view_1.keymap.of(__spreadArray(__spreadArray([
                                { key: 'Tab', run: function (target) { return acceptTooltip() || (0, core_1.accept)(target); } },
                                {
                                    key: 'Escape',
                                    run: function (target) {
                                        return target.state.field(core_1.ghostSelected) === undefined ? false : (target.dispatch({ effects: core_1.selectGhost.of(undefined) }), true);
                                    },
                                },
                                { key: 'Mod-s', preventDefault: true, run: function () { return (void saveFile(), true); } }
                            ], commands_1.defaultKeymap, true), commands_1.historyKeymap, true)),
                            view_1.EditorView.domEventHandlers({
                                mousedown: function (event, target) {
                                    var hit = event.target.closest('.ghost');
                                    var id = hit === null || hit === void 0 ? void 0 : hit.dataset.ghost;
                                    if (id === undefined)
                                        return false;
                                    event.preventDefault();
                                    target.focus();
                                    if (target.state.field(core_1.ghostSelected) === id)
                                        (0, core_1.acceptGhost)(target, id);
                                    else
                                        target.dispatch({ effects: core_1.selectGhost.of(id) });
                                    return true;
                                },
                            }),
                            view_1.EditorView.updateListener.of(function (update) {
                                if (update.docChanged) {
                                    message = '';
                                    var at_1 = 0;
                                    var isBreakOnly_1 = true;
                                    update.changes.iterChanges(function (fromA, toA, fromB, toB, inserted) {
                                        at_1 = fromB;
                                        if (toA > fromA || toB === fromB || inserted.toString().trim() !== '')
                                            isBreakOnly_1 = false;
                                    });
                                    // A line break leaves the paragraph that the person was in as the one to read.
                                    if (!isBreakOnly_1)
                                        tracker.edited(at_1);
                                    queueText((0, core_1.isNewParagraph)(update.state));
                                }
                                if (update.docChanged || update.selectionSet) {
                                    var text = update.state.doc.toString();
                                    var found = tracker.leave(text, update.state.selection.main.head);
                                    if (found !== undefined)
                                        scheduleReview(found.paragraph.slice(0, 4000));
                                    if (waiting !== undefined && isCaretIn(waiting))
                                        cancelReview();
                                    tryReply();
                                }
                                var before = update.startState;
                                var changed = update.docChanged ||
                                    before.field(core_1.modelField) !== update.state.field(core_1.modelField) ||
                                    before.field(core_1.notesField) !== update.state.field(core_1.notesField) ||
                                    before.field(core_1.linksField) !== update.state.field(core_1.linksField) ||
                                    before.field(core_1.ghostSelected) !== update.state.field(core_1.ghostSelected);
                                if (changed)
                                    renderAll();
                            }),
                        ],
                    }),
                });
                dark = window.matchMedia('(prefers-color-scheme: dark)');
                themeOf = function () { return (dark.matches ? 'dark' : 'light'); };
                dark.addEventListener('change', function () { return view.dispatch({ effects: preview_1.setTheme.of(themeOf()) }); });
                view.dispatch({
                    effects: [preview_1.setTheme.of(themeOf()), core_1.setScaffolds.of((_a = state.scaffolds) !== null && _a !== void 0 ? _a : []), core_1.setModel.of(modelFrom(state))],
                });
                byId('save').addEventListener('click', function () { return void saveFile(); });
                renderAll();
                connect();
                return [2 /*return*/];
        }
    });
}); };
var connect = function () {
    var source = new EventSource(api('/api/events'));
    source.addEventListener('statuses', function (event) {
        setStatuses(JSON.parse(event.data).statuses);
    });
    source.addEventListener('rework', function (event) {
        var data = JSON.parse(event.data);
        view.dispatch({ effects: core_1.setModel.of(__assign(__assign({}, modelOf()), { rework: data.rework, statuses: data.statuses })) });
    });
    source.addEventListener('state', function (event) {
        var next = JSON.parse(event.data);
        view.dispatch({ effects: core_1.setModel.of(modelFrom(next)) });
    });
    source.addEventListener('busy', function () {
        isBusy = true;
        renderStatus();
    });
    source.addEventListener('idle', function () {
        isBusy = false;
        renderStatus();
    });
    source.addEventListener('problem', function (event) {
        var data = JSON.parse(event.data);
        problem = data.error;
        renderStatus();
        window.setTimeout(function () {
            problem = '';
            renderStatus();
        }, 8000);
    });
    source.addEventListener('review', function (event) {
        pendingReview = { reply: JSON.parse(event.data) };
        tryReply();
    });
};
start().catch(function () {
    byId('status').textContent = 'The editor could not start.';
});
