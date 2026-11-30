// The Jedi Padawan path (m9-padawan-path, Jared, 29 Nov 2026; D-604 to D-607; spec padawan-path.md): the Gathering, the
// Apprentice Tournament and master selection. Every age is a training age (D-474, D-603). Every number here is invented, to
// tune, unless a source is given.
//
// Lore (Legends): the Gathering is a crystal rite for Initiates, attested c. 20 BBY on Ilum (The Clone Wars "The Gathering";
// SW_Lightsabers_Crystals_Materials_AllEras); for the SWTOR era Ilum is a trek for Jedi building lightsabers
// (SW_Ilum_Temple_CrystalCaves ruling 2), no Gathering is attested (SW_Jedi_Daily_Life_Training_OldRepublic "not found"). The
// Apprentice Tournament is attested at the Coruscant Temple (The Jedi Path; undated), and lore batch 13 ruling 1 did not adopt it
// for 3,681-3,653 BBY. Both are marked invented before 1,000 BBY (Jared's design, 29 Nov 2026) and queued for research.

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
export type HiltDesign = { style: (typeof HILT_DESIGN.style)[number]; material: (typeof HILT_DESIGN.material)[number]; length: (typeof HILT_DESIGN.length)[number]; emitter: (typeof HILT_DESIGN.emitter)[number] };

/** A curved hilt adds this to the Makashi level the duel reads (read as levels, not d20 points; to confirm). */
export const CURVED_HILT_MAKASHI = 3;

/** The build: Repair and Force Control checks at these ratings (DC 10 + rating / 10); both must pass. */
export const LIGHTSABER_BUILD = { repairRating: 10, forceControlRating: 30 } as const;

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
  /** Before this calendar year the tournament is invented (lore batch 13 ruling 1; research queue). */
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
/** A master's chance to choose: the year of monthly selection chances (S / 940 a month), times this fit factor at the top fit. */
export const CHOOSE_FIT = { min: 0.3, max: 0.8 } as const;

/** Names for the generated tournament entrants and watching masters (invented, Old Republic style). */
export const ENTRANT_NAMES: readonly string[] = ['Tavi Orrun', 'Mira Sel', 'Joss Varrik', 'Lenna Quill', 'Daro Venn', 'Kesh Ambrel', 'Sila Toor', 'Vond Arix', 'Nima Kell', 'Pell Rhoss', 'Aren Tolis', 'Yuna Desh'];
export const MASTER_NAMES: readonly string[] = ['Master Ralon Teague', 'Master Ilsa Varn', 'Knight Dorrin Hale', 'Master Celis Oran', 'Knight Tarek Mund', 'Master Veya Solin', 'Knight Orris Kal', 'Master Hessa Lune', 'Knight Bram Ostel', 'Master Quen Darrow', 'Knight Lira Fenn', 'Master Taddeus Rhyne'];
/** Temperaments a generated master is drawn from. */
export const MASTER_TEMPERAMENTS: readonly string[] = ['patient', 'disciplined', 'reserved', 'compassionate', 'cautious', 'idealistic', 'witty', 'loyal', 'proud', 'stubborn'];
