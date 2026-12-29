import { CONFIG } from '../config.js';
import { BTN } from './command.js';

/**
 * Everything that goes wrong without anybody throwing a punch: stumbling,
 * tripping and teetering on the edge. What happens at the edge itself is in LedgeSystem.
 *
 * These are rules, not animation. They run in the simulation, so the server
 * decides them and every bot and player is subject to the same bad luck.
 */
export class MishapSystem {
  constructor(sim) { this.sim = sim; }

  /** Returns true while the character is busy at the edge and nothing else applies to it. */
  step(c, pressed, dt) {
    if (c.tripCd > 0) c.tripCd = Math.max(0, c.tripCd - dt);
    if (c.hanging || c.rescue >= 0) return this.sim.ledge.step(c, pressed, dt);
    if (c.stumble > 0) c.stumble = Math.max(0, c.stumble - dt);
    if (c.grounded) c.flaps = 0;
    if (this.sim.ledge.step(c, pressed, dt)) return true;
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
    for (const b of this.sim.roof.barriers) {
      if (!b.on) continue;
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

  _teeter(c, dt) {
    const T = CONFIG.mishap.teeter;
    const can = c.grounded && c.stun <= 0 && c.tumble <= 0 && !c.holding && !c.heldBy && c.dashT <= 0;
    const o = can ? this.sim.ledge.over(c) : null;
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
    const o = this.sim.ledge.over(c);
    if (o.d < 0) return; // still above the roof
    c.flaps++;
    c.push(-o.nx * F.inward, Math.max(0, F.lift - Math.max(0, c.vel.y)), -o.nz * F.inward);
    this.sim.emit('flap', { id: c.id, n: c.flaps });
  }
}
