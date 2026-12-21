"use strict";
// The languages that the editor colors inside a fenced code block, and the
// colors. The editor page is one file, so each language is in the bundle.
// A fence with another language name shows as plain code.
Object.defineProperty(exports, "__esModule", { value: true });
exports.codeColors = exports.markdownLanguage = exports.languageFor = void 0;
var lang_css_1 = require("@codemirror/lang-css");
var lang_go_1 = require("@codemirror/lang-go");
var lang_html_1 = require("@codemirror/lang-html");
var lang_javascript_1 = require("@codemirror/lang-javascript");
var lang_json_1 = require("@codemirror/lang-json");
var lang_python_1 = require("@codemirror/lang-python");
var lang_yaml_1 = require("@codemirror/lang-yaml");
var lang_markdown_1 = require("@codemirror/lang-markdown");
var language_1 = require("@codemirror/language");
var shell_1 = require("@codemirror/legacy-modes/mode/shell");
var toml_1 = require("@codemirror/legacy-modes/mode/toml");
var markdown_1 = require("@lezer/markdown");
var highlight_1 = require("@lezer/highlight");
var described = [
    language_1.LanguageDescription.of({ name: 'JavaScript', alias: ['js', 'jsx', 'mjs', 'cjs'], support: (0, lang_javascript_1.javascript)({ jsx: true }) }),
    language_1.LanguageDescription.of({ name: 'TypeScript', alias: ['ts', 'tsx'], support: (0, lang_javascript_1.javascript)({ jsx: true, typescript: true }) }),
    language_1.LanguageDescription.of({ name: 'JSON', alias: ['jsonc'], support: (0, lang_json_1.json)() }),
    language_1.LanguageDescription.of({ name: 'YAML', alias: ['yml'], support: (0, lang_yaml_1.yaml)() }),
    language_1.LanguageDescription.of({ name: 'Python', alias: ['py'], support: (0, lang_python_1.python)() }),
    language_1.LanguageDescription.of({ name: 'Go', alias: ['golang'], support: (0, lang_go_1.go)() }),
    language_1.LanguageDescription.of({ name: 'CSS', support: (0, lang_css_1.css)() }),
    language_1.LanguageDescription.of({ name: 'HTML', alias: ['xml', 'svg'], support: (0, lang_html_1.html)() }),
    language_1.LanguageDescription.of({ name: 'Shell', alias: ['sh', 'bash', 'zsh', 'console'], support: new language_1.LanguageSupport(language_1.StreamLanguage.define(shell_1.shell)) }),
    language_1.LanguageDescription.of({ name: 'TOML', support: new language_1.LanguageSupport(language_1.StreamLanguage.define(toml_1.toml)) }),
];
// Gives the language for the info string of a fence, such as `ts` or
// `bash {title="x"}`, or undefined when the editor has none.
var languageFor = function (info) {
    var _a, _b, _c;
    var name = (_b = (_a = info.trim().split(/[\s{]/, 1)[0]) === null || _a === void 0 ? void 0 : _a.toLowerCase()) !== null && _b !== void 0 ? _b : '';
    if (name === '')
        return undefined;
    var found = language_1.LanguageDescription.matchLanguageName(described, name, false);
    return (_c = found === null || found === void 0 ? void 0 : found.support) === null || _c === void 0 ? void 0 : _c.language;
};
exports.languageFor = languageFor;
// The markdown language of the editor: GitHub style lists, strikethrough and
// links, with the languages above inside fenced code.
var markdownLanguage = function () { return (0, lang_markdown_1.markdown)({ extensions: [markdown_1.GFM], codeLanguages: function (info) { var _a; return (_a = (0, exports.languageFor)(info)) !== null && _a !== void 0 ? _a : null; } }); };
exports.markdownLanguage = markdownLanguage;
// The colors come from the CSS variables of the page, so that the light and
// the dark palette each have their own.
exports.codeColors = language_1.HighlightStyle.define([
    { tag: [highlight_1.tags.keyword, highlight_1.tags.controlKeyword, highlight_1.tags.operatorKeyword, highlight_1.tags.definitionKeyword, highlight_1.tags.moduleKeyword, highlight_1.tags.modifier, highlight_1.tags.tagName], color: 'var(--syn-keyword)' },
    { tag: [highlight_1.tags.string, highlight_1.tags.special(highlight_1.tags.string), highlight_1.tags.regexp, highlight_1.tags.attributeValue], color: 'var(--syn-string)' },
    { tag: [highlight_1.tags.number, highlight_1.tags.bool, highlight_1.tags.null, highlight_1.tags.atom, highlight_1.tags.self], color: 'var(--syn-number)' },
    { tag: [highlight_1.tags.comment, highlight_1.tags.lineComment, highlight_1.tags.blockComment, highlight_1.tags.docComment, highlight_1.tags.meta], color: 'var(--syn-comment)', fontStyle: 'italic' },
    { tag: [highlight_1.tags.function(highlight_1.tags.variableName), highlight_1.tags.function(highlight_1.tags.propertyName), highlight_1.tags.definition(highlight_1.tags.variableName)], color: 'var(--syn-function)' },
    { tag: [highlight_1.tags.typeName, highlight_1.tags.className, highlight_1.tags.namespace, highlight_1.tags.propertyName, highlight_1.tags.attributeName], color: 'var(--syn-type)' },
    { tag: [highlight_1.tags.operator, highlight_1.tags.punctuation, highlight_1.tags.bracket, highlight_1.tags.angleBracket], color: 'var(--syn-punct)' },
    { tag: highlight_1.tags.invalid, color: 'var(--warn)' },
]);
