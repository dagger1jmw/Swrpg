# m9-force-rework3: seeded application familiarity, the Willpower traces, placements

Jared, 3 Dec 2026. Decision: D-711. Spec: `docs-v2/spec/force-techniques.md`. Follows `docs-v2/reports/m9-force-rework2.md` (D-710).

## Gates

| Gate | m9-adaptation | m9-force-rework | m9-force-rework2 | m9-force-rework3 |
|---|---|---|---|---|
| npm run typecheck, npm run lint | clean | clean | clean | clean |
| npm test | 2,791 green (133 s) | 2,817 green, 1 timeout (164 s) | 2,830 green (118 s) | 2,836 green (139 s); see below |
| npm run test:all (lifetime gates) | 2,853 green (1,346 s) | 2,879 green, 1 timeout (1,591 s) | 2,892 green (1,452 s) | 2,898 green (1,527 s); every lifetime gate passes |
| npm run sweep | 122 green (2,364 s) | 122 green (6,282 s) | 122 green (3,332 s) | 122 green (3,650 s); no broken behaviour |
| Pooled duel rates vs m9-adaptation | | 2-9 points lower | -6.6 at -20, -11.8 at -10 | within 3 points at 10 of 12 gaps; -3.5 at -10, +3.8 at +40 |

- **npm test:** the first run had 3 failures at 5.3-6.5 s, the 5 s limit under load: the holds test (Malgus), the duty home-days switch, and the Shii-Cho rust test. Each passes alone, and a full rerun was all green.
- **First test:all attempt:** started from Git Bash, every file failed in the harness ("reading 'config'"); it was rerun from PowerShell. The numbers above are the PowerShell run.
- **Trace runs:** the Willpower trace harness took 41-111 s a run, in parallel batches of 2-4.

**Not published.** Every gate passes. The duel rates are within 3 points of m9-adaptation at 10 of 12 gaps. Two gaps are just past it:
- -10: 3.5 points under (128 fights);
- +40: 3.8 points over, in the player's favour (60 fights, so 2 fights).

That is just past "about 3", and publishing is outward-facing, so it is your call.

## 1. Seeded familiarity

**Rule.** A character created with years of practice starts with every open application of a known base already at the fade-out use count (5), so it carries no first-use penalty. Open means the base is known and its discipline meets the threshold.
- The engine has one rule (`seededAppUses`, `keepsFirstUse`) used by both paths:
  - **Creation:** the player's progression runs it after a test start's grants (`seedFamiliarity`), so the sweep's scripted player follows it too.
  - **NPC generation:** it runs in creation (`startingAppUses`).
- No NPC rolls an application in combat today, so the NPC side is data only.
- Old v5 saves are seeded when converted, since they had no first-use penalty.

**Exceptions** keep the penalty until first used in play:

| Exception | Applications |
|---|---|
| Dark-side uses on people | Force Choke, Force Crush, Force Kill, Force Wound, Heart Stun, Force Corrupt, Mind Control, Consume Essence; also Mind Probe and Force Fear (already marked dark on a person) |
| Dark-side applications without dark side history | Lightning's variants for a Jedi; extended to every dark application (open question 1) |
| Rare, taught-only or tradition-locked | Electric Judgment, Kinetite, Vongsense, every tradition's application; Saber Barrier and Telekinetic Lightsaber Combat are marked |

- **Dark side history** is the Sith path, until the alignment system exists.
- **Lore check:** a Jedi takes the penalty on Force Crush the first time. Crush (object) is ordinary and is seeded.

**Effect.** A created Knight of 30 throws objects and its saber, and recalls the saber, with no penalty. Its Force Choke still carries -2. Tests: `tests/m9/forceRework3.test.ts`.

**Small fix.** `firstUsePenalty` returned -0 once the penalty had faded; it now returns 0.

## 2. Willpower traces

**Harness.** A created Knight (Sith Lord for the Inquisitor) at 30, run on the day loop to 70 in 30-day jumps, recording Willpower XP per activity. It was run on four code states: base 5f57736, m9-force-rework, now, and now with one change switched off.

### The Inquisitor

| Willpower (Force Control) at age | 30 | 40 | 50 | 60 | 70 |
|---|---|---|---|---|---|
| base 5f57736 | 61.4 (42.9) | 69.8 | 77.3 | 84.6 | 89.9 (61.2) |
| m9-force-rework | 61.4 (42.9) | 78.8 | 90.8 | 99.7 | 105.3 (65.9) |
| now | 63.8 (43.5) | 80.3 | 91.9 | 100.5 | 106.0 (66.4) |
| now, Lightning drill's Willpower weight 0 | 63.8 | 79.8 | 91.0 | 99.4 | 104.6 (69.6) |

**The weight is not the cause.** The Lightning drill credits Willpower 0.5 beside Force Control 0.7. That is the same pair as Barrier hold. Absorb also has 0.5, Mind Trick has 0.6, Push and Choke have 0.4, and the Force drills overall range from 0.3 to 0.6. Setting it to 0 takes off only 1.4 points at 70.

**The cause is fatigue Willpower (D-51)**, which pays 1.5 an hour past tiredness 0.6, capped at 3.0 a day:
- At base the drill was refused (Lightning unknown), so it ran 0 hours.
- Once it runs (about 3,600 h a decade), the day's later sessions start tired.
- Their fatigue Willpower rises a lot for the same hours. Willpower XP per decade, base to m9-force-rework:

| Activity | 30s | 40s | 50s |
|---|---|---|---|
| Force lore | 981 → 2,514 | 968 → 1,762 | |
| Willpower meditation | 1,341 → 2,549 | 1,306 → 2,212 | |
| Basic centering | 145 → 1,270 | | 149 → 575 |

So the old 85.5 line was low because the refused drill left about 1.2 h a day out of the Inquisitor's day. D-500's ×1.4 NPC multiplier made up for that low line.

**No weight fix.** The D-710 paces stand.

**D-500 on the new pace.** Line minus sheet, Willpower; the window is -5 to +3 for the first five:

| NPC setting | Acina | Vowrawn | Ragate | Zash | Mekhis | Baras | Kressh | Jadus | Nox |
|---|---|---|---|---|---|---|---|---|---|
| now: 0.648 kept, ×1.4 | -3.6 | -0.9 | 2.3 | 1.1 | 1.1 | -7.3 | -14.1 | -15.6 | -20.5 |
| 1.127, ×1.4 | 9.4 | 12.0 | 17.6 | 14.0 | 14.0 | 5.7 | -9.9 | -2.6 | -17.0 |
| 1.127, ×1.0 | -4.1 | -1.4 | 3.8 | 0.6 | 0.6 | -7.8 | -18.7 | -16.1 | -26.3 |
| 1.127, ×0.95 | -5.9 | -3.2 | 2.0 | -1.2 | -1.2 | -9.6 | -19.9 | -17.9 | -27.5 |
| 1.127, ×0.9 | -7.7 | -5.0 | 0.1 | -3.0 | -3.0 | -11.4 | -21.0 | -19.7 | -28.8 |

D-500 does not pass on the new pace, and no single multiplier holds all five figures in the window. **Generated Inquisitor NPCs were not recalibrated:** they keep 0.648 (open question 2).

### The Guardian

| Willpower at 70 | |
|---|---|
| m9-force-rework | 99.7 |
| now | 97.3 |
| now, Knight block off | 98.8 |
| now, Knight block and Output share off | 99.7 |

**Same cause, fatigue Willpower.** Hours and sessions are identical in every run, but the day tires less. Mean day-end tiredness in the 60s is 0.535 with the block off and 0.525 with it on. The chain:
1. The Output share raises the Self discipline, and the Knight block lifts Speed and Jump steps.
2. The body ability level rises.
3. Its Force boost (D-495) raises Endurance performance and so physical capacity.
4. The day tires less, so fatigue Willpower falls. Per decade, rework to now: 3,201 → 3,052 in the 30s, and 1,712 → 891 in the 60s.

**Not a bug; unchanged.**

## 3. Placements

| Application | Now | Was |
|---|---|---|
| Consume Essence | an application of Force Drain (threshold 60, advanced, dark, kept), the only application on a separate technique | a separate technique |
| Fighting-sight | an application of Precognition (65, advanced, Aing-Tii) | a separate technique |
| Summon fear | Mind trick's Force Fear (an alias in the inventory check) | a separate technique |

Counts: 215 applications, 41 separate techniques. The model test now allows Consume Essence's separate base.

## 4. Approved as built

Recorded in D-711, nothing changed:
- Force Output as a share of all Force Control XP.
- The Knight technique block inside the day's existing Force hours.
- The canon calibration floor that reads the line under a sheet's Willpower for unlisted Mind trick (Vowrawn, Zash, Mekhis, Ragate).

## 5. Duel balance

Pooled over every pattern at each gap, weighted by fights. Gap = opponent level minus player level.

| Gap | Fights | m9-adaptation | m9-force-rework | m9-force-rework2 | now | now − adaptation |
|---|---|---|---|---|---|---|
| -60 | 60 | 100.0 | 98.2 | 96.6 | 100.0 | 0.0 |
| -50 | 120 | 95.8 | 94.0 | 93.4 | 94.2 | -1.6 |
| -40 | 59 | 89.6 | 83.9 | 93.0 | 89.8 | +0.2 |
| -30 | 290 | 83.3 | 74.1 | 80.6 | 82.4 | -0.9 |
| -20 | 303 | 75.8 | 67.2 | 69.2 | 76.2 | +0.4 |
| -10 | 128 | 59.8 | 50.8 | 48.0 | 56.3 | -3.5 |
| 0 | 297 | 43.6 | 36.1 | 41.0 | 41.4 | -2.2 |
| +10 | 474 | 27.8 | 22.6 | 23.0 | 25.1 | -2.7 |
| +20 | 187 | 13.3 | 12.8 | 10.1 | 11.2 | -2.1 |
| +30 | 62 | 19.0 | 10.6 | 15.6 | 16.1 | -2.9 |
| +40 | 60 | 4.5 | 3.3 | 3.3 | 8.3 | +3.8 |
| +50 | 120 | 3.5 | 0.8 | 1.7 | 2.5 | -1.0 |

- **D-268 Sith withdrawal:** 20.6% of won duels (target 20-30%).
- **Matches the isolation run.** The curve equals m9-force-rework2's "first-use off" column at every gap, so seeding removed exactly the penalty that isolation found.
- **What is left:** the small Barrier, Lightning-pace and level effects measured there. They are worth 1-3 points at single gaps.

Nothing was tuned.

## Open questions for Jared

1. **Dark applications without dark history.** The brief named Lightning's variants. I applied the same rule to every dark-side application, for example Force Scream, Force Slow and Inflict Pain for a Jedi. Keep it that way?
2. **Do Sith start familiar with dark uses on people?** As written, dark-side uses on people keep the penalty for everyone, a Sith included: Choke, Crush and Force Fear for a Sith Lord created at 40. Should a Sith with dark side history start familiar with them?
3. **Generated Inquisitors' Willpower.** D-500 cannot be met on the new pace with one multiplier: ×1.0 leaves Ragate at +3.8, ×0.95 puts Acina at -5.9. Options:
   - keep 0.648 (now);
   - take ×1.0 and widen D-500 to +4;
   - accept four of five figures.
4. **Publish?** The duel rates miss "within about 3" only at -10 (-3.5) and +40 (+3.8, in the player's favour). Publish as is?
