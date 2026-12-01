// M3 step 6: train / sleep / rest turns through the pipeline (one time writer, XP and meters), an
// unknown activity, the choice fast path for training, the action input, and the schema size cap.
import { TEST_YEAR } from '../support/dates';
import { describe, expect, it } from 'vitest';
import { createModelRouter, type QuotaState } from '../../src/ai/fallback';
import { createFixtureProvider, type FixtureStep } from '../../src/ai/fixtureProvider';
import { toGeminiSchema } from '../../src/ai/jsonSchema';
import { SCHEMA_SIZE_CAP_CHARS } from '../../src/ai/models.config';
import { composeNarrativeSchema } from '../../src/ai/schemas/compose';
import { defaultSettings, type Settings } from '../../src/ai/settings';
import { EMPTY_USAGE_LOG, type UsageLog } from '../../src/ai/usage';
import { absDayFromDate } from '../../src/engine/calendar';
import { xpForLevel } from '../../src/engine/curve';
import { loadEnvelope } from '../../src/persist/envelope';
import { AUTOSAVE_SLOT, createMemoryStorage } from '../../src/persist/storage';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { playTurn, type Session, type TurnDeps } from '../../src/turn/pipeline';
import type { TurnInput } from '../../src/turn/record';
import narrativeInvestigate from '../fixtures/ai/narrative-investigate.json';

const START = absDayFromDate({ year: TEST_YEAR, month: 1, day: 1 });
const narrative = (events: unknown[] = []) => ({ ...narrativeInvestigate, events });

function setup(steps: FixtureStep[]) {
  const provider = createFixtureProvider(steps);
  const storage = createMemoryStorage();
  const store = { quota: {} as QuotaState, usage: EMPTY_USAGE_LOG as UsageLog };
  const getSettings = (): Settings => ({ ...defaultSettings(), apiKey: 'k'.repeat(30) });
  const router = createModelRouter({
    getLists: () => getSettings().modelLists,
    getLimits: () => getSettings().limits,
    getUsage: () => store.usage,
    getQuota: () => store.quota,
    setQuota: (q) => (store.quota = q),
    now: () => 0,
  });
  let ms = Date.UTC(2026, 10, 17);
  const deps: TurnDeps = { registry: REGISTRY, provider, router, storage, getSettings, wallClock: () => ({ ms: (ms += 1000), iso: new Date(ms).toISOString() }) };
  return { provider, deps, storage };
}

function session(overrides: Partial<GameState> = {}): Session {
  const state = createInitialState<GameState>(REGISTRY, {
    campaignId: 'c1',
    branchId: 'b1',
    seed: 'train',
    start: { day: START, second: 8 * 3600 },
    character: { name: 'Kael', birthDay: START - 16 * 368, path: 'jedi', archetype: 'jediGuardian', mainFormId: 'shiiCho', secondFormId: 'soresu', trainingStartAge: 4, focusWeights: { shiiCho: 0.5, forceControl: 0.1 } },
    startingXp: { shiiCho: xpForLevel(30), forceControl: xpForLevel(22), forceSense: xpForLevel(20) },
    // A Padawan's starting E from Order sparring (character-creation §2): ceiling 40.
    startingE: { shiiCho: { E: 15, eSpar: 15 } },
    rank: 'padawan',
  });
  return { state: { ...state, ...overrides }, history: [], campaign: { campaignId: 'c1', name: 'Kael', createdAt: 'x', lastPlayedAt: 'x' } };
}

const action = (intent: Record<string, unknown>, label = 'Train'): TurnInput => ({
  kind: 'action',
  label,
  intent: { targets: [], references: [], unknownNames: [], ...intent } as never,
});

describe('training turns', () => {
  it('a train action: one narrative call, XP and meters from computeXp, the clock advanced once (no timeElapsed)', async () => {
    const { deps, provider } = setup([{ callType: 'narrative', data: narrative([{ type: 'timeElapsed', seconds: 600, reason: 'x' }]) }]);
    const s0 = session();
    const { session: s1, record } = await playTurn(deps, s0, action({ actionType: 'train', skillId: 'shiiCho', activity: { activityId: 'shiiChoBasics' }, requestedSpan: { amount: 2, unit: 'hours' } }));
    expect(provider.calls.map((c) => c.opts.callType)).toEqual(['narrative']);
    expect(record.draft.training?.ok).toBe(true);
    expect(s1.state.progression.skills['shiiCho']!.xp).toBeGreaterThan(s0.state.progression.skills['shiiCho']!.xp);
    expect(s1.state.progression.skills['strength']?.xp ?? 0).toBeGreaterThan(0);
    expect(s1.state.health.meters.p).toBeGreaterThan(0);
    expect(s1.state.clock.now.second).toBe(10 * 3600);
    // One time writer (D-30): the draft advanced time, so the AI's timeElapsed is refused.
    expect(JSON.stringify(provider.calls[0]!.opts.wireSchema)).not.toContain('timeElapsed');
    expect(record.rejected.some((r) => /timeElapsed/.test(r.reason))).toBe(true);
    const sent = provider.calls[0]!.messages.at(-1)!.text;
    expect(sent).toContain('Training: Shii-Cho basics, 2 hours');
    expect(sent).toContain('VALID SKILLS: strength');
    expect(sent).toContain('Skills by tier: Shii-Cho Apprentice');
  });

  it('an unknown activity is refused with a reason; nothing is trained and the draft advances no time', async () => {
    const { deps, provider } = setup([{ callType: 'narrative', data: narrative([{ type: 'timeElapsed', seconds: 600, reason: 'x' }]) }]);
    const s0 = session();
    const { session: s1, record } = await playTurn(deps, s0, action({ actionType: 'train', activity: { activityId: 'saberDance' } }));
    expect(record.draft.training).toEqual({ ok: false, activityId: 'saberDance', reason: 'unknown activity "saberDance" (no nearby activity is used)' });
    expect(s1.state.progression.skills).toEqual(s0.state.progression.skills);
    expect(record.draft.timeAdvanced).toBeNull();
    expect(JSON.stringify(provider.calls[0]!.opts.wireSchema)).toContain('timeElapsed');
    expect(s1.state.clock.now.second).toBe(8 * 3600 + 600);
    expect(provider.calls[0]!.messages.at(-1)!.text).toContain('Training refused by the engine');
  });

  // Alone (m9-playtest5b item 2: a Padawan's master teaches a session with no teacher named, never the solo rate): a Knight, no master.
  const alone = (): Session => {
    const x = session();
    return { ...x, state: { ...x.state, ranks: { ...x.state.ranks, rank: 'knight' } } };
  };
  it('a form never trained can be started by self-study: solo, a lower drill rating, self-taught (D-126)', async () => {
    const { deps } = setup([{ callType: 'narrative', data: narrative() }]);
    const { session: s1, record } = await playTurn(deps, alone(), action({ actionType: 'train', activity: { activityId: 'ataruBasics' } }));
    const t = record.draft.training;
    expect(t?.ok).toBe(true);
    if (!t?.ok) return;
    expect(t.card.instruction.mode).toBe('solo');
    expect(t.card.notes.some((n) => n.startsWith('self-study'))).toBe(true);
    expect(s1.state.progression.selfTaught).toEqual(['ataru']);
  });

  it('a locked activity is still refused (Juyo is not known and has no self-study)', async () => {
    const { deps } = setup([{ callType: 'narrative', data: narrative() }]);
    const { record } = await playTurn(deps, alone(), action({ actionType: 'train', activity: { activityId: 'juyoVaapadBasics' } }));
    expect(record.draft.training).toMatchObject({ ok: false });
  });

  it('sleep: 8 hours resets the meters; rest recovers at the rest rates', async () => {
    const tired = session();
    const st = { ...tired.state, health: { ...tired.state.health, meters: { p: 4, m: 3, f: 1 } } };
    const { deps } = setup([
      { callType: 'narrative', data: narrative() },
      { callType: 'narrative', data: narrative() },
    ]);
    const rested = await playTurn(deps, { ...tired, state: st }, action({ actionType: 'rest', requestedSpan: { amount: 1, unit: 'hours' } }, 'Rest'));
    expect(rested.session.state.health.meters).toEqual({ p: 3.25, m: 2, f: 0 });
    const slept = await playTurn(deps, rested.session, action({ actionType: 'sleep', requestedSpan: { amount: 8, unit: 'hours' } }, 'Sleep'));
    expect(slept.session.state.health.meters).toEqual({ p: 0, m: 0, f: 0 });
    expect(slept.record.draft.applied.some((a) => a.event.type === 'sleepCompleted')).toBe(true);
  });

  it('a train choice expands to the skill default activity for 1 hour (no intent call)', async () => {
    const { deps, provider } = setup([{ callType: 'narrative', data: narrative() }]);
    const choice = { label: 'Practice levitation', intent: { actionType: 'train' as const, skillId: 'forceControl' } };
    const { record, session: s1 } = await playTurn(deps, session(), { kind: 'choice', choice });
    expect(provider.calls).toHaveLength(1);
    expect(record.draft.training).toMatchObject({ ok: true, card: { activityId: 'forceControlDrill', hours: 1, primaries: ['forceControl'] } });
    expect(s1.state.health.meters.f).toBeGreaterThan(0);
  });

  it('an invalid action intent fails before any call', async () => {
    const { deps, provider } = setup([]);
    await expect(playTurn(deps, session(), { kind: 'action', label: 'x', intent: { actionType: 'dance' } as never })).rejects.toThrow(/invalid action/);
    expect(provider.calls).toHaveLength(0);
  });
});

describe('a 2 h Shii-Cho session reaches the save (play-test fix)', () => {
  it('adds the card XP to the saved progression and the card shows the new totals', async () => {
    const { deps, storage } = setup([{ callType: 'narrative', data: narrative() }]);
    const s0 = session();
    const before = s0.state.progression.skills['shiiCho']!.xp;
    const { record } = await playTurn(deps, s0, action({ actionType: 'train', skillId: 'shiiCho', activity: { activityId: 'shiiChoBasics' }, requestedSpan: { amount: 2, unit: 'hours' } }));
    const saved = loadEnvelope<GameState>(REGISTRY, await storage.loadSnapshot(AUTOSAVE_SLOT));
    expect(saved.ok).toBe(true);
    if (!saved.ok || !record.draft.training?.ok) throw new Error('no save or no training');
    const card = record.draft.training.card;
    const added = saved.state.progression.skills['shiiCho']!.xp - before;
    // Reported in the play-test notes: the amount this seeded session adds.
    console.info(`2 h Shii-Cho basics: +${added.toFixed(2)} XP to Shii-Cho (card ${card.credited['shiiCho']}), total ${card.totals['shiiCho']?.xp} / ${card.totals['shiiCho']?.nextXp}`);
    expect(added).toBeGreaterThan(1);
    expect(added).toBeCloseTo(card.credited['shiiCho']!, 2);
    expect(card.totals['shiiCho']!.level).toBe(30);
    expect(card.totals['shiiCho']!.nextXp).toBeGreaterThan(card.totals['shiiCho']!.xp);
    for (const sk of ['strength', 'agility', 'endurance']) expect(saved.state.progression.skills[sk]!.xp).toBeGreaterThan(0);
  });
});

describe('schema size cap with the M3 events', () => {
  it('the largest narrative schema (pending beats, timeElapsed allowed) stays under the cap', () => {
    const s = session().state;
    const withBeat = { ...s, progression: { ...s.progression, tierBeatsPending: [{ id: 'beat:1', skillId: 'shiiCho', tier: 41, day: START }] } };
    const schemas = composeNarrativeSchema(REGISTRY, withBeat, { timeAdvancedByDraft: false });
    const json = JSON.stringify(toGeminiSchema(schemas.wire));
    expect(json).toContain('milestoneBeatAcknowledged');
    expect(json).toContain('emotionalEvent');
    expect(json.length).toBeLessThan(SCHEMA_SIZE_CAP_CHARS);
  });
});
