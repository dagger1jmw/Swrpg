# m9-padawan-solo: Padawans on their own, the barrier against blaster fire, and group fights (Jared, 7 Dec 2026)

Decisions D-739 (part 1), D-740 (part 2), D-741 (part 3). Commits on rebuild: "m9-padawan-solo part 1" (fda7c67), "part 2" (a5e8125), "part 3" (c46eb83), "part 1 tuning" (fd9fb73), and the report.

**Not published.** Two end gates fail:
- **The life-gap war careers sit 6-12 levels above their closed form.** This predates the brief: the baseline without a named master shows the same.
- **Obi-Wan's Clone Wars combat share** reads 32.5% on test:all's fixed seed (gate 20-31%; median 31.0% over 20 seeds) since part 2.

The duel, withdrawal and minion gates pass.

## Gates

| Gate | Result |
|---|---|
| npm test, after each part | part 1: 3,195 of 3,196 (175 s); part 2: 3,195 of 3,196 (155 s), both run in a git worktree. The one failure is tests/turn/opt1 (gmRules 5,011 tokens, cap 5,000); the commit before this brief (be013dd) fails it the same way in that worktree, so it comes from the worktree's checkout, not the code. Final tree: 3,201 green (161 s). |
| typecheck, lint | clean after every part |
| npm run test:all (alone) | 3,262 of 3,263 (1,532 s). **Fails: Obi-Wan lifetime, Clone Wars combat share 32.5% (gate 20-31%)**. The part 1 commit passes it; the part 2 commit fails it (both run). 20-seed spread (SPREAD_ONLY=anakin,obiwan): Obi-Wan median 31.0% (28.3-36.0), 5 of 20 seeds in the spread's 20-30% band (m9-tune3: median 27.1%, 18 of 20); Anakin median 30.8% (28.4-32.4), 20 of 20 in 25-35%. |
| npm run sweep (alone) | 123 green (3,345 s); no broken behaviour (10,380 fights). A shield mattered in 52.7% of duels and 0.3% of squad fights (D-717: 23.0% / 10.7%): the reflex no longer answers squad volleys (part 2). Withdrawal 93 of 312 (29.8%). |
| Duels pooled (gate: within about 3 of 45.0%) | 45.0% over 2,700 after every part, every row identical (padawan16 15.9, knight30 45.4, knight50 73.5, master50 59.1, padawan16+master 31.1) |
| D-268 withdrawal (gate 20-30%) | 93 of 312 won (29.8%), identical after every part |
| Minion rows (gate: within about 5 of the build before) | every Knight-at-50 win row within 2.0 points after part 2; part 3 identical to part 2 |
| Life-gap curves | peace careers on the curve (within 0.9 at 25); **war careers 6-12 levels above their closed form, already so without the master** (Part 1) |

## Part 1: Padawans on their own (D-739; spec/missions.md section 7b)

**Built** (src/features/duty/padawanSolo.ts, src/data/padawanSolo.config.ts; every number invented, "about" in the brief):

- **Trust, 0-100, the code's own** (never judged from the player's words):
  - base 20 + (1 + 0.3 x temperament) x (maturity + the record's credit) + the record's debits;
  - maturity: 5 a year past 18 (the species' training age; at most 35) + Willpower x 0.25; none before 18;
  - the record, logged events only: a delegated role done alone +3, assisted +1, failed -6; a solo mission +6 / +2 / -10; a detachment +2 / +0.5 / -3; a capture -10 and a serious failure -8 on top; the credit held to 40;
  - the master's temperament from their traits (cautious -1, compassionate -0.5, loyal -0.4, patient -0.3 ... reckless +1, ambitious +0.5; held to -1..1): growth x (1 + 0.3 x temperament), and every bar moves by up to 10 (a protective master's higher);
  - a Sith master's bars are 15 lower.
  - The Rank card shows it: "Your master: Master Ilo trusts you with work of your own" / "keeps you close for now" (and "a protective master" where it applies), with the tally of work done.
- **Delegated roles** on the master's own mission. One stage per mission type needs only one Jedi (DELEGABLE_STAGES): a strike's job, holding the position in a front-line engagement (the battlefield role), scouting for a fleet, an infiltration's objective, a manhunt's trail, a lead of your own, an escort's security detail, finding the captives, a recon's approach, the security detail while the master negotiates.
  - Decided once a stage, before its first attempt: age 16+ (14-15 only in a total war, or with trust 25 over the bar and ability 15 over the need; never under 14), trust at the bar (20), ability (the best fitting approach against the stage's rating; a fight's best form against the foes' grade bar 15/25/35/45/55, +5; a war's battlefield role +0); then the chance min(0.6, 0.2 + (trust - bar) / 50).
  - While delegated the master is apart: no help on the roll or in a fight, no foes held, no teaching (the routine runs solo), not a companion. A complication the role's failure brings is played alone too.
- **True solo missions** (18 and over; a Sith apprentice from 16): at an assignment, when trust reaches the solo bar (60), every stage is covered with a margin (checks: the best approach at the stage's rating, 55% an attempt; fights: the best form 10 over the foes' bar) and the type needs one Jedi (escort, investigation, recon, diplomacy, manhunt, rescue, infiltration), the mission is the Padawan's own at 0.35 an assignment (tuned from +10 / +15 and 0.08; see the calibration). The master stays at base.
- **Detached to another Jedi** (any age, 0.015 an assignment, tuned from 0.03; the master agrees unless trust is under 15): a known Knight or Master of the side half the time, else a new one. The lead takes the master's place in the party (+2 when better, half a fight's foes). Afterwards the lead's best form is familiar (30) and the lead is on People.
- **Help in range:** a delegated role, the master in 1 hour (in a fight: the new tactic `callMaster`, the master there next beat, +2 beside the player and holding half the foes still standing); a solo mission only in the base's own system, after 6 hours ("Master X is light-years away" otherwise); a detached Padawan's lead is already there. The record marks the work assisted. A Sith apprentice's call costs 2 standing.
- **Learning and standing:** while apart the routine has no master (the solo rate); field fights and field practice as before. A role done alone +1 standing, a solo mission done alone +1 on top of the mission's own +2.
- **Failure:** lowers trust; no solo work for 90 days (a serious failure, captured or the objective lost, 180). A capture's summons back is a notice; the mission's own failure already sends the Padawan back.
- **The player's say** (the code's choices; each the trust and ability check, a refusal saying why, asked again after 30 days): "Ask Master X to let you take <the work> yourself" on a stage that needs one Jedi; at home, "Ask Master X for a mission of your own" (18+; granted, the next assignment is their own, of a type they can take alone) and "Ask Master X to lend you to <a Jedi here>". The player cannot refuse an assignment.
- **Events** (engine only, tested): missionDelegation, missionMasterCalled, padawanRequestAnswered.
- **The duty player** (lifetime and "resolve as duty"): calls the master in on a delegated stage that has failed once, and in a fight when hurt and losing before trying to break off; never asks for anything.

**A measure finding first.** The lifetime harness had no named master: the routine's sessions used the stub master and a missions-on Padawan worked every mission alone (no help on rolls, every foe). With missions on it now introduces a named master at the Padawan rank (the routine keeps the stub's sessions). LIFE_MASTER=off restores the old harness; PADAWAN_SOLO=off switches the three ways off (measurement only).

**Calibration** (npm run lifegap, missions on, 20 seeds, all six lives; nothing in progression numbers changed).

Runs:
- **First build** (solo checks +10 / fights +15, 0.08; detachments 0.03): 48 lives (Guardians, Consulars, 8 Sentinels), stopped to tune.
- **Baseline, no named master** (LIFE_MASTER=off, the current code, parts 2-3 in): the 20 Guardians, stopped after them.
- **Tuned** (solo checks at the rating / fights +10, 0.12; detachments 0.015): all 120 lives, 4,238 s alone.
- **Final** (solo 0.35): the 20 Guardians, 729 s.

Main specialty, means at 25 / 30 / 35 / 41 (tuned run; the Guardian final run within 0.06 of it at every age):

| life | tuned run | target at 25 (m9-tune3) | target at 35 / 41 (closed form) |
|---|---|---|---|
| Guardian | 49.7 / 62.6 / 74.3 / 82.4 | 49.5 | 64.3 / 70.6 |
| Consular | 16.8 / 40.3 / 58.0 / 71.5 | 17.7 | 51.6 / 64.6 |
| Sentinel | 48.5 / 58.9 / 68.7 / 75.5 | 48.4 | 62.7 / 68.7 |
| Sith Warrior | 46.7 / 52.9 / 63.8 / 75.0 | 46.5 | 59.5 / 66.9 |
| Sith Inquisitor | 35.5 / 47.0 / 63.7 / 79.5 | 35.1 | 58.8 / 69.6 |
| soldier | 34.2 / 44.6 / 52.7 / 61.9 | 33.3 | 51.1 / 60.7 |

- **Peace careers stay on the curve:** at 25, the end of the Padawan years (peace and limited wars in these lives), every life is within 0.9 of m9-tune3.
- **War careers are far above their closed form,** 6-12 levels at 41. **This predates the brief.** Guardians, the same 20 seeds:

  | run | 20 / 25 / 30 / 35 / 41 | missions a life |
  |---|---|---|
  | no named master (baseline) | 41.7 / 49.9 / 62.7 / 74.4 / 82.5 | 689 |
  | first build | 41.5 / 49.7 / 62.6 / 74.2 / 82.2 | 713 |
  | tuned | 41.5 / 49.7 / 62.6 / 74.3 / 82.4 | 711 |
  | final | 41.4 / 49.7 / 62.5 / 74.3 / 82.4 | |

  The master and the three ways move the Guardian by at most 0.3 at any age. The rise sits in the Knight years of the Light and Darkness War (1,010-1,000 BBY, a total war: front pace W). The last life-gap was m9-tune3 (27 Nov), before every combat and mission change since. This lifegap gate fails for that reason, outside this brief.

**The three ways, per Padawan-year by age** (tuned run; alone / assisted / failed; Guardians from the final run):

| life | age | delegated roles | solo missions | detachments | trust at the year's start | best form |
|---|---|---|---|---|---|---|
| Guardian | 12-15 | 0 | 0 | 0.07-0.2 | 20 | 27-31 |
| Guardian | 16 | 1.08 / 0.47 / 0 | 0 | 0.14 | 20.4 | 33.4 |
| Guardian | 18 | 3.90 / 1.32 / 0.13 | 0.33 / 0 / 0 | 0.20 | 41.0 | 37.6 |
| Guardian | 20 | 2.61 / 1.05 / 0 | 0.39 / 0 / 0.07 | 0.13 | 68.4 | 41.5 |
| Guardian | 22 | 1.71 / 0.75 / 0 | 0.75 / 0 / 0.20 | 0.14 | 82.8 | 45.0 |
| Guardian | 24 | 0.40 / 0.13 / 0 | 0.20 / 0 / 0.07 | 0.13 | 89.1 | 48.2 |
| Consular | 16 | 0.99 / 1.19 / 0.20 | 0 | 0.13 | 20.1 | 32.5 |
| Consular | 18 | 0.95 / 1.36 / 0.14 | 0.20 / 0 / 0 | 0.14 | 33.4 | 36.4 |
| Consular | 20 | 1.00 / 0.60 / 0.07 | 0.13 / 0 / 0 | 0 | 50.4 | 39.9 |
| Consular | 22 | 0.73 / 0.40 / 0 | 0.07 / 0 / 0 | 0 | 63.9 | 43.5 |
| Consular | 24 | 0.85 / 0.39 / 0 | 0 | 0.13 | 75.3 | 46.6 |
| Sentinel | 16 | 1.25 / 0.99 / 0 | 0 | 0.07 | 20.6 | 32.7 |
| Sentinel | 18 | 2.19 / 1.58 / 0.14 | 0.07 / 0 / 0 | 0.27 | 40.3 | 36.7 |
| Sentinel | 20 | 1.39 / 1.32 / 0.20 | 0 | 0 | 64.1 | 40.3 |
| Sentinel | 22 | 1.58 / 0.90 / 0.07 | 0.07 / 0 / 0.07 | 0 | 77.0 | 44.0 |
| Sentinel | 24 | 0.88 / 0.67 / 0.07 | 0.20 / 0 / 0 | 0.13 | 85.8 | 47.1 |
| Sith Warrior | 16 | 2.03 / 1.20 / 0.08 | 0 | 0 | 20.0 | 29.3 |
| Sith Warrior | 18 | 2.33 / 2.49 / 0.31 | 0 | 0 | 38.0 | 33.9 |
| Sith Warrior | 22 | 2.92 / 1.53 / 0 | 0 | 0 | 70.9 | 41.6 |
| Sith Warrior | 24 | 1.71 / 1.09 / 0 | 0.31 / 0 / 0.08 | 0 | 81.1 | 45.1 |
| Sith Inquisitor | 16 | 1.73 / 2.25 / 0.15 | 0 | 0 | 20.0 | 28.5 |
| Sith Inquisitor | 20 | 0.61 / 1.00 / 0.08 | 0.08 / 0 / 0 | 0 | 45.9 | 36.6 |
| Sith Inquisitor | 24 | 0.38 / 0.69 / 0.08 | 0.08 / 0 / 0 | 0 | 70.3 | 43.7 |

- **Delegated roles:** none before 16 (no total war in these Padawan years). From 16, about 1.5-5 a Padawan-year, the most at 18-21. Failed 0-6%. Called in (assisted) on 25-60% of them: the duty player calls the master after one failed attempt.
- **Solo missions:** none before 18. Final run, a strong Guardian about 0.3-0.75 a year at 18-23, one in four failed. Consulars and Sentinels 0-0.2; Sith rarely (their mission types are hunts and the front line).
  - Below the brief's "one or two a year". Tripling the chance (0.12 -> 0.35) raised the Guardian's rate only from about 0.4 to about 0.55.
  - What binds is how few missions pass. Rescues and infiltrations never do: a Padawan's stealth, tactics and repair sit near 20, against ratings of 25-30. Investigations and manhunts pass only from about 22, when the best form clears a grade-3 confrontation. And each solo failure means months without offers.
- **Detachments:** 0-0.3 a Padawan-year for Jedi (about 1-3 over a Padawanship). None for Sith: no Sith Lord is known in these lives, and none is generated.
- **Trust:** 20 until 16. It climbs once maturity counts at 18 and the roles pile up: about 40 at 18, 55-70 at 19-20, 80-90 by 24 for Guardians and Sentinels, 75 for Consulars, 70-81 for Sith.
- **The first build** gave a Guardian about 0.07 solo missions a year (checks +10 passed almost nothing) and 0.2-0.5 detachments a year. Hence the tuning.

**Tests:** tests/m9/padawanSolo.test.ts (16): trust's terms and temperament; delegation's tests and refusals; the master apart (help, foes, teaching, companion); done alone, called in (assisted) and lost on the record; a complication moving with its role; the request choices; the fight call-in and arrival; solo tests, base, standing and help range; detachment's lead, record and People; the narrator excluded; a Sith's call.

## Part 2: the reflex barrier against blaster fire is an emergency (D-740)

**Built** (engine/fireGeometry.ts, data/forceDefense.config BLADE_DEFLECTION; all "about"):

- **The blade's capacity** per exchange: formFactor x (2 + 0.16 x the defender's effective form level, fatigue and wounds in it). Soresu and Shien 1.4, Shii-Cho 1.15, Djem So 1.1, Niman 1, Ataru, Juyo and Vaapad 0.9, Makashi and Tràkata 0.8. A Knight at 50 about 10-12; a Soresu or Shien master at 85 about 22. No lightsaber in hand: none.
- **Shots aimed at the fighter** this exchange: each shooter who can fire at them (in its weapon's reach, not knocked down, not trapped) with its weapon's shots (pistols, rifles, slugthrowers and scatter guns 1, a heavy repeater 4), x its angle (front 1, flank 2, behind 3), front fire x0.5 while the fighter is in cover, all x the share of fire on them:
  - split with the allies at their side, 1 / (1 + allies);
  - about 0.35 in a battle's personal fight (the ground battle and boarding hand-offs now mark the fight `battle`), unless singled out.
- "Behind", "rear" or "from behind" in the setup words mark a foe behind (with flank).
- **Overflow:** the shots past capacity. A landed bolt is an overflow bolt with the chance overflow / shots, and only such a bolt meets the reflex barrier, at its normal load. The blade handles the rest as the exchange roll. A barrier still faces one way (D-721): an overflow bolt from a flanker meets only a bubble.
- Force attacks, explosions and debris trigger the reflex as before; a deliberate or readied shield is unchanged.

**How often the reflex fires against fire** (tests/measure/reflexFire.measure.ts, 60 fights a cell, the same seeds; reflex attempts against blaster fire a fight, before -> after; the player's win % after):

| player | setting | reflex attempts against fire a fight | win % | overflow bolts (after) |
|---|---|---|---|---|
| padawan 16 | duel: a lone gunman (elite trooper) | 0.00 -> 0.00 | 100.0 -> 100.0 | 0 |
| padawan 16 | duel: a Sith Lord | 0.00 -> 0.00 | 1.7 -> 1.7 | 0 |
| padawan 16 | squad: 4 troopers in front | 0.00 -> 0.00 | 98.3 -> 98.3 | 0 |
| padawan 16 | squad: 6 troopers in front | 0.00 -> 0.00 | 95.0 -> 95.0 | 0 |
| padawan 16 | squad: 4 Mandalorians in front | 0.00 -> 0.00 | 25.0 -> 25.0 | 0 |
| padawan 16 | battle: 6 troopers, fire spread (share 0.35) | 0.00 -> 0.00 | 100.0 -> 100.0 | 0 |
| padawan 16 | surrounded: 6 troopers (2 front, 2 flank, 2 behind) | 0.00 -> 0.00 | 95.0 -> 98.3 | 3 |
| padawan 16 | surrounded: 8 troopers (2 front, 3 flank, 3 behind) | 0.00 -> 0.00 | 96.7 -> 90.0 | 15 |
| knight 30 | duel: a lone gunman (elite trooper) | 0.00 -> 0.00 | 100.0 -> 100.0 | 0 |
| knight 30 | duel: a Sith Lord | 0.00 -> 0.00 | 40.0 -> 40.0 | 0 |
| knight 30 | squad: 4 troopers in front | 0.08 -> 0.00 | 100.0 -> 98.3 | 0 |
| knight 30 | squad: 6 troopers in front | 0.17 -> 0.00 | 100.0 -> 100.0 | 0 |
| knight 30 | squad: 4 Mandalorians in front | 0.72 -> 0.00 | 86.7 -> 76.7 | 0 |
| knight 30 | battle: 6 troopers, fire spread (share 0.35) | 0.13 -> 0.00 | 100.0 -> 100.0 | 0 |
| knight 30 | surrounded: 6 troopers (2 front, 2 flank, 2 behind) | 0.13 -> 0.00 | 100.0 -> 100.0 | 0 |
| knight 30 | surrounded: 8 troopers (2 front, 3 flank, 3 behind) | 0.25 -> 0.05 | 100.0 -> 100.0 | 3 |
| knight 50 | duel: a lone gunman (elite trooper) | 0.00 -> 0.00 | 100.0 -> 100.0 | 0 |
| knight 50 | duel: a Sith Lord | 0.00 -> 0.00 | 70.0 -> 70.0 | 0 |
| knight 50 | squad: 4 troopers in front | 0.02 -> 0.00 | 100.0 -> 100.0 | 0 |
| knight 50 | squad: 6 troopers in front | 0.07 -> 0.00 | 100.0 -> 100.0 | 0 |
| knight 50 | squad: 4 Mandalorians in front | 0.27 -> 0.00 | 95.0 -> 95.0 | 0 |
| knight 50 | battle: 6 troopers, fire spread (share 0.35) | 0.13 -> 0.00 | 100.0 -> 100.0 | 0 |
| knight 50 | surrounded: 6 troopers (2 front, 2 flank, 2 behind) | 0.03 -> 0.00 | 100.0 -> 100.0 | 0 |
| knight 50 | surrounded: 8 troopers (2 front, 3 flank, 3 behind) | 0.17 -> 0.00 | 100.0 -> 100.0 | 0 |

- Before, the reflex answered fire wherever 4 or more shooters were firing: every squad of 4-6 and every 4-Mandalorian fight.
- After, it fired 3 times in 1,440 fights, all in the Knight at 30's fights surrounded by 8 (overflow 3 bolts, 3 attempts).
- The Padawan at 16 never reflexes (barrier strength under 25), before or after; its 18 overflow bolts surrounded went to the exchange roll.
- The Knight at 30 against 4 Mandalorians wins 86.7 -> 76.7 (60 fights): the barrier no longer catches their volleys.

**Balance:** duels pooled 45.0% (2,700, identical); withdrawal 93 of 312 (29.8%, identical). Knight-at-50 minion rows, the build before -> after (300 fights a cell; win % / moderate-or-worse wounded %):

| group | pattern | before | after |
|---|---|---|---|
| 10 B1 | balanced | 100.0 / 0.0 | 100.0 / 0.0 |
| 10 B1 | heavyForce | 64.7 / 14.7 | 65.3 / 14.0 |
| 10 B1 | heavyForceUnaimed | 71.0 / 18.7 | 73.0 / 23.7 |
| 10 B1 | mixed | 100.0 / 0.3 | 100.0 / 0.3 |
| 10 militia | balanced | 100.0 / 0.0 | 100.0 / 0.0 |
| 10 militia | heavyForce | 48.3 / 16.0 | 48.7 / 16.0 |
| 10 militia | heavyForceUnaimed | 64.7 / 13.3 | 65.3 / 14.0 |
| 10 militia | mixed | 100.0 / 0.0 | 100.0 / 0.0 |
| 4 Mandalorians | balanced | 98.3 / 35.7 | 96.3 / 38.7 |
| 4 Mandalorians | heavyForce | 68.3 / 35.0 | 69.7 / 35.0 |
| 4 Mandalorians | heavyForceUnaimed | 50.7 / 44.3 | 49.7 / 46.3 |
| 4 Mandalorians | mixed | 99.7 / 38.3 | 99.7 / 38.3 |
| 4 droidekas | balanced | 100.0 / 1.0 | 100.0 / 3.3 |
| 4 droidekas | heavyForce | 85.0 / 8.0 | 85.0 / 7.7 |
| 4 droidekas | heavyForceUnaimed | 84.0 / 15.7 | 84.0 / 24.0 |
| 4 droidekas | mixed | 100.0 / 1.3 | 100.0 / 1.7 |
| 6 B2 | balanced | 100.0 / 0.0 | 100.0 / 1.7 |
| 6 B2 | heavyForce | 79.7 / 12.0 | 79.3 / 11.3 |
| 6 B2 | heavyForceUnaimed | 79.0 / 16.0 | 77.7 / 22.3 |
| 6 B2 | mixed | 100.0 / 0.3 | 100.0 / 0.7 |
| 6 elites | balanced | 100.0 / 23.7 | 100.0 / 26.7 |
| 6 elites | heavyForce | 57.7 / 36.0 | 59.0 / 35.7 |
| 6 elites | heavyForceUnaimed | 35.0 / 59.7 | 36.7 / 68.7 |
| 6 elites | mixed | 98.0 / 26.0 | 98.0 / 29.3 |
| 6 troopers | balanced | 100.0 / 5.3 | 100.0 / 6.3 |
| 6 troopers | heavyForce | 63.7 / 26.7 | 64.3 / 26.0 |
| 6 troopers | heavyForceUnaimed | 57.7 / 42.7 | 58.3 / 47.7 |
| 6 troopers | mixed | 99.7 / 9.0 | 99.7 / 9.3 |

Every win row is within 2.0 points. The wounded share rises up to 9 points where the barrier used to catch volleys (heavyForceUnaimed: 6 elites 59.7 -> 68.7, 4 droidekas 15.7 -> 24.0, 6 B2 16.0 -> 22.3).

**Tests:** forceDefense, forceDefense2 and distances updated to the overflow rule (a squad in front: no reflex; surrounded by 8: overflow and the reflex; a heavy repeater alone: none; torn-through and Push-practice tests now built on a repeater in front with two behind and on Mandalorians half of them behind).

## Part 3: group fights (D-741; spec/combat-scales.md section 10)

**Built** (engine/duel.ts sidePressure, splitAgainst, carrySideTrack):

- **Every duelist in reach acts each exchange.** The target fights on the fight's track as before. Every other duelist who can reach the player (standing, in reach, not knocked down, bound or trapped; not the foe that used the Force this exchange) fights at once on its own track (DuelState.sideAdv, from the player's side).
  - The player only defends against it: its rolls against the player's defence move its track by the build-up bands; a won roll only pushes it back to even.
  - At -3 it strikes: a margin of 4 lands by the strike quality bands, through precognition, the shield (a bolt past the blade meets the reflex, part 2) and the main exchange's damage. A landed strike resets its track; a miss eases it a step.
  - Real fights only; none in a surprise exchange.
- **The split of attention** (the numbers term the brief named): against any attacker, every other attacker in reach weighs on the player: a duelist by its angle (front 1, flank 2, behind 3), a minion by its kind's coordination; a side foe also by its own angle past the front (the player faces the target, not it). Rounded down, at most +3. A front pair is +1 as before; a flanker +2; a foe behind +3.
- **Minion groups keep D-158's model:** they press through the numbers term and the cut-down rule, not as side foes. My reading: D-158 calibrated groups as mass, and the brief's minion gate (every row within about 5 points) holds that way. Say if minions should fight as side foes too.
- **The target falls:** the next foe's own track becomes the fight's.
- **Record:** each exchange's `side` (the side foes' rolls, tracks, landed strikes); the strike notes reach the narrator with the exchange.

**Rows** (mundane3, 100 fights a cell, open ground; alone / pair):

| player | foes | m9-mandalorian-kit (as re-run on part 2) | group fights |
|---|---|---|---|
| Jedi Knight (58.0) | regular Mandalorian | 90 / 49 | 90 / **33** |
| Jedi Knight | Mandalorian elite | 71 / 13 | 71 / **7** |
| Jedi Knight | veteran | 91 / 65 | 91 / 44 |
| Jedi Knight | ordinary | 100 / 100 | 100 / 80 |
| Sith Lord (52.5) | regular Mandalorian | 94 / 62 | 94 / 44 |
| Sith Lord | Mandalorian elite | 82 / 29 | 82 / 20 |
| Sith Lord | veteran | 93 / 48 | 93 / 43 |
| Sith Lord | ordinary | 100 / 97 | 100 / 87 |

- Singles are unchanged (one foe).
- Pairs are harder throughout: the second foe now builds its own pressure and strikes while the player fights the first, instead of adding +1 and waiting its turn.
- The Knight against two elites is now 7% (very hard, as Jared wanted); against two regulars 33%.
- Duels pooled 45.0% and withdrawal 29.8% are identical (one-on-one fights); the Knight-at-50 minion rows are identical to part 2 (minions are not side foes).
- Nothing tuned.

**Tests:** tests/m9/groupFights.test.ts (5): a second duelist builds pressure and strikes, a minion is no side foe; the split (front pair +1, flanker +2, behind +3, cap); the side track never in the player's favour; one < a pair <= a flanking pair; the next foe's track carried when the target falls.

## For Jared

- **The war-year drift in the life-gap** (Part 1 calibration) is not this brief's. The baseline with the old harness (no named master) reads Guardian 74.4 / 82.5 at 35 / 41, against the closed form's 64.3 / 70.6. The last life-gap run was m9-tune3 (27 Nov). Something since then speeds progression in the Light and Darkness War's posted years (front pace W, field fights, the duty fights). It needs its own look, as a recalibration of the front pace or a search for the change; say which.
- **Obi-Wan's combat share** rose about 4 points with part 2 (median 27.1 -> 31.0%). A Soresu master's blade deflects everything a B1 squad fires, so the reflex no longer ends exchanges, and the war-year fights give more combat XP. Options:
  - (a) accept and move the Clone Wars window (20-30%) up;
  - (b) give the blade a larger share in front of blaster squads (the deflection's own exchange term), so fights end as fast as with the barrier;
  - (c) look at the combat XP per exchange.

  I changed nothing in progression numbers (CLAUDE.md rule 7).
- **Solo missions are short of "one or two a year":** a strong Guardian near the Trials gets about 0.3-0.75. What binds is that a Padawan's stealth, tactics and repair sit near their floors, so rescues and infiltrations never pass. Options:
  - let a stage count as covered by the Force approaches where the narrator could use them;
  - or ease the solo ability test to "not below the rating by more than 5";
  - or accept the rate.
- **Detachments for Sith apprentices** never happen in the life-gap: no Sith Lord is known there, and none is generated (a Jedi detachment generates a Knight or Master when none is known). Say if Sith should get a generated Lord too.
- **Minions are not side foes in group fights** (D-158's mass keeps the numbers term). Say if you want them to fight as side foes too; the minion rows would then need retuning.
- **Pair rows after part 3:** the Knight against two regular Mandalorians 33%, against two elites 7% (was 49 / 13). Very hard, as asked; possibly too hard against regulars.
- **The Knight at 30 against 4 Mandalorians** wins 76.7% (was 86.7%) now that the barrier no longer catches their volleys (part 2).

## Runtimes

All long runs in parallel (8 workers each) unless noted.
- **Life-gap, first build (stopped at 48 lives):** about 75 min, beside a second life-gap run and npm test.
- **Life-gap, no-master baseline (stopped after its 20 Guardians):** about 40 min, beside the tuned run.
- **Life-gap, tuned (120 lives):** 4,238 s; alone for its last 40 min.
- **Life-gap, final Guardians (20 lives):** 729 s, alone.
- **Spread, Anakin and Obi-Wan (40 lives):** about 15 min, alone.
- **test:all:** 1,532 s, alone.
- **Sweep:** 3,345 s, alone.
- **npcForce measure:** duels 49-51 s, withdrawal 24-29 s, minions 83-103 s a run (8 shards).
- **mundane3:** 37-39 s (8 processes).
- **reflexFire:** 46-53 s, before and after in parallel.
- **Obi-Wan lifetime test on two worktrees:** 133 s in parallel.
