# m9-force-defense2: the reflex barrier is for mass threats and Force attacks

Jared, 4 Dec 2026. Decision: D-717 (amends D-716). Spec: `docs-v2/spec/force-techniques.md` section 5a. Follows `docs-v2/reports/m9-force-defense.md`.

**Not published.** Every test gate passes. The reflex no longer fires on blades, and the strike patterns now match the base commit exactly. But without heavyForce, the duel rates are still more than 3 points from m9-force-rework3 at gap 0 (+5.7), and slightly over at −40 (−4.1), −20 (+3.5) and +10 (+3.3). An isolation run traces all of it to item 2, the new answer to a thrown saber (section 4). Nothing was tuned. The work is committed and pushed on `rebuild`.

## Gates

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 2,907 green (116 s) |
| npm run test:all | **2,969 green** (1,391 s, run alone) |
| npm run sweep | 122 green (3,021 s, run alone), no broken behaviour |
| Duel rates without heavyForce vs m9-force-rework3 | **outside 3 points** at 0 (+5.7); −40 −4.1, −20 +3.5, +10 +3.3 |
| New tests | tests/m9/forceDefense2.test.ts, 15 tests |

All were run from PowerShell.

## 1. What changed

- **Reflex triggers.**
  - It fires on:
    - any Force attack (Push and every Push application, lightning and its variants);
    - heavy fire: 4 or more bolts at the character in one exchange, counting every engaged shooter (one in the bubble trap can't fire), or a heavy repeating weapon (B2s, droidekas);
    - explosions, debris and mass projectiles;
    - the bubble's falls and vacuum (see section 6).
  - It never fires on a blade or blow from the fighter one is crossing blades with, a single bolt, or a single thrown object. Against fewer shooters the exchange roll is the deflection, as before.
- **Force attacks.** The barrier is tried first, inside the contest: after the difficulty and cover, before the saber's catch of lightning, Force Control resistance or a dodge. A held barrier means no resistance roll. A torn-through barrier still leaves the resistance roll.
- **A single thrown object (Force Throw, a thrown saber).** No barrier. The defender answers with the best of three:
  - a Force catch (Move Object strength: the telekinesis ability skill for both the player and NPCs);
  - a lightsaber cut or parry (the form level, saber in hand);
  - a dodge (Agility).

  The engine picks the highest. The roll line names the answer and its terms (D-708). A thrown saber stopped by a Force catch is wrenched from its arc and drops; its outcome is now `caught` (it was `forceResisted`). This replaces the old pair of defences against a thrown saber: a deflection with the fighting skill, plus a separate Force-resistance "grab" against the control roll.
- **Raised and readied shields** still stop anything they can, lightsaber strikes included (a strike counts double). A readied order still fires on its trigger, a saber included: it's a deliberate order, not the reflex.
- **One reflex per fighter per exchange.** Tracked as `reflexAt` on the fighter's defence. Raised shields have no such limit.
- **Kept as built:** NPC barrier strength from Telekinesis, and Force-strong opponents blunting Push.

## 2. Duels, pooled, weighted by fights (gap = opponent − player)

m9-force-rework3 was re-run per pattern from commit ba0a8de with the same seeds. Its pooled rates match that report exactly. floors3b (7cc709a) is within 1 point of it, so the base commit doesn't move duels.

| Gap | n (all / no HF / HF) | All: rework3 → now | Without heavyForce | heavyForce only |
|---|---|---|---|---|
| −60 | 60 / 48 / 12 | 100.0 → 98.3 (−1.7) | 100.0 → 100.0 (0.0) | 100.0 → 91.7 (−8.3) |
| −50 | 120 / 96 / 24 | 94.2 → 95.8 (+1.6) | 96.9 → 97.9 (+1.0) | 83.3 → 87.5 (+4.2) |
| −40 | 58 / 48 / 10 | 89.8 → 86.2 (−3.6) | 95.8 → 91.7 (**−4.1**) | 63.6 → 60.0 (−3.6) |
| −30 | 356 / 284 / 72 | 82.4 → 84.3 (+1.9) | 83.8 → 84.2 (+0.4) | 76.8 → 84.7 (+7.9) |
| −20 | 244 / 196 / 48 | 76.2 → 81.6 (+5.4) | 79.2 → 82.7 (**+3.5**) | 63.8 → 77.1 (+13.3) |
| −10 | 122 / 96 / 26 | 56.3 → 61.5 (+5.2) | 64.9 → 64.6 (−0.3) | 29.0 → 50.0 (+21.0) |
| 0 | 300 / 240 / 60 | 41.4 → 49.0 (+7.6) | 41.8 → 47.5 (**+5.7**) | 39.7 → 55.0 (+15.3) |
| +10 | 473 / 382 / 91 | 25.1 → 31.5 (+6.4) | 25.5 → 28.8 (**+3.3**) | 23.3 → 42.9 (+19.6) |
| +20 | 187 / 146 / 41 | 11.2 → 15.5 (+4.3) | 11.0 → 13.0 (+2.0) | 11.9 → 24.4 (+12.5) |
| +30 | 60 / 48 / 12 | 16.1 → 16.7 (+0.6) | 16.7 → 16.7 (0.0) | 14.3 → 16.7 (+2.4) |
| +40 | 60 / 48 / 12 | 8.3 → 8.3 (0.0) | 6.3 → 4.2 (−2.1) | 16.7 → 25.0 (+8.3) |
| +50 | 120 / 96 / 24 | 2.5 → 3.3 (+0.8) | 1.0 → 1.0 (0.0) | 8.3 → 12.5 (+4.2) |

The direction has flipped: m9-force-defense lost up to 24 points, and the player now wins slightly *more* than at rework3. −40 is a bin of 48 fights, so −4.1 is 2 fights.

By pattern, all gaps, floors3b → now:

| Pattern | floors3b | now |
|---|---|---|
| balanced | 52.3 | 52.3 |
| aggressive | 49.8 | 49.8 |
| aimed | 46.8 | 46.5 |
| mixed (strikes, Push, saber throw) | 53.5 | 60.4 |
| heavyForce | 42.6 | 55.3 |

The patterns without Force are back where they were.

## 3. Defences answering threats (all sweep fights)

"Stopped" means the threat did no harm: a shield held, or no hit landed. Deflection is counted per exchange against a shooter with no shield involved; the exchange roll is the deflection.

**Duels (2,160 fights).** A shield mattered in **23.0%** of them (61% at m9-force-defense). All of these are the opponent's barrier against the player's Push: NPCs take no Force actions, and a duelist fires no volleys, so the player's reflex never fires in a duel.

| Defence | Uses | Stopped |
|---|---|---|
| Opponent's barrier (reflex) vs Push | 1,962 | 39.3% |
| Opponent's Force resistance vs Push | 1,776 | 35.5% |
| Thrown saber: lightsaber cut or parry | 1,579 | 67.6% |
| Thrown saber: dodge | 1,467 | 58.8% |
| Thrown saber: Force catch | 229 | 62.9% |

**Squads (20,580 fights, every minion row).** A shield mattered in **10.7%** of them.

| Defence | Uses | Stopped |
|---|---|---|
| Player's deflection (lightsaber vs bolts), per exchange | 509,462 | 98.7% |
| Player's barrier (reflex) vs volleys and heavy repeaters | 4,319 | 40.7% |
| Minions' dodge vs a thrown saber | 87,740 | 59.3% |
| Minions' dodge vs Push or a thrown object | 30,513 | 14.1% |

## 4. Why the duel rates are still off: the thrown saber

To isolate the cause, I ran the duel section again with only the thrown-saber defence put back the old way (fighting-skill deflection, plus the separate Force-resistance grab). Without heavyForce, every gap was within 2.4 of rework3:

| Gap | −60 | −50 | −40 | −30 | −20 | −10 | 0 | +10 | +20 | +30 | +40 | +50 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| difference | 0.0 | 0.0 | 0.0 | −1.7 | +1.2 | 0.0 | +1.1 | +0.3 | +1.4 | −2.4 | −2.1 | 0.0 |

The rest of the change (reflex triggers, barrier before resistance, one reflex per exchange) is therefore inside the gate. The whole gap comes from item 2 as written. A Force user used to get two chances against a thrown saber: the deflection, then the grab. Now they get one, the best of the three, so the player's saber throw lands more often. That lifts mixed and heavyForce.

Possible directions, for you to choose (none applied):
- Keep item 2 as written and accept the rise. Without heavyForce it's +3 to +6 at gaps −20 to +10.
- Give the Force catch a second chance after the cut or dodge fails (the old grab, now on Move Object strength instead of Force resistance).
- Make the saber throw's own numbers harder (its hit margin against duelists, now 4).

## 5. Minion rows (300 fights each, flat floor)

Before = the base commit, as in the m9-force-defense report.

### The D-158 Knight at 50, balanced

| Group | Win: before / D-716 / now | Wounded: before / D-716 / now | Shield mattered now |
|---|---|---|---|
| 10 B1 | 100 / 100 / 100 | 0.7 / 0.3 / 0.7 | 1.3% |
| 10 militia | 100 / 100 / 100 | 0.3 / 0.0 / 0.0 | 1.7% |
| 6 troopers | 99.3 / 100 / 100 | 5.7 / 1.7 / 3.0 | 13.3% |
| 6 elites | 97.7 / 99.7 / 99.3 | 20.0 / 7.3 / 10.3 | 34.7% |
| 4 Mandalorians | 97.7 / 99.7 / 98.0 | 17.3 / 3.3 / 14.7 | 25.7% |
| 6 B2 | 99.7 / 100 / 100 | 1.7 / 0.7 / 0.7 | 8.3% |
| 4 droidekas | 99.0 / 99.3 / 99.3 | 4.3 / 1.7 / 1.7 | 7.7% |

- **Heavy repeaters** (B2s, droidekas) keep their D-716 values: one heavy repeater is enough for the reflex.
- **Four Mandalorians** are a volley only while all four stand, so most of the barrier's help is gone (wounded 14.7, near the pre-shield 17.3).
- **heavyForce rows** don't move (10 B1 66.3, 13.7 wounded): the player acts with the Force every exchange, so there's no reflex.

### Consulars against squads (balanced)

| | Win: before / D-716 / now | Wounded: before / D-716 / now | Shield mattered now |
|---|---|---|---|
| Consular 30, 10 B1 | 99.7 / 99.7 / 99.7 | 3.3 / 1.3 / 1.3 | 8.7% |
| Consular 30, 6 troopers | 98.7 / 99.3 / 98.7 | 19.0 / 11.3 / 14.0 | 25.7% |
| Consular 30, 6 elites | 88.3 / 95.7 / 94.7 | 45.3 / 30.0 / 33.3 | 49.0% |
| Consular 30, 6 B2 | 97.3 / 98.3 / 98.3 | 12.0 / 8.0 / 8.0 | 25.7% |
| Consular 30, 4 Mandalorians | 89.3 / 93.7 / 92.3 | 39.3 / 24.0 / 35.7 | 31.3% |
| Consular 50, 10 B1 | 100 / 100 / 100 | 1.3 / 0.3 / 0.3 | 5.3% |
| Consular 50, 6 troopers | 98.0 / 99.7 / 99.0 | 18.0 / 10.7 / 13.0 | 24.3% |
| Consular 50, 6 elites | 93.7 / 98.3 / 97.7 | 42.7 / 25.0 / 29.3 | 45.0% |
| Consular 50, 6 B2 | 99.0 / 99.7 / 99.7 | 6.0 / 3.7 / 3.7 | 17.3% |
| Consular 50, 4 Mandalorians | 90.7 / 96.3 / 93.0 | 36.0 / 19.0 / 30.3 | 36.0% |

The barrier still clearly helps against groups of 6, and against groups of 4 much less, as the volley threshold intends.

### D-268 Sith withdrawal

**20.6%** of won duels (64 of 310), inside the 20–30% target. It was 27.8% at m9-force-defense.

| Gap | Won | Withdrew |
|---|---|---|
| −10 | 163 of 300 | 22.7% |
| 0 | 90 of 300 | 21.1% |
| +10 | 57 of 300 | 14.0% |

## 6. Choices I made (to check)

- **Falls and vacuum** still trigger the bubble's reflex. They aren't on the brief's list, but neither a lightsaber nor the body can answer them, and only a bubble stops them. Easy to remove.
- **Volley** = every engaged, untrapped shooter in the exchange where a shooter strikes. Each fires one bolt; coordination doesn't count.
- **A readied order** fires on a lightsaber strike if that's its trigger. It's a deliberate order, like a raised barrier.
- **Move Object strength** = the telekinesis ability skill (the same skill the saber throw and Force Throw roll), for the player and NPCs alike.
- **The catch drops the saber:** a thrown saber stopped by a catch drops, like the old grab. A cut or dodge doesn't drop it.
- **Tests changed:**
  - `tests/m9/forceDefense.test.ts`: the reflex fixture is now a 4-bolt volley, and the torn-through duel test uses a heavy repeater.
  - `tests/engine/forceResistance.test.ts`: the thrown-saber wrench now comes from a Force catch, with outcome `caught`.

## 7. Accepted as reported (from the brief)

- D-268 withdrawal inside 20–30%.
- Force Control as the resistance roll.
- **Tutaminis check (asked).** Tutaminis (`forceAbsorb`) exists only as an unopposed self-power: an action group and a load of 0.2. No duel rule absorbs incoming energy with it, for Oteg or anyone, before or after D-716. So Oteg's lower resistance (−30.6) isn't made up by Tutaminis in a fight. An energy-absorbing reaction (against lightning and bolts) would be new work, and is open for you.
- The bubble stays the user plus one.
