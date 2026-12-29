/**
 * Wire format for the future server-authoritative mode.
 *
 * Nothing in the game opens a connection yet. These helpers exist, and are unit
 * tested, so that the simulation's inputs and outputs are proven serialisable:
 *   client -> server : command  (8 bytes)
 *   server -> client : snapshot (28 bytes per character + 32 byte header)
 */
const A = Math.PI, i16 = (v, k) => Math.max(-32767, Math.min(32767, Math.round(v * k)));
const KINDS = [null, 'low', 'heavy', 'side', 'pulse'], PHASES = ['idle', 'warn', 'active', 'recover'], MATCH = ['countdown', 'fight', 'over'];
export const STATES = ['idle', 'windup', 'active', 'recovery', 'staggered', 'grabbed', 'thrown', 'falling', 'recovering', 'blocking', 'dashing', 'dead', 'out'];

export function encodeCommand(seq, c) {
  const v = new DataView(new ArrayBuffer(8));
  v.setUint16(0, seq & 0xffff); v.setInt8(2, Math.round(c.mx * 127)); v.setInt8(3, Math.round(c.mz * 127));
  v.setInt16(4, c.aim === null ? -32768 : i16(c.aim / A, 32767)); v.setUint8(6, c.buttons);
  return v.buffer;
}
export function decodeCommand(buf) {
  const v = new DataView(buf), a = v.getInt16(4);
  return { seq: v.getUint16(0), cmd: { mx: v.getInt8(2) / 127, mz: v.getInt8(3) / 127, aim: a === -32768 ? null : (a / 32767) * A, buttons: v.getUint8(6) } };
}

const HEAD = 32, REC = 28;
export function encodeSnapshot(sim) {
  const g = sim.gravity, v = new DataView(new ArrayBuffer(HEAD + REC * sim.characters.length));
  v.setUint32(0, sim.tick); v.setUint8(4, MATCH.indexOf(sim.phase)); v.setUint8(5, sim.characters.length); v.setFloat32(6, sim.timeLeft);
  v.setUint8(10, KINDS.indexOf(g.kind)); v.setUint8(11, PHASES.indexOf(g.phase)); v.setFloat32(12, g.t);
  v.setInt16(16, i16(g.vector.x, 100)); v.setInt16(18, i16(g.vector.y, 100)); v.setInt16(20, i16(g.vector.z, 100));
  v.setInt8(22, g.dir.x); v.setInt8(23, g.dir.z); v.setInt16(24, i16(g.point.x, 1000)); v.setInt16(26, i16(g.point.z, 1000)); v.setUint32(28, sim.seed);
  sim.characters.forEach((c, i) => {
    let o = HEAD + i * REC;
    for (const n of [c.pos.x, c.pos.y, c.pos.z]) { v.setInt16(o, i16(n, 1000)); o += 2; }
    for (const n of [c.rot.x, c.rot.y, c.rot.z, c.rot.w]) { v.setInt16(o, i16(n, 32767)); o += 2; }
    for (const n of [c.vel.x, c.vel.y, c.vel.z]) { v.setInt16(o, i16(n, 500)); o += 2; }
    v.setInt16(o, i16(c.facing / A, 32767)); o += 2;
    v.setUint8(o++, STATES.indexOf(c.state)); v.setUint8(o++, Math.round(c.balance)); v.setUint8(o++, Math.round(c.stamina)); v.setUint8(o++, Math.max(0, c.lives));
    v.setUint8(o++, c.stats.kos); v.setUint8(o++, (c.alive ? 1 : 0) | (c.active ? 2 : 0) | (c.grounded ? 4 : 0) | (c.blocking ? 8 : 0));
  });
  return v.buffer;
}
export function decodeSnapshot(buf) {
  const v = new DataView(buf), n = v.getUint8(5);
  const s = {
    tick: v.getUint32(0), phase: MATCH[v.getUint8(4)], timeLeft: v.getFloat32(6), seed: v.getUint32(28), characters: [],
    gravity: { kind: KINDS[v.getUint8(10)], phase: PHASES[v.getUint8(11)], t: v.getFloat32(12), vector: { x: v.getInt16(16) / 100, y: v.getInt16(18) / 100, z: v.getInt16(20) / 100 }, dir: { x: v.getInt8(22), z: v.getInt8(23) }, point: { x: v.getInt16(24) / 1000, z: v.getInt16(26) / 1000 } },
  };
  for (let i = 0; i < n; i++) {
    const o = HEAD + i * REC, r = (k, d) => v.getInt16(o + k * 2) / d, b = (k) => v.getUint8(o + 22 + k), f = b(5);
    s.characters.push({
      pos: { x: r(0, 1000), y: r(1, 1000), z: r(2, 1000) }, rot: { x: r(3, 32767), y: r(4, 32767), z: r(5, 32767), w: r(6, 32767) },
      vel: { x: r(7, 500), y: r(8, 500), z: r(9, 500) }, facing: r(10, 32767) * A, state: STATES[b(0)], balance: b(1), stamina: b(2), lives: b(3), kos: b(4),
      alive: !!(f & 1), active: !!(f & 2), grounded: !!(f & 4), blocking: !!(f & 8),
    });
  }
  return s;
}
