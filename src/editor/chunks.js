"use strict";
// The addresses of the files that the page loads on demand. The server
// accepts a request only with the token, and an `import()` of a bare path
// carries no query, so the page builds each address with the token.
Object.defineProperty(exports, "__esModule", { value: true });
exports.importAsset = exports.assetUrl = void 0;
var assetUrl = function (name, search) {
    var _a;
    if (search === void 0) { search = typeof location === 'undefined' ? '' : location.search; }
    var token = (_a = new URLSearchParams(search).get('t')) !== null && _a !== void 0 ? _a : '';
    return "/".concat(name, "?t=").concat(encodeURIComponent(token));
};
exports.assetUrl = assetUrl;
// Loads one built chunk as a module. The address is not a literal, so the
// build leaves the call as it is.
var importAsset = function (name) { return Promise.resolve("".concat(/* @vite-ignore */ (0, exports.assetUrl)(name))).then(function (s) { return require(s); }); };
exports.importAsset = importAsset;
