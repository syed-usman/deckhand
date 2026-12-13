// Copies the few browser files the UI needs from node_modules into vendor/.
// Runs on `npm install`. Keeps the packaged app small: no node_modules ship at all.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = (p) => join(root, 'node_modules', p);
const out = (p) => join(root, 'vendor', p);

rmSync(out(''), { recursive: true, force: true });
const copy = (from, to) => { mkdirSync(dirname(out(to)), { recursive: true }); cpSync(nm(from), out(to), { recursive: true }); };

copy('@xterm/xterm/lib/xterm.js', 'xterm/xterm.js');
copy('@xterm/xterm/css/xterm.css', 'xterm/xterm.css');
copy('@xterm/addon-fit/lib/addon-fit.js', 'xterm/addon-fit.js');
copy('@xterm/addon-webgl/lib/addon-webgl.js', 'xterm/addon-webgl.js');
copy('@xterm/addon-unicode11/lib/addon-unicode11.js', 'xterm/addon-unicode11.js');
copy('@xterm/addon-web-links/lib/addon-web-links.js', 'xterm/addon-web-links.js');

for (const font of ['inter', 'jetbrains-mono', 'lilex']) {
  copy(`@fontsource-variable/${font}/index.css`, `fonts/${font}/index.css`);
  copy(`@fontsource-variable/${font}/files`, `fonts/${font}/files`);
  copy(`@fontsource-variable/${font}/LICENSE`, `fonts/${font}/LICENSE`);
}

for (const font of ['ibm-plex-sans']) {
  copy(`@fontsource/${font}/index.css`, `fonts/${font}/index.css`);
  for (const w of ['500', '600', '700']) copy(`@fontsource/${font}/${w}.css`, `fonts/${font}/${w}.css`);
  copy(`@fontsource/${font}/files`, `fonts/${font}/files`);
  copy(`@fontsource/${font}/LICENSE`, `fonts/${font}/LICENSE`);
}

copy('@huggingface/transformers/dist/transformers.min.js', 'transformers/transformers.min.js');
copy('@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs', 'transformers/ort-wasm-simd-threaded.jsep.mjs');
copy('@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm', 'transformers/ort-wasm-simd-threaded.jsep.wasm');
copy('@huggingface/transformers/LICENSE', 'transformers/LICENSE');

console.log('vendor/ ready');
