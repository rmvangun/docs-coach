"use strict";
// The brief: the list of topics that the main session builds from the
// repository and gives to the editor. This module checks its shape and
// builds the text blocks that the editor offers.
Object.defineProperty(exports, "__esModule", { value: true });
exports.insertionFor = exports.hasHeading = exports.missingParts = exports.mermaidBlock = exports.codeBlock = exports.isDrawnFrom = exports.diagramLabels = exports.isQuoted = exports.parseBrief = exports.slug = exports.MAX_CODE_CHARS = exports.MAX_CODE_LINES = exports.MAX_KNOWN_LINKS = exports.MAX_FACTS = exports.MAX_TOPICS = void 0;
var links_1 = require("./links");
var template_1 = require("./template");
exports.MAX_TOPICS = 12;
exports.MAX_FACTS = 6;
exports.MAX_KNOWN_LINKS = 40;
exports.MAX_CODE_LINES = 40;
exports.MAX_CODE_CHARS = 2000;
// The first word of a Mermaid diagram.
var DIAGRAM = /^(graph|flowchart|sequenceDiagram|classDiagram|stateDiagram(-v2)?|erDiagram|journey|gantt|pie|gitGraph|mindmap|timeline|quadrantChart|requirementDiagram|C4Context|C4Container|C4Component|C4Dynamic|C4Deployment|sankey-beta|xychart-beta|block-beta|architecture-beta)\b/;
var HEADING = /^#{1,4} \S.{0,78}$/;
var LANG = /^[a-z0-9+#-]{0,20}$/i;
var ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
var bad = function (reason) { return ({ isValid: false, reason: reason }); };
var isRecord = function (value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
};
// Turns a title into an id: lower case words joined with `-`.
var slug = function (title) {
    return title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
};
exports.slug = slug;
// Checks `input` and gives the brief that it describes. A topic without
// an `id` gets one from its title.
var parseBrief = function (input) {
    if (!isRecord(input) || !Array.isArray(input.topics))
        return bad('`brief.topics` must be a list.');
    var template;
    if (input.template !== undefined) {
        var checked = parseTemplate(input.template);
        if (typeof checked === 'string')
            return bad(checked);
        template = checked;
    }
    var links;
    if (input.links !== undefined) {
        if (!Array.isArray(input.links) || input.links.length > exports.MAX_KNOWN_LINKS) {
            return bad("`brief.links` must be a list of at most ".concat(exports.MAX_KNOWN_LINKS, " entries."));
        }
        var read = (0, links_1.readLinks)(input.links, exports.MAX_KNOWN_LINKS).filter(function (one) { return (0, links_1.isUrl)(one.url); });
        if (read.length !== input.links.length)
            return bad('`brief.links` must hold `text` (1 to 6 words) and an `https` `url`.');
        links = read;
    }
    if (input.topics.length === 0)
        return bad('`brief.topics` is empty.');
    if (input.topics.length > exports.MAX_TOPICS)
        return bad("`brief.topics` has more than ".concat(exports.MAX_TOPICS, " topics."));
    var topics = [];
    var _loop_1 = function (index, raw) {
        var at = "topic ".concat(index + 1);
        if (!isRecord(raw))
            return { value: bad("".concat(at, " is not an object.")) };
        var title = raw.title, source = raw.source, level = raw.level, facts = raw.facts, heading = raw.heading, code = raw.code, mermaid = raw.mermaid, ask = raw.ask;
        if (typeof title !== 'string' || title.trim() === '' || title.length > 80) {
            return { value: bad("".concat(at, ": `title` must be 1 to 80 characters.")) };
        }
        if (typeof source !== 'string' || source.trim() === '' || source.length > 300) {
            return { value: bad("".concat(at, ": `source` must be a file path.")) };
        }
        if (level !== 'required' && level !== 'suggested') {
            return { value: bad("".concat(at, ": `level` must be \"required\" or \"suggested\".")) };
        }
        var id = typeof raw.id === 'string' ? raw.id : (0, exports.slug)(title);
        if (!ID.test(id))
            return { value: bad("".concat(at, ": `id` must be lower case letters, digits, and \"-\".")) };
        if (topics.some(function (one) { return one.id === id; }))
            return { value: bad("".concat(at, ": the id \"").concat(id, "\" is not unique.")) };
        var found = { id: id, title: title.trim(), source: source.trim(), level: level, facts: [] };
        if (facts !== undefined) {
            if (!Array.isArray(facts) || facts.length > exports.MAX_FACTS || !facts.every(function (f) { return typeof f === 'string' && f.length <= 200; })) {
                return { value: bad("".concat(at, ": `facts` must be at most ").concat(exports.MAX_FACTS, " strings of 200 characters.")) };
            }
            found.facts = facts;
        }
        if (heading !== undefined) {
            if (typeof heading !== 'string' || !HEADING.test(heading)) {
                return { value: bad("".concat(at, ": `heading` must be one line such as \"## Install\" (levels 1 to 4).")) };
            }
            if (template !== undefined && template.headings.length > 0 && !template.headings.includes(heading)) {
                return { value: bad("".concat(at, ": `heading` \"").concat(heading, "\" is not a section of the template ").concat(template.source, ".")) };
            }
            found.heading = heading;
        }
        if (code !== undefined) {
            var checked = parseCode(code);
            if (typeof checked === 'string')
                return { value: bad("".concat(at, ": ").concat(checked)) };
            found.code = checked;
        }
        if (mermaid !== undefined) {
            var checked = parseMermaid(mermaid);
            if ('reason' in checked)
                return { value: bad("".concat(at, ": ").concat(checked.reason)) };
            if (template !== undefined && template.headings.length > 0) {
                if (found.heading === undefined || !template.diagrams.includes(found.heading)) {
                    return { value: bad("".concat(at, ": the template ").concat(template.source, " has no diagram in the section of this topic.")) };
                }
            }
            found.mermaid = checked.text;
        }
        if (ask !== undefined) {
            if (typeof ask !== 'string' || ask.length === 0 || ask.length > 200) {
                return { value: bad("".concat(at, ": `ask` must be 1 to 200 characters.")) };
            }
            found.ask = ask;
        }
        topics.push(found);
    };
    for (var _i = 0, _a = input.topics.entries(); _i < _a.length; _i++) {
        var _b = _a[_i], index = _b[0], raw = _b[1];
        var state_1 = _loop_1(index, raw);
        if (typeof state_1 === "object")
            return state_1.value;
    }
    if (template !== undefined && template.headings.length > 0)
        topics.sort(function (a, b) { return placeOf(template, a) - placeOf(template, b); });
    var brief = { topics: topics };
    if (template !== undefined)
        brief.template = template;
    if (links !== undefined && links.length > 0)
        brief.links = links;
    return { isValid: true, brief: brief };
};
exports.parseBrief = parseBrief;
// Where a topic goes in the template: the place of its header. A topic with
// no header of the template goes last. The sort is stable.
var placeOf = function (template, topic) {
    var at = topic.heading === undefined ? -1 : template.headings.indexOf(topic.heading);
    return at < 0 ? template.headings.length : at;
};
// The hooks module reads `headings` and `diagrams` from the file. A brief
// from the session may hold only `source`.
var parseTemplate = function (value) {
    var _a, _b;
    if (!isRecord(value) || typeof value.source !== 'string' || value.source.trim() === '' || value.source.length > 300) {
        return '`brief.template.source` must be a file path.';
    }
    var headings = (_a = value.headings) !== null && _a !== void 0 ? _a : [];
    var diagrams = (_b = value.diagrams) !== null && _b !== void 0 ? _b : [];
    var isList = function (list) {
        return Array.isArray(list) && list.length <= template_1.MAX_TEMPLATE_HEADINGS && list.every(function (one) { return typeof one === 'string' && HEADING.test(one); });
    };
    if (!isList(headings) || !isList(diagrams) || !diagrams.every(function (one) { return headings.includes(one); })) {
        return '`brief.template` has a list of headers that is not valid.';
    }
    return { source: value.source.trim(), headings: headings, diagrams: diagrams };
};
// Gives the text of the diagram, or the reason that it is not valid.
var parseMermaid = function (value) {
    if (typeof value !== 'string')
        return { reason: '`mermaid` must be a string.' };
    var text = value.replace(/\r\n/g, '\n').replace(/^\n+|\n+$/g, '');
    if (text.trim() === '')
        return { reason: '`mermaid` is empty.' };
    if (text.length > exports.MAX_CODE_CHARS || text.split('\n').length > exports.MAX_CODE_LINES) {
        return { reason: "`mermaid` is longer than ".concat(exports.MAX_CODE_LINES, " lines or ").concat(exports.MAX_CODE_CHARS, " characters.") };
    }
    if (text.includes('```') || text.includes('~~~'))
        return { reason: '`mermaid` has a code fence.' };
    var first = text.split('\n').find(function (line) { return line.trim() !== '' && !line.trim().startsWith('%%'); });
    if (first === undefined || !DIAGRAM.test(first.trim())) {
        return { reason: '`mermaid` does not start with a diagram type, such as `flowchart TD`.' };
    }
    return { text: text };
};
var parseCode = function (value) {
    if (!isRecord(value) || typeof value.text !== 'string')
        return '`code` must have a `text` string.';
    var lang = value.lang === undefined ? '' : value.lang;
    if (typeof lang !== 'string' || !LANG.test(lang))
        return '`code.lang` is not a language name.';
    var text = value.text.replace(/\r\n/g, '\n').replace(/\n+$/, '');
    if (text === '')
        return '`code.text` is empty.';
    if (text.length > exports.MAX_CODE_CHARS || text.split('\n').length > exports.MAX_CODE_LINES) {
        return "`code.text` is longer than ".concat(exports.MAX_CODE_LINES, " lines or ").concat(exports.MAX_CODE_CHARS, " characters.");
    }
    if (text.includes('```') || text.includes('~~~'))
        return '`code.text` has a code fence.';
    return { lang: lang, text: text };
};
var squash = function (text) { return text.replace(/\r\n/g, '\n'); };
// True when `code` is a verbatim part of `source`.
var isQuoted = function (code, source) {
    return code.trim() !== '' && squash(source).includes(squash(code));
};
exports.isQuoted = isQuoted;
// The words that a diagram shows: node and edge labels, quoted text, the
// names of the actors of a sequence diagram, and the text of its messages.
// An id with no label, such as `A` in `A --> B`, shows no word.
var diagramLabels = function (text) {
    var _a, _b, _c, _d, _e;
    var labels = [];
    var add = function (raw) {
        var label = raw === null || raw === void 0 ? void 0 : raw.replace(/<br\s*\/?>/gi, ' ').replace(/[\s"'`]+/g, ' ').trim();
        if (label !== undefined && label !== '')
            labels.push(label);
    };
    for (var _i = 0, _f = text.split('\n'); _i < _f.length; _i++) {
        var line = _f[_i];
        if (line.trim().startsWith('%%'))
            continue;
        for (var _g = 0, _h = line.matchAll(/"([^"]*)"|\[+([^\]]*)\]+|\(+([^)]*)\)+|\{+([^}]*)\}+|\|([^|]*)\|/g); _g < _h.length; _g++) {
            var found = _h[_g];
            add((_d = (_c = (_b = (_a = found[1]) !== null && _a !== void 0 ? _a : found[2]) !== null && _b !== void 0 ? _b : found[3]) !== null && _c !== void 0 ? _c : found[4]) !== null && _d !== void 0 ? _d : found[5]);
        }
        var actor = /^\s*(?:participant|actor)\s+(\S+)(?:\s+as\s+(.+))?$/.exec(line);
        if (actor !== null)
            add((_e = actor[2]) !== null && _e !== void 0 ? _e : actor[1]);
        var message = /^\s*\S+\s*(?:-->>|->>|--x|-x|--\)|-\)|-->|->)\s*[+-]?\S+\s*:\s*(.+)$/.exec(line);
        if (message !== null)
            add(message[1]);
    }
    return labels;
};
exports.diagramLabels = diagramLabels;
// True when each label of the diagram is a part of `source`, in any case.
var isDrawnFrom = function (diagram, source) {
    var base = squash(source).toLowerCase().replace(/\s+/g, ' ');
    return (0, exports.diagramLabels)(diagram).every(function (label) { return base.includes(label.toLowerCase()); });
};
exports.isDrawnFrom = isDrawnFrom;
var codeBlock = function (code) { return "```".concat(code.lang, "\n").concat(code.text, "\n```"); };
exports.codeBlock = codeBlock;
var mermaidBlock = function (text) { return "```mermaid\n".concat(text, "\n```"); };
exports.mermaidBlock = mermaidBlock;
// The parts of `topic` that `doc` does not hold yet.
var missingParts = function (topic, doc) {
    var parts = {};
    if (topic.heading !== undefined && !(0, exports.hasHeading)(doc, topic.heading))
        parts.heading = topic.heading;
    if (topic.mermaid !== undefined && !doc.includes(topic.mermaid))
        parts.mermaid = (0, exports.mermaidBlock)(topic.mermaid);
    if (topic.code !== undefined && !doc.includes(topic.code.text))
        parts.code = (0, exports.codeBlock)(topic.code);
    return parts;
};
exports.missingParts = missingParts;
// True when a line of `doc` is `heading`, in the same level and words.
var hasHeading = function (doc, heading) {
    return doc.split('\n').some(function (line) { return line.trim() === heading.trim(); });
};
exports.hasHeading = hasHeading;
// The text that the editor puts at the end of `doc` for `parts`. It adds
// the blank lines that keep the block apart from the text above.
var insertionFor = function (doc, parts) {
    var blocks = [parts.heading, parts.mermaid, parts.code].filter(function (one) { return one !== undefined; });
    if (blocks.length === 0)
        return '';
    var body = blocks.join('\n\n') + '\n';
    if (doc === '')
        return body;
    if (doc.endsWith('\n\n'))
        return body;
    return (doc.endsWith('\n') ? '\n' : '\n\n') + body;
};
exports.insertionFor = insertionFor;
