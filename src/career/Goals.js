const TICKS = 60;

/** Watches one career match and counts what the building asks for. Reads events and the simulation, changes neither. */
export class Goals {
  constructor(building, sim, me) {
    this.list = building.goals; this.sim = sim; this.me = me;
    /** How often each goal has happened so far, for the ones that are counted. */
    this.n = this.list.map(() => 0); this.thrown = new Map(); this.kinds = new Set();
  }

  /** @returns the goal that has just been reached, if it is one that can be reached before the end */
  on(e) {
    const { me, sim } = this; let what = null;
    if (e.type === 'boing' && e.id !== me && sim.characters[e.id].lastHitBy === me) what = 'boing';
    else if (e.type === 'throw' && e.id === me) this.thrown.set(e.target, e.tick);
    else if (e.type === 'ko' && e.by === me && e.id !== me) {
      if (e.gravity === 'low') what = 'lowko';
      if (e.gravity === 'side') what = 'sideko';
      if (e.gravity === 'hole') what = 'holeko';
      if (this.has('ruinko') && sim.roof.n >= 3) what = 'ruinko';
      if (this.has('kindko')) { if (!e.gravity || this.kinds.has(e.gravity)) return null; this.kinds.add(e.gravity); what = 'kindko'; }
      if (e.tick - (this.thrown.get(e.id) ?? -1e9) < 4 * TICKS) what = this.has('throwko') ? 'throwko' : what;
    }
    const i = this.list.findIndex((g) => g.id === what); if (i < 0) return null;
    this.n[i]++; return this.n[i] === this.list[i].count ? this.list[i] : null;
  }
  has(id) { return this.list.some((g) => g.id === id); }

  /** One bit per goal. The first two need the win, the third counts even if it went wrong afterwards. */
  get bits() {
    const c = this.sim.characters[this.me], won = this.sim.winner === c, done = { win: won, clean: won && c.stats.falls === 0, spare: won && c.lives >= 2 };
    return this.list.reduce((b, g, i) => b | ((done[g.id] ?? this.n[i] >= g.count) ? 1 << i : 0), 0);
  }
}
