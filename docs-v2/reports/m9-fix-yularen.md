# m9-fix-yularen: Republic ship dates from pre-2008 sources, and Yularen from his Wookieepedia page

Jared, 30 Nov 2026. Decisions D-627 and D-628. Tests: tests/m9/fixYularen.test.ts (11 new). Two older tests changed (section 4).

**How the pages were read.** Claude Code has no cloud browser. I read Wookieepedia's API through Claude in Chrome instead, from a starwars.fandom.com tab. For each page that is:
- the last revision before 1 Aug 2008 (`rvstart=2008-08-01`, `rvdir=older`), then its wikitext by oldid;
- the current page, for the post-2008 subjects (Yularen, his ships, the battle dates).

## A. Republic-era class dates (pre-TCW revisions)

Each class's last revision before 1 Aug 2008. Cite as `https://starwars.fandom.com/wiki/PAGE?oldid=REVID`.

| Class | Pre-2008 first use | Revision | Game before | Game now |
|---|---|---|---|---|
| Venator | 20 BBY | Venator-class_Star_Destroyer/Legends, 2100423 (30 Jul 2008) | 22 BBY (TCW) | **20 BBY** |
| Acclamator | ~22 BBY (seen as early as 32 BBY) | Acclamator-class_transgalactic_military_assault_ship/Legends, 2098662 (28 Jul 2008) | 22 | 22 |
| Acclamator II | ~19 BBY | 2058940 (28 Jun 2008) | not a game class | — |
| Victory I | 20 BBY | 2102388 (31 Jul 2008) | 20 | 20 |
| Victory II | 19 BBY | 2039759 (21 Jun 2008) | 19 | 19 |
| Imperial I | ~19 BBY | 2100226 (30 Jul 2008) | 20 | **19** |
| ARC-170 | 20 BBY | Aggressive_ReConnaissance-170_starfighter/Legends, 2088077 (19 Jul 2008) | 22 (TCW) | **20** |
| V-wing | 19 BBY | 2089639 (21 Jul 2008) | 19 | 19 |
| BTL Y-wing | came too late for the war; in service by 18 BBY (*Starships of the Galaxy*, 2007) | 2101914 (31 Jul 2008) | 22 | **18** |
| CR90 | before 22 BBY | 2101898 (31 Jul 2008) | 60 (invented) | 60 |
| Dreadnaught | no first-use field | 2100087 (30 Jul 2008) | 119 (EGW) | 119 |
| EF76 Nebulon-B | 19 BBY | 2101906 (31 Jul 2008) | 2 BBY | 2 BBY (backlog) |
| Delta-7, LAAT/i, Mandator | 22, 22, before 22 | 2099731, 2098638, 2000237 | not game classes | — |

**Moved earlier by TCW:**
- **The Venator.** TCW puts it at 22 BBY; the pre-2008 date is 20.
- **The ARC-170.** TCW shows it from 22 BBY; the pre-2008 date is 20.
- **The Y-wing.** Its revision credits the Clone Wars combat to the TCW series only. Its pre-2008 source says the BTL-S3 came too late for the war.

**The Republic's line before the Venator.** The Acclamator now comes before the Dreadnaught in the class list. In 22-21 BBY it is the Republic's ship for:
- a blockade's line;
- a plain "star destroyer".

The plain-word reader now picks the kind that was asked for first. Before this, list order meant a Republic "star destroyer" in 20 BBY came out as a Dreadnaught, not a Venator.

**A3, TCW ships before 20 BBY.** A Venator the narrator names before 20 BBY is fitted to an Acclamator; it is no longer refused. The ship keeps its name, and `parseShips` records the fit as "class fitted to pre-2008 dates; TCW shows a Venator" (`CLASS_FITTED`). Before 22 BBY there is no Acclamator to fit to, so the Venator is refused as out of service.

## B. Yularen and his ships

**Ranks** (wullfYularen.ts and the lore entry):

| Years (BBY) | Service | Dated? |
|---|---|---|
| 42-39 | Planetary Security Forces | estimate |
| 38-34 | Captain, Kwymar Sector Forces | estimate; the end is unknown |
| 34 | military observer at the Malastare Narrows, effectively commanding against the Sikurdian privateers (recorded as a post) | dated |
| 33-25 | special agent, Senate Bureau of Intelligence | estimate |
| 24-23 | special agent, the Chancellor's anti-corruption unit (Separatist Crisis) | estimate |
| 23 | retired on Anaxes | estimate |
| 22-19 | Admiral, Republic Navy | the year is a reading; the page doesn't state it |
| 18 | Admiral, Listehol Campaign, for the Empire | dated |
| 17-0 | Colonel, Imperial Security Bureau | the start is unknown |
| 0 | killed at Yavin | dated |

"Captain 34-23 BBY" as a navy rank is gone.

**Homeworld and birth.** His homeworld is Anaxes. The page's infobox says Coruscant, while its text says he was born to a Coruscanti family and raised on Anaxes. I logged that as a conflict and followed your ruling (Anaxes). His birth year stays 66 BBY, marked as an estimate.

**Ships.** Each ship is a row in the Named ships list and in `CLONE_WARS_FLAGSHIPS`. There is now one row per ship, Jedi and class span:

| Ship | Jedi on the row | Years (BBY) | Class |
|---|---|---|---|
| Spirit of the Republic | Obi-Wan Kenobi (Teth) | 22 | Acclamator (fitted) |
| Resolute | Anakin Skywalker | 22-21 | Acclamator (fitted) |
| Resolute | Anakin Skywalker | 20 | Venator; destroyed at Sullust (`lostBby: 20`), Yularen escaped |
| Indomitable | Mace Windu (he and Yularen directed Lanteeb from it) | 21 | Acclamator (fitted; its page names only "a cruiser") |

No Resolute row runs past 20 BBY. A 19 BBY battle with Anakin has no Resolute (tested).

**Sources.** The source note now cites the Wookieepedia page, checked 30 Nov 2026.

**Behaviour change:** Obi-Wan in 22 BBY and Windu in 21 BBY now bring Yularen's ship and Yularen into a Clone Wars fleet battle, as Anakin already did.

## Things to check

1. **The Sullust date.** The battle's own Legends page says 20 BBY; the Resolute's page says "c. 21 BBY". I followed the battle's page and logged the conflict in the lore. If you follow the Resolute's page instead, the Resolute is never a Venator.
2. **A pre-film revision of Yularen's page exists** (oldid 2102197, 31 Jul 2008). It draws only on the film's promotion: it calls the Spirit of the Republic a Venator and puts the Resolute at Christophsis in 22 BBY. As you instructed, I used the current page as the source.
3. **Listehol.** The page has him commanding for the Empire in 18 BBY, so that rank span is on the Empire's side.

## 4. Tests and runs

- New tests:
  - no Venator before 20 BBY (in generated fleets, the narrator's words, a battle, and canon fleets);
  - Acclamators fill the Republic line before 20 BBY;
  - each re-dated class;
  - Yularen's ranks by date: not a captain or admiral in 30 BBY, Admiral in 18 BBY;
  - his flagship and its class by date, and no Resolute after Sullust;
  - the lore entries.
- Changed tests:
  - jediCommand2's ARC-170 pilot now flies in 20 BBY.
  - jediCommand3's NPC Jedi weak-chain case now runs in 20 BBY. Two Acclamators lose to three Munificents in the first round, so the battle ended before the hand-over.
  - jediCommand3's Resolute and rank assertions now read the new records.
- The lore test "no research wording to the narrator" caught research wording in the narrator text; it is moved into note tags.
- tests/m8/holds.test.ts ("a corridor is bought more often…", about 5.5 s) failed in one full run under load and passes on its own. It has nothing to do with ships.
- npm test: 216 files, 2,505 tests green (97 s). typecheck and lint: clean.
- test:all: 234 files, 2,567 tests green (1,316 s, 21 min 58 s). The lifetime runs fight no battles, so no calibrated line moves.

## 5. Backlog

- **No Republic starfighter class in 22-21 BBY now**, since the ARC-170 enters in 20 and the Y-wing in 18. Candidates with pre-2008 dates: the Delta-7 (22 BBY), the V-19 Torrent and the clone Z-95 (need checking).
- **The Venator's hangar.** It lists V-wings (19 BBY) and isn't dated, so a 20 BBY Venator carries them. Hangars should be read by year.
- **The Nebulon-B** to 19 BBY. It needs a hangar for the era (no X-wings).
- **"heavy cruiser"** is the Dreadnaught's own short name in the parser, so the narrator's plain "heavy cruiser" always names the Dreadnaught.
