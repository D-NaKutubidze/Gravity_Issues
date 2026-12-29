/** The big moments: slow motion only for the last knockout, camera effects that come and go, everybody in the picture. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CONFIG, ROSTER } from '../src/config.js';
import { initPhysics, Simulation } from '../src/sim/Simulation.js';
import { MatchHost } from '../src/sim/MatchHost.js';
import { CameraRig } from '../src/render/CameraRig.js';
import { Cinema, PARTY_TIME, SLOW_OUT, SLOW_SPEED, SLOW_TIME } from '../src/core/Cinema.js';
import { DANCES } from '../src/render/dances.js';

console.warn = () => {}; await initPhysics();
const DT = 1 / 60;

/** Camera and cinema around a simulation, without a browser. */
function studio(sim, online = false) {
  const rig = new CameraRig(new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 400)), sounds = [];
  const m = { sim, me: 0, online, actors: sim.characters, get human() { return sim.characters[0]; }, views: sim.characters.map((c) => ({ pos: c.pos, emote: null })), plunges: [] };
  const cinema = new Cinema({ stage: { rig }, audio: { play: (s) => sounds.push(s) } }); cinema.reset(m); rig.focus.set(0, 0, 0); rig.dist = 16;
  const events = () => { for (const e of sim.events) { if (e.type === 'hit') cinema.hit(e); if (e.type === 'throw') cinema.threw(e); if (e.type === 'ko' && e.out) cinema.out(e.id, e.tick); if (e.type === 'matchEnd') cinema.end(e.tick); } sim.events.length = 0; };
  let acc = 0;
  /** One frame, the way the game does it. */
  const frame = (step = () => sim.step([])) => { rig.setShot(null); const pace = cinema.frame(DT); for (acc += pace; acc >= 0.999; acc--) step(); events(); rig.update(DT, sim.characters, 0); return pace; };
  return { rig, cinema, sounds, m, frame, events };
}
/** Players 2 and 3 are out unless `alive` says otherwise; everybody has `lives` left. */
function fight(alive = 2, lives = 1) {
  const sim = new Simulation({ seed: 5, roster: ROSTER.map((r) => r.id) }); sim.phase = 'fight'; sim.gravity.scheduling = false;
  sim.characters.forEach((c, i) => { c.spawn(-3 + i * 2, 0.82, 0, 0); c.lives = lives; if (i >= alive) { c.alive = false; c.disable(); } });
  return sim;
}

test('final knockout: half a second of slow motion at the point of no return, once', () => {
  const sim = fight(), s = studio(sim); sim.characters[1].spawn(11, 0.5, 0, 0); let slow = 0, ramp = 0, first = null;
  for (let i = 0; i < 60 * 8 && !s.cinema.over; i++) { const p = s.frame(); if (Math.abs(p - SLOW_SPEED) < 1e-6) { slow++; first ??= { y: sim.characters[1].pos.y, phase: sim.phase }; } else if (p < 1) ramp++; }
  assert.ok(Math.abs(slow * DT - SLOW_TIME) < 0.04, `slow for ${(slow * DT).toFixed(2)} s`); assert.ok(ramp * DT < SLOW_OUT + 0.04); assert.equal(s.sounds.filter((x) => x === 'slowmo').length, 1);
  assert.equal(first.phase, 'fight'); assert.ok(first.y < CONFIG.mishap.ledge.bottom && first.y > -3, 'while they are still in the picture');
  assert.equal(sim.winner.id, 0); assert.ok(s.cinema.over && s.cinema.partyT > PARTY_TIME); assert.equal(s.m.views[0].emote, 'victory'); assert.equal(s.m.views[1].emote, null); sim.dispose();
});

test('no slow motion for a knockout that decides nothing, nor for a win on time', () => {
  for (const [alive, lives] of [[2, 2], [3, 1], [4, 1]]) { const sim = fight(alive, lives), s = studio(sim); sim.characters[1].spawn(11, 0.5, 0, 0); for (let i = 0; i < 100; i++) assert.equal(s.frame(), 1); assert.equal(s.cinema.victim, null); sim.dispose(); }
  const sim = fight(2, 2), s = studio(sim); sim.characters[0].lives = 3; sim.timeLeft = 0.3; for (let i = 0; i < 60 * 6 && !s.cinema.over; i++) assert.equal(s.frame(), 1); assert.ok(s.cinema.over); assert.equal(s.m.views[0].emote, 'victory'); sim.dispose();
});

test('online the clock is shared: slow motion waits until the server has decided', () => {
  const sim = fight(), s = studio(sim, true); sim.characters[1].spawn(11, 0.5, 0, 0); let slow = 0;
  for (let i = 0; i < 60 * 8 && !s.cinema.over; i++) { const over = sim.phase === 'over', p = s.frame(); if (!over) assert.equal(p, 1); else if (Math.abs(p - SLOW_SPEED) < 1e-6) slow++; }
  assert.ok(Math.abs(slow * DT - SLOW_TIME) < 0.04); assert.equal(s.m.views[0].emote, 'victory'); sim.dispose();
});

test('a last-second rescue takes the camera back', () => {
  const sim = fight(), s = studio(sim); sim.characters[1].spawn(11, -2.6, 0, 0); sim.characters[1].fallEmitted = true; s.frame(); assert.equal(s.cinema.victim, sim.characters[1]);
  sim.characters[1].spawn(3, 0.82, 0, 0); s.frame(); s.frame(); assert.equal(s.cinema.victim, null); assert.equal(s.rig.shot, null); sim.dispose();
});

test('heavy punch and strong throw: the lens reacts, then returns; stronger for the player, never with the setting off', () => {
  const run = (go, on = true) => { const sim = fight(4, 3), s = studio(sim); s.rig.shakeOn = on; for (let i = 0; i < 120; i++) s.frame(() => {}); go(s.cinema); let min = 99, back = 0; for (let i = 0; i < 90; i++) { s.frame(() => {}); const f = s.rig.camera.fov; min = Math.min(min, f); if (f < 43.6) back = (i + 1) * DT; } sim.dispose(); return { by: 44 - min, back }; };
  const hit = (id, by, kind = 'heavy') => (c) => c.hit({ id, by, kind, x: 0, z: 0 }), thrown = (id, target, power) => (c) => c.threw({ id, target, power });
  const mine = run(hit(1, 0)), theirs = run(hit(1, 2)); assert.ok(mine.by > 2.5 && mine.back < 0.4, JSON.stringify(mine)); assert.ok(theirs.by > 0.5 && theirs.by < mine.by / 2);
  assert.ok(run(hit(1, 0, 'light')).by < 0.05); assert.ok(run(hit(1, 0), false).by < 0.05);
  const big = run(thrown(0, 1, 10)); assert.ok(big.by > 8 && big.back < 1.1, JSON.stringify(big)); assert.ok(run(thrown(2, 1, 10)).by < big.by * 0.6); assert.ok(run(thrown(0, 1, 6.5)).by < 0.05); assert.ok(run(thrown(0, 1, 10), false).by < 0.05);
});

test('the last two: closer, and both of them in the picture', () => {
  const v = new THREE.Vector3(), seen = (cam, p) => [0.75, -0.75].every((y) => { v.set(p.x, p.y + y, p.z).project(cam); return Math.abs(v.x) < 0.96 && v.y > -0.96 && v.y < 0.8; });
  const size = (cam, p) => { v.set(p.x, p.y + 0.8, p.z).project(cam); const a = v.y; v.set(p.x, p.y - 0.8, p.z).project(cam); return a - v.y; };
  let both = 0, n = 0, near = 0, far = 0;
  for (let g = 0; g < 6; g++) {
    const host = new MatchHost(ROSTER.map((r) => ({ rosterId: r.id, ai: r.ai })), 40 + g), { sim } = host, s = studio(sim), C = sim.characters, plain = new CameraRig(new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 400)); plain.dist = 16; // the same fight without the zoom
    while (sim.phase !== 'over' && !s.cinema.victim) { s.frame(() => host.step([])); plain.update(DT, C, 0); s.rig.camera.updateMatrixWorld(); plain.camera.updateMatrixWorld(); if (sim.phase !== 'fight') continue;
      const up = C.filter((c) => c.active && c.pos.y > -1), alive = C.filter((c) => c.alive).length; if (alive === 2 && up.length === 2) { n++; if (up.every((c) => seen(s.rig.camera, c.pos))) both++; for (const c of up) { near += size(s.rig.camera, c.pos); far += size(plain.camera, c.pos); } } }
    host.dispose();
  }
  assert.ok(n > 600 && both / n > 0.85, `both visible ${(100 * both / n).toFixed(0)} % of ${n} frames`); assert.ok(near > far * 1.12, `${(near / far).toFixed(2)} times the size`);
});

test('dances: one each, no jumps where they repeat', () => {
  const part = { GL: 0, GR: 3, FL: 6, FR: 9, TWIST: 12, PITCH: 13, ROLL: 14, BOB: 15, SQUASH: 16, GS_L: 17, GS_R: 18 }, shapes = [];
  for (const { id } of ROSTER) {
    const at = (t) => { const T = new Float32Array(19), move = { hop: 0, x: 0, yaw: 0, stiff: 0 }, face = DANCES[id](t, { T, move, part, gun: (o, x, y, z) => { T[o] = x; T[o + 1] = y; T[o + 2] = z; } }); return { T, move, face }; };
    let last = at(0), sum = 0;
    for (let t = DT; t < 14; t += DT) {
      const a = at(t), turn = Math.abs(a.move.yaw - last.move.yaw) % (2 * Math.PI); assert.ok([...a.T].every((x) => Number.isFinite(x) && Math.abs(x) < 1.6) && a.move.stiff > 0 && a.face);
      assert.ok(a.move.hop >= 0 && a.move.hop < 1 && Math.abs(a.move.x) < 1); assert.ok(Math.abs(a.move.hop - last.move.hop) < 0.12 && Math.abs(a.move.x - last.move.x) < 0.08 && Math.min(turn, 2 * Math.PI - turn) < 0.5, `${id} jumps at ${t.toFixed(2)} s`); sum += a.move.hop + a.T[1] * 3 + a.move.yaw; last = a;
    }
    shapes.push(sum.toFixed(1));
  }
  assert.equal(new Set(shapes).size, 4);
});
