// A fight's stakes, decided by the code (m9-playtest-fixes A1, D-589). One function for both entry points (a fight intent, a
// narrator's combatStarted) and the engine's own fights. It reads code-owned facts only: the traitor marks, recorded hostility
// and grudges, the factions, the rank and the place. The narrator's stakes and the player's words are requests it may grant
// only where those facts allow; there is no hard-coded default.
import { HOSTILE_BY_TRADE_ROLES, TEMPLE_ATTACKS, TRAINING_PLACE_WORDS } from '../../data/allegiances';
import type { CombatStakes } from '../../data/progression.config';
import type { GameState } from '../../state/gameState';
import { selectAtHome, selectSides } from '../duty/selectors';
import { selectLocationChain } from '../locations/selectors';
import { selectEnemyFaction, selectFriendly, selectRecordedHostility, selectTraitorAgainstPlayer } from '../npcs/selectors';
import { selectNpc } from '../npcs/selectors';
import { selectNetworkState } from '../world/selectors';

export interface StakesInput {
  opponentRefs: readonly string[];
  /** Minion groups: an armed force (troopers, droids, thugs); never a sparring partner. */
  minionGroups?: readonly unknown[];
  /** What was asked: the narrator's stakes, or none for a fight intent. */
  asked?: CombatStakes | null;
  /** The player started it (a fight intent). */
  byPlayer?: boolean;
  /** The player's own words say to strike for real ("for real", "to kill"). */
  forReal?: boolean;
}

export interface StakesDecision {
  stakes: CombatStakes;
  /** Why, for the log. */
  reason: string;
  /** Marked traitors among the opponents (the fight opens as a betrayal). */
  traitors: string[];
  /** A real fight the Temple's instructors stop at the first wound (A1e). */
  instructorsStop: boolean;
  /** The player chose to strike a sparring partner for real (the standing consequence applies). */
  struckForReal: boolean;
}

/** The character's own Order: the Jedi Order, or for the Sith the era's Sith and their Empire (a fellow acolyte, a Lord). */
function ownOrder(s: GameState): readonly string[] {
  return s.character.path === 'jedi' ? ['jediOrder'] : s.character.path === 'sith' ? selectSides(s) : [];
}

/** A training place: the current place or one above it is a training hall, salle, dojo, practice ring and the like. */
export function selectAtTrainingPlace(s: GameState): boolean {
  return selectLocationChain(s, s.locations.currentId).some((l) => TRAINING_PLACE_WORDS.test(`${l.name} ${l.aliases.join(' ')} ${l.description ?? ''}`));
}

/** The Temple itself under attack today (a timeline event: the strike on the Temple, the Sacking, Knightfall). */
export function selectTempleUnderAttack(s: GameState): boolean {
  const st = selectNetworkState(s);
  const today = s.clock.now.day;
  return TEMPLE_ATTACKS.some((t) => {
    const r = st.events[t.eventId];
    return !!r && r.status !== 'cancelled' && r.status !== 'waiting' && today >= r.day && today <= (r.endedDay ?? r.day) + t.days;
  });
}

/** The character is at the Jedi Order's home (the Temple), where the instructors keep the peace. */
const atJediHome = (s: GameState): boolean => s.character.path === 'jedi' && selectAtHome(s);

/** Whether state backs a hostility toward this NPC: a traitor mark, a recorded hostility or grudge, an enemy faction. */
export function selectHostilityBacked(s: GameState, id: string): string | null {
  if (selectTraitorAgainstPlayer(s, id)) return 'a hidden allegiance';
  const h = selectRecordedHostility(s, id);
  if (h) return h;
  if (selectEnemyFaction(s, id)) return 'an enemy faction';
  return null;
}

const realStakes = (asked: CombatStakes | null | undefined): CombatStakes => (asked === 'lethal' ? 'lethal' : 'serious');

export function decideStakes(s: GameState, input: StakesInput): StakesDecision {
  const named = input.opponentRefs.filter((id) => selectNpc(s, id) !== null);
  const minions = (input.minionGroups ?? []).length > 0;
  const traitors = named.filter((id) => selectTraitorAgainstPlayer(s, id) !== null);
  const underAttack = selectTempleUnderAttack(s);
  const instructors = (stakes: CombatStakes): boolean => instructorsStopFor(s, stakes, traitors, named, minions) && !underAttack;
  const out = (stakes: CombatStakes, reason: string, struckForReal = false): StakesDecision => ({ stakes, reason, traitors, instructorsStop: instructors(stakes), struckForReal });
  // (c) A marked traitor opens serious from the first exchange, whatever was asked (a spar request, the NPC's own bout).
  if (traitors.length) return out(realStakes(input.asked), `a hidden allegiance (${traitors.map((id) => selectNpc(s, id)!.name).join(', ')})`);
  // (b) A recorded hostility or grudge, an enemy faction, or an armed force.
  const hostile = named.map((id) => [id, selectHostilityBacked(s, id)] as const).filter(([, why]) => why !== null);
  if (hostile.length) return out(realStakes(input.asked), `${selectNpc(s, hostile[0]![0])!.name}: ${hostile[0]![1]}`);
  if (minions) return out(input.asked && input.asked !== 'spar' ? input.asked : 'serious', 'an armed force');
  // (a) A spar: every opponent of the character's own Order or friendly, in a training place, at home, or the master's lesson.
  const order = ownOrder(s);
  const masterId = s.ranks.masterId;
  const partners = named.length > 0 && named.every((id) => { const n = selectNpc(s, id)!; return order.includes(n.factionId) || selectFriendly(s, id) || id === masterId; });
  const place = selectAtHome(s) || selectAtTrainingPlace(s) || (masterId !== null && named.includes(masterId));
  if (partners && place) {
    if (input.forReal) return out('serious', 'the player struck a sparring partner for real', true);
    return out('spar', 'a sparring partner in a training place');
  }
  // Neither side's facts make it a spar or a hostile fight. The player choosing to fight is striking for real; a narrator's fight
  // opens serious only against someone who fights by trade, else it is a scuffle.
  if (input.byPlayer) return out('serious', 'the player chose to fight', partners);
  const trade = named.some((id) => HOSTILE_BY_TRADE_ROLES.includes(selectNpc(s, id)!.role));
  if (trade && input.asked && input.asked !== 'spar') return out(input.asked, 'someone who fights by trade');
  return out('skirmish', 'no recorded hostility: a scuffle');
}

/** The player's words strike for real: "for real", "to kill", "really hurt him", "no holding back". */
export const STRIKE_FOR_REAL_WORDS = /\b(for real|to kill|kill (him|her|them|it)|murder|really (hurt|wound)|no (more )?holding back|stop holding back|with (a|my) (real|live) (blade|lightsaber|saber)|ignite my (real )?lightsaber|strike to kill|lethal)\b/i;
export const saysStrikeForReal = (text: string): boolean => STRIKE_FOR_REAL_WORDS.test(text);

/** Whether a side is the character's own (or an ally's). */
export const playerSide = (s: GameState, faction: string): boolean => selectSides(s).includes(faction);

/**
 * A real fight inside the Temple the instructors stop at the first wound (A1e): a fight among members of the Order (no enemy faction,
 * no armed force, no marked traitor), the Temple not under attack. An intruder of an enemy side is fought out (a reading, D-589).
 */
export function instructorsStopFor(s: GameState, stakes: CombatStakes, traitors: readonly string[], refs: readonly string[] = [], minions = false): boolean {
  if (stakes === 'spar' || !atJediHome(s) || traitors.length > 0 || minions || selectTempleUnderAttack(s)) return false;
  return refs.every((id) => !selectEnemyFaction(s, id));
}
