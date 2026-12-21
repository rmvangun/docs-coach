"use strict";
// The draft of one document, kept on disk. There is one file for each
// document, named from the path of the document, so that two documents
// never share a draft. The draft file is a copy that lets the person leave
// and come back. It is never the document file: only a save writes that.
Object.defineProperty(exports, "__esModule", { value: true });
exports.writeDraft = exports.readDraft = exports.draftFile = void 0;
var node_fs_1 = require("node:fs");
var node_path_1 = require("node:path");
var draft_1 = require("../../lib/draft");
var paths_1 = require("../../lib/paths");
var draftFile = function (dir, abs) { return node_path_1.default.join(dir, 'docs', "".concat((0, paths_1.draftName)(abs), ".json")); };
exports.draftFile = draftFile;
var isDraft = function (value) {
    if (typeof value !== 'object' || value === null)
        return false;
    var draft = value;
    return (typeof draft.abs === 'string' &&
        typeof draft.baseHash === 'string' &&
        typeof draft.text === 'string' &&
        Array.isArray(draft.statuses) &&
        Array.isArray(draft.skippedQuestions) &&
        Array.isArray(draft.tried));
};
// Reads the draft of a document. Gives undefined when there is none, when
// it is damaged, or when the document file changed since the draft began.
var readDraft = function (dir, abs, fileText) {
    try {
        var value = JSON.parse(node_fs_1.default.readFileSync((0, exports.draftFile)(dir, abs), 'utf8'));
        if (!isDraft(value) || value.abs !== abs)
            return undefined;
        return (0, draft_1.isFresh)(value, fileText) ? value : undefined;
    }
    catch (_a) {
        return undefined;
    }
};
exports.readDraft = readDraft;
var writeDraft = function (dir, draft) {
    var file = (0, exports.draftFile)(dir, draft.abs);
    node_fs_1.default.mkdirSync(node_path_1.default.dirname(file), { recursive: true });
    var temp = "".concat(file, ".tmp");
    node_fs_1.default.writeFileSync(temp, JSON.stringify(draft));
    node_fs_1.default.renameSync(temp, file);
};
exports.writeDraft = writeDraft;
