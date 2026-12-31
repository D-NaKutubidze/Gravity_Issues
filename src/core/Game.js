import * as THREE from 'three';
import { CONFIG, ROSTER } from '../config.js';
import { AudioSystem } from '../audio/AudioSystem.js';
import { CharacterView, makePuppet } from '../render/CharacterView.js';
import { Stage } from '../render/Stage.js';
import { createRoom, NetClient, ONLINE } from '../net/NetClient.js';
import { BUILD } from '../build.js';
import { cleanCode, cleanName } from '../net/protocol.js';
import { initPhysics } from '../sim/Simulation.js';
import { CONTROLS_FOR, UI } from '../ui/UI.js';
import { DebugPanel } from '../debug/DebugPanel.js';
import { Cinema, PARTY_TIME } from './Cinema.js';
import { ROOF } from '../render/liveRoof.js';
import { PRIO } from '../ui/Shouts.js';
import { EventDirector } from './EventDirector.js';
import { InputManager } from './InputManager.js';
import { Match, NetMatch } from './Match.js';
import { CareerScene, LobbyScene, MenuScene, ResultsScene, SelectScene } from './scenes.js';
import { BUILDINGS, buildingOf } from '../career/buildings.js';
import { Goals } from '../career/Goals.js';
import { glovesOf, Progress } from '../career/progress.js';
import { Settings } from './Settings.js';

const LONGEST = 8 / 60; // seconds of match one picture may stand for: down to 7.5 pictures a second it runs at full speed
const nextFrame = () => new Promise((r) => setTimeout(r, 0));

/**
 * Top-level state machine.
 *   offline: menu -> select -> match -> results
 *   career:  menu -> career -> match -> verdict -> career
 *   online:  menu -> online -> lobby -> match -> results -> lobby
 */
export class Game {
  constructor(canvas) { this.canvas = canvas; this.state = 'loading'; this.paused = false; this.match = null; this.scene = null; this.views = new Map(); this.net = null; /** The career building, or null for a match on the roof everybody knows. */ this.building = null; }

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
    this.runs = [];
    this.portraits = this._portraits();
    this.input = new InputManager(this.canvas, this.stage.camera);
    this.director = new EventDirector(this); this.cinema = new Cinema(this);
    this.ui = new UI(this);
    this.debug = new DebugPanel(this);
    this.applySettings();
    this._listeners();
    this.stage.renderer.compile(this.stage.scene, this.stage.camera);
    progress(1, 'Ready');
    const invited = () => (ONLINE && cleanCode(new URLSearchParams(location.hash.slice(1)).get('room'))) || null;
    const invite = invited(); // toMenu() cleans the address bar
    this.toMenu(true);
    if (invite) this.toOnline(invite);
    addEventListener('hashchange', () => { const code = invited(); if (code && code !== this.net?.code) this.toOnline(code); });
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
    const l = new THREE.DirectionalLight(0xffffff, 3.3); l.position.set(-2, 4, 4); scene.add(l);
    R.setPixelRatio(1); R.setSize(160, 160, false); R.setClearColor(0, 0);
    for (const r of ROSTER) {
      const v = this.views.get(r.id), p = makePuppet(0, 0.8, 0, 0.12);
      v.root.visible = true; scene.add(v.root); scene.background = new THREE.Color(r.id === 'bruiser' ? '#FFF000' : r.id === 'bonk' ? '#9000FF' : r.id === 'zip' ? '#FF7847' : '#4B008F');
      v.lookAt = { x: 0.1, y: 0 }; v.blinkT = 9; for (let i = 0; i < 30; i++) v.update(p, 1, 1 / 60, 1 + i / 60, null);
      for (const a of v.m.arms) { a.limb.mesh.visible = a.glove.visible = false; }
      const lift = (v.m.look.profile.at(-1)[1] - 0.76) * 0.75; cam.position.set(0.55, 1.35 + lift, 3.1 + Math.max(0, lift)); cam.lookAt(0, 1.02 + lift, 0); // the face in the middle, however tall
      R.render(scene, cam); out[r.id] = this.canvas.toDataURL('image/webp', 0.9);
      for (const a of v.m.arms) { a.limb.mesh.visible = a.glove.visible = true; }
      v.root.visible = false; v.lookAt = null; this.stage.scene.add(v.root);
    }
    this.stage.resize();
    return out;
  }

  _listeners() {
    addEventListener('resize', () => { this.stage.resize(); this.scene?.aim?.(false); });
    const away = () => { if (!this.match?.online) this.pause(true); }; // nobody can stop a shared match
    addEventListener('blur', away);
    document.addEventListener('visibilitychange', () => { if (document.hidden) away(); else { this.last = performance.now(); this.stage.pace.rest(1); if (this.match) this.match.frames.away++; } }); // time in the background says nothing about the computer
    const unlock = () => this.audio.unlock();
    addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
    addEventListener('keydown', (e) => {
      if (e.code === 'F3') { e.preventDefault(); this.debug.toggle(); }
      if (e.repeat) return;
      if (e.code === 'Escape') { if (this.ui.closeModal()) return; if (this.state === 'match') this.pause(!this.menuOpen); else if (['select', 'online', 'career', 'verdict'].includes(this.state)) this.toMenu(); }
      if (this.state === 'match' && !this.menuOpen && !this.match.online) {
        // R sits next to E, so it only restarts in development or once the human is out.
        if (e.code === 'KeyR' && (import.meta.env?.DEV || this.debug.open || !this.match.human.alive)) this.startMatch();
        if ((e.code === 'Space' || e.code === 'Enter') && this.match) this.skipIntro();
      } else if (this.state === 'select') {
        const i = ROSTER.findIndex((r) => r.id === this.settings.character);
        if (e.code === 'ArrowRight' || e.code === 'KeyD') this.pick(ROSTER[(i + 1) % 4].id);
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.pick(ROSTER[(i + 3) % 4].id);
        if (e.code === 'Enter' && document.activeElement?.tagName !== 'BUTTON') this.startMatch();
      } else if (this.state === 'career') {
        const i = BUILDINGS.indexOf(this.building), up = e.code === 'ArrowUp' || e.code === 'KeyW' ? 1 : e.code === 'ArrowDown' || e.code === 'KeyS' ? -1 : 0; if (up && BUILDINGS[i + up]) this.pickBuilding(BUILDINGS[i + up].id);
        if (e.code === 'Enter' && document.activeElement?.tagName !== 'BUTTON') this.startMatch();
      }
    });
  }

  // ----------------------------------------------------------------- flow ---
  _leave() {
    this.scene?.exit(); this.scene = null;
    if (this.match) { this._countMatch(); this._measure(); this.match.dispose(); this.match = null; }
    this.input.enabled = false; this.input.clear(); this.paused = this.menuOpen = false; this.ui.link(null);
    this.stage.rig.calm(); this.stage.fx.clear(); ROOF.reset(); this.stage.arena.resetProps(); this.stage.arena.showProps(true);
    for (const v of this.views.values()) { v.emote = null; v.lookAt = null; v.root.visible = false; v.m.contour.update(false, 9); }
  }
  _setScene(s, cut) { this.stage.pace.rest(1); this.scene = s; this.stage.arena.calm = true; s.enter(cut); }

  /** Everything but career mode happens on the online roof. */
  _home() { this.building = null; this.stage.move(null); }
  /** The player's toy wears what it has earned. Online nobody else would see it, so there it stays in the wardrobe. */
  _dress(on = true) {
    const pair = on ? glovesOf(this.settings) : null;
    for (const [id, v] of this.views) { v.m.boss(false); v.m.gloves(id === this.settings.character ? pair : null); }
  }

  toMenu(cut = false) { this._quitNet(); this._leave(); this._home(); this._dress(false); this.state = 'menu'; this._setScene(new MenuScene(this), cut); this.ui.show('menu'); }
  toSelect() { if (this.net) { this.toLobby(); return; } this._leave(); this._home(); this._dress(); this.state = 'select'; this._setScene(new SelectScene(this), false); this.ui.show('select'); }
  pick(id) {
    if (this.state === 'lobby') { this.settings.set('character', id); this.net.say({ t: 'pick', char: id }); this.audio.play('click'); return; }
    if (this.state !== 'select' && this.state !== 'career') return; this.settings.set('character', id); this._dress(); this.scene.pick(id); this.audio.play('click'); if (this.state === 'career') this.ui.syncCareer(); else this.ui.syncSelect(); }

  // --------------------------------------------------------------- career ---
  /** All roofs. Opens on the given one, on the one just played, or on the highest that is open. */
  toCareer(id) {
    const P = new Progress(this.settings.career), b = [buildingOf(id), this.building].find((x) => x && P.open(x.id)) ?? P.next;
    this._quitNet(); this._leave(); this.building = b; this.stage.move(b); this._dress(); this.state = 'career'; this._setScene(new CareerScene(this), true); this.ui.show('career');
  }
  pickBuilding(id) {
    const b = buildingOf(id); if (this.state !== 'career' || !b || b === this.building || !new Progress(this.settings.career).open(id)) return;
    this.building = b; this.stage.move(b); this.scene.enter(true); this.audio.play('click'); this.ui.syncCareer();
  }
  wear(pair) {
    const b = BUILDINGS.find((x) => x.gloves.id === pair); if (pair && !(b && new Progress(this.settings.career).gloves(b.id))) return;
    this.settings.set('gloves', pair); this._dress(); this.audio.play('click'); this.ui.syncCareer();
  }

  /** The end of a career match, one way or the other: count the stars, keep them, show them. */
  _toVerdict() {
    const { sim, me, players, goals, building: b } = this.match, won = sim.winner?.id === me, fell = !this.match.human.alive, bits = goals.bits, progress = new Progress(this.settings.career), fresh = progress.add(b.id, bits);
    if (fresh) this.settings.set('career', progress.toString());
    if (fresh && progress.gloves(b.id)) this.settings.set('gloves', b.gloves.id);
    const order = sim.ranking().map((c) => c.rosterId); if (!won) order.push(...order.splice(order.indexOf(players[me].char), 1)); // out is out, whoever fell after that
    const boss = sim.boss && players[sim.boss.slot].char;
    this._leave(); this._dress(); if (boss) this.views.get(boss).m.boss(true); this.state = 'verdict'; this._setScene(new ResultsScene(this, order), true); this.ui.show('verdict'); this.ui.verdict(b, { won, fell, fresh, progress });
    for (let i = 0; i < 3; i++) if (fresh & (1 << i)) setTimeout(() => { if (this.state === 'verdict') this.audio.play('perfect'); }, 350 + i * 320);
  }

  startMatch() {
    if (this.net) { this.net.say({ t: 'start' }); return; } // online the server starts it, for everybody
    this._leave();
    if (this.building) this.stage.move(this.building);
    this._dress(); const m = new Match(this, this.settings.character, this.building); if (m.sim.boss) m.views[m.sim.boss.slot].m.boss(true); if (this.building) m.goals = new Goals(this.building, m.sim, m.me);
    this._beginMatch(m);
  }

  /** Another one with the same people? The server starts as soon as everybody has said so. */
  ready() { const l = this.net?.lobby, me = l?.players[l.you]; if (me) this.net.say({ t: 'ready', v: !me.ready }); }

  _beginMatch(match) {
    this.state = 'match'; this.stage.pace.rest(1.5);
    this.match = match; this.stage.arena.calm = false; this.cinema.reset(match); this.focus = match.me;
    this.input.enabled = true;
    const rig = this.stage.rig;
    rig.focus.set(0, 0, 0); rig.dist = 16;
    // Hang over the edge first, so everybody knows what is at stake. Then turn to the fighters.
    const V = (x, y, z) => new THREE.Vector3(x, y, z), dx = ROOF.arena.halfX - 9; // over the corner, however wide the roof
    rig.setShot({ pos: V(12.6 + dx, 7.5, 14.5), look: V(13.5 + dx, -40, -6), fov: 58 }, true);
    rig.setShot({ pos: V(11.2 + dx, 12, 15.5), look: V(11 + dx, -30, -12), fov: 54, rate: 0.9 });
    rig.thenShot({ pos: V(1, 7.2, 14.5), look: V(0, 1.4, -1), fov: 44, rate: 2.3 }, 1.25);
    this.ui.show('hud'); this.ui.startHud(this.match);
  }

  skipIntro() { const s = this.match.sim; if (s.phase === 'countdown' && s.countdown > s.cfg.match.countdown) s.countdown = s.cfg.match.countdown; }

  pause(on) {
    if (this.state !== 'match' || this.menuOpen === on || this.cinema.endT !== null) return;
    this.input.clear();
    this.paused = on && !this.match.online;
    this.menuOpen = on; this.input.enabled = !on && this.match.human.alive;
    this.ui.pause(on);
    if (!on) this.last = performance.now();
  }

  onHumanOut() {
    this.focus = -1; this.input.enabled = false;
    if (this.building) { this.cinema.drop(); return; } // no bots to watch: this is about the way down
    setTimeout(() => { if (this.state === 'match' && this.match && !this.match.human.alive && this.cinema.endT === null) this.ui.spectate(true); }, 1300);
  }

  /** How the last three matches ran on this computer. For the F3 panel; nothing leaves the page. */
  _measure() {
    const m = this.match, f = m.frames, st = this.stage; if (f.t < 10) return;
    this.runs.push({ version: BUILD, seconds: Math.round(f.t), fps: Math.round(f.n / f.t), slowFrames: `${(100 * f.slow / f.n).toFixed(1)} %`, framesOver250ms: f.long, chosen: st.quality, light: f.lite, resolution: +f.scale.toFixed(2), timesInBackground: f.away, matchLost: `${m.online ? 0 : f.lost.toFixed(1)} s`, window: `${innerWidth}x${innerHeight} @${devicePixelRatio}`, online: !!m.online });
    if (this.runs.length > 3) this.runs.shift();
  }

  /** The list of controls is for the first match only. A few seconds of trying things do not count as one. */
  _countMatch() {
    const m = this.match; if (!m || m.counted || (m.sim.phase !== 'over' && m.clock < CONTROLS_FOR)) return;
    m.counted = true; this.settings.set('matches', Math.min(9999, this.settings.matches + 1));
  }

  onMatchEnd(winner, tick) {
    this._countMatch();
    if (this.cinema.falling) return;
    if (this.match.online) this.net?.say(this.match.report(this.stage.scaleK));
    this.cinema.end(tick); this.input.enabled = false; this.ui.spectate(false); this.ui.gravityEnd();
    if (this.menuOpen) { this.menuOpen = false; this.ui.pause(false); }
    this.ui.announce(winner === this.match.me ? 'YOU WIN!' : `${this.match.players[winner].name.toUpperCase()} WINS!`, PARTY_TIME, 'yellow', { big: true, low: true, prio: PRIO.RULES });
    this.audio.play(winner === this.match.me ? 'victory' : 'defeat');
  }

  _toResults() {
    if (this.building) { this._toVerdict(); return; }
    const { sim, me, players, story } = this.match;
    const rows = sim.ranking().map((c) => ({ id: c.rosterId, name: players[c.id].name, me: c.id === me, lives: Math.max(0, c.lives), kos: c.stats.kos, falls: c.stats.falls, damage: Math.round(c.stats.damage), throws: c.stats.throws, trips: c.stats.trips, hangs: c.stats.hangs, saves: c.stats.saves }));
    this._leave(); this.state = 'results'; this._setScene(new ResultsScene(this, rows.map((r) => r.id)), true); this.ui.show('results'); this.ui.results(rows, { story, players, me });
  }

  // --------------------------------------------------------------- online ---
  toOnline(code = '') { this._quitNet(); this._leave(); this._home(); this._dress(false); this.state = 'online'; this._setScene(new MenuScene(this), false); this.ui.show('online'); this.ui.online(code); }

  /** Create a room (no code) or join one. */
  async joinRoom(name, code) {
    if (this.net || this.joining) return;
    this.joining = true;
    this.settings.set('name', cleanName(name));
    this.ui.onlineBusy(code ? 'Joining…' : 'Opening a room…');
    try { code ||= await createRoom(); } catch (err) { this.joining = false; if (this.state === 'online') this.ui.onlineBusy(null, err.message); return; }
    this.joining = false;
    if (this.state !== 'online') return; // changed their mind
    this.net = new NetClient(code, { name: this.settings.name, char: this.settings.character }, {
      lobby: (m) => this._onLobby(m),
      start: (m) => this._onStart(m),
      seat: (m) => { if (this.match?.online) { this.match.players[m.seat].bot = m.bot; if (m.seat !== this.match.me) this.ui.seat(this.match.players[m.seat], m.bot); } },
      snapshot: (b) => { if (this.match?.online) this.match.receive(b); },
      down: () => this.ui.link('RECONNECTING…'),
      up: () => this.ui.link(null),
      closed: (why) => { this.net = null; this.toOnline(cleanCode(code)); this.ui.onlineBusy(null, why); },
    });
  }

  _quitNet() { this.net?.leave(); this.net = null; if (location.hash.startsWith('#room=')) history.replaceState(null, '', location.pathname + location.search); }

  _onLobby(m) {
    history.replaceState(null, '', `#room=${m.code}`);
    if (this.state === 'online') this.toLobby();
    else if (this.state === 'match' && m.phase === 'lobby' && !this.match.ended) { const cut = !this.match.decided; this.toLobby(); if (cut) this.ui.link('THE MATCH WAS CUT SHORT', 4); } else { this.scene?.sync?.(); this.ui.lobby(m); }
  }

  toLobby() { this._leave(); this._home(); this._dress(false); this.state = 'lobby'; this._setScene(new LobbyScene(this), false); this.ui.show('lobby'); this.ui.lobby(this.net.lobby); }

  _onStart(m) {
    if (this.match?.online && this.match.seed === m.seed && !this.match.ended) return; // same match, we just reconnected
    this._leave(); this._home(); this._dress(false); this.debug.resetBalance();
    this._beginMatch(new NetMatch(this, m, this.net));
  }

  // ---------------------------------------------------------------- frame ---
  _frame(now) {
    const raw = (now - this.last) / 1000; this.last = now;
    const dt = Math.min(Math.max(raw, 0), LONGEST);
    this.debug.frame(raw);
    if (this.paused) { this.stage.rig.update(0.0001, this.match.actors, this.focus); this.stage.render(0, null); return; }
    if (!document.hidden && this.stage.adapt(raw) && !this.net) this.ui.link('LIGHT GRAPHICS ON: THIS COMPUTER IS BUSY', 4, true);
    let grav = null, chars = null, pace = 1;
    if (this.match) {
      const F = this.match.frames; if (!document.hidden && raw < 5) { F.n++; F.t += raw; if (raw > 1 / 40) F.slow++; if (raw > 0.25) F.long++; F.lost += Math.max(0, raw - dt); F.lite = Math.max(F.lite, this.stage.lite); F.scale = Math.min(F.scale, this.stage.scaleK); }
      const m = this.match, rig = this.stage.rig;
      if (m.sim.phase !== 'countdown' || m.sim.countdown < 2) rig.setShot(null); // back to the fight, unless something bigger is going on
      pace = this.cinema.frame(dt); m.update(dt * pace); grav = m.sim.gravity; chars = m.actors;
      if (this.cinema.over) { this._toResults(); rig.update(dt, null, -1); this.stage.render(dt, null); return; }
      this.ui.updateHud(m, dt);
    } else this.scene?.update(dt);
    this.stage.rig.update(dt, chars, this.focus);
    this.stage.render(dt * pace, grav);
  }
}
