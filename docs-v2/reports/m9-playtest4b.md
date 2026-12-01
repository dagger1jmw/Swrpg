# m9-playtest4b: canon sex rulings, trouble hits, command by faction culture (Jared, 1 Dec 2026)

Follows docs-v2/reports/m9-playtest4.md. Decisions D-665 to D-667 (decisions.md, 2026-12-01). Specs amended: npc-generation.md (sections 8 and 9), duty.md. Tests: tests/m9/playtest4b.test.ts (9 new).

## Results

- npm test: 2,596 of 2,596 green (118 s).
- typecheck and lint: clean.
- test:lifetime: 62 of 62 green on the final code (1,280 s). An earlier run on an intermediate version, with hits about 3.75% and no faction rule, was also 62 of 62 (1,417 s).

## 1. Canon sex (D-665)

These come from Wookieepedia's Legends infoboxes, checked in the design chat. Each roster entry in data/npcSex.ts cites its page:

| Figure | Sex | Source |
| --- | --- | --- |
| Darth Rictus | male | gender field (The Old Republic: Annihilation) |
| Darth Vich | male | pronouns field (he/him) |
| Raptus, Tyrans, Styrak, Calphayus | male | gender field |
| Holiday | female | "Female personality" |

Two are your rulings, marked "ruling, not lore":
- Moff Tarrick: male, as a Sith Empire Moff.
- Darth Azamin: male, by a coin flip, since nothing in the lore settles it.

These stay seeded from their id, as before: the eight class heroes, Fixer Seven and Jebevel Madon.

## 2. Trouble hits (D-666)

**The rule.**
- The share is 5% (invented, to tune).
- It doubles in a war zone: on a mission, posted to a front (not on leave), or on a world whose control is contested now.
- The code's wound is minor only. The hazard is capped at the top of the minor band (W 9).
- The stop line says "You're caught in ..." before the hazard resolves, as built.

**One change to how the draw works.** In m9-playtest4 the code first drew the kind of trouble, and only kinds that can hurt could hit. Under that rule a quarrel or a thief diluted the share: at 5%, about 3.75% of all trouble would have hit. Now the hit is drawn first, then a kind that can hurt, so 5% is of all trouble.

**Measured over 4,000 days:** about 5% at home in peace and about 10% on a mission, every hit minor.

**Lifetime.** test:lifetime passed 62 of 62 at 5% (1,280 s), Luke's body test included, so recovery didn't need a fix. For comparison, the invented 25% in m9-playtest4 failed Luke's body test.

## 3. Command by faction culture (D-667)

**What existed.** Nothing weighted species by faction. A narrator-introduced NPC with no species word was "unknown", and sex was 50/50. The code doesn't generate officers itself: the narrator introduces them, and the code fills in what the narrator leaves open. So the rule applies at introduction.

**The data** (data/factionCulture.ts, dated; shares invented) applies to officers, officials and politicians, and to Sith Lords in the Sith empires:

| Culture | Years | Women | Core species | Aliens |
| --- | --- | --- | --- | --- |
| Galactic Empire and Imperial Remnant | 19 BBY to 130 ABY | 10%, rare | Human | 3%, rare |
| Sith Empire (Old Republic era) | 5000 to 20 BBY | 50% | Human 60%, pureblood 40% | 4%, rare |
| Ancient Sith Empire | before 5000 BBY | 50% | pureblood 80%, Human 20% (a reading) | 4%, rare |

- **Other Sith-aligned factions.** No lore of their own is recorded in the data, so the Sith Order after 19 BBY uses the Sith Empire row. The Republic, the Jedi and everyone else keep the plain rule.
- **The narrator's words win.** The culture fills only what the narrator left open: the species when no species word was given, and the sex after the name's pool, the narrator's word and the description.
- **The top of the field.** A rare commander is flagged `standout` and generated with every talent one step higher, whatever made them rare (the code's draw or the narrator's words). Rare means a woman in Imperial command, or an alien in any of the three cultures.
- **Canon.** A canon Imperial officer whose sex the lore doesn't state defaults to male. This is checked by rank: Wullf Yularen's Imperial ranks read him as male even without his table entry.
- **The end date is a reading.** 130 ABY, the Fel Empire's founding, is my reading of where the Remnant ends. Say if the Fel Empire should follow the same rule.

**Measured shares** (20,000 seeds per culture; then 2,000 narrator introductions with no species or sex given):

| Faction | Women | Species |
| --- | --- | --- |
| Galactic Empire (draw) | 10.1% | Human 97.0%; Duros 0.6, Zabrak 0.5, Twi'lek 0.5, Chiss 0.5, Rattataki 0.5, Arkanian 0.4 |
| Sith Empire, Old Republic era (draw) | 50.4% | Human 57.5%, pureblood 38.5%; aliens 4.0% (about 0.7% each) |
| Ancient Sith Empire (draw) | 50.4% | pureblood 76.8%, Human 19.2%; aliens 4.0% |
| Imperial officers introduced, 0 BBY | 8.6% | Human 97.0%; flagged top of the field 11.3% |
| Sith Empire officers introduced, 3658 BBY | 49.0% | Human 59.5%; flagged 4.4% |
| Republic officers introduced, 3658 BBY | 49.6% | as given by the narrator ("unknown" when none); none flagged |
