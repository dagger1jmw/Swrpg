# m9-mandalorian-kit: Mandalorian doctrine and kit against Jedi, and cover against Push (Jared, 7 Dec 2026)

Decision D-738. Commit on rebuild: "m9-mandalorian-kit". Two item 9 rows miss their ranges (the Knight against two regulars and against two elites; section 9); Jared accepted them as built and the build is published (see the end).

## Gates

| Gate | Result |
|---|---|
| npm test | 3,180 green (147 s) |
| typecheck, lint | clean |
| npm run test:all (alone) | 3,242 green (1,626 s) |
| npm run sweep (alone) | 123 green (3,319 s) |
| Jedi duel rows | 45.0% pooled over 2,700 duels; every row identical (padawan16 15.9, knight30 45.4, knight50 73.5, master50 59.1, padawan16+master 31.1). 12 shards, 39 s wall |
| D-268 withdrawal share | 93 of 312 won (29.8%), identical |
| Item 9 Knight rows | regular 90 and elite 71 in range; **two regulars 49 (65-70) and two elites 13 (35-45) miss** |
| Item 1 soldier rows | every row within about 3 points |

Every measure in this report used 100 fights per Knight or Sith cell (N=50 soldiers or pairs, 2 fights each). Item 1 used 40 foes a row (each matched cell is 240 fights). Runtimes, run in parallel: mundane3 41-62 s per place and player; mundane2 62 s at 40 a row; duel rows and withdrawal 39 s (24 shards).

## First, a measure fix that moves the baseline

**The soldiers in mundane3 were never matched to the player's level.** The measure called `devNpcLevelsSet`, which scales an NPC by its best lightsaber form. Soldiers have no form, so the event was refused ("has no lightsaber form to scale"). They fought at their generated levels (for example blaster 56.7 and melee 17.6 against the Knight's 58.0), and about 15% carried a slugthrower as their main weapon (D-200's roll).

Now the measure sets each soldier's fighting level to the player's (the elite's above it by ELITE.step).

With the new kit switched off, matching alone moves the Knight rows (100 fights a cell; one regular / two / one elite / two):
- generated levels: 99 / 70 / 85 / 45;
- matched levels: 99 / 55 / 90 / 33.

So the pair rows that landed in 3b landed partly because the soldiers were weaker than the player. Against truly matched soldiers, a pair of regulars beats a Knight 45% of the time before any of this brief's kit.

## 1. Cover against Push (kept for good)

**Built:** the D-737 trial version, with cover weighted by the size of what is in the way.

**Weight by size** (TerrainTag `coverWeight`):
- **Light:** `crates`, and a new `lightCover` tag (barrels, small crates).
- **Heavy:** `cover` (barricades, trenches), and a new `heavyCover` tag (large crates, stacked cargo, consoles).
- **Rooted:** a new `rootedCover` tag (shipping containers, pillars, walls, vehicles, bolted machinery).
- The narrator's words map to the new tags ("shipping containers" → rooted, "stacked cargo" → heavy, "barrels" → light). Walls and pillars moved from `cover` to `rootedCover`.

**The rule** (engine/combatForce.ts, engine/mandoKit.ts; COVER_PUSH, the D-737 values):
- A Push on someone behind cover meets the cover first. Its power is the Push level × effort (standard 1, heavy 2, all-out 3.5).
- **Light cover** under power 60 is shoved aside: the cover is gone and the person behind it is untouched. From 60 it is driven into the person: one band less than a direct Push, no knock-down, an impact one severity less.
- **Heavy cover** stops a Push under 100. **Rooted cover** stops one under 250. A Push that can move it drives it, as light cover is driven.
- Cover that stops a Push stands. Cover shoved aside or driven is gone.
- Both directions. New outcomes: coverHeld, coverShoved, immovable. NPCs count them as blocked (their "blocked twice" rule).

**Doctrine:** a Mandalorian takes the heaviest cover the place has out of blade reach at the fight's start (the player's at hand).

**How often** (100 fights a cell):
- The Knight's Pushes are held by heavy cover only 1-10 times per cell. As D-737 found, the Knight wins at the blade and rarely Pushes a Mandalorian in cover.
- The Sith Lord's Pushes are held 32-52 times per cell in heavy cover.
- In crates, the Knight drove the light cover in 1-6 times and shoved it aside 3 times.
- Item 1 in heavy cover: the player soldier's cover held 2,809 Sith Pushes and was driven in 294 times. The rows stay near target (section 9), unlike the D-737 trial.

## 2. Keeping distance (doctrine)

**As built:**
- **Holding range:** Mandalorians use the holding-range roll at short and medium against a Force user's closing moves. Regulars use it too: the Tactics 50 threshold does not apply to them. The doctrine bonus is +3 (DOCTRINE.rangeBonus, the brief's value).
- **Backing off:** when a Force user closes into blade reach, a Mandalorian backs off. On a lit jetpack this is the existing boost (AIRBORNE: skilled flyers always, others half the time). On foot it is a fall-back to the next cover on the doctrine roll (Tactics + 3 against the Force user's fighting level).
- Both directions. The doctrine is Mandalorian only.

**Tried and dropped:**

| try | Knight rows (one regular / two / one elite / two) | why not |
|---|---|---|
| hold from close as well, every exchange | 25 / 5 / 0 / 0 (20 fights a cell) | about 1,060 closing moves held in 20 fights; item 1 regular 35.8 |
| back off every exchange while engaged | 55 / 15 / 5 / 0 (20 a cell) | a free escape each exchange |
| the same, with a failed back-off giving the Force user an opening (+2, +4) | elite alone 39 (100 a cell) | still decisive |
| the doctrine always trying the jetpack boost | item 1 regular 14.6 / 22.9 | a regular soldier holds off Sith too well |

**How often** (Knight, open ground, per 100 fights):
- Range held 64 times against one regular (37 lost), 75 times against one elite (34 lost).
- Jetpack boosts: 79 against one regular, 398 against one elite.
- No fall-backs on foot: every measured Mandalorian flies.

## 3. Melee: vibroblades

**The rule:**
- Every Mandalorian carries a vibroblade; 15% carry a vibrosword instead. The vibrosword is named, not stronger.
- A fighter whose main weapon is ranged draws its blade in blade reach when the blade's level is at least its ranged level − 20 (the −2 of firing in melee). Out of reach the blaster comes back.
- An **ordinary blade** meeting a lightsaber's strike: the parry fails (−4 on that defence, invented) and the blade is cut through and lost. An ordinary blade's own strike parried by a saber is lost too.
- **Elites and named (canon) Mandalorians** wear beskar gauntlets and vambraces (`bladeGuard`). Their parry holds and the blade is kept. 30% carry a beskar or cortosis blade.
- A Mandalorian player counts as a named Mandalorian (the elite kit).

**Measured kit:**
- The regular's blade fights at the matched level.
- The elite type's Melee is 8 below its fighting level. This is a measure value, like its Tactics 75: at its full level the Knight won 58% against one elite; at 20 below, 94%.

**How often** (Knight, open ground, per 100 fights):
- Against one regular: 100 blades lost (every regular loses its blade on the first saber parry in reach).
- Against two regulars: 169.
- Elites: none lost.

## 4. Whipcord (gauntlet)

**The rule:**
- A ranged entangle at close or short range: d20 + fighting level / 10 against the target's.
- A hit binds the target's arms for the next exchange: no attack, and −3 to defend (the brief's value). The target is free after that exchange (it cut or worked free).
- A Push or a pull on the wielder frees a Force user at once. While bound, the player and NPCs can use the Force only for that.
- Uses: one a fight for a regular, two for an elite.
- An NPC throws it at a Force user in reach 35% of exchanges (invented), before an area weapon. It never throws one with an ally still standing (`groupChance` 0, the same rule as NPC_TOOLS.groupAreaChance).
- New player action `whipcord`, with a button in the Tools row.

**Tried:** throwing it in pairs as often as alone cost the Knight's two-regular row 10 points (46 → 56 when removed).

**How often** (Knight, open ground, per 100 fights):
- One regular: 21 binds, 16 misses.
- One elite: 45 binds, 60 misses.
- Two elites: 28 binds, thrown once the partner is down.
- Item 1, the player soldier: 649 thrown, 326 bound (in 960 fights).

## 5. Slugthrowers and kinetic rounds

**The rule:**
- A lightsaber blocks solid rounds at −2 (the brief's value), on top of D-200's −1 for rapid fire and scatter shot. A slug is never sent back.
- A blocked slug at engaged or close range turns to molten spray: a minor burn 25% of the time (invented), never worse than minor.
- Mandalorians carry a slugthrower **alongside** the blaster. This replaces D-200's roll for carrying one instead, by era.
- Carry rates: regulars 0.2, elites 0.6 (tuned; first build 0.4 and 0.85).
- They switch to it once they see bolts sent back. So do the player and any fighter carrying one.

**Tried:** at 0.4 / 0.85 with −2, slugs alone took the Knight from 99 / 55 / 90 / 33 to 87 / 38 / 49 / 11. Once a Mandalorian switches, the Knight loses its whole edge against blasters (Soresu's +1 matchup, sending bolts back).

**How often** (per 100 fights):
- Knight against one regular: 15 switched; 97 slugs blocked, 65 landed; 25 sprays.
- Against one elite: 14 switched; 17 blocked, 13 landed.
- Against the Sith Lord: never. A Warrior does not send bolts back, so nobody switches.

## 6. Other gauntlet tools

The flame projector (one tank of 2 bursts) and wrist rockets (1, an elite 2) are unchanged, within D-736's limits. **Darts are not in the kit and were not added;** say if you want them.

## 7. Basilisk war droids

**Stats chosen** (minion kind `basiliskWarDroid`):
- Years 4,017 to 3,960 BBY (years [−4017, −3959)).
- Heavy weapon (its cannons), heavy armour, not saber-resistant.
- Vitality ×3, Mandalorian grades, coordination 1.
- A droid (no mind powers touch it) of heavy build.
- Too heavy to Push or pull directly: power under 250 fails with outcome `immovable`. It can be crippled: taken out as a minion is, on a moderate wound or when Spent.

**In fights:**
- Each Basilisk comes with its rider, a Mandalorian minion of the same grade in the same group: two targets.
- A named Mandalorian in those years rides one into a fight 10% of the time (invented, seeded per fight). The droid is its own target.
- Outside the years a Basilisk asked for becomes a Mandalorian warrior; none at 3,661 BBY.
- The narrator's words "Basilisk war droids" or "war mounts" name the kind.

They are not in the item 9 rows (measured at 1,032 BBY).

## 8. Both directions

The same kit and rules apply to a Mandalorian player and to any non-Force fighter carrying the tools (whipcords, slugthrowers, vibroblades). The doctrine is Mandalorian only.

In mundane2 the scripted player soldier follows the NPC's whipcord policy: every third turn at close or short range, never with a partner beside it.

## 9. Targets

**Knight and Sith Lord rows, player win %, 100 fights a cell (alone / against a pair):**

| place | player | regular Mandalorian | Mandalorian elite | veteran | ordinary |
|---|---|---|---|---|---|
| open ground | Jedi Knight (58.0) | **90 / 49** | **71 / 13** | 91 / 65 | 100 / 100 |
| heavy cover | Jedi Knight | 94 / 45 | 62 / 17 | 95 / 64 | 100 / 94 |
| light cover (crates) | Jedi Knight | 90 / 49 | 64 / 23 | 96 / 75 | 100 / 95 |
| open ground | Sith Lord (52.5) | 94 / 62 | 82 / 29 | 93 / 48 | 100 / 98 |
| heavy cover | Sith Lord | 96 / 52 | 74 / 21 | 84 / 51 | 100 / 98 |
| light cover | Sith Lord | 94 / 53 | 77 / 28 | 84 / 50 | 100 / 97 |
| open ground, old generated levels | Jedi Knight | 93 / 54 | 73 / 15 | 94 / 81 | 100 / 99 |

**Against the targets** (open ground):

| row | result | target | |
|---|---|---|---|
| one regular | 90 | 88-92 | in range |
| one elite | 71 | 70-75 | in range |
| two regulars | 49 | 65-70 | **16 under** |
| two elites | 13 | 35-45 | **22 under** |

**Item 1 soldier rows** (the player as the soldier against matched Knight-level foes, alone / with a partner; 240 fights a cell):

| soldier | target | open ground | heavy cover (120 a cell) |
|---|---|---|---|
| ordinary | 0-3 alone | 1.7 / 2.9 | 5.8 / 9.2 |
| veteran | 5-8 alone | 10.4 / 18.3 | 11.7 / 21.7 |
| regular Mandalorian | about 10 / 20 | 12.1 / 19.6 | 12.5 / 22.5 |
| Mandalorian elite | 25-30 / 35-40 | 24.6 / 42.1 | 26.7 / 36.7 |

In open ground every row is within about 3 points (the veteran 2.4 over, as in 3b). In heavy cover the ordinary soldier is 2.8 over.

**Why the pair rows miss.** In this engine a pair is two fights in a row: the second foe adds +1 numbers while the Knight fights the first, and the Knight's wounds carry into the second fight. Against matched soldiers that already gives 55 (regulars) and 33-47 (elites, step 8 to 0) with none of this kit. Every tool that brings a single down to its target costs a pair more, because the single rows start near the ceiling (99, 90) and the pairs sit in the steep middle.

| setting | Knight rows (one regular / two / one elite / two) |
|---|---|
| kit off, matched | 99 / 55 / 90 / 33 |
| + slugs (0.4 / 0.85) | 87 / 38 / 49 / 11 |
| + the elite's blade and vambraces | 99 / 52 / 48 / 8 |
| + whipcord | 99 / 53 / 79 / 24 |
| + doctrine | 95 / 55 / 89 / 29 |
| elite step 4 / 0 (kit off) | elite rows 89 / 45 and 92 / 47 |
| elite melee −20 (all kit) | elite rows 94 / 42: the alone row far too easy |

No setting I found puts a single and its pair in range together.

**Every number changed** (all invented unless marked):

| number | before | after |
|---|---|---|
| ELITE.step | 8 | 4 |
| KINETIC_CARRY (new; replaces D-200's era share) | 0.15-0.25, carried instead | regular 0.2, elite 0.6, carried alongside |
| SLUG_BLOCK.blockDefence (new; about) | none | −2 |
| SLUG_BLOCK.sprayChance (new) | none | 0.25 |
| DOCTRINE.rangeBonus (new; about) | none | +3, short and medium, no Tactics threshold |
| WHIPCORD (new) | none | bind −3 (about), 1 or 2 uses, chance 0.35, none with an ally standing |
| VIBROBLADE (new) | none | draw gap 20, failed parry −4, vibrosword 15%, an elite's resistant blade 30% |
| COVER_PUSH (new; D-737 values) | none | light driven from 60, heavy moves from 100, rooted from 250 |
| BASILISK.mountChance (new) | none | 0.1 |
| mundane3: soldier level | generated (refused match) | matched |
| mundane2/3: the elite type's Melee (measure value) | none | 8 below its fighting level |

Area harm (1.6), the partner's +1, and NPC area chances are unchanged.

## Tests

**New:** tests/m9/mandalorianKit (18 tests):
- the cover weights and words;
- a Push held by heavy cover, shoved aside by light, driven for a lighter throw, both directions;
- doctrine cover;
- a regular holding range with the +3, and falling back on foot;
- the player's doctrine;
- the blade drawn and put away; an ordinary blade cut through (−4, lost) while vambraces and beskar keep it, both directions;
- the kit by type;
- the whipcord binding and freeing, freed by a Push, and the NPC's throw (never at a soldier, never with an ally);
- slugs blocked at −2, never sent back, spraying; the switch to slugs;
- Basilisk years, riders, too heavy to Push;
- the Mandalorian player's kit.

**Changed by the rule:** tests/engine/slugthrowers (the era share became the alongside carry).

## For Jared

- **The pair rows miss** (49 against 65-70; 13 against 35-45) while the singles and item 1 land. Matching the soldiers to the player's level for real (the measure bug) put the two-regular row at 55 before any new kit.
- Options, your call:
  - (a) accept lower pair targets for matched pairs;
  - (b) change how a second foe fights (the numbers bonus, or a pair's second Mandalorian holding back) — a group rule outside this brief;
  - (c) re-anchor the targets on the old unmatched measure (93 / 54 / 73 / 15 with the kit: the pairs still miss).
- **The elite type's Melee** (8 below its fighting level) is the measure value that sets the elite alone. Say if the elite should be as good with the blade as with the blaster; then the elite alone measures about 58.
- **Not built:** darts (item 6). **Backing off** is a reaction at the moment a Force user closes, not a free attempt every exchange.

## Jared's ruling (7 Dec 2026)

Jared accepts the rows as built, the pair rows included (Knight 49% against two regulars, 13% against two elites): pairs, especially elites, should be very hard for a standard Knight. The elite's melee stays as built (a little below its blaster skill); no darts for now. Published. The group-fight rule (foes fighting at once instead of as duels in a row) is logged for a later build.
