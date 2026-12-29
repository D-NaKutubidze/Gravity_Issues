import { CONFIG } from '../config.js';
import { AIController } from './AIController.js';
import { Simulation } from './Simulation.js';

/**
 * Runs a match: owns the simulation and one command source per slot.
 * The browser uses it for offline play, the game server for online play.
 */
export class MatchHost {
  /**
   * @param {{rosterId: string, ai?: string}[]} slots  slots without `ai` get external commands
   * @param {{difficulty?: string}} [opts]  fixed bot level; by default bots follow CONFIG.ai.difficulty
   */
  constructor(slots, seed, { difficulty = null } = {}) {
    this.slots = slots;
    this.difficulty = difficulty;
    this.sim = new Simulation({ seed, roster: slots.map((s) => s.rosterId) });
    this.bots = slots.map((s, i) => (s.ai ? this._bot(i, s.ai) : null));
    this.commands = slots.map(() => null);
    this.sim.aiTargets = slots.map((_, i) => ({ id: i, target: null }));
  }

  _bot(i, profile) { return new AIController(this.sim, i, profile, this.sim.seed, this.difficulty); }

  /** Hand a slot to a bot (profile name) or back to external commands (null). */
  setBot(i, profile) { this.bots[i] = profile ? this._bot(i, profile) : null; }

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
