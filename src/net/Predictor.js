import { Simulation } from '../sim/Simulation.js';
import { CONFIG } from '../config.js';
import { NULL_COMMAND } from '../sim/command.js';
import { applySnapshot, BATCH, encodeCommands, openSnapshot, quantize, TICK_MS } from './protocol.js';

const RING = 256;
const TARGET_LEAD = 2;       // ticks our commands should arrive before the server needs them
const MAX_PAUSE = 14;        // ticks: slower pictures than that cannot be made up for
const WINDOW = 2000;         // ms of arrival history that decides how far to run ahead
const MAX_AHEAD = 45;        // ticks to keep guessing without news from the server
const SNAP_DISTANCE = 2.2;   // corrections beyond this are teleports, not mistakes
const SAME_SWING = 6;        // ticks: a late command starts the same swing a little later on the server
const ECHO = 3;              // ticks: the same thing again this soon is the same thing, simulated twice
const SETTLE = 13;           // 1/s, how fast visible corrections fade
/** Things the local player causes. They are shown at once; the server's copy is then skipped. */
const OWN = {
  attack: 'id', jump: 'id', land: 'id', dash: 'id', block: 'id', recover: 'id', struggle: 'id', braced: 'id', grab: 'id', throw: 'id', release: 'id', fall: 'id',
  stumble: 'id', trip: 'id', teeter: 'id', flap: 'id', hang: 'id', climb: 'id', climbed: 'id', slip: 'id', reach: 'id', rescue: 'id', rescued: 'id', overboard: 'id', yank: 'id', betray: 'id', lifted: 'id', boing: 'id',
  hit: 'by', guardBreak: 'by', propHit: 'by', stomp: 'by',
};
/** Still worth telling a player who looked away for a while. */
const LASTING = new Set(['gravityWarn', 'gravityStart', 'gravityEnd', 'crumble', 'suddenDeath', 'tilt', 'matchEnd']);
const keyOf = (e) => `${e.type}|${e.id}|${e.by}|${e.kind}|${e.phase}|${e.target}`;
const lerp = (a, b, k) => a + (b - a) * k;

/** Smoothed copy of a moving thing. Everything except the pose is read from the original. */
function ghostOf(o) {
  const g = Object.create(o);
  g.src = o; g.pos = { x: 0, y: 0, z: 0 }; g.rot = { x: 0, y: 0, z: 0, w: 1 }; g.prevPos = g.pos; g.prevRot = g.rot;
  g.off = { x: 0, y: 0, z: 0 }; g.turn = { x: 0, y: 0, z: 0, w: 1 }; g.shown = false;
  return g;
}
const mul = (a, b) => ({ x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z });

/**
 * Client side of an online match. Runs the same simulation as the server a few
 * ticks ahead of it, so the local player never waits for the network:
 *   1. our commands are applied at once and sent along with their tick number
 *   2. every server snapshot replaces the whole state
 *   3. the ticks since then are simulated again with our remembered commands
 * What is left of a wrong guess is hidden by easing the picture, not the state.
 */
export class Predictor {
  /** @param {{seed: number, cast: string[], you: number, send: (buf: ArrayBuffer) => void, rtt?: number}} o */
  constructor({ seed, cast, you, send, rtt = 80 }) {
    this.sim = new Simulation({ seed, roster: cast });
    this.me = you; this.send = send; this.rtt = rtt;
    this.actors = this.sim.characters.map(ghostOf); this.props = this.sim.props.map(ghostOf);
    this.snap = null; this.news = []; this.newest = 0;
    this.ring = Array(RING).fill(null);      // our commands by tick
    this.clockAt = new Float64Array(RING);   // clock offset in force when that tick was issued
    this.clock = null;                       // server tick = now / TICK_MS + clock
    this.margins = []; this.acked = 0;       // newest of our ticks the server has confirmed
    this.out = []; this.outTick = 0;
    this.predicted = []; this.fresh = [];
    this.swings = [];                        // own hits already on screen: { id, swing, tick, sure }
    this.known = this.sim.characters.map(() => ({ x: 0, y: 0, z: 0 })); // where the server last saw everybody
    this.sim.combat.doubt = (c, o, at, r, kind) => this._doubt(c, o, at, r, kind);
    this.frames = []; this.pause = 0;        // lengths of our own pictures, in ticks
    this.shown = []; this.slack = 0.35;
    this.alpha = 0; this.lastNow = null; this.stalled = false; this.steps = 0;
    this.stats = { lead: 0, ahead: 0, error: 0, resims: 0, off: 0, corrections: 0, hits: 0, falseHits: 0, lateHits: 0 };
  }

  /** Accept a snapshot buffer from the server. */
  receive(buf, now) {
    const s = openSnapshot(buf);
    if (!s || s.tick <= this.newest) return;
    this.newest = s.tick;
    this.snap = s; // replaces an older one, but every snapshot may carry events
    for (const e of s.events) this.news.push(e);
    if (this.news.length > 200) this.news = this.news.filter((e) => LASTING.has(e.type) || e.tick > s.tick - 60);
    if (this.clock === null || this.stalled) { // first contact, or the first news after a long silence: guess, then steer
      this.clock = s.tick + this.rtt / TICK_MS + TARGET_LEAD + 1 - now / TICK_MS;
      this.margins.length = 0; this.stalled = false;
    } else if (s.lead > -127) {
      this.stats.lead = s.lead;
      const got = s.tick + s.lead, e = this.ring[(got + RING) % RING];
      // Only a command that has just arrived tells something about the delay; silence does not.
      if (got > this.acked && e && e.tick === got) this.margins.push({ now, m: s.lead - this.clockAt[got % RING] });
      this.acked = Math.max(this.acked, got);
      while (this.margins.length && now - this.margins[0].now > WINDOW) this.margins.shift();
    }
  }

  /**
   * Run ahead just far enough that the worst recent command still arrived in time.
   * Commands leave once per picture, so whoever draws slowly has to be ahead by
   * the longest recent picture too, or the server waits for the next one in vain.
   * The very longest does not count: one hiccup is no habit.
   */
  _steerClock(dt) {
    this.frames.push(dt * 1000 / TICK_MS); if (this.frames.length > 40) this.frames.shift();
    this.pause = Math.max(0, Math.min(MAX_PAUSE, [...this.frames].sort((a, b) => b - a)[1] ?? 0) - 2);
    if (this.margins.length < 8) return;
    let worst = Infinity;
    for (const x of this.margins) worst = Math.min(worst, x.m);
    const gap = TARGET_LEAD + this.pause - worst - this.clock;
    if (gap > 12 || gap < -20) { this.clock += gap; this.margins.length = 0; return; }
    const rate = gap > 3 ? 10 : gap > 0 ? 4 : 1.2; // ticks per second; 1.2 is 2 % slower, nobody notices
    this.clock += Math.max(-rate * dt, Math.min(rate * dt, gap));
  }

  /**
   * Advance to `now` (ms).
   * @param {(pos: object) => object} sample reads the local player's input
   */
  advance(now, sample) {
    const dt = this.lastNow === null ? 0 : Math.min(0.25, (now - this.lastNow) / 1000);
    this.lastNow = now; this.steps = 0;
    if (this.clock === null) return;
    this._steerClock(dt);
    let time = now / TICK_MS + this.clock;
    this.stalled = time > this.newest + MAX_AHEAD;
    if (this.stalled) time = this.newest + MAX_AHEAD;
    const want = Math.max(Math.floor(time), this.newest + 1);

    if (this.snap) this._reconcile(want);
    // New ticks, with live input. After a long pause only the last few are worth playing.
    const sim = this.sim, me = sim.characters[this.me];
    if (!this.stalled && want - sim.tick > 30) this._replay(want - 4);
    while (sim.tick < want) {
      const tick = sim.tick + 1, cmd = quantize(me.active ? sample(me.pos) : NULL_COMMAND);
      this.ring[tick % RING] = { tick, cmd };
      // Dragged along by a server that is further than we thought? Then that is the real offset.
      this.clockAt[tick % RING] = Math.max(this.clock, tick - now / TICK_MS);
      if (!this.stalled) this._post(tick, cmd);
      this._step(cmd); this.steps++;
      for (const e of sim.events) this._own(e);
      sim.events.length = 0;
    }
    this.alpha = Math.max(0, Math.min(1, time - Math.floor(time)));
    this.stats.ahead = sim.tick - this.newest;
    this._present(dt);
  }

  /** The match is decided: let the last pictures play out without the server. */
  coast(dt) {
    this.steps = 0;
    for (this.alpha += dt * 1000 / TICK_MS; this.alpha >= 1; this.alpha--) {
      this.sim.step([]); this.steps++;
      for (const e of this.sim.events) this.fresh.push(e);
      this.sim.events.length = 0;
    }
    this._present(dt);
  }

  _step(own) {
    const c = this.sim.characters, cmds = this.cmds ??= [null, null, null, null];
    for (let i = 0; i < c.length; i++) cmds[i] = i === this.me ? own : c[i].cmd; // others keep doing what they did
    this.sim.step(cmds);
  }

  _replay(to) {
    const sim = this.sim;
    while (sim.tick < to) { const e = this.ring[(sim.tick + 1) % RING]; this._step(e && e.tick === sim.tick + 1 ? e.cmd : NULL_COMMAND); this.stats.resims++; }
    sim.events.length = 0;
  }

  _reconcile(want) {
    const sim = this.sim, reached = sim.tick, all = [...this.actors, ...this.props];
    for (const g of all) this._pose(g, this.alpha, g.was ??= { pos: {}, rot: {} });
    applySnapshot(sim, this.snap); this.snap = null;
    sim.characters.forEach((c, i) => Object.assign(this.known[i], c.pos));
    this._replay(Math.min(want, Math.max(reached, sim.tick)));
    for (const g of all) this._absorb(g);
    for (const e of this.news) {
      if (e.tick < this.newest - 60 && !LASTING.has(e.type)) continue;
      if (e.type === 'hit' && e.by === this.me && Number.isFinite(e.swing)) { // the server names the swing, so there is no guessing which hit it means
        const h = this._swing(e); this.stats.hits++;
        if (h) { h.sure = true; continue; }
        this.swings.push({ id: e.id, swing: e.swing, tick: e.tick, sure: true }); this.stats.lateHits++; this.fresh.push(e); continue;
      }
      const k = keyOf(e), i = this.predicted.findIndex((p) => p.key === k && Math.abs(p.tick - e.tick) <= 20);
      if (i >= 0) this.predicted.splice(i, 1); else this.fresh.push(e);
    }
    this.news.length = 0;
    this.swings = this.swings.filter((h) => { if (h.tick > this.newest - 40) return true; if (!h.sure) this.stats.falseHits++; return false; });
    this.predicted = this.predicted.filter((p) => p.tick > this.newest - 60);
  }

  _swing(e) { return this.swings.find((h) => h.id === e.id && Math.abs(h.swing - e.swing) <= SAME_SWING); }

  /**
   * One of our punches would connect, if everybody else kept doing what they did
   * when the server last heard of them. Would it also connect if they had stopped?
   * If not, the picture waits for the server: a late heavy punch is better than
   * one that never happened. Light ones are shown at once, they weigh little.
   */
  _doubt(c, o, at, r, kind) {
    if (c.id !== this.me || kind === 'light') return false;
    const k = this.known[o.id], C = CONFIG.character, half = C.height / 2 - C.radius;
    return Math.hypot(k.x - at.x, Math.max(0, Math.abs(k.y - at.y) - half), k.z - at.z) > C.radius + r + this.slack;
  }

  _own(e) {
    if (e[OWN[e.type]] !== this.me || (e.type === 'hit' && e.kind === 'body')) return;
    if (e.type === 'hit' && Number.isFinite(e.swing)) {
      if (this._swing(e)) return;
      this.swings.push({ id: e.id, swing: e.swing, tick: e.tick, sure: false }); this.fresh.push(e); return;
    }
    const key = keyOf(e);
    if (this.shown.some((p) => p.key === key && Math.abs(p.tick - e.tick) <= ECHO)) return; // our clock stepped back and we lived this moment again
    this.shown.push({ key, tick: e.tick }); if (this.shown.length > 32) this.shown.shift();
    this.predicted.push({ key, tick: e.tick });
    if (this.predicted.length > 64) this.predicted.shift();
    this.fresh.push(e);
  }

  // ------------------------------------------------------------- smoothing ---

  _pose(g, a, to) {
    const o = g.src, p = o.prevPos, q = o.pos, r = o.prevRot, s = o.rot;
    to.pos.x = lerp(p.x, q.x, a) + g.off.x; to.pos.y = lerp(p.y, q.y, a) + g.off.y; to.pos.z = lerp(p.z, q.z, a) + g.off.z;
    const k = r.x * s.x + r.y * s.y + r.z * s.z + r.w * s.w < 0 ? -1 : 1;
    let x = lerp(r.x, s.x * k, a), y = lerp(r.y, s.y * k, a), z = lerp(r.z, s.z * k, a), w = lerp(r.w, s.w * k, a);
    const l = Math.hypot(x, y, z, w) || 1; x /= l; y /= l; z /= l; w /= l;
    Object.assign(to.rot, mul(g.turn, { x, y, z, w }));
  }

  /** Keep the picture where it was; the difference to the new truth becomes the offset. */
  _absorb(g) {
    const was = g.was, now = g.now ??= { pos: {}, rot: {} };
    Object.assign(g.off, { x: 0, y: 0, z: 0 }); Object.assign(g.turn, { x: 0, y: 0, z: 0, w: 1 });
    this._pose(g, this.alpha, now);
    const x = was.pos.x - now.pos.x, y = was.pos.y - now.pos.y, z = was.pos.z - now.pos.z, d = Math.hypot(x, y, z);
    if (!g.shown || !(d < SNAP_DISTANCE)) return;
    if (g.src.id === this.me && !g.isProp) { this.stats.off += d; this.stats.corrections++; }
    if (!g.isProp) this.stats.error = Math.max(this.stats.error * 0.98, d);
    Object.assign(g.off, { x, y, z });
    const n = now.rot, t = mul(was.rot, { x: -n.x, y: -n.y, z: -n.z, w: n.w }), s = t.w < 0 ? -1 : 1;
    Object.assign(g.turn, { x: t.x * s, y: t.y * s, z: t.z * s, w: t.w * s });
  }

  _present(dt) {
    const keep = Math.exp(-dt * SETTLE);
    for (const list of [this.actors, this.props]) for (const g of list) {
      const on = g.isProp || g.src.active;
      if (!on || !g.shown) { Object.assign(g.off, { x: 0, y: 0, z: 0 }); Object.assign(g.turn, { x: 0, y: 0, z: 0, w: 1 }); }
      g.shown = on;
      g.off.x *= keep; g.off.y *= keep; g.off.z *= keep;
      const t = g.turn; t.x *= keep; t.y *= keep; t.z *= keep; t.w = Math.sqrt(Math.max(0, 1 - t.x * t.x - t.y * t.y - t.z * t.z));
      this._pose(g, this.alpha, g);
    }
  }

  // --------------------------------------------------------------- sending ---

  _post(tick, cmd) {
    if (tick !== this.outTick + this.out.length) this.flush(); // a message holds consecutive ticks only
    if (!this.out.length) this.outTick = tick;
    this.out.push(cmd);
    if (this.out.length >= BATCH) this.flush();
  }
  flush() { if (this.out.length) { this.send(encodeCommands(this.outTick, this.out)); this.out = []; } }

  /** Events to show this frame, own ones first-hand and everybody else's from the server. */
  drain(out) { out.length = 0; for (const e of this.fresh) out.push(e); this.fresh.length = 0; return out; }

  dispose() { this.sim.dispose(); }
}
