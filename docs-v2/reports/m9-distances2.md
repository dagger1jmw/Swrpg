# m9-distances2: heavy Push and difficult ground (Jared, 5 Dec 2026)

Follows docs-v2/reports/m9-distances.md. Decision D-722. Spec: combat-scales.md section 9 (amended).

## Results

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 2,996 green (138 s) |
| npm run test:all | 3,058 green (1,389 s, run alone) |
| npm run sweep | 122 green (2,918 s, run alone); no broken behaviour; D-268 withdrawal 20.6% |
| Duel rates vs m9-distances | **three rows move 5 to 7 points** (see below): **not published** |

All run from PowerShell.

- **New tests:** tests/m9/distances2.test.ts, 7 tests.
- **Test changed:** the D-721 standing test in distances.test.ts (a created Knight and Master) timed out under the full suite's load: 5.5 s against the 5 s default. It takes about 2.4 s alone on both builds, so it was not this change. It now has a 30 s timeout, like the other tests that create campaigns.

## 1. A strong Push's foe lands hard

A heavy or all-out Push still throws two bands. Its foe now lands hard:
- **Knocked down,** as a wave's knock-down. It loses its next attack: the opponents' exchange during the Push, as with a wave. The Push gives its usual opening, so there is no second opening.
- **An impact:** severity 1, 2 from strength 50, 3 from 80 (a wave's AREA_SEVERITY_AT).
- **An obstacle in its path** adds one severity, at most 3. The path is the bands past where the foe stood, up to where it lands. Obstacles (a new terrain field, `obstacle`): walls (a confined space), machinery, crates, cover, a ledge's or a floating platform's edge. This list is my reading of "a wall, machinery, a ledge's edge".
- **The note** reads: "Line trooper 2 is thrown back to medium range; Line trooper 2 lands hard against the heavy machinery, moderate wound to the torso (-9 vitality), knocked down (loses the next attack)".
- **The opponents' exchange line** said "out of reach either way" for a knocked-down rifleman at medium. A rifle reaches medium, so that misled the narrator. It now says "knocked down (no attack this exchange)".
- **A standard Push** is unchanged: one band, no knock-down, no impact.

**Minion rows,** Knight at 50, flat floor, heavyForce (win / wounded %; before = m9-distances, same seeds):

| Group | before | after |
|---|---|---|
| 10 B1 | 62.3 / 19.7 | 62.3 / 19.3 |
| 10 militia | 40.3 / 16.3 | 63.0 / 14.0 |
| 6 troopers | 58.0 / 36.3 | 60.3 / 34.3 |
| 6 elites | 45.3 / 51.7 | 39.3 / 52.7 |
| 4 Mandalorians | 75.7 / 15.3 | 52.3 / 31.3 |
| 6 B2 | 75.7 / 20.0 | 80.3 / 15.3 |
| 4 droidekas | 85.3 / 15.3 | 86.3 / 12.7 |

The balanced and mixed rows are identical to m9-distances. Only the heavyForce pattern uses a strong Push.

What the rows show:
- **The change did not restore the heavy Push.** Militia gain 23 points, and B2s and droidekas a little. Elites lose 6 and Mandalorians 23.
- **My reading of the Mandalorian fall (not verified):** with the target knocked down, that exchange goes to the nearest other foe who can fight (the D-721 rule), so a fresh Mandalorian takes it instead of the thrown one firing from medium. The knock-down takes away the weakest attacker's shot and gives the exchange to a stronger one.
- **The pattern is still poor:** 39 to 86% won, against 100% for balanced.

## 2. Difficult ground

The last step from close into blade reach takes one exchange on any ground, for the player and for melee foes. Every other band step through difficult ground still takes two. Backing out of blade reach is not exempt; the brief named only the step "into".

The duel rows are on a flat floor, so this item does not touch them. Knight 50 against 6 troopers in cover with debris (win / wounded, exchanges): balanced 99.7 / 1.7, 20.6 → 99.7 / 1.0, 14.2; mixed 100 / 5.3 → 100 / 2.0. The walk through debris no longer adds the last step.

## 3. Confirmed as built

These need no code change. Pull gives the Push's opening. A wave's knocked-down foes give one opening when the target held. Assumed standing is the same for every archetype. A place with no positions keeps the old take-position bonus. Cover belongs to the fighter. Publishing at +3.4 stands.

## Calibration: duels (win %, all patterns pooled)

| Row, gap | m9-distances | now | move |
|---|---|---|---|
| knight30 −10 / 0 / +10 / +30 | 46.7 / 45.6 / 18.3 / 16.7 | 50.0 / 47.8 / 17.5 / 15.0 | +3.3 / +2.2 / −0.8 / −1.7 |
| knight50 −40 / −30 / 0 / +10 | 90.0 / 81.3 / 40.7 / 32.2 | 88.1 / 79.6 / 42.1 / 26.2 | −1.9 / −1.7 / +1.4 / **−6.0** |
| master50 −50 / −20 / 0 / +10 / +20 | 96.6 / 75.8 / 44.8 / 28.6 / 9.5 | 98.3 / 73.0 / 51.7 / 29.7 / 9.5 | +1.7 / −2.8 / **+6.9** / +1.1 / 0.0 |
| padawan16 −10 / +10 / +20 / +50 | 66.7 / 27.2 / 15.0 / 5.0 | 61.7 / 29.4 / 15.8 / 4.2 | **−5.0** / +2.2 / +0.8 / −0.8 |
| padawan16+master −10 / +10 / +50 | 78.3 / 51.7 / 6.7 | 75.0 / 53.3 / 5.0 | −3.3 / +1.6 / −1.7 |

- **The moves are all in the heavyForce slice:** 10 to 12 fights a gap, out of 57 to 61 in the moved rows. Other patterns use no strong Push, and the duels are on a flat floor.
- **Examples:** master50 at 0, heavyForce 70.0% of 10; knight50 at +10, 20.0% of 10; padawan16 at −10, 25.0% of 12.
- **The rule:** one fight in a 60-fight row is 1.7 points, but the brief's gate is about 3 points of m9-distances, and three rows move 5 to 7. So I did not publish.

Nothing tuned.

## For you

- **Publish anyway?** The moved rows come from a dozen heavyForce duels a gap. If you accept that, `git push origin rebuild:main` publishes as it stands.
- **The heavy Push against squads is still poor,** and against Mandalorians worse. Some options:
  - Let a heavy Push knock down the thrown foe's band-mates in its path as well.
  - Let a heavy Push throw only one band against shooters.
  - Accept it as a power for melee foes and for clearing a duelist off you.
- **The obstacle list** (confined walls, machinery, crates, cover, ledges, floating platforms) is my reading. Confirm or trim it.
