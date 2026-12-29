import { CONFIG, ROSTER } from '../config.js';
import { GRAVITY_INFO } from '../core/EventDirector.js';

const $ = (sel, root = document) => root.querySelector(sel);
const byId = Object.fromEntries(ROSTER.map((r) => [r.id, r]));
const btn = (act, text, cls = '') => `<button class="btn ${cls}" data-act="${act}"><span>${text}</span></button>`;
const LOGO = '<img class="logo" src="./logo.webp" alt="Gravity Issues" draggable="false">';
const ICON = {
  low: '<path d="M12 21V6M5 12l7-8 7 8"/>', heavy: '<path d="M12 3v15M5 12l7 8 7-8"/>', side: '<path d="M3 12h15M12 5l8 7-8 7"/>',
  pulse: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="9" stroke-dasharray="6 4"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="square">${ICON[k]}</svg>`;

/** All DOM. Reads the simulation, never writes to it. */
export class UI {
  constructor(game) {
    this.g = game; this.root = document.getElementById('ui');
    this.root.innerHTML = `
      <section id="menu" class="screen">
        <div class="left">${LOGO}<p class="tag">It’s nothing personal. It’s physics.</p>
          ${btn('play', 'PLAY', 'big')}
          <div class="row">${btn('how', 'HOW TO PLAY', 'dark')}${btn('settings', 'SETTINGS', 'dark')}${btn('mute', '', 'dark mute')}</div></div>
        <p class="touch">This prototype needs a keyboard</p><p class="dev">A <b>SquadPlayz</b> game</p>
      </section>
      <section id="select" class="screen">
        <h2>PICK A TOY</h2>
        <div class="who"><h3></h3><p class="trait"></p><p class="line"></p></div>
        <div class="cast">${ROSTER.map((r) => `<button data-pick="${r.id}" style="--c:${r.color}"><img alt="" src="${game.portraits[r.id]}"><b>${r.name}</b></button>`).join('')}</div>
        <div class="row">${btn('menu', 'BACK', 'dark')}<label class="diff">Bots <span class="seg" data-seg="difficulty">${['easy', 'normal', 'hard'].map((d) => `<button data-val="${d}">${d}</button>`).join('')}</span></label>${btn('fight', 'FIGHT!', 'big')}</div>
      </section>
      <section id="hud" class="screen">
        <div class="top"><div class="cards a"></div><div class="clock"><b>1:30</b></div><div class="cards b"></div></div>
        <div class="grav" hidden><span class="ic"></span><div><b></b><em></em><div class="gbar"><i></i></div></div><strong></strong></div>
        <ul class="feed"></ul>
        <div class="center"><div class="shout"></div></div>
        <div class="intro"><b>KNOCK ’EM OFF THE ROOF!</b><p>Last toy standing wins</p></div>
        <div class="you"><div class="stam"><i></i><span>STAMINA</span></div><div class="dash"><i></i><span>DASH</span></div></div>
        <p class="keys"><span><kbd>WASD</kbd>move</span><span><kbd>SPACE</kbd>jump</span><span><kbd>LMB</kbd>/<kbd>J</kbd>punch</span><span><kbd>RMB</kbd>/<kbd>K</kbd>heavy</span><span><kbd>E</kbd>grab, throw</span><span><kbd>SHIFT</kbd>dash</span><span><kbd>Q</kbd>block</span></p>
        <div class="spec" hidden><p>You’re out. Enjoy the view, or go again.</p>${btn('rematch', 'RESTART', '')}${btn('menu', 'MENU', 'dark')}</div>
        <div class="tint"></div>
      </section>
      <section id="results" class="screen">
        <div class="right"><h2></h2><table><thead><tr><th></th><th>Toy</th><th>KOs</th><th>Falls</th><th>Lives</th><th>Damage</th></tr></thead><tbody></tbody></table>
        <div class="row">${btn('rematch', 'REMATCH', 'big')}${btn('select', 'CHANGE TOY', 'dark')}${btn('menu', 'MENU', 'dark')}</div></div>
      </section>
      <div id="modal" hidden></div>`;
    this.portraits = game.portraits;
    this.root.addEventListener('click', (e) => this._click(e));
    this.root.addEventListener('pointerover', (e) => { const b = e.target.closest('button'); if (b && !b.contains(e.relatedTarget)) game.audio.play('hover'); });
    this.root.addEventListener('input', (e) => {
      const k = e.target.dataset.set; if (!k) return;
      game.settings.set(k, e.target.type === 'checkbox' ? e.target.checked : e.target.value / 100); if (k !== 'shake') { game.settings.set('muted', false); this._mute(); }
      game.applySettings();
    });
    this.root.addEventListener('change', (e) => { if (e.target.type === 'range') game.audio.play('light'); });
    this.el = { clock: $('.clock b'), clockBox: $('.clock'), grav: $('.grav'), feed: $('.feed'), shout: $('.shout'), stam: $('.stam'), dash: $('.dash'), keys: $('.keys'), intro: $('.intro'), tint: $('.tint'), spec: $('.spec'), modal: $('#modal') };
    this.shoutT = 0; this.modalKind = null;
    this._mute(); this.syncSelect();
  }

  show(id) {
    for (const s of this.root.querySelectorAll('.screen')) s.classList.toggle('on', s.id === id);
    this.closeModal();
    if (id === 'select') this.syncSelect();
    document.activeElement?.blur?.();
  }

  _click(e) {
    const b = e.target.closest('button'); if (!b) return;
    const g = this.g, { act, pick, val } = b.dataset;
    b.blur();
    if (pick) { g.pick(pick); return; }
    if (val) { const k = b.parentElement.dataset.seg; g.settings.set(k, val); g.applySettings(); g.audio.play('click'); this._segs(); return; }
    g.audio.play('click');
    switch (act) {
      case 'play': case 'select': g.toSelect(); break;
      case 'fight': case 'rematch': g.startMatch(); break;
      case 'menu': g.toMenu(); break;
      case 'resume': g.pause(false); break;
      case 'how': this._modal('how'); break;
      case 'settings': this._modal('settings'); break;
      case 'close': this.closeModal(); break;
      case 'mute': g.settings.set('muted', !g.settings.muted); g.applySettings(); this._mute(); break;
    }
  }

  _mute() {
    const off = this.g.settings.muted;
    for (const m of this.root.querySelectorAll('.mute')) { m.setAttribute('aria-label', off ? 'Turn sound on' : 'Turn sound off'); m.firstElementChild.textContent = off ? 'SOUND: OFF' : 'SOUND: ON'; }
  }
  _segs() { for (const s of this.root.querySelectorAll('[data-seg]')) for (const b of s.children) b.classList.toggle('on', b.dataset.val === this.g.settings[s.dataset.seg]); }

  syncSelect() {
    const id = this.g.settings.character, r = byId[id] ?? ROSTER[0];
    for (const b of this.root.querySelectorAll('[data-pick]')) b.classList.toggle('on', b.dataset.pick === id);
    $('.who h3').textContent = r.name; $('.who').style.setProperty('--c', r.color); $('.who .trait').textContent = r.trait; $('.who .line').textContent = r.line;
    this._segs();
  }

  // --------------------------------------------------------------- modals ---
  _modal(kind) {
    const s = this.g.settings; this.modalKind = kind;
    const seg = (k, vals) => `<span class="seg" data-seg="${k}">${vals.map((d) => `<button data-val="${d}">${d}</button>`).join('')}</span>`;
    const settings = `<div class="set"><label>Master volume<input type="range" min="0" max="100" value="${s.master * 100}" data-set="master"></label><label>Sound effects<input type="range" min="0" max="100" value="${s.sfx * 100}" data-set="sfx"></label>
      <div>Graphics ${seg('quality', ['low', 'medium', 'high'])}</div><div>Bot difficulty ${seg('difficulty', ['easy', 'normal', 'hard'])}</div><label>Camera shake<input type="checkbox" ${s.shake ? 'checked' : ''} data-set="shake"></label></div>`;
    const html = {
      how: `<h2>HOW TO PLAY</h2><p class="lead">Knock everyone off the roof. Hits drain <b>balance</b>: the lower it gets, the further you fly.</p>
        <div class="two"><dl><dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dt><dd>Move</dd><dt><kbd>SPACE</kbd></dt><dd>Jump</dd><dt><kbd>LMB</kbd> <kbd>J</kbd></dt><dd>Punch. Three in a row launches</dd><dt><kbd>RMB</kbd> <kbd>K</kbd></dt><dd>Heavy punch. Slow, rude</dd><dt><kbd>E</kbd></dt><dd>Grab, then <kbd>E</kbd> again to throw. Beats blocking</dd><dt><kbd>SHIFT</kbd></dt><dd>Dash. Hold to sprint. Saves you in mid-air</dd><dt><kbd>Q</kbd></dt><dd>Block. Do it late to stun the attacker</dd><dt><kbd>ESC</kbd></dt><dd>Pause</dd></dl>
        <ul class="gl">${Object.entries(GRAVITY_INFO).map(([k, i]) => `<li style="--c:${i.color}"><span class="ic">${icon(k)}</span><div><b>${i.name}</b><p>${i.hint}</p></div></li>`).join('')}</ul></div>${btn('close', 'GOT IT')}`,
      settings: `<h2>SETTINGS</h2>${settings}${btn('close', 'DONE')}`,
      pause: `<h2>PAUSED</h2>${settings}<div class="row">${btn('resume', 'RESUME', 'big')}${btn('rematch', 'RESTART', 'dark')}${btn('menu', 'QUIT', 'dark')}</div>`,
    }[kind];
    this.el.modal.innerHTML = `<div class="sheet ${kind}">${html}</div>`; this.el.modal.hidden = false; this._segs();
  }
  /** Returns true when a dismissible modal was open. */
  closeModal() { const was = this.modalKind; if (was === 'pause') { if (this.g.paused) return false; } this.modalKind = null; this.el && (this.el.modal.hidden = true); return !!was && was !== 'pause'; }
  pause(on) { if (on) this._modal('pause'); else { this.modalKind = null; this.el.modal.hidden = true; } }

  // ------------------------------------------------------------------ hud ---
  startHud(sim) {
    const card = (c) => `<div class="card${c.id === 0 ? ' me' : ''}" style="--c:${byId[c.rosterId].color}"><img alt="" src="${this.portraits[c.rosterId]}"><div><b>${byId[c.rosterId].name}${c.id === 0 ? '<small>YOU</small>' : ''}</b><span class="lives">${'<i></i>'.repeat(CONFIG.match.lives)}</span><div class="bal"><i></i></div></div></div>`;
    $('.cards.a').innerHTML = sim.characters.slice(0, 2).map(card).join(''); $('.cards.b').innerHTML = sim.characters.slice(2).map(card).join('');
    this.cards = [...this.root.querySelectorAll('.card')].map((el) => ({ el, bal: $('.bal i', el), lives: [...el.querySelectorAll('.lives i')], v: -1, l: -1, dead: null }));
    this.el.feed.innerHTML = ''; this.el.shout.className = 'shout'; this.el.shout.textContent = ''; this.shoutT = 0;
    this.el.grav.hidden = true; this.el.spec.hidden = true; this.el.tint.style.opacity = 0;
    this.el.keys.classList.remove('off'); this.el.intro.classList.remove('off'); this.last = {}; this.grav = null;
  }

  _once(k, v, f) { if (this.last[k] !== v) { this.last[k] = v; f(v); } }

  updateHud(sim, dt) {
    const E = this.el;
    this._once('t', sim.suddenDeath ? 'SD' : Math.ceil(sim.timeLeft), (t) => { E.clock.textContent = t === 'SD' ? '∞' : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; E.clockBox.classList.toggle('hot', t === 'SD' || t <= 10); });
    this._once('intro', sim.phase === 'countdown' && sim.countdown > CONFIG.match.countdown + 0.1, (v) => E.intro.classList.toggle('off', !v));
    this._once('keys', sim.phase !== 'over' && sim.timeLeft > 72, (v) => E.keys.classList.toggle('off', !v));
    sim.characters.forEach((c, i) => {
      const k = this.cards[i], v = c.active ? Math.round(c.balance) : 0;
      if (k.v !== v) { k.v = v; k.bal.style.transform = `scaleX(${v / 100})`; k.bal.className = v < 30 ? 'low' : v < 60 ? 'mid' : ''; }
      const l = Math.max(0, c.lives); if (k.l !== l) { k.l = l; k.lives.forEach((x, n) => x.classList.toggle('gone', n >= l)); }
      if (k.dead !== !c.alive) { k.dead = !c.alive; k.el.classList.toggle('dead', !c.alive); }
    });
    const me = sim.characters[0];
    this._once('st', Math.round(me.stamina), (v) => { E.stam.firstElementChild.style.transform = `scaleX(${v / 100})`; E.stam.classList.toggle('low', v < CONFIG.stamina.dashCost); });
    this._once('da', Math.round((1 - me.dashCd / CONFIG.dash.cooldown) * 20), (v) => { E.dash.firstElementChild.style.transform = `scaleX(${v / 20})`; E.dash.classList.toggle('ready', v >= 20); });
    if (this.shoutT > 0) { this.shoutT -= dt; if (this.shoutT <= 0) E.shout.className = 'shout'; }

    const g = sim.gravity;
    if (this.grav) {
      const warn = g.phase === 'warn';
      if (warn) {
        const n = Math.ceil(g.t); this._once('gn', n, () => { $('strong', E.grav).textContent = n; if (n < 3 && n > 0) this.g.audio.play('warn', { n: 3 - n }); });
        $('.gbar i', E.grav).style.transform = `scaleX(${1 - g.t / CONFIG.gravity.warning})`;
      } else if (g.phase === 'active' && g.kind !== 'pulse') { const n = Math.ceil(g.t); this._once('gn', -n, () => { $('strong', E.grav).textContent = n; }); $('.gbar i', E.grav).style.transform = `scaleX(${g.t / g.duration})`; }
    }
  }

  gravityWarn(kind, info, dir) {
    this.grav = kind; const E = this.el.grav; E.hidden = false; E.className = 'grav warn'; E.style.setProperty('--c', info.color);
    $('.ic', E).innerHTML = icon(kind); $('.ic', E).style.transform = kind === 'side' ? `rotate(${Math.atan2(dir.z, dir.x) * 57.3}deg)` : '';
    $('b', E).textContent = info.name; $('em', E).textContent = info.hint;
    this.el.tint.style.setProperty('--c', info.color); this.el.tint.style.opacity = 0.55;
  }
  gravityActive(kind) { this.el.grav.className = 'grav live'; this.el.tint.style.opacity = kind === 'pulse' ? 0 : 1; if (kind === 'pulse') $('strong', this.el.grav).textContent = '!'; }
  gravityEnd() { this.grav = null; this.el.grav.hidden = true; this.el.tint.style.opacity = 0; }

  announce(text, time, tone = 'yellow', big = false) {
    const s = this.el.shout; s.textContent = text; s.className = 'shout'; void s.offsetWidth; s.className = `shout on ${tone}${big ? ' big' : ''}`; this.shoutT = time;
  }
  bump(id) { const e = this.cards?.[id]?.el; if (!e) return; e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); }

  feed(by, victim, verb, out) {
    const li = document.createElement('li'), n = (id) => `<b style="--c:${byId[id].color}">${byId[id].name}</b>`;
    li.innerHTML = `${by ? `${n(by)} ${verb} ${n(victim)}` : `${n(victim)} ${verb}`}${out ? '<i>OUT!</i>' : ''}`;
    this.el.feed.prepend(li); while (this.el.feed.children.length > 4) this.el.feed.lastChild.remove(); setTimeout(() => li.remove(), 4200);
  }
  spectate(on) { this.el.spec.hidden = !on; }

  results(rows) {
    const w = rows[0]; $('#results h2').innerHTML = w.me ? 'YOU WIN!' : `${byId[w.id].name} WINS!`;
    $('#results tbody').innerHTML = rows.map((r, i) => `<tr class="${r.me ? 'me' : ''}" style="--c:${byId[r.id].color};--d:${0.15 + i * 0.1}s"><td>${i + 1}</td><td><img alt="" src="${this.portraits[r.id]}"><b>${byId[r.id].name}</b>${r.me ? '<small>YOU</small>' : ''}</td><td>${r.kos}</td><td>${r.falls}</td><td>${r.lives}</td><td>${r.damage}</td></tr>`).join('');
  }
}
