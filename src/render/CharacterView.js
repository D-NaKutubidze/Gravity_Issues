import * as THREE from 'three';
import { edgeDistance } from '../sim/arenaLayout.js';
import { ROOF } from './liveRoof.js';
import { clamp, lerp } from '../sim/math.js';
import { buildCharacter } from './CharacterModel.js';
import { MOUTH } from './faceAtlas.js';
import { Ragdoll } from './Ragdoll.js';
import { DANCES } from './dances.js';

const V = () => new THREE.Vector3();
const tmp = V(), tmp2 = V(), tmp3 = V(), ctrl = V(), shoulder = V(), UP = V().set(0, 1, 0), Z = V().set(0, 0, 1);
const q1 = new THREE.Quaternion(), qi = new THREE.Quaternion(), m4 = new THREE.Matrix4(), e1 = new THREE.Euler();
const X = V(), Y = V(), inv = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), local = V(), DOWN = { x: 0, y: -18, z: 0 };

/** Damped springs give every limb follow-through, overlap and overshoot for free. */
class Springs {
  constructor(n) { this.x = new Float32Array(n); this.v = new Float32Array(n); this.to = new Float32Array(n); }
  step(i, count, k, zeta, dt) {
    const c = 2 * zeta * Math.sqrt(k);
    const sub = Math.max(1, Math.ceil(dt * 150)), h = dt / sub;
    for (let s = 0; s < sub; s++) for (let j = i; j < i + count; j++) {
      this.v[j] += (k * (this.to[j] - this.x[j]) - c * this.v[j]) * h;
      this.x[j] += this.v[j] * h;
    }
  }
  snap() { this.x.set(this.to); this.v.fill(0); }
}
// Spring slots
const GL = 0, GR = 3, FL = 6, FR = 9, TWIST = 12, PITCH = 13, ROLL = 14, BOB = 15, SQUASH = 16, GS_L = 17, GS_R = 18, COUNT = 19;
const PART = { GL, GR, FL, FR, TWIST, PITCH, ROLL, BOB, SQUASH, GS_L, GS_R };

/** mouth, eye scale, pupil scale, lid 0..1, lid slant, brow height, brow angle */
const FACES = {
  neutral:   [MOUTH.SMILE, 1, 1, 0.12, 0, 0, 0],
  confident: [MOUTH.SMIRK, 1, 1, 0.3, 0.1, 0.1, 0.18],
  angry:     [MOUTH.TEETH, 1, 0.9, 0.34, 0.34, -0.35, 0.42],
  surprised: [MOUTH.OH, 1.14, 0.8, 0, 0, 0.45, -0.2],
  scared:    [MOUTH.SCREAM, 1.24, 0.72, 0, 0, 0.6, -0.42],
  dizzy:     [MOUTH.DIZZY, 1.1, 1, 0, 0, 0.35, -0.3],
  victorious:[MOUTH.LAUGH, 1.02, 1.1, 0.1, -0.1, 0.4, -0.12],
  pain:      [MOUTH.PAIN, 0.9, 0.8, 0.62, 0.2, -0.2, 0.3],
  worried:   [MOUTH.OH, 1.1, 0.85, 0, 0, 0.4, -0.45],
  strain:    [MOUTH.TEETH, 1.16, 0.6, 0.05, 0.2, 0.2, -0.5],
};
const REST = { bonk: 'neutral', bruiser: 'angry', bubble: 'victorious', zip: 'confident' };
/**
 * How each of them moves. Only the picture: the rules treat everybody alike.
 * loose   how much the soft body wobbles by itself
 * spring  damping, and `firm` stiffness, of squash and stretch: a heavy one sinks deep and takes its time, a light one snaps back
 * crouch  how low they go to jump, land and wind up         rise  seconds to straighten up again
 * step    how hard every footfall presses the body down      snap  how sharply they pull back after a punch or a landing
 */
const PERSONA = {
  bonk:    { bob: 3.2, amp: 0.022, sway: 0.06, guard: [0.66, -0.14, 0.36], pitch: 0, loose: 0.32, spring: 0.27, firm: 320, crouch: 1, rise: 0.2, step: 0.025, snap: 0.2 },
  bruiser: { bob: 2.1, amp: 0.016, sway: 0.025, guard: [0.66, -0.3, 0.46], pitch: 0.1, loose: 0.08, spring: 0.62, firm: 150, crouch: 2.1, rise: 0.6, step: 0.11, snap: 0 },
  bubble:  { bob: 4.4, amp: 0.048, sway: 0.11, guard: [0.72, -0.08, 0.32], pitch: -0.03, loose: 0.5, spring: 0.17, firm: 280, crouch: 1.3, rise: 0.26, step: 0.05, snap: 0.3 },
  zip:     { bob: 6.4, amp: 0.024, sway: 0.05, guard: [0.46, -0.08, 0.5], pitch: 0.08, loose: 0.12, spring: 0.34, firm: 640, crouch: 0.6, rise: 0.09, step: 0, snap: 1 },
};

export class CharacterView {
  constructor(id) {
    this.id = id;
    this.m = buildCharacter(id);
    this.root = this.m.root;
    this.p = PERSONA[id];
    this.sp = new Springs(COUNT);
    this.pos = V(); this.quat = new THREE.Quaternion(); this.err = V();
    this.lastVel = V(); this.acc = V();
    this.rag = new Ragdoll(); this.muscle = [1, 1, 1, 1]; this.capsule = { pos: V(), up: V(), half: 0.34, r: 0.4 };
    this.gravity = DOWN;
    this.reset();
  }

  reset() {
    this.phase = Math.random() * 6; this.seed = Math.random() * 10;
    this.freezeT = 0; this.flashT = 0; this.painT = 0; this.blinkT = 1 + Math.random() * 3; this.blink = 0;
    this.hand = 1; this.punchHand = 1; this.lastAttack = null; this.happyT = 0;
    this.look = { x: 0, y: 0 }; this.face = [...FACES[REST[this.id]]];
    this.err.set(0, 0, 0); this.lastVel.set(0, 0, 0); this.first = true;
    /** Dances: their own clock, what they do to the whole body, and the face that goes with it. */
    this.emoteT = 0; this.move = { hop: 0, x: 0, yaw: 0, stiff: 300 }; this.danceFace = 'victorious';
    /** Heading to turn to for the audience, or null to face where the simulation says. */
    this.turnTo = null; this.turned = 0;
    this.emote = null; this.act = null; this.pop = 0; this.popV = 0; this.airT = 0; this.landT = 0; this.sink = 0; this.backT = 0;
    this.rag.reset(); this.m.jelly.reset();
    this.root.visible = true;
  }

  // --- event reactions -----------------------------------------------------
  hitStop(ms) { this.freezeT = Math.max(this.freezeT, ms / 1000); }
  /** @param at {x, y, z, dx, dz} where the blow landed and which way it went, world space */
  onHit(power, blocked, at = null) {
    this.sp.v[SQUASH] -= clamp(power * 0.62, 1, 7.5) * (blocked ? 0.4 : 1);
    if (!blocked) { this.flashT = 0.07; this.painT = clamp(power * 0.07, 0.3, 0.9); this.popV += clamp(power * 1.5, 3, 15); }
    if (!at || at.dx === undefined) return;
    const k = blocked ? 0.35 : 1, J = this.m.jelly;
    inv.copy(this.quat).invert();
    local.set(at.dx, 0, at.dz).applyQuaternion(inv);
    // the glove sinks in where it hits; the head whips after it
    tmp.set(at.x - this.pos.x, clamp(at.y - this.pos.y, -0.2, 0.55), at.z - this.pos.z).applyQuaternion(inv);
    const flat = Math.hypot(tmp.x, tmp.z) || 1; tmp.x *= 0.47 / flat; tmp.z *= 0.47 / flat;
    if (tmp.x * local.x + tmp.z * local.z > 0) { tmp.x = -local.x * 0.47; tmp.z = -local.z * 0.47; } // always on the side it came from
    tmp2.copy(local); tmp2.y = 0.12;
    J.dent(tmp, tmp2.normalize(), clamp(0.09 + power * 0.026, 0.1, 0.34) * k);
    J.whip(-local.x * power * 0.42 * k, -local.z * power * 0.42 * k);
    tmp.set(at.x, at.y, at.z);
    this.rag.knock(tmp, at.dx * power * 1.15 * k, power * 0.4 * k, at.dz * power * 1.15 * k, blocked ? 0.08 : clamp(power * 0.05, 0.14, 0.55));
  }
  /** Fingers under somebody's shoe. */
  onStomp() { this.painT = 0.5; this.popV += 14; this.sp.v[SQUASH] -= 3; this.m.jelly.whip(0, 2.5); }
  onTrip(dx, dz) {
    inv.copy(this.quat).invert(); local.set(dx, 0, dz).applyQuaternion(inv);
    this.popV += 9; this.m.jelly.whip(local.x * 3.2, local.z * 3.2); tmp.copy(this.pos); tmp.y -= 0.7;
    this.rag.knock(tmp, -dx * 4, 1.5, -dz * 4, 0.3);
  }
  onLand(speed) {
    this.sp.v[SQUASH] -= clamp(speed * 0.5, 0, 8) * Math.sqrt(this.p.crouch); this.sink = Math.max(this.sink, clamp(speed / 11, 0.25, 1)); this.backT = 0.16; if (speed > 6) { this.landT = 0.12; this.popV += speed * 0.5; }
    tmp.set(0, -0.5, 0); tmp2.set(0, 1, 0); if (speed > 9) this.m.jelly.dent(tmp, tmp2, 0.16);
  }
  onJump() { this.sp.v[SQUASH] += 3.2; this.sink = 0; }

  /**
   * Our punch has just counted. The rules measure a volume, the eye looks at the
   * glove: put it where it belongs, on the other one's belly, before the picture freezes.
   * @param o the view of whoever was hit
   */
  onConnect(o, heavy) {
    const o0 = this.hand > 0 ? GR : GL, x = this.sp.x, v = this.sp.v, size = 0.25 * (this.m.look.glove ?? 1) * Math.max(1, x[this.hand > 0 ? GS_R : GS_L]);
    tmp.copy(o.pos).sub(this.pos); const y = clamp(tmp.y, -0.35, 0.35) + 0.14; tmp.y = 0; const d = tmp.length(); if (d < 0.2 || d > 2.6) return;
    const reach = Math.max(0.5, d - o.radiusAt(y - tmp2.copy(o.pos).sub(this.pos).y) - size * 0.4);
    tmp.multiplyScalar(reach / d); tmp.y = y; inv.copy(this.quat).invert(); tmp.applyQuaternion(inv);
    x[o0] = tmp.x; x[o0 + 1] = tmp.y; x[o0 + 2] = tmp.z; v[o0] = v[o0 + 1] = 0; v[o0 + 2] = heavy ? 5 : 2.5;
    x[TWIST] = this.sp.to[TWIST]; x[PITCH] = this.sp.to[PITCH];
    if (heavy) this.sink = Math.max(this.sink, 0.7); this.backT = heavy ? 0.24 : 0.14;
  }
  /** How thick the body is at a height above its middle. */
  radiusAt(y) { const P = this.m.look.profile; for (let i = 1; i < P.length; i++) if (P[i][1] >= y) { const a = P[i - 1], b = P[i]; return a[0] + (b[0] - a[0]) * clamp((y - a[1]) / (b[1] - a[1] || 1), 0, 1); } return 0.2; }

  /**
   * @param c       a sim Character, or anything with the same readable fields
   * @param alpha   interpolation factor between the last two physics ticks
   */
  update(c, alpha, dt, time, others) {
    this.others = others;
    const M = this.m, S = this.sp, T = S.to;
    // --- root transform: interpolated physics + hit-stop --------------------
    tmp.set(lerp(c.prevPos.x, c.pos.x, alpha), lerp(c.prevPos.y, c.pos.y, alpha), lerp(c.prevPos.z, c.pos.z, alpha));
    q1.set(c.prevRot.x, c.prevRot.y, c.prevRot.z, c.prevRot.w).slerp(qi.set(c.rot.x, c.rot.y, c.rot.z, c.rot.w), alpha);
    let jx = 0; const real = dt;
    if (this.freezeT > 0) {
      // Only the picture freezes. The simulation never stops; we catch up afterwards.
      this.freezeT -= dt;
      this.err.copy(this.pos).sub(tmp);
      if (this.err.lengthSq() > 9) this.err.set(0, 0, 0);
      jx = Math.sin(time * 190) * 0.028;
      dt = 0.0001;
    } else {
      this.err.multiplyScalar(Math.exp(-dt * 26));
      this.pos.copy(tmp).add(this.err);
      this.quat.copy(q1);
      this.turned = this.turnTo === null ? 0 : Math.min(1, this.turned + dt * 4);
      if (this.turned) this.quat.slerp(qa.setFromAxisAngle(UP, this.turnTo), this.turned * this.turned * (3 - 2 * this.turned));
      if (this.emote === 'victory') { const D = this.move; this.pos.x += D.x; this.pos.y += D.hop; if (D.yaw) this.quat.multiply(qa.setFromAxisAngle(UP, D.yaw)); }
    }
    if (this.emote === 'victory') this.emoteT += dt; else { this.emoteT = 0; this.move.hop = this.move.x = this.move.yaw = 0; }
    this.root.position.copy(this.pos); this.root.position.x += jx;
    this.root.quaternion.copy(this.quat);

    // --- local acceleration -> floppy limbs ---------------------------------
    tmp.set(c.vel.x, c.vel.y, c.vel.z);
    if (this.first) this.lastVel.copy(tmp);
    tmp2.copy(tmp).sub(this.lastVel).multiplyScalar(1 / Math.max(dt, 1 / 240)); this.lastVel.copy(tmp);
    qi.copy(this.quat).invert();
    this.acc.lerp(tmp2.applyQuaternion(qi).clampLength(0, 60), 1 - Math.exp(-dt * 18));
    this.airT = c.grounded ? 0 : this.airT + dt; this.landT = Math.max(0, this.landT - dt); this.backT = Math.max(0, this.backT - dt); this.sink = Math.max(0, this.sink - dt / this.p.rise);
    const speed = Math.hypot(c.vel.x, c.vel.z);
    const localVel = tmp3.copy(tmp).applyQuaternion(qi);

    this._pose(c, speed, localVel, time, dt);
    if (this.first) { S.snap(); this.first = false; }

    // Overlapping action: hands and feet drag behind the body.
    const lag = this.stiff > 500 ? 0.002 : 0.006;
    for (const o of [GL, GR]) { T[o] -= this.acc.x * lag; T[o + 1] -= this.acc.y * lag * 0.7; T[o + 2] -= this.acc.z * lag; }
    S.step(GL, 6, this.stiff, this.damp, dt);
    S.step(FL, 6, this.footStiff, 0.7, dt);
    S.step(TWIST, 3, this.stiff * 0.7, 0.55, dt);
    S.step(BOB, 1, 200, 0.7, dt);
    S.step(SQUASH, 1, this.p.firm, this.p.spring, dt);
    S.step(GS_L, 2, 420, 0.45, dt);
    const loose = c.state === 'thrown' || c.state === 'staggered' || c.state === 'falling' ? 1 : c.state === 'stumbling' || c.state === 'grabbed' ? 0.6 : this.p.loose;
    // Rubber keeps moving while the picture holds its breath: that is when everybody is looking.
    const soft = dt < real ? real * 0.45 : dt;
    M.jelly.step(soft, this.acc.x, this.acc.z, loose);
    const pn = Math.max(1, Math.ceil(soft * 120)), ph = soft / pn; for (let i = 0; i < pn; i++) { this.popV += (-420 * this.pop - 13 * this.popV) * ph; this.pop += this.popV * ph; }

    this._apply(c, dt);
    this._face(c, dt, time, others, speed);
    const flash = this.flashT > 0 ? 0.7 * this.flashT / 0.07 : 0; this.flashT = Math.max(0, this.flashT - real);
    const prot = c.protectT > 0 ? (Math.sin(time * 26) * 0.5 + 0.5) * 0.45 : 0;
    M.mat.userData.uniforms.uFlash.value = Math.max(flash, prot);
  }

  _pose(c, speed, lv, time, dt) {
    const T = this.sp.to, P = this.p, t = time + this.seed;
    const st = c.state, a = c.attack;
    const gun = (o, x, y, z) => { T[o] = x; T[o + 1] = y; T[o + 2] = z; };
    this.stiff = 260; this.damp = 0.5; this.footStiff = 520;
    T[SQUASH] = 0; T[GS_L] = T[GS_R] = 1; T[BOB] = 0;
    T[TWIST] = 0; T[PITCH] = P.pitch; T[ROLL] = 0;
    gun(FL, -0.2, -0.6, 0.02); gun(FR, 0.2, -0.6, 0.02);
    const [gx, gy, gz] = P.guard;

    const flail = (amp, f) => {
      gun(GL, -0.62 + Math.sin(t * f) * 0.16 * amp, 0.42 + Math.sin(t * f * 1.3) * 0.3 * amp, Math.cos(t * f * 0.9) * 0.36 * amp);
      gun(GR, 0.62 + Math.sin(t * f * 1.1 + 2) * 0.16 * amp, 0.42 + Math.cos(t * f * 1.2) * 0.3 * amp, Math.sin(t * f + 1) * 0.36 * amp);
      gun(FL, -0.28, -0.56 + Math.sin(t * f * 1.1) * 0.1, Math.sin(t * f * 0.8) * 0.34 * amp);
      gun(FR, 0.28, -0.56 + Math.cos(t * f) * 0.1, -Math.sin(t * f * 0.8) * 0.34 * amp);
    };

    /** Muscle strength: arms, legs. Everything below 1 leaves the rest to physics. */
    const mus = (arms, legs = arms) => { const m = this.muscle; m[0] = m[1] = arms; m[2] = m[3] = legs; };
    mus(1);
    if (this.emote) { this._emotePose(this.emote, t, gun, T, mus); return; }
    if (this.act) { this._plungePose(this.act, t, gun, T, mus, flail); return; }
    if (st === 'hanging') { this._hangPose(c, t, gun, T, mus); return; }
    if (st === 'rescuing') { this._pullPose(c, t, gun, T, mus); return; }
    if (c.reachT > 0) { this._reachPose(c, t, gun, T, mus); return; }
    if (st === 'falling') { this._airPose(c, t, gun, T, lv); mus(0.62, 0.7); this.stiff = 260; this.footStiff = 420; T[SQUASH] = 0.12; return; }
    if (st === 'thrown') { // mostly luggage, with short fits of panic
      const panic = Math.max(0, Math.sin(t * 5.3)) ** 2; flail(1, 15); this.stiff = 150; this.damp = 0.35; this.footStiff = 160; T[SQUASH] = 0.1; mus(0.06 + panic * 0.24, 0.05 + panic * 0.18); return;
    }
    if (st === 'grabbed') { flail(0.9, 19); this.stiff = 200; this.footStiff = 220; T[ROLL] = Math.sin(t * 17) * 0.2; mus(0.5, 0.42); return; }
    if (st === 'stumbling') { // one foot after the other, always a little late
      const s = Math.sin(t * 16), k = Math.cos(t * 16), dir = lv.z < -0.3 ? -1 : 1, w = t * 14;
      gun(FL, -0.24 + s * 0.06, -0.6 + Math.max(0, k) * 0.34, s * 0.52 * dir); gun(FR, 0.24 + s * 0.06, -0.6 + Math.max(0, -k) * 0.34, -s * 0.52 * dir);
      gun(GL, -0.6, 0.3 + Math.sin(w) * 0.42, Math.cos(w) * 0.44); gun(GR, 0.6, 0.3 + Math.sin(w + 2.1) * 0.42, Math.cos(w + 2.1) * 0.44);
      T[PITCH] = 0.34 * dir + s * 0.12; T[ROLL] = k * 0.24; T[TWIST] = s * 0.3; T[BOB] = Math.abs(k) * 0.08;
      this.stiff = 260; this.footStiff = 800; mus(0.55, 0.92); return;
    }
    if (st === 'teetering') { this._teeterPose(c, t, gun, T); mus(0.72, 0.9); return; }
    if (st === 'staggered') {
      gun(GL, -0.58, 0.2 + Math.sin(t * 11) * 0.16, 0.12); gun(GR, 0.58, 0.2 - Math.sin(t * 11) * 0.16, 0.12);
      this.stiff = 130; this.damp = 0.3; mus(0.2, 0.72);
      T[ROLL] = Math.sin(t * 9) * 0.16; T[PITCH] = -0.18;
      const s = Math.sin(t * 13) * 0.14; gun(FL, -0.24, -0.6 + Math.max(0, s), s); gun(FR, 0.24, -0.6 + Math.max(0, -s), -s);
      return;
    }

    // --- locomotion base -----------------------------------------------------
    if (c.grounded) {
      const run = clamp(speed / 6.5, 0, 1.4);
      this.phase += dt * (3.5 + speed * 2.15) * (run > 0.06 ? 1 : 0);
      if (run > 0.06) {
        const dir = lv.z < -0.5 ? -1 : 1, s = Math.sin(this.phase), k = Math.cos(this.phase);
        const side = clamp(lv.x / 6.5, -1, 1);
        const stride = 0.36 * Math.min(1, run * 1.25) * dir;
        gun(FL, -0.17 + s * side * 0.22, -0.6 + Math.max(0, k * dir) * 0.24 * run, s * stride + 0.02);
        gun(FR, 0.17 - s * side * 0.22, -0.6 + Math.max(0, -k * dir) * 0.24 * run, -s * stride + 0.02);
        gun(GL, -0.64, -0.06 + Math.abs(s) * 0.08, 0.2 - s * 0.36 * run);
        gun(GR, 0.64, -0.06 + Math.abs(s) * 0.08, 0.2 + s * 0.36 * run);
        T[BOB] = Math.abs(k) * 0.075 * run; T[SQUASH] = -P.step * (1 - Math.abs(k)) * Math.min(1, run); T[TWIST] = s * 0.2 * run; T[ROLL] = k * 0.09 * run; T[PITCH] = P.pitch + 0.12 * run;
        this.stiff = 380; this.footStiff = 1100;
        if (c.sprinting) { gun(GL, -0.45, 0.02, -0.5); gun(GR, 0.45, 0.02, -0.5); T[PITCH] = 0.38; }
      } else {
        const b = Math.sin(t * P.bob);
        gun(GL, -gx, gy + b * 0.035, gz); gun(GR, gx, gy - Math.sin(t * P.bob + 0.6) * 0.035, gz);
        T[SQUASH] = b * P.amp; T[ROLL] = Math.sin(t * P.bob * 0.5) * P.sway;
        if (this.id === 'zip') { const h = Math.abs(Math.sin(t * 5)) * 0.07; T[BOB] = h; T[FL + 1] += h * 0.8 * (b > 0 ? 1 : 0); T[FR + 1] += h * 0.8 * (b > 0 ? 0 : 1); }
        if (this.id === 'bruiser') T[TWIST] = Math.sin(t * 1.1) * 0.12;
      }
      const edge = edgeDistance(c.pos.x, c.pos.z, ROOF);
      if (this.nearEdge = edge < 0.62 && !a) { // whoa-whoa-whoa
        const w = t * 17;
        gun(GL, -0.6, 0.25 + Math.sin(w) * 0.34, Math.cos(w) * 0.34); gun(GR, 0.6, 0.25 + Math.sin(w + 2.5) * 0.34, Math.cos(w + 2.5) * 0.34);
        T[ROLL] += Math.sin(t * 8) * 0.13; T[PITCH] = -0.2;
      }
      if (c.jumpWindT > 0) { T[SQUASH] = -0.3 * Math.sqrt(P.crouch); gun(GL, -0.45, -0.25, -0.3); gun(GR, 0.45, -0.25, -0.3); }
    } else {
      this.nearEdge = false;
      const up = c.vel.y > 0;
      const k = clamp(-c.vel.y / 9, 0, 1);
      gun(GL, -0.6, up ? -0.1 : 0.2 + k * 0.4 + Math.sin(t * 16) * 0.1 * k, 0.1); gun(GR, 0.6, up ? -0.1 : 0.2 + k * 0.4 + Math.cos(t * 16) * 0.1 * k, 0.1);
      gun(FL, -0.2, up ? -0.46 : -0.58, up ? 0.2 : 0.12); gun(FR, 0.2, up ? -0.55 : -0.62, up ? -0.18 : -0.06);
      if (st !== 'dashing' && !a) {
        mus(0.62, 0.55);
        if (edgeDistance(c.pos.x, c.pos.z, ROOF) < 0) { this._airPose(c, t, gun, T, lv); mus(0.75, 0.8); } // no floor left: run anyway
        else if (this.airT > 0.75) flail(k * 0.8, 13);
      }
      T[SQUASH] = up ? 0.1 : 0.06;
      this.footStiff = 260;
    }

    // Knees: down with the weight, up again at one's own pace. Or straight back, for those in a hurry.
    if (c.grounded && this.sink > 0) { const w = this.sink * this.sink * (3 - 2 * this.sink); T[SQUASH] -= 0.085 * w * P.crouch; T[BOB] -= 0.03 * w * P.crouch; }
    if (this.backT > 0 && P.snap) { T[PITCH] -= 0.42 * P.snap; T[BOB] += 0.05 * P.snap; }

    // --- actions on top --------------------------------------------------------
    if (st === 'dashing') { gun(GL, -0.42, 0.05, -0.55); gun(GR, 0.42, 0.05, -0.55); T[PITCH] = 0.5; T[SQUASH] = 0.14; this.stiff = 600; gun(FL, -0.18, -0.5, -0.35); gun(FR, 0.18, -0.55, -0.15); }
    if (st === 'recovering') { T[SQUASH] = -0.14; T[ROLL] = Math.sin(t * 14) * 0.1; mus(0.45, 0.85); }
    if (this.landT > 0) { this.muscle[2] *= 0.35; this.muscle[3] *= 0.35; this.muscle[0] *= 0.5; this.muscle[1] *= 0.5; }
    if (c.blocking) {
      gun(GL, -0.17, 0.3, 0.62); gun(GR, 0.17, 0.27, 0.6); T[PITCH] = 0.16; T[SQUASH] = -0.07; T[GS_L] = T[GS_R] = 1.22; this.stiff = 700; this.damp = 0.75;
      gun(FL, -0.27, -0.6, 0.12); gun(FR, 0.27, -0.6, -0.12);
    }
    if (c.holding) { gun(GL, -0.34, 0.24, 0.78); gun(GR, 0.34, 0.24, 0.78); T[PITCH] = -0.16; this.stiff = 600; }
    if (a) this._attackPose(a, gun, T, t);
  }

  /** Running on nothing while the arms swim for the roof. */
  _airPose(c, t, gun, T, lv) {
    // which way is home, seen from inside the body
    const ox = Math.max(0, ROOF.x0 - c.pos.x) - Math.max(0, c.pos.x - ROOF.x1), oz = Math.max(0, ROOF.z0 - c.pos.z) - Math.max(0, c.pos.z - ROOF.z1);
    tmp.set(ox, 0, oz); if (tmp.lengthSq() < 1e-4) tmp.set(0, 0, 1); inv.copy(this.quat).invert(); tmp.normalize().applyQuaternion(inv);
    const hx = clamp(tmp.x, -0.8, 0.8), hz = clamp(tmp.z, -0.8, 0.8), w = t * 13, s = t * 24;
    for (const [o, side, ph] of [[GL, -1, 0], [GR, 1, Math.PI]]) { const q = w + ph, r = 0.5 + Math.cos(q) * 0.5; gun(o, side * 0.44 + hx * (0.25 + r * 0.5), 0.46 + Math.sin(q) * 0.42, hz * (0.2 + r * 0.65) + (1 - Math.abs(hz)) * 0.1); }
    gun(FL, -0.2, -0.52 + Math.max(0, Math.cos(s)) * 0.26, Math.sin(s) * 0.5); gun(FR, 0.2, -0.52 + Math.max(0, -Math.cos(s)) * 0.26, -Math.sin(s) * 0.5);
    T[PITCH] = -0.12 + hz * 0.3; T[ROLL] = -hx * 0.3 + Math.sin(w) * 0.14; T[TWIST] = Math.sin(w) * 0.3;
  }

  /** Toes over the edge: lean out, lean back, propeller arms, one leg in the air. */
  _teeterPose(c, t, gun, T) {
    tmp.set(c.teeterX, 0, c.teeterZ); inv.copy(this.quat).invert(); tmp.applyQuaternion(inv);
    const s = Math.sin(c.teeter * 13), w = t * 19, k = clamp(c.teeter, 0, 1), foot = s > 0;
    gun(GL, -0.62 - tmp.x * 0.2, 0.34 + Math.sin(w) * 0.44, Math.cos(w) * 0.48 - tmp.z * 0.2); gun(GR, 0.62 - tmp.x * 0.2, 0.34 + Math.sin(w + 2.6) * 0.44, Math.cos(w + 2.6) * 0.48 - tmp.z * 0.2);
    gun(FL, -0.2 - (foot ? tmp.x * 0.5 * k : 0), foot ? -0.4 : -0.6, foot ? -tmp.z * 0.6 * k : 0.02); gun(FR, 0.2 - (foot ? 0 : tmp.x * 0.5 * k), foot ? -0.6 : -0.4, foot ? 0.02 : -tmp.z * 0.6 * k);
    T[PITCH] = tmp.z * (0.1 + s * 0.42 * k); T[ROLL] = -tmp.x * (0.1 + s * 0.42 * k); T[SQUASH] = s * 0.08;
    this.stiff = 420; this.footStiff = 700; this.nearEdge = true;
  }

  /** Hands nailed to the edge, everything else dangles. Below a third of the grip, one hand gives up now and then. */
  _hangPose(c, t, gun, T, mus) {
    const k = c.gripMax > 0 ? c.grip / c.gripMax : 1, L = this.rag.limbs, up = c.climb > 0 ? clamp(c.climb / 0.5, 0, 1) : 0, kick = Math.sin(t * (up ? 22 : 7));
    gun(FL, -0.2, -0.62 + Math.max(0, kick) * 0.2, 0.05 + kick * 0.34); gun(FR, 0.2, -0.62 + Math.max(0, -kick) * 0.2, 0.05 - kick * 0.34);
    mus(1, up ? 0.7 : 0.16 + 0.3 * Math.max(0, Math.sin(t * 2.3)) ** 6);
    const savior = c.savior >= 0 ? this.others?.[c.savior] : null;
    if (savior) { // carried by somebody else's arms
      for (const [i, slot, l] of [[-1, GL, 0], [1, GR, 1]]) { this._handshake(savior.pos, c.pos, i, tmp); gun(slot, tmp.x, tmp.y, tmp.z); L[l].pinned = false; }
      T[SQUASH] = 0.2; T[ROLL] = Math.sin(t * 5) * 0.12; T[PITCH] = -0.1; this.stiff = 1500; this.damp = 0.75; this.footStiff = 300; this.nearEdge = true; return;
    }
    this.slack = c.hands < 2 ? 1 : up > 0.72 || (k < 0.34 && Math.sin(t * 6.1) > 0.35) ? (Math.sin(t * 1.9) > 0 ? 0 : 1) : -1;
    for (const i of [0, 1]) { // world positions on the edge, seen from inside the body
      const side = i ? 1 : -1, free = this.slack === i && up < 0.72;
      const tx = -c.hangZ * side * 0.27, tz = c.hangX * side * 0.27; // along the edge, left hand on the left
      tmp.set(c.hangX ? (c.hangX > 0 ? ROOF.x1 : ROOF.x0) - c.hangX * 0.07 : this.pos.x + tx, 0.1, c.hangZ ? (c.hangZ > 0 ? ROOF.z1 : ROOF.z0) - c.hangZ * 0.07 : this.pos.z + tz);
      if (c.hangX) tmp.z = this.pos.z + tz; tmp.sub(this.pos).applyQuaternion(inv.copy(this.quat).invert());
      if (free) { tmp.set(side * 0.62, 0.36 + Math.sin(t * 21) * 0.3, 0.1 + Math.cos(t * 19) * 0.3); }
      const o = i ? GR : GL; T[o] = tmp.x; T[o + 1] = tmp.y; T[o + 2] = tmp.z;
      if (!free) { this.sp.x[o] = tmp.x; this.sp.x[o + 1] = tmp.y; this.sp.x[o + 2] = tmp.z; this.sp.v[o] = this.sp.v[o + 1] = this.sp.v[o + 2] = 0; } // no lag: they hold on for dear life
      L[i].pinned = !free;
    }
    T[PITCH] = up ? 0.2 : Math.sin(t * 2.1) * 0.1; T[ROLL] = Math.sin(t * 2.7) * 0.12 + (k < 0.34 ? Math.sin(t * 23) * 0.05 : 0); T[SQUASH] = up ? -0.12 : 0.16;
    this.stiff = 500; this.footStiff = 240; this.nearEdge = true;
  }

  /** One arm as long as it gets, and all of the hope. */
  _reachPose(c, t, gun, T, mus) {
    tmp.set(Math.max(0, ROOF.x0 - c.pos.x) - Math.max(0, c.pos.x - ROOF.x1), 0, Math.max(0, ROOF.z0 - c.pos.z) - Math.max(0, c.pos.z - ROOF.z1));
    if (tmp.lengthSq() < 1e-4) tmp.set(0, 0, 1); tmp.normalize().multiplyScalar(0.92); tmp.y = 0.86; tmp.applyQuaternion(inv.copy(this.quat).invert());
    const right = tmp.x >= 0, s = Math.sin(t * 30);
    gun(right ? GR : GL, tmp.x, tmp.y, tmp.z); gun(right ? GL : GR, right ? -0.62 : 0.62, 0.1 + s * 0.2, -0.2); T[right ? GS_R : GS_L] = 1.5;
    gun(FL, -0.2, -0.62 + Math.max(0, s) * 0.2, s * 0.4); gun(FR, 0.2, -0.62 + Math.max(0, -s) * 0.2, -s * 0.4); T[SQUASH] = 0.26; T[ROLL] = right ? -0.3 : 0.3; mus(1, 0.6); this.stiff = 1700; this.damp = 0.7;
  }

  /** Where the hands of helper and helped meet, seen from inside this body. */
  _handshake(top, foot, side, out) {
    out.set(top.x + (foot.x - top.x) * 0.52, Math.max(0.12, foot.y + 0.92), top.z + (foot.z - top.z) * 0.52);
    const l = Math.hypot(foot.x - top.x, foot.z - top.z) || 1; out.x += -(foot.z - top.z) / l * side * 0.17; out.z += (foot.x - top.x) / l * side * 0.17;
    return out.sub(this.pos).applyQuaternion(inv.copy(this.quat).invert());
  }

  /** On one knee, both hands down, face in all colours. */
  _pullPose(c, t, gun, T, mus) {
    const o = this.others?.[c.rescue], k = clamp(c.pullT, 0, 1), shake = Math.sin(t * 46) * (0.012 + c.strain * 0.06), slip = clamp(c.strain, 0, 1);
    if (o) for (const [i, slot] of [[1, GL], [-1, GR]]) { this._handshake(c.pos, o.pos, i, tmp); gun(slot, tmp.x + shake, tmp.y, tmp.z); } else { gun(GL, -0.2, -0.3, 0.8); gun(GR, 0.2, -0.3, 0.8); }
    gun(FL, -0.3, -0.6, 0.34 + slip * 0.1); gun(FR, 0.28, -0.6, -0.36);
    T[PITCH] = 0.5 - k * 0.62 + slip * 0.3; T[SQUASH] = -0.2 + k * 0.16 + shake; T[ROLL] = shake * 2 + Math.sin(t * 13) * slip * 0.12; T[GS_L] = T[GS_R] = 1.12;
    mus(1, 0.95); this.stiff = 1500; this.damp = 0.75; this.footStiff = 900;
  }

  /** The long way down. If you have to go, go in style. */
  _plungePose(act, t, gun, T, mus, flail) {
    const s = Math.sin(t * 11), k = Math.cos(t * 11);
    this.stiff = 260; this.footStiff = 300; T[PITCH] = 0; T[SQUASH] = 0.08; mus(0.85, 0.6);
    if (act === 'swim') { // breaststroke, technically correct
      const q = (t * 1.7) % 1, r = q < 0.4 ? q / 0.4 : 1 - (q - 0.4) / 0.6; gun(GL, -0.16 - r * 0.66, 0.5 - r * 0.4, 0.72 - r * 0.7); gun(GR, 0.16 + r * 0.66, 0.5 - r * 0.4, 0.72 - r * 0.7);
      gun(FL, -0.2 - r * 0.34, -0.72 + r * 0.2, -0.1); gun(FR, 0.2 + r * 0.34, -0.72 + r * 0.2, -0.1);
    } else if (act === 'bird') { const f = Math.sin(t * 21); gun(GL, -0.86, 0.22 + f * 0.62, 0.05); gun(GR, 0.86, 0.22 + f * 0.62, 0.05); gun(FL, -0.16, -0.78, -0.2); gun(FR, 0.16, -0.78, -0.2); T[BOB] = -f * 0.08; this.stiff = 700; mus(1, 0.7); }
    else if (act === 'wave') { gun(GL, -0.45, -0.1, 0.3); gun(GR, 0.52 + s * 0.24, 0.98, 0.34); gun(FL, -0.3, -0.62 + k * 0.1, 0.2); gun(FR, 0.3, -0.62 - k * 0.1, 0.2); T[ROLL] = s * 0.12; this.stiff = 520; mus(1, 0.35); }
    else if (act === 'pray') { gun(GL, -0.09, 0.24 + s * 0.03, 0.66); gun(GR, 0.09, 0.24 + s * 0.03, 0.66); gun(FL, -0.18, -0.46, 0.34); gun(FR, 0.18, -0.46, 0.34); T[PITCH] = 0.25; T[ROLL] = Math.sin(t * 31) * 0.04; this.stiff = 900; mus(1, 0.8); }
    else if (act === 'run') { const w = t * 27; gun(GL, -0.52, 0.05 + Math.sin(w) * 0.2, 0.2 - Math.sin(w) * 0.5); gun(GR, 0.52, 0.05 - Math.sin(w) * 0.2, 0.2 + Math.sin(w) * 0.5); gun(FL, -0.18, -0.5 + Math.max(0, Math.cos(w)) * 0.3, Math.sin(w) * 0.6); gun(FR, 0.18, -0.5 + Math.max(0, -Math.cos(w)) * 0.3, -Math.sin(w) * 0.6); this.stiff = 900; this.footStiff = 900; mus(1); }
    else { flail(1.2, 17); mus(0.18, 0.12); } // starfish
  }

  _attackPose(a, gun, T, t) {
    if (a.type === 'pry') { // bend down and pick the fingers off, one by one
      const w = a.phase === 'windup', k = Math.sin(t * 40) * 0.04;
      gun(GL, -0.1 + k, w ? -0.2 : -0.62, w ? 0.62 : 0.86); gun(GR, 0.14 - k, w ? -0.1 : -0.6, w ? 0.6 : a.phase === 'active' ? 0.9 : 0.62);
      gun(FL, -0.26, -0.6, 0.2); gun(FR, 0.26, -0.6, -0.26); T[PITCH] = w ? 0.42 : 0.62; T[SQUASH] = -0.22; T[GS_R] = 1.2; this.stiff = 1100; this.damp = 0.7; return;
    }
    if (a.type === 'kick') { // a penalty, taken with a run-up
      const w = a.phase === 'windup', k = w ? 1 - a.t / a.spec.windup : a.phase === 'active' ? 1 : a.t / a.spec.recovery;
      gun(FL, -0.16, -0.6, 0); gun(FR, 0.16, w ? -0.42 : -0.36 - (1 - k) * 0.2, w ? -0.5 * k - 0.1 : 0.86 * k + 0.1);
      gun(GL, -0.62, w ? 0.1 : 0.44, w ? 0.4 * k : -0.3 * k); gun(GR, 0.6, w ? 0.3 : 0.1, w ? -0.36 * k : 0.34 * k);
      T[PITCH] = w ? 0.26 * k : -0.42 * k; T[SQUASH] = w ? -0.12 * k : 0.12 * k; T[TWIST] = w ? 0.3 * k : -0.24 * k; this.stiff = w ? 420 : 1500; this.footStiff = w ? 500 : 2600; this.damp = 0.68; return;
    }
    if (a !== this.lastAttack) { this.lastAttack = a; this.hand = a.type === 'heavy' ? 1 : -this.hand; }
    const h = this.hand, near = h > 0 ? GR : GL, far = h > 0 ? GL : GR, gs = h > 0 ? GS_R : GS_L;
    if (a.type === 'grab') {
      gun(GL, -0.42, 0.2, a.phase === 'windup' ? 0.1 : 1.0); gun(GR, 0.42, 0.2, a.phase === 'windup' ? 0.1 : 1.0);
      T[PITCH] = 0.3; this.stiff = 900; return;
    }
    const heavy = a.type === 'heavy', big = heavy || a.name === 'finisher';
    gun(far, -h * 0.42, 0.08, 0.32);
    if (a.phase === 'windup') {
      const k = heavy ? 1 - a.t / a.spec.windup : 1;
      gun(near, h * (heavy ? 0.6 : 0.5), 0.1 + (heavy ? 0.28 * k : 0), heavy ? -0.4 - 0.35 * k : -0.18);
      if (heavy) { T[near] += Math.sin(t * 60) * 0.03 * k; T[near + 1] += Math.cos(t * 53) * 0.03 * k; }
      T[TWIST] = -h * (heavy ? 0.85 : 0.4); T[PITCH] = heavy ? -0.22 : 0; T[gs] = heavy ? 1.2 + k * 0.35 : 1;
      T[SQUASH] = heavy ? -0.1 * k * this.p.crouch : 0; if (heavy) T[BOB] = -0.035 * k * (this.p.crouch - 0.6);
      this.stiff = heavy ? 260 : 900; this.damp = 0.6;
    } else if (a.phase === 'active') {
      const reach = heavy ? 1.62 : a.name === 'finisher' ? 1.42 : 1.22;
      gun(near, h * 0.06, a.name === 'finisher' ? 0.36 : 0.16, reach);
      T[TWIST] = h * (big ? 0.75 : 0.5); T[PITCH] = big ? 0.32 : 0.14; T[gs] = heavy ? 1.75 : a.name === 'finisher' ? 1.4 : 1.15;
      T[SQUASH] = heavy ? 0.14 : 0.05;
      this.stiff = heavy ? 2600 : 2200; this.damp = 0.72;
    } else {
      const k = a.t / a.spec.recovery;
      const whiff = heavy && !a.landed;
      gun(near, h * 0.4, whiff ? -0.15 : 0.02, 0.25 + 0.75 * k);
      T[TWIST] = h * 0.55 * k; T[PITCH] = whiff ? 0.4 * k : 0.12 * k; T[gs] = 1 + 0.25 * k;
      if (whiff) T[ROLL] = Math.sin(t * 12) * 0.2 * k;
      this.stiff = 240 + 420 * this.p.snap; this.damp = 0.42;
    }
  }

  _emotePose(e, t, gun, T, mus) {
    if (e === 'victory') {
      const move = this.move; move.hop = move.x = move.yaw = 0;
      this.danceFace = DANCES[this.id](this.emoteT, { T, gun, move, part: PART });
      this.stiff = move.stiff; this.footStiff = 1000;
    } else if (e === 'sad') {
      gun(GL, -0.44, -0.38, 0.16); gun(GR, 0.44, -0.38, 0.16); T[PITCH] = 0.24; T[SQUASH] = -0.07 + Math.sin(t * 1.6) * 0.02;
    } else if (e === 'faceplant') { // flat on the belly; only one foot still has an opinion
      gun(GL, -0.62, 0.5, 0.18); gun(GR, 0.66, 0.36, 0.1); gun(FL, -0.24, -0.74, -0.06); gun(FR, 0.24, -0.72, -0.1 - Math.max(0, Math.sin(t * 2.2)) ** 8 * 0.4); T[SQUASH] = -0.05 + Math.sin(t * 1.5) * 0.03; mus(0.5, 0.75);
    } else if (e === 'tantrum') { // sits and drums on the floor
      const s = Math.sin(t * 17), k = Math.cos(t * 17); gun(GL, -0.52, -0.22 + Math.max(0, s) * 0.5, 0.42); gun(GR, 0.52, -0.22 + Math.max(0, -s) * 0.5, 0.42); gun(FL, -0.24, -0.36 + Math.max(0, k) * 0.24, 0.52); gun(FR, 0.24, -0.36 + Math.max(0, -k) * 0.24, 0.52);
      T[PITCH] = -0.16 + s * 0.06; T[TWIST] = s * 0.2; T[SQUASH] = -0.08 + Math.abs(s) * 0.07; this.stiff = 700; this.footStiff = 800;
    } else if (e === 'clap') { // very slow, very sincere
      const q = (t * 0.9) % 1, r = q < 0.12 ? 1 - q / 0.12 : Math.min(1, (q - 0.12) / 0.5); gun(GL, -0.07 - r * 0.4, 0.1, 0.62); gun(GR, 0.07 + r * 0.4, 0.1, 0.62); T[ROLL] = Math.sin(t * 0.8) * 0.06; T[PITCH] = 0.05; this.stiff = 900;
    } else if (e === 'flying') {
      gun(GL, -0.66, 0.66 + Math.sin(t * 7) * 0.12, 0.2); gun(GR, 0.66, 0.6 + Math.cos(t * 6) * 0.12, 0.2);
      gun(FL, -0.3, -0.6 + Math.sin(t * 5) * 0.06, 0.12); gun(FR, 0.27, -0.42 + Math.cos(t * 6) * 0.06, 0.62);
      this.stiff = 160; this.footStiff = 140; T[SQUASH] = 0.06 + Math.sin(t * 6) * 0.03;
    }
  }

  _apply(c, dt) {
    const M = this.m, x = this.sp.x;
    const sq = clamp(x[SQUASH], -0.48, 0.5), sy = 1 + sq, sx = 1 / Math.sqrt(sy);
    M.torso.scale.set(sx, sy, sx);
    M.torso.position.set(0, x[BOB] + (sy - 1) * 0.5, 0);
    M.torso.rotation.set(x[PITCH], x[TWIST], x[ROLL], 'YXZ');
    M.torso.updateMatrix();
    this._limbs(c, dt);
    for (const A of M.arms) {
      const o = A.side < 0 ? GL : GR, l = this.rag.limbs[A.side < 0 ? 0 : 1], w = l.limp < 0.03 ? 0 : l.limp;
      tmp.set(x[o], x[o + 1] + x[BOB], x[o + 2]);
      if (w) this._local(l.end, tmp);
      M.jelly.apply(A.anchor, shoulder).applyMatrix4(M.torso.matrix);
      tmp2.copy(tmp).sub(shoulder);
      const len = tmp2.length();
      // wrist sits a little behind the glove centre
      const wrist = tmp3.copy(tmp).addScaledVector(tmp2, -Math.min(0.2, len * 0.45) / (len || 1));
      ctrl.copy(shoulder).lerp(wrist, 0.5);
      const slack = clamp(0.62 - len, 0, 0.5);
      ctrl.x += A.side * (0.1 + slack * 0.5); ctrl.y -= slack * 0.5; ctrl.z -= slack * 0.15;
      if (w) { this._local(l.mid, local).multiplyScalar(1.6).addScaledVector(shoulder, -0.3).addScaledVector(wrist, -0.3); ctrl.lerp(local, w); } // through the elbow
      A.limb.set(shoulder, ctrl, wrist);
      const s = x[A.side < 0 ? GS_L : GS_R];
      this._orient(A.glove, wrist, A.limb.end, s);
    }
    for (const L of M.legs) {
      const o = L.side < 0 ? FL : FR, l = this.rag.limbs[L.side < 0 ? 2 : 3], w = l.limp < 0.03 ? 0 : l.limp;
      tmp.set(x[o], x[o + 1], x[o + 2]);
      if (w) this._local(l.end, tmp);
      shoulder.copy(L.anchor).applyMatrix4(M.torso.matrix);
      ctrl.copy(shoulder).lerp(tmp, 0.5); ctrl.z += 0.05;
      if (w) { this._local(l.mid, local).multiplyScalar(1.6).addScaledVector(shoulder, -0.3).addScaledVector(tmp, -0.3); ctrl.lerp(local, w); }
      tmp2.copy(tmp); tmp2.y += 0.06;
      L.limb.set(shoulder, ctrl, tmp2);
      L.shoe.position.copy(tmp);
      const lift = clamp(x[o + 1] + 0.6, 0, 0.3), kick = clamp(x[o + 2], -0.5, 0.7);
      e1.set(kick < 0 ? -kick * 1.3 + lift * 0.8 : -kick * (0.35 + lift * 3.4), L.side * 0.2, 0, 'YXZ');
      L.shoe.quaternion.setFromEuler(e1);
      if (w) { // a loose foot simply hangs off its shin
        Y.copy(shoulder).sub(tmp).normalize(); X.crossVectors(Y, Z); if (X.lengthSq() < 0.01) X.set(1, 0, 0); X.normalize(); local.crossVectors(X, Y);
        m4.makeBasis(X, Y, local); L.shoe.quaternion.slerp(qb.setFromRotationMatrix(m4), Math.min(1, w * 1.15));
      }
    }
  }

  _local(p, out) { return out.copy(p).sub(this.pos).applyQuaternion(inv.copy(this.quat).invert()); }

  /** Hand the animated pose to the ragdoll and let it decide what is left of it. */
  _limbs(c, dt) {
    const M = this.m, x = this.sp.x, R = this.rag, S = this.muscle;
    if (c.state !== 'hanging') R.limbs[0].pinned = R.limbs[1].pinned = false;
    [...M.arms, ...M.legs].forEach((A, i) => {
      const l = R.limbs[i], arm = i < 2, o = arm ? (A.side < 0 ? GL : GR) : A.side < 0 ? FL : FR;
      l.root.copy(A.anchor).applyMatrix4(M.torso.matrix);
      l.goal.set(x[o], x[o + 1] + (arm ? x[BOB] : 0), x[o + 2]);
      l.knee.copy(l.root).lerp(l.goal, 0.5); if (arm) { l.knee.x += A.side * 0.1; l.knee.y -= 0.06; } else l.knee.z += 0.05;
      for (const p of [l.root, l.goal, l.knee]) p.applyQuaternion(this.quat).add(this.pos);
    });
    const B = this.capsule; B.pos.copy(this.pos); B.up.set(0, 1, 0).applyQuaternion(this.quat);
    R.step(dt, S, this.gravity, B);
  }

  _orient(obj, pos, dir, scale) {
    obj.position.copy(pos);
    X.crossVectors(Math.abs(dir.y) > 0.95 ? Z : UP, dir).normalize();
    Y.crossVectors(dir, X);
    m4.makeBasis(X, Y, dir);
    obj.quaternion.setFromRotationMatrix(m4);
    obj.scale.setScalar(clamp(scale, 0.6, 2.1));
  }

  _expression(c) {
    if (this.emote === 'victory') return this.danceFace;
    if (this.emote === 'sad' || this.emote === 'clap') return this.id === 'bruiser' ? 'angry' : 'worried';
    if (this.emote === 'faceplant') return 'dizzy';
    if (this.emote === 'tantrum') return 'strain';
    if (this.act) return this.act === 'wave' ? 'worried' : this.act === 'pray' ? 'pain' : 'scared';
    if (this.emote === 'flying') return 'scared';
    if (this.painT > 0.2) return 'pain';
    if (c.reachT > 0) return 'strain';
    switch (c.state) {
      case 'falling': case 'thrown': case 'grabbed': return 'scared';
      case 'stumbling': return 'surprised';
      case 'teetering': return 'scared';
      case 'rescuing': return c.strain > 0.45 ? 'scared' : 'strain';
      case 'hanging': return c.savior >= 0 ? 'surprised' : c.climb > 0 || c.grip < c.gripMax * 0.34 ? 'strain' : 'scared';
      case 'staggered': return c.balance < 45 ? 'dizzy' : 'pain';
      case 'recovering': return 'dizzy';
      case 'windup': case 'active': case 'blocking': return 'angry';
      case 'dashing': return 'confident';
    }
    if (this.nearEdge || (!c.grounded && edgeDistance(c.pos.x, c.pos.z, ROOF) < -0.1)) return 'scared';
    if (!c.grounded && c.vel.y < -7) return this.id === 'bonk' ? 'scared' : 'surprised';
    if (this.happyT > 0) return this.id === 'bruiser' ? 'confident' : 'victorious';
    if (c.holding) return 'confident';
    if (c.balance < 18) return 'dizzy';
    if (c.warned) return 'surprised';
    return REST[this.id];
  }

  _face(c, dt, time, others, speed) {
    this.painT = Math.max(0, this.painT - dt); this.happyT = Math.max(0, this.happyT - dt);
    const M = this.m, F = FACES[this._expression(c)], f = this.face, k = 1 - Math.exp(-dt * 20);
    f[0] = F[0];
    for (let i = 1; i < 7; i++) f[i] += (F[i] - f[i]) * k;

    this.blinkT -= dt;
    if (this.blinkT < 0) { this.blink = 0.13; this.blinkT = Math.random() < 0.2 ? 0.25 : 1.6 + Math.random() * 3.4; }
    this.blink = Math.max(0, this.blink - dt);
    const shut = this.blink > 0 && F !== FACES.scared && F !== FACES.dizzy;

    // Eyes follow the nearest opponent.
    let lx = Math.sin(time * 0.7 + this.seed) * 0.25, ly = Math.sin(time * 0.9 + this.seed * 2) * 0.12;
    if (others) {
      let best = null, bd = 49;
      for (const o of others) {
        if (o === c || !o.active) continue;
        const d = (o.pos.x - c.pos.x) ** 2 + (o.pos.z - c.pos.z) ** 2;
        if (d < bd) { bd = d; best = o; }
      }
      if (best) {
        tmp.set(best.pos.x - c.pos.x, best.pos.y - c.pos.y, best.pos.z - c.pos.z).applyQuaternion(qi).normalize();
        lx = clamp(tmp.x * 1.3, -1, 1); ly = clamp(tmp.y * 1.5, -0.8, 0.8);
      }
    }
    if (F === FACES.scared) { lx = Math.sin(time * 9 + this.seed) * 0.4; ly = 0.3; }
    if (c.state === 'hanging' || c.state === 'teetering') { lx = Math.sin(time * 5 + this.seed) * 0.5; ly = Math.sin(time * 1.7 + this.seed) > 0.2 ? 0.75 : -0.9; } // help? no? how far is it?
    if (this.lookAt) { lx = this.lookAt.x; ly = this.lookAt.y; }
    this.look.x += (lx - this.look.x) * (1 - Math.exp(-dt * 11)); this.look.y += (ly - this.look.y) * (1 - Math.exp(-dt * 11));

    const dizzy = F === FACES.dizzy, L = M.look;
    for (const e of M.eyes) {
      const s = f[1] * (this.id === 'bonk' && e.side > 0 ? 1.1 : 1) * (1 + clamp(this.pop, -0.2, 0.55)); // one eye bigger: instant personality
      M.jelly.apply(e.home, e.group.position); e.group.position.addScaledVector(tmp.copy(e.home).setY(0).normalize(), clamp(this.pop, 0, 0.5) * 0.16);
      e.ball.scale.set(e.r * s, e.r * 1.1 * s, e.r * 0.62);
      const lid = shut ? 1 : f[3];
      e.lid.rotation.set(-1.15 + lid * 2.45, 0, 0);
      e.lid.rotation.z = -e.side * f[4];
      const rx = this.look.x * e.r * 0.46 * s, ry = this.look.y * e.r * 0.46 * s;
      const rr = Math.min(1, (rx * rx + ry * ry) / (e.r * e.r));
      e.pupil.position.set(rx, ry, e.r * 0.62 * Math.sqrt(1 - rr) + 0.002);
      e.pupil.scale.set(L.pupil * f[2], L.pupil * f[2], 0.012);
      e.pupil.visible = !shut && !dizzy;
      e.spiral.visible = dizzy && !shut; if (dizzy) e.spiral.rotation.z = -time * 9 * e.side;
      e.brow.position.set(-e.side * 0.01, e.r * (L.browY + f[5] * 0.5) * Math.max(1, s), e.r * 0.34);
      e.brow.rotation.z = e.side * f[6];
    }
    const cell = f[0];
    M.atlas.offset.set((cell % 4) * 0.25, cell < 4 ? 0.5 : 0);
    // Jaw flap while screaming / laughing
    const flap = (cell === MOUTH.SCREAM || cell === MOUTH.LAUGH) ? 1 + Math.sin(time * 24 + this.seed) * 0.09 : 1;
    M.mouth.scale.set(1, flap, 1); M.mouth.position.y = 0.1 * (1 - flap);
  }

  dispose() { this.m.dispose(); }
}

/** Minimal stand-in for a sim character, used by the menu, selection and results scenes. */
export function makePuppet(x, y, z, yaw) {
  const p = { x, y, z }, r = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
  return {
    pos: p, prevPos: p, rot: r, prevRot: r, vel: { x: 0, y: 0, z: 0 }, state: 'idle', attack: null, grounded: true, balance: 100,
    protectT: 0, jumpWindT: 0, blocking: false, holding: null, sprinting: false, active: true, hangX: 0, hangZ: 0, grip: 0, gripMax: 0, climb: 0, teeter: 0, teeterX: 0, teeterZ: 0, fallEmitted: false,
    setYaw(a) { r.x = r.z = 0; r.y = Math.sin(a / 2); r.w = Math.cos(a / 2); },
  };
}
