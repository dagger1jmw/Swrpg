// m9-ships-gap2 (Jared, 1 Dec 2026; D-700): generic ships for the empty centuries. The fallback never picks an unarmed class; where
// a side has no armed class of the asked kind in a year, a generic, unnamed ship of that kind fights; an attested class still wins.
import { describe, expect, it } from 'vitest';
import { CLASS_WORDS } from '../../src/data/shipBattles.config';
import { absDayFromDate } from '../../src/engine/calendar';
import { armed, GENERIC_CLASSES, SHIP_CLASSES, shipClass } from '../../src/engine/ships';
import { selectBattleLines, selectBattleMenu } from '../../src/features/battles/selectors';
import { parseShips, pickClass } from '../../src/features/battles/setup';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';

const ev = (s: GameState, events: object[], source: 'ai' | 'engine' = 'ai') => applyEvents(REGISTRY, s, events, { source });
function knightAt(year: number, world: string): GameState {
  const day = absDayFromDate({ year, month: 3, day: 1 });
  const s = createInitialState<GameState>(REGISTRY, {
    campaignId: 'c',
    branchId: 'b',
    seed: 'gap2',
    start: { day, second: 9 * 3600 },
    character: { name: 'Kael', birthDay: day - 30 * 368, path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    rank: 'knight',
  });
  return ev(s, [{ type: 'locationIntroduced', name: world, kind: 'planet', region: 'Outer Rim Territories', description: '', moveHere: true }], 'engine').state;
}
const classIds = (s: GameState): string[] => (JSON.stringify(s.battles.active).match(/"classId":"([a-zA-Z0-9]+)"/g) ?? []).map((x) => x.slice(11, -1));
const start = (s: GameState, ships: string) => ev(s, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships }]);
const why = (r: ReturnType<typeof ev>): string => r.rejected.map((x) => x.reason).join(' | ');

describe('500 BBY: pirate fights open with generic armed ships', () => {
  const s = knightAt(-500, 'Ord Mantell');
  it('a pirate fleet battle: generic gunships and patrol cruisers on both sides, every ship armed', () => {
    const r = start(s, 'enemy: pirate raiders in two corvettes and a cruiser; allies: two corvettes of the sector patrol; attack');
    expect(r.state.battles.active?.kind, why(r)).toBe('fleet');
    const ids = classIds(r.state);
    expect(new Set(ids)).toEqual(new Set(['genericCorvette', 'genericFrigate']));
    for (const id of ids) expect(armed(shipClass(id)), id).toBe(true);
  });
  it('a dogfight: generic light fighters, the player\'s too', () => {
    const r = start(s, 'enemy: three pirate fighters; mine: a fighter; ambush');
    expect(r.state.battles.active?.kind, why(r)).toBe('dogfight');
    expect(new Set(classIds(r.state))).toEqual(new Set(['genericFighter']));
  });
  it('the narrator is told they are generic and to describe them plainly; the panel names no class', () => {
    const r = start(s, 'enemy: three pirate fighters; mine: a fighter; ambush');
    const lines = selectBattleLines(r.state).join('\n');
    expect(lines).toMatch(/Generic ships: light fighter\. No class is on record/);
    expect(lines).toMatch(/never with a class or make name/);
    const menu = selectBattleMenu(r.state)!;
    expect(menu.known.join(' ')).toMatch(/a light fighter, no class on record/);
    expect(menu.known.join(' ')).not.toMatch(/-class/);
  });
});

describe('no unarmed class enters a battle', () => {
  it('the Consular is never a plain word\'s pick, in any year of its service, for any side', () => {
    const kinds = Object.keys(CLASS_WORDS);
    for (let y = -990; y <= 40; y += 1) {
      for (const f of ['republic', 'jediOrder', 'civilian', 'underworld', 'independent', 'sith', 'sithEmpire', 'mandalorians']) {
        for (const k of kinds) {
          const c = pickClass(f, y, [k]);
          expect(armed(c), `${f} ${k} ${y}: ${c.id}`).toBe(true);
        }
      }
    }
  });
  it('a named Consular is refused with the reason; the battle does not open with it', () => {
    expect(parseShips('a Consular cruiser', 'republic', -500).errors[0]).toMatch(/carries no guns/);
    const r = start(knightAt(-500, 'Ord Mantell'), 'enemy: pirate raiders in two corvettes; allies: a Consular cruiser; attack');
    expect(r.state.battles.active).toBeNull();
    expect(why(r)).toMatch(/carries no guns/);
  });
  it('every generic ship is armed, dateless, and outside the catalog (no purchase, issue or name finds one)', () => {
    for (const c of GENERIC_CLASSES) {
      expect(armed(c), c.id).toBe(true);
      expect(c.generic).toBe(true);
      expect([c.from, c.to]).toEqual([null, null]);
      expect(c.name).not.toMatch(/-class|class\b/);
      expect(SHIP_CLASSES.some((x) => x.id === c.id)).toBe(false);
    }
    expect(SHIP_CLASSES.some((x) => x.generic)).toBe(false);
  });
});

describe('an attested class still wins over the generic one when its years fit', () => {
  it('the Invincible for the Republic in 500 BBY; generic only where it has none', () => {
    expect(pickClass('republic', -500, ['heavyCruiser']).id).toBe('invincible');
    expect(parseShips('a star destroyer', 'republic', -500).ships).toEqual([{ classId: 'invincible', count: 1 }]);
    expect(pickClass('republic', -500, ['fighter']).id).toBe('genericFighter');
  });
  it('the Stark Combine\'s cruisers and the Kaloth for pirates in 44 BBY', () => {
    expect(pickClass('underworld', -44, ['frigate', 'corvette']).generic).toBe(false);
    expect(parseShips('two cruisers', 'underworld', -44).ships[0]!.classId).toBe('vainglorious');
    expect(parseShips('a Kaloth battlecruiser', 'underworld', -44).ships).toEqual([{ classId: 'kaloth', count: 1 }]);
    const r = start(knightAt(-44, 'Ord Mantell'), 'enemy: pirates in a Kaloth battlecruiser; allies: a Republic light assault cruiser; attack');
    expect(classIds(r.state)).toEqual(expect.arrayContaining(['kaloth', 'lightAssaultCruiser']));
    expect(classIds(r.state).some((id) => shipClass(id).generic)).toBe(false);
  });
  it('a Jedi\'s side flies the Republic\'s ships: the Invincible in 500 BBY, the CR90 in 32 BBY, the Dynamic in 3,661', () => {
    expect(pickClass('jediOrder', -500, ['heavyCruiser']).id).toBe('invincible');
    expect(pickClass('jediOrder', -32, ['corvette']).id).toBe('cr90');
    expect(pickClass('jediOrder', -3661, ['freighter']).id).toBe('dynamic');
    expect(pickClass('republic', -3661, ['freighter']).id).toBe('dynamic');
  });
  it('a side never borrows another side\'s class: pirates in 3,661 BBY get a generic corvette, not a Republic Thranta', () => {
    expect(pickClass('underworld', -3661, ['corvette']).id).toBe('genericCorvette');
    expect(pickClass('republic', -3661, ['bomber']).id).toBe('genericBomber');
  });
  it('in the attested eras a side keeps its own: the Republic and the Sith of 3,661 BBY and 20 BBY', () => {
    expect(pickClass('republic', -3661, ['frigate', 'corvette']).generic).toBe(false);
    expect(pickClass('sithEmpire', -3661, ['fighter']).id).toBe('supremacy');
    expect(pickClass('republic', -20, ['starDestroyer', 'battlecruiser', 'heavyCruiser']).id).toBe('venator');
  });
});
