// Anakin lifetime test (70 years; the max profile; progression-targets §2, §6 tests 1, 2, 5; combat-xp §5).
// D-704, D-705 (Jared, 1 Dec 2026): this profile trains at the prodigy pace (prodigy tier, count 19,000) although its canon design count is
// 27,700 (data/midichlorians.config CANON_COUNTS). The difference is on purpose: the canon training pace reflects the life lived
// (a late start at 9, the Clone Wars in his Padawan years), not raw potential. Not to be "fixed" by moving the profile to its design count.
import { beforeAll, describe, expect, it } from 'vitest';
import { runLifetime, type LifeResult } from '../support/lifetime';
import { TIERS, combatShare, expectMilestones, expectWithin4x } from './checks';
import { ANAKIN, TARGETS, gated } from './profiles';

let r: LifeResult;
beforeAll(() => {
  // The canon childhood runs on the 5 h child's push day it was calibrated on (profile pushBudget, D-713): D-712's extra push hour is
  // the player's.
  r = runLifetime(gated(ANAKIN), 70);
  console.info(`[report ${'anakin'}] milestones ${JSON.stringify(r.milestones)} E@41/61 ${JSON.stringify(r.eAtMilestone)} bank share ${(r.bankShare * 100).toFixed(1)}% wounded days by age ${JSON.stringify(r.woundedDaysByAge)} combat share by year ${JSON.stringify(r.yearCombat.map((c, i) => Math.round((c / Math.max(1, r.yearMain[i]!)) * 100)))}`);
}, 600_000);

/**
 * Tier 81's upper bound is 16.3 years, not 1.2 x 13.5 = 16.2 (Jared, m9-playtest7b, D-703): the dressed-wound rule (m9-playtest7
 * item 5, D-702) skips the infection rolls of dressed wounds, which changes the dice sequence for the rest of the life, not the pace
 * (16.23 y with it, inside 16.2 without it). No tuning.
 */
const LATEST: Readonly<Record<number, number>> = { 81: 16.3 };

describe('Anakin lifetime (70 years)', () => {
  it('every milestone within +/-20% (tier 81: at most 16.3 y, D-703)', () => expectMilestones(r, TARGETS.anakin, LATEST));
  it('the max profile: every milestone at or before 1.2 x its target (the bound the others are held to; tier 81: 16.3 y, D-703)', () => {
    for (const t of TIERS) expect(r.milestones[t]!).toBeLessThanOrEqual(LATEST[t] ?? TARGETS.anakin[t] * 1.2);
  });
  it('never beyond 4.0x the Average pace', () => expectWithin4x(r));
  // The mean over the war years (Jared, D-159 amended): the per-year shares are reported, not gated.
  it('Clone Wars years (ages 19-22): combat is 25-35% of the main-form XP, on average over the war years', () => {
    const war = [10, 11, 12].map((i) => combatShare(r, i));
    console.info(`[report anakin] war-year shares ${war.map((x) => (x * 100).toFixed(1)).join(' / ')}%`);
    const mean = war.reduce((a, b) => a + b, 0) / war.length;
    expect(mean, 'war-year mean').toBeGreaterThanOrEqual(0.25);
    expect(mean, 'war-year mean').toBeLessThanOrEqual(0.35);
  });
});
