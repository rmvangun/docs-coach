"use strict";
// Path helpers for the hooks module, which has no Node `path` module.
// They work on POSIX paths only.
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
exports.realPathOf = exports.hashText = exports.draftName = exports.isUnder = exports.resolvePath = void 0;
// Gives the absolute, normal form of `path`. A relative path starts at
// `base`. A leading `~` is `home`.
var resolvePath = function (base, path, home) {
    var full = path;
    if (full === '~' || full.startsWith('~/'))
        full = home + full.slice(1);
    else if (!full.startsWith('/'))
        full = "".concat(base, "/").concat(full);
    var parts = [];
    for (var _i = 0, _a = full.split('/'); _i < _a.length; _i++) {
        var part = _a[_i];
        if (part === '' || part === '.')
            continue;
        if (part === '..')
            parts.pop();
        else
            parts.push(part);
    }
    return "/".concat(parts.join('/'));
};
exports.resolvePath = resolvePath;
// True when `path` is `folder` or is under it. Both are absolute and
// normal.
var isUnder = function (path, folder) {
    var root = folder.endsWith('/') ? folder.slice(0, -1) : folder;
    return path === root || path.startsWith("".concat(root, "/"));
};
exports.isUnder = isUnder;
// Gives a file name for a draft of `path`: the last 120 characters of
// the path, with each run of characters that are not letters or digits
// changed to `-`, then a hash of the full path. The hash keeps two paths
// that give the same characters, such as `/a/b-c.md` and `/a-b/c.md`,
// apart.
var draftName = function (path) {
    var readable = path.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(-120);
    return "".concat(readable || 'draft', "-").concat((0, exports.hashText)(path));
};
exports.draftName = draftName;
// Gives the 32-bit FNV-1a hash of `text` as eight hex digits.
var hashText = function (text) {
    var hash = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
};
exports.hashText = hashText;
// Gives where `abs` lands with each symbolic link followed, or undefined
// when the file system does not tell. `abs` is absolute and normal. A
// path that does not exist lands under the nearest folder above it that
// exists. A path that exists but does not resolve, or that a hook
// refuses, gives undefined, and a caller MUST then refuse it.
var realPathOf = function (look, abs) { return __awaiter(void 0, void 0, void 0, function () {
    var head, tail, stat, _a, cut, name_1;
    return __generator(this, function (_b) {
        switch (_b.label) {
            case 0:
                head = abs;
                tail = '';
                _b.label = 1;
            case 1: return [4 /*yield*/, look.stat(head, { resolve: true }).catch(function () { return undefined; })];
            case 2:
                stat = _b.sent();
                if (stat !== undefined) {
                    if (stat.realPath === undefined)
                        return [2 /*return*/, undefined];
                    if (tail === '')
                        return [2 /*return*/, stat.realPath];
                    return [2 /*return*/, "".concat(stat.realPath.replace(/\/+$/, ''), "/").concat(tail)];
                }
                _a = head === '/';
                if (_a) return [3 /*break*/, 4];
                return [4 /*yield*/, look.exists(head).catch(function () { return true; })];
            case 3:
                _a = (_b.sent());
                _b.label = 4;
            case 4:
                if (_a)
                    return [2 /*return*/, undefined];
                cut = head.lastIndexOf('/');
                name_1 = head.slice(cut + 1);
                tail = tail === '' ? name_1 : "".concat(name_1, "/").concat(tail);
                head = cut <= 0 ? '/' : head.slice(0, cut);
                _b.label = 5;
            case 5: return [3 /*break*/, 1];
            case 6: return [2 /*return*/];
        }
    });
}); };
exports.realPathOf = realPathOf;
