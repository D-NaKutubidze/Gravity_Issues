import * as THREE from 'three';
import { SHARED } from './materials.js';
import { ArenaView } from './ArenaView.js';
import { CityView } from './CityView.js';
import { Effects } from './Effects.js';
import { CameraRig } from './CameraRig.js';
import { Pace } from './Pace.js';
import { ROOF } from './liveRoof.js';

export const QUALITY = {
  low:    { px: 1.0, shadow: 0, aa: true },
  medium: { px: 1.5, shadow: 1536, aa: true },
  high:   { px: 2.0, shadow: 3072, aa: true },
};

const ORDER = ['low', 'medium', 'high'];

/** Owns the renderer, the persistent scene and adaptive resolution. */
export class Stage {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(44, 1, 0.1, 900);
    this.rig = new CameraRig(this.camera);

    const key = this.key = new THREE.DirectionalLight(0xffffff, 3.4);
    key.position.set(-6, 15, 8);
    const s = key.shadow; s.camera.left = -11.4; s.camera.right = 11.4; s.camera.top = 9.4; s.camera.bottom = -9.4; s.camera.near = 2; s.camera.far = 34; s.bias = -0.0005; s.normalBias = 0.03; s.radius = 3.4;
    this.scene.add(key, key.target, new THREE.AmbientLight(0xffffff, 0.6));

    this.fx = new Effects(); this.arena = this._roof(null); this.city = new CityView();
    this.scene.add(this.city.group, this.arena.group, this.fx.group);
    this.pace = new Pace();
    this.setQuality('high');
    this.resize();
  }

  /** Roofs are painted once and kept: going back to one is free. */
  _roof(building) {
    this.roofs ??= new Map(); const id = building?.id ?? 'home'; if (this.roofs.has(id)) return this.roofs.get(id);
    const v = new ArenaView(building?.arena, building?.theme); v.crumble.onDust = (x, y, z, s) => this.fx.dust(x, y, z, 1, s); this.roofs.set(id, v); return v;
  }

  /** The career building everything happens on, or null for the roof everybody meets on online. */
  building = null;
  /** Go there. The roof stays at y = 0; the city moves. */
  move(building = null) {
    if (this.building === building) return;
    this.building = building; ROOF.use(building?.arena, building?.height);
    this.scene.remove(this.arena.group); this.arena = this._roof(building); this.arena.crumble.reset(); this.arena.resetProps(); this.scene.add(this.arena.group);
    this.city.move(building); this.fx.clear();
  }

  /** What the player chose. Starts with full detail, whatever happened before. */
  setQuality(name) { this.quality = QUALITY[name] ? name : 'high'; this.pace.reset(); this._detail(); }

  /** Resolution relative to the chosen quality, and whether light mode is on. */
  get scaleK() { return this.pace.scale; }
  get lite() { return this.pace.lite; }
  /** The quality on screen: the chosen one, or less if the computer cannot keep up. */
  get detail() { return ORDER[Math.max(0, ORDER.indexOf(this.quality) - this.pace.lite)]; }

  _detail() {
    const name = this.detail, q = this.q = QUALITY[name];
    this.city.setQuality(name);
    this.key.castShadow = q.shadow > 0;
    if (q.shadow && this.key.shadow.mapSize.x !== q.shadow) { this.key.shadow.mapSize.set(q.shadow, q.shadow); this.key.shadow.map?.dispose(); this.key.shadow.map = null; }
    this.resize();
  }

  resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    const px = Math.min(window.devicePixelRatio || 1, this.q.px) * this.scaleK;
    this.renderer.setPixelRatio(px); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    SHARED.uPx.value = px;
  }

  /** Trade detail for frame rate when the computer cannot keep up, and give it back later. Returns true when light mode has just begun. */
  adapt(dt) {
    const was = this.pace.lite; if (!this.pace.step(dt, ORDER.indexOf(this.quality))) return false;
    if (this.pace.lite === was) this.resize(); else this._detail();
    return was === 0 && this.pace.lite > 0;
  }

  render(dt, gravity) {
    SHARED.uTime.value += dt;
    this.arena.update(dt); this.city.update(); this.fx.update(dt, gravity);
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
  }
}
