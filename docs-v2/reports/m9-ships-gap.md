# m9-ships-gap: ships in service from 1,000 to 60 BBY (Jared, 1 Dec 2026)

Follows docs-v2/reports/m9-playtest5c.md. Decision D-699.

## Results

- **typecheck and lint:** clean.
- **npm test:** 2,689 of 2,689 (120 s).
- **npm run test:all:** 2,751 of 2,751 (1,408 s), with the lifetime tests.
- **New tests:** tests/m9/shipsGap.test.ts, 10 tests.
- **Tests changed:** none. One stale comment in tests/m9/playtest5c.test.ts now points to the new tests.

## 1. The classes added

Source: Wookieepedia's Legends pages, read through the API in Chrome, current revisions. None of these is a Clone Wars subject, so the pre-August-2008 rule does not apply. The years are the first and last the page attests. Stats a page does not give are invented, and each class lists them in its `invented` field.

| Class | Faction (side) | Years | Revision | How dated |
| --- | --- | --- | --- | --- |
| Sith Destroyer | Brotherhood of Darkness (sith) | 1,002-1,000 BBY | 14991721 | The First Battle of Ruusan; the Nightfall |
| Dreadnaught cruiser | Brotherhood (sith) | 1,002-1,000 BBY | 15765336 | Its page dates the first battle 1,001. The battle's page (rev 15816039) dates it 1,002, so 1,002 is used |
| Corsair battleship | Brotherhood (sith) | 1,002-1,000 BBY | 15389920 | The Rage and the Fury at the first battle |
| Buzzard fighter | Brotherhood (sith) | 1,002-1,000 BBY | 14973096 | "The last stages of the New Sith Wars" |
| Invincible-class Dreadnaught Heavy Cruiser | Republic | 3,017 to c. 2 BBY | 15771649 | The Seventeenth Alsakan Conflict; "served for many centuries"; last seen as Corporate Sector pickets (Han Solo at Stars' End) |
| Consular-class light cruiser | Republic, Jedi, civilian | from 990 BBY | 15809649 | "In service by 990 BBY". **Unarmed** (no standard armament) |
| Jedi starfighter (700 BBY) | Jedi | 700 BBY only | 15539001 | Its one attestation |
| Jedi Justice Cruiser | Jedi | 48-44 BBY | 15001644 | Dated by first appearance (Star Wars (1998) 12); decommissioned after the Stark war |
| Republic light assault cruiser | Republic (Judicial Forces) | 44-33 BBY | 15662188 | "As early as 44 BBY"; against the Yinchorri in 33 |
| A-6 Interceptor | Republic, Jedi | 44 BBY | 15792972 | Dated by first appearance (Star Wars (1998) 36) |
| Tikiar | Republic (Judicial Forces) | 33-32 BBY | 15773622 | "At the time of the Battle of Naboo" |
| Vainglorious-class cruiser | Stark Combine (underworld) | 44 BBY | 15008862 | The Stark Hyperspace War |
| Kaloth-style battlecruiser | Stark Combine, pirates (underworld) | 44 BBY to 19 ABY | 15003084 | By 44 BBY; by the Caamas crisis only a few were left, all with pirates |
| Captor-class heavy munitions cruiser | Trade Federation (independent) | 214-29 BBY | 15760146 | "By 214 BBY"; the Admiral Korvin, 29 BBY. Its hangar carries A-6s, or Vultures once the A-6 is out of service |
| YT-1300 light freighter | underworld, civilian, Republic, independent | from 72 BBY | 15793260 | First use 72 BBY |

The new classes come last in their lists. Where an existing class was already in service, a year's pick is unchanged.

**Not added:**
- the Infiltrator-series fighter: Darth Bane's own ship, not a fleet's;
- the Theta-class (980 BBY): a shuttle;
- the Procurator-class (c. 219 BBY): Kuat's sector force, with no armament and no end date on its page;
- the Lucrehulk LH-3210 freighter: its page gives no date;
- the Trade Federation freighters: 32 BBY, outside the span.

**A name guard.** The battle parser reads any word of five letters or more in a class's name as that class. Without a fix:
- "Republic" from the assault cruiser would make every "Republic cruiser" that class, and it would be refused outside 44-33 BBY;
- "corsair" would make every pirate corsair the Brotherhood's ship.

The words republic, judicial, assault, corsair and justice now never name a class on their own (`NOT_A_CLASS_NAME`). The full names still match.

## 2. The gaps left open

| Faction | No attested class | What the fleet action uses instead |
| --- | --- | --- |
| Pirates and mercenaries | 999-45 BBY (all kinds); fighters to 41 BBY (the Z-95 from 40) | The year's class of that kind from any side |
| Trade Federation | 999-215 BBY | The same |
| Freighters (every side) | 3,599-73 BBY (the YT-1300 from 72) | The same; with no freighter in service, a freighter fight uses the side's fighter, if there is one |
| Republic fighters | 999-45 BBY, except the Jedi fighter in 700 | The same |
| Republic corvettes | 999-991 BBY (the Consular from 990) | The Invincible answers "heavy cruiser" through the whole span |
| Sith | after 1,000 BBY | None needed: the Rule of Two keeps no fleet |

That fallback is classesFor's existing rule, unchanged.

**For a ruling: 500 BBY.** The only classes in service are the Invincible and the Consular. So:
- a pirate fleet battle in 500 BBY opens, but "corvettes" read as Consulars on both sides, and a Consular has no guns;
- a dogfight is refused ("no fighter class is on record"), because no side has a fighter that year.

I left both as they are rather than invent a ship. The options:
- a ruling to give the Consular a refit's guns;
- a fallback that skips unarmed classes (in 500 BBY, the pirates would then take the Invincible only if the words asked for a heavy cruiser);
- an invented stand-in class for the empty centuries.

## 3. Tests (tests/m9/shipsGap.test.ts)

- **44 BBY:** a pirate fleet fights in Vainglorious cruisers against a Republic light assault cruiser; a named Kaloth battlecruiser is read as one; a pirate dogfight opens.
- **500 BBY:** no pirate class is in service. A pirate fleet battle opens on the fallback (Consulars), and a dogfight is refused with its reason.
- **Ruusan, 1,002, 1,001 and 1,000 BBY:** the ship pick only, since no world event puts a battle there yet.
  - The Republic's frigate is the Hammerhead and its fighter the Aurek.
  - The Brotherhood's heavy cruisers are the Dreadnaught cruiser and the Sith Destroyer, its corvette the corsair and its fighter the Buzzard.
  - The narrator's words for both fleets parse with no errors.
  - In 999 BBY the Brotherhood's ships are gone.
- **Attested years only:** every added class is in service from its first attested year to its last, and not a year either side. The two classes dated by appearance say so.
- **Coverage:** some class is in service in every year from 1,000 to 60 BBY.
- **Names:** "two Republic cruisers" in 3,661 BBY is not the assault cruiser, and "a pirate corsair frigate" in 44 BBY is a Vainglorious.

## 4. Backlog

Added to docs-v2/progress.md as an open item: world events for the eras before 3,661 BBY (Ruusan, the New Sith Wars, the Stark Hyperspace War, Yinchorri). These would make their places count as fronts in their years. Until then, a Republic fleet action at Ruusan is refused as off the fronts, but its ships are ready.
