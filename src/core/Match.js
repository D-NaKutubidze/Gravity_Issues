import { CONFIG, ROSTER } from '../config.js';
import { MatchHost } from '../sim/MatchHost.js';
import { STATE } from '../sim/Character.js';

/** Local match session: fixed-step host + interpolated views for one human and three bots. */
export class Match {
  constructor(game, humanId) {
    this.g = game; this.me = 0; this.acc = 0; this.time = 0; this.speed = 1; this.events = []; this.external = [null, null, null, null];
    const rest = ROSTER.filter((r) => r.id !== humanId);
    this.host = new MatchHost([{ rosterId: humanId }, ...rest.map((r) => ({ rosterId: r.id, ai: r.ai }))]);
    this.sim = this.host.sim;
    this.views = this.sim.characters.map((c) => { const v = game.views.get(c.rosterId); v.reset(); v.lookAt = null; return v; });
    this.trail = 0; this.steps = 0;
  }

  update(dt) {
    const step = CONFIG.physics.dt;
    this.time += dt;
    this.acc = Math.min(this.acc + dt * this.speed, step * CONFIG.physics.maxCatchUpSteps);
    this.steps = 0;
    while (this.acc >= step) {
      this.acc -= step; this.steps++;
      const h = this.sim.characters[this.me];
      this.external[this.me] = h.active ? this.g.input.sample(h.pos) : null;
      this.host.step(this.external);
    }
    for (const e of this.sim.drainEvents(this.events)) this.g.director.handle(e);
    this.render(dt);
  }

  render(dt) {
    const a = this.acc / CONFIG.physics.dt, C = this.sim.characters, { stage } = this.g;
    this.trail += dt;
    const puff = this.trail > 0.035; if (puff) this.trail = 0;
    const warn = this.sim.gravity.phase === 'warn' && this.sim.gravity.t > 2.2;
    C.forEach((c, i) => {
      const v = this.views[i];
      v.root.visible = c.active;
      if (!c.active) return;
      c.warned = warn;
      if (this.sim.phase === 'over') v.emote = c === this.sim.winner && c.grounded ? 'victory' : null;
      v.update(c, a, dt, this.time, C);
      if (puff) {
        const sp = Math.hypot(c.vel.x, c.vel.y, c.vel.z);
        if (sp > 6 && (c.state === STATE.THROWN || c.state === STATE.FALLING || c.state === STATE.DASHING)) stage.fx.streak(c.pos.x, c.pos.y, c.pos.z, c.vel.x, c.vel.y, c.vel.z, Math.random() < 0.5 ? '#100B16' : '#FFF5E5');
        else if (c.sprinting && Math.random() < 0.5) stage.fx.dust(c.pos.x, 0, c.pos.z, 1, 0.6);
      }
    });
    stage.arena.updateProps(this.sim.props, a);
    stage.fx.updateMarkers(C, this.views, this.sim.phase === 'over' ? -1 : this.me, this.time);
  }

  dispose() { this.host.dispose(); }
}
