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
