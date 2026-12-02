// Midi-chlorian counts as one curve (D-704; data/midichlorians.config.ts). Pure: the count's Force pace, its Force-skill
// ceiling, the talent points it costs, the tier band it falls in, and the counts of NPCs (a seeded draw inside the tier's
// band) and of canon figures (the design table, or their tier's anchor unless a sheet or the lore says otherwise).
import { CANON_COUNTS, CEILING_BY_COUNT, COUNT, COUNT_BANDS, CROSS_TALENT_FROM, PACE_BY_COUNT, TIER_ANCHOR } from '../data/midichlorians.config';
import type { TalentLevel } from '../data/progression.config';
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

/**
 * A generated NPC's count (D-704): a seeded draw inside its Force tier's band, so the tier shares stay as they are. Triangular,
 * peaked at the tier's anchor (none 10,000, gifted 13,000, prodigy 19,000, exceptional 27,700), so the average pace stays
 * near the tier's old multiplier (invented shape).
 */
export function npcForceCount(seed: string, tier: TalentLevel | undefined): number {
  const band = COUNT_BANDS.find((b) => b.tier === (tier ?? 'none'))!;
  const mode = TIER_ANCHOR[band.tier];
  const [u] = nextFloat(seedRng(`${seed}:midichlorians`));
  const a = band.from;
  const b = band.to;
  const fc = (mode - a) / (b - a);
  const x = u < fc ? a + Math.sqrt(u * (b - a) * (mode - a)) : b - Math.sqrt((1 - u) * (b - a) * (b - mode));
  return snapCount(x, a, b);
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
