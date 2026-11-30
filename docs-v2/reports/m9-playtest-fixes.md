# m9-playtest-fixes: the Initiate playtest (Jared, 28 Nov 2026)

Reproduced 29 Nov on 8cda5ba (Fable's tests/repro: 28 failing, 7 passing before the fixes). Decisions D-589 to D-601 (decisions.md, 2026-11-29). Every item has a regression test that failed on 8cda5ba; tests/repro now runs in the normal suite, all passing, and b12 pins the D-119 transfer.

## Results

- npm test: 2,411 of 2,411 green (about 52 s).
- typecheck and lint: clean.
- test:all, first run (1,171 s): 2,462 of 2,472; 10 lifetime failures, from two causes:
  1. A8's teacher rule treated the unnamed master (the stub, D-124) as absent away from home, so a Sith apprentice's master blocks went solo. Fixed: absence is known only for a named master and a stored place.
  2. A4's first version (saber 1.5 h, study 0.5 h) slowed the Average's form curve (41 at 17.0 instead of 16.0; Form I 24 3.3 years late). Fixed by Jared's choice: the default template gives the saber class its cut hours back (in the same block), and the row now takes the free hour from the saber block (1 h to 10, 1.5 h by 13) and keeps study (it opens the saber gate). Tried and rejected: study cut alone (the saber gate never opens); the give-back as a separate block (0.4 years late: a second session of the same activity is penalized x0.85).
- The five failing lifetime files re-run after the fixes (about 120 s a run): the Average, the closed form and both Sith lives pass. **One check fails:** Obi-Wan's tier 21 at 3.86 y, under Anakin's 3.91 ("never faster than Anakin"). His profile's Initiate priorities are all Shii-Cho at push, so the new free hours go to harder Shii-Cho drills: the intended effect of A4 for such a player. Tried on his profile: standard intensity (3.73, faster), Force Control added 3:1 (4.22, just past the +20% band of 4.2), 5:1 (4.82; the 0.5 h fill steps make this non-monotonic). Fixed by Jared's choice: the give-back also applies when every priority is the curriculum form (Shii-Cho); Shii-Cho plus anything else still gets the free hours, Shii-Cho's share as drills (tested). Obi-Wan's run passes again. Final test:all: 2,473 of 2,473 green (1,138 s).

## Free hours and the Trials with Jared's priorities

Free hours a day for a player with priorities (his playtest routine), the same at 7, 8, 9 and 10 (the row is a flat 3 h to 12.5):

| Effort | No locked block | His 1 h locked block |
| --- | --- | --- |
| easy | 0 h | 0 h |
| standard | 1 h | 0 h |
| push | 2 h | 1 h |

The Trials open at 10.00 with his priorities on push, push with the lock and standard (the minimum age is the gate), and the dueling test's competence comes at 10.04-10.05 (the survey's fundamentals transfer).

## Each item: the cause as found, and what differed from the brief

| Item | Cause as found | Different from the brief |
| --- | --- | --- |
| A1 spar becomes a serious fight | as given (resolve.ts hard-coded 'serious'; combatStarted took the narrator's stakes) | Also found: the player kept a training saber in a real fight while an NPC Initiate got a lightsaber (buildPlayerFighter read the rank; buildNpcFighter used D-242's live rule); nothing kept captivity out of the home base. The instructors' rule is read as fights among members of the Order: an enemy intruder is fought out (a reading). Dark-side pressure for striking for real cannot apply yet: alignment is a stub (STUB_DARK_PRESSURE); Order standing does (-10). Anakin has no roster line, so his Knightfall mark is inert data. |
| A2 form XP spill | as given (Shii-Cho's foundation link to every form; the gate held back only Force abilities) | none |
| A3 locked block / duplicates | as given | none |
| A4 Initiate free hours | as given | none |
| A5 rolls that cannot fail | as given | Also found: a narrator's choice could not say "contested" (the compact choice intent had no field), so the flag is on both the intent and the choice intent. |
| A6 summons with no content | as given | none |
| A7 Initiate sent to the front | as given | The test fixtures that moved an Initiate by narrator event now move by code. |
| A8 location and travel | as given | A short in-town trip with no map world still takes the narrator's time; only a days-long one is refused. |
| A9 Trials never announced | as given | Also found: (1) the notices of the night that stops a skip never reached the montage report, only the stop's reason (fixed); (2) the Trials open at 10, but the dueling test's basic competence (4 of Forms II-VI at 18+, D-459) is reached only after a survey year, so an attempt on the notice's day always fails and costs a year (the notice and the Rank card now give the competence count; the rule itself is unchanged, for you). |
| A10 skip bookkeeping | as given | Moves the dice of any skip begun mid-morning (the mission script's seed and b10's seed changed). |
| A11 Skip ahead trains nothing | as given | Also: any skip tagged "rest" by a healthy character was a rest period; it now rests only with an unhealed wound. |
| A12 formative quiz | as given | none |
| A13 form plan | as given | none |
| A14 "Root myself defensively" | confirmed working on this build (one defend exchange, D-588) | none: no change |

## For Jared

0. **(Superseded: Jared chose the default-template give-back.) A4 needed your call** (test:all, above). Options: (a) keep the 3 h row and re-measure K, the Y_avg table and the closed-form curriculum to the new hours (a full recalibration); (b) keep the 4 h row and raise the child's budget for Initiates (e.g. standard 5, push 6 below 10: a D-25 change, more tiredness); (c) keep the 3 h row and, when the player sets no priorities, give the curriculum its half hour back in the default fill (the Average and NPCs keep their curve; a player who sets priorities gets the free hours). (c) is the smallest change that keeps both the playtest fix and the curve; it still needs a measured run.
1. **The Initiate Trials are a coin flip.** Two checks at DC 12 (Form I and Force Control at rating 20): an exceptional Initiate (Shii-Cho about 35, Force Control about 22) passes each about 60% of the time, both about a third. Three failures end the Initiate's chances, with the Padawan's three choices (Service Corps, remain a Padawan in service, leave). In the full-path test the first seed failed all three. Not changed.
2. **The Trials open before they can be passed.** Eligibility at 10 (Form I 24, Force Control 19) comes before the survey year that builds the competence floor. Options: count the competence floor in the eligibility, or open the survey earlier. Not changed; the notice says where the competence stands.
3. **The instructors' rule** is read as fights among Order members (D-589). If you want them to step in against an intruder too, it is one condition.
4. **Generated traitor rates** (0.3-0.8%, doubled at war) and the 10-point standing loss for striking a partner for real are invented, to tune.

## Tests corrected for a ruling (and why)

- tests/repro: b03 (the first test documented the old 1 h of free time; now 2 h on push, with the split), b08 (the guard reads the rank: asked with the Initiate's scope), b09 (a trip with no map destination is refused, not a 7-day skip; the aboard test moves by code), b10 (seed searched; the old fixed seed moved with the first day's training), b11 (no longer asserts no Service Corps at 13: with the opening told and the warning a year before, the Corps for a player who never attempts the Trials is the design), x01 (the check is a contested one).
- Elsewhere: spar fixtures with Sith partners or no training place (combat, combatPipeline, fightView, inputFixes, fixParry: tests/support/spar.ts); a lethal fight with a fellow Jedi now needs a recorded grudge (minorFixes); uncontested investigate and dialogue fixtures say contested (rolls, resolve, pipeline, worldNetworkTurn, world3661; the intent and opening fixtures); D-142's "one morning fewer" counts (advanceRoutine, jump, montagePipeline); the Initiate's new free hour (creation fill factor, remeasureRulings); milestone-gated quiz (fixesQuiz, traits through the shared rule); an Initiate moved by narrator event (calibrationRulings); a 30-year-old Initiate fixture now has the Trials already told (duty); the mission script's seed (missions).
