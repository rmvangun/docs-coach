"use strict";
// The spool: the files that the hooks module and the editor server
// exchange. The hooks module has no network, and the server has no model.
// Each side writes a request file in `spool/<session id>/` and reads the
// answer file of the other.
Object.defineProperty(exports, "__esModule", { value: true });
exports.spoolDir = void 0;
var spoolDir = function (root, session) { return "".concat(root, "/spool/").concat(session); };
exports.spoolDir = spoolDir;
