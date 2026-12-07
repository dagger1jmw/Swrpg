// m9-overnight-followup 5 (Jared, 7 Dec 2026; D-735): the narrator moving the player on a world, through the real pipeline with a scripted
// narrator. A move in the prose with no location event is caught and retried with the correction; the retry's event moves the stored place
// (the header follows it), and a far move adds its travel time. These are the report's sample scenes.
import { describe, expect, it } from 'vitest';
import { createModelRouter, type QuotaState } from '../../src/ai/fallback';
import { createFixtureProvider, type FixtureStep } from '../../src/ai/fixtureProvider';
import { defaultSettings, type Settings } from '../../src/ai/settings';
import { EMPTY_USAGE_LOG, type UsageLog } from '../../src/ai/usage';
import { LOCAL_TRAVEL } from '../../src/data/entities.config';
import { absDayFromDate } from '../../src/engine/calendar';
import { createMemoryStorage } from '../../src/persist/storage';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { playTurn, type Session, type TurnDeps } from '../../src/turn/pipeline';
import { TEST_YEAR } from '../support/dates';

const START = absDayFromDate({ year: TEST_YEAR, month: 1, day: 1 });
const reply = (narrative: string, events: unknown[] = []) => ({ narrative, choices: [{ label: 'Look around', intent: { actionType: 'other' } }, { label: 'Wait', intent: { actionType: 'rest' } }], scene: { moodTags: ['quiet'] }, events });

function setup(steps: FixtureStep[]) {
  const provider = createFixtureProvider(steps);
  const store = { quota: {} as QuotaState, usage: EMPTY_USAGE_LOG as UsageLog };
  const getSettings = (): Settings => ({ ...defaultSettings(), apiKey: 'k'.repeat(30) });
  const router = createModelRouter({ getLists: () => getSettings().modelLists, getLimits: () => getSettings().limits, getUsage: () => store.usage, getQuota: () => store.quota, setQuota: (q) => (store.quota = q), now: () => 0 });
  let ms = Date.UTC(2026, 11, 7);
  const deps: TurnDeps = { registry: REGISTRY, provider, router, storage: createMemoryStorage(), getSettings, wallClock: () => ({ ms: (ms += 1000), iso: new Date(ms).toISOString() }) };
  return { provider, deps };
}

/** A Knight in the Jedi Temple, in the Temple District of Galactic City on Coruscant; the lower levels and the Senate District known. */
function session(): { s: Session; ids: Record<string, string> } {
  let state = createInitialState<GameState>(REGISTRY, {
    campaignId: 'mv',
    branchId: 'b1',
    seed: 'mv',
    start: { day: START, second: 9 * 3600 },
    character: { name: 'Kael', birthDay: START - 30 * 368, path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    rank: 'knight',
  });
  const ids: Record<string, string> = {};
  const intro = (key: string, name: string, kind: string, parent?: string, moveHere = false): void => {
    state = applyEvents(REGISTRY, state, [{ type: 'locationIntroduced', name, kind, region: 'Coruscant', description: '', moveHere, ...(parent ? { parentRef: ids[parent] } : {}) }], { source: 'engine' }).state;
    ids[key] = Object.values(state.locations.byId).find((l) => l.name === name)!.id;
  };
  intro('world', 'Coruscant', 'planet');
  intro('city', 'Galactic City', 'city', 'world');
  intro('temple', 'Temple District', 'district', 'city');
  intro('senate', 'Senate District', 'district', 'city');
  intro('hall', 'Jedi Temple', 'building', 'temple', true);
  return { s: { state, history: [], campaign: { campaignId: 'mv', name: 'Kael', createdAt: 'x', lastPlayedAt: 'x' } }, ids };
}

const header = (s: GameState): string => s.locations.byId[s.locations.currentId!]!.name;
const secs = (s: GameState): number => s.clock.now.day * 86_400 + s.clock.now.second;
const choice = { kind: 'choice', choice: { label: 'Go on', intent: { actionType: 'other' } } } as const;

describe('5: a move on the world needs its location event; the header follows it', () => {
  it('scene 1: "down to the lower levels" with no event is retried; the retry\'s event moves the header, with the way across the city', async () => {
    const { s, ids } = session();
    const prose = 'You make your way down to the lower levels, where the air turns thick and the light fails.';
    const { deps, provider } = setup([
      { callType: 'narrative', data: reply(prose) },
      { callType: 'narrative', data: reply(prose, [{ type: 'locationIntroduced', key: 'tmp:low', name: 'the lower levels', kind: 'district', region: 'Coruscant', parentRef: ids['city'], description: 'The undercity', moveHere: true }]) },
    ]);
    expect(header(s.state)).toBe('Jedi Temple');
    const t0 = secs(s.state);
    const r = await playTurn(deps, s, choice);
    expect(provider.calls.filter((c) => c.opts.callType === 'narrative').length).toBe(2);
    // The engine log names the check and the retry.
    expect(JSON.stringify(r.record)).toMatch(/moveNotStored/);
    expect(header(r.session.state)).toBe('the lower levels');
    expect(secs(r.session.state) - t0).toBeGreaterThanOrEqual(LOCAL_TRAVEL.district);
  });

  it('scene 2: boarding a freighter in the hangar, told with its event, is a move and not a departure (no retry)', async () => {
    const { s, ids } = session();
    const prose = 'You board the freighter waiting in the Temple hangar and settle into the cockpit.';
    const { deps, provider } = setup([{ callType: 'narrative', data: reply(prose, [{ type: 'locationIntroduced', key: 'tmp:ship', name: 'the freighter Dawn Runner', kind: 'ship', region: 'Coruscant', parentRef: ids['temple'], description: '', moveHere: true }]) }]);
    const r = await playTurn(deps, s, choice);
    expect(provider.calls.filter((c) => c.opts.callType === 'narrative').length).toBe(1);
    expect(header(r.session.state)).toBe('the freighter Dawn Runner');
  });

  it('scene 3: into a building in another district: the move and its 30 minutes; a move to another world stays refused', async () => {
    const { s, ids } = session();
    const { deps } = setup([{ callType: 'narrative', data: reply('You enter the Senate Building as the session opens.', [{ type: 'locationIntroduced', key: 'tmp:sen', name: 'Senate Building', kind: 'building', region: 'Coruscant', parentRef: ids['senate'], description: '', moveHere: true }]) }]);
    const t0 = secs(s.state);
    const r = await playTurn(deps, s, choice);
    expect(header(r.session.state)).toBe('Senate Building');
    expect(secs(r.session.state) - t0).toBeGreaterThanOrEqual(LOCAL_TRAVEL.district);
    const { deps: d2 } = setup([{ callType: 'narrative', data: reply('You stride into the market.', [{ type: 'locationIntroduced', key: 'tmp:t', name: 'Tatooine', kind: 'planet', region: 'Outer Rim Territories', description: '', moveHere: true }]) }]);
    const r2 = await playTurn(d2, s, choice);
    expect(header(r2.session.state)).toBe('Jedi Temple');
  });
});
