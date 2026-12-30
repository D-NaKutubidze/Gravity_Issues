import { DurableObject } from 'cloudflare:workers';
import { initPhysics } from '../src/sim/Simulation.js';
import { CODE_ALPHABET, CODE_LENGTH, isCode, PROTOCOL } from '../src/net/protocol.js';
import { Room } from './Room.js';
import { BUILD } from '../.worker/build.mjs'; // written by scripts/prepare-worker.mjs

const IDLE_CHECK = 10 * 60 * 1000;
const SILENT = 3 * 60 * 1000; // clients ping every 2 s, or once a minute from a background tab
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

/** Same site always; other sites only if ALLOWED_ORIGINS (comma separated, or *) lists them. */
function allowedOrigin(request, env) {
  const origin = request.headers.get('origin');
  if (!origin) return null;
  const list = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (list.includes('*') || list.includes(origin)) return origin;
  try { if (new URL(origin).host === (request.headers.get('host') ?? new URL(request.url).host)) return origin; } catch { /* not a URL */ }
  return false;
}

async function api(request, env, url) {
  if (url.pathname === '/api/health') return json({ ok: true, v: PROTOCOL, build: BUILD });

  if (url.pathname === '/api/rooms' && request.method === 'POST') {
    if (env.CREATE_LIMIT) {
      const { success } = await env.CREATE_LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'local' });
      if (!success) return json({ error: 'slow_down' }, 429);
    }
    for (let i = 0; i < 5; i++) {
      const r = crypto.getRandomValues(new Uint32Array(CODE_LENGTH)), code = [...r].map((n) => CODE_ALPHABET[n % CODE_ALPHABET.length]).join('');
      if (await env.ROOMS.getByName(code).open(code)) return json({ code });
    }
    return json({ error: 'busy' }, 503);
  }

  const ws = /^\/api\/rooms\/([A-Z]+)\/ws$/.exec(url.pathname);
  if (ws && isCode(ws[1])) {
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'websocket_only' }, 426);
    return env.ROOMS.getByName(ws[1]).fetch(request);
  }
  return json({ error: 'not_found' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    const origin = allowedOrigin(request, env);
    if (origin === false) return json({ error: 'origin' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': origin ?? '', 'access-control-allow-methods': 'GET, POST', 'access-control-max-age': '86400' } });
    const res = await api(request, env, url);
    if (!origin || res.status === 101) return res;
    const out = new Response(res.body, res);
    out.headers.set('access-control-allow-origin', origin); out.headers.set('vary', 'origin');
    return out;
  },
};

/**
 * One instance per room code. The lobby may hibernate: who sits where is stored
 * with each socket. A running match lives in memory and keeps the object awake.
 */
export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.timer = null; this.room = null;
    // Answered by the runtime without waking the room; clients use it to measure their ping.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    const meta = ctx.storage.kv.get('room');
    if (meta) this._build(meta);
  }

  _build(meta) {
    const send = (ws, data) => { try { ws.send(data); } catch { /* closing: webSocketClose follows */ } };
    this.room = new Room(meta.code, {
      send,
      close: (ws, code, why) => { try { ws.close(code, why); } catch { /* already closed */ } },
      save: (ws, p) => ws.serializeAttachment({ slot: p.slot, name: p.name, char: p.char, token: p.token, order: p.order }),
      log: (record) => console.log(JSON.stringify(record)),
    }, { difficulty: meta.difficulty, build: BUILD });
    for (const ws of this.ctx.getWebSockets()) { const saved = ws.deserializeAttachment(); if (saved) this.room.restore(ws, saved); }
    // Sockets that outlived a match which did not: tell them where they are.
    if (this.room.connected.length) this.room._announce();
  }

  /** Reserve this code. False if somebody is using it. */
  async open(code) {
    if (this.room) return false;
    const meta = { code, difficulty: 'normal' };
    this.ctx.storage.kv.put('room', meta);
    await this.ctx.storage.setAlarm(Date.now() + IDLE_CHECK);
    this._build(meta);
    return true;
  }

  /** Forget rooms nobody is in, and players whose computer vanished without a goodbye. */
  async alarm() {
    for (const ws of this.ctx.getWebSockets()) {
      const last = this.ctx.getWebSocketAutoResponseTimestamp(ws);
      if (last && Date.now() - last.getTime() > SILENT) { this.room?.close(ws, Date.now()); try { ws.close(1001, 'silent'); } catch { /* already closed */ } }
    }
    if (this.room?.connected.length) { await this.ctx.storage.setAlarm(Date.now() + IDLE_CHECK); return; }
    this._sleep(); this.room = null;
    await this.ctx.storage.deleteAll();
  }

  async fetch() {
    const { 0: client, 1: server } = new WebSocketPair();
    if (!this.room) { // accept first: a browser cannot see why a handshake was refused
      server.accept(); server.send(JSON.stringify({ t: 'refused', why: 'no_room' })); server.close(4000, 'no_room');
      return new Response(null, { status: 101, webSocket: client });
    }
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, data) {
    if (!this.room) { ws.close(4000, 'no_room'); return; }
    if (!this.room.busy && typeof data === 'string' && /"(start|ready)"/.test(data)) await initPhysics();
    const level = this.room.difficulty;
    this.room.message(ws, data, Date.now());
    if (this.room.difficulty !== level) this.ctx.storage.kv.put('room', { code: this.room.code, difficulty: this.room.difficulty });
    this._wake();
  }

  async webSocketClose(ws, code) {
    this.room?.close(ws, Date.now()); if (this.room) this._wake(); // the others may all have been ready
    // Finish the handshake, or the browser keeps waiting. 1005 and 1006 are not allowed on the wire.
    try { ws.close(code >= 1000 && code < 5000 && ![1005, 1006, 1015].includes(code) ? code : 1000); } catch { /* already closed */ }
  }
  async webSocketError(ws) { this.room?.close(ws, Date.now()); if (this.room) this._wake(); }

  _wake() { if (this.room.busy && !this.timer) this.timer = setInterval(() => this._tick(), 8); }
  _sleep() { clearInterval(this.timer); this.timer = null; }
  _tick() {
    try { this.room.update(Date.now()); } catch (err) {
      console.error('match crashed', BUILD, err);
      this.room.match = null; this.room.startAt = 0; this.room._announce();
    }
    if (!this.room.busy) this._sleep(); // lets the lobby hibernate again
  }
}
