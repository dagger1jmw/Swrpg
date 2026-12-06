// m9-npc-force4 (Jared, 6 Dec 2026; D-727): one fight replayed is identical, and a generated opponent comes from the campaign (item 2).
import { describe, expect, it } from 'vitest';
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

// Item 1 (the fixed 100 / 130 lifespans and the +30 Force stretch) is superseded by m9-lifespans (D-728): tests/m9/lifespans.test.ts.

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
