/**
 * Decides how much detail this computer can afford: first fewer pixels, then
 * fewer effects (light mode). Knows frame times only, so the tests can run it.
 */
const SLOW = 1 / 48, FAST = 1 / 57, CRAWL = 1 / 12, SMOOTH = 0.33; // seconds per frame; seconds
const HICCUP = 0.25;   // a frame longer than this says nothing by itself: a tab came back, a shader was built
const STUCK = [3, 0.9]; // but this many in a row, lasting this long together, are a slow computer

export class Pace {
  constructor() { this.reset(); }
  reset() { Object.assign(this, { scale: 1, lite: 0, avg: 1 / 60, slowT: 0, fastT: 0, stuck: 0, stuckT: 0, settle: 0, chances: 2 }); }

  /** Something is about to disturb the timing for a moment: a new scene, a tab coming back. */
  rest(seconds) { this.settle = Math.max(this.settle, seconds); this.stuck = this.stuckT = 0; }

  /**
   * One more visible frame took `dt` seconds.
   * @param {number} levels how many steps of light mode are left below the chosen quality
   * @returns {boolean} whether scale or lite changed
   */
  step(dt, levels) {
    if (dt > HICCUP) { this.stuck++; this.stuckT += dt; } else this.stuck = this.stuckT = 0;
    const crawling = this.stuck >= STUCK[0] && this.stuckT >= STUCK[1];
    if (dt > HICCUP && !crawling) return false;
    if (this.settle > 0 && !crawling) { this.settle -= dt; return false; }
    this.avg += (Math.min(dt, 1) - this.avg) * (1 - Math.exp(-dt / SMOOTH));
    const was = this.scale + this.lite * 10;
    if (crawling || (this.avg > CRAWL && this.slowT > 0.9)) { this.scale = 0.5; this.lite = levels; this.slowT = 0; this.rest(1); } // no time for small steps
    else if (this.avg > SLOW) {
      this.slowT += dt; this.fastT = 0;
      if (this.slowT > 1.2 && this.scale > 0.5) { this.scale = Math.max(0.5, this.scale - 0.12); this.slowT = 0; }
      else if (this.slowT > 2.5 && this.avg > 1 / 32 && this.lite < levels) { this.lite++; this.slowT = 0; this.rest(1); }
    } else if (this.avg < FAST) {
      this.fastT += dt; this.slowT = 0;
      if (this.fastT > 9 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.08); this.fastT = 0; }
      else if (this.fastT > 20 && this.lite > 0 && this.chances > 0) { this.lite--; this.chances--; this.fastT = 0; this.rest(1); } // maybe it was something else. Not forever, or it would flicker
    } else this.slowT = this.fastT = 0;
    return was !== this.scale + this.lite * 10;
  }
}
