import { CONFIG } from '../config.js';
import { FX } from '../render/Effects.js';
import { PRIO } from '../ui/Shouts.js';

export const GRAVITY_INFO = {
  low:   { name: 'LOW GRAVITY', hint: 'Float like a butterfly. Land eventually.', color: '#00D9FF' },
  heavy: { name: 'HEAVY GRAVITY', hint: 'Jumping is cancelled.', color: '#9000FF' },
  side:  { name: 'SIDE GRAVITY', hint: 'Down is over there now. Hold Q to brace.', color: '#FF7847' },
  pulse: { name: 'GRAVITY PULSE', hint: 'Get out of the circle, or block it.', color: '#FF358D' },
  flip:  { name: 'GRAVITY FLIP', hint: 'Everybody up! Then try to hit the roof.', color: '#FFF000' },
  hole:  { name: 'BLACK HOLE', hint: 'It’s going for a walk. Don’t go with it.', color: '#FFF5E5' },
};
const YEET = ['yeeted', 'evicted', 'launched', 'unfriended', 'gently removed', 'out-physicsed', 'returned to sender'];
const SELF = ['misjudged the roof', 'chose freedom', 'forgot about down', 'tested gravity. It works', 'left the chat'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

/** Translates simulation events into pictures, sound and words. */
export class EventDirector {
  constructor(game) { this.g = game; }

  handle(e) {
    const { stage, audio, ui, match } = this.g, { fx, rig } = stage;
    const views = match.views, C = match.actors, me = match.me;
    const rid = (id) => C[id].rosterId;
    ui.tutor.event(e, match);
    const star = match.goals?.on(e); if (star) { ui.announce(`★ ${star.text.toUpperCase()}`, 1.8, 'yellow', { note: true, prio: PRIO.WARNING }); audio.play('rescued'); }
    const px = e.id !== undefined ? C[e.id].pos.x : e.x ?? 0;
    switch (e.type) {
      case 'attack':
        if (e.phase === 'windup' && e.kind === 'heavy') audio.play('heavyWindup', { x: px });
        if (e.phase === 'active') { audio.play(e.kind === 'heavy' ? 'heavySwing' : 'whoosh', { x: px }); if (e.kind === 'heavy') { const f = C[e.id].forward(), p = C[e.id].pos; for (let i = 0; i < 4; i++) fx.sprite(FX.STREAK, p.x + f.x * 0.7, p.y + 0.1 + (i - 1.5) * 0.14, p.z + f.z * 0.7, { size: 0.1, life: 0.14, dx: f.x * 1.2, dz: f.z * 1.2, vx: f.x * 7, vz: f.z * 7 }); } }
        break;
      case 'hit': {
        const heavy = e.kind === 'heavy' || e.kind === 'finisher' || e.kind === 'body';
        views[e.id].onHit(e.power, e.blocked, e);
        const mine = e.id === me || e.by === me ? 1 : 0.45;
        if (e.kind !== 'pulse') {
          fx.impact(e, mine === 1 || !match.human.alive ? 1 : 0.68); // other people's fights in a smaller print
          const ms = e.blocked ? 30 : e.kind === 'heavy' ? 60 + Math.min(25, e.power * 1.5) : heavy ? 55 : 36;
          if (e.by !== null && (e.kind === 'light' || e.kind === 'heavy' || e.kind === 'finisher')) views[e.by].onConnect(views[e.id], heavy);
          views[e.id].hitStop(ms); if (e.by !== null) views[e.by].hitStop(ms);
        }
        if (heavy) rig.shake((e.blocked ? 0.16 : 0.3 + Math.min(0.2, e.power * 0.012)) * mine, e.dx, e.dz); else if (mine === 1) rig.shake(0.13, e.dx, e.dz);
        if (e.blocked) { audio.play('block', { x: px }); if (e.perfect) audio.play('perfect', { x: px }); } else { audio.play(heavy ? 'heavy' : 'light', { x: px }); if (heavy || Math.random() < 0.5) audio.play('ouch', { x: px, id: rid(e.id) }); }
        if (e.by !== null && heavy && !e.blocked) views[e.by].happyT = 0.9;
        this.g.cinema.hit(e);
        ui.bump(e.id);
        break;
      }
      case 'guardBreak': fx.word(FX.NOPE, C[e.id].pos.x, C[e.id].pos.y + 1.3, C[e.id].pos.z); audio.play('guardBreak', { x: px }); break;
      case 'braced': fx.word(FX.BLOCK, C[e.id].pos.x, C[e.id].pos.y + 1.2, C[e.id].pos.z, 1); audio.play('perfect', { x: px }); break;
      case 'propHit': fx.sprite(FX.BURST2, e.x, e.y, e.z, { size: 0.8, life: 0.16, pop: 1 }); audio.play('prop', { x: e.x }); break;
      case 'jump': views[e.id].onJump(); fx.dust(e.x, 0, e.z, 4, 0.7); audio.play('jump', { x: px }); break;
      case 'land':
        views[e.id].onLand(e.speed);
        if (e.speed > 3) { audio.play('land', { x: px, power: e.speed }); fx.dust(e.x, 0, e.z, e.speed > 9 ? 9 : 5, Math.min(1.7, 0.6 + e.speed * 0.07)); }
        if (e.speed > CONFIG.character.hardLandingSpeed) { rig.shake(0.24); fx.ring(e.x, 0.03, e.z, 1.7, 0.35, '#FFF5E5', 0.2); }
        break;
      case 'dash': fx.dust(e.x, Math.max(0, e.y - 0.8), e.z, 5, 0.8); for (let i = 0; i < 5; i++) fx.streak(e.x, e.y, e.z, e.dx * 11, 0, e.dz * 11, i % 2 ? '#FFF5E5' : '#100B16'); audio.play('dash', { x: px }); break;
      case 'grab': fx.sprite(FX.BURST2, e.x, e.y + 0.3, e.z, { size: 0.9, life: 0.18, pop: 1 }); audio.play('grab', { x: px, id: rid(e.target) }); break;
      case 'struggle': if (Math.random() < 0.5) audio.play('struggle', { x: px, id: rid(e.id) }); break;
      case 'throw': fx.word(FX.YEET, e.x, e.y + 1.2, e.z, 1.7); fx.dust(C[e.id].pos.x, 0, C[e.id].pos.z, 6); audio.play('throw', { x: px }); audio.play('ouch', { id: rid(e.target), x: px }); rig.shake(0.24, e.dx, e.dz); this.g.cinema.threw(e); views[e.id].happyT = 1.2; views[e.target].onHit(5, true); break;
      case 'fall': audio.play('fall', { x: px, id: rid(e.id) }); break;
      case 'ko': {
        const v = C[e.id], by = e.by !== null ? C[e.by] : null, side = Math.max(-9, Math.min(9, e.x));
        fx.ring(side, 0.05, Math.max(-7, Math.min(7, e.z)), 2.4, 0.5, this.g.color(v.rosterId), 0.3);
        fx.sparkle(e.x, Math.max(-3, e.z > 6 ? -1.4 : -0.4), e.z, this.g.color(v.rosterId), 16);
        audio.play('ko', { x: e.x }); rig.shake(e.id === me || e.by === me ? 0.4 : 0.22);
        if (by) views[by.id].happyT = 1.6;
        ui.feed(by ? match.players[by.id] : null, match.players[v.id], by ? pick(YEET) : e.gravity ? 'had gravity issues' : pick(SELF), e.out);
        if (e.id === me && e.out && match.building) { /* the way down says it all, see Cinema.drop */ } else if (e.id === me) ui.announce(e.out ? 'YOU’RE OUT!' : e.lives === 1 ? 'LAST LIFE!' : 'BONKED!', e.out ? 1.6 : 1.2, 'pink', { side: e.out ? 'high' : 'low', prio: e.out || e.lives === 1 ? PRIO.WARNING : PRIO.KO });
        else if (e.by === me) ui.announce(pick(['K.O.!', 'SEE YA!', 'BYE-BYE!', 'PHYSICS!']), 0.95, 'yellow', { prio: PRIO.KO });
        match.plunge(e.id); if (e.out) this.g.cinema.out(e.id, e.tick);
        if (e.id === me && e.out) this.g.onHumanOut();
        break;
      }
      case 'respawn': views[e.id].reset(); fx.ring(e.x, 0.04, e.z, 1.3, 0.5, '#FFF000', 0.25); audio.play('respawn', { x: e.x }); break;
      case 'recover': views[e.id].sp.v[16] += 2.5; break;
      // --- accidents: nobody's fault, everybody's fun
      case 'stumble': audio.play('wobble', { x: px, id: rid(e.id) }); break;
      case 'trip': {
        const kerb = e.over === 'kerb';
        views[e.id].onTrip(e.dx, e.dz); fx.word(FX.OOPS, e.x, e.y + 1.9, e.z, 1.35); fx.dust(e.x, 0, e.z, 6, 1);
        fx.sprite(FX.BURST2, e.x, e.y + 0.2, e.z, { size: 0.8, life: 0.18, pop: 1 }); for (let i = 0; i < 4; i++) fx.streak(e.x, e.y + 0.3, e.z, e.dx * 9, 4, e.dz * 9);
        audio.play('trip', { x: px, id: rid(e.id) }); if (e.id === me || kerb) rig.shake(0.2, e.dx, e.dz);
        if (e.id === me) ui.announce({ kerb: 'MIND THE KERB!', cone: 'CONE: 1, YOU: 0', barrel: 'ROLL WITH IT', crate: 'WHO PUT THAT THERE?', toy: 'EXCUSE ME!' }[e.over], 0.8, 'yellow');
        break;
      }
      case 'teeter': audio.play('wobble', { x: px, id: rid(e.id) }); if (e.id === me) audio.play('ouch', { x: px, id: rid(e.id) }); break;
      case 'flap': audio.play('flap', { x: px }); for (let i = 0; i < 3; i++) fx.sprite(FX.PUFF, C[e.id].pos.x + (Math.random() - 0.5) * 0.9, C[e.id].pos.y - 0.4, C[e.id].pos.z + (Math.random() - 0.5) * 0.9, { size: 0.26, life: 0.35, vy: -3, drag: 3 }); break;
      case 'hang':
        fx.dust(e.x, 0, e.z, 4, 0.5); fx.sprite(FX.BURST2, e.x, 0.15, e.z, { size: 0.8, life: 0.18, pop: 1 }); audio.play('hang', { x: px, id: rid(e.id) });
        views[e.id].popV += 8; if (e.id === me) rig.shake(0.22); // the prompt does the talking
        break;
      case 'climb': audio.play('climb', { x: px, id: rid(e.id) }); break;
      case 'climbed': fx.dust(C[e.id].pos.x, 0, C[e.id].pos.z, 6, 0.8); views[e.id].happyT = 1; views[e.id].sp.v[16] += 3; audio.play('respawn', { x: px }); break;
      case 'stomp': {
        const kick = e.how === 'kick', mine = e.id === me || e.by === me;
        views[e.id].onStomp(); fx.word(kick ? FX.POW : FX.SQUISH, e.x, 1.1, e.z, kick ? 1.7 : 1.2); fx.ring(e.x, 0.05, e.z, 0.9, 0.25, '#FF358D', 0.2);
        views[e.by].hitStop(kick ? 70 : 45); views[e.by].happyT = 1; audio.play(kick ? 'kick' : 'stomp', { x: e.x }); audio.play('ouch', { x: e.x, id: rid(e.id) }); if (mine) rig.shake(kick ? 0.4 : 0.22);
        break;
      }
      // --- a helping hand
      case 'reach': audio.play('reach', { x: px, id: rid(e.id) }); break;
      case 'rescue': fx.sprite(FX.BURST2, e.x, 0.3, e.z, { size: 0.8, life: 0.18, pop: 1 }); audio.play('pull', { x: px, id: rid(e.id) }); break;
      case 'yank': views[e.target].sp.v[16] -= 3; views[e.id].popV += 5; audio.play('struggle', { x: px, id: rid(e.id) }); if (e.target === me) { rig.shake(0.2); ui.announce('THEY’RE PULLING!', 0.8, 'pink'); } break;
      case 'rescued': { const p = C[e.target].pos; fx.sparkle(p.x, 1.2, p.z, '#00D9FF', 12); views[e.id].happyT = views[e.target].happyT = 1.4; audio.play('rescued', { x: p.x }); break; }
      case 'overboard': fx.word(FX.OOPS, C[e.id].pos.x, 2, C[e.id].pos.z, 1.5); audio.play('trip', { x: px, id: rid(e.id) }); if (e.id === me) rig.shake(0.35, 0, 0); break;
      case 'lifted': fx.sparkle(C[e.id].pos.x, C[e.id].pos.y, C[e.id].pos.z, '#FFF000', 8); audio.play('reach', { x: px, id: rid(e.id) }); break;
      // --- the first seconds
      case 'boing': stage.arena.bumper.hit(e.x, e.z, e.power); fx.sprite(FX.BURST2, e.x, 0.7, e.z, { size: 0.8, life: 0.16, pop: 1 }); audio.play('boing', { x: px, power: e.power }); views[e.id].popV += 8; if (e.id === me) { rig.shake(0.16); ui.announce('BOING!', 0.6, 'pink'); } break;
      case 'bumperLeak': audio.play('leak'); ui.announce('BUMPERS LEAKING!', match.sim.cfg.bumper.notice, 'yellow', { note: true, prio: PRIO.WARNING }); break; // not a simulation event: Match sees it coming
      case 'bumperPop': audio.play('deflate'); break; // said already, and gravity wants the floor
      case 'swallow': fx.sprite(FX.BURST2, e.x, 1.5, e.z, { size: 1.1, life: 0.18, pop: 1 }); audio.play('gulp', { x: e.x }); break;
      // --- the roof
      case 'crumbleWarn': if (!match.crumbled) { match.crumbled = true; if (!match.sim.boss?.breaks || match.sim.suddenDeath) ui.announce('THE ROOF IS FALLING APART!', 1.8, 'pink', { note: true, prio: PRIO.WARNING }); /* the boss has already said so */ } audio.play('crack', { x: (e.x0 + e.x1) / 2 }); rig.shake(0.22); break;
      case 'crumble': audio.play('crumble', { x: (e.x0 + e.x1) / 2 }); rig.shake(0.7); break;
      case 'moment': match.story.push({ ...e, t: match.clock }); if (ui.moment(e, match)) audio.play('moment', { kind: e.kind, chain: e.chain }); break;
      case 'slip': if (e.why === 'slip') audio.play('slip', { x: px, id: rid(e.id) }); break;
      case 'gravityWarn': ui.gravityWarn(e.kind, GRAVITY_INFO[e.kind], e.dir); this.warned = 0; audio.play('warn', { n: 0 }); break;
      case 'gravityStart': {
        const i = GRAVITY_INFO[e.kind];
        audio.play({ low: 'gravLow', heavy: 'gravHeavy', side: 'gravSide', pulse: 'gravPulse', flip: 'gravFlip', hole: 'gravHole' }[e.kind], { x: e.kind === 'pulse' ? e.point.x : 0, dx: e.dir.x });
        if (e.kind === 'pulse') { fx.ring(e.point.x, 0.06, e.point.z, 10, 0.75, i.color, 0.35); fx.ring(e.point.x, 0.6, e.point.z, 7.5, 0.6, '#FFF5E5', 0.12); fx.dust(e.point.x, 0, e.point.z, 14, 2.2); fx.sprite(FX.BURST, e.point.x, 0.8, e.point.z, { size: 4, life: 0.3, pop: 1 }); rig.shake(0.55); }
        if (e.kind === 'flip') { rig.shake(0.3); for (const c of C) if (c.active) { fx.dust(c.pos.x, 0, c.pos.z, 7, 1.1); for (let i = 0; i < 4; i++) fx.streak(c.pos.x, c.pos.y, c.pos.z, 0, 12, 0, i % 2 ? '#FFF000' : '#100B16'); views[c.id].popV += 9; } }
        if (e.kind === 'hole') { rig.shake(0.4); fx.ring(e.point.x, 0.06, e.point.z, 5, 0.6, '#FFF5E5', 0.25); }
        if (e.kind === 'heavy') { rig.shake(0.35); for (const v of views) v.onLand(12); }
        ui.gravityActive(e.kind, i, e.duration);
        break;
      }
      case 'gravityEnd': ui.gravityEnd(); if (e.kind === 'flip') audio.play('gravDrop'); else if (e.kind === 'hole') audio.play('holeEnd'); else if (e.kind !== 'pulse') audio.play('gravEnd'); break;
      case 'count': ui.announce(String(e.n), 0.8, 'yellow', { big: true, prio: PRIO.RULES }); audio.play('count'); break;
      case 'fight': ui.announce('FIGHT!', 0.9, 'pink', { big: true, prio: PRIO.RULES }); audio.play('go'); break;
      case 'grudge': ui.announce(`${match.players[e.id].name.toUpperCase()} ${match.building.grudge}`, 1.7, 'pink', { note: true, prio: PRIO.WARNING }); audio.play(match.sim.boss.breaks ? 'stomp' : 'gravSide'); rig.shake(0.3); break;
      case 'timeTick': audio.play('tick'); break;
      case 'suddenDeath': ui.announce('SUDDEN DEATH!', 1.8, 'pink', { big: true, prio: PRIO.RULES }); audio.play('gravHeavy'); break;
      case 'tilt': ui.announce('THE ROOF IS TILTING!', 1.8, 'yellow', { note: true, prio: PRIO.WARNING }); audio.play('gravSide'); break;
      case 'matchEnd': this.g.onMatchEnd(e.winner, e.tick); break;
    }
  }
}
