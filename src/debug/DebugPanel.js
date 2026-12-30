import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { BUILD } from '../build.js';
import { GRAVITY_KINDS } from '../sim/GravityDirector.js';

const f = (n, d = 2) => n.toFixed(d);

/** F3 developer panel: live stats and live balancing. */
export class DebugPanel {
  constructor(game) {
    this.g = game; this.open = false; this.t = 0; this.frames = 0; this.acc = 0; this.fps = 0; this.ms = 0; this.collide = false;
    const el = this.el = document.createElement('div'); el.id = 'debug'; el.hidden = true;
    const S = [
      ['Gravity', CONFIG.physics, 'gravity', -40, -4, 0.5], ['Punch strength', CONFIG.combat, 'punchStrength', 0.2, 3, 0.05], ['Knockback', CONFIG.combat, 'knockbackMultiplier', 0.2, 3, 0.05],
      ['Move speed', CONFIG.character, 'maxSpeed', 2, 14, 0.25], ['Jump', CONFIG.character, 'jumpVelocity', 3, 16, 0.25], ['Camera distance', game.stage.rig, 'distScale', 0.5, 2, 0.05],
    ];
    el.innerHTML = `<b>GRAVITY ISSUES ${BUILD} (F3)</b><pre></pre><pre class="runs"></pre><button class="copy">copy measurements</button><div class="s"></div><label>AI difficulty <select><option>easy<option>normal<option>hard</select></label><div class="g"></div><label><input type="checkbox"> Show colliders</label>`;
    this.pre = el.querySelector('pre');
    for (const [n, o, k, a, b, st] of S) {
      const l = document.createElement('label'), i = document.createElement('input'), v = document.createElement('i');
      Object.assign(i, { type: 'range', min: a, max: b, step: st }); i.value = o[k]; v.textContent = o[k];
      i.oninput = () => { o[k] = +i.value; v.textContent = i.value; };
      l.append(n, i, v); el.querySelector('.s').append(l);
    }
    const sel = el.querySelector('select'); sel.value = CONFIG.ai.difficulty; sel.onchange = () => { CONFIG.ai.difficulty = sel.value; sel.blur(); }; this.sel = sel;
    for (const k of GRAVITY_KINDS) { const b = document.createElement('button'); b.textContent = k; b.onclick = () => { b.blur(); const m = game.match; if (m && !m.online && m.sim.phase === 'fight') m.sim.gravity.announce(k, 1); }; el.querySelector('.g').append(b); }
    { const b = document.createElement('button'); b.textContent = 'crumble'; b.onclick = () => { b.blur(); const m = game.match; if (m && !m.online && m.sim.phase === 'fight') m.sim.timeLeft = Math.min(m.sim.timeLeft, CONFIG.crumble.startAt); }; el.querySelector('.g').append(b); }
    el.querySelector('input[type=checkbox]').onchange = (e) => { this.collide = e.target.checked; e.target.blur(); };
    const copy = el.querySelector('.copy'); copy.onclick = async () => { copy.blur(); const gl = game.stage.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'), text = JSON.stringify({ graphics: gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER), browser: navigator.userAgent, matches: game.runs }, null, 1); try { await navigator.clipboard.writeText(text); copy.textContent = 'copied'; } catch { window.prompt('Copy this:', text); } setTimeout(() => { copy.textContent = 'copy measurements'; }, 1500); };
    document.body.append(el);
    this.defaults = S.slice(0, 5).map(([, o, k]) => [o, k, o[k]]);
    this.lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false })); this.lines.frustumCulled = false; this.lines.visible = false; this.lines.renderOrder = 99;
    game.stage.scene.add(this.lines);
  }

  toggle() { this.open = !this.open; this.el.hidden = !this.open; this.sel.value = CONFIG.ai.difficulty; }

  /** Online matches run on the server's numbers, so local experiments have to go. */
  resetBalance() { for (const [o, k, v] of this.defaults) o[k] = v; this.el.querySelectorAll('.s input').forEach((i, n) => { if (n < 5) { i.value = this.defaults[n][2]; i.nextSibling.textContent = i.value; } }); }

  frame(dt) {
    this.frames++; this.acc += dt;
    if (this.acc > 0.4) { this.fps = this.frames / this.acc; this.ms = (this.acc / this.frames) * 1000; this.frames = this.acc = 0; }
    const m = this.g.match;
    this.lines.visible = this.open && this.collide && !!m;
    if (this.lines.visible) {
      const b = m.sim.world.debugRender();
      const g = this.lines.geometry; g.dispose(); this.lines.geometry = new THREE.BufferGeometry();
      this.lines.geometry.setAttribute('position', new THREE.BufferAttribute(b.vertices, 3));
      const c = new Float32Array((b.colors.length / 4) * 3); for (let i = 0, j = 0; i < b.colors.length; i += 4) { c[j++] = b.colors[i]; c[j++] = b.colors[i + 1]; c[j++] = b.colors[i + 2]; }
      this.lines.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    if (!this.open || (this.t += dt) < 0.12) return;
    this.el.classList.toggle('net', !!m?.online);
    this.t = 0;
    const r = this.g.stage.renderer.info, L = [`FPS ${f(this.fps, 0)}   frame ${f(this.ms)} ms   res x${f(this.g.stage.scaleK)}   ${this.g.stage.quality}${this.g.stage.lite ? `, light mode: ${this.g.stage.detail}` : ''}`, `draw calls ${r.render.calls}   tris ${(r.render.triangles / 1000).toFixed(0)}k   geo ${r.memory.geometries} tex ${r.memory.textures}`, `physics dt ${f(CONFIG.physics.dt, 5)}  steps/frame ${m ? m.steps : '-'}`];
    if (m) {
      const s = m.sim, g = s.gravity, v = g.vector;
      let bodies = 0; s.world.forEachActiveRigidBody(() => bodies++);
      L.push(`gravity (${f(v.x, 1)}, ${f(v.y, 1)}, ${f(v.z, 1)})  x${f(g.multiplier)}`, `event ${g.kind ?? '-'} / ${g.phase}  next @${f(g.nextAt, 1)}s  clock ${f(g.clock, 1)}`, `active bodies ${bodies}   seed ${s.seed}`, '');
      s.characters.forEach((c, i) => { const b = m.host?.bots[i]; L.push(`${c.rosterId.padEnd(8)}${c.state.padEnd(11)}bal ${String(Math.round(c.balance)).padStart(3)} v ${f(Math.hypot(c.vel.x, c.vel.z), 1).padStart(4)} vy ${f(c.vel.y, 1).padStart(5)} ${b ? `ai:${b.mode}>${b.targetId ?? '-'}` : m.players[i].human && !m.players[i].bot ? 'HUMAN' : 'bot'}`); });
      if (m.online) { const q = m.p.stats; L.push('', `ping ${f(m.net.rtt, 0)} ms   ahead ${q.ahead} ticks   spare ${q.lead}   last fix ${f(q.error)} m   re-run ${q.resims}`, `own hits ${q.hits}   false ${q.falseHits}   shown late ${q.lateHits}`); }
    }
    this.pre.textContent = L.join('\n');
    this.el.querySelector('.runs').textContent = this.g.runs.map((x, i) => `match ${i + 1}: ${x.seconds} s, ${x.fps} FPS, slow ${x.slowFrames}, light ${x.light}, res x${x.resolution}, background ${x.timesInBackground}, lost ${x.matchLost}`).join('\n') || 'play a match to measure this computer';
  }
}
