# m9-padawan-tune: played bouts, stronger chosen sooner, ambition and temper, the Corps encounter, the pre-Ruusan rite (Jared, 30 Nov 2026)

Decisions D-608 to D-613. Spec: docs-v2/spec/padawan-path.md (rewritten; sections 2-10). Tests: tests/m9/padawanTune.test.ts (15), tests/m9/padawanTuneCalibration.test.ts (the tables below, reported), tests/m9/padawanPath.test.ts (moved to 22 BBY).

## Needs your call

1. **The build as a Trials gate before 1,000 BBY is harsh.** As built (D-604) the build is Repair at rating 10 and Force Control at rating 30, both to pass. Initiates have Repair 0, so the build passes about 25% of the time; as the second test, a whole Trials attempt passes 17% for the Average at 11 (62% x the build) and 28% for Jared (87% x the build), with 123 days between attempts. In 3,661 BBY the Trials now take most Initiates a year or more, and some reach the Council of Reassignment on the build alone (the 3,661 BBY full-path test chooses 5 of 6 seeds; one seed failed nine attempts). You said "the roll as built", so I kept it. Options: shape the build by readiness like D-602's checks, or count the Initiate's lightsaber construction lessons toward Repair.
2. **Two chance lines, not one.** On the record alone (before Ruusan) the Average's strength is its percentile among Initiates (about the 17th), while the tournament's restraint and composure lift everyone's strength. One line could not put the Average near 65% in both eras (it gave 49% and 15% never on the record), so record-only selection has its own line (0.21 + 0.40 x strength; tournament 0.03 + 0.58 x strength). Both are calibrated to the same Average target. Say if you would rather the record era simply be harder.
3. **Proud** reads closest to ambition (the catalog's pride and boasting) and is the candidate to join the Ambitious track. Not added.

## Item 2: why Jared was chosen less than the Average

All measured at the first tournament, 60 seeds, old rule unless stated.

| Cause | Effect |
| --- | --- |
| **The measuring harness** (the main cause): the calibration created the Average in 1,032 BBY and then set the clock to 3,661 BBY (training age -2,618), and set Jared's clock back from 3,658.5 to 3,661 BBY (age 7.8 with his levels at 10.3). The percentile read 100% for both, so standing was 50 for both (the Average's real standing is 8.7), and the entrants were built at those ages. | The Average went from a real 7% to 65%, Jared from a real 51% to 58%. With correct clocks the old rule already chose Jared far more (51% v 7%). **The whole inversion came from the harness.** |
| **Generated-name repeats:** 12 names drawn 9 times; a repeat was dropped from the pool (about 2.5 masters lost a year). | In Jared's old measurement only one Guardian watched, so one master rolled instead of three. In other years the pool was 2 of 3 (the Average at 11; Jared at 12.25). |
| **The field band** (0.35 around the lean): a strong lean left few masters. | It cost Jared 12 points on correct clocks (51% to 63% without the band). |
| **A trait penalty:** Curious leans to the Temple (-0.1) and no canon master has a temperament to complement it. | Under 1 point. |
| **The per-master chance:** a year of S / 940 a month times a 0.3-0.8 fit factor. Standing caps the percentile's part at 50, so every master capped at 38%, whatever the record or the tournament. | This is why strength could not show. The tournament results did not enter the chance at all. |

Fixed: names are drawn without repeats (30 names). Each type is topped up with generated masters so three sit within half the band of any lean. Each master's chance is now a line in the Initiate's strength for that master (record 60%, tournament 40%), and the fit only decides who rolls. Neither part of the strength falls as the record, the results or the master's field level rise (a field-heavy master takes the better of the blade and the Force, and of wins and restraint). Tested by sweeping the record and the wins. The new calibration harness gives each character a start dated on its own tournament day, or lives it on to that day (tests/support/padawan.ts).

## Calibration (60 seeds; D-613)

| Character | 1st selection | by the 2nd | by the 3rd | never by 13 |
| --- | --- | --- | --- | --- |
| The Average, 100 BBY (tournament) | 65% (11) | 88% (12) | 96% (12.9) | 4% |
| Jared, 98 BBY (tournament) | 91% (10.25) | 99% (11.25) | 100% (12.25) | 0% |
| The Average, 3,661 BBY (record) | 66% | 88% | 96% | 4% |
| Jared, 3,659 BBY (record) | 93% | 100% | 100% | 0% |

The Average is chosen near 11-12 (the lifetime profiles set the Padawan age directly; test:all holds the curve). Jared is clearly above the Average at the first selection and by the second, and is never left unchosen (0% v the Average's 4%). Talent scores: the Average 0.17, Jared 0.99.

| Ambition and temper | Result |
| --- | --- |
| Unconventionality of the masters who roll for Jared (mean over 60 pools) | 0.51 as Curious, 0.65 as Ambitious |
| Talented Ambitious (Jared) chosen early by an absent master within the year between tournaments | 55% (the talent score 0.981-0.995 over the months; bar 0.97; 8% a month) |
| Untalented Hot-headed (the Average), 1st tournament | 59% v 66% trait-free ("the masters weighed your temper against what your record shows") |
| 2nd tournament after a composed year (two calm moments, composed bouts) | 70% v 65% trait-free ("your restraint since last year was noticed") |
| 2nd tournament, no record | 65% (the penalty halved, offset by composed bouts) |
| 2nd tournament after an outburst | 55% ("the masters noted your temper: an outburst is on record") |

## Item 1: played bouts

The Rank card's "Fight in the Apprentice Tournament" starts round 1 on the duel panel (a played sparring session with training sabers against the round's entrants). Every beat button works, and Resolve to end resolves the rest of that round in code. Each round's end starts the next; after the free-for-all the masters choose. The profile comes from one pure function over each round's log (engine/tournamentStats.ts), and the test checks that a played round's numbers equal that function over its own log and session. Spar XP comes from the duel's conclusion, once a round. NPC entrants' bouts stay resolved in code. Stopping a round counts as giving up its unfinished bout.

## Item 3: ambition and temper

- **Talent backs it:** talent score 0.85 or more (the top 15%; the composite percentile 60%, the tournament's win share 40%). No penalty. Unconventional masters (rank and wisdom, field-heavy, the unorthodox flag) are considered whatever their field level and score up to 0.2 higher. Canon unorthodox comes from the lore (Qui-Gon Jinn: "maverick Jedi Master"); none is on the current home-base rosters. Generated masters are 10% unorthodox, 6% High Master, 4% Council.
- **Early selection:** the talent score at 0.97 (too far ahead to wait). On the first of each month, with an 8% chance, a suited master away on a mission (type rule, field at least the lean or 0.6, at least a Master; world and 20-200 days left drawn) chooses the character (padawanChosen and masterSet). If the character is home and free and 30 or more days are left, the code sends them, escorted: a joinMaster mission to the master's world with the master in the party, assigned by duty's joinMasterSent. Otherwise the master collects them at the mission's end. The reason is on the Rank card.
- **Talent doesn't back it:** x0.85 at the first selection. After that the penalty halves each time, and the level-headedness record moves the multiplier by up to 0.25 either way, within 0.6-1.2. The record covers composure and restraint in the bouts, reckless pushing (8+ pushed exchanges), and temper moments since the last selection (calm +0.3, outburst -0.8). The narrator logs temper moments with the new temperShown event (only for a track Initiate; never changes a trait). Growing past a temper's obstacle in the Gathering's cave logs a calm moment.
- **Never denial:** the multiplier never drops below 0.6, and a talented Initiate carries none.

## Item 4: the Corps encounter

The Corps chance (2% a month) is unchanged. A test checks that the same months fire with or without growth. For a Jedi it now opens a played event. A Knight of the character's type, on a code-picked mission ("tracking smugglers through the sector", "hunting a rogue Force user reported nearby"...), is at the posting when a code-picked crisis for that Corps hits ("a fever outbreak in the station's wards with too few healers", "a fire in the archive wing with students still inside"...). There is a notice and a stop, and THE CORPS ENCOUNTER line goes to the narrator. The player chooses on the Rank card: take charge calmly, rush in, or hold back for the Knight. The code rolls composure (Willpower, rating 25) and judgement (Force Sense, rating 20). The Knight chooses only on growth: the steady approach, both checks passed, and no confirmed flaw in the last year's temper record. Otherwise the Knight moves on; they also leave after 14 days unmet.

Share chosen (the Average in the medical Corps at 12.9, 60 seeds): steady 18%; bold 0%; wait 0%; steady with an outburst on record 0%. So overall about 0.4% a month.

## Item 5: before the Ruusan Reformation

In 3,661 BBY there is no Gathering (status notHeld). Passing the first Initiate test (D-602's checks) opens the second, the build. The teaching master (a Jedi Master of the campaign, else a named generated one, introduced) offers the Order's crystals for the date, read as the Gathering's site list (Ilum from 3,951 BBY, Dantooine before); the crystal still chooses. Then the design screen and the roll. A failed build is a failed attempt with the 123-day retake, and the crystal is kept. There is no tournament: on the same yearly day, with a notice a week before, the masters choose on the record alone. The quiz has a new scene for that era, "The crystal from your master", in place of the Gathering, chosen by the scene's own year. From 1,000 BBY on, everything works as built (tested in 22 BBY). The research queue entries now say the game holds neither rite before 1,000 BBY; the tournament entry is to be removed if the research confirms none.

**Reading:** "the dated crystal data for the place" is read as the Order's crystal source for the date (the same list the Gathering uses), not the home base's world, which has no crystals.

## Bug fixed on the way

D-604's build passed its ratings (10 and 30) as difficulty words, and those mapped to ratings 30 and 50. It now rolls 10 and 30 (DC 11 and 13). This made the Gathering's rebuilds rarer too.

## Every invented number (new)

| Number | Value | Where |
| --- | --- | --- |
| Chance lines | 0.03 + 0.58 x strength (tournament); 0.21 + 0.40 x strength (record) | CHOOSE_CHANCE, CHOOSE_CHANCE_RECORD |
| Standing's other parts in the record | capped at 0.3 | RECORD_STRENGTH |
| Top-up | three masters within half the band, 0.08 apart | masterPool, MASTER_TOPUP_SPREAD |
| Talent bars | 0.85 backs it; 0.97 early | TEMPER |
| Temper multiplier | x0.85 first; halves; record +-0.25; 0.6-1.2; calm +0.3, outburst -0.8; reckless from 8 pushes | TEMPER, levelHeadedness |
| Unconventional | bonus 0.2; counts from 0.6; generated unorthodox 10%, High Master 6%, Council 4% | TEMPER, UNCONVENTIONAL_AT, MASTER_FLAGS |
| Early selection | 8% a month; 20-200 days left; escort from 30 days | EARLY_SELECTION |
| Corps encounter | Willpower rating 25, Force Sense 20; 14 days | CORPS_ENCOUNTER |
| Names | 30 masters | MASTER_NAMES |

## Results

- npm test: 2,447 of 2,447 green (76 s; the calibration file adds about 70 s inside the parallel run).
- typecheck and lint: clean.
- test:all: 2,509 of 2,509 green (1,225 s); the Padawan curve holds.
