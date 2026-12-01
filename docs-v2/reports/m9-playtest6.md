# m9-playtest6: routed defeats, postings, start-as-Padawan, captivity (Jared, 1 Dec 2026)

Follows docs-v2/reports/m9-ships-gap2.md. Source: Fable's mission playtest on da91c11 (192 turns). Decision D-701. Specs amended: health.md (section 7), duty.md (absence).

## Results

- **typecheck and lint:** clean.
- **npm test:** 2,733 of 2,733 (114 s).
- **npm run test:all:** 2,795 of 2,795 (1,372 s), with the lifetime tests. Every lifetime gate holds.
- **npm run missions** (war-year Padawan only, 20 seeds): passed (45 s). The gaps are in item 7.
- **New tests:** 33, in tests/m9/playtest6.test.ts, playtest6Captivity.test.ts and playtest6Low.test.ts.
- **Repros.** Each item was reproduced as a failing test first. Run against da91c11 in a separate worktree, 32 of the 33 fail. The one that passes is a guard (a Padawan on the way to the posting is not summoned); the old code never summoned anyone who hadn't reported, so it passes there trivially. A few tests import helpers that only exist after the fix; for that run they were given the old behaviour (for example, a possessive that always adds "'s").
- **Tests changed for the intended changes:**

| File | Change |
| --- | --- |
| tests/m8/captivity.test.ts | No "released" end at the limit; the text is in second person |
| tests/engine/health.test.ts | Minor wounds heal over days, not overnight |
| tests/opt2/duty.test.ts | The home-day fixture is a mission taken up (item 7) |

## High

### 1. A routed defeat closes the stage

**Cause.** The narrator can open a ground battle itself (`groundBattlePlanned`). A battle opened that way at a battle stage was never linked to the stage. After the rout, the stage still offered "Take your place", so the battle was fought again.

**Now:**
- A battle the story opens at a battle stage is the stage's battle. It's linked while it runs and decides the stage when it ends.
- It must be of the stage's kind (ground or ship). A blockade run on the way in never counts.
- Once the stage has closed (won, lost or routed), the narrator can't open that battle again: "this mission's battle has been fought".

**Found on the way.** The battle history keeps the last 30 battles. The stage looked for its battle's record by the history's length, which stops growing at 30. After 30 battles, a won stage battle read as "the battle went on without you". The stage now reads the record of the battle that ended this turn.

### 2. A Padawan at creation has a master

- A Jedi created as a Padawan gets a master at creation.
- The pick uses the normal selection rules: the masters of the character's type near their field lean, ranked by fit and temperament, each rolling in turn. If none rolls, the best fit takes them.
- The master is introduced, set and at the Padawan's side, so the Order card shows them and missions show "With you".
- The rank's start day doesn't change.
- **Sith apprentices** created at that rank still start without a master. Say if they should get one too.

### 3. A posting never reported to

- The m9-playtest5 absence rule now also counts from the posting date when the Padawan never reports: a summons on day 3, a fetch on day 14, standing lost per day away.
- The days on the way to the base don't count. A trip there marks the posting as en route until the arrival day. Without that, a long trip (it can run as a skip) would have been stopped by the summons.
- On a return of their own, only the days actually spent away count.
- The Posting card's leave countdown pauses while away.
- **Summonses while posted.** A rolled summons names a duty of the posting at its base, for example "summons you to the command room of the forward base on Balmorra: a briefing on the enemy's movements". Away from the posting, the world roll sends no summons; the absence rule's summons is the only one.

## Medium

### 4. The outcome follows the stages

- Work finished after a stage closed as failed is **cut short**, never "done". Standing is 0, not +2.
- A battle lost on the last stage still fails the mission (as before).
- **Threads.** The narrator can no longer close the mission's own thread; the code closes it with the outcome. Threads has only "resolved" and "failed", so a cut-short mission shows "failed" there.
- **The end line** names the stage that failed: "was cut short (the battle failed)".

### 5. Captivity

- **No "let go".** At the 14-day limit the captors never simply release a prisoner. The outcomes, by weight:

| Outcome | Weight | Note |
| --- | --- | --- |
| Rescued | 0.4 | By the master if alive, else the Order or the character's side |
| Exchanged | 0.35 | A ransom (a debt) for someone with no side |
| Moved to a harder prison | 0.25 | Once only |

  The weights are invented: the old "released" weight became the rescue. With no one to come for them, the rescue weight goes to the ransom.
- **Cards.** The Order card has a "Held" row ("Prisoner of 4 Devaronian raiders (held 3 days)"), and the Health card's duty line reads "A prisoner of …".
- **Choices.** No trip, "head back" or "return to" choice while held, from the code or the narrator. The escape choices stay.
- **Wording.** Second person, naming who came: "Master Orren Vash came for you and broke you out", "you were exchanged for prisoners your side held". The narrator's CAPTIVE line says how a captivity can end, and that captors never let the character go.

### 6. Scenes and failed stage rolls

- **Scene ends.** The narrator's scene end is refused while a stage is open: a mission on site and undecided, a fight, or a battle.
- **The 30-turn chapter close** waits up to 10 more turns for the open stage to finish (invented).
- **Failed rolls told as successes.** A check stage rolled and failed this turn, but told as a success ("you reach the transport", "you make it out", "mission accomplished"), is caught as `stageFailedTold`: retried, then cut.
- **Fights are excluded** from that check: after a fight fled, "you escape" is true.

### 7. Tempo

- No home day after a mission that was never taken (given to someone else before setting out).
- **Measured** with npm run missions: war-year Padawan, 3,661 BBY, 20 seeds. Gaps between assignments, in days:

| | 10th | Median | 90th | n |
| --- | --- | --- | --- | --- |
| Before (front gaps only) | 3 | 4 | 5 | 576 |
| After, all gaps | 6 | 8 | 11 | 595 |
| After, front gaps | 6 | 8 | 10 | 573 |

- **Tuned.** The median was under 7, so a Padawan at the front now has its own roll (`MISSION_ROLL_FRONT_PADAWAN`: quiet 2 days, median 7, shape 4; invented).
- **Knights are unchanged.** They keep m9-release's 2–5 days at the front (D-556). This does split Padawans from that ruling, so say if you'd rather keep one cadence for everyone.
- **Temple days fell** from 157 to about 28 a year in this cell. That's item 3: the simulated Padawan is now fetched to the posting instead of staying at the Temple.

### 8. Wounds

- **Minor wounds** heal in 3 days at rest (invented). That's 1.5 days under medical care and about 14 hours in a bacta tank. They no longer vanish after a night's sleep.
- **This changes progression inputs.** Sparring accidents give minor wounds, and those now rest their skills for days. test:all (with the lifetime tests): 2,795 of 2,795 green, every lifetime gate held.
- **An evacuation is treatment.** The wounds are dressed for the trip (no bleeding, no infection), and the character is under medical care on arrival until the worst wound is healed.
- **The Temple's healers.** The narrator is told about the Halls of Healing when the character is wounded at the Temple. I put this in the STATE block, not the rules prompt, because the rules prompt is at its 5,000-token cap (the opt1 cap test failed when I tried it there).

## Checker

### 9. False positives and Earth months

- **"Over the past 16 days" on a 16-day jump.** I couldn't make the old checker flag it when the skip ran to its end: the day count already matches. It does flag a skip that stopped on its last day (the card reads "15 of 16 days"). The asked span now passes when the skip stopped on its last day. If the live case was something else, the sentence and the jump card would let me check.
- **Round counts.** A round count (a multiple of ten) within a tenth of a jump of 30 days or more passes, so "three hundred days" for 320 passes. "Two hundred" for 320 is still caught.
- **riteWrong** passes the masters choosing while the Council only convenes. "The Council has chosen you a master" is still caught.
- **Earth month names** are caught as `earthMonth`. "March" and "May" count only as dates ("the 3rd of May"), never the verbs. The Date line says "Month N". The month names aren't in the rules prompt, for the cap reason above.

## Low

**Item 10, wording:**

| Was | Now |
| --- | --- |
| "sent straight on on a follow-up" | "sent straight on to a follow-up" ("by an urgent recall" for a recall) |
| "a strike on Alderaan (Alderaan)" | "a strike on Alderaan": the world is added only when the title doesn't name it |
| "is failed" | "has failed" ("was cut short" for a cut-short mission) |
| "alongside no military unit (your master commands)" | "alongside your master": a Padawan with a master and no unit. Others read "with no military unit" |
| "ships's" | "ships'": possessives of names ending in s, in the battle lines |

**Item 11, the fleet screen:**
- **Numbering.** Each class is numbered once across a side. "3 frigates, two corvettes" both read as the Fury, so it was Fury 1–3 and Fury 1–2. It's Fury 1–5 now.
- **The bracket.** The map header cuts the side names to fit, never the brackets.
- **"Flagship falls"** is told once per flagship, by name, in the form "<side>'s flagship, <ship>, falls."
- **Sizes.** The narrator gets each class's kind and length ("Fury: a corvette, 100 m; describe each at its size, never larger").

**Items 12 to 16:**
- **12, duplicates.** Each complication is listed once on the card and in the narrator's line; the count that fails a mission still counts every setback. The routine preview merges its injury lines: the days' "injury: … rest" notes become one line, and the bad wounds share one line.
- **13, blade colour.** The fight reads the character's own lightsaber's colour from state. Before, it was the path's default.
- **14, world threads.** A thread's situation turns once per change. A thread that has had its turn waits until the story moves it on (a note after its turn was told). Before, one open thread was the only pick every time.
- **15, day labels.** A skip counts only days actually trained as training days. The rest are "days of rest", or "days held prisoner" for a captive. This is on the jump card and the narrator's line.
- **16, casualties.** Figures are drawn per battle, from the battle's own seed, within a quarter of the engine's count (invented).

**Not a bug** (as you said): the master who gave the crystal choosing the student, before Ruusan.
