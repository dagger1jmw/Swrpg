// m9-padawan-tune2 (Jared, 30 Nov 2026; D-614 to D-616): the lightsaber build rolls Force Control only, Temple field basics, and Proud on
// the Hot-headed track.
import { describe, expect, it } from 'vitest';
import { INITIATE_TRIALS } from '../../src/data/rankMinimums';
import { TRIALS } from '../../src/data/ranks.config';
import { TEMPER_TRACK } from '../../src/data/padawanPath.config';
import { ageFromTraining, speciesDef } from '../../src/data/species';
import { TEMPLE_BASICS_SKILLS } from '../../src/data/templeBasics.config';
import { absDayFromDate } from '../../src/engine/calendar';
import { xpForLevel } from '../../src/engine/curve';
import { seedRng, type RngState } from '../../src/engine/rng';
import { templeBasicsFloor } from '../../src/engine/templeBasics';
import { profileFromRounds, roundStats } from '../../src/engine/tournamentStats';
import { selectTrainingAge } from '../../src/features/character/selectors';
import { selectNpcLevel, selectNpcLevels } from '../../src/features/npcs/selectors';
import type { Profile } from '../../src/features/padawanPath/padawanPath';
import { buildRoll, humilityRecord, temperEffect, temperTrack } from '../../src/features/padawanPath/rules';
import { selectLevelExact, selectPerformance, selectSkillViews, selectTempleBasics, selectUsableLevel } from '../../src/features/progression/selectors';
import { buildTrial, initiateFirstTest, rollTrial } from '../../src/features/ranks/rules';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { averageOn, engine, withPriorSelections, withTemperament } from '../support/padawan';

const at = (year: number, month = 1, day = 1) => absDayFromDate({ year, month, day });
const FORMS_OK = { makashi: 20, soresu: 20, ataru: 20, shien: 20, niman: 20 };

/** A Jedi Initiate built directly: species, the training start age (calendar years) and the age now (calendar years). */
function initiate(o: { species?: string; startAge?: number; age: number; xp?: Record<string, number>; path?: 'jedi' | 'sith' }): GameState {
  const day = at(-100, 3, 1);
  return createInitialState<GameState>(REGISTRY, {
    campaignId: `tb-${o.species ?? 'human'}-${o.age}`,
    branchId: 'b1',
    seed: 's',
    start: { day, second: 8 * 3600 },
    character: { name: 'Ila', birthDay: day - Math.round(o.age * 368), speciesId: o.species ?? 'human', path: o.path ?? 'jedi', archetype: o.path === 'sith' ? 'sithWarrior' : 'jediGuardian', mainFormId: 'shiiCho', trainingStartAge: o.startAge ?? 4 },
    startingXp: Object.fromEntries(Object.entries(o.xp ?? {}).map(([k, v]) => [k, xpForLevel(v)])),
    rank: o.path === 'sith' ? 'acolyte' : 'initiate',
  } as never);
}

/** The share of seeds that pass a whole Initiate Trials attempt at these levels: before the Reformation the first test then the build. */
function attemptRate(levels: Record<string, number>, pre: boolean, n = 6000): number {
  const levelOf = (k: string): number => levels[k] ?? 0;
  let pass = 0;
  for (let i = 0; i < n; i++) {
    let r: RngState = seedRng(`att-${i}`);
    const first = rollTrial(r, initiateFirstTest(TRIALS.initiate, pre), levelOf, 0);
    r = first.rng;
    if (!first.passed) continue;
    if (!pre || rollTrial(r, buildTrial(TRIALS.initiate), levelOf, 0).passed) pass++;
  }
  return pass / n;
}

describe('item 1: the build rolls Force Control only (D-614)', () => {
  it('the build is the Trials\' Force Control check alone; Repair never moves it, in either era', () => {
    expect(buildTrial(TRIALS.initiate).checks.map((c) => c.skill)).toEqual(['forceControl']);
    expect(initiateFirstTest(TRIALS.initiate, true).checks.map((c) => c.skill)).toEqual(['shiiCho']);
    expect(initiateFirstTest(TRIALS.initiate, false).checks.map((c) => c.skill)).toEqual(['shiiCho', 'forceControl']);
    for (const year of [-3661, -22]) {
      for (const fc of [15, 19, 25]) {
        const base = initiate({ age: 11, xp: { forceControl: fc, repair: 0 } });
        const moved = { ...base, clock: { ...base.clock, now: { ...base.clock.now, day: at(year, 3, 1) } } };
        const handy = initiate({ age: 11, xp: { forceControl: fc, repair: 60 } });
        const handyMoved = { ...handy, clock: { ...handy.clock, now: { ...handy.clock.now, day: at(year, 3, 1) } } };
        for (let i = 0; i < 40; i++) {
          const a = buildRoll(moved, seedRng(`b-${i}`));
          const b = buildRoll(handyMoved, seedRng(`b-${i}`));
          expect(b.ok).toBe(a.ok);
          expect(a.line).toMatch(/^Build the lightsaber: Force Control/);
          expect(a.line).not.toMatch(/Repair/);
        }
      }
    }
  });

  it('the build check has the Trials\' readiness shape: the needed roll at the minimum, the bonus to the full gain, a natural 1 fails', () => {
    const rate = (fc: number): number => {
      let ok = 0;
      for (let i = 0; i < 4000; i++) if (rollTrial(seedRng(`r-${i}`), buildTrial(TRIALS.initiate), () => fc, 0).passed) ok++;
      return ok / 4000;
    };
    const atMin = rate(INITIATE_TRIALS.minimums.forceControl);
    const atFull = rate(25);
    expect(atMin).toBeGreaterThan(0.77);
    expect(atMin).toBeLessThan(0.83);
    expect(atFull).toBeGreaterThan(0.93);
    expect(rate(90)).toBeLessThan(0.97);
    // Never falls as Force Control rises.
    let prev = 0;
    for (const fc of [12, 16, 19, 21, 23, 25, 30, 40]) {
      const r = rate(fc);
      expect(r).toBeGreaterThanOrEqual(prev - 0.01);
      prev = r;
    }
  });

  it('a whole pre-Ruusan Trials attempt passes as often as a post-Ruusan one (about 64% at the minimums, 80-90% well above)', () => {
    const MIN = { shiiCho: INITIATE_TRIALS.minimums.shiiCho, forceControl: INITIATE_TRIALS.minimums.forceControl, ...FORMS_OK };
    const rows: [string, Record<string, number>][] = [
      ['the minimums (24 / 19)', MIN],
      ['the Average at 11 (25.4 / 19.2)', { ...MIN, shiiCho: 25.4, forceControl: 19.2 }],
      ["Jared's levels (34 / 22)", { ...MIN, shiiCho: 34, forceControl: 22 }],
      ['well above (34 / 25)', { ...MIN, shiiCho: 34, forceControl: 25 }],
    ];
    const out: string[] = [];
    for (const [label, lv] of rows) {
      const pre = attemptRate(lv, true);
      const post = attemptRate(lv, false);
      out.push(`${label}: pre-Ruusan ${(pre * 100).toFixed(1)}%, post-Ruusan ${(post * 100).toFixed(1)}%`);
      expect(Math.abs(pre - post)).toBeLessThan(0.03);
    }
    console.log(`[D-614 attempt pass rates, 6,000 seeds]\n${out.join('\n')}`);
    expect(attemptRate(MIN, true)).toBeGreaterThan(0.6);
    expect(attemptRate(MIN, true)).toBeLessThan(0.68);
    const well = attemptRate({ ...MIN, shiiCho: 34, forceControl: 25 }, true);
    expect(well).toBeGreaterThan(0.8);
    expect(well).toBeLessThan(0.91);
  });
});

describe('item 2: Temple field basics (D-615)', () => {
  it('the floor rises with the training age: 0 at the start, about 15 at the Trials\' age, about 20 at 13, flat after', () => {
    expect(templeBasicsFloor(4, 4)).toBe(0);
    expect(templeBasicsFloor(7, 4)).toBeCloseTo(7.5, 5);
    expect(templeBasicsFloor(10, 4)).toBeCloseTo(15, 5);
    expect(templeBasicsFloor(11.5, 4)).toBeCloseTo(17.5, 5);
    expect(templeBasicsFloor(13, 4)).toBeCloseTo(20, 5);
    expect(templeBasicsFloor(40, 4)).toBe(20);
    // A late start rises straight to the selection level; no Initiate years, no floor.
    expect(templeBasicsFloor(13, 11)).toBeCloseTo(20, 5);
    expect(templeBasicsFloor(16, 13)).toBe(0);
  });

  it('the player: every listed skill has the floor; a skill above it unchanged; the trained level untouched; not Blaster, Gunnery, Profession or Tactics', () => {
    const s = initiate({ age: 10, xp: { repair: 3, stealth: 30 } });
    expect(selectTrainingAge(s)).toBeCloseTo(10, 1);
    for (const id of TEMPLE_BASICS_SKILLS) expect(selectTempleBasics(s, id)).toBeCloseTo(15, 0);
    for (const id of ['blaster', 'gunnery', 'tactics', 'forceControl', 'shiiCho', 'agility']) expect(selectTempleBasics(s, id)).toBe(0);
    // Repair trained 3: used at the floor; the trained level (XP, rust, pace, calibration) stays 3.
    expect(selectLevelExact(s, 'repair')).toBeCloseTo(3, 1);
    expect(selectPerformance(s, 'repair')).toBeCloseTo(15, 0);
    expect(selectUsableLevel(s, 'repair')).toBeCloseTo(15, 0);
    // Stealth trained 30 is above it: unchanged.
    expect(selectPerformance(s, 'stealth')).toBeCloseTo(selectLevelExact(s, 'stealth'), 6);
    // The sheet shows it plainly.
    const v = selectSkillViews(s).find((x) => x.id === 'piloting')!;
    expect(v.level).toBe(0);
    expect(Math.floor(v.basics)).toBe(15);
    expect(selectSkillViews(s).find((x) => x.id === 'stealth')!.basics).toBeLessThan(selectLevelExact(s, 'stealth'));
    // A Sith acolyte gets no floor (other paths: backlog).
    expect(selectTempleBasics(initiate({ age: 12, startAge: 9, path: 'sith' }), 'repair')).toBe(0);
  });

  it('a Hutt Initiate has the floor of the matching stage (the training age, D-603)', () => {
    const hutt = speciesDef('hutt');
    const s = initiate({ species: 'hutt', startAge: ageFromTraining(hutt, 4), age: ageFromTraining(hutt, 11.5) });
    expect(selectTrainingAge(s)).toBeCloseTo(11.5, 1);
    expect(selectTempleBasics(s, 'medicine')).toBeCloseTo(17.5, 0);
    expect(selectTempleBasics(initiate({ species: 'hutt', startAge: ageFromTraining(hutt, 4), age: ageFromTraining(hutt, 13) }), 'tracking')).toBeCloseTo(20, 0);
  });

  it('generated Jedi NPCs have the floor; canon sheets are untouched', () => {
    const fresh = createInitialState<GameState>(REGISTRY, {
      campaignId: 'tb-npc', branchId: 'b1', seed: 's', start: { day: at(-3643), second: 8 * 3600 },
      character: { name: 'Kael', birthDay: at(-3643) - 16 * 368, path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
      startingXp: {}, rank: 'padawan',
    } as never);
    const introduce = (s: GameState, name: string, role: string, age: number) => applyEvents(REGISTRY, s, [{ type: 'npcIntroduced', name, species: 'human', faction: 'jediOrder', role, ageApprox: age, description: '' }], { source: 'ai' }).state;
    const idOf = (s: GameState, name: string) => Object.values(s.npcs.byId).find((n) => n.name === name)!.id;
    let s = introduce(fresh, 'Tavo Ren', 'jediKnight', 30);
    const gen = idOf(s, 'Tavo Ren');
    for (const id of TEMPLE_BASICS_SKILLS) expect(selectNpcLevel(s, gen, id)).toBeGreaterThanOrEqual(20 - 1e-9);
    s = introduce(s, 'Satele Shan', 'jediMaster', 56);
    const pid = idOf(s, 'Satele Shan');
    s = applyEvents(REGISTRY, s, [{ type: 'npcCanonLinked', npcRef: pid, canonId: 'lore:satele-shan' }], { source: 'engine' }).state;
    // Her sheet's Ataru 88, as written; her field skills are the sheet's, not raised to a floor.
    expect(selectNpcLevel(s, pid, 'ataru')).toBeCloseTo(88, 0);
    const lv = selectNpcLevels(s, pid);
    expect(TEMPLE_BASICS_SKILLS.some((id) => (lv[id] ?? 0) < 20)).toBe(true);
  });
});

describe('item 3: Proud on the Hot-headed track, its recovery read from humility (D-616)', () => {
  const PROFILE: Profile = { bouts: 6, won: 3, margin: 0.1, forceUses: 2, restraint: 0.9, composure: 0.65, ffaWon: 1, ffaStood: true, pushes: 0, taunts: 0, graceful: 0 };

  it('Proud joins the fire track; Stubborn stays out', async () => {
    expect(TEMPER_TRACK['proud']).toBe('fire');
    expect(TEMPER_TRACK['stubborn']).toBeUndefined();
    const a = withTemperament(await averageOn(11, -100), 'proud');
    expect(temperTrack(a)).toEqual({ trait: 'proud', track: 'fire' });
    // Talent doesn't back it: x0.85 at the first selection, as Hot-headed.
    const te = temperEffect(a, PROFILE, 1, -Infinity);
    expect(te.talented).toBe(false);
    expect(te.mult).toBeCloseTo(0.85, 6);
    expect(te.note).toMatch(/pride/);
  }, 120_000);

  it('humility: graceful losses and accepting correction raise it; gloats and taunts in the bouts lower it and are a flaw', async () => {
    const a2 = withTemperament(withPriorSelections(await averageOn(12, -99), 1), 'proud');
    const day = a2.clock.now.day;
    const humble = { ...a2, padawanPath: { ...a2.padawanPath, temper: [{ day: day - 90, kind: 'humble' as const, why: 'accepted a master\'s correction' }, { day: day - 20, kind: 'humble' as const, why: 'bowed to the clanmate who beat them' }] } };
    const gloat = { ...a2, padawanPath: { ...a2.padawanPath, temper: [{ day: day - 40, kind: 'gloat' as const, why: 'crowed over a beaten clanmate' }] } };
    const neutral = temperEffect(a2, PROFILE, 2, -Infinity).mult;
    expect(temperEffect(humble, PROFILE, 2, -Infinity).mult).toBeGreaterThan(1);
    expect(temperEffect(humble, PROFILE, 2, -Infinity).note).toBe('your humility since last year was noticed');
    expect(temperEffect(gloat, PROFILE, 2, -Infinity).mult).toBeLessThan(neutral);
    expect(humilityRecord(gloat, PROFILE, -Infinity).flaw).toBe(true);
    // The tournament: bouts lost gracefully count for it; taunts count against it.
    expect(humilityRecord(a2, { ...PROFILE, graceful: 2 }, -Infinity).L).toBeCloseTo(0.3, 6);
    const taunting = humilityRecord(a2, { ...PROFILE, taunts: 2 }, -Infinity);
    expect(taunting.L).toBeLessThan(0);
    expect(taunting.flaw).toBe(true);
    expect(taunting.noticed).toBe('the masters noted your taunts in the bouts');
    // Composure is the temper's record, not pride's: a poorly composed Proud Initiate with no taunts carries no flaw.
    expect(humilityRecord(a2, { ...PROFILE, composure: 0.2, pushes: 20 }, -Infinity).flaw).toBe(false);
    // Never denial.
    expect(temperEffect(gloat, { ...PROFILE, taunts: 10 }, 2, -Infinity).mult).toBeGreaterThanOrEqual(0.6);
  }, 120_000);

  it('a taunt in a played bout is counted by the round stats, and a lost bout in a round with a taunt is not graceful', async () => {
    const a = await averageOn(11, -100);
    let s = applyEvents(REGISTRY, a, [{ type: 'tournamentFought' }] as never, { source: 'player' }).state;
    s = applyEvents(REGISTRY, s, [{ type: 'combatAction', action: 'tactic', tactic: 'taunt' }] as never, { source: 'player' }).state;
    const duel = s.combat.active!.duel as { tauntsA?: number };
    expect(duel.tauntsA).toBe(1);
    s = applyEvents(REGISTRY, s, [{ type: 'combatAction', action: 'resolve' }] as never, { source: 'player' }).state;
    const last = s.combat.last!;
    const st = roundStats(last.duel, last.session!, false);
    expect(st.taunts).toBe(1);
    expect(st.graceful).toBe(0);
    expect(profileFromRounds([st]).taunts).toBe(1);
  }, 120_000);

  it('the narrator logs humble or gloat for a Proud Initiate, calm or outburst for the others', async () => {
    const a = await averageOn(11, -100);
    const proud = withTemperament(a, 'proud');
    expect(engine(proud, [{ type: 'temperShown', kind: 'humble', why: 'accepted correction' }]).rejected).toEqual([]);
    expect(engine(proud, [{ type: 'temperShown', kind: 'calm', why: 'held their tongue' }]).rejected).toHaveLength(1);
    expect(engine(withTemperament(a, 'hotHeaded'), [{ type: 'temperShown', kind: 'gloat', why: 'crowed' }]).rejected).toHaveLength(1);
  }, 120_000);
});
