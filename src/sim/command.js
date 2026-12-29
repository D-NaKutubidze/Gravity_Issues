/**
 * The only thing that ever drives a character. Humans, bots and (later) remote
 * players all produce this structure once per simulation tick.
 */
export const BTN = { JUMP: 1, LIGHT: 2, HEAVY: 4, GRAB: 8, DASH: 16, BLOCK: 32 };

/** mx/mz: world-space move vector (length <= 1). aim: world yaw in radians or null. */
export function makeCommand() {
  return { mx: 0, mz: 0, aim: null, buttons: 0 };
}

export const NULL_COMMAND = Object.freeze(makeCommand());

/** Clamp untrusted input. A server would call this on everything it receives. */
export function sanitizeCommand(out, cmd) {
  let { mx, mz } = cmd;
  if (!Number.isFinite(mx)) mx = 0;
  if (!Number.isFinite(mz)) mz = 0;
  const l = Math.hypot(mx, mz);
  if (l > 1) { mx /= l; mz /= l; }
  out.mx = mx; out.mz = mz;
  out.aim = Number.isFinite(cmd.aim) ? cmd.aim : null;
  out.buttons = cmd.buttons & 63;
  return out;
}
