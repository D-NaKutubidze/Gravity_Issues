import * as THREE from 'three';
import { edgeDistance } from '../sim/arenaLayout.js';
import { clamp, lerp } from '../sim/math.js';
import { buildCharacter } from './CharacterModel.js';
import { MOUTH } from './faceAtlas.js';

const V = () => new THREE.Vector3();
const tmp = V(), tmp2 = V(), tmp3 = V(), ctrl = V(), shoulder = V(), UP = V().set(0, 1, 0), Z = V().set(0, 0, 1);
const q1 = new THREE.Quaternion(), qi = new THREE.Quaternion(), m4 = new THREE.Matrix4(), e1 = new THREE.Euler();
const X = V(), Y = V();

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
};
const REST = { bonk: 'neutral', bruiser: 'angry', bubble: 'victorious', zip: 'confident' };
const PERSONA = {
  bonk:    { bob: 3.2, amp: 0.018, sway: 0.05, guard: [0.63, -0.12, 0.36], pitch: 0 },
  bruiser: { bob: 2.1, amp: 0.022, sway: 0.03, guard: [0.5, -0.1, 0.62], pitch: 0.1 },
  bubble:  { bob: 4.4, amp: 0.03, sway: 0.09, guard: [0.68, -0.08, 0.32], pitch: -0.03 },
  zip:     { bob: 6.4, amp: 0.026, sway: 0.05, guard: [0.5, -0.12, 0.5], pitch: 0.05 },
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
    this.reset();
  }

  reset() {
    this.phase = Math.random() * 6; this.seed = Math.random() * 10;
    this.freezeT = 0; this.flashT = 0; this.painT = 0; this.blinkT = 1 + Math.random() * 3; this.blink = 0;
    this.hand = 1; this.punchHand = 1; this.lastAttack = null; this.happyT = 0;
    this.look = { x: 0, y: 0 }; this.face = [...FACES[REST[this.id]]];
    this.err.set(0, 0, 0); this.lastVel.set(0, 0, 0); this.first = true;
    this.emote = null;
    this.root.visible = true;
  }

  // --- event reactions -----------------------------------------------------
  hitStop(ms) { this.freezeT = Math.max(this.freezeT, ms / 1000); }
  onHit(power, blocked) {
    this.sp.v[SQUASH] -= clamp(power * 0.55, 1, 6) * (blocked ? 0.4 : 1);
    if (!blocked) { this.flashT = 0.09; this.painT = clamp(power * 0.06, 0.25, 0.7); }
  }
  onLand(speed) { this.sp.v[SQUASH] -= clamp(speed * 0.42, 0, 7); }
  onJump() { this.sp.v[SQUASH] += 3.2; }

  /**
   * @param c       a sim Character, or anything with the same readable fields
   * @param alpha   interpolation factor between the last two physics ticks
   */
  update(c, alpha, dt, time, others) {
    const M = this.m, S = this.sp, T = S.to;
    // --- root transform: interpolated physics + hit-stop --------------------
    tmp.set(lerp(c.prevPos.x, c.pos.x, alpha), lerp(c.prevPos.y, c.pos.y, alpha), lerp(c.prevPos.z, c.pos.z, alpha));
    q1.set(c.prevRot.x, c.prevRot.y, c.prevRot.z, c.prevRot.w).slerp(qi.set(c.rot.x, c.rot.y, c.rot.z, c.rot.w), alpha);
    let jx = 0;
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
    }
    this.root.position.copy(this.pos); this.root.position.x += jx;
    this.root.quaternion.copy(this.quat);

    // --- local acceleration -> floppy limbs ---------------------------------
    tmp.set(c.vel.x, c.vel.y, c.vel.z);
    if (this.first) this.lastVel.copy(tmp);
    tmp2.copy(tmp).sub(this.lastVel).multiplyScalar(1 / Math.max(dt, 1 / 240)); this.lastVel.copy(tmp);
    qi.copy(this.quat).invert();
    this.acc.lerp(tmp2.applyQuaternion(qi).clampLength(0, 60), 1 - Math.exp(-dt * 18));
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
    S.step(SQUASH, 1, 340, 0.32, dt);
    S.step(GS_L, 2, 420, 0.45, dt);

    this._apply();
    this._face(c, dt, time, others, speed);
    this.flashT = Math.max(0, this.flashT - dt);
    const prot = c.protectT > 0 ? (Math.sin(time * 26) * 0.5 + 0.5) * 0.45 : 0;
    M.mat.userData.uniforms.uFlash.value = Math.max(this.flashT > 0 ? 0.85 : 0, prot);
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

    if (this.emote) { this._emotePose(this.emote, t, gun, T); return; }
    if (st === 'falling' || st === 'thrown') { flail(1, 15); this.stiff = 150; this.damp = 0.35; this.footStiff = 160; T[SQUASH] = 0.1; return; }
    if (st === 'grabbed') { flail(0.9, 19); this.stiff = 200; this.footStiff = 220; T[ROLL] = Math.sin(t * 17) * 0.2; return; }
    if (st === 'staggered') {
      gun(GL, -0.58, 0.2 + Math.sin(t * 11) * 0.16, 0.12); gun(GR, 0.58, 0.2 - Math.sin(t * 11) * 0.16, 0.12);
      this.stiff = 130; this.damp = 0.3;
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
        T[BOB] = Math.abs(k) * 0.075 * run; T[TWIST] = s * 0.2 * run; T[ROLL] = k * 0.09 * run; T[PITCH] = P.pitch + 0.12 * run;
        this.stiff = 380; this.footStiff = 1100;
        if (c.sprinting) { gun(GL, -0.45, 0.02, -0.5); gun(GR, 0.45, 0.02, -0.5); T[PITCH] = 0.38; }
      } else {
        const b = Math.sin(t * P.bob);
        gun(GL, -gx, gy + b * 0.035, gz); gun(GR, gx, gy - Math.sin(t * P.bob + 0.6) * 0.035, gz);
        T[SQUASH] = b * P.amp; T[ROLL] = Math.sin(t * P.bob * 0.5) * P.sway;
        if (this.id === 'zip') { const h = Math.abs(Math.sin(t * 5)) * 0.07; T[BOB] = h; T[FL + 1] += h * 0.8 * (b > 0 ? 1 : 0); T[FR + 1] += h * 0.8 * (b > 0 ? 0 : 1); }
        if (this.id === 'bruiser') T[TWIST] = Math.sin(t * 1.1) * 0.12;
      }
      const edge = edgeDistance(c.pos.x, c.pos.z);
      if (this.nearEdge = edge < 0.62 && !a) { // whoa-whoa-whoa
        const w = t * 17;
        gun(GL, -0.6, 0.25 + Math.sin(w) * 0.34, Math.cos(w) * 0.34); gun(GR, 0.6, 0.25 + Math.sin(w + 2.5) * 0.34, Math.cos(w + 2.5) * 0.34);
        T[ROLL] += Math.sin(t * 8) * 0.13; T[PITCH] = -0.2;
      }
      if (c.jumpWindT > 0) { T[SQUASH] = -0.3; gun(GL, -0.45, -0.25, -0.3); gun(GR, 0.45, -0.25, -0.3); }
    } else {
      this.nearEdge = false;
      const up = c.vel.y > 0;
      const k = clamp(-c.vel.y / 9, 0, 1);
      gun(GL, -0.6, up ? -0.1 : 0.2 + k * 0.4 + Math.sin(t * 16) * 0.1 * k, 0.1); gun(GR, 0.6, up ? -0.1 : 0.2 + k * 0.4 + Math.cos(t * 16) * 0.1 * k, 0.1);
      gun(FL, -0.2, up ? -0.46 : -0.58, up ? 0.2 : 0.12); gun(FR, 0.2, up ? -0.55 : -0.62, up ? -0.18 : -0.06);
      T[SQUASH] = up ? 0.1 : 0.06;
      this.footStiff = 260;
    }

    // --- actions on top --------------------------------------------------------
    if (st === 'dashing') { gun(GL, -0.42, 0.05, -0.55); gun(GR, 0.42, 0.05, -0.55); T[PITCH] = 0.5; T[SQUASH] = 0.14; this.stiff = 600; gun(FL, -0.18, -0.5, -0.35); gun(FR, 0.18, -0.55, -0.15); }
    if (st === 'recovering') { T[SQUASH] = -0.14; T[ROLL] = Math.sin(t * 14) * 0.1; }
    if (c.blocking) {
      gun(GL, -0.17, 0.3, 0.62); gun(GR, 0.17, 0.27, 0.6); T[PITCH] = 0.16; T[SQUASH] = -0.07; T[GS_L] = T[GS_R] = 1.22; this.stiff = 700; this.damp = 0.75;
      gun(FL, -0.27, -0.6, 0.12); gun(FR, 0.27, -0.6, -0.12);
    }
    if (c.holding) { gun(GL, -0.34, 0.24, 0.78); gun(GR, 0.34, 0.24, 0.78); T[PITCH] = -0.16; this.stiff = 600; }
    if (a) this._attackPose(a, gun, T, t);
  }

  _attackPose(a, gun, T, t) {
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
      T[SQUASH] = heavy ? -0.1 * k : 0;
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
      this.stiff = 240; this.damp = 0.42;
    }
  }

  _emotePose(e, t, gun, T) {
    if (e === 'victory') {
      const b = Math.abs(Math.sin(t * 5.2)), s = Math.sin(t * 5.2);
      T[BOB] = b * 0.34; T[SQUASH] = b * 0.16 - 0.1; T[ROLL] = s * 0.16; T[TWIST] = Math.sin(t * 2.6) * 0.3;
      gun(GL, -0.55, 0.92 + s * 0.12, 0.12); gun(GR, 0.55, 0.92 - s * 0.12, 0.12);
      gun(FL, -0.24, -0.6 + b * 0.34, 0.1 * s); gun(FR, 0.24, -0.6 + b * 0.34, -0.1 * s);
      this.stiff = 300; this.footStiff = 900;
    } else if (e === 'sad') {
      gun(GL, -0.44, -0.38, 0.16); gun(GR, 0.44, -0.38, 0.16); T[PITCH] = 0.24; T[SQUASH] = -0.07 + Math.sin(t * 1.6) * 0.02;
    } else if (e === 'flying') {
      gun(GL, -0.66, 0.66 + Math.sin(t * 7) * 0.12, 0.2); gun(GR, 0.66, 0.6 + Math.cos(t * 6) * 0.12, 0.2);
      gun(FL, -0.3, -0.6 + Math.sin(t * 5) * 0.06, 0.12); gun(FR, 0.27, -0.42 + Math.cos(t * 6) * 0.06, 0.62);
      this.stiff = 160; this.footStiff = 140; T[SQUASH] = 0.06 + Math.sin(t * 6) * 0.03;
    }
  }

  _apply() {
    const M = this.m, x = this.sp.x;
    const sq = clamp(x[SQUASH], -0.42, 0.4), sy = 1 + sq, sx = 1 / Math.sqrt(sy);
    M.torso.scale.set(sx, sy, sx);
    M.torso.position.set(0, x[BOB] + (sy - 1) * 0.5, 0);
    M.torso.rotation.set(x[PITCH], x[TWIST], x[ROLL], 'YXZ');
    M.torso.updateMatrix();
    for (const A of M.arms) {
      const o = A.side < 0 ? GL : GR;
      tmp.set(x[o], x[o + 1] + x[BOB], x[o + 2]);
      shoulder.copy(A.anchor).applyMatrix4(M.torso.matrix);
      tmp2.copy(tmp).sub(shoulder);
      const len = tmp2.length();
      // wrist sits a little behind the glove centre
      const wrist = tmp3.copy(tmp).addScaledVector(tmp2, -Math.min(0.2, len * 0.45) / (len || 1));
      ctrl.copy(shoulder).lerp(wrist, 0.5);
      const slack = clamp(0.62 - len, 0, 0.5);
      ctrl.x += A.side * (0.1 + slack * 0.5); ctrl.y -= slack * 0.5; ctrl.z -= slack * 0.15;
      A.limb.set(shoulder, ctrl, wrist);
      const s = x[A.side < 0 ? GS_L : GS_R];
      this._orient(A.glove, wrist, A.limb.end, s);
    }
    for (const L of M.legs) {
      const o = L.side < 0 ? FL : FR;
      tmp.set(x[o], x[o + 1], x[o + 2]);
      shoulder.copy(L.anchor).applyMatrix4(M.torso.matrix);
      ctrl.copy(shoulder).lerp(tmp, 0.5); ctrl.z += 0.05;
      tmp2.copy(tmp); tmp2.y += 0.06;
      L.limb.set(shoulder, ctrl, tmp2);
      L.shoe.position.copy(tmp);
      const lift = clamp(x[o + 1] + 0.6, 0, 0.3), kick = clamp(x[o + 2], -0.5, 0.7);
      e1.set(kick < 0 ? -kick * 1.3 + lift * 0.8 : -kick * (0.35 + lift * 3.4), L.side * 0.2, 0, 'YXZ');
      L.shoe.quaternion.setFromEuler(e1);
    }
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
    if (this.emote === 'victory') return 'victorious';
    if (this.emote === 'sad') return 'worried';
    if (this.emote === 'flying') return 'scared';
    if (this.painT > 0.2) return 'pain';
    switch (c.state) {
      case 'falling': case 'thrown': case 'grabbed': return 'scared';
      case 'staggered': return c.balance < 45 ? 'dizzy' : 'pain';
      case 'recovering': return 'dizzy';
      case 'windup': case 'active': case 'blocking': return 'angry';
      case 'dashing': return 'confident';
    }
    if (this.nearEdge) return 'scared';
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
    if (this.lookAt) { lx = this.lookAt.x; ly = this.lookAt.y; }
    this.look.x += (lx - this.look.x) * (1 - Math.exp(-dt * 11)); this.look.y += (ly - this.look.y) * (1 - Math.exp(-dt * 11));

    const dizzy = F === FACES.dizzy, L = M.look;
    for (const e of M.eyes) {
      const s = f[1] * (this.id === 'bonk' && e.side > 0 ? 1.1 : 1); // one eye bigger: instant personality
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
    protectT: 0, jumpWindT: 0, blocking: false, holding: null, sprinting: false, active: true,
    setYaw(a) { r.x = r.z = 0; r.y = Math.sin(a / 2); r.w = Math.cos(a / 2); },
  };
}
