import { CONFIG } from '../config.js';
import { AIController } from './AIController.js';
import { Simulation } from './Simulation.js';

/**
 * Runs a match: owns the simulation and one command source per slot.
 * A network server would be another MatchHost whose sources are sockets.
 */
export class MatchHost {
  /** @param {{rosterId: string, ai?: string}[]} slots  slots without `ai` get external commands */
  constructor(slots, seed) {
    this.slots = slots;
    this.sim = new Simulation({ seed, roster: slots.map((s) => s.rosterId) });
    this.bots = slots.map((s, i) => (s.ai ? new AIController(this.sim, i, s.ai, this.sim.seed) : null));
    this.commands = slots.map(() => null);
    this.sim.aiTargets = slots.map((_, i) => ({ id: i, target: null }));
  }

  /** @param {object[]} external commands for non-bot slots, indexed by slot */
  step(external) {
    const dt = CONFIG.physics.dt;
    for (let i = 0; i < this.slots.length; i++) {
      const b = this.bots[i];
      this.commands[i] = b ? (this.sim.phase === 'fight' ? b.command(dt) : null) : external[i] ?? null;
      this.sim.aiTargets[i].target = b ? b.targetId : null;
    }
    this.sim.step(this.commands);
  }

  dispose() { this.sim.dispose(); }
}
