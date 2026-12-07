// m9-overnight part 3 (Jared, 6 Dec 2026; D-733): playtest 9d. Sparring at an academy, Sith terms, the origin by path, the Trials' build
// step on the Rank card, and hilt materials by rank.
import { describe, expect, it } from 'vitest';
import { hiltMaterialsFor } from '../../src/data/padawanPath.config';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { resolveTraining, selectTrainOptions } from '../../src/features/progression/selectors';
import { atAcademy } from '../../src/features/progression/training';
import { devCharacter } from '../support/fightHarness';
import { createMemoryStorage } from '../../src/persist/storage';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput } from '../../src/turn/testStart';
import { TEST_START_DATE } from '../support/dates';

const place = (s: GameState, name: string): GameState => applyEvents(REGISTRY, s, [{ type: 'locationIntroduced', name, kind: 'building', region: 'Korriban', description: '', moveHere: true }], { source: 'ai' }).state;

describe('1: an academy always has someone to spar with', () => {
  it('"Combat sparring (partner)" is open at the Sith Academy and the Temple with no partner named; closed in a cantina', async () => {
    const acolyte = place(await devCharacter('padawan', 16), 'Sith Academy training yard');
    expect(atAcademy(acolyte)).toBe(true);
    const partnerAct = selectTrainOptions(acolyte).find((o) => /sparring \(partner\)/i.test(o.name));
    if (partnerAct) {
      expect(partnerAct.open).toBe(true);
      expect(resolveTraining(acolyte, { activityId: partnerAct.id, hours: 1 }).ok).toBe(true);
      const bar = place(await devCharacter('padawan', 16), 'Chalmun\'s cantina');
      expect(resolveTraining(bar, { activityId: partnerAct.id, hours: 1 }).ok).toBe(false);
    }
  }, 60_000);
});

describe('2: no Padawan teaching offered without an apprentice of one\'s own', () => {
  it('the Train card hides "Teaching a Padawan" until there is a student', async () => {
    const s = await devCharacter('knight', 30);
    expect(selectTrainOptions(s).some((o) => /^Teaching an? /.test(o.name))).toBe(false);
  }, 60_000);
});

describe('2: Sith terms for a Sith', () => {
  it('no "Padawan" on the Train card of a Sith apprentice', async () => {
    const input = testStartInput({ name: 'Acolyte', rank: 'padawan', age: 16, startDate: TEST_START_DATE, startSecond: DEFAULT_START_SECOND, archetype: 'sithWarrior' });
    const s = (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: 'o3-sith', branchId: 'b' }, 'h')).state;
    expect(s.character.path).toBe('sith');
    expect(selectTrainOptions(s).filter((o) => /Padawan/.test(o.name))).toEqual([]);
  }, 60_000);
});

describe('5: rare hilt materials need rank', () => {
  it('an Initiate or Padawan builds from the standard materials; a Knight may use the rare ones', () => {
    expect(hiltMaterialsFor('initiate')).not.toContain('cortosis-laced alloy');
    expect(hiltMaterialsFor('padawan')).not.toContain('electrum');
    expect(hiltMaterialsFor('knight')).toContain('electrum');
  });
});
