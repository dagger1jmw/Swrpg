# m9-distances: range bands and terrain in personal fights (Jared, 5 Dec 2026)

Follows docs-v2/reports/m9-playtest8b.md. Decision D-721. Spec: combat-scales.md section 9 (new); ai-events.md and the combatStarted prompt (the `ranges` field).

## Results

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 2,989 green (132 s) |
| npm run test:all | 3,051 green (1,427 s, run alone) |
| npm run sweep | 122 green (3,057 s, run alone); no broken behaviour; D-268 withdrawal 20.6% |
| Duel rates vs m9-playtest8b | without heavyForce: identical at every gap; all patterns: within 3.4 at every gap (see below) |

All run from PowerShell.

- **Before numbers:** the sweep was re-run on aa051a6 (m9-playtest8b) in a separate worktree (3,234 s), so every before/after row is the same seeds on both builds.
- **New tests:** tests/m9/distances.test.ts, 38 tests, one block per item. Against aa051a6 the file cannot load (the band modules do not exist there), so all fail.
- **Tests changed for intended changes:** forceCombat.test.ts. Its B1 squad now starts at short, where the opening strike step cannot land; the setup words place the droids in blade reach, keeping the test's purpose (no silent step drops).

## A-B. Bands and movement

**Bands** (src/engine/bands.ts):
- Each opponent carries a band relative to the player: engaged, close, short, medium, long.
- A fighter with no band (old saves, fighters built outside a fight) plays exactly as before. The whole existing suite is that guard.

**Each exchange begins with movement:**
- **Melee foes** close one band. **Shooters** hold, closing only when out of their weapon's reach.
- **The player** closes on the target automatically when nobody is engaged and the weapon cannot reach.
- **Advancing:** into blade reach comes only the target; the rest of its group stop at close.
- **Backing out of blade reach** gives the engaged melee foe a free strike. The exchange is its strike, and it does not also follow that exchange.

**Force Speed and Force Jump** cover two bands (base load 0.15 and 0.1). Jump clears difficult ground and takes a height within its reach.

**Ground:**
- Difficult ground (debris, ice, rubble, fallen timber, uneven) takes two exchanges a band.
- Slippery ground rolls the tag's own hazard on a step.

**Push, Pull and Repulse:**
- **Push** throws one band, two at heavy or all-out effort.
- **Pull** is a new combat action on Telekinesis that drags one band nearer. It gives the Push's opening (my reading), and a barrier stops it as it stops a Push.
- **Repulse** knocks the foes it beats back a band.

**The player's controls:** a Move row on the panel (Close in, Back off, Force Speed in, Leap to the height), and typed words ("fall back", "with Force speed", "leap onto the catwalk").

## C. Reach

- **Weapons and roll terms:**
  - Blades reach only engaged.
  - Pistols: −2 at medium, none at long. Rifles: −2 at long. A shooter in blade reach: −2.
  - The roll names the term: "medium range −2", "firing in melee −2".
- **Who the exchange is with:**
  - The target when either side reaches the other.
  - Otherwise the nearest foe who can fight.
  - Nobody in reach: a closing exchange with no rolls; the track holds.
  - A blade that cannot reach presses forward, but the track stops at the strike until it reaches.
- **The Force:**
  - Push, Pull, grip and Force throw: full to short, −2 at medium, not at long.
  - Choke, lightning and mind tricks: close and short only.
  - Saber throw: −2 at medium.
  - Out of reach, the step is dropped with its reason, with no roll and no load.
- **Area shapes:**
  - Cone (Wave, Shockwave, Blast, Wind, Bellow, Scream): engaged and close, in front. A flanker is missed.
  - All round (Repulse, Burst).
  - Destruction: to short.
  - Chain Lightning: jumps to foes within a band of one already struck.
- **The volley** counts every shooter who can fire, at any band.
- **Shields:** a raised or readied barrier faces one way, so a flanker's attack passes it; a bubble does not.
- **Redirect** aims at the nearest shooter who can fire.

## D. Area applications knock a group down

- **Knock-down:** each foe a wave beats is knocked down. It loses its next attack (no strike, no numbers, no bolts, no move), and that is the opponents' exchange during the wave. When the target itself held, the fallen give the Push's opening once (my reading of "give an opening").
- **Severity:** 2 from strength 50, 3 from 80.
- **Cost per extra foe:** 0.15 (was 0.3).

Wave rows against plain Push (Force Wave or a Push every other turn, flat floor, the same seeds; win / wounded %):

| Knight 50 | wavePush before | wavePush after | wave before | wave after |
|---|---|---|---|---|
| 10 B1 | 100 / 0.0 | 100 / 0.0 | 100 / 0.7 | 100 / 0.3 |
| 10 militia | 100 / 0.0 | 100 / 0.0 | 100 / 0.0 | 100 / 0.7 |
| 6 troopers | 100 / 2.3 | 100 / 2.0 | 100 / 1.7 | 100 / 1.7 |
| 6 elites | 98.3 / 14.0 | 100 / 3.7 | 99.0 / 7.7 | 100 / 3.0 |
| 4 Mandalorians | 94.0 / 11.7 | 94.3 / 6.0 | 92.0 / 8.3 | 98.3 / 3.7 |
| 6 B2 | 100 / 1.0 | 100 / 0.3 | 100 / 1.0 | 100 / 1.7 |
| 4 droidekas | 100 / 0.3 | 100 / 0.3 | 100 / 2.3 | 100 / 2.0 |

| Consular 50 | wavePush before | wavePush after | wave before | wave after |
|---|---|---|---|---|
| 10 B1 | 100 / 0.7 | 100 / 0.3 | 97.3 / 2.3 | 100 / 1.0 |
| 10 militia | 100 / 1.0 | 100 / 0.3 | 98.3 / 1.7 | 100 / 1.3 |
| 6 troopers | 97.3 / 17.0 | 100 / 7.7 | 96.0 / 11.3 | 99.0 / 3.0 |
| 6 elites | 88.7 / 39.0 | 96.0 / 19.7 | 79.7 / 35.7 | 98.3 / 15.7 |
| 4 Mandalorians | 83.3 / 35.7 | 92.7 / 17.7 | 82.7 / 31.3 | 94.7 / 12.3 |
| 6 B2 | 99.7 / 5.3 | 99.3 / 5.3 | 99.3 / 8.7 | 99.7 / 4.7 |
| 4 droidekas | 99.0 / 7.0 | 99.0 / 3.7 | 98.7 / 7.0 | 99.3 / 5.7 |

| Consular 30 (no Force Wave open: refused turns) | wavePush before | wavePush after | wave before | wave after |
|---|---|---|---|---|
| 6 elites | 86.7 / 36.0 | 96.7 / 20.0 | 72.7 / 70.0 | 94.0 / 40.3 |
| 4 Mandalorians | 81.0 / 35.3 | 89.7 / 21.3 | 77.3 / 59.3 | 94.7 / 38.7 |

What the rows show:
- **The Consular's −9 is gone.** Force Wave now beats a plain Push for the Consular at 50: elites 98.3 v 96.0, Mandalorians 94.7 v 92.7, with fewer wounds in every row but B1s.
- **For the Knight** it is a small gain: Mandalorians 98.3 v 94.3.
- **The wavePush rows rose as well.** They share the new squad picture (closing from short, the engaged shooter at −2). Part of each row's rise is the bands, not the wave.
- **Wave turns are sometimes wasted.** The cone reaches engaged and close only, so while the squad is still at short the wave step is dropped ("out of reach"): fights are shorter with the wave, longer with the push (exchanges 40.8 v 53.0 against elites).

## E. Terrain in bands

- **Placement.** Tags are placed from the narrator's `ranges` words, else by default: crates close, cover close and at short, machinery close and short, furniture engaged to short, heights at medium, floating platforms short and medium, the rest across every band.
- **Cover belongs to the shooter who starts behind it** (the player's: cover at hand, engaged or close), not to a band in the player's moving frame. My first build placed it by band, and cover appeared and vanished as the player advanced. It gives +2 against ranged fire and blocks lightning and throws until:
  - the shooter is engaged,
  - the shooter moves or is thrown,
  - or the cover is smashed, by a throw it stops or a Push landing on the foe behind it.
- **Positions:**
  - A shooter that starts on a height holds its position.
  - The take-position maneuver finds one only within close when the place's positions are farther off. A place with none keeps the old footing advantage.
  - Cover's own position value is not given to foes automatically; cover already has its +2.
- **Force throws** take only objects at close or short.

## F. Display and narration

- **Tactics card:** "Foes: 2 Line troopers at short range, in cover; Darth Vexis at close", the player's cover, and the terrain by band.
- **The narrator's block** gives the distances, the terrain by band and the rule.
- **The movement lines** ("closes to close", "picks a way through the debris", "falls back") are in the exchange notes.
- **The new check `rangeWrong`** flags:
  - melee contact told with a foe never engaged in the passage;
  - a shot told from out of reach.
  - It does not fire on closing words or attempts.

## G. Starting bands

- A duel starts at close; a squad at short; an ambush sprung on the player at close.
- The narrator's `ranges` words place foes ("troopers at short in cover; Vexis behind you, close"). "Behind you", "flank" or "rear" marks a flanker.

## H. Standing rulings

- **Created Knights and Masters** bring assumed standing (ranks.config ASSUMED_STANDING: Knight 30, Master 50, every archetype the same until you say otherwise).
  - At creation the gap to the formula is kept as `priorStanding`, so everything earned in play adds to it.
  - Measured: Knight 30 starts at 30.2 (prior 25.1); Knight 50 at 29.8; Master 50 at 50.8; Master 70 at 51.1.
  - The prior is measured against one shared seeded population, cached across campaigns. A campaign's own population costs about 0.34 s to build, and computing it at every Knight's creation made creation ten times slower: three tests timed out. The two populations differ by under 1.1 points of standing.
- **Padawan Consulars and Sentinels** are now measured among their own archetype.
  - Selection rates (the m9-padawan-tune calibration, 60 seeds) are identical, line for line, before and after. Selection happens to Initiates, still measured among Guardians.
  - Only a Padawan's standing (and the record strength that reads it) moves.

## I. Calibration

**Duels:** without heavyForce, every gap is identical to m9-playtest8b. The duel starts at close, a melee foe closes in the same exchange's movement, and no die is drawn on a flat floor. heavyForce moves, because a heavy Push now throws the duelist two bands and the foe needs exchanges to come back. All patterns pooled (win %):

| Row, gap | before | after |
|---|---|---|
| knight30 −10 / 0 / +10 / +30 | 48.3 / 43.3 / 19.2 / 15.0 | 46.7 / 45.6 / 18.3 / 16.7 |
| knight50 −40 / −30 / 0 / +10 | 88.3 / 81.7 / 42.4 / 32.8 | 90.0 / 81.3 / 40.7 / 32.2 |
| master50 −50 / −20 / 0 / +10 / +20 | 95.0 / 72.5 / 47.5 / 28.4 / 9.7 | 96.6 / 75.8 / 44.8 / 28.6 / 9.5 |
| padawan16 −10 / +10 / +20 / +50 | 66.7 / 30.0 / 15.0 / 4.2 | 66.7 / 27.2 / 15.0 / 5.0 |
| padawan16+master −10 / +10 / +50 | 78.3 / 55.0 / 5.0 | 78.3 / 51.7 / 6.7 |

The largest move is master50 at −20, +3.4 (178 fights). The heavyForce rows alone (12 to 36 fights a gap) move up to 17 points, e.g. padawan16 +10: 27.8 to 13.9.

**Minion rows**, Knight at 50, flat floor (win / wounded %, before → after):

| Group | balanced | mixed | heavyForce |
|---|---|---|---|
| 10 B1 | 100/0.7 → 100/0.0 | 100/0.7 → 100/0.7 | 66.3/13.7 → 62.3/19.7 |
| 10 militia | 100/0.0 → 100/0.0 | 100/0.3 → 100/0.0 | 51.7/15.0 → 40.3/16.3 |
| 6 troopers | 100/3.0 → 100/3.0 | 99.3/4.0 → 100/2.7 | 68.0/15.7 → 58.0/36.3 |
| 6 elites | 99.3/10.3 → 100/3.0 | 99.3/11.3 → 99.7/5.0 | 72.7/20.7 → 45.3/51.7 |
| 4 Mandalorians | 98.0/14.7 → 100/5.0 | 100/5.7 → 100/5.0 | 79.7/9.7 → 75.7/15.3 |
| 6 B2 | 100/0.7 → 100/0.0 | 99.7/1.3 → 99.7/0.7 | 84.7/8.0 → 75.7/20.0 |
| 4 droidekas | 99.3/1.7 → 100/1.0 | 100/2.0 → 100/1.0 | 92.3/5.3 → 85.3/15.3 |

- **Balanced and mixed: fewer wounds.** The shooter in blade reach fires at −2, and the rest of a squad stands a few steps off rather than all engaged: elites 10.3 to 3.0 wounded, Mandalorians 14.7 to 5.0.
- **heavyForce: worse.** A heavy Push throws a shooter two bands to medium, where rifles fire freely, and the Knight must walk back to it: elites 72.7 to 45.3 won, 51.7% wounded.

**Consulars, balanced (win / wounded):**

| | Consular 30 before | Consular 30 after | Consular 50 before | Consular 50 after |
|---|---|---|---|---|
| 6 elites | 94.7 / 33.3 | 99.0 / 15.0 | 97.7 / 29.3 | 99.0 / 15.7 |
| 4 Mandalorians | 92.3 / 35.7 | 98.3 / 16.7 | 93.0 / 30.3 | 98.3 / 13.3 |

**Cover and smuggler rows:**
- Knight 50 against 6 troopers in cover with debris: balanced 99.7/2.0 → 99.7/1.7 with 15.4 → 20.6 exchanges (debris halves the walk); mixed 100/2.3 → 100/5.3.
- Smuggler rows (a pistol at short against troopers at short, both in cover in the ruins): unchanged to the decimal; nobody moves and no die is added.

Shield mattered in 23.7% of duels and 13.6% of squad fights.

Nothing tuned.

## For you

- **Publish:** the duel rows are within 3.4 of m9-playtest8b pooled, identical without heavyForce. I read 3.4 as "about 3" and published.
- **The heavy Push against shooters** is now a poor choice (the Knight's heavyForce rows fall 4 to 27 points). Keep the strong Push at two bands, make it one, or let melee pushes only throw?
- **Difficult ground** takes two exchanges a band everywhere, including the few steps from close to blade reach. Exempt that last step?
- **My readings to confirm:**
  - Pull gives the Push's opening.
  - Knocked-down foes give one opening when the target held.
  - Assumed standing is the same for every archetype.
  - A place with no positions keeps the old take-position bonus.
