// Species ages (M8 checklist item 2; D-472): adult, prime and lifespan, the decline after prime, its stretch by the lifespan (D-728).
import { describe, expect, it } from 'vitest';
import { AGE_TRAINING, PRIME_H } from '../../src/data/ageing.config';
import { CANON_BY_ID } from '../../src/data/canonNpcs';
import { SPECIES, speciesDef, speciesPrime } from '../../src/data/species';
import { ageLoss, ageingStep, assumedAgeing, bodyAge, bodyAgeFromH, bodyDecline } from '../../src/engine/ageing';
import { ageFromTraining, bodyCap, humanBodyCap, humanEquivalentAge, naturalLevel, physicalPerformance, speciesAgeFromHuman, trainingAge, trainingAgeFactor, trainingIntegral } from '../../src/engine/species';
import { ageFactor, ageIntegral } from '../../src/engine/ageFactor';
import { computeCreation } from '../../src/features/character/creation';
import { canonFigureLevelsAt, canonProgressionLineAt, npcLevelsFor } from '../../src/features/npcs/selectors';
import { selectAgeing, selectBodyCap, selectLevelExact, selectLifespan, selectPerformance } from '../../src/features/progression/selectors';
import { speedPartsFor } from '../../src/features/progression/training';
import { advanceTime } from '../../src/state/advanceTime';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { progressionSliceSchema } from '../../src/features/progression/progression';
import { absDayFromDate } from '../../src/engine/calendar';
import type { GameState } from '../../src/state/gameState';
import { TEST_YEAR } from '../support/dates';

const start = absDayFromDate({ year: TEST_YEAR, month: 1, day: 1 });
const make = (age: number, startingXp: Record<string, number> = {}): GameState =>
  createInitialState<GameState>(REGISTRY, {
    campaignId: 'ageing',
    branchId: 'b1',
    seed: 'ageing',
    start: { day: start, second: 6 * 3600 },
    character: { name: 'T', birthDay: start - Math.round(age * 368), path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    startingXp,
    rank: age < 20 ? 'padawan' : 'knight',
  });
const day = (s: GameState): GameState => advanceTime(REGISTRY, s, { seconds: 86_400, reason: 'next day', source: 'turnDraft' }).state;

describe('adult, prime and lifespan', () => {
  it('every species is adult at 18, in its prime at 30 and at the end of a full life at 100 (Human-equivalent)', () => {
    for (const s of SPECIES) {
      expect(speciesPrime(s), s.id).toBeGreaterThan(s.maturity);
      expect(s.lifespan, s.id).toBeGreaterThan(speciesPrime(s));
      expect(humanEquivalentAge(s, s.maturity), s.id).toBeCloseTo(18, 9);
      expect(humanEquivalentAge(s, speciesPrime(s)), s.id).toBeCloseTo(PRIME_H, 9);
      expect(humanEquivalentAge(s, s.lifespan), s.id).toBeCloseTo(100, 9);
      for (const h of [5, 18, 24, 30, 66, 100, 130]) expect(humanEquivalentAge(s, speciesAgeFromHuman(s, h)), s.id).toBeCloseTo(h, 9);
    }
  });
  it('the age map never runs backwards', () => {
    for (const s of SPECIES) for (let a = 0; a < s.lifespan * 1.2; a += s.lifespan / 100) expect(humanEquivalentAge(s, a + 0.5), s.id).toBeGreaterThan(humanEquivalentAge(s, a));
  });
  it('a species with no sourced prime keeps the old straight line from adult to the end of a full life', () => {
    for (const s of SPECIES.filter((x) => x.prime === undefined)) {
      const a = s.maturity + 0.37 * (s.lifespan - s.maturity);
      expect(humanEquivalentAge(s, a), s.id).toBeCloseTo(18 + 0.37 * 82, 9);
    }
    expect(SPECIES.filter((x) => x.prime !== undefined).map((x) => x.id)).toEqual(['wookiee']);
  });
  it('a Wookiee is adult at 18 and in its prime around 200; Bowdaar, 177, is in his', () => {
    const w = speciesDef('wookiee');
    expect([w.maturity, w.prime, w.lifespan]).toEqual([18, 200, 400]);
    const h = humanEquivalentAge(w, CANON_BY_ID.get('lore:bowdaar')!.birthBby - 3661);
    expect(h).toBeGreaterThan(26);
    expect(h).toBeLessThanOrEqual(PRIME_H);
    expect(bodyCap('wookiee', 'strength', 177)).toBe(bodyCap('wookiee', 'strength', 200));
  });
});

describe('decline', () => {
  it('is slow at first and faster towards old age, and Agility falls first', () => {
    for (const stat of ['strength', 'agility', 'endurance'] as const) {
      let last = 0;
      for (let a = 35; a < 95; a += 10) {
        const step = bodyDecline(stat, a + 10) - bodyDecline(stat, a);
        expect(step, `${stat} ${a}`).toBeGreaterThan(last);
        last = step;
      }
      expect(bodyDecline(stat, 25)).toBe(0);
    }
    for (let a = 35; a <= 100; a += 5) expect(bodyDecline('agility', a)).toBeGreaterThan(bodyDecline('strength', a));
  });
  it('the Human Strength and Endurance caps are the old table', () => {
    for (const [a, c] of [[22, 80], [35, 80], [45, 78], [55, 74], [65, 68], [75, 58], [85, 45], [100, 25]] as const) expect(humanBodyCap(a)).toBeCloseTo(c, 9);
  });
  it('an untrained body at 75 holds what it held before: half the cap', () => {
    const n = naturalLevel('strength', 'human', 75);
    expect(n * (1 - ageLoss('strength', 75, 0))).toBeCloseTo(0.5 * 58, 9);
  });
  it('only the body declines: Willpower, Intelligence, Charisma, Force skills and forms do not', () => {
    for (const id of ['willpower', 'intelligence', 'charisma', 'forceControl', 'soresu']) expect(physicalPerformance(id, 80, 40, 10, 0.5)).toBe(80);
    expect(physicalPerformance('strength', 80, 100, 0, 0.5)).toBe(40);
    const s = make(85, { soresu: 50_000, forceSense: 50_000, strength: 5000 });
    expect(selectPerformance(s, 'soresu')).toBe(selectLevelExact(s, 'soresu'));
    expect(selectPerformance(s, 'strength')).toBeLessThan(selectLevelExact(s, 'strength'));
  });
  it('the ceilings fall too', () => {
    // At the body age its own lifespan gives (D-728; a body of 85 had the cap 45 before lifespans).
    const s = make(85);
    expect(selectBodyCap(s, 'endurance')).toBeCloseTo(humanBodyCap(bodyAge(speciesDef('human'), 85, selectLifespan(s).h)), 6);
    expect(selectBodyCap(s, 'endurance')).toBeLessThan(humanBodyCap(30));
    expect(selectBodyCap(make(85), 'agility')).toBeLessThan(selectBodyCap(make(85), 'endurance'));
  });
});

describe('the lifespan paces it (D-728, in place of the Force stretch of D-472 / D-727)', () => {
  it('only the years after prime stretch', () => {
    for (const h of [5, 18, 30]) expect(bodyAgeFromH(h, 200)).toBe(h);
    expect(bodyAgeFromH(65, 100)).toBe(65);
    expect(bodyAgeFromH(65, 140)).toBeCloseTo(30 + (35 * 70) / 110, 9);
  });
  it('the body reaches the same state at the same share of a life: the body of 100 at the lifespan', () => {
    for (const life of [85, 110, 140, 200]) expect(bodyAgeFromH(life, life)).toBeCloseTo(100, 9);
    expect(bodyAgeFromH(70, 140)).toBeLessThan(bodyAgeFromH(70, 100));
  });
  it('it never stops age', () => {
    for (let h = 30; h < 250; h += 5) expect(bodyAgeFromH(h + 5, 200)).toBeGreaterThan(bodyAgeFromH(h, 200));
  });
  it("a lifespan known only from Jedi is not stretched again: Yoda at 900 has the body of 100", () => {
    expect(bodyAge(speciesDef('yodas_species'), 900, 160)).toBeCloseTo(100, 9);
    // A Human at 100 with a lifespan of 160 is stretched.
    expect(bodyAge(speciesDef('human'), 100, 160)).toBeCloseTo(30 + (70 * 70) / 130, 9);
  });
});

describe('training', () => {
  const years = (from: number, to: number, hours: number) => {
    let a = assumedAgeing(from);
    for (let b = from; b < to; b += 0.1) a = ageingStep(a, b + 0.1, () => hours);
    return a;
  };
  it('slows the loss and cannot stop it', () => {
    const idle = years(40, 80, 0).loss.strength;
    const trained = years(40, 80, AGE_TRAINING.fullHoursPerYear).loss.strength;
    expect(trained).toBeLessThan(idle);
    expect(trained).toBeGreaterThan(0);
    expect(years(40, 80, 5000).loss.strength).toBeCloseTo(trained, 9);
  });
  it('cannot reverse it: no training and no rise in Force Control takes a loss back', () => {
    const a = years(40, 80, 0);
    const b = ageingStep(a, 60, () => 5000);
    expect(b).toEqual(a);
    expect(ageingStep(a, 81, () => 5000).loss.strength).toBeGreaterThan(a.loss.strength);
  });
  it('an old body regains less from training', () => {
    const at = (age: number) => speedPartsFor(make(age), 1)('strength')!.age;
    expect(at(70)).toBeLessThan(at(50));
    expect(at(50)).toBeLessThan(at(25));
    expect(speedPartsFor(make(70), 1)('soresu')!.age).toBeCloseTo(0.9, 9);
  });
  it('the player: tracked from prime on, day by day, and saved', () => {
    let s = make(25);
    s = day(s);
    expect(s.progression.ageing ?? null).toBeNull();
    s = make(60);
    const before = selectAgeing(s);
    s = day(day(s));
    expect(s.progression.ageing!.bodyAge).toBeGreaterThan(before.bodyAge);
    expect(s.progression.ageing!.loss.agility).toBeGreaterThan(before.loss.agility);
    expect(progressionSliceSchema.parse(JSON.parse(JSON.stringify(s.progression)))).toEqual(s.progression);
    const { ageing, ...old } = s.progression;
    void ageing;
    expect(progressionSliceSchema.safeParse(old).success).toBe(true);
  });
});

describe('training counts in real years; only the body follows the Human-equivalent age (D-474)', () => {
  const w = speciesDef('wookiee');
  it('the training age: childhood at the species pace, then a year a year; the inverse holds', () => {
    for (const s of SPECIES) {
      expect(trainingAge(s, s.maturity), s.id).toBeCloseTo(18, 9);
      expect(trainingAge(s, s.maturity + 37), s.id).toBeCloseTo(55, 9);
      for (const t of [3, 12, 18, 40, 300]) expect(trainingAge(s, ageFromTraining(s, t)), s.id).toBeCloseTo(t, 9);
    }
    for (const a of [4, 17, 30, 64.5, 120]) expect(trainingAge(speciesDef('human'), a)).toBeCloseTo(a, 9);
  });
  it('a Human counts exactly as before', () => {
    for (const row of ['technique', 'wisdom', 'physical', 'academic'] as const) for (const [a, b] of [[4, 12], [4, 30], [25, 98]] as const) {
      expect(trainingIntegral(speciesDef('human'), row, a, b)).toBeCloseTo(ageIntegral(row, a, b), 9);
      expect(trainingAgeFactor(speciesDef('human'), row, b)).toBeCloseTo(ageFactor(row, b), 9);
    }
  });
  it('a Wookiee of 200 is trained by 182 adult years, a Talz of 52 by 34', () => {
    expect(trainingIntegral(w, 'academic', 18, 200)).toBeCloseTo(182, 9);
    expect(trainingIntegral(w, 'technique', 60, 200)).toBeCloseTo(0.9 * 140, 9);
    expect(trainingIntegral(speciesDef('talz'), 'academic', 18, 52)).toBeCloseTo(34, 9);
    // A childhood counts its own years, but no more than a Human's (D-508): 10 for a Chiss, 18 for a Hutt (was 200).
    expect(trainingIntegral(speciesDef('chiss'), 'academic', 0, 18)).toBeCloseTo(10, 9);
    expect(trainingIntegral(speciesDef('hutt'), 'academic', 0, 18)).toBeCloseTo(18, 9);
  });
  it('physical training follows the body: a Wookiee of 18 to 200 trains at the factor of a Human of 18 to 30', () => {
    expect(trainingIntegral(w, 'physical', 18, 200)).toBeCloseTo((ageIntegral('physical', 18, 30) * 182) / 12, 6);
    expect(trainingAgeFactor(w, 'physical', 200)).toBeCloseTo(ageFactor('physical', 30), 9);
    expect(trainingAgeFactor(w, 'technique', 200)).toBeCloseTo(0.9, 9);
    // The numeric integral agrees across prime and the end of a full life.
    let sum = 0;
    for (let i = 0; i < 32_000; i++) sum += 0.01 * trainingAgeFactor(w, 'physical', 100 + 0.01 * i + 0.005);
    expect(trainingIntegral(w, 'physical', 100, 420)).toBeCloseTo(sum, 2);
  });
  it('ranks and the mind go by the training age: a Wookiee is knighted at 25, with a 60-year-old mind at 60 and a young body', () => {
    const knight = computeCreation({ name: 'W', birthDay: start - 200 * 368, startDay: start, speciesId: 'wookiee', path: 'jedi', archetype: 'jediGuardian', rank: 'knight', trainingStartAge: 4, talents: {}, dominantHand: 'right', storyException: true });
    expect(knight.errors).toEqual([]);
    expect(knight.facts.join(' ')).toMatch(/Knighted at about age 25/);
    expect(naturalLevel('willpower', 'wookiee', 60)).toBe(naturalLevel('willpower', 'human', 60));
    expect(humanEquivalentAge(w, 60)).toBeLessThan(21);
  });
  it('every species trains in the generator from its own childhood (a Chiss and a Hutt had no levels)', () => {
    const gen = { archetype: 'jediGuardian', path: 'jedi' as const, talents: {}, startAge: 4, warYears: 0, rank: 'knight', seed: 'x', minionGrade: 1 };
    for (const s of SPECIES) {
      const l = npcLevelsFor(gen, s.id, s.maturity + 12, start);
      expect(l['soresu'] ?? 0, s.id).toBeGreaterThan(40);
    }
    // Under the species' ceilings (D-474): a Wookiee's Endurance stops at 100 (the line under a sheet; without one it stops training first, D-506).
    expect(npcLevelsFor(gen, 'wookiee', 199, start, undefined, false, false, true)['endurance']).toBeCloseTo(100, 6);
    // Past a full life a figure accrues no more (D-429).
    expect(npcLevelsFor(gen, 'talz', 60, start)['soresu']).toBe(npcLevelsFor(gen, 'talz', 52, start)['soresu']);
  });
});

describe('NPCs and canon figures', () => {
  it('an old NPC keeps its form and loses its body', () => {
    const gen = { archetype: 'jediConsular', path: 'jedi' as const, talents: {}, startAge: 4, warYears: 0, rank: 'master', seed: 'x', minionGrade: 1 };
    const at = (age: number) => npcLevelsFor(gen, 'human', age, start);
    expect(at(90)['agility']!).toBeLessThan(at(45)['agility']!);
    expect(at(90)['forceKnowledge']!).toBeGreaterThanOrEqual(at(45)['forceKnowledge']!);
  });
  it("a canon figure's sheet stands at its date and its body falls after it", () => {
    const orgus = CANON_BY_ID.get('lore:orgus-din')!;
    const a = orgus.anchors.find((x) => x.complete)!;
    const now = canonFigureLevelsAt(orgus, a.bby, start);
    // The sheet, or the line the game would generate where that is higher (D-494).
    const line = canonProgressionLineAt(orgus, a.bby, start);
    for (const k of ['strength', 'agility', 'endurance']) if (a.levels[k] !== undefined) expect(now[k]!, k).toBeGreaterThanOrEqual(Math.min(a.levels[k]!, line[k]!) - 1e-6);
    expect(now['forceControl']).toBeCloseTo(a.levels['forceControl']!, 6);
    expect(now['djemSo']!).toBeGreaterThanOrEqual(a.levels['djemSo']!);
    const later = canonFigureLevelsAt(orgus, a.bby - 15, start);
    expect((later['agility'] ?? 0) / Math.max(1, now['agility'] ?? 1)).toBeLessThan((later['forceControl'] ?? 0) / Math.max(1, now['forceControl'] ?? 1));
  });
});
