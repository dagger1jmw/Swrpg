// m9-npc-force4 (Jared, 6 Dec 2026; D-727): canon lifespans of about 100 outside the Force and about 130 for Force users, the Force's
// stretch on the body the same +30 (item 1); one fight replayed is identical, and a generated opponent comes from the campaign (item 2).
import { describe, expect, it } from 'vitest';
import { FORCE_EXTENSION } from '../../src/data/ageing.config';
import { CANON_BY_ID } from '../../src/data/canonNpcs';
import { speciesDef } from '../../src/data/species';
import { bodyAge } from '../../src/engine/ageing';
import { canonForceUser, canonOffBoard, pastLifeEnd } from '../../src/engine/canonRoster';
import { buildNpcFighter } from '../../src/features/combat/build';
import { createMemoryStorage } from '../../src/persist/storage';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { playerFormLevel } from '../../src/turn/devCommands';
import { testStartInput } from '../../src/turn/testStart';
import { PATTERNS, runFight } from '../support/fightHarness';
import { CLONE_WARS_DATE } from '../support/dates';

describe('item 1: canon lifespans and the Force stretch', () => {
  it('the Force stretch tops out at +30: a Human of very high Control has the body of 100 at 130', () => {
    expect(FORCE_EXTENSION[FORCE_EXTENSION.length - 1]).toEqual([110, 30]);
    expect(bodyAge(speciesDef('human'), 130, 110)).toBeCloseTo(100, 9);
    expect(bodyAge(speciesDef('human'), 100, 0)).toBe(100);
  });

  it('outside the Force a figure leaves past 100 (Theron Shan); a Force user past 130 (Satele Shan)', () => {
    const theron = CANON_BY_ID.get('lore:theron-shan')!;
    const satele = CANON_BY_ID.get('lore:satele-shan')!;
    expect(canonForceUser(theron)).toBe(false);
    expect(canonForceUser(satele)).toBe(true);
    expect(pastLifeEnd(theron, theron.birthBby - 100)).toBe(false);
    expect(pastLifeEnd(theron, theron.birthBby - 101)).toBe(true);
    expect(pastLifeEnd(satele, satele.birthBby - 130)).toBe(false);
    expect(pastLifeEnd(satele, satele.birthBby - 131)).toBe(true);
  });

  it('the record still stands past the lifespan (Vitiate, Khem Val out of stasis), and droids never age', () => {
    expect(pastLifeEnd(CANON_BY_ID.get('lore:vitiate')!, 3661)).toBe(false);
    expect(canonOffBoard(CANON_BY_ID.get('lore:khem-val')!, 3643)).toBeNull();
    expect(pastLifeEnd(CANON_BY_ID.get('lore:t7-o1')!, -400)).toBe(false);
  });
});

describe('item 2: a fight replays identically; the sample duels differed by their opponent, generated from the campaign', () => {
  const start = async (campaignId: string, seed: string) =>
    (await createCampaign(REGISTRY, createMemoryStorage(), testStartInput({ name: 'Test', rank: 'knight', age: 35, startDate: CLONE_WARS_DATE, startSecond: DEFAULT_START_SECOND, archetype: 'jediConsular' }), { campaignId, branchId: 'b' }, seed)).state;
  /** The m9-npc-force2 sample's Sith Lord: introduced by name, then set to the player's form level. */
  const withLord = async (campaignId: string, seed: string): Promise<{ s: GameState; id: string }> => {
    let s = applyEvents(REGISTRY, await start(campaignId, seed), [{ type: 'npcIntroduced', name: 'Track Sith', species: 'human', faction: 'sithEmpire', role: 'sithLord', ageApprox: 40, description: '' }], { source: 'ai' }).state;
    const id = Object.values(s.npcs.byId).find((x) => x.name === 'Track Sith')!.id;
    s = applyEvents(REGISTRY, s, [{ type: 'devNpcLevelsSet', npcRef: id, level: Math.round(playerFormLevel(s) * 10) / 10 }], { source: 'dev' }).state;
    return { s, id };
  };
  const duel = async (campaignId: string, seed: string) => {
    const { s, id } = await withLord(campaignId, seed);
    const f = runFight(s, { opponentRefs: [id], terrainTags: ['flatFloor'], stakes: 'lethal' }, PATTERNS['mixed']!, 'replay:0');
    return JSON.stringify(f.log.map((r) => [r.n, r.kind, r.targetId, r.rollA, r.rollB, r.margin, r.hit, r.force?.kind ?? null]));
  };

  it('the same campaign, seed, date and fight seed twice: identical exchange by exchange', async () => {
    const one = await duel('f2-jediConsular-knight-35', 'f2');
    expect(one.length).toBeGreaterThan(100);
    expect(await duel('f2-jediConsular-knight-35', 'f2')).toBe(one);
  });

  it('the same introduction in another campaign generates another Lord (m9-npc-force2 measure: Djem So, a Marauder; m9-npc-force3: Makashi)', async () => {
    const f2 = await withLord('f2-jediConsular-knight-35', 'f2');
    const f3 = await withLord('f3-jediConsular-knight-35', 'f3');
    const a = buildNpcFighter(f2.s, f2.id).fighter;
    const b = buildNpcFighter(f3.s, f3.id).fighter;
    expect(a.level).toBeCloseTo(b.level, 9);
    expect([a.skillId, a.npcForce?.temperament]).toEqual(['djemSo', 'marauder']);
    expect([b.skillId, b.npcForce?.temperament]).toEqual(['makashi', 'ordinary']);
  });
});
