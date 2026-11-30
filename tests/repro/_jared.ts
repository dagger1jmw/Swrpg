// Shared setup for the repro tests: the player's character from /home/claude/fable/evidence (Jared Wright, Human Jedi
// Initiate, Temple-raised, 3,661 BBY at age 7, exceptional combat / Force / physical, prodigy mind with the talent limit
// ignored, Jedi Guardian), created through createCampaign exactly as the creation screen does. No src/ changes.
import { createModelRouter, type QuotaState } from '../../src/ai/fallback';
import { createFixtureProvider, type FixtureStep } from '../../src/ai/fixtureProvider';
import { defaultSettings, type Settings } from '../../src/ai/settings';
import { EMPTY_USAGE_LOG, type UsageLog } from '../../src/ai/usage';
import { createMemoryStorage } from '../../src/persist/storage';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createCampaign, type NewCampaignInput } from '../../src/turn/campaign';
import type { Session, TurnDeps } from '../../src/turn/pipeline';

export const JARED_INPUT: NewCampaignInput = {
  name: 'Jared Wright',
  // Screenshot 5cdd53b2: "Day 17 of Month 3, 3,661 BBY: Jared Wright turns 8."
  birthDate: { year: -3669, month: 3, day: 17 },
  startDate: { year: -3661, month: 1, day: 1 },
  startSecond: 7 * 3600,
  creation: {
    speciesId: 'human',
    path: 'jedi',
    archetype: 'jediGuardian',
    rank: 'initiate',
    trainingStartAge: 5,
    talents: { combat: 'exceptional', force: 'exceptional', physical: 'exceptional', mind: 'prodigy' },
    dominantHand: 'right',
    ignoreTalentLimit: true,
  },
  traits: { origin: 'templeRaised', temperament: 'curious', scarOrTie: 'lostFamily', fourth: 'firstKill' },
};

export async function jared(campaignId = 'jared'): Promise<Session> {
  return createCampaign(REGISTRY, createMemoryStorage(), JARED_INPUT, { campaignId, branchId: 'b1' }, 'x');
}

/** A fellow initiate, introduced the way the narrator introduces one. */
export function withKalo(state: GameState): { state: GameState; kalo: string } {
  const r = applyEvents(REGISTRY, state, [{ type: 'npcIntroduced', name: 'Kalo', species: 'human', faction: 'jediOrder', role: 'initiate', ageApprox: 8, description: 'a fellow initiate of the same clan' }], { source: 'ai' });
  if (r.rejected.length) throw new Error(r.rejected.map((x) => x.reason).join('; '));
  const kalo = Object.values(r.state.npcs.byId).find((n) => n.name === 'Kalo')!.id;
  return { state: r.state, kalo };
}

export function deps(steps: FixtureStep[]) {
  const provider = createFixtureProvider(steps);
  const storage = createMemoryStorage();
  const store = { quota: {} as QuotaState, usage: EMPTY_USAGE_LOG as UsageLog };
  const getSettings = (): Settings => ({ ...defaultSettings(), apiKey: 'k'.repeat(30) });
  const router = createModelRouter({ getLists: () => getSettings().modelLists, getLimits: () => getSettings().limits, getUsage: () => store.usage, getQuota: () => store.quota, setQuota: (q) => (store.quota = q), now: () => 0 });
  let ms = Date.UTC(2026, 10, 28);
  const d: TurnDeps = { registry: REGISTRY, provider, router, storage, getSettings, wallClock: () => ({ ms: (ms += 1000), iso: new Date(ms).toISOString() }) };
  return { provider, deps: d };
}

export const narrative = (text: string, events: unknown[] = [], extra: Record<string, unknown> = {}) => ({
  callType: 'narrative' as const,
  data: { narrative: text, choices: [{ label: 'Go on', intent: { actionType: 'other' } }, { label: 'Wait', intent: { actionType: 'other' } }], scene: { moodTags: ['calm'] }, events, ...extra },
});
