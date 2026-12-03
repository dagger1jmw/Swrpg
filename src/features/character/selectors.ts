import { DAYS_PER_YEAR, ageInYears } from '../../engine/calendar';
import { speciesDef } from '../../data/species';
import { humanEquivalentAge, trainingAge } from '../../engine/species';
import type { GameState } from '../../state/gameState';
import type { CharacterSlice } from './character';
import { planOrder as planOrderOf } from './creation';

/** A dev-only test character (D-178): the dev sandbox (D-180) works only in these campaigns. */
export const selectIsTestCharacter = (s: GameState): boolean => s.character.testCharacter === true;
/** The reason a dev-only event is refused outside a test campaign (D-180). */
export const DEV_REFUSAL = 'dev commands work only in a test campaign (dev test start, ?dev=1)';
export const selectCharacterName = (s: GameState): string => s.character.name;
export const selectBirthDay = (s: GameState): number => s.character.birthDay;
/** Age is derived, never stored. */
export const selectAge = (s: GameState): number => ageInYears(s.character.birthDay, s.clock.now.day);
/** Exact age in years (fractional, day resolution) for learning factors and caps. */
export const selectExactAge = (s: GameState): number => (s.clock.now.day - s.character.birthDay) / DAYS_PER_YEAR;
/** Human-equivalent age h (species.md §1). */
export const selectHumanAge = (s: GameState): number => humanEquivalentAge(speciesDef(s.character.speciesId), selectExactAge(s));
/** Training age (D-474): real years from adulthood; what learning outside the body, routines and ranks read. */
export const selectTrainingAge = (s: GameState): number => trainingAge(speciesDef(s.character.speciesId), selectExactAge(s));

/**
 * The stage in plain words where the species' reckoning differs from a Human's (m9-fix-species-ages, D-603): "still a child by Hutt
 * reckoning" for a long-lived child, "already an adult by Chiss reckoning" for an early one; null when the real age says it.
 */
export function selectAgeStageWords(s: GameState): string | null {
  const sp = speciesDef(s.character.speciesId);
  if (sp.maturity === 18) return null;
  const t = selectTrainingAge(s);
  if (t < 18) return `still a ${t < 13 ? 'child' : 'youth'} by ${sp.name} reckoning`;
  return selectExactAge(s) < 18 ? `already an adult by ${sp.name} reckoning` : null;
}

/** The age as the narrator and the sheet show it: the real age, with the stage where a gate is involved (D-603). */
export const selectAgeWords = (s: GameState): string => { const st = selectAgeStageWords(s); return `age ${selectAge(s)}${st ? `, ${st}` : ''}`; };
export const selectSpeciesId = (s: GameState): string => s.character.speciesId;
export const selectCharacter = (s: GameState): CharacterSlice => s.character;
export const selectPath = (s: GameState): CharacterSlice['path'] => s.character.path;
export const selectArchetype = (s: GameState): string => s.character.archetype;

/** The ref the AI uses for the player character (resolved by the character feature). */
export const PC_REF = 'pc';

// Computed creation is a pure function of its inputs; exported here for the turn and UI layers and for NPC generation
// (npc-generation §1: NPC and created-character levels share the closed form).
export { computeCreation, defaultFocus, ranksFor, talentCost, ageAt, VALIDATION_OPTIONS, type CreationInput, type CreationResult, type UnmetMinimum } from './creation';
export { DEFAULT_FORM_PLAN, defaultFormPlan, PADAWAN_PLAN_HOURS, FORMS_KEY, planOrder } from './creation';

/** The saved form plan's largest form: the main form from Padawan on (m9-formplan G19, D-708), or null with no plan. */
export const selectPlannedMainForm = (s: GameState): string | null => {
  const plan = s.character.formPlan;
  return plan ? (planOrderOf(plan.padawan)[0] ?? null) : null;
};
