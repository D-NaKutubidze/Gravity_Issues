import { CONFIG } from '../config.js';

const TICKS = 60;

/**
 * The memory of a match: who did what to whom, and what came of it.
 *
 * Listens to everything the simulation emits, remembers debts, grudges and
 * close calls, and reports a `moment` when a new event closes an old story:
 *   REVENGE    you knock out whoever knocked you out last
 *   DOUBLE     two knockouts by one hand in a few seconds, or two toys taking each other along
 *   BETRAYAL   harm to somebody who is helping you, or just did
 *   DENIED     stopped on the way back: climbing, being pulled up, swatted out of the air
 *   NOT_TODAY  back on the roof when everybody had already waved
 *   KARMA      out right after doing it to somebody else
 * It never changes the match, so a client may ignore it and take the server's word.
 */
export class Moments {
  constructor(sim) {
    this.sim = sim; const four = (f) => [0, 1, 2, 3].map(f);
    this.killer = four(() => null);  // who knocked me out last, until we are even
    this.mean = four(() => null);    // my last dirty trick {to, how, at}
    this.debt = four(() => null);    // who pulled me up last {to, at}
    this.swat = four(() => null);    // who hit me while I was over the void {by, at}
    this.void = four(() => -999);    // when I was last off the roof, in trouble
    this.close = four(() => null);   // why this climb would be a miracle
    this.kos = [];                   // recent knockouts {id, by, at}
    this.last = null;                // previous moment, for chains
    this.seen = new Map();
  }

  /** Off the roof and going down: remember it, in case they come back. */
  step() {
    const { sim } = this;
    for (const c of sim.characters) {
      if (!c.active || c.grounded || c.hanging || sim.gravity.rising) continue;
      if (c.edge < -1.1 && c.pos.y < 1.5 && c.vel.y < 0) this.void[c.id] = sim.tick;
    }
  }

  _fresh(x, seconds) { return x && this.sim.tick - x.at <= seconds * TICKS ? x : null; }

  /** id: whose moment it is, other: the second half of the story. */
  _tell(kind, id, other, how) {
    const at = this.sim.tick, key = `${kind}${id}`, M = CONFIG.moments;
    if (at - (this.seen.get(key) ?? -999) < M.repeat * TICKS) return;
    this.seen.set(key, at);
    const p = this._fresh(this.last, M.chain), linked = p && p.who.some((w) => w === id || w === other), chain = linked ? p.chain + 1 : 1;
    this.last = { at, who: [id, other].filter((x) => x !== null), chain };
    if (kind !== 'KARMA') this.sim.characters[id].stats.moments++;
    this.sim.emit('moment', { kind, id, other, how, chain });
  }

  on(e) {
    const M = CONFIG.moments, at = this.sim.tick, C = this.sim.characters;
    switch (e.type) {
      case 'hit':
        if (e.by !== null && e.by !== e.id && !e.blocked) {
          if (C[e.id].edge < -0.1 && !C[e.id].grounded) this.swat[e.id] = { by: e.by, at };
          this.void[e.id] = Math.min(this.void[e.id], at - 30); // a fresh fall, a fresh story
        }
        break;
      case 'stomp':
        this.mean[e.by] = { to: e.id, how: e.how, at };
        if (e.climbing) this._tell('DENIED', e.by, e.id, 'climb');
        break;
      case 'rescueBroken': if (e.by !== null && e.by !== e.id && e.by !== e.target) this._tell('DENIED', e.by, e.target, 'rescue'); break;
      case 'hang': this.close[e.id] = e.late ? 'reach' : null; break;
      case 'climb': if (e.tired < 0.14) this.close[e.id] = 'grip'; else if (e.one) this.close[e.id] ??= 'hand'; break;
      case 'climbed': if (this.close[e.id]) this._tell('NOT_TODAY', e.id, null, this.close[e.id]); this.close[e.id] = null; break;
      case 'lifted': this.close[e.id] = 'gravity'; break;
      case 'land':
        if (C[e.id].edge > 0 && (this.close[e.id] === 'gravity' || at - this.void[e.id] < 1.2 * TICKS)) this._tell('NOT_TODAY', e.id, null, this.close[e.id] ?? 'air');
        this.close[e.id] = null; this.void[e.id] = -999;
        break;
      case 'rescued': this.debt[e.target] = { to: e.id, at }; this.close[e.target] = null; this._tell('NOT_TODAY', e.target, e.id, 'rescue'); break;
      case 'betray': this.mean[e.id] = { to: e.other, how: 'betray', at }; this._tell('BETRAYAL', e.id, e.other, e.how); break;
      case 'ko': this._ko(e, at, M); break;
    }
  }

  _ko(e, at, M) {
    const { id, by } = e;
    if (by !== null && by !== id) {
      const owed = this._fresh(this.debt[by], M.debt), swat = this._fresh(this.swat[id], 2.5);
      if (owed && owed.to === id) { this.debt[by] = null; this._tell('BETRAYAL', by, id, 'ungrateful'); }
      const same = this.kos.find((k) => k.by === by && k.id !== id && at - k.at <= M.double * TICKS), both = this.kos.find((k) => k.id === by && k.by === id && at - k.at <= M.double * TICKS);
      if (same || both) { this.kos.length = 0; this._tell('DOUBLE', by, both ? id : (same.id), both ? 'mutual' : 'both'); }
      if (this.killer[by] === id) { this.killer[by] = null; this._tell('REVENGE', by, id, 'even'); }
      if (swat && swat.by === by) this._tell('DENIED', by, id, 'air');
      this.killer[id] = by;
    }
    const mean = this._fresh(this.mean[id], M.karma);
    if (mean) this._tell('KARMA', id, mean.to, mean.how);
    this.mean[id] = null; this.close[id] = null; this.swat[id] = null; this.void[id] = -999;
    this.kos.push({ id, by, at }); if (this.kos.length > 6) this.kos.shift();
  }
}
