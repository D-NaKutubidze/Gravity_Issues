/**
 * Career mode: one building after the other, each higher than the last and each
 * with a rule of its own. Data only. The simulation reads `arena` and `rules`,
 * the renderer reads `arena`, `height` and `theme`, the screens read the words.
 *
 * A layout has the same shape as ARENA. Half extents are whole slabs (3 by 2.8 m),
 * because that is how a roof breaks.
 */
const SLAB = { slabX: 3, slabZ: 2.8, fallY: -0.7, killY: -9 };

/** Four corners of a square, everybody looking at the middle. */
const corners = (x, z) => [{ x: -x, z }, { x, z: -z }, { x, z }, { x: -x, z: -z }];

export const BUILDINGS = [
  {
    id: 'garage', name: 'CAR PARK', height: 18, theme: 'garage',
    rule: 'The bumpers stay up. Most of the time.',
    intro: 'The bumpers bring you back. Until they don’t.',
    bots: ['easy'], prefer: ['bubble', 'zip'],
    rules: { match: { duration: 60, lives: 2 }, gravity: { kinds: [] }, bumper: { until: 34 }, crumble: { startAt: -1, duelFrom: 1e9 } },
    arena: {
      ...SLAB, halfX: 9, halfZ: 7, strips: 6,
      solids: [
        { id: 'booth', x: -7.2, y: 1.05, z: -5.7, hx: 1.15, hy: 1.05, hz: 0.95 },
        { id: 'car', x: 6.4, y: 0.6, z: -4.9, hx: 1.65, hy: 0.6, hz: 0.85 },
      ],
      barriers: [{ x: 0.6, z: -6.86, hx: 2.6, hy: 0.24, hz: 0.14 }, { x: -8.86, z: 1.4, hx: 0.14, hy: 0.24, hz: 2.0 }],
      props: [
        { type: 'cone', x: -5.6, z: 5.4 }, { type: 'cone', x: -2.4, z: 5.9 }, { type: 'cone', x: 2.4, z: 5.9 }, { type: 'cone', x: 5.6, z: 5.4 }, { type: 'cone', x: 7.8, z: 0.4 }, { type: 'cone', x: -7.6, z: -2.6 },
        { type: 'barrel', x: 7.6, z: 5.9 }, { type: 'barrel', x: -7.6, z: 5.8 }, { type: 'crate', x: -4.9, z: -5.9 },
      ],
      starts: corners(3.6, 1.6),
      respawns: [{ x: 0, z: 0 }, { x: -4, z: 2.5 }, { x: 4, z: 2.5 }, { x: 3, z: -2 }, { x: -4, z: -2.5 }, { x: 0, z: 3.2 }],
    },
    goals: [
      { id: 'win', text: 'Win on the roof' },
      { id: 'clean', text: 'Win without falling' },
      { id: 'boing', text: 'Bounce a toy off the bumpers 4 times', count: 4 },
    ],
    gloves: { id: 'hazard', name: 'HAZARD GLOVES' },
  },
  {
    id: 'hotel', name: 'GRAND HOTEL', height: 42, theme: 'hotel',
    rule: 'Low gravity. Everything floats.',
    intro: 'Gravity checks out every few seconds.',
    bots: ['normal', 'easy'], prefer: ['zip', 'bonk', 'bubble'],
    rules: { match: { duration: 75, lives: 2 }, gravity: { kinds: ['low'], minInterval: 13, maxInterval: 16, minDuration: 7.5, maxDuration: 9.5 }, crumble: { startAt: -1, duelFrom: 1e9 } },
    arena: {
      ...SLAB, halfX: 9, halfZ: 7, strips: 6,
      solids: [
        { id: 'penthouse', x: -6.9, y: 1.2, z: -5.5, hx: 1.7, hy: 1.2, hz: 1.15 },
        { id: 'palm', x: 7.7, y: 0.4, z: -5.7, hx: 0.6, hy: 0.4, hz: 0.6 },
        { id: 'palm', x: 7.7, y: 0.4, z: 5.7, hx: 0.6, hy: 0.4, hz: 0.6 },
      ],
      barriers: [{ x: 1.6, z: -6.86, hx: 2.6, hy: 0.24, hz: 0.14 }, { x: 8.86, z: 0, hx: 0.14, hy: 0.24, hz: 1.9 }, { x: -4.4, z: 6.86, hx: 2.2, hy: 0.2, hz: 0.14 }],
      props: [
        { type: 'crate', x: -4.4, z: -5.9 }, { type: 'crate', x: -3.6, z: -5.6 }, { type: 'crate', x: -4.0, z: -5.0 }, { type: 'crate', x: 5.9, z: -5.8 },
        { type: 'barrel', x: -7.9, z: 5.6 }, { type: 'barrel', x: 5.6, z: 5.9 },
      ],
      starts: [{ x: 0, z: 3 }, { x: -4, z: -2 }, { x: 4, z: -2 }, { x: 0, z: -3.4 }],
      respawns: [{ x: 0, z: 0 }, { x: -4, z: 2.5 }, { x: 4, z: 2.5 }, { x: 4, z: -2.5 }, { x: -4, z: -2.5 }, { x: 0, z: 3.2 }, { x: 0, z: -3.2 }],
    },
    goals: [
      { id: 'win', text: 'Win on the roof' },
      { id: 'clean', text: 'Win without falling' },
      { id: 'lowko', text: 'Knock a toy off in low gravity', count: 1 },
    ],
    gloves: { id: 'velvet', name: 'HOTEL GLOVES' },
  },
  {
    id: 'cinema', name: 'MOVIE PALACE', height: 66, theme: 'cinema',
    rule: 'Heavy gravity on a narrow roof.',
    intro: 'Small roof. Heavy toys. Long way down.',
    bots: ['normal', 'normal', 'easy'], prefer: ['bruiser', 'zip', 'bubble', 'bonk'],
    rules: { match: { duration: 90, lives: 3 }, gravity: { kinds: ['heavy'], minInterval: 13, maxInterval: 17, minDuration: 6.5, maxDuration: 8.5 }, crumble: { startAt: -1, duelFrom: 1e9 } },
    arena: {
      ...SLAB, halfX: 6, halfZ: 7, strips: 4,
      solids: [
        { id: 'popcorn', x: -4.7, y: 0.95, z: -5.6, hx: 0.8, hy: 0.95, hz: 0.8 },
        { id: 'projector', x: 4.6, y: 0.5, z: -5.9, hx: 0.95, hy: 0.5, hz: 0.6 },
      ],
      barriers: [{ x: 0, z: -6.86, hx: 2.2, hy: 0.24, hz: 0.14 }, { x: -5.86, z: 1.2, hx: 0.14, hy: 0.24, hz: 1.7 }],
      props: [
        { type: 'barrel', x: 5.0, z: 5.9 }, { type: 'barrel', x: 4.2, z: 6.1 }, { type: 'crate', x: -5.1, z: 5.8 }, { type: 'crate', x: -4.3, z: 6.0 }, { type: 'cone', x: 5.2, z: -3.6 }, { type: 'cone', x: -5.1, z: -3.6 },
      ],
      starts: corners(3.2, 2.8),
      respawns: [{ x: 0, z: 0 }, { x: -3, z: 2.8 }, { x: 3, z: 2.8 }, { x: 3, z: -2.8 }, { x: -3, z: -2.8 }, { x: 0, z: 4 }],
    },
    goals: [
      { id: 'win', text: 'Win on the roof' },
      { id: 'spare', text: 'Win with 2 lives left' },
      { id: 'throwko', text: 'Throw a toy off the roof', count: 1 },
    ],
    gloves: { id: 'gold', name: 'GOLDEN GLOVES' },
  },
  {
    id: 'office', name: 'HEAD OFFICE', height: 90, theme: 'office',
    rule: 'Boss fight on a floor that tilts.',
    intro: 'Every time the boss falls, the office tilts.',
    grudge: 'TILTS THE OFFICE!',
    bots: ['normal', 'easy'], prefer: ['zip', 'bruiser', 'bubble', 'bonk'], // the first one is the boss; plays the player that toy, somebody else runs the place today
    rules: {
      match: { duration: 100, lives: 3 }, gravity: { kinds: ['side'], minInterval: 14, maxInterval: 18, minDuration: 6, maxDuration: 8 }, crumble: { startAt: -1, duelFrom: 1e9 },
      boss: { slot: 1, lives: 4, haste: 0.5 },
    },
    arena: {
      ...SLAB, halfX: 9, halfZ: 7, strips: 6,
      solids: [
        { id: 'desk', x: -4.3, y: 0.42, z: 0.9, hx: 0.62, hy: 0.42, hz: 1.15 }, // something to hold on to when the floor goes the other way
        { id: 'desk', x: 4.3, y: 0.42, z: -0.9, hx: 0.62, hy: 0.42, hz: 1.15 },
        { id: 'cooler', x: -7.7, y: 1.05, z: -5.9, hx: 0.55, hy: 1.05, hz: 0.55 },
        { id: 'copier', x: 7.2, y: 0.62, z: -5.8, hx: 1.0, hy: 0.62, hz: 0.75 },
      ],
      barriers: [{ x: -0.6, z: -6.86, hx: 2.6, hy: 0.24, hz: 0.14 }, { x: -8.86, z: 2.4, hx: 0.14, hy: 0.24, hz: 1.9 }, { x: 8.86, z: 2.4, hx: 0.14, hy: 0.24, hz: 1.9 }],
      props: [
        { type: 'crate', x: -6.4, z: -5.8 }, { type: 'crate', x: -5.6, z: -5.4 }, { type: 'crate', x: 5.4, z: -5.9 }, { type: 'crate', x: 7.6, z: 5.7 }, { type: 'crate', x: 6.8, z: 6.0 },
        { type: 'barrel', x: -7.9, z: -4.6 }, { type: 'barrel', x: -7.7, z: 5.8 },
      ],
      starts: [{ x: 0, z: 3.4 }, { x: -2.3, z: -2.8 }, { x: 5.6, z: 3.2 }, { x: -5.6, z: -2.8 }],
      respawns: [{ x: 0, z: 0 }, { x: -2, z: 3.6 }, { x: 2, z: 3.6 }, { x: 2, z: -3.6 }, { x: -2, z: -3.6 }, { x: 6.4, z: 2.4 }, { x: -6.4, z: -2.2 }],
    },
    goals: [
      { id: 'win', text: 'Beat the boss' },
      { id: 'spare', text: 'Win with 2 lives left' },
      { id: 'sideko', text: 'Knock 2 toys off while the floor tilts', count: 2 },
    ],
    gloves: { id: 'suit', name: 'BOSS GLOVES' },
  },
  {
    id: 'site', name: 'SKY SITE', height: 120, theme: 'site',
    rule: 'Not finished yet. It falls apart.',
    intro: 'This roof was built on a Friday.',
    bots: ['normal', 'normal', 'easy'], prefer: ['bruiser', 'zip', 'bubble'],
    rules: { match: { duration: 90, lives: 3 }, gravity: { kinds: [] }, crumble: { startAt: 78, duelFrom: 1e9, interval: 9.5, even: 5 } },
    arena: {
      ...SLAB, halfX: 9, halfZ: 7, strips: 6,
      solids: [
        { id: 'mixer', x: -7.1, y: 0.8, z: -5.2, hx: 0.95, hy: 0.8, hz: 0.75 },
        { id: 'loo', x: 7.6, y: 1.2, z: -5.7, hx: 0.65, hy: 1.2, hz: 0.65 },
        { id: 'beams', x: 1.2, y: 0.28, z: -2.2, hx: 1.7, hy: 0.28, hz: 0.42 }, // low enough to trip over, in the part that stays longest
      ],
      barriers: [{ x: -2.6, z: 6.86, hx: 2.4, hy: 0.24, hz: 0.14 }, { x: 8.86, z: 1.6, hx: 0.14, hy: 0.24, hz: 2.2 }],
      props: [
        { type: 'cone', x: -7.6, z: 5.6 }, { type: 'cone', x: -3.2, z: -6.0 }, { type: 'cone', x: 4.2, z: 6.1 }, { type: 'cone', x: 7.9, z: -3.4 }, { type: 'cone', x: -8.0, z: -0.6 },
        { type: 'crate', x: 6.9, z: 5.7 }, { type: 'crate', x: 7.6, z: 5.2 }, { type: 'barrel', x: 5.9, z: -5.9 }, { type: 'barrel', x: -5.4, z: -5.8 },
      ],
      starts: corners(3.6, 2.9),
      respawns: [{ x: 0, z: 0.6 }, { x: 3.6, z: 2.4 }, { x: -3.6, z: 2.4 }, { x: 4.4, z: -2.8 }, { x: -3.2, z: -2.6 }, { x: 0, z: 3.4 }],
    },
    goals: [
      { id: 'win', text: 'Win on the roof' },
      { id: 'spare', text: 'Win with 2 lives left' },
      { id: 'ruinko', text: '2 K.O.s after the third break', count: 2 },
    ],
    gloves: { id: 'steel', name: 'BUILDER GLOVES' },
  },
  {
    id: 'lab', name: 'MAD LAB', height: 160, theme: 'lab',
    rule: 'Black holes. On purpose.',
    intro: 'Days without a black hole: 0.',
    bots: ['normal', 'normal', 'normal'], prefer: ['bubble', 'zip', 'bruiser'],
    rules: { match: { duration: 90, lives: 3 }, gravity: { kinds: ['hole'], firstMin: 9, firstMax: 11, minInterval: 12, maxInterval: 15 }, crumble: { startAt: -1, duelFrom: 1e9 } },
    arena: {
      ...SLAB, halfX: 7.5, halfZ: 7, strips: 4,
      solids: [
        { id: 'tank', x: -5.9, y: 1.3, z: -5.4, hx: 0.85, hy: 1.3, hz: 0.85 },
        { id: 'coil', x: 6.1, y: 1.4, z: -5.6, hx: 0.6, hy: 1.4, hz: 0.6 },
        { id: 'console', x: -3.9, y: 0.5, z: 1.4, hx: 0.5, hy: 0.5, hz: 1.1 }, // these two are for holding on
        { id: 'console', x: 3.9, y: 0.5, z: -0.6, hx: 0.5, hy: 0.5, hz: 1.1 },
      ],
      barriers: [{ x: 0.2, z: -6.86, hx: 2.4, hy: 0.24, hz: 0.14 }],
      props: [
        { type: 'barrel', x: -6.6, z: -3.9 }, { type: 'barrel', x: -4.4, z: -5.9 }, { type: 'barrel', x: 6.6, z: 5.8 }, { type: 'barrel', x: 5.8, z: 6.1 },
        { type: 'crate', x: -6.5, z: 5.7 }, { type: 'crate', x: 4.6, z: -6.0 }, { type: 'crate', x: 6.6, z: -3.9 },
      ],
      starts: corners(2.4, 3.6),
      respawns: [{ x: 0, z: 0 }, { x: 2.2, z: 3.4 }, { x: -2.2, z: 3.8 }, { x: 2.0, z: -3.6 }, { x: -2.2, z: -3.2 }],
    },
    goals: [
      { id: 'win', text: 'Win on the roof' },
      { id: 'spare', text: 'Win with 2 lives left' },
      { id: 'holeko', text: 'Feed 2 toys to a black hole', count: 2 },
    ],
    gloves: { id: 'toxic', name: 'TOXIC GLOVES' },
  },
  {
    id: 'hq', name: 'SQUADPLAYZ HQ', height: 220, theme: 'hq',
    rule: 'The big boss, and every gravity there is.',
    intro: 'When the big boss falls, a piece of the roof goes too.',
    grudge: 'BREAKS THE ROOF!',
    bots: ['normal', 'normal', 'easy'], prefer: ['bruiser', 'zip', 'bubble', 'bonk'],
    rules: {
      match: { duration: 120, lives: 3 }, gravity: { minInterval: 13, maxInterval: 17 }, crumble: { startAt: -1, duelFrom: 1e9 },
      boss: { slot: 1, lives: 5, haste: 0.7, breaks: true },
    },
    arena: {
      ...SLAB, halfX: 9, halfZ: 7, strips: 6,
      solids: [
        { id: 'glove', x: -7.2, y: 1.2, z: -5.3, hx: 0.75, hy: 1.2, hz: 0.75 },
        { id: 'glove', x: 7.2, y: 1.2, z: -5.3, hx: 0.75, hy: 1.2, hz: 0.75 },
        { id: 'throne', x: 0, y: 1.0, z: -5.5, hx: 0.85, hy: 1.0, hz: 0.7 },
      ],
      barriers: [],
      props: [
        { type: 'crate', x: -7.4, z: 5.6 }, { type: 'crate', x: -6.7, z: 5.9 }, { type: 'crate', x: 7.4, z: 5.6 }, { type: 'barrel', x: 6.5, z: 6.0 },
        { type: 'barrel', x: -5.5, z: -6.0 }, { type: 'barrel', x: 5.5, z: -6.0 }, { type: 'crate', x: 3.2, z: -6.1 }, { type: 'crate', x: -3.2, z: -6.1 },
      ],
      starts: [{ x: 0, z: 3.6 }, { x: -2.3, z: -2.9 }, { x: 5.4, z: 0.6 }, { x: -5.4, z: 0.6 }],
      respawns: [{ x: 0, z: 0 }, { x: -3, z: 2.6 }, { x: 3, z: 2.6 }, { x: 3, z: -2.4 }, { x: -3, z: -2.4 }, { x: 0, z: 3.2 }],
    },
    goals: [
      { id: 'win', text: 'Beat the big boss' },
      { id: 'spare', text: 'Win with 2 lives left' },
      { id: 'kindko', text: 'K.O.s in 3 kinds of gravity', count: 3 },
    ],
    gloves: { id: 'champ', name: 'CHAMPION GLOVES' },
  },
];

export const buildingOf = (id) => BUILDINGS.find((b) => b.id === id) ?? null;

/** Who is waiting up there, in the order of `bots`: the building's favourites first, never the toy the player has picked. */
export function castOf(building, human, roster) {
  const rest = [...building.prefer, ...roster.map((r) => r.id)].filter((id, i, a) => id !== human && a.indexOf(id) === i);
  return rest.slice(0, building.bots.length);
}
