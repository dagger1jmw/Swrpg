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
 * Generated NPCs' count draws (D-705, Jared): weights exp(-distance from the anchor / scale) over the band's counts. Untalented:
 * this scale (invented), tilted below the anchor so the mean pace is exactly 1.00. Gifted, prodigy and exceptional: the scale is
 * solved so the mean pace sits `offTarget` from the old multiplier (their anchors are the band's edge: an exact mean leaves no spread).
 */
export const NPC_DRAW = { untalentedScale: 1_500, offTarget: 0.01 } as const;

/** The cross-talent combat bonus (x1.1, progression.config CROSS_TALENT) applies from this count (the prodigy anchor). */
export const CROSS_TALENT_FROM = 19_000;

/** Each tier's anchor (old saves and every tier-only input map here; D-704). */
export const TIER_ANCHOR: Readonly<Record<TalentLevel, number>> = { none: 10_000, gifted: 13_000, prodigy: 19_000, exceptional: 27_700 };

/** The talent-point bands (creation; NPC draws): [lowest count, tier, points]. Up to 12,900 free. */
export const COUNT_BANDS: readonly { from: number; to: number; tier: TalentLevel; points: number }[] = [
  { from: COUNT.jediMin, to: 12_900, tier: 'none', points: 0 },
  { from: 13_000, to: 18_900, tier: 'gifted', points: 1 },
  { from: 19_000, to: 23_900, tier: 'prodigy', points: 2 },
  { from: 24_000, to: COUNT.max, tier: 'exceptional', points: 3 },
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
  'lore:vitiate': { count: 23_200, source: 'lore: "Vitiate (~134)" above the Emperor (SW_Characters_13, the apex cluster); the lowest count whose ceiling reaches 134 (D-704; for Jared)' },
};
