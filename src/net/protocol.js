/**
 * Wire format of online play.
 *
 * Lobby traffic is JSON text. Match traffic is binary:
 *   client -> server : commands  [1][tick u32][n u8] + n * 6 bytes, consecutive ticks
 *   server -> client : snapshot  [2][lead i8][where events start u16][state, see codec.js][events as JSON]
 */
import { Reader, syncState, Writer } from './codec.js';

export const PROTOCOL = 1;
export const TICK_MS = 1000 / 60;
/** Commands per message and ticks per snapshot. Both 30 messages per second. */
export const BATCH = 2;
export const MAX_BATCH = 12;
export const MAX_NAME = 12;
export const CODE_LENGTH = 5;
/** No I, O, 0 or 1: codes get read out loud. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

const COMMANDS = 1, SNAPSHOT = 2, HEAD = 4, AIM = 32767 / Math.PI;
const enc = new TextEncoder(), dec = new TextDecoder();

export const cleanCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LENGTH);
export const isCode = (s) => typeof s === 'string' && s.length === CODE_LENGTH && [...s].every((c) => CODE_ALPHABET.includes(c));
/** Letters, digits and a little punctuation from any script; everything else is dropped. */
export const cleanName = (s) => [...String(s ?? '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, MAX_NAME).join('').trim();

/** Round a command to what the wire can carry, so both ends simulate the same input. */
export function quantize(c) {
  const mx = Math.round(Math.max(-1, Math.min(1, c.mx)) * 127) / 127, mz = Math.round(Math.max(-1, Math.min(1, c.mz)) * 127) / 127;
  return { mx, mz, aim: c.aim === null ? null : Math.round(c.aim * AIM) / AIM, buttons: c.buttons & 63 };
}

/** @param {number} tick simulation tick of the first command */
export function encodeCommands(tick, cmds) {
  const v = new DataView(new ArrayBuffer(6 + cmds.length * 6));
  v.setUint8(0, COMMANDS); v.setUint32(1, tick); v.setUint8(5, cmds.length);
  cmds.forEach((c, i) => {
    const o = 6 + i * 6;
    v.setInt8(o, Math.round(c.mx * 127)); v.setInt8(o + 1, Math.round(c.mz * 127));
    v.setInt16(o + 2, c.aim === null ? -32768 : Math.round(c.aim * AIM)); v.setUint8(o + 4, c.buttons);
  });
  return v.buffer;
}

/** Returns null for anything that is not a well-formed command message. */
export function decodeCommands(buf) {
  if (!(buf instanceof ArrayBuffer) || buf.byteLength < 12) return null;
  const v = new DataView(buf), n = v.getUint8(5);
  if (v.getUint8(0) !== COMMANDS || n < 1 || n > MAX_BATCH || buf.byteLength !== 6 + n * 6) return null;
  const cmds = [];
  for (let i = 0; i < n; i++) {
    const o = 6 + i * 6, a = v.getInt16(o + 2);
    cmds.push({ mx: v.getInt8(o) / 127, mz: v.getInt8(o + 1) / 127, aim: a === -32768 ? null : a / AIM, buttons: v.getUint8(o + 4) & 63 });
  }
  return { tick: v.getUint32(1), cmds };
}

const scratch = new Writer(8192);
/** One buffer for everybody; `addressed` stamps the receiver's own lead into a copy. */
export function encodeSnapshot(sim, events) {
  scratch.o = 0;
  scratch.u8(SNAPSHOT); scratch.u8(0); scratch.u16(0);
  syncState(scratch, sim);
  scratch.v.setUint16(2, scratch.o);
  const text = events.length ? enc.encode(JSON.stringify(events)) : null;
  if (text && text.length < 4096) scratch.bytes(text);
  return scratch.done();
}
export function addressed(snapshot, lead) {
  const b = snapshot.slice(0);
  new DataView(b).setInt8(1, Math.max(-127, Math.min(127, lead)));
  return b;
}

/** Header and events. The state itself is left for `applySnapshot`, so outdated ones cost next to nothing. */
export function openSnapshot(buf) {
  const v = new DataView(buf);
  if (v.getUint8(0) !== SNAPSHOT) return null;
  const text = new Uint8Array(buf, v.getUint16(2));
  return { lead: v.getInt8(1), tick: v.getUint32(HEAD), buf, events: text.length ? JSON.parse(dec.decode(text)) : [] };
}
/** Overwrite `sim` with the snapshot. */
export function applySnapshot(sim, snap) { syncState(new Reader(snap.buf, HEAD), sim); }
