"use strict";
// Rework: the coach reads a doc that already has text and says which
// topic of the brief each section covers. The matching is deterministic
// where it can be: a heading that names the topic, and the facts of the
// topic that the section states. The session model decides the topics
// that the matching leaves unclear. This module holds the matching and
// the reader of the model's reply. The hooks module calls the model.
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
exports.labelsFor = exports.isReworkShape = exports.statusesFromRework = exports.buildRework = exports.applyReworkReplies = exports.parseReworkReply = exports.matchTopics = exports.sectionsOf = exports.isRework = exports.REWORK_MIN_WORDS = void 0;
var text_1 = require("./text");
var coverage_1 = require("./coverage");
// A doc has body text beyond a title when its prose has this many words.
// A shorter doc starts the flow for a new draft.
exports.REWORK_MIN_WORDS = 15;
// A section with a matching heading needs this many words of body text to
// count as a section that tells something.
var BODY_MIN_WORDS = 8;
// A fact counts as found when this share of its significant words is in
// the section, and all of its distinctive words are.
var FACT_SHARE = 0.75;
var wordCount = function (text) { return text.split(/\s+/).filter(Boolean).length; };
// True when `text` has body text beyond a title.
var isRework = function (text) { return wordCount((0, text_1.proseOf)(text)) >= exports.REWORK_MIN_WORDS; };
exports.isRework = isRework;
var HEADING = /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/;
// Splits `text` at its headings. A `#` line in a fenced block is not a
// heading.
var sectionsOf = function (text) {
    var _a, _b;
    var lines = text.split('\n');
    var found = [];
    var fence;
    lines.forEach(function (line, index) {
        var _a;
        var mark = (_a = /^\s{0,3}(```+|~~~+)/.exec(line)) === null || _a === void 0 ? void 0 : _a[1];
        if (mark !== undefined) {
            if (fence === undefined)
                fence = mark;
            else if (mark[0] === fence[0] && mark.length >= fence.length)
                fence = undefined;
            return;
        }
        if (fence !== undefined)
            return;
        var match = HEADING.exec(line);
        if (match === null)
            return;
        found.push({ heading: match[2], level: match[1].length, from: index + 1, to: index + 1, topics: [] });
    });
    var first = (_b = (_a = found[0]) === null || _a === void 0 ? void 0 : _a.from) !== null && _b !== void 0 ? _b : lines.length + 1;
    var lead = lines.slice(0, first - 1).join('\n');
    var sections = lead.trim() === '' ? found : __spreadArray([{ heading: '', level: 0, from: 1, to: first - 1, topics: [] }], found, true);
    return sections.map(function (section, index) { return (__assign(__assign({}, section), { to: index + 1 < sections.length ? sections[index + 1].from - 1 : lines.length })); });
};
exports.sectionsOf = sectionsOf;
// The body of a section: its lines without the heading line.
var bodyOf = function (text, section) {
    var lines = text.split('\n').slice(section.from - 1, section.to);
    return (section.level > 0 ? lines.slice(1) : lines).join('\n');
};
var normal = function (text) {
    return text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
};
var wordsIn = function (text) { return normal(text).split(' ').filter(Boolean); };
// Words of a fact that carry meaning: a number, or a word of four letters
// or more.
var significant = function (fact) { return wordsIn(fact).filter(function (word) { return /\d/.test(word) || word.length >= 4; }); };
// Words that a doc has to hold as they are: a number, a word in a code
// span, and a name with a dot, a slash, or an underscore.
var distinctive = function (fact) {
    var found = new Set();
    for (var _i = 0, _a = fact.matchAll(/`([^`]+)`/g); _i < _a.length; _i++) {
        var span = _a[_i];
        for (var _b = 0, _c = wordsIn(span[1]); _b < _c.length; _b++) {
            var word = _c[_b];
            found.add(word);
        }
    }
    for (var _d = 0, _e = fact.split(/\s+/); _d < _e.length; _d++) {
        var token = _e[_d];
        if (/\d|[/._]/.test(token))
            for (var _f = 0, _g = wordsIn(token); _f < _g.length; _f++) {
                var word = _g[_f];
                found.add(word);
            }
    }
    return __spreadArray([], found, true);
};
var hasFact = function (fact, words) {
    var need = significant(fact);
    if (need.length === 0)
        return false;
    if (!distinctive(fact).every(function (word) { return words.has(word); }))
        return false;
    return need.filter(function (word) { return words.has(word); }).length / need.length >= FACT_SHARE;
};
// The first line of the code of a topic that the doc has to hold.
var codeKey = function (topic) { var _a, _b; return normal((_b = (_a = topic.code) === null || _a === void 0 ? void 0 : _a.text.split('\n').find(function (line) { return normal(line).length >= 6; })) !== null && _b !== void 0 ? _b : ''); };
var headingWords = function (topic) { var _a, _b; return [topic.title, (_b = (_a = topic.heading) === null || _a === void 0 ? void 0 : _a.replace(/^#+\s*/, '')) !== null && _b !== void 0 ? _b : ''].map(normal).filter(function (one) { return one.length >= 3; }); };
var isNamed = function (topic, heading) {
    var name = normal(heading);
    return name !== '' && headingWords(topic).some(function (one) { return one === name || name.includes(one) || one.includes(name); });
};
var missing = function (id) { return ({ id: id, state: 'missing', heading: '', from: 0, to: 0, detail: '' }); };
var at = function (id, state, section, detail) {
    if (detail === void 0) { detail = ''; }
    return ({
        id: id,
        state: state,
        heading: section.heading,
        from: section.from,
        to: section.to,
        detail: detail,
    });
};
// Matches the topics of `brief` to the sections of `text` by heading and
// by fact. A topic is covered when each of its facts is in the doc, or,
// for a topic with no facts, when a heading names it and the section has
// text. Any other topic is unclear. Its guess is `partly` when a heading
// or a fact matches, and `missing` otherwise.
var matchTopics = function (brief, text) {
    var sections = (0, exports.sectionsOf)(text);
    var bodies = sections.map(function (section) { return bodyOf(text, section); });
    var sets = bodies.map(function (body) { return new Set(wordsIn(body)); });
    var squashed = bodies.map(function (body) { return normal(body); });
    var topics = [];
    var unclear = [];
    var _loop_1 = function (topic) {
        var key = codeKey(topic);
        var parts = __spreadArray(__spreadArray([], topic.facts.map(function (fact) { return ({ fact: fact, code: false }); }), true), (key === '' ? [] : [{ fact: key, code: true }]), true);
        var hits = sections.map(function (_, index) {
            return parts.map(function (part) { return (part.code ? squashed[index].includes(part.fact) : hasFact(part.fact, sets[index])); });
        });
        var found = parts.filter(function (_, i) { return hits.some(function (row) { return row[i]; }); }).length;
        var best = -1;
        var score = 0;
        sections.forEach(function (section, index) {
            var named = section.level > 0 && isNamed(topic, section.heading);
            var own = hits[index].filter(Boolean).length + (named ? parts.length + 1 : 0);
            if (own > score) {
                score = own;
                best = index;
            }
        });
        var section = best < 0 ? undefined : sections[best];
        if (section === undefined) {
            topics.push(missing(topic.id));
            unclear.push(topic.id);
            return "continue";
        }
        var named = section.level > 0 && isNamed(topic, section.heading);
        var hasBody = wordCount(bodies[best]) >= BODY_MIN_WORDS;
        var isCovered = parts.length > 0 ? found === parts.length : named && hasBody;
        if (isCovered) {
            topics.push(at(topic.id, 'covered', section));
        }
        else {
            topics.push(at(topic.id, 'partly', section));
            unclear.push(topic.id);
        }
    };
    for (var _i = 0, _a = brief.topics; _i < _a.length; _i++) {
        var topic = _a[_i];
        _loop_1(topic);
    }
    return { topics: topics, unclear: unclear };
};
exports.matchTopics = matchTopics;
var STATES = ['covered', 'partly', 'missing'];
// Reads the model's reply, which is one JSON object:
// {"topics": [{"id", "state", "evidence", "detail"}]}. Gives [] when the
// reply is not valid.
var parseReworkReply = function (reply) {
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
            detail: typeof detail === 'string' ? detail.replace(/\s+/g, ' ').trim().slice(0, coverage_1.DETAIL_MAX) : '',
        });
    }
    return found;
};
exports.parseReworkReply = parseReworkReply;
var squash = function (text) { return text.replace(/\s+/g, ' ').trim().toLowerCase(); };
// Gives the index of the section whose body holds `evidence`, or -1. The
// evidence needs 8 characters or more, and a heading line is not evidence.
var sectionOfEvidence = function (evidence, text, sections) {
    var quote = squash(evidence);
    if (quote.length < 8)
        return -1;
    return sections.findIndex(function (section) { return squash((0, text_1.proseOf)(bodyOf(text, section))).includes(quote); });
};
// Applies the model's reply to the unclear topics of `match`. A claim of
// `partly` or `covered` needs evidence in a section, and that section
// becomes the place of the topic. Without evidence, or when the model says
// `missing`, the guess of the matching stands.
var applyReworkReplies = function (match, replies, text) {
    var sections = (0, exports.sectionsOf)(text);
    return match.topics.map(function (topic) {
        if (!match.unclear.includes(topic.id))
            return topic;
        var reply = replies.find(function (one) { return one.id === topic.id; });
        if (reply === undefined || reply.state === 'missing')
            return topic;
        var index = sectionOfEvidence(reply.evidence, text, sections);
        if (index < 0)
            return topic;
        return at(topic.id, reply.state, sections[index], reply.state === 'partly' ? reply.detail : '');
    });
};
exports.applyReworkReplies = applyReworkReplies;
// Builds the result: the topics, and the sections with the ids of the
// topics that each one covers.
var buildRework = function (hash, text, topics) {
    var sections = (0, exports.sectionsOf)(text).map(function (section) { return (__assign(__assign({}, section), { topics: topics.filter(function (one) { return one.state !== 'missing' && one.from === section.from; }).map(function (one) { return one.id; }) })); });
    return { hash: hash, topics: topics, sections: sections };
};
exports.buildRework = buildRework;
// Gives `statuses` with the states of the result. A topic that the person
// skipped stays skipped.
var statusesFromRework = function (statuses, rework) {
    return statuses.map(function (status) {
        var topic = rework.topics.find(function (one) { return one.id === status.id; });
        if (topic === undefined)
            return status;
        return __assign(__assign({}, status), { state: topic.state === 'missing' ? 'open' : topic.state, detail: topic.state === 'partly' ? topic.detail : '' });
    });
};
exports.statusesFromRework = statusesFromRework;
var isCount = function (value) { return typeof value === 'number' && Number.isInteger(value) && value >= 0; };
// Tells if `value` has the shape of a result for `brief`. The editor server
// reads the result from a file, so it checks the shape before it trusts it.
var isReworkShape = function (value, brief) {
    if (typeof value !== 'object' || value === null)
        return false;
    var _a = value, hash = _a.hash, topics = _a.topics, sections = _a.sections;
    if (typeof hash !== 'string' || !Array.isArray(topics) || !Array.isArray(sections))
        return false;
    var ids = new Set(brief.topics.map(function (topic) { return topic.id; }));
    var topicsOk = topics.every(function (one) {
        var t = one;
        return (typeof t === 'object' &&
            t !== null &&
            typeof t.id === 'string' &&
            ids.has(t.id) &&
            STATES.includes(t.state) &&
            typeof t.heading === 'string' &&
            isCount(t.from) &&
            isCount(t.to) &&
            typeof t.detail === 'string');
    });
    var sectionsOk = sections.every(function (one) {
        var t = one;
        return (typeof t === 'object' &&
            t !== null &&
            typeof t.heading === 'string' &&
            isCount(t.level) &&
            isCount(t.from) &&
            isCount(t.to) &&
            Array.isArray(t.topics) &&
            t.topics.every(function (id) { return typeof id === 'string'; }));
    });
    return topicsOk && sectionsOk;
};
exports.isReworkShape = isReworkShape;
var LABEL_MAX = 90;
// Gives the label of each heading of `doc` that covers a topic of `rework`.
// A heading is found by its text, so a label follows the heading while the
// person types, until the next result arrives.
var labelsFor = function (rework, brief, doc) {
    if (rework === undefined)
        return [];
    var labels = [];
    var _loop_2 = function (section) {
        if (section.level === 0)
            return "continue";
        var mine = rework.topics.filter(function (one) { return one.state !== 'missing' && one.heading === section.heading; });
        if (mine.length === 0)
            return "continue";
        var name_1 = function (state) {
            return mine
                .filter(function (one) { return one.state === state; })
                .map(function (one) { var _a, _b; return (_b = (_a = brief.topics.find(function (topic) { return topic.id === one.id; })) === null || _a === void 0 ? void 0 : _a.title) !== null && _b !== void 0 ? _b : one.id; })
                .join(', ');
        };
        var whole = name_1('covered');
        var part = name_1('partly');
        var text = [whole === '' ? '' : "Covers: ".concat(whole), part === '' ? '' : "Covers in part: ".concat(part)]
            .filter(Boolean)
            .join('; ');
        labels.push({ line: section.from, text: text.length > LABEL_MAX ? "".concat(text.slice(0, LABEL_MAX - 1), "\u2026") : text });
    };
    for (var _i = 0, _a = (0, exports.sectionsOf)(doc); _i < _a.length; _i++) {
        var section = _a[_i];
        _loop_2(section);
    }
    return labels;
};
exports.labelsFor = labelsFor;
