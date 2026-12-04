# m9-floors2: the floor as a minimum, not a starting point

Jared, 3 Dec 2026. Decision: D-713. Follows `docs-v2/reports/m9-floors.md` (D-712).

## Gates

| Gate | m9-floors | m9-floors2 |
|---|---|---|
| npm run typecheck, npm run lint | clean | clean |
| npm test | 2,844 green, 5 failing gates | 2,847 green, **1 failing gate** (123 s) |
| npm run test:all | 2,905 green, 6 failing gates (1,445 s) | 2,909 green, **1 failing gate** (1,427 s) |
| npm run sweep | 122 green (3,104 s) | 122 green (3,280 s); no broken behaviour |
| Pooled duel rates vs m9-force-rework3 | within 1.3 | within 1.3 points at every gap |

All were run from PowerShell.

**Not published:** one gate fails. The brief named this case: **Tassaa Bareesh's Intelligence in 3,661 is 58.9, under the crime lords' 61-80** (tests/m8/fix15). It is the D-427 interaction:
- Her canon fallback line had the old natural Intelligence (about 16 at 30) added as XP. That XP is gone.
- In 3,640 she reads 64.7 (passes).
- Suudaa Nemro reads 74.2 and 74.3 (passes).
- It was not added back.

Every other gate passes, including the five from m9-floors and Obi-Wan's.

## 1. The floor is a minimum

The level is max(floor by age, the level all the XP earned from 0 gives). The stored lift is removed (`src/engine/statFloor.ts`, the skill state, creation, the progression feature).
- A character who trains gets the level its XP gives.
- The floor matters only for those who don't train, or whose XP hasn't yet reached it.
- Generated NPCs and canon fallbacks read it. Sheets keep their listed values.

**Old saves keep their levels:**
- v6 → v7: the old additive natural level's XP on the save's day joins the skill's XP.
- v7 → v8: a save made under m9-floors' lift folds the lift into the XP and drops the field.

**Lines** (generated, Human), before m9-floors / m9-floors / now:

| Line | before m9-floors | m9-floors | now |
|---|---|---|---|
| Politician Charisma at 50 (gate 60-80) | 74.0 | 80.1 | **71.6** |
| Politician Charisma at 45 | 67.5 | 74.1 | 65.0 |
| Scholar Intelligence at 50 | 79.1 | 82.6 | 75.9 |
| Analyst Intelligence at 50 | 77.4 | 82.5 | 74.1 |
| Field agent at 45, Stealth / Intelligence | 55.1 / 54.2 | 55.1 / 60.8 | **55.1 / 50.0** (Stealth leads again) |
| Officer Intelligence / Charisma at 45 | 53.3 / 29.0 | 60.0 / 40.3 | 49.0 / 30.0 |
| Engineer Intelligence at 50 | 62.3 | 66.5 | 58.4 |
| Suudaa Nemro Charisma 3,661 (gate ≤ 80) | | 80.18 | 74.8 |
| Tassaa Bareesh Charisma 3,640 (gate ≤ 80) | | 80.55 | 73.7 |
| Tassaa Bareesh Intelligence 3,661 (gate ≥ 61) | | | **58.9** |

**The D-427 interaction, measured:**
- Every trained career line sits **about 3-4 below** where it was before m9-floors: the politician 2.4, the scholar 3.2, the analyst 3.3, the field agent's Intelligence 4.2, the officer's 4.3. That is the old natural XP (16 and 13 at 30, growing to 18 and 15) no longer added.
- Only Tassaa Bareesh's Intelligence in 3,661 falls below a window.

**A side effect for the Consulars and Sentinels:** their social practice gives trained Charisma, but on the generated line it stays under 30 even at 50, so their Charisma reads 30, the floor. The share shows in their XP (tested), not yet in the level. A Consular's Charisma passes 30 only through play, missions or a bigger share.

## 2. Obi-Wan and Anakin keep the 5 h child's push day

- The lifetime profiles carry `pushBudget: CANON_CHILD_PUSH` (10: 5, 15: 7, 20: 8). The harness uses it for that run only and restores the game's budget after (tested).
- A note is in both lifetime tests.
- Obi-Wan's 4.0x check passes again.

## 3. Consume Essence

It is now a dark use on people (`firstUseKept: 'darkOnPerson'`): a Sith starts familiar with it, and a Jedi keeps the penalty.

## 4. Skipped mission days

The reading stands as built in m9-floors.

## 5. Sentinels

`charisma: 0.25` in the Sentinel's weights (invented). Paces were measured on the day loop before and after (101 s each) and the table scaled by the ratio:

| Knight row | before | now |
|---|---|---|
| Charisma | 0.032 | 0.129 |
| Intelligence | 0.08 | 0.096 |
| Willpower | 0.926 | 0.84 |
| Force Control | 0.414 | 0.397 |
| Force Sense | 0.553 | 0.531 |
| Investigation | 0.337 | 0.321 |
| Stealth | 0.225 | 0.217 |
| form fill | 1.65 | 1.641 |

- The Padawan row's Charisma is 0.009 → 0.034. The rest moves by 0-4%.
- The measured main form at 25 is 53.28 → 53.12.

## 6. Ragate

Kept: Willpower 82 in 3,663. The D-500 figures are unchanged from m9-floors: Acina −4.1, Vowrawn −1.4, Ragate +3.8, Zash +0.6, Mekhis +0.6.

## Duel balance

Pooled over every pattern at each gap, weighted by fights.

| Gap | Fights | m9-force-rework3 | now | difference |
|---|---|---|---|---|
| -60 | 60 | 100.0 | 100.0 | 0.0 |
| -50 | 120 | 94.2 | 94.2 | 0.0 |
| -40 | 59 | 89.8 | 89.8 | 0.0 |
| -30 | 349 | 82.4 | 81.1 | -1.3 |
| -20 | 244 | 76.2 | 76.6 | +0.4 |
| -10 | 128 | 56.3 | 56.2 | -0.1 |
| 0 | 297 | 41.4 | 41.8 | +0.4 |
| +10 | 474 | 25.1 | 25.5 | +0.4 |
| +20 | 187 | 11.2 | 11.8 | +0.6 |
| +30 | 62 | 16.1 | 16.1 | 0.0 |
| +40 | 60 | 8.3 | 8.3 | 0.0 |
| +50 | 120 | 2.5 | 2.5 | 0.0 |

D-268 Sith withdrawal: 20.6% of won duels (64 of 310). Nothing tuned.

## Open questions for Jared

1. **Tassaa Bareesh's Intelligence in 3,661, 58.9 against 61-80.** Options:
   - lower the crime lords' window;
   - give her a sheet value for 3,661;
   - raise the crime lord line's Intelligence pace a little.
2. **Consular and Sentinel Charisma reads the floor (30) on generated lines.** Is that intended, or should the share be larger, so that a Consular Master's diplomacy shows?
