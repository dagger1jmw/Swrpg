// Character feature. v2 (M3): computed creation sets every field at the start; the day hook only
// reports birthdays and changes no state.
import { z } from 'zod';
import { ageInYears, fromAbsSecond } from '../../engine/calendar';
import type { GameState } from '../../state/gameState';
import type { FeatureModule } from '../../state/types';
import { characterSliceSchema, migrateCharacterV1, migrateCharacterV2, migrateCharacterV3, migrateCharacterV4, type CharacterSlice } from './character';
import { formPlanErrors, planOrder } from './creation';
import { PC_REF, selectAge, selectBirthDay, selectCharacterName, selectExactAge, selectHumanAge, selectSpeciesId, selectTrainingAge } from './selectors';

export const characterFeature: FeatureModule<CharacterSlice, GameState> = {
  id: 'character',
  version: 5,
  initialState: (ctx) => {
    const c = ctx.character;
    return {
      ...migrateCharacterV4(migrateCharacterV3(migrateCharacterV2(migrateCharacterV1({ id: `character:${ctx.campaignId}`, name: c.name, birthDay: c.birthDay })))),
      ...(c.speciesId !== undefined ? { speciesId: c.speciesId } : {}),
      ...(c.path !== undefined ? { path: c.path } : {}),
      ...(c.archetype !== undefined ? { archetype: c.archetype } : {}),
      ...(c.focusWeights !== undefined ? { focusWeights: { ...c.focusWeights } } : {}),
      ...(c.mainFormId !== undefined ? { mainFormId: c.mainFormId } : {}),
      ...(c.secondFormId !== undefined ? { secondFormId: c.secondFormId } : {}),
      ...(c.trainingStartAge !== undefined ? { trainingStartAge: c.trainingStartAge } : {}),
      ...(c.talents !== undefined ? { talents: { ...c.talents } } : {}),
      ...(c.forceCount !== undefined ? { forceCount: c.forceCount } : {}),
      ...(c.dominantHand !== undefined ? { dominantHand: c.dominantHand } : {}),
      ...(c.unbalanced !== undefined ? { unbalanced: c.unbalanced } : {}),
      testCharacter: c.testCharacter === true,
      ...(c.start !== undefined ? { start: { ...c.start } } : {}),
      ...(c.trainingPath !== undefined ? { trainingPath: c.trainingPath } : {}),
      ...(c.backstory ? { backstory: c.backstory } : {}),
      ...(c.formPlan !== undefined ? { formPlan: c.formPlan === null ? null : { padawan: { ...c.formPlan.padawan }, knight: { ...c.formPlan.knight } } } : {}),
    };
  },
  stateSchema: characterSliceSchema,
  migrations: { 2: migrateCharacterV1, 3: migrateCharacterV2, 4: migrateCharacterV3, 5: migrateCharacterV4 },
  events: {
    /**
     * The training path (D-418): the accelerated path (training cut to the Force and blade work) or back to the standard
     * path when later study begins. The player sets it; the engine may (a start option).
     */
    trainingPathSet: {
      schema: z.object({ type: z.literal('trainingPathSet'), path: z.enum(['standard', 'accelerated']) }),
      sources: ['player', 'engine'],
      handle: (slice, e) => {
        const path = e['path'] as 'standard' | 'accelerated';
        if ((slice.trainingPath ?? 'standard') === path) return { slice };
        if (path === 'standard') {
          const { trainingPath: _old, ...rest } = slice;
          return { slice: rest, notes: ['training path: standard'] };
        }
        return { slice: { ...slice, trainingPath: path }, notes: ['training path: accelerated (Force and blade work; knowledge and doctrine dropped)'] };
      },
    },
    /**
     * The player changes the form plan in game (m9-playtest-fixes A13, D-601), any time: checked as creation checks it (lightsaber
     * forms only, hours 0 or more, at least one form; the Padawan plan totals PADAWAN_PLAN_HOURS). `plan` is the Padawan plan;
     * `knight` the Knight+ plan (the Padawan plan's proportions when absent). An Initiate's plan is kept for Padawan.
     */
    formPlanSet: {
      schema: z.object({ type: z.literal('formPlanSet'), plan: z.record(z.string(), z.number()), knight: z.record(z.string(), z.number()).optional() }),
      sources: ['player'],
      handle: (slice, e, ctx) => {
        const padawan = { ...(e['plan'] as Record<string, number>) };
        const knight = { ...((e['knight'] as Record<string, number> | undefined) ?? padawan) };
        const errors = formPlanErrors(padawan, knight);
        if (errors.length) return { reject: errors.join(' ') };
        const forms = planOrder(padawan);
        // The plan's largest form is the main form from Padawan on; an Initiate keeps Shii-Cho and the plan waits for Padawan.
        const young = ctx.state.ranks.rank === 'initiate' || ctx.state.ranks.rank === 'acolyte';
        const forms2 = young ? {} : { mainFormId: forms[0] ?? slice.mainFormId, ...(forms[1] ? { secondFormId: forms[1] } : {}) };
        return { slice: { ...slice, formPlan: { padawan, knight }, ...forms2 }, notes: [`form plan: ${forms.map((f) => `${f} ${padawan[f]} h`).join(', ')}`] };
      },
    },
    /**
     * Engine, at the promotion to Padawan or Sith apprentice (m9-formplan, D-708): the saved plan's largest form becomes the main
     * form and the next the second, before the first Padawan training session (the D-460 specialty transfer, missions' "main form"
     * and the mentor's dueling field read it). With no saved plan nothing changes.
     */
    formPlanApplied: {
      schema: z.object({ type: z.literal('formPlanApplied') }),
      sources: ['engine'],
      handle: (slice) => {
        if (!slice.formPlan) return { slice };
        const forms = planOrder(slice.formPlan.padawan);
        if (!forms[0]) return { slice };
        return { slice: { ...slice, mainFormId: forms[0], secondFormId: forms[1] ?? null }, notes: [`the form plan applies from now: main form ${forms[0]}${forms[1] ? `, second ${forms[1]}` : ''}`] };
      },
    },
    /** Losing the dominant hand or arm switches the hand (Q39; health §5). Engine only. */
    dominantHandSwitched: {
      schema: z.object({ type: z.literal('dominantHandSwitched'), reason: z.string().max(120) }),
      sources: ['engine'],
      handle: (slice, e) => ({ slice: { ...slice, naturalHand: slice.naturalHand ?? slice.dominantHand, dominantHand: slice.dominantHand === 'right' ? 'left' : 'right' }, notes: [`dominant hand switched (${String(e['reason'])})`] }),
    },
    /** The lost limbs restored (dev /heal all): the hand from before the loss comes back (pass 4 issue 10). Engine only. */
    dominantHandRestored: {
      schema: z.object({ type: z.literal('dominantHandRestored') }),
      sources: ['engine'],
      handle: (slice) => {
        if (!slice.naturalHand) return { slice };
        const { naturalHand, ...rest } = slice;
        return { slice: { ...rest, dominantHand: naturalHand }, notes: naturalHand !== slice.dominantHand ? [`dominant hand restored (${naturalHand})`] : [] };
      },
    },
  },
  // The player character is referenced as "pc" (e.g. factLearned about the character, M2).
  refKind: 'pc',
  resolveRef: (_state, ref) => (ref === PC_REF ? PC_REF : null),
  onTimeAdvanced: (slice, step) => {
    if (!step.endsDay) return { slice };
    // The day that starts at the end of this step.
    const newDay = fromAbsSecond(step.toAbs).day;
    const before = ageInYears(slice.birthDay, newDay - 1);
    const after = ageInYears(slice.birthDay, newDay);
    return after > before ? { slice, notices: [`${slice.name} turns ${after}.`] } : { slice };
  },
  selectors: { name: selectCharacterName, birthDay: selectBirthDay, age: selectAge, exactAge: selectExactAge, humanAge: selectHumanAge, trainingAge: selectTrainingAge, species: selectSpeciesId },
};
