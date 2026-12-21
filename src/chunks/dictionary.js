"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dic = exports.aff = void 0;
// The entry of `server/dictionary.js`. The page loads this file after the
// first paint and builds the spelling checker from the two texts.
var index_aff_1 = require("../../node_modules/dictionary-en/index.aff");
exports.aff = index_aff_1.default;
var index_dic_1 = require("../../node_modules/dictionary-en/index.dic");
exports.dic = index_dic_1.default;
