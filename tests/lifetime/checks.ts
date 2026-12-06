// Shared lifetime assertions (progression-targets §6 tests 1, 2 and 5; progression-numbers §20 test 1).
import { expect } from 'vitest';
import { PACE_CAP } from '../../src/data/progression.config';
import { xpForLevel } from '../../src/engine/curve';
import { yAvg } from '../../src/engine/paceClamp';
import type { LifeResult } from '../support/lifetime';
import { TARGETS } from './profiles';

export const TIERS = [21, 41, 61, 81, 101] as const;

/** Every milestone within +/-20% of its target. */
/** `latest`: a tier's own upper bound in years, in place of +20% (a logged exception; see the caller). */
export function expectMilestones(r: LifeResult, targets: Record<number, number>, latest: Readonly<Record<number, number>> = {}): void {
  for (const t of TIERS) {
    const got = r.milestones[t];
    expect(got, `tier ${t} reached`).toBeDefined();
    const msg = `tier ${t}: ${got!.toFixed(2)} y vs target ${targets[t]}`;
    if (latest[t] !== undefined) {
      expect(got!, msg).toBeLessThanOrEqual(latest[t]!);
      expect(got!, msg).toBeGreaterThanOrEqual(targets[t]! * 0.8);
    } else expect(Math.abs(got! / targets[t]! - 1), msg).toBeLessThanOrEqual(0.2);
  }
}

/**
 * Test 2, first half: no profile beats the max (Anakin) profile's pace at any tier. Anakin's own test keeps
 * each of his milestones at or before 1.2 x his target, so a profile that needs at least that long is
 * never faster than Anakin.
 */
export function expectNotFasterThanAnakin(r: LifeResult): void {
  for (const t of TIERS) expect(r.milestones[t]!, `tier ${t}`).toBeGreaterThanOrEqual(TARGETS.anakin[t] * 1.2);
}

/**
 * The fastest a tier can be reached at 4.0x the Average (Jared, D-235): XP at PACE_CAP x Y_avg(age) a year from the
 * profile's start age, integrated day by day until the tier's XP. Years since the start. Since D-457 the clamp caps XP per
 * hour of a skill; this yearly floor stays the lifetime check of the 4.0x ceiling.
 */
export function paceFloorYears(startAge: number, tier: number): number {
  const need = xpForLevel(tier);
  let xp = 0;
  for (let d = 0; d < 200 * 365; d++) {
    xp += (PACE_CAP * yAvg(startAge + d / 365)) / 365;
    if (xp >= need) return (d + 1) / 365;
  }
  return Infinity;
}

/**
 * Test 2, second half: no tier is reached faster than 4.0x the Average pace (the D-48 clamp holds it). Since D-235 the
 * floor is the clamp's own reference (paceFloorYears from the profile's start age), not the Average's target / 4.
 */
export const within4xFloor = (r: LifeResult): Record<number, number> => Object.fromEntries(TIERS.map((t) => [t, paceFloorYears(r.startAge, t)]));
export function expectWithin4x(r: LifeResult): void {
  const floor = within4xFloor(r);
  for (const t of TIERS) expect(r.milestones[t]!, `tier ${t}`).toBeGreaterThanOrEqual(floor[t]!);
}

/**
 * Luke's two late-life gates (Jared, D-474), from the years' tracked levels (index i = age startAge + i + 1). The body: his
 * Strength, Agility and Endurance (the stat as his body holds it, without the Force boost) have each peaked by 68, and at 64 each is at
 * most 5% below its peak (m9-lifespans, D-728, re-anchoring D-577 to the lore: Legends shows him fighting at his best at 63-64, Crucible
 * and Fate of the Jedi, about 44-45 ABY; his death date is unknown, so nothing tests when he dies). "Peaked by 68" is read with a
 * tolerance (Jared, 27 Nov 2026, m9-tune3 item 4, D-577): no level after 68 more than `peakTolerance` above the level at 68. At 75 his
 * figures are reported (`at75`, the old "at most 5% off the peak at 75", D-474) and not gated, unless `keep75` is set. The Force: every
 * Force skill he trains is still rising at his last appearance (63, Fate of the Jedi); no upper bound.
 */
export const LUKE_BODY = ['body:strength', 'body:agility', 'body:endurance'] as const;
export const LUKE_FORCE = ['forceControl', 'forceSense', 'forceSpeed'] as const;
export const LUKE_AGES = { bodyBy: 68, best: 64, bestLoss: 0.05, force: 63, slowAt: 75, slowLoss: 0.05, peakTolerance: 0.05, keep75: false } as const;
export function lukeLateLife(levelsByYear: readonly Readonly<Record<string, number>>[], startAge: number): { peaks: Record<string, number>; offAt64: Record<string, number>; offAt75: Record<string, number>; body: boolean; slow75: boolean; force: boolean } {
  const at = (k: string, age: number): number => levelsByYear[age - startAge - 1]![k]!;
  const peaks: Record<string, number> = {};
  const offAt64: Record<string, number> = {};
  const offAt75: Record<string, number> = {};
  let body = true;
  let slow75 = true;
  for (const k of LUKE_BODY) {
    const row = levelsByYear.map((o) => o[k]!);
    const peak = Math.max(...row);
    peaks[k] = startAge + row.indexOf(peak) + 1;
    offAt64[k] = 1 - at(k, LUKE_AGES.best) / peak;
    offAt75[k] = 1 - at(k, LUKE_AGES.slowAt) / peak;
    const by = at(k, LUKE_AGES.bodyBy);
    const later = Math.max(...row.slice(LUKE_AGES.bodyBy - startAge));
    if (later > by + LUKE_AGES.peakTolerance || offAt64[k]! > LUKE_AGES.bestLoss) body = false;
    if (offAt75[k]! > LUKE_AGES.slowLoss) slow75 = false;
  }
  if (LUKE_AGES.keep75 && !slow75) body = false;
  const force = LUKE_FORCE.every((k) => at(k, LUKE_AGES.force) > at(k, LUKE_AGES.force - 1));
  return { peaks, offAt64, offAt75, body, slow75, force };
}

/** Combat share of the main specialty's XP per training year (index = years since the start). */
export const combatShare = (r: LifeResult, i: number): number => (r.yearMain[i]! > 0 ? r.yearCombat[i]! / r.yearMain[i]! : 0);
