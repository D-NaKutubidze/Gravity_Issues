import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../config.js';
import { BTN } from './command.js';
import { groups, GROUP_CHAR, GROUP_PROP, GROUP_WORLD } from './Character.js';
import { clamp, wrapAngle, yawOf } from './math.js';

const HIT_GROUPS = groups(GROUP_WORLD, GROUP_CHAR | GROUP_PROP);
const NO_ROT = { x: 0, y: 0, z: 0, w: 1 };

/** Punches, blocks, grabs, throws and every way of transferring momentum. */
export class CombatSystem {
  constructor(sim) {
    this.sim = sim;
    this.found = [];
    /** Set by a client that is ahead of the server: is this hit too uncertain to show before the server has confirmed it? */
    this.doubt = null;
    this.shapes = {
      light: new RAPIER.Ball(CONFIG.combat.light.radius),
      finisher: new RAPIER.Ball(CONFIG.combat.finisher.radius),
      heavy: new RAPIER.Ball(CONFIG.combat.heavy.radius),
    };
  }

  // ------------------------------------------------------------- actions ---

  stepActions(c, pressed, held, dt) {
    if (c.attack) this._stepAttack(c, pressed, dt);
    if (c.holding) { this._stepHold(c, pressed, dt); return; }
    if (!c.free || c.jumpWindT > 0) return;
    if (pressed & (BTN.GRAB | BTN.HEAVY | BTN.LIGHT)) {
      const o = this.belowMe(c);
      if (o) { if (pressed & BTN.GRAB) this.sim.ledge.help(c, o); else this._begin(c, pressed & BTN.HEAVY ? 'kick' : 'pry'); return; }
    }
    if (pressed & BTN.GRAB) this._begin(c, 'grab');
    else if (pressed & BTN.HEAVY) this._begin(c, 'heavy');
    else if ((pressed & BTN.LIGHT) || c.queuedLight > 0) {
      if (c.attackCd <= 0) this._begin(c, 'light');
      else c.queuedLight = 0.15;
    }
    if (c.queuedLight > 0) c.queuedLight -= dt;
  }

  _want(c) {
    const cmd = c.cmd;
    return cmd.aim !== null ? cmd.aim : Math.hypot(cmd.mx, cmd.mz) > 0.2 ? yawOf(cmd.mx, cmd.mz) : c.facing;
  }

  /** Somebody hanging where the player is looking, unless somebody on their feet is closer to that. */
  belowMe(c) {
    const o = this.sim.ledge.below(c); if (!o) return null;
    const h = this.sim.ledge.fingers(o), want = this._want(c), off = Math.abs(wrapAngle(yawOf(h.x - c.pos.x, h.z - c.pos.z) - want));
    if (off > 1.35) return null;
    for (const e of this.sim.characters) {
      if (e === c || !e.active || e.hanging || e.fallEmitted || Math.hypot(e.pos.x - c.pos.x, e.pos.z - c.pos.z) > 1.6 || Math.abs(e.pos.y - c.pos.y) > 1.2) continue;
      if (Math.abs(wrapAngle(yawOf(e.pos.x - c.pos.x, e.pos.z - c.pos.z) - want)) < Math.min(0.8, off)) return null;
    }
    return o;
  }

  /** Where the player wants to go, bent slightly towards a target in front of them. */
  aimFor(c, range = CONFIG.combat.assistRange) {
    const want = this._want(c);
    let best = null, bestScore = Infinity;
    for (const o of this.sim.characters) {
      if (o === c || !o.active || o.fallEmitted || o.heldBy) continue;
      const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > range || Math.abs(o.pos.y - c.pos.y) > (o.hanging ? 2.4 : 1.6)) continue;
      const off = Math.abs(wrapAngle(yawOf(dx, dz) - want));
      const limit = d < 1.3 ? CONFIG.combat.assistAngle * 1.35 : CONFIG.combat.assistAngle;
      if (off > limit) continue;
      const score = off + d * 0.3;
      if (score < bestScore) { bestScore = score; best = yawOf(dx, dz); }
    }
    return best === null ? want : wrapAngle(want + wrapAngle(best - want) * 0.9);
  }

  /** Timing and force values of a swing by name. */
  specOf(name) {
    if (name !== 'grab') return CONFIG.combat[name];
    return { windup: CONFIG.grab.windup, active: 0.12, recovery: CONFIG.grab.whiffRecovery, lunge: 2.4 };
  }

  _begin(c, type) {
    const C = CONFIG.combat;
    let name = type;
    if (type === 'light') {
      c.combo = c.comboT > 0 ? (c.combo % 3) + 1 : 1;
      if (c.combo === 3) name = 'finisher';
      c.queuedLight = 0;
      c.attackCd = C.lightCooldown;
    } else if (type === 'heavy') {
      c.useStamina(CONFIG.stamina.heavyCost);
      c.combo = 0;
    }
    const spec = this.specOf(name);
    c.blocking = false;
    c.attack = {
      type, name, spec, phase: 'windup', t: spec.windup, yaw: this.aimFor(c), hits: new Set(),
      combo: c.combo, landed: false,
    };
    this.sim.emit('attack', { id: c.id, kind: name, phase: 'windup', combo: c.combo });
  }

  _stepAttack(c, pressed, dt) {
    const a = c.attack;
    a.t -= dt;
    if (pressed & BTN.LIGHT) c.queuedLight = 0.22;
    if (a.phase === 'windup') {
      a.yaw = this.aimFor(c); // may still steer while winding up
      if (a.t <= 0) {
        a.phase = 'active';
        a.t = a.spec.active;
        const f = { x: Math.sin(a.yaw), z: Math.cos(a.yaw) };
        const k = c.grounded ? 1 : 0.6;
        c.push(f.x * a.spec.lunge * k, 0, f.z * a.spec.lunge * k);
        this.sim.emit('attack', { id: c.id, kind: a.name, phase: 'active', combo: a.combo });
      }
    }
    if (a.phase === 'active') {
      if (a.type === 'grab') this._tryGrab(c, a);
      else if (a.type === 'pry' || a.type === 'kick') { const o = a.landed ? null : this.sim.ledge.below(c); if (o) { a.landed = true; this.sim.ledge.loosen(c, o, a.type); } }
      else this._sweep(c, a);
      if (c.attack === a && a.t <= 0) {
        a.phase = 'recovery'; a.t = a.spec.recovery * (a.landed && a.type === 'heavy' ? 0.7 : 1);
        if ((a.type === 'heavy' || a.type === 'kick') && !a.landed && c.grounded) { // all that swing has to go somewhere
          const k = CONFIG.mishap.stumble.whiffStep; c.push(Math.sin(a.yaw) * k, 0, Math.cos(a.yaw) * k);
        }
      }
    } else if (a.phase === 'recovery' && a.t <= 0) {
      c.attack = null;
      if (a.type === 'light') c.comboT = a.combo === 3 ? 0 : CONFIG.combat.comboWindow;
      if (a.type === 'light' && a.combo === 3) c.attackCd = 0.18;
    }
  }

  /** Tick at which the swing (or dash) in progress began. With the attacker and the target it names one hit, on the server as on every screen. */
  swingOf(c) {
    const a = c.attack, ticks = (s) => Math.round(s / CONFIG.physics.dt);
    if (!a) return this.sim.tick - ticks(CONFIG.dash.duration - c.dashT);
    return this.sim.tick - (a.phase === 'windup' ? ticks(a.spec.windup - a.t) : Math.ceil(a.spec.windup / CONFIG.physics.dt - 1e-3) + ticks(a.spec.active - a.t));
  }

  /** Real overlap test with the glove volume, moving outwards over the active window. */
  _sweep(c, a) {
    const s = a.spec;
    const k = clamp(1 - a.t / s.active, 0, 1);
    const reach = 0.45 + (s.range - 0.45) * Math.min(1, k * 1.6);
    const fx = Math.sin(c.facing), fz = Math.cos(c.facing);
    const at = { x: c.pos.x + fx * reach, y: c.pos.y + 0.12, z: c.pos.z + fz * reach };
    const shape = this.shapes[a.name];
    shape.radius = s.radius;
    // Collect first, resolve after: bodies must not be mutated while Rapier is querying.
    const found = this.found;
    found.length = 0;
    this.sim.world.intersectionsWithShape(at, NO_ROT, shape, (col) => {
      const ent = this.sim.colliderMap.get(col.handle);
      if (ent && ent !== c && !a.hits.has(ent) && !(this.doubt && !ent.isProp && this.doubt(c, ent, at, s.radius, a.name))) found.push(ent);
      return true;
    }, undefined, HIT_GROUPS, undefined, c.body);

    this.sim.ledge.sweep(c, a, at, s.radius);
    for (const ent of found) {
      if (a.hits.has(ent)) continue;
      a.hits.add(ent); // once per target per swing
      if (ent.isProp) { this._hitProp(c, ent, fx, fz, s); continue; }
      if (!ent.active || ent.fallEmitted) continue;
      a.landed = true;
      const dx = ent.pos.x - c.pos.x, dz = ent.pos.z - c.pos.z, d = Math.hypot(dx, dz) || 1;
      // Mostly where the glove travels, partly away from the attacker.
      let nx = fx * 0.75 + (dx / d) * 0.25, nz = fz * 0.75 + (dz / d) * 0.25;
      const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      this.applyHit(c, ent, {
        kind: a.name, dx: nx, dz: nz, speed: s.speed * CONFIG.combat.punchStrength, lift: s.lift,
        damage: s.damage, stagger: s.stagger, blockCost: s.blockCost,
        momentum: Math.max(0, c.vel.x * nx + c.vel.z * nz), swing: this.swingOf(c),
        at: { x: at.x + fx * 0.25, y: at.y + 0.1, z: at.z + fz * 0.25 },
      });
    }
  }

  _hitProp(c, prop, fx, fz, s) {
    const m = prop.body.mass(), v = s.speed * 1.25;
    prop.body.applyImpulse({ x: fx * v * m, y: (2 + s.lift) * m, z: fz * v * m }, true);
    prop.body.applyTorqueImpulse({ x: fz * m * 0.25, y: (this.sim.rng.next() - 0.5) * m * 0.3, z: -fx * m * 0.25 }, true);
    const p = prop.body.translation();
    this.sim.emit('propHit', { by: c.id, x: p.x, y: p.y, z: p.z, heavy: s.speed > 6 });
  }

  // ---------------------------------------------------------- hit solver ---

  /**
   * Single entry point for every knockback in the game.
   * h: { kind, dx, dz, speed, lift, damage, stagger, blockCost, momentum, at }
   */
  applyHit(src, tgt, h) {
    if (tgt.protected || !tgt.active) { this.sim.emit('immune', { id: tgt.id }); return false; }
    if (tgt.hanging) this.sim.ledge.drop(tgt, 'hit', src ? src.id : null);
    const C = CONFIG.combat, B = CONFIG.balance;
    const grav = this.sim.gravity;
    const strong = h.kind === 'heavy' || h.kind === 'finisher' || h.kind === 'throw' || h.kind === 'body';

    // Contact direction relative to where the target is looking.
    const f = tgt.forward();
    const front = -(h.dx * f.x + h.dz * f.z); // 1 = hit in the face, -1 = in the back
    let speed = h.speed, damage = h.damage, stagger = h.stagger, lift = h.lift, blocked = false, perfect = false;

    if (tgt.blocking && front > -0.15) {
      blocked = true;
      perfect = tgt.blockT < C.perfectBlockWindow;
      tgt.useStamina((h.blockCost ?? 15) * (perfect ? 0.4 : 1));
      const k = (strong ? C.blockReductionHeavy : C.blockReductionLight) * (perfect ? 0.4 : 1);
      speed *= k; lift *= 0.15; damage *= 0.25; stagger = 0;
      if (tgt.stamina <= 0) {
        tgt.guardBreakT = 0.75; tgt.blocking = false; speed = h.speed * 0.75; blocked = false;
        this.sim.emit('guardBreak', { id: tgt.id, by: src?.id ?? null });
      } else if (perfect && src && !src.holding) {
        src.stun = Math.max(src.stun, 0.38); src.attack = null; // the counter window
      }
    }

    const missing = 1 - tgt.balance / B.max;
    let mul = 1 + missing * B.lowBalanceKnockback;
    // Running into a punch hurts, rolling with it helps.
    const into = clamp(-(tgt.vel.x * h.dx + tgt.vel.z * h.dz) / CONFIG.character.maxSpeed, -0.6, 1);
    mul *= 1 + into * 0.22;
    if (front < -0.4) mul *= 1.15;
    if (!tgt.grounded) mul *= 1.12;
    if (grav.multiplier > 1) mul *= 1 - 0.14 * (grav.multiplier - 1);
    const immune = tgt.immuneT > 0 && !strong && h.kind !== 'pulse';
    if (immune) { mul *= 0.6; stagger = 0; }
    speed = (speed * mul + (h.momentum ?? 0) * 0.22) * C.knockbackMultiplier;
    lift *= Math.min(1.35, 1 + missing * 0.35);

    const keep = 0.3;
    tgt.push(h.dx * speed + tgt.vel.x * (keep - 1), Math.max(0, lift - Math.max(0, tgt.vel.y) * 0.5), h.dz * speed + tgt.vel.z * (keep - 1));
    if (lift > 1.5) tgt.noGroundT = 0.1;

    const dealt = Math.min(tgt.balance, damage);
    tgt.balance = Math.max(0, tgt.balance - damage);
    tgt.balanceT = 0;
    if (src) {
      src.stats.damage += dealt; src.stats.hits++;
      tgt.lastHitBy = src.id; tgt.lastHitT = C.creditWindow;
    }

    if (stagger > 0 && !blocked) {
      const time = stagger * (1 + missing * B.lowBalanceStagger);
      if (tgt.holding) this.release(tgt, 'hit');
      if (tgt.heldBy && src !== tgt.heldBy) this.release(tgt.heldBy, 'hit');
      tgt.attack = null;
      tgt.dashT = 0;
      tgt.jumpWindT = 0;
      const power = speed;
      if (power > C.tumbleThreshold) {
        const spin = clamp(power * 0.75, 4, 13);
        tgt.spin(h.dz * spin, (this.sim.rng.next() - 0.5) * 7, -h.dx * spin);
        tgt.startTumble(0.45 + time * 0.6, src ? src.id : null);
      } else {
        tgt.stun = Math.max(tgt.stun, time);
        const S = CONFIG.mishap.stumble;
        const solid = strong || h.kind === 'dash';
        if (power > S.power * (solid ? 1 : 0.85) && tgt.balance < (solid ? S.balance : S.lightBalance)) { // the feet take a moment to catch up
          tgt.stumbleNext = (S.time + S.lowBalanceTime * (1 - tgt.balance / B.max)) * (solid ? 1 : 0.7);
          tgt.stumbleX = h.dx; tgt.stumbleZ = h.dz;
        }
        const w = 2 + power * 0.7;
        tgt.spin(h.dz * w, (this.sim.rng.next() - 0.5) * 3, -h.dx * w);
      }
    }
    this.sim.emit('hit', {
      kind: h.kind, id: tgt.id, by: src ? src.id : null, swing: h.swing ?? null, blocked, perfect, power: speed, balance: tgt.balance,
      dx: h.dx, dz: h.dz, x: h.at?.x ?? tgt.pos.x, y: h.at?.y ?? tgt.pos.y, z: h.at?.z ?? tgt.pos.z,
    });
    return true;
  }

  // -------------------------------------------------------- grab / throw ---

  _tryGrab(c, a) {
    const G = CONFIG.grab;
    let best = null, bd = G.range;
    for (const o of this.sim.characters) {
      if (o === c || !o.active || o.protected || o.heldBy || o.holding || o.grabImmuneT > 0 || o.fallEmitted || o.hanging) continue;
      const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z, d = Math.hypot(dx, dz);
      if (d > bd || Math.abs(o.pos.y - c.pos.y) > 0.9) continue;
      if (Math.abs(wrapAngle(yawOf(dx, dz) - c.facing)) > G.angle) continue;
      bd = d; best = o;
    }
    if (!best) return;
    a.landed = true;
    c.attack = null;
    best.attack = null; best.blocking = false; best.dashT = 0; best.stun = 0; best.jumpWindT = 0;
    if (best.tumble > 0) best.endTumble();
    best.recoverT = 0;
    this._attach(c, best);
    best.body.setGravityScale(0.15, true);
    c.holdT = G.maxDuration;
    c.holdAge = 0;
    best.lastHitBy = c.id; best.lastHitT = CONFIG.combat.creditWindow;
    this.sim.emit('grab', { id: c.id, target: best.id, x: best.pos.x, y: best.pos.y, z: best.pos.z });
  }

  _attach(c, t) {
    const joint = RAPIER.JointData.spherical({ x: 0, y: 0.32, z: 0.98 }, { x: 0, y: 0, z: 0 });
    c.joint = this.sim.world.createImpulseJoint(joint, c.body, t.body, true);
    c.joint.setContactsEnabled(false);
    c.holding = t; t.heldBy = c;
  }

  /** Make the grab joints match a list of "who holds whom" (network snapshots). */
  relink(holds) {
    const C = this.sim.characters;
    for (const c of C) {
      if (!c.holding || holds[c.id] === c.holding.id) continue;
      if (c.joint) this.sim.world.removeImpulseJoint(c.joint, true);
      c.joint = null; c.holding.heldBy = null; c.holding = null;
    }
    for (const c of C) if (holds[c.id] !== null && !c.holding) this._attach(c, C[holds[c.id]]);
  }

  _stepHold(c, pressed, dt) {
    c.holdT -= dt;
    c.holdAge += dt;
    if (!c.holding.active) { this.release(c, 'gone'); return; }
    if (c.stun > 0 || c.tumble > 0) { this.release(c, 'hit'); return; }
    if (c.holdT <= 0) { this.release(c, 'escape'); return; }
    if (c.holdAge > 0.12 && (pressed & (BTN.GRAB | BTN.LIGHT | BTN.HEAVY))) this._throw(c);
  }

  /** Mashing any button wriggles free sooner. Low balance makes it harder. */
  struggle(c, pressed) {
    if (!pressed) return;
    const h = c.heldBy;
    h.holdT -= CONFIG.grab.struggleLight * (0.55 + 0.45 * c.balance / 100);
    c.body.applyTorqueImpulse({ x: (this.sim.rng.next() - 0.5) * 30, y: (this.sim.rng.next() - 0.5) * 30, z: (this.sim.rng.next() - 0.5) * 30 }, true);
    this.sim.emit('struggle', { id: c.id });
  }

  _detach(c) {
    const t = c.holding;
    if (c.joint) { this.sim.world.removeImpulseJoint(c.joint, true); c.joint = null; }
    c.holding = null;
    if (t) { t.heldBy = null; t.body.setGravityScale(1, true); t.grabImmuneT = CONFIG.grab.immunity; }
    return t;
  }

  release(c, reason) {
    if (!c.holding) return;
    const t = this._detach(c);
    c.attackCd = 0.3;
    if (reason === 'escape' && t.active) {
      const f = c.forward();
      t.push(f.x * 3, 1.5, f.z * 3);
      c.push(-f.x * 2.5, 0, -f.z * 2.5);
      c.stun = Math.max(c.stun, 0.3);
      t.recoverT = 0.12;
    }
    this.sim.emit('release', { id: c.id, target: t.id, reason });
  }

  _throw(c) {
    const G = CONFIG.grab;
    const cmd = c.cmd;
    let yaw = c.facing;
    const steer = Math.hypot(cmd.mx, cmd.mz) > 0.2;
    if (steer) yaw = yawOf(cmd.mx, cmd.mz);
    else if (cmd.aim !== null) yaw = cmd.aim;
    c.facing = yaw;
    const t = this._detach(c);
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const missing = 1 - t.balance / 100;
    const carry = Math.max(0, c.vel.x * dx + c.vel.z * dz);
    const speed = (G.throwSpeed * (1 + G.throwLowBalance * missing) + carry * 0.5) * CONFIG.combat.knockbackMultiplier;
    const lift = G.throwLift;
    t.push(dx * speed - t.vel.x, lift - t.vel.y, dz * speed - t.vel.z);
    t.noGroundT = 0.12;
    t.stun = 0;
    t.spin(dz * 10, (this.sim.rng.next() - 0.5) * 6, -dx * 10);
    t.startTumble(0.62, c.id);
    const dealt = Math.min(t.balance, G.throwDamage);
    t.balance -= dealt; t.balanceT = 0;
    t.lastHitBy = c.id; t.lastHitT = CONFIG.combat.creditWindow;
    c.stats.damage += dealt; c.stats.throws++;
    c.attackCd = G.throwCooldown;
    c.push(-dx * 1.6, 0, -dz * 1.6);
    this.sim.emit('throw', { id: c.id, target: t.id, x: t.pos.x, y: t.pos.y, z: t.pos.z, dx, dz, power: speed });
  }

  // ---------------------------------------------------- other collisions ---

  dashContacts(c) {
    const D = CONFIG.dash;
    for (const o of this.sim.characters) {
      if (o === c || !o.active || o.fallEmitted || c.dashHits.has(o) || o.heldBy) continue;
      const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z;
      if (Math.hypot(dx, dz) > c.radiusSum + 0.16 || Math.abs(o.pos.y - c.pos.y) > 1.2) continue;
      if (dx * c.dashDir.x + dz * c.dashDir.z <= 0 || this.doubt?.(c, o, c.pos, CONFIG.character.radius + 0.16, 'dash')) continue;
      c.dashHits.add(o);
      this.applyHit(c, o, {
        kind: 'dash', dx: c.dashDir.x, dz: c.dashDir.z, speed: D.shoveSpeed, lift: 1.2, damage: D.shoveDamage,
        stagger: 0.2, blockCost: 14, swing: this.swingOf(c), at: { x: (c.pos.x + o.pos.x) / 2, y: o.pos.y, z: (c.pos.z + o.pos.z) / 2 },
      });
    }
  }

  /** Thrown characters bowl over whoever they fly into. */
  bodyContacts() {
    for (const t of this.sim.characters) {
      if (!t.active || t.tumble <= 0 || !t.tumbleHits || t.fallEmitted) continue;
      const v = Math.hypot(t.vel.x, t.vel.z);
      if (v < 4.5) continue;
      for (const o of this.sim.characters) {
        if (o === t || !o.active || t.tumbleHits.has(o.id) || o.tumble > 0 || o.heldBy || o.hanging) continue;
        const dx = o.pos.x - t.pos.x, dy = o.pos.y - t.pos.y, dz = o.pos.z - t.pos.z;
        if (Math.hypot(dx, dy, dz) > 1.12) continue;
        t.tumbleHits.add(o.id);
        const l = Math.hypot(t.vel.x, t.vel.z) || 1;
        const src = t.tumbleSource !== null ? this.sim.characters[t.tumbleSource] : null;
        this.applyHit(src === o ? null : src, o, {
          kind: 'body', dx: t.vel.x / l, dz: t.vel.z / l, speed: Math.min(8.5, v * 0.65), lift: 2.2, damage: 9, stagger: 0.4,
          blockCost: 16, at: { x: (t.pos.x + o.pos.x) / 2, y: o.pos.y, z: (t.pos.z + o.pos.z) / 2 },
        });
      }
    }
  }

  /** Radial impulse for the Gravity Pulse event. */
  pulse(point) {
    const P = CONFIG.gravity.pulse;
    for (const c of this.sim.characters) {
      if (!c.active || c.fallEmitted) continue;
      let dx = c.pos.x - point.x, dz = c.pos.z - point.z;
      const d = Math.hypot(dx, dz);
      if (d > P.radius) continue;
      if (d < 0.05) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
      const k = Math.pow(1 - d / P.radius, 0.75);
      // Bracing works no matter which way you face: it is a wave, not a punch.
      const braced = c.blocking;
      const r = braced ? P.blockReduction * (c.blockT < CONFIG.combat.perfectBlockWindow ? 0.4 : 1) : 1;
      if (braced) { c.useStamina(15); this.sim.emit('braced', { id: c.id }); c.push(dx * P.speed * k * r, 0, dz * P.speed * k * r); continue; }
      this.applyHit(null, c, {
        kind: 'pulse', dx, dz, speed: P.speed * k * 0.85, lift: P.lift * k + 1, damage: P.damage * k, stagger: 0.35,
        at: { x: c.pos.x, y: c.pos.y, z: c.pos.z },
      });
    }
    for (const p of this.sim.props) {
      const t = p.body.translation();
      const dx = t.x - point.x, dz = t.z - point.z, d = Math.hypot(dx, dz) || 0.1;
      if (d > P.radius) continue;
      const k = (1 - d / P.radius) * P.speed * p.body.mass();
      p.body.applyImpulse({ x: dx / d * k, y: k * 0.55, z: dz / d * k }, true);
    }
  }
}
