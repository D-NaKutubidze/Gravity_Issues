/**
 * Central balancing file. Everything here is read live by the simulation,
 * so the F3 debug panel can change values while a match is running.
 * Units: metres, seconds, kilograms, radians.
 */
export const CONFIG = {
  physics: {
    dt: 1 / 60,
    maxCatchUpSteps: 8,
    gravity: -18,
  },

  character: {
    height: 1.6,
    radius: 0.44,
    mass: 65,
    maxSpeed: 6.5,
    sprintSpeed: 9,
    groundAccel: 30,
    groundDecel: 34,
    airControl: 0.3,
    airDrag: 1.5,
    jumpVelocity: 7.5,
    jumpAnticipation: 0.05,
    coyoteTime: 0.1,
    jumpBuffer: 0.12,
    turnRate: 13,
    leanAmount: 0.3,
    uprightGain: 13,
    uprightStrength: 24,
    staggerDecel: 11,
    hardLandingSpeed: 13,
  },

  balance: {
    max: 100,
    regenDelay: 2.5,
    regenRate: 9,
    /** Extra knockback multiplier at zero balance (1 + this). */
    lowBalanceKnockback: 1.2,
    /** Extra stagger duration multiplier at zero balance (1 + this). */
    lowBalanceStagger: 0.8,
  },

  stamina: {
    max: 100,
    regenDelay: 0.6,
    regenRate: 26,
    blockDrain: 20,
    sprintDrain: 14,
    dashCost: 22,
    heavyCost: 12,
  },

  combat: {
    knockbackMultiplier: 1,
    punchStrength: 1,
    light: {
      windup: 0.07, active: 0.1, recovery: 0.15,
      range: 1.0, radius: 0.42,
      speed: 2.9, lift: 0.7, damage: 7, stagger: 0.24, lunge: 2.0, blockCost: 11,
    },
    /** Third hit of the light combo. */
    finisher: {
      windup: 0.12, active: 0.1, recovery: 0.32,
      range: 1.1, radius: 0.46,
      speed: 5.4, lift: 2.0, damage: 11, stagger: 0.42, lunge: 3.0, blockCost: 18,
    },
    heavy: {
      windup: 0.35, active: 0.12, recovery: 0.55,
      range: 1.25, radius: 0.54,
      speed: 6.4, lift: 3.2, damage: 20, stagger: 0.6, lunge: 4.6, blockCost: 38,
    },
    comboWindow: 0.5,
    /** For whoever hangs from the edge: loosen one hand, or a kick. */
    pry: { windup: 0.13, active: 0.1, recovery: 0.24, range: 1.5, radius: 0.4, lunge: 0.4 },
    kick: { windup: 0.28, active: 0.12, recovery: 0.42, range: 1.5, radius: 0.4, lunge: 1.0 },
    lightCooldown: 0.32,
    assistRange: 2.7,
    assistAngle: 1.0,
    blockReductionLight: 0.22,
    blockReductionHeavy: 0.42,
    perfectBlockWindow: 0.3,
    staggerImmunity: 0.5,
    tumbleThreshold: 6.0,
    creditWindow: 5,
  },

  grab: {
    range: 1.5,
    angle: 1.05,
    windup: 0.1,
    whiffRecovery: 0.4,
    maxDuration: 2,
    holdSpeed: 0.42,
    struggleLight: 0.16,
    immunity: 1.2,
    throwSpeed: 6.2,
    throwLowBalance: 0.8,
    throwLift: 4.4,
    throwDamage: 16,
    throwCooldown: 0.45,
  },

  dash: {
    speed: 13,
    duration: 0.18,
    cooldown: 1.2,
    momentum: 0.35,
    airLift: 4.2,
    shoveSpeed: 4.6,
    shoveDamage: 5,
  },

  /** Accidents. See MishapSystem. */
  mishap: {
    /** Unwanted steps after a solid hit on somebody who is already shaky. */
    stumble: { power: 3.2, balance: 72, lightBalance: 45, time: 0.34, lowBalanceTime: 0.36, afterTumble: 0.3, speed: 3.7, control: 0.4, whiffStep: 1.9 },
    trip: { speed: 7.4, clumsySpeed: 2.4, time: 0.5, keep: 0.74, lift: 3.0, kerbLift: 4.3, spin: 9.5, damage: 4, cooldown: 1.6 },
    /** Standing with the toes over the edge works for about a second. */
    teeter: { inner: -0.26, time: 1.3, pull: 0.95, control: 0.85 },
    flap: { max: 3, lift: 1.7, inward: 0.8 },
    ledge: {
      top: -0.1, bottom: -1.7, reach: 1.3, speed: 7, tumbleSpeed: 6.2,
      grip: 3.4, gripLow: 1.5, cooldown: 4, climbTime: 0.8, shimmy: 1.4,
      out: 0.48, hang: -0.98, stompReach: 0.5,
      /** Stretching an arm out (GRAB while falling): how long, and how much more it can reach. */
      reachTime: 0.32, reachFar: 2.1, reachBottom: -2.5, reachSpeed: 10.5,
      /** Holding on with one hand. */
      handTime: 1.3, oneHandDrain: 1.7, oneHandClimb: 0.6, pryGrip: 0.35, kickSpeed: 4.6,
      /** Pulling somebody up. Strain 1 takes the helper over the edge. */
      helpRange: 1.5, pullTime: 1.05, shakyStrain: 1.05, heavyStrain: 0.9, yank: 0.27, helpedBalance: 45, helperBalance: 35,
    },
  },

  gravity: {
    /** The first event comes early, is always the friendliest kind, and gets a longer warning: it introduces the rule. */
    firstKind: 'low',
    firstMin: 8,
    firstMax: 10,
    firstWarning: 3,
    warning: 2.5,
    /** Start to start. */
    minInterval: 12,
    maxInterval: 18,
    minDuration: 6,
    maxDuration: 10,
    rampIn: 0.7,
    rampOut: 1.0,
    low: { multiplier: 0.35 },
    heavy: { multiplier: 2.0 },
    side: { multiplier: 0.9, accel: 7, groundDrift: 2.9, blockResist: 0.35 },
    pulse: { speed: 12.5, lift: 4.2, radius: 9.5, damage: 12, recover: 1.4, blockReduction: 0.3 },
    /** Everybody up. Short notice, a few seconds of floating with a breeze, then the way down. */
    flip: { multiplier: -0.5, warning: 1.4, minDuration: 2.6, maxDuration: 3.4, kick: 2.6, rise: 3.3, drift: 0.4 },
    /** A black hole opens near the middle and wanders off over an edge. `pull` in m/s on the ground, `air` in m/s2. */
    hole: { minDuration: 5.5, maxDuration: 7, pull: 4.9, near: 2.2, far: 11, floor: 0.16, air: 13, y: 1.5, beyond: 2.2, props: 15 },
  },

  /**
   * The inflatable ring around the roof. It leaks for `notice` seconds, still bouncing, and gives out `early` seconds before the
   * first gravity warning. Earlier, and people drop before they know that anything has changed; longer, and the opening gets dull.
   */
  bumper: { on: true, early: 0.2, notice: 1.4, radius: 0.46, minSpeed: 1.4, bounce: 0.75, kick: 2.2, lift: 1.6 },

  /** The roof falls apart, strip by strip. */
  crumble: {
    startAt: 32,        // seconds left on the clock
    duelFrom: 40,       // seconds played, once only two are left
    warning: 2.4,
    interval: 7,        // from one strip to the next
    suddenInterval: 5,
    even: 4,            // strips that go before sudden death: every side once
    breather: 1.2,      // between a warning about the roof and one about gravity, either way
  },

  /** How long the match remembers, in seconds. See Moments. */
  moments: { double: 2.6, karma: 8, debt: 9, chain: 5, repeat: 2.5 },

  match: {
    duration: 90,
    lives: 3,
    introTime: 2.6,
    countdown: 3,
    respawnDelay: 2,
    spawnProtection: 1.5,
    suddenDeathTiltAfter: 12,
  },

  ai: {
    /** easy | normal | hard */
    difficulty: 'normal',
    levels: {
      easy:   { think: 0.34, react: 0.25, aimError: 0.42, aggression: 0.5, mash: 4,  edgeSense: 0.95, attackDelay: 1.3 },
      normal: { think: 0.2,  react: 0.5, aimError: 0.24, aggression: 0.72, mash: 8,  edgeSense: 1.1, attackDelay: 1.0 },
      hard:   { think: 0.12, react: 0.78, aimError: 0.1,  aggression: 0.95, mash: 12, edgeSense: 1.25, attackDelay: 0.45 },
    },
  },
};

/** Cosmetic roster. Gameplay statistics are intentionally identical. */
export const ROSTER = [
  { id: 'bonk',    name: 'BONK',    trait: 'Chaotic. Nervous. Loud.',          line: '"I can explain—AAAAH!"',  color: '#FFE600', glove: '#9000FF', ai: 'chaotic' },
  { id: 'bruiser', name: 'BRUISER', trait: 'Angry. Confident. Usually wrong.', line: '"The roof is MINE."',      color: '#8A12F5', glove: '#FFE600', ai: 'aggressive' },
  { id: 'bubble',  name: 'BUBBLE',  trait: 'Cheerful. Unpredictable.',         line: '"Hugs! Then throws!"',    color: '#FF358D', glove: '#FFFFFF', ai: 'opportunist' },
  { id: 'zip',     name: 'ZIP',     trait: 'Fast. Mischievous. Smug.',         line: '"Too slow, big guy."',    color: '#00D9FF', glove: '#4B008F', ai: 'defensive' },
];
