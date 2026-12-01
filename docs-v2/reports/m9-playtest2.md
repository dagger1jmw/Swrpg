# m9-playtest2: fixes from the first Chrome play-through (Jared, 30 Nov 2026)

Source: Fable's play-through in desktop Chrome on 8406526 (Initiate at 7 in 3,661 BBY to Padawan under Master Oor at 10; 30 narrator turns). Decisions D-634 to D-648 (decisions.md, 2026-11-30). Tests: tests/m9/playtest2.test.ts (30, one block per item).

## Results

- npm test: 2,547 of 2,547 green (89 s).
- typecheck and lint: clean.
- test:all (1,333 s): 2,608 of 2,609. The one failure was the lifetime harness's bookkeeping: it logged a transfer's age at its last session, so with the 20-hour ramp the Average's survey forms read 10.67 against "before 10.2". The harness now keeps the ramp's first session (tests/support/lifetime.ts); tests/lifetime/average.test.ts re-run: 8 of 8 (111 s). The rank ages, the Padawan curve and every other lifetime check passed on the full run.

## The root cause found on the way (D-648)

No code ever read a feature's `promptSection`. The DUTY, RANK, HOME DAY, MISSION, POSTING, COMMAND, SUMMONS, THE GATHERING, THE CRYSTAL, THE APPRENTICE TOURNAMENT, THE CORPS ENCOUNTER, THE ABSENT MASTER, THE MASTER, TEMPER and PRIDE lines were written and unit-tested as functions since opt-2 and the Padawan path, but none of them reached the narrator. That is why the play's narrator invented the summons' content and never played the master's meeting: it was never told either. The STATE block now includes every feature's section through the registry, so a new feature's lines can't be missed again. The three sections context.ts already wrote itself (traits, tier beats, the world's rolled events) are not sent twice. **The narrator gets these rules for the first time, so live play will change in ways the fixture tests can't show.**

## Each item

| Item | Cause as found | What was done | Different from the brief |
| --- | --- | --- | --- |
| 1a summons content | The SUMMONS line never reached the narrator (D-648); answering it was a plain move | Answering it marks it answered; the narrator gets a fixed SCENE line; a narration that leaves it is retried once; the choice is gone | none |
| 1b promotion prose | Phrase lists only | The rank guard: a Flash-Lite yes/no check (new call type `guard`) on turns with a summons, a Council scene or a skip stop, for a rank with no missions; yes: rewritten once, then the sentences cut | It asks for the offending sentences with the yes, so they can be cut. It ran on 27 of 110 turns (24.5%) of a skip-heavy Initiate life: 22 summons turns (the stop and the answer), 5 skip stops |
| 1c summaries and Memory | The summary prompt had no rank state | A STATE line in the summary prompt; a contradicting summary is asked again once, then refused; a narrator fact that promotes is refused | "Memory" read as the chapter and arc summaries and the narrator's facts about the character |
| 1d visitor stops | The stop line was the kind's raw text ("Kalo arrives with urgent news") | The stop line is the coded content, the same words as the card | none |
| 2 Flash quota | Not reproducible without the live API. The router already marked a 429 parsed as daily; a 429 not parsed as daily surfaced as an error, and a timeout waited the full 25 s slow-call cap before the main model (the likely source of the waits) | Any 429 on a big moment's model goes to the main model at once; a daily one (now also read from the message alone) marks it until Pacific midnight; a model that answers clears its mark; the counter shows "limit reached"; the notice says "Flash's daily limit is used up (all devices share it); using Flash-Lite" | The 44 s waits can't be reproduced without the live API. Where two models share a short name the real ids stay (D-96) |
| 3 transfer over 20 h | As given | A 20 h ramp in play (`formRamp`) and in the NPC closed form; the skip card's fundamentals line; the week preview counts only that week's hours | The D-173 teacher gate reads the whole ramp's target (else a Knight could no longer start Shii-Cho alone). Measured timing below |
| 4 skip to the Trials | The span was to age 10, then a fixed year | The span is the Council of Reassignment's age; the skip stops on the Trials notice | none |
| 5 Trials played | Rank card buttons sent silent player events | A `scene` turn input: the engine applies and rolls the trial, the engine log shows the check, the result is a notice (a failure with its retake date), the narrator gets THE TRIAL line | A refused attempt makes no narrator call |
| 6 master bond | THE MASTER line existed but never reached the narrator (D-648) | The line says who chose and asks for the meeting until a narration names the master (retried once if not); the stop says "A master has chosen you: <name>" | none |
| 7 one lightsaber | The start kit gave every Jedi archetype its lightsaber, whatever the rank | By rank: an Initiate or acolyte has a training saber only; the built lightsaber replaces a plain issued one; old saves migrated | none |
| 8 spar once | A train intent for sparring ran a training session and the narrator started a spar on top | A spar request with a partner starts the code's spar only | none |
| 9 day spans | A10 read only day counts | Weeks, months, seasons and years are checked against the days done (over twice or under half: retried) | none |
| 10 off duty | It counted from the campaign start | From the latest of the last mission's end, the last arrival home and the rank's start | The daily mission roll still counts from the last mission's end (flagged below) |
| 11 false positives | Generic words (departure, assignment, sent, summon) | Military terms always; weak words only of the character; departure not on the player's own travel; "summon" only of a person or a place | Measured on the tests' recorded narration (no play transcript is in the repo): old 2 harmless of 213 sentences (0.9%), new 0; B8's real case 9 of 9 both |
| 12 reading a datapad | A study intent became a 1 h Academic study session | Reading something handed over: 10 minutes, no session, no XP | none |
| 13 routine lines | The give-back was folded into "Order"; the Padawan's 1 h meditation block (daily life, outside the budget) was counted as Order; a preview opened after wake ran six mornings | The give-back and daily life shown apart; Order plus locked over the budget warned; seven mornings; "tiredness 1.0" | none |
| 14 wording and display | Various | All the listed fixes (D-647); the family rule as a FAMILY line plus refusals of narrator-invented relatives | The finished spar's buttons show on the turn after the fight only |

## The Trials' timing (item 3; the opening age, the survey's own blocks)

| Character | Before | After |
| --- | --- | --- |
| Jared's playtest character, no priorities | 10.02 | 10.45 |
| Jared, Forms II-VI as priorities from 10 | 10.01 | 10.11 |
| Jared, Forms II-VI as priorities from 7 | 10.00 | 10.00 |
| The Average, no priorities | 11.32 | 11.32 |
| The Average, Forms II-VI as priorities from 10 | 11.28 | 11.28 |

The survey's blocks give each of Forms II-VI about 0.1 h a day (Form I keeps 75% of the saber block, D-460), so 20 hours take about 0.67 years (Shien and Djem So share a slot: about 1.33). Jared reaches 4 of Forms II-VI at 18 about 5 months after 10, not "about a month". The Average is unchanged because its gate is Shii-Cho 24 at 11.3, after the ramps end.

## For Jared

1. **The narrator now sees the duty, rank and Padawan-path lines (D-648).** This is the biggest change here and only fixture-tested. Worth a live session soon.
2. **The survey's hours.** "About a month" would need about 0.6 h a day per survey form. Options: (a) keep 20 h (about 5 months for Jared); (b) lower FORM_TRANSFER_HOURS to about 5 h (about a month); (c) give the survey more of the saber block. Not changed.
3. **The mission roll after a long time at home (D-644).** The card now counts from the rank's start or the arrival home, but the daily roll still counts from the last mission's end (or the campaign start). A Padawan long at home rolls at the hazard's top from day one. Should the roll read the same count?
4. **Found:** the Average with Forms II-VI as priorities from 7 never opens the Trials by 12 (Shii-Cho stays at 21 because the free hours leave the curriculum form), before and after this change.
5. Invented, to tune: FORM_TRANSFER_HOURS 20, the closed form's 2 h saber block, reading 10 minutes, the span check's factor of two, the guard's triggers and every phrase list.

## Tests corrected for a ruling (and why)

- Item 3 (the ramp): formTransfer (the first hour is 1/20; 20 hours give the whole transfer), niman (1/20), creation and curriculum (the survey forms reach the transfer about 0.67 years in, Shien and Djem So by 11.5), b12 (the week projects only that week's hours), b11 and fixTrials (the Trials open about 10.45 for this character; the day-by-day loop runs longer).
- Item 4: speciesAges (the skip's bound is the training age 13), playtestFixes A9 (5-6 years to the bound).
- Items 1d and 14: b07 and jump (the stop line is the coded content, "summons you to ..."), playtestFixes A6 (a place inside the Temple).
- Item 2: fallback and pipeline (the notices' new words; the guard list's line).
- The lifetime harness (tests/support/lifetime.ts): a transfer's age is its first session, its XP the ramp's sum.
