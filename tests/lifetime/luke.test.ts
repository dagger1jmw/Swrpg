// Luke lifetime test (70 years; progression-targets §2, §6 tests 1-3; progression-numbers §20 test 3).
// D-704, D-705 (Jared, 1 Dec 2026): this profile trains at the prodigy pace (prodigy tier, count 19,000) although its canon design count is
// 27,700 (data/midichlorians.config CANON_COUNTS). The difference is on purpose: the canon training pace reflects the life lived
// (a late start at 19, interrupted training), not raw potential. Not to be "fixed" by moving the profile to its design count.
import { beforeAll, describe, expect, it } from 'vitest';
import { runLifetime, type LifeResult } from '../support/lifetime';
import { selectLifespan, selectLifestyle } from '../../src/features/progression/selectors';
import { LUKE_AGES, LUKE_BODY, LUKE_FORCE, expectMilestones, expectNotFasterThanAnakin, expectWithin4x, lukeLateLife } from './checks';
import { LUKE, TARGETS, gated } from './profiles';

let r: LifeResult;
beforeAll(() => {
  r = runLifetime(gated(LUKE), 70, { track: [...LUKE_FORCE, ...LUKE_BODY] });
  console.info(`[report ${'luke'}] milestones ${JSON.stringify(r.milestones)} E@41/61 ${JSON.stringify(r.eAtMilestone)} bank share ${(r.bankShare * 100).toFixed(1)}% wounded days by age ${JSON.stringify(r.woundedDaysByAge)} combat share by year ${JSON.stringify(r.yearCombat.map((c, i) => Math.round((c / Math.max(1, r.yearMain[i]!)) * 100)))}`);
}, 600_000);

describe('Luke lifetime (70 years)', () => {
  it('every milestone of Force Control within +/-20%', () => expectMilestones(r, TARGETS.luke));
  it('never faster than Anakin, never beyond 4.0x', () => {
    expectNotFasterThanAnakin(r);
    expectWithin4x(r);
  });
  it('still gaining Force levels after 40 years of training and at 60 (targets test 3, numbers test 3)', () => {
    const fc = r.levelsByYear.map((o) => o['forceControl']!);
    expect(fc[40]!).toBeGreaterThan(fc[39]!);
    expect(fc[41]!).toBeGreaterThan(fc[40]!);
    // progression-numbers §12 reference: Force ~116 at 62 (a reference, not a tolerance band).
    expect(fc[42]!).toBeGreaterThan(100);
  });
  // D-474 (Jared): two gates in place of "effective physical performance peaks at 58-68". Fate of the Jedi is his last
  // appearance, so nothing caps his growth in the Force, but his body declines.
  it(`the body: Strength, Agility and Endurance have each peaked by 68 (within ${LUKE_AGES.peakTolerance}, D-577) and are at most 5% below the peak at 64 (D-728)`, () => {
    const l = lukeLateLife(r.levelsByYear, r.startAge);
    const life = selectLifespan(r.state);
    console.info(`[report luke body] lifespan at the end (age ${r.startAge + 70}) ${life.h.toFixed(1)} (${selectLifestyle(r.state)}: base ${life.base.toFixed(1)}, term ${life.term}, Force ${life.force.toFixed(1)}) peaks ${JSON.stringify(l.peaks)} off the peak at 64 ${JSON.stringify(l.offAt64)} at 75 ${JSON.stringify(l.offAt75)} (75 within 5%: ${l.slow75}) levels at 64 ${JSON.stringify(LUKE_BODY.map((k) => r.levelsByYear[64 - r.startAge - 1]![k]))} at 75 ${JSON.stringify(LUKE_BODY.map((k) => r.levelsByYear[75 - r.startAge - 1]![k]))}`);
    expect(l.body, JSON.stringify(l)).toBe(true);
  });
  it('the Force: every Force skill he trains is still rising at his last appearance (63), with no upper bound', () => {
    expect(lukeLateLife(r.levelsByYear, r.startAge).force).toBe(true);
  });
});
