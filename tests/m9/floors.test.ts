// m9-floors (Jared, 3 Dec 2026; D-712) and m9-floors2 (D-713): the push hour, the Intelligence and Charisma floors (a minimum only
// since D-713), Charisma in skips, Sith familiarity with dark applications, and generated Inquisitors on the measured Willpower pace.
import { describe, expect, it } from 'vitest';
import { ARCHETYPE_BY_ID, CRIME_LORD_PACE } from '../../src/data/archetypes';
import { CANON_BY_ID } from '../../src/data/canonNpcs';
import { dailyLifeBlocks } from '../../src/features/routines/scheduler';
import { resolveTraining } from '../../src/features/progression/training';
import { FIRST_USE } from '../../src/data/forceTechniques';
import { BUDGET, DAILY_LIFE, NATURAL_CHARISMA, NATURAL_INTELLIGENCE } from '../../src/data/progression.config';
import { absDayFromDate } from '../../src/engine/calendar';
import { levelExact, xpForLevel } from '../../src/engine/curve';
import { interp } from '../../src/engine/interp';
import { naturalLevel } from '../../src/engine/species';
import { isFloorStat, skillLevel } from '../../src/engine/statFloor';
import { computeCreation, type CreationInput } from '../../src/features/character/creation';
import { migrateProgressionV6, migrateProgressionV7 } from '../../src/features/progression/floorMigration';
import { emptyProgression } from '../../src/features/progression/progression';
import { selectCapacities, selectLevelExact, selectSkillViews } from '../../src/features/progression/selectors';
import { canonFigureLevelsAt, npcLevelsFor } from '../../src/features/npcs/selectors';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { runDevCommand } from '../../src/turn/devCommands';
import { intentSchema } from '../../src/ai/schemas/intent';
import { socialDayXp, socialStage, tryMissionStage } from '../../src/turn/missionTurn';
import { MISSION_TYPES } from '../../src/data/missions.config';
import { base } from '../support/schemaSituations';
import { runLifetime } from '../support/lifetime';
import { ANAKIN, OBIWAN } from '../lifetime/profiles';

const at = (year: number) => absDayFromDate({ year, month: 1, day: 1 });
const make = (age: number, startingXp: Record<string, number> = {}): GameState =>
  createInitialState<GameState>(REGISTRY, {
    campaignId: 'c1',
    branchId: 'b1',
    seed: 'floors',
    start: { day: at(-3661), second: 8 * 3600 },
    character: { name: 'Kael', birthDay: at(-3661) - Math.round(age * 368), path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    startingXp,
    rank: age < 12 ? 'initiate' : age < 20 ? 'padawan' : 'knight',
  });
const ev = (s: GameState, events: object[], source: 'ai' | 'engine' | 'dev' = 'engine') => applyEvents(REGISTRY, s, events, { source });
const creation = (age: number, over: Partial<CreationInput> = {}): CreationInput => ({ name: 'x', birthDay: 0, startDay: Math.round(age * 368), speciesId: 'human', path: 'career', archetype: 'politician', rank: 'career', trainingStartAge: 18, talents: {}, dominantHand: 'right', storyException: true, ...over }) as CreationInput;
/** computeCreation, refusing to test an empty (refused) result. */
const created = (input: CreationInput) => {
  const c = computeCreation(input);
  expect(c.ok, c.errors.join('; ')).toBe(true);
  return c;
};

describe('1. the Initiate push hour', () => {
  it("the canon childhoods (Obi-Wan, Anakin) keep the 5 h push day they were calibrated on; the game's is restored after the run (D-713)", () => {
    for (const p of [OBIWAN, ANAKIN]) expect(p.pushBudget).toEqual([[10, 5], [15, 7], [20, 8]]);
    runLifetime({ ...ANAKIN, seed: 'push-restore' }, 0.02);
    expect(BUDGET.push[0]).toEqual([10, 6]);
  });
  it('push is 6 h to 10, rising to the 7 h at 15 and 8 h adult; easy and standard unchanged', () => {
    for (const age of [5, 8, 10]) expect(interp(BUDGET.push, age), `${age}`).toBe(6);
    expect(interp(BUDGET.push, 12.5)).toBeCloseTo(6.5, 9);
    expect(interp(BUDGET.push, 15)).toBe(7);
    expect(interp(BUDGET.push, 20)).toBe(8);
    // m9-overnight-followup 2a: easy is the Temple's 4 h class day through childhood (was 3 h to 10).
    expect(BUDGET.easy).toEqual([[10, 4], [15, 4], [20, 4]]);
    expect(BUDGET.standard).toEqual([[10, 4], [15, 6], [20, 6]]);
  });
});

describe('2-3. the Charisma and Intelligence floors by age', () => {
  it('0 at 3, 15 at 10, 25 at 15, 30 at adulthood; flat after it (no passive gain above)', () => {
    for (const id of ['charisma', 'intelligence']) {
      expect([3, 10, 15, 18, 30, 60, 90].map((a) => naturalLevel(id, 'human', a)), id).toEqual([0, 15, 25, 30, 30, 30, 30]);
    }
    expect(NATURAL_CHARISMA).toEqual(NATURAL_INTELLIGENCE);
    // By the species' training age (D-474): adulthood reads 18 whatever the species' own years.
    expect(naturalLevel('charisma', 'wookiee', 200)).toBe(30);
    expect(naturalLevel('tactics', 'human', 30)).toBe(0);
  });
});

describe('4. the floor is only a minimum (D-713)', () => {
  it('only Intelligence and Charisma are floors; Willpower and the body stay additive', () => {
    expect(['intelligence', 'charisma'].every(isFloorStat)).toBe(true);
    expect(['willpower', 'strength', 'tactics'].some(isFloorStat)).toBe(false);
    expect(skillLevel('willpower', xpForLevel(10), 30)).toBeGreaterThan(30);
  });
  it('the level is max(floor, the level of all the XP from 0): training does not stack on the floor', () => {
    // Above the floor: the XP's own level, whatever the floor.
    expect(skillLevel('charisma', xpForLevel(60), 30)).toBeCloseTo(60, 9);
    expect(skillLevel('charisma', xpForLevel(60), 15)).toBeCloseTo(60, 9);
    // Under it: the floor. XP that has not yet reached the floor's level adds nothing until it does.
    expect(skillLevel('charisma', xpForLevel(20), 30)).toBe(30);
    expect(skillLevel('charisma', xpForLevel(35), 30)).toBeCloseTo(35, 9);
  });
  it('in the game: an untrained adult reads 30; XP counts from 0; the skill card shows it', () => {
    const s = make(30);
    expect(selectLevelExact(s, 'charisma')).toBe(30);
    expect(selectLevelExact(s, 'intelligence')).toBe(30);
    const r = ev(s, [{ type: 'playXpEarned', source: 'socialLine', stakes: 'major', why: 'test' }]);
    expect(r.rejected).toEqual([]);
    expect(selectLevelExact(r.state, 'charisma')).toBe(30);
    const trained = make(30, { charisma: xpForLevel(45) });
    expect(selectLevelExact(trained, 'charisma')).toBeCloseTo(45, 9);
    const view = selectSkillViews(trained).find((v) => v.id === 'charisma')!;
    expect(view.xpTotal).toBeCloseTo(xpForLevel(45), 6);
  });
  it('an old save keeps its level: v6 -> v7 folds the old additive natural level into the XP; v7 -> v8 folds a lift', () => {
    const birthDay = at(-3661) - 30 * 368;
    const old = { ...emptyProgression(at(-3661), { charisma: xpForLevel(50) }) };
    const m = migrateProgressionV6(old, { character: { speciesId: 'human', birthDay }, clock: { now: { day: at(-3661) } } });
    // D-427's natural Charisma at 30 was 13: the old level was levelExact(X(13) + X(50)).
    const oldLevel = levelExact(xpForLevel(13) + xpForLevel(50));
    expect(skillLevel('charisma', m.skills['charisma']!.xp, 30)).toBeCloseTo(oldLevel, 1);
    // A save made under m9-floors' lift: the lift joins the XP, the field goes.
    const v7 = { ...old, skills: { charisma: { xp: 500, rust: 0, lastPracticedDay: 0, lift: 2000 } } };
    const v8 = migrateProgressionV7(v7);
    expect(v8.skills['charisma']).toEqual({ xp: 2500, rust: 0, lastPracticedDay: 0 });
  });
  it('generated NPCs read the floor; a trained career gets the level its XP gives', () => {
    const lv = (id: string, age: number) => npcLevelsFor({ archetype: id, path: ARCHETYPE_BY_ID.get(id)!.path, talents: {}, startAge: ARCHETYPE_BY_ID.get(id)!.startAge, warYears: 0, rank: ARCHETYPE_BY_ID.get(id)!.path === 'career' ? 'career' : 'master', seed: `t:${id}`, minionGrade: 1 } as never, 'human', age, at(-3661));
    expect(lv('jediGuardian', 40)['charisma']).toBeCloseTo(30, 6);
    expect(lv('soldier', 40)['charisma']!).toBeGreaterThanOrEqual(30 - 1e-9);
    const c = created(creation(50, { npc: true } as Partial<CreationInput>));
    expect(c.levels['charisma']).toBeCloseTo(Math.max(30, levelExact(c.startingXp['charisma']!)), 1);
  });
});

describe('5. Charisma in skips', () => {
  it('a. the Consular\'s routine has a share of social practice, the Sentinel\'s a smaller one (D-713), the Guardian\'s none', () => {
    expect(ARCHETYPE_BY_ID.get('jediConsular')!.weights['charisma']).toBe(1.0);
    expect(ARCHETYPE_BY_ID.get('jediSentinel')!.weights['charisma']).toBe(0.5);
    expect(ARCHETYPE_BY_ID.get('jediGuardian')!.weights['charisma'] ?? 0).toBe(0);
    // The closed form carries it: a created Consular Knight has more trained Charisma than a Sentinel, a Guardian none.
    const knight = (archetype: string) => created(creation(50, { path: 'jedi', archetype, rank: 'master', trainingStartAge: 4 }));
    const xp = (archetype: string) => knight(archetype).startingXp['charisma'] ?? 0;
    expect(xp('jediConsular')).toBeGreaterThan(xp('jediSentinel'));
    expect(xp('jediSentinel')).toBeGreaterThan(0);
    expect(xp('jediGuardian')).toBe(0);
  });
  it('b. the social stages are the checks where talking fits', () => {
    expect(socialStage(MISSION_TYPES['diplomacy']!.stages.find((x) => x.id === 'talks')!)).toBe(true);
    expect(socialStage(MISSION_TYPES['escort']!.stages.find((x) => x.id === 'deliver')!)).toBe(true);
    expect(socialStage(MISSION_TYPES['infiltration']!.stages.find((x) => x.id === 'cover')!)).toBe(true);
    expect(socialStage(MISSION_TYPES['strike']!.stages.find((x) => x.id === 'in')!)).toBe(false);
    expect(socialStage(MISSION_TYPES['strike']!.stages.find((x) => x.id === 'reach')!)).toBe(false);
    expect(socialDayXp({ difficulty: 'hard' } as never)).toEqual([{ type: 'playXpEarned', source: 'socialLine', stakes: 'major', why: "a day of a mission's talks" }]);
  });
  it('b. the days a social stage runs past the first each give a social line, whatever the approach', { timeout: 60_000 }, () => {
    const r = runDevCommand(REGISTRY, { ...base({ rank: 'knight' }), character: { ...base({ rank: 'knight' }).character, testCharacter: true } }, '/mission start infiltration Alderaan');
    expect(r.ok, r.line).toBe(true);
    let s = ev(r.state, [{ type: 'locationIntroduced', name: 'Alderaan', kind: 'planet', region: 'Core Worlds', description: '', moveHere: true }, { type: 'missionArrived', where: 'target' }]).state;
    s = ev(s, [{ type: 'missionStageResolved', success: true, why: 'test' }]).state;
    expect(s.duty.mission!.stages[s.duty.mission!.current]!.id).toBe('cover');
    const intent = intentSchema.parse({ actionType: 'other', targets: [], references: [], unknownNames: [] });
    // Thinking it through (Intelligence) keeps the cover for 20-48 h: one or two further days, each a social line.
    const step = tryMissionStage(REGISTRY, s, intent, 'reason')!;
    const days = step.applied.filter((a) => a.event.type === 'playXpEarned' && (a.event as { why?: string }).why === "a day of a mission's talks");
    expect(days.length).toBeGreaterThanOrEqual(1);
    expect(days.length).toBeLessThanOrEqual(3);
  });
});

describe('m9-floors3 (D-714)', () => {
  it("a Consular's and a Sentinel's Padawan days carry diplomacy (1.5 h, 0.75 h); a Guardian's none, and nobody else's rows", () => {
    expect(DAILY_LIFE.diplomacy.hours).toEqual({ jediConsular: 1.5, jediSentinel: 0.75 });
    const pad = (archetype: string, rank = 'padawan') => {
      const s = make(15);
      const x = { ...s, character: { ...s.character, archetype } } as GameState;
      return dailyLifeBlocks(x, rank as 'padawan', at(-3661), false).filter((b) => b.activityId === 'negotiation').reduce((a, b) => a + b.hours, 0);
    };
    expect(pad('jediConsular')).toBe(1.5);
    expect(pad('jediSentinel')).toBe(0.75);
    expect(pad('jediGuardian')).toBe(0);
    expect(pad('jediConsular', 'knight')).toBe(0);
  });
  it('the diplomacy block pays no fatigue Willpower (D-715), at its standard intensity; other blocks still do', () => {
    const s = make(15);
    const x = { ...s, character: { ...s.character, archetype: 'jediConsular' } } as GameState;
    const b = dailyLifeBlocks(x, 'padawan', at(-3661), false).find((y) => y.activityId === 'negotiation')!;
    expect(b.noFatigueWillpower).toBe(true);
    expect(b.intensity).toBe('standard');
    expect(dailyLifeBlocks(x, 'padawan', at(-3661), false).find((y) => y.activityId === 'basicCentering')!.noFatigueWillpower).toBeUndefined();
    // A tired Padawan: the same session with and without the exemption differs only by its fatigue Willpower.
    const tired = { ...x, health: { ...x.health, meters: { ...x.health.meters, m: 0.9 * selectCapacities(x).m } } } as GameState;
    const wp = (no: boolean) => {
      const r = resolveTraining(tired, { activityId: 'negotiation', hours: 1.5, ...(no ? { noFatigueWillpower: true } : {}) });
      expect(r.ok).toBe(true);
      return r.ok ? ((r.events[0] as unknown as { credited: Record<string, number> }).credited['willpower'] ?? 0) : 0;
    };
    expect(wp(true)).toBe(0);
    expect(wp(false)).toBeGreaterThan(0);
  });
  it('the generated lines: a Consular above the floor at 50, the politician still above the Consular; a Guardian on the floor', () => {
    const lv = (id: string, age: number, rank: string) => npcLevelsFor({ archetype: id, path: ARCHETYPE_BY_ID.get(id)!.path, talents: {}, startAge: ARCHETYPE_BY_ID.get(id)!.startAge, warYears: 0, rank, seed: `t:${id}`, minionGrade: 1 } as never, 'human', age, at(-3661))['charisma']!;
    expect(lv('jediConsular', 50, 'master')).toBeGreaterThan(32);
    expect(lv('politician', 50, 'career')).toBeGreaterThan(lv('jediConsular', 50, 'master'));
    expect(lv('jediGuardian', 50, 'master')).toBeCloseTo(30, 6);
  });
  it("the crime lords' Intelligence pace 1.2 puts Tassaa Bareesh back in the window with a margin (about 63+)", () => {
    expect(CRIME_LORD_PACE.intelligence).toBe(1.2);
    const l = canonFigureLevelsAt(CANON_BY_ID.get('lore:tassaa-bareesh')!, 3661, at(-3661));
    expect(l['intelligence']!).toBeGreaterThanOrEqual(63);
  });
});

describe('6. Sith start familiar with dark applications', () => {
  it('a created Sith Lord is past the penalty on its open dark uses on people; a Jedi Knight is not', () => {
    const sith = created(creation(40, { path: 'sith', archetype: 'sithInquisitor', rank: 'lord', trainingStartAge: 8 }));
    const jedi = created(creation(40, { path: 'jedi', archetype: 'jediGuardian', rank: 'master', trainingStartAge: 4 }));
    expect(sith.startingAppUses['forceChoke']).toBe(FIRST_USE.fadeUses);
    expect(jedi.startingAppUses['forceChoke']).toBeUndefined();
    // Rare, taught-only and tradition uses keep it for everyone; Consume Essence is a dark use on people (D-713): a Jedi keeps it.
    for (const c of [sith, jedi]) for (const id of ['electricJudgment', 'saberBarrier']) expect(c.startingAppUses[id], id).toBeUndefined();
    expect(jedi.startingAppUses['consumeEssence']).toBeUndefined();
  });
});
