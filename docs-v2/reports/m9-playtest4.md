# m9-playtest4: fixes from the third live play-through (Jared, 30 Nov 2026)

Source: Fable's live run on 2c3e365, 1 Dec 2026 (Initiate at 7 in 3,661 BBY; normal pick by Master Celis Oran at the Temple on Day 15 of Month 6, 3,658 BBY; 20 narrator turns, Flash-Lite only). Decisions D-656 to D-664 (decisions.md, 2026-11-30). Specs amended: padawan-path.md, duty.md, npc-generation.md (new section 8). Tests: tests/m9/playtest4.test.ts (22 new).

## Results

- npm test: 2,587 of 2,587 green (96 s, final run).
- typecheck and lint: clean.
- test:all: first run 2,648 of 2,649 (1,215 s). The one failure was Luke's lifetime body gate, caused by the trouble hit share (item 7), which is now 0. After that change, test:lifetime passed 62 of 62 (1,306 s) and npm test passed 2,587 of 2,587. Together those two runs cover all 2,649 tests in test:all.
- Not run: `npm run missions`. The Padawan cells set the rank and master directly (no bond), but two changes reach mission timing: the master now counts as present on every mission (they already were, by the old "on a mission" rule), and a posting's start resets the off-duty count at the forward base (D-663). The lifetime tests in test:all cover the progression side.

## 1. The wrong master at the front (D-656)

**The cause (1c).** The scene's present list was never cleared when the code moved the character.
- Rhyne was in the crystal and Trials scenes at the Temple, so he was on the list.
- After the posting to Balmorra the list still held him. The narrator kept listing him because the STATE's Present line showed him.
- Each `sceneUpdated` emitted `npcsSeen`, which stamped his last location as Balmorra. From then on People showed him "here now ... Balmorra", "With:" showed him, and the HOME DAY line offered him (it counts NPCs last seen at the home base, which was now the forward base).
- Oran was never on a scene list after the code chose him, so his only place was the Temple ("Last seen: Day 15 of Month 6, Jedi Temple").

**The fix.**
- **(a) The master moves with the Padawan.** A normal pick records the master with the Padawan at the home base (`npcJoinedCharacter`). From then on a living master is with the character wherever the code moves them (the Temple, a posting, travel, missions), unless the code records them apart (`whereabouts`, as for an early pick). People shows "here now" and "Where now: with you, at Balmorra"; the memory card says "with you".
- **(b) One presence rule.** "With:", People's "here now", the narrator's Present line and every rule that read the scene list now start from the code's companions (the master while together, a mission's party). The scene's other people are added only when the code doesn't know them to be elsewhere. An NPC last seen on another world is elsewhere, so travel carries nobody the code doesn't move.
- **(c) The scene list.** `sceneUpdated` drops an NPC the code has elsewhere and logs "Master Taddeus Rhyne is elsewhere by the code's record: not in the scene". It always includes the companions, so `npcsSeen` moves only them.

**Tested:** the playtest's setting (Rhyne in the last scene at the Temple, then Oran chooses on the record, then Balmorra). Oran is with you and Rhyne is not. The narrator listing Rhyne on Balmorra is dropped, and his last location stays the Temple.

## 2. The master's words (D-657)

- Naming the master no longer passes the meeting check. The narration must state that he has taken the character as his Padawan, or he must say so ("you are my Padawan", "I will train you").
- A narration that fails is retried once. If it still fails, the code appends one sentence: "Master Celis Oran has taken you as his Padawan."
- Tested with the playtest's line ("No time for wasted breath...").

## 3. Selection narration invents facts (D-658)

- **THE CRYSTAL line** before the Reformation now says the teaching master offered the crystals in the Temple and that the character never travelled to Ilum for it.
- **THE MASTER line** says a Knight or Master chooses a Padawan (on the record before the Reformation) and the Council never chooses or assigns one.
- **A new check, `riteWrong`,** catches "following your return from Ilum" (when a teaching master's crystal is on record) and "stepping from the gathered Council members" (on an Initiate's or a meeting turn). It retries once, then cuts the sentence.
- **The rank guard's question** also covers the Council choosing a Padawan. The guard runs only for a rank with no missions, so the deterministic check covers the selection day.

## 4. The narration checker (D-659)

- A day count is right when it is the span, the training days, the rest days or their sum.
- A plural with no number ("months", "weeks", "years") is a wide range: weeks 2-26, months 2-24, seasons 2-8, years 2 or more (invented).
- The engine's own posting or mission during the turn, a skip included, is never an offer. The code compares the posting and mission at the turn's start and end.

**Flag rate, before and after.** The 20 recorded turns' full text isn't in the repo; only the seven flagged sentences are quoted in the play notes. I rebuilt those seven around their quoted words and ran them through the checker as it stood at 2c3e365 and as it stands now:

| Sentence (quoted part) | Skip | Before | After |
| --- | --- | --- | --- |
| "six full days to rigorous training ... pausing for a day" | 7 days (6 + 1) | dayCountWrong | clean |
| "Through eighty-three days of grueling forms" | 97 (83 + 14) | dayCountWrong | clean |
| "seventy-nine grueling training days and fourteen days of recovery" | 93 | dayCountWrong | clean |
| "ninety-five rigorous training days and sixteen days of quiet recovery" | 111 | dayCountWrong | clean |
| "ten grueling training days and ..." (cut off in the notes; tested as "and two days of rest") | 12 (10 + 2) | dayCountWrong | clean |
| "Over months of focused effort" | 438 | spanWrong | clean |
| "you are posted to the Balmorra front" (the engine's posting) | 18 | missionOffered, dayCountWrong | clean |

So 7 of 7 were flagged before (7 flags in 20 turns), and 0 of 7 are flagged now. Wrong counts are still caught: "seventy-one days" for 12, and "a few weeks" for 1 day.

## 5. Trials text (D-660)

- **The crystal's name:** "the Ilum crystal (Ilum's crystal caves, Unknown Regions)". One "crystal", one pair of brackets, also in the retake note and the failed-build hint.
- **The Rank card between the tests:** "Initiate Trials: the first test passed; next: build your lightsaber".
- **After passing:** the projection is neither computed nor shown, so "Working out when..." is gone.

## 6. Gemini 503s (D-661; amends m8-fixes E2)

- **Retries.** A busy reply is now retried twice on the same model (about 2 s, then 4 s) before the code switches to the other available model. Before, it switched at once. The playtest's Flash-Lite-only lists had no next model, so every 503 went straight to Retry.
- **The other model.** It is the next one in the call type's order, else a model from another call type's list. An intent list of Flash-Lite alone now falls back to Flash.
- **A failed checker retry.** When the narration check's retry, or the rank guard's rewrite, gets no reply, the first narration stands uncut. The only exception is a meeting that still isn't told, which gets its one sentence.
- **A failed turn** keeps the previous choices visible beside Retry. Before, a failed skip resume left the panel empty.

## 7. An ignored event still wounds (D-662)

**The cause.** On the stop turn the narrator told the crash hitting the character and sent `hazardOccurred`. That hazard was deferred to the next turn and applied when the player resumed the skip.

**The fix.**
- The narrator's hazard is refused on a skip's stop turn.
- Trouble touches the character only by the code's own draw, and only for kinds that can hurt. Then the stop line says "You're caught in a speeder crash (Jedi Temple)" and the code resolves the hazard.
- Otherwise the stop reads "Trouble breaks out nearby: a speeder crash nearby (Jedi Temple); it touches you only if you step in".
- **The draw is off for now; you need to set the number.** Before this change the code never wounded the character from trouble. With an invented 25% share, test:all failed one lifetime gate: Luke's body (Strength peaked at 53, not by 68). With the share at 0, his test passes (35 s). A new source of wounds changes progression, so `TROUBLE_HIT_SHARE` is 0 until you set it. The "you're caught" path is tested at 0.25.

## 8. Small fixes (D-663)

- **"Your master, Celis Oran"** on the Rank card.
- **"rejected: invalid temp key npc:celis-oran".**
  - Cause: on selection day the narrator re-introduced the master the engine had just introduced, using his own id as the temp key.
  - Fix: a create event keyed with an existing entity's own id now drops the key and goes on as a re-introduction, matched by name. No duplicate NPC is made and nothing is logged as rejected.
- **The off-duty count.** A posting's start and end move the home base, so the duty card counts off-duty days from the arrival at the new base. The daily roll uses the same point (D-650).
- **Resumed skips.** A resumed leg keeps the name of the skip it resumes, so the card reads "N days, until the Trials open", not "14 of 2201 days".
- **The visitor's news** is named. "News of the galaxy, heard in the Temple halls" becomes "news of the galaxy: <the latest timeline event on record>".

## 9. NPC sex and pronouns (D-664)

**Every NPC has a code-owned sex:** male, female, none ("it") or plural ("they").

**Canon figures (186 on the roster):**
- 162 come from the lore's own words: the character files' "ID: male ..." lines and table rows, plus four other-era figures from their entries' pronouns.
- Droids the lore gives no gender are "it" (M1-4X, T7-O1). SCORPIO is "she", as the lore writes her.
- The two group entries are "they" (the Dread Masters; Silara and Gaul Panteer).
- Nine files say "not stated". I filled these from my own knowledge of Legends, because Wookieepedia couldn't be read from here (HTTP 402). **Please confirm:** Darth Azamin, Darth Rictus, Darth Vich, Moff Tarrick, Calphayus, Raptus, Styrak and Tyrans as male, and Holiday as female.
- Ten aren't settled by the lore. They get a stable sex seeded from their id, to rule on:
  - the eight class-story protagonists, whose sex is player-chosen: Hero of Tython, the Barsen'thor, the Emperor's Wrath, Darth Nox, Cipher Nine, the Grand Champion, Meteor, Voidhound;
  - Fixer Seven and Jebevel Madon, which neither the files nor I can settle.
- One lore reading differs from my memory: the lore makes Syo Bakarn male. The lore stands.

**Generated NPCs:**
- The sex is drawn first (50/50, seeded), then the name from that sex's pool.
- There were no species or culture pools. The three generated-name lists were split by sex, and no name moved:
  - ties: 15 male, 15 female;
  - tournament entrants: 6 and 6;
  - masters: 14 male, 16 female. "Celis" is kept male, as the narrator read him.
- Over 1,000 seeds the split is within 45-55%, and every name comes from its sex's pool.

**Narrator-introduced NPCs:** the name's pool decides when it marks a sex. Otherwise the narrator's new `sex` word decides, then the description's words, then 50/50 seeded by the id. A canon link sets the lore's sex.

**Species:**
- No species in the data is single-sex.
- Hutts are hermaphroditic in the lore, but canon Hutts take he or she (Karagga, Tassaa Bareesh), so generated Hutts do too. Rule on this if you want them "it" or "they".

**Old saves** (npcs v3 migration): a generated NPC's sex follows its name where the pools mark it, else its description, else seeded by its id. It is the same on every load: tested by migrating twice.

**Where it's used:**
- THE MASTER line: "Master Celis Oran (he/him) has taken you as his Padawan".
- The absent-master and journey lines, and the Rank card.
- People: the pronoun is on the card.
- The narrator's NPC lines and Present line: "Master Celis Oran (npc:celis-oran; he/him)".
- The memory cards.
- Mission cards and stop lines name NPCs without pronouns, so nothing changed there.

## Tests corrected for a ruling

- tests/turn/overloadRetry.test.ts and tests/turn/pass4Unreached.test.ts: now two retries on the same model before the switch (D-661; was at once, m8-fixes E2).
- tests/turn/forceCombat.test.ts: a failed checker retry now leaves the narration uncut (D-661; was the code's summary, D-236).
- tests/m9/playtest2.test.ts, tests/m9/playtest3.test.ts and tests/turn/narrationMissed.test.ts: "his/her Padawan" and the pronoun in the NPC line (D-664); the crystal's single pair of brackets (D-660).

## Not tested this run

- The absent-master journey: no early pick happened. m9-playtest3's tests still cover it.
- The UI changes were not checked in a browser: People's "Where now", the Rank card's between-tests row, the hidden projection and the choices beside Retry.
