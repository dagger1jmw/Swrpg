# m9-npc-force: NPCs use the Force in fights (Jared, 5 Dec 2026)

Follows docs-v2/reports/m9-npc-force-costs.md and m9-distances3.md. Decision D-724. Spec: force-techniques.md section 5b (new). **Not published:** Jared reviews the new duel balance first.

## Results

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 3,021 green (122 s, after the fix below) |
| npm run test:all | 3,083 green (1,378 s, run alone) |
| npm run sweep | 122 green, no issues (3,291 s, run alone; 10,380 fights); D-268 withdrawal 87 of 322 won (27.0%). A first run (3,748 s) flagged cutDownButStanding in 5 heavyForce duels: an NPC thrown saber on the player used the minion line "cuts down"; fixed (wording only, see below) and rerun |
| Measurement | tests/measure/npcForce.measure.ts, 8 shards: duels 19 s, D-268 withdrawal 9 s, minion rows 33 s, long duels 11 s, closers 14 s (87 s in all); the same script on the base commit (ce86f25, a worktree) for "before": 59 s |

- **Script:** `NPCF_MODE=duels|withdraw|minions|long|closers NPCF_SHARD=i NPCF_SHARDS=8 npx vitest run --config vitest.measure.config.ts npcForce.measure` (on demand, never in npm test or test:all). It runs the sweep's own duel section, D-268 set-up and Knight-at-50 minion rows on the sweep's seeds, and writes one JSON summary per fight. The before and after rows come from this one script.
- **New tests:** tests/m9/npcForce.test.ts, 19 tests (A1-A8, B, C, D, F). Four existing tests changed with the behaviour: see "Tests changed".
- All run from Git Bash and PowerShell on this machine. Note on the machine: the first vitest run after a file is written sometimes fails every file with "Cannot read properties of undefined (reading 'config')" (OneDrive touching new files); a second run passes. Not a code failure; every gate above was re-run clean.

## A. Fixes

**A1. Sith acolytes train in the Force like Jedi Padawans of the same age.** Past the Padawan age (12) an acolyte's Force Control, Output and Sense and the techniques both curricula teach (Move Object, Push, Jump, Speed; Barrier, a Push application) are at least a generated Jedi Padawan's of the same age and seed (the Warrior a Guardian's, the Inquisitor a Consular's; the Jedi line's own start age). Never lower (an Inquisitor's own Output stays). Jedi-only light-side techniques (Heal Self, Heal Others, Tutaminis, Mind trick) are not carried over: the Sith academies do not teach them (a first build that carried every Force ability gave young canon Sith Heal Self and Tutaminis 28-41 over their sheets; caught by the canon growth-cap test). 240 acolytes at 16 per archetype, 3,661 BBY, median:

| | Force Control | Force Output | Force Sense | Push | Push known | Barrier known |
|---|---|---|---|---|---|---|
| Warrior, before | 13.4 | 1.4 | 12.0 | 5.2 | 67% | 10% |
| Warrior, after | 32.7 | 24.3 | 31.0 | 23.4 | 100% | 100% |
| Inquisitor, before | 13.2 | 1.8 | 11.8 | 5.1 | 67% | 11% |
| Inquisitor, after | 31.7 | 14.4 | 30.8 | 19.6 | 100% | 100% |

The Jedi Padawan at 16 (costs report): Force Control 33, Push 23, Barrier for all. An acolyte's pool rises from 3.7 to 4.3 load points.

**A2. NPC combat integration.** NPCs carry the CI a player of the same rank and assumed standing carries in every measured start: Padawan 10, Knight and Master 20; acolyte and apprentice as a Padawan, a Lord as a Knight or Master, other Force users 20 (data/combat.config RANK_CI; the test start now reads the same table). It applies to every NPC Force action (effective level, strain, misfire). A Master Guardian's Push 62 now costs x1.26 (the player's own figure); a Padawan's Push 23 nothing extra (under the line 35). **For Jared:** a player created in peacetime by normal creation has CI only from war years (0 in peace); the 10/20 is the test start's. I used the test start's as "a player of the same rank and standing".

**A3. Heal Self** costs a heavy Push's load per severity step healed (engine/forceMeter healSelfLoad: the Push's base 0.15 x heavy 2 x the Heal Self level's mastery factor, x CI strain in a fight). NPCs use it in fights (one step of the worst wound a use; d20 + Heal Self vs DC by severity, invented: minor 8, moderate 11, severe 14, critical 17, mortal 20 as ratings). The player's own Heal Self, used out of combat to stabilise a mortal wound, now adds the same load (one step) through the backlash rule.

**A4. Tutaminis.** Absorbing adds load for the part of the attack's power the user's Tutaminis strength does not cover: 0.01 load per power point uncovered (invented: 20 points = 0.2, about a Master's heavy Push), through the backlash check. It never lowers load. Dissipating is the default; transforming (an NPC with Transform energy open, strength 65) carries +2 to the user's next Force action, which spends it. The player has no way to choose transforming yet (no toggle): dissipates. On the backlog.

**A5. Flat costs through the backlash check.** Speed and Jump moves, precognition and shatterpoint now pay their flat load through applyForceLoad and the collapse roll (duel chargeFlatLoad). Under the limit nothing changes and no die is drawn; over it they add mental load (0.5 a point) and roll the 5% collapse. The reflex shield is unchanged (it fires only within 1.0, and the brief named four). This is the only change that reaches the minion rows: the heavyForce Knight runs past the limit (table in G6).

**A6. Choke counts as a dark-side use.** Confirmed, no change: the player's Choke is the Grip application Force Choke (darkOnPerson); a fight's first one on a person records a dark deed and costs a Jedi 10 Order standing (D-719 item 15). tests/m9/playtest8.test.ts item 15 holds it (now reading the player's record: NPC Force records are on the log too).

**A7. The Marauder** is a temperament of the Warrior (and rarely the Inquisitor), not a rank: it keeps 10% less headroom, fights in Juyo or Ataru when known at 80% or more of its best form, and is likelier to be a closer (0.30 against 0.06). Temperament shares, seeded per generated NPC (invented): Warrior 30% Marauder, 20% reckless, 35% ordinary, 15% disciplined; Inquisitor 5% Marauder, 20% reckless, 45% ordinary, 30% disciplined; Guardian 35% calm, 35% disciplined, 20% ordinary, 10% reckless; Consular 50/30/20 calm/disciplined/ordinary; Sentinel 35/40/20/5. Canon figures have no temperament on record: ordinary, never a closer.

**A8. The heavyForce pattern aims as a player would** (tests/support/fightHarness: a saber throw or Push goes at the current target when it reaches it, else the nearest foe it reaches; nobody in reach, the turn fights on). Measurement only. Knight 50 heavyForce minion rows (win / wounded %, 300 fights a row, the sweep's seeds), the fix alone on the base build, then the rest of this build:

| Group | unaimed (m9-distances3) | aimed, base build (A8 alone) | aimed, this build |
|---|---|---|---|
| 10 B1 | 73.3 / 15.7 | 62.7 / 16.3 | 62.7 / 16.7 |
| 10 militia | 63.7 / 14.0 | 49.0 / 14.0 | 49.3 / 13.7 |
| 6 troopers | 64.0 / 35.0 | 65.0 / 17.0 | 64.3 / 17.3 |
| 6 elites | 47.3 / 47.3 | 57.3 / 21.7 | 58.3 / 21.3 |
| 4 Mandalorians | 53.0 / 27.7 | 72.3 / 14.7 | 72.3 / 14.7 |
| 6 B2 | 81.7 / 17.0 | 82.3 / 9.3 | 82.0 / 9.0 |
| 4 droidekas | 93.0 / 12.0 | 91.3 / 7.3 | 91.3 / 7.7 |

- **Mandalorians back to 72.3** (m9-distances' 75.7 came from the walk-back): the aimed throw reaches a foe in range instead of being dropped.
- **Wounded falls in every shooter row** (troopers 35 → 17, elites 47 → 22).
- **B1 and militia fall** (−11, −15): aimed, the Knight throws about half again as often (B1: 2,417 → 3,724 throws in 300 fights; a dropped throw used to give a blade exchange instead) and ends the fight past its Force limit more often (militia 82% → 94% of fights).

## B-F. What was built

- **The kit** (engine/npcForce.ts npcForceKit; attached by buildNpcFighter to named NPCs in real fights, never minions or spars): each combat power's strength and step (strength / discipline: known 0.6, practised 0.8, mastered 1.0+), its application threshold, reliance, discipline, temperament, closer, CI, Output, forms.
- **The choice each exchange** (decideNpc): a blade exchange by default; a Force action by reliance x load falloff, raised x1.6 when the situation calls for one (capped 0.9); the action by weight from the brief's situations (reach powers at short and medium; a Push or Speed to break contact when losing engaged; closing on a shooter or a barrier against fire; a barrier against Force spam; Breach on a held shield; the aura against mind powers; Heal Self out of blade reach when badly hurt). One Force action an exchange; the same technique twice in a row x0.4. Jedi: no choke, crush or dark use; lightning only as Electric Judgment when taught. Sith: everything they know. Withdrawal as before (D-263, D-268).
- **The exchange around it:** the NPC's Force action is its own record (the player's own rules: forceActionOnly, every term named, D-708), then the blade exchange in which the NPC only defends (the track never moves its way), as the player's Force action works (D-204). A raised shield held by an NPC is defend-only too. An NPC's Push throws the player back a band (two, strong), a Pull drags the player in; a strong Push lands the player hard: impact and knocked down (the player only defends next exchange).
- **NPCs on the player's side:** a hold's NPC (side A) uses the same policy; an ally beside the player who knows Barrier may put one over the player against a Force attack or a volley the player's own shield did not stop (its reliance, its own meter and stopping point; the hold contest with its strength).
- **Spars:** no NPC Force at all. The brief's "Force powers only in an agreed Force spar": no agreed Force spar exists yet (backlog).
- **Pacing (C):** stopping points Master 70%, Knight and Lord 75%, trainee 85%; calm or disciplined +5% headroom, reckless or Marauder −10%. Reliance x1 below 30% load, x0.5 at 60%, x0.2 at 90% (interpolated). At or past the stopping point only emergencies (a barrier against a lethal Force attack, an escape Push, a heal to stay up; 70% chance), within 1.0 unless a reckless or Marauder Sith ("draws deeper than she should"). A held shield drops when its threat passes or past the stopping point. Comfort weights: known 0.4, practised 0.8, mastered 1.0; a threshold met by under 5 points x0.15 unless desperate; blocked or resisted twice x0.3. Heavy effort only under 30% load or when decisive. Backlash: the same rules; afterwards no more Force that fight.
- **The closer (D):** at 60% load reliance doubles (max 0.8), its strongest attack, mastered first, heavy, headroom ignored; a power blocked twice skipped. A Warrior or Guardian shifts into its most aggressive known form (the first of Juyo/Vaapad, Djem So, Ataru, Shien at 75% or more of the best of them it knows; Vaapad only if taught), one advantage step (D-708); the note says how much of the foe's read the switch wipes. Already in that form, or none known: the aggressive stance. At 1.0 with the foe standing it is spent: no Force, −2 on the blade for 3 exchanges, and a Sith withdraws.
- **Tutaminis in fights (E):** player and NPCs, against lightning and Chain Lightning (energy attacks: the lightning family; blaster bolts stay the lightsaber's, my reading). Resistance, the aura and immunity apply to NPC powers on the player as to the player's on NPCs; NPC throws meet the m9-force-defense3 answer.
- **Display (F):** each NPC Force action on the log with its terms and, in brackets, why it chose it, heavy effort and its load after. The Tactics card shows each NPC's state to a player who senses it (Force Sense 20+, no Force-null bubble): drawing on the Force, straining (60%+), draws deeper than she should, going all in, spent, backlash; a form switch to anyone. RESOLVED gives the narrator each NPC action with its reason and load, emergencies and draws past the limit, and the closer's switch and strain notes. An NPC Force action that wounds the player is a wounding beat; others stay quiet (the call budget).

## G. Report

### G1. Duels by gap (all patterns pooled; win %, before → after, fights)

The sweep's duel rows on its own seeds (2,700 fights each build). The gap is read at the fight's end, so a Marauder's or a closer's form change moves a few fights between gap bins.

| Row, gap | before | after | change | exchanges |
|---|---|---|---|---|
| knight30 -50 | 91.7 (60) | 90.0 (60) | -1.7 | 25 -> 31 |
| knight30 -20 | 86.7 (60) | 65.0 (60) | -21.7 | 34 -> 45 |
| knight30 -10 | 50.0 (60) | 43.3 (60) | -6.7 | 34 -> 50 |
| knight30 +0 | 47.8 (180) | 44.4 (180) | -3.3 | 41 -> 55 |
| knight30 +10 | 17.5 (120) | 31.7 (120) | 14.2 | 42 -> 51 |
| knight30 +30 | 15.0 (60) | 18.3 (60) | 3.3 | 32 -> 34 |
| knight50 -60 | 98.3 (60) | 96.7 (60) | -1.7 | 15 -> 22 |
| knight50 -40 | 88.1 (59) | 71.9 (57) | -16.2 | 36 -> 53 |
| knight50 -30 | 79.9 (294) | 83.3 (293) | 3.3 | 37 -> 44 |
| knight50 -20 | 0.0 (7) | 10.0 (10) | 10.0 | 53 -> 87 |
| knight50 +0 | 42.1 (57) | 48.2 (56) | 6.1 | 50 -> 57 |
| knight50 +10 | 26.7 (60) | 42.9 (63) | 16.2 | 56 -> 58 |
| master50 -50 | 98.3 (60) | 94.9 (59) | -3.4 | 21 -> 23 |
| master50 -30 | 82.8 (58) | 84.7 (59) | 2.0 | 30 -> 44 |
| master50 -20 | 73.2 (179) | 77.1 (179) | 3.9 | 37 -> 42 |
| master50 +0 | 51.7 (58) | 46.7 (60) | -5.1 | 46 -> 65 |
| master50 +10 | 31.4 (118) | 23.3 (116) | -8.1 | 38 -> 52 |
| master50 +20 | 9.5 (63) | 22.6 (62) | 13.1 | 47 -> 56 |
| padawan16 -10 | 61.7 (60) | 58.3 (60) | -3.3 | 36 -> 43 |
| padawan16 +10 | 29.4 (180) | 16.1 (180) | -13.3 | 32 -> 41 |
| padawan16 +20 | 15.8 (120) | 11.7 (120) | -4.2 | 28 -> 42 |
| padawan16 +40 | 3.3 (60) | 3.3 (60) | 0.0 | 20 -> 33 |
| padawan16 +50 | 4.2 (120) | 1.7 (120) | -2.5 | 23 -> 28 |
| padawan16+master -10 | 75.0 (60) | 90.0 (60) | 15.0 | 35 -> 43 |
| padawan16+master +10 | 53.3 (180) | 45.6 (180) | -7.8 | 37 -> 50 |
| padawan16+master +20 | 28.3 (120) | 42.5 (120) | 14.2 | 44 -> 52 |
| padawan16+master +40 | 6.7 (60) | 3.3 (60) | -3.3 | 30 -> 41 |
| padawan16+master +50 | 5.0 (120) | 3.3 (120) | -1.7 | 28 -> 38 |

Bins with under 10 fights in both builds (knight50 at −20 and +20, master50 at −40, −10 and +30) are left out; they are in the JSON.

Pooled: all 46.3 → 45.7; knight30 46.9 → 45.9, knight50 71.5 → 73.7, master50 57.6 → 58.0, padawan16 21.5 → 15.2, padawan16+master 34.3 → 35.7. By opponent: Jedi Knights 38.0 → 40.4, Sith acolytes 79.7 → 74.2 (A1), Sith Lords 35.9 → 35.4. By pattern: aggressive 48.9 → 50.7, aimed 44.4 → 44.6, balanced 49.6 → 50.2, heavyForce 41.5 → 37.8, mixed 47.2 → 45.2. Fights run about 10 records longer (35 → 45; each NPC Force action is two records).

Single gaps move up to 22 points both ways on 60 to 180 fights (knight30 at −20 −21.7, knight50 at −40 −16.2 and +10 +16.2, padawan16 at +10 −13.3, master50 at +20 +13.1, padawan16+master at −10 +15.0 and +20 +14.2).

By opponent and pattern (all player rows pooled):

| Opponent | balanced | aggressive | aimed | mixed | heavyForce |
|---|---|---|---|---|---|
| Jedi Knight 25 | 52 → 68 | 58 → 53 | 58 → 52 | 55 → 48 | 45 → 43 |
| Jedi Knight 35 | 38 → 42 | 45 → 50 | 25 → 32 | 43 → 37 | 32 → 32 |
| Jedi Knight 50 | 25 → 27 | 27 → 35 | 17 → 27 | 22 → 32 | 28 → 30 |
| Sith acolyte 16 | 90 → 85 | 90 → 93 | 88 → 88 | 92 → 90 | 65 → 72 |
| Sith acolyte 25 | 82 → 72 | 70 → 73 | 77 → 65 | 73 → 62 | 70 → 42 |
| Sith Lord 30 | 52 → 57 | 45 → 50 | 43 → 53 | 43 → 58 | 40 → 45 |
| Sith Lord 40 | 53 → 52 | 45 → 48 | 47 → 42 | 43 → 42 | 28 → 28 |
| Sith Lord 55 | 17 → 15 | 17 → 18 | 12 → 12 | 18 → 18 | 35 → 27 |
| Sith Lord 70 | 38 → 35 | 43 → 35 | 33 → 32 | 35 → 20 | 30 → 22 |

(Player win %, 60 fights a cell, the five player rows pooled.)

**Sith withdrawal (D-268 set-up):** 64 of 310 won (20.6%) → 87 of 322 won (27.0%), inside the 20-30% target. By gap: −10 37/163 → 49/161, 0 19/90 → 30/108, +10 8/57 → 8/53. Spent Sith closers now withdraw too. In the sweep's duel rows against Sith: 14.4% → 15.2%.

### G2. NPC Force use and load (per 10 exchanges)

Sweep duels (all lengths):

| Archetype | fights, mean records | all actions | by action | backlash, drew deeper, collapses |
|---|---|---|---|---|
| jediConsular | 420 fights, 54 ex | all 1.51 | push 1.03, mindTrick 0.34, barrier 0.08, saberThrow 0.01, pull 0.01, recall 0.01, speed 0.01, heal 0.01 | backlash in 0.0% of fights; drew deeper 0.0%; collapses 0 |
| jediGuardian | 180 fights, 51 ex | all 1.18 | push 0.87, mindTrick 0.23, barrier 0.06, pull 0.01, saberThrow 0.01, speed 0.00, recall 0.00 | backlash in 0.0% of fights; drew deeper 0.0%; collapses 0 |
| jediSentinel | 300 fights, 49 ex | all 1.55 | push 1.01, mindTrick 0.43, barrier 0.06, speed 0.02, pull 0.01, saberThrow 0.01, recall 0.01, heal 0.00 | backlash in 0.0% of fights; drew deeper 0.0%; collapses 0 |
| sithInquisitor | 600 fights, 42 ex | all 1.54 | push 0.65, lightning 0.40, choke 0.28, mindTrick 0.13, barrier 0.05, saberThrow 0.01, speed 0.01, recall 0.01, jump 0.00 | backlash in 4.7% of fights; drew deeper 4.7%; collapses 0 |
| sithWarrior | 1200 fights, 41 ex | all 1.30 | push 0.66, choke 0.40, lightning 0.16, barrier 0.06, speed 0.01, saberThrow 0.01, recall 0.00, jump 0.00 | backlash in 2.1% of fights; drew deeper 2.1%; collapses 3 |

Long duels of 50+ exchanges:

| Archetype | fights, mean records | all actions | by action | backlash, drew deeper, collapses |
|---|---|---|---|---|
| jediConsular | 51 fights, 90 ex | all 1.72 | push 1.20, mindTrick 0.53 | backlash in 0.0% of fights; drew deeper 0.0%; collapses 0 |
| jediGuardian | 38 fights, 88 ex | all 1.40 | push 1.08, mindTrick 0.32 | backlash in 5.3% of fights; drew deeper 5.3%; collapses 0 |
| jediSentinel | 19 fights, 97 ex | all 1.67 | push 1.24, mindTrick 0.44 | backlash in 0.0% of fights; drew deeper 0.0%; collapses 0 |
| sithInquisitor | 42 fights, 91 ex | all 1.37 | push 0.79, lightning 0.28, choke 0.21, mindTrick 0.09 | backlash in 2.4% of fights; drew deeper 2.4%; collapses 0 |
| sithWarrior | 107 fights, 86 ex | all 1.39 | push 0.88, choke 0.39, lightning 0.11 | backlash in 4.7% of fights; drew deeper 4.7%; collapses 1 |

Load (fraction of capacity) at exchanges 10, 25 and 50 in duels of 50+ exchanges (sweep and long duels; median, 90th percentile):

| Archetype | duels | at 10 | at 25 | at 50 |
|---|---|---|---|---|
| jediConsular | n 246 | 0.10 (0.17) | 0.24 (0.35) | 0.46 (0.60) |
| jediGuardian | n 120 | 0.07 (0.15) | 0.20 (0.33) | 0.43 (0.62) |
| jediSentinel | n 129 | 0.07 (0.15) | 0.21 (0.32) | 0.41 (0.54) |
| sithInquisitor | n 242 | 0.11 (0.26) | 0.35 (0.50) | 0.58 (0.81) |
| sithWarrior | n 518 | 0.10 (0.19) | 0.27 (0.40) | 0.48 (0.66) |

Long duels: each player row (Clone Wars date) against Sith Lords at 40 and 60, Jedi Knights at 35, Masters at 60 and acolytes at 16, scaled to the player's form level, balanced and defend-every-exchange play; kept to fights of 50+ exchanges.

### G3. Backlash and closers

- **Backlash** (an NPC's Force action past 1.0): Jedi 0% of sweep duels (Guardians 5.3% of long duels: closers); Sith Warriors 2.1% (long 4.7%), Inquisitors 4.7% (long 2.4%). Collapses: 3 in 2,700 sweep duels. Every backlash came from a reckless or Marauder Sith drawing deeper, or a closer.
- **Closers against pacers of the same archetype** (closers mode: 12 closers and 12 pacers per archetype, generated and scaled to the Knight at 30's form, gap 0, 10 balanced fights each):

| | fights | NPC won | triggered | records after the trigger (median) | form switch (caught off guard) | aggressive stance | spent | withdrew |
|---|---|---|---|---|---|---|---|---|
| jediGuardian closer | 120 | 46.7% | 28 | 24 | 28 (28) | 0 | 0 | 0 |
| jediGuardian pacer | 120 | 45.0% | 0 | - | 0 (0) | 0 | 0 | 0 |
| sithInquisitor closer | 120 | 42.5% | 61 | 9 | 0 (0) | 0 | 34 | 40 |
| sithInquisitor pacer | 120 | 67.5% | 0 | - | 0 (0) | 0 | 0 | 9 |
| sithWarrior closer | 120 | 59.2% | 43 | 13 | 0 (0) | 43 | 15 | 19 |
| sithWarrior pacer | 120 | 66.7% | 0 | - | 0 (0) | 0 | 0 | 5 |

  - **The form switch** caught the foe off guard every time it happened (the player's read on the old form wiped: a Guardian's switch to Ataru at #56 took the Knight's read from +2.0 to +0.0). Only Guardians switched (28 of 28 triggered): the generated Warriors' main form is already their most aggressive known form, so their 43 triggers took the aggressive stance.
  - **Sith closers do worse than pacers** in this set-up: a spent Sith closer withdraws (34 of 120 Inquisitor closers spent; 40 withdrew), which counts as the player's win. Inquisitor closers win 42.5% against pacers' 67.5%, Warriors 59.2% against 66.7%. Guardian closers (no withdrawal; none spent) are level with pacers, 46.7% against 45.0%, and last a median 24 records after the trigger, the Sith 9 to 13.
  - Realised shares: in the sweep's duel set, 3 of its 30 generated Sith duelists are closers (two Marauder Warriors, one Inquisitor) and none of its 15 Jedi Knights. On 2,400 generated of each (a throwaway count): Sith Lords 215 closers (1 in 11.2; target about 12); Jedi Knights 44 (1 in 54.5; target about 40: the expected 1 in 42 at a 10% reckless share, this sample drew 7.9% reckless Guardians).

### G4. Player defences against NPC Force actions

23,204 NPC Force actions in the sweep and long duels:

| Answer | NPC actions | stopped |
|---|---|---|
| nothing to answer: it failed its own difficulty, rolled a natural 1 or was out of reach | 6857 (29.6%) | stopped 99.0% |
| Force resistance | 6168 (26.6%) | stopped 35.6% |
| barrier (shield) | 5836 (25.2%) | stopped 73.0% |
| Willpower (mind) | 2517 (10.8%) | stopped 64.9% |
| none needed: an action on itself (barrier, heal, Speed, recall) | 987 (4.3%) | stopped 3.7% |
| lightsaber catches lightning | 823 (3.5%) | stopped 39.2% |
| Force catch | 16 (0.1%) | stopped 100.0% |

The sweep's test-start player has no Tutaminis (a Guardian), so Tutaminis never answered; tests/m9/npcForce.test.ts covers it on both sides. Throws and the catch are rare: the duels are on a flat floor (no throwables) and NPC saber throws come only at short and medium.

### G5. Is Force use too cheap?

- **Costs:** a Master Guardian NPC's standard Push now costs 2.2% of its pool with its CI (1.7% at x1.0 before A2); a heavy one 4.4%. It reaches its 70% stopping point after about 32 standard or 16 heavy Pushes, backlash after about 46 or 23. A Knight Guardian (Push 40): 2.7% a Push, about 27 to its 75%. A Padawan or acolyte at 16: about 3%, about 28 to its 85%.
- **In ordinary duels the pool rarely binds:** NPCs average 1.2 to 1.6 Force actions per 10 exchanges, so a 45-record duel draws about 6 of them. Peak load in the sweep's duels: median 38%, 90th percentile 84%; 18.5% of duels reached 70% or more. In 50-exchange fights the median load at exchange 50 is 41-58%.
- **So yes, cheap by the pool:** the stopping point is reached in about one duel in five, mostly by Inquisitors (median 58% at exchange 50) and in the longest fights; held shields and closers are what empty a pool. Nothing tuned.

### G6. Minion rows

Balanced and mixed: identical to the base build in all 14 rows (win, wounded and exchanges to the fight). heavyForce: A8's change is in the A8 table; the rest of this build moves those rows by at most 1.0 point (A5: the Knight past its Force limit now pays backlash on precognition and Speed, and draws the collapse roll). Minions take no Force actions.

## Tests changed

- tests/m9/playtest8.test.ts item 14: the first-use penalty is read from the player's last Force record, not the last record (an NPC's own may follow).
- tests/m9/playtestA1.test.ts: the Temple fight's stakes are read from the fight or its summary (on this seed the moved dice end the fight on its first turn).
- tests/turn/fightView.test.ts: a narrated turn's calls are counted as made (the canned narration never tells a wound; an NPC's Push wounded the player, so the narration check retried once).
- tests/turn/devPass4.test.ts unchanged, fixed in code: the dev `/exchanges n` budget counts exchanges, and an NPC does not start a two-record Force action with one exchange of budget left or on the exchange before the 200 cap (runUntilBeat).
- holds (engine/holds.ts): a hold counts its exchanges as time slots (a Force action and the exchange its user only defends share one, D-204); tests/m8/holds.test.ts holds.

## For Jared

1. **The duel balance** (G1): pooled within 1 point overall, single gaps up to ±22 on small samples, the Padawan alone −6 (acolytes are real Force users now). Not published.
2. **A2's CI:** the test start's 10/20 by rank, not normal creation's war-years-only CI (0 in peace). Which is "a player of the same rank and standing"?
3. **Sith closers lose more than pacers** (Inquisitors 42.5% against 67.5%) because a spent Sith withdraws. Intended?
4. **Force is cheap by the pool** (G5): one duel in five reaches the stopping point.
5. **Readings to confirm:** "their techniques" in A1 as the techniques both curricula teach plus Barrier; energy attacks for Tutaminis as the lightning family (not blaster bolts); an NPC's Push moves only that NPC's band; canon figures ordinary and never closers; no agreed Force spar exists, so spars take no NPC Force; the player cannot choose to transform with Tutaminis yet.

## Sweep find (fixed)

The first sweep run flagged `cutDownButStanding` in 5 heavyForce duels (padawan16 vs jediKnight25, knight30 vs sithLord30, knight50 vs sithLord55, master50 vs sithLord40 and sithLord70). An NPC's thrown saber that ended the fight on the player wrote the minion note "X cuts down Jared". The player was out and the fight ended correctly; only the line was wrong. A duelist victim of a thrown saber now gets "thrown saber: hits X: <wound>" and, when it ends the fight, "X is out of the fight" (combatForce `thrownDuelistHitNote`; regression test in tests/m9/npcForce.test.ts on the sweep seed). Minions keep "cuts down".
