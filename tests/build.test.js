/** What ends up in the files that are handed out. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { build } from 'vite';
import { buildInfo } from '../scripts/build-info.mjs';
import { CONFIG } from '../src/config.js';

const text = async (mode) => { const r = await build({ mode, logLevel: 'silent', build: { write: false } }); return [r].flat().flatMap((x) => x.output).filter((f) => /\.(js|html)$/.test(f.fileName)).map((f) => f.code ?? f.source).join('\n'); };
const OTHERS = /lampra|kavkaz/i, INVENTED = ['GYM', 'INSURANCE', 'MATTRESSES', 'WOBBLE JUICE', 'ROOF & SONS'];

test('portal edition: invented advertisers only, no link to anywhere, no button without a server', async () => {
  const code = await text('portal'); assert.doesNotMatch(code, OTHERS); assert.ok(!code.includes('WHAT GOES UP')); for (const w of INVENTED) assert.ok(code.includes(w), w);
  assert.doesNotMatch(code, /<a [^>]*href/); assert.doesNotMatch(code, /workers\.dev/);
});

test('own site: its five advertisers are untouched', async () => {
  const code = await text('production'); for (const w of ['SquadPlayz', 'INSURANCE', 'Lampra.io', 'KAVKAZ RALLY', 'WOBBLE JUICE']) assert.ok(code.includes(w), w); assert.ok(!code.includes('MATTRESSES'));
});

test('version: one number everywhere, with the commit it was made from', async () => {
  const file = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), v = JSON.parse(file('package.json')).version, lock = JSON.parse(file('package-lock.json')); assert.equal(lock.version, v); assert.equal(lock.packages[''].version, v);
  assert.match(buildInfo(), new RegExp(`^${v.replaceAll('.', '\\.')} ([0-9a-f]{7}\\+?|local)$`)); assert.ok((await text('production')).includes(buildInfo()), 'in the files that players get'); assert.match(file('docs/CHANGELOG.md'), new RegExp(`^## ${v}`, 'm'));
  let hash = null; try { hash = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: new URL('..', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* unpacked from an archive: buildInfo has the commit already */ }
  if (hash && file('.gitattributes').includes('export-subst')) assert.equal(file('scripts/revision.txt').trim(), '$Format:%h$', 'filled in by git archive, never by hand');
});

test('documentation says what the game does', () => {
  const text = readFileSync(new URL('../docs/FEATURES.md', import.meta.url), 'utf8'); assert.ok(text.includes(`from ${CONFIG.crumble.startAt} s before the end`), 'when the roof starts to fall');
});
