# m9-npc-force-costs: Force action costs against the pool (Jared, 5 Dec 2026)

Measurement only. No game rule or number changed. It informs the next build's NPC Force reserve ("the cost of N emergency actions": about 3 for a Master, 2 for a Knight, 1 for an acolyte or Padawan). Follows D-709 to D-718 and D-721/D-722.

## Results

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 2,996 green (131 s); nothing in play changed, so no test:all or sweep |
| Measurement | tests/measure/npcForceCosts.measure.ts, 4.9 s (one worker; no long run) |

- **Script:** `npx vitest run --config vitest.measure.config.ts npcForceCosts` (on demand, never in npm test or test:all). It writes JSON (`NPC_FORCE_COSTS_OUT`, default npc-force-costs.json). It reads the real generators (rollNpcInputs, npcLevelsFor, canonFigureLevelsAt), the duel's fighter builders (fighterFromLevels, buildPlayerFighter, npcDefense), the real creation path for the player, and the load formulas at their own call sites.
- **Samples:** 240 NPCs per archetype per row, 3,661 BBY, human. Every generated figure is "median (10th to 90th percentile)".
- **Player:** a created Guardian through createCampaign's test start: Padawan at 16, Knight at 30, Master at 50 (D-721's assumed standing applies at creation), with the player's own CI.

## 1. How the pool works now (what the numbers mean)

- **The pool is Force capacity,** not a reserve that drains. The meter `f` starts at 0 and fills with load. 1.0 of capacity is the limit. Capacity = 3 + 3 × FC/100 + Willpower/100 + (FC over 100)/50 (FORCE_CAPACITY). So the pool sits between 3.7 (an acolyte) and 7.6 (Vitiate). **Everyone has at least 3 load points before training adds anything.**
- **One use's load** = base × effort × mastery × CI strain (forceLoadPerUse): effort light 0.5, standard 1, heavy 2, all-out 3.5. Mastery = max(0.4, 1 − level/200), so it reaches its floor at level 120. CI strain runs from x1.0 to x2.0 (the player only).
- **Recovery in a fight: none.** No code lowers `f` during a duel. Nothing recovers per exchange.
- **Recovery between fights:**
  - **NPCs** are built fresh for every fight with `f = 0` (fighterFromLevels), so every fight starts with a full pool. Nothing carries over, except a spar that turns into a real fight.
  - **The player's** meter carries over (healthSynced). It recovers 1.0 load an hour at rest and 2.0 an hour in meditation. Sleep of 7 h or more resets it; 5 to 7 h keeps 30%, under 5 h keeps 60%. A full Master pool (5.7) takes about 5.7 h of rest or 2.9 h of meditation.
- **Backlash starts at the limit (meter above 1.0 of capacity).** Below it there is no risk at any level.
  - Over the limit, each load point past it adds 0.5 mental load. Every Force action taken while over has a 5% collapse chance (1 to 3 h out).
  - Channelling anger moves the limit to 1.3; load between 1.0 and 1.3 is counted for dark pressure.
  - At the limit, the **reflex shield, precognition and the aura stop firing**, and a raised shield drops (all need the meter at or under 1.0).
  - **Fixed loads skip the backlash check** (addFixedLoad): the reflex shield, Speed and Jump moves, precognition and shatterpoint. They can carry the meter past 1.0 without a backlash roll. The next Force action then backlashes on its whole load.

## 2. Generated Jedi and Sith

Cost of one use as % of the pool (median), and how many fit in a full pool (median). "Pair" = the deliberate barrier's raise plus one escape Push. Pool in load points. "-" = the rank does not have it (see the "known" column in the JSON). NPCs are costed at CI strain x1.0 (they have no CI; section 5).

| Row | Pool | FC / WP | Push lv | Barrier lv | Reflex barrier | Push | Heavy Push | Pull | Speed | Jump | Lightning | Choke | Medium throw | Saber throw | Bubble raise | Precog |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Padawan, Guardian | 4.43 (4.29–4.57) | 33 / 43 | 23 | 23 | 6.0% (16) | 3.0% (33) | 6.0% (16) | 3.0% (33) | - | 2.3% (44) | - | - | 5.0% (20) | 4.0% (25) | - | 9.0% (11) |
| Padawan, Consular | 4.39 (4.27–4.53) | 32 / 43 | 19 | 19 | 6.2% (16) | 3.1% (32) | 6.2% (16) | 3.1% (32) | - | 2.3% (43) | - | - | 5.1% (19) | 4.1% (24) | - | 9.1% (10) |
| Padawan, Sentinel | 4.42 (4.29–4.57) | 33 / 44 | 17 | 17 | 6.2% (16) | 3.1% (32) | 6.2% (16) | 3.0% (32) | - | 2.3% (44) | - | - | 5.1% (19) | 4.0% (24) | - | 9.1% (11) |
| Knight, Guardian | 5.44 (5.24–5.73) | 56 / 75 | 40 | 40 | 4.4% (22) | 2.2% (45) | 4.4% (22) | 2.1% (46) | 2.8% (36) | 1.8% (54) | - | - | 3.6% (28) | 2.8% (35) | 7.0% (14), 50% have it | 7.4% (13) |
| Knight, Consular | 5.15 (4.98–5.38) | 47 / 72 | 30 | 30 | 5.0% (20) | 2.5% (40) | 5.0% (20) | 2.5% (40) | 2.9% (34) | 1.9% (51) | - | - | 4.1% (24) | 3.3% (30) | - | 7.8% (12) |
| Knight, Sentinel | 5.34 (5.15–5.60) | 53 / 74 | 35 | 35 | 4.6% (21) | 2.3% (43) | 4.6% (21) | 2.3% (43) | 2.8% (35) | 1.9% (53) | - | - | 3.9% (25) | 3.1% (32) | 7.1% (14), 10% | 7.5% (13) |
| Master, Guardian | 5.97 (5.75–6.29) | 67 / 96 | 62 | 62 | 3.5% (28) | 1.7% (57) | 3.5% (28) | 1.7% (58) | 2.5% (39) | 1.7% (59) | - | - | 2.8% (35) | 2.3% (43) | 5.8% (17) | 6.7% (14) |
| Master, Consular | 5.43 (5.23–5.65) | 49 / 94 | 31 | 31 | 4.7% (21) | 2.3% (42) | 4.7% (21) | 2.3% (42) | 2.8% (36) | 1.8% (54) | - | - | 3.9% (25) | 3.1% (32) | - | 7.4% (13) |
| Master, Sentinel | 5.78 (5.59–6.10) | 62 / 94 | 41 | 41 | 4.1% (24) | 2.1% (48) | 4.1% (24) | 1.9% (52) | 2.6% (38) | 1.7% (57) | - | - | 3.2% (31) | 2.6% (39) | 6.7% (15), 65% | 6.9% (14) |
| Sith acolyte, Warrior | 3.71 (3.41–3.93) | 13 / 31 | 5 | 0 (14% have it) | 7.3% (13) | 3.8% (25), 65% | 7.7% (12) | 3.8% (25) | - | 2.6% (38), 49% | - | - | 6.4% (15) | 5.1% (19) | - | 10.8% (9) |
| Sith acolyte, Inquisitor | 3.68 (3.42–3.90) | 13 / 30 | 5 | 0 (11%) | 7.3% (13) | 3.9% (25), 63% | 7.7% (12) | 3.9% (25) | - | 2.6% (38), 45% | - | - | 6.4% (15) | 5.2% (19) | - | 10.9% (9) |
| Sith Lord 40, Warrior | 5.27 (5.04–5.55) | 47 / 85 | 50 | 50 | 4.2% (23) | 2.1% (47) | 4.2% (23) | 2.1% (47) | 2.8% (35) | 1.9% (52) | 4.6% (21), 43% | 3.0% (32) | 3.5% (28) | 2.8% (35) | 6.8% (14), 50% | 7.6% (13) |
| Sith Lord 40, Inquisitor | 5.34 (5.10–5.62) | 51 / 78 | 48 | 48 | 4.3% (23) | 2.1% (46) | 4.3% (23) | 2.1% (46) | 2.8% (35) | 1.9% (53) | 3.6% (27) | 2.8% (35) | 3.6% (28) | 2.8% (35) | 7.1% (14) | 7.5% (13) |
| Sith Lord 60, Warrior | 5.52 (5.30–5.78) | 51 / 101 | 60 | 60 | 3.8% (26) | 1.9% (52) | 3.8% (26) | 1.9% (52) | 2.7% (36) | 1.8% (55) | 3.9% (25), 43% | 2.7% (37) | 3.2% (31) | 2.5% (39) | 6.3% (15) | 7.3% (13) |
| Sith Lord 60, Inquisitor | 5.72 (5.49–6.04) | 60 / 94 | 77 | 77 | 3.2% (30) | 1.6% (61) | 3.2% (30) | 1.6% (61) | 2.6% (38) | 1.7% (57) | 2.9% (34) | 2.5% (40) | 2.7% (37) | 2.2% (46) | 5.4% (18) | 7.0% (14) |

Other costs, same rows:
- **The barrier held** costs the same per exchange as its raise (both 0.2 base): Padawan 4.0 to 4.1%, Knight 2.9 to 3.3%, Master 2.3 to 3.1%, Lord 2.2 to 2.8%.
- **The bubble held:** 0.5 base per exchange (about 5 to 7%).
- **The reflex bubble:** the same as the bubble's raise.
- **All-out Push:** 3.5x a standard Push (Padawan 10.7%, Master 7.2%, Master Guardian 6.1%).
- **Small throw:** 0.4x the medium throw (Padawan 2.0%, Master 1.3%). **Large throw:** 2x the medium (Padawan 10.1%, Master 6.4%).
- **Saber recall:** half the saber throw (Padawan 2.0%, Master 1.3%).
- **Mind trick:** NPC Jedi read 0 (none have it).
- **Shatterpoint:** fixed 0.3 (Master 5.2%, Padawan 6.8%).

The 10th–90th percentile spreads are narrow: within ±0.3 percentage points of the median for every Jedi row, and within ±0.5 for the Lords except Lightning (whose spread runs 3.2 to 4.7% across Lords at 40). The JSON has every spread.

**Barrier + escape Push pairs in a full pool** (median, 10th–90th):

| Rank | Raise + Push | Raise + heavy Push | Reflex + Push | One pair as % of pool |
|---|---|---|---|---|
| Padawan (all) | 13 (13–14) | 9 (9–10) | 10 (10–11) | 7.2% |
| Knight (all) | 18 (16–20) | 12 (11–14) | 14 (13–15) | 5.4% |
| Master (all) | 20 (17–25) | 14 (12–18) | 16 (13–20) | 4.8% |
| Sith acolyte (the 13% with Barrier) | 11 | 8 | 9 | 8.5% |
| Sith Lord 40 (all) | 20 (18–22) | 14 (12–15) | 15 (14–17) | 5.0% |
| Sith Lord 60 (all) | 24 (21–29) | 17 (14–20) | 19 (16–22) | 4.1% |

## 3. Canon figures and the player

**None of the eight requested figures has a sheet.** The roster (CANON_NPCS) is the 3,661 BBY era plus Luke Skywalker. There are no Dooku, Vader, Yoda, Palpatine, Obi-Wan, Anakin, Ventress or Windu sheets. Obi-Wan and Anakin exist only as lifetime-test profiles (tests/support), not as roster figures. In their place, every sheeted Force user alive in 3,661 (28) and Luke at 4 ABY:

| Figure | Pool | FC / WP | Push / Barrier | Reflex barrier | Push | Heavy Push | Lightning | Choke | Medium throw | Bubble raise | Pair % | Pairs: raise+Push / raise+heavy / reflex+Push |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Vitiate | 7.60 | 130 / 135 | 116 / 104 | 1.9% | 0.8% | 1.7% | 1.6% | 1.3% | 1.3% | 3.2% | 2.1% | 47 / 34 / 36 |
| Revan | 6.82 | 94 / 106 | 81 / 75 | 2.8% | 1.3% | 2.6% | 2.5% | - | 2.0% | 4.6% | 3.1% | 31 / 22 / 24 |
| Dread Masters | 6.72 | 92 / 96 | 72 / 72 | 2.9% | 1.4% | 2.9% | - | 1.9% | 2.3% | 4.8% | 3.3% | 29 / 20 / 23 |
| Scourge | 6.60 | 88 / 96 | 60 / 69 | 3.0% | 1.6% | 3.2% | 2.8% | 2.0% | 2.3% | 5.0% | 3.6% | 27 / 19 / 21 |
| Jaric Kaedan | 6.48 | 87 / 87 | 70 / 70 | 3.0% | 1.5% | 3.0% | - | - | 2.5% | 5.0% | 3.5% | 28 / 19 / 22 |
| Oteg | 6.42 | 84 / 90 | 66 / 109 | 2.1% | 1.6% | 3.1% | - | - | 2.3% | 3.5% | 3.0% | 33 / 22 / 27 |
| Zym | 6.34 | 82 / 88 | 64 / 64 | 3.2% | 1.6% | 3.2% | - | - | 2.6% | 5.4% | 3.8% | 26 / 18 / 20 |
| Tol Braga | 6.25 | 80 / 86 | 63 / 80 | 2.9% | 1.6% | 3.3% | - | - | 2.7% | 4.8% | 3.6% | 28 / 19 / 22 |
| Dar'Nala | 6.22 | 79 / 86 | 62 / 62 | 3.3% | 1.7% | 3.3% | - | - | 2.8% | 5.5% | 3.9% | 25 / 18 / 20 |
| Bela Kiwiiks | 6.22 | 79 / 84 | 63 / 63 | 3.3% | 1.7% | 3.3% | - | - | 2.8% | 5.5% | 3.9% | 25 / 18 / 20 |
| Ven Zallow | 6.20 | 79 / 84 | 63 / 63 | 3.3% | 1.7% | 3.3% | - | - | 2.5% | 5.5% | 3.9% | 25 / 18 / 20 |
| Orgus Din | 6.18 | 77 / 86 | 57 / 60 | 3.4% | 1.7% | 3.5% | - | - | 2.6% | 5.7% | 4.0% | 25 / 17 / 19 |
| Darth Angral | 6.17 | 77 / 86 | 53 / 61 | 3.4% | 1.8% | 3.6% | 3.1% | 2.3% | 2.6% | 5.6% | 4.0% | 24 / 17 / 19 |
| Darth Zash | 6.17 | 78 / 84 | 70 / 70 | 3.2% | 1.6% | 3.2% | 3.1% | 2.2% | 2.6% | 5.3% | 3.7% | 27 / 19 / 21 |
| Darth Mekhis | 6.17 | 78 / 84 | 70 / 70 | 3.2% | 1.6% | 3.2% | 3.0% | 2.2% | 2.6% | 5.3% | 3.7% | 27 / 19 / 21 |
| Darth Malgus | 6.17 | 78 / 83 | 66 / 69 | 3.2% | 1.6% | 3.2% | 3.0% | 2.2% | 2.5% | 5.3% | 3.7% | 26 / 18 / 20 |
| Ngani Zho | 6.11 | 76 / 84 | 60 / 60 | 3.4% | 1.7% | 3.4% | - | - | 2.9% | 5.7% | 4.0% | 24 / 17 / 19 |
| Darth Vowrawn | 6.07 | 74 / 86 | 65 / 65 | 3.3% | 1.7% | 3.3% | 3.3% | 2.3% | 2.8% | 5.6% | 3.9% | 25 / 17 / 19 |
| Satele Shan | 6.01 | 75 / 76 | 54 / 73 | 3.2% | 1.8% | 3.6% | - | - | 2.8% | 5.3% | 3.9% | 25 / 17 / 20 |
| Darth Marr | 5.96 | 73 / 77 | 53 / 70 | 3.3% | 1.8% | 3.7% | 3.5% | 2.4% | 2.8% | 5.5% | 4.0% | 24 / 17 / 19 |
| Gnost-Dural | 5.83 | 67 / 82 | 53 / 53 | 3.8% | 1.9% | 3.8% | - | - | 3.0% | 6.3% | 4.4% | 22 / 15 / 17 |
| Ragate | 5.81 | 66 / 82 | 70 / 70 | 3.4% | 1.7% | 3.4% | 3.8% | 2.5% | 2.9% | 5.6% | 3.9% | 25 / 17 / 19 |
| Darth Thanaton | 5.73 | 67 / 71 | 53 / 53 | 3.8% | 1.9% | 3.8% | 3.5% | 2.6% | 3.0% | 6.4% | 4.5% | 22 / 15 / 17 |
| Darth Baras | 5.39 | 57 / 68 | 36 / 44 | 4.3% | 2.3% | 4.6% | 4.2% | 2.9% | 3.5% | 7.2% | 5.2% | 19 / 13 / 15 |
| Darth Jadus | 5.33 | 57 / 63 | 42 / 45 | 4.4% | 2.2% | 4.5% | 4.1% | 2.9% | 3.5% | 7.3% | 5.1% | 19 / 13 / 15 |
| Darth Acina | 5.30 | 55 / 66 | 43 / 43 | 4.4% | 2.2% | 4.4% | 4.2% | 3.0% | 3.5% | 7.4% | 5.2% | 19 / 13 / 15 |
| Syo Bakarn (17) | 5.29 | 56 / 59 | 45 / 45 | 4.4% | 2.2% | 4.4% | - | - | 3.7% | 7.3% | 5.1% | 19 / 13 / 15 |
| Darth Karrid (17) | 4.70 | 42 / 44 | 34 / 34 | 5.3% | 2.7% | 5.3% | - | - | 4.3% | - | 6.2% | 16 / 11 / 12 |
| Luke Skywalker, 4 ABY | 6.38 | 82 / 92 | 67 / 61 | 3.3% | 1.6% | 3.1% | - | - | 2.3% | 5.4% | 3.7% | 26 / 18 / 20 |
| **Player, created Padawan 16** | 4.33 | 30 / 42 | 22 / 22 | 6.2% | 3.1% | 6.2% | - | - | 5.1% | - | 7.2% | 13 / 9 / 10 |
| **Player, created Knight 30** | 5.16 | 49 / 69 | 35 / 35 | 4.8% | 2.4% | 4.8% | - | 3.4% | 4.0% | - | 5.6% | 17 / 12 / 13 |
| **Player, created Master 50** | 5.70 | 60 / 89 | 56 / 56 | 3.8% | 2.2% | 4.4% | - | 2.7% | 3.7% | 7.3% | 5.1% | 19 / 13 / 16 |

- **The player's CI shows at Master:** Push 56 sits past the CI line (25 + CI 20 = 45), so a Push costs x1.17 strain (2.2% rather than about 1.9%) and a heavy Push 4.4%.
- **The created player** matches the generated rows of the same rank to within about 1 point.
- **The player Knight's and Master's Choke** is Force Choke as an application of Grip (open from 20). Generated Jedi read 0 because they never take a dark use (D-709).

## 4. Answers

**How many "barrier + escape Push" pairs fit.** Raise + Push: Padawan 13, Knight 18, Master 20, Sith Lord 20 (24 at 60), acolyte 11 for the 13% who have Barrier. With a heavy escape Push: 9, 12, 14, 14 and 8. Canon: 16 (Karrid) to 31 (Revan), Vitiate 47. **One pair is 4 to 9% of a pool.** So "3 emergency actions" for a Master reserves about 12 to 15% of the pool, "2" for a Knight about 10 to 11%, and "1" for a Padawan about 7 to 10%. A reserve sized in actions is a small slice of every pool.

**Costs fall as pools grow; they do not scale with the pool.**
- **The pool** grows slowly: 3 points come from the base, and the training share is 3 × FC/100 + WP/100. A Padawan has 4.4, a Master 5.75, Vitiate 7.6: x1.3 from Padawan to Master and x1.7 to Vitiate.
- **The cost** falls with the action's own level through the mastery factor (1 − level/200, floor 0.4). From Padawan to Master, the barrier raise falls 0.180 → 0.159 and Push 0.135 → 0.119. At Vitiate's 116 Push it is 0.063.
- **So as a share of the pool** a Push falls from 3.1% (Padawan) to 2.1% (Master) to 0.8% (Vitiate), and a pair from 7.2% to 4.8% to 2.1%.
- **A fixed reserve of N actions** is therefore relatively smallest for the strongest. Three pairs are 22% of a Padawan's pool but 6% of Vitiate's.
- **Flat costs** (Speed 0.15, Jump 0.10, precognition 0.4, shatterpoint 0.3) do not fall with level at all, so they become the dearest actions at the top. Precognition costs more than a heavy Push for every Master and Lord.

**Actions out of line:**
- **Over 40% of a Master's pool: none.** The dearest single actions anywhere are precognition per fire (0.4: 9 to 11% of a Padawan's or acolyte's pool, 7% of a Master's), an all-out Push (10.7% Padawan) and a large throw (10.1% Padawan).
- **Under 2% (Jared's floor):**
  - At Master and Lord-60 level: Push (1.6 to 2.1%), Pull (1.6 to 1.9%), Jump (1.7 to 1.8%), small throws and the saber recall (1.1 to 1.6%).
  - Among canon Masters: nearly every Push, Pull, Choke and throw is 1.3 to 1.9%. For Vitiate everything but the bubble, precognition and Speed is under 2% (Push 0.8%).
  - **Almost every Master-level standard action fits 40 to 60 times in a pool.** By this measure the pool is not a constraint in any fight that lasts tens of exchanges.
- **The held barrier costs as much per exchange as its raise.** A barrier held 10 exchanges costs a Master about 27% of the pool; a bubble held 10 exchanges about 60%. Sustained shields are the only drain that can empty a pool in an ordinary fight.
- **The reflex barrier costs 1.5x the deliberate raise** (0.3 against 0.2 base). It is the costlier way to stop one Push.

## 5. Gaps (reported, nothing built)

1. **NPCs track a pool in duels, but only for defence.** Every NPC fighter has a capacity (caps.f) and a meter (meters.f), rebuilt at 0 for each fight. They spend it only on the reflex shield, precognition and shatterpoint. **NPCs take no Force actions in duels** (no Push, Pull, throw, Lightning, Choke, raised barrier or bubble): the D-718 backlog item. The NPC rows above are what those actions would cost if NPCs had them.
2. **NPCs have no CI.** The duel's load reads the player's CI (selectCI) for the strain term. NPCs have no CI record, so their costs above are at x1.0, which is the cheapest. A rule for NPC CI is needed before NPCs act, or NPC costs will sit up to x2 under a player's of the same level.
3. **Heal Self has no Force cost.** It is used only as the skill on a stabilize check out of combat (turn/resolve.ts). There is no combat action and no load.
4. **Tutaminis has no combat action and no cost** (D-717's open question). Its applications exist in the data only.
5. **Speed and Jump cost only as movement** (D-721): a fixed 0.15 / 0.10, added without the mastery factor, effort or a backlash check. There is no Speed boost to strikes and no combat action for them.
6. **Fixed loads skip the backlash check:** the reflex shield, Speed and Jump moves, precognition and shatterpoint. They can push the meter past 1.0 with no mental load or collapse roll.
7. **No regeneration during a fight** for anyone. A fight is one draw on the pool, so a reserve is the only limit within it.
8. **Ranks:**
   - The generator has Sith acolyte and Sith Lord ranks only. "Warrior" and "Inquisitor" are archetypes (shown per Lord row), and the era-gated `inquisitor` role is Lord rank on the same archetypes.
   - **There is no Marauder** archetype, role or rank, and no Sith Knight-tier rank.
9. **Sith acolytes are barely Force users at 16:** Force Control 13, Push 5. Only 13% have Barrier, 64% have Push, 47% have Jump, and none have Lightning or Choke. A reserve of "1 emergency action" for an acolyte has no action to price for most of them.
10. **Canon:** none of the eight requested figures has a sheet (section 3).
