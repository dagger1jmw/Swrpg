# m9-playtest7: ship kinds, skips, the Trials estimate, infection, fetches (Jared, 1 Dec 2026)

Follows docs-v2/reports/m9-playtest6.md. Source: Fable's targeted playtest on 6aa92f6. Decision D-702. Spec amended: duty.md.

## Results

- **typecheck and lint:** clean.
- **npm test:** 2,747 of 2,747 (122 s).
- **npm run test:all:** 2,805 of 2,807 (1,375 s). Everything npm test runs is green.
- **The two failures are one lifetime gate.** Anakin reaches tier 81 at 16.23 years. The target is 13.5, and both the ±20% test and the max-profile bound allow 16.2, so it's about 11 days over. It passed on 6aa92f6.
- **The cause is item 5.** With item 5 switched off, Anakin passes (100 s). Dressed wounds skip the infection rolls, so the dice stream shifts for the rest of his life, and in his Padawan years his master is always at hand. It's a progression gate, so I tuned nothing. Three options:
  1. Accept it and widen the bound for this milestone.
  2. Keep the infection rolls drawn for dressed wounds, discarding the result, so the dice stream doesn't move. That's neutral for the rules, but it would pass the gate by the same noise that failed it.
  3. Narrow item 5 to the places (bases, the Temple, garrisons) and drop "the master at the Padawan's side".
- **npm run missions** (war-year Padawan, both cells, 20 seeds each): passed (82 s). The numbers are in item 11.
- **New tests:** 12, in tests/m9/playtest7.test.ts and playtest7b.test.ts. Their helpers are in tests/support/playtest7.ts.
- **Repros.** Run against 6aa92f6 in a separate worktree, 11 of the 12 fail. The one that passes is a guard: a wound alone in the wilds stays untreated. Two helpers that only exist after the fix were given the old behaviour for that run.
- **Test changed for the intended change:** tests/opt2/duty.test.ts. Two fixtures now take a mission away from base. The duty roll's strike can now land on the posting's own front (item 10), and an on-site mission lapses on a skip (item 2).

## Major

### 1. Ship kind words

**Now read by size:**

| Words | Read as |
| --- | --- |
| patrol ship, patrol craft, patrol vessel, picket ship, warship | a frigate (the generic patrol cruiser) |
| gunship, gunboat, cutter, raider | a corvette (the generic gunship) |
| hauler, cargo ship, trader | a freighter |
| heavy warship | a heavy cruiser |

- **"A republic patrol ship"** in 500 BBY is now a patrol cruiser.
- **No refusal.** A ship in no word the engine knows ("a strange alien vessel") becomes the side's nearest kind, a corvette.
- **The narrator** gets one line naming every ship the engine uses, with its kind and size. Generic ships come with their own word ("gunship (call it a gunship, never another kind's word): corvette-sized").

### 2. On-site missions in a skip

- **Cause.** "The mission needs you" was raised on the first step of every skip, so each "skip on" stopped at once.
- **Now it stops once per stage.** That stop offers the stage's choices plus "Let the mission lapse and skip on (N days left)".
- **Skipping again lets it lapse.** The mission ends as a failure ("given to someone else"), and the skip runs on without stopping for it again.
- **The assignment's own stop counts.** If the assignment stopped the skip while the mission was already on site, that was its one stop.

### 3. The Trials estimate

- **The skip was wrong.** It planned to the Service Corps bound (age 13, so 2,208 days at age 7). The Rank card's figure of about 11.3 comes from a simulation of the routine, the better estimate.
- **Now one source.** "Skip until the Trials open" plans to the card's projected age plus a week (invented), capped at the bound. The Trials notice still stops it.

### 4. Routine summonses in long skips

- **In a time skip** (over 120 days), a routine rolled summons is attended: logged as attended, noted in the montage, with no stop and no answer to give.
- **The Trials' opening still stops.** So do the other events that stop a skip.
- **Montages still stop for a summons**, as the B7a test expects. Say if you want short skips to attend them too.
- **Standing.** No standing loss was tied to a summons. The cost was the stops.
- **Visitors with news** also stop a skip without needing a choice. I left them as they are; say if they should be noted the same way.

### 5. Infection needs neglect

- **Where care is at hand, the wounds are dressed each day before the infection risk is rolled.** That means:
  - the home base (the Temple's healers);
  - a posting's or mission's base;
  - a fleet base, garrison, outpost or medical place;
  - the master at the Padawan's side.
- **Never while a prisoner.**
- **Infection now needs neglect:** only a wound left untreated in the field, captive, or travelling alone can become infected.
- **The Devaron case.** "The fleet base at Devaron" is a posting base and matches "fleet base", so the wound would be dressed there now.

## Minor

**6. A battle's ship is never a location.** A ship battle keeps where the player was. At its end the player goes back there, unless they were aboard their own ship and it came through, or they were taken prisoner. Before, an allied "gunship 1" stayed as the location.

**7. Peacetime labels:**
- With the side at no war, six ships or fewer, and the player not commanding, the battle is a "Ship fight" under "the senior captain". Wars keep "Fleet battle" and the admirals.
- Sides are named by their forces ("the pirate ships", "the Republic ships"), never "the underworld ships".
- The map header drops "the" and "fleet" or "ships" before fitting: "Republic [Line] v pirate [Brawl]".
- A narrator's start of a battle already being fought is dropped silently.

**8. The summons count.** For a posting never reported to, the days now start the day after the posting. Posted on day N, the summons comes on day N+3 and says "3 days since you were posted". Before, it counted the posting day itself.

**9. After a fetch:**
- The fetch ends the skip: no "Resume the skip" set before it.
- On the fetch turn, the narrator's choices that name the place left behind (the Temple, Coruscant) are dropped.
- The location is the base: the fetch moves the character there.

**10. Mission targets.** Before, a strike could go anywhere. Off a front it met hirelings, but it still read as a war strike: Corellia and Duro in 3,661 BBY were possible targets.
- **In a war, a strike now goes to the war's fronts** like a battle mission, the posting's front first. With no front that year, it stays where it was drawn, against hirelings.
- **Narrator proposals.** A strike proposed elsewhere is refused with the reason.
- **Rescues and jobs** may still go anywhere, Corellia and Duro included. Tested for both worlds.

**11. Standing over a year** (war-year Padawan, 3,661 BBY, 20 seeds, median start → end, the end's range in brackets):

| | Missions | Standing | Lapsed |
| --- | --- | --- | --- |
| Plays every mission | 32 (25–36) | 8.3 → 43.4 (39.1–48) | 0 |
| Lets one in three lapse | 32 (26–36) | 8.4 → 29.5 (17.5–45.8) | 10 |

Lapsing a third of the missions costs about a third of the year's standing gain. Failures go from 8% to 37%. No tuning.

## Checker

**12. "For twelve days".** From D29 M3 to D10 M4 is 12 days in the game calendar. So the narration was right: it counted from the previous assignment, and the checker, which knew only the jump, was wrong. A day count now passes when it matches the days since the last assignment, the last mission's start or end, the return home, or the posting. Another count is still caught.

**"Still contradicting RESOLVED (sever, mechanicalTerms)".** I don't have the fight narration from the playtest, so I can't quote it. The two checks catch:
- **sever:** a limb cut off, a stump, or a limb falling when no severing happened in the fight's log.
- **mechanicalTerms:** a word from the outcome list in the prose (a margin, track, beat, label, or "outpaced" with no reason given), or "steel" between two lightsabers.

Both survived the retry, so those sentences were cut and the rest of the narration kept. If you paste the passage, I'll check each sentence.
