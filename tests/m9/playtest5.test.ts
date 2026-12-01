// m9-playtest5 (Jared, 1 Dec 2026; Fable's overnight live run, 183 turns, 3,661 to 3,655 BBY): items 3, 4 and 6 to 15. Items 1, 2, 5
// and 13 have their played-sequence repros in playtest5-repro-missions.test.ts and playtest5-repro-duty.test.ts.
import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../../src/state/registry';
import { createModelRouter, type QuotaState } from '../../src/ai/fallback';
import { createFixtureProvider } from '../../src/ai/fixtureProvider';
import { intentSchema } from '../../src/ai/schemas/intent';
import { defaultSettings, type Settings } from '../../src/ai/settings';
import { EMPTY_USAGE_LOG, markLimitReached, summarizeUsage, type UsageLog } from '../../src/ai/usage';
import { DAILY_LIMIT_RETRY_MS } from '../../src/ai/models.config';
import { MISSION_TYPES } from '../../src/data/missions.config';
import { DEFAULT_ACTIVITY } from '../../src/data/activities';
import { YOUNG_PADAWAN_AGE } from '../../src/data/jediCommand.config';
import type { Wound } from '../../src/engine/wounds';
import { parseShips } from '../../src/features/battles/setup';
import { chargeForStage, missionRoleFor, selectYoungPadawan } from '../../src/features/battles/selectors';
import { fitWorldToType, warFrontWorld } from '../../src/features/duty/missions';
import { injuryBlock } from '../../src/features/duty/rules';
import { selectFitnessLine } from '../../src/features/duty/selectors';
import { selectTrialBlock } from '../../src/features/ranks/selectors';
import { resolveTraining } from '../../src/features/progression/selectors';
import { selectInjuredSkills } from '../../src/features/health/selectors';
import { createMemoryStorage } from '../../src/persist/storage';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { runDevCommand } from '../../src/turn/devCommands';
import { missionAfterTurn, tryMissionStage } from '../../src/turn/missionTurn';
import { checkNarration, settleNarration } from '../../src/turn/narrationCheck';
import { futureDayCounts, playTurn, summarizeChapters, type Session, type TurnDeps } from '../../src/turn/pipeline';
import { NO_RISK_ACTIONS, resolveTurn, shortSkipLabel, travelDestination, type TurnDraft } from '../../src/turn/resolve';
import { base } from '../support/schemaSituations';
import { devCharacter } from '../support/fightHarness';

const ev = (s: GameState, events: object[], source: 'ai' | 'engine' | 'dev' = 'engine') => applyEvents(REGISTRY, s, events, { source });
const testChar = (s: GameState): GameState => ({ ...s, character: { ...s.character, testCharacter: true } });
const intent = (o: object) => intentSchema.parse({ actionType: 'other', targets: [], references: [], unknownNames: [], ...o });
const start = (s: GameState, cmd: string): GameState => {
  const r = runDevCommand(REGISTRY, testChar(s), cmd);
  expect(r.ok, r.line).toBe(true);
  return r.state;
};
const withLevel = (s: GameState, id: string, level: number): GameState => ({ ...s, progression: { ...s.progression, skills: { ...s.progression.skills, [id]: { ...(s.progression.skills[id] ?? {}), xp: level * level * 100 } } } }) as GameState;
const wound = (severity: Wound['severity'], part = 'leftArm', healProgress = 0): Wound => ({ id: `w-${severity}-${part}`, part, severity, W: 25, stabilized: true, healProgress, day: 0, source: 'test' }) as Wound;
const hurt = (s: GameState, w: Wound): GameState => ({ ...s, health: { ...s.health, wounds: [...s.health.wounds, w] as GameState['health']['wounds'] } });
const atStage = (s: GameState, kind: string): GameState => {
  let x = s;
  for (let i = 0; i < 6 && x.duty.mission!.stages[x.duty.mission!.current]!.kind !== kind; i++) x = ev(x, [{ type: 'missionStageResolved', success: true, why: 'test' }]).state;
  expect(x.duty.mission!.stages[x.duty.mission!.current]!.kind).toBe(kind);
  return x;
};
const onSite = (s: GameState, world: string): GameState => ev(s, [{ type: 'locationIntroduced', name: world, kind: 'planet', region: 'Core Worlds', description: '', moveHere: true }, { type: 'missionArrived', where: 'target' }]).state;
const plainDraft = (o: object = {}) => ({ combat: null, applied: [], checks: [], jump: null, intent: null, timeAdvanced: null, ...o }) as unknown as TurnDraft;

describe('item 3: fleet actions use the ships in service that year', () => {
  it("a kind's plain word is the side's class in service, never one class named by it (no Lancer in 3,656 BBY)", () => {
    const emp = parseShips('enemy: 3 frigates, two corvettes', 'sithEmpire', -3656);
    expect(emp.errors).toEqual([]);
    expect(emp.ships.map((x) => x.classId)).toEqual(['fury', 'fury']);
    const rep = parseShips('3 frigates, two corvettes', 'republic', -3656);
    expect(rep.errors).toEqual([]);
    expect(rep.ships.map((x) => x.classId)).toEqual(['hammerhead', 'thranta']);
    // Named out of its years, a class is still refused; the Terminus serves from 3,653 (the Wookieepedia check, D-671).
    expect(parseShips('two Lancer-class frigates', 'republic', -3656).errors[0]).toMatch(/Lancer-class frigate is not in service/);
    expect(parseShips('a Terminus', 'sithEmpire', -3653).ships[0]?.classId).toBe('terminus');
    expect(parseShips('a star destroyer', 'republic', -22).ships[0]?.classId).toBe('acclamator');
  });
  it("a mission's fleet action opens a ship battle, never a duel", { timeout: 60_000 }, () => {
    let s = start(base({ rank: 'knight' }), '/mission start fleet Alderaan');
    s = atStage(onSite(s, 'Alderaan'), 'battle');
    const r = tryMissionStage(REGISTRY, s, intent({}), 'battle')!;
    expect(r.state.combat.active, r.report.join(' | ')).toBeNull();
    expect(r.state.battles.active ?? r.state.battles.planning, r.report.join(' | ')).not.toBeNull();
    expect(r.report.join(' ')).not.toMatch(/fought in the line/);
  });
});

describe('item 4: the end of a retake wait is told and stops the skip', () => {
  it('the Trials open again after a failed attempt: the notice fires and the skip stops there', { timeout: 120_000 }, async () => {
    let s = await devCharacter('initiate', 11, { year: -3658, month: 3, day: 1 });
    for (const id of ['shiiCho', 'forceControl', 'makashi', 'soresu', 'ataru', 'shien', 'niman']) s = withLevel(s, id, 30);
    const day = s.clock.now.day;
    expect(selectTrialBlock(s, 'initiate')).toBeNull();
    // Opened and told 200 days ago, failed 121 days ago (the wait is 123 days): it ends in two days.
    s = { ...s, ranks: { ...s.ranks, told: { trialsOpen: day - 200 }, trials: { ...s.ranks.trials, initiate: { passed: false, fails: 1, lastDay: day - 121 } } } };
    expect(selectTrialBlock(s, 'initiate')).toMatch(/retake/);
    const r = resolveTurn(REGISTRY, s, intent({ actionType: 'train', requestedPacing: 'timeSkip', requestedSpan: { amount: 30, unit: 'days' } }));
    expect(r.draft.jump?.report.interrupted?.reason).toMatch(/Initiate Trials are open to you again/);
    expect(r.draft.jump!.report.daysCompleted).toBeLessThanOrEqual(3);
    expect(r.state.ranks.told?.trialsOpen).toBeGreaterThan(day);
  });
});

describe('item 6: travel words, places off the map, a posting left, resume labels', () => {
  it('reads the destination from the player\'s words', () => {
    expect(travelDestination('board a freighter to Nar Shaddaa')).toBe('Nar Shaddaa');
    expect(travelDestination('Take a shuttle to Ord Mantell and look around')).toBe('Ord Mantell');
    expect(travelDestination('head to the cantina')).toBeNull();
  });
  it('a trip told in words is travel, never a montage at home; a place off the map is queued and the player stays', { timeout: 60_000 }, () => {
    const s = base({ rank: 'knight' });
    // Read as the trip (the engine's 130 h, told as its own montage), and the character arrives there: never a skip at home.
    const r = resolveTurn(REGISTRY, s, intent({ requestedPacing: 'montage' }), { text: 'board a freighter to Nar Shaddaa' });
    expect(r.draft.travel?.to).toBe('Nar Shaddaa');
    expect(r.draft.travel?.ok).toBe(true);
    const off = resolveTurn(REGISTRY, s, intent({ requestedPacing: 'montage' }), { text: 'fly to Zebulon Station' });
    expect(off.draft.jump).toBeNull();
    expect(off.draft.timeAdvanced).toBeNull();
    expect(off.draft.notices.join(' ')).toMatch(/Zebulon Station is not on the galaxy map yet \(queued for review\)/);
    expect(off.state.memory.review.some((x: { name: string }) => x.name === 'Zebulon Station')).toBe(true);
  });
  it('a resume label is a short summary of the words', () => {
    expect(shortSkipLabel('Spend the next month training hard with Master Oran, meditating at dawn and sparring at dusk')).toBe('Spend the next month training hard with…');
    expect(shortSkipLabel('Skip until the Trials open')).toBe('Skip until the Trials open');
  });
});

describe('item 7: a lost or abandoned battle stage closes', () => {
  it('"the battle went on without you" closes the stage and the mission moves on; it is never offered again', { timeout: 60_000 }, () => {
    let s = start(base({ rank: 'knight' }), '/mission start frontline Alderaan');
    s = atStage(onSite(s, 'Alderaan'), 'battle');
    const i = s.duty.mission!.current;
    // The battle stage was taken up, and no battle stands now (the character stood down).
    s = ev(s, [{ type: 'missionStageStarted', fightId: null, battleFrom: s.battles.history.length }]).state;
    const r = missionAfterTurn(REGISTRY, s, null, false);
    const m = r.state.duty.mission!;
    expect(m.stages[i]!.status).toBe('failed');
    expect(m.current).toBe(i + 1);
    expect(m.stages[m.current]!.kind).not.toBe('battle');
  });
  it('a battle lost on the last stage fails the mission', { timeout: 60_000 }, () => {
    let s = start(base({ rank: 'knight' }), '/mission start fleet Alderaan');
    s = atStage(onSite(s, 'Alderaan'), 'battle');
    s = ev(s, [{ type: 'missionStageResolved', success: false, why: 'the battle was lost', complication: 'the battle was lost', close: true }]).state;
    expect(s.duty.mission!.outcome).toBe('failure');
  });
});

describe('item 8: the checker\'s false positives', () => {
  const jump = (days: number, o: object = {}) => plainDraft({ jump: { level: 'montage', report: { daysCompleted: days, trainingDays: days, restDays: 0, requestedDays: days, ...o } }, timeAdvanced: { seconds: days * 86_400, requested: days * 86_400, reason: 'x' } });
  it('a count still to come that matches a dated card is not the skip\'s; any other wrong count still is', () => {
    expect(checkNarration('Your next leave comes in 155 days.', jump(4), false, { player: [], future: [155] }).map((i) => i.kind)).not.toContain('dayCountWrong');
    expect(checkNarration('The Trials open to you in seven days.', jump(4), false, { player: [], future: [7] }).map((i) => i.kind)).not.toContain('dayCountWrong');
    expect(checkNarration('Twelve days pass in drills.', jump(4), false, { player: [], future: [155] }).map((i) => i.kind)).toContain('dayCountWrong');
  });
  it('a span equal to the actual jump is right, though the day log counted fewer', () => {
    const d = plainDraft({ jump: { level: 'montage', report: { daysCompleted: 2, trainingDays: 2, restDays: 0, requestedDays: 3, interrupted: undefined } }, timeAdvanced: { seconds: 3 * 86_400, requested: 3 * 86_400, reason: 'x' } });
    expect(checkNarration('Three days slip by.', d, false, { player: [] }).map((i) => i.kind)).not.toContain('dayCountWrong');
  });
  it('the existing posting, leave or trip is not a mission offer', () => {
    const existing = { names: ['the Balmorra front', 'the forward base on Balmorra', 'Balmorra'], posted: true };
    expect(checkNarration('You are posted to the Balmorra front.', plainDraft(), false, { player: [], mission: { existing } }).map((i) => i.kind)).not.toContain('missionOffered');
    expect(checkNarration('You are posted to the Balmorra front.', plainDraft(), false, { player: [], mission: {} }).map((i) => i.kind)).toContain('missionOffered');
    expect(futureDayCounts({ ...base({ rank: 'knight' }), duty: { ...base({ rank: 'knight' }).duty, posting: { frontId: 'x', front: 'f', warId: 'w', base: { name: 'b', planet: 'Balmorra' }, sinceDay: 0, nextLeaveDay: base({ rank: 'knight' }).clock.now.day + 155 } } })).toContain(155);
  });
  it('when the retry still contradicts, only the flagged sentence goes; a fight keeps the rest of its narration', () => {
    const combat = { narrate: [], quiet: false, exchanges: [], notes: [], beat: 'resolve', ended: null, opponents: [] };
    const text = 'You parry the first blow. A guard spots you at the hatch. You press on.';
    const issues = [{ kind: 'stageNarrated' as const, text: 'x', sentence: 'A guard spots you at the hatch.' }, { kind: 'hitNotInLog' as const, text: 'y', sentence: 'You parry the first blow.' }];
    const out = settleNarration(text, plainDraft({ combat }), issues, () => []);
    expect(out.how).toBe('trimmed');
    expect(out.narrative).toBe('You press on.');
  });
});

describe('item 9: hazard wounds', () => {
  it('a dialogue action never resolves a hazard', { timeout: 60_000 }, () => {
    expect(NO_RISK_ACTIONS).toContain('dialogue');
    const s = base({ rank: 'knight' });
    const r = resolveTurn(REGISTRY, s, intent({ actionType: 'dialogue', risk: { type: 'impact', severityHint: 2 } }), { text: 'I argue with the quartermaster' });
    expect(r.draft.applied.some((a) => a.event.type === 'hazardResolved')).toBe(false);
  });
  it('studying tactics with a head wound never marks the wound as trained (no worsening roll)', { timeout: 60_000 }, () => {
    const s = hurt(base({ rank: 'knight' }), wound('moderate', 'head'));
    const p = resolveTraining(s, { activityId: 'tacticsStudy', skillId: 'tactics', hours: 2 });
    if (!p.ok) return expect.fail(p.reason);
    expect(p.events.some((e) => (e as { type: string }).type === 'injuredPartTrained')).toBe(false);
  });
  it("a narrator's crash is refused: only the travel rules roll one", { timeout: 60_000 }, async () => {
    const provider = createFixtureProvider([{ data: { narrative: 'The freighter lurches and slams into the landing pad.', scene: { moodTags: [] }, events: [{ type: 'hazardOccurred', hazard: 'crash', severityHint: 2, cause: 'a hard landing' }], choices: [{ label: 'Look around', intent: { actionType: 'other' } }, { label: 'Wait', intent: { actionType: 'rest' } }] } }]);
    const d = deps(provider);
    const r = await playTurn(d, session(base({ rank: 'knight' })), { kind: 'action', intent: intent({ actionType: 'other' }), label: 'Wait' } as never);
    expect(r.record.rejected.map((x) => x.reason).join(' ')).toMatch(/a crash or an accident on a trip comes only from the travel rules/);
    expect(r.session.state.health.pendingHazards).toEqual([]);
  });
});

describe('item 10: injuries, one source of truth', () => {
  it('a severe wound three-quarters healed is not fit for duty and holds an assignment', () => {
    const w = wound('severe', 'leftLeg', 0.8);
    expect(injuryBlock([w], false)).not.toBeNull();
    expect(injuryBlock([wound('moderate', 'leftLeg', 0.8)], false)).toBeNull();
    expect(selectFitnessLine(hurt(base({ rank: 'knight' }), w))).toMatch(/^Recovering: severe wound/);
  });
  it('a skill a wound rests gains nothing from another session; the routine notes carry no internal references', { timeout: 60_000 }, () => {
    const s = hurt(base({ rank: 'knight' }), wound('severe', 'rightArm'));
    const rest = selectInjuredSkills(s).rest;
    expect(rest.length).toBeGreaterThan(0);
    const p = resolveTraining(s, { activityId: DEFAULT_ACTIVITY['soresu']!, skillId: 'soresu', hours: 2 });
    if (!p.ok) return expect.fail(p.reason);
    const done = p.events.find((e) => (e as { type: string }).type === 'activityResolved') as unknown as { credited: Record<string, number>; primaries: string[] };
    for (const k of Object.keys(done.credited)) if (!done.primaries.includes(k)) expect(rest, k).not.toContain(k);
    expect(p.card.notes.join(' ')).not.toMatch(/training-routines §/);
  });
});

describe('item 11: young Padawans and the tempo', () => {
  it(`under ${YOUNG_PADAWAN_AGE} a Padawan serves only alongside the master: no grant, no charge`, () => {
    const young = { ...base({ rank: 'padawan' }), character: { ...base({ rank: 'padawan' }).character, birthDay: base({ rank: 'padawan' }).clock.now.day - 13 * 368 } };
    expect(selectYoungPadawan(young)).toBe(true);
    const role = missionRoleFor(young, { type: 'frontline', party: { masterId: null } });
    expect(role?.role.kind).toBe('alongside');
    expect(role?.command).toBeNull();
    const old = { ...young, character: { ...young.character, birthDay: young.clock.now.day - 19 * 368 } };
    expect(selectYoungPadawan(old)).toBe(false);
  });
  it('no command is granted to a young Padawan on a mission; no charge of a sector', { timeout: 60_000 }, () => {
    const b = base({ rank: 'padawan' });
    let s = start({ ...b, character: { ...b.character, birthDay: b.clock.now.day - 13 * 368 } }, '/mission start frontline Alderaan');
    s = onSite(s, 'Alderaan');
    const r = ev(s, [{ type: 'missionCommandGranted', command: { forces: 'a company', title: null, scope: ['ground'], source: 'assignment', why: 'test' } }]);
    expect(r.rejected[0]?.reason).toMatch(/young Padawan/);
    expect(chargeForStage(s, s.duty.mission!.stages[s.duty.mission!.current]!.id)).toBeNull();
  });
  it('at most one "sent straight on" in a row: a mission that was itself sent on ends at base', { timeout: 60_000 }, () => {
    let s = start(base({ rank: 'knight' }), '/mission start recon Alderaan');
    s = onSite(s, 'Alderaan');
    s = { ...s, duty: { ...s.duty, mission: { ...s.duty.mission!, chainLength: 1, followUp: { world: 'Corellia', why: 'a lead' } } } };
    const atStart = { id: s.duty.mission!.id, outcome: null };
    for (let i = 0; i < 8 && s.duty.mission?.outcome === null; i++) s = ev(s, [{ type: 'missionStageResolved', success: true, why: 'test' }]).state;
    const r = missionAfterTurn(REGISTRY, s, null, false, atStart);
    expect(r.applied.map((a) => a.event.type)).not.toContain('missionChained');
  });
});

describe('item 12: gear in the narration needs its event', () => {
  it('an issue, a salvage or a loot told without a trade event is flagged; with one it is not; a datapad handed over is reading', () => {
    const kinds = (t: string, gearRecorded: boolean) => checkNarration(t, plainDraft(), false, { player: [], gearRecorded }).map((i) => i.kind);
    expect(kinds('The quartermaster issues you a blaster pistol and two medpacs.', false)).toContain('gearGranted');
    expect(kinds('Among the wreckage you salvage a handful of power cells.', false)).toContain('gearGranted');
    expect(kinds('The quartermaster issues you a blaster pistol and two medpacs.', true)).not.toContain('gearGranted');
    expect(kinds('Master Oran hands you a datapad with the briefing.', false)).not.toContain('gearGranted');
  });
});

describe('item 14: the daily limit', () => {
  it("a daily 429 sets today's counter to the limit", () => {
    const now = Date.UTC(2026, 11, 1, 20);
    const log = markLimitReached(EMPTY_USAGE_LOG, 'gemini-3.8-flash', 250, now);
    expect(summarizeUsage(log, 'gemini-3.8-flash', { rpd: 250 }, now).requestsToday).toBe(250);
  });
  it('one more try after 10 s on the same model; a second daily 429 marks it and fills its counter', { timeout: 60_000 }, async () => {
    const daily = { kind: 'rateLimit' as const, status: 429, quotaScope: 'day' as const, message: 'Quota exceeded' };
    const summary = { chapterSummary: 'Kael trained.', arcSummary: 'A Knight.' };
    const run = async (steps: { model?: string; data?: unknown; error?: unknown }[]) => {
      const provider = createFixtureProvider(steps as never);
      const d = deps(provider);
      const s0 = base({ rank: 'knight' });
      const s = ev(s0, [{ type: 'chapterClosed', reason: 't', turnRange: [0, 0], dayRange: [s0.clock.now.day, s0.clock.now.day], locationIds: [], entityIds: [], threadIds: [] }]).state;
      const out = await summarizeChapters(d, session(s));
      return { ...d, out, provider };
    };
    const once = await run([{ error: daily }, { data: summary }]);
    expect(once.sleeps).toContain(DAILY_LIMIT_RETRY_MS);
    expect(once.out.outcomes[0]!.ok).toBe(true);
    expect(once.full).toEqual([]);
    const twice = await run([{ error: daily }, { error: daily }, { data: summary }]);
    expect(twice.full.length).toBe(1);
    expect(twice.provider.calls[0]!.opts.model).toBe(twice.provider.calls[1]!.opts.model);
  });
});

describe('item 15: enemies by place and era', () => {
  it('before the Sacking Coruscant is not a front of the war; Alderaan is', () => {
    const s = base({ rank: 'knight' });
    expect(warFrontWorld(s, 'Coruscant')).toBe(false);
    expect(warFrontWorld(s, 'Alderaan')).toBe(true);
    // A fleet action ordered at Coruscant goes to a front instead.
    const f = fitWorldToType(s, MISSION_TYPES['fleet']!, 'Coruscant', 0.3);
    expect(warFrontWorld(s, f.world)).toBe(true);
  });
  it('a strike in Coruscant\'s underlevels meets hirelings, never Sith troopers', { timeout: 60_000 }, () => {
    let s = start(base({ rank: 'knight' }), '/mission start strike Coruscant');
    s = onSite(s, 'Coruscant');
    s = atStage(s, 'fight');
    const r = tryMissionStage(REGISTRY, s, intent({}), 'go')!;
    expect(r.report.join(' ')).not.toMatch(/sithTrooper|trooper\)/);
    expect(r.report.join(' ')).toMatch(/\(thug\)/);
  });
});

// ---- harness ----

function deps(provider: ReturnType<typeof createFixtureProvider>): TurnDeps & { sleeps: number[]; full: string[] } {
  const store = { quota: {} as QuotaState, usage: EMPTY_USAGE_LOG as UsageLog };
  const getSettings = (): Settings => ({ ...defaultSettings(), apiKey: 'k'.repeat(30) });
  const router = createModelRouter({ getLists: () => getSettings().modelLists, getLimits: () => getSettings().limits, getUsage: () => store.usage, getQuota: () => store.quota, setQuota: (q) => (store.quota = q), now: () => Date.UTC(2026, 11, 1, 20), getRouting: () => ({ on: false, model: '' }) });
  let ms = Date.UTC(2026, 11, 1, 20);
  const sleeps: number[] = [];
  const full: string[] = [];
  return { registry: REGISTRY, provider, router, storage: createMemoryStorage(), getSettings, wallClock: () => ({ ms: (ms += 1000), iso: new Date(ms).toISOString() }), sleep: async (x) => void sleeps.push(x), recordQuotaFull: (m) => void full.push(m), sleeps, full };
}
const session = (state: GameState): Session => ({ state, history: [], campaign: { campaignId: 'c', name: 'Kael', createdAt: 'x', lastPlayedAt: 'x' } });
