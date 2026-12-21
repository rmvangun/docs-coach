"use strict";
// Coverage: how much of each topic of the brief the draft holds. The
// session model reads the draft and says what it finds. This module keeps
// the state, and it refuses a claim that the draft does not support.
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.remaining = exports.isComplete = exports.label = exports.setSkipped = exports.missingSections = exports.markHeadings = exports.applyCoverage = exports.hasEvidence = exports.parseCoverReply = exports.initStatuses = exports.DETAIL_MAX = void 0;
var brief_1 = require("./brief");
var text_1 = require("./text");
exports.DETAIL_MAX = 160;
var initStatuses = function (brief, old) {
    if (old === void 0) { old = []; }
    return brief.topics.map(function (topic) {
        var _a, _b, _c;
        var before = old.find(function (one) { return one.id === topic.id; });
        return {
            id: topic.id,
            state: (_a = before === null || before === void 0 ? void 0 : before.state) !== null && _a !== void 0 ? _a : 'open',
            skipped: (_b = before === null || before === void 0 ? void 0 : before.skipped) !== null && _b !== void 0 ? _b : false,
            headingAdded: false,
            detail: (_c = before === null || before === void 0 ? void 0 : before.detail) !== null && _c !== void 0 ? _c : '',
        };
    });
};
exports.initStatuses = initStatuses;
var STATES = ['open', 'partly', 'covered', 'check'];
// Reads the model's reply, which is one JSON object:
// {"topics": [{"id", "state", "evidence", "detail"}]}. Gives [] when the
// reply is not valid.
var parseCoverReply = function (reply) {
    var start = reply.indexOf('{');
    var end = reply.lastIndexOf('}');
    if (start < 0 || end <= start)
        return [];
    var value;
    try {
        value = JSON.parse(reply.slice(start, end + 1));
    }
    catch (_a) {
        return [];
    }
    var list = value === null || value === void 0 ? void 0 : value.topics;
    if (!Array.isArray(list))
        return [];
    var found = [];
    for (var _i = 0, list_1 = list; _i < list_1.length; _i++) {
        var one = list_1[_i];
        if (typeof one !== 'object' || one === null)
            continue;
        var _b = one, id = _b.id, state = _b.state, evidence = _b.evidence, detail = _b.detail;
        if (typeof id !== 'string' || typeof state !== 'string' || !STATES.includes(state))
            continue;
        found.push({
            id: id,
            state: state,
            evidence: typeof evidence === 'string' ? evidence : '',
            detail: typeof detail === 'string' ? detail.replace(/\s+/g, ' ').trim().slice(0, exports.DETAIL_MAX) : '',
        });
    }
    return found;
};
exports.parseCoverReply = parseCoverReply;
var squash = function (text) { return text.replace(/\s+/g, ' ').trim().toLowerCase(); };
// True when `evidence` is words of the person's own text: a part of the
// draft that is not a heading line. The caller gives a draft without the
// blocks that the accept key inserted.
var hasEvidence = function (evidence, doc) {
    var quote = squash(evidence);
    return quote.length >= 8 && squash((0, text_1.proseOf)(doc)).includes(quote);
};
exports.hasEvidence = hasEvidence;
// Applies the model's reply to `statuses`. A topic that the reply leaves
// out keeps its state. A claim of `partly` or `covered` needs evidence
// in the draft, and without it the state is `open`. A `check` claim needs
// evidence and a detail, and without them the state is `partly`. Only
// `partly` and `check` keep a detail: what the draft still lacks, or the
// detail to check.
var applyCoverage = function (statuses, replies, doc) {
    return statuses.map(function (status) {
        var reply = replies.find(function (one) { return one.id === status.id; });
        if (reply === undefined)
            return status;
        var state = reply.state;
        var isProven = (0, exports.hasEvidence)(reply.evidence, doc);
        if ((state === 'covered' || state === 'partly') && !isProven)
            state = 'open';
        if (state === 'check' && !isProven)
            state = 'partly';
        if (state === 'check' && reply.detail === '')
            state = 'partly';
        return __assign(__assign({}, status), { state: state, detail: state === 'check' || state === 'partly' ? reply.detail : '' });
    });
};
exports.applyCoverage = applyCoverage;
// Marks each topic whose header the draft holds. A topic with a header and
// no more shows as `headingAdded`, and it does not count as covered.
var markHeadings = function (statuses, brief, doc) {
    return statuses.map(function (status) {
        var topic = brief.topics.find(function (one) { return one.id === status.id; });
        var has = (topic === null || topic === void 0 ? void 0 : topic.heading) !== undefined && (0, brief_1.hasHeading)(doc, topic.heading);
        return __assign(__assign({}, status), { headingAdded: has && status.state === 'open' });
    });
};
exports.markHeadings = markHeadings;
// The section headers of the template that the draft does not hold, in the
// order of the template. A draft that holds a header, whoever wrote it,
// has the section.
var missingSections = function (brief, doc) { var _a, _b; return ((_b = (_a = brief.template) === null || _a === void 0 ? void 0 : _a.headings) !== null && _b !== void 0 ? _b : []).filter(function (heading) { return !(0, brief_1.hasHeading)(doc, heading); }); };
exports.missingSections = missingSections;
var setSkipped = function (statuses, id, skipped) {
    return statuses.map(function (status) { return (status.id === id ? __assign(__assign({}, status), { skipped: skipped }) : status); });
};
exports.setSkipped = setSkipped;
// What a row of the coverage list says.
var label = function (status) {
    if (status.skipped)
        return 'Skipped';
    if (status.state === 'covered')
        return 'Covered';
    if (status.state === 'check')
        return 'Check detail';
    if (status.state === 'partly')
        return 'Partly';
    return status.headingAdded ? 'Heading added' : 'Open';
};
exports.label = label;
// The draft is complete when each required topic is covered or skipped.
var isComplete = function (statuses, brief) {
    return (0, exports.remaining)(statuses, brief).length === 0;
};
exports.isComplete = isComplete;
var remaining = function (statuses, brief) {
    return brief.topics.filter(function (topic) {
        if (topic.level !== 'required')
            return false;
        var status = statuses.find(function (one) { return one.id === topic.id; });
        return status === undefined || !(status.skipped || status.state === 'covered');
    });
};
exports.remaining = remaining;
