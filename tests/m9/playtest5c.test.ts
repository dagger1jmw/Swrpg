// m9-playtest5c (Jared, 1 Dec 2026; D-698): ruling f (D-690) stops only war-scale battles. Ordinary fights open anywhere and in any
// year; a conflict that a world event puts at a place counts as a front there for its time.
import { describe, expect, it } from 'vitest';
import { absDayFromDate } from '../../src/engine/calendar';
import { battleWorldAllowed, narratorBattleRefusal, warScaleEnemy } from '../../src/features/duty/selectors';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';

const ev = (s: GameState, events: object[], source: 'ai' | 'engine' = 'ai') => applyEvents(REGISTRY, s, events, { source });
function knightAt(year: number, world: string, path: 'jedi' | 'career' = 'jedi'): GameState {
  const day = absDayFromDate({ year, month: 3, day: 1 });
  const s = createInitialState<GameState>(REGISTRY, {
    campaignId: 'c',
    branchId: 'b',
    seed: 'p5c',
    start: { day, second: 9 * 3600 },
    character: { name: 'Kael', birthDay: day - 30 * 368, path, archetype: path === 'jedi' ? 'jediGuardian' : 'smuggler', ...(path === 'jedi' ? { mainFormId: 'soresu', trainingStartAge: 4 } : {}) },
    rank: path === 'jedi' ? 'knight' : 'career',
  });
  return ev(s, [{ type: 'locationIntroduced', name: world, kind: 'planet', region: 'Outer Rim Territories', description: '', moveHere: true }], 'engine').state;
}
const notFront = (r: ReturnType<typeof ev>): boolean => r.rejected.some((x) => /not a front/.test(x.reason));

describe('500 BBY, no front anywhere: ordinary fights open, a war fleet battle does not', () => {
  const s = knightAt(-500, 'Ord Mantell');
  it('a pirate attack opens: a boarding fight in 500 BBY; in space at fighter and at fleet scale in 35 BBY (also no front)', () => {
    const boarding = ev(s, [{ type: 'combatStarted', opponentRefs: [], minionGroups: [{ kind: 'pirates', count: 5 }], stakes: 'lethal', terrainTags: [] }]);
    expect(boarding.rejected).toEqual([]);
    expect(boarding.state.combat.pending).not.toBeNull();
    // A pirate fleet is never held to the fronts. (No ship class is on record from 1,000 to 60 BBY, so a space battle in 500 BBY has
    // no ships to fight with: a catalog gap, reported, not this rule.)
    expect(narratorBattleRefusal(s, 'a fleet battle', undefined, 'pirate raiders, two corvettes')).toBeNull();
    const s35 = knightAt(-35, 'Ord Mantell');
    const dog = ev(s35, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships: 'enemy: three pirate Z-95 Headhunters; mine: Z-95 Headhunter; ambush' }]);
    expect(dog.state.battles.active, dog.rejected.map((x) => x.reason).join(' | ')).not.toBeNull();
    const fleet = ev(s35, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships: 'enemy: pirate raiders in two CR90 corvettes; allies: a CR90 corvette of the sector patrol; attack' }]);
    expect(fleet.state.battles.active?.kind, fleet.rejected.map((x) => x.reason).join(' | ')).toBe('fleet');
  });
  it('a gang fight and a duel open', () => {
    const gang = ev(s, [{ type: 'combatStarted', opponentRefs: [], minionGroups: [{ kind: 'swoop gang', count: 4 }], stakes: 'serious', terrainTags: [] }]);
    expect(gang.rejected).toEqual([]);
    expect(gang.state.combat.pending).not.toBeNull();
    let d = ev(s, [{ type: 'npcIntroduced', name: 'Dar Vosk', species: 'human', role: 'darkJedi', faction: 'unknown', description: 'a fallen Jedi with a red blade' }]).state;
    const id = Object.values(d.npcs.byId).find((n) => n.name === 'Dar Vosk')!.id;
    const duel = ev(d, [{ type: 'combatStarted', opponentRefs: [id], stakes: 'lethal', terrainTags: [] }]);
    expect(duel.rejected).toEqual([]);
    d = duel.state;
    expect(d.combat.pending?.opponentRefs).toEqual([id]);
    // A ground skirmish in a local conflict (a gang's toughs) is not held to the fronts either.
    expect(narratorBattleRefusal(s, 'a front-line battle', 'the swoop gang\'s compound', 'forty swoop gang toughs')).toBeNull();
  });
  it('a Republic fleet battle does not open', () => {
    const smuggler = knightAt(-500, 'Ord Mantell', 'career');
    expect(warScaleEnemy('three Republic Hammerhead cruisers')).toBe(true);
    const r = ev(s, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships: 'enemy: a Sith fleet, two cruisers; attack' }]);
    expect(notFront(r)).toBe(true);
    expect(r.state.battles.active).toBeNull();
    expect(narratorBattleRefusal(smuggler, 'a fleet battle', undefined, 'three Republic Hammerhead cruisers')).toMatch(/not a front/);
    expect(narratorBattleRefusal(s, 'a front-line battle', 'the Ord Mantell plains', 'a Mandalorian army')).toMatch(/not a front/);
  });
});

describe('a conflict a world event puts at a place counts as a front there for its time', () => {
  it('the Battle of Korriban (3,660 BBY): war battles open at Korriban that year, not before or after', () => {
    expect(battleWorldAllowed('Korriban', -3660)).toBe(true);
    expect(battleWorldAllowed('Korriban', -3658)).toBe(false);
    expect(narratorBattleRefusal(knightAt(-3660, 'Korriban'), 'a fleet battle', undefined, 'a Sith fleet')).toBeNull();
    expect(narratorBattleRefusal(knightAt(-3658, 'Korriban'), 'a fleet battle', undefined, 'a Sith fleet')).toMatch(/not a front/);
  });
  it('the Sacking of Coruscant (3,653) is a conflict; the Dark Council\'s peace offer there (3,654) is not', () => {
    expect(battleWorldAllowed('Coruscant', -3653)).toBe(true);
    expect(battleWorldAllowed('Coruscant', -3654)).toBe(false);
  });
});
