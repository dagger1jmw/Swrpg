# The Padawan path (Jedi): the Gathering, the Apprentice Tournament and master selection

Jared, 29 Nov 2026 (m9-padawan-path; D-604 to D-607), amended 30 Nov 2026 (m9-padawan-tune; D-608 to D-613). Reports: docs-v2/reports/m9-padawan-path.md, docs-v2/reports/m9-padawan-tune.md. The Sith version comes later.

Code: `src/data/padawanPath.config.ts` (every number, `invented` unless sourced), `src/features/padawanPath/` (slice, rules, the feature: events and the day hook), `src/engine/tournamentStats.ts` (a round's numbers and the profile, pure), the played round (`tournamentBoutBegun`, `features/combat`), the build as the second trial (`initiateBuildResolved`, `features/ranks`), the escorted journey (`joinMasterSent`, `features/duty`; the joinMaster mission type), the possession (`lightsaberAdded`, `features/possessions`), the curved hilt (`features/combat/build.ts`), the Rank card (`ui/sidePanel.ts`). Tests: `tests/m9/padawanPath.test.ts`, `tests/m9/padawanTune.test.ts`, `tests/m9/padawanTuneCalibration.test.ts`.

Every age is a training age (D-474, D-603). **Eras (D-611):** from the Ruusan Reformation (1,000 BBY) on, sections 1-2 hold as written; before it there is no Gathering and no tournament (section 9).

## 1. The Gathering (D-604; from 1,000 BBY)

- **When:** once, at a training age drawn per campaign in 9-10, before the Initiate Trials (they open at 10 with the Forms II-VI competence, D-602). A notice and a skip stop on the day. An Initiate created past the window, or any older start, has it behind them (status skipped; the formative quiz counts it as lived). Before 1,000 BBY the day passes with no Gathering (status notHeld).
- **Where:** the nearest documented crystal source for the date (one dated list, D-438): Ilum's caves from 3,951 BBY (its first dated Jedi use, crystals.ts), Dantooine before.
- **The cave:** its inner obstacle comes from the character's traits: a scar with a fear shows that fear; else the temperament (a hot-headed Initiate meets a vision that provokes, a reckless one a ledge only a careful hand can reach, a cautious one a darkness to walk into...); else a doubt. The player meets it (face it, be still and wait, step back and return). The approach that grows past it sends a trait moment through the existing trait rules (fearFaced, temperamentTested); never a stat or a skill. Growing past a temper's obstacle also logs a calm temper moment (D-610).
- **The crystal chooses:** a roll among the site's natural crystals for the date, by rarity (rare 0.08 against a common 1, plus 0.004 a level of the Force profile: the mean of Force Control and Force Sense), the colour by the Force profile (a Force-leaning Initiate's answers green, a blade-leaning one's blue; Ilum gives only blue or green). The player does not pick the colour.
- **Construction:** a design screen (hilt style, material, length, emitter), cosmetic except a curved hilt: +3 to the Makashi level the duel reads, with the character's own lightsaber (read as levels, to confirm). The build rolls Repair at rating 10 and Force Control at rating 30 (DC 11 and 13; D-611 fixed a mapping that rolled 30 and 50); both must pass. A failure keeps the crystal and rebuilds on the routine's next free day (again on the next one if it fails).
- **The lightsaber** is a possession with its crystal, colour and design. Initiates still spar with training sabers, and a real fight follows D-242 and A1 (D-589) as before.
- **The formative quiz** (D-600) draws the Gathering scene only once it is played (flag gatheringDone) or for a start past Initiate, and only at a scene year from 1,000 BBY on; before it the quiz draws the crystal from your master (section 9).

## 2. The Apprentice Tournament (D-605, D-608; from 1,000 BBY)

- **When and who:** once a year at the home base (day 15 of month 6, invented), for Jedi Initiates in the Temple who passed the Trials and are not chosen. A notice and a stop a week before and on the day; it can be fought on the day or in the two weeks after (the Rank card).
- **The rounds, played (D-608):** two one-on-one sparring sessions, then a free-for-all (all three entrants, one tied up with another at any time), each on the normal duel panel with training sabers, played beat by beat from the first exchange; Resolve to end during a round resolves the rest of that round in code. The round's end reports its numbers and the next round begins; after the third the masters choose. Opponents are NPC Initiates of the character's stage from the selection population's closed form (not persisted). Each round's conclusion gives spar XP (fightResolved, once). NPC entrants' bouts are resolved in code. (The event's resolve option resolves the whole tournament at once, for tests and measurement.)
- **The performance profile** from the rounds' logs, by one pure function whichever way a round was fought: bouts and wins, the mean margin (Vitality kept against the opponents'), Force uses, restraint (few serious blows), composure (recovering from behind, pushing through, no surrender; a stopped round counts its unfinished bout as given up), the free-for-all (wins, stood to the end), and the exchanges pushed through.
- **Watching masters:** known Jedi Knights and Masters at home with no Padawan; canon Jedi Knights and Masters placed at the home base that year (training age 25+, D-427), except a canon master whose canon student is in their apprenticeship at the date (the slot is closed); and nine generated ones, three of each type (field-heavy, between, Temple-based), with names drawn without repeats.

## 3. Master selection (D-606, D-609)

Replaces the monthly selection roll for Jedi Initiates who passed the Trials. The Service Corps at training age 13 stays; the Corps chance opens the encounter of section 8; the Sith keep the monthly roll.

- **Type always matches:** the Initiate's type from the archetype, unless the trained levels lean clearly to another (by a quarter): Guardian by the forms, Consular by Force Knowledge, Force Sense and Charisma, Sentinel by Investigation, Force Sense and Stealth. Only masters of that type are considered.
- **Field level** (0 Temple-based to 1 frequently in hard field work): canon masters from the archetype's base (Guardian 0.7, Sentinel 0.6, Consular 0.35) with a seeded spread; generated ones from their place in the three and their temperament. The Initiate's field lean: combat aptitude (the forms and Force Control against the Trials' readiness range, D-602, and the tournament's wins) and nature (trait leans and the composure). Only masters within 0.35 of the lean roll. **The pool never thins (D-609):** each type is topped up with generated masters so at least three sit within half that band of any lean.
- **Temperament complements** (data): a hot-headed Initiate scores patient, disciplined and reserved masters higher; reckless: cautious, patient, disciplined; stubborn: patient, witty; proud: disciplined, compassionate; ambitious: disciplined, patient; cautious: idealistic, loyal; reserved: witty, compassionate; curious: patient, disciplined; witty: reserved, disciplined.
- **Who rolls:** the three best by fit (the field match and the complement 60%, the tournament 40%; plus the unconventional bonus of section 6), in order.
- **Each one's chance (D-609): stronger is chosen sooner.** The strength for that master: the record (the Force percentile among Initiates of the stage for a Temple master, the better of the form and Force percentiles as the master's field level rises; plus standing's other parts, capped at 0.3) 60% and the tournament (restraint and composure for a Temple master, the better of that and wins, the free-for-all and the margin as the field level rises) 40%. Chance = 0.03 + 0.58 x strength (on the record alone, section 9: 0.21 + 0.40 x strength), times the temper multiplier of section 6. It never falls as the record or the results rise. The first who chooses is the master: padawanChosen and masterSet together (no list, no declining); the master is introduced when new; the narrator plays the meeting (THE MASTER line, a month); the Rank card keeps the one-line reason with what the masters saw of the temper; the form plan is asked for (D-601).
- **Not chosen:** the next year's selection; at training age 13 the Service Corps, as before. The Rank card says what the masters saw.
- **NPC entrants** follow the same rules: the next masters take them (recorded with the tournament).

## 4. Calibration (D-613; 60 seeds, every character on its own timeline)

| Character | 1st selection | by the 2nd | by the 3rd | never by 13 |
| --- | --- | --- | --- | --- |
| The Average, 100 BBY (tournament; eligible from 11) | 65% (11) | 88% (12) | 96% (12.9) | 4% |
| Jared's playtest character, 98 BBY (tournament) | 91% (10.25) | 99% (11.25) | 100% | 0% |
| The Average, 3,661 BBY (record) | 66% | 88% | 96% | 4% |
| Jared, 3,659 BBY (record) | 93% | 100% | 100% | 0% |

The lifetime profiles set their Padawan age directly, so the Padawan curve is unchanged (test:all). D-607's figures were measured with the clock moved back across the years (report m9-padawan-tune) and are superseded.

## 5. Strength and talent (D-609, D-610)

- **The selection population** is D-66's: 1,000 seeded NPC Initiates of the same age (closed form, Jedi start ages 2-5, talent rolls), with each member's form, Force and composite.
- **The talent score:** the composite percentile 60% and the tournament's win share 40% (the record alone without a tournament). It decides whether talent backs ambition or fire (0.85, the top 15%) and whether the Initiate is too far ahead to wait (0.97).

## 6. Ambition and temper (D-610)

Applies to Ambitious (the ambition track), Hot-headed and Reckless (the fire track). Proud is the candidate to join (reported, not added).

- **Talent backs it:** no penalty; ambition or fire is read as a student above the others who needs the right guidance. Unconventional masters (rank and wisdom: Masters, High Masters, Council members; field-heavy masters; masters flagged unorthodox: canon from the lore where recorded, generated 10%) are considered whatever their field level and score up to 0.2 higher. The type rule still holds.
- **Talent doesn't back it:** the first selection's chance x0.85. At each later selection the penalty halves, and the level-headedness record since the last selection moves the multiplier by up to 0.25 either way (the tournament's composure and restraint, reckless pushing from 8 pushed exchanges, temper moments: calm +0.3, an outburst -0.8), within 0.6-1.2: a composed year turns it into a bonus above the trait-free chance; a confirmed flaw deepens it. The Rank card says plainly what the masters saw ("the masters noted your temper: an outburst is on record", "your restraint since last year was noticed").
- **Never denial by trait alone:** the multiplier never falls below 0.6, and a talented Initiate carries none.
- **Temper moments:** the narrator sends temperShown (calm or outburst, with why) when a scene shows the character handling a provocation calmly or losing their temper; only for a track Initiate; it never changes a trait, stat or skill.

## 7. Early selection by an absent master (D-610 a; every era)

A monthly check (code-owned; the first of each month) for a track Initiate eligible to be chosen with the talent score at 0.97 or more: with chance 8% a month, a suited master away on a mission or front posting (the type rule, field level at least the lean or 0.6, at least a Master, a world and the days left on their duty drawn, 20-200) chooses them between selections (padawanChosen and masterSet). With the character home and free and 30 days or more left, the code sends the new Padawan, escorted, to the master's world (the joinMaster mission, the master in the party); otherwise the master collects them at the mission's end. The Rank card shows the reason; the narrator gets THE ABSENT MASTER line.

## 8. The Service Corps chance encounter (D-612; every era)

The Corps chance (2% a month) is unchanged and never raised. When it fires for a Jedi, a Knight of the character's type on a code-picked mission crosses their path at the posting with a code-picked crisis for that Corps (a notice and a stop; THE CORPS ENCOUNTER line for the narrator). The player meets it on the Rank card: take charge calmly (steady), rush in (bold), or hold back for the Knight (wait); the code rolls composure (Willpower, rating 25) and judgement (Force Sense, rating 20). The Knight chooses only if the character shows growth there: the steady approach, both checks passed, and no confirmed flaw in the last year's temper record. Otherwise the Knight leaves and the Corps goes on (also after 14 days unmet).

## 9. Before the Ruusan Reformation (D-611; before 1,000 BBY)

Lore: the second Initiate test was originally building a lightsaber with crystals provided by the Master; after Ruusan it became a test of self-discipline (SW_Jedi_Daily_Life_Training_OldRepublic, Initiate Trials).

- **No Gathering.**
- **The Initiate Trials:** the first test as built (D-602's checks and competence); passing it opens the second, the build. The teaching master (a Jedi Master of the campaign, else a named generated one, introduced) offers the Order's crystals of the date (the Gathering's site list: Ilum from 3,951 BBY, Dantooine before); the crystal still chooses among them. The design screen and the Repair and Force Control roll as built; a pass passes the Trials (the lightsaber is a possession), a failure is a failed Trials attempt with the 123-day retake (the crystal kept).
- **No Apprentice Tournament:** on the same yearly day (a notice a week before) the masters choose on the record alone (the record's strength, CHOOSE_CHANCE_RECORD) by the same rules (type, field level, temperament, section 6). The early selection (section 7) and the Corps encounter (section 8) apply.
- **The formative quiz:** the scene of the crystal from your master (after the Trials) in place of the Gathering's.
- **Research queue:** whether any crystal rite or selection tournament is attested before 1,000 BBY; if none, the tournament entry is removed.

## 10. Tests

tests/m9/padawanPath.test.ts (in 22 BBY): the Gathering once, in the window, before the Trials, with Ilum's crystal of the date; the cave's nudge (trait rules only); the build's success and failure paths; the curved hilt's Makashi bonus and no other hilt's; the tournament's three rounds as spars, once a year; the type always matches; a Force-strong, combat-effective Initiate gets a field-heavy master of the type; a hot-headed Initiate scores a patient master higher; a canon Padawan slot closed; the full path from 7 to Padawan with the master named.

tests/m9/padawanTune.test.ts: a played round begins on the duel panel and feeds the profile exactly as a resolved round reads its log; Resolve to end mid-bout; the chance never falls as the record or the tournament rises; three masters in the band of any lean; Jared beats the Average in both eras; a talented Ambitious Initiate draws unconventional masters, can be chosen early by an absent master with the code's escorted journey or the master's collection, the reason on the Rank card; untalented Hot-headed lower at first, above the trait-free chance after a composed year, lower after an outburst, never denied; temperShown only for a track Initiate; the Corps chance unchanged by growth, the encounter played and choosing only with growth; in 3,661 BBY no Gathering, the master's crystal, the build as the second trial (pass and fail), no tournament, the record's selection day; the quiz by era; in 22 BBY as built. tests/m9/padawanTuneCalibration.test.ts: the section 4 table and the ambition and temper figures (reported).
