import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { BUILDINGS } from '../career/buildings.js';
import { ROOF } from '../render/liveRoof.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** Final knockout: real seconds of slow motion, how slow, and seconds to pick up speed again. */
export const SLOW_TIME = 0.5, SLOW_SPEED = 0.2, SLOW_OUT = 0.2;
/** Seconds the winner gets before the results. */
export const PARTY_TIME = 3.4;
/** From this speed on a throw is worth a zoom: about half of the player's own, a quarter of everybody else's. */
const STRONG_THROW = { mine: 8, other: 9 };
/** Career: seconds the last fall takes, from any height, and how long to look at the result. */
const FALL_TIME = 2.1, FALL_REST = 1.1;
/** How far out over the far edge a toy has to be going to stay in sight from above the roof. */
const WALL_ROOM = 4;

/**
 * The big moments of a match: heavy hits, strong throws, the last two, the final
 * knockout and the winner. Presentation only. It reads the simulation, moves the
 * camera and may slow the picture down; the outcome is never touched.
 */
export class Cinema {
  constructor(game) { this.g = game; this.reset(null); }

  reset(match) {
    this.m = match; this.g.stage.rig.calm();
    /** The last toy to go, once nothing can bring them back. */
    this.victim = null;
    /** Is the last fall watched from outside, along the wall? null until somebody falls. */
    this.wall = null; this.walled = false;
    this.slowT = -1; this.slowed = false; this.endT = null; this.partyT = -1; this.dropT = this.landT = -1; this.outId = this.outTick = -1;
  }

  get over() { return this.landT > FALL_REST || (!this.falling && (this.partyT > PARTY_TIME || this.endT > 8)); }
  /** Career: out of lives, on the way to the street. */
  get falling() { return this.dropT >= 0; }

  /** Where the last one to go is right now, as long as the camera is with them. */
  get lastFall() { return this.victim && this.partyT < 0 ? where(this.m, this.victim.id) : this.falling ? this.at : null; }

  /** How much of a moment belongs to the player. Spectators get all of it. */
  _mine(...ids) { return ids.includes(this.m.me) || !this.m.human.alive; }

  hit(e) {
    if (e.kind !== 'heavy') return;
    this.g.stage.rig.punch((e.blocked ? 0.35 : 1) * (this._mine(e.id, e.by) ? 1 : 0.35), e.x, e.z);
  }

  threw(e) {
    const mine = this._mine(e.id, e.target);
    if (e.power >= (mine ? STRONG_THROW.mine : STRONG_THROW.other)) this.g.stage.rig.follow(this.m.views[e.target].pos, mine ? 1 : 0.4);
  }

  /** The last toy left the match for good. If the match ends on it, that was the final knockout. */
  out(id, tick) { this.outId = id; this.outTick = tick; }

  end(tick) {
    this.endT = 0;
    if (!this.victim && this.outTick === tick) this.victim = this.m.actors[this.outId];
    if (this.victim && !this.slowed) this._slow();
  }

  _slow() { this.slowT = 0; this.slowed = true; this.g.audio.play('slowmo'); }

  /** Below the reach of the longest arm there is no way back up. Unless up is about to change. */
  _doomed(c) {
    const L = CONFIG.mishap.ledge;
    return c.active && c.lives === 1 && c.fallEmitted && !c.hanging && c.pos.y < (c.reached || c.ledgeCd > 0 ? L.bottom : L.reachBottom) && this.m.sim.gravity.kind !== 'flip';
  }

  /** The career building has won. Nobody is left to root for, so the camera goes along, all the way down. */
  drop() { this.dropT = 0; this.landT = -1; this.slowT = -1; this.victim = null; this.off = null; this.at = null; }

  _drop(dt) {
    const m = this.m, { rig } = this.g.stage, p = m.plunges[m.me]?.pos; this.dropT += dt; rig.duel = false; rig.fall = null;
    if (p) {
      const A = ROOF.arena, first = !this.off;
      if (first) { // away from the wall it falls along; the street behind the building is narrower
        const c = [[p.x - A.halfX, 1, 0], [-A.halfX - p.x, -1, 0], [p.z - A.halfZ, 0, 1], [-A.halfZ - p.z, 0, -1]].sort((a, b) => b[0] - a[0])[0], far = c[2] < 0 ? 5 : 7.5;
        this.off = V(c[1] * far + c[2] * 1.6, 2.6, c[2] * far + c[1] * 1.6); this.from = p.y;
      }
      this.at = V(p.x, p.y, p.z);
      const up = Math.max(0, p.y - ROOF.ground), h = BUILDINGS.filter((b) => b.height < -ROOF.ground && b.height >= up); this.g.ui.fall(Math.round(up), h.reverse());
      this.view = { pos: this.at.clone().add(this.off), look: this.at.clone().add(V(0, -0.6, 0)), fov: 52, rate: 16 }; rig.setShot(this.view, first);
    } else if (this.at) {
      if (this.landT < 0) { this.landT = 0; this.g.ui.fall(0, BUILDINGS.filter((b) => b.height < -ROOF.ground).reverse()); rig.shake(0.8); this.g.audio.play('stomp'); }
      this.landT += dt; rig.setShot(this.view);
    } else if (this.dropT > 1) this.landT = FALL_REST + 1; // nothing to follow
    if (this.landT >= 0) return 1;
    const h = -ROOF.ground - 9, t = (Math.sqrt(121 + 52 * h) - 11) / 26; // what the fall would take: it starts nine metres down, at 11 m/s, see Plunge
    return Math.min(1, t / FALL_TIME);
  }

  /** Once per frame, before the match moves on. Returns how fast time passes in this frame. */
  frame(dt) {
    const m = this.m, { rig } = this.g.stage;
    if (this.falling) return this._drop(dt);
    if (m.sim.phase === 'fight') this._lookout(m, rig);
    if (this.slowT >= 0) this.slowT += dt;
    if (this.endT !== null) {
      this.endT += dt;
      if (this.slowT < 0 || this.slowT > SLOW_TIME) this._party(dt);
    }
    if (this.victim && this.partyT < 0) this._watch(where(m, this.victim.id));
    if (this.slowT < 0) return 1;
    return SLOW_SPEED + (1 - SLOW_SPEED) * Math.min(1, Math.max(0, (this.slowT - SLOW_TIME) / SLOW_OUT));
  }

  _lookout(m, rig) {
    const left = m.actors.filter((c) => c.alive);
    rig.duel = left.length === 2 && m.actors.length > 2; // two from the start: that is just a small match
    if (this.victim && this.victim.pos.y > -1) { this.victim = this.wall = null; this.walled = false; } // the server knew better, or a miracle
    if (this.victim || left.length < 2) return;
    const lost = left.filter((c) => this._doomed(c)), boss = m.sim.boss && lost.find((c) => c.id === m.sim.boss.slot); // with the boss gone it is over, whoever else is still up there
    if (lost.length < left.length - 1 && !boss) return;
    this.victim = boss || lost.reduce((a, b) => (b.pos.y > a.pos.y ? b : a));
    if (!m.online) this._slow(); // online the clock belongs to everybody: there it waits for the server's word
  }

  /**
   * Over the edge and down after them. Same heading as always, so nobody loses their bearings. Only a slow
   * fall over the far edge would disappear behind the roof that way: that one is seen from outside, along the wall.
   */
  _watch(p) {
    const A = ROOF.arena, back = p.z < -A.halfZ;
    if (this.wall === null) this.wall = back && (!!this.m.building || p.z + Math.min(0, this.victim.vel?.z ?? 0) > -A.halfZ - WALL_ROOM);
    if (this.wall) { const s = p.x > 0 ? -1 : 1, first = !this.walled; this.walled = true; this.g.stage.rig.setShot({ pos: V(p.x + s * 2.2, p.y + 2.6, Math.min(p.z, -A.halfZ - 0.6) - 5), look: V(p.x, p.y - 0.4, p.z), fov: 48, rate: 16 }, first); return; }
    this.g.stage.rig.setShot({ pos: V(p.x * 0.94, Math.max(p.y + 6.2, 4.4), p.z + (back ? 3.2 : 4.4)), look: V(p.x, p.y + 0.2, p.z), fov: 42, rate: 13 });
  }

  /** The winner turns to the audience and does their thing. */
  _party(dt) {
    const w = this.m.actors[this.m.sim.winner.id], v = this.m.views[w.id], p = w.pos, { rig } = this.g.stage;
    if (this.partyT < 0) {
      if (!w.active || !w.grounded || p.y < 0) { rig.setShot(null); return; } // still in the air, or on the way back from below
      this.partyT = 0;
    }
    this.partyT += dt;
    const s = this.partyT / PARTY_TIME, side = p.x > 0 ? -1 : 1;
    v.emote = 'victory'; v.turnTo = side * 0.16; v.lookAt = { x: 0, y: 0.1 };
    rig.setShot({ pos: V(p.x + side * (1.5 - s * 1.1), 1.7 + s * 0.5, p.z + 6.2 - s * 0.9), look: V(p.x, 1.25, p.z), fov: 40, rate: 7 }, !!this.victim && this.partyT === dt); // from the street straight to the stage: a cut
  }
}

/** Where a player is on screen, dead or alive: after the knockout only the picture keeps falling. */
const where = (m, id) => m.plunges[id]?.pos ?? m.views[id].pos;
