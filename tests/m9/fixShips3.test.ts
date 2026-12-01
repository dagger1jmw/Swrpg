// m9-fix-ships3 (D-631, D-632; Jared, 30 Nov 2026): the Mark VI Supremacy-class starfighter flies from the Galactic War carriers
// in its span (3,681-3,600 BBY since m9-fix-ships3b, a reading), the Sith fighter to 3,956 BBY, the gap between them empty; the Dreadnaught's Z-95s
// (a ruling) from 40 BBY until its Y-wings in 18 BBY.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { absDayFromDate } from '../../src/engine/calendar';
import { hangarAt, shipClass, shipInService } from '../../src/engine/ships';
import { selectActiveBattle } from '../../src/features/battles/selectors';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { frontWorld } from '../support/fronts';

const ev = (s: GameState, events: object[], source: 'ai' | 'engine' | 'player' | 'dev' = 'ai') => applyEvents(REGISTRY, s, events, { source });
function jedi(year: number): GameState {
  const day = absDayFromDate({ year, month: 3, day: 1 });
  const s = createInitialState<GameState>(REGISTRY, {
    campaignId: 'c',
    branchId: 'b',
    seed: 'fs3',
    start: { day, second: 9 * 3600 },
    character: { name: 'Kael', birthDay: day - 30 * 368, path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    rank: 'knight',
  });
  return ev(s, [{ type: 'locationIntroduced', name: frontWorld(year), kind: 'planet', region: 'Core Worlds', description: '', moveHere: true }]).state;
}
const fleet = (s: GameState, ships: string) => ev(s, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships }]);
const flies = (id: string, year: number) => hangarAt(shipClass(id), year).map((h) => h.classId);

describe('the Mark VI Supremacy-class starfighter', () => {
  it('its page: 4 lasers, minimal shields, no missiles; dated 3,681-3,600 BBY as a reading', () => {
    const c = shipClass('supremacy');
    expect([c.from, c.to]).toEqual([-3681, -3600]);
    expect(c.weapons.reduce((t, m) => t + m.barrels, 0)).toBe(4);
    expect(c.weapons.every((m) => m.weapon === 'laser' && !m.ammo)).toBe(true);
    expect(c.invented).toEqual(expect.arrayContaining(['dates', 'shields', 'hull', 'length']));
  });
  it('a 3,661 BBY Sith carrier launches Mark VIs', () => {
    // The Interdictor and the Centurion end at 3,950 (m9-playtest5 ruling e, D-688): the Great Galactic War's carriers are its own.
    for (const id of ['harrower', 'terminus']) expect(flies(id, -3661)).toContain('supremacy');
    const b = selectActiveBattle(fleet(jedi(-3661), 'enemy: two Sith Harrower dreadnoughts; allies: four Thranta corvettes').state)!;
    expect(b.fleet!.b.wings.map((w) => w.classId)).toContain('supremacy');
  });
  it('none before 3,681 or after 3,600; the Sith fighter to 3,956, the gap between them empty', () => {
    for (const id of ['interdictorCruiser', 'centurion']) {
      expect(flies(id, -3956)).toEqual(['sithFighter']);
      expect(flies(id, -3955)).toEqual([]);
      // Out of service after 3,950, their last attestation (m9-playtest5 ruling e, D-688).
      expect(shipInService(shipClass(id), -3950)).toBe(true);
      expect(shipInService(shipClass(id), -3949)).toBe(false);
      expect(shipInService(shipClass(id), -3661)).toBe(false);
    }
    // A 3,610 BBY Sith carrier launches Mark VIs (m9-fix-ships3b); none after 3,600 (the Harrower serves to 3,596).
    for (const id of ['harrower', 'terminus']) expect(flies(id, -3610)).toContain('supremacy');
    // No front in 3,610 BBY: a narrator's fleet battle is refused there (m9-playtest5 ruling f), so the engine opens this one.
    const b = selectActiveBattle(ev(jedi(-3610), [{ type: 'shipBattleProposed', what: 'enemy: two Sith Harrower dreadnoughts; allies: four Thranta corvettes' }], 'engine').state)!;
    expect(b.fleet!.b.wings.map((w) => w.classId)).toContain('supremacy');
    expect(flies('harrower', -3599)).toEqual([]);
    expect(shipInService(shipClass('supremacy'), -3599)).toBe(false);
    expect(shipClass('sithFighter').to).toBe(-3956);
  });
});

describe('the Dreadnaught ruling', () => {
  it('Z-95s in 30 BBY, Y-wings from 18 BBY, empty before 40 BBY; marked as a ruling', () => {
    expect(hangarAt(shipClass('dreadnaught'), -30)).toEqual([{ classId: 'z95', count: 12 }]);
    expect(hangarAt(shipClass('dreadnaught'), -19)).toEqual([{ classId: 'z95', count: 12 }]);
    expect(hangarAt(shipClass('dreadnaught'), -18)).toEqual([{ classId: 'ywing', count: 12 }]);
    expect(hangarAt(shipClass('dreadnaught'), -41)).toEqual([]);
    expect(shipClass('dreadnaught').hangar[0]?.why).toMatch(/^ruling \(Jared, 30 Nov 2026\): a second-line cruiser with a second-line fighter/);
  });
  it('the lore records both', () => {
    const t = readFileSync('Docs/SWRPG lore/SW_Starships_Classes.md', 'utf8');
    expect(t).toMatch(/\| Mark VI \*Supremacy\*-class starfighter .*3,681–3,600 BBY/);
    expect(t).toMatch(/\*\*The Dreadnaught's fighters/);
  });
});
