// The Jedi Padawan path (m9-padawan-path, Jared, 29 Nov 2026; D-604 to D-607; spec padawan-path.md): the Gathering, the
// Apprentice Tournament and master selection. Every age is a training age (D-474, D-603). Every number here is invented, to
// tune, unless a source is given.
//
// Lore (Legends): the Gathering is a crystal rite for Initiates, attested c. 20 BBY on Ilum (The Clone Wars "The Gathering";
// SW_Lightsabers_Crystals_Materials_AllEras); for the SWTOR era Ilum is a trek for Jedi building lightsabers
// (SW_Ilum_Temple_CrystalCaves ruling 2), no Gathering is attested (SW_Jedi_Daily_Life_Training_OldRepublic "not found"). The
// Apprentice Tournament is attested at the Coruscant Temple (The Jedi Path; undated), and lore batch 13 ruling 1 did not adopt it
// for 3,681-3,653 BBY. m9-padawan-tune (Jared, 30 Nov 2026; D-611): before the Ruusan Reformation neither is held: the second
// Initiate test is the build with the master's crystals (the lore's pre-Ruusan form) and the masters choose on the record; both
// stay on the research queue.
import { ENTRANT_NAMES_BY_SEX, MASTER_NAMES_BY_SEX } from './npcSex';

/** The Gathering: the training-age window, and before the Initiate Trials (they open at 10 with the competence). */
export const GATHERING = {
  /** The scheduled training age is drawn (seeded per campaign) in this window. */
  window: [9, 10] as const,
  /** Before this calendar year the rite is invented (no attestation; research queue). */
  attestedFrom: -1000,
} as const;

/**
 * Where a Gathering goes, by date (one dated list, D-438): the nearest documented crystal source. Ilum's caves from its first
 * dated Jedi use (3,951 BBY, crystals.ts); before that Dantooine's (the Jedi's source before Ilum was found).
 */
export const GATHERING_SITES: readonly { world: string; fromYear: number; toYear: number; source: string }[] = [
  { world: 'Dantooine', fromYear: -100000, toYear: -3952, source: "crystals.ts dantari: 'popular with the Jedi before Ilum's better source was found'" },
  { world: 'Ilum', fromYear: -3951, toYear: 1000, source: 'crystals.ts ilum (first dated use 3,951 BBY); the Gathering on Ilum c. 20 BBY' },
];

/** The crystal chooses: a rare crystal's weight against a common one's (by crystal rarity), and how the Force profile shifts it. */
export const CRYSTAL_ROLL = { commonWeight: 1, rareWeight: 0.08, rarePerForceLevel: 0.004 } as const;

/** Blade colours a site's crystals give (Ilum: always blue or green, crystals.ts); the Force profile weighs them. */
export const SITE_COLOURS: Readonly<Record<string, readonly string[]>> = { Ilum: ['blue', 'green'], Dantooine: ['blue', 'green', 'yellow'] };

/** The design screen's options; only a curved hilt has an effect (Makashi, below). */
export const HILT_DESIGN = {
  style: ['straight', 'curved', 'ridged', 'flared'] as const,
  material: ['durasteel', 'bronzium', 'cortosis-laced alloy', 'wood-inlaid', 'electrum'] as const,
  length: ['short', 'standard', 'long'] as const,
  emitter: ['plain', 'shrouded', 'crowned', 'forked'] as const,
} as const;
/**
 * Rare and prestige hilt materials (m9-overnight 3.5; playtest 9d: an Initiate was offered cortosis-laced alloy and electrum): they need a
 * Knight's rank or better (access through one's own standing). An Initiate or Padawan builds from the Temple's standard training materials.
 */
export const HILT_RARE_MATERIALS: readonly string[] = ['cortosis-laced alloy', 'electrum'];
export const HILT_RARE_FROM_RANKS: readonly string[] = ['knight', 'master', 'lord', 'darth'];
export const hiltMaterialsFor = (rank: string): readonly string[] => (HILT_RARE_FROM_RANKS.includes(rank) ? HILT_DESIGN.material : HILT_DESIGN.material.filter((m) => !HILT_RARE_MATERIALS.includes(m)));
export type HiltDesign = { style: (typeof HILT_DESIGN.style)[number]; material: (typeof HILT_DESIGN.material)[number]; length: (typeof HILT_DESIGN.length)[number]; emitter: (typeof HILT_DESIGN.emitter)[number] };

/** A curved hilt adds this to the Makashi level the duel reads (read as levels, not d20 points; to confirm). */
export const CURVED_HILT_MAKASHI = 3;

// The build (D-614) is the Initiate Trials' Force Control check (ranks.config TRIALS.initiate.buildCheck); D-604's Repair and Force Control
// ratings are gone.

/** The Apprentice Tournament: once a year at the home base, for Initiates who passed the Trials and are not chosen. */
export const TOURNAMENT = {
  /** The day of the year (the 368-day calendar: month and day). */
  month: 6,
  day: 15,
  /** A notice and a skip stop this many days before it. */
  noticeDays: 7,
  /** Opponents drawn from the selection population (NPC Initiates of the same stage). */
  opponents: 3,
  /** Generated Knights and Masters watching, besides the canon Jedi at the home base. */
  generatedMasters: 9,
  /**
   * Held from this calendar year (the Ruusan Reformation, D-611): before it there is no tournament and the masters choose on the
   * record on the same yearly day. Its attestation before 1,000 BBY stays on the research queue (lore batch 13 ruling 1).
   */
  attestedFrom: -1000,
} as const;

/** The three Jedi types (D-427's archetypes). */
export const JEDI_TYPES = ['guardian', 'consular', 'sentinel'] as const;
export type JediType = (typeof JEDI_TYPES)[number];
export const TYPE_OF_ARCHETYPE: Readonly<Record<string, JediType>> = { jediGuardian: 'guardian', jediConsular: 'consular', jediSentinel: 'sentinel' };

/** Field level 0 (Temple-based) to 1 (frequently in hard field work), from the archetype before traits and combat share. */
export const FIELD_BASE: Readonly<Record<JediType, number>> = { guardian: 0.7, sentinel: 0.6, consular: 0.35 };

/** Traits that lean an Initiate (or a generated master) toward the field (+) or the Temple (-). */
export const FIELD_TRAIT_LEAN: Readonly<Record<string, number>> = {
  reckless: 0.15, hotHeaded: 0.1, ambitious: 0.1, proud: 0.05, idealistic: 0.05, loyal: 0.05, warVeteran: 0.1,
  cautious: -0.1, curious: -0.1, patient: -0.05, reserved: -0.05, compassionate: -0.05, disciplined: 0,
};

/**
 * Temperament complements: an Initiate's trait and the master traits that score higher with it (a hot-headed, reckless or
 * impatient Initiate does better with a patient, level-headed master).
 */
export const TEMPERAMENT_COMPLEMENTS: Readonly<Record<string, readonly string[]>> = {
  hotHeaded: ['patient', 'disciplined', 'reserved'],
  reckless: ['cautious', 'patient', 'disciplined'],
  stubborn: ['patient', 'witty'],
  proud: ['disciplined', 'compassionate'],
  ambitious: ['disciplined', 'patient'],
  cautious: ['idealistic', 'loyal'],
  reserved: ['witty', 'compassionate'],
  curious: ['patient', 'disciplined'],
  witty: ['reserved', 'disciplined'],
};

/** The score's parts (Jared): the training record and traits 60%, the tournament 40%. */
export const SELECTION_WEIGHTS = { record: 0.6, tournament: 0.4 } as const;
/** Only masters whose field level is within this of the Initiate's lean roll (else every master of the type). */
export const FIELD_BAND = 0.35;
/** How many of the best-scoring masters roll to choose, in order. */
export const TOP_MASTERS = 3;

/**
 * m9-padawan-tune (Jared, 30 Nov 2026; D-609): stronger is chosen sooner. A master's chance to choose rises smoothly with how strong
 * the Initiate is for that master (record and tournament 60/40; before the Ruusan Reformation the record alone): linear from `min`
 * at strength 0 to `max` at strength 1 (invented; calibrated so the Average is chosen about 65% at its first tournament with three
 * masters rolling). It replaces D-606's year of S / 940 chances times a fit factor 0.3-0.8. It never falls as the record or the
 * tournament rises; the fit (field match, temperament, unconventionality) decides which masters roll, not how likely.
 */
export const CHOOSE_CHANCE = { min: 0.03, max: 0.61 } as const;
/**
 * The same line for a choosing on the record alone (before the Ruusan Reformation, D-611): the record's strength is the percentile
 * among Initiates (the Average's about 0.2), not lifted by the tournament's restraint and composure, so the line is set for the
 * same Average target (about 65% at the first selection; invented, calibrated).
 */
export const CHOOSE_CHANCE_RECORD = { min: 0.21, max: 0.61 } as const;
/**
 * The record's strength for a master (D-609): the form's percentile among Initiates of the stage weighed by the master's field
 * level and the Force's (Force Control and Force Sense) by the rest (a field-heavy master looks at the blade, a Temple master at
 * the Force); plus what standing adds besides the skill percentile (deeds, relationships, missions, the quiz) as a share of 100,
 * capped here (invented).
 */
export const RECORD_STRENGTH = { standingExtraCap: 0.3 } as const;
/** Each type keeps at least TOP_MASTERS candidates within the field band of any lean: generated ones fill the gap at this spacing. */
export const MASTER_TOPUP_SPREAD = 0.08;

/**
 * Before the Ruusan Reformation (Jared, 30 Nov 2026; D-611; SW_Jedi_Daily_Life_Training_OldRepublic, Initiate Trials, pre-Ruusan:
 * "the second test was originally building a lightsaber with crystals provided by the Master"): no Gathering, the build is the
 * second Initiate Trial, no Apprentice Tournament; the masters choose on the record alone.
 */
export const RUUSAN_YEAR = -1000;
/** A date before the Reformation (calendar year). */
export const preRuusan = (year: number): boolean => year < RUUSAN_YEAR;

/**
 * Ambition and temper (Jared, 30 Nov 2026; D-610): the temperaments read on this rule and their track (Reckless rides on the
 * Hot-headed track; m9-padawan-tune2, D-616: Proud joins it too, its recovery read from humility instead of temper). Stubborn stays out.
 */
export const TEMPER_TRACK: Readonly<Record<string, 'ambition' | 'fire'>> = { ambitious: 'ambition', hotHeaded: 'fire', reckless: 'fire', proud: 'fire' };

/**
 * A Proud Initiate's humility record (D-616; invented, to tune), -1..1 like the level-headedness record: each bout lost gracefully
 * (lost, not given up, in a round without a taunt) and each humble moment (accepting correction, losing gracefully) count for it; a
 * taunt in the bouts and a gloat count against it, and either is a confirmed flaw.
 */
export const HUMILITY = { gracefulLoss: 0.15, gracefulMax: 0.3, humble: 0.3, gloat: -0.8, taunt: -0.25, momentsMax: 0.6 } as const;
export const TEMPER = {
  /** "Talent backs it": the talent score (the record percentile 60%, the tournament's win share 40%) at or above this (top 15%; invented). */
  backsAt: 0.85,
  /** Too far ahead to wait another year: the bar for early selection by an absent master (top 3%; invented). */
  earlyAt: 0.97,
  /** Talent not backing it: the first selection's chance multiplier (-15% relative; invented). */
  firstPenalty: 0.85,
  /** At each later selection the penalty halves with a neutral record (invented). */
  penaltyDecay: 0.5,
  /** The level-headedness record moves the multiplier by up to this either way (L from -1 to 1; invented). */
  recordWeight: 0.25,
  /** The multiplier stays in this band: a trait delays selection, never denies it (D-610 c). */
  floor: 0.6,
  ceiling: 1.2,
  /** Pushed-through exchanges in one tournament that read as reckless from this many (invented). */
  recklessPushes: 8,
  /** A talented track Initiate: unconventional masters score up to this much higher (invented). */
  unconventionalBonus: 0.2,
} as const;

/** Early selection by an absent master (D-610 a): a monthly check, code-owned, in every era. */
export const EARLY_SELECTION = {
  /** The chance a month that a suited master is away and chooses (invented). */
  monthly: 0.08,
  /** Days left on the master's mission or front posting when they choose [min, max] (invented). */
  missionDaysLeft: [20, 200] as const,
  /** With at least this many days left and the character free (home, no mission or posting), the code sends the Padawan to join. */
  escortFromDays: 30,
} as const;

/**
 * Settling in with a new master (Jared, 30 Nov 2026; m9-playtest3 item 1d, D-652): no mission or posting comes to a new Padawan until
 * the meeting has played and this many days of training at the master's side have passed (invented, to tune), and never while the
 * master is away. A Padawan sent to join a master's mission counts the days from that mission's end.
 */
export const SETTLING_IN = { days: 14 } as const;

/** Generated masters' data flags (D-610): the shares flagged unorthodox, High Master and Council member (invented). */
export const MASTER_FLAGS = { unorthodoxShare: 0.1, highMasterShare: 0.06, councilShare: 0.04 } as const;
/** Canon Jedi the lore records as unorthodox (Legends). None is on the current rosters' home bases; kept for later rosters. */
export const CANON_UNORTHODOX: Readonly<Record<string, string>> = {
  'lore:qui-gon-jinn': 'SW_Characters_11_RepublicEra_RiseOfEmpire: "maverick Jedi Master, discoverer of Anakin"',
};

/**
 * The Service Corps chance encounter (Jared, 30 Nov 2026; D-612; Obi-Wan and Qui-Gon, Jedi Apprentice): the Corps chance
 * (SELECTION.corpsChance, 2% a month) is unchanged; when it fires a Knight or Master on a mission crosses the character's path at
 * the posting and a crisis tests them in play. The ratings are DC 10 + rating / 10 (invented).
 */
export const CORPS_ENCOUNTER = { composureRating: 25, judgementRating: 20, staysDays: 14 } as const;
export const CORPS_APPROACHES = ['steady', 'bold', 'wait'] as const;
/** The crises by Corps (the mission and the meeting are code-picked). */
export const CORPS_CRISES: Readonly<Record<string, readonly string[]>> = {
  agricultural: ['a blight spreading through the granary fields before the harvest', 'a flood breaking the irrigation dikes at night'],
  medical: ["a fever outbreak in the station's wards with too few healers", 'a transport crash bringing in more wounded than the station can hold'],
  educational: ['a fire in the archive wing with students still inside', "a frightened Force-sensitive child whose power is tearing the classroom apart"],
  exploration: ['a survey team lost in a storm beyond the outpost', 'a crashed scout ship leaking fuel near the camp'],
};
export const CORPS_MISSIONS: readonly string[] = ['tracking smugglers through the sector', "carrying the Council's word to the sector governor", 'hunting a rogue Force user reported nearby', 'escorting relief supplies along the hyperlane'];

/**
 * Names for the generated tournament entrants and watching masters (invented, Old Republic style), split by sex since m9-playtest4
 * item 9 (data/npcSex.ts): a generated NPC's sex is drawn first and the name from that pool. These are the pools together.
 */
export const ENTRANT_NAMES: readonly string[] = [...ENTRANT_NAMES_BY_SEX.male, ...ENTRANT_NAMES_BY_SEX.female];
export const MASTER_NAMES: readonly string[] = [...MASTER_NAMES_BY_SEX.male, ...MASTER_NAMES_BY_SEX.female];
/** Temperaments a generated master is drawn from. */
export const MASTER_TEMPERAMENTS: readonly string[] = ['patient', 'disciplined', 'reserved', 'compassionate', 'cautious', 'idealistic', 'witty', 'loyal', 'proud', 'stubborn'];
