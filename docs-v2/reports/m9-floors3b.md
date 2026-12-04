# m9-floors3b: the Padawan negotiation block without the Willpower side effect

Jared, 4 Dec 2026. Decision: D-715. Follows `docs-v2/reports/m9-floors3.md` (D-714).

## Gates

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 2,852 green (122 s) |
| npm run test:all | 2,914 green (1,404 s); every lifetime gate passes |

All were run from PowerShell. The sweep was not asked for this round and was not run.

## 1. Casual intensity did not remove the side effect; the fatigue Willpower exemption does

**As briefed, casual intensity** for the block. Measured on the loop (110 s):
- The Consular's Padawan Willpower pace went 2.185 → 2.169 and the Sentinel's 2.067 → 2.065. Before the block they were 1.416 and 1.441.
- Casual also gives ×0.7 XP, so the Consular's Padawan Charisma pace fell 0.486 → 0.381 and its Charisma at 50 went 34.6 → 32.5.

**The cause** is D-51's fatigue Willpower. Every training hour spent at tiredness 0.6 or more pays up to 1.5 Willpower an hour, within the 3.0-a-day cap, whatever its load (`stepBlock` reads the meters before the step's load). The block's hours come late in an already tiring Padawan day, so they are tired hours. Casual intensity only lowers the load the block adds.

**Jared's choice, mid-run:** keep standard intensity and exempt the block from fatigue Willpower ("talk is no ordeal").
- The routine's diplomacy block carries `noFatigueWillpower`, passed to the training request and the XP computation, which then pays no fatigue Willpower for it.
- The flag is engine-only: the AI's intents can't set it.
- The politicians' own negotiation (their career activity) is unchanged.

**Paces**, measured on the loop (109 s) and each table scaled by the ratio against its m9-floors3 measurement:

| Pace | before the block (m9-floors2) | m9-floors3 | casual | **now (exempt)** |
|---|---|---|---|---|
| Consular Padawan Willpower | 1.416 | 2.185 | 2.169 | **1.408** |
| Sentinel Padawan Willpower | 1.441 | 2.067 | 2.065 | **1.446** |
| Consular Padawan Charisma | 0.051 | 0.486 | 0.381 | 0.476 |
| Sentinel Padawan Charisma | 0.034 | 0.358 | 0.276 | 0.354 |
| Consular Knight Willpower | 1.228 | 1.338 | 1.339 | **1.426** |
| Sentinel Knight Willpower | 0.673 | 0.753 | 0.753 | 0.753 |

- The Padawan Willpower side effect is gone: both paces are within 0.01 of their values before the block.
- **A knock-on for the Consular:** its Knight Willpower pace rises 1.338 → 1.426. A Consular now enters Knighthood with less Willpower, and on the loop it gains more of it afterwards, under the same fatigue cap. The Sentinel's Knight pace doesn't move.

In the closed form these are ratio-scaled table values. Consular Padawan Willpower is 2.264 → 1.459, Knight 1.049 → 1.118. Sentinel Padawan Willpower is 2.268 → 1.587.

**Generated lines** (Human):

| | m9-floors3 | now |
|---|---|---|
| Consular Charisma at 50 | 34.6 | 34.3 |
| Sentinel Charisma at 50 | 30.0 | 30.0 |
| Consular Willpower at 25 / 30 | 70.0 / 75.9 | 60.6 / 67.5 |
| Sentinel Willpower at 25 / 30 | 70.0 / 75.5 | 62.2 / 68.2 |

## 2. Accepted as built

Crime lord Intelligence pace 1.2. Consular Charisma about 34 and Sentinel 30 at 50; live play carries a player's diplomacy, to revisit if Consulars feel flat in play.

## Publishing

`git push origin rebuild:main` moved main from 002694f to 705f99c, and the Pages deploy (Actions run 47276265374) succeeded.
