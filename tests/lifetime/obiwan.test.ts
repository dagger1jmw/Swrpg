// Obi-Wan lifetime test (70 years; progression-targets §2, §6 tests 1, 2, 5; combat-xp §5).
// D-704, D-705 (Jared, 1 Dec 2026): this profile trains at the average pace (untalented tier, count 10,000) although its canon design count is
// 13,000 (data/midichlorians.config CANON_COUNTS). The difference is on purpose: the canon training pace reflects the life lived
// (Jared: late starts, interrupted training), not raw potential. Not to be "fixed" by moving the profile to its design count.
import { beforeAll, describe, expect, it } from 'vitest';
import { runLifetime, type LifeResult } from '../support/lifetime';
import { combatShare, expectMilestones, expectNotFasterThanAnakin, expectWithin4x } from './checks';
import { OBIWAN, TARGETS, gated } from './profiles';

let r: LifeResult;
beforeAll(() => {
  // The canon childhood runs on the 5 h child's push day it was calibrated on (profile pushBudget, D-713): D-712's extra push hour is
  // the player's.
  r = runLifetime(gated(OBIWAN), 70);
  console.info(`[report ${'obiwan'}] milestones ${JSON.stringify(r.milestones)} E@41/61 ${JSON.stringify(r.eAtMilestone)} bank share ${(r.bankShare * 100).toFixed(1)}% wounded days by age ${JSON.stringify(r.woundedDaysByAge)} combat share by year ${JSON.stringify(r.yearCombat.map((c, i) => Math.round((c / Math.max(1, r.yearMain[i]!)) * 100)))}`);
}, 600_000);

describe('Obi-Wan lifetime (70 years)', () => {
  it('every milestone within +/-20%', () => expectMilestones(r, TARGETS.obiwan));
  it('never faster than Anakin, never beyond 4.0x', () => {
    expectNotFasterThanAnakin(r);
    expectWithin4x(r);
  });
  // The mean over the war years (Jared, D-159 amended): the per-year shares are reported, not gated.
  // The upper limit is 31%, widened from 30% for the injury rule (D-676: a form resting for a wound gets no spill XP, so the main form
  // earns less in the wounded war years while the combat XP stays): Jared, 1 Dec 2026 (m9-playtest5 ruling a, D-684). Not a tuning.
  it('Clone Wars years (ages 35-38): combat is 20-31% of the main-form XP, on average over the war years', () => {
    const war = [32, 33, 34].map((i) => combatShare(r, i));
    console.info(`[report obiwan] war-year shares ${war.map((x) => (x * 100).toFixed(1)).join(' / ')}%`);
    const mean = war.reduce((a, b) => a + b, 0) / war.length;
    expect(mean, 'war-year mean').toBeGreaterThanOrEqual(0.2);
    expect(mean, 'war-year mean').toBeLessThanOrEqual(0.31);
  });
  it('peacetime: combat under 10%', () => {
    for (let i = 0; i < r.yearMain.length; i++) if (i < 32 || i > 34) expect(combatShare(r, i), `age ${3 + i}`).toBeLessThan(0.1);
  });
});
