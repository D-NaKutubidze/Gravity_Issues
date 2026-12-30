import { CONFIG, ROSTER } from '../src/config.js';
import { NULL_COMMAND } from '../src/sim/command.js';
import { MatchHost } from '../src/sim/MatchHost.js';
import { addressed, BATCH, cleanName, decodeCommands, encodeSnapshot, PROTOCOL, TICK_MS } from '../src/net/protocol.js';

export const SEATS = 4;
export const LEVELS = ['easy', 'normal', 'hard'];
const CLOCK = CONFIG.match.duration;
const RING = 128;               // buffered commands per player, about two seconds
const NEUTRAL_AFTER = 250;      // ms without input until the character stops repeating the last command
const BOT_AFTER = 3000;         // ms without input until a bot plays on
const EMPTY_AFTER = 8000;       // ms without a single connected player until the match is dropped
const OVER_TICKS = 200;         // how long the winner may celebrate before the lobby reopens
const AGAIN_AFTER = 3000;       // ms between everybody being ready and the next match; somebody who is alone need not wait
const MAX_MESSAGES = 120;       // per second and connection; a healthy client sends about 31
const aiOf = new Map(ROSTER.map((r) => [r.id, r.ai]));

/** A number a client claims, or null. */
const claim = (x, max) => (Number.isFinite(x) && x >= 0 && x <= max ? Math.round(x * 100) / 100 : null);

/**
 * One private room: lobby, seats and the authoritative match.
 *
 * Knows nothing about Cloudflare or sockets. The owner passes messages in, calls
 * `update(now)` while `busy`, and provides `io`:
 *   io.send(conn, stringOrBuffer)   io.close(conn, code, reason)   io.save(conn, player)
 *   io.log(record)   one technical summary per match: numbers only, no names, no addresses
 * `build` names the version in that summary.
 */
export class Room {
  constructor(code, io, { difficulty = 'normal', random = Math.random, build = 'local' } = {}) {
    this.code = code; this.io = io; this.random = random; this.build = build;
    this.difficulty = LEVELS.includes(difficulty) ? difficulty : 'normal';
    /** @type {(null|object)[]} */
    this.players = Array(SEATS).fill(null);
    this.order = 0;
    this.match = null;
    this.now = 0;
    this.startAt = 0;            // the next match begins by itself then, 0 = it does not
    this.rounds = 0; this.last = []; // matches played in this room, and who played the latest
  }

  get busy() { return this.match !== null || this.startAt > 0; }
  get connected() { return this.players.filter((p) => p?.conn); }
  /** The longest-present connected player runs the lobby. */
  get host() { return this.connected.sort((a, b) => a.order - b.order)[0] ?? null; }
  _of(conn) { return this.players.find((p) => p && p.conn === conn) ?? null; }

  // ------------------------------------------------------------- messages ---

  message(conn, data, now) {
    this.now = now;
    const p = this._of(conn);
    if (p) {
      if (now - p.windowAt >= 1000) { p.windowAt = now; p.count = 0; }
      if (++p.count > MAX_MESSAGES) { this.io.close(conn, 1008, 'too many messages'); this.close(conn, now); return; }
    }
    if (typeof data !== 'string') { if (p) this._commands(p, data); return; }
    let m;
    try { m = data.length <= 512 ? JSON.parse(data) : null; } catch { m = null; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') { if (!p) this._hello(conn, m); return; }
    if (!p) return;
    if (m.t === 'leave') { this._leave(p); this.io.close(conn, 1000, 'bye'); return; }
    if (m.t === 'report' && this.match?.seats.includes(p)) { p.report = { rtt: claim(m.rtt, 1e4), error: claim(m.error, 100), fps: claim(m.fps, 1000), slow: claim(m.slow, 100), scale: claim(m.scale, 4), lite: claim(m.lite, 2), away: claim(m.away, 1000), hits: claim(m.hits, 1e4), falseHits: claim(m.falseHits, 1e4), lateHits: claim(m.lateHits, 1e4) }; return; }
    if (m.t === 'ready') { this._ready(p, m.v === true); return; }
    if (this.match) return; // the rest is lobby business
    if (m.t === 'pick' && aiOf.has(m.char) && !this.players.some((o) => o && o !== p && o.char === m.char)) { p.char = m.char; this._changed(p); }
    if (p !== this.host) return;
    if (m.t === 'difficulty' && LEVELS.includes(m.v)) { this.difficulty = m.v; this._changed(); }
    if (m.t === 'start') this.start();
  }

  _refuse(conn, why) { this.io.send(conn, JSON.stringify({ t: 'refused', why })); this.io.close(conn, 4000, why); }

  _hello(conn, m) {
    if (m.v !== PROTOCOL) { this._refuse(conn, 'version'); return; }
    // Same browser tab coming back after a dropped connection.
    const back = typeof m.token === 'string' ? this.players.find((p) => p && p.token === m.token) : null;
    if (back) {
      if (back.conn) this.io.close(back.conn, 4001, 'replaced');
      back.conn = conn; back.heard = this.now; back.newest = 0; back.ring.fill(null);
      this.io.save(conn, back); this._announce(back);
      const seat = this.match ? this.match.seats.indexOf(back) : -1;
      if (seat >= 0) this._sendStart(back, seat);
      return;
    }
    const slot = this.players.indexOf(null);
    if (slot < 0) { this._refuse(conn, 'full'); return; }
    const taken = new Set(this.players.filter(Boolean).map((p) => p.char));
    const free = ROSTER.map((r) => r.id).filter((c) => !taken.has(c));
    const p = this._player({
      slot, name: cleanName(m.name) || `PLAYER ${slot + 1}`, char: free.includes(m.char) ? m.char : free[0],
      token: crypto.randomUUID(), order: ++this.order,
    }, conn);
    p.ready = !!this.match; // came to play, and has to wait anyway
    this.players[slot] = p;
    this._again(); this._changed(p);
  }

  _player(saved, conn) {
    return { ...saved, conn, heard: this.now, goneAt: 0, newest: 0, late: 0, last: NULL_COMMAND, ring: Array(RING).fill(null), windowAt: this.now, count: 0, bot: false, ready: false };
  }

  /** Rebuild the lobby after the process was suspended. `saved` is what io.save received. */
  restore(conn, saved) {
    this.players[saved.slot] = this._player(saved, conn);
    this.order = Math.max(this.order, saved.order);
  }

  close(conn, now) {
    this.now = now;
    const p = this._of(conn);
    if (!p) return;
    if (this.match?.seats.includes(p)) { p.conn = null; p.goneAt = now; this._announce(); } else this._leave(p);
  }

  _leave(p) {
    this.players[p.slot] = null;
    p.conn = null; p.goneAt = this.now; p.left = true;
    const seat = this.match ? this.match.seats.indexOf(p) : -1;
    if (seat >= 0 && this.match.sim.phase !== 'over') this.match.record[this.match.sim.characters[seat].alive ? 'leftPlaying' : 'leftWatching']++;
    this._again(); this._announce();
  }

  // ---------------------------------------------------------------- lobby ---

  /** "I want another one." Possible as soon as somebody has nothing left to do in the match that is running. */
  _ready(p, on) {
    const m = this.match, seat = m ? m.seats.indexOf(p) : -1;
    if (seat >= 0 && m.sim.phase !== 'over' && m.sim.characters[seat].alive) return;
    if (p.ready === on) return;
    p.ready = on; if (m && on && seat >= 0) m.record.readyEarly++;
    this._again(); this._announce();
  }

  /** Everybody who is still here is ready: go on without anybody having to press start. */
  _again() {
    const all = this.connected; if (this.match || !all.length || !all.every((p) => p.ready)) this.startAt = 0;
    else this.startAt ||= this.now + (all.length > 1 ? AGAIN_AFTER : 300);
  }

  _changed(p) { if (p) this.io.save(p.conn, p); this._announce(); }

  _announce(only) {
    const host = this.host, msg = {
      t: 'lobby', code: this.code, phase: this.match ? 'match' : 'lobby', difficulty: this.difficulty, host: host ? host.slot : null, startIn: this.startAt ? Math.max(0, this.startAt - this.now) : null,
      players: this.players.map((p) => (p ? { name: p.name, char: p.char, on: !!p.conn, ready: p.ready } : null)),
    };
    for (const p of only ? [only] : this.connected) this.io.send(p.conn, JSON.stringify({ ...msg, you: p.slot, token: p.token }));
  }

  // ---------------------------------------------------------------- match ---

  start() {
    if (this.match || !this.connected.length) return;
    const seats = this.players.map((p) => (p?.conn ? p : null)), auto = this.startAt > 0, again = seats.filter((p) => p && this.last.includes(p.token)).length;
    this.startAt = 0; this.rounds++; this.last = seats.filter(Boolean).map((p) => p.token);
    const free = ROSTER.map((r) => r.id).filter((c) => !seats.some((p) => p?.char === c));
    const cast = seats.map((p) => p?.char ?? free.shift());
    const seed = Math.floor(this.random() * 2 ** 32);
    const host = new MatchHost(cast.map((rosterId, i) => (seats[i] ? { rosterId } : { rosterId, ai: aiOf.get(rosterId) })), seed, { difficulty: this.difficulty });
    this.match = { host, sim: host.sim, seats, cast, names: seats.map((p) => p?.name ?? null), seed, t0: this.now, done: 0, over: 0, events: [], lastSeen: this.now, external: Array(SEATS).fill(null), record: { stalls: 0, worst: 0, kos: 0, firstKo: null, gravity: [], moments: {}, away: 0, late: 0, leads: 0, lead: 0, thin: 0, again, auto, readyEarly: 0, leftPlaying: 0, leftWatching: 0 } };
    seats.forEach((p) => { if (p) { p.heard = this.now + 1500; p.newest = 0; p.late = 0; p.last = NULL_COMMAND; p.ring.fill(null); p.bot = false; p.report = null; p.ready = false; } });
    this._announce();
    seats.forEach((p, i) => { if (p) this._sendStart(p, i); });
  }

  _sendStart(p, seat) {
    const m = this.match;
    this.io.send(p.conn, JSON.stringify({ t: 'start', seed: m.seed, you: seat, cast: m.cast, names: m.names, bots: m.host.bots.map(Boolean) }));
  }

  _commands(p, data) {
    const m = this.match, msg = decodeCommands(data);
    if (!m || !msg || !m.seats.includes(p)) return;
    p.heard = Math.max(p.heard, this.now);
    msg.cmds.forEach((cmd, i) => {
      const tick = msg.tick + i;
      if (tick > m.sim.tick + RING - 8) return;
      p.newest = Math.max(p.newest, tick);
      if (tick > m.sim.tick) p.ring[tick % RING] = { tick, cmd };
      else { p.late |= cmd.buttons & ~p.last.buttons; m.record.late++; } // too late to be on time, but a button press still counts
    });
  }

  /** What this player does on the next tick. */
  _take(p, tick) {
    const e = p.ring[tick % RING];
    if (e && e.tick === tick) p.last = e.cmd;
    else if (this.now - p.heard > NEUTRAL_AFTER) p.last = NULL_COMMAND;
    if (!p.late) return p.last;
    const c = { ...p.last, buttons: p.last.buttons | p.late };
    p.late = 0;
    return c;
  }

  _seatDriver(i) {
    const m = this.match, p = m.seats[i];
    const away = p.left || (p.conn ? this.now - p.heard > BOT_AFTER : this.now - Math.min(p.goneAt, p.heard) > BOT_AFTER / 2);
    if (away === p.bot) return;
    if (away) m.record.away++;
    p.bot = away; p.ring.fill(null); p.late = 0; p.last = NULL_COMMAND;
    m.host.setBot(i, away ? aiOf.get(m.cast[i]) : null);
    for (const o of this.connected) this.io.send(o.conn, JSON.stringify({ t: 'seat', seat: i, bot: away }));
  }

  /** Run every tick that is due. Call often while `busy`. */
  update(now) {
    this.now = now;
    const m = this.match;
    if (!m) { if (this.startAt && now >= this.startAt) this.start(); return; }
    if (m.seats.some((p) => p?.conn)) m.lastSeen = now;
    if (now - m.lastSeen > EMPTY_AFTER) { this._finish('empty'); return; }
    let due = Math.floor((now - m.t0) / TICK_MS) - m.done;
    if (due > 6) { m.record.stalls++; m.record.worst = Math.max(m.record.worst, due); }
    if (due > 20) { m.t0 += (due - 20) * TICK_MS; due = 20; } // the process stalled: resume, do not race
    for (; due > 0; due--) {
      m.done++;
      const tick = m.sim.tick + 1;
      for (let i = 0; i < SEATS; i++) if (m.seats[i]) { this._seatDriver(i); m.external[i] = this._take(m.seats[i], tick); }
      m.host.step(m.external);
      for (const e of m.sim.events) { m.events.push(e); this._note(m, e); }
      m.sim.events.length = 0;
      if (m.sim.phase === 'over' && ++m.over > OVER_TICKS) { this._finish(); return; }
      if (m.sim.tick % BATCH === 0) this._broadcast();
    }
  }

  _broadcast() {
    const m = this.match, snap = encodeSnapshot(m.sim, m.events);
    m.events.length = 0;
    for (const p of m.seats) if (p?.conn && p.newest && !p.bot) { const l = p.newest - m.sim.tick, r = m.record; r.leads++; r.lead += l; if (l < 1) r.thin++; }
    for (const p of m.seats) if (p?.conn) this.io.send(p.conn, addressed(snap, p.newest ? p.newest - m.sim.tick : -127));
  }

  _note(m, e) {
    const r = m.record;
    if (e.type === 'ko') { r.kos++; r.firstKo ??= Math.round(CLOCK - m.sim.timeLeft); }
    else if (e.type === 'gravityStart') r.gravity.push(e.kind);
    else if (e.type === 'moment') r.moments[e.kind] = (r.moments[e.kind] ?? 0) + 1;
  }

  /** What somebody needs to know to judge how the match ran, and nothing about who played it. */
  _summary(why) {
    const m = this.match, r = m.record, s = m.sim, people = m.seats.filter(Boolean), won = s.winner ? s.winner.id : -1;
    return {
      event: 'match', build: this.build, round: this.rounds, samePeople: r.again, startedByAll: r.auto, end: why ?? (s.suddenDeath ? 'sudden' : s.timeLeft <= 0 ? 'time' : 'ko'), people: people.length, level: this.difficulty, seconds: Math.round(CLOCK - s.timeLeft + s.suddenT), winner: won < 0 ? null : m.seats[won] ? 'person' : 'bot',
      kos: r.kos, firstKo: r.firstKo, gravity: r.gravity, strips: s.roof.n, moments: r.moments, stalls: r.stalls, worstStall: r.worst, lateCommands: r.late, awayTimes: r.away,
      readyEarly: r.readyEarly, leftPlaying: r.leftPlaying, leftWatching: r.leftWatching, stayed: people.filter((p) => p.conn).length,
      lead: r.leads ? Math.round(r.lead / r.leads * 10) / 10 : null, thinLead: r.leads ? Math.round(1000 * r.thin / r.leads) / 1000 : null, clients: people.map((p) => p.report).filter(Boolean),
    };
  }

  _finish(why) {
    this.io.log?.(this._summary(why));
    this.match.host.dispose();
    this.match = null;
    this.players.forEach((p, i) => { if (p && !p.conn) this.players[i] = null; });
    this._again(); this._announce();
  }
}
