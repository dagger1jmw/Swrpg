// Lifespans by class, lifestyle and the Force (Jared, 6 Dec 2026; m9-lifespans, D-728; spec/species.md §1). Replaces
// m9-npc-force4's fixed "about 130" Force-user maximum and the FORCE_EXTENSION stretch (D-727's 130 override withdrawn).
// Source (Wookieepedia, Human, Legends): Humans average 100 to 120; those keenly attuned to the Force can live up to 200; on
// advanced worlds (Bakura) hale people past 160 are not unheard of (the Beldens at 132 and 164, three replaced hearts); medicine and
// transplants open to a financial elite reach 300; past 80 counts as old; most die in their early hundreds unless they can afford
// rejuvenation. Shayoto's 800 is a canon record only, never generated. Every number is "about", to tune.
// Lifespans are Human-equivalent years (h): data/species.ts keeps its Human anchor of 100 as the scaling reference, so a Human who
// lives 110 lives 1.1 of the anchor and every species scales the same way.

/** Where a character's life is lived: medicine, food and health (item 2). */
export const LIFE_CLASSES = ['elite', 'ordinary', 'frontier', 'slum'] as const;
export type LifeClass = (typeof LIFE_CLASSES)[number];

/**
 * The base Human lifespan (item 1): one positively skewed curve for everyone, a triangle from `min` to `max` peaking at `mode`; its
 * average is (min + mode + max) / 3 = 110, between Legends' 100 and 120; 130 to 140 is uncommon (5%). Shifted by the terms below.
 */
export const BASE_LIFESPAN = { min: 85, mode: 105, max: 140 } as const;

/** The class term (item 2), Human-equivalent years. */
export const CLASS_TERM: Readonly<Record<LifeClass, number>> = { elite: 10, ordinary: 0, frontier: -5, slum: -10 };

/** A Jedi's disciplined, healthy life from childhood (item 3): in place of the class term; no life-extending medicine. */
export const JEDI_TERM = 8;

/**
 * The elite's long medical tail (item 2): rejuvenation, transplants, replaced hearts. Years added by a seeded draw u in [0, 1): most
 * of the elite get none; some reach 140 to 160 still hale; a tiny handful of the very richest near 300. Elite only; Jedi never.
 */
export const MEDICAL_TAIL: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.8, 0],
  [0.93, 12],
  [0.98, 28],
  [0.995, 45],
  [0.9995, 90],
  [0.99995, 150],
  [1, 180],
];
/** No medical life passes this (Human-equivalent). */
export const MEDICAL_MAX_H = 300;

/**
 * The Force bonus's typical part (item 4) by Force score (0.6 Force Control + 0.4 Meditation): rising smoothly, about +25 at the top.
 * Measured (m9-lifespans): generated Jedi Masters stand at a score of about 48-60 and Knights about 40-50, the canon greats 90-100; so a
 * Master (Jedi term +8, about +17 here) typically lives to about 130-145.
 */
export const FORCE_TYPICAL: readonly (readonly [number, number])[] = [
  [0, 0],
  [20, 2],
  [40, 8],
  [55, 15],
  [70, 20],
  [90, 23],
  [110, 25],
];

/**
 * The Force bonus's rare long tail (item 4): years drawn from a positively skewed spread (FORCE_TAIL, by a seeded draw u), times
 * FORCE_TAIL_REACH by Force score, so the far tail opens past about 60 and lengthens with the score. Targets: under about 10% of Jedi
 * Masters past 160, under about 2% past 180, near 200 only a handful across the galaxy.
 */
export const FORCE_TAIL: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.85, 0],
  [0.95, 8],
  [0.99, 22],
  [0.999, 45],
  [1, 70],
];
export const FORCE_TAIL_REACH: readonly (readonly [number, number])[] = [
  [0, 0],
  [60, 0],
  [80, 0.5],
  [100, 0.85],
  [120, 1],
];
/** No life without medicine passes this (Human-equivalent): "those keenly attuned to the Force can live up to 200". */
export const FORCE_MAX_H = 200;

/** The Force score's weights (item 4): Force Control and Meditation. A figure with no Meditation on record reads its Force Control. */
export const FORCE_SCORE = { forceControl: 0.6, meditation: 0.4 } as const;

/** Narration (item 6): a body past this Human-equivalent age reads as old. */
export const OLD_BODY_H = 80;
/** A body only a little past its prime (m9-overnight 1F17): within this many Human-equivalent years of PRIME_H it reads "just past its prime". */
export const JUST_PAST_PRIME_YEARS = 10;

/**
 * Old by years lived (m9-overnight 1F15; playtest 9: a Jedi of 105 never read as old): past OLD_BODY_H Human-equivalent years, with the body
 * beside it: "old (82), but hale: body reads as a Human of 65", or "old (105): body reads as a Human of 86". Empty below.
 */
export function oldWords(humanAge: number, bodyAge: number): string {
  if (humanAge < OLD_BODY_H) return '';
  const years = Math.floor(humanAge);
  return bodyAge < OLD_BODY_H ? `old (${years}), but hale: body reads as a Human of ${Math.round(bodyAge)}` : `old (${years}): body reads as a Human of ${Math.round(bodyAge)}`;
}

/**
 * The player's class by start option (item 2; data/startOptions.ts), else by path and archetype. Jedi starts take the Jedi term.
 * Kaas City's Imperial-born are a military family with private instructors (elite); Korriban's slaves and the undercity are slum;
 * the Mandalorian and underworld starts away from a core world are frontier.
 */
export const START_CLASS: Readonly<Record<string, LifeClass | 'jedi'>> = {
  'jedi-temple': 'jedi',
  'jedi-front': 'jedi',
  'korriban-acolyte': 'ordinary',
  'kaas-imperial-born': 'elite',
  'korriban-slave': 'slum',
  'mandalorian-blockade': 'frontier',
  'mandalorian-nomad': 'frontier',
  'underworld-smuggler': 'frontier',
  'underworld-orphan': 'slum',
  'underworld-mechanic': 'frontier',
  'coruscant-lower-levels': 'slum',
  'republic-trooper': 'ordinary',
  'republic-pilot': 'ordinary',
  'sis-agent': 'ordinary',
  'imperial-soldier': 'ordinary',
  'imperial-officer': 'ordinary',
  'imperial-agent': 'ordinary',
};

/** Class by archetype (generated NPCs, canon figures, a player with no start option); absent = ordinary. */
export const ARCHETYPE_CLASS: Readonly<Record<string, LifeClass>> = {
  politician: 'elite',
  crimeLord: 'elite',
  smuggler: 'frontier',
  bountyHunter: 'frontier',
  mandalorian: 'frontier',
  warrior: 'frontier',
  yuuzhanVongWarrior: 'frontier',
};

/** Class by a role held on a canon record (a senator is elite, a Hutt-space smuggler is not). A Sith Lord: SITH_ELITE_FACTIONS. */
export const ROLE_CLASS: Readonly<Partial<Record<string, LifeClass>>> = {
  politician: 'elite',
  smuggler: 'frontier',
  bountyHunter: 'frontier',
  criminal: 'frontier',
};
/**
 * The empires that give their Sith Lords wealth, estates and court medicine (m9-lifespans2 item 1, D-729): a Sith Lord serving one is
 * elite (+10, the medical tail open). 'sithEmpire' is the Old Republic era's Sith Empire and the Galactic Empire under its Emperor (the
 * game's faction for both). A Sith Lord outside one (the Rule of Two, the Brotherhood of Darkness, a lone Dark Jedi, a cult) takes the
 * class of their own background, like anyone else (Bane, an Apatros miner, keeps a labourer's class).
 */
export const SITH_ELITE_FACTIONS: readonly string[] = ['sithEmpire'];
/** Titles on a canon record that make a figure elite. */
export const ELITE_TITLES = /senator|chancellor|emperor|empress|dark council|supreme commander|admiral|moff|king|queen|prince|noble/i;
