import { CONFIG, ROSTER } from '../config.js';
import { MatchHost } from '../sim/MatchHost.js';
import { STATE } from '../sim/Character.js';
import { Predictor } from '../net/Predictor.js';

const card = (id) => ROSTER.find((r) => r.id === id);

/**
 * What offline and online matches share: turning simulation state into views.
 * `actors` and `props` are what gets drawn, `sim` is what is true.
 */
class MatchBase {
  constructor(game, sim, me) {
    this.g = game; this.sim = sim; this.me = me; this.time = 0; this.speed = 1; this.events = []; this.steps = 0; this.trail = 0;
    this.actors = sim.characters; this.props = sim.props;
    /** Display name and colour per slot. */
    this.players = sim.characters.map((c) => ({ name: card(c.rosterId).name, color: card(c.rosterId).color, char: c.rosterId, human: c.id === me }));
    this.views = sim.characters.map((c) => { const v = game.views.get(c.rosterId); v.reset(); v.lookAt = null; return v; });
  }

  get human() { return this.sim.characters[this.me]; }

  render(dt, a) {
    const C = this.actors, { stage } = this.g, won = this.sim.winner;
    this.trail += dt;
    const puff = this.trail > 0.035; if (puff) this.trail = 0;
    const warn = this.sim.gravity.phase === 'warn' && this.sim.gravity.t > 2.2;
    C.forEach((c, i) => {
      const v = this.views[i];
      v.root.visible = c.active;
      if (!c.active) return;
      c.warned = warn;
      if (this.sim.phase === 'over') v.emote = won && c.id === won.id && c.grounded ? 'victory' : null;
      v.update(c, a, dt, this.time, C);
      if (puff) {
        const sp = Math.hypot(c.vel.x, c.vel.y, c.vel.z);
        if (sp > 6 && (c.state === STATE.THROWN || c.state === STATE.FALLING || c.state === STATE.DASHING)) stage.fx.streak(c.pos.x, c.pos.y, c.pos.z, c.vel.x, c.vel.y, c.vel.z, Math.random() < 0.5 ? '#100B16' : '#FFF5E5');
        else if (c.sprinting && Math.random() < 0.5) stage.fx.dust(c.pos.x, 0, c.pos.z, 1, 0.6);
      }
    });
    stage.arena.updateProps(this.props, a);
    stage.fx.updateMarkers(C, this.views, this.sim.phase === 'over' ? -1 : this.me, this.time);
  }
}

/** Offline: one human against three bots, everything computed here. */
export class Match extends MatchBase {
  constructor(game, humanId) {
    const rest = ROSTER.filter((r) => r.id !== humanId);
    const host = new MatchHost([{ rosterId: humanId }, ...rest.map((r) => ({ rosterId: r.id, ai: r.ai }))]);
    super(game, host.sim, 0);
    this.online = false; this.host = host; this.acc = 0; this.external = [null, null, null, null];
  }

  update(dt) {
    const step = CONFIG.physics.dt;
    this.time += dt;
    this.acc = Math.min(this.acc + dt * this.speed, step * CONFIG.physics.maxCatchUpSteps);
    this.steps = 0;
    while (this.acc >= step) {
      this.acc -= step; this.steps++;
      const h = this.human;
      this.external[this.me] = h.active ? this.g.input.sample(h.pos) : null;
      this.host.step(this.external);
    }
    for (const e of this.sim.drainEvents(this.events)) this.g.director.handle(e);
    this.render(dt, this.acc / step);
  }

  dispose() { this.host.dispose(); }
}

/** Online: the server decides, the predictor keeps this screen ahead of the delay. */
export class NetMatch extends MatchBase {
  constructor(game, start, net) {
    const p = new Predictor({ seed: start.seed, cast: start.cast, you: start.you, rtt: net.rtt, send: (b) => net.sendBinary(b) });
    super(game, p.sim, start.you);
    this.online = true; this.p = p; this.net = net; this.seed = start.seed; this.ended = false; this.joined = false;
    this.actors = p.actors; this.props = p.props;
    this.players.forEach((x, i) => { x.human = start.names[i] !== null; x.name = start.names[i] ?? x.name; x.bot = start.bots[i]; });
  }

  /** True once the server has named a winner, even if this tab was not looking. */
  get decided() { return this.ended || this.p.news.some((e) => e.type === 'matchEnd'); }

  receive(buf) { if (!this.ended) this.p.receive(buf, performance.now()); }

  update(dt) {
    const p = this.p;
    this.time += dt;
    if (this.ended) p.coast(dt * this.speed);
    else p.advance(performance.now(), (pos) => this.g.input.sample(pos));
    this.steps = p.steps;
    if (!this.joined && p.newest) { // somebody returning in the middle of an event still gets its banner
      this.joined = true;
      const g = this.sim.gravity, e = { kind: g.kind, dir: g.dir, point: g.point, tick: this.sim.tick };
      if (g.phase === 'warn' || g.phase === 'active') this.g.director.handle({ ...e, type: 'gravityWarn', time: g.t });
      if (g.phase === 'active' && g.kind !== 'pulse') this.g.ui.gravityActive(g.kind);
    }
    for (const e of p.drain(this.events)) { if (e.type === 'matchEnd') this.ended = true; this.g.director.handle(e); }
    this.render(dt, p.alpha);
  }

  dispose() { this.p.dispose(); }
}
