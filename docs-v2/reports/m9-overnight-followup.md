# m9-overnight-followup: tuning and the gaps left by m9-overnight-6dec (Jared, 7 Dec 2026)

Decisions D-735, D-736 (item 3 tuned, section 3b) and D-737 (cover against a Push, tried and reverted, section 3c). Commits on rebuild: 8a07ac8 "m9-overnight-followup", then "m9-overnight-followup item 3 tuning". Published at c67e2eb's rows by Jared's ruling (section 3c), after the cover lever could not bring one regular to 88-92.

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

## 3b. Item 3 tuned: the Mandalorian pair rows (Jared, 7 Dec 2026; D-736)

Jared held the publish: with item 3 as first built (commit 8a07ac8) a player Knight won 25% against two regular Mandalorians and 2.5% against two elites. Targets for a player Knight against matched NPCs: one regular about 90%, one elite 70-75%, two regulars 65-70%, two elites 35-45%. Item 1's rows are to stay within about 3 points of their targets, item 3's within about 5.

**What caused the drop** (tests/measure/mundane3.measure.ts at 20 a row; it now breaks down every NPC area attack, the player's deliberate barriers and where the harm comes from):
- **Area weapons did most of the harm.** Against veterans and Mandalorians they caused 60-85% of the harm to the player.
- **Too much kit.** A regular carried 7 uses (2 detonators, 2 rockets, 3 flame bursts) and an elite 10. A pair threw 400-500 in 40 fights, 10-12 a fight, and in a pair the longer fight emptied both kits.
- **A bug from 6 Dec: the blast's power was the thrower's skill.** A blast met a barrier with the thrower's fighting level (58), not its own size as a hazard does. About a third of the barriers raised were torn through.
- **No deliberate barrier against grenades.** The NPC policy, which the scripted player shares, raised one only against Force powers and, at half weight, against shooting. The scripted Jedi raised 0-4 in 40 fights.
- **The scripted player never struck at the gaps.** NPC saber users switch to precision strikes once they have seen beskar hold; the scripted player kept losing +4 to beskar. That is a measure gap, not a game rule.

**What changed** (data/mundane.config; engine/mundaneTools.ts, npcForce.ts, duel.ts; features/combat/mundane.ts):

| number or rule | before | after |
|---|---|---|
| blast against a barrier | the thrower's fighting level | the blast's own size (hazardPower x the area harm): a detonator 80, a rocket or grenade 40, a flame burst 19.2 |
| deliberate barrier against area weapons (`NPC_TOOLS.barrierWeight`, policy and scripted player alike) | none | weight 2 (x the barrier's usual weight; the held shield's usual load, wear and collapse) |
| a Mandalorian's kit (`MANDALORIAN_KIT`, `KIT_COUNTS`; the game's Mandalorians, named and minions) | 2 detonators, 2 rockets, 3 flame bursts | regular: 1 detonator, 1 rocket, one tank; elite (measured type): 2, 2, one tank; no grenades |
| a flamethrower tank (`AREA_ATTACK.uses.flamethrower`) | 3 bursts | 2 bursts |
| NPC area-weapon chance an exchange, alone (`NPC_TOOLS.areaChance`) | 0.5 | 0.2 |
| ... with an ally still standing (`NPC_TOOLS.groupAreaChance`, new) | 0.5 | 0 |
| no blast into a barrier the player holds up (`NPC_TOOLS.holdForShield`, new) | thrown | kept for when it is down |
| elite level step (`ELITE.step`, Jared: both directions) | 0 | +8 fighting level above matched, for the elite type alone (the NPC elite in item 3, the player's elite soldier in item 1) |
| fighting airborne (`AIRBORNE`, Jared: within the jetpack limits) | none | a non-Force fighter on a lit jetpack boosts back out of blade reach when a Force user closes into it. The roll is flying (mean of Agility and Tactics) / 10 + thrust against the Force user's fighting level. A skilled flyer (60+) always tries, others half the time. Out of reach it is airborne, so a Push only softens, as the recovery rules say. Both directions |
| scripted player (measure only) | never precision | strikes at the gaps once beskar has held, as NPCs do |

Area harm x1.6 and the +1 partner help are unchanged.

**Tried and not kept** (Knight rows: one regular / two regulars / one elite / two elites; 40 a row unless marked):

| setting | Knight rows | why not |
|---|---|---|
| barrier weight 2 or 3, area chance 0.3 (before the precision switch) | 96 / 45-51 / 90-94 / 27-34 | pairs still far |
| precision switch, barrier weight 2 | 98.8 / 66.3 / 95.0 / 41.3 | singles too easy |
| + no blast into a raised barrier | 95.0 / 58.8 / 88.8 / 41.3 | elite alone too easy |
| holding-range bonus +3, +6, +10 (a lever added and removed) | elite alone 88.8-91.3 | no effect |
| harm 1.8 / 2.0 / 2.2 | 85 / 46.3 / 72.5 / 22.5 (1.8) | pairs far too hard; item 1 veteran 30% (the cliff) |
| explosives barred from blade reach | 93.8 / 73.8 / 96.3 / 62.5 | elite too easy both ways; item 1 elite 6% |
| group throw gap 4 or 8 exchanges (added and removed) | within 2 points of none | no effect |
| elite step 5 / 8 / 12 (100 a row, no area with an ally) | elite alone 86.0 / 84.0 / 80.5; elite pair 42.5 / 30.5 / ~35 | the elite alone barely moves |
| solo area chance 0.8 or 1.0 (100 a row) | elite alone 89.5-92.5 | each throw replaces a blaster shot: easier |
| regular kit 2 detonators (100 a row) | 95.0 / 58.5 / 84.5 / 32.5; item 1 regular partner 26.7 | pairs too hard, item 1 over |

**Rows, player win % against matched NPCs, alone / a pair**:

| player | soldier type | 8a07ac8, 20 a row | 8a07ac8, 40 a row | after, 20 a row | after, 100 a row | target (Knight) |
|---|---|---|---|---|---|---|
| Jedi Knight | ordinary soldier | 100.0 / 97.5 | 100.0 / 98.8 | 100.0 / 97.5 | 100.0 / 99.0 | |
| Jedi Knight | veteran | 97.5 / 92.5 | 98.8 / 93.8 | 92.5 / 80.0 | 95.0 / 80.0 | |
| Jedi Knight | regular Mandalorian | 87.5 / 25.0 | 91.3 / 28.8 | 95.0 / 67.5 | 97.5 / 68.0 | about 90 / 65-70 |
| Jedi Knight | Mandalorian elite | 77.5 / 2.5 | 76.3 / 8.8 | 75.0 / 35.0 | 84.5 / 32.5 | 70-75 / 35-45 |
| Sith Lord | ordinary soldier | 100.0 / 100.0 | 100.0 / 100.0 | 100.0 / 100.0 | 99.5 / 99.5 | |
| Sith Lord | veteran | 100.0 / 87.5 | 100.0 / 88.8 | 97.5 / 70.0 | 94.5 / 62.5 | |
| Sith Lord | regular Mandalorian | 95.0 / 35.0 | 90.0 / 36.3 | 95.0 / 47.5 | 92.0 / 44.0 | |
| Sith Lord | Mandalorian elite | 72.5 / 17.5 | 70.0 / 16.3 | 80.0 / 37.5 | 78.5 / 27.0 | |

At the standard 20 a row every Knight row is within 5 points of its target. At 100 a row (each cell 200 fights, about +-3) two singles miss: one regular 97.5 (7.5 over) and one elite 84.5 (9.5 over). Both pair rows land at either sample. At 100 a row the Knight's deliberate barriers went up 167-291 times per 200 fights against Mandalorians, and the elites boosted out of blade reach about six times a fight.

**Why the singles miss.** One on one the Knight wins mostly with Pushes a non-Force fighter cannot resist, so the Mandalorian's level and kit barely move it: steps 5, 8 and 12 give the elite alone 86, 84 and 80.5. More area weapons make it easier, because each throw replaces a blaster shot that a barrier or Agility answers. Fighting airborne made the elites boost often but moved the elite alone only from 84 to 84.5. With the step shared between both items, a step large enough for the elite alone breaks item 1's elite rows (step 12: 27.1 / 45.8) and the elite pair.

**Item 1 re-checked** (the player soldier against matched Knight-level foes, alone / with a partner):

| soldier | target | 8a07ac8 (20) | after, 20 a row | after, 40 a row |
|---|---|---|---|---|
| ordinary soldier | 0-3 alone | 1.7 / 3.3 | 1.7 / 3.3 | 1.7 / 2.9 |
| veteran | 5-8 alone | 6.7 / 17.5 | 10.0 / 19.2 | 10.4 / 18.3 |
| regular Mandalorian | about 10 / 20 | 9.2 / 20.8 | 10.0 / 13.3 | 7.5 / 17.1 |
| Mandalorian elite | 25-30 / 35-40 | 23.3 / 35.8 | 25.8 / 39.2 | 25.4 / 38.8 |

At 40 a row every row is within about 3 points: the veteran is 2.4 over, the regular 2.5 and 2.9 under. At 20 a row the regular's partner row reads 13.3, the noise of a 120-fight cell; its 40-a-row value is 17.1. Neither the harm nor the help needed changing.

**Gates after the tuning:** npm test 3,162 green (143 s); typecheck and lint clean; test:all 3,224 green (1,474 s, alone); sweep 123 green (3,356 s, alone); pooled duel win rate 45.0% over 2,700 duels, every row identical; D-268 withdrawal 93 of 312 (29.8%).

**Tests:** overnightFollowup "3, tuned":
- a blast meets a barrier with its own size (a flame burst held far more often than a detonator);
- a Force user raises a barrier more often against a foe with area weapons;
- no throw into a raised barrier, none while an ally stands;
- the Mandalorian kit, the tank of 2;
- fighting airborne, both directions, never on an unlit pack.

Changed, by the rule: tests/m9/forceDefense A5, where the reflex-practice fight now searches seeds for a fight with a reflex attempt (the airborne Mandalorians made the "practice" seed's fight one with none).

**Not published:** the elite-alone row on the larger sample does not reach 70-75 (Jared: report the closest result and do not publish).

## 3c. Cover against a Push: tried and reverted (Jared, 7 Dec 2026; D-737)

**Jared's ruling:** a Knight beating one regular Mandalorian 97.5% is too high. Target 90% (88-92 acceptable); one elite toward 70-75. The lever to try was cover, under the existing rules (non-Force fighters avoid Force attacks by line of sight, cover and range): a Push meets the cover before the person behind it.

**Checked first:** a Push did not account for cover. Cover blocked only lightning and thrown objects, and a Push that landed on someone in cover smashed the cover.

**Built for the trial:**
- **Weight classes:** cover got a weight class: crates light, generic cover heavy, rooted available.
- **Push power against the weight:** power was the Push's level x its effort (standard 1, heavy 2, all-out 3.5). Light cover was shoved aside, and from power 60 driven into the person behind for one band less, no knock-down and an impact one severity less. Heavy cover stopped a Push under power 100, rooted under 250.
- **Doctrine:** Mandalorians took the heaviest cover the place had out of blade reach.
- **Both directions:** the same rules applied whichever side pushed.

**Rows, player win %, 100 a row** (one regular / two / one elite / two):

| place | Jedi Knight | Sith Lord |
|---|---|---|
| open ground | 97.5 / 68.0 / 84.5 / 32.5 | 92.0 / 44.0 / 78.5 / 27.0 |
| heavy cover | 97.5 / 67.5 / 84.5 / 33.5 | 94.0 / 43.5 / 68.0 / 21.5 |
| crates (light cover) | 97.0 / 62.0 / 86.5 / 37.5 | 93.5 / 47.0 / 81.5 / 16.0 |

In a place with heavy cover item 1's soldier rows rose far past their targets (40 a row): ordinary 5.4 / 11.7, veteran 15.4 / 29.6, regular 19.2 / 32.9, elite 37.1 / 57.9. The player soldier's cover stopped the NPC Force users' Pushes.

**Why it does not reach the target.**
- The rule worked: in heavy cover it stopped 26-49 of the Sith Lord's Pushes in 40 fights.
- But the Knight Pushes only about 1.3 times a fight, and almost never at a Mandalorian behind cover: 1-6 stopped in 40 fights. Cover is lost in blade reach.
- That corrects section 3b's reading. The Knight does not win one on one mainly with Pushes; it wins at the blade once it closes. A Push rule cannot move that row.

**Result:**
- Cover reverted (Jared: if cover cannot reach 88-92 for the regular without breaking other rows, revert it).
- The rows stand as at c67e2eb (section 3b): Knight 97.5 / 68.0 / 84.5 / 32.5 at 100 a row; item 1 within about 3 points at 40 a row.
- Gates as in section 3b (npm test 3,162; test:all 3,224, 1,474 s; sweep 123, 3,356 s; pooled duel rate 45.0%; withdrawal 29.8%).
- Published at Jared's instruction (accept the c67e2eb rows and publish).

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

- Item 3 (after section 3b): the pairs land (Knight 68.0 / 32.5 at 100 a row); the singles miss on the larger sample (one regular 97.5, one elite 84.5); one on one the Knight wins at the blade (section 3c corrects 3b's Push reading).
- Item 2a: easy opens at the same age as standard (Force Control's 19 gates both at about 10.7), not later. The easy day is the class day through childhood. A routine below 4 h could not reach the Forms II-VI floor in the survey year.
- Item 1: the elite alone at 20 a row is 23.3 (27.1 at 40). If the alone rows should sit mid-range, harm 1.7 measured the same; past 1.8 is a cliff.
