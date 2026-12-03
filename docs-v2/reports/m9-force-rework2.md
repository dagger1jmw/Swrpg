# m9-force-rework2: Force Output for Jedi, Knight practice, rulings

Jared, 3 Dec 2026. Decision: D-710. Spec: `docs-v2/spec/force-techniques.md`. Follows `docs-v2/reports/m9-force-rework.md` (D-709). Inventory: `docs-v2/spec/force-power-inventory.md`.

## Gates

| Gate | m9-adaptation | m9-force-rework | m9-force-rework2 |
|---|---|---|---|
| npm run typecheck, npm run lint | clean | clean | clean |
| npm test | 2,791 green (133 s) | 2,817 green, 1 timeout (164 s) | 2,830 green (118 s) |
| npm run test:all (lifetime gates) | 2,853 green (1,346 s) | 2,879 green, 1 timeout (1,591 s) | 2,892 green (1,452 s); every lifetime gate passes |
| npm run sweep | 122 green (2,364 s) | 122 green (6,282 s, contended) | 122 green (3,332 s); no broken behaviour |
| Pooled duel win rates | section 9 | 2-9 points lower | within 3 points at most gaps, but 6.6 short at -20 and 11.8 short at -10 (section 9) |

**Not published.** Every gate passes, but the duel rates are not within a few points of m9-adaptation at every gap. Section 9 isolates the cause. It is the first-use penalty on the scripted player's saber throw and Force throw, not Push, Barrier or Lightning. Nothing was tuned; the fix is a ruling for Jared (open question 1).

Other long runs: the Inquisitor paces took 52 s on base and 56 s on head. The two-archetype day-loop harness took 72 s, and the nine isolation duel runs took 38 s and 28 s in two parallel batches.

## 1. Force Output for Jedi

**Rule.** Every Force Control XP a Jedi gains also gives a share of it to Force Output, on top: no hours move, and Force Control and Force Sense keep all of theirs. This is the D-191 share rule, beside D-495's Force Sense tracking. Creation (the closed form) adds the same share of Force Control's phase pace, focus included.

The shares are invented, starting from the brief's 50/30/20 example and weighted by archetype:

| Archetype | Output share of Force Control XP |
|---|---|
| Guardian | 0.6 |
| Sentinel | 0.4 |
| Consular | 0.25 |
| Other Jedi | 0.4 |

The data is in `src/data/archetypes.ts` (`JEDI_OUTPUT_SHARE`). The discipline weights are unchanged.

**How it differs from the brief.** The brief asked for a share of the Order's Force blocks. The share applies to all Force Control XP instead, so the Knight years (no Order blocks) still train Output and the closed form's Knight pace matches the loop. It is also not a split: taking 20% from Force Control would have moved every core gate.

**Lifetime gates.** All pass with the first split, so the split was not tuned. The core stats sit where they were: on the Guardian's day loop, Force Control matches HEAD to the decimal. Willpower drifts slightly lower at 70 (99.6 against 101.5); the cause is not traced (open question 7).

**Guardian Knight (closed form) against the old D-191 kit:**

| Age | Force Output | Telekinesis now (old) | Push now (old) |
|---|---|---|---|
| 30 | 36.6 | 35.3 (43.2) | 35.3 (36.6) |
| 50 | 45.0 | 57.2 (53.1) | 55.8 (45.0) |
| 70 | 52.1 | 68.9 (61.4) | 67.2 (52.1) |

At m9-force-rework they were 23.5 / 23.5 at 30. From 40 on both are above the old levels. At 30 Telekinesis is 7.9 short, because the step is still "practised" at Knighthood.

**Day loop, Guardian 30 to 70:**
- Force Output goes from 36.6 to 56.4.
- Telekinesis goes 35.3, 50.5, 56.7, 68.4, 74.7 (by decade).
- Move Object reaches specialist by 40.
- At HEAD it was flat at Force Output 0, with Telekinesis 23.5 to 36.2.

**Other kits (closed form, Knight 30 / Master 50 / 70):**

| Archetype | Force Output | Telekinesis | Other |
|---|---|---|---|
| Consular | 20.0 / 20.9 / 21.8 | 27.6 / 28.9 / 38.3 | Mind Trick 43.3 / 53.1 / 77.4 |
| Sentinel | 28.2 / 33.3 / 37.7 | 31.9 / 47.6 / 55.4 | |
| Sith Warrior | | 33.2 / 51.5 / 61.4 | Lightning 24.8 / 31.0 / 48.1 |
| Inquisitor | | 36.2 / 64.9 / 82.3 | Lightning 46.6 / 76.4 / 95.6 (loop: 46.6 to 102.3) |

**The scripted sweep player (`devCharacter`): now / m9-adaptation / m9-force-rework:**

| Character | Push | Telekinesis | Barrier now |
|---|---|---|---|
| Padawan 16 | 21.8 / 22.7 / 14.6 | 21.8 / 26.7 | 21.8 |
| Knight 30 | 35.3 / 36.6 / 23.5 | 35.3 / 43.2 | 35.3 |
| Knight 50 | 55.8 / 45.0 / 28.9 | 57.2 / 53.1 | 55.8 |

## 2-4. Rulings applied

- **Curriculum hours stay on top of core-stat training.** Practising a technique also exercises the core stats it reads, so the same hours count for both. `ORDER_SHARE_CUTS_CORE` is false and its comment now gives the ruling.
- **Move Object stays in the Sith curriculum** (thrown objects, saber throw).
- **Source rates:**

| Situation | Rate |
|---|---|
| Teacher | ×1.0 |
| Learning from a holocron or text | ×0.7 |
| Learning a new technique with no source | ×0.3 |
| Practising a known technique without a teacher (alone or from a text) | ×0.8 |

  A text is never worse than no source. The engine's `practiceRate(source, learning)` returns these rates. A plan session rates each technique at its own rate: one already known at ×0.8, one still being learned at its source rate.

## 5. The Knight's technique block

From Knighthood on (Knight, Master, Lord), the first 1 h of each training day's Force work also practises the known techniques (`KNIGHT_TECHNIQUE_HOURS`). Force work means Force Control, Force Sense and Force Output sessions; the scheduler marks them with `techniqueHours`.
- The rate is ×0.8 without a teacher.
- The hours are split by the archetype's curriculum weights over the known techniques (`splitKnown`), or by the player's own practice plan if there is one. The player edits that plan on the routine card, which names the block.
- The same hours count for both: core XP is unchanged.

**Why inside the existing hours, not a new hour.** A new hour of Force drill would have added about 1 h a day of Force Control training to every Knight and moved the lifetime gates.

**Closed form.** Each Knight year adds min(1 h, the fill's Force-work hours) a day, plus the fill's ability drills, at ×0.8, split over the techniques known at Knighthood.

Tests: `tests/m9/forceRework2.test.ts` checks that the block is marked, capped at 1 h, follows the plan, and that a Padawan has none.

## 6. Inquisitor paces

`npm run paces` was run on base 5f57736 and on m9-force-rework (52 s and 56 s). The Knight row's measured ratios were applied:

| Stat | Ratio | Pace before | Pace after |
|---|---|---|---|
| Force Control | ×1.29 | 0.356 | 0.458 |
| Willpower | ×1.74 | 0.648 | 1.127 |
| Force Knowledge | ×0.73 | 0.556 | 0.405 |
| Meditation | ×0.90 | 0.236 | 0.213 |
| Endurance | ×1.03 | 0.031 | 0.032 |

Force Sense keeps its own pace: its rise is D-495's tracking of Force Control. The Padawan row moved 3% or less and is kept.

Generated Inquisitor NPCs keep the Knight Willpower pace 0.648 that their D-499/D-500 calibration was set on (`NPC_WILLPOWER_KNIGHT_PACE`). With the new pace, Darth Acina's line sat 9.4 over her sheet (D-500 allows under +3), and Ragate's line went from 76.09 to 82. See open question 2.

## 7. The montagePipeline timeout

"A significant world event stops the montage early" now has a 7 s limit, with a comment: base fails the 5 s limit too under 8 workers on this machine. This session's `npm test` had no timeouts.

## 8. Applications

The inventory has 166 application rows; 58 were missing and are added. Their thresholds and tiers are invented. The data now holds **213** applications (was 155). `tests/m9/forceRework2.test.ts` checks that every inventory row is covered.

**Added (58):**
- **Sand Levitation group and the body:** Sand Levitation, Force Punch, Force Kick, Force Stick, Art of Movement, Contort/Escape, Memory Enhancement.
- **Self-control:** Remain Conscious, Control Disease, Return to Consciousness, Restful Sleep, Place in Hibernation, Quy'tek Meditation, Meditation of Emptiness.
- **Healing others:** Control Another's Pain, Remove Another's Fatigue, Detoxify Another, Control Another's Disease, Purification (healing), Curato Salva.
- **Sensing:** Life Detection, Clear Mind, Weather Sense, Predict Disaster, Life Web, Sense of the Veshet (Nightsisters).
- **The senses:** Force Smell, Shift Sense, Shadow Vision, Eyes of the Force, Ears of the Chiroptix (Nightsisters), Poison Sense and Hyperthermia (tasar crystal bearers).
- **Seeing ahead:** Sense Path, Thoughtful Looking, Ice Image (the Doomed).
- **Telepathy and the mind:** Animal Telepathy, Beast Language, Truth Sense, Merge Senses, Force Call, Mind Touch, Ion Generation (tasar).
- **Illusion:** Dim Other's Senses, Mnemotherapy, Dreamscape, Mesmerism (Nightsisters), Mirror Illusion (Fallanassi).
- **Lightning:** Lightning Burst, Sickening Blast, Hassat-durr, Lightning Bomb, Lightning Storm.
- **Elements:** Convection, Fireball Belch (Thok), Noise Dampening, Sound Mimicry, Adiabatic Shield.

**Aliases (7 rows already in the data under another name):**

| Inventory row | Entry in the data |
|---|---|
| Battle sense | Battle Precognition |
| Daen nosi | Locate Nexus |
| Force Track | Track by the Force |
| Force projection | Doppelganger |
| Force storm (weather) | Summon Storm |
| Injure/Kill | Force Kill |
| Resist Stun | Stun Negation |

**Not applications here (7):**
- Glowball, Golden Flash, Mass Force Drain and Attune Armor sit on separate techniques.
- Consume Essence, Fighting-sight and Summon Fear are separate techniques in the data (open question 3).

## 9. Duel balance

The win rates are the scripted player's duels against named opponents, pooled over every pattern at each skill gap and weighted by fights (about 60-475 fights per gap). The gap is opponent level minus player level.

| Gap | m9-adaptation | m9-force-rework | now | now − adaptation |
|---|---|---|---|---|
| -60 | 100.0 | 98.2 | 96.6 | -3.4 |
| -50 | 95.8 | 94.0 | 93.4 | -2.4 |
| -40 | 89.6 | 83.9 | 93.0 | +3.4 |
| -30 | 83.3 | 74.1 | 80.6 | -2.7 |
| -20 | 75.8 | 67.2 | 69.2 | -6.6 |
| -10 | 59.8 | 50.8 | 48.0 | -11.8 |
| 0 | 43.6 | 36.1 | 41.0 | -2.6 |
| +10 | 27.8 | 22.6 | 23.0 | -4.8 |
| +20 | 13.3 | 12.8 | 10.1 | -3.2 |
| +30 | 19.0 | 10.6 | 15.6 | -3.4 |
| +40 | 4.5 | 3.3 | 3.3 | -1.2 |
| +50 | 3.5 | 0.8 | 1.7 | -1.8 |

D-268 Sith withdrawal share: 20.6% of won duels (m9-adaptation 20.6%, m9-force-rework 20.7%; target 20-30%).

**Isolation.** Each run is the sweep's named-duel block with the same seeds and one change switched off: a temporary environment switch, since removed. The no-switch run reproduces the sweep exactly.
- **Push:** the scripted Jedi's Push at m9-adaptation (Push and Telekinesis levels back to the m9-adaptation values, Force Output 0, no application gating, no first-use penalty).
- **Barrier:** no Barrier in the opponents' Force resistance.
- **Lightning:** the Inquisitor's pre-Lightning paces. In a lethal duel NPCs never cast Force actions, so the Sith's Lightning reaches the duel only through the re-measured Inquisitor paces: higher Force Control means more Force resistance against Push and throws.
- **All three:** every switch off at once.
- **Push, split into its parts:** levels only, first-use penalty only, gating only, Force Output only.

| Gap | none | Push | Barrier | Lightning | all three | levels | first-use | gating | Force Output |
|---|---|---|---|---|---|---|---|---|---|
| -60 | 96.6 | 100.0 | 96.6 | 96.6 | 100.0 | 98.3 | 100.0 | 96.6 | 96.6 |
| -50 | 93.4 | 95.0 | 93.4 | 93.4 | 95.0 | 94.2 | 94.2 | 93.4 | 93.4 |
| -40 | 93.0 | 89.5 | 86.4 | 93.0 | 93.0 | 86.2 | 89.8 | 93.0 | 93.0 |
| -30 | 80.6 | 81.7 | 81.1 | 80.6 | 81.7 | 81.4 | 82.4 | 80.6 | 80.6 |
| -20 | 69.2 | 75.7 | 69.2 | 69.2 | 76.8 | 71.3 | 76.2 | 69.2 | 69.2 |
| -10 | 48.0 | 54.8 | 53.6 | 49.6 | 59.3 | 47.2 | 56.2 | 48.0 | 48.0 |
| 0 | 41.0 | 44.1 | 41.0 | 41.0 | 44.3 | 41.8 | 41.4 | 41.0 | 41.0 |
| +10 | 23.0 | 27.0 | 23.5 | 23.3 | 28.0 | 24.3 | 25.1 | 23.0 | 23.0 |
| +20 | 10.1 | 13.4 | 10.0 | 10.1 | 13.4 | 12.8 | 11.2 | 10.1 | 10.1 |
| +30 | 15.6 | 19.0 | 15.6 | 15.6 | 19.0 | 15.9 | 16.1 | 15.6 | 15.6 |
| +40 | 3.3 | 6.7 | 3.3 | 3.3 | 5.0 | 3.3 | 8.3 | 3.3 | 3.3 |
| +50 | 1.7 | 3.3 | 1.7 | 1.7 | 3.3 | 1.7 | 2.5 | 1.7 | 1.7 |

**Cause: the first-use penalty.** With all three switched off, the curve is back on m9-adaptation: within 1 point at every gap but -40 (+3.4). Most of that comes from the Push switch, and within it from the D-709 first-use penalty on applications (−2, fading over 5 uses). Switching off only the penalty gives +7.0 at -20, +8.2 at -10 and +5.0 at +40. The penalty applies to the scripted player's saber throw and Force throw, which are applications.

The sweep builds the player fresh for every fight with no recorded uses, so every throw in every duel carries the full −2. A real player loses it after five throws. A newly created Knight or Master starts with no recorded uses either, so they carry it too, though they have had years of practice.

The other changes:
- **Barrier:** a small effect at -10 (+5.6), slightly negative at -40.
- **Lightning (the Inquisitor paces):** +1.6 at -10, nothing elsewhere.
- **Push and Telekinesis levels:** small (+2.1 at -20, +2.7 at +20).
- **Application gating and Force Output:** no effect.

Nothing was tuned.

## Open questions for Jared

1. **First-use penalty at creation (the duel shortfall).** Two options:
   - Seed the application-use counts at creation for applications the character's years would have exercised (at least 5 for every open application of a known technique), so a generated Knight starts without the penalty.
   - Keep the penalty for new characters, and have the sweep's scripted player warm its applications instead.

   Either should bring the duel rates back to m9-adaptation (isolation run: within 1-3 points).
2. **Generated Inquisitor NPCs' Willpower.** They keep the old Knight pace 0.648 so the D-499/D-500 calibration holds; the player's Inquisitor uses the measured 1.127. Should the NPC calibration be redone on the new pace instead?
3. **Placements.** Consume Essence, Fighting-sight and Summon Fear are applications in the inventory but separate techniques in the data. Which should they be?
4. **A canon figure's unlisted step against the Knight block.** The calibration floor for Vowrawn, Zash, Mekhis and Ragate's unlisted Mind Trick now reads the line under the sheet's Willpower. Against the bare ×1.4 line they sat 1.2-1.7 under, once the Knight block lifts the line's step past "practised". Keep the sheeted line as the floor?
5. **Item 1 as a share of all Force Control XP.** It applies to all Force Control XP rather than to the Order blocks alone (section 1, "How it differs from the brief"). Confirm.
6. **Item 5 inside the existing Force hours.** The technique block is carried inside the existing Force hours rather than as a new hour (section 5). Confirm.
7. **The Guardian's Willpower on the loop at 70.** It is 99.6 against HEAD's 101.5. It is small, and every gate passes. Trace it?
