// Hidden allegiances and recorded hostility (m9-playtest-fixes A1, D-589). Pure selectors over code-owned state: the canon table
// (dated), the generator's rare spies (derived from the NPC's seed, stable, not stored, like generated traits), and what the code
// recorded on the NPC (a betrayal in play, a reveal, a hostility). The narrator's word is never read here.
import { CANON_ALLEGIANCES, FRIENDLY_AT, GENERATED_SPY_MIN_AGE, GENERATED_SPY_RATE, GENERATED_SPY_WAR_MULT, GENERATED_SPY_YEARS_BEFORE, GRUDGE_AT } from '../../data/allegiances';
import type { FactionId } from '../../data/entities.config';
import { factionAtWar, sithSideAt } from '../../data/wars';
import { DAYS_PER_YEAR, absDayFromDate, dateFromAbsDay } from '../../engine/calendar';
import { nextFloat, seedRng } from '../../engine/rng';
import type { GameState } from '../../state/gameState';
import { selectSides } from '../duty/selectors';
import { selectNpc, selectNpcAge } from './selectors';

export interface TraitorMark {
  serves: FactionId;
  sinceDay: number;
  source: 'canon' | 'generated' | 'deed';
  revealed: boolean;
  note: string | null;
}

/** The two sides that are always enemies (the Jedi and the Republic against the Sith and their Empire). */
const LIGHT = ['jediOrder', 'republic'];
const DARK = ['sith', 'sithEmpire'];
export const opposedFactions = (a: string, b: string): boolean => (LIGHT.includes(a) && DARK.includes(b)) || (DARK.includes(a) && LIGHT.includes(b));

/** A generated NPC's hidden allegiance, from its seed (rare; by era and faction). Canon figures never get one this way. */
function generatedMark(s: GameState, id: string): TraitorMark | null {
  const npc = selectNpc(s, id);
  if (!npc || npc.canonId) return null;
  const base = GENERATED_SPY_RATE[npc.factionId];
  const age = selectNpcAge(s, id);
  if (!base || age === null || age < GENERATED_SPY_MIN_AGE) return null;
  const year = dateFromAbsDay(s.clock.now.day).year;
  const rate = base * (factionAtWar(npc.factionId, year) ? GENERATED_SPY_WAR_MULT : 1);
  const seed = `${s.meta.campaignId}:${id}:allegiance`;
  const [u, r1] = nextFloat(seedRng(seed));
  if (u >= rate) return null;
  const [v] = nextFloat(r1);
  const years = GENERATED_SPY_YEARS_BEFORE[0] + v * (GENERATED_SPY_YEARS_BEFORE[1] - GENERATED_SPY_YEARS_BEFORE[0]);
  const serves: FactionId = LIGHT.includes(npc.factionId) ? sithSideAt(year) : 'republic';
  const sinceDay = Math.round(npc.firstMetDay - years * DAYS_PER_YEAR);
  return { serves, sinceDay, source: 'generated', revealed: false, note: LIGHT.includes(npc.factionId) ? (npc.factionId === 'jediOrder' ? 'a Sith sleeper inside the Order' : 'an Imperial spy') : 'a Republic agent' };
}

/** The NPC's hidden allegiance today, or null: what the code recorded, else the canon table from its dated turn, else the generator's. */
export function selectTraitorMark(s: GameState, id: string): TraitorMark | null {
  const npc = selectNpc(s, id);
  if (!npc) return null;
  const today = s.clock.now.day;
  const stored = npc.allegiance;
  if (stored && stored.sinceDay <= today) return { serves: stored.serves, sinceDay: stored.sinceDay, source: stored.source, revealed: stored.revealedDay !== null, note: stored.note ?? null };
  if (npc.canonId) {
    const c = CANON_ALLEGIANCES.find((x) => x.canonId === npc.canonId && today >= absDayFromDate(x.from) && (x.to === undefined || today < absDayFromDate(x.to)));
    return c ? { serves: c.serves, sinceDay: absDayFromDate(c.from), source: 'canon', revealed: false, note: c.note } : null;
  }
  const g = generatedMark(s, id);
  return g && g.sinceDay <= today ? g : null;
}

/** A traitor to the player: secretly serving a side that is not the player's (and not one of its allies). */
export function selectTraitorAgainstPlayer(s: GameState, id: string): TraitorMark | null {
  const m = selectTraitorMark(s, id);
  if (!m) return null;
  const sides = selectSides(s);
  return sides.includes(m.serves) ? null : m;
}

/** A recorded hostility or grudge: what the code recorded on the NPC, or a relationship in the hostile band. */
export function selectRecordedHostility(s: GameState, id: string): string | null {
  const npc = selectNpc(s, id);
  if (!npc) return null;
  if (npc.hostility) return npc.hostility.why;
  const rel = s.relationships.byNpcId[id]?.value ?? 0;
  return rel <= GRUDGE_AT ? `a grudge (relationship ${Math.round(rel)})` : null;
}

/** The NPC's open faction is an enemy of the player's side. */
export function selectEnemyFaction(s: GameState, id: string): boolean {
  const npc = selectNpc(s, id);
  if (!npc) return false;
  return selectSides(s).some((side) => opposedFactions(side, npc.factionId));
}

/** Friendly by the relationship (the friendly band). */
export const selectFriendly = (s: GameState, id: string): boolean => (s.relationships.byNpcId[id]?.value ?? 0) >= FRIENDLY_AT;
