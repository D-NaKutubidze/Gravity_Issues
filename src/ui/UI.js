import { BUILD } from '../build.js';
import { Vector3 } from 'three';
import { CONFIG, ROSTER } from '../config.js';
import { GRAVITY_INFO } from '../core/EventDirector.js';
import { ONLINE } from '../net/NetClient.js';
import { HINTS, Tutor } from './Tutor.js';
import { PRIO, Shouts } from './Shouts.js';
import { highlights, MOMENTS, tell } from './moments.js';
import { BUILDINGS, castOf } from '../career/buildings.js';
import { glovesOf, Progress } from '../career/progress.js';
import { cleanCode, cleanName, CODE_LENGTH, MAX_NAME } from '../net/protocol.js';

const $ = (sel, root = document) => root.querySelector(sel);
const byId = Object.fromEntries(ROSTER.map((r) => [r.id, r]));
/** So many buildings fit on the career screen at once. */
const SHOWN = 4;
const btn = (act, text, cls = '') => `<button class="btn ${cls}" data-act="${act}"><span>${text}</span></button>`;
const LOGO = '<img class="logo" src="./logo.webp" alt="Gravity Issues" draggable="false">';
const ICON = {
  low: '<path d="M12 21V6M5 12l7-8 7 8"/>', heavy: '<path d="M12 3v15M5 12l7 8 7-8"/>', side: '<path d="M3 12h15M12 5l8 7-8 7"/>',
  pulse: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="9" stroke-dasharray="6 4"/>', hole: '<path d="M12 12m-1.6 0a1.6 1.6 0 1 0 3.2 0 4.6 4.6 0 1 0-5 4.6M21 12a9 9 0 1 1-6-8.4"/>', flip: '<path d="M7 21V5M2 10l5-6 5 6M17 3v16M12 14l5 6 5-6"/>',
};
/** Player names come from strangers. */
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const WHY = {
  offline: 'The game server isn’t answering. Playing against bots still works.',
  no_room: 'No room with that code. It may have closed.',
  full: 'That room already has four players.',
  version: 'The game was updated. Reload the page and try again.',
  slow_down: 'Too many new rooms in a row. Wait a minute.',
  lost: 'The connection was lost.', replaced: 'You opened this room in another tab.', kicked: 'The server closed the connection.', busy: 'No free room right now. Try again.',
  origin: 'This website isn’t allowed to use the game server.',
};
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="square">${ICON[k]}</svg>`;

/** For so many seconds the first match shows the controls. */
export const CONTROLS_FOR = 18;

/** All DOM. Reads the simulation, never writes to it. */
export class UI {
  constructor(game) {
    /** The lowest building in the career list right now. */
    this.floor = 0;
    this.g = game; this.root = document.getElementById('ui');
    this.root.innerHTML = `
      <section id="menu" class="screen">
        <div class="left">${LOGO}<p class="tag">It’s nothing personal. It’s physics.</p>
          <div class="row go">${btn('play', 'PLAY', 'big')}${btn('career', 'CAREER', 'big alt rise')}${ONLINE ? btn('online', 'WITH FRIENDS', 'big alt') : ''}</div>
          <div class="row">${btn('how', 'HOW TO PLAY', 'dark')}${btn('settings', 'SETTINGS', 'dark')}${btn('mute', '', 'dark mute')}</div></div>
        <p class="touch">This prototype needs a keyboard</p><p class="dev">A <b>SquadPlayz</b> game<small>${BUILD}</small></p>
      </section>
      <section id="select" class="screen">
        <h2>PICK A TOY</h2>
        <div class="who"><h3></h3><p class="trait"></p><p class="line"></p></div>
        <div class="cast">${ROSTER.map((r) => `<button data-pick="${r.id}" style="--c:${r.color}"><img alt="" src="${game.portraits[r.id]}"><b>${r.name}</b></button>`).join('')}</div>
        <div class="row">${btn('menu', 'BACK', 'dark')}<label class="diff">Bots <span class="seg" data-seg="difficulty">${['easy', 'normal', 'hard'].map((d) => `<button data-val="${d}">${d}</button>`).join('')}</span></label>${btn('fight', 'FIGHT!', 'big')}</div>
      </section>
      <section id="career" class="screen">
        <div class="climb"><h2>CAREER</h2><p class="tag">Every roof is higher than the last.</p><div class="pages"><button data-page="1" aria-label="Higher roofs">▲</button><button data-page="-1" aria-label="Lower roofs">▼</button></div><ol></ol></div>
        <div class="plan"><div class="gear"><b>GLOVES</b><span></span></div>
          <div class="cast">${ROSTER.map((r) => `<button data-pick="${r.id}" style="--c:${r.color}"><img alt="${r.name}" src="${game.portraits[r.id]}"></button>`).join('')}</div>
          <div class="row">${btn('menu', 'BACK', 'dark')}${btn('fight', 'FIGHT!', 'big')}</div></div>
      </section>
      <section id="online" class="screen">
        <div class="panel"><h2>WITH FRIENDS</h2>
          <label class="field">Your name<input id="nick" maxlength="${MAX_NAME}" autocomplete="nickname" spellcheck="false" placeholder="PLAYER"></label>
          <div class="field join"><label for="code">Room code</label><input id="code" maxlength="${CODE_LENGTH}" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDE">${btn('join', 'JOIN')}</div>
          <p class="or">or</p>
          ${btn('create', 'OPEN A NEW ROOM', 'big')}
          <p class="status" role="status"></p>
          ${btn('menu', 'BACK', 'dark')}</div>
      </section>
      <section id="lobby" class="screen">
        <div class="room"><p>Room code</p><h2></h2>${btn('invite', 'COPY INVITE LINK')}<ul></ul></div>
        <div class="cast">${ROSTER.map((r) => `<button data-pick="${r.id}" style="--c:${r.color}"><img alt="" src="${game.portraits[r.id]}"><b>${r.name}</b></button>`).join('')}</div>
        <div class="row">${btn('menu', 'LEAVE', 'dark')}<div class="diff">Bots <span class="seg">${['easy', 'normal', 'hard'].map((d) => `<button data-act="level" data-level="${d}">${d}</button>`).join('')}</span></div>${btn('fight', 'START!', 'big')}${btn('ready', '', 'big')}<p class="wait"></p></div>
      </section>
      <section id="hud" class="screen">
        <div class="tags"></div>
        <div class="top"><div class="cards a"></div><div class="clock"><b>1:30</b></div><div class="cards b"></div></div>
        <div class="grav" hidden><span class="ic"></span><div><b></b><em></em><div class="gbar"><i></i></div></div><strong></strong></div>
        <ul class="feed"></ul>
        <div class="center"><div class="shout"></div></div>
        <div class="moment" role="status"><img alt="" class="a"><div><b></b><span></span></div><img alt="" class="b"><i></i></div>
        <div class="intro"><b>KNOCK ’EM OFF THE ROOF!</b><p>Last toy standing wins</p></div>
        <div class="hang" hidden><small></small><b></b><div><i></i></div></div>
        <div class="you"><div class="stam"><i></i><span>STAMINA</span></div><div class="dash"><i></i><span>DASH</span></div></div>
        <p class="keys"><span><kbd>WASD</kbd>move</span><span><kbd>SPACE</kbd>jump</span><span><kbd>LMB</kbd>/<kbd>J</kbd>punch</span><span><kbd>RMB</kbd>/<kbd>K</kbd>heavy</span><span><kbd>E</kbd>grab, throw</span><span><kbd>SHIFT</kbd>dash</span><span><kbd>Q</kbd>block</span></p>
        <p class="hint" role="status"><kbd></kbd><span></span></p>
        <svg class="way" viewBox="-50 -50 100 100" aria-hidden="true" hidden><path d="M0-44 40 0H17V42H-17V0H-40Z"/></svg>
        <div class="fall" hidden><b></b><ul></ul></div>
        <div class="spec" hidden><p></p>${btn('rematch', 'RESTART', '')}${btn('ready', '', '')}${btn('menu', 'MENU', 'dark')}</div>
        <p class="ping" hidden></p>
        <div class="tint"></div>
      </section>
      <section id="results" class="screen">
        <div class="right"><h2></h2><table><thead><tr><th></th><th>Toy</th><th>KOs</th><th>Falls</th><th>Lives</th><th>Damage</th></tr></thead><tbody></tbody></table>
        <ol class="story"></ol>
        <div class="row">${btn('rematch', 'REMATCH', 'big')}${btn('ready', '', 'big')}${btn('select', 'CHANGE TOY', 'dark')}${btn('menu', 'MENU', 'dark')}<p class="wait"></p></div></div>
      </section>
      <section id="verdict" class="screen">
        <div class="right"><h2></h2><p class="tag"></p><ul class="goals"></ul><p class="prize" hidden></p>
        <div class="row">${btn('next', 'NEXT ROOF', 'big')}${btn('rematch', 'TRY AGAIN', 'big')}${btn('career', 'ALL ROOFS', 'dark')}${btn('menu', 'MENU', 'dark')}</div></div>
      </section>
      <p class="link" role="status" hidden></p>
      <div id="modal" hidden></div>`;
    this.portraits = game.portraits;
    this.root.addEventListener('click', (e) => this._click(e));
    this.root.addEventListener('pointerover', (e) => { const b = e.target.closest('button'); if (b && !b.contains(e.relatedTarget)) game.audio.play('hover'); });
    this.root.addEventListener('input', (e) => {
      const k = e.target.dataset.set; if (!k) return;
      game.settings.set(k, e.target.type === 'checkbox' ? e.target.checked : e.target.value / 100); if (k !== 'shake' && k !== 'hints') { game.settings.set('muted', false); this._mute(); }
      game.applySettings();
    });
    this.root.addEventListener('input', (e) => { if (e.target.id === 'code') e.target.value = cleanCode(e.target.value); });
    this.root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && $('#online').classList.contains('on')) this._join(e.target.id === 'nick' && !$('#code').value); });
    this.root.addEventListener('change', (e) => { if (e.target.type === 'range') game.audio.play('light'); });
    this.el = { clock: $('.clock b'), clockBox: $('.clock'), grav: $('.grav'), feed: $('.feed'), shout: $('.shout'), moment: $('.moment'), stam: $('.stam'), dash: $('.dash'), hang: $('.hang'), keys: $('.keys'), hint: $('.hint'), you: $('.you'), intro: $('.intro'), tint: $('.tint'), spec: $('.spec'), modal: $('#modal'), link: $('.link'), fall: $('.fall'), ping: $('.ping'), tags: $('.tags'), way: $('.way') };
    this.tutor = new Tutor(game.settings.learned); this.busyT = 0;
    this.shouts = new Shouts(); this.moments = new Shouts(); this.modalKind = null; this.proj = new Vector3(); this.tagEls = [];
    this._mute(); this.syncSelect();
  }

  show(id) {
    for (const s of this.root.querySelectorAll('.screen')) s.classList.toggle('on', s.id === id);
    this.closeModal();
    if (id === 'select') this.syncSelect();
    if (id === 'career') this.syncCareer();
    document.activeElement?.blur?.();
  }

  _click(e) {
    const b = e.target.closest('button'); if (!b) return;
    const g = this.g, { act, pick, val, build, gloves, page } = b.dataset;
    b.blur();
    if (build) { g.pickBuilding(build); return; }
    if (gloves !== undefined) { g.wear(gloves); return; }
    if (page) { this.floor += +page; g.audio.play('click'); this.syncCareer(false); return; }
    if (pick) { g.pick(pick); return; }
    if (val) { const k = b.parentElement.dataset.seg; g.settings.set(k, val); g.applySettings(); if (k === 'quality') g.stage.setQuality(val); /* chosen again on purpose: full detail once more */ g.audio.play('click'); this._segs(); return; }
    g.audio.play('click');
    switch (act) {
      case 'play': case 'select': g.toSelect(); break;
      case 'fight': case 'rematch': g.startMatch(); break;
      case 'career': g.toCareer(); break;
      case 'next': g.toCareer(g.building ? BUILDINGS[BUILDINGS.indexOf(g.building) + 1]?.id : undefined); break;
      case 'ready': g.ready(); break;
      case 'menu': g.toMenu(); break;
      case 'online': g.toOnline(); break;
      case 'create': this._join(true); break;
      case 'join': this._join(false); break;
      case 'invite': this._invite(b); break;
      case 'level': g.net?.say({ t: 'difficulty', v: b.dataset.level }); break;
      case 'resume': g.pause(false); break;
      case 'how': this._modal('how'); break;
      case 'settings': this._modal('settings'); break;
      case 'close': this.closeModal(); break;
      case 'mute': g.settings.set('muted', !g.settings.muted); g.applySettings(); this._mute(); break;
    }
  }

  // --------------------------------------------------------------- online ---
  online(code) {
    $('#nick').value = this.g.settings.name; $('#code').value = code;
    this.onlineBusy(null);
    setTimeout(() => { if (this.g.state === 'online') $(this.g.settings.name || !code ? '#code' : '#nick').focus(); }, 60);
  }
  /** Lock the form while something happens, or unlock it and say why it did not work. */
  onlineBusy(text, why) {
    for (const x of this.root.querySelectorAll('#online input, #online [data-act=join], #online [data-act=create]')) x.disabled = !!text;
    const s = $('#online .status'); s.textContent = text ?? (why ? WHY[why] ?? `That did not work (${why}).` : ''); s.classList.toggle('bad', !!why);
  }
  _join(fresh) {
    const code = $('#code').value, name = cleanName($('#nick').value);
    if (!fresh && code.length !== CODE_LENGTH) { this.onlineBusy(null); const s = $('#online .status'); s.textContent = `A room code has ${CODE_LENGTH} letters.`; s.classList.add('bad'); $('#code').focus(); return; }
    this.g.joinRoom(name, fresh ? '' : code);
  }
  async _invite(b) {
    const url = `${location.origin}${location.pathname}#room=${this.g.net.lobby.code}`, t = b.firstElementChild;
    let done = true;
    try { await navigator.clipboard.writeText(url); } catch { done = false; }
    if (!done) { window.prompt('Send this link to your friends:', url); return; }
    t.textContent = 'COPIED!'; clearTimeout(this.copyT); this.copyT = setTimeout(() => { t.textContent = 'COPY INVITE LINK'; }, 1600);
  }

  lobby(m) {
    const host = m.you === m.host, L = $('#lobby'), playing = m.phase === 'match';
    $('.room h2').textContent = m.code;
    $('.room ul').innerHTML = m.players.map((p, i) => (p
      ? `<li class="${i === m.you ? 'me' : ''}" style="--c:${byId[p.char].color}"><img alt="" src="${this.portraits[p.char]}"><b>${esc(p.name)}</b>${i === m.host ? '<small>HOST</small>' : ''}${i === m.you ? '<small>YOU</small>' : ''}${p.ready ? '<small class="ok">READY</small>' : ''}</li>`
      : '<li class="free"><b>Open seat</b><span>a bot fills in</span></li>')).join('');
    for (const b of L.querySelectorAll('[data-pick]')) {
      const by = m.players.findIndex((p) => p?.char === b.dataset.pick);
      b.classList.toggle('on', by === m.you); b.disabled = playing || (by >= 0 && by !== m.you);
    }
    for (const b of L.querySelectorAll('[data-level]')) { b.classList.toggle('on', b.dataset.level === m.difficulty); b.disabled = !host || playing; }
    const boss = m.host === null ? '' : m.players[m.host].name;
    const go = L.querySelector('[data-act=fight]'), w = L.querySelector('.wait');
    go.hidden = !host || playing; w.hidden = !go.hidden; w.textContent = playing ? 'A match is running. You’re in the next one.' : `Waiting for ${boss} to start…`;
    this._again(m);
  }

  /** Who wants another match: the same button and the same count while watching, in the results and in the room. */
  _again(m) {
    const here = m.players.filter((p) => p?.on), n = here.filter((p) => p.ready).length, mine = !!m.players[m.you]?.ready, alone = here.length < 2, host = m.you === m.host, playing = m.phase === 'match';
    clearInterval(this.againT); let left = m.startIn === null || m.startIn === undefined ? null : Math.ceil(m.startIn / 1000);
    const say = () => {
      const text = left !== null ? `STARTS IN ${Math.max(1, left)}` : `${mine ? 'READY' : 'REMATCH'}${alone || !n ? '' : ` ${n}/${here.length}`}`;
      for (const b of this.root.querySelectorAll('[data-act=ready]')) { b.firstElementChild.textContent = text; b.classList.toggle('yes', mine); b.setAttribute('aria-pressed', mine); }
    };
    say(); if (left !== null) this.againT = setInterval(() => { left--; say(); if (left <= 0) clearInterval(this.againT); }, 1000);
    $('#lobby [data-act=ready]').hidden = host || playing;
    $('#results .wait').hidden = !(mine && playing); $('#results .wait').textContent = 'The room opens in a moment…';
  }

  /** One-line notice on top of everything; null clears it. `aside`: good to know, but not worth covering anything. */
  link(text, seconds, aside = false) {
    const e = this.el.link; clearTimeout(this.linkT); e.classList.toggle('aside', aside);
    e.hidden = !text; e.textContent = text ?? '';
    if (text && seconds) this.linkT = setTimeout(() => { e.hidden = true; }, seconds * 1000);
  }
  seat(player, bot) { this._note(`<b style="--c:${player.color}">${esc(player.name)}</b> ${bot ? 'went for snacks. A bot took over' : 'is back'}`); }

  _mute() {
    const off = this.g.settings.muted;
    for (const m of this.root.querySelectorAll('.mute')) { m.setAttribute('aria-label', off ? 'Turn sound on' : 'Turn sound off'); m.firstElementChild.textContent = off ? 'SOUND: OFF' : 'SOUND: ON'; }
  }
  _segs() { for (const s of this.root.querySelectorAll('[data-seg]')) for (const b of s.children) b.classList.toggle('on', b.dataset.val === this.g.settings[s.dataset.seg]); }

  syncSelect() {
    const id = this.g.settings.character, r = byId[id] ?? ROSTER[0];
    for (const b of this.root.querySelectorAll('#select [data-pick]')) b.classList.toggle('on', b.dataset.pick === id);
    $('.who h3').textContent = r.name; $('.who').style.setProperty('--c', r.color); $('.who .trait').textContent = r.trait; $('.who .line').textContent = r.line;
    this._segs();
  }

  // --------------------------------------------------------------- career ---
  /** The roofs, highest on top, and what is waiting on the chosen one. */
  /** @param follow bring the chosen building into view. Without it only the window moves. */
  syncCareer(follow = true) {
    const g = this.g, P = new Progress(g.settings.career), b = g.building ?? BUILDINGS[0], S = $('#career'), top = BUILDINGS.at(-1).height, me = byId[g.settings.character];
    const last = BUILDINGS.length - SHOWN, at = BUILDINGS.indexOf(b); if (follow) this.floor = Math.min(at, Math.max(at - SHOWN + 2, this.floor)); this.floor = Math.max(0, Math.min(last, this.floor)); // one more above the chosen one: something to look forward to
    for (const q of S.querySelectorAll('[data-page]')) q.disabled = this.floor + +q.dataset.page < 0 || this.floor + +q.dataset.page > last;
    $('.climb ol', S).innerHTML = BUILDINGS.map((x, i) => {
      if (i < this.floor || i >= this.floor + SHOWN) return '';
      const open = P.open(x.id), stars = P.stars(x.id);
      return `<li class="${x === b ? 'on' : ''}${open ? '' : ' shut'}"><button data-build="${x.id}"${open ? '' : ' disabled'} aria-pressed="${x === b}"><i style="--h:${x.height / top}"></i><span><b>${x.name}</b>${x === b ? `<em>${x.rule}</em>` : ''}</span><small>${x.height} M</small>${open ? `<span class="stars" role="img" aria-label="${stars.filter(Boolean).length} of 3 stars">${stars.map((s) => `<u class="${s ? 'yes' : ''}">★</u>`).join('')}</span>` : `<em class="lock">Win the ${BUILDINGS[i - 1].name} first</em>`}</button>${x === b ? `<div class="job"><ul class="goals">${this._goals(b, P.of(b.id))}</ul><div class="foes n${b.bots.length}"><b>${b.rules.boss ? `BOSS: ${byId[castOf(b, me.id, ROSTER)[0]].name}` : 'UP THERE'}</b>${castOf(b, me.id, ROSTER).map((id, n) => `<img class="${b.rules.boss && !n ? 'boss' : ''}" alt="${byId[id].name}" src="${this.portraits[id]}" style="--c:${byId[id].color}">`).join('')}</div></div>` : ''}</li>`;
    }).reverse().join('');
    // one pair at a time, and the next one in either direction: seven names in a row would cover half of the roof
    const pairs = [{ id: '', name: 'THEIR OWN' }, ...BUILDINGS.filter((x) => P.gloves(x.id)).map((x) => x.gloves)], k = Math.max(0, pairs.findIndex((x) => x.id === glovesOf(g.settings))), step = (d, sign, label) => `<button data-gloves="${pairs[(k + d + pairs.length) % pairs.length].id}" aria-label="${label}">${sign}</button>`;
    $('.gear', S).hidden = pairs.length < 2; // nothing to choose from yet
    $('.gear span', S).innerHTML = `${step(-1, '◀', 'Previous gloves')}<em>${pairs[k].name.replace(' GLOVES', '')}</em>${step(1, '▶', 'Next gloves')}`;
    for (const c of S.querySelectorAll('[data-pick]')) c.classList.toggle('on', c.dataset.pick === me.id);
  }
  /** @param bits stars that are lit  @param fresh the ones that have just been won */
  _goals(b, bits, fresh = 0) { return b.goals.map((x, i) => `<li class="${bits & (1 << i) ? 'yes' : ''}${fresh & (1 << i) ? ' new' : ''}" style="--d:${0.35 + i * 0.32}s"><u>★</u>${x.text}</li>`).join(''); }

  /** After a career match. */
  verdict(b, { won, fell = true, fresh, progress }) {
    const V = $('#verdict'), next = BUILDINGS[BUILDINGS.indexOf(b) + 1];
    $('h2', V).innerHTML = won ? `${b.name}<br>IS YOURS!` : fell ? 'BACK ON<br>THE STREET' : 'OUT OF<br>TIME!'; V.classList.toggle('lost', !won);
    $('.tag', V).textContent = won ? (next ? `Next: ${next.name}, ${next.height} metres. ${next.rule}` : 'That was the highest roof. For now.') : fell ? `${b.height} metres in one go. The lift is still going up.` : 'When the clock runs out, whoever has fallen least gets the roof.';
    $('.goals', V).innerHTML = this._goals(b, progress.of(b.id), fresh);
    const prize = $('.prize', V); prize.hidden = !(fresh && progress.gloves(b.id)); prize.innerHTML = `All three stars: the <b>${b.gloves.name}</b> are yours. You’re wearing them.`;
    $('[data-act=next]', V).hidden = !(won && next); $('[data-act=rematch] span', V).textContent = won ? 'AGAIN' : 'TRY AGAIN'; $('[data-act=rematch]', V).classList.toggle('big', !(won && next));
  }

  /** All the way down: metres to the street, and whose roof just went by. */
  fall(metres, passed) {
    const E = this.el.fall; E.hidden = metres === null; if (metres === null) { this.fell = null; return; }
    if (this.fell !== metres) { this.fell = metres; E.firstElementChild.textContent = `${metres} M`; }
    if (E.lastElementChild.childElementCount !== passed.length) E.lastElementChild.innerHTML = passed.map((b) => `<li>${b.name}<small>${b.height} M</small></li>`).join('');
  }

  // --------------------------------------------------------------- modals ---
  _modal(kind) {
    const s = this.g.settings; this.modalKind = kind;
    const seg = (k, vals) => `<span class="seg" data-seg="${k}">${vals.map((d) => `<button data-val="${d}">${d}</button>`).join('')}</span>`;
    const settings = `<div class="set"><label>Master volume<input type="range" min="0" max="100" value="${s.master * 100}" data-set="master"></label><label>Sound effects<input type="range" min="0" max="100" value="${s.sfx * 100}" data-set="sfx"></label>
      <div>Graphics ${seg('quality', ['low', 'medium', 'high'])}</div><div>Bot difficulty ${seg('difficulty', ['easy', 'normal', 'hard'])}</div><label>Camera shake and zoom<input type="checkbox" ${s.shake ? 'checked' : ''} data-set="shake"></label><label>Hints in a match<input type="checkbox" ${s.hints ? 'checked' : ''} data-set="hints"></label></div>`;
    const alone = settings.replace(/<div>Bot difficulty.*?<\/span><\/div>/s, ''); // where it changes nothing, it is not offered
    const html = {
      how: `<h2>HOW TO PLAY</h2><p class="lead">Knock everyone off the roof. Hits drain <b>balance</b>: the lower it gets, the further you fly.</p>
        <div class="two"><dl><dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dt><dd>Move</dd><dt><kbd>SPACE</kbd></dt><dd>Jump</dd><dt><kbd>LMB</kbd> <kbd>J</kbd></dt><dd>Punch. Three in a row launches</dd><dt><kbd>RMB</kbd> <kbd>K</kbd></dt><dd>Heavy punch. Slow, rude</dd><dt><kbd>E</kbd></dt><dd>Grab, then <kbd>E</kbd> again to throw. Beats blocking</dd><dt><kbd>SHIFT</kbd></dt><dd>Dash. Hold to sprint, but sprinting feet trip over cones, kerbs and people</dd><dt><kbd>Q</kbd></dt><dd>Block. Do it late to stun the attacker</dd><dt>Hanging?</dt><dd><kbd>SPACE</kbd> climbs. Falling past the edge, <kbd>E</kbd> stretches an arm out</dd><dt>They hang?</dt><dd><kbd>E</kbd> pulls them up, <kbd>J</kbd> pries a hand loose, <kbd>K</kbd> kicks. Helpers can be pulled over, too</dd></dl>
        <ul class="gl">${Object.entries(GRAVITY_INFO).map(([k, i]) => `<li style="--c:${i.color}"><span class="ic">${icon(k)}</span><div><b>${i.name}</b><p>${i.hint}</p></div></li>`).join('')}</ul></div>${btn('close', 'GOT IT')}`,
      settings: `<h2>SETTINGS</h2>${settings}${btn('close', 'DONE')}`,
      pause: `<h2>PAUSED</h2>${this.g.match?.building ? `<ul class="goals">${this._goals(this.g.match.building, new Progress(s.career).of(this.g.match.building.id))}</ul>${alone}` : settings}<div class="row">${btn('resume', 'RESUME', 'big')}${btn('how', 'CONTROLS', 'dark')}${btn('rematch', 'RESTART', 'dark')}${btn('menu', 'QUIT', 'dark')}</div>`,
      net: `<h2>STILL RUNNING</h2><p class="lead">Your friends can’t be paused. Hurry back.</p>${alone}<div class="row">${btn('resume', 'BACK TO IT', 'big')}${btn('how', 'CONTROLS', 'dark')}${btn('menu', 'LEAVE ROOM', 'dark')}</div>`,
    }[kind];
    this.el.modal.innerHTML = `<div class="sheet ${kind}">${html}</div>`; this.el.modal.hidden = false; this._segs();
  }
  /** Returns true when a dismissible modal was open. */
  closeModal() {
    const was = this.modalKind, held = was === 'pause' || was === 'net'; if (held && this.g.menuOpen) return false;
    if (was === 'how' && this.g.menuOpen) { this.pause(true); return true; } // opened from the pause menu, back to it
    this.modalKind = null; this.el && (this.el.modal.hidden = true); return !!was && !held; }
  pause(on) { if (on) this._modal(this.g.match.online ? 'net' : 'pause'); else { this.modalKind = null; this.el.modal.hidden = true; } }

  // ------------------------------------------------------------------ hud ---
  startHud(match) {
    const { sim, players, me } = match;
    const card = (c) => `<div class="card${c.id === me ? ' me' : ''}" style="--c:${players[c.id].color}"><img alt="" src="${this.portraits[c.rosterId]}">${c.id === me ? '<small>YOU</small>' : c.id === sim.boss?.slot ? '<small class="boss">BOSS</small>' : ''}<div><b style="--fit:${Math.min(1, 7.9 / [...players[c.id].name].length).toFixed(2)}"><span>${esc(players[c.id].name)}</span></b><span class="lives${c.startLives > 4 ? ' many' : ''}">${'<i></i>'.repeat(c.startLives)}</span><div class="bal"><i></i></div></div></div>`;
    const half = Math.ceil(sim.characters.length / 2); $('.cards.a').innerHTML = sim.characters.slice(0, half).map(card).join(''); $('.cards.b').innerHTML = sim.characters.slice(half).map(card).join('');
    this.cards = [...this.root.querySelectorAll('.card')].map((el) => ({ el, bal: $('.bal i', el), lives: [...el.querySelectorAll('.lives i')], v: -1, l: -1, dead: null }));
    this.el.feed.innerHTML = ''; this.el.shout.className = 'shout'; this.el.shout.textContent = ''; this.el.moment.className = 'moment'; this.shouts.clear(); this.moments.clear(); this.shown = this.told = null;
    this.el.tags.innerHTML = players.map((p, i) => (match.online && p.human && i !== me ? `<b data-tag="${i}" style="--c:${p.color}">${esc(p.name)}</b>` : '')).join('');
    this.tagEls = [...this.el.tags.children].map((el) => ({ el, i: +el.dataset.tag }));
    this.el.ping.hidden = !match.online;
    $('p', this.el.spec).textContent = match.online ? 'You’re out.' : 'You’re out. Enjoy the view, or go again.';
    $('[data-act=rematch]', this.el.spec).hidden = match.online; $('[data-act=ready]', this.el.spec).hidden = !match.online; if (this.g.net?.lobby) this._again(this.g.net.lobby); $('[data-act=menu] span', this.el.spec).textContent = match.online ? 'LEAVE ROOM' : 'MENU';
    const B = match.building; $('b', this.el.intro).textContent = B ? `${B.name}, ${B.height} M` : 'KNOCK ’EM OFF THE ROOF!'; $('p', this.el.intro).textContent = B ? B.intro : 'Last toy standing wins';
    this.fall(null); this.el.grav.hidden = true; this.el.spec.hidden = true; this.el.tint.style.opacity = 0;
    this.el.keys.classList.add('off'); this.el.hint.classList.remove('on'); this.el.you.classList.add('off'); this.el.intro.classList.remove('off'); this.last = {}; this.grav = null;
    this.tutor.begin(); this.busyT = 0;
  }

  _once(k, v, f) { if (this.last[k] !== v) { this.last[k] = v; f(v); } }

  /** Something more important is being said. One thing at a time: ordinary hints and small talk wait. */
  _busy(sim) { return !!this.moments.now || (this.shouts.now?.prio ?? 0) >= PRIO.WARNING || sim.gravity.phase === 'warn' || sim.roof.phase === 'warn'; }

  /** From here back to the roof. */
  _way(match) { const o = match.sim.ledge.over(match.human); return this.g.input.toward(-o.nx, -o.nz); }

  /** Names of the two punches on whatever the player uses. */
  _keys() { return this.g.input.mouseMode ? ['LMB', 'RMB'] : ['J', 'K']; }

  updateHud(match, dt) {
    const E = this.el, { sim } = match;
    for (const t of this.tagEls) {
      const c = match.actors[t.i], v = match.views[t.i].pos, on = c.active && v.y > -1.5;
      if (on) { this.proj.set(v.x, v.y + 1.3, v.z).project(this.g.stage.camera); t.el.style.transform = `translate(${((this.proj.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - this.proj.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%, -100%)`; }
      if (t.on !== on) { t.on = on; t.el.hidden = !on; }
    }
    if (match.online) {
      this._once('ms', Math.round(match.net.rtt / 5) * 5, (v) => { E.ping.textContent = `${Math.round(match.net.rtt)} ms`; E.ping.classList.toggle('bad', v > 180); });
      this._once('stall', match.p.stalled && !match.ended, (v) => this.link(v ? 'WAITING FOR THE SERVER…' : null));
    }
    this._once('t', sim.suddenDeath ? 'SD' : Math.ceil(sim.timeLeft), (t) => { E.clock.textContent = t === 'SD' ? '∞' : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; E.clockBox.classList.toggle('hot', t === 'SD' || t <= 10); });
    if (match.online && !this.el.spec.hidden) this._once('left', sim.suddenDeath ? -1 : Math.ceil(sim.timeLeft), (t) => { $('p', this.el.spec).textContent = t < 0 ? 'You’re out. Sudden death: any moment now.' : `You’re out. ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} left on the clock.`; });
    this._once('intro', sim.phase === 'countdown' && sim.countdown > sim.cfg.match.countdown + 0.1, (v) => E.intro.classList.toggle('off', !v));
    // Bottom line: the full list of controls in the very first match, after that one hint at a time and only when it helps.
    const S = this.g.settings, lesson = S.matches === 0 && sim.phase !== 'over' && match.clock < CONTROLS_FOR;
    const hint = S.hints ? this.tutor.step(dt, match, lesson || this._busy(sim)) : null;
    if (this.tutor.dirty) { this.tutor.dirty = false; S.set('learned', this.tutor.serialize()); }
    this._once('hint', hint, (h) => {
      E.hint.classList.toggle('on', !!h); if (!h) return;
      const k = HINTS[h].key, [k1, k2] = this._keys();
      E.hint.firstElementChild.textContent = k === 'MOUSE1' ? k1 : k === 'MOUSE2' ? k2 : k; E.hint.lastElementChild.innerHTML = HINTS[h].text.replace('{1}', k1).replace('{2}', k2).replace('{way}', () => this._way(match).keys.map((x) => `<kbd>${x}</kbd>`).join(''));
      const v = match.views[match.me].pos; this.proj.set(v.x, v.y, v.z).project(this.g.stage.camera);
      E.hint.classList.toggle('up', !!HINTS[h].urgent && this.proj.y < -0.3 && Math.abs(this.proj.x) < 0.5); // never on top of the one it is about
      E.hint.classList.toggle('hot', !!HINTS[h].urgent); E.hint.style.animation = 'none'; void E.hint.offsetWidth; E.hint.style.animation = '';
    });
    this._once('way', !!HINTS[hint]?.way, (v) => { E.way.toggleAttribute('hidden', !v); });
    if (HINTS[hint]?.way) { // the arrow goes with the falling toy: that is where the eyes are
      const w = this._way(match), v = match.views[match.me].pos; this.proj.set(v.x, v.y, v.z).project(this.g.stage.camera);
      const at = (p, s) => Math.max(0.12, Math.min(0.88, p)) * s, l = Math.hypot(w.x, w.y) || 1, r = Math.min(innerWidth, innerHeight) * 0.17;
      E.way.style.transform = `translate(${(at((this.proj.x + 1) / 2, innerWidth) + w.x / l * r).toFixed(1)}px, ${(at((1 - this.proj.y) / 2, innerHeight) - w.y / l * r).toFixed(1)}px) rotate(${Math.atan2(w.x, w.y).toFixed(3)}rad)`;
    }
    this._once('keys', lesson && !hint && sim.gravity.phase !== 'warn', (v) => E.keys.classList.toggle('off', !v));
    sim.characters.forEach((c, i) => {
      const k = this.cards[i], v = c.active ? Math.round(c.balance) : 0;
      if (k.v !== v) { k.v = v; k.bal.style.transform = `scaleX(${v / 100})`; k.bal.className = v < 30 ? 'low' : v < 60 ? 'mid' : ''; }
      const l = Math.max(0, c.lives); if (k.l !== l) { k.l = l; k.lives.forEach((x, n) => x.classList.toggle('gone', n >= l)); }
      if (k.dead !== !c.alive) { k.dead = !c.alive; k.el.classList.toggle('dead', !c.alive); }
    });
    const me = match.human;
    this._once('hw', !me.active ? null : me.rescue >= 0 ? 'pull' : !me.hanging ? null : me.savior >= 0 ? 'helped' : me.hands < 2 ? 'one' : 'two', (w) => {
      const [k1] = this._keys(); E.hang.hidden = !w; if (w) E.hang.querySelector('small').textContent = { pull: 'HEAVE!', helped: 'SOMEBODY’S HELPING!', one: 'ONE HAND!', two: 'HOLD ON!' }[w]; if (w) E.hang.querySelector('b').innerHTML = { pull: '<kbd>E</kbd> LET GO', helped: `<kbd>SPACE</kbd> CLIMB <kbd>${k1}</kbd> PULL!`, one: '<kbd>SPACE</kbd> CLIMB!', two: '<kbd>SPACE</kbd> CLIMB!' }[w]; E.hang.classList.toggle('one', w === 'one');
    });
    if (me.hanging || me.rescue >= 0) this._once('gr', me.rescue >= 0 ? Math.round((1 - Math.min(1, me.strain)) * 50) * 2 : me.savior >= 0 || me.climb > 0 ? 100 : Math.round(me.grip / (me.gripMax || 1) * 50) * 2, (v) => { E.hang.lastElementChild.firstElementChild.style.transform = `scaleX(${v / 100})`; E.hang.classList.toggle('low', v < 36); });
    // Full bars say nothing, so they step aside until something is spent.
    this.busyT = me.active && (me.stamina < 99 || me.dashCd > 0) ? 1 : this.busyT - dt;
    this._once('you', me.active && this.busyT > 0, (v) => E.you.classList.toggle('off', !v));
    this._once('st', Math.round(me.stamina), (v) => { E.stam.firstElementChild.style.transform = `scaleX(${v / 100})`; E.stam.classList.toggle('low', v < CONFIG.stamina.dashCost); });
    this._once('da', Math.round((1 - me.dashCd / CONFIG.dash.cooldown) * 20), (v) => { E.dash.firstElementChild.style.transform = `scaleX(${v / 20})`; E.dash.classList.toggle('ready', v >= 20); });
    this.moments.hold = sim.gravity.phase === 'warn' || sim.roof.phase === 'warn'; // danger first, stories after
    this._once('quiet', this._busy(sim), (v) => E.feed.classList.toggle('quiet', v));
    this._speak(dt);

    const g = sim.gravity;
    if (this.grav) {
      const warn = g.phase === 'warn';
      if (warn) {
        const n = Math.ceil(g.t); this._once('gn', n, () => { $('strong', E.grav).textContent = n; if (n < 3 && n > 0) this.g.audio.play('warn', { n: 3 - n }); });
        $('.gbar i', E.grav).style.transform = `scaleX(${Math.max(0, 1 - g.t / g.warningTime)})`;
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

  /** @param o.low at the bottom, out of the way of whoever is on stage; o.note news, small and above the fight; o.side 'low' | 'high' in the corner, while there is a fall to watch, high if buttons follow below it; o.prio see Shouts */
  announce(text, time, tone = 'yellow', { big = false, low = false, note = false, side = '', prio = PRIO.CHATTER } = {}) {
    const sim = this.g.match?.sim;
    if (prio <= PRIO.KO && this.moments.now) return; // the bigger word is already up there
    if (prio === PRIO.CHATTER && sim && this._busy(sim)) return;
    this.shouts.say({ text, time, prio, cls: `shout on ${tone}${big ? ' big' : ''}${low ? ' low' : ''}${side ? ` side ${side === 'high' ? 'high' : ''}` : ''}${note ? ' note' : prio === PRIO.CHATTER ? ' chat' : ''}` }); this._speak(0);
  }

  /** Something the match remembers. Big when it is about the player, a line in the feed when it is not. */
  moment(m, match) {
    const M = MOMENTS[m.kind], P = match.players, name = (i) => `<u style="--c:${P[i].color}">${esc(P[i].name)}</u>`, story = tell(m, name);
    if (m.id !== match.me && m.other !== match.me && match.human.alive) { this._note(`<em style="--c:${M.color}">${M.name}</em> ${story}`); return false; }
    if (this.shouts.now && this.shouts.now.prio <= PRIO.KO) this.shouts.clear();
    this.moments.say({ time: 1.9, prio: PRIO.MOMENT, name: M.name, color: M.color, story, chain: m.chain, a: this.portraits[P[m.id].char], b: m.other === null ? '' : this.portraits[P[m.other].char] }); this._speak(0);
    return true;
  }

  /** Put on screen whatever the two queues have on top. */
  _speak(dt) {
    const s = this.shouts.step(dt), m = this.moments.step(dt), S = this.el.shout, E = this.el.moment;
    if (s !== this.shown) { this.shown = s; S.classList.remove('on'); /* fades out the way it was */ if (s) { if (this.moments.now) s.cls = `${s.cls.replace(' below', '')} below`; S.textContent = s.text; S.style.setProperty('--fit', Math.min(1, 17 / s.text.length)); void S.offsetWidth; S.className = s.cls; } }
    if (m === this.told) return;
    this.told = m; E.className = 'moment'; S.classList.toggle('below', !!m); if (!m) return;
    E.style.setProperty('--c', m.color); $('b', E).textContent = m.name; $('span', E).innerHTML = m.story; $('.a', E).src = m.a; $('.b', E).hidden = !m.b; if (m.b) $('.b', E).src = m.b; $('i', E).textContent = m.chain > 1 ? `×${m.chain}` : '';
    void E.offsetWidth; E.className = `moment on${m.chain > 1 ? ' chain' : ''}`;
  }
  bump(id) { const e = this.cards?.[id]?.el; if (!e) return; e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); }

  /** @param by,victim entries of match.players */
  feed(by, victim, verb, out) {
    const n = (p) => `<b style="--c:${p.color}">${esc(p.name)}</b>`;
    this._note(`${by ? `${n(by)} ${verb} ${n(victim)}` : `${n(victim)} ${verb}`}${out ? '<i>OUT!</i>' : ''}`);
  }
  _note(html) {
    const li = document.createElement('li'); li.innerHTML = html;
    this.el.feed.prepend(li); while (this.el.feed.children.length > 3) this.el.feed.lastChild.remove(); setTimeout(() => li.remove(), 4200);
  }
  spectate(on) { this.el.spec.hidden = !on; delete this.last.left; }

  /** Everybody gets a title. Nobody asked for theirs. */
  _titles(rows) {
    const used = new Set(), most = (k) => rows.reduce((m, r) => Math.max(m, r[k]), 0);
    const ideas = [
      [(r, i) => i > 0 && r.kos >= 2 && r.kos === most('kos'), (r) => `Did the work. ${r.kos} times. Lost anyway`],
      [(r) => r.trips >= 2 && r.trips === most('trips'), (r) => `Tripped ${r.trips} times. The floor is fine`],
      [(r) => r.hangs >= 2 && r.hangs === most('hangs'), (r) => `Held on by the fingertips. ${r.hangs} times`],
      [(r) => r.saves >= 1 && r.saves === most('saves'), (r) => `Pulled ${r.saves === 1 ? 'somebody' : `${r.saves} people`} up. Soft inside`],
      [(r) => r.throws >= 2 && r.throws === most('throws'), (r) => `Threw ${r.throws} friends off balance`],
      [(r, i) => i === 0 && r.falls === 0, () => 'Never fell. Suspicious'],
      [(r, i) => i === 0, () => 'Last toy standing. Barely'],
      [(r) => r.trips === 1, () => 'Lost a fight against an object'],
      [(r) => r.hangs === 1, () => 'Knows the edge personally'],
      [(r) => r.kos === 0 && r.damage < 25, () => 'Came for the view'],
      [(r) => r.falls >= 3, () => 'Frequent flyer'],
      [(r) => r.damage === most('damage'), () => 'Hits hard, lands harder'],
      [() => true, () => 'Gravity’s favourite'], [() => true, () => 'Was also there'],
    ];
    return rows.map((r, i) => { const k = ideas.findIndex(([f], n) => !used.has(n) && f(r, i)); used.add(k); return k < 0 ? '' : ideas[k][1](r); });
  }

  results(rows, { story = [], players = [], me = -1 } = {}) {
    const titles = this._titles(rows);
    const w = rows[0], net = this.g.net; $('#results h2').textContent = w.me ? 'YOU WIN!' : `${w.name.toUpperCase()} WINS!`;
    $('#results [data-act=select] span').textContent = net ? 'TO THE ROOM' : 'CHANGE TOY'; $('#results [data-act=menu] span').textContent = net ? 'LEAVE' : 'MENU';
    $('#results [data-act=rematch]').hidden = !!net; $('#results [data-act=ready]').hidden = !net; $('#results .wait').hidden = true;
    if (net?.lobby) this.lobby(net.lobby);
    $('#results tbody').innerHTML = rows.map((r, i) => `<tr class="${r.me ? 'me' : ''}" style="--c:${byId[r.id].color};--d:${0.15 + i * 0.1}s"><td>${i + 1}</td><td><img alt="" src="${this.portraits[r.id]}"><b>${esc(r.name)}</b>${r.me ? '<small>YOU</small>' : ''}<em>${titles[i]}</em></td><td>${r.kos}</td><td>${r.falls}</td><td>${r.lives}</td><td>${r.damage}</td></tr>`).join('');
    const name = (i) => `<u style="--c:${players[i].color}">${esc(players[i].name)}</u>`, clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    $('#results .story').innerHTML = highlights(story, me).map((m, i) => `<li style="--c:${MOMENTS[m.kind].color};--d:${0.6 + i * 0.12}s"><time>${clock(m.t)}</time><b>${MOMENTS[m.kind].name}</b><span>${tell(m, name)}</span></li>`).join('');
  }
}
