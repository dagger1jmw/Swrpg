// Jedi and military command (m9-jedi-command, D-618; Jared, 30 Nov 2026; spec/ground-command.md section 1a). Pure rules and
// selectors: who among the Jedi holds command, and on what basis.
// - The Clone Wars (22-19 BBY): Knights and Masters are Jedi Generals, Padawans Jedi Commanders, in the Grand Army.
// - Every other era: the Order is not part of the military and a Jedi holds no military rank. A Jedi commands military forces only
//   by a grant recorded on the mission (named forces, a temporary title when the source gives one), which ends with the mission.
//   The narrator cannot grant it (a story hand-over is refused); a mission stage or a validated world event can.
// - Jedi may always lead Jedi-only forces: a group of Jedi, or the Army of Light (the Order's own army) on its fronts.
// - A Jedi with a real commission (a service record) commands by that service, a personal career apart from the Order's ranks.
// Knowing tactics is not holding rank (the tactics rules are unchanged).
import { CANON_JEDI_COMMANDS, CLONE_WARS_WAR_ID, GRAND_ARMY_TITLE, MISSION_COMMAND, type CanonJediCommand, type CommandScope } from '../../data/jediCommand.config';
import { FRONTS } from '../../data/missions.config';
import { SERVICE_LADDER_BY_ID } from '../../data/serviceRanks';
import { WARS } from '../../data/wars';
import { dateFromAbsDay } from '../../engine/calendar';
import { nextFloat, seedRng } from '../../engine/rng';
import type { GameState } from '../../state/gameState';
import type { Mission, MissionCommand } from '../duty/selectors';

const yearNow = (s: GameState): number => dateFromAbsDay(s.clock.now.day).year;

/** The Clone Wars in a campaign year (negative = BBY). */
export function inCloneWars(year: number): boolean {
  const w = WARS.find((x) => x.id === CLONE_WARS_WAR_ID)!;
  return year >= -w.fromBby && year <= -w.toBby;
}

/** The Grand Army title of an Order rank in a year (Jedi General, Jedi Commander), or null outside the Clone Wars. */
export const grandArmyTitle = (rank: string, year: number): string | null => (inCloneWars(year) ? (GRAND_ARMY_TITLE[rank] ?? null) : null);

const isJedi = (s: GameState): boolean => s.character.path === 'jedi';
/** A real commission: a service record above the enlisted ranks (a personal career, not the Order's). */
const commissioned = (s: GameState): boolean => s.ranks.service !== undefined && !s.ranks.service.enlisted;

/** The player's Grand Army title now (a Jedi in the Clone Wars), or null. */
export const selectGrandArmyTitle = (s: GameState): string | null => (isJedi(s) ? grandArmyTitle(s.ranks.rank, yearNow(s)) : null);

/** The mission's command grant, or null (it lives on the mission and ends with it). */
export const selectCommandGrant = (s: GameState): MissionCommand | null => s.duty.mission?.command ?? null;

/** Posted with the Order's own army (the Army of Light's fronts), arrived and not on leave. */
export function selectWithJediArmy(s: GameState): boolean {
  const p = s.duty.posting;
  if (!p || p.arrived === false || s.duty.leave) return false;
  return FRONTS.find((f) => f.id === p.frontId)?.jediArmy === true;
}

/**
 * Whether the player, a Jedi, holds command of military forces at this scope without a story hand-over: a Clone Wars Knight or
 * Master on the ground, a mission's grant of that scope, the Order's own army, or a force of Jedi only. Null for anyone not a
 * Jedi (their own rules apply).
 */
export function jediCommandBasis(s: GameState, scope: CommandScope, o: { jediOnly?: boolean } = {}): 'grandArmy' | 'grant' | 'jediArmy' | 'jediForce' | null {
  if (!isJedi(s)) return null;
  const knightUp = s.ranks.rank === 'knight' || s.ranks.rank === 'master';
  if (scope === 'ground' && knightUp && inCloneWars(yearNow(s))) return 'grandArmy';
  if (selectCommandGrant(s)?.scope.includes(scope)) return 'grant';
  if (knightUp && scope === 'ground' && selectWithJediArmy(s)) return 'jediArmy';
  if (knightUp && o.jediOnly) return 'jediForce';
  return null;
}

/**
 * Whether a story hand-over of command (`commandHanded`) can stand: for a Jedi outside the Clone Wars it cannot (the narrator
 * never grants command), unless the code already recorded a grant or the Jedi holds a commission of their own.
 */
export function storyHandoverAllowed(s: GameState): boolean {
  if (!isJedi(s) || commissioned(s) || inCloneWars(yearNow(s))) return true;
  return selectCommandGrant(s) !== null || selectWithJediArmy(s);
}

/** The refusal's words for a Jedi's story hand-over outside the Clone Wars. */
export const HANDOVER_REFUSED = 'a Jedi holds no military rank outside the Clone Wars: command of military forces comes only from a grant the code records on a mission, never from the story';

// ---- the grant (a mission stage) ----

/**
 * The grant a mission's battle stage brings, decided when the code builds the mission (point 2): a front-line engagement or a fleet
 * action for a Jedi Knight or Master outside the Clone Wars and away from the Order's own army, at the rank's chance. Seeded by the
 * campaign and the mission id, so the campaign's random stream never moves.
 */
export function missionCommandGrant(s: GameState, m: Pick<Mission, 'id' | 'type'>): MissionCommand | null {
  if (!isJedi(s) || commissioned(s)) return null;
  const def = MISSION_COMMAND.byType[m.type];
  const chance = MISSION_COMMAND.chance[s.ranks.rank];
  if (!def || chance === undefined || inCloneWars(yearNow(s)) || selectWithJediArmy(s)) return null;
  const [u] = nextFloat(seedRng(`${s.meta.campaignId}:${m.id}:command`));
  if (u >= chance) return null;
  return { forces: def.forces, title: null, scope: [def.scope], source: 'stage', why: 'the military places the forces of this engagement under the Jedi for the mission' };
}

// ---- NPC Jedi ----

const NPC_JEDI_ROLES = new Set(['jediMaster', 'jediKnight', 'padawan']);
const NPC_ROLE_RANK: Readonly<Record<string, string>> = { jediMaster: 'master', jediKnight: 'knight', padawan: 'padawan' };

/** A canon Jedi's recorded command in a year (point 5), or null. */
export function canonJediCommandAt(canonId: string | null, year: number): CanonJediCommand | null {
  if (!canonId) return null;
  return CANON_JEDI_COMMANDS.find((c) => c.canonId === canonId && year >= -c.fromBby && year <= -c.toBby) ?? null;
}

/**
 * Whether an NPC may command our military forces here: anyone not a Jedi; a Jedi as a Clone Wars General or Commander, by a
 * canon command recorded for the year (a Jedi-only one only over Jedi), with the Order's own army, or over Jedi only.
 */
export function npcMayCommand(s: GameState, npcId: string, scope: CommandScope, o: { jediOnly?: boolean } = {}): boolean {
  const n = s.npcs.byId[npcId];
  if (!n) return false;
  const jedi = n.factionId === 'jediOrder' || NPC_JEDI_ROLES.has(n.role);
  if (!jedi) return true;
  const year = yearNow(s);
  if (grandArmyTitle(NPC_ROLE_RANK[n.role] ?? '', year)) return true;
  const c = canonJediCommandAt(n.canonId, year);
  if (c && c.scope.includes(scope) && (!c.jediForce || o.jediOnly)) return true;
  return o.jediOnly === true || (scope === 'ground' && selectWithJediArmy(s));
}

// ---- the narrator ----

/** The narrator's COMMAND line for a Jedi Padawan, Knight or Master: the military rank (or none) and the grant, the code's. */
export function selectJediCommandLine(s: GameState): string | null {
  if (!isJedi(s) || !['padawan', 'knight', 'master'].includes(s.ranks.rank)) return null;
  const parts: string[] = [];
  const title = selectGrandArmyTitle(s);
  if (title) parts.push(`${title} of the Grand Army of the Republic (the Clone Wars)${s.ranks.rank === 'padawan' ? ', serving under a Jedi General' : ''}`);
  else parts.push('a Jedi holds no military rank in this era: the Order is not part of the military; on a front the Jedi fights alongside the troops, never in command of them, unless the code records a grant');
  const g = selectCommandGrant(s);
  if (g) parts.push(`for this mission only, ${g.forces} ${g.scope.length > 1 ? 'are' : 'is'} under the player's command${g.title ? ` as ${g.title}` : ''} (${g.scope.join(' and ')}); it ends with the mission`);
  if (selectWithJediArmy(s)) parts.push('the Army of Light here is the Order\'s own army, which its Knights and Masters lead');
  const sv = s.ranks.service;
  if (sv) {
    const l = SERVICE_LADDER_BY_ID.get(sv.ladderId);
    parts.push(`a personal commission in ${l?.faction ?? sv.ladderId}${sv.enlisted ? ' (in the ranks)' : ` as ${l?.rungs[sv.rung]?.title ?? 'an officer'}`}, a career apart from the Order's ranks`);
  }
  return `COMMAND (the code's; never give or take a military rank, title or troops in the story): ${parts.join('; ')}.`;
}
