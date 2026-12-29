/**
 * Full match state <-> bytes, for server snapshots.
 *
 * One function describes the layout for both directions: a Writer stores every
 * value it is handed and returns it, a Reader ignores the argument and returns
 * what the bytes say. Encoder and decoder therefore cannot drift apart.
 */
import { GRAVITY_KINDS } from '../sim/GravityDirector.js';
import { STATE } from '../sim/Character.js';

export class Writer {
  constructor(size = 4096) { this.v = new DataView(new ArrayBuffer(size)); this.o = 0; this.writing = true; }
  u8(x) { this.v.setUint8(this.o, x); this.o += 1; return x; }
  u16(x) { this.v.setUint16(this.o, x); this.o += 2; return x; }
  u32(x) { this.v.setUint32(this.o, x); this.o += 4; return x; }
  f32(x) { this.v.setFloat32(this.o, x); this.o += 4; return x; }
  f64(x) { this.v.setFloat64(this.o, x); this.o += 8; return x; }
  /** Fixed point in two bytes; k steps per unit. */
  q(x, k) { this.v.setInt16(this.o, Math.max(-32767, Math.min(32767, Math.round(x * k)))); this.o += 2; return x; }
  bytes(a) { new Uint8Array(this.v.buffer, this.o, a.length).set(a); this.o += a.length; return a; }
  done() { return this.v.buffer.slice(0, this.o); }
}

export class Reader {
  constructor(buf, at = 0) { this.v = new DataView(buf); this.o = at; this.writing = false; }
  u8() { return this.v.getUint8(this.o++); }
  u16() { this.o += 2; return this.v.getUint16(this.o - 2); }
  u32() { this.o += 4; return this.v.getUint32(this.o - 4); }
  f32() { this.o += 4; return this.v.getFloat32(this.o - 4); }
  f64() { this.o += 8; return this.v.getFloat64(this.o - 8); }
  q(_, k) { this.o += 2; return this.v.getInt16(this.o - 2) / k; }
}

const PHASES = ['idle', 'warn', 'active', 'recover'], MATCH = ['countdown', 'fight', 'over'];
const STATES = Object.values(STATE), ATTACKS = ['light', 'finisher', 'heavy', 'grab', 'pry', 'kick'], ROOF = ['whole', 'wait', 'warn'], SWING = ['windup', 'active', 'recovery'];
const NONE = 255;

const enumOf = (io, list, v) => { const i = io.u8(v == null ? NONE : list.indexOf(v)); return io.writing ? v : i === NONE ? null : list[i]; };
const id = (io, v) => { const i = io.u8(v ?? NONE); return io.writing ? v : i === NONE ? null : i; };
/** Several booleans in one byte. */
const flags = (io, o, names) => { let b = 0; names.forEach((n, i) => { if (o[n]) b |= 1 << i; }); b = io.u8(b); if (!io.writing) names.forEach((n, i) => { o[n] = !!(b & (1 << i)); }); };
/** Sets of characters and props as a bit mask: characters first, then props. */
const hitSet = (io, sim, set) => {
  const all = [...sim.characters, ...sim.props];
  let m = 0;
  if (io.writing) all.forEach((e, i) => { if (set?.has(e)) m |= 1 << i; });
  m = io.u16(m);
  return io.writing ? set : new Set(all.filter((_, i) => m & (1 << i)));
};
const idSet = (io, set) => {
  let m = 0;
  if (io.writing) for (const k of set ?? []) if (k !== null) m |= 1 << k;
  m = io.u8(m);
  return io.writing ? set : new Set([0, 1, 2, 3].filter((i) => m & (1 << i)));
};

/** Everything a character carries as a plain number. */
const NUMBERS = [
  'facing', 'balance', 'stamina', 'airTime', 'coyoteT', 'jumpBufT', 'jumpWindT', 'noGroundT', 'stun', 'tumble', 'tumbleAge', 'recoverT',
  'immuneT', 'grabImmuneT', 'attackCd', 'comboT', 'queuedLight', 'holdT', 'holdAge', 'blockT', 'guardBreakT', 'dashT', 'dashCd', 'balanceT',
  'staminaT', 'lastHitT', 'lastVy', 'respawnT', 'protectT', 'moveX', 'moveZ',
  'stumble', 'stumbleX', 'stumbleZ', 'stumbleNext', 'tripCd', 'teeter', 'teeterX', 'teeterZ', 'hangX', 'hangZ', 'grip', 'gripMax', 'climb', 'ledgeCd', 'flaps',
  'hands', 'handT', 'reachT', 'reached', 'rescue', 'savior', 'pullT', 'strain', 'yanks', 'ghostT', 'boingT',
];
const COUNTS = ['kos', 'falls', 'hits', 'throws', 'trips', 'hangs', 'saves', 'moments'];
const vec = { x: 0, y: 0, z: 0 }, quat = { x: 0, y: 0, z: 0, w: 1 };

function syncCharacter(io, sim, c, links) {
  const b = c.body;
  // --- rigid body
  const enabled = io.u8(b.isEnabled() ? 1 : 0) === 1;
  if (!io.writing && b.isEnabled() !== enabled) b.setEnabled(enabled);
  const p = io.writing ? b.translation() : vec; p.x = io.f32(p.x); p.y = io.f32(p.y); p.z = io.f32(p.z); if (!io.writing) b.setTranslation(p, true);
  const r = io.writing ? b.rotation() : quat; r.x = io.f32(r.x); r.y = io.f32(r.y); r.z = io.f32(r.z); r.w = io.f32(r.w); if (!io.writing) b.setRotation(r, true);
  const v = io.writing ? b.linvel() : vec; v.x = io.f32(v.x); v.y = io.f32(v.y); v.z = io.f32(v.z); if (!io.writing) b.setLinvel(v, true);
  const w = io.writing ? b.angvel() : vec; w.x = io.f32(w.x); w.y = io.f32(w.y); w.z = io.f32(w.z); if (!io.writing) b.setAngvel(w, true);

  // --- controller
  for (const k of NUMBERS) c[k] = io.f32(c[k]);
  c.dashDir.x = io.f32(c.dashDir.x); c.dashDir.z = io.f32(c.dashDir.z);
  flags(io, c, ['alive', 'grounded', 'blocking', 'sprinting', 'fallEmitted']);
  c.state = enumOf(io, STATES, c.state);
  c.combo = io.u8(c.combo); c.prevButtons = io.u8(c.prevButtons);
  c.lastHitBy = id(io, c.lastHitBy); c.tumbleSource = id(io, c.tumbleSource);
  c.tumbleHits = idSet(io, c.tumbleHits); c.dashHits = hitSet(io, sim, c.dashHits);
  c.lives = io.u8(Math.max(0, c.lives));
  c.eliminatedAt = io.f32(c.eliminatedAt);
  for (const k of COUNTS) c.stats[k] = io.u16(c.stats[k]);
  c.stats.damage = io.f32(c.stats.damage);

  // --- last command: what a remote client extrapolates with
  c.cmd.mx = io.f32(c.cmd.mx); c.cmd.mz = io.f32(c.cmd.mz);
  const aim = io.f32(c.cmd.aim ?? NaN); if (!io.writing) c.cmd.aim = Number.isNaN(aim) ? null : aim;
  c.cmd.buttons = io.u8(c.cmd.buttons);

  // --- swing in progress
  const name = enumOf(io, ATTACKS, c.attack?.name ?? null);
  if (name) {
    const a = io.writing ? c.attack : { name, type: name === 'finisher' ? 'light' : name, spec: sim.combat.specOf(name) };
    a.phase = enumOf(io, SWING, a.phase); a.t = io.f32(a.t); a.yaw = io.f32(a.yaw); a.combo = io.u8(a.combo);
    a.landed = io.u8(a.landed ? 1 : 0) === 1; a.hits = hitSet(io, sim, a.hits);
    c.attack = a;
  } else c.attack = null;

  links[c.id] = id(io, c.holding ? c.holding.id : null);
}

function syncProp(io, p) {
  const b = p.body;
  let bits = io.u8((b.isEnabled() ? 1 : 0) | (b.isSleeping() ? 2 : 0));
  p.lostT = io.f32(p.lostT);
  const now = b.translation(), t = io.writing ? now : vec; t.x = io.q(t.x, 900); t.y = io.q(t.y, 900); t.z = io.q(t.z, 900);
  const r = io.writing ? b.rotation() : quat; r.x = io.q(r.x, 32767); r.y = io.q(r.y, 32767); r.z = io.q(r.z, 32767); r.w = io.q(r.w, 32767);
  const v = io.writing ? b.linvel() : { x: 0, y: 0, z: 0 }; v.x = io.q(v.x, 500); v.y = io.q(v.y, 500); v.z = io.q(v.z, 500);
  const w = io.writing ? b.angvel() : { x: 0, y: 0, z: 0 }; w.x = io.q(w.x, 500); w.y = io.q(w.y, 500); w.z = io.q(w.z, 500);
  if (io.writing) return;
  const asleep = !!(bits & 2);
  if (b.isEnabled() !== !!(bits & 1)) b.setEnabled(!!(bits & 1));
  // A prop resting where it should be is left alone, so it can stay asleep.
  if (asleep && b.isSleeping() && Math.abs(now.x - t.x) + Math.abs(now.y - t.y) + Math.abs(now.z - t.z) < 0.01) return;
  const l = Math.hypot(r.x, r.y, r.z, r.w) || 1; r.x /= l; r.y /= l; r.z /= l; r.w /= l;
  b.setTranslation(t, true); b.setRotation(r, true); b.setLinvel(v, true); b.setAngvel(w, true);
}

function syncGravity(io, g) {
  g.phase = enumOf(io, PHASES, g.phase); g.kind = enumOf(io, GRAVITY_KINDS, g.kind); g.lastKind = enumOf(io, GRAVITY_KINDS, g.lastKind);
  g.t = io.f64(g.t); g.duration = io.f64(g.duration); g.clock = io.f64(g.clock); g.nextAt = io.f64(g.nextAt);
  const d = { x: io.f32(g.dir.x), z: io.f32(g.dir.z) }, p = { x: io.f32(g.point.x), z: io.f32(g.point.z) };
  g.scheduling = io.u8(g.scheduling ? 1 : 0) === 1;
  const tilt = io.u8(g.tilt ? 1 : 0) === 1, T = { x: io.f32(g.tilt?.x ?? 0), z: io.f32(g.tilt?.z ?? 0), w: io.f32(g.tilt?.w ?? 0) };
  const n = io.u8(g.bag.length), bag = []; for (let i = 0; i < n; i++) bag.push(enumOf(io, GRAVITY_KINDS, g.bag[i]));
  if (io.writing) return;
  g.dir = d; g.point = p; g.tilt = tilt ? T : null; g.bag = bag;
  g._updateVector();
}

function syncRoof(io, r) {
  r.n = io.u8(r.n); r.phase = enumOf(io, ROOF, r.phase); r.t = io.f32(r.t);
  for (let i = 0; i < r.order.length; i++) r.order[i] = io.u8(r.order[i]);
  const b = r.sim.bumper; b.up = io.u8(b.up ? 1 : 0) === 1;
  if (!io.writing) { r.apply(); b.apply(); }
}

/** Write `sim` into a Writer, or overwrite `sim` from a Reader. */
export function syncState(io, sim) {
  sim.tick = io.u32(sim.tick);
  sim.phase = enumOf(io, MATCH, sim.phase);
  sim.countdown = io.f64(sim.countdown); sim.timeLeft = io.f64(sim.timeLeft); sim.suddenT = io.f64(sim.suddenT);
  sim.suddenDeath = io.u8(sim.suddenDeath ? 1 : 0) === 1;
  sim.outOrder = io.u8(sim.outOrder);
  const w = id(io, sim.winner ? sim.winner.id : null); if (!io.writing) sim.winner = w === null ? null : sim.characters[w];
  const rng = io.u32(sim.rng.state); if (!io.writing) sim.rng.state = rng;
  syncGravity(io, sim.gravity); syncRoof(io, sim.roof);

  const links = [];
  for (const c of sim.characters) syncCharacter(io, sim, c, links);
  for (const p of sim.props) syncProp(io, p);
  if (io.writing) return;

  // --- everything derived from the values above
  sim.combat.relink(links);
  for (const c of sim.characters) {
    c.collider.setFriction(c.tumble > 0 ? 0.45 : 0); c.syncGroups();
    c.body.setGravityScale(c.hanging ? 0 : c.heldBy ? 0.15 : 1, true);
    c.readBody(); Object.assign(c.prevPos, c.pos); Object.assign(c.prevRot, c.rot);
  }
  for (const p of sim.props) { sim.readProp(p); Object.assign(p.prevPos, p.pos); Object.assign(p.prevRot, p.rot); }
  sim.world.propagateModifiedBodyPositionsToColliders();
  sim.events.length = 0;
}
