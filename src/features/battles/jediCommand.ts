// Jedi and military command (m9-jedi-command, D-618; Jared, 30 Nov 2026; spec/ground-command.md section 1a). Pure rules and
// selectors: who among the Jedi holds command, and on what basis.
// - The Clone Wars (22-19 BBY): Knights and Masters are Jedi Generals, Padawans Jedi Commanders, in the Grand Army.
// - Every other era: the Order is not part of the military and a Jedi holds no military rank. A Jedi commands military forces only
//   by a grant recorded on the mission (named forces, a temporary title when the source gives one), which ends with the mission.
//   The narrator cannot grant it (a story hand-over is refused); a mission stage or a validated world event can.
// - Jedi may always lead Jedi-only forces: a group of Jedi, or the Army of Light (the Order's own army) on its fronts.
// - A Jedi with a real commission (a service record) commands by that service, a personal career apart from the Order's ranks.
// Knowing tactics is not holding rank (the tactics rules are unchanged).
import { CANON_JEDI_COMMANDS, CLONE_WARS_FLAGSHIPS, CLONE_WARS_WAR_ID, FLEET_ADVICE, GRAND_ARMY_TITLE, MISSION_ROLES, POSTING_ROLE, type CanonJediCommand, type CommandScope, type MissionRoleDef } from '../../data/jediCommand.config';
import { FRONTS } from '../../data/missions.config';
import { SERVICE_LADDER_BY_ID } from '../../data/serviceRanks';
import { WARS } from '../../data/wars';
import { dateFromAbsDay } from '../../engine/calendar';
import type { GameState } from '../../state/gameState';
import type { Mission, MissionCommand, MissionRole } from '../duty/selectors';
import type { Battle } from './rules';
import { selectTrainingAge } from '../character/selectors';
import { CLONE_WARS_COMMANDER_AGE, YOUNG_PADAWAN_AGE } from '../../data/jediCommand.config';
import { selectMasterPresent } from '../duty/selectors';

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
 * Whether a story hand-over of command (`commandHanded`) can stand. Ground: for a Jedi outside the Clone Wars it cannot (the narrator
 * never grants command), unless the code already recorded a grant or the Jedi is with the Order's own army. Fleet (m9-jedi-command2):
 * never for a Jedi, in any era, the Clone Wars included (admirals and naval captains command the ships); only a recorded fleet grant.
 * A Jedi with a commission of their own commands by it.
 */
export function storyHandoverAllowed(s: GameState, scope: CommandScope = 'ground'): boolean {
  if (!isJedi(s) || commissioned(s)) return true;
  if (scope === 'fleet') return selectCommandGrant(s)?.scope.includes('fleet') === true;
  if (inCloneWars(yearNow(s))) return true;
  return selectCommandGrant(s) !== null || selectWithJediArmy(s);
}

/** The refusal's words for a Jedi's story hand-over outside the Clone Wars. */
export const HANDOVER_REFUSED = 'a Jedi holds no military rank outside the Clone Wars: command of military forces comes only from a grant the code records on a mission, never from the story';
/** The refusal's words for a story's fleet hand-over to a Jedi (m9-jedi-command2: every era, the Clone Wars included). */
export const FLEET_HANDOVER_REFUSED = 'a Jedi never takes a fleet from the story: admirals and naval captains command the ships (in the Clone Wars too; a Jedi General aboard advises), and a Jedi takes command only when no naval officer is left or the commanding officer hands it over in the code';

// ---- the command role (m9-jedi-command2) ----

const KNIGHT_UP = new Set(['knight', 'master']);
const ORDER_RANKS = new Set(['padawan', 'knight', 'master']);
/** Launched from a forward base: posted to a front and not on leave (missions.ts missionBase). */
const postedNow = (s: GameState): boolean => !!s.duty.posting && !s.duty.leave;

const roleOf = (d: Pick<MissionRoleDef, 'kind' | 'unit' | 'officer' | 'why'>): MissionRole => ({ kind: d.kind, unit: d.unit, officer: d.officer, charge: null, takenBack: null, why: d.why });
const rankRole = (unit: string, officer: string | null, why: string): MissionRole => ({ kind: 'rank', unit, officer, charge: null, takenBack: null, why });

/**
 * A mission's command role, set by the code from the assignment itself (point 1): its type, where it is launched from (a forward
 * base: the military's operation; the Temple: the Order's), and who else is on it (a Padawan's master holds what the assignment
 * gives). Never rolled. In the Clone Wars the ground is commanded by Grand Army rank and the fleet by its admirals (point 2). Null for
 * anyone not a Jedi of the Order's ranks, and for a commissioned Jedi (the service's rank commands).
 */
export function missionRoleFor(s: GameState, m: Pick<Mission, 'type'> & { party?: Pick<Mission['party'], 'masterId'> }): { role: MissionRole; command: MissionCommand | null } | null {
  const rank = s.ranks.rank;
  if (!isJedi(s) || commissioned(s) || !ORDER_RANKS.has(rank)) return null;
  if (selectYoungPadawan(s)) return { role: YOUNG_ROLE, command: null };
  const fleet = m.type === 'fleet';
  if (inCloneWars(yearNow(s))) {
    if (fleet) return { role: roleOf({ kind: 'alongside', unit: 'the fleet', officer: 'the admiral', why: 'admirals and naval captains command the ships and fleets; a Jedi aboard advises' }), command: null };
    return { role: rankRole('the clone forces of the operation', rank === 'padawan' ? 'the Jedi General' : null, rank === 'padawan' ? 'a Jedi Commander leads clone troops under the Jedi General' : 'a Jedi General commands the clone forces by Grand Army rank'), command: null };
  }
  if (!fleet && KNIGHT_UP.has(rank) && selectWithJediArmy(s)) return { role: rankRole('the Army of Light', null, "the Order's own army, which its Knights and Masters lead"), command: null };
  const defs = MISSION_ROLES[m.type];
  const def = defs ? (postedNow(s) ? defs.posted : defs.home) : null;
  const noUnit = roleOf({ kind: 'alongside', unit: null, officer: null, why: 'no military unit goes with the Jedi; they lead only themselves and any Jedi with them' });
  if (!def) return rank === 'padawan' && (s.ranks.masterId !== null || (m.party?.masterId ?? null) !== null) ? { role: { ...noUnit, officer: 'your master', why: "no military unit goes with them; the Padawan serves at the master's side" }, command: null } : { role: noUnit, command: null };
  if (def.kind === 'granted') {
    // A Padawan, or a mission with the master on it: the master holds the grant; the Padawan serves at their side.
    if (!KNIGHT_UP.has(rank) || (m.party?.masterId ?? null) !== null) return { role: roleOf({ kind: 'alongside', unit: def.unit, officer: 'your master', why: `${def.unit ?? 'the unit'} is placed under your master; you serve at their side` }), command: null };
    return { role: roleOf(def), command: { forces: def.forces ?? def.unit ?? 'the unit', title: null, scope: [...(def.scope ?? ['ground'])], source: 'assignment', why: def.why } };
  }
  const role = roleOf(def);
  // A Padawan with a master and no unit serves at the master's side (m9-playtest6 item 10: "alongside no military unit").
  if (rank === 'padawan' && role.kind === 'alongside' && !role.unit && (s.ranks.masterId !== null || (m.party?.masterId ?? null) !== null)) return { role: { ...role, officer: 'your master', why: "no military unit goes with them; the Padawan serves at the master's side" }, command: null };
  return { role, command: null };
}

/**
 * A Padawan under YOUNG_PADAWAN_AGE by the species' training age (m9-playtest5 item 11: a 13-year-old was given "charge of a sector of
 * the line"): serves only alongside the master, with no command granted and no charge of their own. The Clone Wars exception
 * (m9-playtest5 ruling d): a Jedi Commander from CLONE_WARS_COMMANDER_AGE whose master is attached to the same force (with them, or on
 * the same mission) leads troops by Grand Army rank.
 */
export const selectYoungPadawan = (s: GameState): boolean => {
  if (s.ranks.rank !== 'padawan') return false;
  const age = selectTrainingAge(s);
  if (age >= YOUNG_PADAWAN_AGE) return false;
  return !(inCloneWars(yearNow(s)) && age >= CLONE_WARS_COMMANDER_AGE && masterAttached(s));
};

/** The Padawan's master is attached to the same force (ruling d): on the mission with them, else with them (posted together). */
function masterAttached(s: GameState): boolean {
  const id = s.ranks.masterId;
  const m = s.duty.status === 'mission' ? s.duty.mission : null;
  if (m) return id !== null && m.party.masterId === id;
  return selectMasterPresent(s);
}
const YOUNG_ROLE: MissionRole = { kind: 'alongside', unit: null, officer: 'your master', charge: null, takenBack: null, why: 'a young Padawan serves only at the master’s side: no command and no charge of their own' };

/** The mission's role now: the recorded one, or (a save made before it) read from the assignment. */
export function selectMissionRole(s: GameState): MissionRole | null {
  const m = s.duty.mission;
  if (!m) return null;
  return m.role ?? missionRoleFor(s, m)?.role ?? null;
}

/** A front posting's role (point 1), off a mission: alongside the front's forces; by rank in the Clone Wars; the Order's own army. */
export function selectPostingRole(s: GameState): MissionRole | null {
  const p = s.duty.posting;
  if (!p || p.arrived === false || s.duty.leave || !isJedi(s) || commissioned(s) || !ORDER_RANKS.has(s.ranks.rank)) return null;
  if (selectYoungPadawan(s)) return YOUNG_ROLE;
  if (inCloneWars(yearNow(s))) return rankRole("the front's clone forces", null, s.ranks.rank === 'padawan' ? 'a Jedi Commander under the Jedi General' : 'a Jedi General by Grand Army rank');
  if (KNIGHT_UP.has(s.ranks.rank) && selectWithJediArmy(s)) return rankRole('the Army of Light', null, "the Order's own army");
  return roleOf(POSTING_ROLE);
}

/** The role in force now: the mission's, else the posting's, else none. */
export const selectCommandRole = (s: GameState): MissionRole | null => selectMissionRole(s) ?? selectPostingRole(s);

/**
 * The part a role gives a Jedi in a ground battle the player does not command (point 1): alongside, in the line (they lead only
 * themselves); attached, leading the sector the officer gave them charge of, else in the line. Null: no role, or a rank or a grant
 * (the old rules decide: a Jedi leads a sector).
 */
export function groundPartOfRole(s: GameState): 'leader' | 'soldier' | null {
  const r = selectCommandRole(s);
  if (!r || r.kind === 'rank' || r.kind === 'granted') return null;
  if (r.kind === 'attached') return r.charge ? 'leader' : 'soldier';
  return 'soldier';
}

/** The charge an attached role's officer gives for a stage (data), or null: none while one is held, none again on a stage it was taken back on. */
export function chargeForStage(s: GameState, stageId: string): string | null {
  const m = s.duty.mission;
  const r = selectMissionRole(s);
  if (!m || !r || r.kind !== 'attached' || selectYoungPadawan(s)) return null;
  if (r.charge || r.takenBack?.stageId === stageId) return null;
  const defs = MISSION_ROLES[m.type];
  return (postedNow(s) ? defs?.posted : defs?.home)?.charge?.[stageId] ?? null;
}

// ---- the Clone Wars fleet (point 2) ----

export type CloneWarsFlagship = (typeof CLONE_WARS_FLAGSHIPS)[number];

/** A canon Clone Wars Jedi present (or on the mission) whose ship and admiral are recorded, or null. */
export function cloneWarsFlagshipHere(s: GameState, presentIds: readonly string[]): CloneWarsFlagship | null {
  const year = yearNow(s);
  if (!inCloneWars(year)) return null;
  const m = s.duty.mission;
  const ids = [...presentIds, ...(m ? [m.party.masterId, m.party.padawanId, ...m.party.allyIds] : [])].filter((x): x is string => !!x);
  for (const id of ids) {
    const c = s.npcs.byId[id]?.canonId;
    const f = c ? CLONE_WARS_FLAGSHIPS.find((x) => x.jediCanonId === c && year >= -x.fromBby && year <= -x.toBby) : undefined;
    if (f) return f;
  }
  return null;
}

/**
 * Whether the player, aboard a fleet battle they do not command, advises, and the penalty on the follow chance (or null): a
 * Knight or Master of the Order, no commission. In the Clone Wars as a Jedi General (no penalty); in every other era only on a
 * mission or posting as alongside or attached (m9-jedi-command3: not a passenger with no part), at FLEET_ADVICE.outsideCloneWars
 * off the chance, since the Jedi is not part of the fleet.
 */
export function fleetAdvicePenalty(s: GameState): number | null {
  if (!isJedi(s) || commissioned(s) || !KNIGHT_UP.has(s.ranks.rank)) return null;
  if (inCloneWars(yearNow(s))) return 0;
  const r = selectCommandRole(s);
  return r && (r.kind === 'alongside' || r.kind === 'attached') ? FLEET_ADVICE.outsideCloneWars : null;
}

/** An NPC Jedi Knight or Master aboard with the player (present, or on the mission), for the same advising rules (m9-jedi-command3). */
export function npcJediAboard(s: GameState, presentIds: readonly string[]): string | null {
  const m = s.duty.mission;
  const ids = [...(m ? [m.party.masterId, ...m.party.allyIds] : []), ...presentIds].filter((x): x is string => !!x);
  return ids.find((id) => { const n = s.npcs.byId[id]; return !!n && (n.role === 'jediKnight' || n.role === 'jediMaster') && n.status === 'active'; }) ?? null;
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

/** The role in the narrator's words (point 3). */
function roleWords(r: MissionRole, where: 'mission' | 'posting'): string | null {
  if (r.kind === 'rank') return null;
  if (r.kind === 'granted') return `role: granted (the assignment is built around the Jedi: ${r.why})`;
  if (r.kind === 'attached') {
    const who = r.officer ?? 'the officer';
    const now = r.charge ? `${who} has given the Jedi charge of ${r.charge.what} for this stage, and can take it back` : r.takenBack ? `${who} took the Jedi's charge back (${r.takenBack.why}); the Jedi fights where they are sent` : 'no charge given now; the Jedi fights where the officer sends them';
    return `role: attached to ${who}${r.unit ? ` (${r.unit})` : ''} for the operation; ${now}`;
  }
  if (!r.unit && r.officer === 'your master') return `role: alongside your master on this ${where}; the Padawan serves at the master's side and commands no one`;
  return `role: ${r.unit ? `alongside ${r.unit}` : 'with no military unit'}${r.officer && r.unit ? `, whose officers command (${r.officer})` : ''} on this ${where}; the Jedi leads only themselves and any Jedi with them`;
}

/** The narrator's COMMAND line for a Jedi Padawan, Knight or Master: the military rank (or none), the role and the grant, the code's. */
export function selectJediCommandLine(s: GameState): string | null {
  if (!isJedi(s) || !ORDER_RANKS.has(s.ranks.rank)) return null;
  const parts: string[] = [];
  const title = selectGrandArmyTitle(s);
  if (title) parts.push(`${title} of the Grand Army of the Republic (the Clone Wars)${s.ranks.rank === 'padawan' ? ', serving under a Jedi General' : ''}, on the ground; in the fleet admirals and naval captains command the ships and a Jedi aboard advises`);
  else parts.push('a Jedi holds no military rank in this era: the Order is not part of the military; on a front the Jedi fights alongside the troops, never in command of them, unless the code records a grant');
  const mr = selectMissionRole(s);
  const r = mr ?? selectPostingRole(s);
  const rw = r ? roleWords(r, mr ? 'mission' : 'posting') : null;
  if (rw) parts.push(rw);
  const g = selectCommandGrant(s);
  if (g) parts.push(`for this mission only, ${g.forces} ${g.scope.length > 1 ? 'are' : 'is'} under the player's command${g.title ? ` as ${g.title}` : ''} (${g.scope.join(' and ')}); it ends with the mission`);
  if (selectWithJediArmy(s)) parts.push("the Army of Light here is the Order's own army, which its Knights and Masters lead");
  const b = s.battles.active as Battle | null;
  if (b?.kind === 'fleet' && b.advisor) {
    if (b.role === 'commander') parts.push(`in this fleet battle the Jedi now commands, for the rest of this battle only: ${b.advisor.tookCommand ?? 'command was handed over'}`);
    else if (b.advisor.offer) parts.push(`${b.advisor.offer.by} has offered the Jedi command for the rest of this battle; the player's choice, not the story's`);
    else parts.push(`in this fleet battle ${b.player.commander.name} commands ${b.advisor.ship ? `the ${b.advisor.ship} and ` : ''}the fleet; the Jedi is aboard as an advisor (whether the officer follows advice is the code's)`);
  }
  const sv = s.ranks.service;
  if (sv) {
    const l = SERVICE_LADDER_BY_ID.get(sv.ladderId);
    parts.push(`a personal commission in ${l?.faction ?? sv.ladderId}${sv.enlisted ? ' (in the ranks)' : ` as ${l?.rungs[sv.rung]?.title ?? 'an officer'}`}, a career apart from the Order's ranks`);
  }
  return `COMMAND (the code's; never give or take a military rank, title or troops in the story): ${parts.join('; ')}.`;
}
