// When the Initiate Trials should open on a routine (m9-playtest2b item 3, D-651): the routine preview's projection carried on, the
// real day loop a week at a time on a copy of the state, until every requirement is met or the Service Corps age (13). When they
// don't open in time, the warning names what holds them back and what to change. Pure; it runs for seconds, so the UI computes it
// off the render and keeps it per routine.
import { SELECTION } from '../data/ranks.config';
import { INITIATE_TRIALS } from '../data/rankMinimums';
import { FORM_IDS, SKILL_BY_ID } from '../data/skills';
import { selectExactAge, selectTrainingAge } from '../features/character/selectors';
import { selectHasFlag } from '../features/flags/selectors';
import { selectLevelExact } from '../features/progression/selectors';
import { selectInitiateCompetence, selectTrialBlock } from '../features/ranks/selectors';
import type { Routine } from '../features/routines/selectors';
import { advanceByRoutine } from './advanceRoutine';
import { applyEvents } from './applyEvents';
import type { GameState } from './gameState';
import type { Registry } from './types';

export interface TrialsProjection {
  /** The age the Trials open at on this routine, or null when not before the Service Corps age. */
  openAge: number | null;
  /** "On this routine the Initiate Trials open at about 10.4". */
  line: string;
  /** What holds them back, and what to change; null when they open. */
  warning: string | null;
}

const STEP_DAYS = 7;

/**
 * Whether the projection applies: an Initiate whose Trials have never been attempted. Not once passed (m9-playtest4 item 5), and not
 * after a failed attempt or between the tests (the build under way; m9-playtest5b item 1): the Rank card has no "Working out..." line.
 */
export function trialsProjectionApplies(s: GameState): boolean {
  const rec = s.ranks.trials['initiate'];
  if (s.ranks.rank !== 'initiate' || s.ranks.corps !== null || rec?.passed || selectHasFlag(s, 'initiateTrialsPassed')) return false;
  return (rec?.fails ?? 0) === 0 && s.padawanPath?.gathering.status !== 'trialBuild';
}

/** The projection for an Initiate whose Trials are not yet open, else null. */
export function projectInitiateTrials(registry: Registry<GameState>, initial: GameState, routine: Routine): TrialsProjection | null {
  if (!trialsProjectionApplies(initial)) return null;
  if (selectTrialBlock(initial, 'initiate') === null) return null;
  const set = applyEvents(registry, initial, [{ type: 'routineSet', routine }], { source: 'player' });
  if (set.rejected.length) return null;
  let s = set.state;
  for (let i = 0; i < 2000 && selectTrainingAge(s) < SELECTION.maxAge && s.ranks.corps === null; i++) {
    s = advanceByRoutine(registry, s, { untilAbs: (s.clock.now.day + STEP_DAYS) * 86_400 + routine.wakeSecond, reason: 'preview', jump: false }).state;
    if (selectTrialBlock(s, 'initiate') === null) {
      const age = selectExactAge(s);
      return { openAge: age, line: `On this routine the Initiate Trials open at about ${age.toFixed(1)}`, warning: null };
    }
  }
  return { openAge: null, line: `On this routine the Initiate Trials do not open before the Service Corps age (${SELECTION.maxAge})`, warning: holdBack(s, routine) };
}

/** What is short at the Service Corps age, and the change that helps (invented advice). */
function holdBack(s: GameState, routine: Routine): string {
  const parts: string[] = [];
  const advice: string[] = [];
  const by = `by ${SELECTION.maxAge}`;
  const best = [...FORM_IDS].sort((a, b) => selectLevelExact(s, b) - selectLevelExact(s, a))[0]!;
  const need = INITIATE_TRIALS.minimums;
  const pr = routine.priorities ?? [];
  if (selectLevelExact(s, best) < need.shiiCho) {
    parts.push(`${SKILL_BY_ID.get(best)?.name ?? best} reaches only ${Math.floor(selectLevelExact(s, best))} ${by} (${need.shiiCho} needed)`);
    // The default template gives the saber class its cut hours back (D-592): no priorities, or Shii-Cho only.
    advice.push(pr.length && !pr.every((p) => p.skillId === 'shiiCho') ? 'give the saber class back its hour (no priorities, or Shii-Cho only) or add Shii-Cho' : 'raise the effort');
  }
  if (selectLevelExact(s, 'forceControl') < need.forceControl) {
    parts.push(`Force Control reaches only ${Math.floor(selectLevelExact(s, 'forceControl'))} ${by} (${need.forceControl} needed)`);
    advice.push('add Force Control');
  }
  const c = selectInitiateCompetence(s);
  if (c && c.met < c.need) {
    parts.push(`only ${c.met} of Forms II-VI reach ${c.floor} ${by} (${c.need} needed)`);
    // Their fundamentals come from the highest form (D-119): already priorities, the form that holds them back is Shii-Cho.
    const listed = pr.filter((p) => FORM_IDS.includes(p.skillId) && p.skillId !== 'shiiCho').length;
    if (listed < c.need) advice.push('add Forms II-VI to the priorities');
    else if (selectLevelExact(s, best) < need.shiiCho) advice.push(`their fundamentals come from ${SKILL_BY_ID.get(best)?.name ?? best}, so it comes first`);
  }
  if (!parts.length) return `the Trials are still closed ${by}: ${selectTrialBlock(s, 'initiate') ?? 'unknown'}`;
  return `${parts.join('; ')}: ${advice.join('; ')}`;
}
