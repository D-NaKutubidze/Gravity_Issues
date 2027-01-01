import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../config.js';
import { ARENA, PROP_SPECS } from './arenaLayout.js';
import { Character, groups, GROUP_CHAR, GROUP_PROP, GROUP_WORLD } from './Character.js';
import { BumperSystem } from './BumperSystem.js';
import { CombatSystem } from './CombatSystem.js';
import { GravityDirector } from './GravityDirector.js';
import { LedgeSystem } from './LedgeSystem.js';
import { MishapSystem } from './MishapSystem.js';
import { Moments } from './Moments.js';
import { RoofSystem } from './RoofSystem.js';
import { NULL_COMMAND, sanitizeCommand } from './command.js';
import { createRng } from './rng.js';
import { yawOf } from './math.js';

let ready = null;
/** Load the physics WASM once per page/process. */
export const initPhysics = () => (ready ??= RAPIER.init());

/**
 * Authoritative match simulation: physics, combat, gravity, lives and scoring.
 * No DOM, no rendering, no audio and no idea who is human. Output is state plus
 * a queue of events that the presentation layer drains once per frame.
 */
export class Simulation {
  /**
   * @param {{seed?: number, roster: string[], arena?: object, rules?: object}} opts one roster id per slot. `arena` is a layout like
   *   ARENA; `rules` replaces single values of the CONFIG sections match, gravity, bumper and crumble, and may name a
   *   `boss`: {slot, lives, haste, breaks: the roof instead of tilting it}. Slot 0 is the one who has to beat it. Online matches use neither.
   */
  constructor({ seed = (Math.random() * 2 ** 32) >>> 0, roster, arena = ARENA, rules = null }) {
    this.seed = seed;
    this.arena = arena;
    // Whatever a rule does not mention is still read live from CONFIG.
    const with_ = (k) => (rules?.[k] ? Object.assign(Object.create(CONFIG[k]), rules[k]) : CONFIG[k]);
    this.cfg = { match: with_('match'), gravity: with_('gravity'), bumper: with_('bumper'), crumble: with_('crumble') };
    this.rng = createRng(seed);
    this.tick = 0;
    this.events = [];
    this.world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
    this.world.timestep = CONFIG.physics.dt;
    /** collider handle -> Character | prop */
    this.colliderMap = new Map();
    this.roof = new RoofSystem(this);
    this.bumper = new BumperSystem(this);
    this._buildArena();
    this.ledge = new LedgeSystem(this);
    this.combat = new CombatSystem(this);
    this.mishaps = new MishapSystem(this);
    this.gravity = new GravityDirector(this);
    this.characters = roster.map((r, i) => {
      const c = new Character(this, i, r);
      const s = arena.starts[i % arena.starts.length];
      c.spawn(s.x, 0.82, s.z, yawOf(-s.x, -s.z));
      this.colliderMap.set(c.collider.handle, c);
      return c;
    });

    this.boss = rules?.boss ?? null;
    if (this.boss) { const b = this.characters[this.boss.slot]; b.lives = b.startLives = this.boss.lives; b.haste = this.boss.haste; }

    this.phase = 'countdown'; // countdown | fight | over
    this.countdown = this.cfg.match.introTime + this.cfg.match.countdown;
    this.timeLeft = this.cfg.match.duration;
    this.suddenDeath = false;
    this.suddenT = 0;
    this.winner = null;
    this.outOrder = 0;
    this.moments = new Moments(this);
    this.world.step();
  }

  emit(type, data = {}) { data.type = type; data.tick = this.tick; this.events.push(data); this.moments?.on(data); }

  /** Hand over and clear queued events. */
  drainEvents(out) {
    out.length = 0;
    for (const e of this.events) out.push(e);
    this.events.length = 0;
    return out;
  }

  _buildArena() {
    const w = this.world, A = this.arena;
    const fixed = w.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const g = groups(GROUP_WORLD, GROUP_CHAR | GROUP_PROP);
    const box = (x, y, z, hx, hy, hz) => w.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(0.6).setCollisionGroups(g), fixed);
    const { roof } = this;
    roof.floor = box(0, -20, 0, A.halfX, 20, A.halfZ);
    roof.solids = A.solids.map((def) => ({ def, col: box(def.x, def.y, def.z, def.hx, def.hy, def.hz) }));
    roof.barriers = A.barriers.map((def) => ({ def, col: box(def.x, def.hy, def.z, def.hx, def.hy, def.hz) }));
    roof.apply();
    this.bumper.build(fixed, g);

    this.props = A.props.map((p, i) => {
      const s = PROP_SPECS[p.type];
      const half = s.half;
      const body = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(p.x, half + 0.02, p.z).setLinearDamping(0.25).setAngularDamping(0.8).setCcdEnabled(true));
      const d = p.type === 'cone' ? RAPIER.ColliderDesc.cone(half, s.radius)
        : p.type === 'barrel' ? RAPIER.ColliderDesc.cylinder(half, s.radius)
          : RAPIER.ColliderDesc.cuboid(half, half, half);
      const col = w.createCollider(d.setMass(s.mass).setFriction(0.3).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(0.3).setCollisionGroups(groups(GROUP_PROP, GROUP_WORLD | GROUP_CHAR | GROUP_PROP)), body);
      const prop = {
        isProp: true, id: i, type: p.type, body, home: p, half, lostT: 0,
        pos: { x: p.x, y: half, z: p.z }, rot: { x: 0, y: 0, z: 0, w: 1 },
        prevPos: { x: p.x, y: half, z: p.z }, prevRot: { x: 0, y: 0, z: 0, w: 1 },
      };
      this.colliderMap.set(col.handle, prop);
      return prop;
    });
  }

  /**
   * Advance exactly one fixed tick.
   * @param {(null|object)[]} commands one command per character slot
   */
  step(commands) {
    const dt = CONFIG.physics.dt;
    this.tick++;
    for (const c of this.characters) { Object.assign(c.prevPos, c.pos); Object.assign(c.prevRot, c.rot); }
    for (const p of this.props) { Object.assign(p.prevPos, p.pos); Object.assign(p.prevRot, p.rot); }

    this._stepMatch(dt);
    if (this.phase === 'fight') { this.gravity.step(dt); this.roof.step(dt); this.bumper.watch(); }
    const v = this.gravity.vector, wg = this.world.gravity;
    wg.x = v.x; wg.y = v.y; wg.z = v.z;

    const live = this.phase === 'fight';
    for (const c of this.characters) {
      if (!c.active) continue;
      sanitizeCommand(c.cmd, live ? commands[c.id] ?? NULL_COMMAND : NULL_COMMAND);
      c.step(dt);
    }
    this.combat.bodyContacts();
    this.world.step();
    for (const c of this.characters) if (c.active) c.readBody();
    this.moments.step();
    this._stepProps(dt);
    if (this.phase !== 'countdown') this._checkFalls();
  }

  readProp(p) {
    const t = p.body.translation(), r = p.body.rotation();
    p.pos.x = t.x; p.pos.y = t.y; p.pos.z = t.z;
    p.rot.x = r.x; p.rot.y = r.y; p.rot.z = r.z; p.rot.w = r.w;
    return t;
  }

  _stepProps(dt) {
    for (const p of this.props) {
      const t = this.readProp(p);
      if (this.gravity.weight > 0 && p.body.isSleeping()) p.body.wakeUp();
      if (this.gravity.rising) { const v = p.body.linvel(), m = CONFIG.gravity.flip.rise * 1.15; if (v.y > m) p.body.setLinvel({ x: v.x, y: m, z: v.z }, true); }
      if (this.gravity.hole.w > 0 && p.body.isEnabled() && this.gravity.tug(p.body, p.body.mass(), CONFIG.gravity.hole.props, dt) < 0.7) { // gulp
        this.emit('swallow', { x: t.x, z: t.z, what: p.type });
        p.body.setTranslation({ x: t.x, y: this.arena.killY - 11, z: t.z }, true); p.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.readProp(p); Object.assign(p.prevPos, p.pos);
      }
      if (t.y < this.arena.killY) {
        p.lostT += dt;
        if (p.lostT > 6 && this.roof.has(p.home.x, p.home.z)) { // a fresh one drops back in
          p.lostT = 0;
          p.body.setTranslation({ x: p.home.x, y: 5, z: p.home.z }, true);
          p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
          p.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
          p.body.setEnabled(true);
          p.body.setGravityScale(1, true);
          p.pos.x = p.prevPos.x = p.home.x; p.pos.y = p.prevPos.y = 5; p.pos.z = p.prevPos.z = p.home.z;
        } else if (t.y < this.arena.killY - 12) p.body.setEnabled(false);
      }
    }
  }

  // --------------------------------------------------------------- match ---

  _stepMatch(dt) {
    if (this.phase === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const now = Math.ceil(this.countdown);
      if (now !== before && now >= 1 && now <= this.cfg.match.countdown) this.emit('count', { n: now });
      if (this.countdown <= 0) { this.phase = 'fight'; this.bumper.inflate(); this.emit('fight'); }
      return;
    }
    for (const c of this.characters) {
      if (c.alive && c.respawnT > 0) {
        c.respawnT -= dt;
        if (c.respawnT <= 0) this._respawn(c);
      }
    }
    if (this.phase !== 'fight') return;
    if (!this.suddenDeath) {
      const before = Math.ceil(this.timeLeft);
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      const now = Math.ceil(this.timeLeft);
      if (now !== before && now <= 10 && now > 0) this.emit('timeTick', { n: now });
      if (this.timeLeft <= 0) this._timeUp();
    } else this._stepSuddenDeath(dt);
  }

  _checkFalls() {
    const down = this.characters.filter((c) => c.active && c.pos.y < this.arena.killY);
    if (!down.length) return;
    if (this.phase === 'over') { for (const c of down) { c.respawnT = 0.6; c.disable(); } return; }
    for (const c of down) this._knockout(c);
    if (this.boss && !this.characters[this.boss.slot].alive && this.characters[0].alive) { this._finish(this.characters[0]); return; } // the rest go home
    const left = this.characters.filter((c) => c.alive);
    if (left.length === 1) this._finish(left[0]);
    else if (left.length === 0) {
      // Everyone left fell in the same tick: best record wins, slot order last.
      this._finish(down.sort((a, b) => b.stats.kos - a.stats.kos || b.stats.damage - a.stats.damage || a.id - b.id)[0]);
    }
  }

  _knockout(c) {
    const by = c.lastHitBy !== null && c.lastHitBy !== c.id ? this.characters[c.lastHitBy] : null;
    if (c.holding) this.combat.release(c, 'fall');
    if (c.heldBy) this.combat.release(c.heldBy, 'fall');
    c.lives--;
    c.stats.falls++;
    if (by) by.stats.kos++;
    c.disable();
    const out = c.lives <= 0;
    this.emit('ko', { id: c.id, by: by ? by.id : null, lives: c.lives, out, x: c.pos.x, z: c.pos.z, gravity: this.gravity.kind });
    if (out) { c.alive = false; c.state = 'out'; c.eliminatedAt = ++this.outOrder; }
    else { c.state = 'dead'; c.respawnT = this.cfg.match.respawnDelay; if (c.id === this.boss?.slot && (this.boss.breaks ? this.roof : this.gravity).hurry()) this.emit('grudge', { id: c.id }); }
  }

  _respawn(c) {
    let best = null, bs = -Infinity;
    const { x0, x1, z0, z1 } = this.roof.safe;
    for (const s of this.arena.respawns) {
      if (s.x < x0 + 1 || s.x > x1 - 1 || s.z < z0 + 1 || s.z > z1 - 1) continue;
      let near = 6;
      for (const o of this.characters) if (o !== c && o.active) near = Math.min(near, Math.hypot(o.pos.x - s.x, o.pos.z - s.z));
      let score = near + this.rng.next() * 0.5;
      const g = this.gravity;
      if (g.kind === 'side') score -= (s.x * g.dir.x + s.z * g.dir.z) * 0.6;
      if (g.kind === 'hole') score += Math.min(6, Math.hypot(s.x - g.hole.x, s.z - g.hole.z)) * 0.6;
      if (g.kind === 'pulse' && g.phase === 'warn') score += Math.min(4, Math.hypot(s.x - g.point.x, s.z - g.point.z)) * 0.5;
      if (score > bs) { bs = score; best = s; }
    }
    c.spawn(best.x, 3.4, best.z, yawOf(-best.x, -best.z || 0.01));
    if (this.suddenDeath) c.balance = 0;
    c.protectT = this.cfg.match.spawnProtection;
    this.emit('respawn', { id: c.id, x: best.x, z: best.z });
  }

  /** Sort by survival, then the tie-break rules from the design. */
  ranking() {
    return [...this.characters].sort((a, b) => (
      (b === this.winner) - (a === this.winner)
      || b.lives - a.lives
      || (a.lives <= 0 && b.lives <= 0 ? b.eliminatedAt - a.eliminatedAt : 0)
      || b.stats.kos - a.stats.kos
      || b.balance - a.balance
      || b.stats.damage - a.stats.damage
      || a.id - b.id));
  }

  _timeUp() {
    let pool = this.characters.filter((c) => c.alive);
    const keep = (f) => { const m = Math.max(...pool.map(f)); pool = pool.filter((c) => f(c) === m); };
    keep((c) => c.lives - c.startLives); // whoever has lost the fewest
    if (pool.length > 1) keep((c) => c.stats.kos);
    if (pool.length > 1) keep((c) => Math.round(c.respawnT > 0 ? 0 : c.balance));
    if (pool.length === 1) { this._finish(pool[0]); return; }
    this._startSuddenDeath(pool);
  }

  _startSuddenDeath(pool) {
    this.suddenDeath = true;
    this.suddenT = 0;
    this.gravity.scheduling = false;
    let i = 0;
    for (const c of this.characters) {
      if (!c.alive) continue;
      if (c.holding) this.combat.release(c, 'gone');
      if (!pool.includes(c)) { c.alive = false; c.state = 'out'; c.eliminatedAt = ++this.outOrder; c.disable(); continue; }
      c.lives = 1;
      const s = this.arena.starts[i++];
      c.respawnT = 0;
      c.spawn(s.x, 1.6, s.z, yawOf(-s.x, -s.z));
      c.balance = 0;
      c.protectT = 1;
    }
    this.emit('suddenDeath', { ids: pool.map((c) => c.id) });
  }

  /** The roof itself starts to tilt until somebody loses. Guarantees an ending. */
  _stepSuddenDeath(dt) {
    this.suddenT += dt;
    const t = this.suddenT - this.cfg.match.suddenDeathTiltAfter;
    if (t < 0) return;
    if (!this.gravity.tilt) {
      const a = this.rng.range(0, Math.PI * 2);
      this.gravity.tilt = { x: Math.sin(a), z: Math.cos(a), w: 0 };
      this.emit('tilt', { x: Math.sin(a), z: Math.cos(a) });
    }
    this.gravity.tilt.w = Math.min(3, t * 0.12);
  }

  _finish(w) {
    this.phase = 'over';
    this.winner = w;
    this.gravity.scheduling = false;
    this.gravity.tilt = null;
    if (this.gravity.phase !== 'idle') { this.gravity.phase = 'idle'; this.gravity.kind = null; }
    this.gravity._updateVector();
    this.roof.calm();
    this.emit('matchEnd', { winner: w.id });
  }

  /** Free WASM memory. The instance is unusable afterwards. */
  dispose() {
    this.colliderMap.clear();
    this.world.free();
    this.world = null;
  }
}
