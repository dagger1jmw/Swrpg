// m9-playtest5 repro (Fable overnight playtest, 1 Dec 2026): items 1 and 2.
// Item 1: a mission that ends inside a turn (cut short by a wound, failed, sent straight on) is silent: the narrator's RESOLVED block
// has no line about it, the feed gets no notice, and the narrator's stale stage choices stay on the buttons.
// Item 2: a stage's fight that the narrator interrupts and replaces with another fight leaves the stage's fightId dangling: the
// mission card stays on that stage and the code offers no choice for it.
// Repro tests only (no fixes): each test fails until the item is fixed, unless its name says "guard".
import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../../src/state/registry';
import { createModelRouter, type QuotaState } from '../../src/ai/fallback';
import { createFixtureProvider } from '../../src/ai/fixtureProvider';
import { intentSchema } from '../../src/ai/schemas/intent';
import type { Choice } from '../../src/ai/schemas/compose';
import { defaultSettings, type Settings } from '../../src/ai/settings';
import { EMPTY_USAGE_LOG, type UsageLog } from '../../src/ai/usage';
import { seedRng } from '../../src/engine/rng';
import type { Wound } from '../../src/engine/wounds';
import { failsMission } from '../../src/features/duty/missions';
import { selectCurrentWorld } from '../../src/features/duty/selectors';
import { createMemoryStorage } from '../../src/persist/storage';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { runDevCommand } from '../../src/turn/devCommands';
import { missionChoices } from '../../src/turn/missionTurn';
import { playTurn, type Session, type TurnDeps } from '../../src/turn/pipeline';
import { resolveTurn } from '../../src/turn/resolve';
import { base } from '../support/schemaSituations';

// ---- the harness (as tests/m9/release.test.ts) ----

const ev = (s: GameState, events: object[], source: 'ai' | 'engine' | 'dev' = 'engine') => applyEvents(REGISTRY, s, events, { source });
const testChar = (s: GameState): GameState => ({ ...s, character: { ...s.character, testCharacter: true } });
const intent = (o: object) => intentSchema.parse({ actionType: 'other', targets: [], references: [], unknownNames: [], ...o });
const travel = (world: string) => intent({ actionType: 'travel', unknownNames: [world] });
const withLevel = (s: GameState, id: string, xp: number): GameState => ({ ...s, progression: { ...s.progression, skills: { ...s.progression.skills, [id]: { ...(s.progression.skills[id] ?? {}), xp } } } }) as GameState;
const wound = (severity: Wound['severity']): Wound => ({ id: `w-${severity}`, part: 'leftArm', severity, W: 20, stabilized: true, healProgress: 0, day: 0, source: 'test' }) as Wound;
const hurt = (s: GameState, w: Wound): GameState => ({ ...s, health: { ...s.health, wounds: [...s.health.wounds, w] as GameState['health']['wounds'] } });
const seeded = (s: GameState, seed: string): GameState => ({ ...s, meta: { ...s.meta, rngState: seedRng(seed) } });
/** A 500 BBY (peace) Jedi Knight at the Temple, aged 30 (the birth day moves with the clock, so the fights are a 30-year-old's). */
function peaceKnight(rank = 'knight'): GameState {
  const s0 = base({ rank });
  const day = s0.clock.now.day + Math.round((3661 - 500) * 368);
  const s = { ...s0, character: { ...s0.character, birthDay: day - 30 * 368 }, clock: { ...s0.clock, now: { ...s0.clock.now, day } }, duty: { ...s0.duty, since: day } };
  return runDevCommand(REGISTRY, testChar(s), '/home').state;
}
const start = (s: GameState, cmd: string): GameState => {
  const r = runDevCommand(REGISTRY, testChar(s), cmd);
  expect(r.ok, r.line).toBe(true);
  return r.state;
};
/** The narrator's stale stage choice of the live game, with the intent it carried. */
const STALE: Choice = { label: 'Examine the secure data terminal', intent: { actionType: 'other', missionApproach: 'investigate' } } as Choice;
const narration = (text: string, events: object[] = [], choices: object[] = [STALE, { label: 'Look around', intent: { actionType: 'other' } }, { label: 'Wait', intent: { actionType: 'rest' } }]) => ({ narrative: text, choices, scene: { moodTags: [] }, events });

function deps(replies: { callType?: string; data: unknown }[]): TurnDeps & { provider: ReturnType<typeof createFixtureProvider> } {
  const provider = createFixtureProvider(replies.map((r) => ({ ...(r.callType ? { callType: r.callType as 'narrative' } : {}), data: r.data })));
  const store = { quota: {} as QuotaState, usage: EMPTY_USAGE_LOG as UsageLog };
  const getSettings = (): Settings => ({ ...defaultSettings(), apiKey: 'k'.repeat(30) });
  const router = createModelRouter({ getLists: () => getSettings().modelLists, getLimits: () => getSettings().limits, getUsage: () => store.usage, getQuota: () => store.quota, setQuota: (q) => (store.quota = q), now: () => 0 });
  let ms = Date.UTC(2026, 11, 1);
  return { registry: REGISTRY, provider, router, storage: createMemoryStorage(), getSettings, wallClock: () => ({ ms: (ms += 1000), iso: new Date(ms).toISOString() }) };
}
const session = (state: GameState): Session => ({ state, history: [], campaign: { campaignId: 'c', name: 'Kael', createdAt: 'x', lastPlayedAt: 'x' } });
const many = (n: number, text = 'The scene is told.') => Array.from({ length: n }, () => ({ data: narration(text) }));

/** The lines of everything sent to the narrator on its last narrative call (the system text and the messages). */
function narratorLines(d: ReturnType<typeof deps>): string[] {
  const calls = d.provider.calls.filter((c) => c.opts.callType === 'narrative');
  const last = calls[calls.length - 1];
  expect(last, 'a narrative call was made').toBeDefined();
  return [String((last!.opts as { system?: string }).system ?? ''), ...last!.messages.map((m) => m.text)].join('\n').split('\n');
}
/** The lines of the narrator's RESOLVED block (from its header to the next blank line). */
function resolvedLines(d: ReturnType<typeof deps>): string[] {
  const all = narratorLines(d);
  const from = all.findIndex((l) => l.startsWith('RESOLVED (ground truth'));
  expect(from, 'the request has a RESOLVED block').toBeGreaterThanOrEqual(0);
  const rest = all.slice(from);
  const end = rest.findIndex((l) => l.trim() === '');
  return end < 0 ? rest : rest.slice(0, end);
}
/** A fighter who wins a stage's fight against a handful of minions (set on site, just before the fight). */
const strong = (s: GameState): GameState => ['soresu', 'djemSo', 'endurance', 'strength', 'agility'].reduce((x, id) => withLevel(x, id, 99 * 99 * 100), s);
const stageNow = (s: GameState) => (s.duty.mission ? s.duty.mission.stages[s.duty.mission.current] : undefined);
const MISSION_END = /\b(cut short|cutShort|sent back|sent home|over|ended|ends|failed|failure)\b/i;

// ---- item 1 ----

describe('item 1: a mission that ends inside a turn is told (silent mission endings)', () => {
  /** On site on Alderaan (an investigation from the Temple), with a moderate wound: the next turn's end sends the character back. */
  const woundedOnSite = (): GameState => {
    let s = start(peaceKnight(), '/mission start investigation Alderaan');
    s = resolveTurn(REGISTRY, s, travel('Alderaan')).state;
    expect(s.duty.mission!.phase).toBe('onSite');
    expect(selectCurrentWorld(s)).toBe('Alderaan');
    return hurt(s, wound('moderate'));
  };
  const playWounded = async () => {
    const d = deps(many(4, 'You steady yourself against the wall.'));
    const r = await playTurn(d, session(woundedOnSite()), { kind: 'choice', choice: { label: 'Wait', intent: { actionType: 'rest' } } });
    // The engine's side works today: the mission is cut short and the character is back at base.
    expect(r.record.draft.applied.map((a) => a.event.type)).toEqual(expect.arrayContaining(['missionOutcome', 'missionEnded']));
    expect(r.session.state.duty.mission).toBeNull();
    expect(selectCurrentWorld(r.session.state)).toBe('Coruscant');
    return { d, r };
  };

  it('cut short by a moderate wound: the RESOLVED block names the outcome and where the character was sent', { timeout: 120_000 }, async () => {
    const { d } = await playWounded();
    const lines = resolvedLines(d);
    const told = lines.filter((l) => /mission/i.test(l) && /(cut short|cutShort|sent back)/i.test(l));
    expect(told, `RESOLVED carries no mission-outcome line:\n${lines.join('\n')}`).not.toHaveLength(0);
    expect(told.some((l) => /Coruscant/.test(l)), `the mission-outcome line names the base world (Coruscant): ${told.join(' | ')}`).toBe(true);
  });

  it('cut short by a moderate wound: the feed gets a visible result notice', { timeout: 120_000 }, async () => {
    const { r } = await playWounded();
    const notices = r.record.draft.notices;
    expect(notices.some((n) => /(mission|duty|investigation)/i.test(n) && MISSION_END.test(n)), `no notice about the mission ending; notices: ${JSON.stringify(notices)}`).toBe(true);
  });

  it("cut short by a moderate wound: the narrator's stale stage choice is not offered after the mission ended", { timeout: 120_000 }, async () => {
    const { r } = await playWounded();
    const labels = r.record.choices.map((c) => c.label);
    expect(labels, 'a stage choice of a mission that is over').not.toContain(STALE.label);
    expect(r.record.choices.some((c) => (c.intent as { missionApproach?: string }).missionApproach), 'no choice carries a mission approach once the mission is over').toBe(false);
  });

  /** The mission's complications at the limit (the next failed check fails it), a weak character: an approach played until it fails. */
  const playFailure = async () => {
    for (const seed of ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8']) {
      let s = start(peaceKnight(), '/mission start investigation Alderaan');
      s = seeded(resolveTurn(REGISTRY, s, travel('Alderaan')).state, seed);
      for (let i = 0; i < 12 && !failsMission(s.duty.mission!); i++) s = ev(s, [{ type: 'missionStageResolved', success: false, why: 'a setback', complication: `setback ${i + 1}` }]).state;
      expect(failsMission(s.duty.mission!)).toBe(true);
      if (stageNow(s)?.kind !== 'check') continue;
      const go = missionChoices(s)[0]!;
      const d = deps(many(4, 'It goes badly.'));
      const r = await playTurn(d, session(s), { kind: 'choice', choice: go });
      const failed = r.record.draft.applied.some((a) => a.event.type === 'missionStageResolved' && (a.event as { failMission?: boolean }).failMission === true);
      if (failed) return { d, r, world: 'Alderaan' };
    }
    throw new Error('no seed failed the mission (the setup, not the item)');
  };

  it('failed on a stage (failMission): the RESOLVED block says the mission has failed', { timeout: 120_000 }, async () => {
    const { d, r } = await playFailure();
    expect(r.session.state.duty.mission?.outcome).toBe('failure');
    const lines = resolvedLines(d);
    expect(lines.some((l) => /mission/i.test(l) && /(failed|failure)/i.test(l)), `RESOLVED carries no mission-failed line:\n${lines.join('\n')}`).toBe(true);
  });

  it('failed on a stage (failMission): the feed gets a notice and no stage choice stays', { timeout: 120_000 }, async () => {
    const { r } = await playFailure();
    const notices = r.record.draft.notices;
    expect(notices.some((n) => /(mission|duty|investigation)/i.test(n) && /(failed|failure)/i.test(n)), `no notice about the mission failing; notices: ${JSON.stringify(notices)}`).toBe(true);
    expect(r.record.choices.map((c) => c.label)).not.toContain(STALE.label);
  });

  /**
   * An investigation with a lead past the job (a follow-up to Corellia), at its last stage (the confrontation, a fight): the fight
   * is won through the pipeline, the mission is done and the character is sent straight on.
   */
  const playChained = async () => {
    let s = start(peaceKnight(), '/mission start investigation Alderaan');
    s = seeded(resolveTurn(REGISTRY, s, travel('Alderaan')).state, 'c1');
    s = ev(s, [{ type: 'missionLeadFound', lead: 'followUp', world: 'Corellia', why: 'the plot leads to Corellia' }], 'ai').state;
    expect(s.duty.mission!.followUp?.world).toBe('Corellia');
    // Every stage but the last is decided by the code's event (the last one is played).
    for (let i = 0; i < 40 && s.duty.mission!.current < s.duty.mission!.stages.length - 1; i++) s = ev(s, [{ type: 'missionStageResolved', success: true, why: 'x' }]).state;
    expect(stageNow(s)!.kind).toBe('fight');
    const first = s.duty.mission!.id;
    const d = deps(many(8, 'The last piece falls into place.'));
    let sess = session(strong(s));
    sess = (await playTurn(d, sess, { kind: 'choice', choice: missionChoices(sess.state)[0]! })).session;
    expect(sess.state.combat.active).not.toBeNull();
    const r = await playTurn(d, sess, { kind: 'beat', action: { action: 'resolve' }, label: 'Resolve to end' });
    expect(r.record.draft.applied.map((a) => a.event.type), 'the mission was chained this turn (the setup)').toContain('missionChained');
    return { d, r, first };
  };

  it('sent straight on (missionChained): the RESOLVED block says the mission is done and names the next world', { timeout: 120_000 }, async () => {
    const { d, r, first } = await playChained();
    const next = r.session.state.duty.mission!;
    expect(next.id).not.toBe(first);
    expect(next.targetWorld).toBe('Corellia');
    const lines = resolvedLines(d);
    const told = lines.filter((l) => /mission/i.test(l) && /(sent straight on|sent on|follow-?up|next mission|new mission)/i.test(l));
    expect(told, `RESOLVED carries no line about being sent straight on:\n${lines.join('\n')}`).not.toHaveLength(0);
    expect(told.some((l) => /Corellia/.test(l)), `the line names the next world (Corellia): ${told.join(' | ')}`).toBe(true);
  });

  it('sent straight on (missionChained): the feed gets a notice and the old stage choice is gone', { timeout: 120_000 }, async () => {
    const { r } = await playChained();
    const notices = r.record.draft.notices;
    expect(notices.some((n) => /(mission|duty|investigation)/i.test(n) && /(done|success|sent straight on|sent on|follow-?up)/i.test(n)), `no notice about the mission done and the next one; notices: ${JSON.stringify(notices)}`).toBe(true);
    expect(r.record.choices.map((c) => c.label)).not.toContain(STALE.label);
  });
});

// ---- item 2 ----

describe('item 2: a stage fight interrupted by the narrator never locks its stage (locked stages)', () => {
  const INTERRUPT = [
    { type: 'alarmRaised', why: 'the compound klaxon sounds' },
    { type: 'combatEnded', reason: 'interrupted', category: 'alarmOrAuthorities', why: 'the compound klaxon brings the garrison down on the yard' },
  ];
  /** A strong Knight on a strike at Ord Mantell, at its fight stage (as release.test.ts A1). */
  const atFightStage = (seed: string): GameState => {
    let s = start(peaceKnight(), '/mission start strike Ord Mantell');
    s = seeded(s, seed);
    s = resolveTurn(REGISTRY, s, travel('Ord Mantell')).state;
    s = ev(s, [{ type: 'missionStageResolved', success: true, why: 'in' }]).state;
    expect(stageNow(s)!.kind).toBe('fight');
    return strong(s);
  };
  /** "Go in" through the pipeline: the stage's fight is on (its fightId set by missionStageStarted). */
  const goneIn = async (d: ReturnType<typeof deps>, seed: string): Promise<Session> => {
    const s = atFightStage(seed);
    const go = missionChoices(s)[0]!;
    expect(go.label).toMatch(/^Go in/);
    const sess = (await playTurn(d, session(s), { kind: 'choice', choice: go })).session;
    expect(sess.state.combat.active, seed).not.toBeNull();
    expect(stageNow(sess.state)!.fightId).toBe(sess.state.combat.active!.id);
    return sess;
  };
  /** The narrator's interruption of the stage fight (alarmRaised + combatEnded interrupted in one reply). */
  const interrupted = (s: GameState): GameState => {
    const r = ev(s, INTERRUPT, 'ai');
    expect(r.rejected.map((x) => x.reason)).toEqual([]);
    expect(r.state.combat.active).toBeNull();
    expect(r.state.combat.last?.outcome).toBe('interrupted');
    return r.state;
  };
  /** The substitute fight against the guards the alarm brought (begun before the code's next look at the stage). */
  const substitute = (s: GameState): GameState => {
    const r = ev(s, [{ type: 'fightBegun', fromPending: false, opponentRefs: [], minionGroups: [{ kind: 'thug', count: 2 }], stakes: 'serious', terrainTags: [] }]);
    expect(r.rejected.map((x) => x.reason)).toEqual([]);
    expect(r.state.combat.active).not.toBeNull();
    return r.state;
  };
  /** The invariant: on site, no outcome, nothing being fought: the code offers a way on. */
  const waitingWithNoChoice = (s: GameState): boolean => {
    const m = s.duty.mission;
    const quiet = !s.combat.active && !s.combat.pending && !s.battles.active && !s.battles.ground && !s.battles.planning;
    return !!m && s.duty.status === 'mission' && m.phase === 'onSite' && m.outcome === null && quiet && missionChoices(s).length === 0;
  };

  it('interrupted, then a substitute fight won: the stage is decided (not "stage 2 of 4" for ever)', { timeout: 120_000 }, async () => {
    const d = deps(many(20, 'The fight is told.'));
    let sess = await goneIn(d, 'r1');
    const before = { current: sess.state.duty.mission!.current, progress: stageNow(sess.state)!.progress, harder: stageNow(sess.state)!.harder, stageFight: stageNow(sess.state)!.fightId };
    sess = { ...sess, state: substitute(interrupted(sess.state)) };
    const r = await playTurn(d, sess, { kind: 'beat', action: { action: 'resolve' }, label: 'Resolve to end' });
    sess = r.session;
    expect(sess.state.combat.active).toBeNull();
    expect(sess.state.combat.last?.outcome, 'the substitute fight is won (the setup)').toBe('won');
    expect(sess.state.combat.last?.id).not.toBe(before.stageFight);
    // One more quiet turn, so the code has had every chance to look at the stage.
    sess = (await playTurn(d, sess, { kind: 'choice', choice: { label: 'Wait', intent: { actionType: 'rest' } } })).session;
    const m = sess.state.duty.mission;
    expect(m, 'still on the mission (a won fight does not end it)').not.toBeNull();
    const st = m!.stages[before.current]!;
    expect(m!.stages.every((x) => x.fightId === null), `the stage still waits on fight ${String(st.fightId)}, which ended (combat.last is ${String(sess.state.combat.last?.id)})`).toBe(true);
    const decided = m!.current > before.current || st.progress > before.progress || st.harder > before.harder || m!.outcome !== null;
    expect(decided, 'the stage was resolved one way or the other').toBe(true);
    expect(waitingWithNoChoice(sess.state), 'the mission offers a way on').toBe(false);
  });

  it('interrupted, no substitute: the turn of the interruption offers a choice that can resolve the stage', { timeout: 120_000 }, async () => {
    // Through the pipeline: the narrator's reply to a beat carries the alarm and the interruption.
    const d = deps([{ data: narration('You go in.') }, { data: narration('A klaxon cuts across the yard and the garrison pours out.', INTERRUPT) }, ...many(6)]);
    let sess = await goneIn(d, 'r2');
    const r = await playTurn(d, sess, { kind: 'beat', action: { action: 'narrate' } as never, label: 'narrate' });
    sess = r.session;
    expect(r.record.rejected.map((x) => x.reason).filter((x) => /combatEnded|alarmRaised/.test(x)), 'the interruption was applied (the setup)').toEqual([]);
    expect(sess.state.combat.active, 'the fight was interrupted (the setup)').toBeNull();
    expect(sess.state.combat.last?.outcome).toBe('interrupted');
    expect(waitingWithNoChoice(sess.state), 'on site, nothing being fought, and the code offers no choice for the stage').toBe(false);
    expect(r.record.choices.some((c) => /^Go in/.test(c.label)), `choices: ${r.record.choices.map((c) => c.label).join(' | ')}`).toBe(true);
  });

  it('guard: interrupted, no substitute: on the next turn missionChoices offers "Go in" again', { timeout: 120_000 }, async () => {
    const d = deps(many(8));
    let sess = await goneIn(d, 'r3');
    sess = { ...sess, state: interrupted(sess.state) };
    sess = (await playTurn(d, sess, { kind: 'choice', choice: { label: 'Wait', intent: { actionType: 'rest' } } })).session;
    expect(sess.state.duty.mission, 'still on the mission').not.toBeNull();
    expect(stageNow(sess.state)!.fightId).toBeNull();
    expect(missionChoices(sess.state).some((c) => /^Go in/.test(c.label)), missionChoices(sess.state).map((c) => c.label).join(' | ')).toBe(true);
  });

  it('the invariant over seeds: on site with no outcome and nothing being fought, the mission always offers a choice', { timeout: 120_000 }, async () => {
    const broken: string[] = [];
    for (const seed of ['i1', 'i2', 'i3', 'i4']) {
      const d = deps(many(30, 'The fight is told.'));
      let sess = await goneIn(d, seed);
      const check = (step: string) => {
        if (waitingWithNoChoice(sess.state)) broken.push(`${seed} ${step}: stage ${sess.state.duty.mission!.current + 1} of ${sess.state.duty.mission!.stages.length} waits on fight ${String(stageNow(sess.state)!.fightId)}`);
      };
      sess = { ...sess, state: substitute(interrupted(sess.state)) };
      sess = (await playTurn(d, sess, { kind: 'beat', action: { action: 'resolve' }, label: 'Resolve to end' })).session;
      check('after the substitute fight');
      for (let turn = 1; turn <= 3 && sess.state.duty.mission && !sess.state.combat.active; turn++) {
        sess = (await playTurn(d, sess, { kind: 'choice', choice: { label: 'Wait', intent: { actionType: 'rest' } } })).session;
        check(`${turn} turn(s) later`);
      }
    }
    expect(broken, broken.join('\n')).toEqual([]);
  });
});
