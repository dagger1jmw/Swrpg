// m9-playtest6 (Fable's mission playtest on da91c11, 192 turns, 1 Dec 2026): repro tests, each failing before its fix.
import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../../src/state/registry';
import { createMemoryStorage } from '../../src/persist/storage';
import type { GameState } from '../../src/state/gameState';
import { createCampaign } from '../../src/turn/campaign';
import { JARED_INPUT } from '../repro/_jared';
import { applyEvents } from '../../src/state/applyEvents';
import { runDevCommand } from '../../src/turn/devCommands';
import { missionAfterTurn, missionChoices } from '../../src/turn/missionTurn';
import { base, masterHere } from '../support/schemaSituations';
import { intentSchema } from '../../src/ai/schemas/intent';
import { postingFor } from '../../src/features/duty/missions';
import { selectAtPlace } from '../../src/features/duty/home';
import { selectCurrentWorld } from '../../src/features/duty/selectors';
import { selectPostingCard } from '../../src/features/duty/selectors';
import { significantContent } from '../../src/features/world/eventContent';
import { resolveTurn } from '../../src/turn/resolve';
import type { BattleRecord } from '../../src/features/battles/battles';
import { stageOpen } from '../../src/features/memory/selectors';
import { baseHealDays } from '../../src/engine/healing';
import { stateBlock } from '../../src/turn/context';
import { makeEstimator } from '../../src/ai/tokenRatio';
import { checkNarration } from '../../src/turn/narrationCheck';
import type { TurnDraft } from '../../src/turn/resolve';

const ev = (s: GameState, events: object[], source: 'ai' | 'engine' | 'dev' = 'engine') => applyEvents(REGISTRY, s, events, { source });
const testChar = (s: GameState): GameState => ({ ...s, character: { ...s.character, testCharacter: true } });
const start = (s: GameState, cmd: string): GameState => {
  const r = runDevCommand(REGISTRY, testChar(s), cmd);
  expect(r.ok, r.line).toBe(true);
  return r.state;
};
const atStage = (s: GameState, kind: string): GameState => {
  let x = s;
  for (let i = 0; i < 6 && x.duty.mission!.stages[x.duty.mission!.current]!.kind !== kind; i++) x = ev(x, [{ type: 'missionStageResolved', success: true, why: 'test' }]).state;
  expect(x.duty.mission!.stages[x.duty.mission!.current]!.kind).toBe(kind);
  return x;
};
const onSite = (s: GameState, world: string): GameState => ev(s, [{ type: 'locationIntroduced', name: world, kind: 'planet', region: 'Core Worlds', description: '', moveHere: true }, { type: 'missionArrived', where: 'target' }]).state;
/** The ground battle under way ends this turn as the battle engine ends it: a record in the history, the ended marker on this turn. */
function groundEnds(s: GameState, outcome: string, reason: string): GameState {
  const rec = { id: `ground-${s.battles.seq}`, day: s.clock.now.day, kind: 'ground', role: 'soldier', trigger: 'planned', placeName: 'Alderaan', against: 'pirates', factions: { player: 'republic', enemy: 'pirates' }, outcome, reason, major: false, destroyed: { player: [], enemy: [] }, captured: { player: [], enemy: [] }, evacuated: { player: [], enemy: [] }, fighters: { player: 0, enemy: 0 }, casualties: { player: 40, enemy: 10 }, morale: -1, leftCrew: false } as unknown as BattleRecord;
  return { ...s, battles: { ...s.battles, planning: null, ground: null, active: null, history: [...s.battles.history, rec].slice(-30), ended: { kind: 'ground', turn: s.meta.turn + 1 } } };
}

/** A 17-year-old Padawan created in 3,661 BBY. */
async function padawanAt17(id = 'pad17'): Promise<GameState> {
  const input = { ...JARED_INPUT, name: 'Kael Dorn', birthDate: { year: -3678, month: 2, day: 1 }, creation: { ...JARED_INPUT.creation!, rank: 'padawan' } };
  return (await createCampaign(REGISTRY, createMemoryStorage(), input as never, { campaignId: id, branchId: 'b' }, 'x')).state;
}

describe('item 2: a character who starts as a Padawan has a master at creation', () => {
  it('a 17-year-old Padawan: the master is set and is a Jedi', { timeout: 60_000 }, async () => {
    const s = await padawanAt17();
    expect(s.ranks.rank).toBe('padawan');
    expect(s.ranks.masterId, 'a master at creation').not.toBeNull();
    const m = s.npcs.byId[s.ranks.masterId!]!;
    expect(m.factionId).toBe('jediOrder');
    expect(['jediMaster', 'jediKnight']).toContain(m.role);
  });
});

describe('item 1: a routed defeat closes the battle stage', () => {
  const atBattle = (): GameState => atStage(onSite(start(base({ rank: 'knight' }), '/mission start frontline Alderaan'), 'Alderaan'), 'battle');

  it("a battle the narrator opened at the battle stage is the stage's: routed, the stage closes and is never offered again", { timeout: 60_000 }, () => {
    let s = atBattle();
    const i = s.duty.mission!.current;
    const opened = ev(s, [{ type: 'groundBattlePlanned', site: 'Alderaan', enemy: '6 pirates, artillery' }], 'ai');
    expect(opened.rejected.map((r) => r.reason)).toEqual([]);
    s = missionAfterTurn(REGISTRY, opened.state, null, false).state;
    expect(s.duty.mission!.stages[i]!.battleFrom, 'linked to the stage').not.toBeNull();
    s = missionAfterTurn(REGISTRY, groundEnds(s, 'lost', 'routed'), null, false).state;
    const m = s.duty.mission!;
    expect(m.stages[i]!.status).toBe('failed');
    expect(missionChoices(s).map((c) => c.label).join(' | ')).not.toMatch(/Take your place/);
    // Never fought again: the narrator's battle is refused.
    const again = ev(s, [{ type: 'groundBattlePlanned', site: 'Alderaan', enemy: '6 pirates, artillery' }], 'ai');
    expect(again.rejected.map((r) => r.reason).join(' ')).toMatch(/has been fought/);
  });

  it('a routed defeat that started and ended within one turn still closes the stage', { timeout: 60_000 }, () => {
    const s0 = atBattle();
    const i = s0.duty.mission!.current;
    const s = missionAfterTurn(REGISTRY, groundEnds(s0, 'lost', 'routed'), null, false).state;
    expect(s.duty.mission!.stages[i]!.status).toBe('failed');
  });

  it('after 30 battles (the history cap) a stage battle won is still read as won', { timeout: 60_000 }, () => {
    let s = atBattle();
    const full = Array.from({ length: 30 }, (_, k) => ({ ...groundEnds(s, 'lost', 'time').battles.history[0]!, id: `old-${k}` }));
    s = { ...s, battles: { ...s.battles, history: full } };
    const i = s.duty.mission!.current;
    s = ev(s, [{ type: 'missionStageStarted', fightId: null, battleFrom: s.battles.history.length }]).state;
    s = missionAfterTurn(REGISTRY, groundEnds(s, 'won', 'routed'), null, false).state;
    expect(s.duty.mission!.stages[i]!.status).toBe('done');
  });
});

const intent = (o: object) => intentSchema.parse({ actionType: 'other', targets: [], references: [], unknownNames: [], ...o });
const skip = (days: number) => intent({ actionType: 'train', requestedPacing: days >= 7 ? 'timeSkip' : 'montage', requestedSpan: { amount: days, unit: 'days' } });
const travel = (world: string) => intent({ actionType: 'travel', unknownNames: [world] });
const atYear = (s0: GameState, bby: number): GameState => {
  const day = s0.clock.now.day + Math.round((3661 - bby) * 368);
  return { ...s0, clock: { ...s0.clock, now: { ...s0.clock.now, day } }, duty: { ...s0.duty, since: day }, ranks: { ...s0.ranks, since: day } };
};
interface Passed { state: GameState; types: string[]; notices: string[]; stops: string[] }
/** Days passed by skips, resumed after each stop, to the target day. */
function pass(s0: GameState, days: number): Passed {
  let s = s0;
  const target = s0.clock.now.day + days;
  const out: Passed = { state: s, types: [], notices: [], stops: [] };
  for (let guard = 0; s.clock.now.day < target && guard < days * 3 + 6; guard++) {
    const r = resolveTurn(REGISTRY, s, skip(target - s.clock.now.day));
    out.types.push(...r.draft.applied.map((a) => String((a.event as { type: string }).type)));
    out.notices.push(...r.draft.notices);
    if (r.draft.timeAdvanced?.interrupted) out.stops.push(r.draft.timeAdvanced.interrupted);
    s = r.state;
  }
  out.state = s;
  return out;
}
/** The live case: a Padawan with a master at the Temple in 3,656 BBY, posted to a front's base on another world, never left. */
function postedNeverReported(): GameState {
  let s = start(masterHere(atYear(base({ rank: 'padawan' }), 3656)), '/home');
  const drawn = postingFor(s, 0, 0.5)!;
  expect(drawn.arrived).toBe(false);
  s = ev(s, [{ type: 'postingAssigned', posting: { ...drawn, nextLeaveDay: s.clock.now.day + 120 } }]).state;
  expect(selectCurrentWorld(s)).toBe('Coruscant');
  return s;
}

describe('item 3: a posting never reported to', () => {
  it('the summons comes on day 3 from the posting date, the fetch on day 14 with standing lost', { timeout: 120_000 }, () => {
    const s0 = postedNeverReported();
    const p = pass(s0, 15);
    const said = [...p.notices, ...p.stops];
    const summons = p.stops.filter((n) => /summons you to report/.test(n));
    expect(summons.length, `notices: ${said.join(' | ')}`).toBe(1);
    expect(summons[0]).toContain(s0.duty.posting!.base.name);
    expect(said.some((n) => /comes to fetch you/.test(n)), said.join(' | ')).toBe(true);
    expect(selectAtPlace(p.state, s0.duty.posting!.base)).toBe(true);
    expect(p.types).toContain('orderStandingLost');
  });

  it("the Posting card's leave countdown pauses while away", { timeout: 120_000 }, () => {
    const s0 = postedNeverReported();
    const before = selectPostingCard(s0)!.leave;
    const s = pass(s0, 2).state;
    expect(selectPostingCard(s)!.leave).toBe(before);
  });

  it('guard: the days on the way there are not days away: no summons on a long trip, no standing lost on arrival', { timeout: 120_000 }, () => {
    const s0 = postedNeverReported();
    const r = resolveTurn(REGISTRY, s0, travel(s0.duty.posting!.base.planet));
    const after = pass(r.state, 2);
    const all = [...r.draft.notices, ...after.notices, ...after.stops];
    expect(after.state.duty.posting!.arrived, `the base was reached; notices: ${all.join(' | ')}`).toBe(true);
    expect(all.filter((n) => /summons|fetch/.test(n))).toEqual([]);
    expect([...r.draft.applied.map((a) => String((a.event as { type: string }).type)), ...after.types]).not.toContain('orderStandingLost');
  });

  it("a rolled summons while posted names a duty of the posting at its base, never a Temple duty", { timeout: 60_000 }, () => {
    const s0 = postedNeverReported();
    const there = { ...s0, duty: { ...s0.duty, posting: { ...s0.duty.posting!, arrived: true } } };
    const atBase = ev(there, [{ type: 'locationIntroduced', name: s0.duty.posting!.base.planet, kind: 'planet', region: 'Outer Rim Territories', description: '', moveHere: true }]).state;
    for (let d = 0; d < 12; d++) {
      const c = significantContent(atBase, 'summons', atBase.clock.now.day + d, { summary: 'x', refs: [] });
      expect(c.summary).not.toMatch(/Temple|younglings|Archives|clan/);
      expect(c.summary).toContain(s0.duty.posting!.base.name);
    }
    // Away from the posting, no rolled summons: the absence rule's is the one.
    expect(significantContent(s0, 'summons', s0.clock.now.day, { summary: 'x', refs: [] }).none).toBe(true);
  });
});

describe('item 4: the outcome follows the stages', () => {
  it('a battle stage lost, then the last stage won: cut short, never done; no success standing', { timeout: 60_000 }, () => {
    let s = atStage(onSite(start(base({ rank: 'knight' }), '/mission start frontline Alderaan'), 'Alderaan'), 'battle');
    s = ev(s, [{ type: 'missionStageResolved', success: false, why: 'the battle was lost', complication: 'the battle was lost', close: true }]).state;
    expect(s.duty.mission!.outcome).toBeNull();
    s = ev(s, [{ type: 'missionStageResolved', success: true, why: 'the fight was won' }]).state;
    expect(s.duty.mission!.outcome).toBe('cutShort');
    const standing = s.duty.record.standing;
    const ended = ev(s, [{ type: 'missionEnded', how: 'back at base', outcome: s.duty.mission!.outcome! }]).state;
    expect(ended.duty.history.at(-1)!.outcome).toBe('cutShort');
    expect(ended.duty.record.standing).toBeLessThanOrEqual(standing);
  });

  it("the narrator cannot close the mission's own thread; the code closes it with the mission's outcome", { timeout: 60_000 }, () => {
    const s = start(base({ rank: 'knight' }), '/mission start frontline Alderaan');
    const t = Object.values(s.threads.byId).find((x) => x.title === s.duty.mission!.threadTitle)!;
    const r = ev(s, [{ type: 'threadResolved', threadRef: t.id, outcome: 'failed', note: 'the line broke' }], 'ai');
    expect(r.rejected.map((x) => x.reason).join(' ')).toMatch(/closes with the mission/);
  });
});

describe('item 6: no scene or chapter end while a stage is open; a failed stage told as a success is caught', () => {
  it("the narrator's scene end is refused while the mission's stage is open, and accepted once it is decided", { timeout: 60_000 }, () => {
    const s = onSite(start(base({ rank: 'knight' }), '/mission start strike Alderaan'), 'Alderaan');
    expect(stageOpen(s)).toBe(true);
    expect(ev(s, [{ type: 'sceneEnded', reason: 'the team reaches the transport' }], 'ai').rejected.map((r) => r.reason).join(' ')).toMatch(/stage is still open/);
    const off = base({ rank: 'knight' });
    expect(stageOpen(off)).toBe(false);
    expect(ev(off, [{ type: 'sceneEnded', reason: 'a quiet evening' }], 'ai').rejected).toEqual([]);
  });

  it('a stage rolled and failed this turn, told as reaching the transport, is flagged; told as a failure, it is not', () => {
    const d = { combat: null, applied: [], checks: [], jump: null, intent: null, timeAdvanced: null } as unknown as TurnDraft;
    const kinds = (t: string) => checkNarration(t, d, false, { player: [], stageFailed: 'get out' }).map((i) => i.kind);
    expect(kinds('Blaster bolts chase you across the pad. You reach the transport as its ramp lifts.')).toContain('stageFailedTold');
    expect(kinds('You make it out through the service tunnel.')).toContain('stageFailedTold');
    expect(kinds('The hatch seals before you reach it; the guards close in.')).not.toContain('stageFailedTold');
    // No failed stage: no such flag.
    expect(checkNarration('You reach the transport.', d, false, { player: [] }).map((i) => i.kind)).not.toContain('stageFailedTold');
  });
});

describe('item 8: wounds', () => {
  const minor = { id: 'w-minor', part: 'leftArm', severity: 'minor', W: 5, stabilized: false, healProgress: 0, day: 0, source: 'test' };
  it('a minor wound is still there after a full night, and heals over days', { timeout: 60_000 }, () => {
    const s0 = { ...base({ rank: 'knight' }), health: { ...base({ rank: 'knight' }).health, wounds: [minor] } } as GameState;
    const slept = ev(s0, [{ type: 'sleepCompleted', hours: 8 }]).state;
    expect(slept.health.wounds.map((w) => w.id)).toContain('w-minor');
    expect(baseHealDays(minor as never)).toBeGreaterThanOrEqual(2);
  });

  it('an evacuation is treatment: the wounds are dressed (no bleeding, no infection) and under medical care on arrival', { timeout: 60_000 }, () => {
    let s = onSite(start(base({ rank: 'knight' }), '/mission start investigation Alderaan'), 'Alderaan');
    const severe = { id: 'w-sev', part: 'torso', severity: 'severe', W: 25, stabilized: false, healProgress: 0, day: s.clock.now.day, source: 'test', cause: 'blade', infected: true };
    s = { ...s, health: { ...s.health, wounds: [severe] } } as GameState;
    const r = missionAfterTurn(REGISTRY, s, null, false);
    expect(r.applied.map((a) => a.event.type)).toContain('missionEnded');
    const w = r.state.health.wounds.find((x) => x.id === 'w-sev')!;
    expect(w.treated, 'dressed').toBe(true);
    expect(w.infected ?? false, 'no infection after arrival').toBe(false);
    expect(r.state.health.care?.kind).toBe('medical');
    expect(r.state.health.care!.untilAbs).toBeGreaterThan(r.state.clock.now.day * 86_400);
  });
});

describe('item 9: the checker', () => {
  const jump = (done: number, o: object = {}) => ({ combat: null, applied: [], checks: [], intent: null, jump: { level: 'timeSkip', report: { daysCompleted: done, trainingDays: done - 2, restDays: 2, requestedDays: done, ...o } }, timeAdvanced: { seconds: done * 86_400, requested: done * 86_400, reason: 'x' } }) as unknown as TurnDraft;
  const kinds = (t: string, d: TurnDraft, o: object = {}) => checkNarration(t, d, false, { player: [], ...o }).map((i) => i.kind);
  it('"Over the past N days" for an N-day jump passes, also when the skip stopped on its last day', () => {
    expect(kinds('Over the past 16 days, you drill in the salle.', jump(16))).not.toContain('dayCountWrong');
    expect(kinds('Over the past sixteen days, you drill in the salle.', jump(15, { requestedDays: 16, interrupted: 'news' }))).not.toContain('dayCountWrong');
    // Stopped early, the asked span is still wrong.
    expect(kinds('Over the past sixteen days, you drill in the salle.', jump(9, { requestedDays: 16, interrupted: 'news' }))).toContain('dayCountWrong');
  });
  it('a round count within a tenth of a long jump passes; far off, it does not', () => {
    expect(kinds('Three hundred days pass in the Temple.', jump(320))).not.toContain('dayCountWrong');
    expect(kinds('Two hundred days pass in the Temple.', jump(320))).toContain('dayCountWrong');
    expect(kinds('Twenty days pass in the Temple.', jump(16))).toContain('dayCountWrong');
  });
  it('news that the Council is convening and the masters choose soon is not a rite told wrong; the Council choosing still is', () => {
    const rites = { selection: true };
    expect(kinds('Word reaches you that the Council is convening, and the masters will choose soon.', jump(3), { rites })).not.toContain('riteWrong');
    expect(kinds('The Council has chosen you a master: Oran will take you as his Padawan.', jump(3), { rites })).toContain('riteWrong');
  });
  it('Earth month names are caught; "Month 8" and the verbs "march" and "may" are not', () => {
    const d = jump(3);
    expect(kinds('By late August the rains come to the Temple gardens.', d)).toContain('earthMonth');
    expect(kinds('On the 3rd of May you leave.', d)).toContain('earthMonth');
    expect(kinds('By Month 8 the rains come to the Temple gardens.', d)).not.toContain('earthMonth');
    expect(kinds('You march into the hall. You may rest now.', d)).not.toContain('earthMonth');
  });
});

describe('items 8 and 9: the state block', () => {
  it('wounded at the Temple, the narrator is told of the Halls of Healing; the date line forbids Earth month names', { timeout: 60_000 }, () => {
    const s0 = start(base({ rank: 'knight' }), '/home');
    const minor = { id: 'w-m', part: 'leftArm', severity: 'minor', W: 5, stabilized: false, healProgress: 0, day: 0, source: 'test' };
    const hurt = { ...s0, health: { ...s0.health, wounds: [minor] } } as GameState;
    const text = stateBlock(hurt, makeEstimator(4)).text;
    expect(text).toMatch(/Halls of Healing/);
    expect(text).toMatch(/Date: .*never an Earth month name/);
    expect(stateBlock(s0, makeEstimator(4)).text).not.toMatch(/Halls of Healing/);
  });
});

describe('item 7: no home day after a mission never taken', () => {
  it('a mission given to someone else unstarted brings no home-day stop; one taken up does', { timeout: 60_000 }, () => {
    const s = start(base({ rank: 'knight' }), '/mission start investigation Alderaan');
    expect(s.duty.mission!.phase).toBe('outbound');
    const given = ev(s, [{ type: 'missionEnded', how: 'never set out: given to someone else', outcome: 'failure' }]).state;
    expect(given.duty.homeDay).toBeNull();
    const taken = ev({ ...s, duty: { ...s.duty, mission: { ...s.duty.mission!, leftHome: true, setOut: true } } }, [{ type: 'missionEnded', how: 'back at base', outcome: 'success' }]).state;
    expect(taken.duty.homeDay).toBe(s.clock.now.day + 1);
  });
});
