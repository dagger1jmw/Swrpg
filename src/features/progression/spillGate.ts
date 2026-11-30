// Which forms may take synergy spillover (m9-playtest-fixes A2, D-590): only a form the character may train now. An Initiate's
// curriculum is Forms I-VI (D-459), and none before the saber gate (D-460); a form takes nothing before its first attested year
// (initiateCurriculum FORM_FROM_YEAR); Vaapad only from its creation and once known; Jar'Kai only with Niman 30 (D-122); the
// specialist forms (Juyo, Tràkata, Sokan, Dun Möch, Zero-G, the saberstaff) start only with a teacher (their form gate), so they
// take spillover once known. Pure over state.
import { JARKAI_NIMAN_MIN } from '../../data/formMatchups';
import { INITIATE_CURRICULUM, formExistsAt, saberGateOpen } from '../../data/initiateCurriculum';
import { SKILL_BY_ID } from '../../data/skills';
import { dateFromAbsDay } from '../../engine/calendar';
import type { GameState } from '../../state/gameState';
import { VAAPAD_CREATED_YEAR } from './formAccess';
import { selectLevelExact } from './selectors';

/** Forms I-VI: the Initiate curriculum (Form I and the survey's forms). */
export const CURRICULUM_FORMS: readonly string[] = ['shiiCho', ...INITIATE_CURRICULUM.surveyForms.flat()];

export function formMayTrainNow(s: GameState, form: string): boolean {
  if (SKILL_BY_ID.get(form)?.kind !== 'form') return true;
  const year = dateFromAbsDay(s.clock.now.day).year;
  if (!formExistsAt(form, year)) return false;
  const level = (id: string): number => selectLevelExact(s, id);
  const rank = s.ranks.rank;
  if (rank === 'initiate') {
    if (!saberGateOpen(level)) return false;
    if (!CURRICULUM_FORMS.includes(form)) return false;
  }
  if (form === 'vaapad') return year >= VAAPAD_CREATED_YEAR && level('vaapad') >= 1;
  if (form === 'jarKai') return level('niman') >= JARKAI_NIMAN_MIN;
  if (!CURRICULUM_FORMS.includes(form)) return level(form) >= 1;
  return true;
}

/** The spillover gate for a session: a skill the character may take XP in now. */
export const selectSpillGate = (s: GameState): ((skill: string) => boolean) => (skill) => formMayTrainNow(s, skill);
