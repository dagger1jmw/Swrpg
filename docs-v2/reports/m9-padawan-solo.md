# m9-padawan-solo: Padawans on their own, the barrier against blaster fire, and group fights (Jared, 7 Dec 2026)

Decisions D-739 (part 1), D-740 (part 2), D-741 (part 3). Commits on rebuild: "m9-padawan-solo part 1" (fda7c67), "part 2" (a5e8125), "part 3" (c46eb83).

PUBLISH_SECTION

## Gates

GATES_TABLE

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
- **True solo missions** (18 and over; a Sith apprentice from 16): at an assignment, when trust reaches the solo bar (60), every stage is covered with a margin (checks +10, fights +15) and the type needs one Jedi (escort, investigation, recon, diplomacy, manhunt, rescue, infiltration), the mission is the Padawan's own at 0.08 an assignment. The master stays at base.
- **Detached to another Jedi** (any age, 0.03 an assignment; the master agrees unless trust is under 15): a known Knight or Master of the side half the time, else a new one. The lead takes the master's place in the party (+2 when better, half a fight's foes). Afterwards the lead's best form is familiar (30) and the lead is on People.
- **Help in range:** a delegated role, the master in 1 hour (in a fight: the new tactic `callMaster`, the master there next beat, +2 beside the player and holding half the foes still standing); a solo mission only in the base's own system, after 6 hours ("Master X is light-years away" otherwise); a detached Padawan's lead is already there. The record marks the work assisted. A Sith apprentice's call costs 2 standing.
- **Learning and standing:** while apart the routine has no master (the solo rate); field fights and field practice as before. A role done alone +1 standing, a solo mission done alone +1 on top of the mission's own +2.
- **Failure:** lowers trust; no solo work for 90 days (a serious failure, captured or the objective lost, 180). A capture's summons back is a notice; the mission's own failure already sends the Padawan back.
- **The player's say** (the code's choices; each the trust and ability check, a refusal saying why, asked again after 30 days): "Ask Master X to let you take <the work> yourself" on a stage that needs one Jedi; at home, "Ask Master X for a mission of your own" (18+; granted, the next assignment is their own, of a type they can take alone) and "Ask Master X to lend you to <a Jedi here>". The player cannot refuse an assignment.
- **Events** (engine only, tested): missionDelegation, missionMasterCalled, padawanRequestAnswered.
- **The duty player** (lifetime and "resolve as duty"): calls the master in on a delegated stage that has failed once, and in a fight when hurt and losing before trying to break off; never asks for anything.

**A measure finding first.** The lifetime harness had no named master: the routine's sessions used the stub master and a missions-on Padawan worked every mission alone (no help on rolls, every foe). With missions on it now introduces a named master at the Padawan rank (the routine keeps the stub's sessions). LIFE_MASTER=off restores the old harness; PADAWAN_SOLO=off switches the three ways off (measurement only).

PART1_CALIBRATION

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

FOR_JARED

## Runtimes

RUNTIMES
