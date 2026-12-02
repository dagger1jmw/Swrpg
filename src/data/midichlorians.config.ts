// Midi-chlorian counts as one curve (m8-world-checklist item 15; D-321, D-322 amended 26 Nov 2026; D-704). The count replaces
// the Force talent tier: one smooth curve on the count sets the Force learning pace, another the Force-skill ceiling. Counts are
// design values (D-279: the 2016 canon numbers are curve anchors only), never story facts the narrator may quote, except
// Anakin's "over 20,000" (Legends, The Phantom Menace).
import type { TalentLevel } from './progression.config';

/** The count's range and steps (D-321: average non-sensitive under about 2,500; mildly sensitive about 5,000; Jedi minimum 7,000). */
export const COUNT = {
  /** Anakin's 27,700 (D-279, D-322 amended): the maximum. */
  max: 27_700,
  /** The average Jedi (D-321). */
  average: 10_000,
  /** The Jedi minimum (D-322 amended; Orgus Din). */
  jediMin: 7_000,
  /** The lowest Force-sensitive count on offer (D-321: Nova Stihl, "in excess of 5,000"). */
  sensitiveMin: 5_000,
  /** A non-sensitive count is at most this (D-321: "up to about 2,500"). */
  nonSensitiveMax: 2_500,
  /** A non-sensitive character's count when the player does not set one (hidden from the sheet; invented). */
  nonSensitiveDefault: 2_000,
  /** Creation snaps the slider to this step. */
  step: 100,
} as const;

/**
 * The Force learning pace by count (D-704): through today's talent multipliers at the tier anchors, so the calibration holds
 * (10,000 x1.0 none, 13,000 x1.25 gifted, 19,000 x1.5 prodigy, 27,700 x1.8 exceptional), and nearly flat below 10,000 (the
 * Orgus Din gate, D-334: 7,000 reaches Force Control 84 within +/-2 years of 10,000). Read with smoothInterp (monotone cubic).
 * The values below 10,000 are the tuned shape (invented).
 */
export const PACE_BY_COUNT: readonly (readonly [number, number])[] = [
  [5_000, 0.96],
  [7_000, 0.98],
  [10_000, 1.0],
  [13_000, 1.25],
  [19_000, 1.5],
  [27_700, 1.8],
];

/**
 * The Force-skill ceiling by count (D-704): Force Sense, Force Control and Force Output never pass it (Force abilities keep no
 * ceiling, D-335). Flat at the top: 19,000 reaches 130 (the Emperor's apex line), 27,700 reaches 138 (Luke's peak, the Fate
 * of the Jedi sheet). 7,000 and 10,000 sit just above the most any untalented Force user reaches today (generated NPCs with
 * their variance, 3,000 draws: 118.8; the Average 80.9 and Obi-Wan 94.2 in 70-95 years), so nothing moves at the low end.
 * A non-sensitive count has no Force skills (0 at 2,500); 5,000 is a design default for the mildly sensitive (invented).
 */
export const CEILING_BY_COUNT: readonly (readonly [number, number])[] = [
  [2_500, 0],
  [5_000, 100],
  [7_000, 118],
  [10_000, 120],
  [19_000, 130],
  [27_700, 138],
];

/**
 * One tier scale for everyone (D-707, Jared, 2 Dec 2026): the player, canon figures and generated NPCs. Below 13,000 untalented;
 * 13,000+ gifted; 16,000+ prodigy; 19,000+ the greats (canon and the player only, D-706; the 'exceptional' tier internally).
 * A generated NPC's tier follows from its count (D-706): no separate tier roll.
 */
export const TIER_FROM = { gifted: 13_000, prodigy: 16_000, exceptional: 19_000 } as const;

/**
 * Generated Force users' counts (D-706, Jared, 2 Dec 2026; replaces D-705's per-tier band draws): one positively skewed curve,
 * count = floor + a lognormal whose mode sits at `mode - floor`, truncated at `cap` (counts every 100; weights the lognormal's
 * density). The most common count is the average Jedi (10,000, D-321, read as the typical Jedi); the tail thins upward. The
 * spread is solved per group so the share at 13,000 or more is today's gifted-or-better share (the Order 22 + 7 + 1 = 30%;
 * everyone else 17 + 3 + 0.2 = 20.2%). 19,000 and above belong only to canon figures and the player (Legends: Yoda second
 * only to Anakin; D-322 amended), so the cap is 18,900. The shape is invented.
 */
export const NPC_CURVE = {
  floor: COUNT.jediMin,
  cap: TIER_FROM.exceptional - COUNT.step,
  mode: COUNT.average,
  /** The share at 13,000+ each group's spread is fitted to. */
  shareFrom13k: { order: 0.3, other: 0.202 },
} as const;


/**
 * Generated career NPCs (D-706, Jared): not Force users. Most carry a hidden non-sensitive count (D-321: under about 2,500),
 * drawn evenly in `nonSensitive`; `sensitiveShare` are untrained Force-sensitives, drawn in `sensitive` with weights
 * exp(-(count - 5,000) / `sensitiveScale`), skewed low (Legends' mildly sensitive is about 5,000; D-321 Nova Stihl). They keep
 * the small Force Control their line measures (uncanny instinct or luck); none reaches 16,000, so no career NPC takes the
 * cross-talent bonus. The share and the scale are invented.
 */
export const CAREER_COUNT = {
  nonSensitive: [1_000, COUNT.nonSensitiveMax],
  sensitive: [COUNT.sensitiveMin, 15_900],
  sensitiveShare: 0.02,
  sensitiveScale: 2_000,
} as const;

/** The cross-talent combat bonus (x1.1, progression.config CROSS_TALENT) applies from the prodigy tier, for everyone (D-707). */
export const CROSS_TALENT_FROM = TIER_FROM.prodigy;

/**
 * Each tier's pace anchor (old saves and every tier-only input map here; D-704). Unchanged by D-707's tier scale, so a tier-only
 * prodigy (19,000) now reads as one of the greats.
 */
export const TIER_ANCHOR: Readonly<Record<TalentLevel, number>> = { none: 10_000, gifted: 13_000, prodigy: 19_000, exceptional: 27_700 };

/** The tier bands on the one scale (D-707), with creation's talent points: [lowest count, tier, points]. Up to 12,900 free. */
export const COUNT_BANDS: readonly { from: number; to: number; tier: TalentLevel; points: number }[] = [
  { from: COUNT.jediMin, to: TIER_FROM.gifted - COUNT.step, tier: 'none', points: 0 },
  { from: TIER_FROM.gifted, to: TIER_FROM.prodigy - COUNT.step, tier: 'gifted', points: 1 },
  { from: TIER_FROM.prodigy, to: TIER_FROM.exceptional - COUNT.step, tier: 'prodigy', points: 2 },
  { from: TIER_FROM.exceptional, to: COUNT.max, tier: 'exceptional', points: 3 },
];

/**
 * Canon design counts by canon id (D-322 amended, D-704). Others: their tier's anchor (10,000; a non-Force career figure
 * without Force numbers on a sheet: non-sensitive), unless a sheet or the lore puts them above that anchor's ceiling
 * (engine/midichlorians canonForceCount). Figures not on the roster yet are listed for when they are added.
 */
export const CANON_COUNTS: Readonly<Record<string, { count: number; source: string }>> = {
  'lore:anakin-skywalker': { count: 27_700, source: 'D-279, D-322 amended: the maximum ("over 20,000", The Phantom Menace)' },
  'lore:luke-skywalker': { count: 27_700, source: "D-322: his father's potential (Lucas, Topic 1); reaches 138, his Fate of the Jedi sheet" },
  'lore:leia-organa': { count: 27_700, source: "force-reserve §11: Luke and Leia share Anakin's count (design)" },
  'lore:yoda': { count: 19_800, source: 'D-322 amended: under Anakin\'s "over 20,000" (The Phantom Menace), above Palpatine (Dark Rendezvous)' },
  'lore:palpatine': { count: 19_000, source: 'D-322 amended (26 Nov 2026): about 19,000, just below Yoda (replaces 17,300)' },
  'lore:obi-wan-kenobi': { count: 13_000, source: 'D-322: the strong Master row' },
  'lore:orgus-din': { count: 7_000, source: 'D-322: the Jedi minimum (force-xp-rework §6)' },
  'lore:vitiate': { count: 23_200, source: 'lore: "Vitiate (~134)" above the Emperor (SW_Characters_13, the apex cluster); the lowest count whose ceiling reaches 134 (D-704). A design value, not a lore count (D-706)' },
};
