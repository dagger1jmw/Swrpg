// m9-floors (Jared, 3 Dec 2026; D-712): the push hour, the Intelligence and Charisma floors, Charisma in skips, Sith familiarity
// with dark applications, and generated Inquisitors on the measured Willpower pace.
import { describe, expect, it } from 'vitest';
import { ARCHETYPE_BY_ID } from '../../src/data/archetypes';
import { FIRST_USE } from '../../src/data/forceTechniques';
import { BUDGET, NATURAL_CHARISMA, NATURAL_INTELLIGENCE } from '../../src/data/progression.config';
import { absDayFromDate } from '../../src/engine/calendar';
import { levelExact, xpForLevel } from '../../src/engine/curve';
import { interp } from '../../src/engine/interp';
import { naturalLevel } from '../../src/engine/species';
import { isFloorStat, liftOnCredit, liftOverLife, skillLevel } from '../../src/engine/statFloor';
import { computeCreation, type CreationInput } from '../../src/features/character/creation';
import { migrateProgressionV6 } from '../../src/features/progression/floorMigration';
import { emptyProgression } from '../../src/features/progression/progression';
import { selectLevelExact, selectSkillViews } from '../../src/features/progression/selectors';
import { npcLevelsFor } from '../../src/features/npcs/selectors';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { runDevCommand } from '../../src/turn/devCommands';
import { intentSchema } from '../../src/ai/schemas/intent';
import { socialDayXp, socialStage, tryMissionStage } from '../../src/turn/missionTurn';
import { MISSION_TYPES } from '../../src/data/missions.config';
import { base } from '../support/schemaSituations';

const at = (year: number) => absDayFromDate({ year, month: 1, day: 1 });
const make = (age: number, startingXp: Record<string, number> = {}, startingLift: Record<string, number> = {}): GameState =>
  createInitialState<GameState>(REGISTRY, {
    campaignId: 'c1',
    branchId: 'b1',
    seed: 'floors',
    start: { day: at(-3661), second: 8 * 3600 },
    character: { name: 'Kael', birthDay: at(-3661) - Math.round(age * 368), path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    startingXp,
    startingLift,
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
  it('push is 6 h to 10, rising to the 7 h at 15 and 8 h adult; easy and standard unchanged', () => {
    for (const age of [5, 8, 10]) expect(interp(BUDGET.push, age), `${age}`).toBe(6);
    expect(interp(BUDGET.push, 12.5)).toBeCloseTo(6.5, 9);
    expect(interp(BUDGET.push, 15)).toBe(7);
    expect(interp(BUDGET.push, 20)).toBe(8);
    expect(BUDGET.easy).toEqual([[10, 3], [15, 4], [20, 4]]);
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

describe('4. a floor, not added XP', () => {
  it('only Intelligence and Charisma are floors; Willpower and the body stay additive', () => {
    expect(['intelligence', 'charisma'].every(isFloorStat)).toBe(true);
    expect(['willpower', 'strength', 'tactics'].some(isFloorStat)).toBe(false);
    expect(skillLevel('willpower', xpForLevel(10), 0, 30)).toBeGreaterThan(30);
  });
  it('a character above the floor keeps its level: nothing passive', () => {
    const xp = xpForLevel(60);
    expect(skillLevel('charisma', xp, 0, 30)).toBeCloseTo(60, 9);
    expect(skillLevel('charisma', xp, 0, 15)).toBeCloseTo(60, 9);
    // Crediting above the floor lifts nothing.
    expect(liftOnCredit('charisma', xp, 0, 30)).toBe(0);
  });
  it('XP earned below the floor counts from the floor up, and is not wasted when the floor rises', () => {
    // At 10 (floor 15) a child earns 100 XP: it counts from 15.
    const lift = liftOnCredit('charisma', 0, 0, 15);
    expect(lift).toBeCloseTo(xpForLevel(15), 9);
    expect(skillLevel('charisma', 100, lift, 15)).toBeCloseTo(levelExact(xpForLevel(15) + 100), 9);
    // Under the floor without new XP, the floor holds; credited again, the XP counts from the new floor.
    expect(skillLevel('charisma', 100, lift, 25)).toBe(25);
    const lift2 = liftOnCredit('charisma', 100, lift, 25);
    expect(skillLevel('charisma', 150, lift2, 25)).toBeCloseTo(levelExact(xpForLevel(25) + 50), 9);
    // The closed form's lift over a life is the same as crediting a little at a time.
    expect(liftOverLife([{ xp: 0, natural: 15 }, { xp: 100, natural: 25 }])).toBeCloseTo(xpForLevel(25) - 100, 9);
  });
  it('in the game: an untrained adult reads 30; credited XP lands from the floor; the skill card shows it', () => {
    const s = make(30);
    expect(selectLevelExact(s, 'charisma')).toBe(30);
    expect(selectLevelExact(s, 'intelligence')).toBe(30);
    const r = ev(s, [{ type: 'playXpEarned', source: 'socialLine', stakes: 'major', why: 'test' }]);
    expect(r.rejected).toEqual([]);
    const after = r.state;
    const st = after.progression.skills['charisma']!;
    expect(st.lift).toBeCloseTo(xpForLevel(30), 6);
    expect(selectLevelExact(after, 'charisma')).toBeCloseTo(levelExact(xpForLevel(30) + st.xp), 9);
    expect(selectLevelExact(after, 'charisma')).toBeGreaterThan(30);
    const view = selectSkillViews(after).find((v) => v.id === 'charisma')!;
    expect(view.xpTotal).toBeCloseTo(xpForLevel(30) + st.xp, 6);
  });
  it('a starting lift from creation reaches the save (only where there is trained XP)', () => {
    const p = emptyProgression(0, { charisma: 500 }, {}, { charisma: 2000, intelligence: 900 });
    expect(p.skills['charisma']).toMatchObject({ xp: 500, lift: 2000 });
    expect(p.skills['intelligence']).toBeUndefined();
  });
  it('an old save keeps its level (v6 -> v7: the lift is the old additive natural level)', () => {
    const birthDay = at(-3661) - 30 * 368;
    const old = { ...emptyProgression(at(-3661), { charisma: xpForLevel(50) }) };
    const m = migrateProgressionV6(old, { character: { speciesId: 'human', birthDay }, clock: { now: { day: at(-3661) } } });
    // D-427's natural Charisma at 30 was 13: the old level was levelExact(X(13) + X(50)).
    expect(m.skills['charisma']!.lift).toBeCloseTo(xpForLevel(13), 1);
    expect(skillLevel('charisma', m.skills['charisma']!.xp, m.skills['charisma']!.lift!, 30)).toBeCloseTo(levelExact(xpForLevel(13) + xpForLevel(50)), 1);
  });
  it('generated NPCs read the floor; trained careers build on it, counted from it', () => {
    const lv = (id: string, age: number) => npcLevelsFor({ archetype: id, path: ARCHETYPE_BY_ID.get(id)!.path, talents: {}, startAge: ARCHETYPE_BY_ID.get(id)!.startAge, warYears: 0, rank: ARCHETYPE_BY_ID.get(id)!.path === 'career' ? 'career' : 'master', seed: `t:${id}`, minionGrade: 1 } as never, 'human', age, at(-3661));
    // An untrained stat stands on the floor.
    expect(lv('jediGuardian', 40)['charisma']).toBeCloseTo(30, 6);
    expect(lv('soldier', 40)['charisma']!).toBeGreaterThanOrEqual(30 - 1e-9);
    // A politician's Charisma is its trained XP counted from the floor it started its career on.
    const c = created(creation(50, { npc: true } as Partial<CreationInput>));
    const xp = c.startingXp['charisma']!;
    expect(c.startingLift['charisma']).toBeCloseTo(xpForLevel(30), 6);
    expect(c.levels['charisma']).toBeCloseTo(levelExact(xpForLevel(30) + xp), 1);
    // A child who trained early keeps the lift from the floor of the age it started at.
    const child = created(creation(30, { path: 'jedi', archetype: 'jediConsular', rank: 'knight', trainingStartAge: 4 }));
    for (const id of ['charisma', 'intelligence']) if ((child.startingXp[id] ?? 0) > 0) expect(child.levels[id]!, id).toBeGreaterThanOrEqual(30);
  });
});

describe('5. Charisma in skips', () => {
  it('a. the Consular\'s routine has a share of social practice (the other Jedi lines none)', () => {
    expect(ARCHETYPE_BY_ID.get('jediConsular')!.weights['charisma']).toBeGreaterThan(0);
    for (const id of ['jediGuardian', 'jediSentinel']) expect(ARCHETYPE_BY_ID.get(id)!.weights['charisma'] ?? 0, id).toBe(0);
    // The closed form carries it: a created Consular Knight has trained Charisma above the floor; a Guardian none.
    const knight = (archetype: string) => created(creation(35, { path: 'jedi', archetype, rank: 'knight', trainingStartAge: 4 }));
    expect(knight('jediConsular').levels['charisma']!).toBeGreaterThan(31);
    expect(knight('jediGuardian').levels['charisma']!).toBeLessThan(31);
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

describe('6. Sith start familiar with dark applications', () => {
  it('a created Sith Lord is past the penalty on its open dark uses on people; a Jedi Knight is not', () => {
    const sith = created(creation(40, { path: 'sith', archetype: 'sithInquisitor', rank: 'lord', trainingStartAge: 8 }));
    const jedi = created(creation(40, { path: 'jedi', archetype: 'jediGuardian', rank: 'master', trainingStartAge: 4 }));
    expect(sith.startingAppUses['forceChoke']).toBe(FIRST_USE.fadeUses);
    expect(jedi.startingAppUses['forceChoke']).toBeUndefined();
    // Rare, taught-only and tradition uses keep it for everyone.
    for (const c of [sith, jedi]) for (const id of ['consumeEssence', 'electricJudgment', 'saberBarrier']) expect(c.startingAppUses[id], id).toBeUndefined();
  });
});
