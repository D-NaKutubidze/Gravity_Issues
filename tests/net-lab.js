/**
 * A whole online match in one process: the real Room, real Predictors, and a
 * pretend internet with delay and jitter in between (ordered, like TCP).
 */
import { AIController } from '../src/sim/AIController.js';
import { CONFIG, ROSTER } from '../src/config.js';
import { createRng } from '../src/sim/rng.js';
import { PROTOCOL, TICK_MS } from '../src/net/protocol.js';
import { Predictor } from '../src/net/Predictor.js';
import { Room } from '../server/Room.js';

export class Lab {
  constructor({ delay = 40, jitter = 10, seed = 1, difficulty = 'normal' } = {}) {
    this.now = 1000; this.wire = []; this.delay = delay; this.jitter = jitter; this.rng = createRng(seed); this.clients = [];
    this.closed = []; this.saved = new Map(); this.starved = 0; this.taken = 0;
    this.room = new Room('ABCDE', {
      send: (c, d) => { if (c.open) this._ship(c, 'down', () => c.receive(d)); },
      close: (c, code, why) => { c.open = false; this.closed.push([c.name, code, why]); },
      save: (c, p) => { const { slot, name, char, token, order } = p; this.saved.set(c, { slot, name, char, token, order }); },
    }, { difficulty, random: this.rng.next });
    /** Everything that really happened, as the server saw it. */
    this.truth = [];
    const cast = this.room._broadcast.bind(this.room);
    this.room._broadcast = () => { for (const e of this.room.match.events) this.truth.push(e); cast(); };
    const take = this.room._take.bind(this.room);
    this.room._take = (p, t) => { if (this.room.match.sim.phase === 'fight' && !p.bot) { this.taken++; if (p.ring[t % 128]?.tick !== t) this.starved++; } return take(p, t); };
  }
  _ship(c, way, f) {
    const at = Math.max(this.now + this.delay + this.rng.next() * this.jitter, c[way] ?? 0); // never overtakes
    c[way] = at; this.wire.push({ at, f }); this.wire.sort((a, b) => a.at - b.at);
  }
  /** @param {{name: string, char?: string, fps?: number, play?: (sim, me) => object}} o */
  join({ name, char, fps = 60, token, play } = {}) {
    const lab = this, c = {
      name, open: true, lobby: null, start: null, refused: null, net: null, frame: 1000 / fps, next: this.now + this.rng.next() * 16, shown: [], asleep: false, seatNews: [], onFrame: null,
      receive(d) {
        if (typeof d !== 'string') { c.net?.receive(d, lab.now); return; }
        const m = JSON.parse(d);
        if (m.t === 'lobby') c.lobby = m; else if (m.t === 'refused') c.refused = m.why; else if (m.t === 'seat') c.seatNews.push(m);
        else if (m.t === 'start') { c.start = m; c.net?.dispose(); c.net = new Predictor({ seed: m.seed, cast: m.cast, you: m.you, rtt: lab.delay * 2, send: (b) => c.say(b) }); c.ai = new AIController(c.net.sim, m.you, ROSTER.find((r) => r.id === m.cast[m.you]).ai, m.seed + m.you, 'normal'); }
      },
      say(d) { if (c.open) lab._ship(c, 'up', () => { if (c.open) lab.room.message(c, typeof d === 'string' || d instanceof ArrayBuffer ? d : JSON.stringify(d), lab.now); }); },
      drop() { c.open = false; lab.room.close(c, lab.now); },
      draw() {
        if (!c.net || c.asleep) return;
        const n = c.net; n.advance(lab.now, () => (n.sim.phase === 'fight' ? (play ? play(n.sim, c.start.you) : c.ai.command(CONFIG.physics.dt)) : { mx: 0, mz: 0, aim: null, buttons: 0 }));
        for (const e of n.drain([])) c.shown.push({ ...e, at: lab.now });
        c.onFrame?.(c);
      },
    };
    this.clients.push(c);
    c.say({ t: 'hello', v: PROTOCOL, name, char, token });
    return c;
  }
  /** Whoever arrived first runs the lobby. */
  start() { this.clients.find((c) => c.open && c.lobby && c.lobby.you === c.lobby.host).say({ t: 'start' }); }
  /** Let `ms` pass. `each` runs after every server update. */
  run(ms, each) {
    const end = this.now + ms;
    while (this.now < end) {
      this.now += 1;
      while (this.wire.length && this.wire[0].at <= this.now) this.wire.shift().f();
      if (Math.floor(this.now / 8) !== Math.floor((this.now - 1) / 8)) { const before = this.room.match?.sim.tick; this.room.update(this.now); if (this.room.match && this.room.match.sim.tick !== before) each?.(this.room.match); }
      for (const c of this.clients) if (this.now >= c.next) { c.next += c.frame; c.draw(); }
    }
  }
  dispose() { for (const c of this.clients) c.net?.dispose(); if (this.room.match) this.room._finish(); }
}
export { TICK_MS };
