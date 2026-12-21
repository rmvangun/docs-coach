"use strict";
// Questions: the coach asks one at a time. The question of a topic stays
// until the topic is covered or the person skips the question. The state
// comes from the coverage, so deleting a sentence never drops a question.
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
exports.nextQuestion = exports.questionFor = void 0;
var isTemplated = function (brief) { var _a, _b; return ((_b = (_a = brief.template) === null || _a === void 0 ? void 0 : _a.headings.length) !== null && _b !== void 0 ? _b : 0) > 0; };
var questionFor = function (topic) {
    var _a;
    return ({
        id: topic.id,
        topicId: topic.id,
        text: (_a = topic.ask) !== null && _a !== void 0 ? _a : "What does the reader need to know about ".concat(topic.title, "?"),
        state: 'open',
    });
};
exports.questionFor = questionFor;
// Gives the question to show now, or undefined when none is left.
// Required topics come before suggested ones, each in the order of the
// brief. When the brief has a template, all topics follow the order of the
// template instead. A topic that the person skipped, a topic that the
// draft covers or covers in part, and a topic that the check flagged (the
// person did answer it) have no question. The coverage column still names
// what a partly covered topic lacks. `skippedQuestions` holds the ids that the person
// skipped. When `isRework` is true, the doc had text before the coach began,
// and the person has not answered a question about it: a topic that the doc
// covers in part keeps its question.
var nextQuestion = function (brief, statuses, skippedQuestions, isRework) {
    if (isRework === void 0) { isRework = false; }
    var order = isTemplated(brief)
        ? brief.topics
        : __spreadArray(__spreadArray([], brief.topics.filter(function (t) { return t.level === 'required'; }), true), brief.topics.filter(function (t) { return t.level !== 'required'; }), true);
    var _loop_1 = function (topic) {
        var status_1 = statuses.find(function (one) { return one.id === topic.id; });
        if (status_1 === undefined || status_1.skipped)
            return "continue";
        if (status_1.state === 'covered' || status_1.state === 'check')
            return "continue";
        if (status_1.state === 'partly' && !isRework)
            return "continue";
        if (skippedQuestions.includes(topic.id))
            return "continue";
        return { value: (0, exports.questionFor)(topic) };
    };
    for (var _i = 0, order_1 = order; _i < order_1.length; _i++) {
        var topic = order_1[_i];
        var state_1 = _loop_1(topic);
        if (typeof state_1 === "object")
            return state_1.value;
    }
    return undefined;
};
exports.nextQuestion = nextQuestion;
