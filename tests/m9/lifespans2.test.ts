// m9-lifespans2 (Jared, 6 Dec 2026; reports/m9-lifespans2.md, D-729): Sith Lords are elite only in an empire that keeps its Lords;
// Luke's Force-spirit date reads from the Legacy lore file.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CANON_BY_ID, CANON_NPCS } from '../../src/data/canonNpcs';
import type { CanonNpc } from '../../src/data/canonNpcs';
import { canonLifestyle } from '../../src/engine/canonRoster';
import { lifestyleOf } from '../../src/engine/lifespan';
import { rollNpcInputs } from '../../src/engine/npcGen';

const lord = (over: Partial<CanonNpc>): CanonNpc => ({
  ...CANON_BY_ID.get('lore:darth-malgus')!,
  canonId: 'lore:test-lord',
  ...over,
});

describe('item 1: a Sith Lord is elite only in an empire that keeps its Lords', () => {
  it('canon: every Sith Lord of the Sith Empire is elite; one outside it takes the class of the rest of the record', () => {
    // A Jedi rank at any time still wins (a fallen Jedi lives the Jedi life: Sajar).
    const jedi = (n: CanonNpc) => n.ranks.some((r) => ['initiate', 'padawan', 'jediKnight', 'jediMaster'].includes(r.role));
    const imperial = CANON_NPCS.filter((n) => !jedi(n) && n.ranks.some((r) => r.role === 'sithLord' && (r.faction ?? n.faction) === 'sithEmpire'));
    expect(canonLifestyle(CANON_BY_ID.get('lore:sajar')!)).toBe('jedi');
    expect(imperial.length).toBe(48);
    for (const n of imperial) expect(canonLifestyle(n), n.canonId).toBe('elite');
    // Exal Kressh: her Lord span serves 'sith' on the record (rogue; killed 3,678 BBY): no court medicine, so her background's class.
    expect(canonLifestyle(CANON_BY_ID.get('lore:exal-kressh')!)).toBe('ordinary');
    // A Rule-of-Two Lord (Bane, an Apatros miner) keeps a labourer's class; a crime lord's elite stays elite.
    const ranks = [{ role: 'sithLord' as const, title: 'Dark Lord of the Sith', fromBby: 1000, source: 'test', faction: 'sith' as const }];
    expect(canonLifestyle(lord({ faction: 'sith', ranks }))).toBe('ordinary');
    expect(canonLifestyle(lord({ faction: 'sith', archetype: 'crimeLord', ranks }))).toBe('elite');
    expect(canonLifestyle(lord({ faction: 'sith', archetype: 'smuggler', ranks }))).toBe('frontier');
    // The same Lord serving the Galactic Empire's Emperor (the game's 'sithEmpire'): elite.
    expect(canonLifestyle(lord({ faction: 'sith', ranks: [{ ...ranks[0]!, faction: 'sithEmpire' }] }))).toBe('elite');
  });

  it('generated: the faction is stored with the inputs; only an imperial Lord is elite', () => {
    const gen = (faction: string) => rollNpcInputs({ campaignSeed: 'l2', npcId: 'npc:lord', role: 'sithLord', faction, age: 60, year: -1000, species: 'human' });
    const imp = gen('sithEmpire');
    const rot = gen('sith');
    expect(imp.faction).toBe('sithEmpire');
    expect(rot.faction).toBe('sith');
    expect(lifestyleOf(imp.path, imp.archetype, imp.rank, imp.faction)).toBe('elite');
    expect(lifestyleOf(rot.path, rot.archetype, rot.rank, rot.faction)).toBe('ordinary');
    // No faction (a player, or a minion's inputs): the background's class.
    expect(lifestyleOf('sith', 'sithWarrior', 'lord')).toBe('ordinary');
  });
});

describe("item 3: Luke's Force-spirit date reads from the Legacy lore file", () => {
  it('the record matches the dated line in SW_Characters_18_LegacyEra', () => {
    const file = readFileSync(join('Docs', 'SWRPG lore', 'SW_Characters_18_LegacyEra.md'), 'utf8');
    const m = /\*\*First seen as a Force spirit:\*\* (\d+) ABY/.exec(file);
    expect(m, 'the dated line in the Legacy lore file').not.toBeNull();
    expect(file).toMatch(/commonly cited date/);
    expect(CANON_BY_ID.get('lore:luke-skywalker')!.forceSpirit!.fromBby).toBe(-Number(m![1]));
  });
});
