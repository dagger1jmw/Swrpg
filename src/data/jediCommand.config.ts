// Jedi and military command (m9-jedi-command, D-618; Jared, 30 Nov 2026). In every era outside the Clone Wars (22-19 BBY) the
// Jedi are not part of the Republic military and hold no military rank. The Republic (or the New Republic, the Galactic
// Alliance) can place named forces under a Jedi for one mission or campaign; the grant is recorded on the mission and ends with
// it. In the Clone Wars, Knights and Masters are Jedi Generals and Padawans Jedi Commanders in the Grand Army. Jedi may always
// lead Jedi-only forces (a group of Jedi; the Army of Light, the Order's own army in the Light and Darkness War).
// Knowing tactics is not holding rank: the tactics rules (ship-life section 10) are unchanged.

/** The Clone Wars' years (data/wars.ts cloneWars: 22-19 BBY), the only years the Order holds Grand Army ranks. */
export const CLONE_WARS_WAR_ID = 'cloneWars';

/** The Order's titles in the Grand Army (lore: SW_Jedi_Ranks_Councils_Roles_AllEras_Part1; data/eraRanks.ts). */
export const GRAND_ARMY_TITLE: Readonly<Record<string, string>> = { knight: 'Jedi General', master: 'Jedi General', padawan: 'Jedi Commander' };

export type CommandScope = 'ground' | 'fleet';

/**
 * A mission's battle stage that can come with command (invented, to tune): when the code builds a front-line engagement or a
 * fleet action for a Jedi Knight or Master outside the Clone Wars (and not with the Order's own army), it rolls whether the
 * military places the stage's forces under them for the mission. The roll is seeded by the mission (it never moves the
 * campaign's random stream). The forces' names are invented; the lore gives no temporary title for these, so none is set.
 */
export const MISSION_COMMAND: {
  readonly byType: Readonly<Record<string, { scope: CommandScope; forces: string }>>;
  readonly chance: Readonly<Record<string, number>>;
} = {
  byType: {
    frontline: { scope: 'ground', forces: 'the battalion holding the line, with its armour and artillery' },
    fleet: { scope: 'fleet', forces: 'the task force sent against the enemy fleet' },
  },
  chance: { knight: 0.25, master: 0.5 },
};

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
