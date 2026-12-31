import * as THREE from 'three';
import { ROSTER } from '../config.js';
import { makePuppet } from '../render/CharacterView.js';
import { FX } from '../render/Effects.js';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const e = new THREE.Euler(), q = new THREE.Quaternion();
const setRot = (p, x, y, z) => { q.setFromEuler(e.set(x, y, z, 'YXZ')); p.rot.x = q.x; p.rot.y = q.y; p.rot.z = q.z; p.rot.w = q.w; };
/** Shift a shot sideways so the subject clears the UI, and step back on narrow screens. */
const fit = (aspect, wide) => (aspect >= wide ? 1 : wide / aspect);

class Scene {
  constructor(game) { this.g = game; this.t = 0; }
  show(ids) { for (const [id, view] of this.g.views) { view.root.visible = ids.includes(id); if (view.root.visible) { view.reset(); view.lookAt = null; } } }
  exit() { for (const view of this.g.views.values()) { view.emote = null; view.lookAt = null; } }
}

/** The key art, alive: Bruiser juggles Bonk over a very long drop. */
export class MenuScene extends Scene {
  enter(cut) {
    this.show(['bonk', 'bruiser']);
    this.g.stage.arena.showProps(false);
    const { stage, views } = this.g;
    this.bru = makePuppet(7.75, 0.8, 1.9, 0.72); this.bonk = makePuppet(10.4, 1.9, 3.4, 0); this.bonk.grounded = false; this.bonk.state = 'falling';
    this.vb = views.get('bruiser'); this.vk = views.get('bonk'); this.vk.emote = 'flying'; this.vk.reset(); this.vk.emote = 'flying';
    this.cy = 1.2; this.push = 0; this.pv = 0; this.spin = 0;
    this.aim(cut);
  }

  aim(cut) {
    const a = this.g.stage.camera.aspect, k = fit(a, 1.55);
    this.g.stage.rig.setShot(a < 1.2 ? { pos: v(7.3, 2.35, 9.6 * k), look: v(9.2, 3.4, 0), fov: 40, rate: 2.4 } : { pos: v(6.8, 2.35, 11.6 * k), look: v(6.5, 1.5, 0), fov: 40, rate: 2.4 } /* both faces beside the buttons, not behind them */, cut);
  }

  update(dt) {
    this.t += dt; this.cy += dt;
    const P = 2.5, w = 0.42;
    const { fx, rig } = this.g.stage;
    if (this.cy > P) { this.cy = 0; this.bru.attack = { type: 'heavy', name: 'heavy', phase: 'windup', t: w, landed: true, spec: { windup: w, active: 0.13, recovery: 0.6 } }; this.bru.state = 'windup'; }
    const a = this.bru.attack;
    if (a) {
      a.t -= dt;
      if (a.t <= 0) {
        if (a.phase === 'windup') {
          a.phase = 'active'; a.t = a.spec.active; this.bru.state = 'active';
          this.pv = 5.2; this.vk.onHit(9, false); this.vk.hitStop(70); this.vb.hitStop(70);
          const x = this.bonk.pos.x - 0.75, y = this.bonk.pos.y - 0.15, z = this.bonk.pos.z - 0.5;
          fx.impact({ kind: 'heavy', x, y, z, dx: 0.85, dz: 0.5, power: 10 }); rig.shake(0.3);
        } else if (a.phase === 'active') { a.phase = 'recovery'; a.t = a.spec.recovery; } else { this.bru.attack = null; this.bru.state = 'idle'; }
      }
    }
    // a spring keeps Bonk juggling on the spot
    this.pv += (-this.push * 7 - this.pv * 2.1) * dt; this.push += this.pv * dt; this.spin += dt;
    const t = this.t, b = this.bonk.pos;
    b.x = 10.05 + this.push * 0.55; b.y = 1.75 + Math.sin(t * 1.7) * 0.12 + this.push * 0.4; b.z = 3.3 + this.push * 0.6;
    setRot(this.bonk, -0.5 + Math.sin(t * 1.3) * 0.08 - this.push * 0.25, -0.32 + Math.sin(t * 0.9) * 0.1, -0.55 + Math.sin(t * 1.1) * 0.1 - this.push * 0.3);
    if (Math.random() < dt * 16) fx.streak(b.x + 0.2, b.y - 0.4, b.z - 0.4, 5, 2.4, 3.6, Math.random() < 0.6 ? '#100B16' : '#FFF5E5');
    this.vk.lookAt = { x: Math.sin(t * 6) * 0.25, y: 0.45 };
    this.vb.lookAt = { x: 0.6, y: 0.15 };
    this.vk.emote = 'flying';
    this.vk.update(this.bonk, 1, dt, t, null); this.vb.update(this.bru, 1, dt, t, null);
  }
}

/** Line-up on the roof. The chosen toy steps forward and shows off. */
export class SelectScene extends Scene {
  gap = 2.05; center = 1.35;
  enter(cut) {
    this.show(ROSTER.map((r) => r.id));
    this.pups = ROSTER.map((r, i) => { const p = makePuppet((i - 1.5) * this.gap + this.center, 0.8, 0.6, 0); p.id = r.id; return p; });
    this.pick(this.g.settings.character, true); this.aim(cut);
  }
  aim(cut) {
    const k = fit(this.g.stage.camera.aspect, 1.6);
    this.g.stage.rig.setShot({ pos: v(0, 2.2, 1 + 9.6 * k), look: v(0, 0.55, 0), fov: 38, rate: 3 }, cut);
  }
  pick(id, silent) {
    this.sel = id;
    const p = this.pups.find((x) => x.id === id);
    if (!silent) { this.g.stage.fx.sparkle(p.pos.x, 1.6, 2, ROSTER.find((r) => r.id === id).color, 14); this.g.views.get(id).onLand(9); }
  }
  update(dt) {
    this.t += dt;
    for (const p of this.pups) {
      const view = this.g.views.get(p.id), on = p.id === this.sel;
      p.pos.z += ((on ? 2.3 : 0.3) - p.pos.z) * (1 - Math.exp(-dt * 9));
      view.emote = on ? 'victory' : null; view.lookAt = on ? { x: 0, y: 0.15 } : { x: Math.sign((this.pups.find((x) => x.id === this.sel).pos.x - p.pos.x)) * 0.8, y: 0 };
      p.setYaw(on ? Math.sin(this.t * 1.5) * 0.25 : 0);
      view.update(p, 1, dt, this.t, null);
    }
  }
}

/** The same line-up for a room: everybody's choice steps forward, yours the furthest. */
export class LobbyScene extends SelectScene {
  gap = 1.9; center = 1.95; // clear of the seat list
  enter(cut) { super.enter(cut); this.sync(); }
  sync() {
    const l = this.g.net?.lobby; if (!l) return;
    this.taken = new Set(l.players.filter(Boolean).map((p) => p.char));
    const mine = l.players[l.you]?.char;
    if (mine && mine !== this.sel) this.pick(mine);
  }
  update(dt) {
    this.t += dt;
    for (const p of this.pups) {
      const view = this.g.views.get(p.id), me = p.id === this.sel, on = me || this.taken?.has(p.id);
      p.pos.z += ((me ? 2.3 : on ? 1.4 : -0.4) - p.pos.z) * (1 - Math.exp(-dt * 9));
      view.emote = me ? 'victory' : null; view.lookAt = { x: 0, y: on ? 0.15 : -0.35 };
      p.setYaw(me ? Math.sin(this.t * 1.5) * 0.25 : 0);
      view.update(p, 1, dt, this.t + p.pos.x, null);
    }
  }
}

/** Winner front and centre-left, everyone else reconsidering their choices behind. */
export class ResultsScene extends Scene {
  constructor(game, order) { super(game); this.order = order; }
  enter(cut) {
    this.show(this.order);
    const spots = [[0.1, 1.5, 0.25], [-1.5, -2.3, 0.4], [-2.35, 0.7, 0.5], [-1.0, 3.0, 0.9]];
    this.pups = this.order.map((id, i) => { const p = makePuppet(spots[i][0], 0.8, spots[i][1], spots[i][2]); p.id = id; p.yaw = spots[i][2]; return p; });
    this.aim(cut); this.next = 0;
  }
  aim(cut) {
    const a = this.g.stage.camera.aspect, k = fit(a, 1.5);
    this.g.stage.rig.setShot({ pos: v(a < 1.2 ? 0 : 1.2, 1.9, 1.6 + 6.9 * k), look: v(a < 1.2 ? 0 : 2.0, a < 1.2 ? -0.4 : 1.15, 0), fov: 40, rate: 2.2 }, cut);
  }
  update(dt) {
    this.t += dt; this.next -= dt;
    if (this.next < 0) {
      this.next = 0.22;
      const c = ['#FFF000', '#9000FF', '#FF358D', '#00D9FF', '#FFF5E5'];
      this.g.stage.fx.sprite(Math.random() < 0.5 ? FX.STAR : FX.DROP, (Math.random() - 0.5) * 7, 5.5, 0.5 + Math.random() * 2, { size: 0.2, life: 2.4, vy: -1, g: 0.08, vr: 5, color: c[Math.floor(Math.random() * 5)] });
    }
    this.pups.forEach((p, i) => { // second place claps, third takes it badly, fourth takes a rest
      const view = this.g.views.get(p.id); view.emote = ['victory', 'clap', 'tantrum', 'faceplant'][i]; view.lookAt = [{ x: 0, y: 0.1 }, { x: 0.7, y: 0.1 }, { x: 0.2, y: 0.3 }, { x: 0, y: 0 }][i];
      if (i === 2) { p.pos.y = 0.6; setRot(p, -0.18, p.yaw, 0); }
      if (i === 3) { p.pos.y = 0.42; setRot(p, Math.PI / 2 - 0.06, p.yaw + 0.5, 0); }
      view.update(p, 1, dt, this.t + i, null);
    });
  }
}

/** One of the career buildings from outside: how high it is, and who is about to go up there. */
export class CareerScene extends Scene {
  enter(cut) {
    this.b = this.g.building; this.g.stage.arena.showProps(true);
    this.pick(this.g.settings.character); this.aim(cut);
  }
  pick(id) {
    this.show([id]); this.id = id; const A = this.b.arena, k = this.g.stage.camera.aspect < 1.2 ? 0.2 : 1;
    this.p = makePuppet(A.halfX * 0.3 * k, 0.8, A.halfZ - 1.5, -0.12); this.g.views.get(id).onLand(9);
  }
  aim(cut) {
    const a = this.g.stage.camera.aspect, A = this.b.arena, narrow = a < 1.2, k = narrow ? 1.25 : 1; // the building stands right of the list, or above it
    const low = this.b.height < 30; // down there the houses across the street are in the way: closer, and a wider lens
    this.fov = low ? 62 : 54; const z = (low ? 19 : 27) * k;
    this.base = narrow ? { pos: v(A.halfX * 0.6, 6, z), look: v(0, -6, 0) } : { pos: v(-A.halfX * 0.2, 8.5, z), look: v(-A.halfX - (low ? 0.6 : 3.4), -5, 0) };
    this.g.stage.rig.setShot({ ...this.base, fov: this.fov, rate: 2 }, cut);
  }
  update(dt) {
    this.t += dt; const s = Math.sin(this.t * 0.22), { pos, look } = this.base; this.g.stage.rig.setShot({ pos: v(pos.x + s * 1.6, pos.y + Math.sin(this.t * 0.31) * 0.5, pos.z), look, fov: this.fov, rate: 2 });
    const view = this.g.views.get(this.id); view.emote = 'victory'; view.lookAt = { x: 0, y: 0.1 }; view.update(this.p, 1, dt, this.t, null);
  }
}
