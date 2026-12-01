// m9-fix-yularen (D-627, D-628; Jared, 30 Nov 2026): Republic ship classes dated from their last pre-August-2008 Wookieepedia
// revisions (no Venator before 20 BBY; Acclamators fill the line before it; a TCW ship of that window is fitted to the Acclamator),
// and Wullf Yularen from his Wookieepedia page (no Republic Navy service before the war; his flagship and its class by date).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CANON_BY_ID } from '../../src/data/canonNpcs';
import { CLONE_WARS_FLAGSHIPS } from '../../src/data/jediCommand.config';
import { absDayFromDate } from '../../src/engine/calendar';
import { canonRankAt } from '../../src/engine/canonRoster';
import { SHIP_CLASSES, shipInService } from '../../src/engine/ships';
import { cloneWarsFlagshipHere } from '../../src/features/battles/jediCommand';
import { selectActiveBattle } from '../../src/features/battles/selectors';
import { classesFor, parseShips } from '../../src/features/battles/setup';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { frontWorld } from '../support/fronts';

const ev = (s: GameState, events: object[], source: 'ai' | 'engine' | 'player' | 'dev' = 'ai') => applyEvents(REGISTRY, s, events, { source });
const cls = (id: string) => SHIP_CLASSES.find((c) => c.id === id)!;

function jedi(year: number): GameState {
  const day = absDayFromDate({ year, month: 3, day: 1 });
  const s = createInitialState<GameState>(REGISTRY, {
    campaignId: 'c',
    branchId: 'b',
    seed: 'fy',
    start: { day, second: 9 * 3600 },
    character: { name: 'Kael', birthDay: day - 30 * 368, path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    rank: 'knight',
  });
  return ev(s, [{ type: 'locationIntroduced', name: frontWorld(year), kind: 'planet', region: 'Core Worlds', description: '', moveHere: true }]).state;
}
/** A Jedi aboard with Anakin Skywalker (linked to his canon id) present. */
function withAnakin(year: number): GameState {
  const s = ev(jedi(year), [{ type: 'npcIntroduced', name: 'Anakin Skywalker', species: 'human', faction: 'jediOrder', role: 'jediKnight', description: '' }]).state;
  const a = Object.values(s.npcs.byId).find((n) => n.name === 'Anakin Skywalker')!;
  return { ...s, npcs: { ...s.npcs, byId: { ...s.npcs.byId, [a.id]: { ...a, canonId: 'lore:anakin-skywalker' } } }, pacing: { ...s.pacing, scene: { ...s.pacing.scene, presentNpcIds: [a.id] } } };
}
const fleet = (s: GameState, ships: string) => ev(s, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships }]);
const CW_FLEET = 'enemy: three Separatist Munificent frigates; allies: two Venator star destroyers';
const anakinId = (s: GameState) => Object.values(s.npcs.byId).find((n) => n.name === 'Anakin Skywalker')!.id;

describe('no Venator before 20 BBY; Acclamators fill the Republic line before it', () => {
  it('the Venator enters service in 20 BBY (the pre-TCW revision), not 22', () => {
    expect(cls('venator').from).toBe(-20);
    expect([shipInService(cls('venator'), -22), shipInService(cls('venator'), -21), shipInService(cls('venator'), -20)]).toEqual([false, false, true]);
  });
  it('generated fleets: no Venator in 22-21 BBY; the Republic\'s capital ship is the Acclamator', () => {
    for (const year of [-22, -21]) {
      for (const kinds of [['starDestroyer', 'battlecruiser', 'heavyCruiser'], ['frigate', 'corvette', 'heavyCruiser']]) {
        expect(classesFor('republic', year, kinds).map((c) => c.id)).not.toContain('venator');
      }
      expect(parseShips('a star destroyer', 'republic', year).ships[0]?.classId).toBe('acclamator');
      // The blockade's line of the side (frigates, corvettes, heavy cruisers in list order): the Acclamator, not the Dreadnaught.
      expect(classesFor('republic', year, ['frigate', 'corvette', 'heavyCruiser'])[0]?.id).toBe('acclamator');
    }
    // From 20 BBY a Republic "star destroyer" is a Venator (the asked kind first).
    expect(parseShips('a star destroyer', 'republic', -20).ships[0]?.classId).toBe('venator');
    // Before the war the Dreadnaught is still the Republic's line.
    expect(classesFor('republic', -30, ['frigate', 'corvette', 'heavyCruiser'])[0]?.id).toBe('dreadnaught');
  });
  it('a narrator\'s Venator before 20 BBY is fitted to an Acclamator, marked, never refused', () => {
    const p = parseShips('two Venator star destroyers', 'republic', -21);
    expect(p.errors).toEqual([]);
    expect(p.ships).toEqual([{ classId: 'acclamator', count: 2 }]);
    expect(p.fitted).toEqual([{ named: 'venator', classId: 'acclamator', note: 'class fitted to pre-2008 dates; TCW shows a Venator' }]);
    expect(parseShips('two Venator star destroyers', 'republic', -20)).toMatchObject({ ships: [{ classId: 'venator', count: 2 }], errors: [] });
    expect(parseShips('two Venator star destroyers', 'republic', -20).fitted).toBeUndefined();
    // Before the Acclamator too (22 BBY) the fit has nothing to stand in: refused as out of service.
    expect(parseShips('a Venator', 'republic', -25).errors[0]).toMatch(/not in service/);
    const b = selectActiveBattle(fleet(jedi(-21), CW_FLEET).state)!;
    expect(b.fleet!.a.ships.map((x) => x.classId)).toEqual(['acclamator', 'acclamator']);
  });
  it('canon fleets: no flagship row is a Venator before 20 BBY; each fitted row is an Acclamator and says so', () => {
    for (const f of CLONE_WARS_FLAGSHIPS) {
      if (f.classId === 'venator') expect(f.fromBby).toBeLessThanOrEqual(20);
      if (f.fromBby > 20) expect([f.classId, f.fitted]).toEqual(['acclamator', 'class fitted to pre-2008 dates; TCW shows a Venator']);
    }
  });
});

describe('each re-dated class (A2: first use from the pre-TCW revisions)', () => {
  it('dates', () => {
    const from = Object.fromEntries(['acclamator', 'venator', 'victory1', 'victory2', 'isd1', 'arc170', 'vwing', 'ywing', 'dreadnaught'].map((id) => [id, cls(id).from]));
    expect(from).toEqual({ acclamator: -22, venator: -20, victory1: -20, victory2: -19, isd1: -19, arc170: -20, vwing: -19, ywing: -18, dreadnaught: -119 });
    // The ARC-170 is TCW's in 22 BBY; the pre-TCW date is 20. The Y-wing came too late for the war (in service by 18 BBY).
    expect(parseShips('an ARC-170', 'republic', -21).errors[0]).toMatch(/not in service in 21 BBY/);
    expect(parseShips('a Y-wing', 'republic', -19).errors[0]).toMatch(/not in service in 19 BBY/);
  });
  it('the lore file records the dates and the two rulings', () => {
    const t = readFileSync('Docs/SWRPG lore/SW_Starships_Classes.md', 'utf8');
    expect(t).toMatch(/\| \*Venator\*-class Star Destroyer \(KDY\) \| From 20 BBY/);
    expect(t).toMatch(/Venator-class_Star_Destroyer\/Legends\?oldid=2100423/);
    expect(t).toMatch(/\*\*Clone Wars dates: pre-2008 sources first\.\*\*/);
    expect(t).toMatch(/\*\*TCW-named ships before their class's date\.\*\*/);
  });
});

describe('Wullf Yularen from his Wookieepedia page', () => {
  const y = CANON_BY_ID.get('lore:wullf-yularen')!;
  it('ranks by date: never a navy captain in 30 BBY; an admiral from the war; still an admiral in 18 BBY; an ISB colonel at Yavin', () => {
    expect(canonRankAt(y, 30)?.title).toBe('special agent (Senate Bureau of Intelligence)');
    expect(canonRankAt(y, 30)?.title).not.toMatch(/Captain|Admiral/);
    expect(canonRankAt(y, 36)?.title).toBe('Captain (Kwymar Sector Forces)');
    expect(canonRankAt(y, 24)?.title).toMatch(/anti-corruption/);
    expect([canonRankAt(y, 22)?.title, canonRankAt(y, 19)?.title]).toEqual(['Admiral', 'Admiral']);
    expect([canonRankAt(y, 18)?.title, canonRankAt(y, 18)?.faction]).toEqual(['Admiral', 'sithEmpire']);
    expect(canonRankAt(y, 0)?.title).toBe('Colonel (Imperial Security Bureau)');
    // No Republic Navy service before the war.
    expect(y.ranks.filter((r) => /Admiral/.test(r.title) && r.fromBby > 22)).toEqual([]);
    expect(y.ranks.some((r) => r.title === 'Captain' && r.toBby === 23)).toBe(false);
  });
  it('born on Coruscant, raised on Anaxes (m9-fix-ships2 ruling); birth an estimate; death at Yavin', () => {
    expect([y.facts?.homeworld, y.facts?.birthplace, y.facts?.raised]).toEqual(['Coruscant', expect.stringMatching(/^Coruscant/), expect.stringMatching(/^Anaxes/)]);
    expect([y.birthBby, y.birthSource, y.deathBby]).toEqual([66, 'estimate', 0]);
  });
  it('his flagship and its class by date; never the Resolute after Sullust', () => {
    const at = (year: number) => cloneWarsFlagshipHere(withAnakin(year), [anakinId(withAnakin(year))]);
    expect([at(-22)?.ship, at(-22)?.classId]).toEqual(['Resolute', 'acclamator']);
    expect([at(-21)?.ship, at(-21)?.classId]).toEqual(['Resolute', 'acclamator']);
    expect([at(-20)?.ship, at(-20)?.classId, at(-20)?.lostBby]).toEqual(['Resolute', 'venator', 20]);
    expect(at(-19)).toBeNull();
    expect(CLONE_WARS_FLAGSHIPS.filter((f) => f.ship === 'Resolute' && f.toBby < 20)).toEqual([]);
    // In a battle: 21 BBY the Resolute is an Acclamator; 19 BBY no Resolute.
    expect(selectActiveBattle(fleet(withAnakin(-21), CW_FLEET).state)!.fleet!.a.ships[0]).toMatchObject({ name: 'Resolute', classId: 'acclamator' });
    expect(selectActiveBattle(fleet(withAnakin(-20), CW_FLEET).state)!.fleet!.a.ships[0]).toMatchObject({ name: 'Resolute', classId: 'venator' });
    expect(selectActiveBattle(fleet(withAnakin(-19), CW_FLEET).state)!.fleet!.a.ships.map((x) => x.name)).not.toContain('Resolute');
    // The roster's posts end the Resolute at Sullust.
    expect(y.locations!.find((l) => l.place === 'the Resolute')).toMatchObject({ fromBby: 22, toBby: 20 });
  });
  it('the Spirit of the Republic and the Indomitable are recorded (Acclamators, fitted)', () => {
    const spirit = CLONE_WARS_FLAGSHIPS.find((f) => f.ship === 'Spirit of the Republic')!;
    const ind = CLONE_WARS_FLAGSHIPS.find((f) => f.ship === 'Indomitable')!;
    expect([spirit.classId, spirit.fromBby, spirit.toBby, spirit.commanderCanonId, !!spirit.fitted]).toEqual(['acclamator', 22, 22, 'lore:wullf-yularen', true]);
    expect([ind.classId, ind.fromBby, ind.toBby, ind.commanderCanonId, !!ind.fitted]).toEqual(['acclamator', 21, 21, 'lore:wullf-yularen', true]);
  });
  it('lore: the entry follows the page (checked 30 Nov 2026), not a web search summary; the Named ships list has all three', () => {
    const c = readFileSync('Docs/SWRPG lore/SW_Characters_12_CloneWars.md', 'utf8');
    const e = c.slice(c.indexOf('## Wullf Yularen'), c.indexOf('## QUICK-REFERENCE'));
    expect(e).toMatch(/checked 30 Nov 2026/);
    expect(e).not.toMatch(/web search summary/);
    expect(e).toMatch(/No Republic Navy service before the war/);
    expect(e).toMatch(/Listehol Campaign, 18 BBY/);
    expect(e).toMatch(/\*\*Homeworld:\*\* Born on Coruscant.*raised on Anaxes/);
    const t = readFileSync('Docs/SWRPG lore/SW_Starships_Classes.md', 'utf8');
    for (const ship of ['Spirit of the Republic', 'Resolute', 'Indomitable']) expect(t).toMatch(new RegExp(`\\| \\*${ship}\\* \\| \\*Acclamator\\*-class assault ship`));
    expect(t).not.toMatch(/web search summary/);
  });
});
