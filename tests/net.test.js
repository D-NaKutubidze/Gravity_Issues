/** Online play without a network: the real room and real clients over a simulated connection. Run: npm test */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ROSTER } from '../src/config.js';
import { MatchHost } from '../src/sim/MatchHost.js';
import { initPhysics, Simulation } from '../src/sim/Simulation.js';
import { addressed, applySnapshot, cleanCode, cleanName, decodeCommands, encodeCommands, encodeSnapshot, openSnapshot, quantize } from '../src/net/protocol.js';
import { Lab } from './net-lab.js';

console.warn = () => {}; // rapier's init deprecation note
await initPhysics();
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const pct = (a, p) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
const bots = (seed) => new MatchHost(ROSTER.map((r) => ({ rosterId: r.id, ai: r.ai })), seed);
/** Two or more players in a room, match running. */
function room(opts, ...players) { const lab = new Lab(opts), c = players.map((p) => lab.join(p)); lab.run(700); lab.start(); lab.run(400); return [lab, ...c]; }

test('commands survive the wire, garbage does not', () => {
  const cmds = [{ mx: 0.5, mz: -0.8, aim: 1.25, buttons: 37 }, { mx: 0, mz: 0, aim: null, buttons: 0 }].map(quantize), d = decodeCommands(encodeCommands(70000, cmds));
  assert.equal(d.tick, 70000); assert.deepEqual(d.cmds, cmds, 'what the client predicts with is exactly what the server gets');
  for (const bad of [new ArrayBuffer(0), new ArrayBuffer(3), new Uint8Array(500).fill(255).buffer, new Uint8Array(12).fill(1).buffer, new Uint8Array(12).fill(255).buffer]) {
    const r = decodeCommands(bad);
    for (const c of r?.cmds ?? []) { assert.ok(Math.hypot(c.mx, c.mz) <= 1.02, 'no speed cheats'); assert.ok(c.aim === null || Number.isFinite(c.aim)); }
  }
  assert.equal(cleanName('  <b>x</b>\u202e\n '.repeat(9)).length <= 12, true); assert.equal(cleanCode(' ab-cde9 '), 'ABCDE');
});

test('a snapshot restores the whole match, grabs, gravity and all', () => {
  const m = bots(7), copy = new Simulation({ seed: 1, roster: ROSTER.map((r) => r.id) }), far = [], near = []; let held = 0, biggest = 0;
  for (let i = 0; i < 1800 && m.sim.phase !== 'over'; i++) {
    m.step([]); m.sim.events.length = 0;
    const grab = m.sim.characters.some((c) => c.holding);
    if (i < 200 || i % (grab ? 10 : 40)) continue;
    if (grab) held++;
    const buf = addressed(encodeSnapshot(m.sim, []), 3); biggest = Math.max(biggest, buf.byteLength);
    const s = openSnapshot(buf); assert.equal(s.tick, m.sim.tick); assert.equal(s.lead, 3); applySnapshot(copy, s);
    assert.equal(copy.gravity.phase, m.sim.gravity.phase); assert.equal(copy.gravity.kind, m.sim.gravity.kind);
    copy.characters.forEach((c, k) => { const o = m.sim.characters[k]; for (const f of ['state', 'lives', 'active']) assert.equal(c[f], o[f], f); for (const f of ['balance', 'stamina']) assert.ok(Math.abs(c[f] - o[f]) < 1e-3, f); if (o.active) near.push(dist(c.pos, o.pos)); });
    for (let k = 0; k < 10; k++) { m.step([]); copy.step(m.sim.characters.map((c) => c.cmd)); m.sim.events.length = 0; copy.events.length = 0; i++; }
    copy.characters.forEach((c, k) => { const o = m.sim.characters[k]; if (o.active && c.active) far.push(dist(c.pos, o.pos)); });
  }
  assert.ok(held > 0, 'including somebody being held'); assert.ok(pct(near, 1) < 0.001, `restored within ${pct(near, 1)} m`); assert.ok(pct(far, 0.9) < 0.05, `10 ticks later ${pct(far, 0.9)} m`); assert.ok(biggest < 2500, `${biggest} bytes`);
  m.dispose(); copy.dispose();
});

for (const [name, net, limit] of [['good connection', { delay: 15, jitter: 5, seed: 3 }, 0.1], ['80 ms ping', { delay: 40, jitter: 10, seed: 4 }, 0.25], ['160 ms ping, shaky', { delay: 80, jitter: 30, seed: 5 }, 0.6]]) {
  test(`whole match, ${name}: own character is right, nothing is lost or invented`, () => {
    const [lab, a, b] = room(net, { name: 'A', char: 'bonk' }, { name: 'B', char: 'zip' });
    const where = new Map(), seen = [];
    for (const c of [a, b]) c.onFrame = () => { const s = c.net.sim, me = s.characters[c.start.you]; if (s.phase === 'fight' && me.active) seen.push([s.tick, c.start.you, { ...me.pos }]); };
    let winner = null;
    lab.run(130000, (m) => { where.set(m.sim.tick, m.sim.characters.map((c) => ({ ...c.pos }))); winner ??= m.sim.winner?.id ?? null; });
    assert.ok(!lab.room.busy, 'match finished'); assert.notEqual(winner, null);
    const wrong = seen.filter(([t]) => where.has(t)).map(([t, i, p]) => dist(p, where.get(t)[i]));
    assert.ok(wrong.length > 1000); assert.ok(pct(wrong, 0.95) < limit, `95 % of the time within ${pct(wrong, 0.95).toFixed(3)} m`);
    assert.ok(lab.starved / lab.taken < 0.01, `input arrived late ${lab.starved} of ${lab.taken} times`);
    for (const c of [a, b]) {
      assert.deepEqual(c.shown.filter((e) => e.type === 'matchEnd').map((e) => e.id ?? e.winner), lab.truth.filter((e) => e.type === 'matchEnd').map((e) => e.id ?? e.winner), 'one ending, same for everybody');
      const count = (l, t) => l.filter((e) => e.type === t).length;
      for (const t of ['ko', 'gravityWarn', 'gravityStart', 'gravityEnd']) assert.equal(count(c.shown, t), count(lab.truth, t), t);
      // Own punches by target and swing: every real one is on screen once, wrong guesses are counted apart.
      const me = c.start.you, mine = (l) => l.filter((e) => e.type === 'hit' && e.by === me && Number.isFinite(e.swing)), same = (x, y) => x.id === y.id && Math.abs(x.swing - y.swing) <= 6, real = mine(lab.truth), shown = mine(c.shown), S = c.net.stats;
      for (const [i, x] of shown.entries()) assert.ok(!shown.some((y, k) => k > i && same(x, y)), `swing ${x.swing} hit ${x.id} twice on screen`);
      for (const x of real) assert.ok(shown.some((y) => same(x, y)), `a real hit is missing: swing ${x.swing}`);
      const fake = shown.filter((x) => !real.some((y) => same(x, y))).length; assert.equal(S.hits, real.length); assert.ok(Math.abs(S.falseHits - fake) <= 1, `counted ${S.falseHits}, really ${fake}`); assert.ok(fake <= Math.max(3, shown.length * 0.25), `${fake} of ${shown.length} never happened`);
      const others = (l) => l.filter((e) => e.type === 'hit' && e.by !== me).length; assert.equal(others(c.shown), others(lab.truth), 'other people\u2019s hits come from the server only');
      const swings = c.shown.filter((e) => e.type === 'attack' && e.id === me); assert.ok(!swings.some((x, i) => swings.some((y, k) => k > i && x.kind === y.kind && x.phase === y.phase && x.combo === y.combo && Math.abs(x.tick - y.tick) <= 3)), 'no swing heard twice');
    }
    lab.dispose();
  });
}

test('lobby: seats, unique characters, host rights', () => {
  const lab = new Lab({ delay: 5, jitter: 0 }), a = lab.join({ name: 'Ana', char: 'bonk' }); lab.run(100);
  const b = lab.join({ name: '<i>', char: 'bonk' }); lab.run(100);
  assert.equal(a.lobby.host, a.lobby.you); assert.notEqual(b.lobby.players[b.lobby.you].char, 'bonk', 'taken character is not given twice');
  b.say({ t: 'pick', char: 'bonk' }); b.say({ t: 'difficulty', v: 'hard' }); b.say({ t: 'start' }); lab.run(100);
  assert.notEqual(b.lobby.players[1].char, 'bonk'); assert.equal(b.lobby.difficulty, 'normal'); assert.ok(!lab.room.busy, 'only the host starts');
  b.say({ t: 'pick', char: 'bubble' }); a.say({ t: 'difficulty', v: 'hard' }); lab.run(100); assert.equal(a.lobby.players[1].char, 'bubble'); assert.equal(b.lobby.difficulty, 'hard');
  const c = lab.join({ name: 'C' }), d = lab.join({ name: 'D' }); lab.run(50); const e = lab.join({ name: 'E' }); lab.run(100);
  assert.equal(e.refused, 'full'); assert.equal(new Set(a.lobby.players.map((p) => p.char)).size, 4);
  a.drop(); lab.run(100); assert.equal(b.lobby.host, b.lobby.you, 'the next in line takes over'); assert.equal(b.lobby.players[0], null);
  for (const junk of ['', '{', 'null', '[]', '{"t":"pick"}', '{"t":"pick","char":"__proto__"}', '{"t":"pick","char":"constructor"}', '{"t":"difficulty","v":9}', 'x'.repeat(5000)]) b.say(junk);
  b.say(new ArrayBuffer(9)); lab.run(100); assert.equal(b.lobby.players[1].char, 'bubble'); assert.ok(b.open);
  for (let i = 0; i < 400; i++) c.say('{}'); lab.run(100); assert.equal(c.open, false, 'flooding closes the connection'); assert.ok(d.open);
  lab.dispose();
});

test('an outdated game is told so', () => {
  const lab = new Lab({ delay: 5, jitter: 0 }), c = { open: true, name: 'old' }; const got = []; lab.room.io.send = (_, d) => got.push(JSON.parse(d));
  lab.room.message(c, JSON.stringify({ t: 'hello', v: -1, name: 'old' }), 0); assert.deepEqual(got, [{ t: 'refused', why: 'version' }]); assert.equal(c.open, false);
});

test('a bot covers for a lost player, who can come back to the same seat', () => {
  const [lab, a, b] = room({ delay: 30, jitter: 5, seed: 8, difficulty: 'easy' }, { name: 'A', char: 'bonk' }, { name: 'B', char: 'zip' }); lab.run(5000);
  const seat = b.start.you, token = b.lobby.token, seed = b.start.seed; b.drop(); b.asleep = true; lab.run(1000);
  assert.ok(!lab.room.match.host.bots[seat], 'a short hiccup changes nothing'); lab.run(1500);
  assert.ok(lab.room.match.host.bots[seat], 'bot plays on'); assert.deepEqual(a.seatNews.at(-1), { t: 'seat', seat, bot: true }); assert.equal(a.lobby.players[seat].on, false);
  const again = lab.join({ name: 'B', char: 'zip', token }); lab.run(1500);
  assert.equal(again.start.seed, seed); assert.equal(again.start.you, seat); assert.ok(!lab.room.match.host.bots[seat], 'and hands the controls back'); assert.deepEqual(a.seatNews.at(-1), { t: 'seat', seat, bot: false });
  const s = lab.room.match.sim, me = again.net.sim; assert.ok(me.tick >= s.tick && me.tick - s.tick < 15, `ahead of the server again (${me.tick - s.tick})`);
  const thief = lab.join({ name: 'X', token: 'guess' }); lab.run(300); assert.notEqual(thief.lobby.you, seat); assert.equal(thief.start, null, 'late guests wait for the next match');
  lab.dispose();
});

test('a tab in the background loses its seat to a bot and gets it back', () => {
  const [lab, a, b] = room({ delay: 40, jitter: 10, seed: 9, difficulty: 'easy' }, { name: 'A', char: 'bonk' }, { name: 'B', char: 'zip' }); lab.run(4500);
  const seat = a.start.you; a.asleep = true; lab.run(4500); assert.ok(lab.room.match.host.bots[seat]); assert.ok(b.net.stats.ahead < 15, 'the others do not notice');
  const before = a.shown.length; a.asleep = false; lab.run(1200); assert.ok(!lab.room.match.host.bots[seat]); assert.ok(a.net.stats.ahead < 15 && !a.net.stalled); assert.ok(a.shown.length - before < 60, 'old news is not replayed');
  lab.dispose();
});

test('a silent server freezes the picture instead of making things up', () => {
  const [lab, a] = room({ delay: 20, jitter: 0, seed: 2 }, { name: 'A' }); lab.run(4200);
  const update = lab.room.update; lab.room.update = () => {}; lab.run(2000); assert.ok(a.net.stalled); assert.ok(a.net.sim.tick - a.net.newest <= 45);
  lab.room.update = update; lab.run(1500); assert.ok(!a.net.stalled); assert.ok(a.net.stats.ahead < 15); lab.dispose();
});

test('empty rooms stop computing', () => {
  const [lab, a, b] = room({ delay: 5, jitter: 0 }, { name: 'A' }, { name: 'B' }); lab.run(1000);
  a.drop(); b.say({ t: 'leave' }); lab.run(9000); assert.equal(lab.room.busy, false); assert.deepEqual(lab.room.players, [null, null, null, null]); lab.dispose();
});

test('after a match the server keeps a technical summary, without a word about who played', () => {
  const lab = new Lab({ delay: 40, seed: 5 }), log = []; lab.room.io.log = (r) => log.push(r); const a = lab.join({ name: 'Secretname' }), b = lab.join({ name: 'Otherperson' }); lab.run(400); lab.start(); lab.run(7500);
  const s = lab.room.match.sim; s.characters.forEach((c, i) => { c.lives = i ? 1 : 3; if (i) c.spawn(14, -4, i, 0); }); lab.run(1700); assert.equal(s.phase, 'over'); a.say({ t: 'report', rtt: 81.234, error: 0.05, fps: 58, slow: 3.1, scale: 1, name: 'x' }); b.say({ t: 'report', rtt: 'lots', fps: -4, error: Infinity, slow: {}, scale: 1e9 }); lab.run(4000);
  assert.equal(log.length, 1); const r = log[0]; assert.equal(r.event, 'match'); assert.equal(r.people, 2); assert.equal(r.end, 'ko'); assert.ok(r.kos >= 3 && r.lead > 0 && r.stalls === 0); const good = r.clients.find((c) => c.rtt !== null), bad = r.clients.find((c) => c !== good); assert.deepEqual(good, { rtt: 81.23, error: 0.05, fps: 58, slow: 3.1, scale: 1, lite: null, away: null, hits: null, falseHits: null, lateHits: null }); assert.ok(Object.values(bad).every((x) => x === null), 'nonsense is not kept');
  const text = JSON.stringify(r); for (const secret of ['Secretname', 'Otherperson', 'ABCDE', a.lobby.token]) assert.ok(!text.includes(secret)); assert.ok(!lab.room.busy); lab.dispose();
});

test('slow, uneven computers: their commands still arrive before the server needs them', () => {
  const lab = new Lab({ delay: 75, jitter: 15, seed: 4 }); for (const name of ['A', 'B']) { const c = lab.join({ name, fps: 13 }); c.onFrame = () => { c.frame = 77 * (0.5 + lab.rng.next()) * (lab.rng.next() < 0.06 ? 2 : 1); }; }
  lab.run(900); lab.start(); lab.run(40000); const r = lab.room._summary('x'); assert.ok(lab.taken > 1500 && lab.starved / lab.taken < 0.01, `${lab.starved} of ${lab.taken} ticks without input`); assert.ok(r.lead > 4, `lead ${r.lead}`); lab.dispose();
});

const until = (lab, f, ms = 12000) => { for (let t = 0; t < ms && !f(); t += 100) lab.run(100); return !!f(); };
/** Knock characters out of the match for good, whatever they are doing right now. */
const out = (lab, ...who) => { const s = lab.room.match.sim; assert.ok(until(lab, () => { for (const i of who) { const c = s.characters[i]; if (c.alive && c.active && c.pos.y > -2) { c.lives = 1; c.protectT = 0; c.spawn(14, -4, i, 0); } } return who.every((i) => !s.characters[i].alive); }), `${who} out`); };

test('rematch: whoever is out can say yes already, and it starts when everybody has', () => {
  const [lab, a, b, c] = room({ delay: 30, seed: 8 }, { name: 'A' }, { name: 'B' }, { name: 'C' }), log = []; lab.room.io.log = (r) => log.push(r); lab.run(7500); const m = lab.room.match, seats = [a, b, c].map((x) => x.start.you), seed = a.start.seed;
  const ready = (x = a) => ['A', 'B', 'C'].map((n) => x.lobby.players.find((p) => p?.name === n).ready);
  a.say({ t: 'ready', v: true }); lab.run(200); assert.deepEqual(ready(), [false, false, false], 'not while still fighting');
  out(lab, seats[0]); assert.equal(m.sim.characters[seats[0]].alive, false); a.say({ t: 'ready', v: true }); lab.run(200); assert.deepEqual(ready(b), [true, false, false], 'the others can see it');
  a.say({ t: 'ready', v: false }); lab.run(200); assert.deepEqual(ready(), [false, false, false], 'and change your mind'); a.say({ t: 'ready', v: true });
  out(lab, ...[0, 1, 2, 3].filter((i) => i !== seats[0] && i !== seats[1])); assert.ok(until(lab, () => m.sim.phase === 'over')); b.say({ t: 'ready', v: true }); lab.run(4500); assert.equal(lab.room.match, null); assert.equal(a.lobby.phase, 'lobby'); assert.equal(a.lobby.startIn, null, 'C has not answered'); lab.run(4000); assert.equal(lab.room.match, null);
  c.say({ t: 'ready', v: true }); lab.run(300); assert.ok(a.lobby.startIn > 2500 && a.lobby.startIn <= 3000, 'a countdown everybody sees'); lab.run(1000); c.say({ t: 'ready', v: false }); lab.run(3500); assert.equal(lab.room.match, null, 'stopped again');
  c.say({ t: 'ready', v: true }); lab.run(3400); assert.ok(lab.room.match && a.start.seed !== seed && lab.room.match.seats.filter(Boolean).length === 3); assert.deepEqual(ready(), [false, false, false], 'a new match, a new question');
  // the second one: somebody goes home, a newcomer waits, nobody has to press start
  lab.run(7500); out(lab, seats[1]); b.say({ t: 'leave' }); const d = lab.join({ name: 'D' }); lab.run(300); assert.equal(d.lobby.phase, 'match'); assert.equal(d.lobby.players[d.lobby.you].ready, true, 'came to play');
  out(lab, ...[0, 1, 2, 3].filter((i) => i !== seats[0] && i !== seats[1])); const second = lab.room.match; assert.ok(until(lab, () => second.sim.phase === 'over')); a.say({ t: 'ready', v: true }); c.say({ t: 'ready', v: true }); assert.ok(until(lab, () => lab.room.match && lab.room.match !== second && d.start), 'the third match');
  assert.deepEqual(log.map((r) => [r.round, r.people, r.samePeople, r.startedByAll, r.readyEarly, r.leftPlaying, r.leftWatching, r.stayed]), [[1, 3, 0, false, 3, 0, 0, 3], [2, 3, 3, true, 2, 0, 1, 2]], 'enough to see how many stay for another one'); lab.dispose();
});

test('rematch: when the last one who hesitated leaves, the others go on; nobody left, nothing starts', () => {
  const lab = new Lab({ delay: 20, seed: 9 }), a = lab.join({ name: 'A' }), b = lab.join({ name: 'B' }); lab.run(500); a.say({ t: 'ready', v: true }); lab.run(4000); assert.equal(lab.room.match, null); b.say({ t: 'leave' }); lab.run(1000); assert.ok(lab.room.match, 'alone and ready: at once');
  const l2 = new Lab({ delay: 20, seed: 9 }), x = l2.join({ name: 'X' }); l2.run(500); x.say({ t: 'ready', v: true }); x.say({ t: 'leave' }); l2.run(4000); assert.equal(l2.room.busy, false); lab.dispose(); l2.dispose();
});
