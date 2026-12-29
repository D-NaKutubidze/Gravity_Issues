/** Headless gameplay tests against the real physics. Run: npm test */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, ROSTER } from '../src/config.js';
import { initPhysics, Simulation } from '../src/sim/Simulation.js';
import { MatchHost } from '../src/sim/MatchHost.js';
import { BTN } from '../src/sim/command.js';
import { ARENA } from '../src/sim/arenaLayout.js';

await initPhysics();
const N = { mx: 0, mz: 0, aim: null, buttons: 0 };
const cmd = (o) => ({ ...N, ...o });

/** A running fight with everyone parked where the test wants them. */
function fight(places = [[0, 0, 0]], seed = 1) {
  const s = new Simulation({ seed, roster: ROSTER.map((r) => r.id) });
  s.phase = 'fight'; s.gravity.scheduling = false;
  const park = [[-6, 4], [6, 4], [6, -3], [-6, -2]];
  s.characters.forEach((c, i) => { const p = places[i]; if (p) c.spawn(p[0], 0.82, p[1], p[2] ?? 0); else c.spawn(park[i][0], 0.82, park[i][1], 0); });
  s.world.step(); run(s, 20);
  s.events.length = 0;
  return s;
}
function run(s, ticks, f = () => [], each) { const log = []; for (let i = 0; i < ticks; i++) { const c = f(i); s.step([0, 1, 2, 3].map((k) => c[k] ?? N)); log.push(...s.events); s.events.length = 0; each?.(i, log); } return log; }
const flat = (v) => Math.hypot(v.x, v.z);
const tap = (b, from = 0, extra = {}) => (i) => [cmd({ ...extra, buttons: i === from ? b : 0 })];

test('movement: accelerates, reaches top speed, stops without skating, all directions', () => {
  for (const [mx, mz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.707, 0.707]]) {
    const s = fight(), c = s.characters[0];
    run(s, 3, () => [cmd({ mx, mz })]);
    assert.ok(flat(c.vel) < 3, 'not instant');
    run(s, 30, () => [cmd({ mx, mz })]);
    assert.ok(Math.abs(flat(c.vel) - CONFIG.character.maxSpeed) < 0.4, `top speed ${flat(c.vel)}`);
    assert.ok(c.vel.x * mx + c.vel.z * mz > 6);
    const a = { ...c.pos }; run(s, 30);
    assert.ok(flat(c.vel) < 0.15, 'stopped'); assert.ok(Math.hypot(c.pos.x - a.x, c.pos.z - a.z) < 1, 'short stop');
    s.dispose();
  }
});

test('jump: apex matches gravity, coyote time and buffer work, lands on feet', () => {
  const s = fight(), c = s.characters[0]; let top = 0;
  const log = run(s, 90, tap(BTN.JUMP), () => { top = Math.max(top, c.pos.y); });
  assert.ok(top - 0.8 > 1.3 && top - 0.8 < 1.75, `apex ${top - 0.8}`);
  assert.equal(log.filter((e) => e.type === 'jump').length, 1); assert.ok(log.some((e) => e.type === 'land' && e.id === 0));
  assert.ok(c.grounded && Math.abs(c.pos.y - 0.8) < 0.06);
  // pressed 5 ticks before touching down -> buffered
  c.spawn(0, 1.6, 0, 0); let pressed = false;
  const l2 = run(s, 60, () => { const near = !pressed && c.pos.y < 1.2; if (near) pressed = true; return [cmd({ buttons: near ? BTN.JUMP : 0 })]; });
  assert.ok(l2.some((e) => e.type === 'jump'), 'buffered jump');
  // run off the edge and press jump 3 ticks after losing the floor (coyote) or 15 ticks after (too late)
  for (const [late, ok] of [[3, true], [15, false]]) {
    c.spawn(6, 0.82, 1.5, 0); run(s, 5); let off = 0;
    const l3 = run(s, 70, () => { if (!c.grounded && c.pos.x > 8.8) off++; return [cmd({ mx: 1, buttons: off === late ? BTN.JUMP : 0 })]; });
    assert.equal(l3.some((e) => e.type === 'jump'), ok, `coyote ${late}`);
  }
  s.dispose();
});

test('light punch: spatial, once per swing, three-hit combo, no stun-lock', () => {
  const s = fight([[0, 0, 0], [0, 1.2, Math.PI]]);
  let log = run(s, 20, tap(BTN.LIGHT));
  assert.equal(log.filter((e) => e.type === 'hit' && e.id === 1).length, 1);
  s.dispose();
  const m = fight([[0, 0, 0], [0, 4, Math.PI]]); // out of range
  log = run(m, 30, tap(BTN.LIGHT)); assert.equal(log.filter((e) => e.type === 'hit').length, 0); m.dispose();
  const c = fight([[0, -4, 0], [0, -2.9, Math.PI]]);
  log = run(c, 110, (i) => [cmd({ mz: 1, buttons: i % 8 === 0 ? BTN.LIGHT : 0 })]);
  assert.ok(log.some((e) => e.type === 'attack' && e.kind === 'finisher'), 'finisher reached');
  // The victim must get free moments even under constant mashing
  const t = c.characters[1]; let free = 0;
  run(c, 240, (i) => { const a = c.characters[0]; const dx = t.pos.x - a.pos.x, dz = t.pos.z - a.pos.z, d = Math.hypot(dx, dz) || 1; if (t.free) free++; return [cmd({ mx: dx / d, mz: dz / d, buttons: i % 6 === 0 ? BTN.LIGHT : 0 })]; });
  assert.ok(free > 40, `free ticks ${free}`); c.dispose();
});

test('heavy punch: windup 0.35 s, much stronger than light, whiff leaves recovery', () => {
  const s = fight([[0, -3, 0], [0, -1.8, Math.PI]]);
  let at = -1; run(s, 40, tap(BTN.HEAVY), (i, log) => { if (at < 0 && log.some((e) => e.type === 'hit')) at = i; });
  assert.ok(at / 60 >= 0.33 && at / 60 <= 0.5, `connects at ${at / 60}`);
  const v = s.characters[1]; assert.ok(v.pos.z > 0, `flew to ${v.pos.z}`); assert.equal(v.balance, 100 - CONFIG.combat.heavy.damage); s.dispose();
  const m = fight(); run(m, 35, tap(BTN.HEAVY)); assert.equal(m.characters[0].state, 'recovery'); m.dispose();
});

test('balance: low balance means more knockback, regenerates after a delay', () => {
  const fly = (bal) => { const s = fight([[0, -4, 0], [0, -2.8, Math.PI]]); s.characters[1].balance = bal; let p = 0; for (const e of run(s, 40, tap(BTN.HEAVY))) if (e.type === 'hit') p = e.power; s.dispose(); return p; };
  assert.ok(fly(10) > fly(100) * 1.7);
  const s = fight(); s.characters[0].balance = 40; s.characters[0].balanceT = 0;
  run(s, 60); assert.equal(s.characters[0].balance, 40); run(s, 60 * 4); assert.ok(s.characters[0].balance > 55); s.dispose();
});

test('block: reduces knockback, costs stamina, perfect block stuns attacker, grab beats it, cannot camp', () => {
  const hit = (block, early) => { const s = fight([[0, -3, 0], [0, -1.8, Math.PI]]); let r; for (const e of run(s, 40, (i) => [cmd({ buttons: i === (early ? 25 : 0) ? BTN.HEAVY : 0 }), cmd({ buttons: block ? BTN.BLOCK : 0 })])) if (e.type === 'hit') r = e; const o = { r, st: s.characters[1].stamina, stun: s.characters[0].stun }; s.dispose(); return o; };
  const open = hit(false), b = hit(true, false);
  assert.ok(b.r.blocked && b.r.power < open.r.power * 0.5); assert.ok(b.st < 75);
  const p = fight([[0, -3, 0], [0, -1.8, Math.PI]]);
  const log = run(p, 26, (i) => [cmd({ buttons: i === 0 ? BTN.HEAVY : 0 }), cmd({ buttons: i > 14 ? BTN.BLOCK : 0 })]);
  assert.ok(log.some((e) => e.type === 'hit' && e.perfect)); assert.ok(p.characters[0].stun > 0); p.dispose();
  const g = fight([[0, 0, 0], [0, 1.1, Math.PI]]);
  assert.ok(run(g, 20, (i) => [cmd({ buttons: i === 5 ? BTN.GRAB : 0 }), cmd({ buttons: BTN.BLOCK })]).some((e) => e.type === 'grab')); g.dispose();
  const c = fight(); run(c, 60 * 6, () => [cmd({ buttons: BTN.BLOCK })]); assert.ok(c.characters[0].stamina < 15); c.dispose();
});

test('grab: joins bodies, slows holder, auto-releases, struggling is faster; throw follows input and spins', () => {
  const s = fight([[0, 0, 0], [0, 1.1, Math.PI]]), [a, b] = s.characters;
  run(s, 14, tap(BTN.GRAB)); assert.equal(a.holding, b); assert.ok(a.joint);
  run(s, 40, () => [cmd({ mx: -1 })]); assert.ok(flat(a.vel) < 3.4 && flat(a.vel) > 1.5, `holder ${flat(a.vel)}`); assert.ok(Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) < 1.5, 'carried along');
  const log = run(s, 90); assert.ok(log.some((e) => e.type === 'release' && e.reason === 'escape')); assert.equal(s.world.impulseJoints.len(), 0); s.dispose();

  const q = fight([[0, 0, 0], [0, 1.1, Math.PI]]); run(q, 14, tap(BTN.GRAB)); let t = 0;
  while (q.characters[0].holding && t < 200) { run(q, 1, () => [N, cmd({ buttons: t % 6 < 3 ? BTN.LIGHT : 0 })]); t++; } assert.ok(t < 95, `escaped in ${t}`); q.dispose();

  const w = fight([[0, 0, 0], [0, 1.1, Math.PI]]); run(w, 14, tap(BTN.GRAB));
  const l = run(w, 14, (i) => [cmd({ mx: 1, buttons: i === 10 ? BTN.GRAB : 0 })]); const th = l.find((e) => e.type === 'throw');
  assert.ok(th && th.dx > 0.95); const v = w.characters[1]; assert.ok(v.vel.x > 4); assert.equal(v.state, 'thrown'); const sp = v.body.angvel(); assert.ok(Math.hypot(sp.x, sp.y, sp.z) > 5); w.dispose();
});

test('dash: burst with cooldown and stamina cost, shoves, rescues in the air', () => {
  const s = fight([[-4, 0, 0]]), c = s.characters[0];
  const log = run(s, 60, (i) => [cmd({ mx: 1, buttons: i % 2 ? BTN.DASH : 0 })]);
  assert.equal(log.filter((e) => e.type === 'dash').length, 1, 'no spamming'); s.dispose();
  const h = fight([[0, 0, 0], [0, 1.9, 0]]); assert.ok(run(h, 20, tap(BTN.DASH, 0, { mz: 1 })).some((e) => e.type === 'hit' && e.kind === 'dash' && e.id === 1), 'shove'); h.dispose();
  const a = fight([[0, 0, 0]]), d = a.characters[0]; d.spawn(ARENA.halfX + 1.2, 1.2, 1, 0);
  run(a, 70, (i) => [cmd({ mx: -1, buttons: i === 4 ? BTN.DASH : 0 })]); assert.ok(d.active && d.grounded && d.pos.x < ARENA.halfX, `x ${d.pos.x} y ${d.pos.y}`); a.dispose();
});

test('gravity: every event really changes the physics and returns to normal', () => {
  const air = (kind) => { const s = fight(); if (kind) { s.gravity.announce(kind, 0.02); run(s, 60); } const c = s.characters[0]; let top = 0; run(s, 150, tap(BTN.JUMP), () => { top = Math.max(top, c.pos.y); }); s.dispose(); return top - 0.8; };
  const n = air(null), lo = air('low'), hi = air('heavy');
  assert.ok(lo > n * 2, `low ${lo} vs ${n}`); assert.ok(hi < n * 0.65, `heavy ${hi}`);
  const s = fight([[0, 0, 0], [0, 3, 0]]); s.gravity.announce('side', 0.02); s.gravity.dir = { x: 1, z: 0 }; const props = s.props.map((p) => p.pos.x);
  run(s, 100, () => [N, cmd({ buttons: BTN.BLOCK })]);
  assert.ok(s.characters[0].pos.x > 1.5, 'dragged'); assert.ok(s.characters[1].pos.x < s.characters[0].pos.x * 0.6, 'bracing helps'); assert.ok(s.props.some((p, i) => p.pos.x - props[i] > 0.5), 'props slide');
  s.dispose();
  const r = fight(); r.gravity.announce('heavy', 0.02); run(r, 60 * 12); assert.equal(r.gravity.phase, 'idle'); assert.equal(r.gravity.vector.y, CONFIG.physics.gravity); r.dispose();
});

test('gravity pulse: radial, weaker with distance, block helps', () => {
  const s = fight([[1.2, 0, 0], [5, 0, 0], [-1.2, 0, 0]]); s.gravity.announce('pulse', 0.2); s.gravity.point = { x: 0, z: 0 };
  const v = [0, 0, 0]; run(s, 30, () => [N, N, cmd({ buttons: BTN.BLOCK })], () => { for (let k = 0; k < 3; k++) v[k] = Math.max(v[k], flat(s.characters[k].vel)); });
  assert.ok(v[0] > v[1] + 1, `near ${v[0]} far ${v[1]}`); assert.ok(v[2] < v[0] * 0.5, `blocked ${v[2]}`); assert.ok(s.characters[0].vel.x > 0); s.dispose();
});

test('schedule: low gravity after 8-10 s with a 3 s warning, then 12-18 s apart with 2.5 s, no repeats, durations in range', () => {
  const firsts = [], second = new Set();
  for (let seed = 0; seed < 25; seed++) {
    const s = new Simulation({ seed, roster: ROSTER.map((r) => r.id) }); s.phase = 'fight'; s.timeLeft = 1e9; const g = s.gravity, W = [], St = [];
    s.emit = (type, d) => { if (type === 'gravityWarn') W.push([g.clock, d.time]); if (type === 'gravityStart') St.push([g.clock, d.kind, d.duration]); };
    s.combat.pulse = () => {};
    for (let i = 0; i < 60 * 130; i++) g.step(1 / 60);
    firsts.push(St[0][0]); second.add(St[1][1]); assert.equal(St[0][1], 'low'); assert.deepEqual(new Set(St.slice(0, 6).map((x) => x[1])).size, 6, 'all six kinds in the first round');
    St.forEach(([t, k, d], i) => { const warn = k === 'flip' ? 1.4 : i ? 2.5 : 3; assert.ok(Math.abs(t - W[i][0] - warn) < 0.1 && W[i][1] === warn, `warning ${t - W[i][0]}`); if (i) { const gap = t - St[i - 1][0]; assert.ok(gap > 10.8 && gap < 18.2, `gap ${gap}`); assert.notEqual(k, St[i - 1][1]); } if (k === 'flip') assert.ok(d >= 2.6 && d <= 3.4); else if (k === 'hole') assert.ok(d >= 5.5 && d <= 7); else if (k !== 'pulse') assert.ok(d >= 6 && d <= 10); });
    s.dispose();
  }
  assert.ok(firsts.every((t) => t > 7.9 && t < 10.1) && Math.max(...firsts) - Math.min(...firsts) > 1, 'varies within the window'); assert.equal(second.size, 5, 'and only the opener is fixed');
});

test('falling: life lost, attacker credited, respawn after 2 s with 1.5 s protection', () => {
  const s = fight([[7.2, 2, Math.PI / 2], [8.4, 2, -Math.PI / 2]]); s.characters[1].balance = 20;
  let ko = -1, back = -1; const log = run(s, 60 * 5, tap(BTN.HEAVY), (i, l) => { if (ko < 0 && l.some((e) => e.type === 'ko')) ko = i; if (back < 0 && l.some((e) => e.type === 'respawn')) { back = i; assert.ok(s.characters[1].protected); assert.ok(Math.abs(s.characters[1].protectT - 1.5) < 0.05); } });
  assert.equal(log.find((e) => e.type === 'ko').by, 0); assert.equal(s.characters[1].lives, 2); assert.equal(s.characters[0].stats.kos, 1); assert.ok(Math.abs((back - ko) / 60 - 2) < 0.1); s.dispose();
});

test('rules: last one standing, timer tie-breaks, sudden death always ends', () => {
  const s = fight(); for (const i of [1, 2, 3]) { s.characters[i].lives = 1; s.characters[i].spawn(20, 0, i, 0); } run(s, 120); assert.equal(s.phase, 'over'); assert.equal(s.winner.id, 0); s.dispose();
  const time = (f) => { const x = fight(); f(x.characters); x.timeLeft = 0.01; run(x, 3); return x; };
  let x = time((c) => { c[2].lives = 3; c[0].lives = c[1].lives = c[3].lives = 2; }); assert.equal(x.winner.id, 2); x.dispose();
  x = time((c) => { c[3].stats.kos = 2; }); assert.equal(x.winner.id, 3); x.dispose();
  x = time((c) => { c[0].balance = c[2].balance = c[3].balance = 50; }); assert.equal(x.winner.id, 1); x.dispose();
  x = time(() => {}); assert.ok(x.suddenDeath); run(x, 60 * 60); assert.equal(x.phase, 'over', 'idle players still get a result'); x.dispose();
});

test('deterministic: same seed and inputs give the same match', () => {
  const play = () => { const m = new MatchHost(ROSTER.map((r) => ({ rosterId: r.id, ai: r.ai })), 42); for (let i = 0; i < 1500; i++) m.step([]); const o = m.sim.characters.map((c) => [c.pos.x, c.pos.y, c.pos.z, c.balance, c.lives]); m.dispose(); return o; };
  assert.deepEqual(play(), play());
});

// ------------------------------------------------------------------ accidents ---
test('stumbling: shaky characters take steps they did not ask for, then recover', () => {
  const s = fight([[-1, 0, Math.PI / 2], [0.1, 0, -Math.PI / 2]]), [a, b] = s.characters; b.balance = 40;
  s.combat.applyHit(a, b, { kind: 'dash', dx: 1, dz: 0, speed: 4, lift: 1, damage: 5, stagger: 0.2, at: { x: 0, y: 1, z: 0 } });
  let steps = 0; const log = run(s, 90, () => [N, cmd({ mx: -1 })], () => { if (b.state === 'stumbling') { steps++; assert.equal(b.free, false); } });
  assert.ok(log.some((e) => e.type === 'stumble' && e.id === 1)); assert.ok(steps > 10 && steps < 60, `${steps} ticks`); assert.ok(b.free, 'back in control'); s.dispose();
  const t = fight([[-1, 0, Math.PI / 2], [0.1, 0, -Math.PI / 2]]), c = t.characters[1];
  t.combat.applyHit(t.characters[0], c, { kind: 'dash', dx: 1, dz: 0, speed: 4, lift: 1, damage: 5, stagger: 0.2, at: { x: 0, y: 1, z: 0 } });
  assert.ok(!run(t, 60).some((e) => e.type === 'stumble'), 'a fresh character keeps its feet'); t.dispose();
});

test('tripping: sprinting over a cone, a kerb or a body goes wrong, walking does not', () => {
  const over = (setup, mx, mz, buttons, ticks = 80) => { const s = fight([[0, 0, 0]]); setup(s, s.characters[0]); s.world.step(); for (const p of s.props) s.readProp(p); const log = run(s, ticks, () => [cmd({ mx, mz, buttons })]); const e = log.find((x) => x.type === 'trip'); const c = s.characters[0], o = { over: e?.over, trips: c.stats.trips, balance: c.balance }; s.dispose(); return o; };
  const cone = (s, c) => { c.spawn(-3, 0.82, 0, Math.PI / 2); s.props[0].body.setTranslation({ x: 0.5, y: 0.34, z: 0 }, true); };
  assert.deepEqual([over(cone, 1, 0, BTN.DASH).over, over(cone, 1, 0, 0).over], ['cone', undefined]);
  assert.equal(over((s, c) => c.spawn(-4, 0.82, 0.6, -Math.PI / 2), -1, 0, BTN.DASH).over, 'kerb');
  assert.equal(over((s, c) => { c.spawn(-3, 0.82, 0, Math.PI / 2); const o = s.characters[1]; o.spawn(0.6, 0.6, 0, 0); o.startTumble(3, null); }, 1, 0, BTN.DASH, 45).over, 'toy');
});

test('teetering: standing on the brink tips over after a moment, stepping back saves', () => {
  const s = fight([[0, 0, 0]]), c = s.characters[0]; c.spawn(8.78, 0.82, 0, 0); run(s, 2); let t = 0; while (c.grounded && t < 200) { run(s, 1); t++; }
  assert.ok(t > 30 && t < 110, `${t} ticks`); s.dispose();
  const q = fight([[0, 0, 0]]), d = q.characters[0]; d.spawn(8.78, 0.82, 0, 0); run(q, 20); assert.equal(d.state, 'teetering'); run(q, 40, () => [cmd({ mx: -1 })]); assert.ok(d.grounded && d.pos.x < 8 && d.teeter === 0); q.dispose();
});

const hanging = (balance = 100) => { const s = fight([[9.55, 0, -Math.PI / 2]]), c = s.characters[0]; c.spawn(9.55, 0.3, 0, -Math.PI / 2); c.balance = balance; c.stats.hangs = 0; const log = run(s, 30); assert.equal(c.state, 'hanging'); assert.ok(log.some((e) => e.type === 'hang')); return [s, c]; };
test('ledge: slow falls end at the fingertips, SPACE climbs back, tired hands let go', () => {
  let [s, c] = hanging(); run(s, 60); assert.ok(Math.abs(c.pos.y + 0.98) < 0.03 && Math.abs(c.pos.x - 9.48) < 0.03, 'hangs still'); assert.ok(!c.fallEmitted);
  let log = run(s, 85, tap(BTN.JUMP)); assert.ok(log.some((e) => e.type === 'climbed')); assert.ok(c.grounded && c.pos.x < 9 && c.pos.y > 0.7, 'back on the roof'); assert.equal(c.stats.hangs, 1); s.dispose();
  const time = (b) => { const [q, d] = hanging(b); let t = 0; while (d.state === 'hanging' && t < 600) { run(q, 1); t++; } const l = run(q, 120); assert.ok(l.some((e) => e.type === 'ko')); assert.ok(!l.some((e) => e.type === 'hang'), 'no second chance on the way down'); q.dispose(); return t / 60; };
  const fresh = time(100), tired = time(0); assert.ok(fresh > 2.4 && fresh < 3.6 && tired < fresh * 0.55, `${fresh} s, ${tired} s`);
  [s, c] = hanging(); const z = c.pos.z; run(s, 60, () => [cmd({ mz: 1 })]); assert.ok(c.pos.z > z + 0.8 && c.state === 'hanging', 'hand over hand'); s.dispose();
});

test('ledge: stepping on fingers ends it and counts as a knockout, a launched body never gets to hold on', () => {
  const [s, c] = hanging(), a = s.characters[1]; a.spawn(7.9, 0.82, c.pos.z, Math.PI / 2); run(s, 5);
  const log = run(s, 200, (i) => [N, cmd({ aim: Math.PI / 2, buttons: i === 5 ? BTN.HEAVY : 0 })]);
  assert.ok(log.some((e) => e.type === 'stomp' && e.id === 0 && e.by === 1)); assert.equal(log.find((e) => e.type === 'ko')?.by, 1); assert.ok(a.grounded && a.pos.x < 9, 'the visitor stays up'); s.dispose();
  const q = fight([[7.5, 0, 0]]), d = q.characters[0]; d.balance = 0; q.combat.applyHit(q.characters[1], d, { kind: 'heavy', dx: 1, dz: 0, speed: 6.4, lift: 3.2, damage: 20, stagger: 0.6, at: { x: 7, y: 1, z: 0 } });
  const l = run(q, 200); assert.ok(l.some((e) => e.type === 'ko') && !l.some((e) => e.type === 'hang')); q.dispose();
});

test('flapping over the void helps a little, three times', () => {
  const s = fight([[0, 0, 0]]), c = s.characters[0]; c.spawn(11, 1.5, 0, 0); const log = run(s, 60, (i) => [cmd({ buttons: i % 6 === 3 ? BTN.JUMP : 0 })]);
  assert.equal(log.filter((e) => e.type === 'flap').length, 3); s.dispose();
});
