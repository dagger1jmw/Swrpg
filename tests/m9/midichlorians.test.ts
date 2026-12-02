// m9-midichlorians (Jared, 1 Dec 2026; D-704; report docs-v2/reports/m9-midichlorians.md): the midi-chlorian count replaces the
// Force talent tier. One smooth curve sets the Force pace, another the Force-skill ceiling; creation sets the count; canon figures
// and generated NPCs get theirs; the narrator sees it in the state block only.
import { describe, expect, it } from 'vitest';
import { makeEstimator } from '../../src/ai/tokenRatio';
import { CANON_COUNTS, COUNT, NPC_CURVE, TIER_ANCHOR } from '../../src/data/midichlorians.config';
import { CROSS_TALENT, TALENT_LEVELS, TALENT_MULT, TALENT_POINTS } from '../../src/data/progression.config';
import { CANON_BY_ID } from '../../src/data/canonNpcs';
import { absDayFromDate } from '../../src/engine/calendar';
import { xpForLevel } from '../../src/engine/curve';
import { smoothInterp } from '../../src/engine/interp';
import { canonForceCount, countCost, countForCeiling, countRange, countTier, creationCount, crossTalentFrom, curveSigma, drawProbs, forceCeiling, forceCountOf, forcePace, generatedTier, npcCountDraw, npcCountOf, npcForceCount, shareFrom, snapCount } from '../../src/engine/midichlorians';
import { rollNpcInputs } from '../../src/engine/npcGen';
import { poolCeiling } from '../../src/engine/precogTrial';
import { crossTalentMult, talentMult } from '../../src/engine/speed';
import { computeCreation, talentCost, type CreationInput } from '../../src/features/character/creation';
import { canonFigureLevelsAt, selectCanonForceCount } from '../../src/features/npcs/selectors';
import { selectForceCeiling, selectForceCount, selectForceCountShown, selectLevelExact } from '../../src/features/progression/selectors';
import type { GameState } from '../../src/state/gameState';
import { stateBlock } from '../../src/turn/context';
import { TEST_START_DATE } from '../support/dates';
import { base } from '../support/schemaSituations';

const START = absDayFromDate(TEST_START_DATE);
const born = (age: number): number => START - Math.round(age * 368);
const make = (age: number, over: Partial<CreationInput> = {}): CreationInput => ({
  name: 'Kael',
  birthDay: born(age),
  startDay: START,
  speciesId: 'human',
  path: 'jedi',
  archetype: 'jediGuardian',
  rank: 'knight',
  trainingStartAge: 4,
  talents: {},
  dominantHand: 'right',
  ...over,
});
const withCount = (s: GameState, forceCount?: number): GameState => ({ ...s, character: { ...s.character, ...(forceCount !== undefined ? { forceCount } : {}) } });
const est = makeEstimator(4);

describe('item 1-2: the pace curve', () => {
  it('passes through today\'s talent multipliers at the tier anchors, so the calibration holds exactly', () => {
    for (const t of TALENT_LEVELS) expect(forcePace(TIER_ANCHOR[t])).toBe(TALENT_MULT[t]);
    expect([forcePace(10_000), forcePace(13_000), forcePace(19_000), forcePace(27_700)]).toEqual([1.0, 1.25, 1.5, 1.8]);
  });
  it('is smooth and monotone, and nearly flat below 10,000', () => {
    let prev = -Infinity;
    for (let c = COUNT.sensitiveMin; c <= COUNT.max; c += 50) {
      const p = forcePace(c);
      expect(p).toBeGreaterThanOrEqual(prev - 1e-12);
      if (prev !== -Infinity) expect(p - prev).toBeLessThan(0.01); // no steps: 50 counts never move it a full 1%
      prev = p;
    }
    expect(forcePace(7_000)).toBeGreaterThanOrEqual(0.97);
    expect(forcePace(10_000) - forcePace(7_000)).toBeLessThan(0.03);
  });
  it('talentMult reads the count on the Force domain only; a tier with no count gives its old multiplier', () => {
    expect(talentMult({ force: 'prodigy' }, 'forceControl')).toBe(1.5);
    expect(talentMult({}, 'forceControl', 16_000)).toBeCloseTo(forcePace(16_000), 12);
    expect(talentMult({ force: 'exceptional' }, 'forceControl', 10_000)).toBe(1.0); // the count wins over a stale tier
    expect(talentMult({ combat: 'gifted' }, 'soresu', 27_700)).toBe(TALENT_MULT.gifted); // combat stays on its tier
  });
  it('the cross-talent combat bonus (x1.1) applies from 19,000', () => {
    expect(crossTalentMult({}, 'soresu', 18_900)).toBe(1);
    expect(crossTalentMult({}, 'soresu', 19_000)).toBe(CROSS_TALENT);
    expect(crossTalentMult({ force: 'prodigy' }, 'soresu')).toBe(CROSS_TALENT);
    expect(crossTalentMult({}, 'forceControl', 27_700)).toBe(1);
  });
});

describe('item 1, 3: the ceiling curve', () => {
  it('flat at the top: 19,000 reaches 130, 27,700 reaches 138; 7,000 and 10,000 above every untalented value today', () => {
    expect(forceCeiling(19_000)).toBe(130);
    expect(forceCeiling(27_700)).toBe(138);
    expect(forceCeiling(7_000)).toBe(118);
    expect(forceCeiling(10_000)).toBe(120);
    const slopeTop = (forceCeiling(27_700) - forceCeiling(19_000)) / 8_700;
    const slopeMid = (forceCeiling(19_000) - forceCeiling(10_000)) / 9_000;
    expect(slopeTop).toBeLessThan(slopeMid);
    let prev = -Infinity;
    for (let c = 2_500; c <= COUNT.max; c += 50) {
      expect(forceCeiling(c)).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = forceCeiling(c);
    }
  });
  it('the player\'s Force stats never pass it; other skills and Force abilities are not held', () => {
    const s0 = base();
    const s = { ...s0, progression: { ...s0.progression, skills: { ...s0.progression.skills, forceControl: { xp: xpForLevel(135), rust: 0, lastPracticedDay: null }, telekinesis: { xp: xpForLevel(135), rust: 0, lastPracticedDay: null } } } } as GameState;
    expect(selectForceCeiling(s)).toBe(120);
    expect(selectLevelExact(s, 'forceControl')).toBe(120);
    expect(selectLevelExact(s, 'telekinesis')).toBeCloseTo(135, 6);
    expect(selectLevelExact(withCount(s, 27_700), 'forceControl')).toBeCloseTo(135, 6);
  });
  it('the closed form (creation and every NPC line) holds the Force stats and their starting XP at the ceiling', () => {
    const r = computeCreation(make(95, { path: 'sith', archetype: 'sithInquisitor', rank: 'lord', trainingStartAge: 14, npc: true, forceCount: 4_000 }));
    expect(r.errors).toEqual([]);
    expect(r.levels['forceOutput']).toBeCloseTo(forceCeiling(4_000), 9);
    expect(r.startingXp['forceOutput']!).toBeLessThanOrEqual(xpForLevel(forceCeiling(4_000)) + 1e-6);
    const free = computeCreation(make(95, { path: 'sith', archetype: 'sithInquisitor', rank: 'lord', trainingStartAge: 14, npc: true }));
    expect(free.levels['forceOutput']!).toBeGreaterThan(forceCeiling(4_000));
  });
  it('the reserve pool keeps 500 x (count / 10,000)^1.5 (force-reserve §11); Vader stays at about 80% of the Emperor', () => {
    expect(poolCeiling(10_000)).toBe(500);
    expect(poolCeiling(19_000)).toBeCloseTo(1309.5, 0);
    // D-323 amended: permanent loss max(0, 0.61 - 0.30) x 1.3 = 40.3%; the psychological part 20% -> 14.3% (D-704) with Palpatine
    // at 19,000 (17,300 before): with 20% Vader would sit at 0.70.
    const permanent = Math.max(0, 0.61 - 0.3) * 1.3;
    const vader = (psych: number): number => ((1 - permanent - psych) * poolCeiling(27_700)) / poolCeiling(CANON_COUNTS['lore:palpatine']!.count);
    expect(vader(0.2)).toBeCloseTo(0.7, 2);
    expect(vader(0.143)).toBeCloseTo(0.8, 2);
  });
});

describe('item 4: creation', () => {
  it('talent points by band: up to 12,900 free; 13,000-18,900 1; 19,000-23,900 2; 24,000-27,700 3', () => {
    expect([7_000, 12_900, 13_000, 18_900, 19_000, 23_900, 24_000, 27_700].map(countCost)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect([12_900, 13_000, 19_000, 24_000].map(countTier)).toEqual(['none', 'gifted', 'prodigy', 'exceptional']);
    expect(talentCost({ combat: 'gifted', force: 'exceptional' }, 13_000)).toBe(2); // the count replaces the Force tier
    expect(talentCost({ force: 'prodigy' })).toBe(2); // no count: the tier as before
  });
  it('the talent limit applies as it does to tiers; ignoring it is allowed and flags the campaign', () => {
    expect(computeCreation(make(24, { forceCount: 24_000, talents: { combat: 'gifted' } })).errors.join(' ')).toMatch(`limit is ${TALENT_POINTS}`);
    expect(computeCreation(make(24, { forceCount: 24_000 })).errors).toEqual([]);
    const free = computeCreation(make(24, { forceCount: 27_700, talents: { combat: 'exceptional' }, ignoreTalentLimit: true }));
    expect(free.errors).toEqual([]);
    expect(free.unbalanced).toBe(true);
  });
  it('ranges by path, snapping to 100: Jedi and Sith 7,000-27,700; outsiders and Force-sensitive careers from 5,000; others hidden', () => {
    expect(countRange('jedi', false)).toEqual({ lo: 7_000, hi: 27_700 });
    expect(countRange('sith', false)).toEqual({ lo: 7_000, hi: 27_700 });
    expect(countRange('outsider', false)).toEqual({ lo: 5_000, hi: 27_700 });
    expect(countRange('career', true)).toEqual({ lo: 5_000, hi: 27_700 });
    expect(countRange('career', false)).toBeNull();
    expect(creationCount('jedi', false, 12_345)).toBe(12_300);
    expect(creationCount('jedi', false, 3_000)).toBe(7_000);
    expect(creationCount('career', false, 20_000)).toBe(COUNT.nonSensitiveDefault);
    expect(snapCount(30_000)).toBe(27_700);
  });
  it('the count moves the starting Force levels along the curve (a higher count trains the Force faster)', () => {
    const lv = (c: number): number => computeCreation(make(30, { forceCount: c })).levels['forceControl']!;
    expect(lv(13_000)).toBeCloseTo(computeCreation(make(30, { talents: { force: 'gifted' } })).levels['forceControl']!, 9);
    expect(lv(16_000)).toBeGreaterThan(lv(13_000));
    expect(lv(19_000)).toBeGreaterThan(lv(16_000));
  });
  it('old saves map each tier to its anchor; the sheet shows the count for Force users only', () => {
    expect(forceCountOf({ talents: {} })).toBe(10_000);
    expect(forceCountOf({ talents: { force: 'gifted' } })).toBe(13_000);
    expect(forceCountOf({ talents: { force: 'prodigy' } })).toBe(19_000);
    expect(forceCountOf({ talents: { force: 'exceptional' } })).toBe(27_700);
    const jedi = base();
    expect(selectForceCount(jedi)).toBe(10_000);
    expect(selectForceCountShown(withCount(jedi, 15_200))).toBe(15_200);
    const career = base({ path: 'career' });
    expect(selectForceCountShown(career)).toBeNull();
    expect(selectForceCountShown(withCount(career, COUNT.nonSensitiveDefault))).toBeNull();
    expect(selectForceCountShown(withCount(career, 5_000))).toBe(5_000);
  });
});

describe('item 5: canon figures and NPCs', () => {
  it('the canon design counts, and the rest at their tier\'s anchor unless a sheet or the lore says otherwise', () => {
    expect(canonForceCount('lore:luke-skywalker', 138)).toBe(27_700);
    expect(canonForceCount('lore:anakin-skywalker', 0)).toBe(27_700);
    expect(canonForceCount('lore:yoda', 0)).toBe(19_800);
    expect(canonForceCount('lore:palpatine', 0)).toBe(19_000);
    expect(canonForceCount('lore:obi-wan-kenobi', 0)).toBe(13_000);
    expect(canonForceCount('lore:orgus-din', 84)).toBe(7_000);
    expect(canonForceCount('lore:satele-shan', 94)).toBe(10_000);
    expect(canonForceCount('lore:somebody', 125)).toBe(countForCeiling(125));
    expect(selectCanonForceCount(CANON_BY_ID.get('lore:vitiate')!)).toBe(23_200);
    expect(forceCeiling(23_200)).toBeGreaterThanOrEqual(134);
    expect(forceCeiling(23_100)).toBeLessThan(134);
  });
  it('the lore sheets sit at or under their figures\' ceilings (Luke 138 exactly; Palpatine 128/130; Yoda 122; Obi-Wan 92; Anakin 120; Orgus Din 84)', () => {
    const c = (id: string): number => forceCeiling(CANON_COUNTS[id]!.count);
    expect(c('lore:luke-skywalker')).toBe(138);
    expect(c('lore:palpatine')).toBeGreaterThanOrEqual(130); // SW_Characters_13: FOut 130 / FCtrl 128
    expect(c('lore:yoda')).toBeGreaterThanOrEqual(122); // SW_Characters_12: FCtrl 122
    expect(c('lore:obi-wan-kenobi')).toBeGreaterThanOrEqual(92); // SW_Characters_12: FCtrl 92
    expect(c('lore:anakin-skywalker')).toBeGreaterThanOrEqual(120); // SW_Characters_12: FOut 120
    expect(c('lore:orgus-din')).toBeGreaterThanOrEqual(84);
    expect(c('lore:yoda')).toBeGreaterThan(c('lore:palpatine'));
  });
  it('Luke\'s line stops at 138, his Fate of the Jedi sheet, past 43 ABY; the sheets themselves are never cut', () => {
    const luke = CANON_BY_ID.get('lore:luke-skywalker')!;
    const at = (aby: number) => canonFigureLevelsAt(luke, -aby, absDayFromDate({ year: aby, month: 1, day: 1 }));
    expect([at(43)['forceControl'], at(43)['forceOutput']]).toEqual([138, 138]);
    for (const aby of [44, 50, 60]) for (const s of ['forceSense', 'forceControl', 'forceOutput']) expect(at(aby)[s]!).toBeLessThanOrEqual(138);
  });
  it('m9-midichlorians3 (D-706): generated Force users draw one skewed curve: floor 7,000, cap 18,900, mode 10,000, the 13,000+ share fitted', () => {
    for (const g of ['order', 'other'] as const) {
      const d = npcCountDraw(g);
      const p = drawProbs(d);
      expect(d.counts[0]).toBe(7_000);
      expect(d.counts[d.counts.length - 1]).toBe(18_900);
      expect(d.counts[p.indexOf(Math.max(...p))]).toBe(10_000);
      expect(shareFrom(d, 13_000)).toBeCloseTo(NPC_CURVE.shareFrom13k[g], 6);
      // The tail thins upward from the mode.
      for (let i = p.indexOf(Math.max(...p)); i < p.length - 1; i++) expect(p[i + 1]!).toBeLessThan(p[i]!);
    }
    expect(curveSigma('order')).toBeGreaterThan(curveSigma('other'));
    const n = 20_000;
    let at13 = 0;
    for (let i = 0; i < n; i++) {
      const c = npcForceCount(`npc:${i}`, 'order');
      expect(c % 100).toBe(0);
      if (c >= 13_000) at13++;
    }
    expect(Math.abs(at13 / n - 0.3)).toBeLessThan(0.01);
    expect(npcForceCount('same', 'order')).toBe(npcForceCount('same', 'order'));
  });
  it('D-706: no generated NPC reaches 19,000 (any group, standouts included); careers never reach 16,000', () => {
    for (let i = 0; i < 5_000; i++) {
      for (const g of ['order', 'other'] as const) {
        expect(npcForceCount(`x${i}`, g)).toBeLessThan(19_000);
        expect(npcForceCount(`x${i}`, g, true)).toBeLessThan(19_000);
      }
      expect(npcForceCount(`x${i}`, 'career', true)).toBeLessThan(16_000);
    }
    for (const role of ['jediMaster', 'sithLord', 'padawan', 'soldier', 'pilot', 'civilian'])
      for (let i = 0; i < 500; i++) {
        const gen = rollNpcInputs({ campaignSeed: 'c', npcId: `${role}${i}`, role, faction: 'republic', age: 40, year: -3661, standout: i % 2 === 0 });
        expect(npcCountOf(gen)).toBeLessThan(19_000);
        expect(gen.talents.force).not.toBe('exceptional');
      }
  });
  it('D-706: the tier follows from the count (13,000+ gifted, 16,000+ prodigy); cross-talent from the derived prodigy tier', () => {
    expect([12_900, 13_000, 15_900, 16_000, 18_900].map(generatedTier)).toEqual(['none', 'gifted', 'gifted', 'prodigy', 'prodigy']);
    for (let i = 0; i < 2_000; i++) {
      const gen = rollNpcInputs({ campaignSeed: 'c', npcId: `k${i}`, role: 'jediKnight', faction: 'jediOrder', age: 35, year: -3661 });
      expect(gen.talents.force ?? 'none').toBe(generatedTier(npcCountOf(gen)));
    }
    expect(crossTalentMult({}, 'soresu', 16_000, crossTalentFrom(true))).toBe(CROSS_TALENT);
    expect(crossTalentMult({}, 'soresu', 15_900, crossTalentFrom(true))).toBe(1);
    expect(crossTalentMult({}, 'soresu', 16_000, crossTalentFrom(false))).toBe(1); // the player and canon: from 19,000
  });
  it('D-706: career NPCs carry a hidden count: about 98% at 1,000-2,500, about 2% untrained sensitives at 5,000-15,900 skewed low', () => {
    const n = 20_000;
    const cs = Array.from({ length: n }, (_, i) => npcCountOf(rollNpcInputs({ campaignSeed: 'c', npcId: `s${i}`, role: 'soldier', faction: 'republic', age: 35, year: -3661 })));
    const non = cs.filter((c) => c <= 2_500);
    const sens = cs.filter((c) => c > 2_500);
    for (const c of non) expect(c).toBeGreaterThanOrEqual(1_000);
    for (const c of sens) expect(c >= 5_000 && c <= 15_900).toBe(true);
    expect(Math.abs(sens.length / n - 0.02)).toBeLessThan(0.004);
    expect(sens.filter((c) => c < 8_000).length).toBeGreaterThan(sens.length / 2);
  });
  it('D-706: minions keep the anchor; inputs stored before D-706 draw for their path\'s group', () => {
    const gen = rollNpcInputs({ campaignSeed: 'c', npcId: 'm', role: 'jediKnight', faction: 'jediOrder', age: 30, year: -3661 });
    expect(npcCountOf({ ...gen, minionGrade: 2 })).toBe(10_000);
    const { forceCount, ...old } = gen;
    expect(npcCountOf(old)).toBe(forceCount);
    expect(npcCountOf({ ...old, path: 'career' })).toBeLessThan(16_000);
  });
});

describe('item 6: narration', () => {
  it('the state block carries the count for a Force user, with the rule that the narrator never invents one', () => {
    const text = stateBlock(withCount(base(), 14_300), est).text;
    expect(text).toMatch(/Midi-chlorian count: 14,300 .*never invent a count/);
    expect(stateBlock(base({ path: 'career' }), est).text).not.toMatch(/Midi-chlorian/);
  });
});

describe('the smooth interpolation helper', () => {
  it('passes every anchor, never overshoots monotone data, and is flat outside', () => {
    const a = [[0, 0], [1, 1], [3, 1.5], [10, 1.6]] as const;
    for (const [x, y] of a) expect(smoothInterp(a, x)).toBe(y);
    for (let x = 0; x <= 10; x += 0.05) {
      expect(smoothInterp(a, x)).toBeLessThanOrEqual(1.6 + 1e-12);
      expect(smoothInterp(a, x + 0.05)).toBeGreaterThanOrEqual(smoothInterp(a, x) - 1e-12);
    }
    expect([smoothInterp(a, -5), smoothInterp(a, 50)]).toEqual([0, 1.6]);
  });
});
