import { CONFIG } from '../config.js';
import { BTN } from './command.js';
import { clamp, yawOf } from './math.js';

const smooth = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

/**
 * The edge of the roof: grabbing it, hanging from it, and what the people
 * standing above decide to do about that. They can pry a hand loose, kick, or
 * reach down and pull. Pulling is a risk: a shaky helper goes over, and nobody
 * forces the one below to be grateful.
 */
export class LedgeSystem {
  constructor(sim) { this.sim = sim; }

  /** Returns true while both hands are busy: hanging, or pulling somebody up. */
  step(c, pressed, dt) {
    if (c.ledgeCd > 0) c.ledgeCd = Math.max(0, c.ledgeCd - dt);
    if (c.reachT > 0) c.reachT = Math.max(0, c.reachT - dt);
    if (c.rescue >= 0) { if (this._pull(c, pressed, dt)) return true; }
    if (c.hanging) { this._hang(c, pressed, dt); return true; }
    if (c.grounded) c.reached = 0;
    this._reach(c, pressed);
    return this._catch(c);
  }

  /** How far the feet are past the edge (negative = safely inside), and in which direction it goes down. */
  over(c) {
    const r = this.sim.roof, right = c.pos.x - r.x1, left = r.x0 - c.pos.x, front = c.pos.z - r.z1, back = r.z0 - c.pos.z, ox = Math.max(right, left), oz = Math.max(front, back);
    return ox > oz ? { d: ox, nx: right > left ? 1 : -1, nz: 0, along: oz } : { d: oz, nx: 0, nz: front > back ? 1 : -1, along: ox };
  }

  // ------------------------------------------------------------ catching ---

  /** One stretched arm per fall: farther, deeper and faster than fingers close by themselves. Timing is everything. */
  _reach(c, pressed) {
    if (!(pressed & BTN.GRAB) || c.grounded || c.reached || c.ledgeCd > 0 || c.heldBy || c.holding || c.stun > 0.3) return;
    if (this.over(c).d < 0.1 || c.pos.y > 1.6) return;
    c.reached = 1; c.reachT = CONFIG.mishap.ledge.reachTime;
    this.sim.emit('reach', { id: c.id });
  }

  /**
   * Would it work? Looks ahead along the fall and tells whether something done in
   * `wait` seconds still helps:
   *   reach  the stretched arm, with the hands on the keys exactly as they are now
   *   flap   one more flap, likewise
   *   dash   a dash towards the roof, steering there as well
   *   steer  steering towards the roof, with another `wait` left to reach for the edge
   * An estimate for hints; the rules themselves never ask.
   */
  helps(what, c, wait = 0, again = wait) {
    const L = CONFIG.mishap.ledge, C = CONFIG.character, D = CONFIG.dash, F = CONFIG.mishap.flap, g = this.sim.gravity.vector, o = this.over(c), dt = 1 / 60;
    if (o.along > -0.2 || c.stun > 0.3 + wait) return false;
    // n: away from the roof, s: along the edge
    const loose = c.tumble > 0 || c.heldBy, home = what === 'dash' || what === 'steer', keys = Math.hypot(c.cmd.mx, c.cmd.mz) > 0.15, pullN = g.x * o.nx + g.z * o.nz, pullS = g.x * o.nz + g.z * o.nx;
    const nowN = (c.cmd.mx * o.nx + c.cmd.mz * o.nz) * C.maxSpeed, nowS = (c.cmd.mx * o.nz + c.cmd.mz * o.nx) * C.maxSpeed;
    let d = o.d, y = c.pos.y, vy = c.vel.y, v = c.vel.x * o.nx + c.vel.z * o.nz, side = c.vel.x * o.nz + c.vel.z * o.nx, fallen = c.fallEmitted, done = -1;
    const end = wait + (what === 'reach' ? L.reachTime - 0.03 : what === 'steer' ? 1.4 : 0.9);
    for (let t = 0; t < end; t += dt) {
      if (done < 0 && t >= wait) {
        done = t;
        if (what === 'reach' && (d < 0.1 || y > 1.6)) return false; // too early to count
        if (what === 'dash') { v = v * D.momentum - D.speed; side *= D.momentum; vy = Math.max(vy, D.airLift); }
        if (what === 'flap') { v -= F.inward; vy += Math.max(0, F.lift - Math.max(0, vy)); }
      }
      const now = done >= 0, fast = Math.hypot(v, side), low = y <= L.top && vy <= 0.5 && d >= 0.1;
      const arm = low && y >= L.reachBottom && d <= L.reachFar && fast <= L.reachSpeed, grip = low && !fallen && y >= L.bottom && d <= L.reach && fast <= (c.tumble > 0 ? L.tumbleSpeed : L.speed);
      if (now && what === 'reach' && arm) return true;
      if (now && what === 'steer' && t >= wait + again && arm) return true;
      if (now && what !== 'reach' && ((d < -0.1 && y > 0.72) || grip)) return true;
      if (y < L.reachBottom || (d < -0.1 && y < 0.8 && vy <= 0 && !now)) return false; // gone, or back on the roof without any help
      if (y < -0.7) fallen = true;
      if (d < 0.4 && d > -0.3 && y < 0.72 && v < 0) v = 0; // the wall
      vy += g.y * dt; v += pullN * dt; side += pullS * dt;
      if (!loose && !(what === 'dash' && now && t - done < D.duration)) {
        const steering = (home && now) || keys, dn = (home && now ? -C.maxSpeed : keys ? nowN : 0) - v, ds = (home && now ? 0 : keys ? nowS : 0) - side, l = Math.hypot(dn, ds), most = (steering ? C.groundAccel * C.airControl : C.airDrag) * dt, k = l > most ? most / l : 1;
        v += dn * k; side += ds * k;
      }
      y += vy * dt; d += v * dt;
    }
    return false;
  }

  /** Passing the edge slowly enough, or reaching for it at the right moment? Then the fingers close. */
  _catch(c) {
    const L = CONFIG.mishap.ledge, far = c.reachT > 0;
    if (c.grounded || c.ledgeCd > 0 || c.heldBy || c.holding || (c.fallEmitted && !far) || c.vel.y > 0.5 || c.pos.y > L.top || c.pos.y < (far ? L.reachBottom : L.bottom)) return false;
    const o = this.over(c);
    if (o.d < 0.1 || o.d > (far ? L.reachFar : L.reach) || o.along > -0.2) return false;
    if (Math.hypot(c.vel.x, c.vel.z) > (far ? L.reachSpeed : c.tumble > 0 ? L.tumbleSpeed : L.speed) || c.stun > 0.3) return false;
    if (c.tumble > 0) { c.tumble = 0; c.collider.setFriction(0); }
    const late = c.fallEmitted;
    c.stun = 0; c.stumble = 0; c.stumbleNext = 0; c.teeter = 0; c.attack = null; c.dashT = 0; c.blocking = false; c.jumpWindT = 0; c.recoverT = 0; c.fallEmitted = false; c.reachT = 0;
    c.hangX = o.nx; c.hangZ = o.nz; c.climb = 0; c.savior = -1;
    c.grip = L.gripLow + (L.grip - L.gripLow) * (c.balance / CONFIG.balance.max);
    c.gripMax = c.grip;
    c.hands = late ? 1 : 2; c.handT = late ? L.handTime : 0; // caught at the last moment, by one hand
    c.body.setGravityScale(0, true);
    c.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    c.stats.hangs++;
    this.sim.emit('hang', { id: c.id, x: c.pos.x - o.nx * o.d, z: c.pos.z - o.nz * o.d, late, arm: far });
    return true;
  }

  // ------------------------------------------------------------- hanging ---

  _hang(c, pressed, dt) {
    const L = CONFIG.mishap.ledge, sim = this.sim, g = sim.gravity, r = sim.roof, nx = c.hangX, nz = c.hangZ;
    if (c.lastHitBy !== null) c.lastHitT = Math.max(c.lastHitT, 1); // whoever put us here still gets the credit
    const helper = c.savior >= 0 ? sim.characters[c.savior] : null;
    if (helper && !(helper.active && helper.rescue === c.id)) c.savior = -1;
    const held = c.savior >= 0, inward = -(c.cmd.mx * nx + c.cmd.mz * nz), one = c.hands < 2;
    if (one && !held) { c.handT -= dt; if (c.handT <= 0) c.hands = 2; }
    if (held) {
      c.climb = 0;
      if (pressed & (BTN.LIGHT | BTN.HEAVY | BTN.GRAB)) { helper.strain += L.yank * (1.7 - 0.7 * helper.balance / CONFIG.balance.max); helper.yanks++; sim.emit('yank', { id: c.id, target: helper.id }); }
    }
    else if (c.climb <= 0) {
      const pull = Math.max(0, c.felt.x * nx + c.felt.z * nz);
      c.grip -= dt * Math.max(0.5, g.multiplier) * (1 + pull * 0.6) * (one ? L.oneHandDrain : 1);
      if ((pressed & BTN.JUMP) || sim.phase === 'over') { c.climb = 1e-3; sim.emit('climb', { id: c.id, tired: c.grip / c.gripMax, one }); } else if (c.grip <= 0) { this.drop(c, 'slip'); return; }
    } else c.climb += dt * (0.75 + 0.25 * c.balance / CONFIG.balance.max) * (inward > 0.3 ? 1.12 : 1) * (one ? L.oneHandClimb : 1) / Math.sqrt(Math.max(0.6, g.multiplier));

    // Where the body belongs: under the hands, on its way over the top, or as high as the helper got it.
    const k = held ? smooth(helper.pullT / L.pullTime) * 0.96 : c.climb / L.climbTime, up = smooth(k / 0.62), over = smooth((k - 0.55) / 0.45);
    const out = L.out + (-0.62 - L.out) * over, y = L.hang + (0.88 - L.hang) * up;
    const tx = nx ? (nx > 0 ? r.x1 : r.x0) + nx * out : c.pos.x, tz = nz ? (nz > 0 ? r.z1 : r.z0) + nz * out : c.pos.z;
    let vx = (tx - c.pos.x) * 18, vz = (tz - c.pos.z) * 18;
    if (c.climb <= 0 && !held && !one) { // hand over hand
      const m = nx ? c.cmd.mz : c.cmd.mx, p = (nx ? c.pos.z : c.pos.x) + m * 0.1;
      const s = Math.abs(m) > 0.3 && p > (nx ? r.z0 : r.x0) + 0.4 && p < (nx ? r.z1 : r.x1) - 0.4 ? m * L.shimmy : 0;
      if (nx) vz = s; else vx = s;
      if (s) c.grip -= dt * 0.25;
    }
    const vy = (y - c.pos.y) * 18, l = Math.max(1, Math.hypot(vx, vy, vz) / 9);
    c.push(vx / l - c.vel.x, vy / l - c.vel.y, vz / l - c.vel.z);
    c.facing = yawOf(-nx, -nz);
    if (!held && k >= 1) this._up(c);
  }

  /** Both feet on the roof again. */
  _up(c) {
    this._letGo(c); c.recoverT = 0.16; c.immuneT = Math.max(c.immuneT, 0.3);
    this.sim.emit('climbed', { id: c.id });
  }

  _letGo(c) {
    c.hangX = c.hangZ = 0; c.climb = 0; c.grip = 0; c.hands = 2; c.handT = 0; c.savior = -1;
    c.ledgeCd = CONFIG.mishap.ledge.cooldown;
    c.body.setGravityScale(1, true);
  }

  /** Down you go. why: slip | pry | kick | hit | crumble */
  drop(c, why, by = null) {
    const nx = c.hangX, nz = c.hangZ, far = why === 'kick' ? CONFIG.mishap.ledge.kickSpeed : 1.5;
    this._letGo(c);
    c.flaps = CONFIG.mishap.flap.max; c.reached = 1;
    c.push(nx * far - c.vel.x, (why === 'kick' ? 1.4 : -0.6) - c.vel.y, nz * far - c.vel.z);
    if (why === 'kick') { c.spin(nz * 9, (this.sim.rng.next() - 0.5) * 5, -nx * 9); c.startTumble(0.6, by); }
    this.sim.emit('slip', { id: c.id, why, by });
  }

  /** The strip somebody was hanging from has just gone. */
  edgeGone() {
    const r = this.sim.roof;
    for (const c of this.sim.characters) {
      if (!c.active) continue;
      if (c.rescue >= 0) this.stopPull(c, 'crumble');
      if (!c.hanging) continue;
      const e = c.hangX > 0 ? c.pos.x - r.x1 : c.hangX < 0 ? r.x0 - c.pos.x : c.hangZ > 0 ? c.pos.z - r.z1 : r.z0 - c.pos.z;
      if (e > 1 || this.over(c).along > -0.2) this.drop(c, 'crumble');
    }
  }

  /** Down is up: whoever was hanging lets go and floats. */
  liftOff(c) {
    if (c.rescue >= 0) this.stopPull(c, 'float');
    if (!c.hanging) return;
    const nx = c.hangX, nz = c.hangZ; this._letGo(c); c.ledgeCd = 0.4;
    c.push(-nx * 1.6 - c.vel.x, 2.4 - c.vel.y, -nz * 1.6 - c.vel.z);
  }

  // ------------------------------------------------ the people up there ---

  /** Somebody hanging within arm's length, nearest first. */
  below(c) {
    if (!c.grounded) return null;
    let best = null, bd = CONFIG.mishap.ledge.helpRange;
    for (const o of this.sim.characters) {
      if (o === c || !o.active || !o.hanging) continue;
      const h = this.fingers(o), d = Math.hypot(h.x - c.pos.x, h.z - c.pos.z);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  fingers(o) { const L = CONFIG.mishap.ledge; return { x: o.pos.x - o.hangX * L.out, z: o.pos.z - o.hangZ * L.out }; }

  /** pry: one hand less. kick: goodbye. */
  loosen(src, o, how) {
    const L = CONFIG.mishap.ledge, h = this.fingers(o), climbing = o.climb > 0, helped = o.savior >= 0 && o.savior !== src.id, gone = how === 'kick' || o.hands < 2;
    if (o.savior >= 0) this.stopPull(this.sim.characters[o.savior], 'loose');
    o.climb = 0; o.hands--; o.handT = L.handTime; o.grip = Math.max(0.35, o.grip - L.pryGrip);
    o.lastHitBy = src.id; o.lastHitT = CONFIG.combat.creditWindow;
    src.stats.hits++;
    this.sim.emit('stomp', { id: o.id, by: src.id, x: h.x, y: 0.1, z: h.z, strong: how === 'kick', how, gone, climbing: climbing || helped });
    if (gone) this.drop(o, how, src.id);
  }

  /** Gloves that sweep past the edge for other reasons find fingers, too. */
  sweep(src, a, at, radius) {
    const L = CONFIG.mishap.ledge;
    for (const o of this.sim.characters) {
      if (o === src || !o.active || !o.hanging || a.hits.has(o)) continue;
      const h = this.fingers(o);
      if (Math.hypot(at.x - h.x, at.z - h.z) > radius + L.stompReach || at.y > 1.7) continue;
      a.hits.add(o); a.landed = true;
      this.loosen(src, o, a.name === 'light' ? 'pry' : 'kick');
    }
  }

  // -------------------------------------------------------- a helping hand ---

  help(c, o) {
    c.rescue = o.id; o.savior = c.id; c.pullT = 0; c.strain = 0; c.yanks = 0; c.attack = null; c.blocking = false; c.jumpWindT = 0; c.teeter = 0; o.climb = 0;
    const h = this.fingers(o); this.sim.emit('rescue', { id: c.id, target: o.id, x: h.x, z: h.z });
  }

  /** The helper is out of it: knocked away, changed their mind, or the edge is gone. */
  stopPull(c, why, by = null) {
    const o = this.sim.characters[c.rescue]; c.rescue = -1; c.pullT = 0; c.strain = 0;
    if (o && o.savior === c.id) {
      o.savior = -1;
      if (why === 'hit') { o.hands = 1; o.handT = CONFIG.mishap.ledge.handTime; o.grip = Math.min(o.grip, 1.4); this.sim.emit('rescueBroken', { id: c.id, target: o.id, by }); }
    }
  }

  _pull(c, pressed, dt) {
    const L = CONFIG.mishap.ledge, sim = this.sim, g = sim.gravity, o = sim.characters[c.rescue], r = sim.roof;
    if (c.stun > 0 || c.tumble > 0 || c.heldBy) { this.stopPull(c, 'hit', c.lastHitBy); return false; }
    if (!o.active || !o.hanging || o.savior !== c.id || c.airTime > 0.2 || sim.phase === 'over') { this.stopPull(c, 'gone'); return false; }
    if (c.pullT > 0.12) {
      if (pressed & (BTN.LIGHT | BTN.HEAVY)) { // so close, too
        this.stopPull(c, 'betray'); sim.emit('betray', { id: c.id, other: o.id, how: 'drop' }); this.loosen(c, o, 'kick'); return false;
      }
      if (pressed & (BTN.GRAB | BTN.JUMP)) { this.stopPull(c, 'letgo'); return false; }
    }
    const nx = o.hangX, nz = o.hangZ, shaky = 1 - c.balance / CONFIG.balance.max, out = Math.max(0, c.felt.x * nx + c.felt.z * nz);
    c.pullT += dt * (0.72 + 0.28 * (1 - shaky)) * (o.cmd.buttons & BTN.JUMP ? 1.15 : 1) / Math.sqrt(Math.max(0.6, g.multiplier));
    c.strain += dt * (shaky * L.shakyStrain + Math.max(0, g.multiplier - 1) * L.heavyStrain + out * 0.5);

    // Kneeling at the edge, right above them. A kerb keeps the knees a little further in.
    const ex = nx ? (nx > 0 ? r.x1 : r.x0) : o.pos.x, ez = nz ? (nz > 0 ? r.z1 : r.z0) : o.pos.z, kerb = r.barriers.some((b) => b.on && Math.abs(ex - b.x) < b.hx + 0.35 && Math.abs(ez - b.z) < b.hz + 0.35), inset = (kerb ? 0.78 : 0.48) + smooth((c.pullT / L.pullTime - 0.3) / 0.6) * (kerb ? 0.75 : 1); // and leaning back as the weight comes up
    const tx = ex - nx * inset, tz = ez - nz * inset;
    let vx = (tx - c.pos.x) * 9, vz = (tz - c.pos.z) * 9; const l = Math.max(1, Math.hypot(vx, vz) / 4); vx /= l; vz /= l;
    c.push(vx - c.vel.x, 0, vz - c.vel.z); c.facing = yawOf(nx, nz);

    if (c.strain >= 1) { this._overboard(c, o, nx, nz); return false; }
    if (c.pullT >= L.pullTime) {
      c.rescue = -1; c.pullT = c.strain = 0; this._letGo(o);
      o.push(-nx * 1.6 - o.vel.x, 1.5 - o.vel.y, -nz * 1.6 - o.vel.z); o.recoverT = 0.2; o.immuneT = Math.max(o.immuneT, 0.6);
      o.balance = Math.max(o.balance, L.helpedBalance); o.balanceT = 0; o.lastHitBy = null;
      c.balance = Math.min(CONFIG.balance.max, c.balance + L.helperBalance); c.stamina = CONFIG.stamina.max; c.stats.saves++;
      c.push(-nx * 2.6, 0, -nz * 2.6);
      sim.emit('rescued', { id: c.id, target: o.id });
    }
    return true;
  }

  /** Good intentions, bad footing. If the one below did it on purpose, they climb up over the helper's back. */
  _overboard(c, o, nx, nz) {
    const treason = c.yanks > 0, sim = this.sim, L = CONFIG.mishap.ledge;
    const inside = Math.max(0, -this.over(c).d); // however far in they stand, it has to look as if they were dragged
    this.stopPull(c, 'over'); c.grounded = false; c.coyoteT = 0; c.noGroundT = 0.3; c.attack = null; c.reached = 0; c.ledgeCd = 0; c.ghost(0.45);
    if (treason) {
      const v = (inside + 1.5) / 0.32; c.push(nx * v - c.vel.x, 2.8 - c.vel.y, nz * v - c.vel.z); c.lastHitBy = o.id; c.lastHitT = CONFIG.combat.creditWindow;
      c.spin(nz * 7, 0, -nx * 7); c.startTumble(0.35, o.id);
      o.climb = L.climbTime * 0.3; o.hands = 2;
    } else {
      const v = (inside + 0.6) / 0.28; c.push(nx * v - c.vel.x, 2.5 - c.vel.y, nz * v - c.vel.z); // slowly enough to catch the edge next to them
      o.hands = 1; o.handT = L.handTime; o.grip = Math.min(o.grip, 1.2);
    }
    sim.emit('overboard', { id: c.id, target: o.id, treason });
    if (treason) sim.emit('betray', { id: o.id, other: c.id, how: 'yank' });
  }
}
