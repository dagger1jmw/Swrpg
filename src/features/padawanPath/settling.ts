// A new master's bond and the settling-in period (Jared, 30 Nov 2026; m9-playtest3 item 1, D-652). Pure selectors with few imports,
// so duty, the mission turn and the routine scheduler can read them without the Padawan path's rules.
import { SETTLING_IN } from '../../data/padawanPath.config';
import { formatDate } from '../../engine/calendar';
import type { GameState } from '../../state/gameState';
import type { Bond } from './padawanPath';

/** The bond on record for the character's current master (a Padawan whose master is the one who chose them), or null. */
export function selectBond(s: GameState): { bond: Bond; master: GameState['npcs']['byId'][string] } | null {
  const b = s.padawanPath?.bond;
  const id = s.ranks.masterId;
  if (!b || !id || s.ranks.rank !== 'padawan') return null;
  const master = s.npcs.byId[id];
  return master && master.name === b.master && master.status !== 'deceased' ? { bond: b, master } : null;
}

/** The day the settling-in period ends, or null while it has not begun (not met yet, or on the joined mission). */
export function settledDay(b: Bond): number | null {
  return b.settleFrom === null ? null : b.settleFrom + SETTLING_IN.days;
}

/**
 * Why no mission or posting comes to the new Padawan yet (m9-playtest3 item 1d), or null when the settling-in is over (or there is no
 * bond): the master is away, they have not met, the Padawan is on the master's own mission, or the days at the master's side are
 * still running.
 */
export function selectSettlingIn(s: GameState): string | null {
  const x = selectBond(s);
  if (!x) return null;
  const { bond, master } = x;
  if (master.whereabouts) return `${master.name} is away (${master.whereabouts.why})`;
  if (bond.metDay === null) return `you have not met ${master.name} yet`;
  const until = settledDay(bond);
  if (until === null) return `your first work at ${master.name}'s side`;
  return s.clock.now.day < until ? `settling in: training at ${master.name}'s side until ${formatDate(until)}` : null;
}
