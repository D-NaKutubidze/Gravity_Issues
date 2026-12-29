/** Headless soak test: npm run sim:matches -- [count] [difficulty] */
import { CONFIG, ROSTER } from '../src/config.js';
import { initPhysics } from '../src/sim/Simulation.js';
import { MatchHost } from '../src/sim/MatchHost.js';

const log = console.warn; console.warn = () => {}; await initPhysics(); console.warn = log;
const N = +(process.argv[2] ?? 20);
CONFIG.ai.difficulty = process.argv[3] ?? 'normal';
const wins = {}, causes = {}, len = [], ev = {}, firstKo = [];
let falls = 0, kos = 0, sudden = 0, bad = 0, selfFalls = 0, uncredGrav = 0, steps = 0;
const t0 = performance.now();
for (let n = 0; n < N; n++) {
  const m = new MatchHost(ROSTER.map((r) => ({ rosterId: r.id, ai: r.ai })), 1000 + n);
  const s = m.sim;
  let first = null, ticks = 0;
  while (s.phase !== 'over' && ticks < 60 * 240) {
    m.step([]); ticks++; steps++;
    for (const c of s.characters) if (![c.pos.x, c.pos.y, c.pos.z, c.rot.w].every(Number.isFinite) || Math.hypot(c.vel.x, c.vel.y, c.vel.z) > 60) bad++;
    for (const e of s.events) {
      ev[e.type + (e.kind ? ':' + e.kind : '')] = (ev[e.type + (e.kind ? ':' + e.kind : '')] ?? 0) + 1;
      if (e.type === 'ko') { falls++; first ??= CONFIG.match.duration - s.timeLeft; if (e.by === null) { selfFalls++; if (e.gravity) uncredGrav++; } else kos++; }
    }
    s.events.length = 0;
  }
  if (s.phase !== 'over') { console.log('match', n, 'NEVER ENDED'); bad++; }
  if (s.suddenDeath) sudden++;
  len.push(s.suddenDeath ? 90 + s.suddenT : 90 - s.timeLeft); if (first !== null) firstKo.push(first);
  if (s.winner) wins[s.winner.rosterId] = (wins[s.winner.rosterId] ?? 0) + 1;
  m.dispose();
}
const avg = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
console.log({ matches: N, wins, avgLength: avg(len), avgFirstKO: avg(firstKo), fallsPerMatch: (falls / N).toFixed(1), kosPerMatch: (kos / N).toFixed(1), selfFalls: (selfFalls / N).toFixed(1), selfDuringGravity: (uncredGrav / N).toFixed(1), sudden, unstableSamples: bad, msPerTick: ((performance.now() - t0) / steps).toFixed(3) });
console.log(Object.fromEntries(Object.entries(ev).map(([k, v]) => [k, +(v / N).toFixed(1)])));
