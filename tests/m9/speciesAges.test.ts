// m9-fix-species-ages (Jared, 29 Nov 2026; D-603): every rank and selection age reads the training age (D-474). A Hutt Initiate
// meets the Trials and the Council of Reassignment at the stages of its own long childhood; a Wookiee (adult at 18) is a Human.
import { describe, expect, it } from 'vitest';
import { ageFromTraining, speciesDef, trainingAge } from '../../src/data/species';
import { absDayFromDate, dateFromAbsDay, DAYS_PER_YEAR } from '../../src/engine/calendar';
import { selectAgeWords, selectExactAge, selectTrainingAge } from '../../src/features/character/selectors';
import { selectNpcAgeOrDefault, selectNpcGen, selectNpcLevels } from '../../src/features/npcs/selectors';
import { selectDaysUntilTrialsOpen, selectTrialBlock } from '../../src/features/ranks/selectors';
import { quizPlan } from '../../src/features/traits/selectors';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createMemoryStorage } from '../../src/persist/storage';
import { createCampaign } from '../../src/turn/campaign';
import { JARED_INPUT } from '../repro/_jared';

const HUTT = speciesDef('hutt');
const START = { year: -3661, month: 1, day: 1 };

/** An Initiate of the species at the training age `t` (a Human-equivalent stage), trained from training age 5. */
async function initiate(speciesId: string, t: number, id: string): Promise<GameState> {
  const sp = speciesDef(speciesId);
  const ageDays = Math.round(ageFromTraining(sp, t) * DAYS_PER_YEAR);
  const birth = dateFromAbsDay(absDayFromDate(START) - ageDays);
  const input = { ...JARED_INPUT, name: `${speciesId} initiate`, birthDate: birth, startDate: START, creation: { ...JARED_INPUT.creation!, speciesId, trainingStartAge: ageFromTraining(sp, 5) } };
  return (await createCampaign(REGISTRY, createMemoryStorage(), input as never, { campaignId: id, branchId: 'b' }, 'x')).state;
}

const atAge = (s: GameState, years: number): GameState => ({ ...s, clock: { ...s.clock, now: { ...s.clock.now, day: s.character.birthDay + Math.round(years * DAYS_PER_YEAR) } } });

describe('m9-fix-species-ages: rank ages read the training age', () => {
  it('a Hutt Initiate: the Trials open at training age 10 (about 111 calendar years), the Council of Reassignment at 13 (about 144)', async () => {
    const s = await initiate('hutt', 8, 'hutt');
    expect(selectExactAge(s)).toBeGreaterThan(70);
    expect(selectTrainingAge(s)).toBeCloseTo(8, 1);
    // At 13 calendar years (a toddler by Hutt reckoning) nothing of the kind happens.
    expect(selectTrialBlock(atAge(s, 13), 'initiate')).toMatch(/age 10/);
    expect(selectTrialBlock(atAge(s, 100), 'initiate')).toMatch(/age 10/);
    expect(selectTrialBlock(atAge(s, ageFromTraining(HUTT, 10.05)), 'initiate')).not.toMatch(/age 10/);
    expect(ageFromTraining(HUTT, 10)).toBeCloseTo(111.1, 1);
    expect(ageFromTraining(HUTT, 13)).toBeCloseTo(144.4, 1);
    // The sheet and the narrator: the real age, with the stage.
    expect(selectAgeWords(s)).toMatch(/^age 8\d, still a child by Hutt reckoning$/);
  }, 60_000);

  // m9-playtest2 item 4 (D-637): the skip's bound is the Council of Reassignment's training age (13), in the species' calendar days;
  // the skip itself stops on the Trials notice.
  it('the skip to the Trials is bounded by the calendar day of the training age 13, for a Hutt', async () => {
    const s = await initiate('hutt', 8, 'hutt2');
    const days = selectDaysUntilTrialsOpen(s)!;
    const at = atAge(s, selectExactAge(s) + (days + 2) / DAYS_PER_YEAR);
    expect(selectTrainingAge(at)).toBeGreaterThanOrEqual(13);
    expect(selectTrainingAge(atAge(s, selectExactAge(s) + (days - 2) / DAYS_PER_YEAR))).toBeLessThan(13);
    // Many calendar years, not three.
    expect(days / DAYS_PER_YEAR).toBeGreaterThan(20);
  }, 60_000);

  it('a Wookiee Initiate is identical to a Human (adult at 18)', async () => {
    const w = await initiate('wookiee', 8, 'wook');
    const h = await initiate('human', 8, 'hum');
    expect(selectTrainingAge(w)).toBeCloseTo(selectExactAge(w), 9);
    expect(selectDaysUntilTrialsOpen(w)).toBe(selectDaysUntilTrialsOpen(h));
    expect(selectTrialBlock(atAge(w, 9.9), 'initiate')).toMatch(/age 10/);
    expect(selectAgeWords(w)).toBe(`age ${Math.floor(selectExactAge(w))}`);
  }, 60_000);

  it('a long-lived NPC Initiate stands at its stage: a role default age in its own years, levels of a Human Initiate of that stage', async () => {
    const s0 = await initiate('human', 8, 'npc');
    const r = applyEvents(REGISTRY, s0, [
      { type: 'npcIntroduced', name: 'Gorga', species: 'hutt', faction: 'jediOrder', role: 'initiate', description: 'a Hutt youngling of the clan' },
      { type: 'npcIntroduced', name: 'Tam', species: 'human', faction: 'jediOrder', role: 'initiate', description: 'a clanmate' },
    ] as never, { source: 'ai' });
    const s = r.state;
    const id = (n: string) => Object.values(s.npcs.byId).find((x) => x.name === n)!.id;
    const huttAge = selectNpcAgeOrDefault(s, id('Gorga'));
    const humanAge = selectNpcAgeOrDefault(s, id('Tam'));
    expect(trainingAge(HUTT, huttAge)).toBeCloseTo(humanAge, 6);
    expect(selectNpcGen(s, id('Gorga'))!.rank).toBe('initiate');
    const fc = (n: string) => selectNpcLevels(s, id(n))['forceControl'] ?? 0;
    // Force skills read the training age: within a few levels of the Human clanmate (talents are rolled per NPC).
    expect(Math.abs(fc('Gorga') - fc('Tam'))).toBeLessThan(12);
    expect(fc('Gorga')).toBeGreaterThan(0);
  }, 60_000);

  it('the formative quiz reads the stage: a Hutt child of 90 is asked Initiate scenes, never Padawan ones', () => {
    const q = { track: 'jedi' as never, fromAge: trainingAge(HUTT, 60), toAge: trainingAge(HUTT, 90), birthYear: -3751, origin: 'templeRaised', forceSensitive: true, atCoruscant3653: false, seed: 'q', maturity: HUTT.maturity };
    const plan = quizPlan(q);
    expect(plan.events.length).toBeGreaterThan(0);
    expect(plan.events.every((e) => e.startsWith('init.'))).toBe(true);
  });
});
