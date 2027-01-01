/** Career mode without a browser: the buildings, their rules, the stars. Run: npm test */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG, ROSTER } from '../src/config.js';
import { initPhysics, Simulation } from '../src/sim/Simulation.js';
import { MatchHost } from '../src/sim/MatchHost.js';
import { AIController } from '../src/sim/AIController.js';
import { ARENA, PROP_SPECS } from '../src/sim/arenaLayout.js';
import { BUILDINGS, buildingOf, castOf } from '../src/career/buildings.js';
import { Goals } from '../src/career/Goals.js';
import { glovesOf, Progress } from '../src/career/progress.js';

await initPhysics();
const bot = (id, level) => ({ rosterId: id, ai: ROSTER.find((r) => r.id === id).ai, level });
const host = (b, seed = 5, human = 'bonk') => new MatchHost([{ rosterId: human }, ...castOf(b, human, ROSTER).map((id, i) => bot(id, b.bots[i]))], seed, { arena: b.arena, rules: b.rules });

/** A whole match, a normal bot in the player's seat. */
function play(b, seed, each = () => {}) {
  const h = host(b, seed), s = h.sim, me = s.characters[0], ai = new AIController(s, 0, 'opportunist', seed, 'normal'), goals = new Goals(b, s, 0), log = []; s.countdown = 0.05;
  for (let t = 0; s.phase !== 'over' && t < 60 * 180; t++) { h.step([me.active ? ai.command(1 / 60) : null]); for (const e of s.events) { goals.on(e); log.push(e); } s.events.length = 0; each(s); }
  return { h, s, me, goals, log };
}

test('buildings: every one is higher, and its roof is made so that it can be fought on', () => {
  BUILDINGS.forEach((b, i) => {
    const A = b.arena; if (i) assert.ok(b.height > BUILDINGS[i - 1].height, `${b.id} is not higher`);
    assert.ok(b.height > 12, `${b.id}: the street has to be below the three floors that can break`); assert.equal(b.goals.length, 3); assert.equal(b.goals[0].id, 'win');
    for (const [half, slab] of [[A.halfX, A.slabX], [A.halfZ, A.slabZ]]) assert.ok(Math.abs((2 * half) / slab - Math.round((2 * half) / slab)) < 1e-9, `${b.id}: not a whole number of slabs`);
    for (const s of A.solids) assert.ok(Math.abs(s.x) + s.hx <= A.halfX && Math.abs(s.z) + s.hz <= A.halfZ && Math.abs(s.y - s.hy) < 1e-9, `${b.id}: ${s.id} stands over the edge or in the air`);
    const free = (p, r) => A.solids.every((s) => Math.abs(p.x - s.x) > s.hx + r || Math.abs(p.z - s.z) > s.hz + r);
    for (const p of [...A.starts, ...A.respawns]) assert.ok(free(p, 0.5) && Math.abs(p.x) < A.halfX - 1.5 && Math.abs(p.z) < A.halfZ - 1.5, `${b.id}: nobody can start at ${p.x}, ${p.z}`);
    for (const p of A.props) assert.ok(free(p, PROP_SPECS[p.type].half * 0.7) && Math.abs(p.x) < A.halfX && Math.abs(p.z) < A.halfZ, `${b.id}: ${p.type} at ${p.x}, ${p.z} is inside something`);
    assert.ok(A.starts.length >= b.bots.length + 1);
  });
});

test('cast: never the toy of the player, never twice', () => {
  for (const b of BUILDINGS) for (const r of ROSTER) { const c = castOf(b, r.id, ROSTER); assert.equal(c.length, b.bots.length); assert.ok(!c.includes(r.id) && new Set(c).size === c.length); }
});

test('online: no rules, no other roof, everything still comes from CONFIG', () => {
  const s = new Simulation({ seed: 3, roster: ROSTER.map((r) => r.id) });
  assert.equal(s.arena, ARENA); for (const k of ['match', 'gravity', 'bumper', 'crumble']) assert.equal(s.cfg[k], CONFIG[k]);
  assert.equal(s.gravity.kinds.length, 6); assert.equal(s.roof.order.length, 6); s.dispose();
});

test('rules: replace what they name and leave the rest to CONFIG, live', () => {
  const s = host(buildingOf('garage')).sim, was = CONFIG.match.respawnDelay;
  assert.equal(s.cfg.match.lives, 2); assert.equal(s.characters[0].lives, 2); assert.equal(CONFIG.match.lives, 3, 'CONFIG itself stays as it is');
  CONFIG.match.respawnDelay = 9; assert.equal(s.cfg.match.respawnDelay, 9); CONFIG.match.respawnDelay = was; s.dispose();
});

test('car park: no gravity events; the bumpers hold until they have said goodbye', () => {
  const b = buildingOf('garage'); let popAt = null, leaked = 0;
  for (let seed = 1; seed <= 4; seed++) {
    popAt = null; leaked = 0; let was = false;
    const { s, log } = play(b, seed, (q) => { if (q.bumper.up && q.bumper.leak > 0) leaked++; if (was && popAt === null && !q.bumper.up) popAt = q.timeLeft; was ||= q.bumper.up; });
    assert.ok(!log.some((e) => e.type.startsWith('gravity')), 'gravity stays as it is'); assert.equal(s.phase, 'over');
    if (s.timeLeft < b.rules.bumper.until) { assert.ok(Math.abs(popAt - b.rules.bumper.until) < 0.05, `popped at ${popAt}`); assert.ok(leaked / 60 > CONFIG.bumper.notice * 0.9, `${leaked / 60} s of leaking`); }
    s.dispose();
  }
});

test('hotel, cinema, office and lab: only their own kind of gravity, and somebody always wins', () => {
  for (const [id, kind] of [['hotel', 'low'], ['cinema', 'heavy'], ['office', 'side'], ['lab', 'hole']]) for (let seed = 1; seed <= 4; seed++) {
    const { s, log } = play(buildingOf(id), seed), kinds = new Set(log.filter((e) => e.type === 'gravityStart').map((e) => e.kind));
    assert.deepEqual([...kinds], [kind], id); assert.ok(s.winner, id); assert.ok(!log.some((e) => e.type === 'crumble') || s.suddenDeath, 'the roof stays whole'); s.dispose();
  }
});

test('boss: more lives, a quicker dash, and nobody else gets either', () => {
  const s = host(buildingOf('office')).sim, [me, boss, other] = s.characters; assert.equal(s.boss.slot, 1);
  assert.deepEqual([me, boss, other].map((c) => c.lives), [3, 4, 3]); assert.deepEqual([me, boss, other].map((c) => c.haste), [1, 0.5, 1]); s.dispose();
  for (const b of BUILDINGS.filter((x) => !x.rules.boss)) { const q = host(b).sim; assert.equal(q.boss, null); assert.ok(q.characters.every((c) => c.haste === 1 && c.lives === b.rules.match.lives)); q.dispose(); }
});

/** A boss fight with nobody at the controls. `off` throws a toy over the edge, too far out to come back. */
function office(id = 'office') {
  const h = host(buildingOf(id), 7), s = h.sim, log = []; h.bots.fill(null); s.countdown = 0.01;
  const run = (sec) => { for (let i = 0; i < sec * 60 && s.phase !== 'over'; i++) { h.step([]); log.push(...s.events); s.events.length = 0; } }; run(0.1); s.bumper.pop(); run(0.2);
  const off = (c) => { c.spawn(s.arena.halfX + 2.4, -8.2, 2, 0); c.protectT = 0; c.ledgeCd = 9; c.lastHitBy = 0; c.lastHitT = 0; }; return { s, log, run, off, of: (t) => log.filter((e) => e.type === t) };
}

test('boss: every fall tilts the office, but never twice at once', () => {
  const { s, run, off, of } = office(), boss = s.characters[1]; s.gravity.nextAt = 99;
  off(s.characters[2]); run(1); assert.equal(of('ko').length, 1); assert.equal(of('grudge').length, 0, 'the others have nothing to say'); assert.equal(s.gravity.nextAt, 99);
  off(boss); run(1.5); assert.equal(of('grudge').length, 1); assert.equal(s.gravity.phase, 'warn', 'with the usual warning first'); assert.equal(s.gravity.kind ?? of('gravityWarn').at(-1).kind, 'side');
  off(boss); run(0.5); assert.equal(of('ko').length, 3); assert.equal(of('grudge').length, 1, 'already announced'); run(CONFIG.gravity.warning); assert.equal(s.gravity.phase, 'active'); s.dispose();
});

test('big boss: every fall takes a side of the roof along, and nothing else does', () => {
  const { s, run, off, of } = office('hq'), [me, boss, other] = s.characters; assert.equal(boss.lives, 5); assert.equal(s.gravity.kinds.length, 6, 'every gravity there is'); s.gravity.scheduling = false;
  off(other); run(14); assert.equal(s.roof.n, 0, 'the others are not heavy enough, and time alone breaks nothing');
  for (let k = 1; k <= 4; k++) { off(boss); run(1); assert.equal(of('grudge').length, k); assert.equal(s.roof.phase, 'warn', 'with the usual warning first'); run(6); assert.equal(s.roof.n, k); assert.equal(boss.lives, 5 - k); }
  assert.equal(new Set(of('crumble').map((e) => e.side)).size, 4, 'each side once'); run(12); assert.equal(s.roof.n, 4, 'and it stays like that'); assert.ok(me.alive);
  off(boss); run(1); assert.equal(s.phase, 'over'); assert.equal(s.winner, me); s.dispose();
});

test('sky site: falls apart from the start, one piece after the other, and leaves enough to fight on', () => {
  const b = buildingOf('site'), h = host(b, 3), s = h.sim, at = []; h.bots.fill(null); s.countdown = 0.01;
  for (let i = 0; i < 60 * 70; i++) { h.step([]); for (const e of s.events) if (e.type === 'crumble') at.push(b.rules.match.duration - s.timeLeft); s.events.length = 0; }
  assert.equal(at.length, 5); assert.ok(at[0] > 12 && at[0] < 16, `${at[0]}`); for (let i = 1; i < 5; i++) assert.ok(Math.abs(at[i] - at[i - 1] - 9.5) < 0.2, at.join());
  assert.ok(s.roof.x1 - s.roof.x0 >= 9 - 1e-9 && s.roof.z1 - s.roof.z0 >= 8.4 - 1e-9); assert.equal(CONFIG.crumble.even, 4, 'everywhere else it is four'); s.dispose();
});

test('boss: gone for good means the match is won, whoever else is still up there', () => {
  const { s, run, off } = office(), [me, boss, other] = s.characters; boss.lives = 1; off(boss); run(1);
  assert.equal(s.phase, 'over'); assert.equal(s.winner, me); assert.ok(other.alive && other.lives === 3); s.dispose();
});

test('boss: when the clock runs out the extra life is no head start', () => {
  const { s, run, off } = office(), [me, boss, other] = s.characters; off(other); run(1); off(boss); run(1); assert.deepEqual([me.lives, boss.lives, other.lives], [3, 3, 2]);
  s.timeLeft = 0.01; run(0.2); assert.equal(s.phase, 'over'); assert.equal(s.winner, me, 'three lives each, but only one of them has fallen'); s.dispose();
});

test('narrow roof: it can break in sudden death, and there is always something left to stand on', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const s = host(buildingOf('cinema'), seed).sim; assert.equal(s.roof.order.length, 4);
    const r = s.roof.boundsAfter(s.roof.order.length); assert.ok(r.x1 - r.x0 >= 2 * s.arena.slabX - 1e-9 && r.z1 - r.z0 >= 2 * s.arena.slabZ - 1e-9, JSON.stringify(r)); s.dispose();
  }
  const h = host(buildingOf('cinema'), 2), s = h.sim; s.countdown = 0.01; h.step([]); s.timeLeft = 0.01; for (const c of s.characters) c.lives = 1;
  for (let i = 0; i < 60 * 60 && s.phase !== 'over'; i++) { h.bots.fill(null); h.step([]); s.events.length = 0; }
  assert.equal(s.phase, 'over', 'nobody moves, and it still ends'); s.dispose();
});

test('bots: each has its own strength', () => {
  const h = host(buildingOf('hotel')); assert.equal(h.bots[0], null); assert.equal(h.bots[1].level, CONFIG.ai.levels.normal); assert.equal(h.bots[2].level, CONFIG.ai.levels.easy);
  assert.deepEqual(h.slots.slice(1).map((x) => x.level), ['normal', 'easy']); h.dispose();
});

test('stars: counted from what happens, the first two only for a win', () => {
  const fake = (over = {}) => ({ winner: null, characters: [{ lives: 2, stats: { falls: 0 }, ...over }, { lastHitBy: null }, { lastHitBy: null }] });
  { const s = fake(), g = new Goals(buildingOf('garage'), s, 0), boing = (id) => g.on({ type: 'boing', id });
    boing(1); boing(0); s.characters[1].lastHitBy = 0; assert.equal(boing(1), null); boing(1); boing(1); assert.equal(boing(1).id, 'boing', 'the fourth one counts'); assert.equal(boing(1), null, 'and only once');
    assert.equal(g.bits, 4, 'the third star does not need a win'); s.winner = s.characters[0]; assert.equal(g.bits, 7); s.characters[0].stats.falls = 1; assert.equal(g.bits, 5); }
  { const g = new Goals(buildingOf('hotel'), fake(), 0); assert.equal(g.on({ type: 'ko', id: 1, by: 0, gravity: null }), null); assert.equal(g.on({ type: 'ko', id: 1, by: 2, gravity: 'low' }), null); assert.equal(g.on({ type: 'ko', id: 1, by: 0, gravity: 'low' }).id, 'lowko'); }
  { const s = fake(), g = new Goals(buildingOf('cinema'), s, 0); g.on({ type: 'throw', id: 0, target: 1, tick: 100 }); assert.equal(g.on({ type: 'ko', id: 2, by: 0, tick: 150 }), null, 'somebody else fell'); assert.equal(g.on({ type: 'ko', id: 1, by: 0, tick: 700 }), null, 'too long ago');
    g.on({ type: 'throw', id: 0, target: 1, tick: 800 }); assert.equal(g.on({ type: 'ko', id: 1, by: 0, tick: 880 }).id, 'throwko'); s.winner = s.characters[0]; assert.equal(g.bits, 7); s.characters[0].lives = 1; assert.equal(g.bits, 5, 'one life left is one too few'); }
  { const g = new Goals(buildingOf('office'), fake(), 0), ko = (by, gravity) => g.on({ type: 'ko', id: 1, by, gravity }); assert.equal(ko(0, 'side'), null, 'one is not enough'); assert.equal(ko(0, null), null); assert.equal(ko(2, 'side'), null); assert.equal(ko(0, 'side').id, 'sideko'); }
  { const g = new Goals(buildingOf('hq'), fake(), 0), ko = (gravity, by = 0) => g.on({ type: 'ko', id: 1, by, gravity }); ko('low'); assert.equal(ko('low'), null, 'the same one again'); ko(null); ko('hole', 2); assert.equal(ko('heavy'), null); assert.equal(ko('flip').id, 'kindko'); }
  { const s = { ...fake(), roof: { n: 2 } }, g = new Goals(buildingOf('site'), s, 0), ko = () => g.on({ type: 'ko', id: 1, by: 0, gravity: null }); ko(); ko(); assert.equal(g.bits, 0, 'too early'); s.roof.n = 3; ko(); assert.equal(ko().id, 'ruinko'); }
  { const g = new Goals(buildingOf('lab'), fake(), 0); g.on({ type: 'ko', id: 1, by: 0, gravity: 'hole' }); assert.equal(g.on({ type: 'ko', id: 2, by: 0, gravity: 'hole' }).id, 'holeko'); }
});

test('stars: every one of them can be won', () => {
  for (const b of BUILDINGS) { let seen = 0; for (let seed = 1; seed <= 40 && seen !== 7; seed++) { const { s, goals } = play(b, 100 + seed); seen |= goals.bits; s.dispose(); } assert.equal(seen, 7, `${b.id}: ${seen}`); }
});

test('progress: doors open one after the other, stars add up, nonsense is ignored', () => {
  const p = new Progress(); assert.ok(p.open('garage') && !p.open('hotel') && !p.open('cinema') && !p.open('office')); assert.equal(p.next.id, 'garage');
  assert.equal(p.add('garage', 6), 6); assert.ok(!p.open('hotel'), 'stars alone do not open a door'); assert.equal(p.add('garage', 5), 1, 'only what is new'); assert.ok(p.open('hotel') && !p.open('cinema') && p.gloves('garage')); assert.equal(p.next.id, 'hotel');
  assert.equal(new Progress(p.toString()).toString(), p.toString());
  for (const bad of ['garage:x,moon:7,hotel:-1,,:', 'hotel', 'garage:0', '9', undefined]) assert.equal(new Progress(bad).toString(), '', String(bad));
  assert.equal(new Progress('garage:255').of('garage'), 7);
  assert.equal(glovesOf({ career: 'garage:7', gloves: 'hazard' }), 'hazard'); assert.equal(glovesOf({ career: 'garage:3', gloves: 'hazard' }), null, 'not earned'); assert.equal(glovesOf({ career: 'garage:7', gloves: 'gold' }), null, 'not from here'); assert.equal(glovesOf({ career: '', gloves: '' }), null);
});
