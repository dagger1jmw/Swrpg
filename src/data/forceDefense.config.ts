// Force barrier, protection bubble and Force resistance on the Force-techniques model (m9-force-defense, Jared, 4 Dec 2026;
// D-716; spec/force-techniques.md section 5a; force-catalog-m6 section 5c). Lore: Wookieepedia Legends "Force barrier/Legends",
// "Protection bubble", "Force resistance". Every number here is invented, to tune; the tests pin the rules, not the numbers.
// The engine reads this file through src/engine/forceDefense.ts.
import type { HazardType, WeaponKind } from './health.config';

/** The two shields. Both are Push applications (barrier 'barrier', bubble 'protectionBubble'). */
export type ShieldPower = 'barrier' | 'bubble';
export const SHIELD_APP: Readonly<Record<ShieldPower, string>> = { barrier: 'barrier', bubble: 'protectionBubble' };

/**
 * What can arrive at a shield. A weapon's strike by its kind; a Force attack by its action; a story or terrain hazard by its kind.
 * 'debris' is a crash or an impact (falling rock, a collapse); 'vacuum' is exposure.
 */
export const THREATS = ['lightning', 'blaster', 'projectile', 'saber', 'melee', 'push', 'thrown', 'debris', 'explosion', 'fall', 'vacuum'] as const;
export type ThreatKind = (typeof THREATS)[number];

/**
 * The reaction test's difficulty: the threat's speed (d20 + strength / 10 + sensing + warning - surprise vs this). Lightning
 * and blaster bolts are fast; a lightsaber strike and an explosion fast; a Push medium; a thrown object or a fall slower.
 */
export const THREAT_SPEED: Readonly<Record<ThreatKind, number>> = {
  lightning: 15,
  blaster: 14,
  projectile: 14,
  saber: 13,
  explosion: 13,
  melee: 12,
  push: 11,
  debris: 11,
  thrown: 9,
  fall: 8,
  vacuum: 8,
};
/** Plain words for the threat on the roll line ("vs lightsaber 13"). */
export const THREAT_TEXT: Readonly<Record<ThreatKind, string>> = {
  lightning: 'lightning',
  blaster: 'blaster bolt',
  projectile: 'projectile',
  saber: 'lightsaber',
  explosion: 'explosion',
  melee: 'blade or blow',
  push: 'Push',
  debris: 'debris',
  thrown: 'thrown object',
  fall: 'fall',
  vacuum: 'vacuum',
};

/**
 * What each shield stops (the lore): a barrier stops physical and energy attacks (bolts, projectiles, thrown objects, debris,
 * blasts and sound, lightsaber strikes, Push, lightning); a choke is internal and never stopped. A bubble stops all of that,
 * plus vacuum and falls. A blast is an explosion (m9-playtest8 item 1, D-719: grenades and explosions went through the hazard path
 * with no barrier to answer them, so only a bubble of strength 50 ever reflexed against one).
 */
export const STOPS: Readonly<Record<ShieldPower, readonly ThreatKind[]>> = {
  barrier: ['lightning', 'blaster', 'projectile', 'saber', 'melee', 'push', 'thrown', 'debris', 'explosion'],
  bubble: ['lightning', 'blaster', 'projectile', 'saber', 'melee', 'push', 'thrown', 'debris', 'explosion', 'fall', 'vacuum'],
};

/** A weapon's strike as a threat. */
export const WEAPON_THREAT: Readonly<Record<WeaponKind, ThreatKind>> = {
  unarmed: 'melee',
  melee: 'melee',
  blasterPistol: 'blaster',
  blasterRifle: 'blaster',
  heavy: 'blaster',
  slugPistol: 'projectile',
  slugRifle: 'projectile',
  scatterGun: 'projectile',
  lightsaber: 'saber',
  trainingSaber: 'saber',
};
/** A hazard as a threat; null = no shield stops it (fire, poison). */
export const HAZARD_THREAT: Readonly<Record<HazardType, ThreatKind | null>> = {
  fall: 'fall',
  explosion: 'explosion',
  crash: 'debris',
  impact: 'debris',
  exposure: 'vacuum',
  fire: null,
  poison: null,
};

/** The weapon's damage class as an attack's power on the hold contest: the weapon's base damage (health.config WEAPON_BASE) x this. */
export const WEAPON_POWER_PER_BASE = 1.25;
/** A hazard's size as power: its D (HAZARD_BASE x the severity multiplier) x this. */
export const HAZARD_POWER_PER_D = 2;

/** The reflex (A1-A3). */
export const REFLEX = {
  /** Automatic from these strengths; below, the power can only be raised on purpose. */
  auto: { barrier: 25, bubble: 50 } as Readonly<Record<ShieldPower, number>>,
  /** Sensing it coming: Force Sense x this / 10 on the reaction roll. */
  senseShare: 0.25,
  /** Precognition's warning when it fired this exchange (and did not avoid the blow). */
  precogWarning: 2,
  /** Caught by surprise. */
  surprisePenalty: -6,
  /** The bubble's reflex is harder: this much more difficulty. */
  bubbleDifficulty: 3,
  /** Force load per attempt, win or lose (before the mastery factor; health §2's load scale: a Push is 0.15). */
  load: { barrier: 0.3, bubble: 0.5 } as Readonly<Record<ShieldPower, number>>,
} as const;

/**
 * When the reflex fires (m9-force-defense2, Jared, 4 Dec 2026; D-717). A Jedi's first answer to a blade, a bolt or a thrown object
 * is the lightsaber or the body; the reflex barrier is for what those cannot handle, and for Force attacks. 'always': any Force
 * attack (Push and its applications, lightning and its variants), explosions, mass projectiles and debris, and the bubble's falls
 * and vacuum. 'volley': blaster or slug fire only when it comes as a volley (REFLEX_VOLLEY_FROM bolts at the character in one
 * exchange) or from a heavy repeating weapon; fewer, the lightsaber deflects (the exchange roll). 'never': a melee or lightsaber
 * strike from the fighter one is crossing blades with, or a single thrown object (catch, cut or dodge instead). A shield raised on
 * purpose, or a readied one, still stops anything it can.
 */
export const REFLEX_TRIGGER: Readonly<Record<ThreatKind, 'always' | 'volley' | 'never'>> = {
  lightning: 'always',
  push: 'always',
  explosion: 'always',
  debris: 'always',
  fall: 'always',
  vacuum: 'always',
  blaster: 'volley',
  projectile: 'volley',
  saber: 'never',
  melee: 'never',
  thrown: 'never',
};
/** Heavy fire: this many bolts at the character in one exchange (invented, Jared's brief: 4 or more). */
export const REFLEX_VOLLEY_FROM = 4;

/** A strong attack tears through: it lands at about half. A strike one quality step lower; lightning or a thrown object x this. */
export const TORN_THROUGH_SHARE = 0.5;

/** A shield raised on purpose (B6-B7, C12-C14, C17). */
export const RAISED = {
  /** Ordinary hits a raised shield takes: barrier 1 + strength / 20, bubble 2 + strength / 15. */
  hits: { barrier: { base: 1, per: 20 }, bubble: { base: 2, per: 15 } } as Readonly<Record<ShieldPower, { base: number; per: number }>>,
  /** A lightsaber strike, lightning, a heavy weapon or an explosion counts double. */
  heavyWeight: 2,
  /** Sustained Force load each exchange (catalog: barrier 2 a round, bubble 5 a round; 0.1 load per catalog point). */
  sustain: { barrier: 0.2, bubble: 0.5 } as Readonly<Record<ShieldPower, number>>,
  /** On an ally or a foe: +1 a round (catalog), as load. */
  onOtherExtra: 0.1,
  /** At very low strength a bubble holds only one exchange (the lore's untrained few seconds). */
  bubbleOneExchangeBelow: 35,
  /** An enemy striking a bubble with a blade or a blow takes this much Vitality (small, no wound). */
  bubbleContactVitality: 2,
  /** Outside combat a barrier is free from this strength (catalog). */
  barrierFreeOutsideCombatFrom: 40,
} as const;

/** The bubble trap (C16): open from bubble strength 60, a contest with a penalty against Force Control (or Agility). */
export const TRAP = { minStrength: 60, penalty: -3 } as const;

/** A standing order (E23): a readied reaction needs barrier (or bubble) strength 50+. */
export const READIED = { minStrength: 50 } as const;

/** Force resistance (D18-D22). */
export const RESISTANCE = {
  /** The aura: +3 to resistance against physical and mental powers, personal only, 3 Force points a round. */
  auraBonus: 3,
  auraSustain: 0.3,
  /** Immunity to mind and status effects from this Force Control (Sentinels from the second). */
  immunityAt: 90,
  immunitySentinelAt: 80,
} as const;

/**
 * Dark side objects and places (D-329 pressure sources): Force Control removes a share of each such source's multiplier above 1,
 * rising smoothly from 0 at Force Control `from` to `maxShare` at `full`.
 */
export const DARK_PULL = { from: 40, full: 100, maxShare: 0.6 } as const;
/** The D-329 sources Force Control lowers: carried Sith artifacts and dark places (not a mentor, torture or an entity). */
export const DARK_PULL_SOURCES = ['sithArtifact', 'darkPlace'] as const;
export type DarkPullSource = (typeof DARK_PULL_SOURCES)[number];
