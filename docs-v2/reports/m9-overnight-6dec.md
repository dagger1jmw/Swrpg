# m9-overnight-6dec: fixes and builds from the 6 December playtests (Jared)

Decisions D-731 (part 1), D-732 (part 2), D-733 (part 3), D-734 (part 4). Commits on rebuild: d653a37 part 1, d364dbc part 2, a7cc8a6 part 3, 3a5a900 part 4, each pushed. Not published (m9-sith-vs-mundane is unpublished; Jared reviews the rows first).

## Gates

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean (each part and at the end) |
| npm test | 3,139 green (181 s, part 4) |
| npm run test:all | 3,201 green (1,559 s, run alone after part 4) |
| npm run sweep | 123 green (3,484 s, run alone after test:all) |
| Pooled duel win rate | 45.0% over 2,700 duels (m9-lifespans 45.6%; gate within about 3) |
| D-268 withdrawal share | 93 of 312 won (29.8%; target 20-30%) |
| Published | no |

- Every vitest run was from PowerShell. Each part ran npm test, typecheck and lint before its commit (part 1: 3,116 green, 153 s; part 2: 3,127, 160 s; part 3: 3,131, 178 s; part 4: 3,139, 181 s).
- Long measures used 20 seeds (or 20 foes) a row. Runtimes: barrier report 14 s; soldier rows after 25 s, before 27 s; spar calls, vitality and constraint measures under a minute each.
- The Initiate Trials measure (part 3 item 6) was stopped so test:all could run alone, fixed (its first version never saw the Trials open) and rerun after the sweep: 1,211 s.

## Changed tests (all by the brief's rules)

- tests/m9/forceDefense2: the new defence order (resistance first, the barrier last, only for what got through; amends D-717).
- tests/turn/combatPipeline and fightView: a spar's first bout is played, then Spar it out resolves the rest (amends D-168/D-177).
- tests/engine/balanceRows row 14 and turn/minorFixesPass3 #21: a timeout counts on the meter (amends D-226).
- tests/m9/npcForce: the saber-throw search widened to 30 seeds (the dice moved; 29 throws in 90 fights, 5 hitting) and its "is out of the fight" check limited to a fight that ended on the throw.
- tests/support/dates CLONE_WARS_DATE moved from 22 BBY 1:1 to 6:1 (past Geonosis, part 2 B8).
- tests/m8/shipLife: the fixture smuggler starts shipless unless a start option gives a ship (part 2 A2).
- tests/support/dutyPlayer: re-exports the duty policy now in src/turn/dutyPolicy.ts (part 2 C11).

New tests: tests/m9/overnight1.test.ts (22), overnight2 (11), overnight3 (4), overnight4 (8). New measures: tests/measure/barrierReport, sparCalls, vitalityAge, initiateTrials, mundane2, constraintOutcome.

## Part 1: playtest 9

### A. Heavy Push
**1. Reachability.** Before: "an all-out Force Push, holding nothing back" was read as "redirect (send the bolts back)". Two causes. (a) Neither step schema (the intent's sequenceStepSchema, the combat event's stepSchema) nor the step builder carried `effort`, so any Push that became a sequence step was standard. (b) The reconciler read the clause "An all-out Force Push" as someone else's action: its leading "an" matched the third-person subject list, so the player's Push step was dropped and the intent's redirect kept. After: effort rides on steps; light / normal / strong / all-out (strong is heavy) on the Force row as a select, default normal; effort words in the text ("all-out", "with everything I have", "holding nothing back" make it all-out; "heavy/strong/hard push" make it strong) set the step; a Force action named as a noun phrase is the player's; an intent redirect with no redirect clause, where a Force action is named, is dropped. Tests: overnight1 A1 (the playtest line now gives `{ forceAction push, effort allOut }`; a typed strong Push throws two bands).
**2. Narration.** Before: "Sith trooper 1 bowls into Sith trooper 2 and Sith trooper 3: … knocked down", but the prose had the downed trooper firing and never mentioned the mates. After: RESOLVED gets "MUST INCLUDE (strong Push): Sith trooper 1 is thrown from close to medium range; slams into the crates and containers; …; lies knocked down and loses its next attack: … does not strike or fire in this exchange; Sith trooper 1 bowls Sith trooper 2 over: …". The checker's new `pushUntold` flags a knocked-down foe attacking or firing when it made no exchange after the Push, and a bowled mate left out (named, "the second trooper", or a bowled-over sentence naming the kind or "others"). Test: overnight1 A2.

### B. Defence order
**3.** Before: "Force Push: resisted with the Force (DC 11)" then "Reflex barrier: … torn through"; "Force Lightning fails: the target's lightsaber caught and absorbed it" then "Reflex barrier: too slow"; "Tutaminis absorbs it, dissipating the energy" then "Reflex barrier: too slow". After: a shield already raised meets the attack first (no roll); then Force resistance (Force Control; Willpower only against mind powers), a saber's catch of lightning, Tutaminis (moved from the damage step into the contest), and last the reflex, readied or ally barrier, only for an attack that got through everything else. A resisted, caught or absorbed attack logs no barrier. Bowled mates resist before their barrier. Tests: overnight1 B3; forceDefense2 section 1 rewritten.

### C. NPC Force choices
**4.** Before: Vorn took "[an escape Push, losing badly in blade reach; load 87%]" while she led. Measured: in 12 Knight-against-generated-Inquisitor fights the 4 escape Pushes all came with the track 3-5 against the NPC, so the sign was right; "led" reads as the body. After: the escape Push is an emergency only in real danger (blade reach, the track 3+ against it, and not ahead on Vitality share); its reason names the track, "an escape Push, losing badly in blade reach (track 4 against)". Test: overnight1 C4.
**5.** Before: Vorn read "straining" from exchange 30 to 93 at 87-99% load. After: "nearly spent" from the stopping point, "spent" at 1.0 (not for a reckless Sith drawing deeper), "going all in" for closers. Test: overnight1 C5.

### D. Combat integration display
**6.** Before: every track read "20.0 (rank floor)". After: "vs Force users 20.0 (rank floor; earned 3.4)". Gains do reach the earned value: a Knight's Pushes against a generated Sith raise selectCIEarned (test: overnight1 D).
**7.** Before: Vorn's read "- combat integration 0.4". After: every CI term names its track, the player's from its track, an NPC's by its target (a Force user or not), NPC Heal Self by its foe: "- combat integration (vs Force users) 0.4". No term under the integration line, as before.
**8.** "(counts 79%)", "(counts in full)" at 30%+.

### E. Smaller bugs
**9.** Move patterns read in words ("advances") whatever follows the key; the non-Force reader rule is D-730's.
**10.** Before: "Deflect the lightning with your lightsaber and press the attack" logged "Force lightning: FAILED (you don't know Force Lightning)". After: a clause that deflects, catches, absorbs, resists or braces against a Force power is a defence; an intent step only defended is dropped; a Force payload left empty becomes the next beat. Test: overnight1 E10.
**11.** Before: "Mandalorian warrior 1 gains ground · track +5 → +3" over "Margin for Fable Test +7 · while you use the Force". Cause: the reach rule (D-721) caps the track at the strike (+3) when the player cannot reach the foe. After: the record carries `reachCap`; the header reads "you win the roll, but Mandalorian warrior 1 is out of your reach: the track holds at +3" (or "you win the roll, but lose ground while using the Force"); the narration's lead says the same. Test: overnight1 E11.
**12.** Before: People "a Jedi Knight (guardian …)", engine "(jediConsular, knight)": the generator ignored the narrator's words. After: the archetype a narrator names (an `archetype` word on npcIntroduced, else in the name or description: Inquisitor, Warrior, Guardian, Consular, Sentinel) is the generated archetype when the role allows it (Npc.archetypeHint; the draw is still made, so later dice are unchanged); People shows "Trained as: Jedi Consular, Knight" from the engine. Test: an introduced "Imperial Inquisitor" is generated as an Inquisitor six times out of six.
**13.** Neither is wrong; the tables (health §4) are as designed:

| hit | duelist (Vitality 76) | minion with 3 Vitality left |
|---|---|---|
| saber graze (D 20, bypass 0) | no wound, -20 Vitality | -3 Vitality, W 17 (moderate) |
| saber solid hit to a leg (D 40, bypass 0.5) | W 20 severe, -20 Vitality | -3 Vitality, W 37 (critical); with heavy armour (D 37.5) W 34.5 severe, the playtest's "-3" |

A graze never wounds a fighter with Vitality to spare; once Vitality is gone the overflow goes into the wound, so the minion's severe leg wound showed the last 3 Vitality.
**14.** Before: the Flash counter stayed at "20 left" while "waiting for the narration (gemini-3.8-flash)", then "limit reached". Cause: a call cut off by the slow-call cap (a timeout) reached the API and was billed, but countsOnMeter left timeouts out (D-226). After: a timeout counts (meter and a fight's call count); the picker shows ", 1 waiting" for the model in flight.

### F. Ageing
**15.** "old" goes by years lived, past 80 Human-equivalent, with the body beside it: "old (82), but hale: body reads as a Human of 65"; a body old before its years still reads "old in body".
**16.** Formula before: max Vitality = 20 + 0.6 Endurance performance + 0.3 Strength performance + 0.2 body ability, where performance = min(level x (1 - loss), body cap) + Force boost. The Force boost (+29 on a Master of 105) and the body-ability term never declined. After: 20 + (0.6 E + 0.3 S + 0.2 body ability, each before the decline) x (1 - the Endurance loss share).

| created | age | body age | Endurance level / performance | Strength level / performance | body ability | Endurance loss | Vitality before | after |
|---|---|---|---|---|---|---|---|---|
| Knight | 28 | 28.0 | 44.7 / 54.3 | 43.9 / 53.5 | 36.3 | 0.0% | 75.9 | 75.9 |
| Knight | 50 | 42.4 | 55.6 / 72.3 | 50.7 / 67.5 | 57.4 | 1.5% | 95.1 | 94.7 |
| Knight | 82 | 66.4 | 67.0 / 83.4 | 58.1 / 75.7 | 74.5 | 13.4% | 107.6 | 102.4 |
| Knight | 105 | 86.2 | 74.3 / 73.9 | 62.9 / 70.4 | 86.4 | 36.6% | 102.7 | 73.1 |
| Master | 50 | 44.8 | 55.6 / 72.1 | 50.7 / 67.2 | 57.4 | 2.0% | 94.9 | 94.3 |
| Master | 82 | 62.0 | 67.0 / 85.5 | 58.1 / 77.5 | 74.5 | 10.2% | 109.5 | 105.6 |
| Master | 105 | 78.7 | 74.3 / 83.7 | 62.9 / 76.5 | 86.4 | 26.9% | 110.4 | 87.7 |

(A Master test start needs age 35+, so there is no Master at 28. Performance is shown with the decline, as the sheet shows it; Vitality now takes the decline once on the whole body part.)

**17.** A body less than 10 years past its prime reads "just past its prime".

### G. Sparring and checker
**18.** Before: for the same kind of request, a whole 34-exchange session in one turn (a typed request started the session resolved-by-default and its own passive action resolved the rest), narration with the spar deferred to a choice, or an interactive bout. After: a typed spar request and a narrator's pending spar start with the first bout played; "Spar it out" (the resolve button in a spar) resolves the rest; "Close the spar" stays. A narrator who starts the spar still begins it on the next turn (D-29's deferred start), but always with the bout played. Calls per bout (20 sparring sessions against a duelist at 0): Padawan 16, first bout 14.2 exchanges in 8.6 turns with 1.0 AI call; Spar it out 0.95 calls for 2.6 more bouts. Knight 30, 17.4 exchanges in 10.6 turns with 1.0 call; Spar it out 0.90 calls for 2.1 more bouts.
**19.** Before: hitNotInLog fired on "Neither of you manage to land a wounding blow" and "neither of you lands a touch". After: sentences that say no hit landed ("neither", "nor", "nobody", "fails to", "without landing", "does not land" and the like) are skipped. Test: overnight1 G19.

### H. Report only
**20.** The player's reflex barrier and Tutaminis against generated Sith Lords' Force attacks (20 fights a row; each player uses the Force as an NPC Jedi of its archetype would, forceMirror; "matched rank" is the generated Lord at its own levels, the gaps scale it to the player's fighting level; blade levels in brackets, /10):

| player (blade) | foe | gap | n | win % | exchanges | NPC Force attacks at the player | resisted by Force Control % | reflex too slow / held / torn through | Tutaminis absorbed / reduced |
|---|---|---|---|---|---|---|---|---|---|
| Knight 30 (Guardian) (5.6) | Warrior (6.1) | matched rank | 20 | 30.0 | 51.2 | 104 | 31.7 | 30.8 / 15.4 / 53.8 (13) | none |
| Knight 30 (Guardian) (5.6) | Warrior (3.6) | -20 | 20 | 65.0 | 57.3 | 83 | 32.5 | 39.1 / 30.4 / 30.4 (23) | none |
| Knight 30 (Guardian) (5.6) | Warrior (5.6) | +0 | 20 | 45.0 | 43.6 | 90 | 21.1 | 28.1 / 37.5 / 34.4 (32) | none |
| Knight 30 (Guardian) (5.6) | Warrior (7.6) | +20 | 20 | 15.0 | 41.4 | 91 | 23.1 | 28.6 / 35.7 / 35.7 (28) | none |
| Knight 30 (Guardian) (5.6) | Inquisitor (4.5) | matched rank | 20 | 60.0 | 59.4 | 158 | 27.8 | 34.1 / 29.3 / 36.6 (41) | none |
| Knight 30 (Guardian) (5.6) | Inquisitor (3.6) | -20 | 20 | 70.0 | 45.7 | 118 | 22.9 | 42.1 / 26.3 / 31.6 (38) | none |
| Knight 30 (Guardian) (5.6) | Inquisitor (5.6) | +0 | 20 | 50.0 | 51.1 | 136 | 23.5 | 57.1 / 17.1 / 25.7 (35) | none |
| Knight 30 (Guardian) (5.6) | Inquisitor (7.6) | +20 | 20 | 15.0 | 41.9 | 126 | 24.6 | 33.3 / 35.9 / 30.8 (39) | none |
| Knight 30 (Consular) (4.8) | Warrior (6.2) | matched rank | 20 | 25.0 | 40.6 | 87 | 19.5 | 42.1 / 31.6 / 26.3 (19) | 2 / 2 |
| Knight 30 (Consular) (4.8) | Warrior (2.8) | -20 | 20 | 70.0 | 32.0 | 73 | 16.4 | 45.5 / 27.3 / 27.3 (22) | 1 / 2 |
| Knight 30 (Consular) (4.8) | Warrior (4.8) | +0 | 20 | 55.0 | 53.4 | 113 | 22.1 | 53.3 / 30.0 / 16.7 (30) | 2 / 1 |
| Knight 30 (Consular) (4.8) | Warrior (6.8) | +20 | 20 | 10.0 | 40.0 | 95 | 31.6 | 59.1 / 22.7 / 18.2 (22) | 2 / 3 |
| Knight 30 (Consular) (4.8) | Inquisitor (4.4) | matched rank | 20 | 55.0 | 58.8 | 149 | 26.2 | 48.7 / 15.4 / 35.9 (39) | 2 / 13 |
| Knight 30 (Consular) (4.8) | Inquisitor (2.8) | -20 | 20 | 85.0 | 45.9 | 122 | 28.7 | 50.0 / 19.2 / 30.8 (26) | 3 / 11 |
| Knight 30 (Consular) (4.8) | Inquisitor (4.8) | +0 | 20 | 50.0 | 47.8 | 128 | 23.4 | 41.9 / 20.9 / 37.2 (43) | 6 / 17 |
| Knight 30 (Consular) (4.8) | Inquisitor (6.8) | +20 | 20 | 10.0 | 46.0 | 152 | 18.4 | 37.5 / 25.0 / 37.5 (40) | 9 / 21 |
| Master 50 Guardian (7.6) | Warrior (6.2) | matched rank | 20 | 45.0 | 44.9 | 90 | 33.3 | 5.0 / 55.0 / 40.0 (20) | none |
| Master 50 Guardian (7.6) | Warrior (5.6) | -20 | 20 | 80.0 | 55.0 | 107 | 28.0 | 33.3 / 33.3 / 33.3 (27) | none |
| Master 50 Guardian (7.6) | Warrior (7.6) | +0 | 20 | 40.0 | 46.6 | 108 | 23.1 | 30.3 / 36.4 / 33.3 (33) | none |
| Master 50 Guardian (7.6) | Warrior (9.6) | +20 | 20 | 10.0 | 31.1 | 63 | 20.6 | 6.3 / 43.8 / 50.0 (16) | none |
| Master 50 Guardian (7.6) | Inquisitor (4.5) | matched rank | 20 | 100.0 | 45.7 | 121 | 30.6 | 17.6 / 38.2 / 44.1 (34) | none |
| Master 50 Guardian (7.6) | Inquisitor (5.6) | -20 | 20 | 85.0 | 37.0 | 108 | 20.4 | 6.3 / 40.6 / 53.1 (32) | none |
| Master 50 Guardian (7.6) | Inquisitor (7.6) | +0 | 20 | 25.0 | 42.4 | 129 | 28.7 | 20.0 / 34.3 / 45.7 (35) | none |
| Master 50 Guardian (7.6) | Inquisitor (9.6) | +20 | 20 | 10.0 | 51.4 | 148 | 29.1 | 35.7 / 28.6 / 35.7 (42) | none |
| Master 50 Consular (5.0) | Warrior (6.5) | matched rank | 20 | 10.0 | 42.6 | 95 | 28.4 | 27.3 / 36.4 / 36.4 (22) | 2 / 3 |
| Master 50 Consular (5.0) | Warrior (3.0) | -20 | 20 | 95.0 | 45.4 | 81 | 25.9 | 25.0 / 40.0 / 35.0 (20) | 3 / 2 |
| Master 50 Consular (5.0) | Warrior (5.0) | +0 | 20 | 30.0 | 57.3 | 105 | 32.4 | 27.3 / 40.9 / 31.8 (22) | 3 / 3 |
| Master 50 Consular (5.0) | Warrior (7.0) | +20 | 20 | 0.0 | 35.4 | 80 | 28.8 | 50.0 / 13.6 / 36.4 (22) | 3 / 4 |
| Master 50 Consular (5.0) | Inquisitor (4.5) | matched rank | 20 | 60.0 | 56.5 | 131 | 27.5 | 20.7 / 24.1 / 55.2 (29) | 9 / 9 |
| Master 50 Consular (5.0) | Inquisitor (3.0) | -20 | 20 | 95.0 | 36.3 | 105 | 28.6 | 52.9 / 35.3 / 11.8 (17) | 5 / 6 |
| Master 50 Consular (5.0) | Inquisitor (5.0) | +0 | 20 | 30.0 | 46.9 | 128 | 23.4 | 29.7 / 37.8 / 32.4 (37) | 6 / 14 |
| Master 50 Consular (5.0) | Inquisitor (7.0) | +20 | 20 | 15.0 | 40.0 | 122 | 24.6 | 41.7 / 25.0 / 33.3 (36) | 6 / 15 |
| Master 50 Sentinel (7.4) | Warrior (6.1) | matched rank | 20 | 50.0 | 52.1 | 110 | 24.5 | 35.7 / 28.6 / 35.7 (28) | none |
| Master 50 Sentinel (7.4) | Warrior (5.4) | -20 | 20 | 75.0 | 47.7 | 96 | 31.3 | 13.3 / 53.3 / 33.3 (15) | none |
| Master 50 Sentinel (7.4) | Warrior (7.4) | +0 | 20 | 30.0 | 48.3 | 103 | 28.2 | 23.3 / 43.3 / 33.3 (30) | none |
| Master 50 Sentinel (7.4) | Warrior (9.4) | +20 | 20 | 0.0 | 29.5 | 74 | 31.1 | 45.0 / 10.0 / 45.0 (20) | none |
| Master 50 Sentinel (7.4) | Inquisitor (4.4) | matched rank | 20 | 85.0 | 62.9 | 152 | 32.9 | 28.9 / 36.8 / 34.2 (38) | none |
| Master 50 Sentinel (7.4) | Inquisitor (5.4) | -20 | 20 | 65.0 | 44.1 | 132 | 22.0 | 45.2 / 31.0 / 23.8 (42) | none |
| Master 50 Sentinel (7.4) | Inquisitor (7.4) | +0 | 20 | 30.0 | 55.4 | 149 | 20.1 | 35.6 / 22.2 / 42.2 (45) | none |
| Master 50 Sentinel (7.4) | Inquisitor (9.4) | +20 | 20 | 5.0 | 34.1 | 118 | 25.4 | 33.3 / 12.5 / 54.2 (24) | none |
| Master 40 Consular (4.9) | Warrior (6.0) | matched rank | 20 | 5.0 | 40.1 | 86 | 22.1 | 39.1 / 26.1 / 34.8 (23) | none |
| Master 40 Consular (4.9) | Warrior (2.9) | -20 | 20 | 75.0 | 29.2 | 56 | 26.8 | 20.0 / 30.0 / 50.0 (10) | none |
| Master 40 Consular (4.9) | Warrior (4.9) | +0 | 20 | 40.0 | 40.5 | 89 | 19.1 | 35.7 / 32.1 / 32.1 (28) | 1 / 0 |
| Master 40 Consular (4.9) | Warrior (6.9) | +20 | 20 | 15.0 | 25.3 | 55 | 16.4 | 43.8 / 18.8 / 37.5 (16) | 1 / 0 |
| Master 40 Consular (4.9) | Inquisitor (4.6) | matched rank | 20 | 40.0 | 49.9 | 147 | 19.0 | 43.2 / 18.2 / 38.6 (44) | 1 / 19 |
| Master 40 Consular (4.9) | Inquisitor (2.9) | -20 | 20 | 100.0 | 66.1 | 147 | 21.1 | 44.4 / 18.5 / 37.0 (27) | 3 / 10 |
| Master 40 Consular (4.9) | Inquisitor (4.9) | +0 | 20 | 50.0 | 53.1 | 123 | 21.1 | 22.9 / 31.4 / 45.7 (35) | 7 / 14 |
| Master 40 Consular (4.9) | Inquisitor (6.9) | +20 | 20 | 5.0 | 64.2 | 152 | 20.4 | 42.1 / 10.5 / 47.4 (38) | 5 / 16 |

Reading: the reflex is too slow on about a third of tries at every gap, and once up it is torn through about as often as it holds. Tutaminis appears only for Consulars (Inquisitors' lightning). A Consular Master's blade (5.0) sits well under a generated Warrior Lord's (6.5): the Consular Master of 40 wins 5% against Warrior Lords at matched rank and 40% against Inquisitor Lords; the playtest's 4.9 against 5.8 is this gap.

## Part 2: playtests 9b and 9c

### A. Money and possessions
**1. Pay by the job's terms.** Before: "I take the job for 2,000 credits up front…" logged "applied money (paid (contract, tier 3): 20,900 Republic credits)" before the work was done. After: bounty, contract, smuggling and job pay goes through an offer (the money event's `stage: offer`): the client's going rate for the tier and the player's league (a newcomer is paid in the lower half of the tier's band, an experienced hand in the upper half, from 5 paid jobs; invented), with an advance in 30% of offers at 25% of the pay (invented). `stage: advance` pays only an offered advance; `stage: completion` pays the rest of the agreed sum, never on the turn the job was offered, whatever size the narrator names; a completion with no offer on record pays the going rate. The words a player states never set a sum; the narrator's rule says so and the ECONOMY block lists the jobs taken. Negotiating one's own terms with renown is backlog. Test: overnight2 A1 (tier 3 for a newcomer is 20,000-28,300; refused the same turn; completion pays the agreed sum even when the narrator says "lavish").
**The 50 credits.** 250 + 20,900 - 140 = 21,010 against a card of 20,960: the day's living cost (modest, 50 cr) left the wallet with no ledger line. Now a "living (modest), N days" line, merged day to day and kept off the narrator's money news. Test: two days of living give one line, and the ledger adds up to the wallet.
**2. Ships.** Before: "your battered light freighter" with "SHIPS | No ships." and then a passenger ticket. What I chose: a smuggler on their own (career path, smuggler archetype, no crew in the Backstory) starts with the first light freighter in service that year of YT-1300, Dynamic-class, XS stock, then the generic armed freighter, lightly modified (engines, a hidden compartment), owned, docked where they start (so travel uses it). In debt when the Backstory says so (debt, owe, loan) or the start's premise names one (the underworld smuggler): a Hutt loan of 2,000 cr (invented). A smuggler whose Backstory puts them in a crew (crewman, first mate, deckhand, aboard a ship…) owns none. The 3,661 start option keeps its XS. The checker flags prose calling a ship the character's own, or handing one over, when the sheet has none (`gearGranted`). Other starting classes and upgrades are backlog. Test: overnight2 A2 (22 BBY solo smuggler: a YT-1300 and one loan; a deckhand: no ship).
**3. Training.** Before: a smuggler's Train card listed "Makashi basics" … "Force Lightning control"; "Forms: Shii-Cho" on a smuggler and a soldier. After: outside the Force (no Force path, no Force talent, Force Control and Sense under 5) no Force training and no lightsaber forms without saber training already begun; the Forms line lists only forms trained to 1+. Test: overnight2 A3.

### B. Fights
**4.** Before: "Fable Test | 0 / 73 | fighting" at exchange 120, the fight ending two exchanges later. After (a rule change): every fighter at 0 Vitality is down at once (end reason spent), as minions already were; a player whose capturer can subdue them is captured instead; in an exchange and after a Force action or sequence step. Test: overnight2 B4. Its effect on the duel rows is in the sweep section.
**5.** Before: "too slow (… = 15 vs lightning 15)". After: ties go to the defender (a 1e-6 tolerance) for the reflex reaction and the hold, and a line whose tenths would look equal shows both totals: "[14.96 vs 15.00]". Test: overnight2 B5.
**6.** "Deflect back" shows only for a fighter with a lightsaber.
**7.** Built in part 1 (E12): an "Imperial Inquisitor" is generated as an Inquisitor. The narrator's `archetype` word on npcIntroduced carries a foe the player asks for.
**8.** Before: an Imperial-held Fondor reconnaissance in 3,661 met "3 Thugs" twice; "B1 battle droid" opponents on Corellia on Day 1, Month 1, 22 BBY were accepted. Fondor has no holder on record for 3,661 (SW_Planets_Travel_OldRepublic_Part1: "Not on record for 3661 [unclear]"), so the holder came from the mission's own words. After: a mission's fight meets whoever holds its place (the dated control table, else the mission's words: "Imperial-held", "Sith-occupied", "Separatist-held", "Mandalorian-held", "Hutt space"), an enemy-held place fielding the holder's soldiers. The Clone Wars' soldiers (B1, B2, droidekas, clone troopers) fight only from the First Battle of Geonosis, 22 BBY 5:21 (SW_Timeline_32_19BBY_Part1, 13:5:21 GrS), B1s and droidekas also in 32 BBY (Naboo); before that a group asked for becomes thugs, with a note the narrator reads ("no B1 battle droids on Corellia in month 1 of 22 BBY: the Clone Wars open at Geonosis on 22 BBY 5:21; thugs (hired guns) instead: tell them as such"). Test: overnight2 B8.
**9.** Before: "I jump down from the high gantry … landing hard" rolled as "mission: the approach". After: a typed hazard of the player's own making during a mission is rolled as a hazard (with a possible wound), not as the stage; a stage choice picked from the list still is.

### C. People, time and place
**10.** Before: "Grand Master Zym" and "Satele Shan" were named in the Council chamber and People stayed empty. After: canon figures the narration names (a multi-word name whole, a one-word name after a title such as Master or Darth) who are on the board at the date, and at this place where the lore places them that year, join People with their canon link; one placed elsewhere is logged and left out. Test: overnight2 C10.
**11. Long skips in wartime.** Before: a Knight's "1 year" skip stopped after one day, "Posted to the Hydian Way front", with no "Resume the skip"; the Initiate Trials still offered "Resume the skip (12 days left)" after they were passed. After:
- "Resume the skip" after any stop except a mission under way; resumed with a posting not yet reached, the character reports to it first, then the days run there.
- A skip named for the Trials offers no resume once the rank has moved on.
- A mission that stops a long skip offers "Play this mission: set out for …", "Resolve it as duty, then skip on (N days left)" and "Resolve missions as duty for the rest of the skip" (duty.autoDuty, cleared when the skip ends). Resolving as duty plays the mission in code with the duty player's policy (the best-skill approach, fights fought and broken off when hurt and losing, battles on the suggested plan, the code's travel; moved from tests/support to src/turn/dutyPolicy.ts), its outcome in the report, then the skip goes on.
- Routine duty in a long skip: leave starting and ending no longer stops it (in the summary instead); garrison days at a posting were already quiet.
- Not built: routine duty turning into something mid-skip has no new hook; fights and major events stop the skip as before.
**12.** Before: the header stayed "Jedi Temple" through a lower-levels duel and the capture after it. The player's own words already move them before a fight (m9-playtest8b). After: a capture moves the character to the captors' holding place, so the header follows. A narrator who moves the scene with no location event still leaves the header behind.
**13.** Before: left 07:01 Day 1, "travel … 16 h", arrived 06:00 Day 2. Cause, beyond the display: a trip ended on the morning nearest its arrival (m9-release A3), so one landing after midday ended at that same morning, hours before it was down. After: the first morning at or after arrival, and a line: "Travel: left 07:01 …, 16 h in transit, arrived 23:01 …; then 7 h at … until morning, 06:00 …". Test: overnight2 C13.
**14.** A world named in a code choice ("Set out for Fondor") is kept for travel with no "dropped" note.

## Part 3: playtest 9d
**1.** Before: "I challenge another acolyte in the training yard…" logged "Combat sparring (partner) is locked: needs a training partner present". After: at an academy or the Temple (temple, academy, enclave, praxeum, training yard or hall) a session that needs a partner, with none named, pairs with the peers there. Test: overnight3 1.
**2.** For a Sith: "Taught from apprentice", "The Academy's Force blocks …"; Padawan sessions named as apprentice ones; teaching a student hidden until there is one. Test: overnight3 2.
**3.** The creation form's origin follows the path: on a path change, and on the first fill with nothing picked, the path's own origin (Temple-raised, Academy-raised, a frontier world for a career or outsider), else the first open one. Not unit-tested (UI only).
**4.** While the Trials' lightsaber build is under way, the Rank card shows "Next: design the hilt and build the lightsaber (below)" instead of Attempt.
**5.** Cortosis-laced alloy and electrum need a Knight's rank or better, in the list and in the engine (lightsaberDesigned refuses them). Test: overnight3 5.
**6. Report only.** The Initiate Trials on the first eligible day (the Trials' own gate open), from 20 lifetime runs of the Average Jedi per routine (tests/measure/initiateTrials.measure.ts, 1,211 s), each day's levels rolled 400 times. At the neutral test year the first test is the pre-Ruusan one: the Shii-Cho check (the build is the second test) plus basic competence.

| routine | runs where they opened by 16 | age at opening | first-attempt pass % | Shii-Cho check: target / level / roll mean (sd, range) |
|---|---|---|---|---|
| easy | 0 of 20 | - | - | - |
| standard | 20 of 20 | 10.6-10.8 | 80.0 (runs 77-84) | 7.4 / 24.8 / 13.1 (sd 6.8, -1.4 to 27.7) |
| push | 20 of 20 | 10.2 | 80.0 (runs 76-83) | 7.4 / 26.2 / 13.6 (sd 6.8, -1.0 to 28.1) |

So on the first eligible day about four first attempts in five pass: the target (7.4) sits about 6 under the mean roll, and a fail needs a low d20 (or a natural 1). The playtest's 17.9 and 11.9 against 7.4 and 6.9 are ordinary rolls. On the easy routine the Trials do not open by 16 in any run. Nothing changed.

## Part 4: Sith against non-Force fighters (m9-sith-vs-mundane2)
**1.** Only a reader with Force Sense adapts to a Force pattern (D-730); test overnight4 1.
**2. What was built** (engine/mundaneTools.ts, duel.ts, npcForce.ts; numbers in data/mundane.config):
- a. Area weapons (action `area`, the Tools row): no lightsaber deflects a thermal detonator, grenade, flamethrower burst or wrist rocket. The thrower's d20 + fighting level / 10 against the Force user's answer: a barrier (reflex rules, threat explosion), rarely a Push of a thrown charge back (15% of a Push user's answers, the Push at -4; success lands the blast on the thrower's side), else getting clear (Agility). A hit is an explosion (fire for the flamethrower), severity 2 for a detonator and 1 for the rest; the track moves one step. Charges are spent; 2 wrist rockets and 3 bursts of flamethrower fuel (invented).
- b. Holding range: a non-Force fighter with Tactics 50+ (invented) holds a Force user closing from short or medium (Tactics, +2 in cover, against its fighting level).
- c. A planned ambush that passed the code's check gives the player the first strike.
- d. Point-blank gambit (action `gambit`): in blade reach, Tactics against the Force user's fighting level; success: both take a severity-3 blast, the player's wound at least as bad; failure: knocked aside, an opening.
- e. Mandalorians carry the flamethrower, wrist rockets and thermal detonators besides the jetpack and beskar by era.
- f. Beskar: +4 on the defence against lightsaber strikes (about; the roll names "beskar"); a precision strike at the gaps: no +4, -2 on the strike (about); a player setting, and NPC saber users switch once they have seen beskar hold.
**4.** Re-gripping: no choke or held lightning on the same target for 2 exchanges after a hold is broken (about).
**5.** The constraint keeps +6 and one try; success ends the fight with no winner (escaped). Constraint fights by outcome (30 a kind, a soldier with Tactics 50, one exploit early): Inquisitors 16 escaped, 7 killed or down, 7 won after a failed try; Warriors 25 escaped, 4 killed or down, 1 won; none captured.
**6.** Not built (agreed).

**3 and 7. The rows**, before (the part 3 commit; the player fights on and breaks holds) and after (with the tools: break a hold first; a gambit in blade reach when badly hurt with Tactics 45+; an area weapon every other turn when one reaches; else fight on). The player is a soldier test start (fighting level 44.6), set up per type: ordinary (Tactics 25, medium armour, no area weapons), veteran (Tactics 60, heavy armour, 2 detonators and 2 grenades), regular Mandalorian (Tactics 45, beskar, a lit twin-thruster pack, flamethrower, rockets, 2 detonators), elite (Tactics 75, the same with 3 detonators and 2 grenades). Partner: one of the same type beside the player (D-730's partner: its attack breaks holds, +2 help). 20 generated foes x 2 fights a cell.

| type | foe | alone before -> after | partner before -> after |
|---|---|---|---|
| ordinary soldier (low Tactics, no area weapons) | Sith acolyte (its own level) | 32.5 -> 32.5 | 75.0 -> 75.0 |
| ordinary soldier (low Tactics, no area weapons) | Knight-level Sith Warrior (matched) | 2.5 -> 2.5 | 7.5 -> 10.0 |
| ordinary soldier (low Tactics, no area weapons) | Knight-level Sith Inquisitor (matched) | 0.0 -> 0.0 | 0.0 -> 0.0 |
| ordinary soldier (low Tactics, no area weapons) | generated Jedi Knight (matched) | 2.5 -> 2.5 | 10.0 -> 10.0 |
| ordinary soldier (low Tactics, no area weapons) | Lord-level Sith Warrior (+20) | 0.0 -> 0.0 | 0.0 -> 0.0 |
| ordinary soldier (low Tactics, no area weapons) | Lord-level Sith Inquisitor (+20) | 0.0 -> 0.0 | 0.0 -> 0.0 |
| veteran (good kit, area weapons, Tactics 60) | Sith acolyte (its own level) | 30.0 -> 50.0 | 80.0 -> 77.5 |
| veteran (good kit, area weapons, Tactics 60) | Knight-level Sith Warrior (matched) | 5.0 -> 10.0 | 12.5 -> 37.5 |
| veteran (good kit, area weapons, Tactics 60) | Knight-level Sith Inquisitor (matched) | 0.0 -> 0.0 | 2.5 -> 5.0 |
| veteran (good kit, area weapons, Tactics 60) | generated Jedi Knight (matched) | 0.0 -> 2.5 | 17.5 -> 32.5 |
| veteran (good kit, area weapons, Tactics 60) | Lord-level Sith Warrior (+20) | 0.0 -> 0.0 | 0.0 -> 0.0 |
| veteran (good kit, area weapons, Tactics 60) | Lord-level Sith Inquisitor (+20) | 0.0 -> 0.0 | 0.0 -> 5.0 |
| regular Mandalorian (Mandalorian kit, Tactics 45) | Sith acolyte (its own level) | 30.0 -> 47.5 | 62.5 -> 90.0 |
| regular Mandalorian (Mandalorian kit, Tactics 45) | Knight-level Sith Warrior (matched) | 5.0 -> 12.5 | 17.5 -> 35.0 |
| regular Mandalorian (Mandalorian kit, Tactics 45) | Knight-level Sith Inquisitor (matched) | 0.0 -> 7.5 | 2.5 -> 15.0 |
| regular Mandalorian (Mandalorian kit, Tactics 45) | generated Jedi Knight (matched) | 0.0 -> 2.5 | 7.5 -> 32.5 |
| regular Mandalorian (Mandalorian kit, Tactics 45) | Lord-level Sith Warrior (+20) | 2.5 -> 2.5 | 0.0 -> 7.5 |
| regular Mandalorian (Mandalorian kit, Tactics 45) | Lord-level Sith Inquisitor (+20) | 0.0 -> 0.0 | 0.0 -> 0.0 |
| Mandalorian elite (full kit, Tactics 75) | Sith acolyte (its own level) | 37.5 -> 67.5 | 87.5 -> 92.5 |
| Mandalorian elite (full kit, Tactics 75) | Knight-level Sith Warrior (matched) | 2.5 -> 15.0 | 30.0 -> 52.5 |
| Mandalorian elite (full kit, Tactics 75) | Knight-level Sith Inquisitor (matched) | 0.0 -> 10.0 | 0.0 -> 27.5 |
| Mandalorian elite (full kit, Tactics 75) | generated Jedi Knight (matched) | 0.0 -> 30.0 | 20.0 -> 52.5 |
| Mandalorian elite (full kit, Tactics 75) | Lord-level Sith Warrior (+20) | 0.0 -> 17.5 | 2.5 -> 42.5 |
| Mandalorian elite (full kit, Tactics 75) | Lord-level Sith Inquisitor (+20) | 0.0 -> 0.0 | 0.0 -> 5.0 |

Against the targets (matched Knight-level foes, the Warrior, Inquisitor and Jedi Knight averaged; alone / with a partner):

| type | before | after | target |
|---|---|---|---|
| ordinary soldier | 1.7 / 5.8 | 1.7 / 6.7 | 0-3 alone |
| veteran | 1.7 / 10.8 | 4.2 / 25.0 | 5-8 alone with area weapons |
| regular Mandalorian | 1.7 / 9.2 | 7.5 / 27.5 | about 10 / 20 |
| Mandalorian elite | 0.8 / 16.7 | 18.3 / 44.2 | 25-30 / 35-40 |

The alone rows run a little low and the partner rows a little high. What I changed: only my own invented starting values, once (the first build's area bonuses +2/+1/+2/+1 and severities 3/2/2/2, with unlimited rockets and flamethrower, gave a veteran 37.5% and a regular Mandalorian 50% against a matched Warrior on 4 foes a row). Nothing marked "about" was tuned. The levers for Jared: the partner's +2 help and hold-breaking (D-730) drive the partner rows; beskar's +4 and the area weapons' severity drive the alone rows. Acolytes are much higher (32.5-67.5% alone), Lord-level foes low (0-17.5%; the elite against a Lord-level Warrior, 17.5%, is no lower than against the Knight-level one, 15%).

Usage (all 'after' fights): 5,064 area attacks: 1,312 hit (26%), 1,281 tore a barrier (half damage, 25%), 1,371 held by a barrier (27%), 1,020 got clear (20%), 80 pushed back (1.6%). Gambits: 352 tried, 230 went off. Holding range: 680 of 1,174 closing moves held. Beskar met a saber strike 649 times (582 without a wound); precision strikes 3,336, 500 wounding. Holds: 1,722 taken, 1,032 broken (before: 1,773 and 951). Ambush first strikes: tested (overnight4 2c), not in the rows.

Named Mandalorians on the roster: the Grand Champion, Shae Vizla, Mandalore the Vindicated (Great Galactic War); none of Jango Fett's tier. Their fights against unnamed Jedi Knights would be NPC against NPC, which the duel engine does not run (the player is always one side), so they are not measured.

Not built: NPC non-Force fighters using area weapons, gambits or holding range against a Force-user player; the Jedi rows move only through beskar and the Mandalorian minions' kit.

## End-of-run sweep

- 123 green, no issues (3,484 s, run alone).
- **Pooled duel win rate 45.0%** over 2,700 duels (m9-lifespans 45.6%; within the ~3-point gate). By row: padawan16 15.9, knight30 45.4, knight50 73.5, master50 59.1, padawan16+master 31.1. By opponent: Sith acolytes 72.3, Sith Lords 34.5, Jedi Knights 40.8. By pattern: balanced 48.3, aggressive 45.9, mixed 45.9, aimed 44.8, heavyForce 40.0. The duel rows are not the baseline's dice: part 2 B4 (down at 0 Vitality), part 1's defence order and Vitality by age change duels; pooled they moved 0.6 points (45.6 to 45.0). Part 4's beskar touches only fighters wearing it.
- **D-268 withdrawal: 93 of 312 won (29.8%)**, gap -10 50/150, 0 28/104, +10 15/58 (m9-lifespans 27.6%; target 20-30%).
- The m9-sith-vs-mundane constraint rows now read 0-37% won (D-730: 70-90%), because a successful exploit is an escape, not a win (part 4 item 5).
- Rows with Mandalorian minions move with their new kit (rockets, detonators) and beskar's +4 against the player's saber strikes; per-row figures are in the sweep log.

## Open for Jared
1. Part 4: the alone rows are a little under target and the partner rows over it; the levers are the partner's +2 help and hold-breaking (D-730) for the partner rows, and beskar's +4 and the area weapons' severity for the alone rows. Nothing "about" was tuned.
2. Part 2 B4 (down at 0 Vitality) is a rule change for duelists; its effect on the duel rows is in the sweep section.
3. Part 2 A2: my choices for the lone smuggler (the era's freighter list, 2 light mods, a 2,000 cr Hutt loan when the background names a debt, the crew words).
4. Part 2 C11: routine duty that turns into something mid-skip has no new hook; resolving a mission as duty uses the duty player's policy.
5. Part 1 C4: the escape Push was already gated on the track; I added "not ahead on Vitality". If "led" meant something else in playtest 9, the rule needs another look.
