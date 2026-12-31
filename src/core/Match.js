import * as THREE from 'three';
import { CONFIG, ROSTER } from '../config.js';
import { MatchHost } from '../sim/MatchHost.js';
import { FX } from '../render/Effects.js';
import { STATE } from '../sim/Character.js';
import { Predictor } from '../net/Predictor.js';
import { BREAK } from '../render/city/cityPlan.js';
import { isHidden } from '../render/Contour.js';
import { ROOF } from '../render/liveRoof.js';
import { castOf } from '../career/buildings.js';

const card = (id) => ROSTER.find((r) => r.id === id);

/**
 * What is left of a player after a knockout. The simulation is done with them
 * nine metres down; for the eye they keep falling until they reach the street.
 */
const UP = new THREE.Vector3(0, 1, 0);
const ACTS = ['swim', 'bird', 'wave', 'pray', 'run', 'starfish'];
/** Lying in the air: face up to the audience, or face down like a proper swimmer. */
const FACE_UP = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + 0.25, 0, 0)), FACE_DOWN = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, -1, 0)));

class Plunge {
  /** @param roofs other roofs on the way down, see CareerBlock */
  constructor(c, view, roofs = []) {
    this.roofs = roofs;
    const v = view.lastVel, a = Math.random() * 6.28;
    this.ghost = Object.create(c);
    this.pos = { x: c.pos.x, y: c.pos.y, z: c.pos.z }; this.vel = { x: v.x * 0.55, y: Math.min(v.y, -11), z: v.z * 0.55 };
    this.q = new THREE.Quaternion(c.rot.x, c.rot.y, c.rot.z, c.rot.w); this.spin = new THREE.Quaternion(); this.axis = new THREE.Vector3(Math.cos(a), 0.35, Math.sin(a)).normalize();
    for (const [k, value] of Object.entries({ pos: this.pos, prevPos: this.pos, rot: this.q, prevRot: this.q, vel: this.vel, active: true, state: STATE.FALLING, attack: null })) Object.defineProperty(this.ghost, k, { value });
    this.t = 0; this.act = ACTS[Math.floor(Math.random() * ACTS.length)]; this.roll = (Math.random() - 0.5) * 1.4;
  }
  /** The street, or whatever is left of our own building on the way there. */
  get floor() {
    const { x, z } = this.pos, A = ROOF.arena; if (Math.abs(x) < A.halfX - 0.1 && Math.abs(z) < A.halfZ - 0.1) return BREAK;
    return this.roofs.find((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 && this.pos.y > r.y - 2)?.y ?? ROOF.ground;
  }
  /** False once it has arrived. */
  step(dt) {
    this.t += dt; this.vel.y -= 26 * dt;
    const drag = Math.exp(-1.3 * dt); this.vel.x *= drag; this.vel.z *= drag; // straight down the street, not into the neighbours
    for (const k of ['x', 'y', 'z']) this.pos[k] += this.vel[k] * dt;
    if (this.act === 'starfish') this.q.premultiply(this.spin.setFromAxisAngle(this.axis, dt * 5.2));
    else { // turns to the camera for the big exit
      this.spin.setFromAxisAngle(UP, this.roll + Math.sin(this.t * 2.6) * 0.35).multiply(this.act === 'swim' ? FACE_DOWN : FACE_UP);
      this.q.slerp(this.spin, 1 - Math.exp(-dt * 6));
    }
    return this.pos.y > this.floor + 1;
  }
}

/**
 * What offline and online matches share: turning simulation state into views.
 * `actors` and `props` are what gets drawn, `sim` is what is true.
 */
class MatchBase {
  constructor(game, sim, me) {
    this.g = game; this.sim = sim; this.me = me; this.time = 0; this.events = []; this.steps = 0; this.trail = 0; this.crumbled = false; this.frames = { n: 0, t: 0, slow: 0, long: 0, lost: 0, away: 0, lite: 0, scale: 1 };
    /** Moments of this match, for the recap: {t, kind, id, other, how, chain}. */
    this.story = []; this.plunges = [null, null, null, null];
    this.actors = sim.characters; this.props = sim.props;
    /** Display name and colour per slot. */
    this.players = sim.characters.map((c) => ({ name: card(c.rosterId).name, color: card(c.rosterId).color, char: c.rosterId, human: c.id === me }));
    this.views = sim.characters.map((c) => { const v = game.views.get(c.rosterId); v.reset(); v.lookAt = null; return v; });
  }

  get human() { return this.sim.characters[this.me]; }
  /** Seconds fought so far. */
  get clock() { return this.sim.cfg.match.duration - this.sim.timeLeft + this.sim.suddenT; }

  /** Called on a knockout. */
  plunge(id) { this.plunges[id] = new Plunge(this.actors[id], this.views[id], this.g.stage.city.career?.roofs); }

  _plunge(i, v, dt) {
    const p = this.plunges[i], { fx } = this.g.stage;
    if (!p.step(dt)) { // hits the street, far below
      const { x, z } = p.pos, y = p.floor; this.plunges[i] = null; v.root.visible = false;
      for (let k = 0; k < 9; k++) { const w = (k / 9) * 6.28; fx.sprite(FX.PUFF, x + Math.cos(w) * 1.6, y + 1.4, z + Math.sin(w) * 1.6, { size: 3.4, life: 0.75, vx: Math.cos(w) * 6, vz: Math.sin(w) * 6, vy: 1.5, drag: 2.5 }); }
      fx.sprite(FX.BURST2, x, y + 2, z, { size: 6, life: 0.4, pop: 1 }); this.g.audio.play('land', { x: Math.max(-9, Math.min(9, x)), power: 5 });
      return;
    }
    v.root.visible = true; v.act = p.act; v.update(p.ghost, 1, dt, this.time, null);
    if (Math.random() < dt * 40) fx.streak(p.pos.x, p.pos.y + 1.5, p.pos.z, 0, 22, 0, Math.random() < 0.5 ? '#FFF5E5' : '#100B16');
  }

  render(dt, a) {
    const C = this.actors, { stage } = this.g;
    ROOF.follow(this.sim.roof);
    ROOF.bumper = this.sim.bumper.up || (this.sim.phase === 'countdown' && this.sim.countdown < 1.6 && this.sim.cfg.bumper.on); // blown up while everybody counts
    const leak = this.sim.phase === 'fight' ? this.sim.bumper.leak : 0; if (leak > 0 && !ROOF.leak && !this.leaked) { this.leaked = true; this.g.director.handle({ type: 'bumperLeak' }); }
    ROOF.leak = leak;
    this.trail += dt;
    const puff = this.trail > 0.035; if (puff) this.trail = 0;
    if (puff && leak > 0) { const s = Math.random() < 0.5 ? 1 : -1, w = Math.random() * 2 - 1, x = Math.random() < 0.6; stage.fx.sprite(FX.PUFF, x ? w * 9 : s * 9, 0.7, x ? s * 6 : w * 6, { size: 0.7, life: 0.4, vx: x ? 0 : s * 4, vy: 1.6, vz: x ? s * 4 : 0, drag: 3 }); } // air, on its way out
    const warn = this.sim.gravity.phase === 'warn' && this.sim.gravity.t > this.sim.gravity.warningTime - 0.8;
    C.forEach((c, i) => {
      const v = this.views[i];
      v.root.visible = c.active;
      const G = this.sim.gravity; v.gravity = G.hole.w > 0 ? { x: G.vector.x + c.felt.x * 11, y: G.vector.y * (1 - Math.min(0.7, G.pullAt(c.pos))), z: G.vector.z + c.felt.z * 11 } : G.vector; // loose limbs point at whatever pulls
      if (c.active) { this.plunges[i] = null; v.act = null; } else { if (this.plunges[i]) this._plunge(i, v, dt); return; }
      c.warned = warn;
      v.update(c, a, dt, this.time, C);
      if (c.state === STATE.STAGGERED || c.state === STATE.RECOVERING || (c.balance < 12 && c.grounded)) for (let k = 0; k < 3; k++) { // little stars, traditional
        const w = this.time * 7 + k * 2.09 + i; stage.fx.sprite(FX.STAR, v.pos.x + Math.cos(w) * 0.52, v.pos.y + 1.02 + Math.sin(w * 2) * 0.05, v.pos.z + Math.sin(w) * 0.52, { size: 0.21, life: Math.max(0.03, dt * 1.6), rot: w * 1.3 });
      }
      if (puff && (c.state === STATE.HANGING || c.state === STATE.TEETERING) && Math.random() < 0.55) stage.fx.sprite(FX.DROP, v.pos.x + (Math.random() - 0.5) * 0.7, v.pos.y + 0.75, v.pos.z + (Math.random() - 0.5) * 0.7, { size: 0.15, life: 0.5, vx: (Math.random() - 0.5) * 3, vy: 2.5, vz: (Math.random() - 0.5) * 3, g: 0.6, color: '#8fe9ff', rot: 0 });
      if (puff) {
        const sp = Math.hypot(c.vel.x, c.vel.y, c.vel.z);
        if (sp > 6 && (c.state === STATE.THROWN || c.state === STATE.FALLING || c.state === STATE.DASHING)) stage.fx.streak(c.pos.x, c.pos.y, c.pos.z, c.vel.x, c.vel.y, c.vel.z, Math.random() < 0.5 ? '#100B16' : '#FFF5E5');
        else if (c.sprinting && Math.random() < 0.5) stage.fx.dust(c.pos.x, 0, c.pos.z, 1, 0.6);
      }
    });
    stage.fx.quiet = this.sim.gravity.phase === 'warn' || this.sim.roof.phase === 'warn' ? 0.7 : 1;
    const h = C[this.me], p = this.plunges[this.me], mine = this.views[this.me];
    mine.m.contour.update(h.active && this.sim.phase !== 'over' && isHidden(stage.camera.position, mine.pos, C.filter((c, i) => i !== this.me && c.active).map((c) => this.views[c.id].pos), this.props.filter((x) => x.lostT <= 0).map((x) => x.pos), ROOF), dt);
    stage.rig.fall = p ? p.pos : h.active && h.fallEmitted && this.sim.phase !== 'over' ? this.views[this.me].pos : null;
    stage.arena.updateProps(this.props, a); stage.arena.clearBack(this.g.cinema.lastFall ?? stage.rig.fall);
    stage.fx.updateMarkers(C, this.views, this.sim.phase === 'over' ? -1 : this.me, this.time, this.sim.phase === 'over' ? -1 : this.sim.boss?.slot);
  }
}

/** Offline: one human against three bots, everything computed here. */
export class Match extends MatchBase {
  /** @param building a career building; its roof has to be on stage already */
  constructor(game, humanId, building = null) {
    const bots = building ? castOf(building, humanId, ROSTER).map((id, i) => ({ ...card(id), level: building.bots[i] })) : ROSTER.filter((r) => r.id !== humanId);
    const host = new MatchHost([{ rosterId: humanId }, ...bots.map((r) => ({ rosterId: r.id, ai: r.ai, level: r.level }))], undefined, { arena: building?.arena, rules: building?.rules });
    super(game, host.sim, 0);
    this.building = building; this.online = false; this.host = host; this.acc = 0; this.external = [null, null, null, null];
  }

  /** @param dt seconds of match time: already slowed down when the picture is */
  update(dt) {
    const step = CONFIG.physics.dt;
    this.time += dt;
    this.acc = Math.min(this.acc + dt, step * CONFIG.physics.maxCatchUpSteps);
    this.steps = 0;
    while (this.acc >= step) {
      this.acc -= step; this.steps++;
      const h = this.human;
      this.external[this.me] = h.active ? this.g.input.sample(h.pos) : null;
      this.host.step(this.external);
    }
    for (const e of this.sim.drainEvents(this.events)) this.g.director.handle(e);
    this.render(dt, this.acc / step);
  }

  dispose() { this.host.dispose(); }
}

/** Online: the server decides, the predictor keeps this screen ahead of the delay. */
export class NetMatch extends MatchBase {
  constructor(game, start, net) {
    const p = new Predictor({ seed: start.seed, cast: start.cast, you: start.you, rtt: net.rtt, send: (b) => net.sendBinary(b) });
    super(game, p.sim, start.you);
    this.online = true; this.p = p; this.net = net; this.seed = start.seed; this.ended = false; this.joined = false;
    this.actors = p.actors; this.props = p.props;
    this.players.forEach((x, i) => { x.human = start.names[i] !== null; x.name = start.names[i] ?? x.name; x.bot = start.bots[i]; });
  }

  /** True once the server has named a winner, even if this tab was not looking. */
  get decided() { return this.ended || this.p.news.some((e) => e.type === 'matchEnd'); }

  /** Numbers that help to judge how it ran here. No names, nothing about the computer. */
  report(scale) {
    const s = this.p.stats, f = this.frames;
    return { t: 'report', rtt: Math.round(this.net.rtt), error: Math.round(1000 * s.off / (s.corrections || 1)) / 1000, fps: Math.round(f.n / (f.t || 1)), slow: Math.round(1000 * f.slow / (f.n || 1)) / 10, scale: Math.round(scale * 100) / 100, lite: f.lite, away: f.away, hits: s.hits, falseHits: s.falseHits, lateHits: s.lateHits };
  }

  receive(buf) { if (!this.ended) this.p.receive(buf, performance.now()); }

  update(dt) {
    const p = this.p;
    this.time += dt;
    if (this.ended) p.coast(dt);
    else p.advance(performance.now(), (pos) => this.g.input.sample(pos));
    this.steps = p.steps;
    if (!this.joined && p.newest) { // somebody returning in the middle of an event still gets its banner
      this.joined = true;
      const g = this.sim.gravity, e = { kind: g.kind, dir: g.dir, point: g.point, tick: this.sim.tick };
      if (g.phase === 'warn' || g.phase === 'active') this.g.director.handle({ ...e, type: 'gravityWarn', time: g.t });
      if (g.phase === 'active' && g.kind !== 'pulse') this.g.ui.gravityActive(g.kind);
    }
    for (const e of p.drain(this.events)) { if (e.type === 'matchEnd') this.ended = true; this.g.director.handle(e); }
    this.render(dt, p.alpha);
  }

  dispose() { this.p.dispose(); }
}
