import { BUILDINGS } from './buildings.js';

/** One bit per goal of a building, in the order of `goals`. The first one is always the win. */
export const WIN = 1;
const ALL = 7;

/** What the settings store: "garage:7,hotel:1". Anything else in there is ignored. */
export class Progress {
  constructor(text = '') {
    this.bits = {};
    for (const part of String(text).split(',')) { const [id, n] = part.split(':'), b = Number(n); if (BUILDINGS.some((x) => x.id === id) && Number.isInteger(b) && b > 0) this.bits[id] = b & ALL; }
  }
  toString() { return Object.entries(this.bits).map(([id, b]) => `${id}:${b}`).join(','); }

  of(id) { return this.bits[id] ?? 0; }
  stars(id) { return [1, 2, 4].map((b) => !!(this.of(id) & b)); }
  won(id) { return !!(this.of(id) & WIN); }
  /** The first building is open, every other one once the one before it is won. */
  open(id) { const i = BUILDINGS.findIndex((b) => b.id === id); return i === 0 || (i > 0 && this.won(BUILDINGS[i - 1].id)); }
  /** A pair of gloves for all three stars. They may come from different matches. */
  gloves(id) { return this.of(id) === ALL; }
  /** Where to go on: the highest open building. */
  get next() { return BUILDINGS.filter((b) => this.open(b.id)).at(-1); }

  /** Add the stars of one match. Returns which bits are new. */
  add(id, bits) { const fresh = bits & ~this.of(id); if (fresh) this.bits[id] = this.of(id) | fresh; return fresh; }
}

/** May these gloves be worn? Settings can be edited by hand, and gloves have to be earned. */
export const glovesOf = (settings) => { const b = BUILDINGS.find((x) => x.gloves.id === settings.gloves); return b && new Progress(settings.career).gloves(b.id) ? b.gloves.id : null; };
