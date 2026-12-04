// m9-force-rework3 (Jared, 3 Dec 2026; D-711; spec/force-techniques.md): seeded application familiarity at creation and in NPC
// generation, and the placements of Consume Essence, Fighting-sight and Summon fear.
import { describe, expect, it } from 'vitest';
import { APPLICATION_BY_ID, FIRST_USE, TECHNIQUE_BY_ID } from '../../src/data/forceTechniques';
import { absDayFromDate } from '../../src/engine/calendar';
import { keepsFirstUse, seededAppUses } from '../../src/engine/forceTechniques';
import { computeCreation, type CreationInput } from '../../src/features/character/creation';
import { selectApplicationOpen, selectFirstUsePenalty } from '../../src/features/progression/selectors';
import { devCharacter } from '../support/fightHarness';
import { TEST_START_DATE } from '../support/dates';

const START = absDayFromDate(TEST_START_DATE);
const creation = (age: number, over: Partial<CreationInput> = {}): CreationInput => ({
  name: 'Kael',
  birthDay: START - Math.round(age * 368),
  startDay: START,
  speciesId: 'human',
  path: 'jedi',
  archetype: 'jediGuardian',
  rank: age >= 50 ? 'master' : 'knight',
  trainingStartAge: 4,
  talents: {},
  dominantHand: 'right',
  storyException: true,
  ...over,
});
const app = (id: string) => APPLICATION_BY_ID.get(id)!;

describe('1. seeded familiarity: the rule', () => {
  it('ordinary applications are seeded; dark uses on people, rare and taught-only uses keep the penalty', () => {
    for (const id of ['saberThrow', 'forceThrow', 'saberRecall', 'barrier', 'forceDisarm', 'crushObject', 'forceSight']) expect(keepsFirstUse(app(id), false), id).toBe(false);
    // Mace never practised crush on a person: a Jedi takes the penalty the first time. A Sith starts familiar with the dark uses on
    // people (m9-floors item 6, D-712; was kept for everyone under D-711).
    for (const id of ['forceChoke', 'forceCrush', 'forceKill', 'forceWound', 'heartStun', 'forceCorrupt', 'mindControl', 'mindProbe', 'forceFear']) {
      expect(keepsFirstUse(app(id), false), id).toBe(true);
      expect(keepsFirstUse(app(id), true), `${id}, dark side history`).toBe(false);
    }
    // Rare, taught-only and tradition uses keep it for everyone (Consume Essence, the advanced Drain, is rare: not in the brief's list).
    for (const id of ['electricJudgment', 'saberBarrier', 'telekineticSaberCombat', 'consumeEssence', 'vongsense']) expect(keepsFirstUse(app(id), true), id).toBe(true);
  });
  it('Lightning\'s variants are seeded only with dark side history', () => {
    for (const id of ['forceShock', 'chainLightning', 'lightningStream']) {
      expect(keepsFirstUse(app(id), false), id).toBe(true);
      expect(keepsFirstUse(app(id), true), id).toBe(false);
    }
  });
  it('only open applications of known bases are seeded, at the fade-out count', () => {
    const hours = (id: string) => (id === 'moveObject' ? 1000 : 0);
    const seeded = seededAppUses(hours, () => 40, false);
    expect(seeded['saberThrow']).toBe(FIRST_USE.fadeUses);
    expect(seeded['forceThrow']).toBe(FIRST_USE.fadeUses);
    expect(seeded['forceWhirlwind'], 'threshold 50 over the discipline 40').toBeUndefined();
    expect(seeded['barrier'], 'Push not known').toBeUndefined();
    expect(Object.keys(seeded).every((id) => app(id).base === 'moveObject')).toBe(true);
  });
});

describe('1. seeded familiarity: creation, NPC generation and the sweep\'s player', () => {
  it('a created Knight (the sweep\'s scripted player) throws its saber and objects with no first-use penalty', async () => {
    const s = await devCharacter('knight', 30);
    for (const id of ['saberThrow', 'forceThrow', 'saberRecall']) {
      expect(selectApplicationOpen(s, id), id).toBe(true);
      expect(selectFirstUsePenalty(s, id), id).toBe(0);
    }
    // A choke on a person keeps it until first used in play.
    expect(selectFirstUsePenalty(s, 'forceChoke')).toBe(-FIRST_USE.penalty);
  });
  it('a generated NPC is seeded by the same rule (creation\'s startingAppUses)', () => {
    const npc = computeCreation(creation(40, { npc: true } as Partial<CreationInput>));
    expect(npc.startingAppUses['saberThrow']).toBe(FIRST_USE.fadeUses);
    expect(npc.startingAppUses['forceChoke']).toBeUndefined();
    // A Sith starts its training at 8 (with the Jedi's 4 the creation was refused, and these checks passed on an empty result).
    const sith = computeCreation(creation(40, { path: 'sith', archetype: 'sithWarrior', rank: 'lord', trainingStartAge: 8 }));
    expect(sith.ok, sith.errors.join('; ')).toBe(true);
    expect(sith.startingAppUses['forceShock']).toBe(FIRST_USE.fadeUses);
    // A Sith starts familiar with a choke (m9-floors item 6, D-712).
    expect(sith.startingAppUses['forceChoke']).toBe(FIRST_USE.fadeUses);
  });
});

describe('3. placements (Jared, 3 Dec 2026)', () => {
  it('Consume Essence is Force Drain\'s, Fighting-sight Precognition\'s; Summon fear is Mind trick\'s fear', () => {
    expect(app('consumeEssence').base).toBe('forceDrain');
    expect(app('fightingSight').base).toBe('precognition');
    for (const id of ['consumeEssence', 'fightingSight', 'summonFear']) expect(TECHNIQUE_BY_ID.has(id), id).toBe(false);
    expect(APPLICATION_BY_ID.has('summonFear')).toBe(false);
    expect(app('forceFear').base).toBe('mindTrick');
  });
});
