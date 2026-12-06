# m9-lifespans2: follow-ups to m9-lifespans (Jared, 6 Dec 2026)

Follows docs-v2/reports/m9-lifespans.md (D-728). Decision D-729. Spec: species.md §1.

## Results

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 3,075 green (148 s) |
| npm run test:all | 3,137 green (1,487 s, run alone) |
| Sweep | not run (no fight or dice code changed) |
| Published | yes (git push origin rebuild:main; Pages deploy confirmed) |

- **New tests:** tests/m9/lifespans2.test.ts (3).
- **Changed:** tests/m9/lifespans.test.ts (a generated Lord's class now needs its faction) and tests/measure/lifespans.measure.ts (passes the faction).
- All vitest runs were from PowerShell.

## 1. Sith class

**The rule:** a Sith Lord is elite (+10, the medical tail open) only when serving an empire that gives its Lords wealth, estates and court medicine.
- In the game that is the `sithEmpire` faction. It covers both the Old Republic era's Sith Empire and the Galactic Empire under its Emperor; the game uses one faction for both, as Yularen's Imperial ranks show.
- The list is `SITH_ELITE_FACTIONS` in data/lifespan.config.ts.
- A Sith Lord outside such an empire takes the class of their own background, like anyone else. That covers the Rule of Two, the Brotherhood of Darkness, a lone Dark Jedi or a cult (faction `sith`).
  - Bane's archetype would give him a labourer's class (ordinary).
  - A crime lord's archetype stays elite.
  - A smuggler's stays frontier.
- A Jedi rank at any time still comes first, so a fallen Jedi such as Sajar lives the Jedi life.

**How it is built:**
- **Canon:** canonLifestyle reads the faction on each Sith Lord span (the span's own, else the figure's). `sithLord` is no longer in ROLE_CLASS.
- **Generated NPCs:**
  - The generator now stores the faction with its inputs (an optional `faction` on NpcGen).
  - lifestyleOf takes it as a fourth argument.
  - Inputs saved before this change have no faction. They read the NPC's own faction (selectNpcGen), so old saves need no migration and get the same answer as new ones.
- **The player:** unchanged. The class comes from the start option (Kaas City's Imperial-born are elite; Korriban's slaves are slum), else from path and archetype.

**Canon figures that change class: 1 of 186.**

| Figure | was | now | lifespan was → now | effect |
|---|---|---|---|---|
| Exal Kressh | elite | ordinary | 133.1 → 123.1 | none in play: she dies in 3,678 BBY at about 32, so her departure and body are unchanged |

- Every other canon Sith Lord serves the Sith Empire and stays elite, 48 in all. The other 15 elites are senators, chancellors, officers, officials and crime lords.
- The canon split is now 43 Jedi, 63 elite, 49 ordinary and 31 frontier (was 64 elite, 48 ordinary).
- **Departures by era start:** the table in m9-lifespans §8 is unchanged. The only figure that moved has a recorded death.

**Generated Human Sith Lords at 70** (2,000 each):

| Faction | average | median | range | past 130 | past 160 | past 180 | past 200 |
|---|---|---|---|---|---|---|---|
| Sith Empire (elite; unchanged) | 133.0 | 130.8 | 103-208 | 52.2% | 4.0% | 0.65% | 0.25% (medical) |
| outside it (`sith`; their background's class) | 120.8 | 119.7 | 93-154 | 22.6% | 0 | 0 | 0 |

## 2. Confirmed as built

- **Invented Force scores:** the 60 canon Force users with no Force Control on any sheet keep a score invented by rank (initiate 10 up to Master 55).
  - Filling in those sheets properly is on the backlog (architecture.md §15).
- **Luke takes the Jedi term:**
  - Anyone who becomes a Jedi, even as an adult, lives the Jedi life from then on.
  - The class term applies only to those who never held a Jedi rank.
  - The spec now says so.
- **The Jedi Masters' long tail** being mostly closed at their Force scores is fine: the targets were maxima.
- **Pellaeon** not being in the roster is fine.

## 3. Luke's Force-spirit date

- **The lore file:** SW_Characters_18_LegacyEra (the Luke Skywalker (Force ghost) pointer entry) now has a dated line:
  - "First seen as a Force spirit: 137 ABY, guiding Cade. Note: 137 ABY is the commonly cited date; the Legacy sources give no date of their own for his first appearance as a spirit."
- **The canon record:** lukeSkywalker.ts's `forceSpirit` now cites that line.
- **Code still holds the number:** canon sheets are TypeScript that cite the lore files; nothing parses canon dates out of the markdown.
  - Instead, tests/m9/lifespans2.test.ts reads the lore file and fails if the record's date ever differs from it, so the file is the authority.
  - His window (alive at Crucible about 45 ABY, a Force spirit from 137 ABY) and his drawn departure (132 ABY, aged 151) are unchanged.

## For Jared

- **Exal Kressh's class.** Her Sith Lord span serves `sith` on the record (she betrayed Vitiate), so she now takes her background's class (ordinary).
  - The lore makes her the Emperor's own apprentice inside the Empire until 3,678 BBY, the year she died. Under the spirit of the rule she arguably lived as an Imperial Lord.
  - It changes nothing in play (she died at about 32).
  - Say if her Lord span should serve `sithEmpire` until her betrayal. That is a record change and would also affect her allegiance.
