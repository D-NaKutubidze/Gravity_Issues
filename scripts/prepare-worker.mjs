/**
 * Cloudflare Workers may not compile WebAssembly at run time, but the physics
 * package carries its module as text and does exactly that. This writes a copy
 * that takes the precompiled module instead. The browser build is not affected.
 */
import { buildInfo } from './build-info.mjs';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const from = new URL('../node_modules/@dimforge/rapier3d-compat/dist/', import.meta.url), to = new URL('../.worker/', import.meta.url);
const src = readFileSync(new URL('rapier.mjs', from), 'utf8'), wasm = readFileSync(new URL('rapier_wasm3d_bg.wasm', from));
const found = [...src.matchAll(/[\w$]+\.toByteArray\("([A-Za-z0-9+/=]{1000,})"\)(?:\.buffer)?/g)];
if (found.length !== 1 || !Buffer.from(found[0][1], 'base64').equals(wasm)) throw new Error('rapier3d-compat changed its layout: update scripts/prepare-worker.mjs');
mkdirSync(to, { recursive: true });
copyFileSync(new URL('rapier_wasm3d_bg.wasm', from), new URL('rapier.wasm', to));
writeFileSync(new URL('rapier.mjs', to), `import wasmModule from './rapier.wasm';\n${src.replace(found[0][0], () => 'wasmModule').replace(/\n\/\/# sourceMappingURL=.*\s*$/, '\n')}`);
writeFileSync(new URL('build.mjs', to), `export const BUILD = ${JSON.stringify(buildInfo())};\n`);
console.log('physics prepared for the Workers runtime (.worker/)');
