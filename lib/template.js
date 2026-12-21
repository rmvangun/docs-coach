"use strict";
// The template: an example doc of the repository that the new doc follows.
// This module reads the section headers of the example, in order, and
// finds the sections that hold a Mermaid diagram.
Object.defineProperty(exports, "__esModule", { value: true });
exports.readTemplate = exports.MAX_TEMPLATE_HEADINGS = void 0;
exports.MAX_TEMPLATE_HEADINGS = 40;
var HEADING = /^(#{2,4}) \S.{0,77}$/;
var FENCE = /^\s{0,3}(```+|~~~+)\s*([A-Za-z0-9+#-]*)/;
// Gives the template that `text` describes. A header inside a fenced code
// block does not count. A level 1 header is the title of the example, and
// the new doc has its own title, so it does not count either. A section
// holds a diagram when a `mermaid` fence is in it or in one of its
// subsections.
var readTemplate = function (source, text) {
    var _a, _b;
    var found = [];
    var fence;
    for (var _i = 0, _c = text.replace(/\r\n/g, '\n').split('\n'); _i < _c.length; _i++) {
        var line = _c[_i];
        var mark = FENCE.exec(line);
        if (fence !== undefined) {
            if ((mark === null || mark === void 0 ? void 0 : mark[1]) !== undefined && mark[1][0] === fence[0] && mark[1].length >= fence.length)
                fence = undefined;
            continue;
        }
        if ((mark === null || mark === void 0 ? void 0 : mark[1]) !== undefined) {
            fence = mark[1];
            if (((_a = mark[2]) === null || _a === void 0 ? void 0 : _a.toLowerCase()) === 'mermaid') {
                var level = (_b = found.at(-1)) === null || _b === void 0 ? void 0 : _b.level;
                for (var i = found.length - 1; i >= 0 && level !== undefined; i--) {
                    var one = found[i];
                    if (one.level <= level) {
                        one.isDiagram = true;
                        level = one.level - 1;
                    }
                }
            }
            continue;
        }
        var heading = HEADING.exec(line.trimEnd());
        if ((heading === null || heading === void 0 ? void 0 : heading[1]) !== undefined && found.length < exports.MAX_TEMPLATE_HEADINGS) {
            found.push({ heading: line.trimEnd(), level: heading[1].length, isDiagram: false });
        }
    }
    return {
        source: source,
        headings: found.map(function (one) { return one.heading; }),
        diagrams: found.filter(function (one) { return one.isDiagram; }).map(function (one) { return one.heading; }),
    };
};
exports.readTemplate = readTemplate;
