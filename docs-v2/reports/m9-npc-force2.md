# m9-npc-force2: follow-up to m9-npc-force (Jared, 5 Dec 2026)

Follows docs-v2/reports/m9-npc-force.md (D-724). Decision D-725. Specs: progression-numbers.md §8 (rank floor, two CI tracks), force-techniques.md 5b (reliance targets).

## Results

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 3,035 green (124 s) |
| npm run test:all | 3,097 green (1,398 s, run alone) |
| npm run sweep | 122 green, no issues (3,159 s, run alone; 10,380 fights); D-268 withdrawal 88 of 319 won (27.6%) |
| Pooled duel win rate, existing patterns | 45.5% (m9-npc-force 45.7%; gate: within about 3) |
| D-268 withdrawal | 88 of 319 won (27.6%; m9-npc-force 27.0%; gate 20-30%) |
| Published | yes: commit 102f0c8 pushed to main; "Deploy to GitHub Pages" run 47596332333 succeeded (2026-12-06 02:04 UTC) |

- **Measurement** (on demand, never in npm test or test:all), 8 shards in parallel: `tests/measure/npcForce.measure.ts` duels 23 s (3,240 fights: the 2,700 of m9-npc-force plus 540 forceMirror), withdraw 11 s, long 13 s, `arch` (new) 12-14 s, duels with NPC Force off 19 s; `tests/measure/npcForce2.measure.ts` (new) `created` 7 s, `tracks` 3 s. Same seeds as m9-npc-force; adding forceMirror leaves every existing fight's dice unchanged (seeds are per fight).
- **New tests:** tests/m9/npcForce2.test.ts, 14 tests (items 1, 2, 7). Changed tests: see "Tests changed".
- **Machine note:** for a minute or two after a file is written in the OneDrive folder, every vitest run fails at collection ("Cannot read properties of undefined (reading 'config')" or "failed to find the current suite"), even for untouched files; waiting about 75 s and rerunning clears it. It is the OneDrive effect the last report noted, not a code failure. Every gate above was a clean run.

## 1. The player's rank floor on combat integration

Character creation now gives the player the baseline NPCs carry, as a floor: Padawan (and acolyte, apprentice) 10, Knight, Master or Lord 20, Initiate 0. CI = max(floor, earned) on each track, as the Charisma and Intelligence floors (D-713): gains go to the earned value, not on top of the floor. The floor is read from the current rank, so a Padawan knighted in play stands on 20 from then on, and old saves get it on load (**for Jared:** "creation gives" read as "the rank gives"; say if the floor should be fixed at creation instead).

Normal creation (no test start), 3,661 BBY. CI before is creation's own (war years only: 0 at both dates measured; the Clone Wars test date is the war's first year, so its rows are identical). Load per use is a standard use against the pool.

| Character (3,661 BBY) | pool | ability, level | CI | effective | strain | misfire | load per use (% of pool) |
|---|---|---|---|---|---|---|---|
| Guardian padawan 16 | 4.33 | Push 21.8 | 0 → 10 | 21.8 → 21.8 | x1 → x1 | 0% → 0% | 3.08 → 3.08 |
| Guardian knight 30 | 5.16 | Push 35.3 | 0 → 20 | 30.1 → 35.3 | x1.15 → x1 | 3.1% → 0% | 2.76 → 2.4 |
| Guardian knight 30 | 5.16 | Mind trick 33.6 | 0 → 20 | 29.3 → 33.6 | x1.13 → x1 | 2.6% → 0% | 3.64 → 3.23 |
| Guardian master 50 | 5.7 | Push 55.8 | 0 → 20 | 40.4 → 50.4 | x1.46 → x1.16 | 9.2% → 3.2% | 2.77 → 2.2 |
| Guardian master 50 | 5.7 | Mind trick 56.8 | 0 → 20 | 40.9 → 50.9 | x1.48 → x1.18 | 9.5% → 3.5% | 3.71 → 2.96 |
| Consular padawan 16 | 4.3 | Mind trick 20.1 | 0 → 10 | 20.1 → 20.1 | x1 → x1 | 0% → 0% | 4.19 → 4.19 |
| Consular knight 30 | 5 | Mind trick 43.1 | 0 → 20 | 34.1 → 43.1 | x1.27 → x1 | 5.4% → 0% | 3.99 → 3.14 |
| Consular master 50 | 5.26 | Push 28.4 | 0 → 20 | 26.7 → 28.4 | x1.05 → x1 | 1% → 0% | 2.57 → 2.45 |
| Consular master 50 | 5.26 | Mind trick 53.2 | 0 → 20 | 39.1 → 49.1 | x1.42 → x1.12 | 8.4% → 2.4% | 3.97 → 3.14 |
| Sentinel knight 30 | 5.1 | Push 31.7 | 0 → 20 | 28.3 → 31.7 | x1.1 → x1 | 2% → 0% | 2.72 → 2.48 |
| Sentinel master 50 | 5.53 | Mind trick 55.4 | 0 → 20 | 40.2 → 50.2 | x1.46 → x1.16 | 9.1% → 3.1% | 3.81 → 3.02 |
| Sith Warrior lord 30 | 4.98 | Lightning 33.7 | 0 → 20 | 29.4 → 33.7 | x1.13 → x1 | 2.6% → 0% | 5.66 → 5.01 |
| Sith Warrior lord 50 | 5.3 | Push 51.5 | 0 → 20 | 38.3 → 48.3 | x1.4 → x1.1 | 8% → 2% | 2.93 → 2.3 |
| Sith Inquisitor lord 30 | 4.96 | Lightning 46.8 | 0 → 20 | 35.9 → 45.9 | x1.33 → x1.03 | 6.5% → 0.5% | 6.15 → 4.76 |
| Sith Inquisitor lord 50 | 5.47 | Push 64.9 | 0 → 20 | 44.9 → 54.9 | x1.6 → x1.3 | 12% → 6% | 2.96 → 2.41 |
| Sith Inquisitor lord 50 | 5.47 | Lightning 76.4 | 0 → 20 | 50.7 → 60.7 | x1.77 → x1.47 | 15% → 9.4% | 6.01 → 4.99 |

- Padawans gain nothing measurable: their techniques (15-22) sit under the line at 25 + 10 = 35 either way. Knights' techniques (27-44) come to their full level; Masters and Lords at 50 keep a cut on techniques past 45 (Push 55.8: 50.4, x1.16, 3.2%).
- The test start already carried these values (D-724 A2), so the sweep's duel rows do not move with this item.
- **Not measured:** created Sith acolytes (Warrior and Inquisitor at 16, both dates). Creation fails before this change too: the master it picks for the acolyte, "Parkanas Tark", is refused by startMasterPicked ("ageApprox: Too big: expected number to be <=1000"; the canon record's age reads as BBY years). A pre-existing data fault; **for Jared**, not fixed here.

## 2. Distinct Force use by archetype

Base reliance (data/npcForce.config.ts NPC_RELIANCE), before → after: Inquisitor 0.40 (kept), Warrior 0.25 → 0.22, Consular 0.25 → 0.21, Sentinel 0.25 → 0.15, Guardian 0.18 → 0.10, acolytes and Padawans 0.10 (kept). Headroom, falloff and emergency use unchanged.

Force actions per 10 exchanges by exchange window, and load (fraction of the pool; median, 90th percentile) at exchanges 10, 25 and 50 in fights reaching 50. Exchanges are the duel's counter (an NPC Force action is its own exchange and its defend-only exchange another, D-204), so a fighter who used the Force every exchange it could would show 5.

**Matched duels** (new `arch` mode: generated Lords, Knights, acolytes and Padawans scaled to the player's form level, gap 0; the Knight at 30 and the Padawan at 16 (Clone Wars date), balanced play, 4 fights each of 40 Lords, 36 Knights, 20 acolytes, 20 Padawans per player row). Target column: the brief's exchanges 1-10.

| Archetype | fights | target | before 1-10 | after 1-10 | 11-25 | 26-50 | load at 10 | at 25 | at 50 (fights) |
|---|---|---|---|---|---|---|---|---|---|
| Inquisitor | 124 | 3 | 3.04 | 3.04 | 2.82 | 1.95 | 0.18 (0.31) | 0.45 (0.61) | 0.72 (0.83), 33 |
| Warrior | 144 | 2 | 2.26 | 2.03 | 1.90 | 1.48 | 0.13 (0.22) | 0.33 (0.48) | 0.58 (0.70), 57 |
| Marauder (Warrior temperament) | 52 | (2) | 2.26 | 2.15 | 1.88 | 1.52 | 0.16 (0.25) | 0.36 (0.47) | 0.53 (0.74), 17 |
| Consular | 80 | 2 | 2.36 | 2.09 | 1.92 | 1.72 | 0.09 (0.15) | 0.25 (0.36) | 0.45 (0.61), 33 |
| Guardian | 140 | 1 | 1.76 | 1.05 | 1.04 | 0.97 | 0.06 (0.15) | 0.15 (0.32) | 0.38 (0.54), 43 |
| Sentinel | 68 | 1.5 | 2.38 | 1.49 | 1.42 | 1.41 | 0.07 (0.16) | 0.21 (0.31) | 0.37 (0.58), 31 |
| acolyte | 160 | 1 | 0.98 | 0.98 | 1.05 | 0.94 | 0.05 (0.12) | 0.15 (0.28) | 0.32 (0.45), 61 |
| Padawan | 160 | 1 | 1.13 | 1.13 | 0.94 | 1.01 | 0.08 (0.15) | 0.18 (0.33) | 0.36 (0.50), 57 |

**The sweep's duel rows** (opponents at their own levels, the five existing patterns; no Padawan opponents there):

| Archetype | fights | before 1-10 / 11-25 / 26-50 | after 1-10 / 11-25 / 26-50 | load after at 10 / 25 / 50 (fights) |
|---|---|---|---|---|
| Inquisitor | 360 | 2.71 / 2.61 / 1.88 | 2.70 / 2.58 / 1.88 | 0.15 (0.26) / 0.40 (0.52) / 0.66 (0.85), 127 |
| Warrior | 540 | 1.88 / 1.76 / 1.49 | 1.71 / 1.59 / 1.39 | 0.10 (0.20) / 0.28 (0.41) / 0.49 (0.65), 213 |
| Marauder | 300 | 1.75 / 1.77 / 1.50 | 1.49 / 1.63 / 1.40 | 0.10 (0.15) / 0.27 (0.36) / 0.47 (0.61), 101 |
| Consular | 420 | 1.96 / 1.81 / 1.62 | 1.72 / 1.58 / 1.48 | 0.09 (0.15) / 0.22 (0.34) / 0.41 (0.57), 207 |
| Guardian | 180 | 1.40 / 1.44 / 1.30 | 0.87 / 0.81 / 0.79 | 0.05 (0.13) / 0.14 (0.28) / 0.35 (0.51), 65 |
| Sentinel | 300 | 1.91 / 1.82 / 1.72 | 1.23 / 1.14 / 1.07 | 0.07 (0.11) / 0.16 (0.26) / 0.33 (0.43), 112 |
| acolyte | 600 | 0.83 / 0.83 / 0.73 | 0.83 / 0.84 / 0.72 | 0.05 (0.14) / 0.17 (0.29) / 0.35 (0.54), 176 |

**Long duels** (after; each player row against Lords at 40 and 60, Knights at 35, Masters at 60 and acolytes at 16, scaled to its form level, balanced and defend-every-exchange play): Inquisitor 3.15 / 2.97 / 1.96, Warrior 1.98 / 2.06 / 1.65, Marauder 1.96 / 1.99 / 1.51, Consular 1.89 / 1.99 / 1.84, Guardian 0.97 / 0.99 / 1.00, Sentinel 1.28 / 1.45 / 1.53, acolyte 1.14 / 1.13 / 1.06; load at 50: Inquisitor 0.70 (0.82), Warrior 0.49 (0.67), Marauder 0.56 (0.78), Consular 0.42 (0.52), Guardian 0.36 (0.47), Sentinel 0.38 (0.62), acolyte 0.30 (0.42).

- I tuned on the matched duels (all eight archetypes, comparable fights); every archetype is now within 0.15 of its target there. In the sweep's rows the same values read 10-20% lower (opponents far above or below the player; the situational boost and the load falloff act differently), Inquisitor 2.70, Warrior 1.71, Consular 1.72, Sentinel 1.23, Guardian 0.87, acolyte 0.83.
- The pacing rules still bound long duels: rates fall in exchanges 26-50 for the high users (Inquisitor 3.0 → 1.9) through load falloff; the Inquisitor is the only archetype whose median load passes 0.6 by exchange 50 (0.66-0.72, 90th percentile 0.83-0.85: under its 75% stop, past it for the reckless).

## 3. forceMirror (measurement only)

`forceMirror` (tests/support/fightHarness.ts): the player chooses Force actions with the NPC policy (engine/npcForce.ts decideNpc) from a kit built from its own levels, the Guardian's reliance for Jedi players (0.10 after item 2), ordinary temperament, never a closer, its own load falloff. Two harness choices to make it symmetric:
- **The decision clock.** A player turn of `continue` runs several exchanges, while an NPC decides every exchange. Deciding once a turn, the mirror used the Force 0.44 times per 10 exchanges against the NPC Guardian's 1.05. forceMirror's non-Force turns are therefore exactly 2 exchanges (the dev budget, D-241). Under a 2-exchange budget an NPC also gets one decision a turn, because it starts no two-record Force action on a budget's last exchange (D-724). So both sides decide once per 2 exchanges.
- **The player's actions.** Heal Self, the aura, Speed, the leap and Breach are not in the player's list: those choices become a plain turn (51 of 10,793 decisions).

On that shared clock the two sides match: in the mirror fights an NPC Guardian used the Force 0.49 times per 10 exchanges and the mirrored player 0.51 (Padawans and acolytes 0.53 against the player's 0.52). Both halve against normal play (an NPC Guardian is at 0.77 in the same rows with the existing patterns): the shorter clock halves everyone's decisions, NPCs included. The mirrored player used Push 899 times, Mind trick 153, saber throws 27, Pulls 16 and a barrier once.

Duel rows (player win %, 108 forceMirror fights a row, against the five existing patterns pooled, 540 a row):

| Row | forceMirror | existing patterns | vs acolytes | vs Lords | vs Knights | exchanges |
|---|---|---|---|---|---|---|
| padawan16 | 18.5 | 15.0 | 41.7 vs 39.2 | 10.4 vs 8.8 | 13.9 vs 7.2 | 32 |
| knight30 | 50.0 | 45.7 | 83.3 vs 77.5 | 25.0 vs 31.3 | 61.1 vs 43.9 | 42 |
| knight50 | 75.9 | 74.8 | 95.8 vs 92.5 | 72.9 vs 68.8 | 66.7 vs 71.1 | 34 |
| master50 | 63.0 | 58.9 | 95.8 vs 87.5 | 50.0 vs 51.7 | 58.3 vs 49.4 | 50 |
| padawan16+master | 38.0 | 33.1 | 75.0 vs 70.8 | 20.8 vs 15.0 | 36.1 vs 32.2 | 43 |
| pooled | 49.1 | 45.5 | | | | 40 |

forceMirror wins 3.6 points more than the existing patterns pooled, and more than any of them alone (balanced 48.7, aggressive 48.9, mixed 46.5, aimed 45.6, heavyForce 38.0). Part of that is the NPCs' own halved Force use on the shorter clock, so these rows measure the policy against itself, not the policy against the game's usual NPCs.

## 4. The Padawan drop (21.5% to 15.2%)

The Padawan rows on this build, split. "Neither" is m9-npc-force's before (its base commit). "A1, NPC Force off" is this build with NPC Force actions mocked out in the measurement only (the acolytes keep A1). Note that it also carries everything else since that base: A5's flat costs, A8's aiming, the record and pacing changes. "Both" is this build.

| Row | neither | A1, NPC Force off | both (this build) | m9-npc-force |
|---|---|---|---|---|
| padawan16 | 21.5 | 18.7 | 15.0 | 15.2 |
| padawan16+master | 34.3 | 33.0 | 33.1 | 35.7 |

By opponent (player win %, 60 fights a cell, existing patterns), A1 with NPC Force off → both:

| Opponent | padawan16 | padawan16+master |
|---|---|---|
| Sith acolyte 16 | 60.0 → 58.3 | 75.0 → 85.0 |
| Sith acolyte 25 | 18.3 → 20.0 | 56.7 → 56.7 |
| Sith Lord 30 | 11.7 → 13.3 | 15.0 → 31.7 |
| Sith Lord 40 | 30.0 → 16.7 | 50.0 → 16.7 |
| Sith Lord 55 | 6.7 → 1.7 | 8.3 → 5.0 |
| Sith Lord 70 | 3.3 → 3.3 | 6.7 → 6.7 |
| Jedi Knight 25 | 21.7 → 5.0 | 41.7 → 41.7 |
| Jedi Knight 35 | 15.0 → 15.0 | 41.7 → 46.7 |
| Jedi Knight 50 | 1.7 → 1.7 | 1.7 → 8.3 |

- **The solo Padawan's 6.5 points:** about 2.8 from A1 and the rest of the build (21.5 → 18.7), about 3.7 from NPC Force actions (18.7 → 15.0). The NPC Force share is concentrated against the Knight at 25 (21.7 → 5.0) and the Lord at 40 (30.0 → 16.7).
- **With the master beside them:** A1 costs 1.3, NPC Force actions nothing net (33.0 → 33.1), but they move the opponents both ways (the Lord at 30 +16.7, the Lord at 40 −33.3: the master's own NPC Force, Guardian reliance now 0.10, is in these rows too).
- **The acolytes themselves barely move with NPC Force on** (solo 60.0 → 58.3 at 16): their reliance is 0.10. A1 makes them real Force users (their Barrier, resistance and blade numbers), which shows as the 2.8.
- Not tuned.

## 5. Confirmed as built (no change)

Sith closers winning less than pacers is intended (a spent closer withdraws: a gamble the player can outlast). Jedi closers at 1 in 54.5 stay with reckless Guardians only. The player's choice to transform Tutaminis energy stays on the backlog.

## 6. The old worktree

`.git/worktrees/before` was not locked: `git worktree prune` found its gitdir gone but could not remove the folder (permission denied on its one file, ORIG_HEAD). `rm -rf` then removed it; `git worktree list` shows only the main tree.

## 7. Combat integration by opponent type, fading by fight count

**Built.**
- **Two tracks per combat Force ability** (engine/appliedExperience.ts; data/progression.config.ts CI_TRACK, "about" values): against Force users, and against everyone else. Each track keeps its CI as of its last use, its sparring part (still capped at 20), its peak and the fights of its type since its last use.
- **The track of a use** (item 7a) is its target's. A Force user counts as everyone else when the technique's level is at least 25 above its best defence against it: its Force resistance, its barrier or its own strength in the same power (combatForce.ts ciTargetOf). Gains per use are as before (stakes-based, shrinking as CI rises). An area application counts by its main target. A reflex or readied barrier counts against Force users when it stopped a Force attack or a blade in a fight with a Force user, else against the rest.
- **In a fight** (7b), the player's Force action reads the CI of its target's track, with the rank floor (sequence.ts ciFor, read once the target is known). The integration line 25 + CI and its effects are unchanged.
- **Fading by fights** (7c): fightResolved now carries the kinds of foe faced. Each track not used in a fight of its type counts that fight (a spar: a quarter, on the Force-user track only); fights of the other type, and time with no fights, never touch it. A track holds for 10 such fights, then fades along a smoothstep toward half its peak over the next 20. Using it again restarts the count; below its peak a use gains twice the usual amount until it is back. **My reading:** "unused" is per track. A use that counts toward the other track does not refresh this one.
- **The rank floor** (7d) applies to both tracks. **Saves** (7e): progression v8 → v9 copies each ability's CI into both tracks, peak = current. **NPCs** (7f) keep one value.
- **Display** (7g): the Character card's Force disciplines list, under each technique, each combat ability it carries with both tracks ("combat integration, Force Push: vs Force users 20.0 (rank floor) · vs others 24.1 (fading, peak 30.0)"; a track under its peak and not fading reads "regrowing to"). The fight log's roll names the track on the term when it cuts the level: "combat integration (vs Force users)" or "(vs others)". The dev command `/ci` sets both tracks (the event takes an optional track).

**Sample (7h).** A Consular Knight at 35 (Clone Wars test start, CI 20 on both tracks). Dev command: Force Output 45 (so Telekinesis clears Force Wave's threshold of 35), Push and Move Object at 55 (so the line cuts at CI 20). It fights 30 lethal fights against 6 B1 droids, Wave on the group when one is close and the Pull (the duel's Force Disarm: a Pull application with no separate effect) otherwise. Then it duels a Sith Lord set to its form level (the mixed pattern). The Lord's best defence against a Push is 31.7, within 25 of 55, so the duel's Pushes count against Force users. Shown: the CI a fight uses (earned in brackets where the floor is higher).

| Point | Push vs Force users | Push vs others | Move Object vs Force users | Move Object vs others |
|---|---|---|---|---|
| start | 20.0 | 20.0 | 20.0 | 20.0 |
| after minion fight 1 (23 Waves, 33 Pulls) | 20.0 | 52.1 | 20.0 | 62.6 |
| after fight 5 | 20.0 | 106.7 | 20.0 | 112.4 |
| after fight 10 | 20.0 | 118.7 | 20.0 | 119.7 |
| after fight 30 | 20.0 | 120.0 | 20.0 | 120.0 |
| after the Sith duel (won, 81 exchanges) | 32.6 | 120.0 | 38.3 | 120.0 |

- In the duel each Push rolled at an effective 50.0 (Push 55 against the line 25 + 20). On a single CI, the 30 minion fights would have put it at 55.0 (no cut). The duel itself took the Force-user track from 20 to 32.6 (Push) and 38.3 (Move Object). The other tracks did not move: a fight with a Force user is not a fight of their type.
- **For Jared: minion fights are a very fast CI source.** 2,010 Force uses in 30 fights (876 Waves), at +2 a use lethal, took the other tracks from 20 to 107-112 in five fights. That is the per-use gain as it was before this change. Now it stays off the Force-user track, but it is worth a look (per-use gains with no per-fight cap).

**The fade curve** (one track at CI 40, its peak, by fights of its type with the ability unused): 0-10 fights: 40.0; 12: 39.4; 14: 37.9; 16: 35.7; 18: 33.0; 20: 30.0; 22: 27.0; 24: 24.3; 26: 22.1; 28: 20.6; 30 and after: 20.0. Regrowth from 20 back to 40 at serious stakes: 14 uses (49 at the usual rate).

## Duel balance (the publish gate)

Pooled 45.5% (m9-npc-force 45.7%, the base before it 46.3%). By row: knight30 45.7 (45.9), knight50 74.8 (73.7), master50 58.9 (58.0), padawan16 15.0 (15.2), padawan16+master 33.1 (35.7). By opponent: Jedi Knights 40.8 (40.4), Sith acolytes 73.5 (74.2), Sith Lords 35.1 (35.4). By pattern: aggressive 48.9 (50.7), aimed 45.6 (44.6), balanced 48.7 (50.2), heavyForce 38.0 (37.8), mixed 46.5 (45.2). Only item 2 moves these rows: the test start already carried the rank CI (item 1), and its CI is the same on both tracks (item 7).

Sith withdrawal (D-268 set-up): 88 of 319 won (27.6%); by gap −10 47/153, 0 30/109, +10 11/57.

## Tests changed

- tests/m9/npcForce.test.ts, "an NPC thrown saber on the player reads as a duelist hit": it read one seed (master50 vs the Lord at 40, heavyForce fight 4) that had an NPC saber throw land on the player; the reliance change moved the dice off it. It now searches the sweep's heavyForce seeds for the Master at 50 against the Lords at 40, 30 and 55 until a fight has such a hit, then checks the lines as before.
- tests/features/appliedExperience.test.ts, tests/persist/rangeClamp.test.ts, tests/turn/devCommands.test.ts, tests/turn/testStart.test.ts: read CI from the track (`.force.CI`) for the new shape; rangeClamp also round-trips an idle count.

## For Jared

1. **The rank floor follows the current rank** (item 1): a Padawan knighted in play stands on 20; old saves get it too. Fixed at creation instead?
2. **Reliance tuned on matched duels** (item 2): on the sweep's own rows the same values read 10-20% lower (Guardian 0.87, Sentinel 1.23).
3. **forceMirror's clock** (item 3): the player and the NPCs both decide once per 2 exchanges, which halves everyone's Force use against normal play. A per-exchange mirror would need the game's one-exchange budget to allow NPC Force actions (it does not, D-724).
4. **Minion fights as a CI source** (item 7h): the other track reaches 107+ in five lethal minion fights by the existing per-use gains.
5. **Readings to confirm:** "unused" per track; a reflex barrier's track by what it stopped; an area application by its main target; a fight with a far-below Force user still counts as a Force-user fight for the fade.
6. **A pre-existing fault:** normal creation of a Sith acolyte fails (its master "Parkanas Tark" is refused, ageApprox over 1000).
