# m9-playtest5: missions, postings and the checker (Jared, 1 Dec 2026)

Follows docs-v2/reports/m9-playtest4b.md. Source: Fable's overnight live run (Chrome, the live site, 183 turns, 3,661 to 3,655 BBY). Decisions D-668 to D-683 (decisions.md, 2026-12-01). Specs amended: missions.md (section 14), duty.md (section 9).

## Results

- **typecheck and lint:** clean.
- **npm run test:all:** 2,711 of 2,712 (1,598 s). This includes everything npm test runs, all green.
- **The one failure is a lifetime gate.** Obi-Wan's Clone Wars combat share of main-form XP must average 20-30%. It is now 30.04%.

| Code | War-year shares | Mean |
| --- | --- | --- |
| Before (m9-playtest4b) | 29.6 / 30.4 / 29.0% | 29.7%, already at the edge |
| Now | 28.4 / 32.3 / 29.5% | 30.04% |
| Now, with item 10's rule switched off | 28.8 / 27.6 / 24.9% | 27.1% |

The cause is item 10's rule: a form resting for a wound no longer gets spill XP, so the main form earns less in the wounded war years while the combat XP stays the same. It is a progression gate, so I did not tune anything. Three options:
  1. Accept the rule and widen the gate to 31%.
  2. Keep the spill only for the main form.
  3. Revert the rule.

  Obi-Wan alone runs in about 100 s.
- **npm run missions:** passed (500 s). The front days off are in item 11.

**How the repros were made.** Each finding was reproduced as a failing test before its fix. The played sequences (items 1, 2, 5 and 13) were written by two Fable subagents against the unfixed code:

- tests/m9/playtest5-repro-missions.test.ts: 11 tests, 10 failing before the fix.
- tests/m9/playtest5-repro-duty.test.ts: 18 tests, 15 failing before the fix.
- The tests that already passed are kept as guards.
- tests/m9/playtest5.test.ts has 25 tests for the other items.

All three files pass now.

**Tests changed for the intended changes:**

| File | Change |
| --- | --- |
| tests/turn/pipeline.test.ts | The daily-limit retry: one more fixture call per model, and an instant sleep |
| tests/turn/narrationCheck.test.ts, narrationCheckPass3.test.ts | The checker keeps the rest of a narration instead of the summary (item 8) |
| tests/m9/missions.test.ts | Leave is due only once the posting has been reached (item 5) |
| tests/m9/fixYularen.test.ts | Unchanged. It failed on an intermediate version, where "a star destroyer" read as a frigate; fixed in code: the longest kind word wins |

## 1. Silent mission endings (D-668)

**Cause.** The engine already applied the end before the narration (resolve's `finish` runs `missionAfterTurn`). The narrator was never told: the mission's events left notes in the engine log only, and the RESOLVED block said just "Time already advanced: 10 hours (the mission)".

**Now:**
- The code writes one line, for example: "Mission over: an investigation on Alderaan is cut short (sent back: a moderate wound); you are now on Coruscant."
- It goes in the feed and in RESOLVED as MISSION OVER, with "offer no choice from the mission's old scene".
- A narration that leaves the end out is retried once (`missionEndUntold`). If it still leaves it out, the code's line is appended and the narrator's choices are dropped; the code's own choices still come.
- Every case is covered: done, failed, cut short, sent back, evacuated, sent straight on.

## 2. Locked stages (D-669)

**Cause.** `missionAfterTurn` decided a stage's fight only when the last fight's id was the stage's own. At Arkania a substitute fight overwrote `combat.last`, so the stage waited for ever, and `missionChoices` gave no choice for a stage with a fight id.

**Now:**
- An interrupted stage fight is offered again.
- A fight fought in its place decides the stage if it is won; otherwise the stage is offered again.
- The invariant is tested over seeds: on site, with nothing under way, the mission always offers a choice that can resolve the stage.
- I did not add "the narration reaches the objective". Reading the objective from prose would let the narrator resolve stages, against Golden Rule 1. Say if you want it anyway.

## 3. Fleet actions (D-670, D-671)

**Cause.** The ship parser took the last word of a class name as one of its short names. So "frigate" named the Lancer-class frigate (in service from 0 ABY) and "corvette" named the CR90. A mission's "enemy: 3 frigates, two corvettes" in 3,656 BBY was refused as out of service, fought as a bridge duel, and marked done. This is the same bug as "fighter" in m9-fix-ships2, now fixed for every kind word.

**Now:**
- A kind's plain word reads as the side's class of that kind in service that year:

| Side | 3,656 BBY | 3,653 BBY |
| --- | --- | --- |
| Sith Empire | Fury | Terminus, Fury |
| Republic | Hammerhead, Thranta | Hammerhead, Thranta |

- If the battle is still refused, it is proposed once more with one corvette a side.
- If that fails too, the stage waits with the reason. It is never a duel and never marked done unfought.

**The Terminus.** I checked it on Wookieepedia (the API through Chrome, 1 Dec 2026; rev 15772464). Its page dates its use only "in the years after the Great Galactic War", in the Cold War and in the Galactic War. So "not in service in 3,655 BBY" is right by the source, and the 3,653 start stands.

**The audit** (Old Republic classes of both sides):
- No change needed: the Harrower, Fury, Valor, Liberator, Mark VI Supremacy, Extinction, Thranta and Aurek.
- Three questions for you. I changed no data:
  1. **Centurion and Interdictor cruiser.** Their pages (rev 14974309, 15836139) attest them only in the Mandalorian Wars and the Jedi Civil War. The data keeps them in service to 3,600 as Sith Empire carriers (D-631, D-633). Keep that, or end them at about 3,950?
  2. **Hammerhead.** "First seen in service in the Great Sith War" (rev 15801390), about 4,000 BBY. The data starts it at 5,000.
  3. **Defender corvette, XS freighter, Dynamic freighter.** Their pages give no era.

## 4. The Trials retake (D-674)

**Cause.** The Trials opening was told once only (`told.trialsOpen`). After a failed attempt, the end of the retake wait had no notice, so "Skip until the Trials open" ran on.

**Now:** a failed attempt after the last opening makes it untold again. "The Initiate Trials are open to you again" is a notice and stops the skip on that day (tested: a 30-day skip stops within 3 days).

## 5. Ignored postings (D-673)

**Causes:**
- Nothing tracked an absence from a posting.
- Leave was gated on the calendar only, so it was granted anywhere, including "a trip home" while at home.
- The leave clock started at the assignment, so leave could come the day after first reaching the front.

**Now** (invented numbers, `AWOL` in data/missions.config.ts):

| Days away from the base after leave | What happens |
| --- | --- |
| 3 | The master summons the character back: a notice and a skip stop |
| 14 | The master comes to fetch them: moved to the base; standing -0.5 a day away, -3 more for the fetch (-10 at day 14) |
| Back on their own, after 2 grace days | Standing -0.5 a day away |

- No missions and no leave while away.
- Each day away puts the next leave a day later.
- The leave clock starts at the arrival, at least 90 days after it.
- There is never a "trip home" from home.

## 6. Travel off the map (D-675)

**What I found.** Nar Shaddaa is on the map, and a trip there from the Temple plans fine (130 h). So the skip in the run must have come from the intent call: it read the turn as a montage and dropped the destination.

**Now:**
- The player's own travel words with a capitalised place make the turn travel ("board a freighter to Nar Shaddaa", "take a shuttle to Ord Mantell and look around").
- A place not on the map is never a skip, whatever span was asked. It is queued for review, and the player stays in the scene with a notice.
- Leaving a posting without leave says so, and the absence rule (item 5) takes over.
- Resume labels are a short summary of the player's words, 40 characters at most.

## 7. Battle stages (D-672)

A battle lost, or stood down from ("the battle went on without you"), closes its stage as failed and the mission moves on. Past the last stage, the mission fails. A lost battle is never offered again.

## 8. Checker false positives (D-678)

- **dayCountWrong:**
  - A count still to come ("in seven days", "next leave in 155 days") passes when it matches a dated card: the next leave, the end of leave, a deadline, the resume day, the Trials' retake.
  - The jump's actual span on the clock passes ("Three days slip by" on a 3-day jump whose day log counted 2).
- **missionOffered:** a sentence that names the existing posting, its base or world, or the mission, or that speaks of leave while posted, passes.
- **When both attempts fail:** only the flagged sentences are cut, in a fight too. The code's summary is used only when nothing is left. The trade-off: a blow told in the same sentence as an invented slip goes with it. The fight's cards still show the hit. Before, the summary carried it (D-236).

**The "repeated" flag.** I could not answer this one. The report doc with the three cases isn't in the repo: m9-playtest4b.md doesn't mention them, and no overnight run report was saved locally. Paste the three cases, or say where the report is, and I'll check each one.

## 9. Hazard wounds (D-679)

- Dialogue, study, rest and sleep never resolve a hazard of the player's making.
- Only bodily skills mark an injured part as trained. Studying Tactics with a head wound marked it before, which risked worsening the wound. Field practice after a mission day never marks one either.
- A narrator's crash, or any narrator hazard on a trip, is refused. The travel rules roll their own (a blockade's fire, a misjump) and apply them.

## 10. Injuries (D-676)

- **XP.** A skill a wound rests gets no XP from another session's spill: secondary credit, or the fundamentals or specialty transfer. So it drops out of the preview's projection. A session the player chose on that skill keeps its XP (the risk of worsening the wound stays).
- **Warning.** A severe-or-worse wound always shows its warning in the routine preview.
- **Fit for duty.** False while a severe-or-worse wound is unhealed. Before, it counted as healed enough at 75%, so the duty line read "Fit for duty" and missions came.
- **Wording.** "(training-routines §6)" is gone from the routine notes.

## 11. Young Padawans and the tempo (D-677)

- **Under 16 by species training age**, a Padawan serves only alongside the master: no granted command and no charge of a sector. I applied this in every era, the Clone Wars too, as written. Ahsoka commanded at 14 in Legends, so say if the Clone Wars should keep their Padawan Commanders.
- **At most one "sent straight on" in a row**, then the normal gap.
- **Days off at the front:**

Measured with npm run missions (20 seeds a cell, 3,661 BBY): 10th / median / 90th percentile days between missions at the forward base.

| Cell | Days off at the front | m9-release |
| --- | --- | --- |
| Padawan | 3 / 4 / 5 (n 330) | - |
| Knight | 3 / 4 / 5 (n 387) | 3 / 4 / 5 |
| Consular Knight | 3 / 4 / 5 (n 682) | 3 / 4 / 8 |
| Powerful Knight | 3 / 4 / 5 (n 410) | - |
| Master | 3 / 5 / 6 (n 419) | 3 / 5 / 6 |

The one-chain limit didn't change the front days. In the cells that chain, the powerful Knight now has 11 chains a year (3-22) and the Master 12 (3-20).

## 12. Narration grants (D-680)

The narrator can record gear: the trade event's `dir: issue` (a quartermaster or the Order) or `buy`. A sentence that has the character issued, given, salvaging, looting or picking up gear with no such event in the reply is now caught (`gearGranted`): retried, then cut. The narrator's rules say so, and that nothing is taken after a job or a fight. A datapad handed over is reading, not an item.

## 13. Threads and NPCs (D-681)

**Causes** (found by the subagent):
- No code path ever closed a mission's thread. entities.config says the story resolves threads.
- `topOpenThread` and the world roll's thread event kept finding a finished mission's thread.
- `rollWorldEvent` and the summons chose from every active NPC in the campaign.

**Now:**
- A mission's thread closes with the mission: resolved on a success, failed otherwise. A follow-up keeps it; another front or a recall closes the old one.
- Skip events and summonses use only people at the character's location (`selectNpcHere`).

## 14. The daily limit (D-683)

- A daily-limit 429 gets one more try on the same model after 10 s.
- A second 429 is final: the model is marked exhausted and today's counter is set to its limit, so the meter agrees with Google.
- A big moment's stronger model still goes to the main model at once, with its counter filled the same way.

## 15. Enemies by place and era (D-682)

- A battle type goes only to a front of the war this year (the front list, dated from the world events):
  - posted: the posting's base;
  - otherwise: a front of the side;
  - with no front this year: the mission becomes an investigation.
- The war's soldiers fight only on its fronts. Elsewhere a mission meets hirelings ("thugs"). There is no spy or agent minion kind, so a strike in Coruscant's underlevels in 3,661 BBY meets thugs.
- Before the Sacking (3,653 BBY) Coruscant is not a front: no Sith fleet action there and no Sith troopers in its underlevels.
- **Not covered:** a narrator who proposes a Sith fleet at Coruscant through `combatStarted` is not yet checked against the fronts. Say if you want that too.
