# m9-ships-gap2: generic ships for the empty centuries (Jared, 1 Dec 2026)

Follows docs-v2/reports/m9-ships-gap.md. Decision D-700.

## Results

- **typecheck and lint:** clean.
- **npm test:** 2,700 of 2,700 (112 s).
- **npm run test:all:** 2,762 of 2,762 (1,435 s), with the lifetime tests.
- **New tests:** tests/m9/shipsGap2.test.ts, 11 tests.
- **Test changed:** the 500 BBY test in tests/m9/shipsGap.test.ts now expects generic gunships, not Consulars (the intended change).

## 1. No unarmed class fights

The Consular stays unarmed, as you ruled: its armed refit, the Charger c70, is a Clone Wars ship. A class with no guns never enters a battle:
- **A plain word's pick** skips it. This covers the narrator's words, the allies, and the blockade's pickets.
- **A named one** is refused: "Consular-class light cruiser carries no guns: an unarmed ship does not fight".
- **An unarmed ship the player owns** stays out of the battle. The player rides with the allies' ships.

## 2. Generic ships

Where a side has no armed class of the asked kind in its year, it gets a generic, unnamed ship of that kind:

| Asked for | Generic ship | Weapons (invented) |
| --- | --- | --- |
| a fighter | light fighter | 2 lasers |
| a bomber | light bomber | 2 lasers, proton torpedoes |
| a freighter | armed freighter | a twin laser turret |
| a corvette | gunship | turbolasers, lasers |
| a frigate or a cruiser | patrol cruiser | turbolasers forward, point defence |
| a heavy cruiser or a star destroyer | heavy warship | turbolaser batteries, point defence |

- **Stats:** plain for the kind, all invented. The generic ships have no dates, no side and no class name.
- **Separate from the catalog:** they live in their own list (`GENERIC_SHIP_SPECS`), not in `SHIP_CLASSES`. So no purchase, issue, plain-word reading or class-name match ever finds one; only a battle's fallback builds one.
- **The narrator** sees a STATE line: "Generic ships: light fighter. No class is on record for them in this year: describe each plainly as what it is (a pirate gunship, an armed freighter, a light fighter), never with a class or make name."
- **The panel** shows "a light fighter, no class on record".
- **An attested class of the side always comes first.** In 500 BBY the Republic gets the Invincible. In 44 BBY pirates get the Vainglorious, or the Kaloth when it is named.

## 3. What changed in the attested eras (please check)

The old fallback had a last step: any side's class of the kind in service. Your rule says the generic ship comes in where no class is attested for that faction, so I removed that step. A side never borrows another side's class now.

That changes some picks outside the empty centuries. I measured them at eleven sample years:

| Year | Side | Was | Now |
| --- | --- | --- | --- |
| 3,956 BBY | Republic, Jedi: heavy cruiser | the Sith Interdictor | heavy warship |
| 3,661 and 3,653 BBY | Republic, Jedi: bomber | the Empire's Extinction | light bomber |
| 3,661 BBY | pirates, Mandalorians, independents, civilians | the Republic's Aurek, Thranta, Hammerhead and Valor; the Empire's Extinction | generic of each kind |
| 3,661 BBY | the Sith, the Empire, Mandalorians: freighter | the Dynamic | armed freighter |
| 1,001 BBY | Republic, Jedi: corvette | the Brotherhood's corsair | gunship |
| 100 BBY | Republic, Jedi: frigate | the Trade Federation's Captor | patrol cruiser |
| 44 to 20 BBY | the Empire (not yet founded), independents: corvette | the CR90 | gunship |

Most of these were wrong before: pirates in Republic Thrantas, the Republic in a Sith Interdictor.

**A fix the measurement found.** The Jedi player's own side reads as `jediOrder`, and many Republic classes list only `republic`. Without a fix, a Jedi's "allies: a corvette" in 32 BBY would have turned generic instead of a CR90. So the Jedi Order now flies the Republic's classes too (`fliesFor`, a reading). The Dynamic also gains the Republic and the Jedi, from its page's affiliation. After the fix, the Republic and the Jedi change only in the rows above where they used to fly an enemy's ship.

If you'd rather keep the old borrowing in the attested eras and use generic ships only where nothing at all is in service, it is a one-line change. Say so.

## 4. Tests (tests/m9/shipsGap2.test.ts)

- **500 BBY:**
  - a pirate fleet battle opens with generic gunships and patrol cruisers on both sides, every ship armed;
  - a dogfight opens with generic light fighters, the player's included;
  - the narrator's line and the panel name no class.
- **No unarmed class:**
  - for every year from 990 BBY to 40 ABY, every side and every kind word, the pick is armed;
  - a named Consular is refused and the battle does not open;
  - every generic ship is armed, has no dates and is outside the catalog.
- **Attested wins:**
  - the Invincible for the Republic in 500 BBY;
  - the Vainglorious and a named Kaloth for pirates in 44 BBY;
  - the Jedi side flies the Invincible, the CR90 and the Dynamic;
  - pirates in 3,661 BBY get a generic corvette, not a Thranta;
  - the Republic and the Empire of 3,661 and 20 BBY keep their own classes (Supremacy, Venator).
