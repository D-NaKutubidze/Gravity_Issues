import { CONFIG } from '../config.js';
import { ARENA } from './arenaLayout.js';
import { BTN } from './command.js';
import { clamp, yawOf } from './math.js';

const smooth = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

/**
 * Everything that goes wrong without anybody throwing a punch: stumbling,
 * tripping, teetering on the edge, and hanging from it by the fingertips.
 *
 * These are rules, not animation. They run in the simulation, so the server
 * decides them and every bot and player is subject to the same bad luck.
 */
export class MishapSystem {
  constructor(sim) { this.sim = sim; }

  /** Returns true while the character hangs from the roof and nothing else applies to it. */
  step(c, pressed, dt) {
    if (c.tripCd > 0) c.tripCd = Math.max(0, c.tripCd - dt);
    if (c.ledgeCd > 0) c.ledgeCd = Math.max(0, c.ledgeCd - dt);
    if (c.hanging) { this._hang(c, pressed, dt); return true; }
    if (c.stumble > 0) c.stumble = Math.max(0, c.stumble - dt);
    if (c.grounded) c.flaps = 0;
    if (this._catch(c)) return true;
    this._flap(c, pressed);
    this._teeter(c, dt);
    this._trip(c);
    return false;
  }

  // ------------------------------------------------------------- stumble ---

  /** A few steps nobody asked for, in direction (dx, dz). */
  stumble(c, time, dx, dz) {
    if (c.tumble > 0 || c.hanging || c.fallEmitted) return;
    c.stumble = Math.max(c.stumble, time);
    c.stumbleX = dx; c.stumbleZ = dz;
    c.attack = null; c.blocking = false; c.jumpWindT = 0;
    this.sim.emit('stumble', { id: c.id });
  }

  // ---------------------------------------------------------------- trip ---

  /** Fast feet and low obstacles do not mix. */
  _trip(c) {
    const T = CONFIG.mishap.trip;
    if (c.tripCd > 0 || !c.grounded || c.tumble > 0 || c.stun > 0 || c.heldBy || c.protected || c.jumpWindT > 0) return;
    const v = Math.hypot(c.vel.x, c.vel.z), clumsy = c.stumble > 0;
    if (v < (clumsy ? T.clumsySpeed : T.speed)) return;
    const dx = c.vel.x / v, dz = c.vel.z / v, r = CONFIG.character.radius;
    for (const p of this.sim.props) { // only what stands in the way of a shin
      const ox = p.pos.x - c.pos.x, oz = p.pos.z - c.pos.z, ahead = ox * dx + oz * dz;
      if (ahead <= 0 || ahead > r + 0.42 || Math.abs(ox * dz - oz * dx) > 0.42 || Math.abs(p.pos.y - c.pos.y + 0.45) > 0.45) continue;
      const m = p.body.mass();
      p.body.applyImpulse({ x: dx * v * 0.55 * m, y: 2.2 * m, z: dz * v * 0.55 * m }, true);
      this.fallOver(c, p.type, v, dx, dz); return;
    }
    for (const b of ARENA.barriers) {
      const fx = c.pos.x + dx * (r + 0.1), fz = c.pos.z + dz * (r + 0.1);
      if (Math.abs(fx - b.x) < b.hx + 0.04 && Math.abs(fz - b.z) < b.hz + 0.04) { this.fallOver(c, 'kerb', v, dx, dz); return; }
    }
    if (c.dashT > 0) return; // a dash into somebody is a shove, not an accident
    for (const o of this.sim.characters) {
      if (o === c || !o.active || !o.grounded || !(o.tumble > 0 || o.recoverT > 0.2)) continue;
      const ox = o.pos.x - c.pos.x, oz = o.pos.z - c.pos.z, ahead = ox * dx + oz * dz;
      if (ahead > 0 && ahead < 1.05 && Math.abs(ox * dz - oz * dx) < 0.6) { this.fallOver(c, 'toy', v, dx, dz); return; }
    }
  }

  fallOver(c, over, v, dx, dz) {
    const T = CONFIG.mishap.trip, keep = T.keep;
    if (c.holding) this.sim.combat.release(c, 'hit');
    c.attack = null; c.dashT = 0; c.stumble = 0; c.teeter = 0; c.sprinting = false;
    c.tripCd = T.cooldown;
    c.push(c.vel.x * (keep - 1), (over === 'kerb' ? T.kerbLift : T.lift) - c.vel.y, c.vel.z * (keep - 1));
    c.noGroundT = 0.12;
    c.spin(dz * T.spin, (this.sim.rng.next() - 0.5) * 4, -dx * T.spin);
    c.startTumble(T.time, c.id); // whoever we roll into is on us
    c.balance = Math.max(0, c.balance - T.damage); c.balanceT = 0;
    c.stats.trips++;
    this.sim.emit('trip', { id: c.id, over, x: c.pos.x + dx * 0.4, y: c.pos.y - 0.5, z: c.pos.z + dz * 0.4, dx, dz });
  }

  // -------------------------------------------------------------- teeter ---

  /** How far the feet are past the edge (negative = safely inside), and in which direction it goes down. */
  _over(c) {
    const ox = Math.abs(c.pos.x) - ARENA.halfX, oz = Math.abs(c.pos.z) - ARENA.halfZ;
    return ox > oz ? { d: ox, nx: Math.sign(c.pos.x), nz: 0, along: oz } : { d: oz, nx: 0, nz: Math.sign(c.pos.z), along: ox };
  }

  _teeter(c, dt) {
    const T = CONFIG.mishap.teeter;
    const can = c.grounded && c.stun <= 0 && c.tumble <= 0 && !c.holding && !c.heldBy && c.dashT <= 0;
    const o = can ? this._over(c) : null;
    if (!o || o.d < T.inner) { c.teeter = Math.max(0, c.teeter - dt * 3); return; }
    const was = c.teeter;
    c.teeter += dt * (1 + Math.max(0, o.d) * 2);
    c.teeterX = o.nx; c.teeterZ = o.nz;
    if (was < 0.12 && c.teeter >= 0.12) this.sim.emit('teeter', { id: c.id });
    if (c.teeter > T.time) { // that was that
      c.teeter = 0; c.noGroundT = 0.25; c.grounded = false; c.coyoteT = 0; c.attack = null;
      c.push(o.nx * 1.9 - c.vel.x, 0.4 - c.vel.y, o.nz * 1.9 - c.vel.z);
    }
  }

  /** Arms like propellers: buys a hand's breadth. Three times per fall, then gravity wins. */
  _flap(c, pressed) {
    const F = CONFIG.mishap.flap;
    if (!(pressed & BTN.JUMP) || c.grounded || c.coyoteT > 0 || c.flaps >= F.max || c.stun > 0 || c.tumble > 0 || c.heldBy || c.fallEmitted) return;
    const o = this._over(c);
    if (o.d < 0) return; // still above the roof
    c.flaps++;
    c.push(-o.nx * F.inward, Math.max(0, F.lift - Math.max(0, c.vel.y)), -o.nz * F.inward);
    this.sim.emit('flap', { id: c.id, n: c.flaps });
  }

  // --------------------------------------------------------------- ledge ---

  /** Passing the edge slowly enough? Then the fingers close by themselves. */
  _catch(c) {
    const L = CONFIG.mishap.ledge;
    if (c.grounded || c.ledgeCd > 0 || c.heldBy || c.holding || c.fallEmitted || c.vel.y > 0.5 || c.pos.y > L.top || c.pos.y < L.bottom) return false;
    const o = this._over(c);
    if (o.d < 0.1 || o.d > L.reach || o.along > -0.2) return false;
    if (Math.hypot(c.vel.x, c.vel.z) > (c.tumble > 0 ? L.tumbleSpeed : L.speed) || c.stun > 0.3) return false;
    if (c.tumble > 0) { c.tumble = 0; c.collider.setFriction(0); }
    c.stun = 0; c.stumble = 0; c.stumbleNext = 0; c.teeter = 0; c.attack = null; c.dashT = 0; c.blocking = false; c.jumpWindT = 0; c.recoverT = 0;
    c.hangX = o.nx; c.hangZ = o.nz; c.climb = 0;
    c.grip = L.gripLow + (L.grip - L.gripLow) * (c.balance / CONFIG.balance.max);
    c.gripMax = c.grip;
    c.body.setGravityScale(0, true);
    c.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    c.stats.hangs++;
    this.sim.emit('hang', { id: c.id, x: c.pos.x - o.nx * o.d, z: c.pos.z - o.nz * o.d });
    return true;
  }

  _hang(c, pressed, dt) {
    const L = CONFIG.mishap.ledge, sim = this.sim, g = sim.gravity, nx = c.hangX, nz = c.hangZ;
    if (c.lastHitBy !== null) c.lastHitT = Math.max(c.lastHitT, 1); // whoever put us here still gets the credit
    const inward = -(c.cmd.mx * nx + c.cmd.mz * nz);
    if (c.climb <= 0) {
      const pull = Math.max(0, g.side.x * nx + g.side.z * nz);
      c.grip -= dt * Math.max(0.5, g.multiplier) * (1 + pull * 0.6);
      if ((pressed & BTN.JUMP) || sim.phase === 'over') { c.climb = 1e-3; sim.emit('climb', { id: c.id }); } else if (c.grip <= 0) { this.drop(c, 'slip'); return; }
    } else c.climb += dt * (0.75 + 0.25 * c.balance / CONFIG.balance.max) * (inward > 0.3 ? 1.12 : 1) / Math.sqrt(Math.max(0.6, g.multiplier));

    // Where the body belongs: under the hands, or on its way over the top.
    const k = c.climb / L.climbTime, up = smooth(k / 0.62), over = smooth((k - 0.55) / 0.45);
    const out = L.out + (-0.62 - L.out) * over, y = L.hang + (0.88 - L.hang) * up;
    const tx = nx ? nx * (ARENA.halfX + out) : c.pos.x, tz = nz ? nz * (ARENA.halfZ + out) : c.pos.z;
    let vx = (tx - c.pos.x) * 18, vz = (tz - c.pos.z) * 18;
    if (c.climb <= 0) { // hand over hand
      const side = nx ? 'z' : 'x', m = nx ? c.cmd.mz : c.cmd.mx, lim = (nx ? ARENA.halfZ : ARENA.halfX) - 0.4, p = c.pos[side];
      const s = Math.abs(m) > 0.3 && Math.abs(p + m * 0.1) < lim ? m * L.shimmy : 0;
      if (nx) vz = s; else vx = s;
      if (s) c.grip -= dt * 0.25;
    }
    const vy = (y - c.pos.y) * 18, l = Math.max(1, Math.hypot(vx, vy, vz) / 9);
    c.push(vx / l - c.vel.x, vy / l - c.vel.y, vz / l - c.vel.z);
    c.facing = yawOf(-nx, -nz);
    if (k >= 1) {
      this._letGo(c); c.recoverT = 0.16; c.immuneT = Math.max(c.immuneT, 0.3);
      sim.emit('climbed', { id: c.id });
    }
  }

  _letGo(c) {
    c.hangX = c.hangZ = 0; c.climb = 0; c.grip = 0;
    c.ledgeCd = CONFIG.mishap.ledge.cooldown;
    c.body.setGravityScale(1, true);
  }

  /** Down you go. why: slip | stomp | hit */
  drop(c, why, by = null) {
    const nx = c.hangX, nz = c.hangZ;
    this._letGo(c);
    c.flaps = CONFIG.mishap.flap.max;
    c.push(nx * 1.5 - c.vel.x, -0.6 - c.vel.y, nz * 1.5 - c.vel.z);
    this.sim.emit('slip', { id: c.id, why, by });
  }

  /** Fingers on the edge are fair game. Called with every glove that sweeps past. */
  stomp(src, a, at, radius) {
    const L = CONFIG.mishap.ledge;
    for (const o of this.sim.characters) {
      if (o === src || !o.active || !o.hanging || a.hits.has(o)) continue;
      const hx = o.pos.x - o.hangX * L.out, hz = o.pos.z - o.hangZ * L.out;
      if (Math.hypot(at.x - hx, at.z - hz) > radius + L.stompReach || at.y > 1.7) continue;
      a.hits.add(o); a.landed = true;
      const strong = a.name !== 'light';
      o.grip -= strong ? 99 : L.stompGrip; o.climb = 0;
      o.lastHitBy = src.id; o.lastHitT = CONFIG.combat.creditWindow;
      src.stats.hits++;
      this.sim.emit('stomp', { id: o.id, by: src.id, x: hx, y: 0.1, z: hz, strong });
      if (o.grip <= 0) this.drop(o, 'stomp', src.id);
    }
  }
}
