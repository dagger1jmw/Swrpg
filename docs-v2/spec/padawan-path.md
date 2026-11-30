# The Padawan path (Jedi): the Gathering, the Apprentice Tournament and master selection

Jared, 29 Nov 2026 (m9-padawan-path). Decisions: D-604 to D-607. Report: docs-v2/reports/m9-padawan-path.md. The Sith version comes later.

Code: `src/data/padawanPath.config.ts` (every number, `invented` unless sourced), `src/features/padawanPath/` (slice, rules, the feature: events and the day hook), the possession (`lightsaberAdded`, `features/possessions`), the curved hilt (`features/combat/build.ts`), the Rank card (`ui/sidePanel.ts`). Tests: `tests/m9/padawanPath.test.ts`.

Every age is a training age (D-474, D-603).

## 1. The Gathering (D-604)

- **When:** once, at a training age drawn per campaign in 9-10, before the Initiate Trials (they open at 10 with the Forms II-VI competence, D-602). A notice and a skip stop on the day. An Initiate created past the window, or any older start, has it behind them (status skipped; the formative quiz counts it as lived).
- **Where:** the nearest documented crystal source for the date (one dated list, D-438): Ilum's caves from 3,951 BBY (its first dated Jedi use, crystals.ts), Dantooine before. No Gathering is attested before about 1,000 BBY (SW_Jedi_Daily_Life_Training_OldRepublic: not found; SW_Ilum_Temple_CrystalCaves ruling 2): the scene is marked invented there (research queue).
- **The cave:** its inner obstacle comes from the character's traits: a scar with a fear shows that fear; else the temperament (a hot-headed Initiate meets a vision that provokes, a reckless one a ledge only a careful hand can reach, a cautious one a darkness to walk into...); else a doubt. The player meets it (face it, be still and wait, step back and return). The approach that grows past the obstacle sends a trait moment through the existing trait rules (fearFaced for a scar, temperamentTested toward the growth temperament); never a stat or a skill.
- **The crystal chooses:** a roll among the site's natural crystals for the date, by rarity (rare 0.08 against a common 1, plus 0.004 a level of the Force profile: the mean of Force Control and Force Sense) and the colour by the Force profile (a Force-leaning Initiate's answers green, a blade-leaning one's blue; Ilum gives only blue or green). The player does not pick the colour.
- **Construction:** a design screen (hilt style, material, length, emitter), cosmetic except a curved hilt: +3 to the Makashi level the duel reads, with the character's own lightsaber (invented; read as levels, to confirm). The build rolls Repair (rating 10) and Force Control (rating 30); both must pass. A failure keeps the crystal and rebuilds on the routine's next free day (again on the next one if it fails).
- **The lightsaber** is a possession with its crystal, colour and design. Initiates still spar with training sabers, and a real fight follows D-242 and A1 (D-589) as before.
- **The formative quiz** (D-600) draws the Gathering scene only once it is played (flag gatheringDone) or for a start past Initiate.

## 2. The Apprentice Tournament (D-605)

- **When and who:** once a year at the home base (day 15 of month 6, invented), for Jedi Initiates in the Temple who passed the Trials and are not chosen. A notice and a stop a week before and on the day; it can be fought on the day or in the two weeks after (the Rank card).
- **The rounds:** two one-on-one sparring sessions, then a free-for-all (all three entrants, one tied up with another at any time), all on the duel engine's code-resolved sparring sessions with training sabers (D-168). Opponents are NPC Initiates of the character's stage from the selection population's closed form (not persisted). Each round's log gives spar XP (fightResolved).
- **The performance profile** from the logs: bouts and wins, the mean margin (Vitality kept against the opponents'), Force uses, restraint (few serious blows), composure (recovering from behind, pushing through, no surrender), the free-for-all (wins, stood to the end).
- **Watching masters:** known Jedi Knights and Masters at home with no Padawan; canon Jedi Knights and Masters placed at the home base that year (training age 25+, D-427), except a canon master whose canon student is in their apprenticeship at the date (the slot is closed); and nine generated ones, three of each type (field-heavy, between, Temple-based).
- **Eras:** before about 1,000 BBY the tournament is invented (lore batch 13 ruling 1 did not adopt it for 3,681-3,653 BBY; Jared's design now, research queue).

## 3. Master selection (D-606)

Replaces the monthly selection roll for Jedi Initiates who passed the Trials. The Service Corps at training age 13 and the Corps chance (2% a month) stay; the Sith keep the monthly roll.

- **Type always matches:** the Initiate's type from the archetype, unless the trained levels lean clearly to another (by a quarter): Guardian by the forms, Consular by Force Knowledge, Force Sense and Charisma, Sentinel by Investigation, Force Sense and Stealth. Only masters of that type are considered.
- **Field level** (0 Temple-based to 1 frequently in hard field work): canon masters from the archetype's base (Guardian 0.7, Sentinel 0.6, Consular 0.35) with a seeded spread; generated ones from their place in the three and their temperament. The Initiate's field lean: combat aptitude (the forms and Force Control against the Trials' readiness range, D-602, and the tournament's wins) and nature (trait leans: reckless, hot-headed, ambitious toward the field; cautious, curious, patient toward the Temple; and the composure). Only masters within 0.35 of the lean roll (else every master of the type): a Force-strong, combat-effective Initiate gets a field-heavy master.
- **Temperament complements** (data): a hot-headed Initiate scores patient, disciplined and reserved masters higher; reckless: cautious, patient, disciplined; stubborn: patient, witty; proud: disciplined, compassionate; ambitious: disciplined, patient; cautious: idealistic, loyal; reserved: witty, compassionate; curious: patient, disciplined; witty: reserved, disciplined.
- **The score:** the training record and traits 60% (the field match, the complement), the tournament 40% (a field-heavy master values wins, the free-for-all and the margin; a Temple master restraint and composure).
- **The choosing:** the three best-scoring masters roll in order; each chooses with a year of the monthly selection chances (1 - (1 - S / 940)^12) times a fit factor (0.3 at the lowest score to 0.8 at the highest). The first who does is the master: padawanChosen and masterSet together (no list, no declining); the master is introduced when new; the narrator plays the meeting (THE MASTER line, a month); the Rank card keeps the one-line reason; the form plan is asked for (D-601).
- **Not chosen:** the next year's tournament; at training age 13 the Service Corps, as before.
- **NPC entrants** follow the same rules: the next masters take them (recorded with the tournament).

## 4. Calibration (measured; 60 seeds each)

The Average (the test start's closed form; eligible from 11): chosen at the first tournament (11) 65%, by the second (12) 91%, never by 13 5%; Guardians; field levels median 0.49. Jared's playtest character (eligible at 10): 58% at the first (10.3), 76% by the second, 87% by the third, never 13%; Guardians; field median 0.57. The lifetime profiles set their Padawan age directly, so the Padawan curve is unchanged (test:all).

## 5. Tests

tests/m9/padawanPath.test.ts: the Gathering once, in the window, before the Trials, with Ilum's crystal of the date; the cave's nudge (trait rules only); the build's success and failure paths; the curved hilt's Makashi bonus and no other hilt's; the tournament's three rounds as spars, once a year; the type always matches; a Force-strong, combat-effective Initiate gets a field-heavy master of the type; a hot-headed Initiate scores a patient master higher; a canon Padawan slot closed; the full path from 7 to Padawan with the master named; the calibration report.
