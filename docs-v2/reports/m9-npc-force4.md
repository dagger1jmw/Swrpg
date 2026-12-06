# m9-npc-force4: canon lifespans, and the sample duel difference (Jared, 5-6 Dec 2026)

Follows docs-v2/reports/m9-npc-force3.md (D-726). Decision D-727. Specs: species.md §1, 23-species.md.

## Results

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 3,061 green (129 s) |
| npm run test:all | **1 failed** of 3,123 (1,427 s, run alone): tests/lifetime/luke.test.ts, the body gate (D-577), see item 1 |
| npm run sweep | 122 green, no issues (2,949 s, run alone; 10,380 fights) |
| Pooled duel win rate | 45.6% (m9-npc-force3 45.5%; gate: within about 3) |
| D-268 withdrawal | 88 of 319 won (27.6%; unchanged; gate 20-30%) |
| Published | **no**: test:all fails Luke's body gate. Committed and pushed to rebuild only |

- **The sweep:** item 2 changed no fight or dice code, but item 1 does: the Force's stretch on the body moves every Force user's body age past 30, so the 50-year-old player rows and every older NPC fight with different physical numbers. I ran it, alone, for the duel effect.
- **Measurement** (on demand): `tests/measure/lifespans.measure.ts` (new: canon departures by era start and each figure's last year, Human body ages by Force Control; 1 s), run before and after.
- **New tests:** tests/m9/npcForce4.test.ts, 5 tests (items 1 and 2). **Changed:** tests/m8/speciesAges.test.ts, two tests asserted the old figure (the body of 100 at 200; a Human at 100 with Force Control 120 under 70): now the body of 100 at 130, and the Human at 100 reads 30 + 70 x 70 / 100 = 79.
- All vitest runs from PowerShell.

## 1. Canon lifespans and the Force stretch

**Where the 200 lived.** One table: data/ageing.config.ts FORCE_EXTENSION, the Human-equivalent years Force Control adds to the span from prime (30) to a full life (100): FC 0: 0, 20: 1, 40: 8, 60: 22, 80: 45, 100: 80, 110+: 100 (the body of 100 at 200). Its source line is the lore file SW_Species_OldRepublic_Part1.md, Human: "Forceful Humans could live up to 200", citing *The New Essential Guide to Alien Species* (2001). **For Jared:** that book is Legends, so the 200 does have a Legends source, though not a game book; I have followed your ruling (about 130) as a numbers override (Golden Rule 3) and logged it in D-727.

**Everything that uses it** (engine/ageing.ts forceExtension → bodyAgeFromH → bodyAge):
- **Player ageing and decline:** progression selectBodyAgeNow (the daily ageing step's body age, progression/index.ts), so the loss of Strength, Agility and Endurance past prime and the body cap (selectBodyCap, physical performance), and the Character card's "past its prime: reads as a Human of N".
- **NPC ageing (generated):** character/creation.ts, an NPC's body at creation (its physical stats cut by the loss and the cap at its body age).
- **Canon NPCs:** npcs/selectors.ts canonBodyAge (the retention and cap of a canon figure's physical stats past its sheet, D-472).
- **engine/species.ts bodyCap** (the same body age for a stat cap).
- **The canon end-of-life rule** (engine/canonRoster.ts, D-726), which read the table's top as the Force user's longest life.
- **Retirement:** no code; nothing in engine or features retires anyone by age.

**The change.** FORCE_EXTENSION is the old curve scaled by 0.3, so its shape (little for low Control, most for a Master) stays and its top is +30: FC 0: 0, 20: 0.3, 40: 2.4, 60: 6.6, 80: 13.5, 100: 24, 110+: 30 (the body of 100 at 130). The canon rule now reads it: a figure with no death on record leaves past their record's end and a Human-equivalent 100 outside the Force, 130 for a Force user (a Jedi or Sith archetype, or a Force role on the record: engine/canonRoster.ts canonForceUser); a species whose lifespan holds the Force (Yoda's) 100. One the record already shows past it keeps 30 Human-equivalent years past the record's end (Khem Val; was 100). Vitiate, Khem Val and droids as built.

**Decline does not start any later or earlier:** body age equals real age to 30 for everyone. What moves is the pace after 30. Human body age, before → after:

| Force Control | at 50 | at 70 | at 90 | at 120 | body of 70 at age | body of 100 at age | Strength cap at 70 |
|---|---|---|---|---|---|---|---|
| 0 | 50 → 50 | 70 → 70 | 90 → 90 | 120 → 120 | 70 → 70 | 100 → 100 | 63.0 → 63.0 |
| 40 | 47.9 → 49.3 | 65.9 → 68.7 | 83.8 → 88.0 | 110.8 → 117.0 | 75 → 71.5 | 108 → 102.5 | 67.1 → 64.3 |
| 60 | 45.2 → 48.3 | 60.4 → 66.6 | 75.7 → 84.8 | 98.5 → 112.2 | 83 → 74 | 122 → 107 | 70.7 → 66.4 |
| 80 | 42.2 → 46.8 | 54.3 → 63.5 | 66.5 → 80.3 | 84.8 → 105.4 | 96 → 78 | 145 → 113.5 | 74.3 → 68.9 |
| 100 | 39.3 → 44.9 | 48.7 → 59.8 | 58.0 → 74.7 | 72.0 → 97.0 | 116 → 84 | 180 → 124 | 76.5 → 71.1 |
| 110 | 38.2 → 44.0 | 46.5 → 58.0 | 54.7 → 72.0 | 67.1 → 93.0 | 127.5 → 87.5 | 200 → 130 | 77.4 → 72.2 |

**Players** (the test start, by rank and age; Force Control at creation): Padawan 16 and Knight 30 unchanged (not past prime). Knight or Master at 50 (FC 60.3): body 45.2 → 48.3, Strength cap 77.9 → 76.7. Master at 70 (FC 69.7): body 57.1 → 65.0, Strength cap 72.7 → 68.0. Their Strength levels at creation (50.7, 55.4) sit under either cap; the decline shows through the age loss on performance.

**Luke's lifetime (the failing gate).** tests/lifetime/luke.test.ts, D-474 and D-577: his body peaks by 68 and is "slowly declining", at most 5% off the peak at 75. Body stats (lifetime harness, 70 years from 19), before → after:

| | peak (age) | at 60 | at 68 | at 75 | at 88 | off the peak at 75 (gate ≤ 5%) |
|---|---|---|---|---|---|---|
| Strength | 42.14 (52) → 41.54 (50) | 42.11 → 40.63 | 41.94 → 39.58 | 41.77 → 38.45 | 41.32 → 35.17 | 0.9% → **7.4%** |
| Agility | 42.47 (66) → 41.19 (50) | 42.35 → 40.38 | 42.41 → 39.29 | 42.10 → 37.88 | 41.27 → 34.16 | 0.9% → **8.0%** |
| Endurance | 43.45 (67) → 42.23 (50) | 43.26 → 41.75 | 43.43 → 40.99 | 43.36 → 39.94 | 42.96 → 36.67 | 0.2% → **5.4%** |

His Force Control (about 115 at 68) gave him the table's top under the old curve: a body of about 51 at 75. Under the new one his body reads about 61 at 75, and the loss passes the gate's 5%. The peak-by-68 half still passes (each peaks at 50). Nothing else in test:all failed. **For Jared:** the ruling and D-577's slow-loss half disagree. Either the gate's 5% at 75 widens (the new curve gives 5.4-8.0%), or the stretch for very high Control stays larger than +30 (the gate passes near the old curve). I have not changed either.

**Canon figures past the rule at each era start** (data/wars.ts SITH_POWERS start years; figures with no death year, born by then; and the canon figures on the board):

| Era start | past the rule, before → after | on the board, before → after |
|---|---|---|
| 100,000 BBY | 0 → 0 | 0 → 0 |
| 4,000 BBY | 0 → 0 | 5 → 5 |
| 3,959 BBY | 0 → 0 | 7 → 7 |
| 3,599 BBY | 0 → 18 | 108 → 90 |
| 2,000 BBY | 103 → 104 | 5 → 4 |
| 1,032 BBY | 104 → 104 | 4 → 4 |
| 994 BBY | 104 → 104 | 4 → 4 |
| 19 BBY | 104 → 104 | 6 → 6 |
| 5 ABY | 104 → 104 | 5 → 5 |
| 27 ABY | 104 → 104 | 5 → 5 |
| 130 ABY | 104 → 105 | 5 → 4 |

- **3,599 BBY:** the 18 are figures born about 3,710-3,700 whose record ends before then: those outside the Force past 100 (Zellos, Paran Am-Ris, Stantorrs, Eckard Lokin, Marcus Trant, Shareis, Shullis Khamarr, Fideltin Rusk, Vasil Dorne, Rans, Jace Malcom, Leontyne Saresh, Broonmark, Qyzen Fess), two Miraluka Jedi whose species reaches 130 Human-equivalent at about 109 (Jerbhen Hulis, Shol Bestros), and Khem Val and Scourge, already past it on their record, now 30 Human-equivalent years past its end, not 100 (Khem Val gone from 3,619, Scourge from 3,629). Force users born then (Satele Shan 3,699, Malgus 3,700) stay to 130 (gone from 3,568 and 3,569).
- **2,000 BBY:** Tassaa Bareesh (a Hutt, outside the Force) leaves from 2,899 (was 1,924). **130 ABY:** Luke Skywalker (no death year on his file) leaves from 112 ABY at 131 (was 182 ABY).
- **Earlier than the lore shows:** none found. Every figure leaves after the last dated fact on their record by construction, and I checked the well-known ones against what Legends shows them doing: the Cold War cast is last shown in the 3,630s (Malgus, Satele, Theron Shan, Lana Beniko: gone from 3,569, 3,568, 3,565, 3,541); Scourge and Khem Val serve in the 3,630s (gone from 3,629 and 3,619); Gnost-Dural, a Kel Dor, from 3,506; Luke's last living appearances are in the 40s ABY and he is a Force spirit by Legacy (130 ABY). Each figure's last year is in the measurement's output.

## 2. The sample duel difference: the opponent, not determinism

- **Not the date.** Both measurements run the sample at the Clone Wars date (22 BBY); the 1,032 BBY rows were m9-npc-force2's item 1 table, a different measurement.
- **Not determinism.** On 102f0c8's source, m9-npc-force2's own measure (tracks mode) gives 81 exchanges, 32.6 / 38.3, twice, identical; m9-npc-force3's measure with only its campaign id and seed changed to m9-npc-force2's (`f2-jediConsular-knight-35`, `f2`) gives the same 81, 32.6 / 38.3.
- **The cause:** the two measures create the Consular in different campaigns (`f2-…` and `f3-…`), and a generated NPC's sheet is seeded by the campaign. The same `npcIntroduced` ("Track Sith", a Sith Lord of 40) makes a Djem So Lord with the Marauder temperament in m9-npc-force2's campaign and a Makashi Lord with the ordinary temperament in m9-npc-force3's (the same level, 48.6, after the dev command). The fight seed is the same; the opponent is not. The fight's own dice do not depend on the campaign: the same fight against minions in two campaigns is identical exchange by exchange.
- **Tests** (tests/m9/npcForce4.test.ts): the sample's Lord duel replayed twice from the same campaign, seed, date and fight seed is identical exchange by exchange; the same introduction in the two campaigns gives the two Lords above. No code changed.

## 3. Confirmed as built (no change)

"Each era start" is the SITH_POWERS start years; Force Wave counts toward Force Push's CI; the exchanges only defended while using the Force and the NPCs' own Force actions stay out of the share. vitest runs from PowerShell.

## Duel balance

Pooled 45.6% (m9-npc-force3 45.5%). By row: knight30 45.7 (45.7), knight50 75.0 (74.8), master50 59.1 (58.9), padawan16 15.0 (15.0), padawan16+master 33.2 (33.2). By opponent: Jedi Knights 40.9 (40.8), Sith acolytes 73.7 (73.5), Sith Lords 35.1 (35.1). By pattern: aggressive 48.9 (48.9), aimed 45.6 (45.6), balanced 48.7 (48.7), heavyForce 37.8 (38.0), mixed 47.0 (46.5). Only the rows with a player of 50 move (their body ages 45.2 → 48.3), by 0.2; the opponents' ages leave the rest as they were.

Sith withdrawal (D-268 set-up): 88 of 319 won (27.6%); by gap −10 47/153, 0 30/109, +10 11/57 (unchanged). The duel and withdrawal conditions are met; the publish is held by test:all alone.

## For Jared

1. **Luke's body gate (D-577) fails under the 130 ruling** (item 1): 7.4 / 8.0 / 5.4% off the peak at 75 against 5%. Widen the gate, keep a larger stretch for very high Control, or another answer; not published until you choose.
2. **The 200's source** (item 1): the lore file cites *The New Essential Guide to Alien Species*, a Legends book. Followed your 130 as an override (D-727).
3. **The curve's shape:** scaled by 0.3 (smooth, the same shape). Say if the low and middle Control values should keep more (FC 60 now adds 6.6 years, was 22).
