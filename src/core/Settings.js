const KEY = 'gravity-issues-v1';
const DEFAULTS = { master: 0.8, sfx: 1, muted: false, shake: true, quality: 'high', difficulty: 'normal', character: 'bonk', name: '', hints: true, matches: 0, learned: '' };

/** Small persisted preferences object. Works (without persistence) when storage is blocked. */
export class Settings {
  constructor() {
    Object.assign(this, DEFAULTS);
    try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); for (const k in DEFAULTS) if (typeof s[k] === typeof DEFAULTS[k]) this[k] = s[k]; } catch { /* private mode */ }
  }
  set(k, v) {
    this[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.keys(DEFAULTS).map((n) => [n, this[n]])))); } catch { /* private mode */ }
  }
}
