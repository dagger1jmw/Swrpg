# m9-fix-ships3: the Mark VI for the Galactic War carriers, and the Dreadnaught ruling

Jared, 30 Nov 2026. Decisions D-631 and D-632. Tests: tests/m9/fixShips3.test.ts (6 new).

## 1. The Mark VI Supremacy-class starfighter

The class was already in the data as `supremacy`, invented throughout. It now follows its page:

| | Before | Now |
|---|---|---|
| Lasers | 2 | 4 (2 wingtip, 2 chin) |
| Shields (SBD) | 25 | 15: the page says "minimal"; the number is invented |
| Missiles | none | none, as the page says |
| Engines | default speed | speed 8 for its powerful twin ion engines (invented) |
| Life support | none recorded | 36 hours (1.5 days) |
| Service | 3,681-3,600 BBY | 3,681-3,630 BBY, a reading: the page has no dates |

- **Length and hull** stay invented. The data has no length for it; it uses a comparable fighter's.
- **The Eternal Alliance** use is in the note and the lore row, marked as a reading. The game has no Eternal Alliance faction, so the class keeps its Sith Empire and Sith sides.
- **The lore file** has a new row in its starfighters table, with the page as the source.

## 2. The Sith carriers' bays

| Carrier | Sith fighter | Mark VI | Empty |
|---|---|---|---|
| Interdictor cruiser | 3,959-3,956 | 3,681-3,630 | 3,963-3,960; 3,955-3,682; 3,629-3,600 |
| Centurion | 3,959-3,956 | 3,681-3,630 | 3,960; 3,955-3,682; 3,629-3,600 |
| Harrower | — | 3,681-3,630, with Extinction bombers to 3,600 | its Mark VI slot 3,629-3,596; both slots 3,599-3,596 |
| Terminus | — | 3,653-3,630 | 3,629-3,600 |

- **The Sith fighter (Star Forge)** now ends at 3,956 BBY, when the Star Forge was destroyed. It was 3,950.
- **The Interdictor and Centurion** get the Mark VI as a stand-in slot. The gap from 3,955 to 3,682 stays empty, as you ruled.
- **The other Sith Empire carriers of 3,681-3,630** are the Harrower and the Terminus. They already flew Mark VIs.
- **A tested 3,661 BBY battle** against two Sith Interdictor cruisers puts Mark VIs in their wings.

**A side effect for you to check.** The Mark VI now ends at 3,630, so all four carriers have no Mark VIs from 3,629 to 3,600, the last years of their own service. No other fighter of the Empire is dated for those years in the data. Before this change the Mark VI ran to 3,600 and covered them. The choices are:
- move the span's end;
- add a later fighter from a source;
- leave the bays empty.

## 3. The Dreadnaught

The Z-95 stand-in stays, now marked as your ruling: a second-line cruiser with a second-line fighter. It flies Z-95s from 40 BBY until its Y-wings start in 18 BBY, and nothing before 40 BBY.

A hangar slot's stand-ins now record their basis (`why`). For the Dreadnaught that is this ruling; for the Venator, its pre-TCW complement ("V-wing or V-19 Torrent"). The lore file has the ruling as ruling 7, and the Galactic War carriers' bays as ruling 6.

## 4. Runs

- The holds.test.ts timeout raise stays.
- npm test: 218 files, 2,517 tests green (92 s). typecheck and lint: clean.
- The m8 dogfight and blockade tests still pass with the Mark VI's 4 lasers and lower shields.
- test:all: 236 files, 2,579 tests green (1,282 s, 21 min 24 s). The lifetime runs fight no battles, so no calibrated line moves.
