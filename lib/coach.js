"use strict";
// The prompts of the coach and the readers of the model's replies. The
// hooks module calls the model with these. The editor and the server do
// not call it.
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
exports.reworkPrompt = exports.REWORK_SYSTEM = exports.parseReview = exports.reviewPrompt = exports.REVIEW_SYSTEM = exports.coverPrompt = exports.COVER_SYSTEM = void 0;
var links_1 = require("./links");
var notes_1 = require("./notes");
var text_1 = require("./text");
var TEXT_MAX = 12000;
// A doc for rework is read from its start, and it may be longer than a draft.
var REWORK_TEXT_MAX = 40000;
var list = function (items) { return (items.length === 0 ? '(none)' : items.map(function (one) { return "- ".concat(one); }).join('\n')); };
var briefText = function (brief) {
    return brief.topics
        .map(function (topic) {
        var facts = topic.facts.length === 0 ? '' : "\n".concat(topic.facts.map(function (f) { return "    fact: ".concat(f); }).join('\n'));
        return "- id: ".concat(topic.id, "; title: ").concat(topic.title, "; source: ").concat(topic.source).concat(facts);
    })
        .join('\n');
};
var clip = function (text) { return (text.length > TEXT_MAX ? text.slice(-TEXT_MAX) : text); };
exports.COVER_SYSTEM = [
    'You check a draft that a person writes against a list of topics. For each topic,',
    'say how much of it the draft tells the reader.',
    '',
    'Reply with one JSON object and no other text:',
    '{"topics": [{"id": "...", "state": "open|partly|covered|check", "evidence": "...", "detail": "..."}]}',
    '',
    '"open": the draft says nothing about the topic. "partly": the draft says some of it.',
    '"covered": the draft tells the reader what the topic needs. "check": the draft states a',
    'detail that contradicts a fact of the topic.',
    '',
    '"evidence" is an exact quote of the draft, copied character for character, 8 to 200',
    'characters, that shows the state. Give it for every state except "open". Without an',
    'exact quote, the state is "open".',
    '"detail" is for "partly" and "check". For "partly", at most 160 characters that name the',
    'part of the topic that the draft does not tell yet. Name only a fact that the draft lacks.',
    'If the draft holds every fact of the topic, the state is "covered". For "check", at most',
    '160 characters that name the detail to check. Never write a sentence that the person could',
    'copy into the draft.',
    '',
    "The line \"".concat(text_1.SCAFFOLD_MARK, "\" marks a block that the person did not write. It tells the"),
    'reader no fact. Do not say that the draft lacks a block; say what the person still has to',
    'write in their own words.',
    '',
    'Judge only the text that you get. Write no text for the person. Give one entry for each',
    'topic of the list.',
].join('\n');
var coverPrompt = function (brief, text) {
    return ["Topics:\n".concat(briefText(brief)), "Draft text (the person's own words):\n<<<\n".concat(clip(text), "\n>>>")].join('\n\n');
};
exports.coverPrompt = coverPrompt;
exports.REVIEW_SYSTEM = [
    'You read one paragraph of a draft that a person writes. You leave at most two short notes',
    'in the margin about how the paragraph is phrased, and you find names in the paragraph',
    'that a reader can follow to learn more.',
    '',
    'Reply with one JSON object and no other text:',
    '{"notes": [{"kind": "...", "text": "...", "quote": "...", "rephrase": "..."}], "links": [{"text": "...", "url": "..."}]}',
    '',
    '"notes" lists the phrasing problems of the paragraph, worst first, or [] when the',
    'paragraph reads well. Most paragraphs read well. Look for a long sentence, a run-on',
    'sentence, an awkward or unclear word, the passive voice, a vague term, and a claim that',
    'the reader cannot check.',
    '"kind" is one of: long, run-on, word, passive, vague, claim, other.',
    "\"text\" is at most ".concat(notes_1.NOTE_MAX, " characters on one line. It says what is wrong, for example \"This"),
    'sentence has two ideas." It never gives replacement words and never copies more than',
    "".concat(notes_1.QUOTE_WORDS, " words in a row from the paragraph."),
    "\"quote\" is the exact words of the paragraph that the note is about, 1 to ".concat(notes_1.QUOTE_WORDS, " words."),
    '"rephrase" is only for kind "long" or "run-on", for a sentence of 20 words or more. It is',
    'the whole sentence, written again as one sentence on one line, in the same facts and the',
    'same voice as the person, no longer than the original. It adds no fact, no link, and no',
    'markup, and it keeps each `code span` as it is. Leave "rephrase" out for every other kind.',
    '',
    "\"links\": the first mention of a name that has a home page, docs, or a source repository:",
    "software, a project, a product, a standard, or a file of the repository. \"text\" is the exact",
    "name, copied from the paragraph, 1 to ".concat(links_1.LINK_WORDS, " words. \"url\" is the official page, or for"),
    'a file of the repository its path from the list of files. Give only a URL that you know',
    "is correct. Give ".concat(links_1.LINK_MAX, " links or fewer, none in a name already linked, and [] when"),
    'there is nothing to link.',
    '',
    'When the prompt says "Notes: none", give "notes": [].',
].join('\n');
var reviewPrompt = function (input) {
    return [
        "File: ".concat(input.path),
        "Topics and facts of the repository:\n".concat(briefText(input.brief)),
        "Files of the repository:\n".concat(list(input.files)),
        "URLs that the research found:\n".concat(list(input.known.map(function (one) { return "".concat(one.text, ": ").concat(one.url); }))),
        "Names already linked:\n".concat(list(input.linked)),
        input.wantNotes ? 'Notes: up to two' : 'Notes: none',
        "Text before the paragraph:\n<<<\n".concat(input.before.slice(-2000), "\n>>>"),
        "Paragraph:\n<<<\n".concat(input.paragraph, "\n>>>"),
    ].join('\n\n');
};
exports.reviewPrompt = reviewPrompt;
var readNote = function (value) {
    if (typeof value !== 'object' || value === null)
        return undefined;
    var _a = value, text = _a.text, quote = _a.quote, kind = _a.kind, rephrase = _a.rephrase;
    if (typeof text !== 'string' || typeof quote !== 'string')
        return undefined;
    var note = { text: text, quote: quote };
    if (typeof kind === 'string' && notes_1.NOTE_KINDS.includes(kind))
        note.kind = kind;
    if (typeof rephrase === 'string')
        note.rephrase = rephrase;
    return note;
};
// Reads the model's reply to a review. Gives no notes and no links when
// the reply is not valid. A reply with one `note` instead of `notes` is
// read too.
var parseReview = function (reply) {
    var start = reply.indexOf('{');
    var end = reply.lastIndexOf('}');
    if (start < 0 || end <= start)
        return { notes: [], links: [] };
    var value;
    try {
        value = JSON.parse(reply.slice(start, end + 1));
    }
    catch (_a) {
        return { notes: [], links: [] };
    }
    var body = (typeof value === 'object' && value !== null ? value : {});
    var raw = Array.isArray(body.notes) ? body.notes : body.note === undefined ? [] : [body.note];
    var notes = raw.slice(0, notes_1.MAX_VISIBLE).map(readNote).filter(function (one) { return one !== undefined; });
    return { notes: notes, links: (0, links_1.readLinks)(body.links) };
};
exports.parseReview = parseReview;
exports.REWORK_SYSTEM = [
    'You read a doc that a person already wrote, and you check it against a list of topics. For',
    'each topic, say how much of it the doc tells the reader.',
    '',
    'Reply with one JSON object and no other text:',
    '{"topics": [{"id": "...", "state": "covered|partly|missing", "evidence": "...", "detail": "..."}]}',
    '',
    '"missing": the doc says nothing about the topic. "partly": the doc says some of it.',
    '"covered": the doc tells the reader what the topic needs. A section may cover a topic under',
    'a heading with another name, so read the text and not only the headings.',
    '',
    '"evidence" is an exact quote of the doc, copied character for character, 8 to 200',
    'characters, from the text under a heading, never from a heading line. Give it for "covered"',
    'and "partly". Without an exact quote, the state is "missing".',
    '"detail" is for "partly": at most 160 characters that name the part of the topic that the',
    'doc does not tell yet. Name only a fact that the doc lacks. Never write a sentence that the',
    'person could copy into the doc.',
    '',
    'Judge only the text that you get. Write no text for the person. Give one entry for each',
    'topic of the list.',
].join('\n');
var reworkPrompt = function (brief, ids, text) {
    return [
        "Topics:\n".concat(briefText(__assign(__assign({}, brief), { topics: brief.topics.filter(function (topic) { return ids.includes(topic.id); }) }))),
        "Doc text (the person's own words):\n<<<\n".concat(text.length > REWORK_TEXT_MAX ? text.slice(0, REWORK_TEXT_MAX) : text, "\n>>>"),
    ].join('\n\n');
};
exports.reworkPrompt = reworkPrompt;
