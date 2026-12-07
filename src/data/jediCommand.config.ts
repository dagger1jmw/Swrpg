// Jedi and military command (m9-jedi-command, D-618; Jared, 30 Nov 2026). In every era outside the Clone Wars (22-19 BBY) the
// Jedi are not part of the Republic military and hold no military rank. The Republic (or the New Republic, the Galactic
// Alliance) can place named forces under a Jedi for one mission or campaign; the grant is recorded on the mission and ends with
// it. In the Clone Wars, Knights and Masters are Jedi Generals and Padawans Jedi Commanders in the Grand Army. Jedi may always
// lead Jedi-only forces (a group of Jedi; the Army of Light, the Order's own army in the Light and Darkness War).
// Knowing tactics is not holding rank: the tactics rules (ship-life section 10) are unchanged.

/** Under this training age a Padawan serves only alongside the master (m9-playtest5 item 11, Jared): no grant, no charge. */
export const YOUNG_PADAWAN_AGE = 16;
/**
 * The Clone Wars exception (m9-playtest5 ruling d, Jared, 1 Dec 2026): a Padawan holding Jedi Commander rank may lead troops from this
 * training age (species-scaled), when the master is attached to the same force. Under it, or outside the Clone Wars, the under-16
 * alongside-only rule stands. Ahsoka Tano is the example (The Clone Wars, secondary canon: a Commander at 14).
 */
export const CLONE_WARS_COMMANDER_AGE = 14;

/** The Clone Wars' years (data/wars.ts cloneWars: 22-19 BBY), the only years the Order holds Grand Army ranks. */
export const CLONE_WARS_WAR_ID = 'cloneWars';

/** The Order's titles in the Grand Army (lore: SW_Jedi_Ranks_Councils_Roles_AllEras_Part1; data/eraRanks.ts). */
export const GRAND_ARMY_TITLE: Readonly<Record<string, string>> = { knight: 'Jedi General', master: 'Jedi General', padawan: 'Jedi Commander' };

export type CommandScope = 'ground' | 'fleet';

/**
 * The command role of a mission (m9-jedi-command2, Jared, 30 Nov 2026; amends D-619): set by the code from the assignment itself
 * (its type, where it was launched from and who else is on it), never rolled and never by the narrator.
 * - alongside (the default): the Jedi works with a military unit whose officers command; the Jedi leads only themselves or other Jedi.
 * - attached: on a commander's staff or with a unit for the operation; that officer may give the Jedi charge of a task within it
 *   (a sector, a squad for one objective) for a stage, and can take it back. Recorded per stage.
 * - granted: the assignment is built around the Jedi and needs them to command a unit; recorded on the mission, ended with it.
 * - rank: a rank held commands (the Clone Wars' Jedi Generals and Commanders on the ground). A commission is the service's own.
 */
export type CommandRoleKind = 'alongside' | 'attached' | 'granted' | 'rank';

export interface MissionRoleDef {
  kind: Exclude<CommandRoleKind, 'rank'>;
  /** The unit the Jedi works with, or null (no military unit: the Jedi alone or with other Jedi). */
  unit: string | null;
  /** Who commands it (alongside, attached), or null. */
  officer: string | null;
  /** Attached: the charge the officer gives the Jedi on a stage, by the stage's id. */
  charge?: Readonly<Record<string, string>>;
  /** Granted: the forces under the Jedi and the scope. */
  forces?: string;
  scope?: readonly CommandScope[];
  why: string;
}

const ALONE: MissionRoleDef = { kind: 'alongside', unit: null, officer: null, why: 'no military unit goes with the Jedi; they lead only themselves and any Jedi with them' };

/**
 * Which mission types and launch points give which role (data; the unit and officer words invented). `posted` is a mission launched
 * from a forward base (the military's own operation), `home` one the Order sends from the Temple or its home. Granted is the rare
 * case: a strike the Order sends from home, planned around the Jedi, where no officer of the squad is senior.
 */
export const MISSION_ROLES: Readonly<Record<string, { posted: MissionRoleDef; home: MissionRoleDef }>> = {
  strike: {
    posted: { kind: 'alongside', unit: 'a special-operations team', officer: "the team's sergeant", why: 'the Jedi is sent with a special-operations team; its sergeant commands' },
    home: { kind: 'granted', unit: 'a special-forces squad', officer: null, forces: 'a special-forces squad placed under the Jedi for the strike', scope: ['ground'], why: 'the Order planned the strike around the Jedi; no officer of the squad is senior' },
  },
  frontline: {
    posted: { kind: 'attached', unit: 'the battalion holding the line', officer: "the battalion's commander", charge: { battle: 'a sector of the line', hold: 'the squad holding the position' }, why: "the Jedi is attached to the battalion commander's staff to help hold the line" },
    home: { kind: 'attached', unit: 'the battalion holding the line', officer: "the battalion's commander", charge: { battle: 'a sector of the line', hold: 'the squad holding the position' }, why: "the Jedi is attached to the battalion commander's staff to help hold the line" },
  },
  fleet: {
    posted: { kind: 'alongside', unit: 'the task force', officer: "the task force's commodore", why: 'the Jedi serves aboard; the naval officers command the ships' },
    home: { kind: 'alongside', unit: 'the task force', officer: "the task force's commodore", why: 'the Jedi serves aboard; the naval officers command the ships' },
  },
  rescue: {
    posted: { kind: 'alongside', unit: 'a rescue team', officer: "the team's lieutenant", why: 'the Jedi goes in with a rescue team; its lieutenant commands' },
    home: ALONE,
  },
  recon: {
    posted: { kind: 'alongside', unit: 'a scout team', officer: "the scouts' sergeant", why: 'the Jedi goes with a scout team; its sergeant commands' },
    home: ALONE,
  },
  escort: {
    posted: { kind: 'alongside', unit: 'the convoy', officer: "the convoy's captain", why: "the Jedi escorts a convoy; its captain commands" },
    home: { kind: 'alongside', unit: 'the convoy', officer: "the convoy's captain", why: "the Jedi escorts a convoy; its captain commands" },
  },
  infiltration: { posted: ALONE, home: ALONE },
  manhunt: { posted: ALONE, home: ALONE },
  investigation: { posted: ALONE, home: ALONE },
  diplomacy: { posted: ALONE, home: ALONE },
  joinMaster: { posted: ALONE, home: ALONE },
  // m9-overnight-followup 4: the duty incidents at a posting.
  patrolAmbush: {
    posted: { kind: 'alongside', unit: 'the patrol out of the post', officer: "the patrol's sergeant", why: 'the Jedi is out with a patrol from the post; its sergeant leads it' },
    home: { kind: 'alongside', unit: 'the patrol out of the post', officer: "the patrol's sergeant", why: 'the Jedi is out with a patrol from the post; its sergeant leads it' },
  },
  postIncident: { posted: ALONE, home: ALONE },
};

/** A front posting's role (m9-jedi-command2): the Jedi is sent to help hold the front; its officers command. */
export const POSTING_ROLE: MissionRoleDef = { kind: 'alongside', unit: "the front's forces", officer: "the front's officers", why: 'a posting is an attachment to the war effort: the Jedi helps hold the front; its officers command' };

/**
 * Advising the commander in a Clone Wars fleet battle (m9-jedi-command2; invented, to tune): the chance the commanding officer
 * follows a Jedi General's suggestion, from the Jedi's Tactics (per point over `pivot`) and their standing with that officer
 * (relationship -100..100), within [min, max].
 */
export const FLEET_ADVICE = { base: 0.4, pivot: 40, perTactics: 0.01, perStanding: 0.003, min: 0.1, max: 0.9, outsideCloneWars: 0.15 } as const;

/**
 * The officer's offer of command (m9-jedi-command3; invented, to tune), checked each battle turn. Earned trust: the officer has
 * followed at least `trustFollowed` suggestions and every followed one landed (the round went our way). A weak chain: the commanding
 * officer has fallen and the officer commanding now is `chainGap` or more Tactics below the Jedi. Either needs the Jedi's standing
 * with that officer at `standingMin` or better (an officer the Jedi has no history with is 0, neutral; one who dislikes them, below).
 */
export const HANDOVER_OFFER = { trustFollowed: 2, chainGap: 20, standingMin: 0 } as const;

/**
 * The naval chain (m9-jedi-command2; invented, to tune): a heavy hit on the flagship (it drops to crippled or disabled) strikes
 * the bridge at this chance, and the officer commanding is down; command runs down the naval officers (the first officer, then the
 * other ships' captains, each at the side's ordinary crew level). Only when no naval officer is left does a Jedi aboard take command.
 */
export const BRIDGE_CASUALTY = { chance: 0.25 } as const;

/**
 * Canon Clone Wars Jedi and the ships they sailed in (m9-jedi-command2): the ship and its admiral are recorded; the Jedi is aboard
 * and advises. From the lore files (SW_Starships_Classes.md, Named ships; the admiral on the roster by id). Since m9-fix-yularen
 * (D-627) one row per ship, Jedi and class span: a ship The Clone Wars shows as a Venator before the Venator's pre-2008 entry
 * (20 BBY) is an Acclamator then (`fitted`), keeping its name and battles. `lostBby`: the ship is destroyed in that year and no
 * row runs past it (the Resolute at Sullust, 20 BBY; Yularen escaped).
 */
export interface CloneWarsFlagshipRecord {
  jediCanonId: string;
  ship: string;
  classId: string;
  commander: string;
  commanderCanonId: string | null;
  fromBby: number;
  toBby: number;
  /** The class is fitted to the pre-2008 dates (D-627). */
  fitted?: string;
  lostBby?: number;
  source: string;
}
const FIT = 'class fitted to pre-2008 dates; TCW shows a Venator';
const NAMED = 'SW_Starships_Classes.md › Named ships';
const YUL = 'SW_Characters_12_CloneWars.md › Wullf Yularen';
const YULAREN = { commander: 'Admiral Wullf Yularen', commanderCanonId: 'lore:wullf-yularen' } as const;
export const CLONE_WARS_FLAGSHIPS: readonly CloneWarsFlagshipRecord[] = [
  { jediCanonId: 'lore:anakin-skywalker', ship: 'Resolute', classId: 'acclamator', ...YULAREN, fromBby: 22, toBby: 21, fitted: FIT, source: `${NAMED} (the Resolute: Bothawui, Kothlis, Lanteeb, Ryloth, Devaron); ${YUL}` },
  { jediCanonId: 'lore:anakin-skywalker', ship: 'Resolute', classId: 'venator', ...YULAREN, fromBby: 20, toBby: 20, lostBby: 20, source: `${NAMED} (the Resolute, a Venator from 20 BBY; destroyed at Sullust, 20 BBY); ${YUL}` },
  { jediCanonId: 'lore:obi-wan-kenobi', ship: 'Spirit of the Republic', classId: 'acclamator', ...YULAREN, fromBby: 22, toBby: 22, fitted: FIT, source: `${NAMED} (the Spirit of the Republic: Yularen's flagship early in the war, Kenobi to and from Tatooine, Teth, 22 BBY); ${YUL}` },
  { jediCanonId: 'lore:mace-windu', ship: 'Indomitable', classId: 'acclamator', ...YULAREN, fromBby: 21, toBby: 21, fitted: FIT, source: `${NAMED} (the Indomitable: Kothlis and Lanteeb, 21 BBY; Windu and Yularen coordinated the attacks from it at Lanteeb); ${YUL}` },
];

/** A canon Jedi's dated command (point 5): the grant the lore records, kept as data. Their hand-set Tactics are unchanged. */
export interface CanonJediCommand {
  canonId: string;
  fromBby: number;
  toBby: number;
  /** The title the source gives, or null. */
  title: string | null;
  forces: string;
  scope: readonly CommandScope[];
  /** A Jedi-only force (a strike team of Jedi): not a military grant. */
  jediForce?: boolean;
  /** The span or the forces are a reading of the lore, not stated. */
  reading?: boolean;
  source: string;
}

const MW = 'SW_Characters_06_MandalorianWars';
const GGW = 'SW_Characters_09_GGW_ColdWar';

export const CANON_JEDI_COMMANDS: readonly CanonJediCommand[] = [
  { canonId: 'lore:revan', fromBby: 3964, toBby: 3963, title: null, forces: 'the Revanchists and the Republic forces they joined in the Mandalorian Wars', scope: ['ground', 'fleet'], reading: true, source: `${MW} (led the Revanchists from 3,964; sanctioned 3,963)` },
  { canonId: 'lore:revan', fromBby: 3962, toBby: 3960, title: 'Supreme Commander', forces: 'the Republic\'s forces in the Mandalorian Wars', scope: ['ground', 'fleet'], source: `${MW} (Tol Cressa made Revan Supreme Commander after Duro, 3,962; Malachor V, 3,960)` },
  { canonId: 'lore:meetra-surik', fromBby: 3964, toBby: 3960, title: 'Jedi General', forces: 'half of Revan\'s forces at Malachor V', scope: ['ground', 'fleet'], reading: true, source: `${MW} (rose to Jedi General; Revan gave her half his forces at Malachor V; from about 3,964, a reading)` },
  { canonId: 'lore:satele-shan', fromBby: 3667, toBby: 3667, title: null, forces: 'fellow Jedi and the forces of the Republic Military at Alderaan', scope: ['ground', 'fleet'], source: `${GGW} (the Battle of Alderaan, 3,667; "fellow Jedi and the forces of the Republic Military")` },
  { canonId: 'lore:satele-shan', fromBby: 3641, toBby: 3637, title: null, forces: 'her fleet in the Galactic War', scope: ['fleet'], reading: true, source: `${GGW} ("her fleet"; Satele Shan's fleet against the Revanites; the span a reading)` },
  { canonId: 'lore:orgus-din', fromBby: 3661, toBby: 3653, title: null, forces: 'the Republic Special Forces in the Minos Cluster', scope: ['ground'], reading: true, source: `${GGW} (in the Minos Cluster in 3,661, where the Special Forces were the only military available; with Tavus at the Sacking, 3,653)` },
  { canonId: 'lore:tol-braga', fromBby: 3640, toBby: 3640, title: null, forces: 'the Jedi strike team sent against the Emperor', scope: ['ground'], jediForce: true, source: `${GGW} (Tol Braga's strike team, 3,640)` },
  { canonId: 'lore:kao-cen-darach', fromBby: 3681, toBby: 3681, title: null, forces: 'the Jedi and Republic defenders of Korriban', scope: ['ground'], reading: true, source: `${GGW} (the Fall of Korriban, 3,681, where he was killed)` },
];
