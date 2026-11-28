// m9-mentor-fields (D-587): the outside mentor's fields for Force users. The Force fields (lightsaber dueling on the main form,
// Force Control, Force Output, Force Sense, Willpower) are open to a Jedi, a Sith or a Force-sensitive outsider and not to a
// career; the dueling field follows the main form (Shii-Cho before there is one); "Suggest from my backstory" can pick them.
// Every field has the same effect: x1.1 learning (MENTOR_LEARNING) on its skill, inside the traits' 0.8-1.2 band.
import { describe, expect, it } from 'vitest';
import { createFixtureProvider } from '../../src/ai/fixtureProvider';
import { FORCE_MENTOR_FIELDS, MAIN_FORM_FIELD, MENTOR_FIELDS, MENTOR_LEARNING, mentorFieldsFor, SITH_MENTOR_FIELDS } from '../../src/data/traits';
import { buildBackstoryPrompt, mentorFieldLabel, mentorFieldSkill, selectTraitLearning, traitChoiceErrors, type TraitContext } from '../../src/features/traits/selectors';
import { traitLearning } from '../../src/features/traits/rules';
import { REGISTRY } from '../../src/state/registry';
import { suggestTraitsFromBackstory } from '../../src/turn/backstorySuggest';
import { createCampaign, creationTraitContext, type NewCampaignInput } from '../../src/turn/campaign';
import { createMemoryStorage } from '../../src/persist/storage';

const ctx = (o: Partial<TraitContext> = {}): TraitContext => ({ path: 'jedi', speciesId: 'human', archetype: 'jediGuardian', birthYear: -3685, startYear: -3661, trainingStartAge: 4, mainFormId: 'soresu', ...o });
const router = { choose: () => ({ model: 'test-model' }) } as unknown as Parameters<typeof suggestTraitsFromBackstory>[0]['router'];
const reply = (field: string) => ({
  origin: { id: 'templeRaised', why: 'x' },
  temperament: { id: 'patient', why: 'x' },
  scarOrTie: { id: 'outsideMentor', why: 'A wandering duelist taught me.' },
  fourth: { id: '', why: '' },
  mentorField: { id: field, why: 'He drilled me in the forms.' },
});
const mentor = (field: string) => [{ id: 'outsideMentor', since: 0, source: 'creation' as const, field }];

function input(path: 'jedi' | 'career', mentorField: string, o: Partial<NewCampaignInput> = {}): NewCampaignInput {
  return {
    name: 'Tal Ressan',
    birthDate: { year: -3685, month: 1, day: 1 },
    startDate: { year: -3661, month: 1, day: 1 },
    startSecond: 7 * 3600,
    creation:
      path === 'jedi'
        ? { speciesId: 'human', path: 'jedi', archetype: 'jediGuardian', rank: 'knight', trainingStartAge: 4, talents: {}, dominantHand: 'right' }
        : { speciesId: 'human', path: 'career', archetype: 'soldier', rank: 'none', trainingStartAge: 18, talents: {}, dominantHand: 'right' },
    traits: { origin: path === 'jedi' ? 'templeRaised' : 'frontierWorld', temperament: 'patient', scarOrTie: 'outsideMentor', mentorField },
    formative: 'declined',
    ...o,
  };
}

describe('the Force mentor fields', () => {
  it('show for a Jedi, a Sith and a Force-sensitive outsider, not for a career', () => {
    for (const p of ['jedi', 'sith', 'outsider']) {
      const f = mentorFieldsFor(p);
      for (const k of FORCE_MENTOR_FIELDS) expect(f).toContain(k);
      for (const k of MENTOR_FIELDS) expect(f).toContain(k);
    }
    const career = mentorFieldsFor('career');
    expect([...career]).toEqual([...MENTOR_FIELDS]);
    for (const k of FORCE_MENTOR_FIELDS) expect(career).not.toContain(k);
    expect([...FORCE_MENTOR_FIELDS]).toEqual([MAIN_FORM_FIELD, 'forceControl', 'forceOutput', 'forceSense', 'willpower']);
    expect(SITH_MENTOR_FIELDS).toEqual([]); // no Sith-only skill exists in data/skills.ts
  });

  it('the creation check refuses a Force field for a career and takes it for a Jedi', () => {
    const choice = { origin: 'templeRaised', temperament: 'patient', scarOrTie: 'outsideMentor', mentorField: 'forceControl' };
    expect(traitChoiceErrors(choice, ctx()).some((e) => e.includes("mentor's field"))).toBe(false);
    const career = ctx({ path: 'career', archetype: 'soldier', trainingStartAge: 18, mainFormId: null });
    expect(traitChoiceErrors({ ...choice, origin: 'frontierWorld' }, career).some((e) => e.includes("mentor's field"))).toBe(true);
  });

  it('dueling targets the main form and names it; with no main form, the first form (Shii-Cho)', () => {
    expect(mentorFieldLabel(MAIN_FORM_FIELD, 'soresu')).toBe('Lightsaber dueling (Soresu)');
    expect(mentorFieldLabel(MAIN_FORM_FIELD, null)).toBe('Lightsaber dueling (Shii-Cho)');
    expect(mentorFieldSkill(MAIN_FORM_FIELD, 'ataru')).toBe('ataru');
    expect(mentorFieldSkill(MAIN_FORM_FIELD, undefined)).toBe('shiiCho');
    expect(mentorFieldLabel('forceControl', 'soresu')).toBe('Force Control');
    const held = mentor(MAIN_FORM_FIELD);
    expect(traitLearning(held, 'soresu', { mainFormId: 'soresu' })).toBeCloseTo(MENTOR_LEARNING);
    expect(traitLearning(held, 'ataru', { mainFormId: 'soresu' })).toBe(1);
    // The main form changes in play: the bonus follows it.
    expect(traitLearning(held, 'ataru', { mainFormId: 'ataru' })).toBeCloseTo(MENTOR_LEARNING);
    expect(traitLearning(held, 'soresu', { mainFormId: 'ataru' })).toBe(1);
    expect(traitLearning(held, 'shiiCho', { mainFormId: null })).toBeCloseTo(MENTOR_LEARNING);
  });

  it('every new field has the old rule: x1.1 on its own skill, nothing elsewhere', () => {
    for (const k of ['forceControl', 'forceOutput', 'forceSense', 'willpower']) {
      expect(traitLearning(mentor(k), k)).toBeCloseTo(1.1);
      expect(traitLearning(mentor(k), 'piloting')).toBe(1);
    }
    expect(traitLearning(mentor('piloting'), 'piloting')).toBeCloseTo(1.1); // an old field, unchanged
  });

  it('a new Jedi with the dueling field: the context names the main form, and the learning factor lands on it', async () => {
    const i = input('jedi', MAIN_FORM_FIELD);
    const c = creationTraitContext(i)!;
    expect(c.mainFormId).toBe('soresu'); // a Knight on the default plan (Soresu 2 h, Ataru 1 h)
    expect(creationTraitContext(input('career', 'piloting'))!.mainFormId).toBeUndefined();
    const s = (await createCampaign(REGISTRY, createMemoryStorage(), i, { campaignId: 'c1', branchId: 'b1' }, '2026-11-28T00:00:00.000Z')).state;
    expect(s.character.mainFormId).toBe('soresu');
    const learn = selectTraitLearning(s);
    expect(learn('soresu')).toBeCloseTo(MENTOR_LEARNING);
    expect(learn('ataru')).toBe(1);
  });
});

describe('"Suggest from my backstory" and the Force fields', () => {
  it('can pick a Force field for a Jedi; the prompt lists them with the main form named', async () => {
    const { system } = buildBackstoryPrompt('A wandering duelist taught me.', ctx());
    expect(system).toContain(`${MAIN_FORM_FIELD} (Lightsaber dueling (Soresu))`);
    expect(system).toContain('forceSense (Force Sense)');
    for (const field of [MAIN_FORM_FIELD, 'forceControl', 'forceOutput', 'forceSense', 'willpower']) {
      const provider = createFixtureProvider([{ callType: 'ooc', data: reply(field) }]);
      const r = await suggestTraitsFromBackstory({ provider, router }, 'A wandering duelist taught me.', ctx());
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.picks.mentorField).toBe(field);
    }
    const provider = createFixtureProvider([{ callType: 'ooc', data: reply(MAIN_FORM_FIELD) }]);
    const r = await suggestTraitsFromBackstory({ provider, router }, 'A wandering duelist taught me.', ctx());
    expect(r.ok && r.reasons.some((x) => x.startsWith("Mentor's field: Lightsaber dueling (Soresu)."))).toBe(true);
  });

  it('refuses a Force field for a career, and does not offer it in the prompt', async () => {
    const career = ctx({ path: 'career', archetype: 'soldier', trainingStartAge: 18, mainFormId: null });
    expect(buildBackstoryPrompt('x', career).system).not.toContain('forceControl');
    const provider = createFixtureProvider([{ callType: 'ooc', data: { ...reply('forceControl'), origin: { id: 'frontierWorld', why: 'x' } } }]);
    const r = await suggestTraitsFromBackstory({ provider, router }, 'An old hermit taught me.', career);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.picks.scarOrTie).toBe('outsideMentor');
    expect(r.picks.mentorField).toBeUndefined();
    expect(r.skipped.some((x) => x.includes('forceControl'))).toBe(true);
  });
});
