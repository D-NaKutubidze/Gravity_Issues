/** Names, colours and one-line stories for what src/sim/Moments.js detects. A is whose moment it is, B the other half. */
export const MOMENTS = {
  REVENGE:   { name: 'REVENGE!', color: '#FF358D', rank: 3, say: { even: 'A got even with B' } },
  DOUBLE:    { name: 'DOUBLE KO!', color: '#FFF000', rank: 5, say: { both: 'A cleared two at once', mutual: 'A and B took each other along' } },
  BETRAYAL:  { name: 'BETRAYAL!', color: '#C58BFF', rank: 6, say: { yank: 'A pulled B down by the helping hand', drop: 'A let go of B. On purpose', ungrateful: 'B had only just saved A' } },
  DENIED:    { name: 'DENIED!', color: '#FF7847', rank: 2, say: { climb: 'B was almost back up', rescue: 'A broke up the rescue of B', air: 'A swatted B out of the air' } },
  NOT_TODAY: { name: 'NOT TODAY!', color: '#00D9FF', rank: 4, say: { reach: 'A caught the edge with one hand', grip: 'A had no grip left. None', hand: 'A came back on one hand', gravity: 'Gravity changed its mind about A', air: 'A came back from over the street', rescue: 'B pulled A up' } },
  KARMA:     { name: 'KARMA!', color: '#B6FF3D', rank: 5, say: { pry: 'A had just picked B off the edge', kick: 'A had just kicked B off the edge', betray: 'A had just betrayed B' } },
};

/** The story in words. `name` turns a slot into (escaped) markup. */
export function tell(m, name) {
  const t = MOMENTS[m.kind]?.say[m.how] ?? '';
  return t.replace(/\b[AB]\b/g, (k) => (k === 'A' ? name(m.id) : m.other === null || m.other === undefined ? 'somebody' : name(m.other)));
}

/** The best of a match, in the order it happened: rare things first, and the player's own. */
export function highlights(story, me, n = 4) {
  const seen = {};
  return story.map((m, i) => { seen[m.kind] = (seen[m.kind] ?? 0) + 1; return { m, i, score: MOMENTS[m.kind].rank + (m.id === me || m.other === me ? 2.5 : 0) + (m.chain - 1) * 1.5 - (seen[m.kind] - 1) * 2 }; })
    .sort((a, b) => b.score - a.score || a.i - b.i).slice(0, n).sort((a, b) => a.i - b.i).map((x) => x.m);
}
