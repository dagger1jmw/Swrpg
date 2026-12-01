// m9-playtest5b (Jared, 1 Dec 2026): the low items of m9-playtest5 (1-6), the One Sith and the Fel Empire (7, backlogged as
// m9-playtest4c), and the rulings on m9-playtest5 (8a-f; 8a's widened gate is in tests/lifetime/obiwan.test.ts). D-684 to D-697.
import { describe, expect, it } from 'vitest';
import { COMMAND_CULTURES } from '../../src/data/factionCulture';
import { intentSchema } from '../../src/ai/schemas/intent';
import { absDayFromDate, lightAt } from '../../src/engine/calendar';
import { shipClass, shipInService } from '../../src/engine/ships';
import { addLogLines } from '../../src/features/battles/command';
import { mapNote } from '../../src/features/battles/ground';
import { selectYoungPadawan } from '../../src/features/battles/selectors';
import { groupAsMinions, groupCount, isGroupNpc } from '../../src/features/combat/groups';
import { battleWorldAllowed, narratorBattleRefusal } from '../../src/features/duty/fronts';
import { selectMasterTeacherHere } from '../../src/features/duty/home';
import { allyBonus, masterSceneHelp, missionWhen } from '../../src/features/duty/selectors';
import { commandCultureAt, commandDraw } from '../../src/features/npcs/culture';
import { meetsShown } from '../../src/features/ranks/rules';
import { planDay, selectPlanToday } from '../../src/features/routines/scheduler';
import { significantContent } from '../../src/features/world/eventContent';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { previewRoutine } from '../../src/state/routinePreview';
import { trialsProjectionApplies } from '../../src/state/trialsProjection';
import { toldExchanges } from '../../src/turn/combatFacts';
import { lostBlows, repeatLogLines, repeatedIssues } from '../../src/turn/narrationCheck';
import { REST_WORDS, forceUseSkill, resolveTurn } from '../../src/turn/resolve';
import type { ExchangeRecord } from '../../src/engine/duel';
import type { CombatDraft, CombatFighterView } from '../../src/turn/combatTurn';
import { runDevCommand } from '../../src/turn/devCommands';
import { base, masterHere } from '../support/schemaSituations';

const ev = (s: GameState, events: object[], source: 'ai' | 'engine' | 'dev' | 'player' = 'engine') => applyEvents(REGISTRY, s, events, { source });
const intent = (o: object) => intentSchema.parse({ actionType: 'other', targets: [], references: [], unknownNames: [], ...o });
/** A Jedi of a rank at a date, with a training age (Human). */
function jediAt(year: number, rank: string, age: number, world = 'Coruscant'): GameState {
  const day = absDayFromDate({ year, month: 3, day: 1 });
  const s = createInitialState<GameState>(REGISTRY, {
    campaignId: 'c',
    branchId: 'b',
    seed: 'p5b',
    start: { day, second: 9 * 3600 },
    character: { name: 'Kael', birthDay: day - Math.round(age * 368), path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', secondFormId: 'ataru', trainingStartAge: 4 },
    rank,
  });
  return ev(s, [{ type: 'locationIntroduced', name: world, kind: 'planet', region: 'Core Worlds', description: '', moveHere: true }]).state;
}

describe('item 1: the Trials', () => {
  it('a roll equal to the target as the card shows it passes (7.4 against 7.4)', () => {
    expect(meetsShown(7.36, 7.4)).toBe(true);
    expect(meetsShown(7.4, 7.4)).toBe(true);
    expect(meetsShown(7.34, 7.4)).toBe(false);
  });
  it('no "Working out when the Trials open" after a failed attempt or between the tests', () => {
    const s = base({ rank: 'initiate' });
    expect(trialsProjectionApplies(s)).toBe(true);
    expect(trialsProjectionApplies({ ...s, ranks: { ...s.ranks, trials: { initiate: { passed: false, fails: 1, lastDay: 0 } } } })).toBe(false);
    expect(trialsProjectionApplies({ ...s, padawanPath: { ...s.padawanPath, gathering: { ...s.padawanPath.gathering, status: 'trialBuild' } } } as GameState)).toBe(false);
  });
});

describe('item 2: training', () => {
  it('with the master present, a scene session and a locked block train with the master, never the solo rate', () => {
    const s = masterHere(base({ rank: 'padawan' }));
    expect(selectMasterTeacherHere(s)?.id).toBe(s.ranks.masterId);
    const r = resolveTurn(REGISTRY, s, intent({ actionType: 'train', activity: { activityId: 'soresuBasics' } }), { text: 'I drill Soresu' });
    const t = r.draft.training;
    expect(t?.ok).toBe(true);
    if (t?.ok) expect(t.card.instruction.mode).not.toBe('solo');
    const routine = { ...s.routines.active, daysPerWeek: 7, lockedBlocks: [{ activityId: 'soresuBasics', hours: 1, startSecond: 15 * 3600 }] };
    const plan = planDay(s, routine, {});
    const locked = plan.items.find((i) => i.kind === 'train' && i.locked);
    expect(locked && locked.kind === 'train' ? locked.source.kind : null).not.toBe('solo');
  });
  it('the form plan shows what the day trains at this age (the solo hour is 0.5 h to 17)', () => {
    const s = jediAt(-3661, 'padawan', 15);
    const today = selectPlanToday(s);
    expect(today.filter((x) => x.with === 'master').reduce((a, x) => a + x.hours, 0)).toBe(2);
    expect(today.filter((x) => x.with === 'solo').reduce((a, x) => a + x.hours, 0)).toBe(0.5);
  });
  it('the budget shown is the hours the day schedules inside it', { timeout: 60_000 }, () => {
    const s = jediAt(-3661, 'padawan', 12.4);
    const pv = previewRoutine(REGISTRY, s, s.routines.active);
    const inBudget = pv.typicalDay.filter((x) => x.kind === 'train' && x.label !== 'Basic centering').reduce((a, x) => a + x.hours, 0);
    expect(pv.budget).toBeCloseTo(inBudget, 5);
  });
  it('days the player asks to rest log no training hours, wounded or not', () => {
    expect(REST_WORDS.test('I rest for two days')).toBe(true);
    expect(REST_WORDS.test('Skip ahead two weeks')).toBe(false);
    const s = base({ rank: 'knight' });
    const r = resolveTurn(REGISTRY, s, intent({ actionType: 'rest', requestedPacing: 'montage', requestedSpan: { amount: 2, unit: 'days' } }), { text: 'I rest for two days' });
    expect(r.draft.jump?.report.hoursTrained).toBe(0);
    expect(r.draft.jump?.report.trainingDays).toBe(0);
  });
});

describe('item 3: combat', () => {
  it('a group entry is several bodies: fought as a minion group', () => {
    expect(isGroupNpc({ name: 'the guards', sex: 'male', canonId: null })).toBe(true);
    expect(isGroupNpc({ name: 'Hunter', sex: 'male', canonId: null })).toBe(false);
    expect(isGroupNpc({ name: 'Sith patrol', sex: 'plural', canonId: null })).toBe(true);
    expect(groupCount('two guards at the door')).toBe(2);
    expect(groupAsMinions({ name: 'the guards', description: '', role: 'soldier' })).toEqual({ kind: 'trooper', count: 3 });
    let s = base({ rank: 'knight' });
    s = ev(s, [{ type: 'npcIntroduced', name: 'the guards', description: 'the warehouse guards', sex: 'they', role: 'soldier', faction: 'underworld' }], 'ai').state;
    const id = Object.values(s.npcs.byId).find((n) => n.name === 'the guards')!.id;
    s = ev(s, [{ type: 'combatStarted', opponentRefs: [id], stakes: 'serious', terrainTags: [] }], 'ai').state;
    const begun = ev(s, [{ type: 'fightBegun', fromPending: true }]);
    const opponents = (begun.state.combat.active?.duel as { opponents: { minion: boolean }[] }).opponents;
    expect(opponents.length).toBe(3);
    expect(opponents.every((o) => o.minion)).toBe(true);
  });
  it("the master's +2 on every roll he is in", () => {
    const s = masterHere(base({ rank: 'padawan' }));
    const m = { party: { masterId: s.ranks.masterId, padawanId: null, allyIds: [] } } as never;
    // Even where his level in the skill is below the Padawan's.
    expect(allyBonus(s, m, 'slicing', 999).value).toBe(2);
    expect(masterSceneHelp(s, [], 'I ask the clerk, with my master beside me')?.value).toBe(2);
    expect(masterSceneHelp(s, [s.ranks.masterId!], undefined)?.value).toBe(2);
    expect(masterSceneHelp(s, [], 'I ask the clerk')).toBeNull();
  });
  it('"Use the Force" always rolls the same skill', () => {
    expect(forceUseSkill(undefined)).toBe('forceControl');
    expect(forceUseSkill('not a skill')).toBe('forceControl');
    expect(forceUseSkill('forcePush')).toBe('forcePush');
  });
});

describe('item 4: the battle screen', () => {
  it('terrain notes name only the map: no "invented", nothing off the map', () => {
    expect(mapNote('rock spires (invented: the planet\'s rocky ground)')).toBe('rock spires');
    expect(mapNote('a ridge to the north')).toBe('');
    expect(mapNote('a stand of woods')).toBe('a stand of woods');
  });
  it('a line is written once', () => {
    expect(addLogLines(['a'], ['b', 'b', 'c'], 10)).toEqual(['a', 'b', 'c']);
    expect(addLogLines(['a'], ['a'], 10)).toEqual(['a']);
  });
});

describe('item 5: narration', () => {
  it('the light follows the clock', () => {
    expect(lightAt(22 * 3600)).toBe('dark outside');
    expect(lightAt(12 * 3600)).toBe('daylight');
    expect(lightAt(6 * 3600)).toBe('first light');
  });
  it('a finished spar is told at the length of all its bouts', () => {
    expect(toldExchanges({ narrate: new Array(4), ended: { outcome: 'x' }, session: { exchanges: 60 } })).toBe(60);
    expect(toldExchanges({ narrate: new Array(4), ended: null, session: { exchanges: 60 } })).toBe(4);
  });
});

describe('item 6: the UI', () => {
  it('the Mission card counts the days to set out, never the days elapsed', () => {
    expect(missionWhen({ phase: 'outbound', setOut: false, assignedDay: 100, outcome: null }, 102)).toBe('set out within 5 days');
    expect(missionWhen({ phase: 'outbound', setOut: true, assignedDay: 100, outcome: null }, 140)).toBe('on the way');
    expect(missionWhen({ phase: 'onSite', setOut: true, assignedDay: 100, outcome: null }, 140)).toBe('on site');
  });
  it('the same visitor news is brought once', () => {
    const s = base({ rank: 'knight' });
    const day = s.clock.now.day;
    const first = significantContent(s, 'visitor', day, { summary: 'Master Vash arrives with urgent news', refs: [] });
    const told = { ...s, world: { ...s.world, log: [{ id: 'w1', day, kind: 'visitor', significant: true, refs: [], summary: first.summary, narratedTurn: 1 }] } } as GameState;
    const second = significantContent(told, 'visitor', day, { summary: 'Master Vash arrives with urgent news', refs: [] });
    expect(second.none === true || second.summary !== first.summary).toBe(true);
  });
});

describe('item 7: the One Sith and the Fel Empire', () => {
  const shares = (id: string, n = 20000) => {
    const c = COMMAND_CULTURES.find((x) => x.id === id)!;
    const d = Array.from({ length: n }, (_, i) => commandDraw(`npc:${id}:${i}`, c));
    return { female: d.filter((x) => x.sex === 'female').length / n, alien: d.filter((x) => x.species !== null && x.species !== 'human').length / n, open: d.every((x) => x.species === null) };
  };
  it('Krayt\'s One Sith: sex 50/50, species open (the narrator\'s)', () => {
    const m = shares('oneSith');
    expect(m.female).toBeGreaterThan(0.48);
    expect(m.female).toBeLessThan(0.52);
    expect(m.open).toBe(true);
    expect(commandCultureAt('sith', 'sithLord', -130)?.id).toBe('oneSith');
    expect(commandCultureAt('sithEmpire', 'sithLord', -135)?.id).toBe('oneSith');
  });
  it('the Fel Empire from 130 ABY: sex 50/50, aliens in command rare', () => {
    const m = shares('felEmpire');
    expect(m.female).toBeGreaterThan(0.48);
    expect(m.female).toBeLessThan(0.52);
    expect(m.alien).toBeGreaterThan(0.02);
    expect(m.alien).toBeLessThan(0.04);
    expect(commandCultureAt('sithEmpire', 'officer', -130)?.id).toBe('felEmpire');
    expect(commandCultureAt('sithEmpire', 'officer', -129)?.id).toBe('galacticEmpire');
  });
  it("Palpatine's Rule of Two: canon only; the Old Republic rule stands in for no later Sith faction", () => {
    expect(commandCultureAt('sith', 'sithLord', 500)).toBeNull();
    expect(commandCultureAt('sithEmpire', 'sithLord', 10)).toBeNull();
    expect(commandCultureAt('sith', 'sithLord', 2000)).toBeNull();
    expect(commandCultureAt('sith', 'sithLord', -10)).toBeNull();
    // The Sith splits stay invented.
    expect(COMMAND_CULTURES.find((x) => x.id === 'sithEmpireOldRepublic')!.source).toMatch(/invented/);
  });
});

describe('8b: a cut sentence never loses a blow', () => {
  const rec = (o: Partial<ExchangeRecord>): ExchangeRecord => ({ n: 1, kind: 'buildUp', targetId: 'd1', rollA: null, rollB: null, margin: 0, advBefore: 0, advAfter: 0, striker: null, hit: null, maneuver: null, effA: 50, effB: 20, seconds: 6, notes: [], surprise: false, ...o });
  const fighter = (id: string, name: string, over: Partial<CombatFighterView> = {}): CombatFighterView => ({ id, name, vitality: 50, maxVitality: 50, status: 'Healthy', out: false, engagedElsewhere: false, minion: false, weapon: 'lightsaber', form: 'soresu', lostParts: [], ...over });
  const hit = { by: 'A', quality: 'solid', D: 20, part: 'leftArm', W: 15, severity: 'severe', vitalityLost: 10, severed: false, avoided: false } as ExchangeRecord['hit'];
  const c = { fightId: 'f', started: false, records: [], narrate: [rec({ n: 2, kind: 'strike', striker: 'A', targetId: 'n1', margin: 9, hit })], beat: 'sequence', quiet: false, quietLine: null, ended: null, session: null, advantage: 0, fighters: [fighter('pc', 'Kael Voss'), fighter('n1', 'Vek', { status: 'Dead', out: true })], notes: [] } as unknown as CombatDraft;
  it('a hit or a kill the cards record, cut with its sentence and told nowhere else, gets the code line', () => {
    const lines = lostBlows(c, ["Your blade bites deep into Vek's left arm and he dies."], 'You stand over the body.');
    expect(lines.join(' ')).toMatch(/hits Vek: severe wound to the left arm/);
    expect(lines.join(' ')).toMatch(/Vek is dead/);
    expect(lostBlows(c, ["Your blade bites deep into Vek's left arm and he dies."], "Vek clutches his left arm and falls, dead.")).toEqual([]);
  });
});

describe('8c: each "repeated" flag is logged with its earlier sentence', () => {
  it('the flagged sentence and the one it matched', () => {
    const prev = 'The rain hammers the durasteel roof above the hangar while the mechanics curse at the stubborn engine. You wait by the ramp.';
    const issues = repeatedIssues(`${prev} Nothing else moves.`, prev);
    expect(issues.length).toBeGreaterThan(0);
    const lines = repeatLogLines(issues);
    expect(lines[0]).toMatch(/repeated: ".+" matched the previous reply's ".+" \(word overlap/);
  });
});

describe('8d: young Padawans, the Clone Wars exception', () => {
  it('a Jedi Commander from 14 with the master attached leads; under 14 or outside the Clone Wars, alongside only', () => {
    expect(selectYoungPadawan(masterHere(jediAt(-21, 'padawan', 14.5)))).toBe(false);
    expect(selectYoungPadawan(masterHere(jediAt(-21, 'padawan', 13.5)))).toBe(true);
    expect(selectYoungPadawan(masterHere(jediAt(-3661, 'padawan', 14.5)))).toBe(true);
    expect(selectYoungPadawan(masterHere(jediAt(-21, 'padawan', 16.5)))).toBe(false);
  });
});

describe('8e: ship dates from the source', () => {
  it('the Centurion and the Interdictor end at 3,950; the Hammerhead from 4,000; the Defender from c. 3,660; the XS from 3,681', () => {
    for (const id of ['centurion', 'interdictorCruiser']) {
      expect(shipInService(shipClass(id), -3950)).toBe(true);
      expect(shipInService(shipClass(id), -3949)).toBe(false);
    }
    expect(shipInService(shipClass('hammerhead'), -4000)).toBe(true);
    expect(shipInService(shipClass('hammerhead'), -4001)).toBe(false);
    expect(shipInService(shipClass('defender'), -3660)).toBe(true);
    expect(shipInService(shipClass('defender'), -3661)).toBe(false);
    expect(shipInService(shipClass('xsFreighter'), -3681)).toBe(true);
    expect(shipInService(shipClass('xsFreighter'), -3682)).toBe(false);
    expect(shipClass('dynamic').from).toBe(-3976);
  });
});

describe('8f: no narrator battle off the year\'s fronts', () => {
  it('no Sith fleet battle at Coruscant before the Sacking; the Sacking puts one there in 3,653', () => {
    expect(battleWorldAllowed('Coruscant', -3656)).toBe(false);
    expect(battleWorldAllowed('Coruscant', -3653)).toBe(true);
    expect(battleWorldAllowed('Balmorra', -3661)).toBe(true);
    const s = jediAt(-3656, 'knight', 30);
    expect(narratorBattleRefusal(s, 'a fleet battle')).toMatch(/not a front/);
    const r = ev(s, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships: 'enemy: three Sith Fury cruisers; allies: two Hammerheads' }], 'ai');
    expect(r.state.battles.active).toBeNull();
    expect(r.rejected.map((x) => x.reason).join(' ')).toMatch(/not a front/);
    expect(ev(s, [{ type: 'groundBattlePlanned', site: 'the underlevels', enemy: 'five Sith troopers' }], 'ai').rejected.map((x) => x.reason).join(' ')).toMatch(/not a front/);
    // At a front the same battle opens.
    const front = jediAt(-3661, 'knight', 30, 'Balmorra');
    expect(narratorBattleRefusal(front, 'a front-line battle')).toBeNull();
  });
});

describe('item 3: the stage fight comes first', () => {
  it("a narrator's waiting fight is set aside when the turn opens the mission stage's own fight", { timeout: 60_000 }, () => {
    const dev = (s0: GameState, cmd: string): GameState => {
      const r = runDevCommand(REGISTRY, { ...s0, character: { ...s0.character, testCharacter: true } }, cmd);
      expect(r.ok, r.line).toBe(true);
      return r.state;
    };
    let s = dev(base({ rank: 'knight' }), '/mission start strike Alderaan');
    s = ev(s, [{ type: 'locationIntroduced', name: 'Alderaan', kind: 'planet', region: 'Core Worlds', description: '', moveHere: true }, { type: 'missionArrived', where: 'target' }]).state;
    for (let i = 0; i < 4 && s.duty.mission!.stages[s.duty.mission!.current]!.kind !== 'fight'; i++) s = ev(s, [{ type: 'missionStageResolved', success: true, why: 'test' }]).state;
    expect(s.duty.mission!.stages[s.duty.mission!.current]!.kind).toBe('fight');
    s = ev(s, [{ type: 'combatStarted', opponentRefs: [], minionGroups: [{ kind: 'thug', count: 2 }], stakes: 'serious', terrainTags: [] }], 'ai').state;
    expect(s.combat.pending).not.toBeNull();
    const r = resolveTurn(REGISTRY, s, intent({ actionType: 'fight' }), { mission: 'go', text: 'We go in' });
    expect(r.draft.report.join(' ')).toMatch(/set aside/);
    expect(r.draft.applied.some((a) => a.event.type === 'missionStageStarted')).toBe(true);
  });
});
