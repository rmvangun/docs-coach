"use strict";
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
var testing_1 = require("claude-code/testing");
var brief_1 = require("../lib/brief");
var coach_1 = require("../lib/coach");
var coverage_1 = require("../lib/coverage");
var draft_1 = require("../lib/draft");
var links_1 = require("../lib/links");
var leadin_1 = require("../lib/leadin");
var notes_1 = require("../lib/notes");
var paths_1 = require("../lib/paths");
var questions_1 = require("../lib/questions");
var rules_1 = require("../lib/rules");
var scaffold_1 = require("../lib/scaffold");
var template_1 = require("../lib/template");
var text_1 = require("../lib/text");
var BRIEF = {
    topics: [
        {
            title: 'Install',
            source: 'README.md',
            level: 'required',
            facts: ['The plugin installs with one command.'],
            heading: '## Install',
            code: { lang: 'sh', text: 'npm install' },
        },
        { title: 'Keys', source: 'src/keys.ts', level: 'suggested' },
        { title: 'Limits', source: 'src/limits.ts', level: 'required' },
    ],
};
var parsed = function () {
    var result = (0, brief_1.parseBrief)(BRIEF);
    if (!result.isValid)
        throw new Error(result.reason);
    return result.brief;
};
(0, testing_1.describe)('brief', function () {
    (0, testing_1.test)('gives each topic an id from its title', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)(parsed().topics.map(function (one) { return one.id; })).toEqual(['install', 'keys', 'limits']);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('refuses a brief with no topics', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, brief_1.parseBrief)({ topics: [] }).isValid).toBe(false);
            (0, testing_1.expect)((0, brief_1.parseBrief)(null).isValid).toBe(false);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('refuses a heading that is not one line of level 1 to 4', function () { return __awaiter(void 0, void 0, void 0, function () {
        var one;
        return __generator(this, function (_a) {
            one = function (heading) { return (0, brief_1.parseBrief)({ topics: [__assign(__assign({}, BRIEF.topics[1]), { heading: heading })] }).isValid; };
            (0, testing_1.expect)(one('## Keys')).toBe(true);
            (0, testing_1.expect)(one('##### Keys')).toBe(false);
            (0, testing_1.expect)(one('## Keys\n\nMore text')).toBe(false);
            (0, testing_1.expect)(one('Keys')).toBe(false);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('refuses a code block with a fence in it, or too many lines', function () { return __awaiter(void 0, void 0, void 0, function () {
        var one;
        return __generator(this, function (_a) {
            one = function (text) { return (0, brief_1.parseBrief)({ topics: [__assign(__assign({}, BRIEF.topics[1]), { code: { lang: '', text: text } })] }).isValid; };
            (0, testing_1.expect)(one('a\n```\nb')).toBe(false);
            (0, testing_1.expect)(one('x\n'.repeat(60))).toBe(false);
            (0, testing_1.expect)(one('ok')).toBe(true);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('refuses a repeated id', function () { return __awaiter(void 0, void 0, void 0, function () {
        var topic;
        return __generator(this, function (_a) {
            topic = BRIEF.topics[1];
            (0, testing_1.expect)((0, brief_1.parseBrief)({ topics: [topic, topic] }).isValid).toBe(false);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('checks that code is a verbatim part of its source', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, brief_1.isQuoted)('npm install', 'Run:\nnpm install\nthen go')).toBe(true);
            (0, testing_1.expect)((0, brief_1.isQuoted)('npm  install', 'Run:\nnpm install\nthen go')).toBe(false);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('offers the parts that the draft lacks, with blank lines around them', function () { return __awaiter(void 0, void 0, void 0, function () {
        var topic;
        return __generator(this, function (_a) {
            topic = parsed().topics[0];
            (0, testing_1.expect)((0, brief_1.missingParts)(topic, '')).toEqual({ heading: '## Install', code: (0, brief_1.codeBlock)(topic.code) });
            (0, testing_1.expect)((0, brief_1.missingParts)(topic, '## Install\n\ntext')).toEqual({ code: (0, brief_1.codeBlock)(topic.code) });
            (0, testing_1.expect)((0, brief_1.insertionFor)('', { heading: '## A' })).toBe('## A\n');
            (0, testing_1.expect)((0, brief_1.insertionFor)('Text', { heading: '## A' })).toBe('\n\n## A\n');
            (0, testing_1.expect)((0, brief_1.insertionFor)('Text\n', { heading: '## A' })).toBe('\n## A\n');
            (0, testing_1.expect)((0, brief_1.insertionFor)('Text\n\n', { heading: '## A' })).toBe('## A\n');
            return [2 /*return*/];
        });
    }); });
});
(0, testing_1.describe)('coverage', function () {
    var brief = parsed();
    var doc = 'The plugin installs with one command, which is npm install.\n\nIt has no keys.';
    (0, testing_1.test)('a claim with evidence in the draft is kept', function () { return __awaiter(void 0, void 0, void 0, function () {
        var replies, next;
        var _a;
        return __generator(this, function (_b) {
            replies = (0, coverage_1.parseCoverReply)(JSON.stringify({ topics: [{ id: 'install', state: 'covered', evidence: 'installs with one command', detail: '' }] }));
            next = (0, coverage_1.applyCoverage)((0, coverage_1.initStatuses)(brief), replies, doc);
            (0, testing_1.expect)((_a = next[0]) === null || _a === void 0 ? void 0 : _a.state).toBe('covered');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a claim without evidence in the draft is open', function () { return __awaiter(void 0, void 0, void 0, function () {
        var replies;
        var _a;
        return __generator(this, function (_b) {
            replies = (0, coverage_1.parseCoverReply)(JSON.stringify({ topics: [{ id: 'install', state: 'covered', evidence: 'something the person never wrote', detail: '' }] }));
            (0, testing_1.expect)((_a = (0, coverage_1.applyCoverage)((0, coverage_1.initStatuses)(brief), replies, doc)[0]) === null || _a === void 0 ? void 0 : _a.state).toBe('open');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('evidence in a heading does not count, and a typed block does', function () { return __awaiter(void 0, void 0, void 0, function () {
        var text, one;
        return __generator(this, function (_a) {
            text = '## Install\n\n```sh\nnpm install\n```\n';
            one = function (evidence) { var _a; return (_a = (0, coverage_1.applyCoverage)((0, coverage_1.initStatuses)(brief), [{ id: 'install', state: 'covered', evidence: evidence, detail: '' }], text)[0]) === null || _a === void 0 ? void 0 : _a.state; };
            (0, testing_1.expect)(one('## Install')).toBe('open');
            (0, testing_1.expect)(one('npm install')).toBe('covered');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('check needs evidence and a detail', function () { return __awaiter(void 0, void 0, void 0, function () {
        var reply;
        var _a;
        return __generator(this, function (_b) {
            reply = function (detail) { return [{ id: 'install', state: 'check', evidence: 'installs with one command', detail: detail }]; };
            (0, testing_1.expect)((0, coverage_1.applyCoverage)((0, coverage_1.initStatuses)(brief), reply('The plugin has two commands.'), doc)[0]).toMatchObject({
                state: 'check',
                detail: 'The plugin has two commands.',
            });
            (0, testing_1.expect)((_a = (0, coverage_1.applyCoverage)((0, coverage_1.initStatuses)(brief), reply(''), doc)[0]) === null || _a === void 0 ? void 0 : _a.state).toBe('partly');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('partly keeps the detail that says what is missing', function () { return __awaiter(void 0, void 0, void 0, function () {
        var reply;
        var _a;
        return __generator(this, function (_b) {
            reply = function (state, detail) { return [
                { id: 'install', state: state, evidence: 'installs with one command', detail: detail },
            ]; };
            (0, testing_1.expect)((0, coverage_1.applyCoverage)((0, coverage_1.initStatuses)(brief), reply('partly', 'The README installs with npm ci.'), doc)[0]).toMatchObject({
                state: 'partly',
                detail: 'The README installs with npm ci.',
            });
            (0, testing_1.expect)((_a = (0, coverage_1.applyCoverage)((0, coverage_1.initStatuses)(brief), reply('covered', 'ignored'), doc)[0]) === null || _a === void 0 ? void 0 : _a.detail).toBe('');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a topic that the reply leaves out keeps its state', function () { return __awaiter(void 0, void 0, void 0, function () {
        var before;
        return __generator(this, function (_a) {
            before = (0, coverage_1.initStatuses)(brief).map(function (one) { return (__assign(__assign({}, one), { state: 'partly' })); });
            (0, testing_1.expect)((0, coverage_1.applyCoverage)(before, [], doc).map(function (one) { return one.state; })).toEqual(['partly', 'partly', 'partly']);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a reply that is not JSON gives no change', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, coverage_1.parseCoverReply)('sorry')).toEqual([]);
            (0, testing_1.expect)((0, coverage_1.parseCoverReply)('{"topics": 3}')).toEqual([]);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('an inserted heading shows as Heading added, not Covered', function () { return __awaiter(void 0, void 0, void 0, function () {
        var marked;
        var _a, _b;
        return __generator(this, function (_c) {
            marked = (0, coverage_1.markHeadings)((0, coverage_1.initStatuses)(brief), brief, '## Install\n');
            (0, testing_1.expect)((_a = marked[0]) === null || _a === void 0 ? void 0 : _a.headingAdded).toBe(true);
            (0, testing_1.expect)((0, coverage_1.label)(marked[0])).toBe('Heading added');
            (0, testing_1.expect)((_b = marked[0]) === null || _b === void 0 ? void 0 : _b.state).toBe('open');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('the draft is complete when each required topic is covered or skipped', function () { return __awaiter(void 0, void 0, void 0, function () {
        var statuses;
        return __generator(this, function (_a) {
            statuses = (0, coverage_1.initStatuses)(brief);
            (0, testing_1.expect)((0, coverage_1.isComplete)(statuses, brief)).toBe(false);
            statuses = statuses.map(function (one) { return (one.id === 'install' ? __assign(__assign({}, one), { state: 'covered' }) : one); });
            (0, testing_1.expect)((0, coverage_1.isComplete)(statuses, brief)).toBe(false);
            statuses = (0, coverage_1.setSkipped)(statuses, 'limits', true);
            (0, testing_1.expect)((0, coverage_1.isComplete)(statuses, brief)).toBe(true);
            (0, testing_1.expect)((0, coverage_1.label)(statuses[2])).toBe('Skipped');
            statuses = (0, coverage_1.setSkipped)(statuses, 'limits', false);
            (0, testing_1.expect)((0, coverage_1.isComplete)(statuses, brief)).toBe(false);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a suggested topic does not block completion', function () { return __awaiter(void 0, void 0, void 0, function () {
        var statuses;
        return __generator(this, function (_a) {
            statuses = (0, coverage_1.initStatuses)(brief).map(function (one) { return (one.id === 'keys' ? one : __assign(__assign({}, one), { state: 'covered' })); });
            (0, testing_1.expect)((0, coverage_1.isComplete)(statuses, brief)).toBe(true);
            return [2 /*return*/];
        });
    }); });
});
(0, testing_1.describe)('draft', function () {
    var brief = parsed();
    var before = 'The plugin installs with one command, which is npm install.';
    var kept = function () {
        var draft = (0, draft_1.startDraft)('/work/README.md', brief, before, undefined);
        draft.text = "".concat(before, "\n\nIt has no keys.");
        draft.statuses = draft.statuses.map(function (one) { return (__assign(__assign({}, one), { state: 'covered', detail: 'Found.' })); });
        draft.statuses = (0, coverage_1.setSkipped)(draft.statuses, 'limits', true);
        return draft;
    };
    (0, testing_1.test)('keeps the draft when the file did not change', function () { return __awaiter(void 0, void 0, void 0, function () {
        var draft;
        var _a;
        return __generator(this, function (_b) {
            draft = (0, draft_1.startDraft)('/work/README.md', brief, before, kept());
            (0, testing_1.expect)(draft.text).toBe("".concat(before, "\n\nIt has no keys."));
            (0, testing_1.expect)(draft.statuses.map(function (one) { return one.state; })).toEqual(['covered', 'covered', 'covered']);
            (0, testing_1.expect)((_a = draft.statuses[2]) === null || _a === void 0 ? void 0 : _a.skipped).toBe(true);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('starts again from the file when the file changed outside the editor', function () { return __awaiter(void 0, void 0, void 0, function () {
        var draft;
        return __generator(this, function (_a) {
            draft = (0, draft_1.startDraft)('/work/README.md', brief, '', kept());
            (0, testing_1.expect)(draft.text).toBe('');
            (0, testing_1.expect)(draft.statuses.map(function (one) { return [one.state, one.detail, one.skipped]; })).toEqual([
                ['open', '', false],
                ['open', '', false],
                ['open', '', false],
            ]);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('starts again from the file when the file is gone', function () { return __awaiter(void 0, void 0, void 0, function () {
        var draft;
        return __generator(this, function (_a) {
            draft = (0, draft_1.startDraft)('/work/README.md', brief, null, kept());
            (0, testing_1.expect)(draft.text).toBe('');
            (0, testing_1.expect)(draft.statuses.every(function (one) { return one.state === 'open'; })).toBe(true);
            return [2 /*return*/];
        });
    }); });
});
(0, testing_1.describe)('questions', function () {
    var brief = parsed();
    (0, testing_1.test)('asks the required topics first, one at a time', function () { return __awaiter(void 0, void 0, void 0, function () {
        var statuses, covered;
        var _a, _b;
        return __generator(this, function (_c) {
            statuses = (0, coverage_1.initStatuses)(brief);
            (0, testing_1.expect)((_a = (0, questions_1.nextQuestion)(brief, statuses, [])) === null || _a === void 0 ? void 0 : _a.topicId).toBe('install');
            covered = statuses.map(function (one) { return (one.id === 'install' ? __assign(__assign({}, one), { state: 'covered' }) : one); });
            (0, testing_1.expect)((_b = (0, questions_1.nextQuestion)(brief, covered, [])) === null || _b === void 0 ? void 0 : _b.topicId).toBe('limits');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('keeps a question until it is answered or skipped, whatever the draft does', function () { return __awaiter(void 0, void 0, void 0, function () {
        var statuses;
        var _a, _b, _c;
        return __generator(this, function (_d) {
            statuses = (0, coverage_1.initStatuses)(brief);
            (0, testing_1.expect)((_a = (0, questions_1.nextQuestion)(brief, statuses, [])) === null || _a === void 0 ? void 0 : _a.topicId).toBe('install');
            // The person types and deletes a sentence: the coverage stays open.
            (0, testing_1.expect)((_b = (0, questions_1.nextQuestion)(brief, statuses, [])) === null || _b === void 0 ? void 0 : _b.topicId).toBe('install');
            (0, testing_1.expect)((_c = (0, questions_1.nextQuestion)(brief, statuses, ['install'])) === null || _c === void 0 ? void 0 : _c.topicId).toBe('limits');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a question comes back when the answer is deleted', function () { return __awaiter(void 0, void 0, void 0, function () {
        var covered, reopened;
        var _a, _b;
        return __generator(this, function (_c) {
            covered = (0, coverage_1.initStatuses)(brief).map(function (one) { return (one.id === 'install' ? __assign(__assign({}, one), { state: 'covered' }) : one); });
            (0, testing_1.expect)((_a = (0, questions_1.nextQuestion)(brief, covered, [])) === null || _a === void 0 ? void 0 : _a.topicId).toBe('limits');
            reopened = covered.map(function (one) { return (one.id === 'install' ? __assign(__assign({}, one), { state: 'open' }) : one); });
            (0, testing_1.expect)((_b = (0, questions_1.nextQuestion)(brief, reopened, [])) === null || _b === void 0 ? void 0 : _b.topicId).toBe('install');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a skipped topic has no question and gives none when all are done', function () { return __awaiter(void 0, void 0, void 0, function () {
        var statuses, _i, _a, id;
        return __generator(this, function (_b) {
            statuses = (0, coverage_1.initStatuses)(brief);
            for (_i = 0, _a = ['install', 'keys', 'limits']; _i < _a.length; _i++) {
                id = _a[_i];
                statuses = (0, coverage_1.setSkipped)(statuses, id, true);
            }
            (0, testing_1.expect)((0, questions_1.nextQuestion)(brief, statuses, [])).toBeUndefined();
            return [2 /*return*/];
        });
    }); });
});
(0, testing_1.describe)('notes', function () {
    var doc = 'The editor checks each file before it saves. It is fast.\n\nSecond paragraph here.';
    (0, testing_1.test)('a note is at most 160 characters', function () { return __awaiter(void 0, void 0, void 0, function () {
        var quote;
        return __generator(this, function (_a) {
            quote = 'checks each file';
            (0, testing_1.expect)((0, notes_1.noteProblem)({ text: 'x'.repeat(160), quote: quote }, doc)).toBeUndefined();
            (0, testing_1.expect)((0, notes_1.noteProblem)({ text: 'x'.repeat(161), quote: quote }, doc)).toBeDefined();
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a quote is at most six words and is in the paragraph', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, notes_1.noteProblem)({ text: 'Which file?', quote: 'The editor checks each file before' }, doc)).toBeUndefined();
            (0, testing_1.expect)((0, notes_1.noteProblem)({ text: 'Which file?', quote: 'The editor checks each file before it' }, doc)).toBeDefined();
            (0, testing_1.expect)((0, notes_1.noteProblem)({ text: 'Which file?', quote: 'saves everything' }, doc)).toBeDefined();
            (0, testing_1.expect)((0, notes_1.noteProblem)({ text: 'Which file?', quote: '' }, doc)).toBeDefined();
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a note that copies more than six words in a row is refused', function () { return __awaiter(void 0, void 0, void 0, function () {
        var text;
        return __generator(this, function (_a) {
            text = 'Does "the editor checks each file before it" mean all of them?';
            (0, testing_1.expect)((0, text_1.longestSharedRun)(text, doc)).toBeGreaterThan(6);
            (0, testing_1.expect)((0, notes_1.noteProblem)({ text: text, quote: 'checks each file' }, doc)).toBeDefined();
            (0, testing_1.expect)((0, notes_1.noteProblem)({ text: 'Does "checks each file" mean all of them?', quote: 'checks each file' }, doc)).toBeUndefined();
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a note covers the sentence of its quote', function () { return __awaiter(void 0, void 0, void 0, function () {
        var note;
        return __generator(this, function (_a) {
            note = (0, notes_1.makeNote)('a', { text: 'Which file?', quote: 'each file' }, doc, 0);
            if (typeof note === 'string')
                throw new Error(note);
            (0, testing_1.expect)(doc.slice(note.from, note.to)).toBe('The editor checks each file before it saves.');
            (0, testing_1.expect)(doc.slice(note.qFrom, note.qTo)).toBe('each file');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a change inside the sentence drops the note, a change before it moves it', function () { return __awaiter(void 0, void 0, void 0, function () {
        var note, second, moved, after;
        var _a, _b;
        return __generator(this, function (_c) {
            note = (0, notes_1.makeNote)('a', { text: 'Which file?', quote: 'each file' }, doc, 0);
            if (typeof note === 'string')
                throw new Error(note);
            (0, testing_1.expect)((0, notes_1.stepNotes)([note], [{ from: 20, to: 20, length: 1 }])).toEqual([]);
            (0, testing_1.expect)((0, notes_1.stepNotes)([note], [{ from: 3, to: 5, length: 0 }])).toEqual([]);
            (0, testing_1.expect)((0, notes_1.stepNotes)([note], [{ from: note.to, to: note.to, length: 1 }])).toEqual([]);
            second = (0, notes_1.makeNote)('b', { text: 'What is fast?', quote: 'It is fast' }, doc, 0);
            if (typeof second === 'string')
                throw new Error(second);
            moved = (0, notes_1.stepNotes)([second], [{ from: 0, to: 0, length: 4 }]);
            (0, testing_1.expect)((_a = moved[0]) === null || _a === void 0 ? void 0 : _a.from).toBe(second.from + 4);
            after = (0, notes_1.stepNotes)([note], [{ from: 70, to: 70, length: 4 }]);
            (0, testing_1.expect)((_b = after[0]) === null || _b === void 0 ? void 0 : _b.from).toBe(note.from);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('the board shows at most two notes and drops the oldest', function () { return __awaiter(void 0, void 0, void 0, function () {
        var make, _a, a, b, c, board;
        return __generator(this, function (_b) {
            make = function (id) { return (0, notes_1.makeNote)(id, { text: "Q ".concat(id), quote: 'each file' }, doc, 0); };
            _a = ['a', 'b', 'c'].map(make), a = _a[0], b = _a[1], c = _a[2];
            board = (0, notes_1.addNote)([], a);
            board = (0, notes_1.addNote)(board, b);
            board = (0, notes_1.addNote)(board, c);
            (0, testing_1.expect)(board.map(function (one) { return one.id; })).toEqual(['b', 'c']);
            (0, testing_1.expect)((0, notes_1.addNote)(board, c)).toHaveLength(2);
            (0, testing_1.expect)((0, notes_1.dismissNote)(board, 'b').map(function (one) { return one.id; })).toEqual(['c']);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('the gate gives one request at a time, with a gap and a cap', function () { return __awaiter(void 0, void 0, void 0, function () {
        var gate;
        return __generator(this, function (_a) {
            gate = new notes_1.NoteGate({ minGapMs: 1000, windowMs: 10000, maxPerWindow: 2 });
            (0, testing_1.expect)(gate.canAsk(0)).toBe(true);
            gate.start(0);
            (0, testing_1.expect)(gate.canAsk(5000)).toBe(false);
            gate.finish();
            (0, testing_1.expect)(gate.canAsk(500)).toBe(false);
            (0, testing_1.expect)(gate.canAsk(1500)).toBe(true);
            gate.start(1500);
            gate.finish();
            (0, testing_1.expect)(gate.canAsk(3000)).toBe(false);
            (0, testing_1.expect)(gate.canAsk(11000)).toBe(true);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('reads a review reply, and a bad reply gives nothing', function () { return __awaiter(void 0, void 0, void 0, function () {
        var good;
        var _a, _b;
        return __generator(this, function (_c) {
            good = (0, coach_1.parseReview)('{"notes": [{"kind": "long", "text": "This sentence has two ideas.", "quote": "each file"}], "links": [{"text": "Node.js", "url": "https://nodejs.org"}]}');
            (0, testing_1.expect)(good.notes).toHaveLength(1);
            (0, testing_1.expect)((_a = good.notes[0]) === null || _a === void 0 ? void 0 : _a.quote).toBe('each file');
            (0, testing_1.expect)((_b = good.notes[0]) === null || _b === void 0 ? void 0 : _b.kind).toBe('long');
            (0, testing_1.expect)(good.links).toEqual([{ text: 'Node.js', url: 'https://nodejs.org' }]);
            (0, testing_1.expect)((0, coach_1.parseReview)('no')).toEqual({ notes: [], links: [] });
            (0, testing_1.expect)((0, coach_1.parseReview)('{"notes": [], "links": [{"text": "a", "url": "javascript:x"}]}')).toEqual({ notes: [], links: [] });
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a review reply holds at most two notes', function () { return __awaiter(void 0, void 0, void 0, function () {
        var note;
        return __generator(this, function (_a) {
            note = function (text) { return "{\"kind\": \"word\", \"text\": \"".concat(text, "\", \"quote\": \"each file\"}"); };
            (0, testing_1.expect)((0, coach_1.parseReview)("{\"notes\": [".concat(note('a'), ", ").concat(note('b'), ", ").concat(note('c'), "], \"links\": []}")).notes).toHaveLength(2);
            return [2 /*return*/];
        });
    }); });
});
(0, testing_1.describe)('rephrase', function () {
    var sentence = 'The editor sends the draft to the server and the server saves it to a file and then the hooks module reads the file and checks it for gaps.';
    var doc = "Intro line.\n\n".concat(sentence, " Next sentence.");
    var short = 'The editor sends the draft to the server, which saves it to a file. The hooks module then reads the file and checks it for gaps.';
    (0, testing_1.test)('a long sentence takes a rephrase', function () { return __awaiter(void 0, void 0, void 0, function () {
        var note;
        return __generator(this, function (_a) {
            note = (0, notes_1.makeNote)('n1', { kind: 'long', text: 'This sentence has two ideas.', quote: 'sends the draft to the server', rephrase: short }, doc, doc.indexOf(sentence));
            (0, testing_1.expect)(typeof note).not.toBe('string');
            if (typeof note === 'string')
                return [2 /*return*/];
            (0, testing_1.expect)(note.rephrase).toBe(short);
            (0, testing_1.expect)(doc.slice(note.from, note.to)).toBe(sentence);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a word-choice note takes no rephrase', function () { return __awaiter(void 0, void 0, void 0, function () {
        var note;
        return __generator(this, function (_a) {
            note = (0, notes_1.makeNote)('n1', { kind: 'word', text: 'This word is vague.', quote: 'sends the draft to the server', rephrase: short }, doc, doc.indexOf(sentence));
            (0, testing_1.expect)(typeof note !== 'string' && note.rephrase === undefined).toBe(true);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a rephrase is refused when it is not safe', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, notes_1.rephraseProblem)(short, sentence)).toBeUndefined();
            (0, testing_1.expect)((0, notes_1.rephraseProblem)('', sentence)).toBeDefined();
            (0, testing_1.expect)((0, notes_1.rephraseProblem)(sentence, sentence)).toBeDefined();
            (0, testing_1.expect)((0, notes_1.rephraseProblem)("".concat(short, "\n\nAnother paragraph."), sentence)).toBeDefined();
            (0, testing_1.expect)((0, notes_1.rephraseProblem)("".concat(short, " See [it](https://example.com)."), sentence)).toBeDefined();
            (0, testing_1.expect)((0, notes_1.rephraseProblem)(short + ' '.repeat(2) + short, sentence)).toBeDefined();
            (0, testing_1.expect)((0, notes_1.rephraseProblem)('Short one.', 'A short sentence.')).toBeDefined();
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('the rules allow the offered rephrase and nothing else', function () { return __awaiter(void 0, void 0, void 0, function () {
        var before, from, to, offered, info;
        return __generator(this, function (_a) {
            before = doc;
            from = doc.indexOf(sentence);
            to = from + sentence.length;
            offered = { kind: 'rephrase', from: from, to: to, text: short };
            info = function (insert, at) {
                if (at === void 0) { at = from; }
                return ({ before: before, event: 'input.rephrase', mark: 'rephrase', edits: [{ from: at, to: at + sentence.length, insert: insert }] });
            };
            (0, testing_1.expect)((0, rules_1.classifyEdit)(info(short), offered).isAllowed).toBe(true);
            (0, testing_1.expect)((0, rules_1.classifyEdit)(info("".concat(short, " Extra words.")), offered).isAllowed).toBe(false);
            (0, testing_1.expect)((0, rules_1.classifyEdit)(info(short, from + 1), offered).isAllowed).toBe(false);
            (0, testing_1.expect)((0, rules_1.classifyEdit)(info(short), undefined).isAllowed).toBe(false);
            (0, testing_1.expect)((0, rules_1.classifyEdit)(info(short), { kind: 'scaffold', text: short }).isAllowed).toBe(false);
            return [2 /*return*/];
        });
    }); });
});
(0, testing_1.describe)('fix of a flagged word', function () {
    var before = 'The writer wrote thsi draft.';
    var from = before.indexOf('thsi');
    var offered = { kind: 'fix', from: from, to: from + 4, text: 'this' };
    var info = function (insert, at) {
        if (at === void 0) { at = from; }
        return ({ before: before, event: 'input.fix', mark: 'fix', edits: [{ from: at, to: at + 4, insert: insert }] });
    };
    (0, testing_1.test)('the rules allow the offered fix and nothing else', function () {
        (0, testing_1.expect)((0, rules_1.classifyEdit)(info('this'), offered).isAllowed).toBe(true);
        (0, testing_1.expect)((0, rules_1.classifyEdit)(info('thus'), offered).isAllowed).toBe(false);
        (0, testing_1.expect)((0, rules_1.classifyEdit)(info('this', from + 1), offered).isAllowed).toBe(false);
        (0, testing_1.expect)((0, rules_1.classifyEdit)(info('this'), undefined).isAllowed).toBe(false);
        (0, testing_1.expect)((0, rules_1.classifyEdit)(info('this'), { kind: 'scaffold', text: 'this' }).isAllowed).toBe(false);
    });
    (0, testing_1.test)('the rules refuse a fix that holds a line break', function () {
        (0, testing_1.expect)((0, rules_1.classifyEdit)(info('a\nb'), __assign(__assign({}, offered), { text: 'a\nb' })).isAllowed).toBe(false);
    });
});
var scaffold = function (text) { return ({ kind: 'scaffold', text: text }); };
(0, testing_1.describe)('edit rules', function () {
    var base = { before: 'Some text', edits: [{ from: 9, to: 9, insert: 'a' }] };
    (0, testing_1.test)('typing, deleting, undo, and redo pass', function () { return __awaiter(void 0, void 0, void 0, function () {
        var _i, _a, event_1;
        return __generator(this, function (_b) {
            for (_i = 0, _a = ['input.type', 'input.type.compose', 'delete.backward', 'delete.cut', 'undo', 'redo', 'move.drop']; _i < _a.length; _i++) {
                event_1 = _a[_i];
                (0, testing_1.expect)((0, rules_1.classifyEdit)(__assign(__assign({}, base), { event: event_1 }), undefined).isAllowed).toBe(true);
            }
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('paste, drop, and completion are refused', function () { return __awaiter(void 0, void 0, void 0, function () {
        var _i, _a, event_2;
        return __generator(this, function (_b) {
            for (_i = 0, _a = ['input.paste', 'input.drop', 'input.complete']; _i < _a.length; _i++) {
                event_2 = _a[_i];
                (0, testing_1.expect)((0, rules_1.classifyEdit)(__assign(__assign({}, base), { event: event_2, edits: [{ from: 9, to: 9, insert: 'Pasted words' }] }), undefined).isAllowed).toBe(false);
            }
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a change with no user event is refused', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, rules_1.classifyEdit)(__assign(__assign({}, base), { event: undefined }), undefined).isAllowed).toBe(false);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('typing cannot bring in a long text', function () { return __awaiter(void 0, void 0, void 0, function () {
        var edits;
        return __generator(this, function (_a) {
            edits = [{ from: 9, to: 9, insert: 'x'.repeat(201) }];
            (0, testing_1.expect)((0, rules_1.classifyEdit)(__assign(__assign({}, base), { event: 'input.type', edits: edits }), undefined).isAllowed).toBe(false);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('Enter adds a line break or a list marker and nothing else', function () { return __awaiter(void 0, void 0, void 0, function () {
        var one;
        return __generator(this, function (_a) {
            one = function (insert) { return (0, rules_1.classifyEdit)(__assign(__assign({}, base), { event: 'input', edits: [{ from: 9, to: 9, insert: insert }] }), undefined).isAllowed; };
            (0, testing_1.expect)(one('\n')).toBe(true);
            (0, testing_1.expect)(one('\n  - ')).toBe(true);
            (0, testing_1.expect)(one('\n1. ')).toBe(true);
            (0, testing_1.expect)(one('\nSome words')).toBe(false);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a change that only moves the selection passes', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, rules_1.classifyEdit)({ before: 'a', event: 'select', edits: [] }, undefined).isAllowed).toBe(true);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('the scaffold must equal the offered block and go at the end', function () { return __awaiter(void 0, void 0, void 0, function () {
        var info, at;
        return __generator(this, function (_a) {
            info = { before: 'Text', event: 'input.scaffold', mark: 'scaffold' };
            at = function (from, insert) { return (__assign(__assign({}, info), { edits: [{ from: from, to: from, insert: insert }] })); };
            (0, testing_1.expect)((0, rules_1.classifyEdit)(at(4, '\n\n## A\n'), scaffold('\n\n## A\n')).isAllowed).toBe(true);
            (0, testing_1.expect)((0, rules_1.classifyEdit)(at(4, '\n\n## B\n'), scaffold('\n\n## A\n')).isAllowed).toBe(false);
            (0, testing_1.expect)((0, rules_1.classifyEdit)(at(2, '\n\n## A\n'), scaffold('\n\n## A\n')).isAllowed).toBe(false);
            (0, testing_1.expect)((0, rules_1.classifyEdit)(at(4, '\n\n## A\n'), undefined).isAllowed).toBe(false);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a link adds the two markers around the person\'s words', function () { return __awaiter(void 0, void 0, void 0, function () {
        var before, edits, offered, extra, words;
        return __generator(this, function (_a) {
            before = 'We use Node.js to run it.';
            edits = (0, links_1.linkEdits)(7, 14, 'https://nodejs.org');
            offered = { kind: 'link', from: 7, to: 14, url: 'https://nodejs.org' };
            (0, testing_1.expect)((0, rules_1.classifyEdit)({ before: before, event: undefined, mark: 'link', edits: edits }, offered).isAllowed).toBe(true);
            (0, testing_1.expect)((0, rules_1.classifyEdit)({ before: before, event: undefined, mark: 'link', edits: edits }, undefined).isAllowed).toBe(false);
            (0, testing_1.expect)((0, rules_1.classifyEdit)({ before: before, event: undefined, mark: 'link', edits: edits }, __assign(__assign({}, offered), { url: 'https://example.com' })).isAllowed).toBe(false);
            extra = [__assign(__assign({}, edits[0]), { insert: '[Node' }), edits[1]];
            (0, testing_1.expect)((0, rules_1.classifyEdit)({ before: before, event: undefined, mark: 'link', edits: extra }, offered).isAllowed).toBe(false);
            words = [edits[0], __assign(__assign({}, edits[1]), { insert: '](https://nodejs.org) and more words' })];
            (0, testing_1.expect)((0, rules_1.classifyEdit)({ before: before, event: undefined, mark: 'link', edits: words }, offered).isAllowed).toBe(false);
            return [2 /*return*/];
        });
    }); });
});
(0, testing_1.describe)('links', function () {
    (0, testing_1.test)('a name in a heading, in code, or in a link cannot take a link', function () { return __awaiter(void 0, void 0, void 0, function () {
        var doc;
        return __generator(this, function (_a) {
            doc = '# Node.js\n\nUse `Node.js` or [Node.js](https://nodejs.org) or Node.js here.\n\n```\nNode.js\n```\n';
            (0, testing_1.expect)((0, links_1.firstFree)(doc, 'Node.js')).toBe(doc.lastIndexOf('Node.js', doc.indexOf('here')));
            (0, testing_1.expect)((0, links_1.isLinkable)(doc, 0, 9)).toBe(false);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('only whole words can take a link', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, links_1.isLinkable)('Use Nodes now', 4, 8)).toBe(false);
            (0, testing_1.expect)((0, links_1.isLinkable)('Use Node now', 4, 8)).toBe(true);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('markup that adds more than a link is refused', function () { return __awaiter(void 0, void 0, void 0, function () {
        var before;
        return __generator(this, function (_a) {
            before = 'Use Node here.';
            (0, testing_1.expect)((0, links_1.isLinkMarkupOnly)(before, (0, links_1.linkEdits)(4, 8, 'https://nodejs.org'))).toBe(true);
            (0, testing_1.expect)((0, links_1.isLinkMarkupOnly)(before, (0, links_1.linkEdits)(4, 8, 'javascript:alert(1)'))).toBe(false);
            (0, testing_1.expect)((0, links_1.isLinkMarkupOnly)(before, [{ from: 4, to: 4, insert: '[' }])).toBe(false);
            (0, testing_1.expect)((0, links_1.isLinkMarkupOnly)('a b c d e f g h', (0, links_1.linkEdits)(0, 15, 'https://x.org'))).toBe(false);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('links with a bad URL or a long name are dropped', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, links_1.readLinks)([{ text: 'a b c d e f g', url: 'https://x.org' }])).toEqual([]);
            (0, testing_1.expect)((0, links_1.readLinks)([{ text: 'x', url: 'ftp://x.org' }])).toEqual([]);
            (0, testing_1.expect)((0, links_1.readLinks)([{ text: 'x', url: '../up.md' }])).toEqual([]);
            (0, testing_1.expect)((0, links_1.readLinks)([{ text: 'x', url: 'docs/up.md' }])).toHaveLength(1);
            return [2 /*return*/];
        });
    }); });
});
(0, testing_1.describe)('scaffold', function () {
    var brief = parsed();
    (0, testing_1.test)('offers the heading and the code of a topic that the draft lacks', function () { return __awaiter(void 0, void 0, void 0, function () {
        var offer;
        return __generator(this, function (_a) {
            offer = (0, scaffold_1.offerFor)(brief.topics[0], 'My intro.');
            (0, testing_1.expect)(offer).toBeDefined();
            (0, testing_1.expect)((0, scaffold_1.offerText)(offer, 'My intro.')).toBe('\n\n## Install\n\n```sh\nnpm install\n```\n');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('offers nothing once the draft holds both parts', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, scaffold_1.offerFor)(brief.topics[0], '## Install\n\n```sh\nnpm install\n```\n')).toBeUndefined();
            (0, testing_1.expect)((0, scaffold_1.offerFor)(undefined, '')).toBeUndefined();
            return [2 /*return*/];
        });
    }); });
});
(0, testing_1.describe)('text', function () {
    (0, testing_1.test)('finds paragraphs and sentences', function () { return __awaiter(void 0, void 0, void 0, function () {
        var doc;
        return __generator(this, function (_a) {
            doc = 'One. Two.\n\nThree four.';
            (0, testing_1.expect)((0, text_1.paragraphAt)(doc, 3)).toEqual({ start: 0, end: 9 });
            (0, testing_1.expect)((0, text_1.paragraphAt)(doc, 14)).toEqual({ start: 11, end: 22 });
            (0, testing_1.expect)((0, text_1.sentenceAround)(doc, 6)).toEqual({ start: 5, end: 9 });
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('prose leaves out heading lines and keeps fenced code', function () { return __awaiter(void 0, void 0, void 0, function () {
        var text, prose;
        return __generator(this, function (_a) {
            text = '# Title\n\nWords here.\n\n```sh\nnpm i\n# a comment\n```\n\nMore.';
            prose = (0, text_1.proseOf)(text);
            (0, testing_1.expect)(prose).toContain('Words here.');
            (0, testing_1.expect)(prose).toContain('More.');
            (0, testing_1.expect)(prose).toContain('npm i');
            (0, testing_1.expect)(prose).toContain('# a comment');
            (0, testing_1.expect)(prose).not.toContain('Title');
            (0, testing_1.expect)(prose.split('\n')).toHaveLength(text.split('\n').length);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('an inserted block gives way to a mark and a typed block stays', function () { return __awaiter(void 0, void 0, void 0, function () {
        var block, inserted, typed;
        return __generator(this, function (_a) {
            block = '\n\n## Install\n\n```bash\nnpm ci\n```';
            inserted = (0, text_1.withoutScaffolds)("Then run:".concat(block), [block]);
            (0, testing_1.expect)(inserted).toContain(text_1.SCAFFOLD_MARK);
            (0, testing_1.expect)(inserted).not.toContain('npm ci');
            typed = (0, text_1.withoutScaffolds)("Then run:".concat(block), []);
            (0, testing_1.expect)(typed).toContain('npm ci');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a block that the person changed after the insert counts as typed', function () { return __awaiter(void 0, void 0, void 0, function () {
        var block, changed;
        return __generator(this, function (_a) {
            block = '\n\n```bash\nnpm ci\n```';
            changed = "Then run:".concat(block.replace('ci', 'ci --silent'));
            (0, testing_1.expect)((0, text_1.withoutScaffolds)(changed, [block])).toContain('npm ci --silent');
            return [2 /*return*/];
        });
    }); });
});
(0, testing_1.describe)('paths', function () {
    (0, testing_1.test)('resolves relative, home, and parent steps', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, paths_1.resolvePath)('/work', 'a/../b.md', '/home/r')).toBe('/work/b.md');
            (0, testing_1.expect)((0, paths_1.resolvePath)('/work', '~/n.md', '/home/r')).toBe('/home/r/n.md');
            (0, testing_1.expect)((0, paths_1.resolvePath)('/work', '/etc/x', '/home/r')).toBe('/etc/x');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a path is under a folder only on a whole name', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, paths_1.isUnder)('/work/a.md', '/work')).toBe(true);
            (0, testing_1.expect)((0, paths_1.isUnder)('/work2/a.md', '/work')).toBe(false);
            (0, testing_1.expect)((0, paths_1.isUnder)('/work', '/work/')).toBe(true);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a symbolic link that leaves the folder lands outside it', function () { return __awaiter(void 0, void 0, void 0, function () {
        var look, real;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    look = {
                        stat: function (path) { return __awaiter(void 0, void 0, void 0, function () { return __generator(this, function (_a) {
                            return [2 /*return*/, ({ realPath: path.startsWith('/work/link') ? "/secret".concat(path.slice('/work/link'.length)) : path })];
                        }); }); },
                        exists: function () { return __awaiter(void 0, void 0, void 0, function () { return __generator(this, function (_a) {
                            return [2 /*return*/, true];
                        }); }); },
                    };
                    return [4 /*yield*/, (0, paths_1.realPathOf)(look, '/work/link/a.md')];
                case 1:
                    real = _a.sent();
                    (0, testing_1.expect)(real).toBe('/secret/a.md');
                    (0, testing_1.expect)((0, paths_1.isUnder)(real, '/work')).toBe(false);
                    return [2 /*return*/];
            }
        });
    }); });
    (0, testing_1.test)('draft names differ for paths that give the same characters', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, paths_1.draftName)('/a/b-c.md')).not.toBe((0, paths_1.draftName)('/a-b/c.md'));
            return [2 /*return*/];
        });
    }); });
});
var EXAMPLE = [
    '# Blueprint',
    '',
    '## Overview',
    '',
    '```md',
    '## Not a section',
    '```',
    '',
    '## Design',
    '',
    '### Flow',
    '',
    '```mermaid',
    'flowchart TD',
    '  A --> B',
    '```',
    '',
    '## Use',
].join('\n');
var DIAGRAM = 'flowchart TD\n  A --> B';
(0, testing_1.describe)('template', function () {
    (0, testing_1.test)('reads the headers in order and skips the title and fenced lines', function () { return __awaiter(void 0, void 0, void 0, function () {
        var template;
        return __generator(this, function (_a) {
            template = (0, template_1.readTemplate)('docs/blueprint.md', EXAMPLE);
            (0, testing_1.expect)(template.source).toBe('docs/blueprint.md');
            (0, testing_1.expect)(template.headings).toEqual(['## Overview', '## Design', '### Flow', '## Use']);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a section with a diagram, or a subsection with one, is a diagram section', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, template_1.readTemplate)('a.md', EXAMPLE).diagrams).toEqual(['## Design', '### Flow']);
            return [2 /*return*/];
        });
    }); });
    var withTemplate = function (topics) { return (0, brief_1.parseBrief)({ template: (0, template_1.readTemplate)('docs/blueprint.md', EXAMPLE), topics: topics }); };
    var topic = function (title, extra) {
        if (extra === void 0) { extra = {}; }
        return (__assign({ title: title, source: 'src/a.ts', level: 'suggested' }, extra));
    };
    (0, testing_1.test)('puts the topics in the order of the template', function () { return __awaiter(void 0, void 0, void 0, function () {
        var result;
        return __generator(this, function (_a) {
            result = withTemplate([
                topic('Use', { heading: '## Use' }),
                topic('Loose'),
                topic('Overview', { heading: '## Overview' }),
            ]);
            if (!result.isValid)
                throw new Error(result.reason);
            (0, testing_1.expect)(result.brief.topics.map(function (one) { return one.id; })).toEqual(['overview', 'use', 'loose']);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('refuses a header that the template does not hold', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)(withTemplate([topic('Keys', { heading: '## Keys' })]).isValid).toBe(false);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('accepts a diagram only in a section where the template has one', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)(withTemplate([topic('Design', { heading: '## Design', mermaid: DIAGRAM })]).isValid).toBe(true);
            (0, testing_1.expect)(withTemplate([topic('Use', { heading: '## Use', mermaid: DIAGRAM })]).isValid).toBe(false);
            (0, testing_1.expect)(withTemplate([topic('Design', { mermaid: DIAGRAM })]).isValid).toBe(false);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('accepts a diagram when the brief has no template', function () { return __awaiter(void 0, void 0, void 0, function () {
        var result;
        return __generator(this, function (_a) {
            result = (0, brief_1.parseBrief)({ topics: [topic('Design', { mermaid: DIAGRAM })] });
            (0, testing_1.expect)(result.isValid).toBe(true);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('refuses a diagram with a fence, no type, or too many lines', function () { return __awaiter(void 0, void 0, void 0, function () {
        var one;
        return __generator(this, function (_a) {
            one = function (mermaid) { return (0, brief_1.parseBrief)({ topics: [topic('Design', { mermaid: mermaid })] }).isValid; };
            (0, testing_1.expect)(one('flowchart TD\n```\nA')).toBe(false);
            (0, testing_1.expect)(one('A --> B')).toBe(false);
            (0, testing_1.expect)(one('  ')).toBe(false);
            (0, testing_1.expect)(one('flowchart TD\n' + '  A --> B\n'.repeat(60))).toBe(false);
            (0, testing_1.expect)(one('%% a comment\nsequenceDiagram\n  A->>B: Hi')).toBe(true);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('refuses a template with a list that is not valid', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, brief_1.parseBrief)({ template: { source: '' }, topics: [topic('A')] }).isValid).toBe(false);
            (0, testing_1.expect)((0, brief_1.parseBrief)({ template: { source: 'a.md', headings: ['## A'], diagrams: ['## B'] }, topics: [topic('A')] }).isValid).toBe(false);
            (0, testing_1.expect)((0, brief_1.parseBrief)({ template: { source: 'a.md' }, topics: [topic('A')] }).isValid).toBe(true);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('the questions follow the order of the template over the required level', function () { return __awaiter(void 0, void 0, void 0, function () {
        var result;
        var _a;
        return __generator(this, function (_b) {
            result = withTemplate([
                topic('Use', { heading: '## Use', level: 'required' }),
                topic('Overview', { heading: '## Overview', level: 'suggested' }),
            ]);
            if (!result.isValid)
                throw new Error(result.reason);
            (0, testing_1.expect)((_a = (0, questions_1.nextQuestion)(result.brief, (0, coverage_1.initStatuses)(result.brief), [])) === null || _a === void 0 ? void 0 : _a.topicId).toBe('overview');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('lists the template sections that the draft lacks', function () { return __awaiter(void 0, void 0, void 0, function () {
        var result;
        return __generator(this, function (_a) {
            result = withTemplate([topic('Use', { heading: '## Use' })]);
            if (!result.isValid)
                throw new Error(result.reason);
            (0, testing_1.expect)((0, coverage_1.missingSections)(result.brief, '## Overview\n\nText.\n\n## Use\n')).toEqual(['## Design', '### Flow']);
            (0, testing_1.expect)((0, coverage_1.missingSections)(parsed(), '')).toEqual([]);
            return [2 /*return*/];
        });
    }); });
});
(0, testing_1.describe)('diagram scaffold', function () {
    var result = (0, brief_1.parseBrief)({
        topics: [{ title: 'Design', source: 'src/a.ts', level: 'required', heading: '## Design', mermaid: DIAGRAM, code: { lang: 'sh', text: 'make' } }],
    });
    if (!result.isValid)
        throw new Error(result.reason);
    var topic = result.brief.topics[0];
    var block = '```mermaid\nflowchart TD\n  A --> B\n```';
    (0, testing_1.test)('offers the header, the diagram, and the code, in that order', function () { return __awaiter(void 0, void 0, void 0, function () {
        var offer;
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, brief_1.mermaidBlock)(DIAGRAM)).toBe(block);
            offer = (0, scaffold_1.offerFor)(topic, 'Intro.');
            (0, testing_1.expect)((0, scaffold_1.offerText)(offer, 'Intro.')).toBe("\n\n## Design\n\n".concat(block, "\n\n```sh\nmake\n```\n"));
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('offers only the diagram when the draft holds the other parts', function () { return __awaiter(void 0, void 0, void 0, function () {
        var doc;
        return __generator(this, function (_a) {
            doc = '## Design\n\n```sh\nmake\n```\n';
            (0, testing_1.expect)((0, scaffold_1.offerText)((0, scaffold_1.offerFor)(topic, doc), doc)).toBe("\n".concat(block, "\n"));
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('offers nothing once the draft holds every part', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, scaffold_1.offerFor)(topic, "## Design\n\n".concat(block, "\n\n```sh\nmake\n```\n"))).toBeUndefined();
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('the edit filter allows the exact offered text and nothing else', function () { return __awaiter(void 0, void 0, void 0, function () {
        var offered, info;
        return __generator(this, function (_a) {
            offered = (0, scaffold_1.offerText)((0, scaffold_1.offerFor)(topic, 'Text'), 'Text');
            info = function (insert) { return ({ before: 'Text', event: 'input.scaffold', mark: 'scaffold', edits: [{ from: 4, to: 4, insert: insert }] }); };
            (0, testing_1.expect)((0, rules_1.classifyEdit)(info(offered), scaffold(offered)).isAllowed).toBe(true);
            (0, testing_1.expect)((0, rules_1.classifyEdit)(info(offered.replace('A --> B', 'A --> C')), scaffold(offered)).isAllowed).toBe(false);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('reads the labels of a flow diagram and a sequence diagram', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, brief_1.diagramLabels)('flowchart TD\n  A[Editor] -->|spool| B("Hooks module")\n  B --> C{Model}')).toEqual(['Editor', 'spool', 'Hooks module', 'Model']);
            (0, testing_1.expect)((0, brief_1.diagramLabels)('sequenceDiagram\n  participant E as Editor\n  E->>Hooks: Check draft')).toEqual(['Editor', 'Check draft']);
            (0, testing_1.expect)((0, brief_1.diagramLabels)(DIAGRAM)).toEqual([]);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a diagram is drawn from a source that holds each label', function () { return __awaiter(void 0, void 0, void 0, function () {
        var source;
        return __generator(this, function (_a) {
            source = 'The Editor writes to the spool.\nThe Hooks module reads it.';
            (0, testing_1.expect)((0, brief_1.isDrawnFrom)('flowchart TD\n  A[editor] -->|spool| B[Hooks module]', source)).toBe(true);
            (0, testing_1.expect)((0, brief_1.isDrawnFrom)('flowchart TD\n  A[Editor] --> B[Database]', source)).toBe(false);
            (0, testing_1.expect)((0, brief_1.isDrawnFrom)(DIAGRAM, source)).toBe(true);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('an accepted diagram gives way to a mark and a typed one stays', function () { return __awaiter(void 0, void 0, void 0, function () {
        var inserted;
        return __generator(this, function (_a) {
            inserted = "\n\n".concat(block);
            (0, testing_1.expect)((0, text_1.withoutScaffolds)("Design:".concat(inserted), [inserted])).not.toContain('A --> B');
            (0, testing_1.expect)((0, text_1.withoutScaffolds)("Design:".concat(inserted), [])).toContain('A --> B');
            return [2 /*return*/];
        });
    }); });
});
(0, testing_1.describe)('link suggestions', function () {
    (0, testing_1.test)('makes the slug of a heading and lists the headings outside code', function () { return __awaiter(void 0, void 0, void 0, function () {
        var doc;
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, links_1.headingSlug)('The spool bridge')).toBe('the-spool-bridge');
            doc = '# Title\n\n## The spool bridge\n\n```\n## Not a heading\n```\n\n### Edit rules\n';
            (0, testing_1.expect)((0, links_1.headingsOf)(doc).map(function (one) { return one.slug; })).toEqual(['title', 'the-spool-bridge', 'edit-rules']);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('matches the words of the paragraph to the known links', function () { return __awaiter(void 0, void 0, void 0, function () {
        var known;
        return __generator(this, function (_a) {
            known = [
                { text: 'Node.js', url: 'https://nodejs.org' },
                { text: 'Rust', url: 'https://www.rust-lang.org' },
            ];
            (0, testing_1.expect)((0, links_1.knownLinks)('We run it on Node.js and Go.', known)).toEqual([known[0]]);
            (0, testing_1.expect)((0, links_1.knownLinks)('We run it on [Node.js](https://nodejs.org).', known)).toEqual([]);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('reads a link to an anchor', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, links_1.readLinks)([{ text: 'the spool bridge', url: '#the-spool-bridge' }])).toEqual([{ text: 'the spool bridge', url: '#the-spool-bridge' }]);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a brief may list URLs that the research found', function () { return __awaiter(void 0, void 0, void 0, function () {
        var good;
        return __generator(this, function (_a) {
            good = (0, brief_1.parseBrief)(__assign(__assign({}, BRIEF), { links: [{ text: 'Node.js', url: 'https://nodejs.org' }] }));
            (0, testing_1.expect)(good.isValid && good.brief.links).toEqual([{ text: 'Node.js', url: 'https://nodejs.org' }]);
            (0, testing_1.expect)((0, brief_1.parseBrief)(__assign(__assign({}, BRIEF), { links: [{ text: 'Bad', url: 'javascript:x' }] })).isValid).toBe(false);
            return [2 /*return*/];
        });
    }); });
});
(0, testing_1.describe)('questions after a partial answer', function () {
    (0, testing_1.test)('a topic that is partly covered no longer holds the question', function () { return __awaiter(void 0, void 0, void 0, function () {
        var brief, statuses;
        var _a;
        return __generator(this, function (_b) {
            brief = parsed();
            statuses = (0, coverage_1.initStatuses)(brief).map(function (one) { return (one.id === 'install' ? __assign(__assign({}, one), { state: 'partly' }) : one); });
            (0, testing_1.expect)((_a = (0, questions_1.nextQuestion)(brief, statuses, [])) === null || _a === void 0 ? void 0 : _a.topicId).not.toBe('install');
            return [2 /*return*/];
        });
    }); });
});
(0, testing_1.describe)('lead-in blocks', function () {
    var brief = {
        topics: [
            { id: 'install', title: 'Install', source: 'README.md', level: 'required', facts: ['Install the plugin from the marketplace.'], code: { lang: 'bash', text: 'claude plugin install docs-coach' } },
            { id: 'use', title: 'Use', source: 'README.md', level: 'suggested', facts: [], code: { lang: 'bash', text: 'claude --plugin-dir .' } },
            { id: 'design', title: 'Design', source: 'src/index.ts', level: 'required', facts: [], mermaid: 'flowchart TD\n  A --> B' },
        ],
    };
    var none = new Set();
    (0, testing_1.test)('a colon offers the code of the matching topic under the paragraph', function () { return __awaiter(void 0, void 0, void 0, function () {
        var doc, lead;
        return __generator(this, function (_a) {
            doc = 'To install the plugin, run:';
            lead = (0, leadin_1.leadInFor)(brief, none, doc, doc.length);
            (0, testing_1.expect)(lead === null || lead === void 0 ? void 0 : lead.topicId).toBe('install');
            (0, testing_1.expect)(lead === null || lead === void 0 ? void 0 : lead.block).toBe('```bash\nclaude plugin install docs-coach\n```');
            (0, testing_1.expect)(lead === null || lead === void 0 ? void 0 : lead.at).toBe(doc.length);
            (0, testing_1.expect)(lead === null || lead === void 0 ? void 0 : lead.insert).toBe('\n\n```bash\nclaude plugin install docs-coach\n```\n');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('the blank line that the person typed stays and the block goes under it', function () { return __awaiter(void 0, void 0, void 0, function () {
        var doc, lead;
        return __generator(this, function (_a) {
            doc = 'To install the plugin, run:\n\n';
            lead = (0, leadin_1.leadInFor)(brief, none, doc, doc.length);
            (0, testing_1.expect)(lead === null || lead === void 0 ? void 0 : lead.at).toBe(doc.length);
            (0, testing_1.expect)(lead === null || lead === void 0 ? void 0 : lead.insert).toBe('```bash\nclaude plugin install docs-coach\n```\n');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a block before a heading keeps a blank line after it', function () { return __awaiter(void 0, void 0, void 0, function () {
        var doc, lead;
        return __generator(this, function (_a) {
            doc = 'To install the plugin, run:\n\n## Use';
            lead = (0, leadin_1.leadInFor)(brief, none, doc, 0);
            (0, testing_1.expect)(lead === null || lead === void 0 ? void 0 : lead.at).toBe(doc.indexOf('## Use'));
            (0, testing_1.expect)(lead === null || lead === void 0 ? void 0 : lead.insert.endsWith('```\n\n')).toBe(true);
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a comma or a phrase such as "run" counts once the caret has left the paragraph', function () { return __awaiter(void 0, void 0, void 0, function () {
        var doc, run;
        var _a, _b;
        return __generator(this, function (_c) {
            doc = 'To install the plugin,';
            (0, testing_1.expect)((0, leadin_1.leadInFor)(brief, none, doc, doc.length)).toBeUndefined();
            (0, testing_1.expect)((_a = (0, leadin_1.leadInFor)(brief, none, doc + '\n\n', doc.length + 2)) === null || _a === void 0 ? void 0 : _a.topicId).toBe('install');
            run = 'To install the plugin, run\n\n';
            (0, testing_1.expect)((_b = (0, leadin_1.leadInFor)(brief, none, run, run.length)) === null || _b === void 0 ? void 0 : _b.topicId).toBe('install');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('a diagram cue picks the diagram', function () { return __awaiter(void 0, void 0, void 0, function () {
        var doc, lead;
        return __generator(this, function (_a) {
            doc = 'The flow of the design looks like this:';
            lead = (0, leadin_1.leadInFor)(brief, none, doc, doc.length);
            (0, testing_1.expect)(lead === null || lead === void 0 ? void 0 : lead.kind).toBe('mermaid');
            (0, testing_1.expect)(lead === null || lead === void 0 ? void 0 : lead.block).toBe('```mermaid\nflowchart TD\n  A --> B\n```');
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('offers nothing when the words match no topic, or match two the same', function () { return __awaiter(void 0, void 0, void 0, function () {
        var twins;
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, leadin_1.leadInFor)(brief, none, 'Here is the weather today:', 26)).toBeUndefined();
            twins = { topics: [brief.topics[0], __assign(__assign({}, brief.topics[0]), { id: 'install2' })] };
            (0, testing_1.expect)((0, leadin_1.leadInFor)(twins, none, 'To install the plugin, run:', 27)).toBeUndefined();
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('offers nothing for a skipped topic, a block that is in the draft, or a paragraph with text after it', function () { return __awaiter(void 0, void 0, void 0, function () {
        return __generator(this, function (_a) {
            (0, testing_1.expect)((0, leadin_1.leadInFor)(brief, new Set(['install']), 'To install the plugin, run:', 27)).toBeUndefined();
            (0, testing_1.expect)((0, leadin_1.leadInFor)(brief, none, 'To install the plugin, run:\n\nclaude plugin install docs-coach', 0)).toBeUndefined();
            (0, testing_1.expect)((0, leadin_1.leadInFor)(brief, none, 'To install the plugin, run:\n\n```bash\nmy own command\n```\n', 0)).toBeUndefined();
            (0, testing_1.expect)((0, leadin_1.leadInFor)(brief, none, 'To install the plugin, run:\n\nThen wait.', 0)).toBeUndefined();
            return [2 /*return*/];
        });
    }); });
    (0, testing_1.test)('the edit rules take the offered block at its place and nothing else', function () { return __awaiter(void 0, void 0, void 0, function () {
        var before, text, offered, edit;
        return __generator(this, function (_a) {
            before = 'To install the plugin, run:';
            text = '\n\n```bash\nx\n```\n';
            offered = { kind: 'leadin', at: before.length, text: text };
            edit = function (from, insert) { return ({ event: 'input.leadin', mark: 'leadin', before: before, edits: [{ from: from, to: from, insert: insert }] }); };
            (0, testing_1.expect)((0, rules_1.classifyEdit)(edit(before.length, text), offered).isAllowed).toBe(true);
            (0, testing_1.expect)((0, rules_1.classifyEdit)(edit(before.length, text + 'rm -rf /'), offered).isAllowed).toBe(false);
            (0, testing_1.expect)((0, rules_1.classifyEdit)(edit(0, text), offered).isAllowed).toBe(false);
            (0, testing_1.expect)((0, rules_1.classifyEdit)(edit(before.length, text), undefined).isAllowed).toBe(false);
            return [2 /*return*/];
        });
    }); });
});
