"use strict";
// The live preview: the editor shows headings, bold, italics, inline code,
// links, lists, quotes, code blocks and Mermaid diagrams as formatted text.
// It is display only. It reads the syntax tree and puts decorations on the
// text; no decoration, widget, or click changes the document. A mark of the
// markdown (`##`, `**`, a backtick, the URL of a link) is hidden on each
// line except the lines of the selection. A closed `mermaid` fence is a
// diagram while the selection is outside it.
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
exports.preview = exports.describePreview = exports.previewField = exports.diagramsOf = exports.ghostDom = exports.colorCode = exports.ghostParts = exports.revealSpec = exports.diagramBox = exports.paletteOf = exports.themeField = exports.setTheme = void 0;
var language_1 = require("@codemirror/language");
var state_1 = require("@codemirror/state");
var view_1 = require("@codemirror/view");
var highlight_1 = require("@lezer/highlight");
var diagram_1 = require("./diagram");
var languages_1 = require("./languages");
// ---- the theme: the diagrams follow the light or dark palette ------------
exports.setTheme = state_1.StateEffect.define();
exports.themeField = state_1.StateField.define({
    create: function () { return 'light'; },
    update: function (theme, tr) {
        for (var _i = 0, _a = tr.effects; _i < _a.length; _i++) {
            var effect = _a[_i];
            if (effect.is(exports.setTheme))
                return effect.value;
        }
        return theme;
    },
});
// Reads the page colors for the diagrams. It needs the DOM.
var paletteOf = function () {
    var style = getComputedStyle(document.documentElement);
    var read = function (name, fallback) { return style.getPropertyValue(name).trim() || fallback; };
    return {
        bg: read('--bg', '#ffffff'),
        surface: read('--surface', '#f2efe9'),
        text: read('--text', '#000000'),
        muted: read('--muted', '#666666'),
        line: read('--line', '#cccccc'),
        accent: read('--accent', '#a85f17'),
        font: read('--ui', 'sans-serif'),
    };
};
exports.paletteOf = paletteOf;
// ---- the widgets ---------------------------------------------------------
var el = function (tag, className, text) {
    var node = document.createElement(tag);
    node.className = className;
    if (text !== undefined)
        node.textContent = text;
    return node;
};
// Fills `box` with the diagram, or with the source and a short error.
var showOutcome = function (box, source, outcome) {
    box.replaceChildren();
    if (outcome.isOk) {
        box.className = 'wc-diagram';
        // Mermaid returns SVG that it has sanitized at the strict level.
        box.innerHTML = outcome.svg;
        return;
    }
    box.className = 'wc-diagram wc-diagram-error';
    var code = el('pre', 'wc-diagram-source');
    code.textContent = source;
    box.append(code, el('div', 'wc-diagram-message', "This diagram did not render. ".concat(outcome.error)));
};
// Builds the box for a diagram, and fills it when the render is done.
var diagramBox = function (source, theme, after) {
    var box = el('div', 'wc-diagram wc-diagram-wait', 'Drawing the diagram...');
    void (0, diagram_1.diagramFor)(source, theme, (0, exports.paletteOf)()).then(function (outcome) {
        showOutcome(box, source, outcome);
        after === null || after === void 0 ? void 0 : after();
    });
    return box;
};
exports.diagramBox = diagramBox;
// Where the selection goes when the person clicks a diagram. It changes no text.
var revealSpec = function (at) { return ({ selection: { anchor: at }, scrollIntoView: true }); };
exports.revealSpec = revealSpec;
var DiagramWidget = /** @class */ (function (_super) {
    __extends(DiagramWidget, _super);
    function DiagramWidget(source, theme) {
        var _this = _super.call(this) || this;
        _this.source = source;
        _this.theme = theme;
        return _this;
    }
    DiagramWidget.prototype.eq = function (other) {
        return other.source === this.source && other.theme === this.theme;
    };
    Object.defineProperty(DiagramWidget.prototype, "estimatedHeight", {
        get: function () {
            return 180;
        },
        enumerable: false,
        configurable: true
    });
    DiagramWidget.prototype.toDOM = function (view) {
        var box = (0, exports.diagramBox)(this.source, this.theme, function () { return view.requestMeasure(); });
        box.title = 'Click to edit the diagram';
        box.addEventListener('mousedown', function (event) {
            event.preventDefault();
            view.dispatch((0, exports.revealSpec)(view.posAtDOM(box)));
            view.focus();
        });
        return box;
    };
    DiagramWidget.prototype.ignoreEvent = function () {
        return true;
    };
    return DiagramWidget;
}(view_1.WidgetType));
var BulletWidget = /** @class */ (function (_super) {
    __extends(BulletWidget, _super);
    function BulletWidget() {
        return _super !== null && _super.apply(this, arguments) || this;
    }
    BulletWidget.prototype.eq = function () {
        return true;
    };
    BulletWidget.prototype.toDOM = function () {
        return el('span', 'wc-bullet', '•');
    };
    return BulletWidget;
}(view_1.WidgetType));
var CheckWidget = /** @class */ (function (_super) {
    __extends(CheckWidget, _super);
    function CheckWidget(isDone) {
        var _this = _super.call(this) || this;
        _this.isDone = isDone;
        return _this;
    }
    CheckWidget.prototype.eq = function (other) {
        return other.isDone === this.isDone;
    };
    CheckWidget.prototype.toDOM = function () {
        return el('span', this.isDone ? 'wc-check wc-check-done' : 'wc-check', this.isDone ? '☑' : '☐');
    };
    return CheckWidget;
}(view_1.WidgetType));
// Splits the text of a ghost block into headings, fenced blocks and plain text.
var ghostParts = function (text) {
    var _a, _b, _c, _d, _e, _f, _g;
    var parts = [];
    var lines = text.replace(/^\n+/, '').replace(/\n+$/, '').split('\n');
    var at = 0;
    while (at < lines.length) {
        var line_1 = (_a = lines[at]) !== null && _a !== void 0 ? _a : '';
        var fence = /^(`{3,}|~{3,})\s*([^\s`]*)/.exec(line_1);
        if (fence !== null) {
            var body = [];
            at += 1;
            while (at < lines.length && !((_b = lines[at]) !== null && _b !== void 0 ? _b : '').startsWith((_c = fence[1]) !== null && _c !== void 0 ? _c : '```')) {
                body.push((_d = lines[at]) !== null && _d !== void 0 ? _d : '');
                at += 1;
            }
            at += 1;
            var lang = ((_e = fence[2]) !== null && _e !== void 0 ? _e : '').toLowerCase();
            parts.push(lang === 'mermaid' ? { kind: 'mermaid', text: body.join('\n') } : { kind: 'code', lang: lang, text: body.join('\n') });
            continue;
        }
        var heading = /^(#{1,6})\s+(.*)$/.exec(line_1);
        if (heading !== null)
            parts.push({ kind: 'heading', level: ((_f = heading[1]) !== null && _f !== void 0 ? _f : '#').length, text: (_g = heading[2]) !== null && _g !== void 0 ? _g : '' });
        else if (line_1.trim() !== '')
            parts.push({ kind: 'text', text: line_1 });
        at += 1;
    }
    return parts;
};
exports.ghostParts = ghostParts;
// Colors `code` with the language of the fence, into `into`.
var colorCode = function (into, code, lang) {
    var language = (0, languages_1.languageFor)(lang);
    if (language === undefined) {
        into.textContent = code;
        return;
    }
    var tree = language.parser.parse(code);
    (0, highlight_1.highlightCode)(code, tree, languages_1.codeColors, function (piece, classes) {
        if (classes === '')
            into.append(document.createTextNode(piece));
        else {
            var span = el('span', classes);
            span.textContent = piece;
            into.append(span);
        }
    }, function () { return into.append(document.createTextNode('\n')); });
};
exports.colorCode = colorCode;
// Builds the formatted form of the text of a ghost block.
var ghostDom = function (text, theme, after) {
    var root = el('div', 'wc-ghost-body');
    for (var _i = 0, _a = (0, exports.ghostParts)(text); _i < _a.length; _i++) {
        var part = _a[_i];
        if (part.kind === 'heading')
            root.append(el('div', "wc-h".concat(part.level), part.text));
        else if (part.kind === 'text')
            root.append(el('div', 'wc-ghost-text', part.text));
        else if (part.kind === 'mermaid')
            root.append((0, exports.diagramBox)(part.text, theme, after));
        else {
            var pre = el('pre', 'wc-codeblock-ghost');
            (0, exports.colorCode)(pre, part.text, part.lang);
            root.append(pre);
        }
    }
    return root;
};
exports.ghostDom = ghostDom;
var hide = view_1.Decoration.replace({ wcKind: 'hidden' });
var shown = view_1.Decoration.mark({ class: 'wc-mark', wcKind: 'shown' });
var line = function (classes) { return view_1.Decoration.line({ class: classes, wcKind: 'line' }); };
// The numbers of the lines that the selection touches.
var caretLines = function (state) {
    var lines = new Set();
    for (var _i = 0, _a = state.selection.ranges; _i < _a.length; _i++) {
        var range = _a[_i];
        var first = state.doc.lineAt(range.from).number;
        var last = state.doc.lineAt(range.to).number;
        for (var number = first; number <= last; number += 1)
            lines.add(number);
    }
    return lines;
};
var childrenOf = function (node) {
    var found = [];
    for (var child = node.firstChild; child !== null; child = child.nextSibling)
        found.push(child);
    return found;
};
var diagramOf = function (state, node) {
    var _a;
    if (((_a = node.parent) === null || _a === void 0 ? void 0 : _a.name) !== 'Document')
        return undefined;
    var kids = childrenOf(node);
    var info = kids.find(function (one) { return one.name === 'CodeInfo'; });
    if (info === undefined || state.doc.sliceString(info.from, info.to).trim().toLowerCase() !== 'mermaid')
        return undefined;
    if (kids.filter(function (one) { return one.name === 'CodeMark'; }).length < 2)
        return undefined;
    var text = kids.find(function (one) { return one.name === 'CodeText'; });
    var first = state.doc.lineAt(node.from);
    var last = state.doc.lineAt(node.to);
    return {
        from: first.from,
        to: last.to,
        source: text === undefined ? '' : state.doc.sliceString(text.from, text.to),
        firstLine: first.number,
        lastLine: last.number,
    };
};
// Gives the diagrams that the draft holds.
var diagramsOf = function (state) {
    var _a;
    var found = [];
    var tree = (_a = (0, language_1.ensureSyntaxTree)(state, state.doc.length, 50)) !== null && _a !== void 0 ? _a : (0, language_1.syntaxTree)(state);
    tree.iterate({
        enter: function (node) {
            if (node.name !== 'FencedCode')
                return undefined;
            var block = diagramOf(state, node.node);
            if (block !== undefined)
                found.push(block);
            return false;
        },
    });
    return found;
};
exports.diagramsOf = diagramsOf;
var build = function (state) {
    var _a;
    var pieces = [];
    var doc = state.doc;
    var active = caretLines(state);
    var theme = state.field(exports.themeField);
    var isShown = function (at) { return active.has(doc.lineAt(at).number); };
    var classesOf = new Map();
    var addLine = function (number, classes) {
        var _a;
        classesOf.set(number, __spreadArray(__spreadArray([], ((_a = classesOf.get(number)) !== null && _a !== void 0 ? _a : []), true), [classes], false));
    };
    var addLines = function (from, to, classes) {
        for (var number = doc.lineAt(from).number; number <= doc.lineAt(to).number; number += 1)
            addLine(number, classes);
    };
    var range = function (from, to, deco) {
        if (to > from)
            pieces.push({ from: from, to: to, deco: deco });
    };
    // A mark of the markdown: hidden, or muted on the lines of the selection.
    var mark = function (from, to) { return range(from, to, isShown(from) ? shown : hide); };
    var space = function (to) { return (doc.sliceString(to, to + 1) === ' ' ? to + 1 : to); };
    var skipped = [];
    var _loop_1 = function (block) {
        var isOpen = __spreadArray([], active, true).some(function (number) { return number >= block.firstLine && number <= block.lastLine; });
        if (isOpen)
            return "continue";
        skipped.push(block);
        pieces.push({ from: block.from, to: block.to, deco: view_1.Decoration.replace({ widget: new DiagramWidget(block.source, theme), block: true, wcKind: 'diagram' }) });
    };
    for (var _i = 0, _b = (0, exports.diagramsOf)(state); _i < _b.length; _i++) {
        var block = _b[_i];
        _loop_1(block);
    }
    var isInDiagram = function (at) { return skipped.some(function (block) { return at >= block.from && at <= block.to; }); };
    var tree = (_a = (0, language_1.ensureSyntaxTree)(state, doc.length, 50)) !== null && _a !== void 0 ? _a : (0, language_1.syntaxTree)(state);
    tree.iterate({
        enter: function (ref) {
            var _a, _b, _c, _d, _e, _f;
            if (isInDiagram(ref.from))
                return false;
            var node = ref.node;
            var name = ref.name;
            var heading = /^ATXHeading([1-6])$/.exec(name);
            if (heading !== null) {
                addLine(doc.lineAt(ref.from).number, "wc-h".concat(heading[1]));
                var marks = childrenOf(node).filter(function (one) { return one.name === 'HeaderMark'; });
                marks.forEach(function (one, index) {
                    if (index === 0)
                        mark(one.from, space(one.to));
                    else
                        mark(doc.sliceString(one.from - 1, one.from) === ' ' ? one.from - 1 : one.from, one.to);
                });
                return undefined;
            }
            var setext = /^SetextHeading([12])$/.exec(name);
            if (setext !== null) {
                addLine(doc.lineAt(ref.from).number, "wc-h".concat(setext[1]));
                addLine(doc.lineAt(ref.to).number, 'wc-setext-mark');
                return undefined;
            }
            switch (name) {
                case 'Emphasis':
                    range(ref.from, ref.to, view_1.Decoration.mark({ class: 'wc-em' }));
                    break;
                case 'StrongEmphasis':
                    range(ref.from, ref.to, view_1.Decoration.mark({ class: 'wc-strong' }));
                    break;
                case 'Strikethrough':
                    range(ref.from, ref.to, view_1.Decoration.mark({ class: 'wc-strike' }));
                    break;
                case 'EmphasisMark':
                case 'StrikethroughMark':
                    mark(ref.from, ref.to);
                    break;
                case 'InlineCode':
                    range(ref.from, ref.to, view_1.Decoration.mark({ class: 'wc-inline-code' }));
                    break;
                case 'CodeMark':
                    if (((_a = node.parent) === null || _a === void 0 ? void 0 : _a.name) === 'InlineCode')
                        mark(ref.from, ref.to);
                    break;
                case 'Link': {
                    var kids = childrenOf(node);
                    var marks = kids.filter(function (one) { return one.name === 'LinkMark'; });
                    var hasTarget = kids.some(function (one) { return one.name === 'URL' || one.name === 'LinkLabel'; });
                    var open_1 = marks[0];
                    var close_1 = marks[1];
                    if (!hasTarget || open_1 === undefined || close_1 === undefined)
                        break;
                    range(open_1.to, close_1.from, view_1.Decoration.mark({ class: 'wc-link' }));
                    mark(open_1.from, open_1.to);
                    mark(close_1.from, ref.to);
                    break;
                }
                case 'Autolink':
                    range(ref.from, ref.to, view_1.Decoration.mark({ class: 'wc-link' }));
                    for (var _i = 0, _g = childrenOf(node); _i < _g.length; _i++) {
                        var one = _g[_i];
                        if (one.name === 'LinkMark')
                            mark(one.from, one.to);
                    }
                    return false;
                case 'URL':
                    if (((_b = node.parent) === null || _b === void 0 ? void 0 : _b.name) === 'Paragraph' || ((_c = node.parent) === null || _c === void 0 ? void 0 : _c.name) === 'Document')
                        range(ref.from, ref.to, view_1.Decoration.mark({ class: 'wc-link' }));
                    break;
                case 'ListMark':
                    if (((_e = (_d = node.parent) === null || _d === void 0 ? void 0 : _d.parent) === null || _e === void 0 ? void 0 : _e.name) === 'BulletList') {
                        if (isShown(ref.from))
                            range(ref.from, ref.to, shown);
                        else if (((_f = node.nextSibling) === null || _f === void 0 ? void 0 : _f.name) === 'Task')
                            range(ref.from, ref.to, hide);
                        else
                            range(ref.from, ref.to, view_1.Decoration.replace({ widget: new BulletWidget(), wcKind: 'bullet' }));
                    }
                    else
                        range(ref.from, ref.to, view_1.Decoration.mark({ class: 'wc-list-number' }));
                    break;
                case 'TaskMarker': {
                    var isDone = /x/i.test(doc.sliceString(ref.from, ref.to));
                    if (isShown(ref.from))
                        range(ref.from, ref.to, shown);
                    else
                        range(ref.from, ref.to, view_1.Decoration.replace({ widget: new CheckWidget(isDone), wcKind: 'check' }));
                    break;
                }
                case 'Blockquote':
                    addLines(ref.from, ref.to, 'wc-quote');
                    break;
                case 'QuoteMark':
                    mark(ref.from, space(ref.to));
                    break;
                case 'HorizontalRule':
                    addLine(doc.lineAt(ref.from).number, 'wc-hr');
                    mark(ref.from, ref.to);
                    break;
                case 'FencedCode': {
                    var first = doc.lineAt(ref.from).number;
                    var last = doc.lineAt(ref.to).number;
                    var closed_1 = childrenOf(node).filter(function (one) { return one.name === 'CodeMark'; }).length >= 2;
                    for (var number = first; number <= last; number += 1) {
                        var isFence = number === first || (closed_1 && number === last);
                        addLine(number, isFence ? 'wc-codeblock wc-fence' : 'wc-codeblock');
                    }
                    break;
                }
                case 'CodeBlock':
                    addLines(ref.from, ref.to, 'wc-codeblock');
                    break;
                default:
                    break;
            }
            return undefined;
        },
    });
    for (var _c = 0, classesOf_1 = classesOf; _c < classesOf_1.length; _c++) {
        var _d = classesOf_1[_c], number = _d[0], classes = _d[1];
        var at = doc.line(number).from;
        if (!isInDiagram(at))
            pieces.push({ from: at, to: at, deco: line(classes.join(' ')) });
    }
    var ranges = pieces.map(function (one) { return one.deco.range(one.from, one.to); });
    return view_1.Decoration.set(ranges, true);
};
exports.previewField = state_1.StateField.define({
    create: function (state) { return build(state); },
    update: function (old, tr) {
        var treeChanged = (0, language_1.syntaxTree)(tr.state) !== (0, language_1.syntaxTree)(tr.startState);
        if (tr.docChanged || tr.selection !== undefined || tr.effects.length > 0 || treeChanged)
            return build(tr.state);
        return old;
    },
    provide: function (field) { return view_1.EditorView.decorations.from(field); },
});
// Lists what the preview does, for a test: each decoration with its kind and
// the text of its range.
var describePreview = function (state) {
    var _a, _b;
    var found = [];
    var cursor = state.field(exports.previewField).iter();
    while (cursor.value !== null) {
        var spec = cursor.value.spec;
        found.push({
            kind: (_a = spec.wcKind) !== null && _a !== void 0 ? _a : 'mark',
            from: cursor.from,
            to: cursor.to,
            text: state.doc.sliceString(cursor.from, cursor.to),
            classes: (_b = spec.class) !== null && _b !== void 0 ? _b : '',
        });
        cursor.next();
    }
    return found;
};
exports.describePreview = describePreview;
exports.preview = [exports.themeField, exports.previewField];
