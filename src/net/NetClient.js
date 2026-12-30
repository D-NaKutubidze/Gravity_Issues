import { cleanCode, isCode, PROTOCOL } from './protocol.js';

const BASE = import.meta.env.VITE_SERVER_URL || location.origin;
const api = (path) => new URL(`/api/${path}`, BASE).href;
const RETRY = [400, 800, 1500, 2500, 4000, 4000, 4000]; // ms, about 17 s in total
const tokens = {
  get: (code) => { try { return sessionStorage.getItem(`gi-seat-${code}`) ?? undefined; } catch { return undefined; } },
  set: (code, t) => { try { sessionStorage.setItem(`gi-seat-${code}`, t); } catch { /* private mode: no rejoin after a reload */ } },
};

/** False in builds made for hosts that cannot reach a game server. */
export const ONLINE = import.meta.env.VITE_ONLINE !== 'off' && (import.meta.env.VITE_PORTAL !== 'on' || !!import.meta.env.VITE_SERVER_URL); // on a portal there is no server next door

/** Create a room. Resolves to its code, throws Error('offline' | 'slow_down' | ...). */
export async function createRoom() {
  let r;
  try { r = await fetch(api('rooms'), { method: 'POST', signal: AbortSignal.timeout(8000) }); } catch { throw new Error('offline'); }
  const body = await r.json().catch(() => null);
  if (isCode(body?.code)) return body.code;
  throw new Error(body?.error ?? 'offline');
}

/**
 * The connection to one room. Reconnects by itself and reclaims the seat.
 * `on` receives: lobby(msg) start(msg) seat(msg) snapshot(buffer) down() up() closed(reason)
 */
export class NetClient {
  constructor(code, me, on) {
    this.code = cleanCode(code); this.me = me; this.on = on;
    this.lobby = null; this.rtt = 80; this.tries = 0; this.over = false; this.pingAt = 0; this.pongAt = 0;
    this._open();
    this.timer = setInterval(() => this._ping(), 2000);
  }

  get isHost() { return !!this.lobby && this.lobby.you === this.lobby.host; }

  _open() {
    const url = new URL(api(`rooms/${this.code}/ws`)); url.protocol = url.protocol.replace('http', 'ws');
    const ws = this.ws = new WebSocket(url); ws.binaryType = 'arraybuffer';
    const mine = (f) => (e) => { if (this.ws === ws && !this.over) f(e); }; // ignore a socket we already gave up on
    ws.onopen = mine(() => { this.pingAt = 0; this.pongAt = performance.now(); this.say({ t: 'hello', v: PROTOCOL, ...this.me, char: this.lobby?.players[this.lobby.you]?.char ?? this.me.char, token: tokens.get(this.code) }); this._ping(); });
    ws.onmessage = mine((e) => this._message(e.data));
    ws.onclose = mine((e) => this._dropped(e.code === 4001 ? 'replaced' : e.code === 1008 ? 'kicked' : null));
  }

  _message(d) {
    if (typeof d !== 'string') { this.on.snapshot(d); return; }
    if (d === 'pong') { this.pongAt = performance.now(); const t = this.pongAt - this.pingAt; this.rtt = this.measured ? this.rtt * 0.7 + t * 0.3 : t; this.measured = true; this.pingAt = 0; return; }
    let m; try { m = JSON.parse(d); } catch { return; }
    if (m.t === 'refused') { this._end(m.why); return; }
    if (m.t === 'lobby') {
      const back = this.tries > 0; this.tries = 0;
      this.lobby = m; tokens.set(this.code, m.token);
      if (back) this.on.up();
      this.on.lobby(m);
    } else if (m.t === 'start') this.on.start(m); else if (m.t === 'seat') this.on.seat(m);
  }

  _ping() {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (this.pingAt && now - this.pongAt > 7000) { const dead = this.ws; this.ws = null; dead.close(); this._dropped(null); return; }
    if (!this.pingAt) { this.pingAt = now; this.ws.send('ping'); }
  }

  _dropped(reason) {
    if (reason || !this.lobby || this.tries >= RETRY.length) { this._end(reason ?? (this.lobby ? 'lost' : 'offline')); return; }
    if (this.tries === 0) this.on.down();
    this.retry = setTimeout(() => { if (!this.over) this._open(); }, RETRY[this.tries++]);
  }

  _end(reason) { if (this.over) return; this._stop(); this.on.closed(reason); }
  _stop() { this.over = true; clearInterval(this.timer); clearTimeout(this.retry); }

  say(m) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  sendBinary(b) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(b); }

  /** Give up the seat for good. */
  leave() { if (this.over) return; this.say({ t: 'leave' }); this._stop(); this.ws?.close(1000); }
}
