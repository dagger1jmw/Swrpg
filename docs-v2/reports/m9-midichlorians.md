# m9-midichlorians: midi-chlorian counts as one curve (1 Dec 2026; D-704)

The midi-chlorian count replaces the Force talent tier. One smooth curve on the count sets the Force learning pace, a second sets the Force-skill ceiling. The player sets the count at creation. Code: `src/data/midichlorians.config.ts`, `src/engine/midichlorians.ts`. Tests: `tests/m9/midichlorians.test.ts` (19).

## 1. The curves

Both curves are monotone cubic (PCHIP) through their anchors (`smoothInterp`, new in `engine/interp.ts`). They are smooth, pass every anchor exactly, never overshoot, and are flat outside the end anchors.

| Count | Pace | Ceiling | Pool ceiling (unchanged formula) |
| --- | --- | --- | --- |
| 5,000 | 0.96 | 100 | 177 |
| 7,000 | 0.98 | 118 | 293 |
| 10,000 | 1.00 | 120 | 500 |
| 13,000 | 1.25 | 123.0 | 741 |
| 15,000 | 1.35 | 125.4 | 919 |
| 19,000 | 1.50 | 130 | 1,309 |
| 19,800 | 1.53 | 130.8 | 1,393 |
| 23,200 | 1.65 | 134.0 | 1,767 |
| 27,700 | 1.80 | 138 | 2,305 |

- **Pace anchors** are today's talent multipliers (10,000 ×1.0, 13,000 ×1.25, 19,000 ×1.5, 27,700 ×1.8). At these counts the pace is exactly the old multiplier, so every tier-based calibration holds. Below 10,000 the pace is nearly flat (tuned shape: 7,000 → 0.98, 5,000 → 0.96). The pace applies only where talentMult applied the Force domain: Force Sense, Force Control, Force Output and the Force abilities.
- **Cross-talent** (×1.1 on combat skills) applies from 19,000.
- **Ceiling.** The engine had no Force-skill ceiling (it was removed earlier), so this is new. It holds Force Sense, Control and Output. Force abilities keep no ceiling (D-335). Meditation and Force Knowledge are mind skills, so they are not held. The 7,000 and 10,000 values sit just above the most any untalented Force user reaches today, so nothing moves at the low end. That maximum is 118.8, from 3,000 generated NPCs with variance. The Average reaches 80.9 in 95 years, Obi-Wan 94.2 in 70, and a generated untalented Inquisitor's Force Output 95.4. At 19,000 the ceiling is 130 and at 27,700 it is 138: flat at the top (slope 0.92 per 1,000 above 19,000, against 1.11 from 10,000 to 19,000). 2,500 → 0 (non-sensitive) and 5,000 → 100 are design defaults.
- **Where the ceiling applies.** For the player, the level selector holds the three stats at the ceiling, and XP past it earns nothing. In the closed form (creation and every generated NPC line), levels and starting XP are held at it. For canon figures, each Force stat is held at the higher of the count's ceiling and the figure's own highest sheet value, so a sheet is never cut.
- **Before and after.** Before, there was no curve (tier multipliers) and no ceiling. The new values are the five pace and six ceiling anchors above. Only the shape below 10,000 was tuned (the pace at 5,000 and 7,000). No anchor moved.

## 2. Gates

| Gate | Before | After |
| --- | --- | --- |
| Orgus Din: 7,000 reaches Force Control 84 within ±2 y of 10,000 (FORCE_XP=on, 20 seeds) | 20/20, median +0.45 y (+0.14 to +0.72) | **20/20, median +1.10 y (+0.91 to +1.27)**; runtime 22.3 min |
| Luke 138 (Fate of the Jedi sheet) | sheet 138; the line rose up to +5 past it | ceiling(27,700) = 138; his line holds at 138 after 43 ABY |
| About 130 at 19,000 | n/a | ceiling(19,000) = 130; the lifetime Luke profile (prodigy = 19,000) reaches Force Control 126.4 in 70 years, so the ceiling does not bind |
| Palpatine (SW_Characters_13: Force Output 130, Force Control 128) | 17,300 | 19,000, ceiling 130: fits |
| Yoda (Force Control 122) | 19,000-19,500 | 19,800, ceiling 130.8: fits, above Palpatine |
| Obi-Wan (Force Control 92) | 13,000 | ceiling 123: fits |
| Anakin (Force Output 120) | 27,700 | ceiling 138: fits |
| Lifetime milestones (Average, Obi-Wan, Anakin, Luke) | green | green (test:all): the profiles keep their tiers (anchor counts, exact old multipliers) and no profile reaches its ceiling |

`npm run test:all`: 2,827 green (section 7).

## 3. Vader at about 80% of the Emperor (D-323 amended)

With Palpatine at 19,000, his pool ceiling is 1,309 (1,138 at 17,300). Vader's 0.397 × 2,305 = 915 slips to **0.70**. As instructed, only the recoverable psychological part changed: **20% → 14.3%**, which gives (1 − 0.403 − 0.143) × 2,305 = 1,047, or 0.80. The permanent cybernetic loss (40.3%) is unchanged. The cybernetics rule is still spec-only (force-reserve §7, updated), and a test checks the arithmetic. Anakin's ceiling is now 1.76× Palpatine's, which is fine: D-322 amended dropped the 2× rule.

## 4. Creation and the sheet

- **The Force tier is replaced by a count.** It is set with a slider and a number box, snapping to 100. Beside it the form shows the pace, the ceiling and the talent points.
  - **Ranges by path.** Jedi and Sith: 7,000–27,700. Force-sensitive outsiders: from 5,000 (my reading: the path is Force-sensitive by definition, but can sit below the Orders' minimum). Careers: a "Force-sensitive" checkbox opens 5,000–27,700. Otherwise a career character takes a hidden non-sensitive count of 2,000, with ceiling 0 and no Force skills.
  - **Points by band:** up to 12,900 free; 13,000–18,900 1 point; 19,000–23,900 2; 24,000–27,700 3. The talent limit and its bypass work as before.
- **The sheet** shows "Midi-chlorian count: N" for Force users and no longer lists a Force tier.
- **Old saves.** A save with no count reads its tier's anchor (none 10,000, gifted 13,000, prodigy 19,000, exceptional 27,700). No migration was needed: the field is optional.
- **The calibration profiles keep their tiers, not the D-322 design counts.** Luke and Anakin run at prodigy (19,000), Obi-Wan at none (10,000), against design counts of 27,700, 27,700 and 13,000. Moving them would raise their paces (×1.5 → ×1.8, ×1.0 → ×1.25) and move every milestone. This is a pre-existing mismatch that the build makes visible. **For Jared:** keep the profiles on their tiers, or re-calibrate them on their design counts as a separate task.

## 5. Canon figures and generated NPCs

- **Design counts** (`CANON_COUNTS`): Anakin 27,700; Luke 27,700; Leia 27,700 (force-reserve §11); Yoda 19,800; Palpatine 19,000; Obi-Wan 13,000; Orgus Din 7,000.
  - Of these, only Luke and Orgus Din are on the game's roster today. The others are ready for when their eras are added.
- **Changed from the anchor by the lore** (for Jared): **Vitiate, 23,200.** His roster sheet has Force Control 130, above the 10,000 ceiling (120). The lore puts him at "~134", above the Emperor (SW_Characters_13). 23,200 is the lowest count whose ceiling reaches 134.
- **Every other roster Force user keeps the 10,000 anchor.** Their sheets top out at 98 (Darth Jadus), under 120:
  - Satele Shan, Revan, Darth Nox, Darth Marr, the Dread Masters, the Emperor's Wrath, Darth Malgus, the Hero of Tython, the Barsenthor, Scourge, Darth Baras, Darth Angral, Darth Thanaton, Darth Acina
  - Zym, Exal Kressh, Kao Cen Darach, Dar'Nala, Jaric Kaedan, Tol Braga, Oteg, Darth Karrid, Ragate, Darth Vindican, Darth Vowrawn, Darth Zash, Darth Mekhis
  - Ngani Zho, Ven Zallow, Syo Bakarn, Bela Kiwiiks, Gnost-Dural, Kira Carsen
  - Darth Jadus himself (98)
- **Canon lines** keep the anchor pace: lines carry no talents (D-414), and the sheets set the levels. Each figure's own count sets only its ceiling.
- **Canon career figures** keep the anchor too. A non-sensitive ceiling of 0 would remove the small Force Control the career lines measure (pace 0.002–0.005).
- **Generated NPCs** draw a seeded count inside their tier's band. The draw is triangular, peaked at the tier's anchor. The tier roll is unchanged, so the tier shares stay. Minions keep 10,000.
  - Mean paces move a little, because the gifted and prodigy bands start at their anchors: none 1.000 → 1.028, gifted 1.25 → 1.344, prodigy 1.50 → 1.561, exceptional 1.80 → 1.762.
  - The ceiling now holds the rare high draws. For example, gifted generated NPCs reached up to 126.6 against a ceiling of 123–129 across the band.
  - npm test passed unchanged.
- **Counts are design values.** The narrator never quotes them, except Anakin's "over 20,000" (D-279).

## 6. Narration

The state block carries one line for Force users: "Midi-chlorian count: N (the Temple's or the order's measure; say it only in a medical test or when asked about the sheet; never invent a count for anyone)". The rules prompt is unchanged (it is at its cap).

## 7. Test runs

- npm test: 237 files, 2,765 tests green (123 s).
- typecheck and lint: clean.
- test:all: 255 files, 2,827 tests green (1,450 s), lifetime gates included.
- Orgus Din harness (FORCE_XP=on): 40 lifetimes, 20/20 (1,338 s).

## Conflict for Jared

**Palpatine's reborn sheet** (SW_Characters_14: Force Output 135, Force Storm 138) sits above the 130 ceiling at 19,000. Sheets win, so nothing is cut. But a clone body past his design count is a story question: let the clone exceed the ceiling, or treat it as its own figure with its own count.

## 8. m9-midichlorians2 (D-705, 1 Dec 2026)

**Generated NPC counts.** Each band's draw is weighted toward its anchor (weights exp(-distance / scale) over the band's counts).
- **Untalented:** the side below 10,000 is tilted so the mean pace is exactly 1.00.
- **Gifted, prodigy, exceptional:** each anchor is its band's edge, so an exact mean would leave no spread. As you chose, these sit within 1% (the scale is solved for exactly 1% off).

Mean pace over 20,000 seeds:

| Band | Before | After (sample) | Expected | After: p10 / p50 / p90 count |
| --- | --- | --- | --- | --- |
| Untalented | 1.0278 | 1.0004 | 1.0000 | 7,800 / 9,200 / 10,100 |
| Gifted | 1.3436 | 1.2626 | 1.2625 | 13,000 / 13,100 / 13,600 |
| Prodigy | 1.5610 | 1.5151 | 1.5150 | 19,000 / 19,300 / 20,000 |
| Exceptional | 1.7617 | 1.7822 | 1.7820 | 26,300 / 27,300 / 27,700 |

- **Side effect:** the pace is nearly flat below 10,000, so an exact 1.00 mean puts 89% of untalented NPCs below the anchor (median 9,200). Their ceiling there is about 119.5.
- **The 1% bands are narrow:** 90% of gifted NPCs fall in 13,000–13,600.

**Notes.**
- The lifetime Luke, Anakin and Obi-Wan tests now say that their training pace differs from their design count on purpose.
- The reborn Palpatine row in SW_Characters_14 carries the Transfer Essence note.
- Vitiate's 23,200 and Vader's 14.3% are approved.

## 9. m9-midichlorians3 (D-706, 2 Dec 2026)

**Lore rule.** Counts of 19,000 and above belong only to canon figures and the player. No generated NPC draws one, in any era or faction. Tests check this over the Order and "other" curves, standouts, and every generated role.

**One curve.** A generated Force user's count is 7,000 + a lognormal with its mode at 3,000, on the 100 step, truncated at 18,900. The spread is solved so the share at 13,000+ is today's gifted-or-better share. The tier follows from the count: 13,000+ gifted, 16,000+ prodigy. Cross-talent applies from the derived prodigy tier (16,000). Generated "exceptional" Force talent no longer exists.

Counts over 20,000 seeds (exact curve values in brackets):

| | Order before | Order after | "Other" before (careers) | "Other" curve after |
| --- | --- | --- | --- | --- |
| Spread (sigma) | - | 0.660 | - | 0.523 |
| Mean | 10,930 | 11,868 [11,871] | 10,182 | 11,341 [11,345] |
| Median | 9,700 | 11,400 [11,400] | 9,500 | 10,900 [10,900] |
| Mode | 13,000 | 10,300 sample [10,000] | 13,000 | 10,300 sample [10,000] |
| 5th-95th percentile | 7,600-19,200 | 8,500-17,000 | 7,500-13,600 | 8,700-15,700 |
| 13,000+ | 29.7% | 29.8% [30.0%] | 19.9% | 20.2% [20.2%] |
| 16,000+ | 7.8% | 9.0% [9.1%] | 3.2% | 4.3% [4.2%] |
| 19,000+ | 7.8% | 0 | 3.2% | 0 |
| Mean pace | 1.101 | 1.144 | 1.061 | 1.110 |

Mean pace by tier (Order: before by the rolled tier, after by the derived tier):
- Untalented: 1.000 (70.3%) -> 1.057 (70.2%).
- Gifted: 1.262 (21.9%) -> 1.313 (20.7%).
- Prodigy: 1.516 (6.8%) -> 1.436 (9.0%).
- Exceptional: 1.783 (1.0%) -> none.

On the "other" curve: untalented 1.054 (79.8%), gifted 1.307 (15.9%), prodigy 1.430 (4.3%).

- **Side effect:** the overall mean pace rises (Order 1.101 -> 1.144). The mode at 10,000 puts more of the untalented mass between 10,000 and 12,900, where the pace curve rises, where D-705's tilt held it at 1.00.

**Careers (Jared).** Career NPCs are not Force users:
- 98% draw a hidden 1,000-2,500.
- 2% are untrained sensitives at 5,000-15,900, weighted exp(-(count - 5,000) / 2,000).

Result over 20,000 soldiers: 2.0% sensitive, 0.06% at 13,000+, none at 16,000+. Mean pace 1.061 -> 0.961; no cross-talent. Before this change, careers drew in the "other" tier bands, with 3.2% at 19,000+. The "other" curve has no generated user today. It stays fitted for non-Order Force users.

**Generated Masters and Lords** (2,000 each, 3,661 BBY; mean / p90 / p99, before -> after):

| | Highest form | Force Control | Force Sense |
| --- | --- | --- | --- |
| Jedi Master, 55 | 77.0 / 98.2 / 113.9 -> 77.0 / 98.4 / 113.0 | 61.1 / 75.8 / 89.3 -> 62.5 / 76.8 / 87.8 | 66.4 / 77.3 / 88.9 -> 67.9 / 78.7 / 88.2 |
| Sith Lord, 50 | 66.8 / 85.8 / 103.2 -> 66.8 / 86.0 / 101.3 | 49.9 / 59.0 / 67.7 -> 51.0 / 59.5 / 65.7 | 49.3 / 58.1 / 66.7 -> 50.3 / 58.7 / 64.8 |

- The typical Master is slightly stronger in the Force (+1.4 to +1.5 mean).
- The very top is slightly weaker, since the 19,000+ draws are gone: maximum form 124.6 -> 119.0 for the Lords.
- Forms barely move.

**Career top of the field** (2,000 each; p90 / p99, before -> after):

| | Skill | Before | After |
| --- | --- | --- | --- |
| Pilots, 40 | Piloting | 73.2 / 85.9 | 72.9 / 85.2 |
| Soldiers, 35 | Blaster | 62.1 / 72.4 | 61.3 / 71.8 |
| Bounty hunters, 40 | Blaster | 64.8 / 75.1 | 63.8 / 74.2 |
| Mandalorians, 35 | Blaster | 79.1 / 90.9 | 79.3 / 91.2 |

- Losing cross-talent moves the aces and duelists by 1 point or less.
- Career Force Control falls from about 2-3 to 0 for the non-sensitive 98%. The 2% keep about 2-4.

**Duel sweep.** No gate fails. Per-gap win rates hold within sampling noise. Overall wins before -> after:
- padawan16: 19.4% -> 20.4%
- knight30: 41.7% -> 43.9%
- knight50: 72.8% -> 70.7%
- master50: 54.4% -> 54.8%

A few seeded Sith opponents land one 10-point gap bucket away, because their counts were redrawn. Withdrawals: 22.1% -> 20.6% of won duels.

**Gates.** npm test 2,769 green (116 s). test:all 2,831 green (1,376 s). sweep 121 green (2,746 s). No tier gate moved. Nothing tuned.

**Note.** Vitiate's 23,200 is a design value (the lowest count reaching his lore ~134), not a lore count. This is noted in D-704 and D-705.

## 10. m9-midichlorians4 (D-707, 2 Dec 2026)

**One tier scale** for the player, canon figures and generated NPCs:

| Count | Tier | Creation points |
| --- | --- | --- |
| up to 12,900 | untalented | 0 (free) |
| 13,000-15,900 | gifted | 1 |
| 16,000-18,900 | prodigy | 2 |
| 19,000-27,700 | the greats (canon and the player only, D-706) | 3 |

- Was: 13,000 1, 19,000 2, 24,000 3. The talent limit applies as before, at creation only.
- Cross-talent (x1.1 on combat skills) now applies from 16,000 for everyone, instead of 19,000 for the player and canon. Generated NPCs already took it from 16,000.
- The pace curve and its anchors are unchanged (10,000 x1.0, 13,000 x1.25, 19,000 x1.5, 27,700 x1.8).

**Old saves.** Each save keeps its count, and no save is re-checked against the limit. Saves that would now cost more points (none changed):
- Stored counts 16,000-18,900: 1 -> 2 points.
- Stored counts 19,000-23,900: 2 -> 3 points.
- Tier-only prodigy saves (anchor 19,000): 2 -> 3 points. These keep their pace and cross-talent, and now read as one of the greats.

**Canon.** No figure gains or loses cross-talent, because canon lines never read a count for it. Every canon generator line runs at the fixed 10,000 anchor (`CANON_LINE_COUNT`, D-704, D-414): sheets set the levels, and a figure's own count sets only its Force ceiling. So canon levels do not move.
- The roster checked is `CANON_BY_ID` (data/canonNpcs: the Great Galactic War era, Luke and Yularen), 198 figures, each read through `selectCanonForceCount`. On it only Luke (27,700) and Vitiate (23,200) are at 13,000+.
- `CANON_COUNTS` also holds five counts for figures not yet on the roster: Anakin 27,700, Leia 27,700, Yoda 19,800, Palpatine 19,000, Obi-Wan 13,000. When they are added they will also run at the 10,000 line, with the count setting only the ceiling.

**Gates.** The sweep's result lines are identical to §9's, line for line, once timings are stripped. No gate moved. Nothing tuned.
- npm test: 2,769 green (123 s).
- test:all: 2,831 green (1,378 s).
- sweep: 121 green (2,664 s).
