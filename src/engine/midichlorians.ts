// Midi-chlorian counts as one curve (D-704; data/midichlorians.config.ts). Pure: the count's Force pace, its Force-skill
// ceiling, the talent points it costs, the tier band it falls in, and the counts of NPCs (a seeded draw inside the tier's
// band) and of canon figures (the design table, or their tier's anchor unless a sheet or the lore says otherwise).
import { CANON_COUNTS, CEILING_BY_COUNT, COUNT, COUNT_BANDS, CROSS_TALENT_FROM, NPC_DRAW, PACE_BY_COUNT, TIER_ANCHOR } from '../data/midichlorians.config';
import { TALENT_MULT, type TalentLevel } from '../data/progression.config';
import { smoothInterp } from './interp';
import { nextFloat, seedRng } from './rng';

/** The skills the count's ceiling holds: the three Force stats (Force abilities keep no ceiling, D-335). */
export const CEILED_SKILLS: readonly string[] = ['forceSense', 'forceControl', 'forceOutput'];
export const isCeiledSkill = (skillId: string): boolean => CEILED_SKILLS.includes(skillId);

/** The Force learning pace at a count (the Force-domain talent multiplier). */
export const forcePace = (count: number): number => smoothInterp(PACE_BY_COUNT, count);
/** The Force-skill ceiling at a count. */
export const forceCeiling = (count: number): number => smoothInterp(CEILING_BY_COUNT, count);
/** The cross-talent combat bonus applies (x1.1 on combat skills). */
export const hasCrossTalent = (count: number): boolean => count >= CROSS_TALENT_FROM;

/** A count as creation stores it: snapped to the step, inside [lo, hi]. */
export const snapCount = (count: number, lo: number = COUNT.jediMin, hi: number = COUNT.max): number => Math.min(hi, Math.max(lo, Math.round(count / COUNT.step) * COUNT.step));

/** The band a count falls in (below the Jedi minimum: the free band). */
export function countBand(count: number): (typeof COUNT_BANDS)[number] {
  for (let i = COUNT_BANDS.length - 1; i >= 0; i--) if (count >= COUNT_BANDS[i]!.from) return COUNT_BANDS[i]!;
  return COUNT_BANDS[0]!;
}
/** Talent points the count costs (up to 12,900 free; 1, 2, 3 above). */
export const countCost = (count: number): number => countBand(count).points;
/** The tier label a count's band carries (descriptive only; the pace and ceiling read the count). */
export const countTier = (count: number): TalentLevel => countBand(count).tier;

/** The count of a character or input with no count stored: its Force tier's anchor (old saves; D-704). */
export const countFromTier = (tier: TalentLevel | undefined): number => TIER_ANCHOR[tier ?? 'none'];

/** A character's count: the stored one, else its Force tier's anchor. */
export const forceCountOf = (c: { forceCount?: number | undefined; talents?: Partial<Record<string, TalentLevel>> | undefined }): number => c.forceCount ?? countFromTier(c.talents?.['force']);

/** A band's draw as weights over its counts (every 100); its expected pace is exact over the grid. */
export interface BandDraw {
  counts: readonly number[];
  /** Cumulative weights, normalized: the last is 1. */
  cdf: readonly number[];
  /** The expected pace of the draw. */
  meanPace: number;
}

const bandGrid = (from: number, to: number): number[] => Array.from({ length: Math.round((to - from) / COUNT.step) + 1 }, (_, i) => from + i * COUNT.step);
function drawFrom(counts: readonly number[], w: readonly number[]): BandDraw {
  const total = w.reduce((x, y) => x + y, 0);
  let acc = 0;
  const cdf = w.map((x) => (acc += x / total));
  cdf[cdf.length - 1] = 1;
  return { counts, cdf, meanPace: counts.reduce((m, c, i) => m + (w[i]! / total) * forcePace(c), 0) };
}

/**
 * Each band's draw (D-705, Jared): weights falling off with distance from the tier's anchor, exp(-d / scale).
 * - Untalented (7,000-12,900, the anchor inside): the side below the anchor is tilted so the expected pace is exactly 1.00.
 * - Gifted, prodigy, exceptional: the anchor is the band's edge (the lowest pace for gifted and prodigy, the highest for
 *   exceptional), so an exact mean would leave no spread; the scale is solved so the expected pace sits `offTarget` (1%) from the
 *   old multiplier, the most spread the 1% allows.
 */
function bandDraw(tier: TalentLevel): BandDraw {
  const band = COUNT_BANDS.find((b) => b.tier === tier)!;
  const anchor = TIER_ANCHOR[tier];
  const counts = bandGrid(band.from, band.to);
  const target = TALENT_MULT[tier];
  if (tier === 'none') {
    const w = counts.map((c) => Math.exp(-Math.abs(c - anchor) / NPC_DRAW.untalentedScale));
    const below = counts.reduce((x, c, i) => x + (c < anchor ? w[i]! * (forcePace(c) - target) : 0), 0);
    const above = counts.reduce((x, c, i) => x + (c > anchor ? w[i]! * (forcePace(c) - target) : 0), 0);
    const k = below < 0 ? -above / below : 1;
    return drawFrom(counts, counts.map((c, i) => (c < anchor ? k * w[i]! : w[i]!)));
  }
  const goal = target * (1 + (anchor === band.from ? 1 : -1) * NPC_DRAW.offTarget);
  const at = (scale: number): BandDraw => drawFrom(counts, counts.map((c) => Math.exp(-Math.abs(c - anchor) / scale)));
  // The mean moves away from the anchor's pace as the scale grows: bisect on the log of the scale.
  let lo = Math.log(1);
  let hi = Math.log(1e7);
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    const off = Math.abs(at(Math.exp(mid)).meanPace - target);
    if (off < Math.abs(goal - target)) lo = mid;
    else hi = mid;
  }
  return at(Math.exp(lo));
}

const BAND_DRAWS = new Map<TalentLevel, BandDraw>();
/** A tier's band draw (computed once). */
export function npcBandDraw(tier: TalentLevel | undefined): BandDraw {
  const t = tier ?? 'none';
  let d = BAND_DRAWS.get(t);
  if (!d) BAND_DRAWS.set(t, (d = bandDraw(t)));
  return d;
}

/**
 * A generated NPC's count (D-704, D-705): a seeded draw inside its Force tier's band (the tier shares stay as they are), weighted
 * toward the tier's anchor so the band's mean pace is the old multiplier (untalented exactly, the others within 1%).
 */
export function npcForceCount(seed: string, tier: TalentLevel | undefined): number {
  const d = npcBandDraw(tier);
  const [u] = nextFloat(seedRng(`${seed}:midichlorians`));
  let i = 0;
  while (i < d.cdf.length - 1 && u >= d.cdf[i]!) i++;
  return d.counts[i]!;
}

/** The lowest count (on the step) whose ceiling reaches `level`; the maximum if none does. */
export function countForCeiling(level: number): number {
  for (let c = COUNT.sensitiveMin; c <= COUNT.max; c += COUNT.step) if (forceCeiling(c) >= level - 1e-9) return c;
  return COUNT.max;
}

/**
 * A canon figure's count (D-704): the design table; else its tier's anchor (canon lines carry no talents: 10,000), raised to the
 * lowest count whose ceiling reaches its highest sheeted Force stat when a sheet sits above that anchor's ceiling (a sheet says
 * otherwise). A career figure keeps the anchor too: the count is a hidden design value there, and a non-sensitive count's
 * ceiling (0) would take away the small Force Control the career lines measure.
 */
export function canonForceCount(canonId: string, sheetForceMax: number): number {
  const set = CANON_COUNTS[canonId];
  if (set) return set.count;
  return forceCeiling(TIER_ANCHOR.none) >= sheetForceMax ? TIER_ANCHOR.none : countForCeiling(sheetForceMax);
}

/** A generated NPC's count from its generation inputs: minions keep the anchor (pace 1.0, no talents); others draw in their band. */
export const npcCountOf = (gen: { seed: string; talents: Partial<Record<string, TalentLevel>>; minionGrade: number | null }): number => (gen.minionGrade !== null ? TIER_ANCHOR.none : npcForceCount(gen.seed, gen.talents['force']));

/** Force-sensitive (shown on the sheet, trains the Force). */
export const isForceSensitiveCount = (count: number): boolean => count > COUNT.nonSensitiveMax;

/**
 * The counts creation offers by path (D-704): the Jedi and Sith from the Jedi minimum (7,000); a Force-sensitive outsider, or a
 * career character marked Force-sensitive, from about 5,000 (below the Orders' minimum); a career character not marked
 * Force-sensitive takes the hidden non-sensitive count. Always up to the maximum (27,700).
 */
export function countRange(path: 'jedi' | 'sith' | 'outsider' | 'career', sensitive: boolean): { lo: number; hi: number } | null {
  if (path === 'jedi' || path === 'sith') return { lo: COUNT.jediMin, hi: COUNT.max };
  if (path === 'outsider' || sensitive) return { lo: COUNT.sensitiveMin, hi: COUNT.max };
  return null;
}

/** The count creation stores for a path: the snapped choice inside the path's range, or the non-sensitive default. */
export const creationCount = (path: 'jedi' | 'sith' | 'outsider' | 'career', sensitive: boolean, chosen: number): number => {
  const r = countRange(path, sensitive);
  return r ? snapCount(chosen, r.lo, r.hi) : COUNT.nonSensitiveDefault;
};
