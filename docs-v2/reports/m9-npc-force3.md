# m9-npc-force3: combat integration by share, once a fight, and the acolyte creation bug (Jared, 5 Dec 2026)

Follows docs-v2/reports/m9-npc-force2.md (D-725). Decision D-726. Specs: progression-numbers.md §8, combat-xp.md §3.

## Results

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 3,056 green (125 s) |
| npm run test:all | 3,118 green (1,432 s, run alone) |
| npm run sweep | 122 green, no issues (2,911 s, run alone; 10,380 fights) |
| Pooled duel win rate, existing patterns | 45.5% (m9-npc-force2 45.5%; gate: within about 3) |
| D-268 withdrawal | 88 of 319 won (27.6%; m9-npc-force2 27.6%; gate 20-30%) |
| Published | yes: the commit "m9-npc-force3" pushed to main (git push origin rebuild:main); its Pages deploy is confirmed in the session summary, as this report cannot name its own commit |

- **Measurement** (on demand, never in npm test or test:all): `tests/measure/npcForce3.measure.ts` (new) runs the m9-npc-force2 Consular sample and a Knight through 20 mixed fights in 2 s; `tests/measure/npcForce2.measure.ts created` 9 s. "Before" is 102f0c8 (this change's source stashed, the same measurement file).
- **New tests:** tests/m9/npcForce3.test.ts, 21 tests (items 1 and 3: 13 of them create an acolyte, Warrior and Inquisitor, in each era start). No existing test changed.
- **Machine note:** vitest run from Git Bash fails at collection ("Cannot read properties of undefined (reading 'config')", "failed to find the current suite") for every file, even untouched ones; the same command from PowerShell runs. m9-npc-force2 put this down to OneDrive writes. It is the shell (the same failure with no file written for minutes), so every run here is from PowerShell.

## 1. Combat integration by share, once per fight

**Built.**
- At a fight's end (features/combat conclude) the code counts the player's actions against foes of each track: every exchange record that is the player's (blade, Force, movement), not the exchanges the player only defended while using the Force (duringForce) and not the NPCs' own Force actions; each reflex barrier or bubble is one more action of its power. A Force action counts on its own track, the one its use counts toward (so a far-below Force user's Push counts as everyone else); any other action counts by its target. The counts go on fightResolved (`trackActions`).
- Each combat ability gains CI **once per fight on each track it was used on**: the stakes' value (lethal 2, serious 1, skirmish 0.5, spar 0.1) × (1 − CI/120) × f(r), with r = its uses on that track / the player's actions on that track and f(r) = 0.25 + 0.75 × min(1, r / 0.3) (engine/appliedExperience.ts ciShareFactor, ciFightShares; data/progression.config.ts CI_SHARE). The spar cap of 20, the x2 regrowth below a peak, the fade and the rank floor are unchanged; the factor scales the gain before them.
- **The fight record** (combat.last.forceShares) keeps each ability's uses, the actions on its track, the share and the factor. The fight summary on the duel panel shows it ("The Force in this fight: Telekinesis 34% of actions vs Force users (counts in full); Force Push 12% of actions vs Force users (counts x0.55)."), and the fight's notes carry the same line.
- A fightResolved without `trackActions` (an older event) counts each ability used as one full fight.
- **My reading:** "ability" is the CI unit (the combat Force ability: Force Wave and Push both count as Force Push; the Pull, Disarm and saber throw as Telekinesis), so a fight's share is per ability, as the CI it feeds.

**The m9-npc-force2 sample consular** (Consular Knight 35, Clone Wars test start; Force Output 45, Push and Move Object 55 by the dev command; 30 lethal fights against 6 B1 droids with Wave and Pull, then a lethal duel with a Sith Lord at its form level, the mixed pattern). CI each fight uses, before → after (earned where the floor is higher):

| Point | Push vs Force users | Push vs others | Move Object vs Force users | Move Object vs others | shares (after) |
|---|---|---|---|---|---|
| start | 20.0 | 20.0 | 20.0 | 20.0 | |
| after minion fight 1 (56 uses) | 20.0 → 20.0 | 52.1 → 21.7 | 20.0 → 20.0 | 62.6 → 21.7 | Move Object 33/56 (59%), Push 23/56 (41%): both full |
| after fight 5 | 20.0 → 20.0 | 106.7 → 28.1 | 20.0 → 20.0 | 112.4 → 28.1 | 57% / 43% |
| after fight 10 | 20.0 → 20.0 | 118.7 → 35.5 | 20.0 → 20.0 | 119.7 → 35.5 | 64% / 36% |
| after fight 20 | 20.0 → 20.0 | 120.0 → 48.5 | 20.0 → 20.0 | 120.0 → 48.5 | 55% / 45% |
| after fight 30 | 20.0 → 20.0 | 120.0 → 59.6 | 20.0 → 20.0 | 120.0 → 59.6 | 57% / 43% |
| after the Sith duel (won, 53 exchanges) | 26.5 → 20.8 | 120.0 → 59.6 | 31.1 → 21.1 | 120.0 → 59.6 | Move Object 7/40 (17.5%, x0.69), Barrier 7/40 (x0.69), Push 4/40 (10%, x0.50) |

- The Consular uses only the Force against the droids, so both abilities count in full every fight: +2 × (1 − CI/120) a fight, 20 → 59.6 in 30 fights (before: 107-112 by fight 5, 120 by fight 20). The two read the same because each is a full share every fight.
- The duel gains once: its Force-user tracks rise 0.8-1.1 (before 6.5-11.1 from 4-7 uses each). 13 of its 53 exchanges are ones the Consular only defended while using the Force and are not counted, so the duel's actions are 40.
- **Re-run, not the m9-npc-force2 figures:** run on 102f0c8, the duel ends won in 53 exchanges (Push vs Force users 26.5, Move Object 31.1). m9-npc-force2's table says 81 exchanges, 32.6 and 38.3. Its minion rows match exactly (52.1, 62.6, 106.7, 112.4). I did not trace the duel's difference; the before column here is the same measurement run on the base commit.

**A Guardian Knight through 20 mixed fights** (Knight 30, Clone Wars test start, CI 20 on both tracks; Push, Move Object and Barrier at 35.3; the mixed pattern: strikes, Push, saber throws; four rounds of: 6 B1 droids lethal, 3 thugs serious, a Sith Lord at its form level lethal, 2 Sith acolyte minions lethal, 2 super battle droids lethal). Before → after (vs Force users / vs others):

| After fight | Push | Move Object | Barrier |
|---|---|---|---|
| 5 | 24.9 → 20.9 / 29.6 → 22.9 | 32.6 → 21.7 / 26.5 → 22.2 | 20.0 → 20.0 / 20.0 → 20.0 |
| 10 | 41.0 → 22.9 / 41.6 → 25.5 | 64.5 → 24.3 / 42.9 → 25.2 | 21.7 → 20.5 / 20.0 → 20.0 |
| 15 | 41.0 → 22.9 / 46.7 → 26.8 | 65.4 → 25.7 / 55.4 → 30.1 | 23.3 → 21.9 / 20.0 → 20.0 |
| 20 | 46.1 → 24.5 / 53.2 → 28.8 | 73.1 → 28.5 / 68.5 → 33.4 | 28.1 → 22.9 / 20.0 → 20.0 |

Average share (and factor) by foe, after: B1 droids Push 13% (x0.58), Move Object 23% (x0.80); thugs Push 13% (x0.57), Move Object 21% (x0.77); the Sith Lords Push 12% (x0.56), Move Object 28% (x0.92), Barrier 13% (x0.58); the acolyte minions Move Object 50% (x0.88; two fights were short), Push 12% (x0.55); super battle droids Push 17% (x0.68), Move Object 19% (x0.71). The long Lord duel (fight 8, 116 exchanges, 34 Force uses) took Move Object's Force-user track from 32.6 to 62.6 before; now 21.7 to 23.3.

- Outcomes and exchange counts are identical before and after in both samples: the Knight's techniques (35.3) sit under its line (45) and CI only cuts above it, and the Consular's duel rolls read CI 20 (the floor) either way.
- The duel rows of the sweep are single fights from a fresh start, so this item cannot move them; the gate below checks it.

## 2. Confirmed as built (no change)

The rank floor follows the current rank. "Unused" per track; a reflex barrier counts by what it stopped; an area power by its main target; a fight against a far-below Force user counts as a Force-user fight for the fade. The Padawan rows accepted. forceMirror at 49.1% is the symmetric check.

## 3. The acolyte creation bug

**Cause.** Not the age check: a canon record with no death year. Parkanas Tark (era09Additions: born 3681 BBY, an estimate; a Padawan of the Malachor III expedition who became Lord Vivicar, a Sith Lord from 3663, open-ended; missing 3665-3644; no death recorded). engine/canonRoster.ts canonOffBoard took a figure off the board only for a recorded death, so with no death he stayed on the board for ever as a free Sith Lord. At any date after the Cold War he was the only canon Sith Lord the stand-in rule (padawanPath/rules.ts sithStandInCandidates) found, so every acolyte's creation picked him, at 3,659 years old in the Clone Wars and 2,649 at 1,032 BBY, and npcIntroduced refused the age (ageApprox at most 1,000). The age check read the right field; the figure should not have been there.

**Fix (the cause).** canonOffBoard: a figure with no death on record leaves the board (as dead) once past both the end of their record and the longest life the game allows:
- **The longest life:** a full life (Human-equivalent 100) stretched by the Force at its most (FORCE_EXTENSION's top, +100: "up to 200" for Forceful Humans), on the figure's own species scale (Human-equivalent 200); a species whose lifespan already holds the Force (Yoda's) gets 100. Lived age (stasis years excluded).
- **The end of the record:** the latest date on it (any rank, status or place span's start or end, or a sheet). While the record follows a figure the lore stands, however long the life: Vitiate in 3661; Khem Val, whose record ends in 3644 when he leaves stasis at about 500. A figure the record already shows past the longest life keeps the Force's full stretch (100 Human-equivalent years) past the record's end. Droids never age (T7-O1).
- Parkanas Tark: on the board through 3,599 BBY (82; Lord Vivicar), gone from about 3,481 (200). The rule takes no one off the board at 3,661 BBY (153 on it); by 22 BBY the 108 Cold War figures with no death year (Malgus, Satele Shan, Gnost-Dural, Scourge and the rest) are past it, and 1 canon figure is on the board; before, nothing but a status span ended their time on it.

**The fallback.** Creation (turn/campaign.ts pickStartMaster) applies startMasterPicked; when the events are refused it passes the refused master over (by name, from the refused events) and asks again: the next eligible canon master, then a generated one; up to 8 tries, after which it reports the reasons. startMasterPicked takes an optional `exclude` list; creationMasterEvents (Jedi) and creationSithMasterEvents (Sith) honour it.

**Created acolytes** (normal creation; the m9-npc-force2 item 1 table's measure; its dates are TEST_START_DATE, 1,032 BBY, which that report labelled "3,661 BBY", and the Clone Wars, 22 BBY; the two dates give identical rows):

| Character | pool | ability, level | CI | effective | strain | misfire | load per use (% of pool) |
|---|---|---|---|---|---|---|---|
| Sith Warrior acolyte 16 | 4.05 | Push 12.7 | 0 → 10 | 12.7 → 12.7 | x1 → x1 | 0% → 0% | 3.47 → 3.47 |
| Sith Warrior acolyte 16 | 4.05 | Choke 12.7 | 0 → 10 | 12.7 → 12.7 | x1 → x1 | 0% → 0% | 4.62 → 4.62 |
| Sith Warrior acolyte 16 | 4.05 | Lightning 12.3 | 0 → 10 | 12.3 → 12.3 | x1 → x1 | 0% → 0% | 6.95 → 6.95 |
| Sith Inquisitor acolyte 16 | 4.04 | Push 12.7 | 0 → 10 | 12.7 → 12.7 | x1 → x1 | 0% → 0% | 3.48 → 3.48 |
| Sith Inquisitor acolyte 16 | 4.04 | Mind trick 16.3 | 0 → 10 | 16.3 → 16.3 | x1 → x1 | 0% → 0% | 4.55 → 4.55 |

(Barrier and Move Object match Push for both.) Like the Padawans, the acolytes' techniques (12-16) sit under the line at 35: the floor changes nothing for them. The Lord rows are unchanged from m9-npc-force2.

**Test:** an acolyte (Warrior and Inquisitor, normal creation) is created with a master in each era start: the first year of each Sith power on record (data/wars.ts SITH_POWERS: 100,000, 4,000, 3,959, 3,599, 2,000, 1,032, 994 and 19 BBY, 5, 27 and 130 ABY) and the test dates 3,661 and 22 BBY. **My reading:** "each era start" as the SITH_POWERS list, the game's only list of era starts for a Sith; say if a different list is meant.

## 4. The m9-npc-force2 report

Its "Published" row now names commit 102f0c8 and its Pages deploy: "Deploy to GitHub Pages" run 47596332333, success (2026-12-06 02:04 UTC).

## Duel balance (the publish gate)

Pooled 45.5% (m9-npc-force2 45.5%). By row: knight30 45.7 (45.7), knight50 74.8 (74.8), master50 58.9 (58.9), padawan16 15.0 (15.0), padawan16+master 33.2 (33.1). By opponent: Jedi Knights 40.8 (40.8), Sith acolytes 73.5 (73.5), Sith Lords 35.1 (35.1). By pattern: aggressive 48.9, aimed 45.6, balanced 48.7, heavyForce 38.0, mixed 46.5 (all as m9-npc-force2). The rows are the same fights: CI gains apply when a fight ends and each sweep fight starts fresh, and no canon figure the sweep fields is touched by item 3. padawan16+master reads 33.2 against the 33.1 reported then; I did not trace that 0.1 cell by cell (no per-cell figures were kept from m9-npc-force2).

Sith withdrawal (D-268 set-up): 88 of 319 won (27.6%); by gap −10 47/153, 0 30/109, +10 11/57 (unchanged).

## For Jared

1. **The CI pace now.** A Force-heavy fighter at a full share gains +2 × (1 − CI/120) a lethal fight: 20 → 59.6 in 30 lethal minion fights; the Knight's mixed run gains 3-13 a track in 20 fights. CI is now a slow, fight-count resource.
2. **"Each era start"** read as data/wars.ts SITH_POWERS (item 3).
3. **The canon end-of-life rule** is new: 108 Cold War figures with no death year leave the board after their record and Human-equivalent 200. The numbers are the existing ageing ones (FORCE_EXTENSION); say if non-Force figures should go sooner (they share the Force users' 200).
4. **The m9-npc-force2 sample's duel** reads 53 exchanges on its own commit against the report's 81 (item 1); the before column here is the base commit re-run.
