import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../config.js';
import { ARENA } from './arenaLayout.js';

/**
 * An inflatable ring around the roof for the first seconds of a match. Whoever
 * gets knocked into it comes straight back, so everybody meets gravity before
 * the street. It goes up with the fight, leaks for a moment as a sign, and gives out just before the first gravity warning.
 * A good jump still clears it: nobody is protected from their own ideas.
 */
export class BumperSystem {
  constructor(sim) { this.sim = sim; this.up = false; this.cols = []; this.applied = null; }

  /** One low wall per side, switched on and off with `up`. */
  build(fixed, groups) {
    const B = CONFIG.bumper, r = B.radius, X = ARENA.halfX - r, Z = ARENA.halfZ - r;
    for (const [x, z, hx, hz] of [[X, 0, r, ARENA.halfZ], [-X, 0, r, ARENA.halfZ], [0, Z, ARENA.halfX, r], [0, -Z, ARENA.halfX, r]]) {
      this.cols.push(this.sim.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, r, hz).setTranslation(x, r, z).setFriction(0.1).setRestitution(0.9).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max).setCollisionGroups(groups), fixed));
    }
    this.apply();
  }

  apply() { if (this.applied === this.up) return; this.applied = this.up; for (const c of this.cols) c.setEnabled(this.up); }
  inflate() { this.up = CONFIG.bumper.on; this.apply(); }
  pop() { if (!this.up) return; this.up = false; this.apply(); this.sim.emit('bumperPop'); }

  /** 0 = firm, up to 1 = about to give out. It bounces as before until then. Follows from the clock, so snapshots need not carry it. */
  get leak() {
    const g = this.sim.gravity, B = CONFIG.bumper; if (!this.up || !g.scheduling || g.lastKind !== null) return 0;
    return Math.max(0, Math.min(1, 1 - (g.nextAt - g.warningTime - B.early - g.clock) / B.notice));
  }

  /** The physics would stop them. This sends them back. */
  step(c) {
    if (!this.up || c.hanging || c.heldBy || c.boingT > 0) return;
    const B = CONFIG.bumper, o = this.sim.ledge.over(c), feet = c.pos.y - 0.8;
    if (o.d < -(B.radius * 2 + CONFIG.character.radius + 0.08) || o.d > 0.3 || feet > B.radius * 2 + 0.12) return;
    const v = c.vel.x * o.nx + c.vel.z * o.nz, onTop = feet > B.radius * 1.4;
    if (v < B.minSpeed && !onTop) return;
    const back = Math.max(0, v) * B.bounce + B.kick;
    c.push(-o.nx * (Math.max(v, 0) + back), Math.max(0, (onTop ? 4 : B.lift) - Math.max(0, c.vel.y)), -o.nz * (Math.max(v, 0) + back));
    c.boingT = 0.25; c.noGroundT = Math.max(c.noGroundT, 0.08); c.teeter = 0;
    this.sim.emit('boing', { id: c.id, side: o.nx > 0 ? 0 : o.nx < 0 ? 1 : o.nz > 0 ? 2 : 3, x: c.pos.x + o.nx * 0.5, z: c.pos.z + o.nz * 0.5, power: Math.max(v, 2) });
  }
}
