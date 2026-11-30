// The Padawan path's selectors (m9-padawan-path; D-604 to D-607).
import { dateFromAbsDay } from '../../engine/calendar';
import type { GameState } from '../../state/gameState';
import { selectHasFlag } from '../flags/selectors';
import type { Gathering, TournamentRecord } from './padawanPath';
import { tournamentDay } from './rules';

export const selectGathering = (s: GameState): Gathering | null => s.padawanPath?.gathering ?? null;
export const selectTournaments = (s: GameState): readonly TournamentRecord[] => s.padawanPath?.tournaments ?? [];

/** An entrant: a Jedi Initiate in the Temple who passed the Trials and has not been chosen. */
export const selectTournamentEligible = (s: GameState): boolean => s.character.path === 'jedi' && s.ranks.rank === 'initiate' && s.ranks.corps === null && selectHasFlag(s, 'initiateTrialsPassed');

/** The tournament can be fought now: this year's day or the two weeks after, not fought yet this year. */
export function selectTournamentOpen(s: GameState): boolean {
  if (!selectTournamentEligible(s)) return false;
  const year = dateFromAbsDay(s.clock.now.day).year;
  const tday = tournamentDay(year);
  const today = s.clock.now.day;
  return today >= tday && today <= tday + 14 && !selectTournaments(s).some((t) => t.year === year);
}

/** The master's one-line reason, while it is fresh (the meeting is played after the tournament; a month). */
export function selectMasterReason(s: GameState): string | null {
  const last = selectTournaments(s).at(-1);
  return last?.reason && s.clock.now.day - last.day <= 31 ? last.reason : null;
}

/** The last tournament's reason line, for the panel (kept). */
export const selectLastMasterReason = (s: GameState): string | null => selectTournaments(s).filter((t) => t.reason).at(-1)?.reason ?? null;
export { CAVE_APPROACHES } from './padawanPath';
