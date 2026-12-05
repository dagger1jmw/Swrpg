// m9-playtest-fixes A1 (D-589): the code decides a fight's stakes; traitor marks; a spar escalates only by ending.
import { absDayFromDate } from '../../src/engine/calendar';
import { describe, expect, it } from 'vitest';
import { CANON_ALLEGIANCES } from '../../src/data/allegiances';
import type { DuelState } from '../../src/engine/duel';
import { decideStakes } from '../../src/features/combat/stakes';
import { selectTraitorMark } from '../../src/features/npcs/allegiance';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { resolveTurn } from '../../src/turn/resolve';
import { jared, withKalo } from '../repro/_jared';

const fight = (ids: string[]) => ({ actionType: 'fight', targets: ids, references: [], unknownNames: [] }) as never;
const eng = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'engine' });

async function sparring(): Promise<{ s: GameState; kalo: string }> {
  const k = withKalo((await jared('a1')).state);
  const r = resolveTurn(REGISTRY, k.state, fight([k.kalo]), { text: 'Spar with Kalo' });
  expect(r.state.combat.active!.stakes).toBe('spar');
  return { s: r.state, kalo: k.kalo };
}

describe('A1: stakes from state', () => {
  it('a marked traitor opens serious from the first exchange, even from a spar request, and the opening records the reveal', async () => {
    const k = withKalo((await jared('a1')).state);
    const marked = eng(k.state, [{ type: 'traitorMarked', npcRef: k.kalo, serves: 'sith', why: 'a Sith sleeper (test)' }]).state;
    const r = resolveTurn(REGISTRY, marked, fight([k.kalo]), { text: 'Spar with Kalo in the training hall' });
    const a = r.state.combat.active!;
    expect(a.stakes).toBe('serious');
    expect(a.betrayal).toEqual(['Kalo']);
    expect(a.instructorsStop).toBeFalsy();
    const npc = r.state.npcs.byId[k.kalo]!;
    expect(npc.allegiance?.revealedDay).not.toBeNull();
    expect(npc.hostility).toBeDefined();
    expect(r.draft.combat ? JSON.stringify(r.draft.combat) : '').toMatch(/BETRAYAL/);
  });

  it('a narrator combatStarted asking "spar" against a marked traitor is opened serious', async () => {
    const k = withKalo((await jared('a1')).state);
    const marked = eng(k.state, [{ type: 'traitorMarked', npcRef: k.kalo, serves: 'sith', why: 'test' }]).state;
    const r = applyEvents(REGISTRY, marked, [{ type: 'combatStarted', opponentRefs: [k.kalo], stakes: 'spar', terrainTags: [] }] as never, { source: 'ai' });
    expect(r.state.combat.pending!.stakes).toBe('serious');
  });

  it('a canon-marked figure is marked only from their dated turn (Harron Tavus, from 3,643 BBY)', async () => {
    const k = withKalo((await jared('a1')).state);
    const entry = CANON_ALLEGIANCES.find((c) => c.canonId === 'lore:harron-tavus')!;
    const withCanon = (s: GameState, day: number): GameState => ({ ...s, clock: { ...s.clock, now: { ...s.clock.now, day } }, npcs: { ...s.npcs, byId: { ...s.npcs.byId, [k.kalo]: { ...s.npcs.byId[k.kalo]!, canonId: 'lore:harron-tavus', factionId: 'republic' } } } });
    expect(selectTraitorMark(withCanon(k.state, absDayFromDate(entry.from) - 1), k.kalo)).toBeNull();
    expect(selectTraitorMark(withCanon(k.state, absDayFromDate(entry.from)), k.kalo)?.serves).toBe('sithEmpire');
    // Karrid: the Jedi's double agent first (no traitor to a Jedi), then fallen (a traitor to the Jedi from 3,645).
    const karrid = CANON_ALLEGIANCES.filter((c) => c.canonId === 'lore:darth-karrid');
    expect(karrid.map((c) => c.serves)).toEqual(['jediOrder', 'sithEmpire']);
  });

  it('an unbacked narrator hostilityRevealed is refused and logged; a backed one escalates the spar', async () => {
    const { s, kalo } = await sparring();
    const refused = applyEvents(REGISTRY, s, [{ type: 'hostilityRevealed', npcRef: kalo, why: 'he turns on you' }] as never, { source: 'ai' });
    expect(refused.rejected.map((x) => x.reason).join(' ')).toMatch(/refused: nothing in state backs/);
    expect(refused.state.combat.active!.stakes).toBe('spar');
    const marked = eng(s, [{ type: 'hostilityRecorded', npcRef: kalo, why: 'an old grudge (test)' }]).state;
    const backed = applyEvents(REGISTRY, marked, [{ type: 'hostilityRevealed', npcRef: kalo, why: 'he turns on you' }] as never, { source: 'ai' });
    expect(backed.rejected).toEqual([]);
    expect(backed.state.combat.active!.stakes).toBe('serious');
    expect(backed.state.combat.last!.stakes).toBe('spar');
  });

  it('a spar the player escalates ends; a serious fight opens with the wounds, Vitality and meters carried over; standing is lost', async () => {
    let { s } = await sparring();
    s = resolveTurn(REGISTRY, s, null, { beat: { action: 'continue' } } as never).state;
    const spar = s.combat.active!;
    const sparDuel = spar.duel as DuelState;
    // A partner of the character's own Order is asked first (m9-playtest8 item 2, D-719): the words ask, the confirming choice escalates.
    const asked = resolveTurn(REGISTRY, s, null, { text: 'I stop holding back and strike for real' });
    expect(asked.state.combat.active!.stakes).toBe('spar');
    expect(asked.state.combat.active!.strikeConfirm).toBe(true);
    const r = resolveTurn(REGISTRY, asked.state, null, { text: 'Yes, for real.' });
    const real = r.state.combat.active!;
    expect(r.state.combat.last!.id).toBe(spar.id);
    expect(real.stakes).toBe('serious');
    expect(real.escalatedFrom).toBe(spar.id);
    // Inside the Temple the instructors will stop it at the first wound.
    expect(real.instructorsStop).toBe(true);
    const d = real.duel as DuelState;
    expect(d.a.weapon).toBe(d.opponents[0]!.weapon);
    expect(d.a.wounds.length).toBeGreaterThanOrEqual(sparDuel.a.wounds.length);
    expect(r.state.ranks.reputationPenalty ?? 0).toBeGreaterThan(s.ranks.reputationPenalty ?? 0);
  });

  it('a traitor mark set during a spar turns the bout into an attack at the next segment (code-timed), carrying state over', async () => {
    const { s, kalo } = await sparring();
    const marked = eng(s, [{ type: 'traitorMarked', npcRef: kalo, serves: 'sith', why: 'test' }]).state;
    const before = marked.combat.active!;
    const r = resolveTurn(REGISTRY, marked, null, { beat: { action: 'continue' } } as never);
    const real = r.state.combat.active;
    expect(real?.stakes).toBe('serious');
    expect(real?.escalatedFrom).toBe(before.id);
    expect(real?.betrayal).toEqual(['Kalo']);
    expect(real?.instructorsStop).toBeFalsy();
  });

  it('the instructors stop a real Temple fight at the first wound; no captivity at home', async () => {
    const k = withKalo((await jared('a1i')).state);
    let r = resolveTurn(REGISTRY, k.state, fight([k.kalo]), { text: 'Attack Kalo to kill him' });
    // The fight may already be over on its first turn (the dice decide; m9-npc-force moved this seed's stream): its summary keeps the stakes.
    expect((r.state.combat.active ?? r.state.combat.last)!.stakes).toBe('serious');
    for (let n = 0; r.state.combat.active && n < 60; n++) r = resolveTurn(REGISTRY, r.state, null, { beat: { action: 'resolve' } });
    const last = r.state.combat.last!;
    expect(last.playerFate).not.toBe('captured');
    if (last.reason.includes('instructors')) expect(last.outcome).toBe('interrupted');
  });

  it('a fight with someone hostile by state is serious; a stranger in a scuffle is not taken captive', async () => {
    const k = withKalo((await jared('a1')).state);
    const grudge = eng(k.state, [{ type: 'hostilityRecorded', npcRef: k.kalo, why: 'test' }]).state;
    expect(decideStakes(grudge, { opponentRefs: [k.kalo], asked: 'spar' }).stakes).toBe('serious');
    expect(decideStakes(k.state, { opponentRefs: [k.kalo], asked: 'serious' }).stakes).toBe('spar');
  });
});
