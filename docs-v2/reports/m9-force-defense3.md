# m9-force-defense3: the Force catch as a second chance

Jared, 4 Dec 2026. Decision: D-718 (amends D-717). Spec: `docs-v2/spec/force-techniques.md` section 5a. Follows `docs-v2/reports/m9-force-defense2.md`.

**Accepted and published (Jared, 4 Dec 2026).** The catch rolls Move Object strength and a catch disarms; the −6.1 at gap −10 is the intended risk of throwing a saber at a stronger telekinetic. The original status follows.

Every test gate passes. Without heavyForce, the duel rates are within 2.4 points of m9-force-rework3 at every gap but one: gap −10 is −6.1 (6 fights of 97). The cause is the skill the catch rolls (section 3). My m9-force-defense2 isolation, which the brief relied on, rolled the old grab on **Force Control**. The brief's catch rolls **Move Object strength**, and for the Sith Lords at that gap Move Object is much higher. Run on Force Control, the same build is within 2.1 at every gap. Nothing was tuned. The work is committed and pushed on `rebuild`.

## Gates

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 2,908 green (117 s) |
| npm run test:all | **2,970 green** (1,389 s, run alone) |
| npm run sweep | 122 green (3,003 s, run alone), no broken behaviour |
| Duel rates without heavyForce vs m9-force-rework3 | within 2.4 except **gap −10: −6.1** |

All were run from PowerShell.

## 1. What changed

Thrown sabers and single thrown objects (Force Throw):

1. **The first answer** is the better of a lightsaber cut or parry (the form level, saber in hand) and a dodge (Agility). A tie goes to the dodge.
2. **The second chance.** If the first answer fails and the defender can use the Force (a Force user, not in a Force-null bubble, not already acting with the Force this exchange), a Force catch rolls d20 + Move Object strength / 10.
   - Against a thrown object it rolls against the throw's own roll.
   - Against a thrown saber it rolls against the thrower's control roll, as the old grab did.
   - It stops the object when it rolls higher. A caught saber is wrenched from its arc and drops (outcome `caught`).
3. **Both rolls are on the line** with their terms named (D-708), for example "Sith's lightsaber cut or parry: d20 … + Soresu …; Force catch: d20 … + Move Object strength …". The records keep them as `resist`/`resistKind` plus `catchRoll` (Force Throw), and `answer`, `catchRoll` and `caught` (each thrown-saber hit).

Unchanged from D-717: the reflex triggers, the barrier before resistance, one reflex per exchange, and raised and readied shields.

## 2. Duels, pooled, weighted by fights (gap = opponent − player)

The baseline is m9-force-rework3, re-run per pattern at ba0a8de.

| Gap | n (no HF) | Without heavyForce | All patterns | heavyForce only |
|---|---|---|---|---|
| −60 | 48 | 100.0 → 100.0 (0.0) | 100.0 → 100.0 | 100.0 → 100.0 |
| −50 | 96 | 96.9 → 97.9 (+1.0) | 94.2 → 94.2 | 83.3 → 79.2 |
| −40 | 48 | 95.8 → 93.8 (−2.0) | 89.8 → 86.7 | 63.6 → 58.3 |
| −30 | 284 | 83.8 → 83.8 (0.0) | 82.4 → 81.7 | 76.8 → 73.6 |
| −20 | 195 | 79.2 → 77.4 (−1.8) | 76.2 → 73.4 | 63.8 → 56.5 |
| −10 | 97 | 64.9 → 58.8 (**−6.1**) | 56.3 → 55.3 | 29.0 → 42.3 |
| 0 | 239 | 41.8 → 43.1 (+1.3) | 41.4 → 44.0 | 39.7 → 47.5 |
| +10 | 382 | 25.5 → 24.6 (−0.9) | 25.1 → 26.0 | 23.3 → 31.9 |
| +20 | 146 | 11.0 → 11.0 (0.0) | 11.2 → 13.0 | 11.9 → 20.5 |
| +30 | 49 | 16.7 → 14.3 (−2.4) | 16.1 → 14.1 | 14.3 → 13.3 |
| +40 | 48 | 6.3 → 4.2 (−2.1) | 8.3 → 3.3 | 16.7 → 0.0 |
| +50 | 96 | 1.0 → 1.0 (0.0) | 2.5 → 5.0 | 8.3 → 20.8 |

heavyForce bins hold 12 to 91 fights, so its column moves a lot either way.

By pattern, all gaps, floors3b → now:

| Pattern | floors3b | now |
|---|---|---|
| balanced | 52.3 | 52.3 |
| aggressive | 49.8 | 49.8 |
| aimed | 46.8 | 46.5 |
| mixed | 53.5 | 49.5 |
| heavyForce | 42.6 | 46.3 |

At m9-force-defense2, mixed was 60.4 and heavyForce 55.3. The rise is gone, and mixed now sits a little *below* floors3b: the catch is stronger than the old grab against some opponents.

## 3. Why gap −10 is off: the catch's skill

The same build, with the catch rolling on Force Control instead of Move Object strength (a temporary run, not committed):

| Gap | −60 | −50 | −40 | −30 | −20 | −10 | 0 | +10 | +20 | +30 | +40 | +50 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Move Object (built) | 0.0 | +1.0 | −2.0 | 0.0 | −1.8 | **−6.1** | +1.3 | −0.9 | 0.0 | −2.4 | −2.1 | 0.0 |
| Force Control (test) | 0.0 | +1.0 | −2.0 | −0.3 | −1.8 | −2.0 | +1.3 | −0.4 | −0.7 | +1.7 | −2.1 | 0.0 |

The gap −10 bin holds the Sith Lords at 70 against the Knight at 50. Their Move Object strength is 84.5 against Force Control 67.2, so they catch the player's thrown saber far more often (and disarm the player) than the old Force-Control grab did. My m9-force-defense2 report pointed at that isolation run without making clear it used Force Control. That's the gap between the brief's expectation and this result.

Possible directions, for you to choose (none applied):
- Keep Move Object strength (the lore's catch is telekinesis) and accept −6.1 at gap −10. It's 6 fights of 97, and the all-patterns rate there is −1.0.
- Roll the catch on Force Control. Every gap is then within 2.1.
- Keep Move Object but let a catch only stop the blade, not drop it. That's untested; the drop is what costs the player the duel.

## 4. Defences answering threats

**Duels (2,160 fights).** A shield mattered in **23.5%**.

| Defence (the opponent's) | Uses | Stopped |
|---|---|---|
| Barrier (reflex) vs Push | 2,059 | 38.5% |
| Force resistance vs Push | 1,941 | 36.5% |
| Thrown saber: lightsaber cut or parry (first) | 1,796 | 68.6% |
| Thrown saber: dodge (first) | 1,854 | 56.0% |
| Thrown saber: Force catch (second chance, when the first failed) | 1,340 | 31.9% |

**Squads (20,580 fights).** A shield mattered in **10.7%**. Minions have no Force catch, so these rows are identical to m9-force-defense2:

| Defence | Uses | Stopped |
|---|---|---|
| Player's deflection, per exchange against a shooter | 509,462 | 98.7% |
| Player's barrier vs volleys and heavy repeaters | 4,319 | 40.7% |
| Minions' dodge vs a thrown saber | 87,740 | 59.3% |
| Minions' dodge vs Push | 30,513 | 14.1% |

## 5. Minion rows and D-268

- Every Knight at 50 and Consular row is identical to m9-force-defense2 (that report's section 5); minions have no Force catch. For example, the Knight at 50 vs 6 elites, balanced: win 99.3, wounded 10.3. Consular 30 vs 6 elites: win 94.7, wounded 33.3.
- D-268 withdrawal: **20.6%** (64 of 310 won), inside 20–30%.

## 6. Approved as built and logged (from the brief)

- **Approved:** falls and vacuum trigger the bubble's reflex; a standing order fires on its named trigger, a lightsaber strike included; the Mandalorian volley counts only while 4 are firing (their rockets count as explosions once rockets exist in fights).
- **Backlog (no change now):** NPCs using the Force in duels, as one later item. That covers NPC Force powers, Tutaminis absorbing lightning and energy (which would offset Oteg's lower resistance), the aura, immunity, Breach and Suppression against barriers, and barriers on allies.

## 7. Tests

- `tests/m9/forceDefense2.test.ts`: the thrown-object block was rewritten for the two-step answer:
  - the first answer is cut or dodge, never the catch;
  - the catch rolls only after a failure and only for a defender who can use the Force (not while acting with it);
  - both rolls appear on the line;
  - a thrown saber caught drops with outcome `caught`.
- The fixtures' Agility was lowered to 30 so the cut is the first answer.
