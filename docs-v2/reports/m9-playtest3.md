# m9-playtest3: fixes from the second live play-through (Jared, 30 Nov 2026)

Source: Fable's live run on 65d22a7 (Initiate at 7 in 3,661 BBY to Padawan of Master Dorrin Hale at 10; 19 narrator turns, Flash-Lite only). Decisions D-652 to D-655 (decisions.md, 2026-11-30). Specs amended: padawan-path.md (sections 7, 7a), duty.md, missions.md (section 7). Tests: tests/m9/playtest3.test.ts (12 new).

## Results

- npm test: 2,565 of 2,565 green (105 s); run before the last change, which only rerouted imports through each feature's selectors for lint; typecheck, lint and test:all were run after it.
- typecheck and lint: clean.
- test:all: 2,627 of 2,627 green (1,241 s), the lifetime tests included.
- npm run missions: 300 simulated years (15 cells x 20 seeds) in 328 s. The Padawan cells (a Padawan of 16 with a Knight master set directly, no bond) can't be moved by the settling-in:

| Padawan cell | Missions | Success | Failed | Cut short | Last recorded (m9-tune3), failed |
| --- | --- | --- | --- | --- | --- |
| peace | 147 | 87.8% | 10.9% | 1.4% | 15.6% |
| limited war | 187 | 66.8% | 14.4% | 18.7% | (not recorded) |
| total war | 229 | 58.1% | 22.3% | 19.7% | 19.1% |

  The difference from m9-tune3 comes from commits after that run (the measure was last run there; D-650 changed the daily roll's count and was not measured), not from this change. I have not traced it further.

## 1. Early selection by an absent master (D-652)

**What went wrong.** The early choice made Hale the master on the same night (masterSet) while he stood on Alderaan, but nothing recorded where he was: his People card got the Temple from his introduction. The next midnight duty saw a Padawan whose master is a Master in a total war and posted him to the Rim Campaign. The escorted journey waits for "home and not posted", so it never went. From then on every rule that asks "is the master here?" answered yes: on a mission (any mission counted), at the home base, or with no place on record.

**The fix.**
- **The master's location is real state.** A new NPC field, `whereabouts` (world, place, why, until), is set and cleared only by the engine (`npcWhereaboutsSet`, `npcJoinedCharacter`). One presence rule (`selectNpcHere`, duty/home.ts) is used by the mission party, the routine's master blocks, the meeting and the settling-in. People shows "Where now: on a mission on Alderaan (until about ...)"; the narrator's memory card says "now on a mission on Alderaan, not with you".
- **One destination.** The code picks the journey or the wait (as before: home and free with 30+ days left, the journey). The Rank card ("Master X is on a mission on Alderaan: you are sent, escorted, to join them there; you meet on arrival"), the journey's travel choice and THE ABSENT MASTER line all read that state. While the master is away no posting, mission roll or proposal runs.
- **The journey and the master's mission.** The journey has no master in its party. On arrival it becomes the master's own mission: a type drawn at the choice (path and war, one decided on that world), its first stage done by the master, the rest worked at the master's side with the master in the party. No chain or follow-up is added on top.
- **The meeting is the code's.** A bond record on the Padawan path holds the master, the day chosen, the day first together, whether a mission is joined, and the day settling-in counts from. The first day together is the meeting. THE MASTER line says "Master X has taken you as their Padawan. Tell this meeting first, before anything else in the turn, with X there in person". It goes to the narrator only while the master is present (the `masterNotTold` retry stays). NPCs have no recorded pronouns, so the line says "their".
- **Settling in.** No mission, posting, chain or accepted proposal comes until the master is here, the meeting has played and 14 days (SETTLING_IN.days, invented, to tune) of training at the master's side have passed. For the journey, the 14 days count from the end of the master's mission. A SETTLING IN line tells the narrator and the Rank card says until when.
- **Edge cases.** A journey that ends without reaching the master (refused, or given away after 7 days) turns into the wait. A master who returns while the character is away waits at the home base. The early master's world is drawn only from worlds the travel rules reach.

**Tests (the play inputs).**
- *An early pick by a master on Alderaan in 3,658 BBY (the Great Galactic War, a total war; Jared's character, Ambitious, Trials passed in month 2).* While the master is away there is no posting, People shows him on Alderaan, and there is no meeting line. Then:
  - The journey goes, with no master in its party, and the travel choice names Alderaan.
  - On arrival the master is here and the meeting line is due. The mission is now the master's: on site, first stage done, master in the party, still no posting.
  - The master's mission ends at base with no chain.
  - Up to the end of the settling-in there is no mission and no posting. Just after it, the war's posting (or a mission) comes.
- *A normal pick at the Temple (98 BBY, tournament).* The meeting is due at once, nothing comes in the first 13 days, and the first mission comes after day 14.

**Not changed.** The lifetime profiles and `npm run missions` set the Padawan rank and master directly, with no bond, so their mission timing is unchanged by construction (see Results).

## 2. The Trials' scenes (D-653)

- **The first test is its own scene.** Before the Ruusan Reformation, THE TRIAL line after the first test says "This scene is the first test only. Next comes the second test, the lightsaber build, played as its own scene...: the lightsaber is not built yet, so narrate no assembling, igniting or use of it and offer no choice to use it". While a crystal waits for its build, a narrator's choice that uses the blade is dropped ("Test the new blade in the sparring ring").
- **The crystal.** The note and THE CRYSTAL line give its real name and where that kind is found, from the crystal list: "the Relacite (Adegan) crystal (Adega; also identified on Mygeeto and in the Old Republic mines on Ilum)", from the Order's crystals of Ilum. The data does list Relacite at Ilum's Old Republic mines, so "from Ilum" was not wrong. The line now names the crystal and its source so the narrator can't drift.
- **Checks by name and level.** "Shii-Cho 35: rolled 13.4 against 7.4, pass" (was "shiiCho 13.4 vs DC 7.4 pass"). **Why 13.4:** it is the roll's total (d20 + level / 10 + the readiness bonus), not the level, and nothing is scaled on purpose. At Shii-Cho 35 the roll adds 3.5 plus a readiness bonus of about 1.9, so 13.4 is a d20 of 8. The DC is 5 + 24 / 10 = 7.4.
- **Feed fixes.**
  - "flag set: initiateTrialsPassed" no longer reaches the feed or THE TRIAL line. The scene's notice filter was case-blind and matched "Passed" inside the flag name. The note stays in the engine log.
  - The button label reads "Attempt the Initiate Trials" (one "the").
- **After passing**, the Rank card says: "The Initiate Trials are passed. Next, the masters choose their Padawans: at the Apprentice Tournament on <date>; you may be chosen at any time." Before the Reformation it says "on the record" instead of the tournament.

## 3. Narration checker false positives (D-654)

- "A hundred and ten days" (110) and "seventy-one days" (71) now pass; "seventy-one days" for a 12-day skip is still caught. Numbers in words are read to the hundreds (`numberFromWords`). Before, "ten days" inside "a hundred and ten days" was read as 10.
- Spans are ranges: "a month" is 28-31 days, "a few weeks" 2-5 weeks, "several" 3-7, "a couple of" 2-3. A span is wrong only when the whole range is.
- "Master Lorn summons you to the quiet upper chamber for the Initiate Trials" is no longer a mission offer. A summons to one of the Order's own rites doesn't count (the Trials, a test, the Gathering, the tournament, the crystal caves, the build, the masters' choosing), and a played trial scene counts as the code's own summons. "Summons you to the hangar; a ship waits" is still caught for an Initiate.

## 4 and 5. Reading, buttons, the header, the skip's name, "the character" (D-655)

- **Reading a datapad.** The player's words decide, not the intent call's. The live run's "Academic study · 1 h" came from an activity or span the intent call filled in, which D-642 treated as the player asking for a session. Now only the player's own words keep it a session: an hour count, a lesson, a class, the Archives, drills. Tested with an intent carrying academicStudy and 1 h: 10 minutes, no training.
- **Review the recording / Play the next bout** show only in the state the fight's ending turn left. They are hidden while another turn (a skip) is in flight and after the fight's summary is closed.
- **The header date** keeps the skip's starting day while the skip is in flight and moves once, when the narration arrives. It used to follow the playback, which finishes before the narration. Not checked in a browser.
- **"Skip until the Trials open"** carries its words. The cards read "Montage until the Trials open: day N" and "N days, until the Trials open", and the narrator's line likewise. The 2,208-day cap is never shown.
- **"The character."**
  - The chapter summary gets a THE PLAYER CHARACTER line and the rule to use the name.
  - The narrator's NPC descriptions and facts about the player character use the name or "you".
  - The code's own master notes name the character ("who chose Fable early, from a mission on Alderaan").
  - The memory card says "your sister".
  - Narrator-written People notes already in a save are not rewritten.
- **The backup prompt during skips: checked, not changed.** While any turn (a skip included) is in flight, the status line shows the busy line in place of the backup reminder, and the reminder returns after. If you meant it should stay visible during skips, that's a one-line change.

## Tests corrected for a ruling

- tests/m9/padawanTune.test.ts (early selection): the escorted journey's party has no master; the master's whereabouts are the journey's world.
- tests/m9/playtest2.test.ts: the build's line reads "Force Control N: rolled X against Y"; the meeting line reads "has taken you as their Padawan. Tell this meeting first".
