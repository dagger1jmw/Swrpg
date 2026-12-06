// m9-lifespans (Jared, 6 Dec 2026; D-728): lifespans by class, lifestyle and the Force; the body paced by its own lifespan; canon figures
// leave at their own lifespan inside the lore window; Luke passes as a Force spirit.
import { describe, expect, it } from 'vitest';
import { CANON_BY_ID, CANON_NPCS } from '../../src/data/canonNpcs';
import { BASE_LIFESPAN, FORCE_MAX_H, LIFE_CLASSES, MEDICAL_MAX_H } from '../../src/data/lifespan.config';
import { speciesDef } from '../../src/data/species';
import { ageingStep, assumedAgeing, bodyAge } from '../../src/engine/ageing';
import { canonDepartureWords, canonLastRecordBby, canonLifeEnd, canonLifestyle, canonOffBoard, pastLifeEnd } from '../../src/engine/canonRoster';
import { baseLifespan, forceBonus, forceScore, lifeDraws, lifespan, lifestyleOf } from '../../src/engine/lifespan';
import { createMemoryStorage } from '../../src/persist/storage';
import { REGISTRY } from '../../src/state/registry';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput } from '../../src/turn/testStart';
import { selectBodyAgeNow, selectLifespan, selectLifestyle } from '../../src/features/progression/selectors';
import { CLONE_WARS_DATE } from '../support/dates';

const N = 20_000;
const ids = (tag: string) => [...Array(N).keys()].map((i) => `test:${tag}:${i}`);
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const share = (xs: readonly number[], f: (x: number) => boolean) => xs.filter(f).length / xs.length;

describe('items 1-4: the lifespan', () => {
  it('the base curve runs 85 to 140, skewed: average about 110, peak about 105, 130-140 uncommon', () => {
    const xs = ids('base').map((id) => baseLifespan(lifeDraws(id).base));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(BASE_LIFESPAN.min);
    expect(Math.max(...xs)).toBeLessThanOrEqual(BASE_LIFESPAN.max);
    expect(mean(xs)).toBeCloseTo(110, 0);
    expect(share(xs, (x) => x > 130)).toBeLessThan(0.07);
    // The peak: more lives near 105 than near 115.
    expect(share(xs, (x) => Math.abs(x - 105) < 2)).toBeGreaterThan(share(xs, (x) => Math.abs(x - 115) < 2));
  });

  it('class shifts the curve: elite about +10 with the only medical tail (rare, near 300 at most), frontier -5, slum -10', () => {
    const by = Object.fromEntries(LIFE_CLASSES.map((c) => [c, ids('class').map((id) => lifespan(lifeDraws(id), c, 0))]));
    const avg = (c: string) => mean(by[c]!.map((l) => l.h));
    expect(avg('ordinary')).toBeCloseTo(110, 0);
    expect(avg('frontier')).toBeCloseTo(105, 0);
    expect(avg('slum')).toBeCloseTo(100, 0);
    expect(avg('elite')).toBeGreaterThan(120);
    for (const c of ['ordinary', 'frontier', 'slum']) expect(by[c]!.every((l) => l.medical === 0)).toBe(true);
    const elite = by['elite']!.map((l) => l.h);
    expect(share(elite, (x) => x > 140)).toBeGreaterThan(0.05);
    expect(share(elite, (x) => x > 160)).toBeLessThan(0.03);
    expect(Math.max(...elite)).toBeLessThanOrEqual(MEDICAL_MAX_H);
  });

  it('a Jedi lives +8 in place of the class term and never takes the medical tail', () => {
    for (const id of ids('jedi').slice(0, 500)) {
      const l = lifespan(lifeDraws(id), 'jedi', 0);
      expect(l.medical).toBe(0);
      expect(l.h).toBeCloseTo(l.base + 8, 9);
    }
  });

  it('the Force bonus rises smoothly to about +25; its long tail opens past a score of 60; nothing without medicine passes 200', () => {
    expect(forceBonus(0, 0.999)).toBe(0);
    expect(forceBonus(55, 0.9999)).toBe(forceBonus(55, 0));
    expect(forceBonus(110, 0)).toBeCloseTo(25, 9);
    expect(forceBonus(100, 0.9999)).toBeGreaterThan(forceBonus(80, 0.9999));
    for (let f = 0; f < 120; f += 5) expect(forceBonus(f + 5, 0.5)).toBeGreaterThanOrEqual(forceBonus(f, 0.5));
    const top = ids('top').map((id) => lifespan(lifeDraws(id), 'jedi', 100).h);
    expect(Math.max(...top)).toBeLessThanOrEqual(FORCE_MAX_H);
  });

  it('Jedi Masters (score about 55, the generated median) typically live about 130-145; under 10% past 160, under 2% past 180', () => {
    const xs = ids('master').map((id) => lifespan(lifeDraws(id), 'jedi', 55).h);
    expect(mean(xs)).toBeGreaterThan(130);
    expect(mean(xs)).toBeLessThan(145);
    expect(share(xs, (x) => x > 160)).toBeLessThan(0.1);
    expect(share(xs, (x) => x > 180)).toBeLessThan(0.02);
    // The very strongest (a score of 100) reach far longer, rarely.
    const greats = ids('great').map((id) => lifespan(lifeDraws(id), 'jedi', 100).h);
    expect(share(greats, (x) => x > 180)).toBeGreaterThan(0);
    expect(share(greats, (x) => x > 180)).toBeLessThan(0.05);
  });

  it('the Force score is 0.6 Force Control + 0.4 Meditation; Force Control alone when Meditation is not on record', () => {
    expect(forceScore(80, 50)).toBeCloseTo(68, 9);
    expect(forceScore(80)).toBe(80);
  });
});

describe('item 5: fixed by the id, only ever upward', () => {
  it('the same id draws the same life every time; more Force never shortens it', () => {
    expect(lifespan(lifeDraws('npc:7'), 'ordinary', 40)).toEqual(lifespan(lifeDraws('npc:7'), 'ordinary', 40));
    for (const id of ids('up').slice(0, 300)) for (let f = 0; f < 120; f += 10) expect(lifespan(lifeDraws(id), 'jedi', f + 10).h).toBeGreaterThanOrEqual(lifespan(lifeDraws(id), 'jedi', f).h);
  });

  it('the player keeps the highest Force score reached in the ageing record', () => {
    const a = ageingStep(assumedAgeing(40), 41, () => 0, 60);
    expect(a.lifeForce).toBe(60);
    expect(ageingStep(a, 42, () => 0, 50).lifeForce).toBe(60);
    expect(ageingStep(a, 41, () => 0, 70).lifeForce).toBe(70);
  });

  it("a created Jedi lives the Jedi life, seeded by the character's id; a slum start the slum's", async () => {
    const s = (await createCampaign(REGISTRY, createMemoryStorage(), testStartInput({ name: 'Test', rank: 'master', age: 60, startDate: CLONE_WARS_DATE, startSecond: DEFAULT_START_SECOND, archetype: 'jediGuardian' }), { campaignId: 'life-a', branchId: 'b' }, 'life-a')).state;
    expect(selectLifestyle(s)).toBe('jedi');
    const l = selectLifespan(s);
    expect(l.term).toBe(8);
    expect(l.force).toBeGreaterThan(10);
    expect(selectBodyAgeNow(s)).toBeCloseTo(bodyAge(speciesDef('human'), 60, l.h), 6);
    expect(selectBodyAgeNow(s)).toBeLessThan(60);
    expect(selectLifestyle({ ...s, character: { ...s.character, path: 'outsider', start: { optionId: 'coruscant-lower-levels', faction: 'republic', imperialBorn: false } } })).toBe('slum');
    expect(lifestyleOf('career', 'politician')).toBe('elite');
    expect(lifestyleOf('sith', 'sithWarrior', 'lord', 'sithEmpire')).toBe('elite');
    expect(lifestyleOf('sith', 'sithWarrior', 'acolyte', 'sithEmpire')).toBe('ordinary');
  });
});

describe('item 6: the body follows its own lifespan', () => {
  it('a body reaches the same state at the same share of a life; the anchor 100 reads its own age', () => {
    const human = speciesDef('human');
    expect(bodyAge(human, 70, 100)).toBe(70);
    expect(bodyAge(human, 140, 140)).toBeCloseTo(100, 9);
    expect(bodyAge(human, 70, 140)).toBeLessThan(bodyAge(human, 70, 100));
    expect(bodyAge(human, 25, 85)).toBe(25);
    // Pellaeon at 91: an elite of average life (about 120) has the body of a Human under 80.
    expect(bodyAge(human, 91, 120)).toBeLessThan(80);
  });

  it('canon figures with no death on record leave at their own lifespan, never before the record ends', () => {
    for (const n of CANON_NPCS) {
      if (n.deathBby !== undefined) continue;
      expect(pastLifeEnd(n, canonLastRecordBby(n)), n.canonId).toBe(false);
    }
  });

  it('Luke: alive at Crucible (45 ABY), gone by Legacy (137 ABY) as a Force spirit, leaving no body', () => {
    const luke = CANON_BY_ID.get('lore:luke-skywalker')!;
    expect(canonLifestyle(luke)).toBe('jedi');
    expect(canonLastRecordBby(luke)).toBe(-45);
    expect(canonOffBoard(luke, -45)).toBeNull();
    expect(canonLifeEnd(luke, -137)).toBe('forceSpirit');
    expect(canonDepartureWords(luke, -137)).toMatch(/one with the Force, leaving no body/);
    // Only a figure the lore shows as a Force spirit passes that way.
    expect(CANON_NPCS.filter((n) => n.forceSpirit).map((n) => n.canonId)).toEqual(['lore:luke-skywalker']);
  });

  it('others go quietly of old age; a Jedi to the pyre', () => {
    const tark = CANON_BY_ID.get('lore:parkanas-tark')!;
    expect(canonDepartureWords(tark, 22)).toBe('dead: died quietly of old age; the body was given to the pyre');
    const theron = CANON_BY_ID.get('lore:theron-shan')!;
    expect(canonDepartureWords(theron, 3000)).toBe('dead: died quietly of old age');
    expect(canonDepartureWords(theron, canonLastRecordBby(theron))).toBeNull();
  });

  it('Vitiate, Khem Val and droids as built', () => {
    expect(pastLifeEnd(CANON_BY_ID.get('lore:vitiate')!, 3661)).toBe(false);
    const khem = CANON_BY_ID.get('lore:khem-val')!;
    expect(canonOffBoard(khem, 3643)).toBeNull();
    expect(pastLifeEnd(khem, 3619)).toBe(true);
    expect(pastLifeEnd(CANON_BY_ID.get('lore:t7-o1')!, -400)).toBe(false);
  });
});
