# m9-padawan-tune2: the lightsaber build, Temple field basics and Proud (Jared, 30 Nov 2026)

Decisions D-614 to D-617. Spec: docs-v2/spec/padawan-path.md (sections 1, 6 and 9 amended; section 10, Temple field basics, new). Tests: tests/m9/padawanTune2.test.ts (11).

## Needs your call

1. **How the pre-Ruusan attempt reaches 64%.** The first test has two checks at about 80% each at the minimums. Adding the build as a third 80% check would give 51%, not 64%. So I read it this way: before 1,000 BBY the first test drops its own Force Control check (it keeps Form I and the Forms II-VI competence), and the build is that Force Control check. A whole attempt is still Form I plus Force Control, both readiness-shaped, and it passes exactly as often as after the Reformation (table below). The alternative is to keep three checks and lower the needed roll to 4 or less, which would change the first test. Say if you want that instead.
2. **Melee now changes how a young Jedi fights unarmed.** The duel already uses Melee over Agility for unarmed fighting once Melee is higher. With the floor at 15-20, an Initiate or a Padawan whose Agility is below that now fights unarmed on Melee. I kept that, since it is the point of a usable floor. Melee *style learning* (styleGain) reads the trained level, so styles are learned as before.

## Item 1: the build rolls Force Control only

- In every era the build is the Initiate Trials' own Force Control check (`TRIALS.initiate.buildCheck`). It is readiness-shaped: DC 5 + 19 / 10, the readiness bonus up to the full 3-point gain at 25, and a natural 1 fails. That gives about 80% at Force Control 19 and 95% at 25. Repair is not in the roll in any era. A test checks that Repair 0 and Repair 60 give the same result on every seed, before and after Ruusan.
- From 1,000 BBY on, the Gathering's build uses this check. A failure keeps the crystal and rebuilds on the next free day.
- Before 1,000 BBY the first test is Form I plus the competence. The build is the second test, and a failed build is a failed attempt with the 123-day retake (the crystal is kept).

Whole-attempt pass rates (6,000 seeds; first test x build before Ruusan, the two checks after):

| Levels (Form I / Force Control) | Before 1,000 BBY | From 1,000 BBY |
| --- | --- | --- |
| The minimums (24 / 19) | 64.5% | 64.5% |
| The Average at 11 (25.4 / 19.2) | 64.5% | 64.5% |
| Jared's levels (34 / 22) | 81.3% | 81.3% |
| Well above (34 / 25) | 90.3% | 90.3% |

The pre-Ruusan Trials attempt used to pass 17% for the Average and 28% for Jared (m9-padawan-tune). It now matches the post-Ruusan figures.

## Item 2: Temple field basics

- **Floor:** Repair, Piloting, Medicine, Investigation, Tracking, Stealth and Melee. It is 0 at the start of training, 15 at training age 10 and 20 at 13, linear in between and flat after. A start at 10 or later rises straight to 20 by 13. A start at 13 or later has no Initiate years and gets no floor. It reads the training age, so a Hutt Initiate gets the floor for its stage (tested at 11.5 and 13).
- **Who:** the player on the Jedi path and generated Jedi NPCs. Canon sheets are untouched (tested with Satele Shan's sheet). Sith academy and military paths get none (backlog).
- **Not calibrated:** the trained level (`selectLevelExact`) is unchanged. It drives XP, rust, drill ratings and the training challenge (now `selectTrainedPerformance`), melee style learning, rank minimums, the pace and every lifetime and calibration measure. Checks, the duel and the world use the higher of the trained level and the floor:
  - `selectPerformance` for every skill check: repairs, piloting in ship battles and blockades, medicine, escapes, missions and so on
  - `selectUsableLevel` for ambush detection (Investigation), concealment (Stealth), the duel tier's Melee, the unarmed Melee-or-Agility choice, and Teras Kasi's anticipation
- **Tactics** keeps its own rule. Blaster, Gunnery and Profession get no floor.
- **Sheet:** a skill below the floor shows "· Temple basics: 18" on its row, and a skill with no training still gets a row. The narrator's skills line names the floored skills.
- **Off-hand:** the off-hand rule scales the fighter's level and has no Melee input of its own, so it changes only through the level itself.
- **Found on the way:** `tests/turn/battlePipeline` counted the 30-turn chapter summary as a narrator call. With Piloting at 20, the test's Jedi Knight now outlasts 30 turns. The test now counts narrator calls only (the pipeline's `callType: 'narrative'`). The game itself was not changed for this.

## Item 3: Proud on the Hot-headed track

- Proud is on the fire track with Hot-headed's branches. If talent backs it (0.85), there is no penalty, unconventional masters weigh it higher, and an early choice is possible at 0.97. Otherwise it is x0.85 at the first selection, then the penalty halves and the record moves the multiplier, never below 0.6.
- **Recovery reads humility** (`humilityRecord`):

  | Moment | Effect |
  | --- | --- |
  | Each bout lost gracefully (lost, not given up, in a round without a taunt) | +0.15, up to +0.3 |
  | Each humble moment logged (accepting correction, losing gracefully) | +0.3 |
  | Each gloat logged | -0.8 |
  | Each taunt in a tournament bout | -0.25 |

  Logged moments together stay within -1 to 0.6. A gloat or a taunt is a confirmed flaw, and the Corps encounter reads that too. Composure and restraint are not part of pride's record.
- **How the duel counts taunts:** `DuelState.tauntsA` counts the player's taunts, and `roundStats` reports taunts and graceful losses. Tested in a played tournament bout.
- **Narrator:** for a Proud Initiate it sends temperShown `humble` or `gloat` (its own PRIDE line). Others send `calm` or `outburst`. The wrong pair is refused. Growing past pride's cave obstacle logs a humble moment.
- **Rank card:** it says "pride": "your humility since last year was noticed", "the masters noted your taunts in the bouts", "the masters noted your pride: gloating is on record".
- Stubborn stays out.

## Item 4

Selection on the record alone keeps its own line, 0.21 + 0.40 x strength, aimed at 65% (D-617). No change.

## New invented numbers

| Number | Value | Where |
| --- | --- | --- |
| Temple basics | 0 at the start, 15 at 10, 20 at 13 | TEMPLE_BASICS |
| Humility | graceful loss +0.15 (up to 0.3); humble +0.3; gloat -0.8; taunt -0.25; moments within -1..0.6 | HUMILITY |

## Results

- npm test: 2,458 of 2,458 green (67 s).
- typecheck and lint: clean.
- test:all: 2,520 of 2,520 green (1,256 s). Every lifetime and calibration test holds: the pace tables, the duel tables, the Padawan curve, the selection calibration and the swordmaster and archetype lives. Nothing calibrated moved. The only test that changed was battlePipeline's request count (item 2).
