# m9-force-defense: Force barrier, protection bubble and Force resistance

Jared, 4 Dec 2026. Decision: D-716. Spec: `docs-v2/spec/force-techniques.md` section 5a; catalog `force-catalog-m6.md` section 5c. Follows `docs-v2/reports/m9-floors3b.md` (D-715).

**Not published.** Every test gate passes, but the duel rates moved more than 3 points from m9-force-rework3 at several gaps (section 6). Nothing was tuned. The work is committed and pushed on `rebuild` for your call.

## Gates

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 2,892 green (116 s) |
| npm run test:all | **2,954 green** (1,438 s, run alone). A first run shared the CPU with the sweep and the Consular baseline: 8 timeouts (3,464 s), with no wrong results. The same tests take the same times on the base commit (4-5 s against a 5 s limit). |
| npm run sweep | 122 green (4,220 s; ran alongside test:all), no broken behaviour |
| Duel rates vs m9-force-rework3 | **outside 3 points** at gaps -40, -30, -10, +10, +20, +30, +40 |
| New tests | tests/m9/forceDefense.test.ts, 40 tests |

All were run from PowerShell.

## 1. What was built

- **Strength.** Barrier and bubble strength = the Push technique's strength (Telekinesis x the Push step factor), less 10 x the application's first-use penalty while it is unfamiliar.
- **The reflex (A).** Automatic from barrier strength 25 and bubble strength 50. There are two rolls, every term named (D-708):
  - Reaction: d20 + strength/10 + Force Sense x 0.25/10 + precognition's warning (+2) − surprise (6), against the threat's speed.
  - Hold: shield strength against the attack's power.
  - It costs load win or lose (barrier 0.3, bubble 0.5), and the Tactics card has a "Reflex barrier" toggle.
  - Each use is 0.25 h of Push practice and counts as one use of the application.
- **The raised barrier (B).** The turn's action; the holder defends only, and any attack drops the barrier.
  - It lasts 1 + strength/20 hits. Lightsaber, lightning and heavy hits count double.
  - It can be cast on an ally or a foe (hold-back contest). Suppression or Breach collapses it as a contest.
  - It is free outside combat from strength 40.
- **The protection bubble (C).** Personal (the user plus one).
  - It needs stillness and lasts 2 + strength/15 hits.
  - It also stops vacuum, explosions and falls, and costs a striker 2 Vitality on contact.
  - Below strength 35 it holds only one exchange.
  - The trap opens at bubble strength 60. A trapped foe's shots rebound on them; they break out by pounding the bubble down or with Breach.
- **Force resistance (D).** Force Control alone. The aura (+3), immunity from Force Control 90 (80 for Sentinels), and the dark-pull reduction.
- **Standing orders (E).** From strength 50; below that, refused with the reason.
- **Story hazards (F).** `hazardResolved` and terrain hazards roll the same reflex. A held shield means no wound; torn through means half. The line goes in the RESOLVED block.
- **UI.** Shield buttons on the Force actions, the reflex and aura toggles, and a held-shield row with hits left and "Drop it".

## 2. Choices I made (all invented, to tune)

- **Threat speeds:**

  | Threat | Speed |
  |---|---|
  | Lightning | 15 |
  | Blaster, projectile | 14 |
  | Saber, explosion | 13 |
  | Melee | 12 |
  | Push, debris | 11 |
  | Thrown object | 9 |
  | Fall, vacuum | 8 |

  The bubble's reflex gets +3 difficulty.
- **Attack power:** a weapon's base damage x 1.25; a hazard's D x 2.
- **Torn through:** a strike lands one quality step lower; lightning or a thrown object at x0.5; a Push still lands.
- **When there's no reflex:** none in spars or a Force-null bubble. It needs the Force meter within 1.0, and it is off while acting with the Force this exchange.
- **Load mapping:** 0.1 load per catalog point (barrier 2 a round = 0.2).
- **Readied orders** fire once.
- **The trap** is player-only (NPCs take no Force actions in duels).
- **Force Resistance** moved from Tutaminis to Control Pain (Self).
- **The dark pull** uses a smoothstep share: 0 at Force Control 40, up to 0.6 at 100.
- **Terrain footing accidents** get no reflex. Narrated hazards and terrain hazards do.

## 3. Lore check

The three Wookieepedia pages returned HTTP 402 to the fetch. I used the 2026-11-20 corrections already in `Docs/SWRPG lore/SW_Force_Abilities_Forms_v3_complete.md`, which were checked against the same pages. They cover:
- Barrier: its aliases; it can be raised around self, a friend or a foe; it holds a few attacks depending on strength; it blocks matter, energy and sound (Kenobi and the sonic grenades).
- Bubble: stillness to cast and to hold; the trap.
- Resistance: immunity once mastered; Sentinels specialize in it.

Nothing contradicts the brief except one point, logged as an override in D-716: the lore file's bubble is a shell "large enough to protect multiple people", and the brief makes it personal (the user plus one). Shared war-shields are logged for later.

## 4. Force resistance (D18-D22)

- **D18, Force Control alone.** Of 51 canon Force users, checked at every anchor date, 2 had a higher Barrier or Absorb than Force Control and now resist lower: **Oteg** (−30.6 at worst) and **Ragate** (−5.6). No generated archetype changes at ages 20, 30, 50 and 80.
- **D20, immunity.** Only matters when the player uses a mind or status power on an NPC (NPCs take no Force actions in duels). It is wired into the mind-contest card.
- **D22, a Sentinel at Force Control 90 near a Sith artifact.** The pull goes from ×1.50 before to **×1.22** after (share 0.556 of the excess removed). Engine function only: the alignment and pressure system isn't built (`STUB_DARK_PRESSURE = 0`).

## 5. Tests changed

- `tests/features/worldGates.test.ts`: the threshold for Malgus draws went from above 5 to above 2. His reflex barrier catches some blows (3 draws now).
- `tests/turn/combatPipeline.test.ts`: the opponents' reflex is off in "a typed sequence uses one narration call". Darth Vek's barrier caught the Push, and the narration check asked for a rewrite. The test counts calls, not barriers.
- The sweep gained the Consular rows and a "shield" column (fights where a shield went up).

## 6. Balance (nothing tuned)

### Duels, pooled over every pattern, weighted by fights

| Gap | Fights | m9-force-rework3 | now | difference | shield mattered |
|---|---|---|---|---|---|
| -60 | 60 | 100.0 | 100.0 | 0.0 | 3% |
| -50 | 120 | 94.2 | 96.7 | +2.5 | 8% |
| -40 | 53 | 89.8 | 66.0 | **-23.8** | 100% |
| -30 | 354 | 82.4 | 78.5 | **-3.9** | 79% |
| -20 | 240 | 76.2 | 77.1 | +0.9 | 55% |
| -10 | 133 | 56.3 | 39.8 | **-16.5** | 49% |
| 0 | 295 | 41.4 | 43.7 | +2.3 | 77% |
| +10 | 468 | 25.1 | 17.7 | **-7.4** | 70% |
| +20 | 194 | 11.2 | 5.1 | **-6.1** | 60% |
| +30 | 63 | 16.1 | 6.3 | **-9.8** | 79% |
| +40 | 60 | 8.3 | 1.7 | **-6.6** | 28% |
| +50 | 120 | 2.5 | 0.0 | -2.5 | 28% |

A barrier or bubble went up in **61% of duels** and **18% of Jedi fights against squads**.

**Why the duel rates moved.** NPC duelists get the reflex too. Their shield strength follows their Telekinesis, not the form levels the sweep sorts fights by. A probe of 60 duels per matchup showed:

| Matchup | Player barrier | NPC barrier | NPC's barrier held | Player won |
|---|---|---|---|---|
| Knight 50 vs Sith Lord 70 | 55.8 | 80.3 | 220 strikes (138 torn through) | 47 of 60 |
| Knight 30 vs Sith Lord 70 | 35.3 | 75.3 | 124 | 18 of 60 |
| Master 50 vs Jedi Knight 25 | 55.8 | 32.0 | 87 | 57 of 60 |

- The Sith Lords at 70 sit at gap −40 and −10. They are where most of the drop comes from, and their fights stretch to about 85-135 exchanges.
- The **heavyForce** pattern loses most: its Push and saber throws are blocked or torn down, and acting with the Force switches off the player's own reflex for the exchange.
- The **Padawan** rows don't move (barrier 21.8, below the reflex threshold of 25).

Possible directions, for you to choose (none applied):
- Give NPCs the reflex only at a lower rate, or only from a higher strength.
- Weigh the hold contest by the form gap as well as Force strength.
- Make the reflex's load stop NPCs more often (they currently never run dry in a duel).
- Accept the change: shields make Force strength count in duels, and the sweep bins by form, not Force strength.

### D-268 Sith withdrawal

**27.8%** of won duels (83 of 299), against 20.6% at m9-floors3. Still inside the 20-30% target.

| Gap | Won | Withdrew |
|---|---|---|
| -10 | 177 of 300 | 31.1% |
| 0 | 79 of 300 | 22.8% |
| +10 | 43 of 300 | 23.3% |

### The D-158 Knight at 50 against squads (300 fights each, flat floor)

| Group | Pattern | win before → now | wounded before → now | shield mattered |
|---|---|---|---|---|
| 10 B1 | balanced | 100.0 → 100.0 | 0.7 → 0.3 | 3% |
| 10 B1 | mixed | 100.0 → 100.0 | 0.7 → 0.7 | 1% |
| 10 B1 | heavyForce | 66.3 → 66.3 | 13.7 → 13.7 | 0% |
| 10 militia | balanced | 100.0 → 100.0 | 0.3 → 0.0 | 3% |
| 6 troopers | balanced | 99.3 → 100.0 | 5.7 → 1.7 | 20% |
| 6 elites | balanced | 97.7 → 99.7 | 20.0 → 7.3 | 43% |
| 6 elites | mixed | 100.0 → 99.7 | 12.0 → 9.0 | 17% |
| 4 Mandalorians | balanced | 97.7 → 99.7 | 17.3 → 3.3 | 52% |
| 4 Mandalorians | mixed | 100.0 → 100.0 | 5.7 → 3.7 | 12% |
| 6 B2 | balanced | 99.7 → 100.0 | 1.7 → 0.7 | 8% |
| 4 droidekas | balanced | 99.0 → 99.3 | 4.3 → 1.7 | 8% |

The heavyForce rows don't change (the player acts with the Force every exchange, so no reflex).

### Consulars against blaster squads (300 fights each, balanced)

| | win before → now | wounded before → now | shield mattered |
|---|---|---|---|
| Consular 30, 10 B1 | 99.7 → 99.7 | 3.3 → 1.3 | 10% |
| Consular 30, 6 troopers | 98.7 → 99.3 | 19.0 → 11.3 | 34% |
| Consular 30, 6 elites | 88.3 → 95.7 | 45.3 → 30.0 | 60% |
| Consular 30, 6 B2 | 97.3 → 98.3 | 12.0 → 8.0 | 26% |
| Consular 30, 4 Mandalorians | 89.3 → 93.7 | 39.3 → 24.0 | 63% |
| Consular 50, 10 B1 | 100.0 → 100.0 | 1.3 → 0.3 | 7% |
| Consular 50, 6 troopers | 98.0 → 99.7 | 18.0 → 10.7 | 37% |
| Consular 50, 6 elites | 93.7 → 98.3 | 42.7 → 25.0 | 54% |
| Consular 50, 6 B2 | 99.0 → 99.7 | 6.0 → 3.7 | 17% |
| Consular 50, 4 Mandalorians | 90.7 → 96.3 | 36.0 → 19.0 | 62% |

Noticeably better, not untouchable. Elites and Mandalorians still wound a Consular in 19-30% of fights and win 2-6% of the time. The Consular rows are new in the sweep; the "before" column was run from the same code on the base commit (198 s).

## 7. Open

- The duel balance above: your call before publishing.
- NPCs take no Force actions in duels. So the aura, immunity in combat, Breach or Suppression against a barrier, and ally barriers are engine rules that no duel reaches yet.
- Shared war-shields among several Jedi (Wall of Light's company): logged for later.
