// m9-ships-gap (Jared, 1 Dec 2026; D-699): the ship classes the Legends pages attest from 1,000 to 60 BBY. A pirate space fight
// opens in 500 and in 44 BBY; the Ruusan fleets read from the dated classes; no class serves outside its attested years.
import { describe, expect, it } from 'vitest';
import { SHIP_SPECS } from '../../src/data/ships';
import { CLASS_SIDES } from '../../src/data/shipBattles.config';
import { absDayFromDate } from '../../src/engine/calendar';
import { SHIP_CLASSES, shipClass, shipInService } from '../../src/engine/ships';
import { classesFor, parseShips } from '../../src/features/battles/setup';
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
    seed: 'gap',
    start: { day, second: 9 * 3600 },
    character: { name: 'Kael', birthDay: day - 30 * 368, path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    rank: 'knight',
  });
  return ev(s, [{ type: 'locationIntroduced', name: world, kind: 'planet', region: 'Outer Rim Territories', description: '', moveHere: true }], 'engine').state;
}
const fleetClasses = (s: GameState): string[] => (JSON.stringify(s.battles.active).match(/"classId":"([a-zA-Z0-9]+)"/g) ?? []).map((x) => x.slice(11, -1));
const ids = (cs: readonly { id: string }[]): string[] => cs.map((c) => c.id);

/** The classes this change adds, with the years their pages attest (null: no end on record). */
const ADDED: Readonly<Record<string, [number, number | null]>> = {
  buzzard: [-1002, -1000],
  jediFighter700: [-700, -700],
  a6Interceptor: [-44, -44],
  tikiar: [-33, -32],
  yt1300: [-72, null],
  dreadnaughtCruiser: [-1002, -1000],
  sithDestroyer: [-1002, -1000],
  corsairBattleship: [-1002, -1000],
  invincible: [-3017, -2],
  consular: [-990, null],
  lightAssaultCruiser: [-44, -33],
  jediJustice: [-48, -44],
  vainglorious: [-44, -44],
  kaloth: [-44, 19],
  captor: [-214, -29],
};

describe('a pirate space fight opens in 500 BBY and in 44 BBY', () => {
  it('44 BBY, the Stark Hyperspace War: a pirate fleet in Stark Combine cruisers, and a dogfight', () => {
    const s = knightAt(-44, 'Ord Mantell');
    const fleet = ev(s, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships: 'enemy: pirate raiders in two cruisers; allies: a Republic light assault cruiser; attack' }]);
    expect(fleet.state.battles.active?.kind, fleet.rejected.map((x) => x.reason).join(' | ')).toBe('fleet');
    expect(fleetClasses(fleet.state)).toEqual(expect.arrayContaining(['vainglorious', 'lightAssaultCruiser']));
    const kaloth = ev(s, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships: 'enemy: pirates in a Kaloth battlecruiser; allies: a Republic light assault cruiser; attack' }]);
    expect(fleetClasses(kaloth.state)).toContain('kaloth');
    const dog = ev(s, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships: 'enemy: three pirate fighters; mine: a fighter; ambush' }]);
    expect(dog.state.battles.active?.kind, dog.rejected.map((x) => x.reason).join(' | ')).toBe('dogfight');
  });
  it('500 BBY: no pirate class is attested, so the fleet action takes the year\'s class of the kind (the unarmed Consular: reported)', () => {
    const s = knightAt(-500, 'Ord Mantell');
    expect(classesFor('underworld', -500, ['frigate', 'corvette', 'heavyCruiser', 'fighter', 'freighter'])).toEqual([]);
    const fleet = ev(s, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships: 'enemy: pirate raiders in two corvettes; allies: a corvette of the sector patrol; attack' }]);
    expect(fleet.state.battles.active?.kind, fleet.rejected.map((x) => x.reason).join(' | ')).toBe('fleet');
    expect(new Set(fleetClasses(fleet.state))).toEqual(new Set(['consular']));
    // No fighter of any side is on record in 500 BBY: a dogfight is refused, with the reason.
    const dog = ev(s, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships: 'enemy: three pirate fighters; mine: a fighter; ambush' }]);
    expect(dog.state.battles.active).toBeNull();
    expect(dog.rejected.map((x) => x.reason).join(' | ')).toMatch(/no fighter class is on record/);
  });
});

describe('Ruusan (1,002 to 1,000 BBY): the fleets read from the dated classes (no world event puts a battle there yet)', () => {
  for (const year of [-1002, -1001, -1000]) {
    it(`${-year} BBY`, () => {
      expect(ids(classesFor('republic', year, ['frigate']))).toEqual(['hammerhead']);
      expect(ids(classesFor('republic', year, ['fighter']))).toEqual(['aurek']);
      expect(ids(classesFor('sith', year, ['heavyCruiser']))).toEqual(['dreadnaughtCruiser', 'sithDestroyer']);
      expect(ids(classesFor('sith', year, ['corvette']))).toEqual(['corsairBattleship']);
      expect(ids(classesFor('sith', year, ['fighter']))).toEqual(['buzzard']);
      const sith = parseShips('a Sith Destroyer (New Sith Wars), three Dreadnaught cruisers, two corsair battleships (Brotherhood of Darkness) and a squadron of Buzzards', 'sith', year);
      expect(sith.errors).toEqual([]);
      expect(sith.ships).toEqual([{ classId: 'sithDestroyer', count: 1 }, { classId: 'dreadnaughtCruiser', count: 3 }, { classId: 'corsairBattleship', count: 2 }, { classId: 'buzzard', count: 12 }]);
      const rep = parseShips('three Hammerheads and a squadron of Aurek fighters', 'republic', year);
      expect(rep.errors).toEqual([]);
      expect(rep.ships).toEqual([{ classId: 'hammerhead', count: 3 }, { classId: 'aurek', count: 12 }]);
    });
  }
  it('after Ruusan the Brotherhood\'s ships are gone', () => {
    expect(classesFor('sith', -999, ['heavyCruiser', 'corvette', 'fighter'])).toEqual([]);
    expect(parseShips('a Dreadnaught cruiser', 'sith', -999).errors[0]).toMatch(/not in service in 999 BBY/);
  });
});

describe('no class serves outside its attested years', () => {
  it('each added class: in service from its first attested year to its last, not a year either side', () => {
    for (const [id, [from, to]] of Object.entries(ADDED)) {
      const c = shipClass(id);
      expect(CLASS_SIDES[id], id).toBeDefined();
      expect([c.from, c.to], id).toEqual([from, to]);
      expect(shipInService(c, from - 1), `${id} before`).toBe(false);
      expect(shipInService(c, from), id).toBe(true);
      if (to !== null) {
        expect(shipInService(c, to), id).toBe(true);
        expect(shipInService(c, to + 1), `${id} after`).toBe(false);
      }
    }
  });
  it('every class dated by its first appearance says so', () => {
    for (const id of ['a6Interceptor', 'jediJustice']) expect(SHIP_SPECS.find((x) => x.id === id)!.dated).toMatch(/^dated by first appearance/);
  });
  it('the span now has ships: something is in service every year from 1,000 to 60 BBY', () => {
    for (let y = -1000; y <= -60; y++) expect(SHIP_CLASSES.some((c) => shipInService(c, y)), `${y}`).toBe(true);
  });
});

describe('side and trade words in the new names never name a class', () => {
  it('"Republic cruisers" in 3,661 BBY and "pirate corsairs" are plain words, not the 44 BBY assault cruiser or the Brotherhood\'s corsairs', () => {
    const rep = parseShips('two Republic cruisers', 'republic', -3661);
    expect(rep.errors).toEqual([]);
    expect(rep.ships[0]!.classId).not.toBe('lightAssaultCruiser');
    expect(parseShips('a pirate corsair frigate', 'underworld', -44).ships).toEqual([{ classId: 'vainglorious', count: 1 }]);
  });
});
