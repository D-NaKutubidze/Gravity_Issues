/** The edge, the flipped gravity, the crumbling roof and the memory of the match. Real physics, no browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ARENA } from '../src/sim/arenaLayout.js';
import { CONFIG, ROSTER } from '../src/config.js';
import { initPhysics, Simulation } from '../src/sim/Simulation.js';
import { MatchHost } from '../src/sim/MatchHost.js';
import { BTN } from '../src/sim/command.js';
import { Reader, syncState, Writer } from '../src/net/codec.js';
import * as THREE from 'three';
import { Bumper } from '../src/render/Bumper.js';
import { LOOKS } from '../src/render/CharacterModel.js';
import { isHidden } from '../src/render/Contour.js';
import { AIController } from '../src/sim/AIController.js';
import { Profile } from '../src/render/geometry.js';
import { createRng } from '../src/sim/rng.js';
import { GravityDirector, GRAVITY_KINDS } from '../src/sim/GravityDirector.js';
import { PRIO, Shouts } from '../src/ui/Shouts.js';
import { BlackHole } from '../src/render/BlackHole.js';

console.warn = () => {}; await initPhysics();
const N = { mx: 0, mz: 0, aim: null, buttons: 0 }, cmd = (o) => ({ ...N, ...o }), L = CONFIG.mishap.ledge;
function fight(places = [], seed = 1) {
  const s = new Simulation({ seed, roster: ROSTER.map((r) => r.id) }); s.phase = 'fight'; s.gravity.scheduling = false;
  const park = [[-5, 3], [5, 3], [5, -3], [-5, -2]];
  s.characters.forEach((c, i) => { const p = places[i] ?? park[i]; c.spawn(p[0], 0.82, p[1], p[2] ?? 0); }); s.world.step(); run(s, 15); return s;
}
function run(s, ticks, f = () => []) { const log = []; for (let i = 0; i < ticks; i++) { const c = f(i); s.step([0, 1, 2, 3].map((k) => c[k] ?? N)); log.push(...s.events); s.events.length = 0; } return log; }
const has = (log, type, o = {}) => log.some((e) => e.type === type && Object.entries(o).every(([k, v]) => e[k] === v));
/** Player 0 hangs from the right edge, player 1 stands above. */
function edge(z = 2.2) {
  const s = fight(), [h, c] = s.characters; h.spawn(9.55, 0.3, z, -Math.PI / 2); run(s, 25); assert.equal(h.state, 'hanging');
  c.spawn(8.1, 0.82, z, Math.PI / 2); run(s, 8); h.grip = h.gripMax = 3.4; return [s, h, c];
}
const press = (id, b, every = 999) => (i) => { const r = []; r[id] = cmd({ buttons: i % every === 1 ? b : 0 }); return r; };

test('edge: falling too fast for the fingers, a stretched arm still gets there, once and only in time', () => {
  const fall = (when) => { const s = fight(), c = s.characters[0]; c.spawn(10.6, 2.4, 2.2, 0); const log = run(s, 150, (i) => [cmd({ buttons: i === when ? BTN.GRAB : 0 })]); const r = { hang: has(log, 'hang'), reach: log.filter((e) => e.type === 'reach').length, late: log.find((e) => e.type === 'hang')?.late, hands: c.hands }; s.dispose(); return r; };
  assert.equal(fall(-1).hang, false, 'nothing happens by itself'); const good = Array.from({ length: 60 }, (_, i) => i).filter((i) => fall(i).hang);
  assert.ok(good.length >= 12 && good.length < 34, `window of ${good.length} ticks`); assert.equal(good.at(-1) - good[0] + 1, good.length, 'one window'); assert.equal(fall(good[0] - 12).hang, false, 'too early is wasted');
  const last = fall(good.at(-1)); assert.ok(last.late, 'the last moment is by one hand');
});

test('edge: J takes one hand away, then the other; the hand comes back if nobody insists', () => {
  let [s, h] = edge(); let log = run(s, 30, press(1, BTN.LIGHT)); assert.ok(has(log, 'stomp', { how: 'pry', gone: false })); assert.equal(h.hands, 1); assert.equal(h.state, 'hanging');
  const g = h.grip; run(s, 30); const one = g - h.grip; run(s, 70); assert.equal(h.hands, 2); const g2 = h.grip; run(s, 30); assert.ok(one > (g2 - h.grip) * 1.5, 'one hand tires faster'); s.dispose();
  [s, h] = edge(); log = run(s, 200, press(1, BTN.LIGHT, 40)); assert.equal(log.filter((e) => e.type === 'stomp').length, 2); assert.equal(log.find((e) => e.type === 'ko').by, 1); s.dispose();
});

test('edge: K kicks at once and far out; missing it is dangerous', () => {
  const [s, h, c] = edge(), x = h.pos.x; const log = run(s, 45, press(1, BTN.HEAVY)); assert.ok(has(log, 'stomp', { how: 'kick', gone: true })); assert.ok(h.pos.x > x + 0.8); assert.ok(c.grounded); assert.equal(run(s, 120).find((e) => e.type === 'ko').by, 1); s.dispose();
  const [q, a, b] = edge(); a.climb = L.climbTime * 0.98; b.spawn(8.5, 0.82, 2.2, Math.PI / 2); run(q, 1); const l = run(q, 12, press(1, BTN.HEAVY)); assert.ok(!has(l, 'stomp')); q.dispose();
});

test('edge: E pulls up, along every side, kerb or not; both are better off', () => {
  for (const [x, z, nx, nz] of [[9.55, 2.2, 1, 0], [9.55, -1.4, 1, 0], [-9.55, 0.6, -1, 0], [-2, 7.55, 0, 1], [0, -7.55, 0, -1]]) {
    const s = fight(), [h, c] = s.characters; h.spawn(x, 0.3, z, 0); h.balance = 20; run(s, 25); assert.equal(h.state, 'hanging'); c.spawn(x - nx * 1.6, 0.82, z - nz * 1.6, Math.atan2(nx, nz)); c.balance = 70; run(s, 8);
    const log = run(s, 110, press(1, BTN.GRAB)); assert.ok(has(log, 'rescue', { id: 1, target: 0 }) && has(log, 'rescued', { id: 1, target: 0 }), `at ${x} ${z}: ${log.map((e) => e.type)} ${h.state} ${c.pos.x.toFixed(2)} ${c.pos.z.toFixed(2)} hang ${h.pos.x.toFixed(2)} ${h.pos.z.toFixed(2)}`);
    assert.ok(h.grounded && c.grounded && s.roof.has(h.pos.x, h.pos.z) && !h.hanging); assert.ok(h.balance >= 45 && c.balance > 90); assert.equal(c.stats.saves, 1); assert.ok(has(log, 'moment', { kind: 'NOT_TODAY', id: 0, other: 1 })); s.dispose();
  }
});

test('edge: helping is a risk: shaky helpers go over, heavy gravity makes it worse, a push from behind ends it', () => {
  let [s, h, c] = edge(); c.balance = 5; let near = false, log = []; for (let i = 0; i < 130; i++) { log.push(...run(s, 1, () => press(1, BTN.GRAB)(i))); if (has(log, 'overboard', { id: 1, treason: false }) && c.state === 'hanging') near = true; } assert.ok(near, 'over, and hanging next to them'); assert.ok(!has(log, 'rescued')); s.dispose();
  [s, h, c] = edge(); c.balance = 80; s.gravity.announce('heavy', 0.01); run(s, 60); h.grip = 9; log = run(s, 90, press(1, BTN.GRAB)); assert.ok(has(log, 'overboard', { id: 1 }), 'two times the weight'); s.dispose();
  [s, h, c] = edge(); const t = s.characters[2]; t.spawn(6.7, 0.82, 2.2, Math.PI / 2); run(s, 5); log = run(s, 70, (i) => [N, cmd({ buttons: i === 1 ? BTN.GRAB : 0 }), cmd({ buttons: i === 2 ? BTN.HEAVY : 0, aim: Math.PI / 2 })]); assert.ok(has(log, 'rescueBroken', { target: 0 })); assert.ok(!has(log, 'rescued')); s.dispose();
});

test('edge: the one below can pull, the one above can let go, and both are called what they are', () => {
  let [s, h, c] = edge(); let log = run(s, 200, (i) => [cmd({ buttons: i > 6 && i % 6 === 0 ? BTN.LIGHT : 0 }), cmd({ buttons: i === 1 ? BTN.GRAB : 0 })]);
  assert.ok(has(log, 'overboard', { id: 1, treason: true }) && has(log, 'moment', { kind: 'BETRAYAL', id: 0, other: 1 })); assert.ok(has(log, 'climbed', { id: 0 }), 'up over the helper’s back'); s.dispose();
  [s, h, c] = edge(); log = run(s, 200, (i) => [N, cmd({ buttons: i === 1 ? BTN.GRAB : i === 30 ? BTN.HEAVY : 0 })]); assert.ok(has(log, 'moment', { kind: 'BETRAYAL', id: 1, other: 0 })); assert.equal(log.find((e) => e.type === 'ko').by, 1); s.dispose();
  [s, h, c] = edge(); log = run(s, 60, (i) => [N, cmd({ buttons: i === 1 || i === 30 ? BTN.GRAB : 0 })]); assert.ok(!has(log, 'moment') && h.state === 'hanging', 'letting go politely is no crime'); s.dispose();
});

test('flip: everybody floats, nobody leaves for good, then it all comes down; steering decides where', () => {
  const s = fight([[0, 0], [3, 2], [-3, -2], [0, 4]]), top = [0, 0, 0, 0]; s.gravity.announce('flip', 0.02); s.gravity.dir = { x: 1, z: 0 }; let landed = 0, cone = 0;
  const home = (c) => { const l = Math.hypot(c.pos.x, c.pos.z) || 1; return cmd({ mx: -c.pos.x / l, mz: -c.pos.z / l }); };
  for (let i = 0; i < 60 * 8; i++) { const l = run(s, 1, () => [N, home(s.characters[1]), home(s.characters[2]), home(s.characters[3])]); landed += l.filter((e) => e.type === 'land' && e.speed > 8).length; s.characters.forEach((c, k) => { top[k] = Math.max(top[k], c.pos.y); }); cone = Math.max(cone, s.props[0].pos.y); }
  assert.ok(top.every((y) => y > 7 && y < 16), `heights ${top.map((y) => y.toFixed(1))}`); assert.ok(cone > 5, 'loose things fly, too'); assert.ok(landed >= 3); assert.equal(s.gravity.vector.y, CONFIG.physics.gravity);
  for (const k of [1, 2, 3]) assert.ok(s.characters[k].grounded && s.characters[k].lives === 3); s.dispose();
  const q = fight([[5.5, 0]]), c = q.characters[0]; q.gravity.announce('flip', 0.02); q.gravity.dir = { x: 1, z: 0 }; assert.ok(has(run(q, 60 * 9), 'ko', { id: 0 }), 'sitting still near the edge is not a plan'); q.dispose();
});

test('flip: brings back the fallen and frees the hanging', () => {
  const s = fight([[0, 0]]), c = s.characters[0], h = s.characters[1]; h.spawn(9.55, 0.3, 2.2, -Math.PI / 2); run(s, 25); h.grip = 9; c.spawn(12, 3.2, 0, 0); s.gravity.announce('flip', 0.35);
  const l = run(s, 60 * 7, (i) => [cmd({ mx: i > 45 && c.pos.x > 3 ? -1 : 0 }), cmd({ mx: h.pos.x > 3 ? -1 : 0 })]); assert.ok(has(l, 'fall', { id: 0 }) && has(l, 'lifted', { id: 0 }), l.filter((e) => e.id === 0).map((e) => e.type).join()); assert.ok(has(l, 'moment', { kind: 'NOT_TODAY', id: 0, how: 'gravity' })); assert.ok(c.lives === 3 && c.grounded && h.lives === 3 && h.grounded && !h.hanging); s.dispose();
});

test('roof: four strips in the last half minute, each with a warning; what is on them goes along', () => {
  const s = fight(); s.timeLeft = 30.5; const sizes = [], log = []; const c = s.characters; c.forEach((x, i) => { x.lives = 3; }); let hit = 0;
  for (let i = 0; i < 60 * 30; i++) { for (const x of c) if (x.active && Math.hypot(x.pos.x, x.pos.z) > 4) x.spawn(x.id - 1.5, 0.82, 0, 0); const l = run(s, 1); log.push(...l); if (has(l, 'crumble')) { sizes.push([s.roof.x1 - s.roof.x0, s.roof.z1 - s.roof.z0].map((v) => +v.toFixed(1)).join('x')); for (const p of s.props) if (p.pos.y > 0 && s.roof.has(p.pos.x, p.pos.z, 0.3)) hit++; } }
  assert.equal(log.filter((e) => e.type === 'crumbleWarn').length, 4); assert.equal(sizes.length, 4); assert.equal(sizes.at(-1), '12x8.4'); const w = log.filter((e) => e.type === 'crumbleWarn'), f = log.filter((e) => e.type === 'crumble'); w.forEach((e, i) => assert.ok(Math.abs((f[i].tick - e.tick) / 60 - CONFIG.crumble.warning) < 0.05));
  assert.ok(s.props.every((p) => p.pos.y < 0 || s.roof.has(p.pos.x, p.pos.z, -0.4)), 'nothing floats where the roof was'); assert.ok(s.roof.solids.every((x) => !x.col.isEnabled()), 'hut, fans and vent are gone'); s.dispose();
});

test('roof: standing on the shaking strip costs a life, the new edge can be held, bots leave in time', () => {
  const s = fight(), c = s.characters[0]; s.timeLeft = 30; run(s, 3); const st = s.roof.strip(), out = [[1, 0], [-1, 0], [0, 1], [0, -1]][st.side], mid = { x: (st.x0 + st.x1) / 2, z: (st.z0 + st.z1) / 2 };
  assert.equal(s.roof.phase, 'warn'); assert.ok(!(mid.x > s.roof.safe.x0 && mid.x < s.roof.safe.x1 && mid.z > s.roof.safe.z0 && mid.z < s.roof.safe.z1)); const x = out[0] ? mid.x : 1, z = out[1] ? mid.z : 0.6;
  c.spawn(x + out[0] * 0.8, 0.82, z + out[1] * 0.8, 0); const near = s.characters[1]; near.spawn(out[0] ? (st.side ? st.x1 - 0.5 : st.x0 + 0.5) : -2, 0.82, out[1] ? (st.side === 3 ? st.z1 - 0.5 : st.z0 + 0.5) : -1.6, 0);
  let hung = false; const l = run(s, 60 * 5, () => { hung ||= near.state === 'hanging'; return []; }); assert.ok(has(l, 'crumble') && has(l, 'ko', { id: 0 })); assert.ok(hung, 'the new edge works like the old one'); s.dispose();
  let on = 0, all = 0; for (let k = 0; k < 10; k++) { const h = new MatchHost(ROSTER.map((r) => ({ rosterId: r.id, ai: r.ai })), 700 + k); h.sim.timeLeft = 30; h.sim.countdown = 0.01; for (let i = 0; i < 60 * 20 && h.sim.phase !== 'over'; i++) { const r = h.sim.roof, about = r.phase === 'warn' && r.t < 0.02; h.step([]); if (about) for (const b of h.sim.characters) if (b.active && b.grounded) { all++; if (b.edge < 0) on++; } h.sim.events.length = 0; } h.dispose(); }
  assert.ok(all > 60 && on / all < 0.2, `${on} of ${all} still on it`);
});

test('moments: revenge once per grudge, double, karma, denied; chains only when the stories touch', () => {
  const s = fight(), tell = []; const out = (id, by) => { s.characters[id].lastHitBy = by; s.emit('ko', { id, by, lives: 2, out: false, x: 0, z: 0 }); }, wait = (sec) => { s.tick += Math.round(sec * 60); }, take = () => { const m = s.events.filter((e) => e.type === 'moment').map((e) => `${e.kind}:${e.id}>${e.other}x${e.chain}`); s.events.length = 0; return m; };
  out(0, 1); wait(6); out(1, 0); assert.deepEqual(take(), ['REVENGE:0>1x1']); wait(9); out(1, 0); assert.deepEqual(take(), [], 'even is even');
  wait(9); out(2, 3); wait(1); out(1, 3); assert.deepEqual(take(), ['DOUBLE:3>2x1']); wait(9); out(0, 2); wait(1); out(2, 0); assert.deepEqual(take(), ['DOUBLE:2>0x1'.replace('2>0', '0>2'), 'REVENGE:0>2x2'], 'both at once, linked');
  wait(12); s.emit('stomp', { id: 1, by: 3, how: 'kick', climbing: true }); assert.deepEqual(take(), ['DENIED:3>1x1']); wait(3); out(3, null); assert.deepEqual(take(), ['KARMA:3>1x2']); wait(12); out(3, null); assert.deepEqual(take(), [], 'forgiven');
  s.dispose();
});

test('moments: nobody helps you and gets away with a knockout unnoticed', () => {
  const s = fight(); s.emit('rescued', { id: 2, target: 1 }); s.events.length = 0; s.tick += 200; s.emit('ko', { id: 2, by: 1, lives: 1, out: false, x: 0, z: 0 }); assert.ok(s.events.some((e) => e.type === 'moment' && e.kind === 'BETRAYAL' && e.id === 1 && e.other === 2 && e.how === 'ungrateful')); s.dispose();
});

test('network: a broken roof, a flipped sky and a rescue in progress survive a snapshot', () => {
  const [s, h, c] = edge(); s.timeLeft = 29.9; h.grip = 9; run(s, 60 * 5); s.gravity.announce('flip', 0.01); run(s, 40); const w = new Writer(8192); syncState(w, s); const t = new Simulation({ seed: 99, roster: ROSTER.map((r) => r.id) }); syncState(new Reader(w.done()), t);
  assert.deepEqual([t.roof.x0, t.roof.x1, t.roof.z0, t.roof.z1, t.roof.n, t.roof.phase], [s.roof.x0, s.roof.x1, s.roof.z0, s.roof.z1, s.roof.n, s.roof.phase]); assert.ok(s.roof.n === 1 && t.gravity.rising); s.roof.barriers.forEach((b, i) => { assert.equal(t.roof.barriers[i].on, b.on); assert.equal(t.roof.barriers[i].col.isEnabled(), b.on); });
  run(s, 60); run(t, 60); s.characters.forEach((x, i) => assert.ok(Math.hypot(x.pos.x - t.characters[i].pos.x, x.pos.y - t.characters[i].pos.y, x.pos.z - t.characters[i].pos.z) < 0.05, `player ${i} drifts`)); s.dispose(); t.dispose();
  const [q, a, b] = edge(); run(q, 20, press(1, BTN.GRAB)); assert.equal(b.rescue, 0); const v = new Writer(8192); syncState(v, q); const u = new Simulation({ seed: 3, roster: ROSTER.map((r) => r.id) }); syncState(new Reader(v.done()), u); assert.ok(u.characters[1].rescue === 0 && u.characters[0].savior === 1); assert.ok(has(run(u, 90), 'rescued', { id: 1, target: 0 })); q.dispose(); u.dispose();
});

// ------------------------------------------------------------ the first seconds ---
test('bumper: sends people back until the first gravity warning, and only for people who stay down', () => {
  const blow = (up) => { const s = fight([[7.6, 2.2]]), c = s.characters[0]; if (up) s.bumper.inflate(); c.balance = 10; s.combat.applyHit(s.characters[1], c, { kind: 'heavy', dx: 1, dz: 0, speed: 6.4, lift: 3.2, damage: 20, stagger: 0.6, at: { x: 7, y: 1, z: 2.2 } }); const log = run(s, 180), r = { ko: has(log, 'ko'), boing: has(log, 'boing', { id: 0 }), x: c.pos.x }; s.dispose(); return r; };
  assert.ok(blow(false).ko); const b = blow(true); assert.ok(!b.ko && b.boing && b.x < 7.8, JSON.stringify(b));
  for (const [x, z, mx, mz] of [[-7, 1, -1, 0], [1, 5, 0, 1], [3.5, -5, 0, -1]]) { const s = fight([[x, z]]); s.bumper.inflate(); const log = run(s, 120, () => [cmd({ mx, mz, buttons: BTN.DASH })]); assert.ok(!has(log, 'fall') && has(log, 'boing'), `running into it at ${x} ${z}`); s.dispose(); }
  const j = fight([[5.5, 2.2]]); j.bumper.inflate(); const over = run(j, 150, (i) => [cmd({ mx: 1, buttons: j.characters[0].pos.x > 5.8 ? BTN.JUMP : 0 })]); assert.ok(has(over, 'fall', { id: 0 }), 'a jump clears it'); j.dispose();
  const s = new Simulation({ seed: 4, roster: ROSTER.map((r) => r.id) }); s.countdown = 0.05; const log = []; let up = 0; for (let i = 0; i < 60 * 14; i++) { log.push(...run(s, 1)); if (s.bumper.up) up++; }
  const warn = log.find((e) => e.type === 'gravityWarn').tick, pop = log.filter((e) => e.type === 'bumperPop'); assert.ok(pop.length === 1 && Math.abs((warn - pop[0].tick) / 60 - CONFIG.bumper.early) < 0.05 && up / 60 > 3.9 && up / 60 < 6.7, `${up / 60} s`); assert.ok(!s.bumper.up && s.bumper.cols.every((c) => !c.isEnabled())); s.dispose();
});

test('black hole: opens on the roof, leaves over an edge, whatever is left of it', () => {
  const sides = new Set(); for (let seed = 0; seed < 24; seed++) { const s = fight([], seed); if (seed % 2) { s.roof.n = 4; s.roof.phase = 'wait'; s.roof.t = 99; s.roof.apply(); } s.gravity.announce('hole', 0.01); const g = s.gravity, a = { ...g.point }, b = { x: a.x + g.dir.x, z: a.z + g.dir.z }; assert.ok(s.roof.has(a.x, a.z, 1.5)); assert.ok(!s.roof.has(b.x, b.z, -2)); sides.add(Math.abs(b.x) > s.roof.x1 + 1 ? Math.sign(b.x) : 2 * Math.sign(b.z)); s.dispose(); } assert.equal(sides.size, 4);
});

test('black hole: takes who stands around, not who runs; digging in helps; eats loose things and gives them back', () => {
  const s = fight([[2.6, 0.6], [-6.5, 0.5], [2.6, -0.6], [-6, -3]]); s.gravity.announce('hole', 0.01); Object.assign(s.gravity, { point: { x: 0, z: 0 }, dir: { x: 11.2, z: 0 }, duration: 6 }); s.gravity.t = 0.01; s.props[0].body.setTranslation({ x: 1.5, y: 0.4, z: 1.2 }, true);
  const log = run(s, 60 * 8, () => { const c = s.characters[2]; return [N, N, cmd({ mx: c.pos.x > -5 ? -1 : 0, mz: c.pos.z > -3 ? -0.6 : 0 }), N]; });
  assert.ok(has(log, 'ko', { id: 0 }), 'the one who stood there'); assert.equal(s.characters[2].lives, 3); assert.equal(s.characters[1].lives, 3); assert.ok(has(log, 'swallow')); assert.equal(s.gravity.hole.w, 0); run(s, 60 * 8); assert.ok(s.props.every((p) => p.pos.y > -1 && p.body.isEnabled()), 'all props are back'); s.dispose();
  const drag = (b) => { const q = fight([[4, 0]]), x = q.characters[0]; q.gravity.announce('hole', 0.01); Object.assign(q.gravity, { point: { x: 0, z: 0 }, dir: { x: 0.1, z: 0 }, duration: 6 }); run(q, 70, () => [cmd({ buttons: b })]); const r = 4 - x.pos.x; q.dispose(); return r; }; assert.ok(drag(0) > 1.5 && drag(BTN.BLOCK) < drag(0) * 0.6, `${drag(0)} ${drag(BTN.BLOCK)}`);
});

test('network: ring and black hole are the same on both ends', () => {
  const s = fight([[2, 1]]); s.bumper.inflate(); const copy = () => { const w = new Writer(8192); syncState(w, s); const t = new Simulation({ seed: 9, roster: ROSTER.map((r) => r.id) }); syncState(new Reader(w.done()), t); return t; };
  let t = copy(); assert.ok(t.bumper.up && t.bumper.cols.every((c) => c.isEnabled())); t.dispose(); s.gravity.announce('hole', 0.01); run(s, 90); t = copy(); assert.ok(!t.bumper.up && Math.abs(t.gravity.hole.x - s.gravity.hole.x) < 1e-3 && t.gravity.hole.w === s.gravity.hole.w);
  run(s, 45); run(t, 45); s.characters.forEach((c, i) => assert.ok(Math.hypot(c.pos.x - t.characters[i].pos.x, c.pos.z - t.characters[i].pos.z) < 0.05)); s.dispose(); t.dispose();
});

test('slow computers: ring and black hole look the same at 10 frames a second as at 144', () => {
  const look = (fps) => { const b = new Bumper(new THREE.MeshBasicMaterial(), ARENA), h = new BlackHole(); let dent = 0, rough = 0, size = 0; for (let i = 0; i < fps * 6; i++) { if (i === fps) b.hit(8, 1, 9); b.update(1 / fps, true); b.push.forEach((x, k) => { dent = Math.max(dent, Math.abs(x)); rough = Math.max(rough, Math.abs(x - b.push[(k + 1) % b.push.length])); }); h.update(1 / fps, { kind: 'hole', phase: i < fps * 4 ? 'active' : 'recover', hole: { x: 0, z: 0 } }); size = Math.max(size, h.k); } return { dent, rough, size, rest: Math.max(...b.push.map(Math.abs)), shut: h.k }; };
  const good = look(144); assert.ok(good.dent > 0.2 && good.dent < 1);
  for (const fps of [60, 30, 20, 15, 10]) { const x = look(fps); assert.ok(Math.abs(x.dent - good.dent) < 0.25 && x.rough < good.rough + 0.12 && x.rest < 0.01, `${fps} fps: ${JSON.stringify(x)}`); assert.ok(x.size < 1.6 && x.shut === 0, `${fps} fps, hole ${x.size}`); }
});

test('schedule: after the opener every kind is equally likely', () => {
  const kinds = GRAVITY_KINDS.filter((k) => k !== CONFIG.gravity.firstKind), n = 6000, seen = [{}, {}];
  for (let i = 0; i < n; i++) { const sim = { cfg: CONFIG, rng: createRng(Math.imul(i + 1, 2654435761) >>> 0), emit() {}, bumper: { pop() {} } }, g = new GravityDirector(sim); g.lastKind = g._draw(); for (const o of seen) { const k = g.lastKind = g._draw(); o[k] = (o[k] ?? 0) + 1; } }
  for (const o of seen) for (const k of kinds) assert.ok(Math.abs(o[k] / n - 1 / kinds.length) < 0.02, `${k}: ${(100 * o[k] / n).toFixed(1)} %`);
});

test('warnings: the roof and gravity never talk at the same time, nor right after each other', () => {
  let both = 0, near = 99; for (let k = 0; k < 12; k++) { const h = new MatchHost(ROSTER.map((r) => ({ rosterId: r.id, ai: r.ai })), 60 + k), s = h.sim, at = { gravityWarn: [], crumbleWarn: [] }; for (let i = 0; i < 60 * 110 && s.phase !== 'over'; i++) { h.step([]); if (s.gravity.phase === 'warn' && s.roof.phase === 'warn') both++; for (const e of s.events) at[e.type]?.push(e.tick / 60); s.events.length = 0; } for (const a of at.gravityWarn) for (const b of at.crumbleWarn) near = Math.min(near, Math.abs(a - b)); h.dispose(); }
  assert.equal(both, 0); assert.ok(near >= 2.5, `${near.toFixed(1)} s apart`);
});

test('shouts: danger first, stories after, small talk never', () => {
  const s = new Shouts(), M = (n) => ({ time: 1, prio: PRIO.MOMENT, n }); s.hold = true; assert.equal(s.say(M(1)), false); assert.equal(s.step(2.5), null, 'waits for the warning to end'); s.hold = false; assert.equal(s.step(0.1).n, 1); s.say(M(2)); assert.equal(s.step(0.1).n, 1); assert.equal(s.step(0.9).n, 2);
  s.clear(); s.say({ time: 1, prio: PRIO.WARNING, n: 'w' }); s.say({ time: 1, prio: PRIO.KO, n: 'k' }); assert.equal(s.step(0.1).n, 'w'); assert.equal(s.step(1), null, 'small talk is dropped, not queued');
});

test('looks: four different shapes on one and the same body', () => {
  const at = {}, area = (a, b) => { let i = 0, u = 0; for (let y = -0.5; y < 1.1; y += 0.02) { const p = r(a, y), q = r(b, y); i += Math.min(p, q); u += Math.max(p, q); } return i / u; }, r = (id, y) => (y > at[id].y1 ? 0 : at[id].sample(y)[0]);
  for (const { id } of ROSTER) { at[id] = new Profile(LOOKS[id].profile); assert.equal(LOOKS[id].profile[0][1], -0.5, `${id} stands on the same floor`); }
  const ids = Object.keys(at); ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => assert.ok(area(a, b) < 0.86, `${a} and ${b}: ${area(a, b).toFixed(2)}`)));
  assert.ok(r('bonk', -0.1) > r('bonk', 0.4) * 1.35, 'pear'); assert.ok(r('bruiser', 0.32) > r('bruiser', -0.2) * 1.6 && LOOKS.bruiser.glove >= 1.25, 'shoulders and gloves');
  assert.ok(ids.every((k) => k === 'zip' || at.zip.y1 > at[k].y1 + 0.2 && r('zip', 0) < r(k, 0)), 'long and lean');
  const sims = ROSTER.map((x) => { const s = new Simulation({ seed: 4, roster: [x.id, 'bonk'] }), c = s.characters[0]; const v = [c.halfHeight, c.body.mass(), c.pos.y]; s.dispose(); return JSON.stringify(v); });
  assert.equal(new Set(sims).size, 1, 'the rules know nothing about it');
});

test('bumper: a sign first, then the ring goes, then the warning; the sign needs no extra network data', () => {
  for (const seed of [1000, 1001, 1002, 1003]) {
    const h = new MatchHost(ROSTER.map((r) => ({ rosterId: r.id, ai: r.ai })), seed), s = h.sim, at = {}; let last = 0;
    for (let i = 0; i < 60 * 20 && !at.warn; i++) { h.step([]); const k = s.bumper.leak; if (k > 0) { at.sign ??= s.tick; assert.ok(s.bumper.up && k >= last, 'it still holds, and only gets worse'); last = k; if (s.tick === at.sign + 30) { const w = new Writer(8192); syncState(w, s); const u = new Simulation({ seed: 3, roster: ROSTER.map((r) => r.id) }); syncState(new Reader(w.done()), u); assert.ok(Math.abs(u.bumper.leak - k) < 1e-6); u.dispose(); } } for (const e of s.events) { if (e.type === 'bumperPop') at.pop = s.tick; if (e.type === 'gravityWarn') at.warn = s.tick; } s.events.length = 0; }
    assert.ok(Math.abs((at.pop - at.sign) / 60 - CONFIG.bumper.notice) < 0.05, 'time to react'); assert.ok(Math.abs((at.warn - at.pop) / 60 - 0.2) < 0.05, 'and no long gap without either'); assert.equal(s.bumper.leak, 0); h.dispose();
  }
});

test('bots: somebody who only throws quick punches gets the longer arm, at a distance, and more reliably on higher levels', () => {
  const read = {};
  for (const level of ['easy', 'normal', 'hard']) { let poked = 0, heavies = 0, near = 0, n = 0;
    for (let k = 0; k < 24; k++) {
      const s = fight([[0, 0], [3.2, 0.4]]), bot = new AIController(s, 1, ['aggressive', 'opportunist', 'defensive', 'chaotic'][k % 4], 50 + k, level), c = s.characters[1]; let was = 0, seen = false;
      for (let i = 0; i < 420; i++) { const cmd = i < 150 && Math.hypot(c.pos.x, c.pos.z) < 2.6 ? { mx: 1, mz: 0, aim: null, buttons: 0 } : bot.command(1 / 60); if (i < 150) bot._watch(1 / 60); s.step([{ mx: 0, mz: 0, aim: null, buttons: i % 12 === 0 ? BTN.LIGHT : 0 }, cmd, null, null].map((x) => x ?? { mx: 0, mz: 0, aim: null, buttons: 0 })); s.events.length = 0; if (bot.mode === 'poke') seen = true; if (bot.mode === 'poke' && cmd.buttons & BTN.HEAVY && !(was & BTN.HEAVY)) { heavies++; if (Math.hypot(c.pos.x - s.characters[0].pos.x, c.pos.z - s.characters[0].pos.z) < 1.5) near++; } was = cmd.buttons; }
      n++; if (seen) poked++; s.dispose();
    } read[level] = poked / n; assert.ok(level === 'easy' || heavies > 4, `${level}: ${heavies} long punches`); assert.ok(near <= heavies * 0.5, `${near} of ${heavies} from close by`); }
  assert.ok(read.easy < read.hard && read.normal > 0.5 && read.hard > 0.75, JSON.stringify(read));
});

test('contour: only when something really is in the way', () => {
  const cam = { x: 0, y: 8, z: 14 }, me = { x: 0, y: 0.8, z: 0 }, roof = { x0: -9, x1: 9, z0: -7, z1: 7, boxes: [{ x: -7.35, y: 1.15, z: -5.75, hx: 1.35, hy: 1.15, hz: 1 }] };
  assert.equal(isHidden(cam, me, [], [], roof), false); assert.equal(isHidden(cam, me, [{ x: 0.2, y: 0.8, z: 1.1 }], [], roof), true, 'somebody in front'); assert.equal(isHidden(cam, me, [{ x: 0, y: 0.8, z: -1.2 }], [], roof), false, 'somebody behind'); assert.equal(isHidden(cam, me, [{ x: 1.8, y: 0.8, z: 1 }], [], roof), false, 'next to us');
  assert.equal(isHidden(cam, me, [], [{ x: 0, y: 0.6, z: 0.9 }], roof), true, 'a barrel'); assert.equal(isHidden(cam, { x: -7.3, y: 0.8, z: -7.2 }, [], [], roof), true, 'behind the stair house');
  assert.equal(isHidden(cam, { x: 0, y: -1.2, z: -7.5 }, [], [], roof), true, 'hanging at the far edge'); assert.equal(isHidden(cam, { x: 0, y: -1.2, z: 7.5 }, [], [], roof), false, 'hanging at the near one');
});
