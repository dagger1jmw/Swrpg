// m9-playtest4b (Jared, 1 Dec 2026): canon sex rulings (D-665), trouble hits at 5% (D-666), command by faction culture (D-667).
import { describe, expect, it } from 'vitest';
import { CANON_SEX } from '../../src/data/npcSex';
import { COMMAND_CULTURES } from '../../src/data/factionCulture';
import { commandCultureAt, commandDraw, rareInCommand } from '../../src/features/npcs/culture';
import { canonCultureSex, npcSexOf } from '../../src/features/npcs/sex';
import { significantContent, TROUBLE_HIT_SHARE } from '../../src/features/world/eventContent';
import { rollNpcInputs } from '../../src/engine/npcGen';
import { TALENT_LEVELS } from '../../src/data/progression.config';
import { applyEvents } from '../../src/state/applyEvents';
import { REGISTRY } from '../../src/state/registry';
import type { GameState } from '../../src/state/gameState';
import { devCharacter } from '../support/fightHarness';
import { seedRng } from '../../src/engine/rng';

const ai = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'ai' });
const engine = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'engine' });

describe('item 1: canon sex from Wookieepedia and Jared\'s rulings (D-665)', () => {
  it('the seven confirmed and the two rulings, with their sources', () => {
    for (const id of ['darth-rictus', 'darth-vich', 'raptus', 'tyrans', 'styrak', 'calphayus']) {
      expect(CANON_SEX[`lore:${id}`]!.sex).toBe('male');
      expect(CANON_SEX[`lore:${id}`]!.source).toMatch(/^Wookieepedia \(Legends\).*https:\/\/starwars\.fandom\.com\/wiki\//);
    }
    expect(CANON_SEX['lore:holiday']).toMatchObject({ sex: 'female' });
    expect(CANON_SEX['lore:holiday']!.source).toMatch(/Female personality/);
    for (const id of ['tarrick', 'darth-azamin']) {
      expect(CANON_SEX[`lore:${id}`]!.sex).toBe('male');
      expect(CANON_SEX[`lore:${id}`]!.source).toMatch(/^ruling, not lore \(Jared, 1 Dec 2026\)/);
    }
  });
});

describe('item 2: trouble hits at 5%, doubled in a war zone, minor only (D-666)', () => {
  it('about 5% of trouble in peace at home, about 10% on a mission, each a minor hazard the stop line names', async () => {
    const s = await devCharacter('initiate', 10, { year: -3658, month: 6, day: 15 });
    const rate = (st: GameState) => {
      const out = Array.from({ length: 4000 }, (_, k) => significantContent(st, 'trouble', st.clock.now.day + k, { summary: '', refs: [] }));
      for (const c of out.filter((x) => x.hazard)) {
        expect(c.summary).toMatch(/^You're caught in /);
        expect(c.hazard!.severity).toBe(1);
      }
      return out.filter((x) => x.hazard).length / out.length;
    };
    expect(TROUBLE_HIT_SHARE).toBe(0.05);
    const peace = rate(s);
    const war = rate({ ...s, duty: { ...s.duty, status: 'mission' } } as GameState);
    expect(peace).toBeGreaterThan(0.04);
    expect(peace).toBeLessThan(0.06);
    expect(war).toBeGreaterThan(0.085);
    expect(war).toBeLessThan(0.115);
  }, 120_000);
  it('the code\'s hit wounds at most minor, whatever the hazard would do', async () => {
    const s = await devCharacter('initiate', 10, { year: -3658, month: 6, day: 15 });
    for (let k = 0; k < 20; k++) {
      const st = { ...s, meta: { ...s.meta, rngState: seedRng(`blast-${k}`) } } as GameState;
      const r = engine(st, [{ type: 'hazardResolved', hazard: 'explosion', severity: 3, cause: `a test blast ${k}`, minorOnly: true }]);
      for (const w of r.state.health.wounds) expect(w.severity).toBe('minor');
    }
  }, 120_000);
});

describe('item 3: command by faction culture (D-667)', () => {
  const shares = (cultureId: string, n = 20000) => {
    const c = COMMAND_CULTURES.find((x) => x.id === cultureId)!;
    const draws = Array.from({ length: n }, (_, k) => commandDraw(`npc:test-${k}`, c));
    const by = (sp: string) => draws.filter((d) => d.species === sp).length / n;
    return { c, female: draws.filter((d) => d.sex === 'female').length / n, alien: draws.filter((d) => !c.core.some(([sp]) => sp === d.species)).length / n, by };
  };
  it('the Galactic Empire: women about 1 in 10, aliens a few percent, the rest Human', () => {
    const m = shares('galacticEmpire');
    expect(m.female).toBeGreaterThan(0.09);
    expect(m.female).toBeLessThan(0.11);
    expect(m.alien).toBeGreaterThan(0.02);
    expect(m.alien).toBeLessThan(0.04);
    expect(m.by('human')).toBeCloseTo(1 - m.alien, 5);
  });
  it('the Sith empires: 50/50, Humans and purebloods, aliens a few percent', () => {
    const m = shares('sithEmpireOldRepublic');
    expect(m.female).toBeGreaterThan(0.48);
    expect(m.female).toBeLessThan(0.52);
    expect(m.alien).toBeGreaterThan(0.03);
    expect(m.alien).toBeLessThan(0.05);
    expect(m.by('human') + m.by('sithPureblood')).toBeCloseTo(1 - m.alien, 5);
  });
  it('which culture: by faction, role and date; the Republic and the Jedi keep the plain rule', () => {
    expect(commandCultureAt('sithEmpire', 'officer', 0)?.id).toBe('galacticEmpire');
    expect(commandCultureAt('sithEmpire', 'officer', -10)?.id).toBe('galacticEmpire');
    expect(commandCultureAt('sithEmpire', 'officer', 3658)?.id).toBe('sithEmpireOldRepublic');
    expect(commandCultureAt('sithEmpire', 'sithLord', 3658)?.id).toBe('sithEmpireOldRepublic');
    // The One Sith have their own row (m9-playtest5b item 7): the Old Republic rule no longer stands in for later Sith factions.
    expect(commandCultureAt('sith', 'sithLord', -130)?.id).toBe('oneSith');
    expect(commandCultureAt('sithEmpire', 'soldier', 0)).toBeNull();
    expect(commandCultureAt('republic', 'officer', 3658)).toBeNull();
    expect(commandCultureAt('jediOrder', 'jediMaster', 0)).toBeNull();
  });
  it('a woman in Imperial command and an alien in Sith command are generated above the rank\'s usual skill', () => {
    const imp = COMMAND_CULTURES.find((x) => x.id === 'galacticEmpire')!;
    const sith = COMMAND_CULTURES.find((x) => x.id === 'sithEmpireOldRepublic')!;
    expect(rareInCommand(imp, 'female', 'human')).toBe(true);
    expect(rareInCommand(imp, 'male', 'chiss')).toBe(true);
    expect(rareInCommand(imp, 'male', 'human')).toBe(false);
    expect(rareInCommand(sith, 'female', 'sithPureblood')).toBe(false);
    expect(rareInCommand(sith, 'male', 'rattataki')).toBe(true);
    const rank = (standout: boolean) => rollNpcInputs({ campaignSeed: 'c', npcId: 'npc:x', role: 'officer', faction: 'sithEmpire', age: 40, year: 0, species: 'human', standout });
    const sum = (t: ReturnType<typeof rank>['talents']) => Object.values(t).reduce((a, x) => a + TALENT_LEVELS.indexOf(x!), 0);
    expect(sum(rank(true).talents)).toBeGreaterThan(sum(rank(false).talents));
  });
  it('introduced by the narrator: the culture fills what it left open, and a rare commander is flagged', async () => {
    const s = await devCharacter('knight', 30, { year: 0, month: 6, day: 15 });
    const intro = (name: string, extra: object = {}) => {
      const r = ai(s, [{ type: 'npcIntroduced', name, faction: 'Galactic Empire', role: 'officer', description: 'an officer of the fleet', ...extra }]);
      return Object.values(r.state.npcs.byId).find((n) => n.name === name)!;
    };
    let women = 0;
    let rare = 0;
    for (let k = 0; k < 300; k++) {
      const n = intro(`Commander Varn${k}`);
      if (n.factionId !== 'sithEmpire') continue;
      if (n.sex === 'female') women++;
      if (n.standout) rare++;
      if (n.sex === 'female' || (n.speciesId !== 'human')) expect(n.standout, JSON.stringify({ name: n.name, sex: n.sex, sp: n.speciesId })).toBe(true);
    }
    expect(women).toBeGreaterThan(10);
    expect(women).toBeLessThan(55);
    expect(rare).toBeGreaterThanOrEqual(women);
    // The narrator's own words stand: a woman named as such is a woman, and flagged as rare.
    const said = intro('Captain Eryn Tal', { sex: 'female', species: 'human' });
    expect(said.sex).toBe('female');
    expect(said.standout).toBe(true);
  }, 120_000);
  it('a canon Imperial officer whose sex the lore does not state defaults to male', () => {
    // Wullf Yularen holds Imperial officer ranks from 18 BBY: the culture's default reads him male even without a table entry.
    expect(canonCultureSex('lore:wullf-yularen')).toBe('male');
    expect(canonCultureSex('lore:satele-shan')).toBeNull();
    expect(npcSexOf({ id: 'npc:y', name: 'Wullf Yularen', speciesId: 'human', canonId: 'lore:wullf-yularen' })).toBe('male');
  });
});
