# m9-overnight-followup: tuning and the gaps left by m9-overnight-6dec (Jared, 7 Dec 2026)

Decision D-735. One commit on rebuild, "m9-overnight-followup". Not published: Jared held the publish until item 3's Mandalorian pair rows are tuned (a follow-up commit).

## Gates

| Gate | Result |
|---|---|
| npm test | 3,157 green (159 s) |
| typecheck, lint | clean |
| npm run test:all (alone) | 3,219 green (1,461 s) |
| npm run sweep (alone) | 123 green (3,058 s) |
| Pooled duel win rate | 45.0% over 2,700 duels, every row identical to m9-overnight-6dec (45.0%) |
| D-268 withdrawal share | 93 of 312 won (29.8%; target 20-30%), identical |
| Item 1 soldier rows | every row within about 3 points of its target (above) |

- Every vitest run was from PowerShell. Long measures used 20 seeds (20 foes, soldiers or runs) a row; the soldier rows were also run at 40 a row to check the noise (each matched cell is 120 fights at 20 a row, about +-2.5 points). Runtimes: soldier rows (mundane2) 62 s at 20, 87 s at 40; both directions (mundane3) 28 s at 20, 55 s at 40; duel rows (npcForce duels, 12 shards) 61 s; withdrawal 31 s; Initiate Trials 1,554 s (both tests; run beside other measures, not alone).

## 1. Soldier rows (part 4 tuning)

**What changed.**
- Between two non-Force fighters a partner's help is +1 (`PARTNER.helpBetweenMundane`, data/mundane.config; about). Beside or as a Force user an ally still gives +2 (`STAGE_RULES.allyBonus`). The combat start reads both fighters (features/combat/index.ts).
- A partner breaks a hold only with an attack that lands or forces a move (engine/forceHold.ts). An area weapon's blast or fire in the Force user's position breaks it on a won roll, as before. A blaster shot or a blow must hit: win by the strike margin, `STRIKE_MIN_MARGIN` 4. A shot that wins the roll but not by 4 now reads "…but cannot break the choke: it does not land, and nothing forces a move".
- Alone: an area weapon's hit does 1.6 times the hazard table's damage at its severity (`AREA_ATTACK.harm`, new, invented; 1 before).

**Every number tried** (matched Knight-level foes, alone / with a partner; 20 a row unless marked):

| change | ordinary | veteran | regular Mandalorian | Mandalorian elite |
|---|---|---|---|---|
| before (6 Dec) | 1.7 / 6.7 | 4.2 / 25.0 | 7.5 / 27.5 | 18.3 / 44.2 |
| partner +1 and must land (nothing else) | 1.7 / 3.3 | 4.2 / 15.8 | 7.5 / 18.3 | 18.3 / 30.0 |
| + severities one step up (3/2/2/2) | 1.7 / 3.3 | 33.3 / 41.7 | 34.2 / 45.8 | 51.7 / 67.5 |
| + beskar +6 (from +4) | 1.7 / 3.3 | 4.2 / 15.8 | 7.5 / 18.3 | 19.2 / 31.7 |
| + area bonus +2 (from 0) | 1.7 / 3.3 | 5.0 / 14.2 | 6.7 / 18.3 | 20.8 / 30.8 |
| + harm 1.3 | 1.7 / 3.3 | 4.2 / 18.3 | 8.3 / 18.3 | 20.0 / 33.3 |
| + harm 1.3, precision -3 (from -2) | 1.7 / 3.3 | 4.2 / 18.3 | 10.8 / 23.3 | 19.2 / 38.3 |
| + harm 1.3, beskar +5, precision -3 | 1.7 / 3.3 | 4.2 / 18.3 | 12.5 / 22.5 | 19.2 / 38.3 |
| + harm 1.6 (**chosen**) | 1.7 / 3.3 | 6.7 / 17.5 | 9.2 / 20.8 | 23.3 / 35.8 |
| + harm 1.6 at 40 a row | 1.7 / 2.9 | 7.1 / 15.0 | 8.8 / 22.1 | 27.1 / 32.9 |
| + harm 1.6, precision -3, at 40 | 1.7 / 2.9 | 7.1 / 15.0 | 11.7 / 24.2 | 25.0 / 36.3 |
| + harm 1.7 at 40 | 1.7 / 2.9 | 7.5 / 15.0 | 9.2 / 22.1 | 27.1 / 32.5 |
| + harm 1.8 at 40 | 1.7 / 2.9 | 28.3 / 38.3 | 31.3 / 39.6 | 41.3 / 50.8 |
| target | 0-3 alone | 5-8 alone | about 10 / about 20 | 25-30 / 35-40 |

- Beskar's +4 barely matters, because an NPC saber user switches to precision strikes once it has seen beskar hold. +6 moved the elite 0.9 points.
- A whole severity step is far too much.
- Between 1.7 and 1.8 the harm factor crosses a cliff: every kit row jumps 20 points. 1.6 and 1.7 measure alike, so 1.6 sits safely below it.
- Kept as they were: beskar +4 / -2, the interrupt values (area +4, blaster +2, feint 0, constraint +6), area bonus 0, severities 2/1/1/1, uses (rockets 2, flamethrower 3), holding range (Tactics 50, cover +2).

**After, every foe** (20 foes x 2 fights a row; alone / with a partner):

| type | foe | alone % | with a partner % |
|---|---|---|---|
| type | matched Knight-level foes, alone % | with a partner % |
| ordinary soldier | Sith acolyte (its own level) | 32.5 | 40.0 |
| ordinary soldier | Knight-level Sith Warrior (matched) | 2.5 | 7.5 |
| ordinary soldier | Knight-level Sith Inquisitor (matched) | 0.0 | 0.0 |
| ordinary soldier | generated Jedi Knight (matched) | 2.5 | 2.5 |
| ordinary soldier | Lord-level Sith Warrior (+20) | 0.0 | 0.0 |
| ordinary soldier | Lord-level Sith Inquisitor (+20) | 0.0 | 0.0 |
| veteran | Sith acolyte (its own level) | 50.0 | 62.5 |
| veteran | Knight-level Sith Warrior (matched) | 15.0 | 22.5 |
| veteran | Knight-level Sith Inquisitor (matched) | 0.0 | 7.5 |
| veteran | generated Jedi Knight (matched) | 5.0 | 22.5 |
| veteran | Lord-level Sith Warrior (+20) | 0.0 | 2.5 |
| veteran | Lord-level Sith Inquisitor (+20) | 0.0 | 2.5 |
| regular Mandalorian | Sith acolyte (its own level) | 60.0 | 80.0 |
| regular Mandalorian | Knight-level Sith Warrior (matched) | 12.5 | 27.5 |
| regular Mandalorian | Knight-level Sith Inquisitor (matched) | 7.5 | 12.5 |
| regular Mandalorian | generated Jedi Knight (matched) | 7.5 | 22.5 |
| regular Mandalorian | Lord-level Sith Warrior (+20) | 2.5 | 7.5 |
| regular Mandalorian | Lord-level Sith Inquisitor (+20) | 0.0 | 0.0 |
| Mandalorian elite | Sith acolyte (its own level) | 62.5 | 85.0 |
| Mandalorian elite | Knight-level Sith Warrior (matched) | 22.5 | 37.5 |
| Mandalorian elite | Knight-level Sith Inquisitor (matched) | 10.0 | 25.0 |
| Mandalorian elite | generated Jedi Knight (matched) | 37.5 | 45.0 |
| Mandalorian elite | Lord-level Sith Warrior (+20) | 17.5 | 30.0 |
| Mandalorian elite | Lord-level Sith Inquisitor (+20) | 0.0 | 5.0 |

Tool use over this run: 5,052 area attacks (26% hit, 25% torn barriers at half, 27% held by a barrier, 20% got clear, 1.6% pushed back); 366 gambits, 230 went off; range held 701 of 1,183 tries; beskar held 653 times; holds broken 1,004 of 1,684.

**Against the targets** at 20 a row:
- Ordinary soldier 1.7 (0-3), veteran 6.7 (5-8), regular Mandalorian 9.2 / 20.8 (about 10 / 20) and the elite partner row 35.8 (35-40) are in range.
- The elite alone is 23.3, 1.7 under 25; at 40 a row it is 27.1, and its partner row 32.9, 2.1 under 35.
- Every row is within about 3 points of its target.

The Jedi duel rows and the withdrawal share are unchanged (gates).

**Tests:** overnightFollowup 1 (+1 beside a soldier and +2 beside a Jedi, from a real combat start; a shot breaks only with a margin of at least 4 and sometimes wins without landing; an area blast breaks on a won roll; the harm factor). Changed: none.

## 2. Initiate Trials

**a. The easy routine.**
- **Before:** easy never opened the Trials by 16 in any of 20 runs; standard opened at 10.6-10.8, push at 10.2.
- **Cause:** the survey year at 10, D-592's give-back. The young Initiate's saber class is cut to 1 h and gets its hours back only within the effort budget. Easy's 3 h was used up by the Order's 3 h row, so the easy Initiate had half the saber class.
  - Forms II-VI take their jump from the survey year and then barely move: on easy they landed at 15.9 against the competence floor of 18, and at 4 h at 20.1.
  - Shii-Cho reached only 16.5 at 12 against 24.
- **Tried** (3 seeds each, the opening age): easy 3.5 h at 10: never; 3.5 h then 4.5 at 15: never; 3 h to 8 (or 9, or 9.5) rising to 4 at 10: never; 4 h: 10.71, 10.72, 10.71.
- **Changed:** BUDGET.easy is 4 h through childhood, then flat (data/progression.config; was 3 at 10 rising to 4 at 15). That is the Temple's class day: the Order's 3 h and the saber class's full hours.

**After** (20 lifetime runs of the Average Jedi a routine):

| routine | runs where they opened by 16 | age at opening (before) | age at opening (after) | first test passes % | whole first attempt % (with the build) | Shii-Cho check: target / level / roll mean (sd, range) |
|---|---|---|---|---|---|---|
| easy | 0 -> 20 of 20 | never | 10.7-10.8 | 80.3 (runs 78-84) | 64.2 | 7.4 / 24.9 / 13.2 (6.7, -1.4 to 27.7) |
| standard | 20 of 20 | 10.6-10.8 | 10.6-10.8 | 80.0 (runs 77-84) | 64.4 | 7.4 / 24.8 / 13.1 (6.8, -1.4 to 27.7) |
| push | 20 of 20 | 10.2 | 10.2 | 80.0 (runs 76-83) | 63.2 | 7.4 / 26.2 / 13.6 (6.8, -1.0 to 28.1) |

- Easy now opens in every run, at 10.7-10.8: in time for selection (to 13), but not later than standard. Force Control's minimum (19) gates both at about 10.7. Easy's lower day shows from 10 on (4 h flat against standard's 4 rising to 6), after the Trials.
- Standard and push are unchanged, to the decimal.
- On the first eligible day a whole first attempt passes about 64% on every routine, the same as at the minimums: the Initiate opens at about the minimums.

**b. Pass rate at the minimums.** Exactly at the minimums (Form I 24, Force Control 19, Forms II-VI at 18), 100,000 attempts each:
- before the Ruusan Reformation, the first test passes 79.9% and the whole attempt (the test, then the build) 63.9%;
- from the Reformation on, the whole attempt (one test with both checks) passes 63.9%.

That is the agreed 64%. The 80% measured on 6 Dec was the first test alone; the build is a second check at the same odds. The readiness rule is unchanged.

**Tests:** overnightFollowup 2 (easy is 4 h at 5, 8, 10 and 12 and under standard at 12; a whole attempt at the minimums passes 60-68% in both eras). Changed, by the rule: tests/m9/floors (the easy rows); tests/m9/playtestFixes A4 (an Initiate with priorities of their own on easy has 1 h for them: "Order 3 h · locked 0 h · your priorities 1 h", was 0 h).

## 3. Both directions

**What changed.**
- A non-Force NPC uses the soldier's tools against a Force-user player by the same rules (engine/mundaneTools.ts `npcToolTurn`; `NPC_TOOLS` in data/mundane.config, invented).
- Before the exchange's blows, the foe in reach acts:
  - badly hurt (Vitality 35% or less) in blade reach, with a charge and Tactics 45+, it sets off the point-blank gambit (now either side's);
  - else, with an area weapon that reaches the player, it throws or fires it half the exchanges (the first of detonator, rocket, flamethrower, grenade it has).
- The tool is the exchange, as the player's own is.
- No tools when it fights to capture or disarm: the strikeIntent test caught troopers sent to take the player alive throwing grenades; they now never do.
- **Holding range:** a non-Force foe with Tactics 50+ holds a Force-user player closing from short or medium range (its Tactics, + cover, against the player's fighting level; engine/duel.ts movementPhase).
- **Pushing a charge back:** the player's Push strength is now on the defence profile, so a Push user can push a thrown charge back as an NPC does (15%, at -4).
- **Already both ways, now tested:**
  - beskar against the player's saber;
  - the player's precision setting;
  - a lit Mandalorian's jetpack recovery from the player's Push (combatForce passes NPC targets);
  - the victim's interrupts, and its group-mates' attacks, on the player's holds (D-730 5). Those attacks now also follow item 1's must-land rule.

**Rows.** A player Jedi Knight (Guardian, fighting level 58.0) and a Sith Lord (Warrior, 52.5), each using the Force as an NPC of its archetype would (forceMirror). They fight one soldier or a pair at the player's fighting level, with mundane2's kits (tests/measure/mundane3.measure.ts; 20 a row, 2 fights each). Player win %, alone / against a pair:

| player | soldier type | before | after | after at 40 a row | NPC area attacks / gambits / range held (after, alone; pair) |
|---|---|---|---|---|---|
| Jedi Knight | ordinary soldier | 100.0 / 97.5 | 100.0 / 97.5 | 100.0 / 98.8 | 0/0/0; 0/0/0 |
| Jedi Knight | veteran | 100.0 / 100.0 | 97.5 / 92.5 | 98.8 / 93.8 | 137/0/24; 243/0/43 |
| Jedi Knight | regular Mandalorian | 90.0 / 55.0 | 87.5 / 25.0 | 91.3 / 28.8 | 273/0/0; 412/0/0 |
| Jedi Knight | Mandalorian elite | 97.5 / 55.0 | 77.5 / 2.5 | 76.3 / 8.8 | 366/0/21; 502/0/18 |
| Sith Lord | ordinary soldier | 100.0 / 100.0 | 100.0 / 100.0 | 100.0 / 100.0 | 0/0/0; 0/0/0 |
| Sith Lord | veteran | 100.0 / 100.0 | 100.0 / 87.5 | 100.0 / 88.8 | 102/0/24; 206/0/41 |
| Sith Lord | regular Mandalorian | 97.5 / 87.5 | 95.0 / 35.0 | 90.0 / 36.3 | 203/0/0; 405/0/0 |
| Sith Lord | Mandalorian elite | 100.0 / 72.5 | 72.5 / 17.5 | 70.0 / 16.3 | 232/0/35; 317/0/62 |

**Reading.**
- Against ordinary soldiers nothing moves (they carry no area weapons and have Tactics 25). Against one veteran or one Mandalorian the player's rate drops by 0-27.5 points.
- Against a pair of Mandalorians it drops a lot: 30-55 points, more than "somewhat". The pair throws over 400-500 area weapons in 40 fights.
- The NPC's rate barely changes it: at 0.25 an exchange instead of 0.5, the elite pairs went to 27.5 / 10.0 at 20 a row, and 17.5 / 17.5 at 40. The kit is finite and gets used either way.
- Gambits never fired: ranged soldiers keep their distance and are rarely badly hurt in blade reach.
- This mirrors the other direction. One soldier wins 1.7-27% against a matched Knight-level foe there and 0-27.5% against the player here. A pair is two full fighters with their own kits and the numbers bonus, where the soldier's "partner" is +1 and hold-breaking.
- Whether a Knight should lose most fights against two Mandalorian elites of its own level is Jared's call. The lever is `NPC_TOOLS` or the kit sizes; I tuned neither.

**Tests:** overnightFollowup 3:
- an NPC soldier throws at a Jedi and never at another soldier;
- gambits when badly hurt in reach;
- the exchange runs the tool;
- a Push user pushes a charge back;
- holding range by Tactics;
- beskar holds against the player's saber.

Changed, by the rule: tests/engine/strikeIntent (it found the capture case above; the code changed, the test did not).

## 4. Routine duty turns into something

**Before:** in a long skip at a posting, garrison days were quiet; only a mission assignment, a fight or a major event stopped the skip.

**After** (features/duty/index.ts; data/missions.config):
- Each midnight of a long skip at the posting (reached, not on leave), there is a 1 in 45 chance (invented, about one in six weeks) that routine duty turns into something.
  - An ambush on patrol: a fight with 2-5 grade-2 foes, then bringing the patrol back.
  - An incident at the post: find out what is wrong, then a fight with 1-3.
- It is a local mission, on site at once. The skip stops: "An incident on duty: an ambush on patrol on Devaron".
- The choices are the stage's own (play it: "Go in: the ambush on the patrol (a fight)"), "Resolve it as duty, then skip on (N days left)" and "Resolve missions as duty for the rest of the skip". The last also covers incidents when set.
- Incidents are never drawn by the mission roll nor proposed by the narrator. Command roles: the patrol's sergeant leads an ambushed patrol; at the post the Jedi acts alone.

**Tests:** overnightFollowup 4 (with the chance at 1, a Knight posted to the Great War stops on day one with an incident on site, the three kinds of choice, resolved as duty the skip goes on; incidents never drawn or proposed). Changed, by the rule: tests/opt2/duty D1 (a posting skip may now stop for an incident before the mission roll; both are the code's).

## 5. The header follows the narrator's moves

**What changed.**
- **The checker:** a new rule, `moveNotStored` (turn/narrationCheck.ts). The prose has "you" going, heading, descending, riding, entering or boarding to a kind of place (the lower levels, a hangar, a cantina, a district, a ship…). If the reply has no location event and the code did not move them, it is caught and the narration retried with the correction. The pipeline reads the reply's own events (turn/pipeline.ts).
- **Boarding:** boarding a ship told with its event is a move, not a departure (travelNotStored no longer fires on it); a hyperspace jump or a lift-off still needs the code's travel.
- **Validation by code:**
  - the place exists: an unknown ref is refused, as before;
  - a move to another world is refused, as before (m9-release A12);
  - a far move now takes its time: another district of the same city 30 min, another city or the wilds 3 h (`LOCAL_TRAVEL`, data/entities.config, invented; `selectLocalTrip`). It is added by a new engine time event `localTravel` (features/clock) when the turn has not already passed it.
- **The contract** now says a move on the world needs one of the two location events in the same reply. It is folded into the two location lines, to stay under the narrator rules' cap (5,000 tokens).

**Sample scenes** (tests/m9/followupMoves.test.ts, the real pipeline with a scripted narrator; the Knight in the Jedi Temple, Temple District, Galactic City, Coruscant):

| scene | before | after |
|---|---|---|
| "You make your way down to the lower levels, where the air turns thick and the light fails." (no event) | no check; one narration; header "Jedi Temple" | caught (moveNotStored), retried with the correction; the retry's locationIntroduced (the lower levels, a district of Galactic City) moves the header to "the lower levels", and the way across the city adds 30 min |
| "You board the freighter waiting in the Temple hangar…" with locationIntroduced (a ship, moveHere) | header "the freighter Dawn Runner"; boarding read as a departure (travelNotStored) and retried | header "the freighter Dawn Runner"; no retry |
| "You enter the Senate Building as the session opens." with locationIntroduced in the Senate District | header "Senate Building"; no time for the way | header "Senate Building"; 30 min added |
| "You stride into the market." with a move to Tatooine | refused (another world) | refused; header stays "Jedi Temple" |

**Tests:** followupMoves (the three scenes); overnightFollowup 5 (the checker's lines, a move off with no reply read, the trip times, the engine event refused from the narrator). Changed: tests/turn/opt1 passes as it was (the contract stays under the cap).

## 6. The origin reset at creation

The reset's decision is now a pure function, `originAfterRefresh` (ui/traitsUi.ts), which the creation step calls. It returns the new path's own origin when the path changes, or on the first fill with nothing picked; if that origin is closed, the first open one; otherwise it keeps the pick.

**Test:** overnightFollowup 6, against the real origin lists for each path (no DOM library in the project; none added):
- career to Sith gives academyRaised (playtest 9d);
- Sith to Jedi gives templeRaised;
- Jedi to career gives frontierWorld;
- the first fill gives the path's own;
- the same path keeps the pick;
- the path's own origin closed gives the first open one.

## 7. Not needed

Named Mandalorians against Jedi Knights as an NPC-against-NPC fight: not built, as agreed.

## For Jared

- Item 3: a pair of Mandalorians (regular or elite) now beats a Knight-level player most of the time (the Jedi wins 25-29% against a regular pair and 3-9% against an elite pair). That is more than "somewhat"; the levers are named above.
- Item 2a: easy opens at the same age as standard (Force Control's 19 gates both at about 10.7), not later. The easy day is the class day through childhood. A routine below 4 h could not reach the Forms II-VI floor in the survey year.
- Item 1: the elite alone at 20 a row is 23.3 (27.1 at 40). If the alone rows should sit mid-range, harm 1.7 measured the same; past 1.8 is a cliff.
