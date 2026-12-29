/** Who may speak when several things happen at once. Bigger numbers interrupt smaller ones. */
export const PRIO = { CHATTER: 0, KO: 1, WARNING: 2, MOMENT: 3, RULES: 4 };
const FRESH = 2.2; // seconds a moment may wait for its turn

/**
 * One place for every big word on the screen. Without DOM: `step` says what to
 * show. Small talk is dropped when something bigger is up, moments queue.
 */
export class Shouts {
  constructor() { this.clear(); }
  clear() { this.now = null; this.left = 0; this.queue = []; }

  /** @param {{time: number, prio: number}} item anything else in it is for whoever draws it */
  say(item) {
    const c = this.now, both = c && c.prio === PRIO.MOMENT && item.prio === PRIO.MOMENT;
    if (c && (item.prio < c.prio || both) && this.left > 0) { if (item.prio >= PRIO.WARNING && this.queue.length < 3) this.queue.push({ item, wait: FRESH }); return false; }
    this.now = item; this.left = item.time; return true;
  }

  /** @returns the item to show, or null */
  step(dt) {
    for (const q of this.queue) q.wait -= dt;
    this.queue = this.queue.filter((q) => q.wait > 0);
    // Others are waiting: keep it short.
    this.left -= this.queue.length ? dt * 1.5 : dt;
    if (this.now && this.left <= 0) { this.now = null; const n = this.queue.shift(); if (n) { this.now = n.item; this.left = n.item.time; } }
    return this.now;
  }
}
