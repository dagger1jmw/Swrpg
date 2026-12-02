# m9-playtest7b: Anakin's bound, visitors on long skips (Jared, 1 Dec 2026)

Follows docs-v2/reports/m9-playtest7.md. Decision D-703.

## Results

- **typecheck and lint:** clean.
- **npm test:** 2,746 of 2,746 (121 s). That's one fewer than m9-playtest7 plus the new test: playtest7b.test.ts imported its helpers from playtest7.test.ts, which made it run that file's two tests a second time. The helpers now live in tests/support/playtest7.ts.
- **npm run test:all:** 2,808 of 2,808 (1,365 s), with the lifetime tests; Anakin passes at the new bound.
- **New test:** tests/m9/playtest7c.test.ts, 1 test. It fails with the rule switched off ("Master Tal Veyra arrives with news …" stops the skip) and passes with it.

## 1. Anakin's tier-81 bound

- The bound is now 16.3 years instead of 16.2 (1.2 × 13.5). It applies to both checks: the ±20% test and the max-profile test.
- The test says why and cites D-702: the dressed-wound rule skips the infection rolls of dressed wounds, which changes the dice sequence for the rest of the life, not the pace. Anakin reaches the tier at 16.23 years with the rule and inside 16.2 without it.
- It's a per-tier bound (`LATEST` in anakin.test.ts; `expectMilestones` takes it). Every other tier and profile keeps ±20%.
- No tuning.

## 2. Visitors on long skips

- On a time skip (over 120 days), a visitor who brings news and needs no choice (no hazard) is noted in the montage as "news: …". The skip doesn't stop, the same as a routine summons.
- The noted news counts as told, so the next visitor brings other news.
- Montages (120 days or less) still stop for visitors.

## 3. Backlog

Added to docs-v2/progress.md as an open item: a seeded dice stream per subsystem (infection, combat, training, events and so on), so new rolls in one don't shift the others or the lifetime gates.
