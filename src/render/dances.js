/**
 * How each toy celebrates. Pure functions of time, so they look the same in a
 * match, on the select screen and on the podium.
 *
 * `d.gun(part, x, y, z)` places a glove or shoe, `d.T` holds the torso targets and
 * `d.move` moves the whole toy: hop (up), x (sideways) and yaw (a turn on the spot).
 */
const PI = Math.PI;
const step = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

export const DANCES = {
  /** Cannot believe it. Then believes it far too much. */
  bonk(t, { T, gun, move, part: P }) {
    if (t < 0.95) {
      const s = Math.sin(t * 43) * 0.02;
      gun(P.GL, -0.33 + s, 0.3, 0.46); gun(P.GR, 0.33 + s, 0.3, 0.46);
      T[P.TWIST] = t < 0.45 ? 0.6 : -0.6; T[P.SQUASH] = -0.1; T[P.PITCH] = -0.05; move.stiff = 420;
      return 'surprised';
    }
    const u = (t - 0.95) / 0.46, n = Math.floor(u) % 5, q = u % 1, h = Math.sin(q * PI), spin = n === 4;
    const w = t * 25;
    move.hop = h * (spin ? 0.95 : 0.5); if (spin) move.yaw = step(0, 1, q) * PI * 2;
    gun(P.GL, -0.56 + Math.sin(w) * 0.13, 0.84 + Math.cos(w) * 0.16, 0.14); gun(P.GR, 0.56 + Math.sin(w + 1) * 0.13, 0.84 + Math.cos(w + 2) * 0.16, 0.14);
    gun(P.FL, -0.2 - h * 0.18, -0.6 + h * 0.14, h * (n % 2 ? 0.3 : -0.26)); gun(P.FR, 0.2 + h * 0.18, -0.6 + h * 0.14, h * (n % 2 ? -0.26 : 0.3));
    T[P.SQUASH] = h * 0.24 - 0.16; T[P.ROLL] = spin ? 0 : (n % 2 ? 0.24 : -0.24) * h; move.stiff = 420;
    return spin ? 'scared' : 'victorious';
  },

  /** Stomp. Biceps. Side chest. Drum solo on own chest. */
  bruiser(t, { T, gun, move, part: P }) {
    const q = t % 3.9, shake = Math.sin(t * 60) * 0.012;
    move.stiff = 420;
    if (q < 0.55) {
      const up = step(0, 0.26, q) * (1 - step(0.3, 0.38, q));
      gun(P.GL, -0.56, -0.02, 0.4); gun(P.GR, 0.56, -0.02, 0.4); gun(P.FR, 0.26, -0.6 + up * 0.42, up * 0.3); gun(P.FL, -0.26, -0.6, 0);
      T[P.ROLL] = up * 0.26; T[P.SQUASH] = q > 0.36 ? -0.24 : 0.06; T[P.PITCH] = 0.12; move.stiff = 700;
      return 'angry';
    }
    gun(P.FL, -0.3, -0.6, 0.06); gun(P.FR, 0.3, -0.6, -0.04);
    if (q < 1.65) { // both arms up, and hold it for the photographers
      const k = Math.sin((q - 0.55) * 9) * 0.06;
      gun(P.GL, -0.66 + shake, 0.62 + k, 0.08); gun(P.GR, 0.66 + shake, 0.62 + k, 0.08); T[P.GS_L] = T[P.GS_R] = 1.42 + k;
      T[P.TWIST] = q < 1.1 ? 0.32 : -0.32; T[P.SQUASH] = 0.1 + k * 0.5; T[P.PITCH] = -0.1;
      return q < 1.1 ? 'confident' : 'strain';
    }
    if (q < 2.65) {
      gun(P.GL, -0.14 + shake, -0.32, 0.56); gun(P.GR, 0.42 + shake, -0.24, 0.42); T[P.GS_L] = 1.35; T[P.GS_R] = 1.25;
      T[P.TWIST] = -0.4; T[P.ROLL] = 0.12; T[P.SQUASH] = -0.1 + shake; T[P.PITCH] = 0.14;
      return 'strain';
    }
    const s = Math.sin(t * 24);
    gun(P.GL, -0.32 - Math.max(0, s) * 0.2, -0.2, 0.42 + Math.max(0, s) * 0.34); gun(P.GR, 0.32 + Math.max(0, -s) * 0.2, -0.2, 0.42 + Math.max(0, -s) * 0.34);
    T[P.PITCH] = -0.24; T[P.SQUASH] = 0.06 + Math.abs(s) * 0.07; T[P.TWIST] = s * 0.12; move.stiff = 1100; T[P.GS_L] = T[P.GS_R] = 1.2;
    return 'angry';
  },

  /** A pirouette, a kiss for the fans, and hugs for everybody within reach. */
  bubble(t, { T, gun, move, part: P }) {
    const q = t % 3.7;
    if (q < 1.35) {
      const k = step(0, 1.35, q), up = Math.sin(k * PI);
      move.yaw = k * PI * 4; move.hop = up * 0.16; move.stiff = 420;
      gun(P.GL, -0.74 + up * 0.36, 0.2 + up * 0.76, 0.06); gun(P.GR, 0.74 - up * 0.36, 0.2 + up * 0.76, 0.06);
      gun(P.FL, -0.1, -0.64, 0); gun(P.FR, 0.24, -0.6 + up * 0.3, up * 0.16); T[P.SQUASH] = up * 0.2;
      return 'victorious';
    }
    if (q < 2.3) {
      const out = step(1.75, 1.92, q);
      gun(P.GR, 0.1 + out * 0.56, 0.02 + out * 0.2, 0.58 + out * 0.3); gun(P.GL, -0.56, -0.2, 0.12); gun(P.FL, -0.2, -0.6, 0); gun(P.FR, 0.24, -0.6 + out * 0.2, -out * 0.36);
      T[P.PITCH] = out * 0.24; T[P.ROLL] = 0.14 - out * 0.24; T[P.TWIST] = -0.06 + out * 0.2; T[P.SQUASH] = out ? 0.08 : -0.1; T[P.GS_R] = 1 + out * 0.2; move.stiff = 640;
      return out ? 'victorious' : 'neutral';
    }
    const b = (q - 2.3) / 0.7 * PI, h = Math.abs(Math.sin(b * 1.5)), s = Math.sin(b * 0.75 * 2);
    const hug = step(3.1, 3.3, q) * (1 - step(3.55, 3.7, q));
    move.hop = h * 0.2 * (1 - hug); move.stiff = 420;
    gun(P.GL, -0.72 + hug * 0.52, 0.3 + s * 0.1 - hug * 0.24, 0.34 + hug * 0.16); gun(P.GR, 0.72 - hug * 0.52, 0.3 - s * 0.1 - hug * 0.24, 0.34 + hug * 0.16);
    gun(P.FL, -0.24, -0.6 + h * 0.1, 0); gun(P.FR, 0.24, -0.6 + h * 0.1, 0);
    T[P.ROLL] = s * 0.2 * (1 - hug); T[P.SQUASH] = h * 0.14 - 0.08 - hug * 0.14; T[P.TWIST] = hug * Math.sin(t * 9) * 0.3;
    return 'victorious';
  },

  /** A sprint to nowhere, a moonwalk, and a wagging finger. Too slow, big guy. */
  zip(t, { T, gun, move, part: P }) {
    const q = t % 4.3;
    if (q < 0.7) {
      const w = q * 38, s = Math.sin(w), k = Math.cos(w);
      gun(P.FL, -0.16, -0.56 + Math.max(0, k) * 0.26, s * 0.5); gun(P.FR, 0.16, -0.56 + Math.max(0, -k) * 0.26, -s * 0.5);
      gun(P.GL, -0.48, 0.04, -s * 0.55); gun(P.GR, 0.48, 0.04, s * 0.55); T[P.PITCH] = 0.34; T[P.BOB] = Math.abs(k) * 0.08; move.stiff = 1100;
      return 'confident';
    }
    if (q < 0.95) { gun(P.FL, -0.2, -0.56, 0.5); gun(P.FR, 0.2, -0.56, 0.42); gun(P.GL, -0.66, 0.3, 0); gun(P.GR, 0.66, 0.3, 0); T[P.PITCH] = -0.4; T[P.SQUASH] = -0.12; move.stiff = 700; return 'surprised'; }
    if (q < 2.45) { // profile to the camera, walking one way and leaving the other
      const k = (q - 0.95) / 1.5, w = k * PI * 5, s = Math.sin(w);
      move.yaw = step(0, 0.14, k) * PI * 0.44; move.x = -step(0.04, 1, k) * 0.95;
      gun(P.FL, -0.15, s > 0 ? -0.6 : -0.52, s * 0.34); gun(P.FR, 0.15, s > 0 ? -0.52 : -0.6, -s * 0.34);
      gun(P.GL, -0.5, -0.12, s * 0.22); gun(P.GR, 0.5, -0.12, -s * 0.22); T[P.PITCH] = 0.16; T[P.BOB] = Math.abs(s) * 0.03; move.stiff = 640;
      return 'confident';
    }
    if (q < 2.95) { const k = step(2.45, 2.95, q), h = Math.sin(k * PI); move.yaw = PI * 0.44 + k * PI * 1.56; move.x = -0.95 * (1 - k); move.hop = h * 0.5; move.stiff = 640; gun(P.GL, -0.3, 0.3, 0.3); gun(P.GR, 0.3, 0.3, 0.3); gun(P.FL, -0.12, -0.52, 0); gun(P.FR, 0.12, -0.52, 0); T[P.SQUASH] = h * 0.2; return 'confident'; }
    const wag = Math.sin(q * 13), tap = Math.max(0, Math.sin(q * 16));
    gun(P.GR, 0.68 + wag * 0.17, 0.5, 0.3); gun(P.GL, -0.5, -0.24, 0.1); gun(P.FL, -0.22, -0.6, 0.02); gun(P.FR, 0.3, -0.6 + tap * 0.09, 0.2);
    T[P.ROLL] = -0.16 + wag * 0.03; T[P.TWIST] = -0.14 - wag * 0.07; T[P.PITCH] = -0.08; T[P.GS_R] = 1.15; move.stiff = 700;
    return 'confident';
  },
};
