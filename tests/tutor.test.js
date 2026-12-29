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
  m = scene([[0, 0], [9.55, 0, 0.3, -1.57]]); t = only('edge'); m.sim.characters[0].spawn(7.6, 0.82, 0, 1.57); assert.deepEqual(kinds(play(m, t, 1.5)), ['edge']); m.sim.dispose();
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

// ---------------------------------------------------------------- only what can be done ---
/** Player 0 falls past the right edge at distance d with outward speed v; `press` tick of the key, -1 for never. */
function fall(d, y, v, vy, tutor, press = -1, secs = 1.6) {
  const m = scene([[0, 0]]), c = m.human; c.spawn(9 + d, y, 2.2, 0); c.push(v, vy, 0); const seen = []; let shown = -1, caught = false, best = 99;
  for (let i = 0; i < secs * 60 && c.active; i++) {
    const p = press === 'react' ? shown >= 0 && i === shown + 13 : i === press; m.sim.step([{ ...N, mx: -1, buttons: p ? BTN.GRAB : 0 }, N, N, N]); for (const e of m.sim.events) tutor?.event(e, m); m.sim.events.length = 0;
    if (tutor) { const h = tutor.step(DT, m); if (h === 'reach' && shown < 0) { shown = i; best = c.pos.x - 9; } if (h) seen.push(h); } caught ||= c.hanging; if (caught) break;
  }
  m.sim.dispose(); return { seen: [...new Set(seen)], shown, caught, at: best };
}

test('hints: "grab the edge" appears only when a person who then presses the key gets hold of it', () => {
  let offered = 0, worked = 0, silent = 0, missed = 0;
  for (const d of [0.4, 1.2, 2, 3, 4, 6]) for (const y of [2.6, 1.6, 0.6]) for (const v of [-3, 0, 4, 8]) for (const vy of [2, -4]) {
    const r = fall(d, y, v, vy, only('reach'), 'react'); if (r.shown >= 0) { offered++; if (r.caught) worked++; } else { silent++; for (const p of [14, 22, 30, 38, 46]) if (fall(d, y, v, vy, null, p).caught) { missed++; break; } }
  }
  assert.ok(offered > 25 && worked / offered > 0.93, `${worked} of ${offered} offers worked`); assert.ok(silent > 40); assert.ok(missed < silent * 0.35, `${missed} of ${silent} silent falls could have been saved`);
  assert.equal(fall(5, 1, 6, 0, only('reach', 'flap')).seen.length, 0, 'far out and leaving: no false hope'); assert.equal(fall(9, 0.4, 7, -2, only('reach', 'save', 'flap')).seen.length, 0, 'not even a dash gets back from there');
});

test('hints: learned by holding on, not by trying', () => {
  const t = only('reach'); for (let i = 0; i < 4; i++) { t.begin(); assert.ok(!fall(3.6, 1.4, 3, 0, t, 6).caught); } assert.equal(t.count.reach, 0); assert.ok(!t.knows('reach'));
  for (let i = 0; i < 2; i++) { t.begin(); assert.ok(fall(1.6, 2.2, 0, 0, t, 'react').caught, 'catch'); } assert.ok(t.knows('reach'));
  const s = only('save'), m = scene([[0, 0]]); const dash = (land) => { s.begin(); s.event({ type: 'dash', id: 0, x: 10, z: 2 }, m); s.event({ type: land ? 'land' : 'ko', id: 0 }, m); }; dash(false); dash(false); assert.equal(s.count.save, 0); dash(true); dash(true); assert.ok(s.knows('save')); m.sim.dispose();
});

test('hints: offers at the edge and in a grip name keys that do something there', () => {
  assert.match(HINTS.struggle.text, /\{1\}.*\{2\}.*ESCAPE/); assert.equal(HINTS.struggle.key, '');
  const m = scene([[6.6, 2.2, 0.82, Math.PI / 2], [9.55, 2.2, 0.3, -1.57]]); const t = only('edge'); play(m, t, 0.6); assert.equal(m.sim.characters[1].hanging, true); assert.equal(t.current, null, 'too far for the keys, so no offer'); m.sim.characters[0].spawn(7.9, 0.82, 2.2, Math.PI / 2); play(m, t, 0.4); assert.equal(t.current, 'edge'); assert.equal(m.sim.combat.belowMe(m.human)?.id, 1); m.sim.dispose();
  const g = scene([[0, 0, 0.82, Math.PI / 2], [1.1, 0, 0.82, -1.57]]); play(g, new Tutor(), 0.5, (i) => [N, { ...N, aim: -Math.PI / 2, buttons: i === 5 ? BTN.GRAB : 0 }]); assert.ok(g.human.heldBy); const left = () => g.human.heldBy.holdT, a = left(); play(g, new Tutor(), 0.2, (i) => [{ ...N, mx: i % 2 ? 1 : -1 }]); const walk = a - left(), b = left(); play(g, new Tutor(), 0.2, (i) => [{ ...N, buttons: i % 2 ? BTN.LIGHT : 0 }]); assert.ok(b - left() > walk + 0.2, 'J and K free you, walking does not'); g.sim.dispose();
});
