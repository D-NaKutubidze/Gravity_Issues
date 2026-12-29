/** The hint system: says little, says it at the right moment, and stops once it is understood. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ROSTER } from '../src/config.js';
import { initPhysics, Simulation } from '../src/sim/Simulation.js';
import { MatchHost } from '../src/sim/MatchHost.js';
import { BTN } from '../src/sim/command.js';
import { HINTS, Tutor } from '../src/ui/Tutor.js';

console.warn = () => {}; await initPhysics();
const DT = 1 / 60, N = { mx: 0, mz: 0, aim: null, buttons: 0 }, ALL = Object.entries(HINTS).map(([k, h]) => `${k}:${h.learn}`).join(',');
/** All hints except the listed ones already learned. */
const only = (...ks) => new Tutor(Object.entries(HINTS).filter(([k]) => !ks.includes(k)).map(([k, h]) => `${k}:${h.learn}`).join(','));
function scene(places) {
  const sim = new Simulation({ seed: 3, roster: ROSTER.map((r) => r.id) }); sim.phase = 'fight'; sim.gravity.scheduling = false;
  sim.characters.forEach((c, i) => { const p = places[i] ?? [[-6, 4], [6, 4], [6, -3], [-6, -2]][i]; c.spawn(p[0], p[2] ?? 0.82, p[1], p[3] ?? 0); });
  return { sim, me: 0, get human() { return sim.characters[0]; } };
}
function play(m, t, secs, cmd = () => [], brief = false) { const seen = []; for (let i = 0; i < secs * 60; i++) { const c = cmd(i); m.sim.step([0, 1, 2, 3].map((k) => c[k] ?? N)); for (const e of m.sim.events) t.event(e, m); m.sim.events.length = 0; const h = t.step(DT, m, brief); if (h !== seen.at(-1)?.[0]) seen.push([h, i / 60]); } return seen; }
const kinds = (seen) => [...new Set(seen.map((x) => x[0]).filter(Boolean))];

test('hints: right moment, one at a time', () => {
  let m = scene([[0, 0]]), t = only('move'); assert.deepEqual(kinds(play(m, t, 4)), ['move']); m.sim.dispose();
  m = scene([[0, 0], [1.6, 0]]); t = only('punch'); assert.deepEqual(kinds(play(m, t, 3)), ['punch']); m.sim.dispose();
  m = scene([[0, 0], [9.55, 0, 0.3, -1.57]]); t = only('stomp'); m.sim.characters[0].spawn(7.6, 0.82, 0, 1.57); assert.deepEqual(kinds(play(m, t, 1.5)), ['stomp']); m.sim.dispose();
  m = scene([[10.4, 0, 1.4]]); t = only('save', 'flap'); assert.equal(play(m, t, 0.3)[0][0], 'save'); m.sim.dispose();
  m = scene([[0, 0], [1.1, 0, 0.82, -1.57]]); t = only('struggle'); assert.deepEqual(kinds(play(m, t, 1.2, (i) => [N, { ...N, aim: -Math.PI / 2, buttons: i === 5 ? BTN.GRAB : 0 }])), ['struggle']); m.sim.dispose();
  m = scene([[0, 0]]); t = only('brace'); m.sim.gravity.announce('side', 0.3); assert.deepEqual(kinds(play(m, t, 2)), ['brace']); m.sim.dispose();
});

test('hints: gone once learned, remembered across sessions, broken saves are harmless', () => {
  const m = scene([[0, 0]]), t = only('move'); play(m, t, 3); assert.equal(t.current, 'move'); play(m, t, 1, () => [{ ...N, mx: 1 }]); assert.equal(t.current, null); assert.ok(t.knows('move') && t.dirty);
  const again = new Tutor(t.serialize()); assert.ok(Object.keys(HINTS).every((k) => again.knows(k))); m.sim.dispose();
  const q = scene([[0, 0], [1.6, 0]]); assert.deepEqual(kinds(play(q, new Tutor(ALL), 20)), [], 'an experienced player is left alone'); q.sim.dispose();
  for (const junk of ['x', 'move:-3', 'move:abc', '__proto__:5', ',,::', 'constructor:9']) assert.equal(new Tutor(junk).knows('move'), false);
});

test('hints: quiet while gravity announces itself and while the list of controls is up, except in emergencies', () => {
  let m = scene([[0, 0], [1.6, 0]]), t = only('punch'); m.sim.gravity.announce('low', 3); assert.deepEqual(kinds(play(m, t, 2.6)), []); m.sim.dispose();
  m = scene([[0, 0], [1.6, 0]]); assert.deepEqual(kinds(play(m, only('punch'), 5, undefined, true)), []); m.sim.dispose();
  m = scene([[10.4, 0, 1.4]]); assert.equal(play(m, only('save'), 0.3, undefined, true)[0][0], 'save'); m.sim.dispose();
});

test('hints: a beginner who ignores everything is not nagged', () => {
  let shown = 0, visible = 0, ticks = 0;
  for (let n = 0; n < 6; n++) {
    const host = new MatchHost(ROSTER.map((r, i) => (i ? { rosterId: r.id, ai: r.ai } : { rosterId: r.id })), 100 + n), m = { sim: host.sim, me: 0, get human() { return host.sim.characters[0]; } }, t = new Tutor(); let last = null, gap = 9;
    while (host.sim.phase !== 'over' && host.sim.characters[0].alive) { host.step([]); for (const e of host.sim.events) t.event(e, m); host.sim.events.length = 0; const h = t.step(DT, m); gap += DT; if (h && h !== last) { shown++; if (!HINTS[h].urgent) assert.ok(gap > 0.7, 'a breath in between'); } if (h) { visible++; gap = 0; } last = h; if (host.sim.phase === 'fight') ticks++; }
    for (const k in t.given) assert.ok(t.given[k] <= 3); host.dispose();
  }
  assert.ok(shown / 6 < 12, `${(shown / 6).toFixed(1)} hints per match`); assert.ok(visible / ticks < 0.6, `on screen ${(100 * visible / ticks).toFixed(0)} % of the time`);
});
