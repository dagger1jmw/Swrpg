# m9-playtest8: fixes from the big Force playtest (Jared, 4 Dec 2026)

Follows docs-v2/reports/m9-force-defense3.md. Source: Fable's playtest on d4515cb (four campaigns). Decision D-719. Specs amended: force-techniques.md (sections 5, 5a, 6), rolls.md, health.md, character-creation.md section 3, missions.md, ground-command.md.

## Results

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 2,928 green (118 s) |
| npm run test:all | 2,990 green (1,418 s, run alone) |
| npm run sweep | 122 green (3,025 s, run alone), no broken behaviour; D-268 withdrawal 20.6% |
| Duel rates vs m9-force-defense3 | within 2 points at every gap but one, without the Padawan rows (+20: −4.0, 2 of 50 fights); the Padawan at 16 rises 13 to 26 points from the master's new help (section Balance) |

All were run from PowerShell.

- **New tests:** tests/m9/playtest8.test.ts, 20 tests, one or more per item.
- **Each was a failing test first.** With src/ stashed back to d4515cb, all 19 tests in the file at that point failed; the twentieth, added later, covers a narrowing of item 3. Seven fail on a missing function rather than an assertion: `applicationIn`, `selectApplicationWhyNot`, `selectCurriculumLater`, `windedText`, `harmNotRolledIssues`, `sparStrikeChoices`, `foughtThisPhase`.
- **Tests changed for the intended changes:**
  - forceDefense.test.ts, forceDefense2.test.ts: a barrier now stops explosions, so the barrier (not only the bubble) answers one.
  - balanceRows.test.ts (D-217): the Knight's barrier now holds the blast, so the test turns the reflex off to keep testing the hazard for everyone.
  - playtestA1.test.ts: striking a partner for real is asked first, then confirmed.
  - m5FinalCheck.test.ts, combatPass5.test.ts: "no wound (winded, -4 vitality)".

## Major

### 1. Explosions reach the reflex barrier

- **Cause:** grenades did go through the reflex. The hazard path calls the same two tests as debris. But a barrier was listed as stopping debris and not explosions; only the bubble stopped those. So the reflex only fired for a bubble of strength 50. The Padawan had no bubble, and the Knight's was under 50.
- **Fix:** a barrier stops explosions (the lore file and the spec already said "blasts"). A grenade at the feet now rolls the barrier's reaction and hold, as debris does.

### 2. A spar never becomes a real fight with the master

- **An action that leaves the scene closes the spar first.** "Going, heading, leaving for …" in the words, or a travel action, closes the session; the turn then goes on as that action.
- **A partner is struck for real only on explicit words, then a confirmation.** That covers the Order, a friend and the master, so every spar.
  - The words ("for real", "to kill", "no holding back") no longer escalate on their own. They ask, and the choices offer "Attack Master … for real" and "Keep it a spar". No blow is struck that turn.
  - The confirming choice escalates on the next turn. Any other action keeps it a spar and drops the question.
- **Resolve to end ends the session,** in any spar, not one bout (it already did in tournament rounds).
- **"Close" closes it.** Typed "Close" ends the session ("close in on him" still fights). The between-bouts button now reads "Close the spar". I couldn't find a "Close" button that left a spar open, so this is my reading of the item.
- I couldn't reproduce how "I go to the lower levels and fight gang enforcers" became "the player strikes for real". The only path to that line needs the strike-for-real words, which that text doesn't have, so the live text may have differed. Both routes are closed now: leaving closes the spar first, and escalation always asks.

### 3. Force Wave and Force throw

- **Application names.** The player's words naming a combat application roll as that application. That's the base's strength once open, with its first-use penalty, its use count and its name on the roll. Not open: the reason, e.g. "your Telekinesis 0.0 is below the Force Wave's threshold 35", never a plain Push. The list (17): Force Wave, Blast, Burst, Wind, Shockwave, Repulse, Bellow, Punch, Kick, Scream and Destruction on Push; Force Crush and Wound on Choke; Force Shock, Chain Lightning and Lightning Stream on Lightning; Force Throw.
- **The duel has no area effect yet.** A Force Wave resolves as a Push on the target (D-709: combat effects only where the game has them). Making Wave and its kin hit every engaged foe is a backlog item for you.
- **Throwables.** Force throw always said "nothing left to throw here" because a fight the player starts has no terrain tags, so no objects. When the terrain gives none, the fight now takes its place's:
  - furniture in a building, room, station or ship (a new objects-only tag);
  - crates in a city or district;
  - loose rock outdoors.

  These are objects only: no footing or hazard comes with them. They're drawn from the fight's own seed, so the campaign's dice don't move.
- **Story-named objects.** An object the words name that the fight never counted is there once, but only when nothing else is left to throw. Otherwise D-199 stands: "a rock" in a forest throws timber.

### 4. The master fights beside you

- **Help term.** A present master, or a mission's party member, adds "help from Master …" to both of the player's rolls, attack and defense. It's +2 an ally, at most +4, the mission roll's B7 rule. That applies in every fight but a spar, and never to someone the player is fighting. The fight's opening line says so.
- **Capture.** They step in before a capture: a fight that would end with the player taken ends with the player left where they fell, and the line names who stepped in.
- **Not built:** the master as a full allied fighter with their own exchanges. The term is the fallback the item allows.

## Medium

### 5. Vitality on hits that leave no wound

- **Intended, now labelled.** A lightsaber graze is Vitality only by design (bypass 0). Every no-wound hit now says what it cost, on the card and in the narrator's block: "no wound (winded, -20 vitality)".
- **Training sabers sting.** Their base was a lightsaber's 40: a solid hit took 73 to 33 in a spar. It's now 20 (invented). Bouts on training sabers run longer as a result: they end when a side is Spent, within the same 34-exchange session.

### 6. A blocked skip pays nothing

- **Cause:** a routine block's XP is credited before its hours pass. "The mission needs you" stops a skip from its first time step, which was a 2 h block, so the stop came after the block had paid.
- **Fix:** when the very first time step of a skip is interrupted after a training block, the run goes back to the start and passes one second. A standing stop lands there again: no training, about 1 s elapsed. A stop that only came during the block keeps it. Reproduced (2 h, Soresu XP, "0 of 7 days") and fixed (1 s, nothing).

### 7. Fight it out in person: once a phase

The option, and the order, wait while a personal fight's result hasn't been counted. The next phase counts the result and opens the option again.

### 8. A won battle, then sent back wounded: cut short on both

- **Cause:** a cut-short mission closed its thread as "failed". Threads now have a code-only "cut short" status, and the mission's thread closes with the Mission card's outcome.
- The narrator's "rejected: thread … is failed" was it trying to close an already-closed thread. Its own threadResolved on a mission's thread is still refused.

### 9. Consular Knights can be created

- **Rule:** from the rank's typical age (Knight and Sith Lord 25, Master 40, Padawan and apprentice 12), the player's creation lifts each rank minimum to its value: they passed the trials. A Consular Knight at 28 and at 31 now meets Force Control 44.
- **Below that age** an unreached minimum still offers the four options; test 4's Knight at 19 is unchanged.
- Never past the midi-chlorian ceiling. Generated NPCs keep their measured lines.

### 10. No hazard when no training happened

A refused session ("Combat sparring (partner) is locked") no longer takes the intent's risk; the report says why.

### 11. Rival apprentices

A bare "apprentice" role is a Force user's apprentice. Its side comes from the faction or description (Sith or dark: an acolyte; Jedi: a Padawan), or failing both, the player's own side. "Acolyte" and "Padawan" were already read.

### 12. Injuries and slips the engine didn't roll

A new narration check, harmNotRolled, runs outside fights, battles and jumps:

- A sentence hurting the character ("the slab clips your shoulder") is flagged unless the turn had a hazard or a wound.
- A failure ("your focus slips") is flagged unless a roll failed: a check, a training session's failure or partial outcome, or a hazard.
- "Nearly clips" and "never slips" stand. It goes through the usual retry and trim.

### 13. Adaptation hears every action

- **The Feint button** rolled its feint but dropped its pattern count. Fixed.
- **Passive actions now feed one use of their pattern each:** Next beat with or without an aim, To key moment, Resolve, a maneuver or taking position. A feint or taunt doesn't add a second use; its roll already fed it.

### 14. The first-use penalty fades within the fight

- **Cause:** use counts were only stored when a fight ended, so four chokes in one fight all rolled at -2.
- **Fix:** the penalty now reads the stored count plus the fight's own uses: -2, -1.6, -1.2, -0.8, gone by about the fifth.

### 15. Choke and dark deeds

- **Rule:** a fight's first dark-side use on a person (not a droid) records a dark deed. That covers a dark-on-person or dark application, or a dark technique such as Lightning. One deed a fight, counted on the ranks slice.
- **Standing:** a Jedi loses 10 Order standing (invented, as striking a partner for real). The dark side's own pressure still waits for alignment.
- **Resistance:** non-Force victims still get no resistance roll (the lore: Vader's officers).

### 16. Curriculum techniques on the card

Pull, Grip, Speed, Enhance Attribute, Control Pain, Precognition, Mind trick and Heal Self are Padawan-phase entries, and the scheduler already kept them out of the Initiate years. The card listed them on an Initiate's practice line anyway. It now lists them as "Taught from Padawan: …".

## Balance

Compared with the m9-force-defense3 sweep (its own duel rows), pooled and weighted by fights.

**The Padawan at 16 now fights with the master's help.** The sweep's test-start Padawan has Master Doran Kesh at the Temple with them, so item 4 gives every duel +2 on both rolls. Only that character moved in the balanced, aggressive and aimed patterns. All patterns:

| Gap | n | m9-force-defense3 | now |
|---|---|---|---|
| −10 | 60 | 65.0 | 78.3 (+13.3) |
| +10 | 180 | 28.9 | 55.0 (+26.1) |
| +20 | 120 | 13.3 | 26.7 (+13.4) |
| +40 | 60 | 3.3 | 6.7 |
| +50 | 120 | 5.0 | 5.0 |

**Everyone else** (Knight 30 and 50, Master 50), pooled:

| Gap | n (no HF) | Without heavyForce | All patterns |
|---|---|---|---|
| −60 | 48 | 100.0 → 100.0 | 100.0 → 100.0 |
| −50 | 96 | 97.9 → 97.9 | 94.2 → 94.2 |
| −40 | 48 | 93.8 → 95.8 (+2.0) | 86.7 → 88.3 |
| −30 | 284 | 83.8 → 83.3 | 81.7 → 81.4 |
| −20 | 195 | 77.4 → 77.2 | 73.4 → 73.3 |
| −10 | 49 | 49.0 → 49.0 | 46.0 → 46.0 |
| 0 | 239 | 43.1 → 43.1 | 44.0 → 44.0 |
| +10 | 238 | 21.8 → 23.4 (+1.6) | 24.2 → 25.5 |
| +20 | 50 | 8.0 → 4.0 (−4.0) | 12.3 → 9.2 |
| +30 | 49 | 14.3 → 14.6 | 14.1 → 14.3 |

- Outside the Padawan, only "mixed" rows changed, by 1 to 3 fights each, both ways. That pattern throws its saber and pushes, so it picks up the in-fight first-use fade, the adaptation fed by passive actions, and the place's throwables.
- Shield mattered in 24.3% of duels (23.5%) and 10.7% of squad fights (unchanged). D-268 withdrawal 20.6% (unchanged).
- Nothing tuned.

**For you:**
- Is +2 an ally (+4 at most) right in a duel? It lifts a Padawan with the master present by 13 to 26 points at gaps −10 to +20.
- Should the sweep's Padawan rows run with the master away, so they keep measuring a solo Padawan?

## For you

- Force Wave and the other area applications: a real area effect in duels (every engaged foe), or keep them as Push on the target.
- The master's help: its size in duels (Balance), and whether the sweep's Padawan should fight alone. It's a roll term, not an allied fighter.
- The training saber's base 20 and the dark deed's 10 standing are invented.
- Not published (pushed to rebuild).
