// m9-fix-backstory (D-586): the Backstory field and the "Suggest from my backstory" button. The button's logic is
// suggestTraitsFromBackstory (the UI only shows its answer): an empty Backstory, a stubbed model reply, and failed calls. Then the
// Backstory on the character: saved, sent to the narrator, exported, and an older save without it still loads.
import { describe, expect, it } from 'vitest';
import { createFixtureProvider } from '../../src/ai/fixtureProvider';
import { makeEstimator } from '../../src/ai/tokenRatio';
import { BACKSTORY_MAX, TRAIT_BY_ID } from '../../src/data/traits';
import type { TraitContext } from '../../src/features/traits/selectors';
import { exportCampaign, parseImport } from '../../src/persist/exportImport';
import { loadEnvelope, makeEnvelope } from '../../src/persist/envelope';
import { createMemoryStorage } from '../../src/persist/storage';
import { REGISTRY } from '../../src/state/registry';
import { EMPTY_BACKSTORY_MESSAGE, NO_CONTEXT_MESSAGE, suggestTraitsFromBackstory } from '../../src/turn/backstorySuggest';
import { createCampaign, validateNewCampaign, type NewCampaignInput } from '../../src/turn/campaign';
import { stateBlock, worldBlock } from '../../src/turn/context';

const jediCtx = (o: Partial<TraitContext> = {}): TraitContext => ({ path: 'jedi', speciesId: 'human', archetype: 'jediGuardian', birthYear: -3685, startYear: -3661, trainingStartAge: 4, ...o });
const router = { choose: () => ({ model: 'test-model' }) } as unknown as Parameters<typeof suggestTraitsFromBackstory>[0]['router'];
const BACKSTORY = 'Found at three on Coruscant and raised in the Temple. Quiet, slow to anger. Her crechemate Dace beat her at every trial, and she has never let it go.';
const reply = (o: Record<string, { id: string; why: string }> = {}) => ({
  origin: { id: 'templeRaised', why: 'Raised in the Temple from age three.' },
  temperament: { id: 'patient', why: 'Slow to anger.' },
  scarOrTie: { id: 'rival', why: 'Dace, her crechemate rival.' },
  fourth: { id: '', why: '' },
  mentorField: { id: '', why: '' },
  ...o,
});

function jediInput(o: Partial<NewCampaignInput> = {}): NewCampaignInput {
  return {
    name: 'Tal Ressan',
    birthDate: { year: -3685, month: 1, day: 1 },
    startDate: { year: -3661, month: 1, day: 1 },
    startSecond: 7 * 3600,
    creation: { speciesId: 'human', path: 'jedi', archetype: 'jediGuardian', rank: 'knight', trainingStartAge: 4, talents: {}, dominantHand: 'right' },
    traits: { origin: 'templeRaised', temperament: 'patient', scarOrTie: 'rival' },
    formative: 'declined',
    ...o,
  };
}

describe('"Suggest from my backstory" (the button)', () => {
  it('with an empty Backstory: "Write a backstory first", and no model call', async () => {
    const provider = createFixtureProvider([]);
    for (const text of ['', '   \n ']) {
      const r = await suggestTraitsFromBackstory({ provider, router }, text, jediCtx());
      expect(r).toEqual({ ok: false, message: EMPTY_BACKSTORY_MESSAGE });
    }
    expect(provider.calls).toHaveLength(0);
  });

  it('with an unfinished form above: says so (the old button returned silently here)', async () => {
    const provider = createFixtureProvider([]);
    expect(await suggestTraitsFromBackstory({ provider, router }, BACKSTORY, null)).toEqual({ ok: false, message: NO_CONTEXT_MESSAGE });
    expect(provider.calls).toHaveLength(0);
  });

  it('with a Backstory: one ooc call that carries the Backstory; fills the trait slots with a line on why each was picked', async () => {
    const provider = createFixtureProvider([{ callType: 'ooc', data: reply() }]);
    const used: string[] = [];
    const r = await suggestTraitsFromBackstory({ provider, router, recordCall: (m) => used.push(m) }, BACKSTORY, jediCtx());
    expect(provider.calls).toHaveLength(1);
    expect(provider.calls[0]!.messages[0]!.text).toContain('crechemate Dace');
    expect(provider.calls[0]!.opts.system).toContain('templeRaised');
    expect(used).toEqual(['test-model']);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.picks).toEqual({ origin: 'templeRaised', temperament: 'patient', scarOrTie: 'rival', fourth: '' });
    const n = (id: string): string => TRAIT_BY_ID.get(id)!.name;
    expect(r.reasons).toEqual([`Origin: ${n('templeRaised')}. Raised in the Temple from age three.`, `Temperament: ${n('patient')}. Slow to anger.`, `Scar or tie: ${n('rival')}. Dace, her crechemate rival.`]);
    expect(r.skipped).toEqual([]);
    // Only trait slots: never a stat or anything outside the trait choices.
    expect(Object.keys(r.picks).every((k) => ['origin', 'temperament', 'scarOrTie', 'fourth', 'mentorField'].includes(k))).toBe(true);
  });

  it('keeps only open picks: a closed or wrong-slot trait is reported and left as it was; the mentor field only with the outside mentor', async () => {
    const sith = jediCtx({ path: 'sith', archetype: 'sithWarrior', trainingStartAge: 10 });
    const provider = createFixtureProvider([
      { data: reply({ origin: { id: 'templeRaised', why: 'x' }, temperament: { id: 'rival', why: 'x' }, scarOrTie: { id: 'outsideMentor', why: 'An old pilot taught me.' }, mentorField: { id: 'piloting', why: 'He flew freighters.' } }) },
    ]);
    const r = await suggestTraitsFromBackstory({ provider, router }, 'An old freighter pilot taught me.', sith);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.picks.origin).toBeUndefined();
    expect(r.picks.temperament).toBeUndefined();
    expect(r.skipped.length).toBe(2);
    if (r.picks.scarOrTie === 'outsideMentor') expect(r.picks.mentorField).toBe('piloting');
  });

  it('a contradicting or repeated fourth is dropped', async () => {
    const provider = createFixtureProvider([{ data: reply({ temperament: { id: 'patient', why: 'x' }, fourth: { id: 'hotHeaded', why: 'y' } }) }]);
    const r = await suggestTraitsFromBackstory({ provider, router }, BACKSTORY, jediCtx());
    expect(r.ok && r.picks.fourth).toBeFalsy();
    expect(r.ok && r.skipped.some((s) => s.startsWith('Fourth:'))).toBe(true);
  });

  it('a failed call always answers with the reason: no API key, network, a bad reply', async () => {
    const cases: [Parameters<typeof createFixtureProvider>[0][number], RegExp][] = [
      [{ error: { kind: 'noKey', message: 'No Gemini API key is set.' } }, /no Gemini API key/],
      [{ error: { kind: 'network', message: 'Network error: Failed to fetch' } }, /network problem.*Failed to fetch/],
      [{ error: { kind: 'timeout', message: 'No reply within 90 s.' } }, /network problem/],
      [{ rawText: 'not json' }, /reply could not be read/],
      [{ data: { origin: 'templeRaised' } }, /reply could not be read/],
    ];
    for (const [step, re] of cases) {
      const r = await suggestTraitsFromBackstory({ provider: createFixtureProvider([step]), router }, BACKSTORY, jediCtx());
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toMatch(re);
    }
  });

  it('a reply with no open trait at all is an error, not a silent no-op', async () => {
    const provider = createFixtureProvider([{ data: reply({ origin: { id: 'nope', why: '' }, temperament: { id: 'nope', why: '' }, scarOrTie: { id: 'nope', why: '' } }) }]);
    const r = await suggestTraitsFromBackstory({ provider, router }, BACKSTORY, jediCtx());
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/no trait open/);
  });
});

describe('the Backstory on the character', () => {
  it('is saved on the character, separate from the premise, and sent to the narrator as the character history', async () => {
    const storage = createMemoryStorage();
    const s = await createCampaign(REGISTRY, storage, jediInput({ backstory: `  ${BACKSTORY}  `, premise: 'The morning the blockade news arrives.' }), { campaignId: 'c1', branchId: 'b1' }, '2026-11-28T00:00:00.000Z');
    expect(s.state.character.backstory).toBe(BACKSTORY);
    expect(s.campaign.premise).toBe('The morning the blockade news arrives.');
    const est = makeEstimator(4);
    expect(worldBlock(s.state, est).text).toContain(`Character history (the player's backstory; treat as true): ${BACKSTORY}`);
    expect(stateBlock(s.state, est).text).toContain('crechemate Dace');
  });

  it('is in the campaign export and comes back on import', async () => {
    const storage = createMemoryStorage();
    await createCampaign(REGISTRY, storage, jediInput({ backstory: BACKSTORY }), { campaignId: 'c2', branchId: 'b2' }, '2026-11-28T00:00:00.000Z');
    const file = await exportCampaign(REGISTRY, storage, '2026-11-28T00:00:00.000Z');
    expect(file && 'envelope' in file).toBe(true);
    const parsed = parseImport(REGISTRY, JSON.parse(JSON.stringify(file)));
    expect(parsed.ok && parsed.state.character.backstory).toBe(BACKSTORY);
  });

  it('blank: no field, no narrator line; too long: refused at Begin', async () => {
    const s = await createCampaign(REGISTRY, createMemoryStorage(), jediInput({ backstory: '   ' }), { campaignId: 'c3', branchId: 'b3' }, '2026-11-28T00:00:00.000Z');
    expect('backstory' in s.state.character).toBe(false);
    expect(worldBlock(s.state, makeEstimator(4)).text).not.toContain('Character history');
    expect(validateNewCampaign(jediInput({ backstory: 'x'.repeat(BACKSTORY_MAX + 1) }))).toContain(`The backstory must be at most ${BACKSTORY_MAX} characters.`);
  });

  it('an older save without a Backstory still loads', async () => {
    const s = await createCampaign(REGISTRY, createMemoryStorage(), jediInput({ backstory: BACKSTORY }), { campaignId: 'c4', branchId: 'b4' }, '2026-11-28T00:00:00.000Z');
    const env = JSON.parse(JSON.stringify(makeEnvelope(REGISTRY, s.state, '2026-11-28T00:00:00.000Z'))) as { state: { character: Record<string, unknown> } };
    delete env.state.character['backstory'];
    const loaded = loadEnvelope(REGISTRY, env);
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.state.character.backstory).toBeUndefined();
      expect(worldBlock(loaded.state, makeEstimator(4)).text).not.toContain('Character history');
    }
  });
});
