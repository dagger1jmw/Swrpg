// m9-playtest2 (Fable's Chrome play-through of Jared's Initiate, 30 Nov 2026, on 8406526): one describe per item, from the play's
// inputs where the brief gives them. Fixture AI throughout; the rank guard's Flash-Lite answers are scripted (callType 'guard').
import { describe, expect, it } from 'vitest';
import { createModelRouter, type QuotaState } from '../../src/ai/fallback';
import { createFixtureProvider, type FixtureStep } from '../../src/ai/fixtureProvider';
import { quotaScopeOf } from '../../src/ai/gemini';
import { defaultSettings, type Settings } from '../../src/ai/settings';
import { EMPTY_USAGE_LOG, type UsageLog } from '../../src/ai/usage';
import { FORM_TRANSFER_HOURS, FORM_TRANSFER_SHARE } from '../../src/data/progression.config';
import { seedRng } from '../../src/engine/rng';
import { selectExactAge } from '../../src/features/character/selectors';
import { selectDutyLine, selectOffDutyDays } from '../../src/features/duty/selectors';
import { selectMasterMeeting } from '../../src/features/padawanPath/selectors';
import { resolveTraining } from '../../src/features/progression/selectors';
import { rankClaimContradiction } from '../../src/features/ranks/claims';
import { selectDaysUntilTrialsOpen, selectTrialBlock, selectUnmetFor } from '../../src/features/ranks/selectors';
import { inventedRelative, selectFamilyLine } from '../../src/features/traits/family';
import { significantContent } from '../../src/features/world/eventContent';
import { createMemoryStorage } from '../../src/persist/storage';
import { advanceByRoutine } from '../../src/state/advanceRoutine';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { buildMontageReport } from '../../src/state/montageReport';
import { REGISTRY } from '../../src/state/registry';
import { previewRoutine } from '../../src/state/routinePreview';
import { buildSummaryRequest } from '../../src/turn/context';
import { checkNarration, hintsAtMission } from '../../src/turn/narrationCheck';
import { playTurn, summarizeChapters, type Session, type TurnDeps } from '../../src/turn/pipeline';
import { resolveTurn } from '../../src/turn/resolve';
import { summonsAnswerChoice } from '../../src/turn/skipAhead';
import { deps, jared, narrative, withKalo } from '../repro/_jared';
import { devCharacter } from '../support/fightHarness';
import { jaredAt, liveTo, passed } from '../support/padawan';

const player = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'player' });
const engine = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'engine' });
const guard = (breaks: boolean, sentences: string[] = []): FixtureStep => ({ callType: 'guard', data: { breaks, sentences } });
const summonsOf = (s: GameState, summary = "Your clan's instructor summons you to the training halls: a word about your conduct in the training halls") =>
  engine(s, [{ type: 'worldEventRolled', day: s.clock.now.day, kind: 'summons', significant: true, refs: [], summary, answer: "Answer the summons (your clan's instructor)" }]).state;

describe('item 1a: answering the summons plays its code content', () => {
  it('the narrator gets the fixed SCENE line, the turn marks it answered, and the answer choice is gone', async () => {
    const base = await jared('p2-1a');
    const s = { ...base, state: summonsOf(base.state) };
    expect(summonsAnswerChoice(s.state)?.label).toBe("Answer the summons (your clan's instructor)");
    const { deps: d, provider } = deps([narrative('Your clan’s instructor waits in the training halls and speaks quietly about your conduct.')]);
    const t = await playTurn(d, s, { kind: 'choice', choice: summonsAnswerChoice(s.state)! });
    const sent = provider.calls.find((c) => c.opts.callType === 'narrative')!;
    expect(`${sent.opts.system}\n${sent.messages.map((m) => m.text).join('\n')}`).toMatch(/SCENE \(the code's; the character answers the summons: tell exactly this scene[^\n]*a word about your conduct/);
    expect(t.session.state.world.log.find((e) => e.kind === 'summons')?.answeredTurn).toBe(s.state.meta.turn);
    expect(t.record.choices.map((c) => c.label)).not.toContain("Answer the summons (your clan's instructor)");
    expect(summonsAnswerChoice(t.session.state)).toBeNull();
  });
  it('a narration that leaves the scene is retried with the scene named', () => {
    const issues = checkNarration('You wander into the gardens and think of the stars.', { combat: null, jump: null, applied: [] } as never, false, { player: [], summonsScene: { who: "Your clan's instructor", line: 'x summons you' } });
    expect(issues.map((i) => i.kind)).toContain('summonsLeft');
    expect(checkNarration('Your instructor waits for you in the training halls.', { combat: null, jump: null, applied: [] } as never, false, { player: [], summonsScene: { who: "Your clan's instructor", line: 'x' } })).toEqual([]);
  });
});

describe('item 1b: the rank guard (a Flash-Lite yes/no check) on summons, Council scenes and skip stops', () => {
  // The play's prose: the High Council sends an Initiate off (rank stayed Initiate). This version passes the phrase lists.
  const PROMOTES = 'Master Zym folds his hands before the High Council. "The time has come for you to walk a path beyond these walls, young one."';
  it('a yes is rewritten once; a second yes cuts the named sentences', async () => {
    const base = await jared('p2-1b');
    const s = { ...base, state: summonsOf(base.state) };
    const clean = 'Master Zym folds his hands before the High Council and asks about your conduct in the training halls.';
    const quote = '"The time has come for you to walk a path beyond these walls, young one."';
    const { deps: d, provider } = deps([narrative(PROMOTES), guard(true, [quote]), narrative(clean), guard(false)]);
    const r = await playTurn(d, s, { kind: 'choice', choice: { label: 'Listen to the Council', intent: { actionType: 'other' } } });
    expect(provider.calls.map((c) => c.opts.callType)).toEqual(['narrative', 'guard', 'narrative', 'guard']);
    expect(r.record.narrative).toBe(clean);
    expect(r.record.draft.report.join(' ')).toMatch(/rank guard \(a summons\): yes/);
    // Still yes after the rewrite: the sentence is cut.
    const { deps: d3 } = deps([narrative(PROMOTES), guard(true, ['"The time has come for you to walk a path beyond these walls, young one."']), narrative(PROMOTES), guard(true, ['"The time has come for you to walk a path beyond these walls, young one."'])]);
    const cut = await playTurn(d3, s, { kind: 'choice', choice: { label: 'Listen to the Council', intent: { actionType: 'other' } } });
    expect(cut.record.narrative).not.toMatch(/beyond these walls/);
    expect(cut.record.draft.report.join(' ')).toMatch(/sentence\(s\) cut/);
  });
  it('runs only where the idea can happen: not on a plain turn, not for a Padawan', async () => {
    const s = await jared('p2-1b2');
    const { deps: d, provider } = deps([narrative('You practise your forms in the salle.')]);
    await playTurn(d, s, { kind: 'choice', choice: { label: 'Practise', intent: { actionType: 'other' } } });
    expect(provider.calls.map((c) => c.opts.callType)).toEqual(['narrative']);
  });
  it('the playtest sentence itself is caught by the phrase list too (item 11 keeps it)', () => {
    expect(hintsAtMission('Your years as an initiate have drawn to a close and a new path awaits you among the stars.', { noMissions: true, engineSummons: true })).toBe(true);
  });
});

describe('item 1c: summaries and memory never record a rank, master or posting the state lacks', () => {
  it('the check reads the play summary as a contradiction; a plain Initiate summary passes', async () => {
    const s = (await jared('p2-1c')).state;
    expect(rankClaimContradiction('Jared concluded their time as an initiate and was taken as a Padawan.', s)).toMatch(/still an Initiate/);
    expect(rankClaimContradiction('Jared trained his forms and was praised by his clan instructor.', s)).toBeNull();
    expect(rankClaimContradiction('He was deployed to the Mid Rim with a strike team.', s)).toMatch(/never been deployed/);
  });
  it('the summary prompt carries the STATE line; a contradiction is asked again once, then refused', async () => {
    const base = await jared('p2-1c2');
    const st = engine(base.state, [{ type: 'chapterClosed', reason: 't', turnRange: [0, 0], dayRange: [base.state.clock.now.day, base.state.clock.now.day], locationIds: [], entityIds: [], threadIds: [] }]).state;
    const session: Session = { ...base, state: st };
    const chapter = st.memory.chapters.at(-1)!;
    const req = buildSummaryRequest(st, chapter, [], { model: 'm', ratio: 4, schemaChars: 0 });
    expect(req.messages[0]!.text).toMatch(/^STATE \(the code's; record no rank, master, posting or deployment it does not hold\): rank Initiate; master none;/);
    const bad = { callType: 'summary' as const, data: { chapterSummary: 'Jared concluded their time as an initiate.', arcSummary: 'Jared became a Padawan.' } };
    const good = { callType: 'summary' as const, data: { chapterSummary: 'Jared trained in the Temple.', arcSummary: 'An Initiate at the Temple.' } };
    const ok = await summarizeChapters(deps([bad, good]).deps, session);
    expect(ok.outcomes[0]!.ok).toBe(true);
    expect(ok.outcomes[0]!.notes.join(' ')).toMatch(/summary check: .*asked again once/);
    const refused = await summarizeChapters(deps([bad, bad]).deps, session);
    expect(refused.outcomes[0]!.ok).toBe(false);
    expect(refused.outcomes[0]!.error).toMatch(/summary refused/);
  });
  it("a narrator's fact about the character that promotes them is refused", async () => {
    const s = (await jared('p2-1c3')).state;
    const r = applyEvents(REGISTRY, s, [{ type: 'factLearned', aboutRef: 'pc', fact: 'Jared is now a Padawan of Master Oor.', importance: 'major' }], { source: 'ai' });
    expect(r.rejected[0]?.reason).toMatch(/factLearned refused/);
  });
});

describe('item 1d: visitor stops get code content; the stop line and the card agree', () => {
  it('the rolled visitor has the news in its summary, and the skip stops with those words', async () => {
    const k = withKalo((await jared('p2-1d')).state);
    const c = significantContent(k.state, 'visitor', k.state.clock.now.day, { summary: 'Kalo arrives with urgent news', refs: [k.kalo] });
    expect(c.summary).toMatch(/^Kalo arrives with news/);
    expect(hintsAtMission(c.summary, { noMissions: true })).toBe(false);
  });
});

describe('item 2: the Flash quota', () => {
  function setup(steps: FixtureStep[]) {
    const provider = createFixtureProvider(steps);
    const store = { quota: {} as QuotaState, usage: EMPTY_USAGE_LOG as UsageLog };
    const getSettings = (): Settings => ({ ...defaultSettings(), apiKey: 'k'.repeat(30) });
    const router = createModelRouter({ getLists: () => getSettings().modelLists, getLimits: () => getSettings().limits, getUsage: () => store.usage, getQuota: () => store.quota, setQuota: (q) => (store.quota = q), now: () => Date.UTC(2026, 10, 30, 20), getRouting: () => ({ on: true, model: 'gemini-3.8-flash' }) });
    let ms = Date.UTC(2026, 10, 30, 20);
    const sleeps: number[] = [];
    const status: (string | null)[] = [];
    const d: TurnDeps = { registry: REGISTRY, provider, router, storage: createMemoryStorage(), getSettings, wallClock: () => ({ ms: (ms += 1000), iso: new Date(ms).toISOString() }), sleep: async (x) => void sleeps.push(x), onStatus: (t) => void status.push(t) };
    return { d, provider, router, store, sleeps, status };
  }
  const daily = { kind: 'rateLimit' as const, status: 429, quotaScope: 'day' as const, message: 'Quota exceeded' };
  const summary = { chapterSummary: 'Jared trained.', arcSummary: 'An Initiate.' };
  async function chapterSession(id: string): Promise<Session> {
    const base = await jared(id);
    return { ...base, state: engine(base.state, [{ type: 'chapterClosed', reason: 't', turnRange: [0, 0], dayRange: [base.state.clock.now.day, base.state.clock.now.day], locationIds: [], entityIds: [], threadIds: [] }]).state };
  }
  it('a big moment on a quota-exhausted Flash goes to Flash-Lite at once (no wait), marks Flash until the reset, and says so', async () => {
    const { d, provider, router, sleeps, status } = setup([{ model: 'gemini-3.8-flash', error: daily }, { model: 'gemini-3.5-flash-lite', data: summary }, { model: 'gemini-3.5-flash-lite', data: summary }]);
    await summarizeChapters(d, await chapterSession('p2-2a'));
    expect(provider.calls.map((c) => c.opts.model)).toEqual(['gemini-3.8-flash', 'gemini-3.5-flash-lite']);
    expect(sleeps).toEqual([]);
    expect(router.isExhausted?.('gemini-3.8-flash')).toBe(true);
    expect(status.filter(Boolean).join(' ')).toMatch(/Flash's daily limit is used up \(all devices share it\); using Flash-Lite/);
    expect(router.notices()).toEqual(["Flash's daily limit is used up (all devices share it); using Flash-Lite"]);
    // The next big moment skips Flash entirely.
    await summarizeChapters(d, await chapterSession('p2-2b'));
    expect(provider.calls.map((c) => c.opts.model)).toEqual(['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite']);
  });
  it('a model that answers again clears its mark', () => {
    const { router, store } = setup([]);
    router.markExhausted('gemini-3.8-flash');
    expect(router.isExhausted?.('gemini-3.8-flash')).toBe(true);
    router.clearExhausted?.('gemini-3.8-flash');
    expect(store.quota).toEqual({});
  });
  it("a 429 whose message alone names the day's quota counts as daily", () => {
    expect(quotaScopeOf({ error: { message: 'You exceeded your current quota: 20 requests per day for this model.' } })).toBe('day');
  });
});

describe('item 3: the fundamentals transfer takes real practice (20 hours)', () => {
  it('the skip card shows the ramp as its own line', async () => {
    const s0 = (await jared('p2-3')).state;
    const plan = resolveTraining(s0, { activityId: 'makashiBasics', hours: 2, source: { kind: 'instructor' } });
    expect(plan.ok, plan.ok ? '' : plan.reason).toBe(true);
    const s1 = applyEvents(REGISTRY, { ...s0, meta: { ...s0.meta, rngState: plan.ok ? plan.rng : s0.meta.rngState } }, plan.ok ? plan.events : [], { source: 'engine' }).state;
    const r = s1.progression.formRamp!['makashi']!;
    expect(r.hours).toBe(2);
    expect(r.given).toBeCloseTo((r.target * 2) / FORM_TRANSFER_HOURS, 6);
    expect(r.target).toBeCloseTo(FORM_TRANSFER_SHARE * s0.progression.skills['shiiCho']!.xp, 6);
    const report = buildMontageReport(s0, { state: s1, days: [], applied: [], notices: [], interrupted: null } as never, { level: 'montage', requestedDays: 1 });
    expect(report.fundamentals?.[0]).toMatchObject({ name: 'Makashi', hours: 2, of: FORM_TRANSFER_HOURS });
  });
  it('the Trials open after real survey time (measured: Jared and the Average, with and without Forms II-VI as priorities)', async () => {
    const II_VI = ['makashi', 'soresu', 'ataru', 'djemSo', 'niman'].map((skillId) => ({ skillId, weight: 1 }));
    const setP = (x: GameState) => player(x, [{ type: 'routineSet', routine: { ...x.routines.active, priorities: II_VI } }]).state;
    const opens = (s0: GameState, at10: boolean): number => {
      let s = s0;
      let done = false;
      for (let i = 0; i < 900 && selectExactAge(s) < 12.5; i++) {
        s = advanceByRoutine(REGISTRY, s, { untilAbs: (s.clock.now.day + (selectExactAge(s) < 9.9 ? 30 : 3)) * 86_400 + 6 * 3600, reason: 'montage', jump: true }).state;
        if (at10 && !done && selectExactAge(s) >= 10) {
          s = setP(s);
          done = true;
        }
        if (selectExactAge(s) >= 9.95 && selectTrialBlock(s, 'initiate') === null) return selectExactAge(s);
      }
      return Infinity;
    };
    const jaredNone = opens((await jared('p2-3a')).state, false);
    const jaredAt10 = opens((await jared('p2-3b')).state, true);
    const avgNone = opens(await devCharacter('initiate', 7, { year: -3661, month: 1, day: 1 }), false);
    const avgAt10 = opens(await devCharacter('initiate', 7, { year: -3661, month: 1, day: 1 }), true);
    console.info(`[playtest2] the Trials open: Jared ${jaredNone.toFixed(2)} (Forms II-VI as priorities from 10: ${jaredAt10.toFixed(2)}); the Average ${avgNone.toFixed(2)} (with them from 10: ${avgAt10.toFixed(2)})`);
    // 5 h since m9-playtest2b (D-649): about 10.11 (10.45 at 20 h, 10.02 with the one-session transfer).
    expect(jaredNone).toBeGreaterThan(10.05);
    expect(jaredNone).toBeLessThan(10.3);
    expect(jaredAt10).toBeLessThan(jaredNone);
    expect(avgNone).toBeLessThan(12);
    expect(avgAt10).toBeLessThanOrEqual(avgNone);
  }, 300_000);
});

describe('item 4: "Skip until the Trials open" runs until every requirement is met', () => {
  it('from 9.9 the skip goes past the 10th birthday and stops on the Trials notice; a second press goes on the same way', async () => {
    let session: Session = await jared('p2-4');
    session = { ...session, state: liveTo(session.state, session.state.clock.now.day + Math.round((9.9 - selectExactAge(session.state)) * 368)) };
    const { deps: d } = deps(Array.from({ length: 30 }, () => narrative('The days pass at the Temple.')));
    for (let i = 0; i < 12 && selectTrialBlock(session.state, 'initiate') !== null; i++) {
      const t = await playTurn(d, session, { kind: 'choice', choice: { label: 'Skip until the Trials open', intent: { actionType: 'train' }, pacingHint: 'timeSkip', spanDays: selectDaysUntilTrialsOpen(session.state)! } as never });
      session = t.session;
    }
    expect(selectTrialBlock(session.state, 'initiate')).toBeNull();
    expect(selectExactAge(session.state)).toBeGreaterThan(10.1);
  }, 120_000);
});

describe('item 5: the Trials are played scenes', () => {
  it('"Build the lightsaber" (the pre-Ruusan second trial) is a turn: the check in the engine log, the result line, the narration', async () => {
    const s0 = passed(await jaredAt('p2-5', 2));
    // The first test passed opens the build (D-611); force it so the build is the scene.
    let s = engine({ ...s0, flags: { ...s0.flags, set: s0.flags.set.filter((f) => f !== 'initiateTrialsPassed') } }, [{ type: 'trialBuildBegun' }]).state;
    s = { ...s, meta: { ...s.meta, rngState: seedRng('p2-5-build') } };
    expect(s.padawanPath.gathering.status).toBe('trialBuild');
    const session: Session = { state: s, history: [], campaign: { campaignId: 'p2-5', branchId: 'b1', name: 'J', createdAt: '', lastPlayedAt: '' } as never };
    const { deps: d, provider } = deps([narrative('You kneel with the crystal and build.')]);
    const t = await playTurn(d, session, { kind: 'scene', label: 'Build the lightsaber (the second trial)', events: [{ type: 'lightsaberDesigned', design: { style: 'straight', material: 'durasteel', length: 'standard', emitter: 'plain' } }], minutes: 240 });
    // m9-playtest3 item 2 (D-653): the skill's name and level, then the roll against the DC.
    expect(t.record.draft.report.join(' ')).toMatch(/Build the lightsaber: Force Control \d+: rolled \d+\.\d against \d+\.\d, (pass|fail)/);
    expect(t.record.draft.notices.join(' ')).toMatch(/PASSED|FAILED/);
    if (/FAILED/.test(t.record.draft.notices.join(' '))) expect(t.record.draft.notices.join(' ')).toMatch(/the next attempt from/);
    expect(t.record.draft.timeAdvanced?.seconds).toBe(240 * 60);
    const sent = provider.calls.find((c) => c.opts.callType === 'narrative')!;
    expect(sent.messages.map((m) => m.text).join('\n')).toMatch(/THE TRIAL \(the code's; play this scene/);
  });
  it('an attempt the engine refuses makes no narrator call', async () => {
    const session = await jared('p2-5b');
    const { deps: d, provider } = deps([]);
    const t = await playTurn(d, session, { kind: 'scene', label: 'Attempt the Initiate Trials', events: [{ type: 'trialAttempted', trial: 'initiate' }], minutes: 90 });
    expect(provider.calls).toEqual([]);
    expect(t.record.narrative).toMatch(/^Not now: .*the Initiate Trials open when you have: age 10/);
  });
});

describe('item 6: the master bond is told', () => {
  it('after padawanChosen the narrator gets THE MASTER line until a narration names the master; the selection-day stop says a master chose', async () => {
    // Lived on a month at a time (each run stops at its interruptions) until a master chooses; that run's stop says so.
    let s = passed(await jaredAt('p2-6'));
    let run = advanceByRoutine(REGISTRY, s, { untilAbs: (s.clock.now.day + 1) * 86_400 + 9 * 3600, reason: 'montage', jump: true });
    for (let i = 0; i < 200 && s.ranks.rank === 'initiate'; i++) {
      run = advanceByRoutine(REGISTRY, passed(s), { untilAbs: (s.clock.now.day + 30) * 86_400 + 9 * 3600, reason: 'montage', jump: true });
      s = run.state;
    }
    if (run.state.ranks.masterId) {
      expect(run.interrupted?.reason).toMatch(/^A master has chosen you: \S/);
      const meeting = selectMasterMeeting(run.state)!;
      // m9-playtest3 item 1c (D-652): the code's scene, told first.
      expect(meeting.line).toMatch(/has taken you as (?:his|her) Padawan\. Tell this meeting first, before anything else/);
      const session: Session = { state: run.state, history: [], campaign: { campaignId: 'p2-6', branchId: 'b1' } as never };
      const { deps: d, provider } = deps([narrative('You wait in your quarters.'), narrative(`${meeting.name} finds you in the training halls and bows.`)]);
      const t = await playTurn(d, session, { kind: 'choice', choice: { label: 'Wait', intent: { actionType: 'other' } } });
      expect(provider.calls.filter((c) => c.opts.callType === 'narrative')).toHaveLength(2);
      expect(t.record.draft.report.join(' ')).toMatch(/masterNotTold/);
      expect(t.session.state.padawanPath.masterMet).toBe(meeting.id);
      expect(selectMasterMeeting(t.session.state)).toBeNull();
    } else expect(run.interrupted?.reason ?? '').toMatch(/no master this year|^$/);
  }, 120_000);
});

describe('item 7: one lightsaber', () => {
  it('an Initiate starts with a training saber and no lightsaber; a Padawan with one', async () => {
    const s = (await jared('p2-7')).state;
    expect(s.possessions.items.map((i) => i.priceId)).toContain('trainingSaber');
    expect(s.possessions.items.map((i) => i.priceId)).not.toContain('lightsaber');
    const pad = await devCharacter('padawan', 14);
    expect(pad.possessions.items.filter((i) => i.priceId === 'lightsaber')).toHaveLength(1);
  });
  it('the built lightsaber is the only one; an old save drops an Initiate’s issued lightsaber', async () => {
    const s = (await jared('p2-7b')).state;
    const withOld = { ...s, possessions: { ...s.possessions, items: [...s.possessions.items.filter((i) => i.priceId !== 'trainingSaber'), { id: 'item-9', priceId: 'lightsaber', name: 'lightsaber', size: 'small' as const, where: { kind: 'carried' as const }, issued: true, day: 0 }] } };
    const built = engine(withOld, [{ type: 'lightsaberAdded', crystalId: 'c', crystalName: 'Ilum crystal', colour: 'blue', design: { style: 'straight', material: 'durasteel', length: 'standard', emitter: 'plain' } }]).state;
    expect(built.possessions.items.filter((i) => i.priceId === 'lightsaber')).toHaveLength(1);
    const { withoutStudentSaber } = await import('../../src/features/possessions/index');
    const migrated = withoutStudentSaber(withOld.possessions, 'initiate');
    expect(migrated.items.map((i) => i.priceId)).not.toContain('lightsaber');
    expect(migrated.items.map((i) => i.priceId)).toContain('trainingSaber');
  });
});

describe('item 8: a spar request is handled once', () => {
  it('"Spar with Kalo" as a sparring activity starts the spar only: no Combat sparring (partner) session', async () => {
    const k = withKalo((await jared('p2-8')).state);
    const r = resolveTurn(REGISTRY, k.state, { actionType: 'train', targets: [k.kalo], references: [], unknownNames: [], activity: { activityId: 'sparring', partnerRef: k.kalo } } as never, { text: 'Spar with Kalo' });
    expect(r.draft.training).toBeNull();
    expect(r.draft.combat).not.toBeNull();
    expect(r.draft.applied.some((a) => a.event.type === 'activityResolved' && a.event['activityId'] === 'sparring')).toBe(false);
  });
});

describe('item 9: narrated spans against the days done', () => {
  it('"over the past month" for a one-day montage is caught; "the day" is not', () => {
    const draft = { combat: null, applied: [], jump: { level: 'montage', report: { daysCompleted: 1 } } } as never;
    expect(checkNarration('Over the past month you drilled until your arms ached.', draft, false).map((i) => i.kind)).toContain('spanWrong');
    expect(checkNarration('Through the day you drilled until your arms ached.', draft, false).map((i) => i.kind)).not.toContain('spanWrong');
    const month = { combat: null, applied: [], jump: { level: 'montage', report: { daysCompleted: 31 } } } as never;
    expect(checkNarration('Over the past month you drilled until your arms ached.', month, false).map((i) => i.kind)).not.toContain('spanWrong');
  });
});

describe('item 10: the duty card counts from the last mission, the arrival home or the rank', () => {
  it('a Padawan who never left counts from the day the rank began, not the campaign start', async () => {
    const s = await devCharacter('padawan', 14);
    const later = { ...s, clock: { ...s.clock, now: { ...s.clock.now, day: s.clock.now.day + 1277 } }, ranks: { ...s.ranks, since: s.clock.now.day + 1270 } };
    expect(selectOffDutyDays(later)).toBe(7);
    expect(selectDutyLine(later)).toMatch(/^Off duty 7 days/);
  });
});

describe('item 11: the missionOffered false positives', () => {
  it('harmless lines pass; the play-through’s real case (B8) is still caught', () => {
    const scope = { noMissions: true };
    for (const line of ['The shuttle’s departure echoes across the landing platform.', 'Kalo was sent to the infirmary with a sprained wrist.', 'Your assignment for the afternoon: sweep the Archives.'.replace('Your assignment', 'The clan’s assignment')]) expect(hintsAtMission(line, scope), line).toBe(false);
    // The player's own travel attempt: departure words tell it.
    expect(hintsAtMission('You depart for the lower levels as you planned.', { ...scope, playerTravel: true })).toBe(false);
    expect(hintsAtMission('Pack your gear immediately; you are leaving for the front lines tonight.', scope)).toBe(true);
  });
});

describe('item 12: reading a datapad takes minutes, no training', () => {
  it('"Read the datapad the courier handed me" is ten minutes and trains nothing', async () => {
    const s = (await jared('p2-12')).state;
    const r = resolveTurn(REGISTRY, s, { actionType: 'study', skillId: 'intelligence', targets: [], references: [], unknownNames: [] } as never, { text: 'Read the datapad the courier handed me' });
    expect(r.draft.training).toBeNull();
    expect(r.draft.timeAdvanced?.seconds).toBe(600);
    expect(r.draft.report.join(' ')).toMatch(/reading a datapad or message/);
  });
});

describe('item 13: the routine budget lines are true', () => {
  it('the give-back is shown plainly; Order plus locked over the budget is warned; no stray f', async () => {
    const s = (await jared('p2-13')).state;
    const r = { ...s.routines.active, priorities: null, effort: 'push' as const, daysPerWeek: 6, lockedBlocks: [] };
    const pv = previewRoutine(REGISTRY, s, r);
    expect(pv.split).toMatch(/^Order \d+(\.\d)? h, \+\d+(\.\d)? h saber class while no priorities · locked 0 h · your priorities \d/);
    const heavy = previewRoutine(REGISTRY, s, { ...r, effort: 'easy', priorities: [{ skillId: 'telekinesis', weight: 1 }], lockedBlocks: [{ activityId: 'forceControlDrill', skillId: 'forceControl', startSecond: 16 * 3600, hours: 2 }] });
    expect(heavy.warnings.join(' ')).toMatch(/over the day's budget/);
    expect([...pv.warnings, ...heavy.warnings].join(' ')).not.toMatch(/\bf 1\.0/);
    expect(pv.weekNote).toMatch(/^\d training days?/);
  });
  it('a Padawan’s daily-life block is shown apart from the Order’s hours (the 4.2 h budget against "Order 4.5 h")', async () => {
    const s = await devCharacter('padawan', 14);
    const pv = previewRoutine(REGISTRY, s, s.routines.active);
    const order = Number(/^Order (\d+(?:\.\d)?) h/.exec(pv.split)?.[1]);
    expect(order).toBeLessThanOrEqual(pv.budget + 1e-9);
    if (/daily life/.test(pv.split)) expect(pv.split).toMatch(/daily life \d+(\.\d)? h \(outside the budget\)/);
  });
});

describe('item 14: wording and display', () => {
  it('stop lines say "you"; a summons at the Temple names a place inside it', async () => {
    const s = (await jared('p2-14')).state;
    const c = significantContent(s, 'summons', s.clock.now.day, { summary: 'You are summoned', refs: [] });
    expect(c.summary).toMatch(/summons you to /);
    expect(c.summary).not.toMatch(/to the Jedi Temple/);
    expect(c.summary).not.toMatch(/the character/);
  });
  it('the Rank card names skills, never ids', async () => {
    const s = (await jared('p2-14b')).state;
    expect(selectUnmetFor(s, 'padawan').join(' ')).not.toMatch(/forceControl|shiiCho/);
  });
  it('a Temple-raised character has no unrecorded family: the line, and narrator relatives refused', async () => {
    const s = (await jared('p2-14c')).state;
    expect(selectFamilyLine(s)).toMatch(/^FAMILY \(the code's\): Temple-raised/);
    expect(inventedRelative('a letter from your mother on Corellia', s)).toBe('your mother');
    const r = applyEvents(REGISTRY, s, [{ type: 'npcIntroduced', name: 'Mara Wright', species: 'human', faction: 'civilian', role: 'civilian', ageApprox: 35, description: "your mother, come to the Temple's gate" }], { source: 'ai' });
    expect(r.rejected[0]?.reason).toMatch(/Temple-raised character has no family on record/);
  });
});
