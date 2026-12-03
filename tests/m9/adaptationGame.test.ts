// m9-adaptation in the game: the lasting record saved with the NPC and read by the next fight (D10, D11), the Tactics card's lines
// from a live fight (E15), and the Sith stand-in master at creation (H20, H21).
import { describe, expect, it } from 'vitest';
import type { DuelState } from '../../src/engine/duel';
import { readKey } from '../../src/engine/reads';
import { sithStandInCandidates } from '../../src/features/padawanPath/rules';
import { selectMissionMaster } from '../../src/features/duty/missions';
import { createMemoryStorage } from '../../src/persist/storage';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createCampaign } from '../../src/turn/campaign';
import { JARED_INPUT, jared, withKalo } from '../repro/_jared';

const engine = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'engine' });
const player = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'player' });

/** A spar with Kalo resolved to its end through the combat feature. */
function sparKalo(s: GameState, kalo: string): GameState {
  let st = engine(s, [{ type: 'fightBegun', fromPending: false, opponentRefs: [kalo], stakes: 'spar', terrainTags: ['flatFloor'], sparringMode: 'trainingSaber', playOut: true }]).state;
  expect(st.combat.active).not.toBeNull();
  for (let i = 0; i < 20 && st.combat.active; i++) st = player(st, [{ type: 'combatAction', action: 'resolve' }]).state;
  expect(st.combat.active).toBeNull();
  return st;
}

describe('D10, D11: the lasting record is saved with the NPC and starts the next fight', () => {
  it('a spar with Kalo leaves both directions on his record; the next spar begins with the reads set', { timeout: 60_000 }, async () => {
    const k = withKalo((await jared('adapt-d')).state);
    const after = sparKalo(k.state, k.kalo);
    const fam = after.npcs.byId[k.kalo]!.familiarity!;
    expect(fam, 'a record after the spar').toBeDefined();
    const total = (r: Record<string, { n: number }>): number => Object.values(r).reduce((a, e) => a + e.n, 0);
    expect(total(fam.knowsYou)).toBeGreaterThan(0);
    expect(total(fam.youKnow)).toBeGreaterThan(0);
    // The next fight starts with the reads from the record (D11).
    const next = engine(after, [{ type: 'fightBegun', fromPending: false, opponentRefs: [k.kalo], stakes: 'spar', terrainTags: ['flatFloor'], sparringMode: 'trainingSaber', playOut: true }]).state;
    const d = next.combat.active!.duel as DuelState;
    const style = Object.keys(fam.youKnow)[0]!;
    expect(d.a.readFloor?.[readKey(k.kalo, style)] ?? 0).toBeGreaterThan(0);
    expect(d.opponents[0]!.readFloor?.[readKey('pc', Object.keys(fam.knowsYou)[0]!)] ?? 0).toBeGreaterThan(0);
  });
});

describe('H20, H21: a Sith apprentice created at that rank has a stand-in master', () => {
  async function sithApprentice(id: string): Promise<GameState> {
    const input = { ...JARED_INPUT, name: 'Vorn Kesh', birthDate: { year: -3678, month: 2, day: 1 }, creation: { ...JARED_INPUT.creation!, path: 'sith', archetype: 'sithWarrior', rank: 'apprentice', trainingStartAge: 10 }, traits: undefined };
    return (await createCampaign(REGISTRY, createMemoryStorage(), input as never, { campaignId: id, branchId: 'b' }, 'x')).state;
  }
  it('3,661 BBY: a canon Sith Lord of the Empire (never the Emperor, his Wrath or the Dark Council), marked a stand-in, at the side', { timeout: 60_000 }, async () => {
    const s = await sithApprentice('sith-app');
    expect(s.ranks.rank).toBe('apprentice');
    expect(s.ranks.masterId, 'a master at creation').not.toBeNull();
    expect(s.ranks.masterStandIn).toBe(true);
    const m = s.npcs.byId[s.ranks.masterId!]!;
    expect(m.role).toBe('sithLord');
    expect(m.factionId).toBe('sithEmpire');
    expect(m.canonId, 'a canon Lord where the lore has one free').not.toBeNull();
    expect(['lore:vitiate', 'lore:scourge', 'lore:darth-marr', 'lore:darth-vowrawn', 'lore:darth-mekhis', 'lore:sajar']).not.toContain(m.canonId);
    expect(sithStandInCandidates(s).map((c) => c.canonId)).toContain(m.canonId);
    // Missions show "With you": the master is the mission master.
    expect(selectMissionMaster(s)).toBe(m.id);
  });
});
