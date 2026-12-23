// Compresses the Harper WebAssembly file into `server/harper.wasm.br`. The
// editor server sends that file to the grammar check. The marketplace
// install has no build step, so the compressed file is in the repository.
// Run `npm run build:wasm` and `npm run notices:harper` after `harper.js`
// changes. This script takes about a minute, so `npm run build` does not
// run it.
import fs from 'node:fs'
import zlib from 'node:zlib'

const wasm = fs.readFileSync('node_modules/harper.js/dist/harper_wasm_bg.wasm')
const packed = zlib.brotliCompressSync(wasm, {
  params: {
    [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
    [zlib.constants.BROTLI_PARAM_LGWIN]: 24,
    [zlib.constants.BROTLI_PARAM_SIZE_HINT]: wasm.length,
  },
})
fs.writeFileSync('server/harper.wasm.br', packed)
console.log(`server/harper.wasm.br ${packed.length} bytes (from ${wasm.length})`)
