// Who holds command and power by faction and date (Jared, 1 Dec 2026; m9-playtest4b item 3, D-667). The generator's sex and species
// for a military officer or a holder of power follow the faction's culture where it differs from the galaxy at large; every other
// faction keeps the plain rule (50/50, the narrator's species). One dated list (D-438); every share is invented, to tune.
//
// Faction ids (entities.config): the Galactic Empire and the later Imperial states read as sithEmpire (wars.ts), so the date
// separates Palpatine's Empire (19 BBY on) from the Sith empires before it. "sith" is the Sith Order and its other states.
import type { SpeciesId } from './entities.config';

export interface CommandCulture {
  id: string;
  label: string;
  factions: readonly string[];
  /** Years, BBY as positive numbers (negative = ABY), both ends inclusive. */
  fromBby: number;
  toBby: number;
  /** The roles that hold command or power here. */
  roles: readonly string[];
  /** The share of women among them. */
  femaleShare: number;
  /** A woman in command is rare here and, when one is, among the top of her field (generated above her rank's usual skill). */
  rareWomen: boolean;
  /** The species command is drawn from, weighted (the core). */
  core: readonly (readonly [SpeciesId, number])[];
  /** The share of aliens (any species outside the core): rare, and generated above the rank's usual skill. */
  alienShare: number;
  /** The alien species drawn from when one is. */
  aliens: readonly SpeciesId[];
  /** A canon figure of this culture in command whose sex the lore does not state. Absent = seeded. */
  canonDefaultSex?: 'male' | 'female';
  /** Species open (m9-playtest5b item 7: the One Sith took any species): the narrator's species, never a drawn core or alien. */
  speciesOpen?: boolean;
  /** Canon figures only (m9-playtest5b item 7: Palpatine's Rule of Two): no generated holder of these roles, so no draw at all. */
  canonOnly?: boolean;
  source: string;
}

const COMMAND = ['officer', 'official', 'politician'] as const;

export const COMMAND_CULTURES: readonly CommandCulture[] = [
  {
    id: 'galacticEmpire',
    label: "the Galactic Empire and the Imperial Remnant",
    factions: ['sithEmpire'],
    // Palpatine's Empire from its founding (19 BBY) through the Remnant, to the Fel Empire (130 ABY on, its own row; Jared, 1 Dec 2026).
    fromBby: 19,
    toBby: -129,
    roles: COMMAND,
    femaleShare: 0.1,
    rareWomen: true,
    core: [['human', 1]],
    alienShare: 0.03,
    aliens: ['chiss', 'zabrak', 'twilek', 'duros', 'arkanian', 'rattataki'],
    canonDefaultSex: 'male',
    source: 'Jared, 1 Dec 2026 (officers mostly male; a woman in command about 1 in 10; aliens in command a few percent, the top of their field, as Thrawn); shares invented',
  },
  {
    id: 'sithEmpireOldRepublic',
    label: 'the Sith Empire (Vitiate\'s and the Old Republic era)',
    factions: ['sithEmpire', 'sith'],
    // To the Empire's end on record (3,600 BBY, SITH_POWERS): it no longer stands in for the later Sith factions (m9-playtest5b item 7).
    fromBby: 5000,
    toBby: 3600,
    roles: [...COMMAND, 'sithLord'],
    // The lore has many women in command (Darth Karrid on the Ascendant Spear, Lana Beniko, Darth Zash): 50/50.
    femaleShare: 0.5,
    rareWomen: false,
    core: [['human', 0.6], ['sithPureblood', 0.4]],
    alienShare: 0.04,
    aliens: ['rattataki', 'chiss', 'zabrak', 'twilek', 'falleen', 'nautolan'],
    source: 'Jared, 1 Dec 2026 (power held mostly by Humans and Sith purebloods; aliens rare and the top of their field; sex 50/50); the Human/pureblood split invented (stays invented: Jared, 1 Dec 2026, m9-playtest5b item 7)',
  },
  {
    id: 'ancientSithEmpire',
    label: 'the ancient Sith Empire (before Vitiate\'s exile)',
    factions: ['sithEmpire', 'sith'],
    fromBby: 100000,
    toBby: 5001,
    roles: [...COMMAND, 'sithLord'],
    femaleShare: 0.5,
    rareWomen: false,
    // Purebloods ruled with the exiled Dark Jedi's Human line (a reading; split invented).
    core: [['sithPureblood', 0.8], ['human', 0.2]],
    alienShare: 0.04,
    aliens: ['rattataki', 'zabrak', 'twilek', 'falleen'],
    source: 'Jared, 1 Dec 2026 (as the Sith empires); the pureblood majority a reading, invented share (stays invented: m9-playtest5b item 7)',
  },
  {
    id: 'ruleOfTwo',
    label: "the Sith of the Rule of Two (Bane's line to Palpatine and Vader)",
    // The Rule of Two (SITH_POWERS: 994-20 BBY as the Sith, then Palpatine's Empire to 4 ABY): only its canon Master and apprentice.
    factions: ['sith', 'sithEmpire'],
    fromBby: 994,
    toBby: -4,
    roles: ['sithLord'],
    femaleShare: 0.5,
    rareWomen: false,
    core: [],
    alienShare: 0,
    aliens: [],
    canonOnly: true,
    source: 'Jared, 1 Dec 2026 (m9-playtest5b item 7: canon only); a generic Sith Lord of these years is already a Dark Jedi (D-320)',
  },
  {
    id: 'oneSith',
    label: "Darth Krayt's One Sith",
    // The One Sith from Krayt's founding (27 ABY, SITH_POWERS) through his Empire (130-138 ABY, its Sith Lords).
    factions: ['sith', 'sithEmpire'],
    fromBby: -27,
    toBby: -200,
    roles: ['sithLord'],
    femaleShare: 0.5,
    rareWomen: false,
    core: [],
    alienShare: 0,
    aliens: [],
    speciesOpen: true,
    source: "Jared, 1 Dec 2026 (m9-playtest5b item 7: sex 50/50, species open; Darth Talon a Twi'lek, Darth Nihl a Nagai; SW_Characters_18_LegacyEra)",
  },
  {
    id: 'felEmpire',
    label: 'the Fel Empire',
    // From 130 ABY (Jared): Roan Fel's and Marasiah Fel's Empire, and the Imperial command under Krayt's throne (130-138 ABY).
    factions: ['sithEmpire'],
    fromBby: -130,
    toBby: -200,
    roles: COMMAND,
    femaleShare: 0.5,
    rareWomen: false,
    core: [['human', 1]],
    alienShare: 0.03,
    aliens: ['chiss', 'zabrak', 'twilek', 'duros', 'arkanian', 'rattataki'],
    source: "Jared, 1 Dec 2026 (m9-playtest5b item 7: sex 50/50, as Moff Nyna Calixte and Marasiah Fel; aliens in command rare); the alien share invented, as the Galactic Empire's",
  },
];
