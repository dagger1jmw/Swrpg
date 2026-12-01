// NPC sex and pronouns (m9-playtest4 item 9; Jared, 30 Nov 2026; D-664). Every NPC has a code-owned sex: canon figures from the
// lore (the character files' "ID: male Human ..." lines and table rows; Wookieepedia's gender field where the files say "not
// stated"), generated NPCs 50/50 seeded by id, the name drawn from the matching pool. Droids are "it" unless the lore gives one a
// gender; a group entry is "they".

export const NPC_SEXES = ['male', 'female', 'none', 'plural'] as const;
export type NpcSex = (typeof NPC_SEXES)[number];

export interface Pronouns {
  /** he / she / it / they */
  subject: string;
  /** him / her / it / them */
  object: string;
  /** his / her / its / their */
  possessive: string;
  /** "he/him" for the narrator's lines. */
  label: string;
}

export const PRONOUNS: Readonly<Record<NpcSex, Pronouns>> = {
  male: { subject: 'he', object: 'him', possessive: 'his', label: 'he/him' },
  female: { subject: 'she', object: 'her', possessive: 'her', label: 'she/her' },
  none: { subject: 'it', object: 'it', possessive: 'its', label: 'it' },
  plural: { subject: 'they', object: 'them', possessive: 'their', label: 'they/them' },
};

const LORE = 'Docs/SWRPG lore/SW_Characters_09_GGW_ColdWar_Part1-3b (ID lines and table rows)';

/**
 * Canon figures by lore id (the roster in src/data/canon/). Read from the character files on 30 Nov 2026; every roster figure is
 * here or in CANON_SEX_UNSETTLED (tests check the roster against both).
 */
export const CANON_SEX: Readonly<Record<string, { sex: NpcSex; source: string }>> = {
  ...Object.fromEntries(
    'adraas ako-domi andronikos-revel ardun-kothe aric-jorgan aurei-eadon belth-allusis bengel-morr berooken blizz bowdaar braden broonmark broysc calypho cipher-twelve corso-riggs darth-angral darth-arho darth-arkous darth-baras darth-charnus darth-decimus darth-gravus darth-ikoral darth-jadus darth-malgus darth-marr darth-mortis darth-ravage darth-serevin darth-skotia darth-thanaton darth-tormen darth-venemal darth-vengean darth-vindican darth-vowrawn dorian-janarus eckard-fixer-fifteen-lokin felix-iresso ffon-althe fideltin-rusk fortris-gall gault-rennow gnost-dural grathan guss-tuno harkun harron-tavus jace-malcom jaric-kaedan jerbhen-hulis jicoln-cadera kao-cen-darach karagga-the-unyielding keeper kellian-jarro khem-val korvan layek-davos malavai-quinn mandalore-the-lesser mandalore-the-vindicated marcus-trant nefarid ngani-zho nico-okarr nok-drayen nomen-karr orgus-din oteg paran-am-ris parkanas-tark pierce praven qyzen-fess rans rycus-kilran sajar scourge shareis shol-bestros skadge spindrall stantorrs suudaa-nemro syo-bakarn talos-drellik tanno-vik tarnis tharan-cedrax theron-shan tol-braga torian-cadera tremel ula-vii var-suthra vasil-dorne vector-hyllus ven-zallow vrath-xizor warren-sedoru watcher-x wyellett xalek xerender yuun zale-barrows zeerid-korr zellos zenith zym doc'
      .split(' ')
      .map((id) => [`lore:${id}`, { sex: 'male' as const, source: LORE }]),
  ),
  ...Object.fromEntries(
    'akaavi-spar arra-yooms aryn-leneer ashara-zavros bela-kiwiiks bestia brontes dao-stryver darnala darth-acina darth-ekkage darth-hadra darth-karrid darth-lachris darth-mekhis darth-zash elara-dorne eleena-daru elin-garza exal-kressh galena-rans hunter hylo-visz jaesa-willsaam jewla-nightbringer kaliyo-djannis kira-carsen lana-beniko leeha-narezz leontyne-saresh mako meetra-surik nadia-grell ragate raina-temple risha-drayen satele-shan shae-vizla shara-jenn shullis-khamarr tasiele-shan tassaa-bareesh vette yuon-par'
      .split(' ')
      .map((id) => [`lore:${id}`, { sex: 'female' as const, source: LORE }]),
  ),
  // Other eras' files: their entries' pronouns (the files give no ID line).
  'lore:revan': { sex: 'male', source: 'SW_Characters_07_JediCivilWar (he); Part2 ID line' },
  'lore:vitiate': { sex: 'male', source: 'SW_Characters_03 and 09B (he)' },
  'lore:luke-skywalker': { sex: 'male', source: 'SW_Characters_13 and 14 (he)' },
  'lore:wullf-yularen': { sex: 'male', source: 'SW_Characters_12_CloneWars (he)' },
  // The lore's own pronouns for an AI given a voice: SCORPIO is "she" in SW_Characters_09B.
  'lore:scorpio': { sex: 'female', source: 'SW_Characters_09B_EternalEmpire_Alliance (she)' },
  // Droids the lore gives no gender: "it" (Jared's rule).
  'lore:m1-4x': { sex: 'none', source: 'droid; the lore gives no gender (Part3a: war droid)' },
  'lore:t7-o1': { sex: 'none', source: 'droid; the lore gives no gender' },
  // A group entry: "they" (Bestia and Brontes female, the rest male, in Part2's table).
  'lore:dread-masters': { sex: 'plural', source: 'Part2 (the six Dread Masters, a group)' },
  'lore:silara-panteer-and-gaul-panteer': { sex: 'plural', source: 'Part1 (two people, a pair)' },
  // The files say "not stated": Wookieepedia's Legends infoboxes, checked in the design chat (Jared, 1 Dec 2026; m9-playtest4b, D-665).
  'lore:darth-rictus': { sex: 'male', source: 'Wookieepedia (Legends), gender field, citing The Old Republic: Annihilation: https://starwars.fandom.com/wiki/Darth_Rictus' },
  'lore:darth-vich': { sex: 'male', source: 'Wookieepedia (Legends), pronouns field (he/him): https://starwars.fandom.com/wiki/Darth_Vich' },
  'lore:calphayus': { sex: 'male', source: 'Wookieepedia (Legends), gender field: https://starwars.fandom.com/wiki/Calphayus' },
  'lore:raptus': { sex: 'male', source: 'Wookieepedia (Legends), gender field: https://starwars.fandom.com/wiki/Raptus' },
  'lore:styrak': { sex: 'male', source: 'Wookieepedia (Legends), gender field: https://starwars.fandom.com/wiki/Styrak' },
  'lore:tyrans': { sex: 'male', source: 'Wookieepedia (Legends), gender field: https://starwars.fandom.com/wiki/Tyrans' },
  'lore:holiday': { sex: 'female', source: 'Wookieepedia (Legends), "Female personality" (a holographic lifeform): https://starwars.fandom.com/wiki/Holiday_(hologram)' },
  // Not stated anywhere checked: Jared's rulings (1 Dec 2026), not lore.
  'lore:tarrick': { sex: 'male', source: 'ruling, not lore (Jared, 1 Dec 2026): a Sith Empire Moff; the lore and Wookieepedia do not state it (https://starwars.fandom.com/wiki/Tarrick_(Moff))' },
  'lore:darth-azamin': { sex: 'male', source: 'ruling, not lore (Jared, 1 Dec 2026): a coin flip, since nothing in the lore settles it (https://starwars.fandom.com/wiki/Darth_Azamin)' },
};

/**
 * Canon figures the lore doesn't settle: the class-story protagonists (sex player-chosen, Part2 and Part3) and two the files and
 * my knowledge leave open. Each gets a seeded sex from its id (stable), listed in the report for Jared.
 */
export const CANON_SEX_UNSETTLED: readonly string[] = [
  'lore:hero-of-tython', 'lore:the-barsenthor', 'lore:emperor-wrath', 'lore:darth-nox', 'lore:cipher-nine', 'lore:the-grand-champion', 'lore:meteor', 'lore:voidhound',
  'lore:fixer-seven', 'lore:jebevel-madon',
];

/**
 * The generated name pools, split by sex (m9-playtest4 item 9; invented, generic Old Republic style). Before they were one list each
 * (TIE_NAMES, ENTRANT_NAMES, MASTER_NAMES); no name moved between pools' meanings, only split. "Celis" is kept male (the playtest
 * narrator read Master Celis Oran as "he").
 */
export const TIE_NAMES_BY_SEX: Readonly<Record<'male' | 'female', readonly string[]>> = {
  male: ['Arlen Voss', 'Doran Vey', 'Jori Tal', 'Brann Okel', 'Veric Hode', 'Talen Drey', 'Corin Bast', 'Oren Kade', 'Dak Holt', 'Pell Arda', 'Toma Reth', 'Haldo Crane', 'Garen Oss', 'Benn Calder', 'Ozen Malk'],
  female: ['Tamsin Rook', 'Kessa Marr', 'Sela Dray', 'Mira Coll', 'Nessa Varn', 'Leda Pryce', 'Ysil Merr', 'Rhea Sorn', 'Kaia Venn', 'Edra Nol', 'Sena Vale', 'Lysa Thorne', 'Yara Fen', 'Tavi Rhee', 'Juno Sarn'],
};
export const ENTRANT_NAMES_BY_SEX: Readonly<Record<'male' | 'female', readonly string[]>> = {
  male: ['Joss Varrik', 'Daro Venn', 'Kesh Ambrel', 'Vond Arix', 'Pell Rhoss', 'Aren Tolis'],
  female: ['Tavi Orrun', 'Mira Sel', 'Lenna Quill', 'Sila Toor', 'Nima Kell', 'Yuna Desh'],
};
export const MASTER_NAMES_BY_SEX: Readonly<Record<'male' | 'female', readonly string[]>> = {
  male: [
    'Master Ralon Teague', 'Knight Dorrin Hale', 'Master Celis Oran', 'Knight Tarek Mund', 'Knight Orris Kal', 'Knight Bram Ostel', 'Master Quen Darrow', 'Master Taddeus Rhyne',
    'Knight Caddo Rill', 'Master Torvin Hale', 'Knight Varo Senn', 'Master Kellan Voss', 'Master Doran Kesh', 'Knight Corwin Ast',
  ],
  female: [
    'Master Ilsa Varn', 'Master Veya Solin', 'Master Hessa Lune', 'Knight Lira Fenn', 'Master Orla Venn', 'Master Seris Kao', 'Knight Mirel Dask', 'Knight Juno Arrant',
    'Master Belis Oret', 'Master Ytha Corin', 'Knight Ressa Brin', 'Knight Ilen Marr', 'Knight Sabe Toral', 'Master Fenna Rhol', 'Master Lisset Vaar', 'Knight Tamsin Ord',
  ],
};

const TITLES = /^(?:master|knight|padawan|lord|darth|grand|high|jedi|sith|captain|commander|general|admiral|moff|senator|sergeant|lieutenant|major|colonel|overseer|doctor|dr\.?)\s+/i;
/** A name's given name: the first word after any titles ("Master Celis Oran" -> "celis"). */
export function givenName(name: string): string {
  let n = name.trim();
  while (TITLES.test(n)) n = n.replace(TITLES, '');
  return (n.split(/\s+/)[0] ?? '').toLowerCase();
}

/** Given names the pools mark (old saves: a generated NPC's sex follows its name). */
export const GIVEN_NAME_SEX: ReadonlyMap<string, 'male' | 'female'> = new Map(
  [TIE_NAMES_BY_SEX, ENTRANT_NAMES_BY_SEX, MASTER_NAMES_BY_SEX].flatMap((pool) => (['male', 'female'] as const).flatMap((sex) => pool[sex].map((n) => [givenName(n), sex] as const))),
);
