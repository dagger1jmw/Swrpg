// NPCs use the Force in fights (m9-npc-force, Jared, 5 Dec 2026; D-724). Every number here is "about" in the brief: a starting value to
// tune, never tuned past it without asking. The policy reading them is engine/npcForce.ts; the kit is built in features/combat/build.ts.
// Pure data.

/**
 * Force reliance (brief B): the base chance an NPC Force user's exchange is a Force action, before load, situation and comfort. Words to
 * numbers (invented): high 0.40, medium 0.25, low-medium 0.18, low 0.10; minions none (they carry no kit).
 */
export const NPC_RELIANCE: Readonly<Record<string, number>> = { sithInquisitor: 0.4, sithWarrior: 0.25, jediConsular: 0.25, jediGuardian: 0.18, jediSentinel: 0.25 };
/** Acolytes and Padawans (and apprentices, Initiates): low. */
export const NPC_RELIANCE_TRAINEE = 0.1;
/** A Force user of any other archetype (a Dark Jedi, a Nightsister): medium. */
export const NPC_RELIANCE_OTHER = 0.25;
/**
 * A canon figure's reliance from its sheet (brief B, my reading): the archetype's, scaled by how its strongest combat Force power on the
 * sheet compares with its best form (a figure whose powers outrank its blade leans on them), the ratio held to [0.6, 1.6].
 */
export const SHEET_RELIANCE_RATIO: readonly [number, number] = [0.6, 1.6];
/** Powers a canon sheet lists are favoured: this weight on the choice (invented). */
export const SHEET_FAVOURED_WEIGHT = 2;

/** Voluntary Force use stops at this load (fraction of capacity) by discipline (brief C1). */
export const NPC_STOP_AT: Readonly<Record<NpcDiscipline, number>> = { master: 0.7, knight: 0.75, trainee: 0.85 };
export type NpcDiscipline = 'master' | 'knight' | 'trainee';

/** Temperaments (brief C1, A7): the headroom each keeps against its discipline's stopping point (+ keeps more, stops earlier). */
export type Temperament = 'calm' | 'disciplined' | 'ordinary' | 'reckless' | 'marauder';
export const TEMPERAMENT_HEADROOM: Readonly<Record<Temperament, number>> = { calm: 0.05, disciplined: 0.05, ordinary: 0, reckless: -0.1, marauder: -0.1 };
/**
 * Temperament shares by archetype (invented): seeded per generated NPC. The Marauder (A7) is a rage-driven Warrior: it favours Juyo or
 * Ataru, keeps less headroom and is likelier to be a closer. Not a rank.
 */
export const TEMPERAMENT_SHARES: Readonly<Record<string, readonly (readonly [Temperament, number])[]>> = {
  jediGuardian: [['calm', 0.35], ['disciplined', 0.35], ['ordinary', 0.2], ['reckless', 0.1]],
  jediConsular: [['calm', 0.5], ['disciplined', 0.3], ['ordinary', 0.2]],
  jediSentinel: [['calm', 0.35], ['disciplined', 0.4], ['ordinary', 0.2], ['reckless', 0.05]],
  sithWarrior: [['marauder', 0.3], ['reckless', 0.2], ['ordinary', 0.35], ['disciplined', 0.15]],
  sithInquisitor: [['reckless', 0.2], ['ordinary', 0.45], ['disciplined', 0.3], ['marauder', 0.05]],
};
/** The default for an archetype with no shares (and every canon figure: no temperament is on record). */
export const TEMPERAMENT_DEFAULT: Temperament = 'ordinary';
/** A Marauder fights in Juyo or Ataru when its level there is at least this share of its best form's (invented). */
export const MARAUDER_FORM_SHARE = 0.8;
export const MARAUDER_FORMS: readonly string[] = ['juyo', 'ataru'];

/**
 * The closer (brief D): the chance a generated NPC of this archetype and temperament is one. Set to the brief's shares on the generator's
 * splits (Sith roles 60% Warrior, 40% Inquisitor; Jedi roles 40% Guardian): Warriors 0.3 x 0.24 + 0.7 x 0.06 = 11.4%, Inquisitors 4.3%, so
 * 1 in 11.7 generated Sith (target about 1 in 12, mostly Marauder Warriors); reckless Guardians 0.6, so 0.4 x 0.1 x 0.6 = 1 in 42 generated
 * Jedi (target about 1 in 40, aggressive Guardians only).
 */
export const CLOSER_CHANCE: Readonly<Record<string, Partial<Record<Temperament, number>>>> = {
  sithWarrior: { marauder: 0.24, reckless: 0.06, ordinary: 0.06, disciplined: 0.06 },
  sithInquisitor: { marauder: 0.1, reckless: 0.04, ordinary: 0.04, disciplined: 0.04 },
  jediGuardian: { reckless: 0.6 },
};
/** The closer turns at this load (brief D): reliance rises instead of falling, effort goes heavy, headroom ignored. */
export const CLOSER_TRIGGER = 0.6;
/** A closer's reliance once triggered: the base doubled, at most this (invented). */
export const CLOSER_RELIANCE = { mult: 2, max: 0.8 } as const;
/** Spent (brief D): no Force for the rest of the fight and this blade penalty for this many exchanges. */
export const SPENT_PENALTY = { value: -2, exchanges: 3 } as const;
/**
 * The aggressive forms a closer switches to, in the brief's order of preference (Juyo/Vaapad, Djem So, Ataru, Shien). A Guardian's Form VII
 * is Vaapad, used only if taught (a level in it). The first in order whose level is at least `nearBest` of the best aggressive form it
 * knows (preference by what it knows and its level in each; my reading).
 */
export const CLOSER_FORMS: Readonly<Record<'jedi' | 'sith', readonly string[]>> = { sith: ['juyo', 'djemSo', 'ataru', 'shien'], jedi: ['vaapad', 'djemSo', 'ataru', 'shien'] };
export const CLOSER_FORM_NEAR_BEST = 0.75;

/** Reliance falls with load (brief C2): full below 30%, half at 60%, a fifth at 90% (interpolated). */
export const RELIANCE_BY_LOAD: readonly (readonly [number, number])[] = [
  [0.3, 1],
  [0.6, 0.5],
  [0.9, 0.2],
];

/**
 * Comfort (brief C5): weight by a technique's step (known x0.6 strength, practised x0.8, mastered x1.0 and up); an application whose
 * threshold is only just met (within `nearThreshold` points) is rare unless desperate; a power the foe has resisted or blocked twice is
 * used less; the same technique twice in a row is less likely (brief B).
 */
export const COMFORT = { known: 0.4, practised: 0.8, mastered: 1, nearThreshold: 5, nearThresholdWeight: 0.15, blockedTwice: 0.3, repeat: 0.4 } as const;

/** Heavy effort only while load is under this, or when the moment is decisive (brief C5). */
export const HEAVY_EFFORT_UNDER = 0.3;

/**
 * Situations (brief B, invented): the weights of each candidate action. `losing` = the track at this many steps against the NPC; `badlyHurt`
 * = Vitality at or under this share or a severe or worse wound; `spamming` = the foe used the Force this many times in the last `window`
 * exchanges; a decisive moment = the foe at or under `foeBeaten` of its Vitality, or the NPC losing badly (`losingBadly` steps).
 */
export const SITUATION = { losing: 2, losingBadly: 3, badlyHurt: 0.35, spamming: 2, window: 3, foeBeaten: 0.3, situationBoost: 1.6, emergencyChance: 0.7 } as const;

/** Weights of the actions at each band (brief B): short or medium favours reach actions; engaged favours breaking contact when losing. */
export const ACTION_WEIGHTS = {
  push: 1,
  pull: 0.6,
  saberThrow: 0.7,
  lightning: 1.2,
  throw: 0.7,
  choke: 0.9,
  mindTrick: 0.3,
  close: 1,
  barrier: 1,
  heal: 1.5,
  aura: 1,
  breach: 1.5,
} as const;

/** Heal Self (A3): one severity step a use; its load a heavy Push's per step (same base, heavy effort). DC by the wound's severity (invented). */
export const HEAL_SELF = { dcRating: { minor: 8, moderate: 11, severe: 14, critical: 17, mortal: 20 } as Readonly<Record<string, number>> } as const;

/**
 * Tutaminis (A4, E): a fighter who knows Tutaminis (the forceAbsorb skill) rolls its strength against lightning or an energy attack's
 * power; a success absorbs it, a failure lets it through at `failShare`. Absorbing adds load for the part of the power its strength does
 * not cover: `loadPerPoint` per power point uncovered (invented: 20 points uncovered = 0.2, about a Master's heavy Push). Dissipating is
 * the default; transforming (the Transform energy application open) gives `transformBonus` on the user's next Force action. It never
 * lowers load.
 */
export const TUTAMINIS = { loadPerPoint: 0.01, failShare: 0.5, transformBonus: 2 } as const;

/** An ally beside the player (brief B): puts a barrier on the player against a Force attack or a volley, by its reliance, within its headroom. */
export const ALLY_BARRIER = { onOtherExtra: 0.1 } as const;

/** Load at or over which a sensing player reads the NPC as straining (the Tactics card, brief F; invented). */
export const STRAIN_SHOWN_AT = 0.6;
