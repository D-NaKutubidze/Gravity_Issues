/**
 * Browser tests. Needs Playwright + Chromium and a running dev server (npm run dev).
 *   node tests/e2e.mjs [url] [flow|career|careerFit|hud|cinema|drama|input|soak|audio|perf|online|onlineEnd ...]
 * The two online suites also need the game server (npm run server).
 * The tests step the match themselves, so results do not depend on GPU speed.
 */
import { createRequire } from 'node:module';
const require = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url);
const { chromium } = require('playwright');
const url = process.argv[2] ?? 'http://localhost:5173/', only = process.argv.slice(3);
let failed = 0;
const ok = (c, name, extra = '') => { if (!c) failed++; console.log(`${c ? 'PASS' : 'FAIL'}  ${name} ${c ? '' : extra}`); };

async function page(hash = '') {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } }); p.errs = []; p.setDefaultTimeout(12000);
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/ReadPixels/.test(m.text())) p.errs.push(m.text().slice(0, 300)); });
  p.on('pageerror', (e) => p.errs.push(String(e.stack).slice(0, 500)));
  await p.goto(url + hash); await p.waitForFunction((h) => window.__game?.state === (h ? 'online' : 'menu'), hash, { timeout: 60000 });
  await p.evaluate(() => {
    const g = __game;
    window.adv = (s) => { for (let i = 0; i < Math.round(s * 60) && g.match; i++) { g.match.update(1 / 60); if (g.match) { g.ui.updateHud(g.match, 1 / 60); g.stage.rig.update(1 / 60, g.match.sim.characters, g.focus); g.stage.fx.update(1 / 60, g.match.sim.gravity); } } };
    window.fight = (bots = true) => { g.startMatch(); if (!bots) { g.match.host.bots.fill(null); g.match.sim.gravity.scheduling = false; } g.match.sim.countdown = 0.01; adv(0.1); if (!bots) { g.match.sim.bumper.up = false; g.match.sim.bumper.apply(); } };
    window.me = () => g.match.sim.characters[0];
  });
  p.done = async (n) => { ok(p.errs.length === 0, `${n}: no console errors`, p.errs.join('\n')); await b.close(); };
  return p;
}
const vis = (p, s) => p.locator(s).isVisible();

const T = {
  async flow() {
    const p = await page();
    ok(await vis(p, '#menu .logo') && await vis(p, '[data-act=play]'), 'main menu shown');
    ok(/^\d+\.\d+\.\d+ ([0-9a-f]{7}\+?|local)$/.test(await p.textContent('#menu .dev small')), 'version and commit in the corner', await p.textContent('#menu .dev small'));
    { const r = await p.evaluate(() => { const b = __game.stage.arena.poster, seen = new Set(), u = b.u, light = () => u.uLight.value; b.update(3, true); const menu = light(); for (let i = 0; i < 90; i++) { b.update(0.5, true); seen.add(u.uA.value); if (u.uB.value !== (u.uA.value + 1) % 5 || u.uK.value < 0 || u.uK.value > 1) return null; } b.update(3, false); const fight = light(); b.update(3, true); return { ads: seen.size, menu, fight }; });
      ok(r?.ads === 5 && r.menu < r.fight * 0.8 && r.fight <= 0.81, 'billboard: five ads take turns, darker behind the menu', JSON.stringify(r)); }
    await p.click('#menu [data-act=how]'); ok(await vis(p, '.sheet.how'), 'how to play opens'); await p.click('[data-act=close]'); ok(!(await vis(p, '#modal')), 'and closes');
    await p.click('#menu [data-act=settings]'); await p.click('[data-seg=quality] [data-val=low]'); ok(await p.evaluate(() => __game.stage.quality === 'low' && !__game.stage.key.castShadow), 'graphics: low');
    await p.click('[data-seg=quality] [data-val=medium]'); ok(await p.evaluate(() => __game.stage.key.shadow.mapSize.x === 1536), 'graphics: medium'); await p.click('[data-seg=quality] [data-val=high]');
    await p.uncheck('[data-set=shake]'); ok(await p.evaluate(() => { __game.stage.rig.shake(1); return __game.stage.rig.trauma === 0; }), 'camera shake off');
    await p.locator('[data-set=sfx]').fill('30'); ok(await p.evaluate(() => Math.abs(__game.audio.sfx - 0.3) < 0.01), 'sfx volume'); await p.locator('[data-set=master]').fill('50'); await p.keyboard.press('Escape');
    await p.click('#menu [data-act=mute]'); ok(await p.evaluate(() => __game.audio.muted), 'sound toggle');
    await p.click('[data-act=play]'); ok(await p.waitForSelector('#select .cast', { state: 'visible' }).then(() => true, () => false), 'character select');
    for (const id of ['zip', 'bubble', 'bruiser', 'bonk', 'zip']) { await p.click(`[data-pick=${id}]`); ok(await p.evaluate((i) => __game.settings.character === i && __game.scene.sel === i, id), `pick ${id}`); }
    await p.click('[data-act=fight]'); ok(await p.evaluate(() => __game.state === 'match' && me().rosterId === 'zip' && new Set(__game.match.sim.characters.map((c) => c.rosterId)).size === 4), 'match starts with the chosen toy');
    await p.keyboard.press('Space'); ok(await p.evaluate(() => __game.match.sim.countdown <= 3), 'intro can be skipped');
    await p.evaluate(() => { __game.match.sim.countdown = 0.01; adv(1); });
    await p.keyboard.press('Escape'); const t = await p.evaluate(() => __game.match.sim.tick); await p.waitForTimeout(400);
    ok(await vis(p, '.sheet.pause') && (await p.evaluate(() => __game.match.sim.tick)) === t, 'pause freezes the match'); await p.click('[data-act=resume]'); await p.waitForTimeout(500); ok((await p.evaluate(() => __game.match.sim.tick)) > t, 'resume');
    await p.evaluate(() => dispatchEvent(new Event('blur'))); ok(await p.evaluate(() => __game.paused), 'auto-pause on focus loss'); await p.click('[data-act=resume]');
    for (const [w, h] of [[1100, 500], [400, 700], [640, 360]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(250); ok(await p.evaluate(() => Math.abs(__game.stage.camera.aspect - innerWidth / innerHeight) < 0.01 && Math.abs(__game.canvas.clientWidth - innerWidth) < 2), `resize ${w}x${h}`); }
    const drop = await p.evaluate(() => { const g = __game, c = me(), v = g.match.views[0], cam = g.stage.camera, G = g.match.sim.gravity; g.paused = true; g.match.host.bots.fill(null); G.scheduling = false; G.phase = 'idle'; G.kind = null; g.match.sim.characters.slice(1).forEach((o, i) => o.spawn(i * 2 - 2, 0.82, 0, 0)); g.stage.rig.setShot(null); g.stage.rig.shakeOn = true; c.spawn(12, -1, 0.5, 0); let low = 0, down = 0; for (let i = 0; i < 260 && !(i > 60 && c.active); i++) { adv(1 / 60); if (v.root.visible) low = Math.min(low, v.root.position.y); down = Math.max(down, -cam.getWorldDirection(cam.position.clone()).y); } const seen = low < -60 && down > 0.9; c.lives = 3; g.stage.rig.shakeOn = false; adv(0.2); return seen && c.active && v.root.visible && v.root.position.y > 0 && g.stage.rig.fall === null || [low, down, c.active, v.root.position.y].join(' '); }); ok(drop === true, 'a knocked-out toy falls to the street, the camera looks after it, both come back', drop); await p.evaluate(() => { __game.paused = false; });
    ok(await p.evaluate(() => { const g = __game, c = me(), v = g.match.views[0]; g.match.host.bots.fill(null); g.match.sim.gravity.scheduling = false; c.spawn(9.55, 0.3, 0, -1.57); adv(0.7); const hud = !document.querySelector('.hang').hidden, l = v.rag.limbs; return c.state === 'hanging' && hud && l[0].pinned && l[1].pinned && l[0].end.y > 0 && l[2].limp > 0.3 && Math.abs(l[0].end.z - l[1].end.z) > 0.3; }), 'hanging: hands on the edge, legs dangle, prompt shown');
    await p.evaluate(() => { const g = __game; g.paused = false; }); await p.keyboard.press('Space'); await p.waitForFunction(() => me().state !== 'hanging' && me().pos.y > 0.5 && document.querySelector('.hang').hidden, null, { timeout: 15000 }); ok(true, 'SPACE climbs back up');
    ok(await p.evaluate(() => { const g = __game, s = g.match.sim, c = me(), v = g.match.views[0]; c.spawn(0, 0.82, 0, 0); adv(0.5); const calm = v.rag.limbs.every((l) => l.limp < 0.05); s.combat.applyHit(s.characters[1], c, { kind: 'heavy', dx: 1, dz: 0, speed: 6.4, lift: 3, damage: 20, stagger: 0.6, at: { x: -0.4, y: 1, z: 0 } }); let limp = 0, dent = 0; for (let i = 0; i < 24; i++) { adv(1 / 60); limp = Math.max(limp, ...v.rag.limbs.map((l) => l.limp)); dent = Math.max(dent, ...v.m.jelly.uniforms.uDent.value.map((d) => Math.abs(d.w))); } const finite = v.rag.limbs.every((l) => [l.end.x, l.end.y, l.mid.z].every(Number.isFinite)); return calm && limp > 0.7 && dent > 0.05 && finite; }), 'a heavy hit dents the body and switches the limbs to physics');
    await p.evaluate(() => { const c = me(); c.lives = 1; c.spawn(14, 0, 0, 0); adv(2.2); }); await p.waitForFunction(() => !document.querySelector('.spec').hidden, null, { timeout: 9000 }); ok(true, 'spectate / restart offered after elimination');
    await p.evaluate(() => { const s = __game.match.sim; for (const c of s.characters) if (c.alive && c.id !== 2) { c.lives = 1; c.spawn(14, 0, 0, 0); } adv(2); }); ok(await p.evaluate(() => __game.match.sim.winner.id === 2), 'last toy standing wins');
    await p.waitForFunction(() => __game.state === 'results', null, { timeout: 40000 }); ok((await p.locator('#results tbody tr').count()) === 4, 'results table'); await p.click('#results [data-act=rematch]'); ok(await p.evaluate(() => __game.state === 'match'), 'rematch');
    await p.evaluate(() => __game.toMenu()); await p.locator('#menu .logo').waitFor({ state: 'visible' }); ok(true, 'back to menu');
    await p.reload(); await p.waitForFunction(() => window.__game?.state === 'menu', null, { timeout: 60000 }); ok(await p.evaluate(() => { const s = __game.settings; return s.character === 'zip' && s.muted && !s.shake && s.master === 0.5; }), 'settings survive a reload');
    await p.done('flow');
  },

  /** Career mode: up the stairs, down the front, and home again. */
  async career() {
    const p = await page();
    await p.evaluate(() => { const g = __game; g.settings.set('matches', 3); g.stage.setQuality('low'); g.stage.adapt = () => false; const f = g._frame.bind(g); let t = 0;
      window.hold = () => { g._frame = () => {}; t = performance.now(); g.last = t; }; window.free = () => { g.last = performance.now(); g._frame = f; }; // every frame is played, every third one is drawn, and the drawing is waited for: a screen cannot fade in while a software GPU has seconds of work queued
      const R = g.stage.renderer, draw = R.render.bind(R), G = R.getContext(), px = new Uint8Array(4); let k = 0; window.go = (n) => { R.render = (...a) => { if (k % 3 === 0) draw(...a); }; for (let i = 0; i < n; i++) { k++; f(t += 1000 / 30); } R.render = draw; if (n > 1 || k % 30 === 0) G.readPixels(0, 0, 1, 1, G.RGBA, G.UNSIGNED_BYTE, px); };
      window.gone = (c, by = null) => { const s = g.match.sim, A = s.arena; c.lives = 1; c.spawn(A.halfX + 2.4, -8.2, 2, 0); /* past every way back */ c.protectT = 0; c.ledgeCd = 9; if (by !== null) { c.lastHitBy = by; c.lastHitT = 0; } }; });
    await p.click('#menu [data-act=career]'); await p.locator('#career.on').waitFor();
    ok(await p.evaluate(() => __game.building.id === 'garage' && __game.stage.building.id === 'garage' && document.querySelectorAll('#career [data-build]:disabled').length === 3 && document.querySelector('#career .gear').hidden), 'career opens on the first building, the others are shut, no gloves to choose from yet');
    await p.evaluate(() => __game.pickBuilding('cinema')); ok(await p.evaluate(() => __game.building.id === 'garage'), 'a shut building stays shut');
    await p.keyboard.press('ArrowRight'); await p.click('#career [data-pick=zip]'); ok(await p.evaluate(() => __game.settings.character === 'zip' && __game.scene.id === 'zip' && !document.querySelector('#career .foes img[alt=ZIP]')), 'pick a toy; it is not waiting up there as well');
    await p.click('#career [data-act=fight]'); await p.locator('#hud.on').waitFor(); await p.evaluate(() => hold());
    ok(await p.evaluate(() => { const m = __game.match; return m.actors.length === 2 && m.sim.arena === m.building.arena && document.querySelectorAll('.card').length === 2 && document.querySelectorAll('.card.me .lives i').length === 2 && /CAR PARK, 18 M/.test(document.querySelector('.intro').textContent); }), 'two toys, two lives, the name of the building');
    await p.evaluate(() => { __game.match.sim.countdown = 0.05; go(30); }); ok(await p.evaluate(() => __game.match.sim.bumper.up && __game.stage.arena.bumper.group.visible), 'the bumpers are up');
    await p.evaluate(() => free()); await p.keyboard.press('Escape'); ok(await p.locator('.sheet.pause .goals li').count() === 3 && await p.locator('.sheet.pause [data-seg=difficulty]').count() === 0, 'pause shows the stars, and no bot difficulty that would do nothing'); await p.click('[data-act=resume]'); await p.evaluate(() => hold());
    // --- down
    const fall = await p.evaluate(() => { const g = __game; g.match.sim.bumper.pop(); gone(g.match.human); const o = { seen: 0, off: 0, metres: [], shout: '' }; for (let i = 0; i < 400 && g.state === 'match'; i++) { go(1); if (!g.cinema.falling) continue; const P = g.match?.plunges[0]?.pos, b = document.querySelector('.fall b').textContent; if (b && b !== o.metres.at(-1)) o.metres.push(b); o.shout += document.querySelector('.shout.on')?.textContent ?? '';
      if (P && g.cinema.dropT > 0.1) { o.seen++; const v = g.stage.camera.position.clone().set(P.x, P.y, P.z).project(g.stage.camera); if (Math.abs(v.x) > 0.8 || Math.abs(v.y) > 0.9 || v.z > 1) o.off++; } } o.state = g.state; return o; });
    ok(fall.state === 'verdict' && fall.seen > 20 && fall.off === 0, 'out of lives: the camera goes along to the street', JSON.stringify(fall)); { const n = fall.metres.map((x) => parseInt(x)); ok(n.at(-1) === 0 && n.every((x, i) => !i || x < n[i - 1]), 'metres count down to 0', n.join(' ')); } ok(!/OUT/.test(fall.shout), 'and nothing is written across them');
    ok(await p.evaluate(() => /STREET/.test(document.querySelector('#verdict h2').textContent) && __game.settings.career === '' && document.querySelector('#verdict [data-act=next]').hidden), 'lost: no star, no next roof');
    await p.evaluate(() => free()); await p.click('#verdict [data-act=rematch]'); ok(await p.evaluate(() => __game.state === 'match' && __game.match.building.id === 'garage'), 'try again');
    // --- up
    const win = (id, how) => p.evaluate(({ id, how }) => { const g = __game; hold(); const s = g.match.sim; s.countdown = 0.05; go(10); s.bumper.pop(); go(2); if (how === 'all') g.match.goals.n.fill(9); if (how === 'fell') g.match.human.stats.falls = 1; for (const c of s.characters.slice(1)) { gone(c, 0); go(12); } let n = 0; while (g.state === 'match' && n++ < 500) go(1); go(2); return [g.state, id === g.building.id, g.settings.career]; }, { id, how });
    ok((await win('garage', 'fell')).join() === 'verdict,true,garage:1', 'won, but fell on the way: one star'); await p.evaluate(() => free());
    await p.click('#verdict [data-act=next]'); ok(await p.evaluate(() => __game.state === 'career' && __game.building.id === 'hotel' && document.querySelectorAll('#career [data-build]:disabled').length === 2), 'next roof: the hotel is open');
    await p.keyboard.press('ArrowDown'); ok(await p.evaluate(() => __game.building.id === 'garage' && __game.stage.building.id === 'garage'), 'arrow keys walk between the open ones'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('Enter');
    ok(await p.evaluate(() => __game.state === 'match' && __game.match.building.id === 'hotel' && __game.match.actors.length === 3), 'enter starts');
    ok((await win('hotel', 'all')).join() === 'verdict,true,garage:1,hotel:7', 'three stars at once'); ok(await p.locator('#verdict .prize').waitFor({ state: 'visible' }).then(() => true, () => false) && await p.evaluate(() => __game.settings.gloves === 'velvet'), 'and a pair of gloves, already on', await p.evaluate(() => `${__game.settings.gloves} ${document.querySelector('#verdict .prize').outerHTML} ${getComputedStyle(document.querySelector('#verdict .prize')).visibility}`)); await p.evaluate(() => free());
    await p.click('#verdict [data-act=next]'); ok(await p.evaluate(() => __game.building.id === 'cinema' && document.querySelectorAll('#career [data-gloves]').length === 2), 'cinema open, one pair next to the own ones');
    const pairs = () => p.evaluate(() => { const o = {}; for (const [id, v] of __game.views) o[id] = v.m.arms.map((a) => a.glove.geometry.uuid + a.glove.children[0].geometry.uuid).join(); return o; }), on = await pairs(); await p.click('#career [data-gloves=""]'); const own = await pairs();
    ok(on.zip !== own.zip && ['bonk', 'bruiser', 'bubble'].every((k) => on[k] === own[k]), 'only the own toy wears them, and they come off');
    await p.evaluate(() => __game.wear('gold')); ok(await p.evaluate(() => __game.settings.gloves === ''), 'a pair that was not earned stays in the shop'); await p.click('#career [data-gloves=velvet]'); ok((await pairs()).zip === on.zip, 'and back on');
    await p.click('#career [data-act=fight]'); { const r = (await win('cinema', '')).join(); ok(r === 'verdict,true,garage:1,hotel:7,cinema:3', 'cinema won', r); } await p.evaluate(() => free());
    // --- the boss
    await p.click('#verdict [data-act=next]'); ok(await p.evaluate(() => __game.building.id === 'office' && /BOSS: BRUISER/i.test(document.querySelector('#career .foes').textContent) && document.querySelectorAll('#career .foes .boss').length === 1), 'the office: with Zip playing, Bruiser is the boss');
    await p.click('#career [data-act=fight]'); await p.locator('#hud.on').waitFor(); await p.evaluate(() => hold()); const pips = () => p.evaluate(() => [...document.querySelectorAll('.card')].map((c) => c.querySelectorAll('.lives i:not(.gone)').length).join());
    ok(await pips() === '3,4,3' && await p.evaluate(() => document.querySelectorAll('.card .boss').length === 1), 'four lives and a label for the boss', await pips());
    const calm = () => p.evaluate(() => { const s = __game.match.sim; s.countdown = 0.05; go(10); __game.match.host.bots.fill(null); s.bumper.pop(); s.gravity.nextAt = 99; go(2); });
    { await calm(); const t = await p.evaluate(() => { const g = __game, s = g.match.sim, c = s.characters[1]; gone(c, 0); c.lives = 4; const said = new Set(); for (let i = 0; i < 40; i++) { go(1); said.add(document.querySelector('.shout.on')?.textContent); } const ring = g.stage.fx.throne; go(40); return { said: [...said].join('|'), phase: s.gravity.phase, ring: ring.visible, tie: g.match.views.map((v) => v.m.torso.children.length).join() }; }); ok(/BRUISER TILTS THE OFFICE!/.test(t.said) && t.phase === 'warn' && t.ring, 'the boss falls: it says so, the office is about to tilt, and the pink ring is back with the boss', JSON.stringify(t)); ok(await pips() === '3,3,3', 'one of the four lives is gone', await pips()); }
    { const t = await p.evaluate(() => { const g = __game, s = g.match.sim; gone(s.characters[0], 1); s.characters[0].lives = 3; go(20); gone(s.characters[0], 1); s.characters[0].lives = 2; go(20); s.timeLeft = 0.02; let n = 0; while (g.state === 'match' && n++ < 500) go(1); return `${g.state} ${document.querySelector('#verdict h2').textContent} ${g.settings.career}`; }); ok(t === 'verdict OUT OFTIME! garage:1,hotel:7,cinema:3', 'behind when the clock stops: out of time, not on the street', t); }
    await p.evaluate(() => free()); await p.click('#verdict [data-act=rematch]'); await p.locator('#hud.on').waitFor(); await p.evaluate(() => hold()); await calm();
    { const t = await p.evaluate(() => { const g = __game, s = g.match.sim, other = s.characters[2]; g.match.goals.n.fill(9); gone(s.characters[1], 0); let n = 0; while (g.state === 'match' && n++ < 500) go(1); return `${g.state} ${other.alive} ${g.settings.career} ${g.settings.gloves}`; }); ok(t === 'verdict true garage:1,hotel:7,cinema:3,office:7 suit', 'the boss is out for good: won, with somebody else still up there, and the boss gloves are on', t); }
    await p.evaluate(() => free());
    // --- to the very top
    await p.click('#verdict [data-act=next]'); ok(await p.evaluate(() => __game.building.id === 'site' && [...document.querySelectorAll('#career [data-build]')].map((x) => x.dataset.build).join() === 'lab,site,office,cinema'), 'the list follows: one roof above the chosen one, two below');
    await p.click('#career [data-page="-1"]'); await p.click('#career [data-page="-1"]'); ok(await p.evaluate(() => __game.building.id === 'site' && document.querySelectorAll('#career [data-build=garage]').length === 1 && document.querySelector('#career [data-page="-1"]').disabled), 'turning the page changes what is shown, not what is chosen'); await p.click('#career [data-page="1"]'); await p.click('#career [data-page="1"]');
    await p.click('#career [data-act=fight]'); { const r = (await win('site', '')).slice(0, 2).join(); ok(r === 'verdict,true', 'sky site won', r); } await p.evaluate(() => free());
    await p.click('#verdict [data-act=next]'); await p.click('#career [data-act=fight]'); { const r = (await win('lab', '')).slice(0, 2).join(); ok(r === 'verdict,true', 'mad lab won', r); } await p.evaluate(() => free());
    await p.click('#verdict [data-act=next]'); ok(await p.evaluate(() => __game.building.id === 'hq' && /BOSS: BRUISER/i.test(document.querySelector('#career .foes').textContent)), 'the top: the big boss'); await p.click('#career [data-act=fight]'); await p.locator('#hud.on').waitFor(); await p.evaluate(() => hold()); ok(await pips() === '3,5,3,3', 'five lives', await pips()); await calm();
    { const t = await p.evaluate(() => { const g = __game, s = g.match.sim, c = s.characters[1]; gone(c, 0); c.lives = 5; const said = new Set(); for (let i = 0; i < 130; i++) { go(1); for (const q of s.characters) if (q.id !== 1) q.lives = 3; said.add(document.querySelector('.shout.on')?.textContent); } return { said: [...said].join('|'), n: s.roof.n, view: g.stage.arena.crumble.n }; }); ok(/BRUISER BREAKS THE ROOF!/.test(t.said) && !/APART/.test(t.said) && t.n === 1 && t.view === 1, 'the big boss falls: it says so, and a side of the roof follows', JSON.stringify(t)); }
    { const t = await p.evaluate(() => { const g = __game, s = g.match.sim; gone(s.characters[1], 0); let n = 0; while (g.state === 'match' && n++ < 500) go(1); return g.state; }); ok(t === 'verdict' && await p.evaluate(() => document.querySelector('#verdict [data-act=next]').hidden && /SQUADPLAYZ HQ/.test(document.querySelector('#verdict h2').textContent)), 'the top is yours, and there is nothing above it', t); } await p.evaluate(() => free());
    // --- and home
    await p.click('#verdict [data-act=menu]'); await p.locator('#menu.on').waitFor();
    const home = () => p.evaluate(async () => { const { ROOF } = await import('/src/render/liveRoof.js'), { ARENA } = await import('/src/sim/arenaLayout.js'), g = __game; return g.building === null && g.stage.building === null && ROOF.arena === ARENA && ROOF.ground === -72 && g.stage.city.block.position.y === 0 && g.stage.city.own.visible && g.stage.city.sides.visible; });
    ok(await home(), 'the menu is back on the roof everybody knows'); await p.click('#menu [data-act=play]'); await p.click('#select [data-act=fight]'); ok(await p.evaluate(() => __game.match.actors.length === 4 && !__game.match.building && __game.match.sim.cfg.match.lives === 3) && await home(), 'PLAY is what it was: four toys, three lives, the same roof');
    await p.evaluate(() => { __game.toMenu(); __game.toCareer(); __game.toOnline(); }); ok(await home() && (await pairs()).zip === own.zip, 'from career to WITH FRIENDS: home as well, in the own gloves');
    await p.reload(); await p.waitForFunction(() => window.__game?.state === 'menu', null, { timeout: 60000 }); await p.click('#menu [data-act=career]'); ok(await p.evaluate(() => /^garage:1,hotel:7,cinema:3,office:7,site:\d,lab:\d,hq:\d$/.test(__game.settings.career) && __game.building.id === 'hq' && document.querySelectorAll('#career .stars u.yes').length >= 6), 'everything is still there after a reload');
    await p.done('career');
  },

  /** Every window: nothing cut off, nothing on top of each other, nothing too small to read. */
  async careerFit() {
    const p = await page(); await p.evaluate(() => { __game.settings.set('career', 'garage:7,hotel:7,cinema:3,office:7,site:7,lab:7'); __game.toCareer(); });
    {
      await p.evaluate(() => { const g = __game; g.stage.setQuality('low'); g._frame = () => {}; window.trouble = (root, blocks) => { const R = document.querySelector(root), out = []; const t = document.createTreeWalker(R, NodeFilter.SHOW_TEXT); while (t.nextNode()) { const e = t.currentNode.parentElement; if (!t.currentNode.textContent.trim() || !e.getClientRects().length) continue; const f = parseFloat(getComputedStyle(e).fontSize); if (f < 10.9) out.push(`${f.toFixed(1)} px: ${t.currentNode.textContent.trim().slice(0, 20)}`); }
        const B = blocks.map((s) => document.querySelector(s)).filter((e) => e?.getClientRects().length).map((e) => [e.className || e.tagName, e.getBoundingClientRect()]); for (const [n, r] of B) if (r.left < -2 || r.top < -2 || r.right > innerWidth + 2 || r.bottom > innerHeight + 2) out.push(`${n} ends at ${Math.round(r.right)}, ${Math.round(r.bottom)}`);
        for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const a = B[i][1], b = B[j][1], w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (w > 6 && h > 6) out.push(`${B[i][0]} over ${B[j][0]}`); } for (const li of R.querySelectorAll('.climb li:has(> button)')) { const g = document.createRange(); g.selectNodeContents(li.querySelector('b')); const n = g.getBoundingClientRect(), m = li.querySelector('small').getBoundingClientRect(); if (n.right > m.left + 2 && n.bottom > m.top && n.top < m.bottom) out.push(`${li.querySelector('b').textContent} runs into its height`); } return out.slice(0, 3).join('; '); }; });
      const SIZES = [[640, 360], [800, 450], [850, 478], [907, 510], [1031, 580], [1280, 720], [1920, 1080], [820, 600], [700, 640], [480, 800], [390, 760]];
      const tour = async (name, root, blocks) => { const bad = []; for (const [x, y] of SIZES) { await p.setViewportSize({ width: x, height: y }); await p.waitForTimeout(60); const t = await p.evaluate(([r, b]) => trouble(r, b), [root, blocks]); if (t) bad.push(`${x}x${y}: ${t}`); } ok(!bad.length, `${name}: fits ${SIZES.length} window sizes`, bad.join('\n      ')); };
      for (const id of ['garage', 'office', 'site', 'hq']) { await p.evaluate((i) => __game.pickBuilding(i), id); await tour(`career, ${id}`, '#career', ['#career .climb', '#career .plan']); }
      await p.evaluate(async () => { const { Progress } = await import('/src/career/progress.js'), { buildingOf } = await import('/src/career/buildings.js'), u = __game.ui, P = new Progress('garage:7,hotel:7'); u.show('verdict'); u.verdict(buildingOf('hotel'), { won: true, fresh: 7, progress: P }); }); await tour('verdict', '#verdict', ['#verdict .right']);
    }
    { await p.evaluate(() => { __game.pickBuilding('hq'); __game.startMatch(); }); const bad = []; for (const [x, y] of [[640, 360], [850, 478], [1031, 580], [1280, 720], [1920, 1080]]) { await p.setViewportSize({ width: x, height: y }); await p.waitForTimeout(60); const t = await p.evaluate(() => [...document.querySelectorAll('.card b')].filter((b) => b.scrollWidth > b.clientWidth + 1 || b.querySelector('span').scrollWidth > b.clientWidth + 1).map((b) => b.textContent).join()); if (t) bad.push(`${x}x${y}: ${t}`); } ok(!bad.length, 'five lives next to a name: nothing cut short', bad.join('; ')); }
    await p.done('careerFit');
  },

  /** The screen stays quiet: controls once, hints when needed, full bars out of the way. */
  async hud() {
    { // every window size: nothing cut, covered or shortened, and no text a player needs below 11 px
      const w = await page(); await w.evaluate(() => { __game.stage.setQuality('low');
        window.smallest = (root) => { let min = 99, who = ''; const t = document.createTreeWalker(document.querySelector(root), NodeFilter.SHOW_TEXT); while (t.nextNode()) { const e = t.currentNode.parentElement; if (!t.currentNode.data.trim() || !e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') continue; const f = parseFloat(getComputedStyle(e).fontSize); if (f < min) { min = f; who = t.currentNode.data.trim(); } } return [+min.toFixed(2), who]; };
      });
      const SIZES = [[640, 360], [800, 450], [821, 462], [836, 470], [850, 478], [851, 479], [907, 510], [1031, 580], [1080, 608], [1180, 664], [1181, 664], [1280, 720], [1920, 1080], [820, 600], [700, 640], [560, 420], [480, 800]];
      const tour = async (name, root, look) => { const bad = []; for (const [x, y] of SIZES) { await w.setViewportSize({ width: x, height: y }); await w.waitForTimeout(40); const [min, who] = await w.evaluate((r) => smallest(r), root), more = look ? await w.evaluate(look) : ''; if (min < 10.99 || more) bad.push(`${x}x${y} ${min} px "${who}" ${more}`); } ok(!bad.length, `${name}: ${SIZES.length} window sizes, all text at least 11 px${look ? ', nothing cut off' : ''}`, bad.join(' | ')); };
      await tour('menu', '#menu', () => { const r = document.querySelector('#menu .left').getBoundingClientRect(); return r.right > innerWidth || r.bottom > innerHeight + 2 ? `ends at ${Math.round(r.right)}, ${Math.round(r.bottom)}` : ''; });
      { const bad = []; for (const [x, y] of [[640, 360], [800, 450], [907, 510], [1280, 720], [1920, 1080]]) { await w.setViewportSize({ width: x, height: y }); await w.waitForTimeout(120); const r = await w.evaluate(() => { const g = __game, S = g.scene, cam = g.stage.camera, V = cam.position.clone(); for (let i = 0; i < 90; i++) g.stage.rig.update(1 / 30, null, -1); cam.updateMatrixWorld(); const at = (px, py, pz) => { V.set(px, py, pz).project(cam); return [(V.x + 1) / 2 * innerWidth, (1 - V.y) / 2 * innerHeight]; };
          const face = [at(S.bru.pos.x + 0.25, S.bru.pos.y + 0.38, S.bru.pos.z + 0.3), at(S.bonk.pos.x - 0.1, S.bonk.pos.y + 0.35, S.bonk.pos.z + 0.25)], B = [...document.querySelectorAll('#menu .btn')].map((e) => e.getBoundingClientRect()); return face.map(([a, b]) => a > 0 && a < innerWidth && b > 0 && b < innerHeight && !B.some((q) => a > q.left && a < q.right && b > q.top && b < q.bottom)); }); if (!r.every(Boolean)) bad.push(`${x}x${y} ${r}`); } ok(!bad.length, 'menu: both faces are in the picture and not behind a button', bad.join(' | ')); }
      await w.click('#menu [data-act=how]'); await tour('how to play', '#modal', () => { const m = document.querySelector('#modal'); m.scrollTop = 0; return m.querySelector('.sheet').getBoundingClientRect().top < 0 ? 'top out of reach' : ''; });
      await w.keyboard.press('Escape'); await w.click('#menu [data-act=settings]'); await tour('settings', '#modal'); await w.keyboard.press('Escape');
      await w.evaluate(() => __game.toSelect()); await tour('character select', '#select', () => { const r = document.querySelector('#select [data-act=fight]').getBoundingClientRect(); return r.right > innerWidth || r.bottom > innerHeight ? 'button cut' : ''; });
      await w.evaluate(() => { fight(false); __game.paused = true; const N = ['Maximilian12', 'SquadPlayz01', 'BRUISER', 'ZIP'], g = __game; g.match.players.forEach((p, i) => { p.name = N[i]; }); g.ui.startHud(g.match); adv(0.1); g.ui.gravityWarn('low', { name: 'LOW GRAVITY', hint: 'Float like a butterfly. Land eventually.', color: '#00D9FF' }); for (const k of ['.hang', '.spec', '.ping']) document.querySelector(k).hidden = false; document.querySelector('.ping').textContent = '120 ms'; document.querySelector('.keys').classList.remove('off'); document.querySelector('.you').classList.remove('off'); });
      await tour('match, names of 12 letters', '#hud', () => {
        const q = [...document.querySelectorAll('#hud .card, #hud .clock')].map((e) => e.getBoundingClientRect()), cut = Math.max(...q.map((b) => Math.max(-b.left, b.right - innerWidth, -b.top))); let over = 0; q.forEach((a, i) => q.slice(i + 1).forEach((b) => { if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 6 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) over++; }));
        const names = [...document.querySelectorAll('#hud .card b span')].filter((e) => e.scrollWidth > e.clientWidth + 1).length, lives = [...document.querySelectorAll('.lives i')].filter((e) => { const b = e.getBoundingClientRect(); return b.width >= 5 && b.left >= 0 && b.right <= innerWidth && b.top >= 0; }).length, share = Math.max(...q.map((b) => b.bottom)) / innerHeight;
        return cut > 0 || over || names || lives !== 12 || share > 0.3 ? JSON.stringify({ cut: Math.round(cut), over, names, lives, share }) : '';
      });
      await w.evaluate(() => { __game.paused = false; __game._toResults(); }); await tour('results', '#results', () => { const r = document.querySelector('#results .right').getBoundingClientRect(); return r.right > innerWidth + 1 || r.bottom > innerHeight + 1 ? `ends at ${Math.round(r.right)}, ${Math.round(r.bottom)}` : ''; });
      await w.evaluate(() => { const g = __game, P = (name, char, ready) => ({ name, char, on: true, ready }), pl = ['Maximilian12', 'Nino', 'BUBBLE', 'ZIP'].map((name, i) => ({ name, color: ['#FFF000', '#8A12F5', '#FF358D', '#00D9FF'][i] })); g.net = { lobby: { you: 0, host: 0, phase: 'lobby', code: 'ABCDE', difficulty: 'hard', startIn: 2900, players: [P('Maximilian12', 'bonk', true), P('Nino', 'zip', true), P('Beka', 'bubble', true), null] }, leave() {}, say() {} };
        g.ui.results(['bonk', 'bruiser', 'bubble', 'zip'].map((id, i) => ({ id, name: pl[i].name, me: i === 0, lives: i ? 0 : 1, kos: 3 - i, falls: 2 + i, damage: 120 - i * 20, throws: 0, trips: 0, hangs: 0, saves: 0 })), { story: ['REVENGE', 'KARMA', 'DENIED', 'BETRAYAL'].map((kind, i) => ({ kind, id: i, other: (i + 1) % 4, t: 20 + i * 9, chain: 1, how: 'kick' })), players: pl, me: 0 }); });
      await w.waitForTimeout(900); await tour('online results with four stories', '#results', () => { const q = [...document.querySelectorAll('#results .row .btn, #results h2, #results table')].filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect()), r = Math.max(...q.map((b) => b.right)) - innerWidth, b = Math.max(...q.map((x) => x.bottom)) - innerHeight, t = -Math.min(...q.map((x) => x.top)); return r > 1 || b > 1 || t > 1 ? `beyond the window: right ${Math.round(r)}, bottom ${Math.round(b)}, top ${Math.round(t)}` : ''; });
      await w.evaluate(() => { __game.net = null; });
      await w.done('window sizes');
    }
    { // too far out for the arm alone: first the way back, then the key
      const f = await page(); await f.setViewportSize({ width: 907, height: 510 }); await f.evaluate(() => __game.settings.set('matches', 5));
      const r = await f.evaluate(() => { fight(false); __game.paused = true; const g = __game, c = me(), out = [], hint = () => (document.querySelector('.hint').classList.contains('on') ? document.querySelector('.hint').textContent : ''), arrow = () => !document.querySelector('.way').hasAttribute('hidden') && getComputedStyle(document.querySelector('.way')).display !== 'none'; const STILL = { mx: 0, mz: 0, aim: null, buttons: 0 }; let input = STILL; g.input.sample = () => input;
        const go = (d, act) => { c.spawn(9 + d, 1, 2.2, 0); g.ui.tutor.begin(); const seen = []; for (let i = 0; i < 70 && c.active && !c.hanging; i++) { adv(1 / 60); const h = hint(), a = arrow(); if (h && seen.at(-1)?.[0] !== h) seen.push([h, a, g.ui._way(g.match).keys.join('')]); input = act(i, h); } input = STILL; return { seen }; };
        return { near: go(1.6, () => STILL), mid: go(2.4, (i) => ({ ...STILL, mx: i > 13 ? -1 : 0 })) }; });
      ok(/^E.*grab/.test(r.near.seen[0]?.[0]) && !r.near.seen[0][1], 'close to the edge: E, no arrow', JSON.stringify(r.near)); ok(/STEER BACK/.test(r.mid.seen[0]?.[0]) && r.mid.seen[0][1] && /^[WASD]{1,2}$/.test(r.mid.seen[0][2]) && r.mid.seen[0][0].startsWith(r.mid.seen[0][2]) && /^E/.test(r.mid.seen[1]?.[0]) && !r.mid.seen[1][1], 'farther out: arrow, key and STEER BACK, then E', JSON.stringify(r.mid)); await f.done('edge hints');
    }
    const p = await page(), on = (s) => p.evaluate((q) => { const e = document.querySelector(q); return !e.hidden && !e.classList.contains('off') && (!e.classList.contains('hint') || e.classList.contains('on')); }, s);
    const start = () => p.evaluate(() => { const g = __game; g.startMatch(); g.match.host.bots.fill(null); g.match.sim.gravity.scheduling = false; g.match.sim.countdown = 0.01; adv(0.1); });
    await start(); ok(await on('.keys'), 'first match: the controls are listed'); ok(!(await on('.you')), 'full stamina and dash bars are hidden');
    await p.evaluate(() => { __game.match.sim.gravity.announce('low'); adv(0.2); }); ok(!(await on('.keys')) && await on('.grav'), 'they make room for the gravity warning');
    await p.evaluate(() => { const c = me(); c.stamina = 60; c.staminaT = 0; adv(0.1); }); ok(await on('.you'), 'bars appear once something is spent'); await p.evaluate(() => adv(6)); ok(!(await on('.you')), 'and leave when full again');
    await p.evaluate(() => { for (const c of __game.match.sim.characters) if (c.id) { c.lives = 1; c.spawn(15, -3, 0, 0); } adv(2); }); ok(await p.evaluate(() => __game.match.sim.phase === 'over' && __game.settings.matches === 1), 'the match counts');
    await start(); await p.evaluate(() => adv(0.5)); ok(!(await on('.keys')), 'second match: no list of controls');
    await p.evaluate(() => { const s = __game.match.sim.characters; s[0].spawn(0, 0.82, 0, 0); s[1].spawn(1.6, 0.82, 0, -1.57); adv(2); }); ok(await on('.hint') && (await p.textContent('.hint')).includes('punch'), 'a hint when it helps', await p.textContent('.hint'));
    await p.evaluate(() => { __game.paused = false; }); for (let i = 0; i < 3; i++) { await p.keyboard.press('j'); await p.waitForTimeout(700); } await p.waitForFunction(() => __game.ui.tutor.knows('punch') && !document.querySelector('.hint').classList.contains('on'), null, { timeout: 12000 }); ok((await p.evaluate(() => JSON.parse(localStorage.getItem('gravity-issues-v1')).learned)).includes('punch:3'), 'three punches later it is gone and remembered');
    { // one thing at a time
      await p.setViewportSize({ width: 1280, height: 720 }); const r = await p.evaluate(() => { const g = __game, u = g.ui; g.paused = true; u.shouts.clear(); u.moments.clear(); u._speak(0); const s = g.match.sim; s.bumper.inflate(); __game.director.handle({ type: 'bumperLeak' }); adv(0.05); const b = document.querySelector('.shout.on'), q = document.createRange(); q.selectNodeContents(b); const wide = q.getBoundingClientRect().width / innerWidth, text = b.textContent; adv(1.2); s.gravity.announce('low'); adv(0.1); s.emit('moment', { kind: 'KARMA', id: 0, other: 1, how: 'kick', chain: 1 }); adv(0.1); const during = !!document.querySelector('.moment.on'), quiet = document.querySelector('.feed').classList.contains('quiet'); adv(3.1); const after = !!document.querySelector('.moment.on'); s.gravity.phase = 'idle'; s.gravity.kind = null; adv(2.2); g.paused = false; return { text, wide, during, quiet, after }; });
      ok(/BUMPERS/.test(r.text) && r.wide < 0.42, 'news is small', JSON.stringify(r)); ok(!r.during && r.quiet && r.after, 'a warning has the floor, the story waits for its end', JSON.stringify(r)); await p.setViewportSize({ width: 640, height: 360 });
    }
    await p.keyboard.press('Escape'); await p.click('.sheet.pause [data-act=how]'); ok(await vis(p, '.sheet.how'), 'controls can be looked up from the pause menu'); await p.click('[data-act=close]'); ok(await vis(p, '.sheet.pause') && await p.evaluate(() => __game.paused), 'and lead back to it, still paused');
    await p.uncheck('[data-set=hints]'); await p.click('[data-act=resume]'); await p.evaluate(() => { const g = __game; g.paused = true; g.ui.tutor.count.move = 0; adv(5); }); ok(!(await on('.hint')), 'hints can be switched off');
    await p.done('hud');
  },

  /** Through the real frame loop, with a clock of our own. */
  async cinema() {
    const p = await page();
    await p.evaluate(() => {
      const g = __game, loop = g._frame.bind(g), draw = g.stage.render.bind(g.stage); let T = 1e6; g._frame = () => {}; g.stage.render = (d, v) => g.stage.fx.update(d, v);
      window.run = (n, until = () => false) => { let i = 0; g.last = T; while (i < n && !until()) { i++; T += 1000 / 60; loop(T); } return i / 60; };
      window.draw = () => draw(0, null);
      window.last2 = (id) => { g.settings.set('character', id); g.startMatch(); const s = g.match.sim; s.phase = 'fight'; s.gravity.scheduling = false; g.match.host.bots.fill(null); s.characters.forEach((c, i) => { c.spawn(i ? 7.6 : 6, 0.82, 1, Math.PI); if (i) c.lives = 1; if (i > 1) { c.alive = false; c.disable(); } }); };
    });
    for (const id of ['bonk', 'bruiser', 'bubble', 'zip']) {
      const r = await p.evaluate((id) => {
        const g = __game; last2(id); const s = g.match.sim, v = g.match.views[0], c = g.cinema; run(60); const near = g.stage.rig.duel; s.characters[1].spawn(11, 0.4, 1, 0);
        run(200, () => c.victim); const y0 = s.characters[1].pos.y, t0 = s.tick, real = run(200, () => c.slowT >= 0.5), ticks = s.tick - t0; draw(); const shot = g.stage.rig.look.y < 0;
        run(200, () => c.partyT > 0.5); const front = Math.cos(2 * Math.atan2(v.quat.y, v.quat.w) - v.move.yaw); draw(); // without the pirouettes, whose angle is one frame (up to 0.25 rad) ahead of the picture
        const poses = new Set(); let hop = 0; for (let i = 0; i < 20; i++) { run(8); poses.add([...v.sp.x].map((x) => x.toFixed(1)).join()); hop = Math.max(hop, v.pos.y - s.characters[0].pos.y); }
        const shout = document.querySelector('.shout').className, others = g.match.views.slice(1).every((x) => !x.emote); draw();
        const end = run(400, () => g.state === 'results');
        return { near, y0, real, ticks, shot, front, poses: poses.size, hop: +hop.toFixed(2), shout, others, end, state: g.state };
      }, id);
      ok(r.near && r.y0 < -1.7 && r.y0 > -3 && Math.abs(r.real - 0.5) < 0.05 && r.ticks < 10 && r.shot, `${id}: last knockout in slow motion, seen from above`, JSON.stringify(r));
      ok(r.front > 0.9 && r.poses > 12 && r.others && /low/.test(r.shout) && r.state === 'results', `${id}: turns to the audience and dances, then the results`, JSON.stringify(r));
    }
    // --- wherever the last one goes over: nothing between them and the camera
    for (const [name, id] of [['the roof everybody knows', null], ['the office', 'office']]) {
      const t = await p.evaluate(async (id) => { const { BUILDINGS } = await import('/src/career/buildings.js'), g = __game, bad = [];
        for (const [x, z, vx, vz] of [[-1, -7.5, 0, -1], [2.6, -7.7, -3, -2], [-1, -9, 0, -7], [1, 7.6, 0, 2], [9.6, -2, 2, 0], [-9.6, -6.4, -2, 0], [-6, -7.6, -5, -1]]) {
          if (id) { g.toCareer(id); g.building = BUILDINGS.find((b) => b.id === id); g.stage.move(g.building); } else g.toMenu(); g.settings.set('character', 'bonk'); g.startMatch();
          const s = g.match.sim, A = s.arena, c = s.characters[1]; s.phase = 'fight'; s.gravity.scheduling = false; s.bumper.up = false; s.bumper.apply(); g.match.host.bots.fill(null); s.characters.forEach((q, i) => { q.spawn(i ? 3 : 0, 0.82, 2, 0); if (i) q.lives = 1; if (i > 1) { q.alive = false; q.disable(); } }); run(30);
          c.spawn(x, -0.6, z, 0); c.ledgeCd = 9; c.body.setLinvel({ x: vx, y: -3, z: vz }, true); let seen = 0, hidden = 0, off = 0, jump = 0, last = null;
          run(400, () => { if (g.cinema.partyT >= 0) return true; if (!g.cinema.victim) return false; const C = g.stage.camera.position, o = g.match.plunges[1]?.pos ?? g.match.views[1].pos, P = C.clone().set(o.x, o.y, o.z); seen++;
            for (let k = 1; k < 60; k++) { const q = C.clone().lerp(P, k / 60); if (q.y < -0.1 && Math.abs(q.x) < A.halfX - 0.05 && Math.abs(q.z) < A.halfZ - 0.05) { hidden++; break; } if (id && g.stage.arena.back.some((o) => o.layers.isEnabled(0)) && Math.abs(q.z + A.halfZ + 0.75) < 0.2 && q.y > 2 && q.y < 4.4 && Math.abs(q.x - 0.9) < 3.9) { hidden++; break; } }
            const n = P.project(g.stage.camera); if (Math.abs(n.x) > 0.95 || Math.abs(n.y) > 0.95 || n.z > 1) off++; return false; });
          if (seen < 30 || hidden > 6 /* on the way there */ || off > seen * 0.15) bad.push(`${x}, ${z}: ${hidden} hidden, ${off} outside of ${seen}`); } g.toMenu(); return bad; }, id);
      ok(!t.length, `${name}: the last fall can be seen from start to finish, on all sides`, t.join('\n      '));
    }
    await p.evaluate(() => { __game.settings.set('shake', false); __game.applySettings(); last2('bonk'); run(90); const m = __game.match, f = __game.stage.camera.fov; __game.cinema.hit({ id: 1, by: 0, kind: 'heavy', x: 7, z: 1 }); __game.cinema.threw({ id: 0, target: 1, power: 11 }); run(4); window.same = Math.abs(__game.stage.camera.fov - f) < 0.1; });
    ok(await p.evaluate(() => window.same), 'no zooms with the setting off'); await p.done('cinema');
  },

  /** The edge, the flip, the falling roof and what the match makes of it. Real keys, real screen. */
  async drama() {
    const p = await page(), txt = (s) => p.evaluate((q) => { const e = document.querySelector(q); return e.hidden ? '' : e.textContent; }, s);
    const wait = (f, a) => p.waitForFunction(f, a, { timeout: 15000 }).then(() => true, () => false);
    await p.evaluate(() => { __game.settings.set('matches', 5); fight(false); const C = __game.match.sim.characters; C[1].spawn(9.55, 0.3, 2.2, -1.57); C[0].spawn(7.9, 0.82, 2.2, 1.57); C[0].facing = 1.57; adv(0.5); C[1].grip = 30; C[1].gripMax = 30; __game.paused = false; });
    ok(await wait(() => /pull up/.test(document.querySelector('.hint.on')?.textContent ?? '')), 'standing over somebody: the choices are named', await txt('.hint'));
    await p.keyboard.press('e'); ok(await wait(() => __game.match.human.rescue === 1 && /LET GO/.test(document.querySelector('.hang').textContent)), 'E reaches down');
    ok(await wait(() => __game.match.sim.characters[1].grounded && /NOT TODAY!/.test(document.querySelector('.moment.on')?.textContent ?? '')), 'and pulls them up: NOT TODAY!', await txt('.moment')); ok(/BONK.*pulled.*BRUISER.*up/.test(await txt('.moment span')) || /pulled/.test(await txt('.moment span')), 'with the story in one line', await txt('.moment span'));
    await p.evaluate(() => { __game.paused = true; const C = __game.match.sim.characters; C[0].spawn(9.55, 0.3, 2.2, -1.57); C[1].spawn(7.4, 0.82, 2.2, 1.57); adv(0.5); C[0].grip = C[0].gripMax = 30; __game.match.sim.ledge.help(C[1], C[0]); C[1].balance = 40; adv(0.05); }); ok(/CLIMB.*PULL/.test(await txt('.hang')), 'being helped: climb, or pull', await txt('.hang'));
    await p.evaluate(() => { __game.paused = false; }); for (let i = 0; i < 6; i++) { await p.keyboard.press('j'); await p.waitForTimeout(40); } ok(await wait(() => __game.match.story.some((m) => m.kind === 'BETRAYAL' && m.id === 0 && m.other === 1)), 'J pulls the helper over: BETRAYAL!');
    ok(await wait(() => /BETRAYAL!/.test(document.querySelector('.moment.on')?.textContent ?? '') || __game.ui.moments.queue.some((q) => q.item.name === 'BETRAYAL!')), 'and says so');
    // --- one arm, one chance
    await p.evaluate(() => { __game.paused = true; const c = me(); c.spawn(10.6, 2.6, 2.2, 0); while (c.pos.y > 0.2) adv(1 / 60); __game.paused = false; }); await p.keyboard.press('e'); const caught = await wait(() => __game.match.human.hanging || __game.match.human.reached); ok(caught, 'E while falling stretches an arm out');
    // --- upside down
    await p.evaluate(() => { __game.paused = true; __game.match.sim.characters.forEach((c, i) => c.spawn(i * 1.6 - 2.4, 0.82, 0, 0)); __game.match.sim.gravity.announce('flip'); adv(0.2); }); ok(/GRAVITY FLIP/.test(await txt('.grav')), 'the flip is announced');
    const f = await p.evaluate(() => { const g = __game, s = g.match.sim; let top = 0, plumb = false; for (let i = 0; i < 40 && s.gravity.kind; i++) { adv(0.15); top = Math.max(top, me().pos.y); plumb ||= g.stage.fx.plumb.visible; } adv(1.5); return { top, plumb, cam: g.stage.rig.high }; }); ok(f.top > 7 && f.plumb, 'everybody floats, a line shows what is below', JSON.stringify(f));
    // --- the first seconds, and the hungry one
    const g6 = await p.evaluate(() => { const g = __game, s = g.match.sim, B = g.stage.arena.bumper; s.bumper.inflate(); adv(0.5); g.stage.render(0.3, null); const up = B.group.visible && B.air > 0.5; me().spawn(7, 0.82, 2.2, 0); s.combat.applyHit(s.characters[1], me(), { kind: 'heavy', dx: 1, dz: 0, speed: 7, lift: 2, damage: 20, stagger: 0.5, at: { x: 7, y: 1, z: 2.2 } }); adv(1); const kept = me().pos.y > 0.5 && B.push.some((x) => Math.abs(x) > 0.001) || me().pos.y > 0.5; const G = s.gravity, keep = [G.scheduling, G.lastKind, G.clock]; G.scheduling = true; G.lastKind = null; G.clock = G.nextAt - G.warningTime - 1.2; adv(0.1); const text = g.ui.shouts.now?.text, held = s.bumper.up; [G.scheduling, G.lastKind, G.clock] = keep; s.gravity.announce('hole'); adv(0.1); s.characters.forEach((c, i) => c.spawn(-6 + i, 0.82, -3, 0)); adv(3.5); g.stage.render(0.4, s.gravity); const open = g.stage.fx.hole.group.visible; for (let i = 0; i < 40 && s.gravity.kind; i++) { adv(0.25); g.stage.render(0.25, s.gravity); } for (let i = 0; i < 12; i++) g.stage.render(0.1, s.gravity); return { up, kept, held, text, open, shut: !g.stage.fx.hole.group.visible, gone: !B.group.visible }; });
    ok(g6.up && g6.kept && g6.held && /BUMPERS LEAKING/.test(g6.text) && g6.gone, 'the ring holds, says that it is leaking while it still holds, then goes', JSON.stringify(g6)); ok(g6.open && g6.shut, 'a black hole opens and closes', JSON.stringify(g6));
    // --- the roof
    const r = await p.evaluate(() => { const g = __game, s = g.match.sim, K = g.stage.arena.crumble; s.characters.forEach((c, i) => { c.lives = 3; c.spawn(i * 1.2 - 1.8, 0.82, 0, 0); }); s.timeLeft = 30.1; adv(0.5); g.stage.render(0.02, null); const warn = { slabs: K.slabs.length, alarm: K.alarm.visible, shout: g.ui.shouts.now?.text }; adv(2.6); g.stage.render(0.02, null); const fell = { falling: K.falling.length, n: K.n, alarm: K.alarm.visible, tower: g.stage.city.tower.n, cuts: g.stage.city.tower.cuts.length }; for (let i = 0; i < 90; i++) { adv(0.25); for (const c of s.characters) if (c.active && Math.hypot(c.pos.x, c.pos.z) > 3.5) c.spawn(0, 0.82, c.id - 1.5, 0); g.stage.render(0.25, null); } return { warn, fell, end: { n: K.n, falling: K.falling.length, up: K.pieces.filter((q) => !q.down).length, size: s.roof.x1 - s.roof.x0 } }; });
    ok(r.warn.slabs >= 5 && r.warn.alarm && /ROOF/.test(r.warn.shout), 'a strip cracks and shakes, with a warning', JSON.stringify(r.warn)); ok(r.fell.n === 1 && r.fell.falling > 5 && !r.fell.alarm && r.fell.tower === 1 && r.fell.cuts === 1, 'then falls, and the floors below are open', JSON.stringify(r.fell)); ok(r.end.n === 4 && r.end.falling === 0 && r.end.up === 0 && r.end.size === 12, 'four strips later only the middle stands', JSON.stringify(r.end));
    await p.evaluate(() => { const s = __game.match.sim; s.emit('moment', { kind: 'KARMA', id: 2, other: 0, how: 'kick', chain: 1 }); s.characters.forEach((c) => { c.lives = c.id ? 1 : 3; }); s._finish(s.characters[0]); adv(0.1); __game.paused = false; });
    ok(await wait(() => __game.state === 'results'), 'results'); const story = await p.locator('#results .story li').allTextContents(); ok(story.length >= 2 && story.length <= 4 && story.some((t) => /BETRAYAL!/.test(t)), 'the story of the match in the results', story.join(' | '));
    await p.click('#results [data-act=rematch]'); await p.evaluate(() => { __game.paused = true; adv(0.1); __game.stage.render(0.02, null); }); ok(await p.evaluate(() => { const K = __game.stage.arena.crumble; return K.n === 0 && K.intact.every((o) => o.visible) && !K.rim && __game.stage.city.tower.n === 0; }), 'a new match starts on a whole roof');
    // --- what the eye checks: glove on the belly when the picture freezes, a line around the hidden one, the word out of the way
    const eye = await p.evaluate(() => { const g = __game, V = g.stage.camera.position.clone(), gaps = {}; g.paused = true; const keep = g.input.sample, render = g.stage.render; let btn = 0; g.input.sample = () => ({ mx: 0, mz: 0, aim: Math.PI / 2, buttons: btn });
      const set = (who) => { g.settings.set('character', who); g.startMatch(); const s = g.match.sim; g.match.host.bots.fill(null); s.gravity.scheduling = false; s.countdown = 0.01; g.match.update(1 / 30); s.bumper.up = false; s.bumper.apply(); s.characters.forEach((c, i) => c.spawn([0, 1.3, -6, 6][i], 0.82, i > 1 ? 5 : 0, i ? -Math.PI / 2 : Math.PI / 2)); for (let i = 0; i < 40; i++) g.match.update(1 / 60); return s; };
      for (const who of ['bonk', 'bruiser', 'bubble', 'zip']) for (const [k, b] of [['light', 2], ['heavy', 4]]) { set(who); const m = g.match, [A, B] = m.views, h = g.director.handle.bind(g.director); let hit = false; g.director.handle = (e) => { if (e.type === 'hit' && e.by === 0) hit = true; h(e); }; btn = b; for (let i = 0; i < 60 && !hit; i++) { m.update(1 / 60); btn = 0; } delete g.director.handle; let gap = 9; for (const arm of A.m.arms) { arm.glove.getWorldPosition(V); gap = Math.min(gap, Math.hypot(V.x - B.pos.x, V.z - B.pos.z) - B.radiusAt(V.y - B.pos.y) - 0.26 * arm.glove.scale.x * A.m.look.glove); } gaps[`${who} ${k}`] = +gap.toFixed(2); }
      const s = set('zip'), C = s.characters, line = () => g.match.views[0].m.contour.on; const go = (n) => { for (let i = 0; i < n; i++) { g.match.update(1 / 60); g.stage.rig.setShot(null); g.stage.rig.update(1 / 60, C, 0); } }; C[1].spawn(3, 0.82, 0, 0); go(90); const free = line(); const c = g.stage.camera.position, d = Math.hypot(c.x - C[0].pos.x, c.z - C[0].pos.z); C[1].spawn(C[0].pos.x + (c.x - C[0].pos.x) / d, 0.82, C[0].pos.z + (c.z - C[0].pos.z) / d, 0); go(6); const hidden = line(); C[1].spawn(5, 0.82, 3, 0); go(30); const again = line(); g.input.sample = keep; return { gaps, free, hidden, again }; });
    ok(Object.values(eye.gaps).every((x) => x < 0.1 && x > -0.6), 'the glove is there when the punch counts, all four toys', JSON.stringify(eye.gaps)); ok(!eye.free && eye.hidden && !eye.again, 'a line in our colour while somebody covers us', JSON.stringify([eye.free, eye.hidden, eye.again]));
    const word = await p.evaluate(() => { const g = __game; g.settings.set('character', 'bonk'); g.startMatch(); const s = g.match.sim; g.match.host.bots.fill(null); s.gravity.scheduling = false; s.countdown = 0.01; adv(0.1); s.bumper.up = false; s.bumper.apply(); s.gravity.announce('low', 4); me().spawn(14, -3, 2, 0); let n = 0; while (me().active && n++ < 120) adv(1 / 60); adv(0.4); const e = document.querySelector('.shout'); for (const a of e.getAnimations()) a.finish(); const r = e.getBoundingClientRect(); return { text: e.textContent, cls: e.className, left: r.left / innerWidth, mid: (r.left + r.right) / 2 / innerWidth, top: r.top / innerHeight, bottom: r.bottom / innerHeight }; });
    ok(/BONKED/.test(word.text) && word.left > 0 && word.mid < 0.4 && word.top > 0.5 && word.bottom <= 1, 'BONKED! stands in the corner, not on the fall', JSON.stringify(word));
    await p.done('drama');
  },

  async input() {
    const p = await page();
    for (const [k, ax, sg] of [['w', 'z', -1], ['s', 'z', 1], ['a', 'x', -1], ['d', 'x', 1], ['ArrowUp', 'z', -1], ['ArrowRight', 'x', 1]]) {
      await p.evaluate(() => { fight(false); me().spawn(0, 0.82, 0, 0); }); await p.keyboard.down(k); await p.evaluate(() => adv(0.5)); await p.keyboard.up(k);
      const v = await p.evaluate(() => ({ x: me().pos.x, z: me().pos.z })); ok(v[ax] * sg > 1 && Math.abs(v[ax === 'x' ? 'z' : 'x']) < 0.4, `move ${k}`, JSON.stringify(v));
    }
    const act = async (f, test, name) => { await p.evaluate(() => { fight(false); __game.log = []; const h = __game.director.handle.bind(__game.director); __game.director.handle = (e) => { __game.log.push({ ...e }); h(e); }; me().spawn(0, 0.82, 0, 0); __game.match.sim.characters[1].spawn(0, 0.82, 1.2, 0); adv(0.2); }); await f(); await p.evaluate(() => adv(0.8)); const r = await p.evaluate(test); ok(r, name, JSON.stringify(r)); await p.evaluate(() => { delete __game.director.handle; }); };
    await act(() => p.keyboard.press('j'), () => __game.log.some((e) => e.type === 'hit' && e.kind === 'light' && e.id === 1), 'J light punch hits');
    await act(() => p.keyboard.press('k'), () => __game.log.some((e) => e.type === 'hit' && e.kind === 'heavy'), 'K heavy punch hits');
    await act(() => p.keyboard.press(' '), () => __game.log.some((e) => e.type === 'jump'), 'SPACE jumps');
    await act(() => p.keyboard.press('Shift'), () => __game.log.some((e) => e.type === 'dash'), 'SHIFT dashes');
    await act(() => p.keyboard.down('q'), () => me().blocking, 'Q blocks'); await p.keyboard.up('q');
    await act(async () => { await p.keyboard.press('e'); await p.evaluate(() => adv(0.4)); await p.keyboard.press('e'); }, () => __game.log.some((e) => e.type === 'grab') && __game.log.some((e) => e.type === 'throw'), 'E grabs, E throws');
    // The mouse, twice. First with a camera that has come to rest: the test holds the clock, so nothing moves between looking and clicking.
    const off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    for (const [b, kind, tx, tz] of [['left', 'light', 4, 0], ['right', 'heavy', -4, 0], ['left', 'light', 0, -3], ['right', 'heavy', 1, 3]]) {
      const at = await p.evaluate(([x, z]) => { fight(false); const g = __game, C = g.match.sim.characters, cam = g.stage.camera; g.paused = true; me().spawn(0, 0.82, 0, 0); C.slice(1).forEach((c, i) => c.spawn(-6 + i, 0.82, 5, 0)); window.swings = []; const h = g.director.handle.bind(g.director); g.director.handle = (e) => { if (e.type === 'attack' && e.id === 0 && e.phase === 'active') swings.push({ kind: e.kind, yaw: me().attack.yaw }); h(e); };
        let was, n = 0; do { was = cam.position.clone(); g.stage.rig.setShot(null); for (let i = 0; i < 10; i++) g.stage.rig.update(1 / 60, C, 0); } while (cam.position.distanceTo(was) > 1e-4 && ++n < 300); cam.updateMatrixWorld();
        const v = cam.position.clone().set(x, 0.7, z).project(cam); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, still: n < 300 }; }, [tx, tz]);
      await p.mouse.move(at.x - 20, at.y); await p.mouse.move(at.x, at.y); await p.mouse.down({ button: b }); await p.mouse.up({ button: b });
      const r = await p.evaluate(() => { const g = __game; for (let i = 0; i < 40 && !swings.length; i++) g.match.update(1 / 60); delete g.director.handle; g.paused = false; return swings[0]; });
      ok(at.still && r?.kind === kind && off(r.yaw, Math.atan2(tx, tz)) < 0.12, `mouse ${b}, camera at rest: ${kind} towards the cursor (${tx},${tz})`, JSON.stringify([at, r, Math.atan2(tx, tz)]));
    }
    // Then like a player: the whole intro, the real clock, a camera that is still on its way. The punch has to go where the cursor is at that moment.
    await p.evaluate(() => { const g = __game; g.stage.setQuality('low'); g.stage.adapt = () => false; g.startMatch(); g.match.host.bots.fill(null); g.match.sim.gravity.scheduling = false; window.swings = []; const h = g.director.handle.bind(g.director), I = g.input;
      const sample = I.sample.bind(I); I.sample = (q) => { const c = sample(q); I.last = c.aim; return c; }; // what the game itself understood under the cursor, taken fresh for every tick
      g.director.handle = (e) => { if (e.type === 'attack' && e.id === 0 && e.phase === 'active') { I.ray.setFromCamera(I.mouse, g.stage.camera); I.ray.ray.intersectPlane(I.plane, I.hit); swings.push({ yaw: me().attack.yaw, cursor: Math.atan2(I.hit.x - me().pos.x, I.hit.z - me().pos.z), t: 90 - g.match.sim.timeLeft }); } h(e); }; });
    await p.mouse.move(500, 200); await p.waitForFunction(() => __game.match.sim.phase === 'fight', null, { timeout: 30000 });
    for (const [n, [x, y]] of [[560, 150], [80, 180], [330, 60], [300, 330]].entries()) { await p.mouse.move(x - 8, y); await p.mouse.move(x, y); await p.waitForTimeout(60); await p.mouse.down(); await p.mouse.up(); await p.waitForFunction((k) => swings.length > k, n, { timeout: 8000 }); await p.waitForTimeout([0, 350, 700, 0][n]); }
    const live = await p.evaluate(() => swings); ok(live.length === 4 && live.every((w) => off(w.yaw, w.cursor) < 0.2), 'mouse after a full intro: four punches, each towards the cursor', JSON.stringify(live)); await p.evaluate(() => { delete __game.director.handle; delete __game.input.sample; });
    await p.keyboard.press('F3'); ok(await vis(p, '#debug'), 'F3 opens the dev panel'); await p.evaluate(() => { adv(0.1); __game.debug.collide = true; }); await p.waitForTimeout(600);
    ok(/draw calls \d+/.test(await p.locator('#debug pre').first().textContent()) && /active bodies/.test(await p.locator('#debug pre').first().textContent()), 'live stats');
    for (const k of ['low', 'heavy', 'side', 'pulse', 'flip', 'hole']) { await p.locator('#debug .g button', { hasText: k }).click(); ok(await p.waitForFunction((x) => __game.match.sim.gravity.kind === x && !document.querySelector('.grav').hidden, k, { timeout: 5000 }).then(() => true, () => false), `trigger ${k}`); } // the banner follows with the next picture
    await p.keyboard.press('F3'); ok(!(await vis(p, '#debug')), 'F3 hides it');
    await p.done('input');
  },

  /** Two real browsers, one real server. */
  async online() {
    const a = await page(); const until = (p, f, arg, ms = 20000) => p.waitForFunction(f, arg, { timeout: ms });
    await a.evaluate(() => __game.stage.setQuality('low'));
    await a.click('[data-act=online]'); ok(await a.locator('#online .panel').waitFor({ timeout: 3000 }).then(() => true, () => false), 'online screen'); // it fades in
    await a.fill('#code', 'ab1'); await a.click('[data-act=join]'); ok((await a.textContent('#online .status')).includes('5 letters') && (await a.inputValue('#code')) === 'AB', 'short code is explained');
    await a.fill('#code', 'ZZZZZ'); await a.click('[data-act=join]'); await until(a, () => document.querySelector('#online .status').textContent.includes('No room')); ok(await a.isEnabled('[data-act=join]'), 'unknown room is explained');
    await a.route('**/api/rooms', (r) => r.abort()); await a.click('[data-act=create]'); await until(a, () => document.querySelector('#online .status').textContent.includes('isn’t answering')); ok(true, 'missing server is explained'); await a.unroute('**/api/rooms');
    a.errs = a.errs.filter((e) => !/ERR_FAILED/.test(e)); // the request blocked above
    await a.fill('#nick', '<img src=x>'); await a.click('[data-act=create]'); await until(a, () => __game.state === 'lobby'); const code = await a.textContent('.room h2'); ok(/^[A-Z]{5}$/.test(code) && a.url().endsWith(`#room=${code}`), 'room opens, address bar holds the invite');
    const b = await page(`#room=${code}`); await b.evaluate(() => __game.stage.setQuality('low'));
    ok((await b.inputValue('#code')) === code, 'invite link fills in the code'); await b.fill('#nick', 'Beka'); await b.press('#nick', 'Enter'); await until(b, () => __game.state === 'lobby');
    await until(a, () => document.querySelectorAll('.room li:not(.free)').length === 2); ok((await a.locator('.room li img[src=x]').count()) === 0, 'names are text, never markup');
    ok(!(await vis(b, '#lobby [data-act=fight]')) && (await b.textContent('#lobby .wait')).includes('Waiting'), 'guest waits for the host');
    await b.click('#lobby [data-act=ready]'); await until(a, () => document.querySelectorAll('.room li small.ok').length === 1); await until(b, () => document.querySelector('#lobby [data-act=ready]').textContent === 'READY 1/2'); ok(!(await vis(a, '#lobby [data-act=ready]')), 'a guest can say READY, the host sees it and still has START');
    await b.click('#lobby [data-act=ready]'); await until(b, () => document.querySelector('#lobby [data-act=ready]').textContent === 'REMATCH');
    const mine = await a.evaluate(() => __game.settings.character); ok(await b.isDisabled(`#lobby [data-pick=${mine}]`), 'taken character is locked');
    await b.click('#lobby [data-pick=zip]'); await until(a, () => document.querySelector('#lobby [data-pick=zip]').disabled); ok(true, 'picks show up on the other side');
    await a.click('#lobby [data-level=easy]'); await until(b, () => document.querySelector('#lobby [data-level=easy]').classList.contains('on')); ok(await b.isDisabled('#lobby [data-level=hard]'), 'host sets the bots');
    await a.click('#lobby [data-act=fight]'); await Promise.all([a, b].map((p) => until(p, () => __game.state === 'match' && __game.match.online))); ok(true, 'match starts for both');
    ok(await a.evaluate((n) => __game.match.seed === n, await b.evaluate(() => __game.match.seed)), 'and it is the same match');
    ok((await b.locator('.tags b').count()) === 1 && (await b.locator('.cards .me').textContent()).includes('Beka'), 'name tags and own card');
    await Promise.all([a, b].map((p) => until(p, () => __game.match.sim.phase === 'fight')));
    const x = (p, i) => p.evaluate((k) => __game.match.actors[k].pos.x, i), seat = await b.evaluate(() => __game.match.me), x0 = await x(a, seat);
    const side = x0 > 0 ? 'a' : 'd'; await b.bringToFront(); await b.keyboard.down(side); await until(a, ([k, v]) => Math.abs(__game.match.actors[k].pos.x - v) > 1.5, [seat, x0], 8000); await b.keyboard.up(side); ok(true, 'one player’s keys move the character on the other screen');
    await b.keyboard.press('Escape'); const t = await b.evaluate(() => __game.match.sim.tick); await b.waitForTimeout(700); ok(await vis(b, '.sheet.net') && (await b.evaluate(() => __game.match.sim.tick)) > t + 10, 'the menu does not stop a shared match'); await b.click('.sheet.net [data-act=resume]');
    await b.evaluate(() => dispatchEvent(new Event('blur'))); ok(!(await vis(b, '#modal')), 'neither does looking away');
    await b.keyboard.press('F3'); await b.waitForTimeout(400); ok((await b.textContent('#debug')).includes('ping') && !(await vis(b, '#debug .s')), 'F3 shows the connection, hides the sliders'); await b.keyboard.press('F3');
    await b.evaluate(() => { __game.net.ws.close(); }); await until(b, () => !document.querySelector('.link').hidden); await until(b, () => document.querySelector('.link').hidden && __game.net.ws.readyState === 1); const n = await b.evaluate(() => __game.match.p.newest); await until(b, (v) => __game.match.p.newest > v + 30, n); ok(await b.evaluate((s) => __game.state === 'match' && __game.match.me === s, seat), 'a dropped connection comes back to the same seat');
    await b.keyboard.press('Escape'); await b.click('.sheet.net [data-act=menu]'); ok(await b.evaluate(() => __game.state === 'menu' && !location.hash), 'leaving goes to the menu');
    await until(a, () => /Beka.*bot took over/.test(document.querySelector('.feed').textContent)); ok(await a.evaluate((s) => __game.match.players[s].bot, seat), 'a bot takes the empty seat');
    await b.click('[data-act=play]'); await b.click('[data-act=fight]'); ok(await b.evaluate(() => !__game.match.online), 'offline still works afterwards');
    await b.done('guest'); await a.done('host');
  },

  /** A whole online match with a lazy human, results, and back to the room. */
  async onlineEnd() {
    const p = await page(); await p.evaluate(() => __game.stage.setQuality('low'));
    await p.click('[data-act=online]'); await p.fill('#nick', 'Solo'); await p.click('[data-act=create]'); await p.waitForFunction(() => __game.state === 'lobby', null, { timeout: 15000 });
    await p.click('#lobby [data-level=hard]'); await p.click('#lobby [data-act=fight]'); await p.waitForFunction(() => __game.match?.sim.phase === 'fight', null, { timeout: 20000 });
    await p.evaluate(() => { __game.input.sample = (q) => { const l = Math.hypot(q.x, q.z) || 1; return { mx: q.x / l, mz: q.z / l, aim: null, buttons: 0 }; }; }); // straight for the edge
    await p.evaluate(() => { const g = __game, c = g.cinema, f = c.frame.bind(c); window.film = { early: 0, slow: 0, danced: false }; c.frame = (dt) => { const k = f(dt); if (k < 0.99) { if (g.match.ended) film.slow++; else film.early++; } film.ko = !!c.victim || film.ko; film.danced ||= g.match.views.some((v) => v.emote === 'victory'); return k; }; });
    await p.waitForFunction(() => __game.state === 'results', null, { timeout: 150000 }); ok(true, 'match ends in the results');
    const film = await p.evaluate(() => window.film); ok(film.early === 0 && film.danced && !!film.ko === film.slow > 0, 'online: slow motion only after the server’s word, the winner dances', JSON.stringify(film)); console.log('      ', JSON.stringify(film));
    const rows = await p.locator('#results tbody tr').allTextContents(); ok(rows.length === 4 && rows.some((r) => r.includes('Solo') && r.includes('YOU')), 'results use player names', rows.join('|'));
    await p.waitForFunction(() => __game.net.lobby.phase === 'lobby', null, { timeout: 15000 }); await p.click('#results [data-act=select]'); ok(await p.evaluate(() => __game.state === 'lobby'), 'back to the room');
    await p.click('#lobby [data-act=fight]'); await p.waitForFunction(() => __game.match?.online && __game.match.sim.tick > 30, null, { timeout: 15000 }); ok(true, 'and into a second match');
    await p.done('online end');
  },

  /** Out early, says yes to another one while the bots are still fighting, and is in the next match without pressing anything else. */
  async onlineAgain() {
    const p = await page(); await p.evaluate(() => __game.stage.setQuality('low'));
    await p.click('[data-act=online]'); await p.fill('#nick', 'Again'); await p.click('[data-act=create]'); await p.waitForFunction(() => __game.state === 'lobby', null, { timeout: 15000 }); await p.click('#lobby [data-level=hard]'); await p.click('#lobby [data-act=fight]'); await p.waitForFunction(() => __game.match?.sim.phase === 'fight', null, { timeout: 20000 });
    await p.evaluate(() => { window.firstSeed = __game.match.seed; __game.input.sample = (q) => { const l = Math.hypot(q.x, q.z) || 1; return { mx: q.x / l, mz: q.z / l, aim: null, buttons: 0 }; }; });
    await p.waitForFunction(() => !document.querySelector('.spec').hidden || __game.state === 'results', null, { timeout: 100000 }); const early = await p.evaluate(() => __game.state === 'match');
    if (early) { ok(/\d:\d\d left on the clock|Sudden death/.test(await p.textContent('.spec p')), 'out: the time that is left', await p.textContent('.spec p')); await p.click('.spec [data-act=ready]'); await p.waitForFunction(() => document.querySelector('.spec [data-act=ready]').textContent === 'READY' && __game.net.lobby.players[__game.net.lobby.you].ready, null, { timeout: 5000 }); ok(true, 'READY while the others are still fighting'); }
    else { await p.click('#results [data-act=ready]'); ok(true, 'match was over first; READY in the results'); }
    await p.waitForFunction(() => __game.match?.online && __game.match.seed !== firstSeed && __game.match.sim.tick > 30, null, { timeout: 120000 }); ok(await p.evaluate(() => !document.querySelector('.link').textContent.includes('CUT') && document.querySelector('.spec').hidden), 'the next match starts by itself');
    await p.done('online again');
  },

  async soak() {
    const p = await page();
    const r = await p.evaluate(async () => {
      const g = __game, out = []; g.stage.adapt = () => {}; const toRes = g._toResults.bind(g);
      // Things reach the GPU when they are first seen. A tour shows every rare thing once, so that counts can be compared.
      const tour = () => {
        const loop = g._frame; g._frame = () => {}; g.startMatch(); const s = g.match.sim, step = (n) => { for (let i = 0; i < n; i++) g.match.update(1 / 60); g.stage.render(1 / 60, s.gravity); };
        s.countdown = 0.01; g.match.host.bots.fill(null); s.gravity.scheduling = false; s.roof.order.splice(0, 4, 0, 1, 2, 3); step(5); s.bumper.inflate(); for (let i = 0; i < 5; i++) step(5);
        for (const k of ['low', 'side', 'pulse', 'flip', 'hole']) { s.gravity.announce(k, 0.05); for (let i = 0; i < 16; i++) step(10); s.gravity.phase = 'idle'; s.gravity.kind = null; s.characters.forEach((c) => c.spawn(c.id - 1.5, 0.82, 0, 0)); }
        s.timeLeft = 30; for (let i = 0; i < 170; i++) { step(10); for (const c of s.characters) if (c.active) c.spawn(c.id - 1.5, 0.82, 0, 0); }
        g.toMenu(); g.stage.render(1 / 60, null);
        const S = [], sc = g.stage.scene; sc.traverse((o) => S.push([o, o.visible, o.frustumCulled])); for (const [o] of S) { o.visible = true; o.frustumCulled = false; } g.stage.renderer.render(sc, g.stage.camera); for (const [o, v, f] of S) { o.visible = v; o.frustumCulled = f; } // and whatever chance has not shown yet: a train, a bird
        g._frame = loop; return g.stage.renderer.info.memory.geometries;
      };
      let before = 0; tour();
      for (let n = 0; n < 8; n++) {
        fight(true); g.match.host.bots[0] = null; let ko = 0, guard = 0; const res = {};
        // the human slot plays a crude but real game through the external command path
        g.input.sample = (pos) => { const s = g.match.sim, m = s.characters[0]; let t = null, bd = 99; for (const c of s.characters) if (c !== m && c.active) { const d = Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z); if (d < bd) { bd = d; t = c; } } const l = Math.hypot(pos.x / 9, pos.z / 7); if (!t || l > 0.75) return { mx: -pos.x / 9, mz: -pos.z / 7, aim: null, buttons: 0 }; return { mx: (t.pos.x - pos.x) / bd, mz: (t.pos.z - pos.z) / bd, aim: null, buttons: bd < 1.6 && s.tick % 40 === 0 ? 4 : bd < 1.5 && s.tick % 14 === 0 ? 2 : 0 }; };
        while (g.match && g.match.sim.phase !== 'over' && guard++ < 900) { adv(0.25); if (guard % 40 === 0) await new Promise((q) => setTimeout(q, 0)); }
        const s = g.match.sim; res.len = Math.round(s.suddenDeath ? 90 + s.suddenT : 90 - s.timeLeft); res.over = s.phase === 'over'; res.win = s.winner?.rosterId; res.me = s.ranking().findIndex((c) => c.id === 0) + 1; res.events = s.gravity.history.map((h) => h.kind).join(',');
        toRes(); await new Promise((q) => setTimeout(q, 150)); globalThis.gc?.();
        res.geo = g.stage.renderer.info.memory.geometries; res.tex = g.stage.renderer.info.memory.textures; res.heap = Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e5) / 10; res.kids = g.stage.scene.children.length; out.push(res);
        if (n === 1) before = tour(); // two real matches and everything rare have been on screen
      }
      out[0].before = before; out[0].after = tour();
      const known = new Set(); g.stage.scene.traverse((o) => { if (o.geometry) known.add(o.geometry.uuid); }); out[0].known = known.size; // a leaked one would be on the GPU, but no longer in the scene
      return out;
    });
    for (const x of r) console.log('      ', JSON.stringify(x));
    ok(r.every((x) => x.over), '8 consecutive full matches finish'); const a = r[1], z = r[7];
    ok(r[0].after <= r[0].known && r[0].after - r[0].before <= 2 && z.tex <= a.tex + 1 && z.kids === a.kids, 'GPU objects stay constant across rematches', `${r[0].before} -> ${r[0].after}, ${r[0].known} in the scene`); ok(z.heap < a.heap + 15, 'JS heap stays flat', `${a.heap} -> ${z.heap} MB`);
    await p.done('soak');
  },

  async audio() {
    const p = await page(); await p.click('#menu [data-act=how]'); await p.waitForTimeout(200);
    const r = await p.evaluate(async () => {
      const a = __game.audio, live = a.ctx, state = live.state, res = {}; a.master = 1; a.sfx = 1;
      const names = ['wobble', 'trip', 'flap', 'hang', 'climb', 'slip', 'stomp', 'slowmo', 'kick', 'reach', 'pull', 'rescued', 'crack', 'crumble', 'gravFlip', 'gravDrop', 'moment', 'boing', 'deflate', 'leak', 'gravHole', 'holeEnd', 'gulp', 'whoosh', 'heavyWindup', 'heavySwing', 'light', 'heavy', 'ouch', 'block', 'perfect', 'guardBreak', 'jump', 'land', 'dash', 'grab', 'struggle', 'throw', 'fall', 'ko', 'warn', 'gravLow', 'gravHeavy', 'gravSide', 'gravPulse', 'gravEnd', 'count', 'go', 'tick', 'respawn', 'victory', 'defeat', 'hover', 'click', 'prop'];
      for (const n of names) { // render each sound through the real graph, faster than real time
        const c = new OfflineAudioContext(2, 48000 * 2.4, 48000); Object.defineProperty(c, 'state', { value: 'running' });
        a.ctx = c; a.noise = a._makeNoise(c); a._graph(c); a.play(n, { x: 2, id: 'bonk', power: 9 });
        const d = (await c.startRendering()).getChannelData(0); let m = 0, e = 0;
        for (let i = 0; i < d.length; i += 2400) { let s = 0; for (let k = i; k < i + 2400; k++) { m = Math.max(m, Math.abs(d[k])); s += d[k] * d[k]; } e = Math.max(e, Math.sqrt(s / 2400)); }
        res[n] = [m, e];
      }
      return { state, res };
    });
    const mix = await p.evaluate(async () => { // a warning in the worst moment
      const a = __game.audio, run = async (list, solo) => { const c = new OfflineAudioContext(1, 48000 * 1.2, 48000); Object.defineProperty(c, 'state', { value: 'running' }); a.ctx = c; a.noise = a._makeNoise(c); a._graph(c); for (const n of list) a.play(n, {}); if (solo) (solo === 'alert' ? a.sfxBus : a.alertBus).disconnect(); const d = (await c.startRendering()).getChannelData(0); let m = 0, e = 0; for (let i = 960; i < 10560; i++) { m = Math.max(m, Math.abs(d[i])); e += d[i] * d[i]; } return [m, Math.sqrt(e / 9600)]; };
      const L = ['crumble', 'ko', 'heavy']; return { all: await run([...L, 'warn']), plain: await run(L), rest: await run([...L, 'warn'], 'rest'), alert: await run([...L, 'warn'], 'alert') }; });
    ok(mix.all[0] < 1.05 && mix.rest[1] < mix.plain[1] * 0.75 && mix.alert[1] > 0.02, 'a warning makes room for itself, without clipping', JSON.stringify(mix));
    ok(r.state === 'running', 'audio context runs after a click'); const quiet = Object.entries(r.res).filter(([, v]) => v[0] < 0.01).map(([k]) => k); ok(!quiet.length, 'every sound is audible', quiet.join());
    ok(Object.values(r.res).every((v) => v[0] < 1.05), 'nothing clips', JSON.stringify(Object.entries(r.res).filter(([, v]) => v[0] >= 1.05))); ok(r.res.heavy[1] > r.res.light[1] * 1.3, 'heavy punch is louder than light', `${r.res.heavy[1]} vs ${r.res.light[1]}`);
    await p.done('audio');
  },

  async perf() {
    { // the real frame loop with an invented clock
      const q = await page(); const r = await q.evaluate(() => {
        const g = __game, F = g._frame.bind(g), R = g.stage.renderer; g._frame = () => {}; const draw = R.render; R.render = () => {}; const out = { ticks: {} }; let T = performance.now(); g.last = T;
        const go = (fps, secs) => { for (let i = 0; i < Math.round(secs * fps); i++) { T += 1000 / fps; F(T); } };
        const start = () => { fight(false); g.match.sim.timeLeft = 85; for (const [i, c] of g.match.sim.characters.entries()) c.spawn(i * 2 - 3, 0.82, 0, 0); go(60, 3); };
        for (const fps of [144, 60, 30, 24, 15, 10, 8, 5]) { g.stage.setQuality('high'); start(); const a = g.match.sim.tick; go(fps, 30); out.ticks[fps] = g.match.sim.tick - a; }
        g.stage.setQuality('high'); start(); const full = [g.stage.scaleK, g.stage.detail, g.stage.key.castShadow]; go(3, 10); out.full = full; out.light = [g.stage.scaleK, g.stage.detail, g.stage.key.castShadow, g.stage.quality, g.settings.quality]; out.note = document.querySelector('.link').textContent;
        document.querySelector('.link').hidden = true; start(); T += 600000; F(T); go(60, 2); g.stage.setQuality('high'); start(); T += 600000; F(T); go(60, 3); out.tab = [g.stage.scaleK, g.stage.detail]; g.toMenu(); out.runs = g.runs; R.render = draw; g._frame = F; return out; });
      ok([144, 60, 30, 24, 15, 10, 8].every((f) => Math.abs(r.ticks[f] - 1800) <= 2) && r.ticks[5] < 1800, '30 seconds are 30 seconds of match, from 144 down to 8 pictures a second', JSON.stringify(r.ticks));
      ok(r.full.join() === '1,high,true' && r.light.join() === '0.5,low,false,high,high' && /LIGHT GRAPHICS/.test(r.note), 'three pictures a second: light mode, and the chosen setting stays', JSON.stringify(r)); ok(r.tab.join() === '1,high', 'ten minutes in another tab change nothing');
      ok(r.runs.length === 3 && r.runs.every((x) => x.version && x.fps > 0 && 'timesInBackground' in x), 'F3 keeps the measurements of the last three matches', JSON.stringify(r.runs[2]));
      await q.click('#menu [data-act=settings]'); await q.evaluate(() => { __game.stage.pace.lite = 2; __game.stage._detail(); }); await q.click('[data-seg=quality] [data-val=high]'); ok(await q.evaluate(() => __game.stage.detail === 'high' && __game.stage.key.castShadow), 'choosing the quality again gives full detail one more chance'); await q.done('slow computer');
    }
    const p = await page();
    const r = await p.evaluate(async () => { const g = __game; fight(true); g.stage.adapt = () => {}; const s = []; let calls = 0, tris = 0; const real = g.stage.renderer.info.render; for (let i = 0; i < 900; i++) { const t = performance.now(); adv(1 / 60); s.push(performance.now() - t); if (i % 150 === 0) { await new Promise((q) => setTimeout(q, 250)); calls = Math.max(calls, real.calls); tris = Math.max(tris, real.triangles); } } s.sort((a, b) => a - b); return { median: s[450], p99: s[890], calls, tris }; });
    console.log(`       CPU per frame (sim + AI + animation + HUD): median ${r.median.toFixed(2)} ms, p99 ${r.p99.toFixed(2)} ms; ${r.calls} draw calls, ${(r.tris / 1000).toFixed(0)}k triangles`);
    ok(r.median < 4, 'CPU budget'); ok(r.calls < 260, 'draw calls'); await p.done('perf');
  },
};
await Promise.all((only.length ? only : Object.keys(T)).map((k) => T[k]().catch((e) => { failed++; console.log('FAIL ', k, String(e.stack).slice(0, 600)); })));
console.log(failed ? `${failed} FAILED` : 'ALL PASSED'); process.exit(failed ? 1 : 0);
