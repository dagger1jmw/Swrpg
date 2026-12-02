// Midi-chlorian counts as one curve (D-704; data/midichlorians.config.ts). Pure: the count's Force pace, its Force-skill
// ceiling, the talent points it costs, the tier band it falls in, and the counts of NPCs (a seeded draw on one skewed curve,
// D-706, the tier following from the count) and of canon figures (the design table, or their tier's anchor unless a sheet or the lore says otherwise).
import { CANON_COUNTS, CAREER_COUNT, CEILING_BY_COUNT, COUNT, COUNT_BANDS, CROSS_TALENT_FROM, NPC_CURVE, NPC_TIER_FROM, PACE_BY_COUNT, TIER_ANCHOR } from '../data/midichlorians.config';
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
/** The cross-talent combat bonus applies (x1.1 on combat skills): from 19,000, or from `from` (a generated NPC's prodigy tier, D-706). */
export const hasCrossTalent = (count: number, from: number = CROSS_TALENT_FROM): boolean => count >= from;
/** Where a character's cross-talent starts: a generated NPC's derived prodigy tier (16,000), else the prodigy anchor (19,000). */
export const crossTalentFrom = (generated: boolean): number => (generated ? NPC_TIER_FROM.prodigy : CROSS_TALENT_FROM);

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

/** A seeded draw over counts on the step: the counts and their cumulative weights, normalized (the last is 1). */
export interface CountDraw {
  counts: readonly number[];
  cdf: readonly number[];
}

const stepGrid = (from: number, to: number): number[] => Array.from({ length: Math.round((to - from) / COUNT.step) + 1 }, (_, i) => from + i * COUNT.step);
function drawFrom(counts: readonly number[], w: readonly number[]): CountDraw {
  const total = w.reduce((x, y) => x + y, 0);
  let acc = 0;
  const cdf = w.map((x) => (acc += x / total));
  cdf[cdf.length - 1] = 1;
  return { counts, cdf };
}
const pick = (d: CountDraw, u: number): number => {
  let i = 0;
  while (i < d.cdf.length - 1 && u >= d.cdf[i]!) i++;
  return d.counts[i]!;
};
/** The draw's probability of each count. */
export const drawProbs = (d: CountDraw): number[] => d.cdf.map((c, i) => c - (i > 0 ? d.cdf[i - 1]! : 0));
/** The draw kept to counts in [lo, hi], renormalized. */
function within(d: CountDraw, lo: number, hi: number): CountDraw {
  const p = drawProbs(d);
  const keep = d.counts.map((c, i) => [c, p[i]!] as const).filter(([c]) => c >= lo && c <= hi);
  return drawFrom(keep.map(([c]) => c), keep.map(([, w]) => w));
}

/** A generated NPC's tier from its count (D-706): 13,000+ gifted, 16,000+ prodigy, below untalented. No tier roll. */
export const generatedTier = (count: number): TalentLevel => (count >= NPC_TIER_FROM.prodigy ? 'prodigy' : count >= NPC_TIER_FROM.gifted ? 'gifted' : 'none');
const GENERATED_RANGE: Readonly<Record<'none' | 'gifted' | 'prodigy', readonly [number, number]>> = {
  none: [NPC_CURVE.floor, NPC_TIER_FROM.gifted - COUNT.step],
  gifted: [NPC_TIER_FROM.gifted, NPC_TIER_FROM.prodigy - COUNT.step],
  prodigy: [NPC_TIER_FROM.prodigy, NPC_CURVE.cap],
};

/** The skewed curve at a spread (D-706): floor + a lognormal with its mode at mode - floor, on the step, truncated at the cap. */
export function curveAt(sigma: number): CountDraw {
  const m = NPC_CURVE.mode - NPC_CURVE.floor;
  const counts = stepGrid(NPC_CURVE.floor, NPC_CURVE.cap);
  // The lognormal density up to a constant: mu = ln(mode) + sigma^2.
  const w = counts.map((c) => {
    const x = c - NPC_CURVE.floor;
    return x <= 0 ? 0 : Math.exp(-((Math.log(x / m) - sigma * sigma) ** 2) / (2 * sigma * sigma)) / x;
  });
  return drawFrom(counts, w);
}
/** The draw's share at `from` or more. */
export const shareFrom = (d: CountDraw, from: number): number => drawProbs(d).reduce((a, p, i) => a + (d.counts[i]! >= from ? p : 0), 0);

export type NpcCountGroup = 'order' | 'other' | 'career';
/** A Force-user group's spread, solved so the share at 13,000+ is its target (the share grows with the spread: bisection). */
export function curveSigma(group: 'order' | 'other'): number {
  const target = NPC_CURVE.shareFrom13k[group];
  let lo = 0.01;
  let hi = 5;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (shareFrom(curveAt(mid), NPC_TIER_FROM.gifted) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

const DRAWS = new Map<string, CountDraw>();
const cached = (key: string, make: () => CountDraw): CountDraw => {
  let d = DRAWS.get(key);
  if (!d) DRAWS.set(key, (d = make()));
  return d;
};
/** A group's draw (computed once): the curve for Force users, the hidden career draw for career NPCs. */
export function npcCountDraw(group: NpcCountGroup): CountDraw {
  if (group !== 'career') return cached(group, () => curveAt(curveSigma(group)));
  return cached('career', () => {
    const [nlo, nhi] = CAREER_COUNT.nonSensitive;
    const [slo, shi] = CAREER_COUNT.sensitive;
    const non = stepGrid(nlo, nhi);
    const sens = stepGrid(slo, shi);
    const sw = sens.map((c) => Math.exp(-(c - slo) / CAREER_COUNT.sensitiveScale));
    const swTotal = sw.reduce((a, b) => a + b, 0);
    return drawFrom([...non, ...sens], [...non.map(() => (1 - CAREER_COUNT.sensitiveShare) / non.length), ...sw.map((w) => (CAREER_COUNT.sensitiveShare * w) / swTotal)]);
  });
}

/** The draw kept to a generated tier's counts (a standout's one step up). */
const tierDraw = (group: 'order' | 'other', tier: 'gifted' | 'prodigy'): CountDraw => cached(`${group}:${tier}`, () => within(npcCountDraw(group), ...GENERATED_RANGE[tier]));

/**
 * A generated NPC's count (D-706): a seeded draw on its group's curve (the tier follows from the count). A standout (a rare
 * commander, D-667: every domain one talent step higher) draws again inside the next tier up, prodigy staying prodigy; a career
 * NPC's hidden count is not a talent and does not step.
 */
export function npcForceCount(seed: string, group: NpcCountGroup, standout = false): number {
  const [u1, r] = nextFloat(seedRng(`${seed}:midichlorians`));
  const c = pick(npcCountDraw(group), u1);
  if (!standout || group === 'career') return c;
  const t = generatedTier(c);
  if (t === 'prodigy') return c;
  const [u2] = nextFloat(r);
  return pick(tierDraw(group, t === 'none' ? 'gifted' : 'prodigy'), u2);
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

/**
 * A generated NPC's count from its generation inputs: minions keep the anchor (pace 1.0, no talents, D-704); others the count
 * generation stored, else (inputs stored before D-706) a draw for the path's group (the Order's curve for the Jedi and Sith).
 */
export const npcCountOf = (gen: { seed: string; path: string; forceCount?: number | undefined; minionGrade: number | null }): number =>
  gen.minionGrade !== null ? TIER_ANCHOR.none : (gen.forceCount ?? npcForceCount(gen.seed, pathGroup(gen.path)));
/** A path's count group when no role says otherwise: careers the career draw, outsiders "other", the Jedi and Sith the Order. */
export const pathGroup = (path: string): NpcCountGroup => (path === 'career' ? 'career' : path === 'outsider' ? 'other' : 'order');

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
