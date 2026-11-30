# m9-fix-ships3b: the Mark VI flies to 3,600 BBY

Jared, 30 Nov 2026. Decision D-633, which amends D-631. Tests: tests/m9/fixShips3.test.ts, updated.

## The change

**Span.** The Mark VI Supremacy now serves 3,681-3,600 BBY (it was 3,630), still marked as a reading. The reason, in the data note and in the lore file's reading note: the page shows the fighter with the Eternal Alliance fleet after 3,630, so the Empire's fighter stays in service until its carriers leave service in the data. Ruling 6 in the lore file carries the new span.

**Carriers.** The Interdictor cruiser, Centurion, Harrower and Terminus fly Mark VIs to 3,600 BBY. That closes the 3,629-3,600 gap that m9-fix-ships3 left. The Harrower serves to 3,596, so in 3,599-3,596 its fighter bay is empty: its Extinction bombers also end at 3,600.

## Tests and runs

New and changed tests:
- a 3,610 BBY Sith carrier launches Mark VIs, for all four carriers and in a battle against two Interdictor cruisers;
- the four carriers still fly them in 3,600;
- the class is out of service in 3,599, and the Harrower flies none then;
- the data and lore spans read 3,681-3,600.

Results:
- npm test: 218 files, 2,517 tests green (101 s).
- typecheck and lint: clean.
- test:all: not run, since you didn't ask for it. The lifetime runs fight no battles.
