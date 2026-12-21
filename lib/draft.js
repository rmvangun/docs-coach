"use strict";
// The draft of one document: the text in the editor and the coverage state
// of each topic. The editor server keeps it, and `src/server/store.ts`
// writes it to disk.
Object.defineProperty(exports, "__esModule", { value: true });
exports.startDraft = exports.isFresh = void 0;
var coverage_1 = require("./coverage");
var paths_1 = require("./paths");
// Tells if the document file has the same text as when the draft began.
var isFresh = function (draft, fileText) { return draft.baseHash === (0, paths_1.hashText)(fileText !== null && fileText !== void 0 ? fileText : ''); };
exports.isFresh = isFresh;
// Makes the draft that the editor opens with. It keeps `kept` only when the
// file did not change since `kept` began. When the file changed outside the
// editor, the draft starts again from the file: the statuses, the skipped
// topics, and the scaffolds of the old text do not apply to the new text.
var startDraft = function (abs, brief, fileText, kept) {
    var _a, _b, _c, _d, _e, _f;
    var base = kept !== undefined && (0, exports.isFresh)(kept, fileText) ? kept : undefined;
    var text = (_b = (_a = base === null || base === void 0 ? void 0 : base.text) !== null && _a !== void 0 ? _a : fileText) !== null && _b !== void 0 ? _b : '';
    return {
        abs: abs,
        baseHash: (0, paths_1.hashText)(fileText !== null && fileText !== void 0 ? fileText : ''),
        text: text,
        brief: brief,
        statuses: (0, coverage_1.markHeadings)((0, coverage_1.initStatuses)(brief, (_c = base === null || base === void 0 ? void 0 : base.statuses) !== null && _c !== void 0 ? _c : []), brief, text),
        skippedQuestions: (_d = base === null || base === void 0 ? void 0 : base.skippedQuestions) !== null && _d !== void 0 ? _d : [],
        tried: (_e = base === null || base === void 0 ? void 0 : base.tried) !== null && _e !== void 0 ? _e : [],
        scaffolds: (_f = base === null || base === void 0 ? void 0 : base.scaffolds) !== null && _f !== void 0 ? _f : [],
    };
};
exports.startDraft = startDraft;
