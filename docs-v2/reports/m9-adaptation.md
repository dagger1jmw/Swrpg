# m9-adaptation: adaptation both ways, lasting familiarity, every modifier shown, the form plan at promotion, the Sith stand-in master

Jared, 2 Dec 2026. Decision: D-708. Source: a playtest spar (Jared against Joran, Day 1 of Month 1, 3,661 BBY) lost 21 of 27 exchanges late; Joran's "adapted to strike" +3 never faded and was visible only in the engine log, and the roll line folded fatigue into "+2.4 level".

## What changed

**A. Every term named.** A roll keeps its level bonus as named terms (`BasicRoll.levelTerms`): the base level, then each factor folded into the effective level, split in turn so the terms add up to it exactly (`levelTermsOf`). Duels: level, the style's bonus, off hand, wounds, lasting injuries, rust, Spent, fatigue (`fighterLevelTerms`). Checks: level, wounds, lasting injuries (now apart from wounds), rust, Spent, fatigue (`effectiveLevelTerms`). Combat Force actions: level and the combat-integration cut. The duel card, the check card and the narrator's check line print every term with its source: `d20 9 + level 2.5 - fatigue 0.2 + aggressive stance 1 + adapted to strikes 2 + read Joran's Shii-Cho 1 = 15.3`. Old records with no terms show one "level" term. Test: every roll in long fights, spars, checks and Force actions sums its listed terms to its total.

**B. Pattern adaptation fades.** Each typed step of another pattern takes one use off every other pattern's count (a stance fades nothing); a new bout of a spar halves every count; the +3 cap stays. The roll names it in words ("adapted to strikes").

**C. Two-way reads.** Every duelist (never a minion) reads the opponent's Form or style: +1 per 4 exchanges faced, smooth, capped at +2, on all their rolls against that opponent. Force Sense or Tactics speeds it (x(1 + the better / 100)). It fades by one exchange per exchange for every other style of the same opponent, and halves at a new bout. It runs inside the duel engine, so NPC-against-NPC duels the engine runs (holds) read the same way. Named on the roll: "read Joran's Shii-Cho".

**D. Lasting familiarity.** Each named NPC keeps, with the NPC record, the exchanges each side faced against each Form or style of the other (`familiarity.knowsYou`, `familiarity.youKnow`; event `familiarityRecorded` at every fight's end). A fight starts each side's read at 2 x (1 - exp(-exchanges / 100)) for every Form already seen, and that is its floor for the fight; a Form never shown starts at 0. The record halves every 2 years without meeting. NPC pairs keep no lasting record (their fights are not persisted). The People card shows it ("knows your Soresu well; you know Joran's Shii-Cho a little").

**E. The fight's Tactics card.** Under the track, "Tactics: reads": "Joran is reading your strikes (+3)", "Joran is reading your Soresu (+1.2; began the fight at +0.8 from earlier fights)", a Form of yours they know but you are not using, and "You're reading Joran's Shii-Cho (+1)".

**G. The form plan at promotion (m9-formplan).** Failing test first (`tests/m9/formPlanPromotion.test.ts`): an Initiate who saved Soresu 2 h, Ataru 1 h kept Shii-Cho as main form after `padawanChosen` and `rankSet`. Now every promotion from Initiate or acolyte to Padawan or apprentice emits `formPlanApplied`: the plan's largest form is the main form and the next the second, before any Padawan training, so the D-460 specialty transfer goes to it. No saved plan: nothing changes. The Character card shows "Main form from Padawan: Soresu" beside "Training now".

**H. The Sith stand-in master.** A Sith apprentice created at that rank gets a master at creation: a canon Sith Lord of the date's Sith order (the character's side), on the board, not the Emperor, his Wrath or a Dark Councilor, with no canon apprentice then, 25+ in training years, the character's archetype first, seeded by the campaign; introduced, linked to the canon record, set, at the side. With none free, a generated Lord of the order (the generator's count rule keeps it under 19,000). Marked a stand-in (`ranks.masterStandIn`) until Sith apprentice selection is designed (backlog); the Rank card says so, and missions show "With you" (the mission master).

## Balance (F16)

Runs on 20 seeds as always; parallel across cores.

| Gate | Before | After |
|---|---|---|
| npm test | 2,769 green | 2,791 green (133 s) |
| npm run test:all (lifetime gates) | 2,831 green | 2,853 green (1,346 s); no gate moved |
| npm run sweep | 121 green (2,975 s, baseline re-run on 43f697c) | 122 green (2,364 s); no broken behaviour |

Duel win rates of the scripted player against named opponents, pooled over every pattern at each skill gap (combat sweep; about 60-470 fights a gap):

| Gap | -60 | -50 | -40 | -30 | -20 | -10 | 0 | +10 | +20 | +30 | +40 | +50 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Before | 100.0 | 93.3 | 91.5 | 81.0 | 73.7 | 53.6 | 39.6 | 26.1 | 10.0 | 14.1 | 2.9 | 3.6 |
| After | 100.0 | 95.8 | 89.6 | 83.3 | 75.8 | 59.8 | 43.6 | 27.8 | 13.3 | 19.0 | 4.5 | 3.5 |

The sweep's fights are one-off, so lasting familiarity does not reach them; the in-fight reads do. The player gains 2 to 6 points at most gaps, each within about 1.5 standard errors of a cell, but the same direction nearly everywhere: the test characters read faster than generated opponents of the same form level (their Force Sense and Tactics are higher), so their read reaches +2 sooner. Between fighters who read at the same speed the reads cancel: the D-268 withdrawal report is unchanged (20.6% of won duels). The minion tables are unchanged in kind (minions are not read). No tier gate moved. Nothing tuned.

Rivalry (`tests/sweep/rivalry.test.ts`): two equal fighters (level 40, Force Sense 40), ten training-saber sessions a week apart with familiarity carried, A in Ataru in the 10th against B's Shii-Cho; 20 seeds x 100 dice streams of the 10th session. A's share of decided bouts: switch (Soresu in sessions 1-9, so B has never seen A's Ataru) 55.2%; no switch (Ataru all ten) 48.8%; one-off 48.8%. **The switch's edge: +6.4 points.** Without a switch, familiarity is symmetric and cancels (the same as a one-off).

## Open

- Sith apprentice selection (the stand-in master stays until it is designed).
- Familiarity between NPC pairs is not kept (their fights are not persisted).
- The read numbers (4 exchanges a point, cap 2, speed, k 100, half-life 2 years) and the fade numbers are invented, to tune.
