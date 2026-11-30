// Wullf Yularen, 34-0 BBY (m9-jedi-command3, Jared, 30 Nov 2026): the Republic Navy admiral who commanded the Resolute with
// Anakin Skywalker aboard in the Clone Wars, later an ISB colonel. From Docs/SWRPG lore/SW_Characters_12_CloneWars.md
// (Wullf Yularen) and the 1000-33 BBY and 19 BBY-4 ABY timelines. A naval officer with no game sheet (`anchors: []`): the
// generator builds him on the naval officer's line from his ranks. Years are BBY as signed numbers.
import type { CanonEra, CanonNpc } from './types';

const LORE = 'SW_Characters_12_CloneWars.md › Wullf Yularen';

const YULAREN: CanonNpc = {
  canonId: 'lore:wullf-yularen',
  name: 'Wullf Yularen',
  speciesId: 'human',
  faction: 'republic',
  archetype: 'navalOfficer',
  // Not given by the lore: a captain by 34 BBY, read as about 32 then.
  birthBby: 66,
  birthSource: 'estimate',
  birthBasis: 'the lore gives no birth year: a captain by 34 BBY (the Malastare Narrows), read as about 32 then',
  deathBby: 0,
  deathSource: 'lore',
  note: 'captain at the Malastare Narrows (34 BBY); admiral commanding the Resolute in the Clone Wars, Anakin Skywalker aboard; resigned for the ISB after the war, a colonel; died aboard the Death Star at Yavin (0 BBY). Birth year an estimate',
  facts: { sex: 'male', group: 'Republic Navy; Imperial Security Bureau', summary: 'career naval officer, said to be one of the youngest to reach admiral', source: `${LORE}; SW_Timeline_1000_33BBY_Part3 (34 BBY, the Malastare Narrows); SW_Timeline_19BBY_4ABY_Part3 (0 BBY, Yavin)` },
  ranks: [
    { role: 'officer', title: 'Captain', fromBby: 34, toBby: 23, source: 'SW_Timeline_1000_33BBY_Part3: "Captain Wullf Yularen" at the Malastare Narrows, 34 BBY; the end a reading (admiral by the war)', estimate: true },
    { role: 'officer', title: 'Admiral', fromBby: 22, toBby: 19, source: `${LORE}: admiral through the Clone Wars, commanding the Resolute` },
    { role: 'officer', title: 'Colonel (Imperial Security Bureau)', fromBby: 19, toBby: 0, faction: 'sithEmpire', source: `${LORE}: resigned his commission after the war for the ISB, a colonel; the start a reading`, estimate: true },
  ],
  locations: [
    { place: 'the Resolute', doing: 'commanding the Venator-class Resolute, Anakin Skywalker and his forces aboard', fromBby: 22, toBby: 19, source: `${LORE}; SW_Starships_Classes.md › Named ships` },
    { place: 'the Death Star', doing: 'ISB colonel aboard the battle station', fromBby: 0, toBby: 0, source: 'SW_Timeline_19BBY_4ABY_Part3: Colonel Yularen dies at Yavin' },
  ],
  anchors: [],
};

export const ERA_YULAREN: CanonEra = {
  id: 'yularen',
  title: 'Wullf Yularen, 34-0 BBY (the Clone Wars sheet)',
  loreFile: 'Docs/SWRPG lore/SW_Characters_12_CloneWars.md',
  fromBby: 34,
  toBby: 0,
  npcs: [YULAREN],
};
