# m9-fix-trials: the Initiate Trials match readiness (Jared, 29 Nov 2026)

Decision D-602 (decisions.md, 2026-11-29). Tests: tests/m9/fixTrials.test.ts.

## What changed

1. **No attempt before the character is ready.** The Trials open only when every requirement is met, the Forms II-VI competence included. Until then the Attempt button is disabled and the Rank card lists what is missing ("the Initiate Trials open when you have: age 10; ...; 4 of Forms II-VI at 18 or more (now 0 of 5)"). The notice, the skip stop and "Skip until the Trials open" wait for the same moment.
2. **The pass chance follows readiness.** Each check's DC is 5 + the minimum / 10, so at the minimum the d20 needs 5 (16 faces of 20). A readiness bonus raises the whole gain over the minimum to 3 points at the well-prepared level (Form I 34, Force Control 25), linearly. A natural 1 always fails.
3. **A failure costs time, not the career.** The retake waits 123 days (about four months); the Knight Trials keep 368. No failure limit for the Initiate Trials: the age-13 Council of Reassignment is the only end. The Rank card and the result line give the next attempt's date.

## Measured pass rates (6,000 seeds each)

| Readiness | Pass rate |
| --- | --- |
| At the minimums (Form I 24, Force Control 19) | 64.0% |
| Jared (Shii-Cho 34, Force Control 22) | 81.3% |
| Well above (34, 25) | 90.1% |
| Far above (80, 80) | 90.1% (the natural-1 rule caps it at 90.25%) |

The Average (the test start's closed form):

| Age | Shii-Cho | Force Control | The Trials |
| --- | --- | --- | --- |
| 10 | 23.6 | 17.7 | not open (both minimums and the competence missing) |
| 11 | 25.4 | 19.2 | open, 64.0% |
| 12 | 27.2 | 20.6 | open, 64.0% |

The d20 moves in 5% steps, so a little readiness above the minimum shows only once it adds a whole point (the Average's 11 and 12 sit on the same step). If you want a smooth curve, it needs a non-d20 roll for this trial; not built.

The full path from 7 to Padawan with no dice chosen: 6 of 6 seeds were chosen as a Padawan.

## Results

- npm test: 2,416 of 2,416 green (76 s).
- typecheck and lint: clean.
- test:all: 2,478 of 2,478 green (1,133 s); the rank ages (lifetime suite) hold.

## Tests corrected for the ruling

tests/m7/ranks.test.ts (the Knight Trials' wait is now shown as a date), tests/repro/b11 and tests/m9/playtestFixes (the block lists every missing requirement; the opening notice no longer needs a competence line).
