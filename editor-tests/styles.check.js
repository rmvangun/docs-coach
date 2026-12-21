"use strict";
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
var _a, _b, _c, _d;
Object.defineProperty(exports, "__esModule", { value: true });
var strict_1 = require("node:assert/strict");
var node_fs_1 = require("node:fs");
var node_test_1 = require("node:test");
var html = node_fs_1.default.readFileSync('src/editor.html', 'utf-8');
// Reads the CSS variables of the light palette (the first `:root` block) and
// of the dark palette (the `:root` block in the dark media query).
var palette = function (block) {
    return Object.fromEntries(__spreadArray([], block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi), true).map(function (match) { return [match[1], match[2]]; }));
};
var light = palette((_b = (_a = /:root \{([^}]*)\}/.exec(html)) === null || _a === void 0 ? void 0 : _a[1]) !== null && _b !== void 0 ? _b : '');
var dark = palette((_d = (_c = /prefers-color-scheme: dark\) \{\s*:root \{([^}]*)\}/.exec(html)) === null || _c === void 0 ? void 0 : _c[1]) !== null && _d !== void 0 ? _d : '');
var luminance = function (hex) {
    var _a = [1, 3, 5].map(function (at) {
        var value = parseInt(hex.slice(at, at + 2), 16) / 255;
        return value <= 0.03928 ? value / 12.92 : Math.pow(((value + 0.055) / 1.055), 2.4);
    }), _b = _a[0], r = _b === void 0 ? 0 : _b, _c = _a[1], g = _c === void 0 ? 0 : _c, _d = _a[2], b = _d === void 0 ? 0 : _d;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
var contrast = function (a, b) {
    var _a = [luminance(a), luminance(b)].sort(function (x, y) { return y - x; }), _b = _a[0], high = _b === void 0 ? 0 : _b, _c = _a[1], low = _c === void 0 ? 0 : _c;
    return (high + 0.05) / (low + 0.05);
};
var _loop_1 = function (name_1, colors) {
    (0, node_test_1.describe)("the ".concat(name_1, " palette"), function () {
        (0, node_test_1.test)('has the colors that the checks read', function () {
            for (var _i = 0, _a = ['bg', 'text', 'select', 'spell', 'grammar']; _i < _a.length; _i++) {
                var key = _a[_i];
                strict_1.default.ok(colors[key] !== undefined, "--".concat(key, " is missing"));
            }
        });
        (0, node_test_1.test)('shows the selection against the page', function () {
            strict_1.default.ok(contrast(colors.select, colors.bg) >= 2.2);
        });
        (0, node_test_1.test)('keeps the text readable inside the selection', function () {
            strict_1.default.ok(contrast(colors.text, colors.select) >= 4.5);
        });
        (0, node_test_1.test)('shows the spelling underline against the page', function () {
            strict_1.default.ok(contrast(colors.spell, colors.bg) >= 4.5);
        });
        (0, node_test_1.test)('shows the grammar underline against the page', function () {
            strict_1.default.ok(contrast(colors.grammar, colors.bg) >= 4.5);
        });
        (0, node_test_1.test)('tells the two underlines apart', function () {
            strict_1.default.notEqual(colors.grammar, colors.spell);
        });
    });
};
// The selection has to show against the page, because a person who cannot
// see it cannot tell that a click or a drag worked. The text inside it has
// to stay readable.
for (var _i = 0, _e = [['light', light], ['dark', dark]]; _i < _e.length; _i++) {
    var _f = _e[_i], name_1 = _f[0], colors = _f[1];
    _loop_1(name_1, colors);
}
