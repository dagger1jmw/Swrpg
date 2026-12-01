// The Padawan path's selectors (m9-padawan-path; D-604 to D-607; m9-padawan-tune D-608 to D-612).
import { preRuusan } from '../../data/padawanPath.config';
import { dateFromAbsDay } from '../../engine/calendar';
import type { GameState } from '../../state/gameState';
import { selectHasFlag } from '../flags/selectors';
import type { CorpsEncounter, Gathering, TournamentRecord } from './padawanPath';
import { tournamentDay } from './rules';

export const selectGathering = (s: GameState): Gathering | null => s.padawanPath?.gathering ?? null;
export const selectTournaments = (s: GameState): readonly TournamentRecord[] => s.padawanPath?.tournaments ?? [];

/** An entrant: a Jedi Initiate in the Temple who passed the Trials and has not been chosen. */
export const selectTournamentEligible = (s: GameState): boolean => s.character.path === 'jedi' && s.ranks.rank === 'initiate' && s.ranks.corps === null && selectHasFlag(s, 'initiateTrialsPassed');
/** Eligible to be chosen at a selection (a tournament, a selection day, an absent master's early choice): the same as an entrant. */
export const selectSelectionEligible = selectTournamentEligible;

/** The tournament can be fought now: this year's day or the two weeks after, not fought or under way, from the Ruusan Reformation on. */
export function selectTournamentOpen(s: GameState): boolean {
  if (!selectTournamentEligible(s)) return false;
  const year = dateFromAbsDay(s.clock.now.day).year;
  if (preRuusan(year) || s.padawanPath?.current) return false;
  const tday = tournamentDay(year);
  const today = s.clock.now.day;
  return today >= tday && today <= tday + 14 && !selectTournaments(s).some((t) => t.year === year);
}

/** The tournament under way on the duel panel (D-608), or null. */
export const selectTournamentRun = (s: GameState) => s.padawanPath?.current ?? null;
/** The Service Corps encounter waiting to be met (D-612), or null. */
export const selectCorpsEncounter = (s: GameState): CorpsEncounter | null => (s.padawanPath?.corps?.status === 'due' ? s.padawanPath.corps : null);

/** The master's one-line reason, while it is fresh (the meeting is played after the tournament; a month). */
export function selectMasterReason(s: GameState): string | null {
  const last = selectTournaments(s).at(-1);
  return last?.reason && s.clock.now.day - last.day <= 31 ? last.reason : null;
}

/**
 * The master meeting the narrator must play (m9-playtest2 item 6, D-639): a new master (chosen within the month) whose meeting no
 * narration has told yet: their id, name and the line. Null otherwise.
 */
export function selectMasterMeeting(s: GameState): { id: string; name: string; line: string } | null {
  const id = s.ranks.masterId;
  if (!id || (s.ranks.rank !== 'padawan' && s.ranks.rank !== 'apprentice') || s.padawanPath?.masterMet === id) return null;
  const since = s.ranks.since;
  if (since === null || since === undefined || s.clock.now.day - since > 31) return null;
  const npc = s.npcs.byId[id];
  if (!npc) return null;
  const title = s.ranks.rank === 'apprentice' ? 'apprentice' : 'Padawan';
  const reason = selectMasterReason(s);
  return { id, name: npc.name, line: `${npc.name} has chosen you as their ${title}; tell this scene now and play the meeting${reason ? ` (${reason})` : ''}.` };
}

/** The last tournament's reason line, for the panel (kept); a selection with no master shows what the masters saw (D-610). */
export const selectLastMasterReason = (s: GameState): string | null => selectTournaments(s).filter((t) => t.reason).at(-1)?.reason ?? null;
/** What the masters saw of the character's temper at the last selection that chose no one (D-610), for the Rank card. */
export function selectLastTemperNote(s: GameState): string | null {
  const last = selectTournaments(s).at(-1);
  return last && !last.master && last.temperNote ? last.temperNote : null;
}
export { CAVE_APPROACHES } from './padawanPath';
