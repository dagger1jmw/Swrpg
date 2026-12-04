# m9-floors: the push hour, Charisma and Intelligence floors, Charisma in skips, Sith familiarity, Inquisitor pace

Jared, 3 Dec 2026. Decision: D-712. Follows `docs-v2/reports/m9-force-rework3.md` (D-711).

## Gates

| Gate | m9-force-rework3 | m9-floors |
|---|---|---|
| npm run typecheck, npm run lint | clean | clean |
| npm test | 2,836 green (139 s) | 2,844 green, **5 failing gates** (126 s) |
| npm run test:all | 2,898 green (1,527 s) | 2,905 green, **6 failing gates** (1,445 s) |
| npm run sweep | 122 green (3,650 s) | 122 green (3,104 s); no broken behaviour |
| Pooled duel rates vs m9-force-rework3 | | within 1.3 points at every gap |

**Not published:** six gates fail. Nothing was tuned. All were run from PowerShell.

| Failing gate | Before | Now | Cause |
|---|---|---|---|
| Politician's Charisma at 50, 60-80 (tests/m8/skills) | 74.0 | **80.1** | floor: a career from 18 counts its XP from 30 |
| Each career line leads in its focus stat: the field agent, Stealth (tests/m8/skills) | Stealth 55.1, Intelligence 54.2 at 45 | Intelligence 60.8 leads | floor lifts its Intelligence past its Stealth |
| The field agent's Stealth above every other skill at 25 years in (tests/m8/shipBattles) | | Stealth 52.8, Intelligence 59.0 | same |
| Suudaa Nemro, Hutt crime lord, Charisma at Master ≤ 80, 3,661 (tests/m8/fix13) | | **80.18** | floor, then D-507's long-life mind gain |
| Tassaa Bareesh, crime lord, Charisma ≤ 80, 3,640 (tests/m8/fix15) | | **80.55** | same |
| Obi-Wan never faster than the 4.0x floor, tier 21 (tests/lifetime/obiwan) | 3.99 y | **3.90 y** (floor 3.91) | push hour: his profile is push |

**Gates the brief named:**
- **Politician Charisma:** 80.1 at 50, against 60-80 (fails, above).
- **Academic and science Intelligence:** there is no numeric Intelligence gate for the scholar, analyst or engineer, only "leads in its focus stat", which they pass. The scholar's Intelligence at 50 is 82.6 (was 79.1), the analyst's 82.5 (77.4), the engineer's 66.5 (62.3; its focus is Repair 72.9). The agent's line is the one that fails.
- **Inquisitor figures:** section 7, all five in the window.
- **Duel rates:** below.

**Lifetime reports** (not gates), before → now:
- Anakin: tier 21 at 1.43 → 1.36 y, 41 at 4.36 → 4.21, 61 at 8.34 → 8.17, 81 at 14.65 → 14.80, 101 at 21.26 → 21.50.
- Obi-Wan: tier 21 at 3.99 → 3.90, 41 at 12.41 → 12.30, 61 at 20.44 → 20.32, 81 at 34.36 → 33.92, 101 at 53.51 → 52.02. Every milestone stays within ±20%; only the 4.0x check fails.
- The Average Guardian's Intelligence and Charisma are 30.0 at 25, 40 and 60 (were 15.0 / 12.0 to 18.0 / 15.0).
- The Average Consular, Intelligence and Charisma: 30.1 / 30.4 at 25; 30.7 / 33.4 at 40; 31.6 / 37.6 at 60.
- The Consular's Force Knowledge at 60 is 93.8 (94.4) and its Meditation 48.8 (51.2). Its lifetime file passes.
- The baseline lifetime run took 208 s, the after run 200 s.

**Mechanical test updates:** the push budget tests (b03, playtestFixes A4) documented 5 h. The skills test helper wrote a level as XP above an additive natural level. The D-427 natural test now reads the new curve.

## 1. The Initiate push hour

`BUDGET.push`: 6 h to age 10 (was 5), then 7 h at 15 and 8 h at 20 as before. Easy and standard are unchanged.

Re-measured on the push setting, for an Initiate of 7 to 10 (the Order row is 3 h):

| Push day | Before | Now |
|---|---|---|
| Free hours (budget minus the Order row), 5-10 | 2 h | 3 h |
| At 12 | 2.8 h | 3.4 h |
| At 13 (row 3.5 h) | 2.7 h | 3.1 h |
| Jared's B3 priorities, no locked block (preview split) | 2 h | 3 h |
| The same with his 1 h locked block | 1 h | 2 h |
| Mixed priorities (Shii-Cho and Telekinesis), drills each | 1 h | 1.5 h |
| Shii-Cho alone: the class's cut hour back, then drills | 1 h | 1 h |

- With Shii-Cho as the only priority, the drills stay at 1 h. The tiredness limit (push f ≤ 1.0) trims the new hour for a 7-year-old.
- **Not as the brief expected:** the Average and the career lives are on standard and don't move. **Obi-Wan and Anakin are on push** (their profiles, D-40), so their child years gain an hour a day. Their milestones are under Gates.

## 2-4. The Charisma and Intelligence floors

**Found:** natural Intelligence and Charisma already existed (D-427: Intelligence 16 and Charisma 13 at 30, rising to 18 and 15 at 60). Like Willpower's, they were added as XP. They are replaced, not added to.

**The curve**, by species training age (D-474), the same for both: 0 at 3, 15 at 10, 25 at 15, 30 at adulthood (18), flat after. Invented, to tune.

**A floor, not added XP** (`src/engine/statFloor.ts`): level = max(floor, the level of trained XP + lift).
- The lift is stored on the skill. Whenever XP is credited while the skill sits under the floor, the lift first rises to stand the skill on the floor, then the new XP lands. So XP earned below the floor counts from the floor up.
- A character above the floor keeps its level and gains nothing passive. Crediting above the floor lifts nothing.
- Willpower and the body stay additive (D-102).

**Closed form** (creation, generated NPCs, canon fallbacks): the lift is the most the floor stood above the trained XP at any age of the life, read every quarter year from the start of training to adulthood. That equals crediting the XP a little at a time.
- A career that starts at 18 starts on the floor: all its career XP counts from 30.
- Canon sheets keep their listed values.

**Old saves** (progression v6 → v7): the lift is D-427's old natural level, as XP, on the day of the save. Their levels hold, or stand on the new floor where that is higher.

**Lines at 45** (generated, Human), Intelligence / Charisma, before → now:

| Line | Intelligence | Charisma |
|---|---|---|
| politician (at 50) | 67.1 → 72.7 | 74.0 → 80.1 |
| scholar | 72.6 → 76.4 | 26.4 → 37.5 |
| intelligence analyst | 70.7 → 76.2 | 30.1 → 41.2 |
| field agent | 54.2 → 60.8 | 30.7 → 41.6 |
| officer | 53.3 → 60.0 | 29.0 → 40.3 |
| engineer | 57.4 → 61.9 | 14.0 → 30.0 |
| soldier | 27.0 → 36.7 | 14.0 → 30.0 |
| Jedi Guardian, Sith Inquisitor | 17.0 → 30.0 | 14.0 → 30.0 |
| Jedi Consular | 17.0 → 30.6 | 14.0 → 34.5 |

## 5. Charisma in skips

**a. The Consular's diplomacy.** The Consular's weights gain `charisma: 0.5` (invented). Its routine now has social practice: the default template's share of the free hours, at Padawan and Knight. Guardians and Sentinels have none.
- Its pace table was re-measured on the day loop, before and after, and scaled by the measured ratio (the D-495 method). The new Charisma and Intelligence rows are as measured (94 s and 97 s runs).
- The Knight row moves most: Charisma 0.138 (new), Force Knowledge 1.916 → 1.902, Meditation 0.58 → 0.525, Force Sense 0.394 → 0.322, Willpower 0.894 → 0.963, form fill 0.16 → 0.144.
- Willpower rises because social practice carries Willpower 0.2 and the day's fatigue.

**b. Mission days.** In the live game a skip stops at every stage that needs the player, so no stage is ever resolved in a skip. The only mission days that pass unplayed are a long stage attempt's further days (`pass` runs them as days with practice and a night). I read the brief as those:
- A **social stage** is a check where talking fits ("Talk your way through" among its approaches): the diplomacy stages, the escort's handover, the investigation's leads, the manhunt's trail, the rescue's search, and the infiltration's way in, cover and exit.
- Each further day of an attempt there gives a social line at the stage's stakes (the check's difficulty), as each day begins. That is whatever the approach and whoever talks, so a Padawan in the party earns it too.
- The roll's own day keeps the roll's XP (persuasion, or the field check plus a social line) and nothing more.
- Only attempts past 16 h have further days: keeping a cover (20-48 h), the talks (8-24 h), the leads and the trail (6-24 h).

## 6. Sith start familiar with dark applications

`firstUseKept` is now `'rare'` or `'darkOnPerson'`.

| Who | Keeps the first-use penalty until first used in play |
|---|---|
| Everyone | rare, taught-only and tradition applications; Saber Barrier, Telekinetic Lightsaber Combat; Consume Essence |
| No dark side history (a Jedi) | also every dark application, and the dark uses on people: Choke, Crush, Force Kill, Force Wound, Heart Stun, Force Corrupt, Mind Control, Mind Probe, Force Fear (Force Scream, Inflict Pain are dark applications) |

- **Dark side history** is still the Sith path, for created characters and generated NPCs alike. "Fallen characters with a dark side history" have no state to read until the alignment system exists. Canon spans record a side, but no NPC rolls an application in combat yet.
- **Consume Essence** is kept for everyone (question 2).
- **Found:** the D-711 test of a created Sith Warrior used the Jedi's training start of 4. Creation refused it, so its Sith checks passed on an empty result. It now starts at 8 and asserts the creation succeeded.

## 7. Generated Inquisitors on the measured pace

D-500's ×1.4 (`NPC_WILLPOWER_PACE`) and the held Knight pace 0.648 (`NPC_WILLPOWER_KNIGHT_PACE`) are removed. Every NPC line reads the measured day-loop pace (Inquisitor Knight 1.127). D-500's window is now 5 below to 4 above.

| Line − sheet, Willpower | Acina | Vowrawn | Ragate | Zash | Mekhis | Baras | Kressh | Jadus | Nox |
|---|---|---|---|---|---|---|---|---|---|
| m9-force-rework3 (0.648, ×1.4) | −3.6 | −0.9 | +2.3 | +1.1 | +1.1 | −7.3 | −14.1 | −15.6 | −20.5 |
| now (1.127, ×1.0) | **−4.1** | **−1.4** | **+3.8** | **+0.6** | **+0.6** | −7.8 | −18.7 | −16.1 | −26.3 |

- All five are in the window.
- **Moved with it:** the held pace also fed the line under a sheet ("with or without a sheet", D-710). Ragate's sheet (3,643) has Willpower 82. Her line now reaches 82 by 3,663, so she reads 82 there (was 76.09). Her sheet is unchanged. The D-499 test was updated.

## 8. Calibration

Pooled over every pattern at each gap, weighted by fights. Gap = opponent level minus player level.

| Gap | Fights | m9-force-rework3 | now | difference |
|---|---|---|---|---|
| -60 | 60 | 100.0 | 100.0 | 0.0 |
| -50 | 120 | 94.2 | 94.2 | 0.0 |
| -40 | 59 | 89.8 | 89.8 | 0.0 |
| -30 | 349 (was 290) | 82.4 | 81.1 | -1.3 |
| -20 | 244 (was 303) | 76.2 | 76.6 | +0.4 |
| -10 | 128 | 56.3 | 56.2 | -0.1 |
| 0 | 297 | 41.4 | 41.8 | +0.4 |
| +10 | 474 | 25.1 | 25.3 | +0.2 |
| +20 | 187 | 11.2 | 11.2 | 0.0 |
| +30 | 62 | 16.1 | 16.1 | 0.0 |
| +40 | 60 | 8.3 | 8.3 | 0.0 |
| +50 | 120 | 2.5 | 2.5 | 0.0 |

- 59 fights moved from the -20 bucket to -30: some fighters' levels moved by the floors.
- **D-268 Sith withdrawal:** 20.6% of won duels (64 of 310; target 20-30%), as before.
- **Within about 3 points of m9-force-rework3 at every gap,** but the gates above fail, so it is not published.

## Open questions for Jared

1. **Six gates moved.** Five are the floors: the politician's Charisma (80.1 against 60-80), the field agent's Stealth no longer its top skill, and two crime lords just over Charisma 80. One is the push hour: Obi-Wan's tier 21 at 3.90, 0.01 y under the 4.0x floor. Options:
   - keep the floors as written and widen the gates;
   - start a career's lift lower (for example, count only XP earned before 18 from the floor);
   - lower the curve's adult value;
   - give the field agent more Stealth.
   For Obi-Wan: accept, or keep his profile's child budget at the old push.
2. **Consume Essence:** the brief's list of dark uses on people omits it, so it keeps the penalty for everyone, as rare. Should a Sith start familiar with it?
3. **Social mission days (5b):** read as the further days of a long social stage attempt, since a skip never resolves a stage. A social stage is any check where "Talk your way through" fits. Is that the reading you meant?
4. **The Consular's share** is charisma 0.5 in its weights (about 9% of its free hours), Consular only. Should Sentinels have some?
5. **Ragate's reading:** the line under the Inquisitor sheets is on the measured pace too, so Ragate reads her 3,643 sheet's 82 by 3,663 (was 76.09). Keep, or hold the line under sheets at the old pace?
