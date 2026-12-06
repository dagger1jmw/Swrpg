# m9-lifespans: lifespan by class, lifestyle and the Force (Jared, 6 Dec 2026)

Follows docs-v2/reports/m9-npc-force4.md (D-727). Decision D-728. Specs: species.md §1, 23-species.md. Replaces m9-npc-force4's fixed lifespans and the +30 FORCE_EXTENSION stretch; D-727's 130 override is withdrawn.

## Results

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 3,072 green (137 s) |
| npm run test:all | 3,134 green (1,478 s, run alone), Luke's re-anchored body gate included |
| npm run sweep | 122 green, no issues (3,043 s, run alone) |
| Pooled duel win rate | 45.6% (m9-npc-force3 45.5%; gate: within about 3) |
| D-268 withdrawal | 88 of 319 won (27.6%; gate 20-30%) |
| Published | yes (with m9-npc-force4, which was unpublished) |

- **Measurement** (on demand): `tests/measure/lifespans.measure.ts`, rewritten (lifespans by class, Jedi by rank and Sith, Human bodies by lifespan, canon departures, created players; 19 s at 2,000 per rank).
- **New tests:** tests/m9/lifespans.test.ts (14). **Changed:** tests/m8/speciesAges.test.ts (the Force-stretch block is now the lifespan block; "the ceilings fall too" reads the body its own lifespan gives); tests/m9/npcForce4.test.ts (item 1 removed: superseded); tests/lifetime/checks.ts and luke.test.ts (item 7); the sweep's age probe and a calibration test (canonBodyAge's new signature).
- **Force score:** the game has a Meditation stat, so the score is **0.6 Force Control + 0.4 Meditation**. Every canon sheet with Force Control also has Meditation; a figure with neither on any sheet reads a typical score for its highest Force role (below).
- All vitest runs from PowerShell.

## How it is built

`src/engine/lifespan.ts` with the numbers in `src/data/lifespan.config.ts`. Lifespan L (Human-equivalent years) = base + class term (or the Jedi term) + the elite's medical tail + the Force bonus. Three draws come from the character's id: base, medical and Force.

- **Base (item 1):** a triangle from 85 to 140, peaking at 105, average 110. 5.1% of lives pass 130. species.ts keeps the Human anchor of 100 as the scale.
- **Class (item 2):** elite +10, ordinary 0, frontier −5, slum −10.
  - **Medical tail, elite only:** 20% of the elite draw one. Most add up to about 12 years, a few 28 to 45, and very rarely up to 180 years. The ceiling is 300.
- **Jedi (item 3):** +8 in place of the class term, and never the medical tail. Sith take their class term; a Sith Lord is elite and may draw the tail.
- **Force bonus (item 4):**
  - **Typical part, by score:** 0: 0, 20: 2, 40: 8, 55: 15, 70: 20, 90: 23, 110+: 25.
  - **Long tail:** a seeded draw (85% draw nothing; 95%: 8; 99%: 22; 99.9%: 45; top: 70) times a reach that is 0 up to a score of 60, then 0.5 at 80, 0.85 at 100 and 1 at 120.
  - **Ceiling:** no life without medicine passes 200. Shayoto's 800 is never generated.
  - **Why the typical curve sits where it does:** generated Masters stand at a score of only 48 to 60 (their median is 53 at 70), so the curve gives about +15 to +20 there. The canon greats stand at 90 to 100.
- **Where class comes from:**
  - **The player:** the start option (START_CLASS). The Temple and front-line Jedi starts are Jedi; Kaas City's Imperial-born are elite; Korriban's slaves, the undercity orphan and Coruscant's lower levels are slum; the Mandalorian and underworld starts are frontier; troopers, pilots, officers, agents and acolytes are ordinary. With no start option, it comes from path and archetype.
  - **Generated NPCs:** the archetype. A politician or crime lord is elite; a smuggler, bounty hunter, Mandalorian or warrior is frontier; a generated Sith Lord is elite.
  - **Canon figures:** the record. A Jedi rank at any time makes a figure Jedi. A senator, Sith Lord, chancellor, Dark Councilor, admiral, Supreme Commander or crime lord is elite. A smuggler, bounty hunter, criminal, Mandalorian or one of the underworld is frontier.
  - **The resulting canon split:** 43 Jedi, 64 elite (mostly Sith Lords), 31 frontier, 48 ordinary.
- **Fixed once (item 5):**
  - **Seeds:** the player's draws come from the character's id. A generated NPC's come from its generator seed (its id within the campaign). A canon figure's come from its canon id, so they are the same in every campaign.
  - **Only upward:** the player's ageing record keeps the highest Force score reached (`lifeForce`, an optional field, so no save migration is needed). For named NPCs, the score is read from their levels, which only grow. For canon figures, it is the highest score on their sheets up to the date. The bonus rises with the score while the seeded tail draw stays the same, so training never shortens a life.

## 1-5. Lifespan distributions

Generated Humans outside the Force, 20,000 each:

| Class | average | median | range | past 130 | past 160 | past 180 | past 200 |
|---|---|---|---|---|---|---|---|
| elite | 122.8 | 120.9 | 95-273 | 28.0% | 1.4% (all medical) | 0.34% | 0.13% (0.01% past 250) |
| ordinary | 109.9 | 109.0 | 85-140 | 5.1% | 0 | 0 | 0 |
| frontier | 104.7 | 103.9 | 80-135 | 1.2% | 0 | 0 | 0 |
| slum | 99.9 | 99.0 | 75-130 | 0 | 0 | 0 | 0 |

Generated Human Force users (2,000 each, the Clone Wars), at their age and later:

| | Force score (median) | average | range | past 130 | past 160 | past 180 | past 200 |
|---|---|---|---|---|---|---|---|
| Padawan at 16 | 23.9 | 120.3 | 97-150 | 19.5% | 0 | 0 | 0 |
| Knight at 30 | 38.9 | 125.7 | 102-158 | 35.6% | 0 | 0 | 0 |
| Knight at 50 | 48.2 | 129.7 | 106-163 | 47.1% | 0.1% | 0 | 0 |
| Master at 50 | 48.2 | 130.4 | 103-163 | 48.3% | 0.05% | 0 | 0 |
| Master at 70 | 52.8 | 132.5 | 104-165 | 54.7% | 0.5% | 0 | 0 |
| Master at 90 | 53.8 | 132.9 | 105-166 | 56.1% | 0.55% | 0 | 0 |
| Sith acolyte at 40 | 49.2 | 122.1 | 96-155 | 24.9% | 0 | 0 | 0 |
| Sith Lord at 70 (elite) | 43.3 | 133.0 | 103-208 | 52.2% | 4.0% | 0.65% | 0.25% (medical) |

- **Jedi Masters** average about 133, inside the 130-145 target. 0.5% pass 160 (target under 10%) and none pass 180 (under 2%).
- **The long tail is for the greats:** generated Masters top out at a score of about 75, so the tail barely opens for them. It does open for the canon greats: at a score of 100 the average is 143, 9.4% pass 160, 0.36% pass 180 and the top reaches 200 (20,000 draws). In the roster, the longest-lived Humans are Satele Shan (158.7) and Luke (150.1). Gnost-Dural, a Kel Dor, has 162.7 on his own species' scale. Nobody reaches 200.

**Created players** (test starts, Jedi Guardians, the Clone Wars). Each lifespan is at its creation score; it can only grow as the score grows. Body ages are at 50, 70 and 90 on that lifespan:

| | score | lifespan (base + 8 + Force) | body at 50 | at 70 | at 90 |
|---|---|---|---|---|---|
| Padawan 16 | 22.2 | 107.8 (97.1 + 8 + 2.7) | 48.0 | 66.0 | 84.0 |
| Knight 30 | 37.1 | 141.2 (126.1 + 8 + 7.1) | 42.6 | 55.2 | 67.8 |
| Master 50 | 47.5 | 111.0 (91.5 + 8 + 11.5) | 47.3 | 64.6 | 81.9 |

These are three seeded draws, so the base parts differ by draw.

## 6. Ageing follows the lifespan

- **The formula:** body age = 30 + (h − 30) × 70 / (L − 30) past prime (engine/ageing.ts). The body reaches 100 at L, and a lifespan of 100 reads its own age. Decline still starts at 30 for everyone; the prime stays 30.
- **Replaces FORCE_EXTENSION.**
- **Applies to:**
  - the player (selectBodyAgeNow, so the daily ageing step, the body cap and the age loss);
  - generated NPCs' bodies at creation (character/creation.ts; was the body capped at 100);
  - canon bodies (canonBodyAge: the lifespan that takes them off the board);
  - engine/species bodyCap.
- **Yoda's species** reads the anchor: its 900 is already a Jedi's lifespan.

Human body age by lifespan:

| lifespan | at 50 | at 64 | at 70 | at 75 | at 80 | at 90 | at 100 | Strength cap at 70 |
|---|---|---|---|---|---|---|---|---|
| 85 | 55.5 | 73.3 | 80.9 | 87.3 | 93.6 | 106.4 | 119.1 | 50.3 |
| 100 | 50 | 64 | 70 | 75 | 80 | 90 | 100 | 63.0 |
| 110 | 47.5 | 59.8 | 65.0 | 69.4 | 73.8 | 82.5 | 91.3 | 68.0 |
| 120 | 45.6 | 56.4 | 61.1 | 65.0 | 68.9 | 76.7 | 84.4 | 70.3 |
| 140 | 42.7 | 51.6 | 55.5 | 58.6 | 61.8 | 68.2 | 74.5 | 73.7 |
| 160 | 40.8 | 48.3 | 51.5 | 54.2 | 56.9 | 62.3 | 67.7 | 75.4 |
| 200 | 38.2 | 44.0 | 46.5 | 48.5 | 50.6 | 54.7 | 58.8 | 77.4 |

- **Staying capable late:** an average life (110) has the body of 82.5 at 90, and an elite one (120) 76.7.
- **Narration:** the player's character line adds "old (the body of a Human of N)" once the body passes 80 (OLD_BODY_H), so "old" follows the character's own lifespan. The sheet already shows "reads as a Human of N".
- **Not done:** generated and canon NPCs' age words were not changed.

**Canon figures with no death on record** leave the board past their own lifespan (engine/canonRoster.ts canonLifeEnd), inside the lore window:
- **Earliest:** never before the last date the record shows them alive.
- **Latest:** gone from the first date it shows them only as a Force spirit (the new `forceSpirit` field).
- **As built:**
  - A record past any natural life (Human-equivalent 200) keeps 30 years past its end. Those are Khem Val and Scourge (Vitiate's immortal), as before.
  - Vitiate's record still follows him, and droids never age.
- **No retirement code** was added.
- **Luke's window:**
  - **Alive at Crucible:** recorded as an 'active' status on 45 ABY (estimate). His record had ended at the Fate of the Jedi sheet.
  - **Force spirit from 137 ABY.** The lore record has no date of its own: SW_Characters_18_LegacyEra shows him only as a Force ghost guiding Cade, "~130 years on", in an era file that starts at 130 ABY. 137 ABY is the commonly cited date, used as given.
- **How they go:**
  - Off-screen, quietly, of old age, as built: "dead: died quietly of old age", plus "the body was given to the pyre" for anyone with the Jedi lifestyle.
  - Luke, the one figure the lore shows as a Force spirit, gets "gone: let go and became one with the Force, leaving no body; seen since only as a Force spirit".
  - The news reaches the player the way other departures do: the narrator's board line for a named figure, the warning for a story NPC named after one, and the canon-link refusal (turn/context.ts, features/npcs). A canon figure already in play keeps D-467's handling as built.
- **Backlog:** the player learning this knowledge is logged in architecture.md §15.

## 7. Luke's body gate (D-577, re-anchored)

- **New gate (tests/lifetime/checks.ts):** peaked by 68 as before, and at 64 each of Strength, Agility and Endurance at most 5% below its body peak. At 75 the figures are reported, not gated.
- **The old 75 check fails under the new ageing,** so it is not kept (LUKE_AGES.keep75 = false).
- **His profile's lifespan:** the lifetime profile is an outsider-path character with no start option, so it takes the ordinary class. Its lifespan is in the test's report line. Canon Luke is Jedi by his record.

| | peak (age) | off the peak at 64 (gate ≤ 5%) | at 75 (reported) |
|---|---|---|---|
| Strength | 50 | 3.7% (40.02) | 8.2% (38.15) |
| Agility | 47 | 3.7% (39.69) | 8.9% (37.53) |
| Endurance | 50 | 2.2% (41.28) | 6.1% (39.63) |

- **Canon Luke:** Jedi; Force score 96 (his sheets); drawn lifespan **150.1**.
  - His body reads 49.8 at 64 and 56.2 at 75 (lifespan 150).
  - **Leaves the board in 132 ABY, aged 151**, as a Force spirit, inside his window (45 to 137 ABY). No clamp was needed.
- **D-577's entry** now says why.

## 8. Canon departures by era start

data/wars.ts SITH_POWERS start years. "Past the rule" counts figures with no death year, born by then. The board counts every canon figure.

| Era start | past the rule: force3 / force4 / now | on the board: force3 / force4 / now |
|---|---|---|
| 100,000 BBY | 0 / 0 / 0 | 0 / 0 / 0 |
| 4,000 BBY | 0 / 0 / 0 | 5 / 5 / 5 |
| 3,959 BBY | 0 / 0 / 0 | 7 / 7 / 7 |
| 3,599 BBY | 0 / 18 / 11 | 108 / 90 / 97 |
| 2,000 BBY | 103 / 104 / 104 | 5 / 4 / 4 |
| 1,032 BBY | 104 / 104 / 104 | 4 / 4 / 4 |
| 994 BBY | 104 / 104 / 104 | 4 / 4 / 4 |
| 19 BBY | 104 / 104 / 104 | 6 / 6 / 6 |
| 5 ABY | 104 / 104 / 104 | 5 / 5 / 5 |
| 27 ABY | 104 / 104 / 104 | 5 / 5 / 5 |
| 130 ABY | 104 / 105 / 104 | 5 / 4 / 5 |

- **3,599 BBY:** 11 figures are past their lifespan:
  - Scourge and Khem Val (as built; gone from 3,629 and 3,619);
  - Jerbhen Hulis and Tasiele Shan (Jedi, lifespans 137 and 115);
  - Paran Am-Ris and Stantorrs (elite);
  - Qyzen Fess, Zellos, Vasil Dorne, Broonmark and Gault Rennow (ordinary and frontier, 93-110).
- **Late leavers of the Cold War cast:** Malgus 3,573 (127), Satele Shan 3,540 (159), Theron Shan 3,564 (102), Lana Beniko 3,536 (136), Darth Nox 3,521 (151), Jace Malcom 3,587 (115), Gnost-Dural 3,453.
- **130 ABY:** Luke is still on the board (gone 132 ABY; m9-npc-force4 had him gone from 112 ABY).
- **Tassaa Bareesh** (a Hutt) leaves from 2,760 BBY.
- The 52 Humans with no death year leave at an average age of 121.5.
- **Clamped into their lore window:** none.
  - No drawn lifespan ended before a record's end. The two records past any natural life (Khem Val, Scourge) keep their as-built 30 years.
  - Luke's drawn life (151) ends before his spirit date.
- **Who passes as a Force spirit:** Luke Skywalker alone. He is the only canon figure with no death on record whom the lore shows as a Force spirit; Kao Cen Darach and Yoda have recorded deaths.
- **Leaving earlier than the lore shows:** none.
  - By construction, nobody leaves before their record's end (tested for every figure).
  - The well-known ones above all leave decades after their last appearance.
- **Pellaeon** is not in the canon roster (only in data/wars.ts's treaty notes), so nothing removes him. As an admiral he would be elite (minimum lifespan 95, average 120), and an average elite life has the body of a Human of 77 at 91, still serving in 40 ABY. An ordinary life would die before 91 3.3% of the time.

## Duel balance

- **Pooled:** 45.6% (m9-npc-force3 45.5%, m9-npc-force4 45.6%).
- **By row:** knight30 45.7, knight50 75.0, master50 59.1, padawan16 15.0, padawan16+master 33.2.
- **By opponent:** Jedi Knights 40.8, Sith acolytes 73.5, Sith Lords 35.2.
- **By pattern:** aggressive 49.1, aimed 45.6, balanced 48.7, heavyForce 38.0, mixed 46.7.
- **Sith withdrawal:** 88 of 319 won (27.6%); by gap: −10 47/153, 0 30/109, +10 11/57.

## For Jared

1. **Sith Lords are elite** (a canon `sithLord` role, a generated Sith Lord), so they take +10 and may draw the medical tail; 64 canon figures are elite. Say if acolyte-born Lords should stay ordinary.
2. **Canon Force users with no Force Control on any sheet** (60 of 97, the generated lines) read a score by their highest Force role. The defaults are invented, near the generator's measured medians: initiate 10, Padawan 30, acolyte 35, dark Jedi and Inquisitor 45, Knight 45, Sith Lord 50, Master 55.
3. **Luke's Force-spirit date:** 137 ABY. The Legacy-era lore file gives no date of its own, only "~130 years on" in an era starting at 130 ABY.
4. **Canon Luke takes the Jedi lifestyle** (a Jedi rank on his record), though he was not raised in the Temple. The rule is "a Jedi rank at any time". Say if a late-trained Jedi should keep their birth class (Luke: frontier).
