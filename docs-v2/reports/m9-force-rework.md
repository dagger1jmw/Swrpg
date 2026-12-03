# m9-force-rework: disciplines, technique steps and applications

Jared, 3 Dec 2026. Decision: D-709. Spec: `docs-v2/spec/force-techniques.md`. Answers `docs-v2/reports/m9-force-audit.md`.

## Gates

| Gate | m9-adaptation | m9-force-rework |
|---|---|---|
| npm run typecheck, npm run lint | clean | clean |
| npm test | 2,791 green (133 s) | 2,817 green, 1 timeout (164 s) |
| npm run test:all (lifetime gates) | 2,853 green (1,346 s) | 2,879 green, 1 timeout (1,591 s); every lifetime gate passes |
| npm run sweep | 122 green (2,364 s) | 122 green (6,282 s, run alongside test:all); no broken behaviour |
| Pooled duel win rates (report) | section 4 | 2-9 points lower at most gaps (section 4) |

**The timeouts are not assertions, and base fails them too.** Two tests sit close to Vitest's 5 s per-test limit on this machine today: montagePipeline "a significant world event stops the montage early" and formTransfer "dropping Shii-Cho never removes XP". Base (5f57736) took 157-168 s for `npm test` today against 133 s at m9-adaptation. Run alone, both are as fast as on base (1.31 s against 1.41 s; 1.73 s against 1.61 s). Under `npm test`'s 8 workers, base fails the same two (5.49 s and 5.29 s). The first version of the rework was about 25% slower on the day loop: the Initiate population runs creation for every generated peer, and the curriculum integral built a split at every step. Fixed: each phase's hours are summed and split once, and the population skips the kit (`noForceKit`; it reads forms and core levels only). It is now within noise of base. Runtime note: these runs and the sweep ran on a loaded machine, about 20% slower than the m9-adaptation runs on base too.

## Headline findings

1. **The rework does what the brief asks.** Force abilities grow with the core stats on the routine. They can be learned in play from a source. The kits gain Barrier, Pull, Grip, Precognition, Tutaminis (Consular) and Lightning (both Sith). Canon fallbacks read the sheet's own core stats. Force Sense and Force Output now feed the disciplines.
2. **Generated Jedi have Force Output 0 at every age.** No Jedi routine trains it. Under the brief's weights, Telekinesis is 0.6 x Force Control and Energy is 0.4 x Force Control for every generated Jedi. Combined with the steps the curriculum reaches (practised at best by Knighthood), a Guardian Knight's Telekinesis and Push fall from 43.2 and 36.6 to 23.5, and his kit at 70 tops out near 34-48. Canon Jedi sheets carry Force Output (Kao Cen Darach 82), so canon figures are not affected. This is the weights' consequence, not a bug. Nothing was tuned (open question 3).
3. **Kits now grow with the core stats:**

| Measure | Before | After |
|---|---|---|
| Guardian's Telekinesis, 30 to 70 on the day loop | flat at 43.2 | 23.5 to 33.8 |
| Guardian's Mind Trick, 30 to 70 | flat at 26.9 | 33.6 to 47.7 |
| Inquisitor's Telekinesis, 30 to 70 | flat at 37.7 | 35.9 to 64.2 |

4. **The Inquisitor's core stats on the loop moved.** It now knows Lightning from the academy, and its default fill drills Lightning. Before, the drill was refused because Lightning was unknown. That drill's secondaries add Force Control and Willpower:

| Inquisitor at 70, day loop | Before | After |
|---|---|---|
| Force Control | 58.8 | 63.0 |
| Willpower | 85.5 | 100.8 |

The Guardian's core stats are unchanged to the decimal at every decade.
5. **A pre-existing bug, fixed at its root.** A spar's taunt count was lost when a second bout started (`afterBout` built the next bout without `tauntsA`). The D-616 round stats then missed taunts. The rework exposed it by changing one tournament fight's bout count.
6. **Counts.** The brief says 22 bases, 166 applications and 44 separate techniques; its list names 23 bases. The sorted inventory was not in the repo, so I sorted 155 applications from force-catalog-m6 (key placements as the brief gives them). There are 44 separate techniques and 9 drops. A diff against Jared's inventory will show the 11 missing applications.

## 1. The audit's Guardian, 30 to 70 on the real day loop

`createCampaign` (Average Human Guardian Knight at 30, no test mark), `advanceByRoutine` in 30-day montage jumps on the default routine. Same harness on the base commit (5f57736) for "before".

| Age | FC / FS / FO / WP | Telekinesis disc. | Self | Mind | Telekinesis (Move Object) | Push | Speed | Jump | Mind Trick | Barrier | Choke (dark use) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 30 | 49.0 / 47.6 / 0 / 68.6 | 29.4 | 39.2 | 56.0 | 23.5 | 23.5 | 23.5 | 31.4 | 33.6 | 23.5 | 17.7 |
| 40 | 54.7 / 52.8 / 0 / 79.6 | 32.8 | 43.8 | 63.5 | 26.3 | 26.3 | 26.3 | 35.0 | 38.1 | 26.3 | 19.7 |
| 50 | 59.8 / 57.5 / 0 / 88.6 | 35.9 | 47.8 | 69.9 | 28.7 | 28.7 | 28.7 | 38.2 | 42.0 | 28.7 | 21.5 |
| 60 | 65.9 / 63.6 / 0 / 93.4 | 39.5 | 52.7 | 75.5 | 31.6 | 31.6 | 31.6 | 42.2 | 45.3 | 31.6 | 23.7 |
| 70 | 70.5 / 68.3 / 0 / 96.5 | 42.3 | 56.4 | 79.6 | 33.8 | 33.8 | 33.8 | 45.1 | 47.7 | 33.8 | 25.4 |
| Before (all ages) | same core | | | | 43.2 | 36.6 | 33.0 | 31.1 | 26.9 | 0 | 0 |

Steps at 30 (closed form; the loop adds nothing without practice in the routine):

| Step | Techniques |
|---|---|
| practised | Move Object 547 h, Push 410 h, Jump 273 h |
| known | Life Sense 137 h, Pull, Grip, Speed, Enhance Attribute and Control Pain 153 h each, Mind Trick 77 h |
| learning | Precognition 77 h, Heal Self 77 h (both Complex, which needs 80 h for known) |

The steps do not move from 30 to 70: a Knight's routine has no technique practice, and the Guardian's fill drills no ability.

The Inquisitor on the same harness:

| Age | FC / FO / WP | Telekinesis | Mind Trick | Choke | Lightning hours |
|---|---|---|---|---|---|
| 30 | 42.8 / 47.9 / 61.4 | 35.9 | 39.7 | 26.9 | 302 |
| 50 | 52.4 / 78.0 / 90.1 | 50.1 | 53.3 | 37.6 | 2,430 |
| 70 | 63.0 / 106.2 / 100.8 | 64.2 | 61.8 | 48.2 | 3,734 (specialist) |

Before, the Inquisitor was flat at Telekinesis 37.7, Mind Trick 27.2 and Choke 28.8, with no Lightning at any age.

Runtime: 3 min 47 s (after), 3 min 30 s (before; both archetypes in one run each).

## 2. Battle kits at 30, 50 and 70 (closed form)

`computeCreation`: Average Human, Average count, default focus, story exception on. Jedi are Knights at 30 and Masters at 50 and 70; Sith are Lords. Before = the audit's §3.

| Archetype | Age | Telekinesis | Push | Speed | Jump | Mind Trick | Barrier | Choke | Lightning | Tutaminis | Heal Self / Others |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Guardian | 30 | 43.2 → 23.5 | 36.6 → 23.5 | 33.0 → 23.5 | 31.1 → 31.4 | 26.9 → 33.6 | 0 → 23.5 | – | 0 | 0 | 0 |
|  | 50 | 53.1 → 28.9 | 45.0 → 28.9 | 40.6 → 28.9 | 38.2 → 38.6 | 33.1 → 42.6 | 0 → 28.9 | – | 0 | 0 | 0 |
|  | 70 | 61.4 → 33.5 | 52.1 → 33.5 | 46.9 → 33.5 | 44.2 → 44.6 | 38.3 → 50.3 | 0 → 33.5 | – | 0 | 0 | 0 |
| Consular | 30 | 38.9 → 21.2 | 33.0 → 21.2 | 0 → 21.2 | 28.0 → 28.3 | 31.4 → 32.5 | 28.0 → 21.2 | – | 0 | 0 → 10.6 | 0 → 26.9 / 26.9 |
|  | 50 | 40.7 → 22.2 | 34.5 → 22.2 | 0 → 22.2 | 29.3 → 29.6 | 32.8 → 39.8 | 29.3 → 22.2 | – | 0 | 0 → 11.1 | 0 → 29.7 / 29.7 |
|  | 70 | 42.4 → 23.1 | 35.9 → 23.1 | 0 → 23.1 | 30.5 → 30.8 | 34.2 → 46.2 | 30.5 → 23.1 | – | 0 | 0 → 11.5 | 0 → 32.1 / 32.1 |
| Sentinel | 30 | 42.0 → 22.9 | 35.6 → 22.9 | 26.2 → 22.9 | 30.2 → 22.9 | 33.9 → 33.3 | 0 → 22.9 | – | 0 | 0 | 0 → 28.5 / 0 |
|  | 50 | 49.5 → 27.0 | 42.0 → 27.0 | 30.9 → 27.0 | 35.7 → 27.0 | 40.0 → 41.8 | 0 → 27.0 | – | 0 | 0 | 0 → 34.3 / 0 |
|  | 70 | 56.0 → 30.5 | 47.5 → 30.5 | 34.9 → 30.5 | 40.3 → 30.5 | 45.2 → 49.1 | 0 → 30.5 | – | 0 | 0 | 0 → 39.2 / 0 |
| Sith Warrior | 30 | 36.9 → 32.5 | 31.3 → 32.5 | 28.2 → 24.4 | 26.6 → 32.5 | – | 0 → 32.5 | 28.2 → 24.4 | 0 → 24.4 | 0 | 0 |
|  | 50 | 41.2 → 39.4 | 34.9 → 39.4 | 31.5 → 28.4 | 29.6 → 37.9 | – | 0 → 39.4 | 31.5 → 29.6 | 0 → 30.7 | 0 | 0 |
|  | 70 | 44.9 → 45.1 | 38.1 → 45.1 | 34.3 → 31.9 | 32.3 → 42.5 | – | 0 → 45.1 | 34.3 → 33.8 | 0 → 35.8 | 0 | 0 |
| Sith Inquisitor | 30 | 37.7 → 35.2 | 32.0 → 35.2 | 0 → 25.6 | 27.2 → 25.6 | 27.2 → 38.6 | 0 → 35.2 | 28.8 → 26.4 | 0 → 27.2 | 0 | 0 |
|  | 50 | 44.8 → 49.5 | 38.0 → 49.5 | 0 → 33.4 | 32.2 → 33.4 | 32.2 → 47.3 | 0 → 49.5 | 34.2 → 37.1 | 0 → 40.8 | 0 | 0 |
|  | 70 | 50.8 → 60.3 | 43.1 → 60.3 | 0 → 39.6 | 36.5 → 39.6 | 36.5 → 54.8 | 0 → 60.3 | 38.8 → 45.2 | 0 → 50.8 | 0 | 0 |

Before → after. A Jedi player who knows Grip can also choke a person, a dark use. The player's own creation shows it (Guardian 17.7 at 30); generated Jedi NPCs never take it. The Consular's Barrier is lower than before: its old 0.45 share on Force Control was more than Push at practised on a Force Output of 0. Every Jedi line now has Barrier, and both Sith lines have Lightning.

## 3. Canon sheets against the derived values

**Unlisted powers.** These are now derived from the sheet's own core stats at "practised", and never fall under the generator's line:

| Figure | Before | After |
|---|---|---|
| Kao Cen Darach (Force Control 84, Force Output 82), Push | 44.9 | 66.6 |
| Kao Cen Darach, Telekinesis | 52.9 | 66.6 |
| Kao Cen Darach, Speed and Jump | 40.5 / 38.1 | 66.9 / 66.9 |
| Kao Cen Darach, Mind Trick | 33.0 | 67.8 |
| Kao Cen Darach, Barrier | 0 | 66.6 |
| Vitiate (Force Control 130, Force Output 130), Choke | 33.6 | 104.0 |
| Vitiate, Mind Trick | 30.8 | 103.7 |
| Vitiate, Barrier | 0 | 104.0 |
| Darth Zash, Choke | 34.1 | 65.6 |
| Ngani Zho, Push | 35.0 | 60.2 |

**Listed powers.** The 41 complete sheets with Force Control, each listed power's sheet value over its derived value at "practised":

| Ability | Sheets | Median sheet / derived (range) | Implied step factor |
|---|---|---|---|
| Speed | 31 | 0.83 (0.75-1.07) | 0.67 |
| Telekinesis | 30 | 1.18 (1.09-1.26) | 0.94 |
| Lightning | 20 | 1.19 (0.97-1.27) | 0.95 |
| Push | 19 | 0.95 (0.83-1.20) | 0.76 |
| Barrier | 10 | 1.13 (0.91-1.27) | 0.90 |
| Battle Meditation | 8 | 1.18 (1.12-1.35) | 0.94 |
| Absorb (Tutaminis) | 7 | 0.87 (0.86-1.06) | 0.69 |
| Mind Trick | 4 | 1.12 (0.99-1.15) | 0.90 |
| Choke | 2 | 1.01 (0.90-1.01) | 0.81 |

Canon masters' listed powers sit between practised and mastered on their own disciplines. "Practised" for an unlisted power is inside that range, toward its low end for the signature powers.

## 4. The duel and minion sweeps

`npm run sweep`: 28 files, 122 tests, all green. 104m45s, slow because test:all was running alongside it (the m9-adaptation run took 2,364 s alone). 9,840 fights in the combat sweep, **no broken behaviour**. The tier gates (tests inside the sweep that read levels and rank) pass.

**The pooled duel curve moved down.** Duel win rates of the scripted player against named opponents, pooled over every pattern at each skill gap (weighted by fights; about 60-460 fights a gap), against the m9-adaptation "After" row:

| Gap | -60 | -50 | -40 | -30 | -20 | -10 | 0 | +10 | +20 | +30 | +40 | +50 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| m9-adaptation | 100.0 | 95.8 | 89.6 | 83.3 | 75.8 | 59.8 | 43.6 | 27.8 | 13.3 | 19.0 | 4.5 | 3.5 |
| m9-force-rework | 98.2 | 94.0 | 83.9 | 74.1 | 67.2 | 50.8 | 36.1 | 22.6 | 12.8 | 10.6 | 3.3 | 0.8 |
| Change | -1.8 | -1.8 | -5.7 | -9.2 | -8.6 | -9.0 | -7.5 | -5.2 | -0.5 | -8.4 | -1.2 | -2.7 |

The drop is real, not noise: at -30 (282 fights) it is about 3.5 standard errors. The cause is not isolated. The gap is measured on form level, which the rework does not touch; the Force kits sit outside it. Two kit changes act on the result: the scripted Jedi player's Telekinesis and Push are lower (Force Output 0, finding 2), and the generated opponents now carry Barrier (Jedi) and Lightning (Sith). The player gives up 5-9 points of win rate at the even and near gaps. Nothing tuned.

- **D-268 Sith withdrawal share:** 20.7% of won duels (m9-adaptation 20.6%; target 20-30%). Unchanged.
- **Minion level gaps:** the form levels the gaps are built on are unchanged (padawan16 fights at 33.1, knight30 at 55.6, knight50 and master50 at 76.2). Knight at 50, balanced play: 97-100% won against every group.
- **Force actions in the sweep:** push 11,740 successes, 9,424 refused as skill too low; saber throw 10,774 / 11,187; recall 13,007 / 11,932.

## 5. Open questions (nothing tuned)

1. **The curriculum share and the core stats.** Additive now (`ORDER_SHARE_CUTS_CORE` false). Section E's "the rest to core stats as now" would cut every Order Force block's core XP by 25% and move every lifetime gate.
2. **Move Object added to the Sith academies.** Without it, Sith have Push but no throw or saber throw.
3. **Jedi Force Output.** Weights, steps or the curriculum share would each lift the Jedi kits; the Jedi routine trains no Force Output. Which lever? Options:
   - Jedi Telekinesis weighted toward Force Control.
   - A Force Output row for the Jedi.
   - More curriculum hours, so Padawans reach practised or mastered.
4. **Practising a known technique alone** counts at x0.3 (the self rate read literally). The alternative is x1.0 once known.
5. **Knights and techniques.** With no curriculum after Knighthood, steps stay where the Padawan years left them unless the player adds practice. A Knight technique block in the default routine (as the Inquisitor's fill already drills Lightning) would give NPC Masters higher steps; the closed form would need the same row.
6. **The Inquisitor's core stats on the loop** rise with Lightning drilled. Its measured paces date from when Lightning was unknown (closed form vs loop). A re-measure (`npm run paces`) would bring the closed form in line.
7. **Deeds.** Dark uses are tagged in the data only; the alignment system is not built.
