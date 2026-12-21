"use strict";
// Renders a Mermaid block to SVG. The page loads `mermaid.js` from the
// server on the first render, so a draft with no Mermaid block never pays
// for it. Rendering
// reads the source and returns text; it never touches the document.
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.diagramFor = exports.renderDiagram = exports.clearDiagramCache = exports.configFor = exports.shortError = exports.loadMermaid = void 0;
var chunks_1 = require("./chunks");
var loadMermaid = function () { return __awaiter(void 0, void 0, void 0, function () { return __generator(this, function (_a) {
    switch (_a.label) {
        case 0: return [4 /*yield*/, (0, chunks_1.importAsset)('mermaid.js')];
        case 1: return [2 /*return*/, (_a.sent()).default
            // Gives the one-line error to show under the source.
        ];
    }
}); }); };
exports.loadMermaid = loadMermaid;
// Gives the one-line error to show under the source.
var shortError = function (error) {
    var _a;
    var text = error instanceof Error ? error.message : String(error);
    var first = (_a = text.split('\n').find(function (line) { return line.trim() !== ''; })) !== null && _a !== void 0 ? _a : '';
    var one = first.replace(/\s+/g, ' ').trim();
    var message = one === '' ? 'The diagram has an error.' : one;
    return message.length > 120 ? "".concat(message.slice(0, 117), "...") : message;
};
exports.shortError = shortError;
var configFor = function (theme, palette) { return ({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    fontFamily: palette.font,
    themeVariables: {
        darkMode: theme === 'dark',
        background: palette.bg,
        fontFamily: palette.font,
        primaryColor: palette.surface,
        primaryTextColor: palette.text,
        primaryBorderColor: palette.accent,
        secondaryColor: palette.surface,
        tertiaryColor: palette.bg,
        lineColor: palette.muted,
        textColor: palette.text,
        mainBkg: palette.surface,
        nodeBorder: palette.accent,
        clusterBkg: palette.bg,
        clusterBorder: palette.line,
        edgeLabelBackground: palette.bg,
        noteBkgColor: palette.surface,
        noteTextColor: palette.text,
        noteBorderColor: palette.line,
        actorBkg: palette.surface,
        actorBorder: palette.accent,
        actorTextColor: palette.text,
        signalColor: palette.muted,
        signalTextColor: palette.text,
    },
}); };
exports.configFor = configFor;
var loaded;
// Mermaid keeps global state, so renders run one at a time.
var queue = Promise.resolve();
var counter = 0;
var cache = new Map();
var clearDiagramCache = function () {
    cache.clear();
};
exports.clearDiagramCache = clearDiagramCache;
// Renders `source`. `load` is for a test; the page loads the chunk.
var renderDiagram = function (source, theme, palette, load) {
    if (load === void 0) { load = function () { return (loaded !== null && loaded !== void 0 ? loaded : (loaded = (0, exports.loadMermaid)())); }; }
    if (source.trim() === '')
        return Promise.resolve({ isOk: false, error: 'The diagram is empty.' });
    var job = queue.then(function () { return __awaiter(void 0, void 0, void 0, function () {
        var mermaid, id, svg, error_1;
        var _a, _b;
        return __generator(this, function (_c) {
            switch (_c.label) {
                case 0:
                    _c.trys.push([0, 7, , 8]);
                    return [4 /*yield*/, load()];
                case 1:
                    mermaid = _c.sent();
                    mermaid.initialize((0, exports.configFor)(theme, palette));
                    return [4 /*yield*/, mermaid.parse(source)];
                case 2:
                    _c.sent();
                    counter += 1;
                    id = "wc-diagram-".concat(counter);
                    _c.label = 3;
                case 3:
                    _c.trys.push([3, , 5, 6]);
                    return [4 /*yield*/, mermaid.render(id, source)];
                case 4:
                    svg = (_c.sent()).svg;
                    return [2 /*return*/, { isOk: true, svg: svg }];
                case 5:
                    // A failed render can leave its work element in the page.
                    if (typeof document !== 'undefined')
                        (_a = document.getElementById(id)) === null || _a === void 0 ? void 0 : _a.remove();
                    if (typeof document !== 'undefined')
                        (_b = document.getElementById("d".concat(id))) === null || _b === void 0 ? void 0 : _b.remove();
                    return [7 /*endfinally*/];
                case 6: return [3 /*break*/, 8];
                case 7:
                    error_1 = _c.sent();
                    return [2 /*return*/, { isOk: false, error: (0, exports.shortError)(error_1) }];
                case 8: return [2 /*return*/];
            }
        });
    }); });
    queue = job;
    return job;
};
exports.renderDiagram = renderDiagram;
// The form that the widgets use. It keeps the result by theme and source,
// so that a widget that the editor builds again does not render again.
var diagramFor = function (source, theme, palette) {
    var key = "".concat(theme, "\0").concat(source);
    var hit = cache.get(key);
    if (hit !== undefined)
        return hit;
    var job = (0, exports.renderDiagram)(source, theme, palette);
    cache.set(key, job);
    return job;
};
exports.diagramFor = diagramFor;
