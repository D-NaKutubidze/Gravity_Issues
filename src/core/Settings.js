import { Tutor } from '../ui/Tutor.js';

const KEY = 'gravity-issues-v1';
/** Bump when stored values change their meaning, and say below what happens to the old ones. */
const REV = 1;
const DEFAULTS = { master: 0.8, sfx: 1, muted: false, shake: true, quality: 'high', difficulty: 'normal', character: 'bonk', name: '', hints: true, matches: 0, learned: '', career: '', gloves: '', rev: 0 };

/** Small persisted preferences object. Works (without persistence) when storage is blocked. */
export class Settings {
  constructor() {
    Object.assign(this, DEFAULTS);
    try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); for (const k in DEFAULTS) if (typeof s[k] === typeof DEFAULTS[k]) this[k] = s[k]; } catch { /* private mode */ }
    if (this.rev < 1) this.learned = Tutor.forget(this.learned, 'reach'); // two failed grabs used to count as learned
    if (this.rev !== REV) this.set('rev', REV);
  }
  set(k, v) {
    this[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.keys(DEFAULTS).map((n) => [n, this[n]])))); } catch { /* private mode */ }
  }
}
