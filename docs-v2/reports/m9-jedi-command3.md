# m9-jedi-command3: advising in every era, the officer's hand-over, and Yularen in the lore

Jared, 30 Nov 2026. Decision D-626 (amends D-624). Spec: ship-battles.md. Tests: tests/m9/jediCommand3.test.ts (10 new). In tests/m9/jediCommand2.test.ts, two assertions were updated: the admiral is now matched by canon id, and the COMMAND line's wording changed.

## 1. Advising in every era

- **Who advises.** A Jedi Knight or Master (no commission) aboard a fleet battle they don't command gets the "Advise" options in every era. In the Clone Wars that is as before. Elsewhere, only when the command role is alongside or attached on a mission or posting. A passenger with no part only watches, as before.
- **The penalty.** Outside the Clone Wars the follow chance takes `FLEET_ADVICE.outsideCloneWars`, which is 0.15 off. The chance stays within 10-90%, and standing with the officer still counts. The Clone Wars chance is unchanged (a test checks it: 0.4 at Tactics 40 and standing 0).
- **Code.** `fleetAdvicePenalty` in features/battles/jediCommand.ts. The battle's advisor records its `penalty`.

## 2. The Resolute and Admiral Yularen from the lore files

- **The Resolute.** SW_Starships_Classes.md has a new "Named ships" list: one dated list (D-438), with the Resolute as its first row. It is a Venator-class Star Destroyer of 22-19 BBY, commanded by Admiral Wullf Yularen, with Jedi General Anakin Skywalker and his forces aboard. It is S-canon, from The Clone Wars.
- **Yularen in the lore.** SW_Characters_12_CloneWars.md has a new "THE REPUBLIC NAVY" section for him. The lore index reads it as `lore:wullf-yularen`. It records:
  - captain at the Malastare Narrows (34 BBY; the timeline's own entry)
  - admiral commanding the Resolute through the Clone Wars
  - resigned his commission after the war for the ISB, as a colonel
  - died aboard the Death Star at Yavin (0 BBY; also from the timeline)
- **On the roster.** src/data/canon/wullfYularen.ts holds the dated ranks: Captain 34-23 BBY (the end is a reading), Admiral 22-19 BBY, and ISB Colonel 19-0 BBY (the start is a reading). It also holds his posts (the Resolute; the Death Star). His archetype is the naval officer, and he has no sheet. His birth year (66 BBY) is an estimate, with its basis recorded.
- **The flagship record.** `CLONE_WARS_FLAGSHIPS` now cites the lore files and matches the admiral by canon id only. An NPC named "Wullf Yularen" who isn't linked to the canon id is not the admiral. A linked Yularen commands at his own Tactics, and the Jedi's relationship with him is the advice standing.
- **Sources, flagged.** Wookieepedia refused automated fetches (HTTP 402, both his Legends page and the Resolute's). The new facts come from a web search summary of his Legends page and of other wikis (League of Comic Geeks, imperial-forces.fandom), plus the two Yularen entries already in the lore timeline. Both lore entries say so. Please check them against the page when you can. One fact is missing: none of these sources gives his birth year.

## 3. The officer's offer of command

The code checks it every battle turn. The thresholds are in `HANDOVER_OFFER` and are invented, to tune.

- **Earned trust.** The commanding officer has followed at least 2 of the Jedi's suggestions, and every followed one landed (the round went our way, margin above 0). A followed suggestion that fails means no trust offer for the rest of the battle.
- **A weak chain.** The commanding officer has fallen, and the officer commanding now is 20 or more Tactics below the Jedi.
- **Standing.** Both offers need the Jedi's standing with that officer at 0 or better. An officer with no history is neutral (0), so a generic admiral can make an offer. An officer who dislikes the Jedi won't. I set it at 0 rather than a positive bar: unnamed officers always have standing 0, so a positive bar would mean they never offer.

How the offer plays:
- **The choice.** The battle panel shows "<officer> offers you command" with "Take command" and "Decline", alongside the advice options. The narrator can't answer it, and the COMMAND line says the choice is the player's.
- **Taken.** The game runs the existing hand-over event, `fleetCommandHanded`. The Jedi commands for the rest of that battle only; the panel shows "in command for this battle only" and the COMMAND line says the same. It ends with the battle, and the next battle starts with the Jedi aboard as advisor again (tested).
- **Declined.** No repeat offer that battle, even if the trust still holds.
- **An NPC Jedi aboard.** The same rules apply when the player isn't advising: a Jedi Knight or Master present or on the mission, with the player a Padawan, a pilot, or not a Jedi. Each round they suggest the code's best orders, the officer follows at the same chance, the naval chain runs the same way, and the code accepts any offer for them. Standing between NPCs isn't on record, so it reads as neutral (0).

## 4. Runs

- typecheck and lint: clean.
- npm test: 215 files, 2,494 tests green (74 s).
- The data, lore and m9 tests: 35 files, 445 tests green. The roster tests caught a missing birth-year basis for Yularen, now added.
- test:all: 233 files, 2,556 tests green (1,272 s, 21 min 14 s). The NPC Jedi adds random draws only to fleet battles with a Jedi Knight or Master aboard. The lifetime runs keep duty off and fight no battles, so no calibrated line moves.

## 5. Backlog

- Check the Resolute and Yularen entries against Wookieepedia by hand (the automated fetch was refused).
- More Clone Wars ships and admirals in the Named ships list (Obi-Wan's, Plo Koon's and others) once researched.
- Record NPC-to-NPC standing, so an NPC Jedi's offers can depend on their history with the officer.
- Tune `HANDOVER_OFFER` (2 suggestions, gap 20, standing 0) and the 0.15 penalty against play.
