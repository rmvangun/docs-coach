"use strict";
// Scaffolding: a section header, a Mermaid diagram, or a block of code that
// the repository holds, offered as a ghost block at the end of the draft. The person
// accepts it with one key, and it goes in as one change.
Object.defineProperty(exports, "__esModule", { value: true });
exports.offerText = exports.offerFor = void 0;
var brief_1 = require("./brief");
// Gives the offer for `topic` in `doc`, or undefined when the draft holds
// all parts of it already.
var offerFor = function (topic, doc) {
    if (topic === undefined)
        return undefined;
    var parts = (0, brief_1.missingParts)(topic, doc);
    return Object.keys(parts).length === 0 ? undefined : { topicId: topic.id, parts: parts };
};
exports.offerFor = offerFor;
// Gives the text that the accept key adds at the end of `doc`.
var offerText = function (offer, doc) { return (0, brief_1.insertionFor)(doc, offer.parts); };
exports.offerText = offerText;
