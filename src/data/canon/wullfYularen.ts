// Wullf Yularen, 66 (estimate)-0 BBY (m9-jedi-command3; rewritten m9-fix-yularen, D-628, Jared, 30 Nov 2026): Kwymar Sector
// Forces captain, Senate Bureau of Intelligence and the Chancellor's anti-corruption unit, recalled as a Republic Navy admiral at
// the outbreak of the Clone Wars, later an ISB colonel. From Docs/SWRPG lore/SW_Characters_12_CloneWars.md (Wullf Yularen),
// which follows his Wookieepedia page (Wullf_Yularen/Legends, checked 30 Nov 2026). No Republic Navy service before the war. A
// naval officer with no game sheet (`anchors: []`): the generator builds him on the naval officer's line from his ranks. Years
// are BBY as positive numbers.
import type { CanonEra, CanonNpc } from './types';

const LORE = 'SW_Characters_12_CloneWars.md › Wullf Yularen';
const PAGE = 'Wullf_Yularen/Legends (Wookieepedia, checked 30 Nov 2026)';

const YULAREN: CanonNpc = {
  canonId: 'lore:wullf-yularen',
  name: 'Wullf Yularen',
  speciesId: 'human',
  faction: 'republic',
  archetype: 'navalOfficer',
  // Not given by the page: a Kwymar Sector Forces captain before 34 BBY, read as about 32 then.
  birthBby: 66,
  birthSource: 'estimate',
  birthBasis: 'his page gives no birth year: a captain in the Kwymar Sector Forces before 34 BBY (the Malastare Narrows), read as about 32 then',
  deathBby: 0,
  deathSource: 'lore',
  note: 'Planetary Security Forces, then a Kwymar Sector Forces captain; military observer at the Malastare Narrows (34 BBY); Senate Bureau of Intelligence, then the Chancellor\'s anti-corruption unit; retired to Anaxes; recalled as a Republic Navy admiral at the outbreak of the Clone Wars (the Spirit of the Republic, the Resolute, the Indomitable); still an admiral in the Listehol Campaign (18 BBY); ISB colonel; died aboard the Death Star at Yavin (0 BBY). Birth year an estimate',
  facts: { sex: 'male', homeworld: 'Anaxes (born to an influential Coruscanti family, raised on Anaxes)', group: 'Kwymar Sector Forces; Senate Bureau of Intelligence; Office of the Supreme Chancellor; Republic Navy; Imperial Security Bureau', summary: 'sector-forces captain and intelligence agent, recalled from retirement as an admiral for the Clone Wars; later an ISB colonel', conflicts: 'the page\'s infobox gives Coruscant as homeworld; its text has him born to a Coruscanti family and raised on Anaxes, "his homeworld as a youth". Ruled 30 Nov 2026: Anaxes', source: `${LORE}; ${PAGE}; SW_Timeline_1000_33BBY_Part3 (34 BBY); SW_Timeline_19BBY_4ABY_Part3 (0 BBY, Yavin)` },
  ranks: [
    { role: 'officer', title: 'officer (Planetary Security Forces)', fromBby: 42, toBby: 39, source: `${PAGE}: began in the Planetary Security Forces, before the Kwymar Sector Forces; undated`, estimate: true },
    { role: 'officer', title: 'Captain (Kwymar Sector Forces)', fromBby: 38, toBby: 34, source: `${PAGE}: a captain in the Kwymar Sector Forces leading an Outer Rim patrol, before 34 BBY; the start and end unknown (read to the Malastare Narrows)`, estimate: true },
    { role: 'official', title: 'special agent (Senate Bureau of Intelligence)', fromBby: 33, toBby: 25, source: `${PAGE}: left the sector fleet for the Senate Bureau of Intelligence; undated`, estimate: true },
    { role: 'official', title: 'special agent (the Supreme Chancellor\'s anti-corruption unit)', fromBby: 24, toBby: 23, source: `${PAGE}: an anti-corruption unit under the Office of the Supreme Chancellor during the Separatist Crisis; then early retirement on Anaxes`, estimate: true },
    { role: 'officer', title: 'Admiral', fromBby: 22, toBby: 19, source: `${PAGE}: Palpatine coaxed him out of retirement at the outbreak of the Clone Wars with a promotion to admiral and a commission in the new Republic Navy (the year not stated, read as 22 BBY)`, estimate: true },
    { role: 'officer', title: 'Admiral', fromBby: 18, toBby: 18, faction: 'sithEmpire', source: `${PAGE}: Admiral Wullf Yularen commanded the Empire's force in the Listehol Campaign, 18 BBY` },
    { role: 'officer', title: 'Colonel (Imperial Security Bureau)', fromBby: 17, toBby: 0, faction: 'sithEmpire', source: `${PAGE}: an ISB colonel by the Battle of Yavin (0 BBY); the start unknown, read as after Listehol`, estimate: true },
  ],
  locations: [
    { place: 'the Malastare Narrows', doing: 'military observer with the Republic task force, effectively commanding against the Sikurdian privateers', fromBby: 34, toBby: 34, source: `${PAGE}; SW_Timeline_1000_33BBY_Part3 (34 BBY)` },
    { place: 'Anaxes', doing: 'in early retirement', fromBby: 23, toBby: 23, source: `${PAGE}: forced into early retirement on Anaxes before the war`, estimate: true },
    { place: 'the Spirit of the Republic', doing: 'flagship early in the war (Teth); an Acclamator by the pre-2008 dates (class fitted; TCW shows a Venator)', fromBby: 22, toBby: 22, source: `${LORE}; SW_Starships_Classes.md › Named ships` },
    { place: 'the Resolute', doing: 'his flagship for most of the war, Anakin Skywalker and his forces aboard; an Acclamator to 21 BBY (class fitted), a Venator from 20 BBY; destroyed at Sullust, 20 BBY, Yularen escaped', fromBby: 22, toBby: 20, source: `${LORE}; SW_Starships_Classes.md › Named ships` },
    { place: 'the Indomitable', doing: 'commanding at Kothlis and Lanteeb; an Acclamator by the pre-2008 dates (class fitted)', fromBby: 21, toBby: 21, source: `${LORE}; SW_Starships_Classes.md › Named ships` },
    { place: 'the Death Star', doing: 'ISB colonel aboard the battle station', fromBby: 0, toBby: 0, source: 'SW_Timeline_19BBY_4ABY_Part3: Colonel Yularen dies at Yavin' },
  ],
  anchors: [],
};

export const ERA_YULAREN: CanonEra = {
  id: 'yularen',
  title: 'Wullf Yularen, 42-0 BBY (the Clone Wars sheet)',
  loreFile: 'Docs/SWRPG lore/SW_Characters_12_CloneWars.md',
  fromBby: 42,
  toBby: 0,
  npcs: [YULAREN],
};
