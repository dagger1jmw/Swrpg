# m9-fix-species-ages: rank ages use the training age (Jared, 29 Nov 2026)

Decision D-603 (decisions.md, 2026-11-29; amends the scope of D-474). Tests: tests/m9/speciesAges.test.ts.

## Each gate changed (calendar age -> training age)

| Where | Gate |
| --- | --- |
| ranks/selectors selectMasterApprovalUnmet | the Knight Trials' "under 18" |
| ranks/selectors selectTrialBlock | the Initiate Trials at 10, the Knight Trials at 18 |
| ranks/selectors selectBypassUnmet | the Council bypass at 18 |
| ranks/selectors (rank proposals) | a rank's minimum age |
| ranks/selectors selectMayTakePadawan | taking a Padawan at 25 |
| ranks/selectors selectAheadYears | years ahead of the Average's typical rank age |
| ranks/selectors selectDaysUntilTrialsOpen | "Skip until the Trials open": target training ages 10 and 13, converted back to calendar days |
| ranks/index (day hook) | a training programme's entry age |
| ranks/index (day hook) | the Council of Reassignment at 13, its warning a year before, the monthly selection |
| ranks/chooser | the choosing Knight's 25 (canon species ids mapped through creationSpecies) |
| turn/campaign quizDeferred, creationQuizInput | the youngling start (under 13); the creation quiz's window |
| traits/selectors selectQuizInput | the in-game quiz's window (stages and scene ages are a Human child's) |
| traits/rules eventFits | the Sacking and war scenes (calendar years converted with the species' maturity) |
| traits/index ageNow | the quiz people's ages (a peer of a long-lived child is a child) |
| traits/rules traitRequirementUnmet, Temple-raised | the creation gates on start age (8, 12, 14, 16) and Temple arrival before 10 |
| npcs/selectors selectNpcGen | the generator's inputs (start ages, war years) |
| npcs/selectors selectNpcAgeOrDefault | a role's default age (an Initiate about 9) in the species' own years |

Already the training age (unchanged): the routine's budget, the Order hours by age and the Initiate curriculum's survey from 10 (scheduler), the selection population (Human NPCs at the character's training age), NPC levels and rank fallback (D-474). Not built: the Gathering and the Apprentice Tournament as events; the Gathering is a quiz scene and reads the stage. Body ageing keeps the Human-equivalent age.

Found on the way: the starting-trait gates (Temple-raised before 10, First kill at 8 and the others) also read the calendar age, so a Hutt Initiate could not be created Temple-raised; fixed with the rest.

## What the player and the narrator see

The real age, with the stage where the species' reckoning differs: "age 89, still a child by Hutt reckoning"; "age 12, already an adult by Chiss reckoning". A species adult at 18 (Human, Wookiee) shows the age alone.

## Examples

- A Hutt Initiate (maturity 200): the Trials open at about 111 calendar years (training age 10), the Council of Reassignment at about 144 (13). "Skip until the Trials open" from 89 runs about 22 calendar years and lands on the day.
- A Wookiee Initiate (maturity 18): identical to a Human.
- A Hutt NPC Initiate with no stated age is about 100 (an Initiate's 9 in Hutt years), its Force Control near its Human clanmate's.

## Yoda's species

Maturity 18 stays, marked invented in src/data/species.ts, and is queued in docs-v2/lore/RESEARCH_QUEUE.md (Legends ages for its childhood and training: Yoda, Yaddle, Vandar Tokare).

## Results

- npm test: 2,421 of 2,421 green (74 s).
- typecheck and lint: clean.
- test:all: 2,483 of 2,483 green (1,143 s); no calibrated profile's rank ages moved (every one is Human).
