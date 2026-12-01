// m9-fix-ships2 (D-629, D-630; Jared, 30 Nov 2026): the Republic's fighters of 22-21 BBY (V-19 Torrent, Delta-7, Z-95), hangars
// read by year as ship classes are (no fighter before its dates; a 20 BBY Venator launches Torrents), and two Yularen rulings
// (Sullust stays 20 BBY; born on Coruscant, raised on Anaxes).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CANON_BY_ID } from '../../src/data/canonNpcs';
import { absDayFromDate } from '../../src/engine/calendar';
import { hangarAt, SHIP_CLASSES, shipClass, shipInService } from '../../src/engine/ships';
import { selectActiveBattle } from '../../src/features/battles/selectors';
import { classesFor, parseShips } from '../../src/features/battles/setup';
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
    seed: 'fs2',
    start: { day, second: 9 * 3600 },
    character: { name: 'Kael', birthDay: day - 30 * 368, path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    rank: 'knight',
  });
  return ev(s, [{ type: 'locationIntroduced', name: frontWorld(year), kind: 'planet', region: 'Core Worlds', description: '', moveHere: true }]).state;
}
const fleet = (s: GameState, ships: string) => ev(s, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships }]);
const ids = (cs: readonly { id: string }[]) => cs.map((c) => c.id);

describe('Republic fighters exist in 22-21 BBY', () => {
  it('the V-19 Torrent (clone), the Delta-7 (Jedi) and the Z-95 (second line), all from the pre-TCW revisions', () => {
    expect([shipClass('v19').from, shipClass('v19').to, shipClass('delta7').from]).toEqual([-22, -19, -22]);
    expect(shipInService(shipClass('z95'), -22)).toBe(true);
    for (const year of [-22, -21]) {
      expect(ids(classesFor('republic', year, ['fighter']))).toEqual(expect.arrayContaining(['v19', 'z95']));
      expect(ids(classesFor('jediOrder', year, ['fighter']))).toEqual(expect.arrayContaining(['delta7', 'v19']));
      // The Republic's plain "fighter" is the clone fighter; a Jedi's, the Delta-7.
      expect(parseShips('a squadron of fighters', 'republic', year).ships[0]?.classId).toBe('v19');
      expect(parseShips('a fighter', 'jediOrder', year).ships[0]?.classId).toBe('delta7');
      expect(parseShips('a V-19 Torrent', 'republic', year).errors).toEqual([]);
      expect(parseShips('a Delta-7', 'jediOrder', year).errors).toEqual([]);
      expect(parseShips('a Z-95 Headhunter', 'republic', year).errors).toEqual([]);
    }
    // The V-19 gives way to the V-wing after the war.
    expect(shipInService(shipClass('v19'), -18)).toBe(false);
  });
  it('the lore file carries them', () => {
    const t = readFileSync('Docs/SWRPG lore/SW_Starships_Classes.md', 'utf8');
    expect(t).toMatch(/\| V-19 \*Torrent\* .*\| From 22 BBY/);
    expect(t).toMatch(/V-19_Torrent_starfighter\/Legends\?oldid=2089396/);
    expect(t).toMatch(/Z-95_Headhunter\/Legends\?oldid=2080262/);
    expect(t).toMatch(/\*\*Hangars by year/);
  });
});

describe('hangars by year', () => {
  it('no fighter flies before or after its dates in any hangar, in any year the carrier serves (no V-wing before 19 BBY)', () => {
    for (const c of SHIP_CLASSES.filter((x) => x.hangar.length)) {
      for (let y = c.from ?? -6000; y <= (c.to ?? 40); y++) {
        for (const h of hangarAt(c, y)) {
          expect(shipInService(shipClass(h.classId), y), `${c.id} carries ${h.classId} in ${y}`).toBe(true);
          if (h.classId === 'vwing') expect(y).toBeGreaterThanOrEqual(-19);
        }
      }
    }
  });
  it('a 20 BBY Venator launches V-19 Torrents and ARC-170s; V-wings from 19 BBY', () => {
    const v = shipClass('venator');
    expect(hangarAt(v, -20)).toEqual([{ classId: 'v19', count: 192 }, { classId: 'arc170', count: 36 }]);
    expect(hangarAt(v, -19)).toEqual([{ classId: 'vwing', count: 192 }, { classId: 'arc170', count: 36 }]);
    const b = selectActiveBattle(fleet(jedi(-20), 'enemy: three Separatist Munificent frigates; allies: two Venator star destroyers').state)!;
    const wings = b.fleet!.a.wings.map((w) => w.classId);
    expect(wings).toContain('v19');
    expect(wings).not.toContain('vwing');
    const later = selectActiveBattle(fleet(jedi(-19), 'enemy: three Separatist Munificent frigates; allies: two Venator star destroyers').state)!;
    expect(later.fleet!.a.wings.map((w) => w.classId)).toContain('vwing');
  });
  it('a slot with no class in service is empty: a 2 BBY Nebulon-B carries no X-wings, a 1 BBY one does', () => {
    expect(hangarAt(shipClass('nebulonB'), -2)).toEqual([]);
    expect(hangarAt(shipClass('nebulonB'), -1)).toEqual([{ classId: 'xwing', count: 24 }]);
    // The Dreadnaught's Y-wings come after the war; before them its bay flies Z-95s.
    expect(hangarAt(shipClass('dreadnaught'), -30)).toEqual([{ classId: 'z95', count: 12 }]);
    expect(hangarAt(shipClass('dreadnaught'), -18)).toEqual([{ classId: 'ywing', count: 12 }]);
  });
});

describe('the two Yularen rulings', () => {
  it('born on Coruscant, raised on Anaxes (both recorded, not a conflict)', () => {
    const y = CANON_BY_ID.get('lore:wullf-yularen')!;
    expect(y.facts?.birthplace).toMatch(/^Coruscant/);
    expect(y.facts?.raised).toMatch(/^Anaxes/);
    expect(y.facts?.conflicts).toBeUndefined();
    const c = readFileSync('Docs/SWRPG lore/SW_Characters_12_CloneWars.md', 'utf8');
    const e = c.slice(c.indexOf('## Wullf Yularen'), c.indexOf('## QUICK-REFERENCE'));
    expect(e).not.toMatch(/\[conflict/);
  });
  it('Sullust stays 20 BBY: the Resolute row has no conflict note', () => {
    const t = readFileSync('Docs/SWRPG lore/SW_Starships_Classes.md', 'utf8');
    const row = t.split('\n').find((l) => l.startsWith('| *Resolute* |'))!;
    expect(row).toMatch(/destroyed at Sullust, 20 BBY/);
    expect(row).not.toMatch(/\[conflict/);
  });
});
