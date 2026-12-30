/** What ends up in the files that are handed out. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'vite';

const text = async (mode) => { const r = await build({ mode, logLevel: 'silent', build: { write: false } }); return [r].flat().flatMap((x) => x.output).filter((f) => /\.(js|html)$/.test(f.fileName)).map((f) => f.code ?? f.source).join('\n'); };
const OTHERS = /lampra|kavkaz/i, INVENTED = ['GYM', 'INSURANCE', 'MATTRESSES', 'WOBBLE JUICE', 'ROOF & SONS'];

test('portal edition: invented advertisers only, no link to anywhere, no button without a server', async () => {
  const code = await text('portal'); assert.doesNotMatch(code, OTHERS); assert.ok(!code.includes('WHAT GOES UP')); for (const w of INVENTED) assert.ok(code.includes(w), w);
  assert.doesNotMatch(code, /<a [^>]*href/); assert.doesNotMatch(code, /workers\.dev/);
});

test('own site: its five advertisers are untouched', async () => {
  const code = await text('production'); for (const w of ['SquadPlayz', 'INSURANCE', 'Lampra.io', 'KAVKAZ RALLY', 'WOBBLE JUICE']) assert.ok(code.includes(w), w); assert.ok(!code.includes('MATTRESSES'));
});
