import * as THREE from 'three';
import { CONFIG, ROSTER } from '../config.js';
import { AudioSystem } from '../audio/AudioSystem.js';
import { CharacterView, makePuppet } from '../render/CharacterView.js';
import { Stage } from '../render/Stage.js';
import { initPhysics } from '../sim/Simulation.js';
import { UI } from '../ui/UI.js';
import { DebugPanel } from '../debug/DebugPanel.js';
import { EventDirector } from './EventDirector.js';
import { InputManager } from './InputManager.js';
import { Match } from './Match.js';
import { MenuScene, ResultsScene, SelectScene } from './scenes.js';
import { Settings } from './Settings.js';

const nextFrame = () => new Promise((r) => setTimeout(r, 0));

/** Top-level state machine: loading -> menu -> select -> match -> results. */
export class Game {
  constructor(canvas) { this.canvas = canvas; this.state = 'loading'; this.paused = false; this.match = null; this.scene = null; this.views = new Map(); }

  async init(progress) {
    this.settings = new Settings();
    this.audio = new AudioSystem();
    progress(0.1, 'Inflating toys');
    // Canvas textures draw text, so the font has to be there first.
    await Promise.all([document.fonts.load('italic 900 40px Kanit'), document.fonts.load('italic 700 20px Kanit')]).catch(() => {});
    progress(0.25, 'Installing gravity');
    await initPhysics();
    progress(0.5, 'Building a roof with no railings');
    await nextFrame();
    this.stage = new Stage(this.canvas);
    progress(0.7, 'Tying very small shoelaces');
    await nextFrame();
    for (const r of ROSTER) { const v = new CharacterView(r.id); v.root.visible = false; this.views.set(r.id, v); this.stage.scene.add(v.root); }
    progress(0.85, 'Taking mugshots');
    await nextFrame();
    this.portraits = this._portraits();
    this.input = new InputManager(this.canvas, this.stage.camera);
    this.director = new EventDirector(this);
    this.ui = new UI(this);
    this.debug = new DebugPanel(this);
    this.applySettings();
    this._listeners();
    this.stage.renderer.compile(this.stage.scene, this.stage.camera);
    progress(1, 'Ready');
    this.toMenu(true);
    this.last = performance.now();
    const loop = (now) => { requestAnimationFrame(loop); this._frame(now); };
    requestAnimationFrame(loop);
  }

  color(id) { return ROSTER.find((r) => r.id === id).color; }

  applySettings() {
    const s = this.settings;
    this.audio.master = s.master; this.audio.sfx = s.sfx; this.audio.muted = s.muted; this.audio.apply();
    this.stage.rig.shakeOn = s.shake; CONFIG.ai.difficulty = s.difficulty;
    if (this.stage.quality !== s.quality) this.stage.setQuality(s.quality);
  }

  _portraits() {
    const R = this.stage.renderer, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, 0.1, 20), out = {};
    cam.position.set(0.55, 1.35, 3.1); cam.lookAt(0, 1.02, 0);
    const l = new THREE.DirectionalLight(0xffffff, 3.3); l.position.set(-2, 4, 4); scene.add(l);
    R.setPixelRatio(1); R.setSize(160, 160, false); R.setClearColor(0, 0);
    for (const r of ROSTER) {
      const v = this.views.get(r.id), p = makePuppet(0, 0.8, 0, 0.12);
      v.root.visible = true; scene.add(v.root); scene.background = new THREE.Color(r.id === 'bruiser' ? '#FFF000' : r.id === 'bonk' ? '#9000FF' : r.id === 'zip' ? '#FF7847' : '#4B008F');
      v.lookAt = { x: 0.1, y: 0 }; v.blinkT = 9; for (let i = 0; i < 30; i++) v.update(p, 1, 1 / 60, 1 + i / 60, null);
      for (const a of v.m.arms) { a.limb.mesh.visible = a.glove.visible = false; }
      R.render(scene, cam); out[r.id] = this.canvas.toDataURL('image/webp', 0.9);
      for (const a of v.m.arms) { a.limb.mesh.visible = a.glove.visible = true; }
      v.root.visible = false; v.lookAt = null; this.stage.scene.add(v.root);
    }
    this.stage.resize();
    return out;
  }

  _listeners() {
    addEventListener('resize', () => { this.stage.resize(); this.scene?.aim?.(false); });
    addEventListener('blur', () => this.pause(true));
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(true); else this.last = performance.now(); });
    const unlock = () => this.audio.unlock();
    addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
    addEventListener('keydown', (e) => {
      if (e.code === 'F3') { e.preventDefault(); this.debug.toggle(); }
      if (e.repeat) return;
      if (e.code === 'Escape') { if (this.ui.closeModal()) return; if (this.state === 'match') this.pause(!this.paused); else if (this.state === 'select') this.toMenu(); }
      if (this.state === 'match' && !this.paused) {
        // R sits next to E, so it only restarts in development or once the human is out.
        if (e.code === 'KeyR' && (import.meta.env?.DEV || this.debug.open || !this.match.sim.characters[0].alive)) this.startMatch();
        if ((e.code === 'Space' || e.code === 'Enter') && this.match) this.skipIntro();
      } else if (this.state === 'select') {
        const i = ROSTER.findIndex((r) => r.id === this.settings.character);
        if (e.code === 'ArrowRight' || e.code === 'KeyD') this.pick(ROSTER[(i + 1) % 4].id);
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.pick(ROSTER[(i + 3) % 4].id);
        if (e.code === 'Enter' && document.activeElement?.tagName !== 'BUTTON') this.startMatch();
      }
    });
  }

  // ----------------------------------------------------------------- flow ---
  _leave() {
    this.scene?.exit(); this.scene = null;
    if (this.match) { this.match.dispose(); this.match = null; }
    this.input.enabled = false; this.input.clear(); this.paused = false;
    this.stage.fx.clear(); this.stage.arena.resetProps(); this.stage.arena.showProps(true);
    for (const v of this.views.values()) { v.emote = null; v.lookAt = null; v.root.visible = false; }
  }
  _setScene(s, cut) { this.scene = s; s.enter(cut); }

  toMenu(cut = false) { this._leave(); this.state = 'menu'; this._setScene(new MenuScene(this), cut); this.ui.show('menu'); }
  toSelect() { this._leave(); this.state = 'select'; this._setScene(new SelectScene(this), false); this.ui.show('select'); }
  pick(id) { if (this.state !== 'select') return; this.settings.set('character', id); this.scene.pick(id); this.audio.play('click'); this.ui.syncSelect(); }

  startMatch() {
    this._leave();
    this.state = 'match'; this.endT = null; this.focus = 0;
    this.match = new Match(this, this.settings.character);
    this.input.enabled = true;
    const rig = this.stage.rig;
    rig.focus.set(0, 0, 0); rig.dist = 16;
    rig.setShot({ pos: new THREE.Vector3(-13, 13, 19), look: new THREE.Vector3(0, 0, -2), fov: 50 }, true);
    rig.setShot({ pos: new THREE.Vector3(1, 7.2, 14.5), look: new THREE.Vector3(0, 1.4, -1), fov: 44, rate: 1.7 });
    this.ui.show('hud'); this.ui.startHud(this.match.sim);
  }

  skipIntro() { const s = this.match.sim; if (s.phase === 'countdown' && s.countdown > CONFIG.match.countdown) s.countdown = CONFIG.match.countdown; }

  pause(on) {
    if (this.state !== 'match' || this.paused === on || this.endT !== null) return;
    this.paused = on; this.input.enabled = !on; this.input.clear();
    this.ui.pause(on);
    if (!on) this.last = performance.now();
  }

  onHumanOut() { this.focus = -1; this.input.enabled = false; setTimeout(() => { if (this.state === 'match' && this.match && !this.match.sim.characters[0].alive && this.endT === null) this.ui.spectate(true); }, 1300); }

  onMatchEnd(winner) {
    this.endT = 0; this.input.enabled = false; this.ui.spectate(false); this.ui.gravityEnd();
    const c = this.match.sim.characters[winner];
    this.ui.announce(winner === this.match.me ? 'YOU WIN!' : `${ROSTER.find((r) => r.id === c.rosterId).name} WINS!`, 3, 'yellow', true);
    this.audio.play(winner === this.match.me ? 'victory' : 'defeat');
    this.match.speed = 0.4; // presentation only: ticks stay 1/60, there are just fewer of them
  }

  _toResults() {
    const sim = this.match.sim, me = this.match.me;
    const rows = sim.ranking().map((c) => ({ id: c.rosterId, me: c.id === me, lives: Math.max(0, c.lives), kos: c.stats.kos, falls: c.stats.falls, damage: Math.round(c.stats.damage), throws: c.stats.throws }));
    this._leave(); this.state = 'results'; this._setScene(new ResultsScene(this, rows.map((r) => r.id)), true); this.ui.show('results'); this.ui.results(rows);
  }

  // ---------------------------------------------------------------- frame ---
  _frame(now) {
    const raw = (now - this.last) / 1000; this.last = now;
    const dt = Math.min(Math.max(raw, 0), 0.1);
    this.debug.frame(raw);
    if (this.paused) { this.stage.rig.update(0.0001, this.match.sim.characters, this.focus); this.stage.render(0, null); return; }
    this.stage.adapt(raw);
    let grav = null, chars = null;
    if (this.match) {
      const m = this.match; m.update(dt); grav = m.sim.gravity; chars = m.sim.characters;
      const rig = this.stage.rig;
      if (m.sim.phase === 'countdown') { if (m.sim.countdown < 2) rig.setShot(null); } else if (this.endT !== null) {
        this.endT += dt; if (this.endT > 0.7) m.speed = 1;
        const w = m.sim.winner; const p = w.pos;
        if (this.endT > 0.8 && w.active && p.y > -0.5) rig.setShot({ pos: new THREE.Vector3(p.x * 0.8, 3.1, p.z + 6.6), look: new THREE.Vector3(p.x, 1.1, p.z), fov: 40, rate: 3 });
        if (this.endT > 3.6) { this._toResults(); this.stage.rig.update(dt, null, -1); this.stage.render(dt, null); return; }
      } else rig.setShot(null);
      this.ui.updateHud(m.sim, dt);
    } else this.scene?.update(dt);
    this.stage.rig.update(dt, chars, this.focus);
    this.stage.render(dt, grav);
  }
}
