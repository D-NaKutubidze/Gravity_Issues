import RAPIER from '@dimforge/rapier3d-compat';
import { CONFIG } from '../config.js';
import { edgeDistance } from './arenaLayout.js';
import { BTN, makeCommand } from './command.js';
import { clamp, quatMul, wrapAngle, yawOf } from './math.js';

export const GROUP_WORLD = 1, GROUP_CHAR = 2, GROUP_PROP = 4;
export const groups = (member, filter) => ((member << 16) | filter) >>> 0;

/** Public combat states (what views, AI and snapshots see). */
export const STATE = {
  IDLE: 'idle', WINDUP: 'windup', ACTIVE: 'active', RECOVERY: 'recovery',
  STAGGERED: 'staggered', STUMBLING: 'stumbling', TEETERING: 'teetering', HANGING: 'hanging', RESCUING: 'rescuing', GRABBED: 'grabbed', THROWN: 'thrown',
  FALLING: 'falling', RECOVERING: 'recovering', BLOCKING: 'blocking', DASHING: 'dashing',
  DEAD: 'dead', OUT: 'out',
};

const SOLID = groups(GROUP_CHAR, GROUP_WORLD | GROUP_CHAR | GROUP_PROP), PASSING = groups(GROUP_CHAR, GROUP_WORLD | GROUP_PROP);
const RAYS = [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]];

/**
 * A dynamic Rapier capsule with an active controller on top.
 *
 * The controller never writes positions. It pushes the body towards a target
 * velocity with bounded impulses and keeps it upright by steering angular
 * velocity. Hits lower the controller's authority (`stun`, `tumble`), at which
 * point the rigid body simply does what physics tells it to.
 */
export class Character {
  constructor(sim, id, rosterId) {
    this.sim = sim;
    this.id = id;
    this.rosterId = rosterId;
    const c = CONFIG.character;
    this.halfHeight = c.height / 2 - c.radius;

    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(0, 3, 0).setCanSleep(false).setCcdEnabled(true)
      .setLinearDamping(0.05).setAngularDamping(1.6);
    this.body = sim.world.createRigidBody(desc);
    this.collider = sim.world.createCollider(
      RAPIER.ColliderDesc.capsule(this.halfHeight, c.radius).setMass(c.mass)
        .setFriction(0).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(0.18)
        .setCollisionGroups(SOLID),
      this.body);
    this.ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

    this.pos = { x: 0, y: 3, z: 0 };
    this.rot = { x: 0, y: 0, z: 0, w: 1 };
    this.prevPos = { ...this.pos };
    this.prevRot = { ...this.rot };
    this.vel = { x: 0, y: 0, z: 0 };
    /** Sideways pull at this spot, see GravityDirector.feltAt. */
    this.felt = { x: 0, z: 0 };

    this.lives = this.startLives = sim.cfg.match.lives;
    /** Multiplies the pause between two dashes. 1 for everybody but a career boss. */
    this.haste = 1;
    this.balance = CONFIG.balance.max;
    this.stamina = CONFIG.stamina.max;
    this.stats = { kos: 0, falls: 0, damage: 0, hits: 0, throws: 0, trips: 0, hangs: 0, saves: 0, moments: 0 };
    this.eliminatedAt = Infinity;
    this.cmd = makeCommand();
    this.prevButtons = 0;
    this._resetTransient();
    this.alive = true;
    this.respawnT = 0;
    this.protectT = 0;
  }

  _resetTransient() {
    this.state = STATE.IDLE;
    this.facing = this.facing ?? 0;
    this.grounded = false;
    this.airTime = 0;
    this.coyoteT = 0;
    this.jumpBufT = 0;
    this.jumpWindT = 0;
    this.noGroundT = 0;
    this.stun = 0;
    this.tumble = 0;
    this.tumbleAge = 0;
    this.tumbleSource = null;
    this.tumbleHits = null;
    this.recoverT = 0;
    this.immuneT = 0;
    this.grabImmuneT = 0;
    this.attack = null;
    this.attackCd = 0;
    this.combo = 0;
    this.comboT = 0;
    this.holding = null;
    this.heldBy = null;
    this.holdT = 0;
    this.holdAge = 0;
    this.queuedLight = 0;
    this.joint = null;
    this.blocking = false;
    this.blockT = 0;
    this.guardBreakT = 0;
    this.dashT = 0;
    this.dashCd = 0;
    this.dashDir = { x: 0, z: 1 };
    this.dashHits = null;
    this.sprinting = false;
    this.balanceT = 0;
    this.staminaT = 0;
    this.lastHitBy = null;
    this.lastHitT = 0;
    this.fallEmitted = false;
    this.wasFalling = false;
    this.lastVy = 0;
    this.moveX = 0; this.moveZ = 0;
    // --- accidents (MishapSystem)
    this.stumble = 0; this.stumbleX = 0; this.stumbleZ = 0;
    this.stumbleNext = 0;                 // starts when the stagger is over
    this.tripCd = 0;
    this.teeter = 0; this.teeterX = 0; this.teeterZ = 0;
    this.hangX = 0; this.hangZ = 0;       // outward direction of the edge we hang from, 0/0 = not hanging
    this.grip = 0; this.gripMax = 0; this.climb = 0; this.ledgeCd = 0;
    this.hands = 2; this.handT = 0;       // holding on with one hand until the other finds the edge again
    this.reachT = 0; this.reached = 0;    // arm stretched out for the edge, once per fall
    this.rescue = -1; this.savior = -1;   // id of whoever we are pulling up / who is pulling us up
    this.pullT = 0; this.strain = 0; this.yanks = 0;
    this.boingT = 0;                      // just bounced off the bumper
    this.ghostT = 0;                      // passes through other toys, for a moment
    this.flaps = 0;
  }

  get radiusSum() { return CONFIG.character.radius * 2; }
  get active() { return this.alive && this.respawnT <= 0; }
  get protected() { return this.protectT > 0; }
  get hanging() { return this.hangX !== 0 || this.hangZ !== 0; }
  /** Can start a new action right now. */
  get free() {
    return this.active && this.stun <= 0 && this.tumble <= 0 && !this.attack && !this.heldBy
      && this.dashT <= 0 && this.guardBreakT <= 0 && !this.fallEmitted && this.stumble <= 0 && !this.hanging && this.rescue < 0;
  }
  get helpless() { return this.hanging || this.stun > 0 || this.tumble > 0 || !!this.heldBy || this.recoverT > 0.15; }
  forward() { return { x: Math.sin(this.facing), z: Math.cos(this.facing) }; }

  spawn(x, y, z, facing) {
    this._resetTransient();
    this.facing = facing;
    this.balance = CONFIG.balance.max;
    this.stamina = CONFIG.stamina.max;
    this.respawnT = 0;
    this.body.setEnabled(true);
    this.body.setTranslation({ x, y, z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(facing / 2), z: 0, w: Math.cos(facing / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setGravityScale(1, true);
    this.collider.setFriction(0); this.syncGroups();
    this.readBody();
    Object.assign(this.prevPos, this.pos);
    Object.assign(this.prevRot, this.rot);
  }

  /** Tumbling over somebody instead of getting stuck on them. */
  ghost(t) { this.ghostT = t; this.syncGroups(); }
  syncGroups() { this.collider.setCollisionGroups(this.ghostT > 0 ? PASSING : SOLID); }

  disable() { this.body.setEnabled(false); }

  readBody() {
    const p = this.body.translation(), r = this.body.rotation(), v = this.body.linvel();
    this.pos.x = p.x; this.pos.y = p.y; this.pos.z = p.z;
    this.rot.x = r.x; this.rot.y = r.y; this.rot.z = r.z; this.rot.w = r.w;
    this.vel.x = v.x; this.vel.y = v.y; this.vel.z = v.z;
  }

  /** Change velocity by (x,y,z) m/s through a mass-scaled impulse. */
  push(x, y, z) {
    const m = CONFIG.character.mass;
    this.body.applyImpulse({ x: x * m, y: y * m, z: z * m }, true);
    this.vel.x += x; this.vel.y += y; this.vel.z += z;
  }

  spin(x, y, z) { this.body.setAngvel({ x, y, z }, true); }

  _probeGround() {
    if (this.noGroundT > 0 || this.sim.gravity.rising) return false; // no floor to stand on while up is down
    const reach = this.halfHeight + CONFIG.character.radius + 0.09;
    const p = this.pos;
    const up = 1 - 2 * (this.rot.x * this.rot.x + this.rot.z * this.rot.z);
    // A toppled capsule rests on its side, closer to the floor.
    const len = up > 0.75 ? reach : CONFIG.character.radius + this.halfHeight * Math.abs(up) + 0.12;
    const r = this.ray;
    for (const [ox, oz] of RAYS) {
      r.origin.x = p.x + ox; r.origin.y = p.y; r.origin.z = p.z + oz;
      const hit = this.sim.world.castRay(r, len, true, undefined, undefined, undefined, this.body);
      if (hit) return true;
    }
    return false;
  }

  step(dt) {
    const C = CONFIG.character;
    const sim = this.sim;
    const cmd = this.cmd;
    const pressed = cmd.buttons & ~this.prevButtons;
    const held = cmd.buttons;
    this.prevButtons = cmd.buttons;
    this.pressed = pressed;

    // --- timers -----------------------------------------------------------
    const dec = (k) => { if (this[k] > 0) this[k] = Math.max(0, this[k] - dt); };
    dec('protectT'); dec('noGroundT'); dec('immuneT'); dec('grabImmuneT'); dec('attackCd');
    dec('comboT'); dec('dashCd'); dec('jumpBufT'); dec('recoverT'); dec('guardBreakT'); dec('lastHitT'); dec('boingT');
    sim.gravity.feltAt(this.pos, this.felt);
    if (this.ghostT > 0) { dec('ghostT'); if (this.ghostT === 0) this.syncGroups(); }
    if (this.comboT <= 0 && !this.attack) this.combo = 0;
    if (this.lastHitT <= 0) this.lastHitBy = null;

    // --- ground -----------------------------------------------------------
    const wasGrounded = this.grounded;
    this.grounded = this._probeGround();
    if (this.grounded) {
      if (!wasGrounded && this.airTime > 0.12) this._land();
      this.airTime = 0;
      this.coyoteT = C.coyoteTime;
    } else {
      this.airTime += dt;
      dec('coyoteT');
    }
    this.lastVy = this.vel.y;

    if (this.stun > 0) {
      this.stun = Math.max(0, this.stun - dt);
      if (this.stun === 0) {
        this.immuneT = CONFIG.combat.staggerImmunity;
        if (this.stumbleNext > 0) sim.mishaps.stumble(this, this.stumbleNext, this.stumbleX, this.stumbleZ);
        this.stumbleNext = 0;
      }
    }
    if (this.tumble > 0) this._stepTumble(dt);
    sim.bumper.step(this);

    if (sim.mishaps.step(this, pressed, dt)) { // both hands are busy
      this.sprinting = false; this.moveX = this.moveZ = 0;
      this._stepOrientation(dt); this._stepResources(dt); this._deriveState();
      return;
    }

    // --- over the edge ----------------------------------------------------
    if (this.fallEmitted && sim.gravity.rising && this.pos.y > sim.arena.fallY) { this.fallEmitted = false; sim.emit('lifted', { id: this.id }); }
    if (!this.fallEmitted && this.pos.y < sim.arena.fallY) {
      this.fallEmitted = true;
      this.attack = null;
      sim.combat.release(this, 'fall');
      if (this.heldBy) sim.combat.release(this.heldBy, 'fall');
      sim.emit('fall', { id: this.id, by: this.lastHitBy });
    }

    // --- intent -----------------------------------------------------------
    if (pressed & BTN.JUMP) this.jumpBufT = C.jumpBuffer;
    if (this.heldBy) sim.combat.struggle(this, pressed);
    this._stepBlock(held, dt);
    sim.combat.stepActions(this, this.reachT > 0 ? pressed & ~BTN.GRAB : pressed, held, dt);
    this._stepDash(pressed, dt);
    this._stepJump(dt);
    this._stepMove(held, dt);
    this._stepOrientation(dt);
    this._stepResources(dt);
    this._deriveState();
  }

  _land() {
    const v = -this.lastVy;
    this.sim.emit('land', { id: this.id, speed: v, x: this.pos.x, z: this.pos.z });
    const flat = Math.hypot(this.vel.x, this.vel.z);
    if (v > 10 && flat > 3 && this.tumble <= 0 && !this.protected) this.sim.mishaps.stumble(this, 0.32, this.vel.x / flat, this.vel.z / flat);
    if (v > CONFIG.character.hardLandingSpeed && this.tumble <= 0) {
      this.stun = Math.max(this.stun, 0.16);
      this.attack = null;
    }
  }

  _stepTumble(dt) {
    this.tumble -= dt;
    this.tumbleAge += dt;
    const slow = Math.hypot(this.vel.x, this.vel.z) < 2.2;
    if (this.grounded && slow && this.tumbleAge > 0.35) { this.endTumble(); return; }
    if (this.tumble > 0) return;
    // Timer is up: recover in the air, but keep rolling on the ground until slow.
    if (!this.grounded || this.tumbleAge > 1.7) this.endTumble();
    else this.tumble = 1e-4;
  }

  startTumble(time, source) {
    this.tumble = Math.max(this.tumble, time);
    this.tumbleAge = 0;
    this.tumbleSource = source;
    this.tumbleHits = new Set([source, this.id]);
    this.collider.setFriction(0.45);
    this.blocking = false;
    this.stumble = 0; this.stumbleNext = 0; this.teeter = 0;
  }

  endTumble() {
    this.tumble = 0;
    this.stun = 0;
    this.collider.setFriction(0);
    this.recoverT = this.grounded ? 0.38 : 0.2;
    this.immuneT = Math.max(this.immuneT, CONFIG.combat.staggerImmunity);
    if (this.grounded) {
      this.push(0, 2.4, 0); // little hop back onto the feet, which may or may not be ready
      const v = Math.hypot(this.vel.x, this.vel.z), S = CONFIG.mishap.stumble;
      if (v > 1 && this.balance < S.balance) this.sim.mishaps.stumble(this, S.afterTumble, this.vel.x / v, this.vel.z / v);
    }
    this.sim.emit('recover', { id: this.id });
  }

  _stepBlock(held, dt) {
    const want = !!(held & BTN.BLOCK) && this.free && this.grounded && !this.holding && this.stamina > 1;
    if (want && !this.blocking) { this.blockT = 0; this.sim.emit('block', { id: this.id }); }
    this.blocking = want;
    if (want) this.blockT += dt;
  }

  _stepDash(pressed, dt) {
    const D = CONFIG.dash;
    if (this.dashT > 0) {
      this.dashT -= dt;
      this.sim.combat.dashContacts(this);
    }
    if ((pressed & BTN.DASH) && this.dashCd <= 0 && !this.heldBy && !this.holding && this.stun <= 0 && this.tumble <= 0 && this.stumble <= 0
      && this.guardBreakT <= 0 && this.stamina >= CONFIG.stamina.dashCost && (!this.attack || this.attack.phase === 'recovery')) {
      let { mx, mz } = this.cmd;
      const l = Math.hypot(mx, mz);
      if (l < 0.2) { const f = this.forward(); mx = f.x; mz = f.z; } else { mx /= l; mz /= l; }
      this.attack = null;
      this.blocking = false;
      this.dashCd = D.cooldown * this.haste;
      this.dashT = D.duration;
      this.dashDir.x = mx; this.dashDir.z = mz;
      this.dashHits = new Set();
      this.useStamina(CONFIG.stamina.dashCost);
      const k = D.momentum;
      const airborne = !this.grounded;
      this.push(mx * D.speed + this.vel.x * (k - 1), airborne ? Math.max(0, D.airLift - this.vel.y) : 0.6,
        mz * D.speed + this.vel.z * (k - 1));
      this.sim.emit('dash', { id: this.id, x: this.pos.x, y: this.pos.y, z: this.pos.z, dx: mx, dz: mz });
    }
  }

  _stepJump(dt) {
    const C = CONFIG.character;
    if (this.jumpWindT > 0) {
      this.jumpWindT -= dt;
      if (this.jumpWindT <= 0 && !this.helpless) {
        this.push(0, C.jumpVelocity - this.vel.y, 0);
        this.noGroundT = 0.12;
        this.grounded = false;
        this.coyoteT = 0;
        this.sim.emit('jump', { id: this.id, x: this.pos.x, z: this.pos.z });
      }
      return;
    }
    const can = this.stun <= 0 && this.tumble <= 0 && this.stumble <= 0 && !this.heldBy && !this.holding && !this.fallEmitted
      && (!this.attack || this.attack.phase === 'recovery');
    if (this.jumpBufT > 0 && this.coyoteT > 0 && can) {
      this.jumpBufT = 0;
      this.jumpWindT = C.jumpAnticipation;
    }
  }

  _stepMove(held, dt) {
    const C = CONFIG.character;
    const grav = this.sim.gravity;
    let mx = this.cmd.mx, mz = this.cmd.mz;
    let speed = C.maxSpeed;
    const moving = Math.hypot(mx, mz) > 0.15;

    this.sprinting = !!(held & BTN.DASH) && moving && this.free && this.grounded && !this.blocking
      && this.dashT <= 0 && !this.holding && this.stamina > 2;
    if (this.sprinting) { speed = C.sprintSpeed; this.useStamina(CONFIG.stamina.sprintDrain * dt); }
    if (this.blocking) speed *= 0.38;
    if (this.holding) speed *= CONFIG.grab.holdSpeed;
    if (this.attack) speed *= this.attack.type === 'heavy' ? 0.28 : 0.55;
    if (this.recoverT > 0) speed *= 0.4;
    if (this.jumpWindT > 0) speed *= 0.9;

    const helpless = this.stun > 0 || this.tumble > 0 || this.heldBy || this.guardBreakT > 0;
    if (helpless) { mx = 0; mz = 0; }
    const M = CONFIG.mishap;
    if (this.stumble > 0 && !helpless) { // the legs have their own plans
      const k = M.stumble.speed / C.maxSpeed * (0.45 + 0.55 * Math.min(1, this.stumble / 0.3)), c = M.stumble.control;
      mx = this.stumbleX * k + mx * c; mz = this.stumbleZ * k + mz * c; speed = C.maxSpeed;
    } else if (this.teeter > 0) speed *= M.teeter.control;
    this.moveX = mx; this.moveZ = mz;

    let tx = mx * speed, tz = mz * speed;
    // Side gravity drags grounded characters; bracing (block) digs the heels in.
    if (this.grounded && !this.heldBy) {
      const S = CONFIG.gravity.side;
      const drift = S.groundDrift * (this.blocking ? S.blockResist : 1);
      tx += this.felt.x * drift; tz += this.felt.z * drift;
    } else if (grav.hole.w > 0 && !this.heldBy) grav.tug(this.body, C.mass, CONFIG.gravity.hole.air, dt);

    if (this.teeter > 0 && this.grounded) {
      const k = M.teeter.pull * Math.min(1, this.teeter / 0.7);
      tx += this.teeterX * k; tz += this.teeterZ * k;
    }

    let accel;
    if (this.tumble > 0) accel = this.grounded ? 5 * grav.multiplier : 0;
    else if (this.stun > 0 || this.guardBreakT > 0) accel = this.grounded ? C.staggerDecel * Math.max(0.5, grav.multiplier) : 0.4;
    else if (this.heldBy) accel = 0;
    else if (this.dashT > 0) accel = 0;
    else if (this.grounded) accel = moving ? C.groundAccel : C.groundDecel;
    else accel = moving ? C.groundAccel * C.airControl : C.airDrag;

    let dx = tx - this.vel.x, dz = tz - this.vel.z;
    const l = Math.hypot(dx, dz), max = accel * dt;
    if (l > max) { dx *= max / l; dz *= max / l; }
    if (accel > 0) this.push(dx, 0, dz);
    if (grav.rising && this.vel.y > CONFIG.gravity.flip.rise) this.push(0, CONFIG.gravity.flip.rise - this.vel.y, 0); // floating, not taking off
    // Carry the passenger along so holding someone does not stall the holder.
    if (this.holding) this.holding.push(dx, 0, dz);

    // --- facing intent ----------------------------------------------------
    if (!helpless && this.dashT <= 0 && this.stumble <= 0) {
      let want = null;
      if (this.attack) want = this.attack.yaw;
      else if (this.blocking && this.cmd.aim !== null) want = this.cmd.aim;
      else if (moving) want = yawOf(mx, mz);
      else if (this.cmd.aim !== null) want = this.cmd.aim;
      if (want !== null) {
        const rate = this.attack ? 26 : C.turnRate * (this.holding ? 0.6 : 1);
        this.facing = wrapAngle(this.facing + clamp(wrapAngle(want - this.facing), -rate * dt, rate * dt));
      }
    } else if (this.dashT > 0) this.facing = yawOf(this.dashDir.x, this.dashDir.z);
  }

  /** Active balance: steer angular velocity towards "upright + lean + facing". */
  _stepOrientation(dt) {
    const C = CONFIG.character;
    let strength = 1;
    if (this.tumble > 0) strength = 0;
    else if (this.heldBy) strength = 0.12;
    else if (this.fallEmitted) strength = 0.03;
    else if (this.stun > 0) strength = 0.3;
    else if (this.stumble > 0 || this.teeter > 0.12) strength = 0.45;
    else if (this.recoverT > 0) strength = 0.55;
    if (strength === 0) return;

    // Lean into acceleration, a little into speed, and away from side gravity.
    const g = this.felt;
    let lx = (this.moveX * C.maxSpeed - this.vel.x) * 0.045 + this.vel.x * 0.022 - g.x * 0.16;
    let lz = (this.moveZ * C.maxSpeed - this.vel.z) * 0.045 + this.vel.z * 0.022 - g.z * 0.16;
    if (this.stun > 0) { lx = this.vel.x * 0.05; lz = this.vel.z * 0.05; }
    if (this.stumble > 0) { lx = this.vel.x * 0.11; lz = this.vel.z * 0.11; }
    if (this.teeter > 0.12) { // over, back, over, back
      const s = 0.12 + 0.3 * Math.sin(this.teeter * 13);
      lx += this.teeterX * s; lz += this.teeterZ * s;
    }
    if (this.hanging) lx = lz = 0;
    const ll = Math.hypot(lx, lz), cap = this.stun > 0 || this.stumble > 0 || this.teeter > 0.12 ? 0.5 : C.leanAmount;
    if (ll > cap) { lx *= cap / ll; lz *= cap / ll; }
    const ang = Math.min(ll, cap);
    let tilt = { x: 0, y: 0, z: 0, w: 1 };
    if (ang > 0.001) {
      const s = Math.sin(ang / 2) / Math.hypot(lx, lz);
      tilt = { x: lz * s, y: 0, z: -lx * s, w: Math.cos(ang / 2) };
    }
    const yaw = { x: 0, y: Math.sin(this.facing / 2), z: 0, w: Math.cos(this.facing / 2) };
    const target = quatMul(tilt, yaw);
    const r = this.rot;
    const d = quatMul(target, { x: -r.x, y: -r.y, z: -r.z, w: r.w });
    if (d.w < 0) { d.x = -d.x; d.y = -d.y; d.z = -d.z; d.w = -d.w; }
    const s = Math.hypot(d.x, d.y, d.z);
    const angle = 2 * Math.atan2(s, d.w);
    const k = s > 1e-5 ? Math.min(angle * C.uprightGain, 15) / s : 0;
    const w = this.body.angvel();
    const blend = 1 - Math.exp(-C.uprightStrength * strength * dt);
    this.body.setAngvel({
      x: w.x + (d.x * k - w.x) * blend,
      y: w.y + (d.y * k - w.y) * blend,
      z: w.z + (d.z * k - w.z) * blend,
    }, true);
  }

  _stepResources(dt) {
    const B = CONFIG.balance, S = CONFIG.stamina;
    this.balanceT += dt;
    if (this.balanceT > B.regenDelay && !this.sim.suddenDeath) this.balance = Math.min(B.max, this.balance + B.regenRate * dt);
    if (this.blocking) this.useStamina(S.blockDrain * dt);
    this.staminaT += dt;
    if (this.staminaT > S.regenDelay) this.stamina = Math.min(S.max, this.stamina + S.regenRate * dt);
  }

  useStamina(n) {
    this.stamina = Math.max(0, this.stamina - n);
    this.staminaT = 0;
  }

  _deriveState() {
    let s = STATE.IDLE;
    if (this.hanging) s = STATE.HANGING;
    else if (this.rescue >= 0) s = STATE.RESCUING;
    else if (this.fallEmitted) s = STATE.FALLING;
    else if (this.heldBy) s = STATE.GRABBED;
    else if (this.tumble > 0) s = STATE.THROWN;
    else if (this.stun > 0 || this.guardBreakT > 0) s = STATE.STAGGERED;
    else if (this.stumble > 0) s = STATE.STUMBLING;
    else if (this.attack) s = this.attack.phase;
    else if (this.recoverT > 0) s = STATE.RECOVERING;
    else if (this.dashT > 0) s = STATE.DASHING;
    else if (this.blocking) s = STATE.BLOCKING;
    else if (this.teeter > 0.12) s = STATE.TEETERING;
    this.state = s;
  }

  get edge() { return edgeDistance(this.pos.x, this.pos.z, this.sim.roof); }
}
