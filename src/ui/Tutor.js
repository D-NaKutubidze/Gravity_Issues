import { CONFIG } from '../config.js';
import { edgeDistance } from '../sim/arenaLayout.js';

/**
 * What can be taught, most urgent first. `learn`: how often it has to work out for
 * the player before the game stops bringing it up, for good. Trying is not enough.
 * MOUSE1 and MOUSE2, {1} and {2} in a text, become J and K for people who play without a mouse.
 * `way`: only works towards the roof. The screen adds an arrow, and {way} becomes the keys that lead there.
 */
export const HINTS = {
  struggle: { key: '', text: 'MASH <kbd>{1}</kbd> / <kbd>{2}</kbd> TO ESCAPE!', learn: 6, urgent: true },
  throw:    { key: 'E', text: 'throw! <b>WASD</b> aims', learn: 2, urgent: true },
  reach:    { key: 'E', text: 'grab the edge!', learn: 2, urgent: true },
  steer:    { key: '', text: '{way}STEER BACK!', learn: 2, urgent: true, way: true },
  save:     { key: '', text: '{way}+ <kbd>SHIFT</kbd> dash back!', learn: 2, urgent: true, way: true },
  flap:     { key: 'SPACE', text: 'flap!', learn: 3, urgent: true },
  fly:      { key: 'WASD', text: 'steer back over the roof', learn: 2, urgent: true },
  brace:    { key: 'Q', text: 'hold to brace', learn: 2, urgent: true },
  edge:     { key: 'E', text: 'pull up &nbsp;<kbd>{1}</kbd> pry loose &nbsp;<kbd>{2}</kbd> kick', learn: 2 },
  guard:    { key: 'E', text: 'grabs beat blocking', learn: 2 },
  block:    { key: 'Q', text: 'block. The later, the better', learn: 2 },
  heavy:    { key: 'MOUSE2', text: 'they wobble. Heavy punch!', learn: 2 },
  punch:    { key: 'MOUSE1', text: 'punch', learn: 3 },
  dash:     { key: 'SHIFT', text: 'dash', learn: 2 },
  move:     { key: 'WASD', text: 'move', learn: 1 },
};
const ORDER = Object.keys(HINTS);
const LONGEST = 4, SHORTEST = 1.3, PAUSE = 0.8, PER_MATCH = 2; // seconds, seconds, seconds, times
/** Seconds a person needs to read two words and press a key. A hint that would come later than that stays away. */
const REACTION = 0.24;

/**
 * Watches one player and decides which single hint, if any, helps right now.
 * No DOM and no opinion about looks, so it runs in the tests as it is.
 */
export class Tutor {
  /** @param {string} saved what an earlier session learned, from `serialize()` */
  constructor(saved = '') {
    this.count = Object.fromEntries(ORDER.map((k) => [k, 0]));
    for (const part of saved.split(',')) { const [k, n] = part.split(':'); if (k in this.count && +n > 0) this.count[k] = Math.min(99, +n | 0); }
    this.dirty = false;
    this.begin();
  }

  serialize() { return ORDER.filter((k) => this.count[k]).map((k) => `${k}:${this.count[k]}`).join(','); }
  knows(k) { return this.count[k] >= HINTS[k].learn; }

  begin() { this.t = 0; this.hits = 0; this.moved = 0; this.current = null; this.age = 0; this.wait = 0; this.given = {}; this.guarded = 0; this.flew = false; this.trying = {}; }

  _did(...list) { for (const k of list) if (!this.knows(k)) { this.count[k]++; this.dirty = true; } }

  /** Feed every match event through here. `dirty` is set when there is something new to save. */
  event(e, match) {
    const id = match.me;
    if (e.type === 'stomp' && e.by === id) this._did('edge');
    if (e.id !== id) return;
    switch (e.type) {
      case 'hit': if (!e.blocked && e.by !== null) this.hits++; break;
      case 'attack': if (e.phase === 'active' && e.kind !== 'grab') this._did('punch', ...(e.kind === 'heavy' ? ['heavy'] : [])); break;
      case 'grab': this._did('guard'); break;
      case 'rescue': this._did('edge'); break;
      case 'hang': if (e.arm) this._did('reach'); this._madeIt(); break;
      case 'land': if (this.flew) { this.flew = false; this._did('fly'); } this._madeIt(); break;
      case 'ko': this.trying = {}; break;
      case 'throw': this._did('throw'); break;
      case 'struggle': this._did('struggle'); break;
      case 'flap': this.trying.flap = this.t; break;
      case 'dash': this._did('dash'); if (edgeDistance(e.x, e.z, match.sim.roof) < 0) this.trying.save = this.t; break;
      case 'braced': this._did('brace'); break;
      case 'block': this._did('block', ...(['side', 'hole'].includes(match.sim.gravity.kind) ? ['brace'] : [])); break;
    }
  }

  /** Progress from before version 1.2 counted every attempt at the edge, so that one skill is learned again. */
  static forget(saved, k) { return saved.split(',').filter((p) => p.split(':')[0] !== k).join(','); }

  /** Back on something solid: whatever was tried in the air has worked. */
  _madeIt() { for (const k in this.trying) if (this.t - this.trying[k] < 2.5) this._did(k); this.trying = {}; }

  /** Is this the moment for hint k? Only if doing it now would really help. */
  _fits(k, match) {
    const me = match.human, sim = match.sim, g = sim.gravity;
    const near = (r, f) => sim.characters.some((o) => o !== me && o.active && Math.hypot(o.pos.x - me.pos.x, o.pos.z - me.pos.z) < r && f(o));
    const falling = !me.grounded && edgeDistance(me.pos.x, me.pos.z, sim.roof) < -0.1 && !me.helpless && me.vel.y < 2 && !g.rising && me.reachT <= 0, helps = (what) => (this.current === k ? [REACTION, REACTION / 2, 0] : [REACTION]).some((wait) => sim.ledge.helps(what, me, wait, REACTION)); // once shown, it stays for as long as there is a moment left to obey
    const arm = () => !me.grounded && !me.reached && me.ledgeCd <= 0 && !me.heldBy && me.pos.y < 1.6 && !g.rising && helps('reach');
    switch (k) {
      case 'struggle': return !!me.heldBy;
      case 'throw': return !!me.holding;
      case 'steer': return falling && !me.reached && me.ledgeCd <= 0 && !arm() && helps('steer'); // first things first: from too far out the arm alone is no use
      case 'save': return falling && me.dashCd <= 0 && me.stamina >= CONFIG.stamina.dashCost && helps('dash');
      case 'flap': return falling && !me.fallEmitted && me.flaps < CONFIG.mishap.flap.max && helps('flap');
      case 'brace': return me.grounded && !me.blocking && (g.kind === 'side' ? g.phase === 'active' : g.kind === 'hole' ? g.phase === 'active' && g.pullAt(me.pos) > 0.6 : g.kind === 'pulse' && g.phase === 'warn' && g.t < 1.1);
      case 'reach': return arm();
      case 'fly': return g.rising || (!me.grounded && me.pos.y > 4);
      case 'edge': return me.free && !!sim.combat.belowMe(me);
      case 'guard': return me.free && this.guarded > 0.35;
      case 'block': return me.free && this.hits >= 3 && near(3.5, () => true);
      case 'heavy': return me.free && this.count.punch >= 3 && near(2.6, (o) => o.balance < 45 && o.pos.y > 0);
      case 'punch': return me.free && this.t > 1.5 && near(2.4, (o) => o.pos.y > 0);
      case 'dash': return me.free && me.dashCd <= 0 && me.stamina >= CONFIG.stamina.dashCost && this.t > 14 && this.moved > 1 && !near(2.5, () => true);
      case 'move': return this.t > 2.5 && this.moved < 0.3;
      default: return false;
    }
  }

  /**
   * The hint to show this frame, or null.
   * @param {boolean} brief emergencies only, because something else already explains the basics
   */
  step(dt, match, brief = false) {
    const me = match.human, sim = match.sim;
    if (sim.phase !== 'fight' || !me.active || me.hanging) { this.current = null; return null; } // hanging has a prompt of its own
    this.t += dt; this.age += dt; this.wait -= dt; if (sim.gravity.rising) this.flew = true;
    if (Math.hypot(me.cmd.mx, me.cmd.mz) > 0.3) { this.moved += dt; if (this.moved > 0.3) this._did('move'); }
    this.guarded = sim.characters.some((o) => o !== me && o.active && o.blocking && Math.hypot(o.pos.x - me.pos.x, o.pos.z - me.pos.z) < 2.2) ? this.guarded + dt : 0;

    const c = this.current;
    if (c === 'steer') { const o = sim.ledge.over(me); if (me.cmd.mx * o.nx + me.cmd.mz * o.nz < -0.3) this.trying.steer = this.t; }
    if (c) {
      const fits = this._fits(c, match), done = this.knows(c) || this.age > LONGEST || (!fits && (HINTS[c].urgent || this.age > SHORTEST));
      const urgent = !HINTS[c].urgent && ORDER.find((k) => HINTS[k].urgent && this._wanted(k, match));
      if (!done && !urgent) return c;
      this.current = null; this.wait = urgent ? 0 : PAUSE;
    }
    // While gravity announces itself, only emergencies may speak.
    const quiet = brief || sim.gravity.phase === 'warn' || this.wait > 0;
    const k = ORDER.find((q) => (HINTS[q].urgent || !quiet) && this._wanted(q, match));
    if (k) { this.current = k; this.age = 0; this.given[k] = (this.given[k] ?? 0) + 1; }
    return this.current;
  }

  _wanted(k, match) { return !this.knows(k) && (this.given[k] ?? 0) < PER_MATCH && this._fits(k, match); }
}
