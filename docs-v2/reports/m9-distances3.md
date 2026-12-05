# m9-distances3: heavy Push against squads (Jared, 5 Dec 2026)

Follows docs-v2/reports/m9-distances2.md. Decision D-723. Spec: combat-scales.md section 9 (amended).

**Published (Jared, 5 Dec 2026), with the Mandalorian row accepted:** the old 75.7 came from the walk-back into saber-throw range, an artifact the rifle groups never had. The heavyForce pattern's target choice is fixed in m9-npc-force (measurement only). The reading of "nearest the line of the throw" stands.

## Results

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 3,001 green (125 s) |
| npm run test:all | 3,063 green (1,395 s, run alone) |
| npm run sweep | 122 green (2,878 s, run alone); no broken behaviour; D-268 withdrawal 20.6% |
| Knight 50 heavyForce vs 4 Mandalorians | **53.0% won, 27.7% wounded**: the gate is about 65.7 and 20, so **not published** |
| Other minion rows vs m9-distances | none more than 5 points worse (all better) |
| Duel rows vs m9-distances2 | identical at every gap |

All run from PowerShell.

- **New tests:** tests/m9/distances3.test.ts, 5 tests.
- **Measured with:** a throwaway harness on the sweep's own seeds (`rate:<group>:<pattern>:<i>`, 300 fights a row; the rows match the sweep's to the decimal). For "before m9-distances2" it ran in a worktree at the m9-distances commit (a6f6c22).

## 1. Your guess, checked

**Half right.** After a heavy Push, the next nearest Mandalorian does take the opponents' exchange. But it almost never hurts the Knight there. The fall comes from the next turn: the thrown Mandalorian now stays down at long range, and the saber throw can't reach long.

In 300 fights against 4 Mandalorians (Knight 50, heavyForce, flat floor):

| | m9-distances | m9-distances2 | now |
|---|---|---|---|
| won / wounded | 75.7 / 15.3 | 52.3 / 31.3 | 53.0 / 27.7 |
| exchanges, mean | 58.4 | 71.3 | 71.5 |
| heavy Pushes that landed | 1,243 | 2,124 | 2,166 |
| the opponents' exchange during it went to: the thrown foe | 1,243 | 0 | 0 |
| ... another Mandalorian | 0 | 1,506 | 1,339 |
| ... nobody (all in reach down) | 0 | 618 | 823 |
| saber throws dropped (target out of reach) | 140 | 2,122 | 2,158 |
| saber throws made | 3,051 | 2,660 | 2,631 |

- **Foes' hits during the Push:** none landed in those exchanges on any build (0 of 1,243, 1,506 and 1,339). Foes do land hits in other exchanges where the Knight only defends, so the count works. A Knight at 50 deflects that fire well. The fresh Mandalorian is not the problem.
- **Losses:** the sampled losses end "incapacitated" after 78 to 96 exchanges, some with a mortal torso wound, some with only minor wounds. The longer fight wears the Knight down. The wounded share rises with fight length and with the walk-in turns below, where the foes' hits do land. I did not break this down further.

**Exchange by exchange.** The seeds are the same on every build, but the fights part ways at the first heavy Push, so each build's sample is its own fight.

m9-distances, fight 0 (won in 24 exchanges, unwounded). Foes: Mandalorian 1 (slug pistol), 2 to 4 (blaster pistols).
- #15 the Knight's heavy Push throws Mandalorian 2 to long.
- #16 the opponents' exchange: Mandalorian 2 walks back to medium (pistol reach); the Knight defends.
- #17 the Knight's saber throw reaches medium and arcs through Mandalorians 2 and 4, cutting down 4.
- #21 to #24 the next Push misfires, and the saber throw cuts down Mandalorian 2 at medium.

m9-distances2, fight 1 (lost in 78 exchanges, mortal torso wound). Foes: Mandalorian 1 (blaster pistol), 2 (slug rifle), 3 and 4 (blaster pistols).
- #1 the heavy Push throws Mandalorian 1 to long, knocked down.
- #2 the opponents' exchange goes to Mandalorian 2 at short (slug rifle); the Knight defends.
- #3 the saber throw is dropped ("out of reach: Mandalorian 1 is at long range"), so the turn is a plain exchange: the Knight walks to medium and trades with Mandalorian 1.
- #17 to #19 the same loop on Mandalorian 2: Push to long, the exchange goes to Mandalorian 4 at short, the saber throw dropped, the Knight walks to medium.
- About every other saber throw is lost this way. The current build's fight 0 runs 93 exchanges in this loop and is lost.

**Why Mandalorians most:** they carry pistols, whose reach stops at medium. At m9-distances a pistol foe thrown to long walked straight back into saber-throw reach during the Push. That gave this row a free return the rifle rows never had (rifle foes hold at long), and is why it stood 18 points above the troopers (75.7 against 58.0). The knock-down removed that walk-back.

## 2. A thrown foe bowls into its group-mates

As the brief:
- When a heavy Push throws a foe that is part of a group, up to two group-mates in its path are knocked down too. "In its path" means the band it flies through first, then beside where it stood. Bands have no sideways place, so this order is my reading of "nearest the line of the throw".
- Each loses its next attack and takes severity 1. The Push's own opening stands, with no second (as a wave).
- A mate stays up if its barrier holds or its Force resistance beats the Push's roll. A dodge does not count.
- A lone foe, or a foe of another group, bowls nobody.
- Each minion now carries its group (a new fighter field). The note reads: "Mandalorian warrior 2 bowls into Mandalorian warrior 3 and Mandalorian warrior 4: Mandalorian warrior 3 minor wound to the torso (-2 vitality), knocked down (loses the next attack); ...". The Force record lists each one (`bowled`).

**Minion rows,** Knight at 50, flat floor, heavyForce (win / wounded %; 300 fights each, same seeds):

| Group | m9-distances | m9-distances2 | now | vs m9-distances |
|---|---|---|---|---|
| 10 B1 | 62.3 / 19.7 | 62.3 / 19.3 | 73.3 / 15.7 | +11.0 |
| 10 militia | 40.3 / 16.3 | 63.0 / 14.0 | 63.7 / 14.0 | +23.4 |
| 6 troopers | 58.0 / 36.3 | 60.3 / 34.3 | 64.0 / 35.0 | +6.0 |
| 6 elites | 45.3 / 51.7 | 39.3 / 52.7 | 47.3 / 47.3 | +2.0 |
| 4 Mandalorians | 75.7 / 15.3 | 52.3 / 31.3 | **53.0 / 27.7** | **−22.7** |
| 6 B2 | 75.7 / 20.0 | 80.3 / 15.3 | 81.7 / 17.0 | +6.0 |
| 4 droidekas | 85.3 / 15.3 | 86.3 / 12.7 | 93.0 / 12.0 | +7.7 |

The balanced and mixed rows are unchanged: 100% won against every group but one at 99.7. Only heavyForce uses a strong Push.

What the rows show:
- **Bowling helps the big groups,** B1s by 11 points, and every group a little.
- **It does not mend the Mandalorians** (+0.7). The loop in item 1 is untouched: the thrown foe still lies at long.

## 3 to 5. Confirmed as built

- **3. Terrain in the path:** the obstacle list stands (confined walls, machinery, crates, cover, ledges, floating platforms). A ledge's or platform's edge stays +1 severity. A foe thrown over a drop is on the backlog (m8-world-checklist item 17).
- **4. Backing out of blade reach** on difficult ground stays two exchanges.
- **5. The 30 s timeout** on the standing test stays.

## Calibration: duels (win %, all patterns pooled)

Identical to m9-distances2 at every gap, so the duel gate passes. Duels have no groups, so the change cannot reach them.

| Row, gap | m9-distances2 | now |
|---|---|---|
| knight30 −10 / 0 / +10 / +30 | 50.0 / 47.8 / 17.5 / 15.0 | 50.0 / 47.8 / 17.5 / 15.0 |
| knight50 −40 / −30 / 0 / +10 | 88.1 / 79.6 / 42.1 / 26.2 | 88.1 / 79.6 / 42.1 / 26.2 |
| master50 −50 / −20 / 0 / +10 / +20 | 98.3 / 73.0 / 51.7 / 29.7 / 9.5 | 98.3 / 73.0 / 51.7 / 29.7 / 9.5 |
| padawan16 −10 / +10 / +20 / +50 | 61.7 / 29.4 / 15.8 / 4.2 | 61.7 / 29.4 / 15.8 / 4.2 |
| padawan16+master −10 / +10 / +50 | 75.0 / 53.3 / 5.0 | 75.0 / 53.3 / 5.0 |

The heavyForce moves against m9-distances that m9-distances2 reported stand as they were: master50 at 0 (10 heavyForce duels), knight50 at +10 (12), padawan16 at −10 (12). Under this brief they don't block publishing; the Mandalorian row does.

## For you

- **The Mandalorian row is blocked by the saber throw's reach, not by the fresh foe.** Some options:
  - Let a knocked-down foe still crawl or scramble one band toward its weapon's reach during the exchange it loses. It makes no attack, but is back in saber-throw reach as at m9-distances.
  - Let the heavyForce pattern (a test pattern, not a rule) retarget a foe in reach when its target is out of reach, as a player would. That changes only the measurement.
  - Accept the row: the old 75.7 came from a walk-back the rifle rows never had. Mandalorians now sit with the other shooter rows (troopers 64, militia 64, elites 47).
- Nothing tuned.
