# m9-playtest5b: the low items, the One Sith, and the rulings (Jared, 1 Dec 2026)

Follows docs-v2/reports/m9-playtest5.md. Decisions D-684 to D-697 (decisions.md, 2026-12-01). Specs amended: npc-generation.md (section 9), missions.md (section 14), combat-xp.md (section 5).

## Results

- **typecheck and lint:** clean.
- **npm test:** 2,674 of 2,674 (111 s).
- **npm run test:all:** 2,736 of 2,736 (1,526 s), with the lifetime tests. Obi-Wan passes the widened gate (the per-year shares print only in the verbose reporter).
- **New tests:** tests/m9/playtest5b.test.ts, 24 tests, one or more per item.

**Tests changed for the intended changes:**

| File | Change |
| --- | --- |
| tests/lifetime/obiwan.test.ts, profiles.ts | The war-year gate is 20-31%, citing D-684 (ruling a) |
| tests/m8/combatScales.test.ts | The Defender serves from 3,660, not in 3,661 (ruling e) |
| tests/m8/shipLife.test.ts | The Defender tests start in 3,659 (ruling e) |
| tests/m9/fixShips3.test.ts | The Interdictor and the Centurion end at 3,950; the 3,661 and 3,610 carriers are the Harrower and the Terminus. The 3,610 battle is opened by the engine: no front that year (ruling f) |
| tests/m9/jediCommand, jediCommand2, jediCommand3, fixYularen, fixShips2 | The fixture stands on a front of the year (tests/support/fronts.ts), not Coruscant. In a year with no front (500 BBY, 10 ABY) the role test opens the battle from the engine (ruling f) |
| tests/m8/fixesDisplay.test.ts | The location test opens its battle from the engine: no front at Jabiim then (ruling f) |
| tests/m9/playtest4b.test.ts | A Sith Lord of 130 ABY reads the One Sith row, not the Old Republic rule (item 7) |
| tests/turn/trainingPipeline.test.ts | The two self-study tests run as a Knight: a Padawan's master now teaches a session with no teacher named (item 2) |

## The source of the low items

The overnight report doc isn't in the repo, so items 1 to 6 had only your one-line descriptions. For each one I found a cause in the code and fixed it at the root. If one of them meant something else, say so.

## 1. Trials (D-691)

- **Pass on equal.** The check was already `total >= DC`, but on unrounded numbers. "7.4 against 7.4" was really 7.36 against 7.4, so it failed. A check now passes when its total meets the DC at the one decimal the card shows.
- **"Working out when the Initiate Trials open…"** The projection now runs only before the first attempt. It no longer shows after a failed attempt or between the tests (while the build is under way).

## 2. Training (D-692)

You chose scene and locked blocks only, so D-118 and D-431 are unchanged.

- **No solo rate with the master present.**
  - A scene session with no teacher named, and a locked block with no source, now train with the master when the master is there, by the code's presence rule.
  - The cause: a scene session took its teacher only from the intent call's `teacherRef`, and a locked block defaulted to solo.
  - The Train list now reads the code's presence rule too, not the narrator's scene list.
- **A form block planned at 1 h.** The plan's solo hour stays 0.5 h to 17 (D-431). The Rank card now shows what the day trains ("Trained daily now: Soresu 2 h with the master, Ataru 0.5 h solo"). It also says the plan's last half hour waits until 18, so the plan never reads as more than the day gives.
- **Budget 5 h against 4.5 h.** The budget interpolates by age (4.96 h at 12.4) and the fill goes in 0.5 h steps. The preview now shows the hours the day schedules inside the budget.
- **Rest days.** D-597 made a "rest" skip train whenever the character had no wound, so "rest for two days" logged training hours. Now the player's own rest words (`REST_WORDS`) make rest days, wounded or not. The intent call's tag alone still doesn't, as D-597 intended.

## 3. Combat (D-693)

- **A group is several bodies.**
  - The cause: the narrator introduced a group as one NPC ("the guards", sex "they"), and it fought as one fighter.
  - Now such an opponent is fought as a minion group:
    - its kind comes from its words;
    - its count comes from a number in them, else 3.
  - Each body has its own lines.
  - The fight block tells the narrator that a group is several bodies.
- **The stage fight first.**
  - The cause: step b started a narrator's waiting fight before the mission stage was tried, so the stage's fight couldn't begin.
  - Now, when the player's turn opens the stage's own fight or battle, the waiting fight is set aside (`pendingFightSetAside`, with a report line).
- **The master's +2.**
  - Before, the +2 applied only on mission stage checks, and only when the master was better at the skill.
  - Now he gives +2 on every roll he is in:
    - on a mission stage, whatever his level;
    - on a scene check when he is with the character and part of the action (named in it, or "with my master", "together", "we" in the player's words).
- **"Use the Force"** always rolls the named Force ability, else Force Control. Before, it used the intent call's skill word, which varied and was sometimes empty (level 0).

## 4. Battle screen (D-694)

- **Terrain key.**
  - No ", invented" suffix.
  - A source's working words in brackets are dropped ("rock spires (invented: ...)").
  - A narrator's note that points off the map ("a ridge to the north", "beyond") is left out.
  - Only squares on the map are listed.
- **No duplicate lines.** The fleet log appended both the told and the big lines, and a hit's note could repeat the code's "X is destroyed.". Every battle log now skips a line already written in the same step, and the same line as the last one.

## 5. Narration (D-695)

- **Quotation marks** and **no repeated stock phrases.** Both are now rules in core-gm.md.
- **The NPC's answer.** When the player's words hold a question, a line under PLAYER ACTION says to answer it in full this reply.
- **Light and time of day.** The Time line now names the light ("21:30 (Night; dark outside: the light and the hour you describe match it)").
- **A long spar.** A finished spar was told at the length of its last stretch of exchanges. It is now told at the length of all its bouts: the Length line, the long-passage rules and the output budget all read it. combat-long.md also says a long spar is told as a long spar.
- **The cap.** The gmRules cap (5,000 tokens) holds. The prompt was already at 4,999, so I folded these rules into existing lines and dropped one informational sentence: "Amounts come back to you as engine lines the next turn."

## 6. UI (D-696)

- **Side panel.** Nothing in the load paths closed it. The constructor set it from the screen width on every page load, so a drawer-width screen started closed. The player's own choice is now remembered per device, and the width sets it only until the player chooses.
- **Mission card.** It counted the days since the assignment ("4 days away"). It now shows when the mission is: "set out within 5 days", "on the way", "on site" or "coming home".
- **Visitor news.**
  - The cause: the news was the latest timeline event, so every visitor until the next event brought the same line.
  - Now a line an earlier visitor told is passed over.
  - With nothing new left, no visitor comes.

## 7. The One Sith and the Fel Empire (D-689)

| Row | Years | Sex | Species |
| --- | --- | --- | --- |
| Krayt's One Sith (Sith Lords) | 27 ABY on, and under his Empire 130-138 | 50/50 | Open: the narrator's (Darth Talon a Twi'lek, Darth Nihl a Nagai) |
| Palpatine's Rule of Two | 994 BBY to 4 ABY | Canon only | No generated Sith Lord; D-320 already makes one a Dark Jedi |
| The Fel Empire (officers, officials, politicians) | 130 ABY on | 50/50 | Humans; aliens about 3%, at the top of their field |
| The Galactic Empire | 19 BBY to 129 ABY | As before | As before |

- **No stand-in.**
  - The Old Republic-era rule now ends with the Empire at 3,600 BBY.
  - It no longer stands in for later Sith factions, and the fallback is removed.
  - A Sith faction with no row keeps the plain rule.
- **The splits stay invented.**
- **Shares over 20,000 seeds:** women 48-52% in both new rows, Fel aliens 2-4%.

## 8. The rulings

**a. Obi-Wan (D-684).** The gate is now 20-31%. The test says the widening is for D-676's injury rule and cites D-684. Nothing was tuned. The result is under Results.

**b. Lost blows (D-685).** `lostBlows`: when a cut sentence held a wounding or severing hit, or a fighter going down, that the cards record and nothing kept still tells, the code's line is appended ("Kael Voss hits Vek: severe wound to the left arm.", "Vek is dead.").

**c. Repeated (D-686).** Each "repeated" flag goes into the turn's model notes with:
- the flagged sentence;
- the earlier sentence it matched;
- the word overlap.

This happens on the first check and on the retry.

**d. Clone Wars Padawans (D-687).** A Jedi Commander from 14 (species-scaled) leads troops by Grand Army rank when the master is on the same mission or with them. Under 14, or outside the Clone Wars, the under-16 rule stands.

**e. Ship dates (D-688).** I read Wookieepedia through the API in Chrome (current revisions, 1 Dec 2026). The plain WebFetch was refused (HTTP 402).

| Class | Revision | Change |
| --- | --- | --- |
| Centurion-class battlecruiser | 15705277 | Ends at 3,950 (was 3,600) |
| Interdictor-class cruiser | 15836139 | Ends at 3,950 (was 3,600) |
| Hammerhead-class cruiser | 15801390 | From 4,000 (was 5,000) |
| Defender-class light corvette/Legends | 15764533 | From c. 3,660 (was 3,681), marked "dated by first appearance" |
| XS stock light freighter/Legends | 15341239 | From 3,681 (was 3,700) |
| Dynamic-class freighter/Legends | 15765648 | Unchanged (3,976) |

The Centurion revision differs from the one in m9-playtest5's report (14974309): the page has been edited since.

**Two of these don't follow the ruling as written; please confirm.** The audit had read the Disney-era articles, which give no era. The Legends pages do give dates, so I used the source's dates, as the ruling's first line asks:

- **XS.** Its Legends first appearance is *The Old Republic: Deceived*, not KOTOR, and its page says CEC made it "during the Great Galactic War". So it starts at 3,681, not 3,956.
- **Dynamic.** Its first appearance is KOTOR (3,956), but the page says it was built "around the period of the Mandalorian Wars" and puts one with the Republic fleet at Ralltiir in 3,963 BBY. Starting it at 3,956 would drop that attested ship, so the data's 3,976 stands.
- **Defender.** Its first appearance (*Smuggler's Vanguard*) and its first use (c. 3,660) agree, so it is marked "dated by first appearance" as you asked.

The ship-date tests were re-run and pass.

**f. Narrator battles by front (D-690).**
- A narrator's fleet battle (combatStarted with ships, at fleet scale) or front-line battle (groundBattlePlanned) is refused at a world not on that year's front list, unless a world event of that year puts one there.
- Tested:
  - no Sith fleet battle at Coruscant in 3,656;
  - allowed in 3,653, the Sacking;
  - allowed at Balmorra in 3,661.
- The code's own mission battles are unchanged.
- One consequence: in a year with no front anywhere (500 BBY), no narrator battle opens at all. That is why five test fixtures moved to a front.

**g. Posting numbers (D-697).** Unchanged.
