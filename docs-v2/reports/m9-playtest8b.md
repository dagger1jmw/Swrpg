# m9-playtest8b: display, checker, small items and rulings on m9-playtest8 (Jared, 4 Dec 2026)

Follows docs-v2/reports/m9-playtest8.md. Decision D-720. Specs amended: rolls.md, force-techniques.md (applications by name), character-creation.md section 3.

## Results

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 2,951 green (120 s) |
| npm run test:all | 3,013 green (1,408 s, run alone) |
| npm run sweep | 122 green (3,020 s, run alone); no broken behaviour; D-268 withdrawal 20.6% |
| Duel rates vs D-718 | Padawan rows (alone again) within 2.1 points at every gap; everyone else exactly as m9-playtest8 (this build moved none of them) |

All run from PowerShell.

- **New tests:** tests/m9/playtest8b.test.ts, 23 tests. With src/ stashed back to f6feb16, 22 fail; the 23rd is the guard that the real severing catch still fires.
- **Tests changed for intended changes:** cards.test.ts (a wound's Vitality on the headline; a cancelled stance shown at 0), narrationCheck.test.ts (the block's "moderate wound (-10 vitality)"), jump.test.ts (its thread is progressed once, so it stays live: an ignored minor thread now lapses).

## 1. Roll display

- **Terms add up.** Each term is shown to a tenth; the tenths rounding lost or gained go to the terms rounding moved furthest (largest remainder). The total stays the true total to a tenth, so "9.5 = 9.6" can't happen.
- **Force resistance** reads "Force Control" (and a mind power's resistance "Willpower", a dodge "Agility", a saber's deflection its form). The cause: the resisting rolls had no named level term, so they fell back to "level". A disengage's opposed roll and a feint's resistance are named too.
- **Mission stage rolls** list their terms in the log line.
- **The stance.** A build-up roll counts the stance's +1 attack and −1 defense together, and the merge dropped terms netting to 0. That's why aggressive vanished from spar rolls (mostly build-ups) and only some lethal exchanges. It now shows as "± aggressive stance (+1 and −1 cancel) 0". The stance wasn't reset between bouts.

## 2. Floors

A floor stat under its floor shows "30 (floor; trained 18.4)", and its bar and XP line show the trained XP against the floor's XP.

## 3. Sith card and the reflex toggle

- **The card** is titled by the character's side: The Jedi Order, The Sith Empire or The Sith.
- **The reflex.** Created Sith Lords have a barrier strength of 34 to 36, so the toggle shows. A Sith apprentice at 16 has 12.7 (a Jedi Padawan 21.8), under the 25 the reflex needs, so the toggle was hidden with no reason. It's now shown disabled: "not yet: automatic from barrier strength 25 (yours 12.7); until then, raise it on purpose". The playtest's Sith was most likely below 25.

## 4. Checker false positives

- **hitNotInLog:** "a flurry of strikes toward your torso" read "strikes … your torso" as a hit. A hit verb after "of/a/the/his…", or aimed "toward/at", is no longer a hit.
- **slipNoHazard:**
  - A natural 1 (now also a Force roll's) explains losing balance or footing as well as a stumble or misstep. Slips, trips and faltering footing on something still fire (D-269's tests stand).
  - A grip "on the Force / the barrier / it" isn't the hand's.
  - A held barrier or bubble explains the attacker reeling back from it.
- **spanWrong:** couldn't reproduce at 31 days. The check fires only when under 7 days are counted, so the live report probably counted fewer. Two fixes:
  - A span just after a healing verb ("mend slowly over the weeks") is the wound's course.
  - The span is now wrong only if it's wrong for every count the day check accepts (days done, training plus rest, days asked when run to the end, the clock's span).
- **mechanicalTerms:** the quoted part alone doesn't trip any term. The only rule that could in a two-saber fight is "steel", so steel now needs blade words in the sentence and never fires on "steel pillar/wall/door…". My reading of the item; the full sentence wasn't available.
- The real catch stands: a severing with no severing in the log.

## 5. Small items

- **Ignored minor threads lapse.** A thread with a short fuse (the "today" or "days" hint) and no progress note since it opened closes at its deadline as failed ("lapsed: left alone past its deadline"), with no notice and no stop. Any progress keeps it live.
- **"Skip until the Trials open"** that reaches the Trials is reached: no "Resume the skip … (12 days left)", and the card reads "Reached on …".
- **Header location.**
  - The player's own words now move them to a local place they name ("I go to the lower levels…", "Dex's Diner", "Level 1313"), before any fight starts, under the nearest building or world.
  - Also, an Initiate's move to a place whose region is the home world ("the lower levels", region Coruscant) was refused as off the home base; it's now allowed.
  - For a Padawan the narrator's move was already accepted, so the live gap was a move the narrator never sent.
- **Wound labels.** There's now one label (`woundLabel`): the duty line said "mortal" for a stabilized wound. There's also one text for a wounding hit with its Vitality: "critical wound to the left arm (-6 vitality)", or "(Vitality untouched)". Wounds and Vitality stay apart by design (health.md section 3), so 70/76 after a critical wound is right; the line now says why.
- **A new Knight's standing 5.** Standing is 50% the skill percentile among the same rank and age, 30% deeds and 20% senior relationships. A created Knight has no deeds or relationships yet. The test start has no talents, against a population with the Order's talent rolls, so it sits near the 10th percentile: 5.
  - One real bug: every rank was measured against Guardians, so a Consular Knight read 0. Knights and Masters are now measured among their own archetype; Initiates and Padawans are unchanged, since selection is tuned on them.
  - The rest is the formula; see For you.
- **Stated weapons.** "Gang enforcers with blaster rifles" now arms the narrator's minion group with the player's weapon (`pendingMinionsArmed`). The player's own ("with my pistol") never counts.
- **Stray log lines:**
  - Droid words when the player owns no droid are someone else's droid: nothing is recorded and nothing is rejected.
  - A ground battle's weather is plain words up to 120 characters, read by word ("heavy rain and fog" is fog). Before, more than 20 characters refused the whole battle.
- **Field XP** credits the skill the player fought with: their personal fight's form in this battle once there was one, else the best by performance. The front's own level reads the same skill. Before, XP went to the best by level, so Soresu got it after a Makashi fight.
- **Whose action.** A clause with a third-person subject and no "I", or aimed "at me", is someone else's. An intent Force step only such a clause names is dropped. "The Force slams him back" stays the player's.

## 6. Lightning for a Sith Inquisitor apprentice

Under the old rule, "known at creation" (80 h, Lightning being complex) came about 2.5 years after Force Output reached 20, at Force Output about 26 to 28 depending on age: an untalented apprentice was known at 19 (FO 25.9, 85 h), an Output-talented one at 18 still learning (FO 27.0, 77 h). The playtest's 68% at FO 26 fits.

Now an Inquisitor apprentice (player characters) starts with Lightning known when all three hold:
- the count is at least the ordinary count (no Force talent);
- Force Output is at least an average apprentice's of the same age (no talents, default focus);
- Force Output is at least 20, Lightning's opening.

Otherwise it stays as the curriculum left it.

| Untalented | Age 16 | Age 17 |
|---|---|---|
| Force Output | 19.0 | 21.5 |
| Lightning | learning (under 20) | known |

An Output-talented apprentice at 16 (FO 21.6) is known.

## 7. Rulings

- **a. The master's help** stays at +2 an ally, +4 at most. The sweep's Padawan now fights with the master away (put on another world). The extra row "duel padawan16+master" keeps the master present:

| Gap | D-718 (alone) | Padawan alone now | Padawan with master |
|---|---|---|---|
| −10 | 65.0 | 66.7 | 78.3 |
| +10 | 28.9 | 30.0 | 55.0 |
| +20 | 13.3 | 15.0 | 26.6 |
| +40 | 3.3 | 3.3 | 6.7 |
| +50 | 5.0 | 4.2 | 5.0 |

  Without heavyForce, the Padawan alone is within 2.1 at every gap.

- **b. Area applications.**
  - **What they do now.** Force Wave, Blast, Burst, Wind, Bellow, Shockwave, Scream, Repulse, Destruction and Chain Lightning reach every engaged foe when more than one is engaged, each foe rolling its own resistance or dodge. A wave throws each foe it beats: an impact of severity 1 (Repulse and Destruction 2), on top of the Push's opening on the target. Chain Lightning strikes each with Lightning's damage. In a duel they act on the one foe as before.
  - **Cost (invented, to tune):** load × (1 + 0.3 per foe past the first, to 6 foes), so 2.5× against six.
  - **Before and after.** The existing D-158 and Consular rows use no application, so they're unchanged (Knight at 50, every group and pattern, identical to m9-playtest8). New rows on the same seeds: Force Wave every other turn ("wave") against the same cadence with a plain Push ("wavePush", which is how D-719 resolved a Force Wave).

| Knight 50 (win / wounded %) | wavePush | wave |
|---|---|---|
| 10 B1 | 100 / 0.0 | 100 / 0.7 |
| 6 troopers | 100 / 2.3 | 100 / 1.7 |
| 6 elites | 98.3 / 14.0 | 99.0 / 7.7 |
| 4 Mandalorians | 94.0 / 11.7 | 92.0 / 8.3 |
| 6 B2 | 100 / 1.0 | 100 / 1.0 |
| 4 droidekas | 100 / 0.3 | 100 / 2.3 |

| Consular 50 (win / wounded %) | wavePush | wave |
|---|---|---|
| 10 B1 | 100 / 0.7 | 97.3 / 2.3 |
| 6 troopers | 97.3 / 17.0 | 96.0 / 11.3 |
| 6 elites | 88.7 / 39.0 | 79.7 / 35.7 |
| 4 Mandalorians | 83.3 / 35.7 | 82.7 / 31.3 |
| 6 B2 | 99.7 / 5.3 | 99.3 / 8.7 |
| 4 droidekas | 99.0 / 7.0 | 98.7 / 7.0 |

  - **What the rows show.**
    - The waves reached a group 21,260 times for the Knight and 25,441 for the Consular at 50.
    - Fewer wounds against elites and Mandalorians.
    - At these numbers the cost outweighs a severity-1 impact for the Consular against elites (−9.0). Nothing tuned.
    - The Consular at 30 doesn't have Force Wave open (Telekinesis under 35), so its "wave" rows are a refused turn every other turn, not an area measurement.
  - Shield mattered in 23.5% of duels and 14.1% of squad fights; the squad figure now pools the new area rows (10.7% on the old set).

- **c. Accepted as built:** the training saber's 20 Vitality, and the dark deed's 10 standing once a fight.

## For you

- **Area cost and impact** are invented. At 0.3 a foe and severity 1, Force Wave helps the Knight a little and costs the Consular 9 points against elites. Lower the cost, raise the impact, or keep it?
- **A created Knight's standing (5)** is the formula with no deeds, relationships or talents. Should a created Knight or Master bring assumed deeds from a life before play?
- **Padawan Consulars** are still measured among Guardians (selection and the Padawan record are tuned on that). Extend the archetype population to Padawans?
- **Duel rates:** everyone but the Padawan is unchanged from m9-playtest8, so the one −4.0 at gap +20 without heavyForce (2 of 50 fights; −3.1 across all patterns) is D-719's, already reported.
