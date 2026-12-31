import { CONFIG } from '../config.js';
import { edgeDistance, nearestEdge } from './arenaLayout.js';
import { BTN, makeCommand } from './command.js';
import { clamp, wrapAngle, yawOf } from './math.js';
import { createRng } from './rng.js';

/** Personalities. Weights only: every bot obeys the same rules as a human. */
export const PROFILES = {
  aggressive:  { heavy: 0.5,  grab: 0.1,  block: 0.38, dodge: 0.3,  space: 0.1,  edgePush: 0.85, patience: 0.28, vulture: 0.6, dash: 0.4, help: 0.1, treason: 0.7 },
  opportunist: { heavy: 0.26, grab: 0.22, block: 0.26, dodge: 0.28, space: 0.28, edgePush: 0.6,  patience: 0.32, vulture: 0.8, dash: 0.3, help: 0.65, treason: 0.3 },
  defensive:   { heavy: 0.36, grab: 0.1,  block: 0.55, dodge: 0.5,  space: 0.5,  edgePush: 0.5,  patience: 0.4,  vulture: 0.4, dash: 0.5, help: 0.35, treason: 0.55 },
  chaotic:     { heavy: 0.42, grab: 0.16, block: 0.36, dodge: 0.45, space: 0.25, edgePush: 0.45, patience: 0.35, vulture: 0.6, dash: 0.6, help: 0.55, treason: 0.2 },
};

const MEMORY = 2.5, SPAM = 3.6; // seconds; quick punches in that time that count as a habit

/**
 * Reads the simulation like a player reads the screen and answers with a command.
 * Decisions happen a few times per second (reaction time); steering is per tick.
 */
export class AIController {
  constructor(sim, id, profile, seed = 1, difficulty = null) {
    this.sim = sim;
    /** Fixed level for this match. Null follows the player's own setting. */
    this.difficulty = difficulty;
    this.id = id;
    this.profile = PROFILES[profile] ?? PROFILES.chaotic;
    this.profileName = profile;
    this.rng = createRng(seed ^ (id * 7919 + 13));
    this.cmd = makeCommand();
    this.mode = 'approach';
    this.targetId = null;
    this.thinkT = this.rng.range(0, 0.3);
    this.pressT = 0;
    this.press = 0;
    this.holdBtn = 0; this.holdT = 0;
    this.attackDelay = 0.6;
    this.strafe = this.rng.chance(0.5) ? 1 : -1;
    this.modeT = 0;
    this.aim = null;
    this.reacted = null;
    this.goal = { x: 0, z: 0 };
    /** What to do about whoever hangs there: help | pry | kick. Decided once per fall. */
    this.plan = null; this.grateful = null;
    /** How often everybody has punched lately, fading. Somebody who does nothing else can be read like a book. */
    this.habit = [0, 0, 0, 0]; this.noted = [null, null, null, null]; this.poke = { id: -1, at: 0, on: false };
  }

  get level() { return CONFIG.ai.levels[this.difficulty ?? CONFIG.ai.difficulty] ?? CONFIG.ai.levels.normal; }

  tap(btn, delay = 0) { this.press = btn; this.pressT = delay; }
  hold(btn, time) { this.holdBtn = btn; this.holdT = time; }

  command(dt) {
    const me = this.sim.characters[this.id];
    const cmd = this.cmd;
    cmd.mx = 0; cmd.mz = 0; cmd.aim = null; cmd.buttons = 0;
    if (!me.active) { this.press = 0; this.holdT = 0; return cmd; }

    this._watch(dt);
    this.thinkT -= dt; this.modeT -= dt; this.attackDelay -= dt;
    if (this.thinkT <= 0) {
      this.thinkT = this.level.think * this.rng.range(0.75, 1.35);
      this._think(me);
    }
    this._steer(me, cmd);

    if (this.press) {
      this.pressT -= dt;
      if (this.pressT <= 0) { cmd.buttons |= this.press; this.press = 0; }
    }
    if (this.holdT > 0) { this.holdT -= dt; cmd.buttons |= this.holdBtn; }
    if (this.aim !== null && (me.attack || me.blocking)) cmd.aim = this.aim;
    return cmd;
  }

  // ----------------------------------------------------------- decisions ---

  _watch(dt) {
    const fade = Math.exp(-dt / MEMORY);
    this.sim.characters.forEach((o, i) => {
      this.habit[i] *= fade;
      if (o.attack && o.attack !== this.noted[i] && o.attack.type === 'light') this.habit[i]++;
      this.noted[i] = o.attack;
    });
  }

  /** Does t only ever throw quick punches? Then stay out of their reach and use the longer arm. Noticing takes experience. */
  _reads(t) {
    if (this.habit[t.id] < SPAM || t.helpless) return false;
    if (this.poke.id !== t.id || this.sim.tick - this.poke.at > 150) this.poke = { id: t.id, at: this.sim.tick, on: this.rng.chance(this.level.react * 1.5) };
    return this.poke.on;
  }

  _chooseTarget(me) {
    let best = null, bs = -Infinity;
    for (const o of this.sim.characters) {
      if (o === me || !o.active || o.fallEmitted || o.protected) continue;
      const d = Math.hypot(o.pos.x - me.pos.x, o.pos.z - me.pos.z);
      let s = -d;
      s += (1 - o.balance / 100) * 2.2 * (0.5 + this.profile.vulture);
      if (o.helpless) s += 1.6 * this.profile.vulture;
      s += clamp(2.5 - nearestEdge(o.pos.x, o.pos.z, this.sim.roof, this.sim.arena).score, 0, 2.5) * this.profile.edgePush;
      s += (o.lives - me.lives) * 0.35;
      // Do not gang up: a target that is already busy is less interesting.
      for (const a of this.sim.aiTargets ?? []) if (a.id !== this.id && a.target === o.id) s -= 1.5;
      if (o.hanging) s += (d < 6 ? 2 : -1) + 1.6 * Math.max(this.profile.help, this.level.aggression * (0.4 + this.profile.vulture)); // too good to miss, one way or the other
      if (this.saved && this.saved.id === o.id && this.sim.tick - this.saved.at < 420) s += this.saved.even ? 1.5 : -3; // manners
      if (o.id === this.targetId) s += 1.0;
      s += this.rng.range(-0.8, 0.8);
      if (s > bs) { bs = s; best = o; }
    }
    return best;
  }

  _think(me) {
    const L = this.level, P = this.profile, rng = this.rng, sim = this.sim, g = sim.gravity;
    this.jitter = rng.range(-L.aimError, L.aimError);
    if (rng.chance(0.12)) this.strafe *= -1;

    if (me.heldBy) { this.mode = 'struggle'; if (rng.chance(L.mash * L.think)) this.tap(rng.pick([BTN.LIGHT, BTN.JUMP, BTN.HEAVY])); return; }
    if (me.hanging) { this._thinkHanging(me); return; }
    if (me.rescue >= 0) { this._thinkHelping(me); return; }
    if (me.holding) { this._thinkHolding(me); return; }
    if (me.helpless) { this.mode = 'recover'; return; }

    const R = sim.roof, edge = edgeDistance(me.pos.x, me.pos.z, R.safe);
    // Up in the air with the world upside down: get back over something solid.
    if (g.rising || (!me.grounded && me.pos.y > 2.8)) {
      this.mode = 'land'; const o = this._chooseTarget(me); this.targetId = null;
      if (o && this.attackDelay <= 0 && Math.hypot(o.pos.x - me.pos.x, o.pos.y - me.pos.y, o.pos.z - me.pos.z) < 1.8 && rng.chance(L.aggression)) { this.aim = yawOf(o.pos.x - me.pos.x, o.pos.z - me.pos.z); this.tap(rng.chance(0.5) ? BTN.HEAVY : BTN.LIGHT); this.attackDelay = 0.6; }
      return;
    }
    // Off the roof but still in the air: fight for it.
    if (!me.grounded && edge < 0.4) {
      this.mode = 'save';
      if (me.edge < -0.1 && me.pos.y < 0.7 && me.vel.y < 0 && !me.reached && rng.chance(0.25 + L.react * 0.6)) { this.tap(BTN.GRAB); return; }
      if (me.dashCd <= 0 && rng.chance(0.4 + L.react * 0.6)) this.tap(BTN.DASH);
      else if (edge < 0 && rng.chance(0.5 + L.react * 0.4)) this.tap(BTN.JUMP);
      return;
    }

    // Gravity events first.
    if (g.phase === 'warn' && g.kind === 'pulse') {
      const d = Math.hypot(me.pos.x - g.point.x, me.pos.z - g.point.z);
      if (g.t < 0.55 && rng.chance(L.react * 0.9) && this.holdBtn !== BTN.BLOCK) { this.hold(BTN.BLOCK, g.t + 0.15); this.mode = 'brace'; return; }
      if (g.t < 2 && d < 5) { this.mode = 'flee-pulse'; return; }
    }
    if (g.kind === 'hole' && g.phase !== 'recover') { // hungry thing: be somewhere else
      const d = Math.hypot(me.pos.x - g.hole.x, me.pos.z - g.hole.z);
      if (d < 5.5 && rng.chance(0.3 + L.react * 0.7)) {
        this._awayFrom(me, g.hole); this.mode = 'dodge'; this.modeT = 0.3;
        if (d < 2.6 && me.dashCd <= 0 && g.phase === 'active' && rng.chance(L.react)) this.tap(BTN.DASH);
        if (d > 3 && rng.chance(0.4)) this.mode = 'center'; else return;
      }
    }
    const drift = me.felt.x * me.pos.x / this.sim.arena.halfX + me.felt.z * me.pos.z / this.sim.arena.halfZ;
    if (edge < 0 && R.phase === 'warn' && me.grounded) { // this part is about to go
      this.mode = 'center'; this.modeT = 0.3;
      if (R.t < 1.2 && me.dashCd <= 0 && rng.chance(L.react)) this.tap(BTN.DASH);
      return;
    }
    const danger = 1.7 * L.edgeSense + Math.max(0, drift) * 1.8;
    if (edge < danger) {
      this.mode = 'center'; this.modeT = 0.35;
      if (edge < 0.7 && me.dashCd <= 0 && rng.chance(0.25 * L.react)) this.tap(BTN.DASH);
      // still allowed to swing at someone who is right here
    }

    const t = this._chooseTarget(me);
    this.targetId = t ? t.id : null;
    if (!t) { if (this.mode !== 'center') this.mode = 'wander'; return; }
    const dx = t.pos.x - me.pos.x, dz = t.pos.z - me.pos.z, d = Math.hypot(dx, dz);
    this.aim = wrapAngle(yawOf(dx, dz) + this.jitter);

    if (this._react(me)) return;
    if (t.hanging) { // walk up, say hello, and then
      this.mode = 'stomp'; const plan = this._planFor(me, t);
      const hx = t.pos.x - t.hangX * 0.48, hz = t.pos.z - t.hangZ * 0.48, near = Math.hypot(hx - me.pos.x, hz - me.pos.z);
      this.aim = yawOf(hx - me.pos.x, hz - me.pos.z);
      this.goal.x = hx - t.hangX * 0.95; this.goal.z = hz - t.hangZ * 0.95;
      if (near < 1.3 && this.attackDelay <= 0 && me.free && (plan === 'help' || rng.chance(L.aggression))) { this.tap(plan === 'help' ? BTN.GRAB : plan === 'kick' ? BTN.HEAVY : BTN.LIGHT); this.attackDelay = rng.range(0.25, 0.6); }
      return;
    }

    if (me.free && this.mode !== 'center' && this._reads(t)) {
      this.mode = 'poke'; this.modeT = 0;
      if (d < 2.2 && d > 1.2 && this.attackDelay <= 0 && me.stamina > 18) { this.tap(BTN.HEAVY); this.attackDelay = L.attackDelay * 0.5 + rng.range(0.7, 1.1); }
      return;
    }

    // Attack selection
    const reach = 1.55 + (me.sprinting ? 0.3 : 0);
    if (d < reach + 0.35 && Math.abs(t.pos.y - me.pos.y) < 1.1 && this.attackDelay <= 0 && me.free) {
      if (!rng.chance(L.aggression)) { this.attackDelay = L.attackDelay; return; }
      const te = nearestEdge(t.pos.x, t.pos.z, R, this.sim.arena);
      const push = (dx / d) * te.nx + (dz / d) * te.nz; // am I on the inside?
      const lethal = te.score < 3.2 && push > 0.45;
      let wHeavy = P.heavy + (lethal ? 0.6 : 0) + (t.helpless ? 0.45 : 0) + (1 - t.balance / 100) * 0.4 + (me.stamina < 15 ? -0.5 : 0);
      let wGrab = d < 1.4 ? P.grab + (t.blocking ? 0.9 : 0) + (te.score < 3.5 ? 0.12 : 0) - (t.grabImmuneT > 0 ? 2 : 0) : 0;
      let wLight = 0.75 + (t.attack?.phase === 'windup' ? 0.5 : 0) - (t.blocking ? 0.4 : 0);
      if (me.combo > 0) wLight += 0.7;
      const sum = Math.max(0, wHeavy) + Math.max(0, wGrab) + Math.max(0, wLight);
      let r = rng.next() * sum;
      if ((r -= Math.max(0, wHeavy)) < 0) { this.tap(BTN.HEAVY); this.attackDelay = L.attackDelay + rng.range(0.7, 1.2); }
      else if ((r -= Math.max(0, wGrab)) < 0) { this.tap(BTN.GRAB); this.attackDelay = L.attackDelay + rng.range(0.4, 0.8); }
      else { this.tap(BTN.LIGHT); this.attackDelay = me.combo >= 2 ? L.attackDelay + rng.range(0.3, 0.7) : rng.range(0.16, 0.3); }
      if (this.mode !== 'center') this.mode = 'attack';
      return;
    }
    if (this.modeT > 0) return;

    // Positioning
    if (rng.chance(P.space * 0.35) && d < 3.2) { this.mode = 'circle'; this.modeT = rng.range(0.4, 0.9); return; }
    if (P.patience > 0.3 && this._crowd(me) >= 2 && rng.chance(P.patience)) { this.mode = 'space'; this.modeT = rng.range(0.4, 0.8); return; }
    this.mode = 'approach';
    if (d > 2.6 && d < 5.5 && me.dashCd <= 0 && me.stamina > 45 && edge > 2.6 && edgeDistance(t.pos.x, t.pos.z, R.safe) > 1.4 && rng.chance(P.dash * 0.22)) this.tap(BTN.DASH);
    const lowG = g.kind === 'low' && g.phase === 'active';
    if (me.grounded && edge > 2.2 && rng.chance(lowG ? 0.12 : 0.025)) this.tap(BTN.JUMP);
  }

  /** The corner of the safe roof that is far from the danger, near to us, and not on the other side of it. */
  _awayFrom(me, h) {
    const S = this.sim.roof.safe, m = 1.9; let bs = -Infinity;
    for (const x of [S.x0 + m, (S.x0 + S.x1) / 2, S.x1 - m]) for (const z of [S.z0 + m, (S.z0 + S.z1) / 2, S.z1 - m]) {
      const dx = x - me.pos.x, dz = z - me.pos.z, l = Math.hypot(dx, dz) || 1, t = clamp(((h.x - me.pos.x) * dx + (h.z - me.pos.z) * dz) / (l * l), 0, 1), near = Math.hypot(me.pos.x + dx * t - h.x, me.pos.z + dz * t - h.z);
      const s = Math.hypot(x - h.x, z - h.z) - l * 0.45 - Math.max(0, 2.4 - near) * 2;
      if (s > bs) { bs = s; this.goal.x = x; this.goal.z = z; }
    }
  }

  /** Imperfect reaction to a telegraphed attack nearby. */
  _react(me) {
    const L = this.level, P = this.profile, rng = this.rng;
    for (const o of this.sim.characters) {
      if (o === me || !o.active || !o.attack || o.attack.phase !== 'windup' || this.reacted === o.attack) continue;
      const dx = me.pos.x - o.pos.x, dz = me.pos.z - o.pos.z, d = Math.hypot(dx, dz);
      if (d > 2.4 || Math.abs(wrapAngle(yawOf(dx, dz) - o.facing)) > 0.8) continue;
      this.reacted = o.attack; // one roll of the dice per attack
      const slow = o.attack.type === 'heavy' ? 1 : 0.4;
      if (!rng.chance(L.react * slow)) return false;
      this.aim = yawOf(-dx, -dz);
      if (rng.chance(P.dodge) && me.dashCd <= 0 && me.edge > 2.4) {
        this.mode = 'dodge'; this.modeT = 0.25;
        this.goal.x = me.pos.x + (-dz / d) * this.strafe * 3; this.goal.z = me.pos.z + (dx / d) * this.strafe * 3;
        this.tap(BTN.DASH, 0.05);
        return true;
      }
      if (o.attack.type !== 'grab' && me.stamina > 25 && rng.chance(P.block + 0.15)) { this.hold(BTN.BLOCK, rng.range(0.4, 0.65)); this.mode = 'block'; return true; }
      return false;
    }
    return false;
  }

  /** Up as soon as nobody is waiting, or when the fingers give out. */
  _thinkHanging(me) {
    this.mode = 'hang';
    if (me.savior >= 0) { // a hand from above. Take it, or take all of it?
      if (this.grateful?.id !== me.savior || this.sim.tick - this.grateful.at > 240) this.grateful = { id: me.savior, at: this.sim.tick, yes: !this.rng.chance(this.profile.treason) };
      this.saved = { id: me.savior, at: this.sim.tick, even: !this.grateful.yes };
      if (this.grateful.yes) this.hold(BTN.JUMP, 0.3); else if (this.rng.chance(this.level.mash * this.level.think * 0.8)) this.tap(BTN.LIGHT);
      return;
    }
    if (me.climb > 0) return;
    let company = false;
    for (const o of this.sim.characters) if (o !== me && o.active && !o.hanging && o.pos.y > 0 && Math.hypot(o.pos.x - me.pos.x, o.pos.z - me.pos.z) < 2.2) company = true;
    const L = this.level;
    if (me.grip < 0.7 || this.rng.chance((company ? 0.1 : 0.3) * (0.4 + L.react))) this.tap(BTN.JUMP);
  }

  _planFor(me, t) {
    const P = this.profile, rng = this.rng;
    if (this.plan?.id !== t.id || this.sim.tick - this.plan.at > 300) this.plan = { id: t.id, at: this.sim.tick, what: rng.chance(P.help) ? 'help' : rng.chance(0.5) ? 'kick' : 'pry' };
    // Nobody with wobbly knees or lead in the shoes should lean over an edge. Experience teaches that.
    if (this.plan.what === 'help' && (me.balance < 30 || this.sim.gravity.multiplier > 1.4) && rng.chance(this.level.react * 0.5)) this.plan.what = 'kick';
    return this.plan.what;
  }

  _thinkHelping(me) {
    this.mode = 'help';
    if (me.strain > 0.6 && this.rng.chance(this.level.react * 0.35)) this.tap(BTN.GRAB); // this is not going well
    else if (me.pullT > 0.4 && this.rng.chance(this.profile.treason * 0.05)) this.tap(BTN.HEAVY); // second thoughts
  }

  _thinkHolding(me) {
    this.mode = 'carry';
    const e = nearestEdge(me.pos.x, me.pos.z, this.sim.roof, this.sim.arena);
    this.goal.x = me.pos.x + e.nx * 5; this.goal.z = me.pos.z + e.nz * 5;
    const facing = Math.sin(me.facing) * e.nx + Math.cos(me.facing) * e.nz;
    if ((e.d < 3 && facing > 0.75 && me.holdAge > 0.25) || me.holdT < 0.45) this.tap(BTN.GRAB);
  }

  _crowd(me) {
    let n = 0;
    for (const o of this.sim.characters) if (o !== me && o.active && Math.hypot(o.pos.x - me.pos.x, o.pos.z - me.pos.z) < 2.6) n++;
    return n;
  }

  // ------------------------------------------------------------ steering ---

  _steer(me, cmd) {
    const t = this.targetId !== null ? this.sim.characters[this.targetId] : null;
    const g = this.sim.gravity, R = this.sim.roof, S = R.safe, mx = (S.x0 + S.x1) / 2, mz = (S.z0 + S.z1) / 2;
    let gx = 0, gz = 0;
    const toward = (x, z, stop = 0.15) => {
      const dx = x - me.pos.x, dz = z - me.pos.z, d = Math.hypot(dx, dz);
      if (d > stop) { gx += dx / d; gz += dz / d; }
      return d;
    };
    switch (this.mode) {
      case 'struggle': case 'recover': case 'brace': case 'block': case 'hang': case 'help': break;
      case 'save': case 'center': toward(mx, mz); break;
      case 'land': toward(mx + Math.sin(this.id * 1.7) * 1.4 - me.vel.x * 0.35, mz + Math.cos(this.id * 1.7) - me.vel.z * 0.35, 0.3); break;
      case 'carry': case 'dodge': toward(this.goal.x, this.goal.z); break;
      case 'stomp': toward(this.goal.x, this.goal.z, 0.12); break;
      case 'flee-pulse': {
        toward(2 * me.pos.x - g.point.x, 2 * me.pos.z - g.point.z);
        break;
      }
      case 'wander': toward(mx + Math.sin(this.sim.tick * 0.01 + this.id) * 3, mz + Math.cos(this.sim.tick * 0.013 + this.id) * 2, 0.4); break;
      case 'poke':
        if (t) { const dx = me.pos.x - t.pos.x, dz = me.pos.z - t.pos.z, d = Math.hypot(dx, dz) || 1, out = clamp((2.05 - d) * 2.5, -1, 1); gx = dx / d * out; gz = dz / d * out; }
        break;
      case 'circle': case 'space':
        if (t) {
          const dx = me.pos.x - t.pos.x, dz = me.pos.z - t.pos.z, d = Math.hypot(dx, dz) || 1;
          const out = this.mode === 'space' ? 1 : clamp((2.4 - d) * 0.8, -0.8, 0.8);
          gx = (dx / d) * out + (-dz / d) * this.strafe * 0.9; gz = (dz / d) * out + (dx / d) * this.strafe * 0.9;
        }
        break;
      default:
        if (t && t.active) {
          // Come from the inside of the roof so that our hits push outwards.
          const e = nearestEdge(t.pos.x, t.pos.z, R, this.sim.arena);
          const w = clamp(1.4 - e.score * 0.25, 0, 1) * this.profile.edgePush;
          const d = Math.hypot(t.pos.x - me.pos.x, t.pos.z - me.pos.z);
          const off = d > 1.4 ? 1.15 * w : 0;
          const lead = clamp(d * 0.06, 0, 0.35);
          toward(t.pos.x - e.nx * off + t.vel.x * lead, t.pos.z - e.nz * off + t.vel.z * lead, 0.9);
        }
    }

    // Walls and boxes
    for (const s of this.sim.arena.solids) {
      if (!R.has(s.x, s.z)) continue;
      const cx = clamp(me.pos.x, s.x - s.hx, s.x + s.hx), cz = clamp(me.pos.z, s.z - s.hz, s.z + s.hz);
      const dx = me.pos.x - cx, dz = me.pos.z - cz, d = Math.hypot(dx, dz);
      if (d < 1.3 && d > 0.01) { const k = (1.3 - d) * 1.1; gx += dx / d * k; gz += dz / d * k; }
    }
    // Edge fear, shifted by sideways gravity.
    if (this.mode !== 'save' && this.mode !== 'land') {
      const fear = this.mode === 'stomp' ? 0.55 : (0.9 + (this.mode === 'carry' ? 0 : 0.95)) * this.level.edgeSense;
      const vx = me.vel.x * 0.16 + me.felt.x * 1.3, vz = me.vel.z * 0.16 + me.felt.z * 1.3;
      const px = me.pos.x + vx, pz = me.pos.z + vz;
      const right = px - (S.x1 - fear), left = S.x0 + fear - px, front = pz - (S.z1 - fear), back = S.z0 + fear - pz;
      if (right > 0) gx -= right * 2.2; else if (left > 0) gx += left * 2.2;
      if (front > 0) gz -= front * 2.2; else if (back > 0) gz += back * 2.2;
      // Lean against the drift.
      if (me.felt.x || me.felt.z) { gx -= me.felt.x * 0.35; gz -= me.felt.z * 0.35; }
    }
    const l = Math.hypot(gx, gz);
    if (l > 1) { gx /= l; gz /= l; }
    if (l > 0.12) { cmd.mx = gx; cmd.mz = gz; }
  }
}
