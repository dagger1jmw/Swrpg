# m9-floors3: crime lord Intelligence; Consular and Sentinel Charisma

Jared, 3 Dec 2026. Decision: D-714. Follows `docs-v2/reports/m9-floors2.md` (D-713).

## Gates

| Gate | m9-floors2 | m9-floors3 |
|---|---|---|
| npm run typecheck, npm run lint | clean | clean |
| npm test | 2,847 green, 1 failing gate | **2,851 green** (121 s) |
| npm run test:all | 2,909 green, 1 failing gate | **2,913 green** (1,400 s); every lifetime gate passes |
| npm run sweep | 122 green (3,280 s) | 122 green (2,972 s); no broken behaviour |
| Pooled duel rates vs m9-force-rework3 | within 1.3 | **within 0.6 points at every gap** |

All were run from PowerShell. Every gate passes and the duel rates are within 3 points, so this is published (rebuild → main).

## 1. Crime lords' Intelligence

`CRIME_LORD_PACE.intelligence` 1.0 → **1.2**. The window stays 61-80 and no sheet values were added. Probed 1.0, 1.15, 1.2 and 1.3:

| | pace 1.0 | 1.15 | **1.2** | 1.3 |
|---|---|---|---|---|
| Tassaa Bareesh, 3,661 | 58.9 | 63.8 | **65.3** | 68.4 |
| Tassaa Bareesh, 3,640 | 64.7 | 70.1 | **71.8** | 75.2 |
| Suudaa Nemro, 3,661 / 3,640 | 74.2 / 74.3 | 74.9 / 74.9 | **76.0 / 76.0** | 79.6 / 79.6 |
| Generated crime lord at 50 | 59.0 | 63.9 | **65.5** | 68.5 |

- Tassaa and Suudaa are the only crime lords on record.
- At 1.3, Suudaa sits 0.4 under the ceiling. 1.2 gives Tassaa 2.3 of margin and leaves Suudaa 4 under.
- The crime lords' Charisma is unchanged (Tassaa 67.0 / 73.7, Suudaa 74.8).

## 2. Consular and Sentinel Charisma

**The targets could not be met by the share** (Jared's ruling, mid-run).

The brief's targets were a Consular 45 at 30 and 55 at 50, and a Sentinel 35 at 30 and 40 at 50. Under the floor-as-minimum rule (D-713), 45 at 30 needs about 11,900 Charisma XP from zero by 30. That is mostly Padawan years, which have almost no free hours for a share. Probed in closed form:
- Scaling the Consular's Charisma pace ×8: 30.7 at 30, 57.9 at 50.
- Hitting 55 at 50 through the share alone needed a Consular weight of about 3.7, against Force Knowledge's 1.0.
- The paces that fit the targets were a Padawan Charisma pace of about 1.4 for a Consular and about 1.0 for a Sentinel, near the politician's full-time 1.49.

**Ruling 1, the Padawan diplomacy block.** A daily-life block (`DAILY_LIFE.diplomacy`, the D-427 pattern, outside the training budget): negotiation every Padawan training day, for Consulars and Sentinels.

**What an hour gives, measured:** 1 h a day added about 0.28 to the Consular's Padawan Charisma pace, so the targets needed about 4.8 h a day for a Consular and 3.3 h for a Sentinel. The 1 h trial alone raised the Consular's Padawan Willpower pace 1.42 → 2.04, through the day's fatigue.

**Ruling 2, a sane block and lower targets:**
- The block is **1.5 h a day for a Consular Padawan and 0.75 h for a Sentinel**.
- The Knight Charisma weights are **Consular 0.5 → 1.0 and Sentinel 0.25 → 0.5**.
- Paces were measured on the loop (109 s, both in parallel) and each table scaled by the ratio against the measurement it came from.

| Pace | Consular before | Consular now | Sentinel before | Sentinel now |
|---|---|---|---|---|
| Padawan Charisma | 0.051 | 0.486 | 0.034 | 0.358 |
| Padawan Intelligence | 0.01 | 0.149 | 0.026 | 0.128 |
| Padawan Willpower | 1.467 | 2.264 | 1.581 | 2.268 |
| Knight Charisma | 0.138 | 0.281 | 0.129 | 0.217 |
| Knight Force Knowledge | 1.902 | 1.833 | 0.143 | 0.141 |
| Knight Meditation | 0.525 | 0.49 | 0.207 | 0.199 |
| Knight Force Sense | 0.322 | 0.303 | 0.531 | 0.513 |
| Knight Willpower | 0.963 | 1.049 | 0.84 | 0.94 |
| Knight form fill | 0.144 | 0.131 | 1.641 | 1.652 |

**Where the generated line lands** (Human):

| | Charisma at 30 | Charisma at 50 | other |
|---|---|---|---|
| Consular | 30.0 | **34.6** | Willpower 75.9 at 30; Force Knowledge 76.4 at 50 |
| Sentinel | 30.0 | **30.0** | Willpower 75.5 at 30 |
| Guardian | 30.0 | 30.0 | untrained |
| Politician | | 71.6 | stays far above the Consular |

**Below my estimate.** I estimated a Consular near 38-40 at 50 and a Sentinel near 32. The measured block and share give 34.6, and the Sentinel's trained Charisma still sits under the floor at 50.
- The Padawan XP is real: about 2.2 h a week of negotiation per year for a Sentinel. It just doesn't pass X(30) under the minimum rule.
- The Padawans' Willpower rises from the block's fatigue: Consular 1.467 → 2.264, Sentinel 1.581 → 2.268. Every lifetime gate passes with it.

## Duel balance

Pooled over every pattern at each gap, weighted by fights.

| Gap | Fights | m9-force-rework3 | now | difference |
|---|---|---|---|---|
| -60 | 60 | 100.0 | 100.0 | 0.0 |
| -50 | 120 | 94.2 | 94.2 | 0.0 |
| -40 | 59 | 89.8 | 89.8 | 0.0 |
| -30 | 348 | 82.4 | 82.8 | +0.4 |
| -20 | 245 | 76.2 | 76.3 | +0.1 |
| -10 | 128 | 56.3 | 56.2 | -0.1 |
| 0 | 297 | 41.4 | 41.8 | +0.4 |
| +10 | 474 | 25.1 | 25.7 | +0.6 |
| +20 | 187 | 11.2 | 11.2 | 0.0 |
| +30 | 62 | 16.1 | 16.1 | 0.0 |
| +40 | 60 | 8.3 | 8.3 | 0.0 |
| +50 | 120 | 2.5 | 2.5 | 0.0 |

D-268 Sith withdrawal: 20.6% of won duels (64 of 310).

## Publishing

- `git push origin rebuild:main` moved main from ba0a8de (m9-force-rework3) to 002694f.
- The Pages deploy (Actions run 47267917887) succeeded: build, upload and "Deploy to GitHub Pages" all green.
- The previous main, m9-force-rework3 (ba0a8de), had already been pushed to main, but its deploy had failed at the "Deploy to GitHub Pages" step (run 47229162718; build and upload were green). This deploy supersedes it.
- So m9-force-rework3, m9-floors, m9-floors2 and m9-floors3 are all live now.

## Open questions for Jared

1. **Consular and Sentinel Charisma** land at 34.6 and 30.0 at 50. Options:
   - accept;
   - more Knight share (the Consular at 2.0 would cost more Force Knowledge and Meditation);
   - let an Order member's trained Charisma count from part of the floor.
2. **The Padawan block's Willpower:** fatigue raises the Padawan Willpower pace by about 0.8 for both. Keep it, or make the block casual intensity?
