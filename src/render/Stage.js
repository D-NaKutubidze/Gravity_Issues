import * as THREE from 'three';
import { SHARED } from './materials.js';
import { ArenaView } from './ArenaView.js';
import { CityView } from './CityView.js';
import { Effects } from './Effects.js';
import { CameraRig } from './CameraRig.js';

export const QUALITY = {
  low:    { px: 1.0, shadow: 0, aa: true },
  medium: { px: 1.5, shadow: 1536, aa: true },
  high:   { px: 2.0, shadow: 3072, aa: true },
};

/** Owns the renderer, the persistent scene and adaptive resolution. */
export class Stage {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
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

    this.arena = new ArenaView(); this.city = new CityView(); this.fx = new Effects();
    this.arena.crumble.onDust = (x, y, z, s) => this.fx.dust(x, y, z, 1, s);
    this.scene.add(this.city.group, this.arena.group, this.fx.group);
    this.scaleK = 1; this.slowT = 0; this.fastT = 0; this.avg = 1 / 60;
    this.setQuality('high');
    this.resize();
  }

  setQuality(name) {
    const q = this.q = QUALITY[name] ?? QUALITY.high; this.quality = name;
    this.scaleK = 1; this.city.setQuality(name);
    this.key.castShadow = q.shadow > 0;
    if (q.shadow) { this.key.shadow.mapSize.set(q.shadow, q.shadow); this.key.shadow.map?.dispose(); this.key.shadow.map = null; }
    this.resize();
  }

  resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    const px = Math.min(window.devicePixelRatio || 1, this.q.px) * this.scaleK;
    this.renderer.setPixelRatio(px); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    SHARED.uPx.value = px;
  }

  /** Trade resolution for frame rate when the GPU cannot keep up, and give it back later. */
  adapt(dt) {
    if (dt > 0.25) return;
    this.avg += (dt - this.avg) * 0.05;
    if (this.avg > 1 / 48) { this.slowT += dt; this.fastT = 0; } else if (this.avg < 1 / 57) { this.fastT += dt; this.slowT = 0; } else { this.slowT = this.fastT = 0; }
    if (this.slowT > 1.2 && this.scaleK > 0.5) { this.scaleK = Math.max(0.5, this.scaleK - 0.12); this.slowT = 0; this.resize(); }
    if (this.fastT > 9 && this.scaleK < 1) { this.scaleK = Math.min(1, this.scaleK + 0.08); this.fastT = 0; this.resize(); }
  }

  render(dt, gravity) {
    SHARED.uTime.value += dt;
    this.arena.update(dt); this.city.update(); this.fx.update(dt, gravity);
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
  }
}
