// The Padawan path's selectors (m9-padawan-path; D-604 to D-607; m9-padawan-tune D-608 to D-612).
import { preRuusan } from '../../data/padawanPath.config';
import { dateFromAbsDay, formatDate } from '../../engine/calendar';
import type { GameState } from '../../state/gameState';
import { selectHasFlag } from '../flags/selectors';
import type { CorpsEncounter, Gathering, TournamentRecord } from './padawanPath';
import { tournamentDay } from './rules';
import { selectBond, selectSettlingIn } from './settling';
import { selectMasterPresent } from '../duty/selectors';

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
 * The master meeting the narrator must play (m9-playtest2 item 6, D-639; m9-playtest3 item 1c, D-652): a new master whose meeting no
 * narration has told yet. With a bond on record (a master the Padawan path chose) it is due when master and Padawan are first
 * together, never while the master is away, and for a month from then; without one (older saves, other paths) for a month from the
 * rank. Their id, name and the line; null otherwise.
 */
export function selectMasterMeeting(s: GameState): { id: string; name: string; line: string } | null {
  const id = s.ranks.masterId;
  if (!id || (s.ranks.rank !== 'padawan' && s.ranks.rank !== 'apprentice') || s.padawanPath?.masterMet === id) return null;
  const npc = s.npcs.byId[id];
  if (!npc) return null;
  const bond = selectBond(s);
  if (bond) {
    if (!selectMasterPresent(s)) return null;
    if (bond.bond.metDay !== null && s.clock.now.day - bond.bond.metDay > 31) return null;
  } else {
    const since = s.ranks.since;
    if (since === null || since === undefined || s.clock.now.day - since > 31) return null;
  }
  const title = s.ranks.rank === 'apprentice' ? 'apprentice' : 'Padawan';
  const reason = selectMasterReason(s);
  return { id, name: npc.name, line: `${npc.name} has taken you as their ${title}. Tell this meeting first, before anything else in the turn, with ${npc.name} there in person${reason ? ` (${reason})` : ''}.` };
}

/**
 * The Rank card's line on the new master (m9-playtest3 item 1a, 1d): where they are and how the Padawan reaches them (the journey or
 * the wait, from `joining`), or the settling-in and when missions begin. Null with no bond or once settled.
 */
export function selectMasterStatusLine(s: GameState): string | null {
  const x = selectBond(s);
  if (!x) return null;
  const { master } = x;
  const j = s.padawanPath?.joining;
  const w = master.whereabouts;
  if (w && j && j.mode === 'escort') return `${master.name} is on a mission on ${j.world}: you are sent, escorted, to join them there${s.duty?.mission?.joins ? ' (the journey is under way)' : ''}; you meet on arrival.`;
  if (w && j && j.mode === 'collect') return `${master.name} is on a mission on ${j.world}: you wait at the home base until they return and collect you (about ${formatDate(j.untilDay)}).`;
  if (w) return `${master.name} is ${w.why}; you meet when you are there.`;
  const settling = selectSettlingIn(s);
  return settling ? `Your master ${master.name}: ${settling}. No mission comes before then.` : null;
}

/** After the Initiate Trials, not chosen yet (m9-playtest3 item 2): what comes next. */
export function selectAfterTrialsLine(s: GameState): string | null {
  if (!selectTournamentEligible(s)) return null;
  const year = dateFromAbsDay(s.clock.now.day).year;
  const t = tournamentDay(year);
  const day = s.clock.now.day <= t + 14 && !selectTournaments(s).some((r) => r.year === year) ? t : tournamentDay(year + 1);
  const pre = preRuusan(dateFromAbsDay(day).year);
  return `The Initiate Trials are passed. Next, the masters choose their Padawans: ${pre ? 'on the record' : 'at the Apprentice Tournament'} on ${formatDate(day)}; you may be chosen at any time.`;
}

/** The last tournament's reason line, for the panel (kept); a selection with no master shows what the masters saw (D-610). */
export const selectLastMasterReason = (s: GameState): string | null => selectTournaments(s).filter((t) => t.reason).at(-1)?.reason ?? null;
/** What the masters saw of the character's temper at the last selection that chose no one (D-610), for the Rank card. */
export function selectLastTemperNote(s: GameState): string | null {
  const last = selectTournaments(s).at(-1);
  return last && !last.master && last.temperNote ? last.temperNote : null;
}
export { CAVE_APPROACHES } from './padawanPath';
export { selectBond, selectSettlingIn, settledDay } from './settling';
