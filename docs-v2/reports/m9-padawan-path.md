# m9-padawan-path: the Gathering, the Apprentice Tournament and master selection (Jedi; Jared, 29 Nov 2026)

Decisions D-604 to D-607. Spec: docs-v2/spec/padawan-path.md. Tests: tests/m9/padawanPath.test.ts.

**Superseded in part by m9-padawan-tune (30 Nov 2026; D-608 to D-613; reports/m9-padawan-tune.md):** the calibration below was measured with the clock moved back across the years (the characters' training ages were wrong); the bouts are now played; the chance and the eras changed.

## What was built

- **The Gathering:** once, at a training age drawn in 9-10, before the Trials; notice and skip stop; Ilum (from 3,951 BBY; Dantooine before); the cave's obstacle from the traits, a trait moment for the approach that grows past it; the crystal chosen by rarity and the Force profile; the design screen; the Repair and Force Control build with the rebuild on the next free day; the lightsaber as a possession. Played from the Rank card (the cave's three approaches, then the design screen), told to the narrator from THE GATHERING and THE CRYSTAL lines.
- **The Apprentice Tournament:** yearly, notice and stop a week before and on the day; two bouts and a free-for-all on the duel engine (code-resolved sparring sessions with training sabers); the performance profile; the watching masters (known, canon at the home base with a free slot, nine generated).
- **Master selection:** type always matches; field levels and the field lean with a band; temperament complements; 60/40; the three best roll; padawanChosen and masterSet together, the master introduced, THE MASTER line for the meeting, the reason on the Rank card, the form-plan prompt. NPC entrants by the same rules.

## Readings and departures (for Jared)

1. **Lore conflict:** lore batch 13 ruling 1 did not adopt the tournament for 3,681-3,653 BBY, and no Gathering is attested before about 1,000 BBY. Both are built as your design and marked invented before 1,000 BBY; both are on the research queue.
2. **The curved hilt's "+3":** read as +3 levels of Makashi (0.3 on the d20). As d20 points it would be +30 levels, larger than any matchup in rolls.md.
3. **The bouts are resolved in code** (the D-168 montage sparring mode), not played beat by beat; the profile reads what the logs hold (an engine-run bout has no player stance shifts).
4. **The free-for-all** is all three entrants at once with one tied up with another, since the duel engine has no entrant-against-entrant fights.
5. **A field band** (only masters within 0.35 of the Initiate's lean roll) was needed for "a Force-strong, combat-effective Initiate gets a field-heavy master": with the top three rolling freely, a Temple master could choose.
6. **Canon masters at the home base** are those whose lore location spans place them there that year; figures with no span are not counted (few have spans).

## Calibration (60 seeds each)

| Character | 1st tournament | by the 2nd | by the 3rd | never by 13 | types | field median |
| --- | --- | --- | --- | --- | --- | --- |
| The Average (eligible from 11) | 65% (age 11) | 91% (12) | 96% (12.9) | 5% | Guardian | 0.49 |
| Jared (eligible at 10) | 58% (10.3) | 76% (11.3) | 87% (12.3) | 13% | Guardian | 0.57 |

Tuned on the way: the aptitude scale (the Trials' readiness range; Jared first read Temple-leaning, field median 0.32 -> 0.76 with two masters a type), three generated masters a type (two left Jared 11% never chosen in the band), the fit factor 0.6-1.4 -> 0.3-0.8 (the Average was chosen 90% at 11). The old monthly rule left about 14% never chosen by 13 (D-120). The lifetime profiles set their Padawan age directly, so the Padawan curve holds (test:all).

## Every invented number

| Number | Value | Where |
| --- | --- | --- |
| The Gathering's window (training age) | 9-10 | GATHERING.window |
| Invented before | 1,000 BBY | GATHERING.attestedFrom, TOURNAMENT.attestedFrom |
| Rare crystal weight; per Force level | 0.08; 0.004 | CRYSTAL_ROLL |
| Curved hilt | +3 Makashi levels | CURVED_HILT_MAKASHI |
| Build ratings | Repair 10, Force Control 30 | LIGHTSABER_BUILD |
| Tournament day; notice | day 15 of month 6; 7 days | TOURNAMENT |
| Entrants; generated masters | 3; 9 | TOURNAMENT |
| Field bases | Guardian 0.7, Sentinel 0.6, Consular 0.35 | FIELD_BASE |
| Trait field leans | reckless +0.15 ... cautious -0.1 | FIELD_TRAIT_LEAN |
| Temperament complements | 9 pairs | TEMPERAMENT_COMPLEMENTS |
| Weights | record 60%, tournament 40% | SELECTION_WEIGHTS |
| Masters rolling; field band; fit factor | 3; 0.35; 0.3-0.8 | TOP_MASTERS, FIELD_BAND, CHOOSE_FIT |
| Type lean threshold | a quarter | initiateType |
| Entrant and master names | 12 each | ENTRANT_NAMES, MASTER_NAMES |

## Results

- npm test: 2,432 of 2,432 green (67 s).
- typecheck and lint: clean.
- test:all: 2,494 of 2,494 green (1,149 s); the calibrated rank ages hold.
