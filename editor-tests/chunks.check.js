"use strict";
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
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
// Checks the files that the page loads on demand: the built page holds no
// Mermaid and no dictionary, and the server sends each chunk only to a
// request with the token. The server test starts the built server.
var strict_1 = require("node:assert/strict");
var node_child_process_1 = require("node:child_process");
var node_fs_1 = require("node:fs");
var node_http_1 = require("node:http");
var node_os_1 = require("node:os");
var node_path_1 = require("node:path");
var node_test_1 = require("node:test");
var chunks_1 = require("../src/editor/chunks");
var SERVER = node_path_1.default.resolve('server');
var PAGE_LIMIT = 1000000;
(0, node_test_1.describe)('the built page holds only the core editor', function () {
    var page = node_fs_1.default.readFileSync(node_path_1.default.join(SERVER, 'editor.html'), 'utf8');
    (0, node_test_1.test)('is under the size limit', function () {
        strict_1.default.ok(page.length < PAGE_LIMIT, "editor.html is ".concat(page.length, " bytes; the limit is ").concat(PAGE_LIMIT));
    });
    (0, node_test_1.test)('has no Mermaid code', function () {
        for (var _i = 0, _a = ['stateDiagram', 'sequenceDiagram', 'classDiagram']; _i < _a.length; _i++) {
            var marker = _a[_i];
            strict_1.default.ok(!page.includes(marker), marker);
        }
    });
    (0, node_test_1.test)('has no dictionary text', function () {
        for (var _i = 0, _a = ['SET UTF-8', 'abandonment', 'TRY esianrtol']; _i < _a.length; _i++) {
            var marker = _a[_i];
            strict_1.default.ok(!page.includes(marker), marker);
        }
    });
    (0, node_test_1.test)('each chunk is a built file with its marker', function () {
        strict_1.default.ok(node_fs_1.default.readFileSync(node_path_1.default.join(SERVER, 'mermaid.js'), 'utf8').includes('sequenceDiagram'));
        strict_1.default.ok(node_fs_1.default.readFileSync(node_path_1.default.join(SERVER, 'dictionary.js'), 'utf8').includes('abandonment'));
    });
});
(0, node_test_1.describe)('the address of a chunk', function () {
    (0, node_test_1.test)('carries the token of the page', function () {
        strict_1.default.equal((0, chunks_1.assetUrl)('mermaid.js', '?t=abc&d=x'), '/mermaid.js?t=abc');
    });
    (0, node_test_1.test)('encodes the token', function () {
        strict_1.default.equal((0, chunks_1.assetUrl)('dictionary.js', '?t=a%26b'), '/dictionary.js?t=a%26b');
    });
});
(0, node_test_1.describe)('the server sends the chunks', function () {
    var root = node_fs_1.default.mkdtempSync(node_path_1.default.join(node_os_1.default.tmpdir(), 'docs-coach-assets-'));
    var session = 'assets-check';
    var spool = node_path_1.default.join(root, 'spool', session);
    var child;
    var base = '';
    var token = '';
    (0, node_test_1.before)(function () { return __awaiter(void 0, void 0, void 0, function () {
        var answer, tries, url;
        var _a;
        return __generator(this, function (_b) {
            switch (_b.label) {
                case 0:
                    node_fs_1.default.mkdirSync(spool, { recursive: true });
                    node_fs_1.default.writeFileSync(node_path_1.default.join(spool, 'open-1.json'), JSON.stringify({
                        path: 'a.md',
                        abs: node_path_1.default.join(root, 'a.md'),
                        text: null,
                        brief: { topics: [{ title: 'One', source: 'a.md', level: 'required' }] },
                    }));
                    // The server exits when its input ends, so the pipe stays open.
                    child = (0, node_child_process_1.spawn)(process.execPath, [node_path_1.default.join(SERVER, 'server.mjs')], {
                        stdio: ['pipe', 'ignore', 'ignore'],
                        env: __assign(__assign({}, process.env), { CLAUDE_PLUGIN_ROOT: root, CLAUDE_PLUGIN_DATA: node_path_1.default.join(root, 'data'), CLAUDE_CODE_SESSION_ID: session }),
                    });
                    answer = node_path_1.default.join(spool, 'url-1.json');
                    tries = 0;
                    _b.label = 1;
                case 1:
                    if (!(tries < 100 && !node_fs_1.default.existsSync(answer))) return [3 /*break*/, 4];
                    return [4 /*yield*/, new Promise(function (resolve) { return setTimeout(resolve, 100); })];
                case 2:
                    _b.sent();
                    _b.label = 3;
                case 3:
                    tries++;
                    return [3 /*break*/, 1];
                case 4:
                    url = new URL(JSON.parse(node_fs_1.default.readFileSync(answer, 'utf8')).url);
                    base = url.origin;
                    token = (_a = url.searchParams.get('t')) !== null && _a !== void 0 ? _a : '';
                    return [2 /*return*/];
            }
        });
    }); });
    (0, node_test_1.after)(function () {
        child.kill();
        node_fs_1.default.rmSync(root, { recursive: true, force: true });
    });
    var get = function (pathAndQuery) { return fetch(base + pathAndQuery); };
    // `fetch` does not let a script set `Host` or `Origin`, so this uses `http`.
    var status = function (pathAndQuery, headers) {
        return new Promise(function (resolve, reject) {
            var req = node_http_1.default.request(base + pathAndQuery, { headers: headers }, function (res) {
                res.resume();
                resolve(res.statusCode);
            });
            req.on('error', reject);
            req.end();
        });
    };
    var _loop_1 = function (route, file, marker) {
        (0, node_test_1.test)("".concat(route, " comes with the token"), function () { return __awaiter(void 0, void 0, void 0, function () {
            var res, body;
            var _a;
            return __generator(this, function (_b) {
                switch (_b.label) {
                    case 0: return [4 /*yield*/, get("".concat(route, "?t=").concat(token))];
                    case 1:
                        res = _b.sent();
                        strict_1.default.equal(res.status, 200);
                        strict_1.default.match((_a = res.headers.get('content-type')) !== null && _a !== void 0 ? _a : '', /^text\/javascript/);
                        strict_1.default.equal(res.headers.get('x-content-type-options'), 'nosniff');
                        return [4 /*yield*/, res.text()];
                    case 2:
                        body = _b.sent();
                        strict_1.default.equal(body, node_fs_1.default.readFileSync(node_path_1.default.join(SERVER, file), 'utf8'));
                        strict_1.default.ok(body.includes(marker));
                        return [2 /*return*/];
                }
            });
        }); });
        (0, node_test_1.test)("".concat(route, " is refused without the token or with a wrong one"), function () { return __awaiter(void 0, void 0, void 0, function () {
            var _a, _b, _c, _d;
            return __generator(this, function (_e) {
                switch (_e.label) {
                    case 0:
                        _b = (_a = strict_1.default).equal;
                        return [4 /*yield*/, get(route)];
                    case 1:
                        _b.apply(_a, [(_e.sent()).status, 401]);
                        _d = (_c = strict_1.default).equal;
                        return [4 /*yield*/, get("".concat(route, "?t=").concat('0'.repeat(token.length)))];
                    case 2:
                        _d.apply(_c, [(_e.sent()).status, 401]);
                        return [2 /*return*/];
                }
            });
        }); });
        (0, node_test_1.test)("".concat(route, " is refused for a foreign host or origin"), function () { return __awaiter(void 0, void 0, void 0, function () {
            var _a, _b, _c, _d;
            return __generator(this, function (_e) {
                switch (_e.label) {
                    case 0:
                        _b = (_a = strict_1.default).equal;
                        return [4 /*yield*/, status("".concat(route, "?t=").concat(token), { host: 'evil.example' })];
                    case 1:
                        _b.apply(_a, [_e.sent(), 403]);
                        _d = (_c = strict_1.default).equal;
                        return [4 /*yield*/, status("".concat(route, "?t=").concat(token), { origin: 'http://evil.example' })];
                    case 2:
                        _d.apply(_c, [_e.sent(), 403]);
                        return [2 /*return*/];
                }
            });
        }); });
    };
    for (var _i = 0, _a = [
        ['/mermaid.js', 'mermaid.js', 'sequenceDiagram'],
        ['/dictionary.js', 'dictionary.js', 'abandonment'],
    ]; _i < _a.length; _i++) {
        var _b = _a[_i], route = _b[0], file = _b[1], marker = _b[2];
        _loop_1(route, file, marker);
    }
    (0, node_test_1.test)('a name outside the list gets 404, even with the token', function () { return __awaiter(void 0, void 0, void 0, function () {
        var _i, _a, name_1, _b, _c;
        return __generator(this, function (_d) {
            switch (_d.label) {
                case 0:
                    _i = 0, _a = ['/server.mjs', '/editor.html.js', '/../server.mjs', '/%2e%2e/server.mjs', '/mermaid.js/', '/dictionary.js.map'];
                    _d.label = 1;
                case 1:
                    if (!(_i < _a.length)) return [3 /*break*/, 4];
                    name_1 = _a[_i];
                    _c = (_b = strict_1.default).equal;
                    return [4 /*yield*/, get("".concat(name_1, "?t=").concat(token))];
                case 2:
                    _c.apply(_b, [(_d.sent()).status, 404, name_1]);
                    _d.label = 3;
                case 3:
                    _i++;
                    return [3 /*break*/, 1];
                case 4: return [2 /*return*/];
            }
        });
    }); });
    (0, node_test_1.test)('the page allows scripts of the same origin and nothing more', function () { return __awaiter(void 0, void 0, void 0, function () {
        var res, policy;
        var _a;
        return __generator(this, function (_b) {
            switch (_b.label) {
                case 0: return [4 /*yield*/, get("/?t=".concat(token, "&d=x"))];
                case 1:
                    res = _b.sent();
                    policy = (_a = res.headers.get('content-security-policy')) !== null && _a !== void 0 ? _a : '';
                    strict_1.default.match(policy, /script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'/);
                    strict_1.default.match(policy, /^default-src 'none'/);
                    strict_1.default.ok(!policy.includes('*') && !policy.includes('http'));
                    return [2 /*return*/];
            }
        });
    }); });
});
