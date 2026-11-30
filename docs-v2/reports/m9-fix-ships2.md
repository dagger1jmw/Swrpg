# m9-fix-ships2: Republic fighters for 22-21 BBY, hangars by year, two Yularen rulings

Jared, 30 Nov 2026. Decisions D-629 and D-630. Tests: tests/m9/fixShips2.test.ts (7 new). tests/m9/fixYularen.test.ts was updated for the birthplace ruling. tests/m8/holds.test.ts got a timeout (section 5).

## 1. Fighters

I re-read each class's armament and length from the pre-TCW revisions given, through the Wookieepedia API in Chrome.

| Class | Dates | Sides | From the revision | Invented |
|---|---|---|---|---|
| V-19 Torrent | 22-19 BBY | Republic, Jedi Order | oldid 2089396: first use 22 BBY; 2 blaster cannons, 2 concussion missile launchers, 6 m, Class 1 | shields, hull, missile load; the end at 19 BBY (the V-wing takes over) |
| Delta-7 Aethersprite | from 22 BBY | Jedi Order | oldid 2099731: 2 twin laser cannons, 8 m, a booster ring | shields, hull |
| Z-95 Headhunter | from 40 BBY | Republic, underworld, independent, civilian | oldid 2080262: no first-use date, "designed years before the Invasion of Naboo"; 2 lasers and 2 concussion missile launchers (AF4 or Mark I); 11.8 m | the 40 BBY start, shields, hull, missile load |

The TCW "clone Z-95" is not used.

The narrator's plain words now read as:

| Words | Year | Class |
|---|---|---|
| a Republic "fighter" | 22-21 BBY | the V-19 |
| a Jedi's "fighter" | 22-21 BBY | the Delta-7 |
| "a Z-95 Headhunter" | the Clone Wars | the Z-95, for the Republic |

**A bug the tests found (root cause fixed).** The parser builds short names from the words of a class name, and it kept "fighter" from "Sith fighter (Star Forge)". So a narrator's plain "fighter" named that class in every era, and was refused outside 3959-3950 BBY as out of service. "Fighter" is now a generic word, like "starfighter" already was.

## 2. Hangars by year

**The rule.** A hangar slot is read against its fighter's dates, as ship classes are (`hangarAt` in engine/ships.ts; `wingsOf` takes the battle's year). For each slot:
1. It flies its class if that class is in service.
2. If not, it flies the first stand-in (`or`) that is in service.
3. If neither, it is empty.

**Venator.** The slot is "V-wing or V-19 Torrent", its pre-TCW complement:
- 20 BBY: 192 V-19s and 36 ARC-170s (tested in a battle).
- From 19 BBY: V-wings.

**Dreadnaught.** Before the Y-wing (18 BBY), the bay flies Z-95s, back to 40 BBY. This is invented: your ruling allows the Z-95 as the Republic's second-line fighter, and the Dreadnaught is a second-line ship. It needs your OK.

**Every hangar that had a fighter outside its dates:**

| Carrier | Fighter | Years outside its dates | Now |
|---|---|---|---|
| Venator | V-wing | 20 BBY | V-19 Torrents |
| Dreadnaught | Y-wing | 119-19 BBY | Z-95s from 40; empty 119-41 |
| Hammerhead | Aurek | 5000-4016 BBY | empty |
| Interdictor cruiser | Sith fighter | 3963-3960 and 3949-3600 BBY | empty |
| Centurion | Sith fighter | 3960 and 3949-3600 BBY | empty |
| Harrower | Supremacy, Extinction | 3599-3596 BBY | empty |
| Victory I | TIE/LN | 20 BBY | empty |
| Executor | TIE/IN (TIE/LN and TIE/sa still fly) | 3-2 BBY | empty slot |
| EF76 Nebulon-B | X-wing | 2 BBY | empty |
| Quasar Fire | X-wing | 10-2 BBY | empty |

**The one large change** is the Sith Interdictor cruisers and Centurions: they carry no fighters in the 3661 BBY era (3949-3600). The fighter in their data dates only to the Jedi Civil War. No test broke, but someone should look at it in play. It needs a sourced fighter for that era, or a ruling.

## 3. The two Yularen rulings

- **Sullust stays 20 BBY.** The conflict note on the Resolute's row is gone. The Resolute is a Venator in 20 BBY until Sullust, as built.
- **Coruscant and Anaxes.** Yularen was born on Coruscant, to a Coruscanti family; he was raised on Anaxes and retired there. Both are recorded:
  - roster facts: `homeworld` Coruscant, plus new `birthplace` and `raised` fields on the facts type;
  - the lore entry's Homeworld line.
  The conflict note is gone.

## 4. Lore

SW_Starships_Classes.md has:
- three new starfighter rows (Delta-7, V-19, Z-95), each citing its oldid;
- a new ruling 5, "Hangars by year", which names the Republic's fighters for 22-21 BBY.

## 5. Runs

- **The holds timeout.** tests/m8/holds.test.ts, "a corridor is bought more often than a hangar…", timed out at 5 s in every full `npm test` this session ("Test timed out in 5000ms"; about 5.4 s under a full parallel run). It passes alone. It is a duel measurement with nothing to do with ships. I gave it an explicit 30 s timeout and left its assertions as they were.
- **npm test:** 217 files, 2,512 tests. Everything was green except that timeout, before the timeout fix (98-100 s).
- **typecheck and lint:** clean.
- **test:all:** 235 files, 2,574 tests green (1,357 s, 22 min 39 s), with the timeout fix in. The lifetime runs fight no battles, so no calibrated line moves.

## 6. Backlog

- Sourced fighters, or a ruling, for the empty bays:
  - the Sith Interdictor cruiser and Centurion, 3949-3600 BBY;
  - the Hammerhead before 4015;
  - the Victory I in 20 BBY;
  - the Nebulon-B and Quasar Fire before the X-wing.
- A plain "interceptor" still names the TIE/IN, the same short-name pattern as "fighter". Left as is, because "TIE interceptor" depends on it.
