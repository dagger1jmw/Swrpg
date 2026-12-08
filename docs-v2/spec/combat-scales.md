# Space and ground combat rolls (D-505; Jared, 25 Nov 2026)

Dogfights, fleet battles and ground battles on the duel's roll and track. Design: m8-design-notes.md, "Ships and space combat" and "Ground command". Lore: SW_Ship_Shields_Weapons_Part1-2, SW_Space_Tactics, SW_Starships_Classes. **Every number is invented unless marked lore, game (a game book or a flight game's rating) or Jared's.**

Data: src/data/shipCombat.config.ts, ships.ts, ground.config.ts. Rules: src/engine/track.ts, ships.ts, dogfight.ts, fleetBattle.ts, groundBattle.ts. Tests: tests/m8/combatScales.test.ts. All pure; nothing in the turn loop calls them yet (section 7).

## 1. The core roll (Jared)
- rolls.md section 1 on each side: d20 + effective level / 10 + modifiers, natural 20 +5, natural 1 -5. The margin is read to the whole point.
- **The track,** -5 to +5: |m| of 1 or less drifts one step to 0; 2-5 one step; 6-9 two; 10+ three.
- **At 3 the leading side has a strike.** Below 4 it does not land and the track comes back 2 steps (as rolls section 3 before D-244); 4 or more lands and the track resets.
- A roll decides position, hits and how well a plan works. What a hit does comes from the ship or the unit.

| Scale | A round is | The strike |
|---|---|---|
| Dogfight | 5 s | a shot from the tail, the same turn |
| Fleet | 3 min | the next round: concentrated fire |
| Ground | 1.5 h, per sector | the next phase: a breakthrough |

## 2. Ships as combatants

### Data
One dated list of classes, read for the year (D-438). Each has: a shield pool per facing (fore and aft for fighters and freighters; fore, aft, port and starboard for capital ships), hull, generators, reactor, particle shielding, mounts (weapon, barrels, arcs, tubes), hangar, handling, speed, and which of its fields no source gives (`invented`). Point defence is the mounts marked so.

- **Scale:** a laser cannon bolt is 10, so the flight games' ratings (SBD shields, RU hull; game) fit as they stand. A turbolaser is 30 (lore, x3), a heavy turbolaser 80 (the lore file's 6 to 10 lasers), a torpedo 80 (its 8).
- **Pools with no rating:** from the rated ships' curve by length, hull at 0.47 of shields, then a factor: a dedicated carrier 0.5 to 0.7, the Confederacy's fragile ships 0.45 to 0.5, a Mon Calamari cruiser 1.6 with hull 0.8.
- **Reactor:** the cross-sections' watts (lore) at the square root, an Imperial I being 100; else in line with the shields.
- **2014 FFG armament counts** are kept and marked `weak` (ruled).
- **Game-book "batteries"** (the KOTOR ships, the Harrower, the Valor) are four guns. The Executor's turbolasers are fire-linked in groups of eight (game); a group counts as two bolts.

### Shields
- The facing's pool is spent before the hull.
- **Torpedoes and missiles** partly bypass it, by particle shielding: 0: 90%, 40: 60%, 75: 20%, 90 or more: none. Fighter 10, freighter 20, corvette 30, frigate 45, heavy cruiser 60, battleship 70, Star Destroyer 75, battlecruiser 78, Star Dreadnought 85. A ship that launches fighters or fires warheads has half its particle shielding that round; a volley timed to that moment meets none.
- **Ion** passes ray shields: 60% of it drains the pool on the way, all of it goes to the ship's systems, 10% to the hull. At 40% of the load that disables, it takes a system off line. Load equal to half the hull disables the ship for 3 to 10 minutes; crews clear 6% a minute plus 0.1% a point of Repair. **Retuned** against ion, the pool takes 35% of it and nothing passes, but stops only 15% of laser fire.
- **Recovery** (a game rule, ruled): 0.7% of the whole pool a minute for a capital ship, 20% for a fighter or freighter, at the usual reactor and 30% of power to shields. In proportion to the reactor and to the power share (guns that hold their fire give 80% of theirs), by the square root of generators over the usual number (Mon Calamari: three times as many, x1.7), and x0.35 before c. 7500 BBY.
- **Burn-out:** fire on one facing in one round of half its full pool (a capital ship; x1.5 for hardy generators) or 1.75 times it in a turn (a fighter), with the pool gone, burns the projector out: down until repaired. A damage-control crew takes 14 minutes at Repair 0, 9 at 40, 6 at 80, 4 at 120 (lore: "a matter of minutes"). Fighters and freighters cannot in flight.
- **Rapid-fire turbolasers** beat any shield from the 7700s to the 7500s BBY (lore): x4 against the pool.
- **Management:** power shares (guns 50%, shields 30%, engines 20%); guns at most 65%, for x1.2 fire; the Venator 95%, for x1.8 from its eight DBY-827s (lore: almost all its reactor, seven settings). Angle the pool between facings (double front: 80%). Roll to show the freshest facing (guns x0.6 that round).
- **Targetable:** generators; on a command tower, the domes and the bridge. Neither can be reached until a forward or side facing is down, nor the bridge until a dome is gone (Endor).

### Damage
Hull does not come back in a fight. Damaged under 75%, crippled under 30% (or the bridge gone: guns x0.2), disabled (ion, or engines and weapons both destroyed: can be boarded), destroyed. At no hull a fighter is lost; a ship is a hulk that breaks up at once at 35% overkill, else with a 35% chance a round. Hull lost brings system hits (three times the share of the hull lost, as a chance); a field repair (Repair against 14; a capital ship's crew tries one system a round) takes a system one step back, never out of destroyed.

## 3. Dogfights
1. **Position:** piloting + handling + the manoeuvre + engines + the Force (Force Sense 40: +1, 80: +2.5, 120: +3.5). The margin moves the track. Three or more: on the tail.
2. **Shots:** gunnery + position (head-on -2, side -5 to -3, tail 0 to +2) + range against evasion (piloting + handling + jinking + the Force). Head-on and side shots only as snap shots.
3. **Hits:** 4-7 half the volley, and it stops at the shields; 8-11 all of it, pool then hull; 12-15 x1.25 and a system knocked out; 16+ x1.5 and a system destroyed. A system goes only if the shot reached the hull. A destroyed cockpit or an empty hull is the fighter.
4. **Torpedo lock:** from the tail; one evasion roll at -3 (decoys +4; a freighter -2). Any margin of 0 or more hits.
5. After a shot the target breaks: the track eases 2 after a hit, 1 after a miss.

**Manoeuvres** are the lore's (SW_Space_Tactics): break +1, jink (evasion +2, own shots -3, the pursuer stays), scissors +1, stall +2, Koiogran +2, power pivot +1, terrain-following +2, trap and Corellian Slip +3 (a wingman), Slip-jaws +4 (droid or Force pilots), Segnor's Loop (positions even again); Reverse Throttle Hop and Tallon Roll +2 against a break. Those with a risk go wrong when lost by 3 to 8: a step more, and near terrain a collision.

**Power:** lasers x1.25 (weak x0.75), shields' recovery x2 (weak none), engines +1 (weak -1). **Freighters:** a gunner a turret, any direction, at -5; without an engineer, shifting power costs the pilot -1; a tech or droid patches systems.

## 4. Fleet battles
- **Tactics:** + formation (+/-2, Jared) + 1 if the enemy formation is known (Jared) + crews 0 to +2 (Jared; levels 20, 50, 80) + battle meditation (section 8) - 2 reforming (- 1 more with gaps) - 2 for two rounds after the flagship is lost + the player's dogfights (half a point a kill, -1 beaten, at most 2).
- **Formations** beat each other as the notes say; where they do not: exchange beats the feigned retreat, the brawl beats the pincer, the pincer beats withdraw, the feigned retreat beats slash, brawl and pincer. A brawl swings the margin by up to 6 either way.
- **Reforming:** a Tactics roll of 14 makes it one round, less makes it two, with gaps. The fake into a line and the feigned retreat into capping the T or a pincer are free.
- **Fire:** one round is one effective volley of every gun in range and arc. The share that lands: 5% at a margin of -12, 16% at 0, 29% at +12; close x1.15, medium x0.9, long x0.6 (Mon Calamari targeting x2 at long). Fire ordered onto one ship lands x1.35. A strike round: x1.5 at a margin of 4, 2.25 at 10, 3 at 16 (half the extra when the fire is spread).
- **Arcs:** a wedge brings its flanks to bear ahead; at close range big ships fight broadside (a wedge at x0.9); an all-round ship bears with two arcs, or all four on several targets. The shown facing takes the fire; a pincer puts 40% on the aft one.
- **Tracking:** a turbolaser's fire on fighters x0.06, on corvettes x0.75; small guns on capital ships x0.1.
- **Fighters:** a round to launch, at most 48 or a sixth of the ship's length in metres. They kill each other by guns, toughness and skill; a screen of equal numbers holds off 70% of a strike; point defence kills, and takes its share of warheads (8 points a warhead to halve). The strike goes for the weakest facing (the nova flare).
- **Range:** the faster side has the one it wants; a Tactics margin of 3 is worth a point of speed, and engine damage and engine power count.
- **Forced breaks:** 30% of the side's strength in one round, the flagship, or a slash's lead ship. It fights as a brawl until it reforms.
- **The map** is drawn by `fleetMap` (under 41 columns).

## 5. Ground battles
Each sector, each phase: the leader's Tactics, or the troops' quality, + plan (+/-2) + units (within +/-3) + 1 each for artillery, armour and air + terrain + morale + battle meditation + the player's own fight (+/-2).

- **Units** are the minion kinds (data/npcGen.config.ts) for every sort of infantry and droid: quality from the kind's weapon levels by grade, teamwork and aim; fire from its weapon and grades; toughness from its armour; morale from its group. Armour, artillery, anti-armour, anti-air and air have their own numbers.
- **Matchup:** what my units do to theirs, less what theirs do to mine, plus the numbers (log 2), capped at 3. It is + on one side's roll and - on the other's, as the plan is.
- **Terrain (Jared):** cover +1, heavy +2 to the defender; high ground +1 to its holder; a chokepoint -2 to the attacker; attacking armour cannot cross a river but at a bridge. In town or woods armour's fire is x0.25 and infantry's on it x4; anti-armour from cover x2; artillery on massed or dug-in troops x1.6; raiders on guns x2.2, air x1.8.
- **Force users at the front:** +15 morale in the sector; a duelist is +1 (master), +2 (top), +3 (apex), less the enemy's best there.
- **Meditation:** +1 at 40, +2 at 80, +3 at 120, every roll of the side.
- **Out of contact:** bonded units 0, ordinary -1, droids and the fear-ruled -2.
- **Breakthrough (Jared's bands):** 4-7 light losses (6% more) and ground (twice takes the position); 8-11 18% and the position; 12-15 a unit routs; 16+ the sector collapses. Losses a phase otherwise 1.5% to 10% by margin, over toughness.
- **Morale:** starts at 65 and drifts -8 to +5 a phase; its modifier is -3 to +1.5. A check at 75%, 50% and 30% strength, at a leader's death (+3 harder) and at a meditator's (+7, and -15 morale, the whole side): d20 + morale / 10 + (bond - 50) / 15 + mettle (early -3, late +3) against 11 + 0.06 a point of strength lost. Failed by less than 4: shaken; else routed.
- **Fear-ruled** (fear 60+, bond under 60): no checks; they collapse at 45% strength, 70% when the commander they fear is gone. **Droids** never break, and stop when the control signal is lost.

## 6. Calibration
Equal crews (50), no fighters, 400 battles each: won / lost, rounds.

| | Close | Medium | Long |
|---|---|---|---|
| Venator v Munificent | 100/0, 11 | 100/0, 5 | 100/0, 8 |
| Venator v two | 25/75, 15 | 96/4, 12 | 100/0, 20 |
| Venator v three | 1/99, 9 | 50/50, 14 | 60/41, 27 |
| **Venator v four** (lore: easily outgunned) | 0/100, 6 | 8/92, 11 | 5/95, 18 |
| **Imperial I v Venator** (lore: outclassed) | 100/0, 9 | 100/0, 3 | 100/0, 7 |
| Imperial I v two Venators | 84/17, 19 | 88/12, 6 | 86/14, 15 |
| **Imperial I v MC80** (lore: better close) | 37/63, 15 | 99/1, 3 | 72/28, 15 |
| Four Venators v Lucrehulk | 99/2, 18 | 100/0, 8 | 100/0, 12 |
| Venator v Providence | 92/7, 34 | 100/0, 15 | 100/0, 20 |
| Thranta v Terminus | 54/45, 25 | 44/56, 35 | out of reach |

**Endor** (invented fleets, 400 runs, 10 rounds): Home One and 12 MC80s, 20 escorts and 168 fighters against the Executor and six Star Destroyers, close. All fire on the Executor: forward shields down in 74% (round 3), a dome in 74% (4), the bridge in 72% (5). Fire spread: 32%, 28%, 24%.

**Dogfights:** the better of two X-wing pilots by 5, 10, 20 and 30 levels wins 61%, 66%, 82% and 91% (a duel: 60, 68, 84, 92). Median 13 turns, about a minute. X-wing v TIE at 50 each 73%; a TIE ace at 80 wins 78%.

**Ground** (the attacker takes a held sector in 12 phases): even 41%; cover 32%; heavy cover and high ground 17%; chokepoint 23%; Tactics 70 v 50 67%; the better plan 83%; meditation (90) 70%; three to one 78%; armour v infantry 93% in the open, 31% in a town; armour v anti-armour in cover 45%; commandos v guns 96%; air v anti-air 21%. A meditator killed: 45% of line units rout, 17% shaken (Mizra).

## 7. Not built here
**Ship battles in play** (the turn loop, the tactics menu, narration, saved state, the events a battle raises, XP, boarding, evacuation, hull skimming and trench runs) are built in [ship-battles.md](ship-battles.md) (m8-ship-battles, D-517). Modifications and the rest of ships in the world are built in [ship-life.md](ship-life.md) (m8-ship-life, D-519; mods in battle D-521). **Ground battles in play** (the planning scene, the grid map and its terrain key, known sites from the lore, scouting, the plan with its reserve and contingencies, plan changes by command-post contact, the player's own fight, meditation, results and XP) are built in [ground-command.md](ground-command.md) (m8-ground, D-522).

**Gunnery and Repair** (Jared, D-506) become their own skills in checklist item 12: pilots train Gunnery alongside Piloting; Blaster stays personal arms. Until then the caller passes Piloting for a pilot's shots and Blaster for a turret gunner's; Repair is the level the caller has (none in play yet).

## 8. Rulings (Jared, D-506)
- **The invented numbers** here are accepted as defaults, to be tuned in play.
- **Mon Calamari at long range** stay as they are: an Imperial Star Destroyer is the heavier ship one-on-one.
- **Battle meditation in a fleet:** on the side's Tactics roll by the meditator's Meditation level, on the ground's scale (+1 at 40, +2 at 80, +3 at 120; invented). Killing or breaking the meditator: every crew checks (d20 + crew level / 10 against 18; invented): failed by less than 4, shaken (its guns x0.6 for two rounds), by more, the ship breaks off. Crews of 50 break off about 40% of the time, a little over the ground's 45% of line units (`loseFleetMeditator`).
- **Hangars on record:** the Venator's and the Thranta's are in SW_Starships_Classes.md.

## 9. Range bands in personal fights (m9-distances, D-721; Jared, 5 Dec 2026)

Personal fights (the duel engine, rolls.md) gain distances. Data: src/data/bands.config.ts, terrain.ts (`difficult`, `bands`, `obstacle`). Rules: src/engine/bands.ts, duel.ts (movement and reach in the exchange), combatForce.ts (Force reach, Push and Pull, area shapes). Tests: tests/m9/distances.test.ts, distances2.test.ts. Every number is invented unless marked.

### Bands
- **Five bands, relative to the player only** (no NPC-to-NPC map): engaged (blade reach), close (a few steps), short (across a room, ~10-20 m), medium (across a hangar, ~20-50 m), long (beyond).
- Each opponent sits in one band. A squad holds a band together and splits when its melee members advance.
- A fighter with no band (fights saved before bands; fighters built outside a fight) plays exactly as before: it reaches and is reached, with no range term.

### Starting bands
- A duel starts at close; a squad at short; an ambush sprung on the player at close.
- The narrator's `ranges` words on combatStarted override: "troopers at short in cover; the Sith close; one behind you". A foe "behind you" or "on the flank" is a flanker.

### Movement
Each exchange begins with a movement phase: the player's move, then each opponent's.

- **One band an exchange.** Melee foes close one band; shooters hold, closing only when out of their weapon's reach. A knocked-down foe does not move.
- **The player's auto-move.** With nobody engaged and the target out of the weapon's reach, the player closes one band on the target (a shooter only when out of range).
- **Advancing** brings the target's group nearer. Into blade reach comes only the target; the rest of the group stop at close.
- **Retreating** moves every foe a band farther. Leaving blade reach gives the engaged melee foe a free strike: the exchange is its strike, and it does not also follow that exchange.
- **Force Speed and Force Jump** cover two bands, at their base Force load. Jump clears difficult ground, and "onto" a height within its reach (engaged to medium) takes that height's position.
- **Difficult ground** (debris, ice, rubble, fallen timber, uneven ground): a band step takes two exchanges. The last step from close into blade reach is exempt: one exchange, as on open ground (m9-distances2, D-722).
- **Slippery ground:** a step across it rolls the tag's own hazard chance (the existing hazard rules).
- **Push, Pull and Repulse:**
  - A Push throws its target a band away; a strong Push (heavy or all-out effort) two.
  - **A strong Push's foe lands hard** (m9-distances2, D-722). It is knocked down, as a wave's knock-down: it loses its next attack (the opponents' exchange during the Push) and the Push gives its opening. It also takes an impact: severity 1, 2 from strength 50, 3 from 80 (as a wave). Thrown into an obstacle in its path, it takes one severity more, at most 3. The path is the bands past where it stood, up to where it lands. Obstacles: walls (a confined space), machinery, crates, cover, a ledge's or a floating platform's edge.
  - **It bowls into its group-mates** (m9-distances3, D-723). When the thrown foe is part of a group, up to two of its group-mates in its path are knocked down too: those in the band it flies through first, then those beside where it stood (bands have no sideways place, so this order is the reading of "nearest the line of the throw"). Each loses its next attack, as a wave's knock-down; the Push's opening stands, with no second. Each takes an impact of severity 1, not the thrown foe's severity. A group-mate that resists the Push stays up: its barrier holds, or its Force resistance beats the Push's roll. A lone foe bowls nobody.
  - A ledge's or a platform's edge with a drop beyond stays one severity more for now. A foe thrown over a drop is on the backlog (m8-world-checklist item 17).
  - A Pull drags its target a band nearer. It rolls Telekinesis, with the Push's opening, and a barrier stops it as it stops a Push.
  - Repulse knocks every foe it beats back a band.
  - Any of these moves the foe out of its cover and off its height.

### Reach
**Weapons** (modifier by band; "-" = out of reach):

| | Engaged | Close | Short | Medium | Long |
|---|---|---|---|---|---|
| Lightsaber, melee, unarmed | 0 | - | - | - | - |
| Pistol (blaster or slug), scatter gun | -2 | 0 | 0 | -2 | - |
| Rifle (blaster or slug), heavy blaster | -2 | 0 | 0 | 0 | -2 |

- The -2 at engaged is a shooter firing in melee. The roll names the term ("medium range -2", "firing in melee -2").
- **Within reach.** The exchange is fought with the target when either side reaches the other; else with the nearest foe who can fight; with nobody in reach, a closing exchange with no rolls.
- **Striking.** A side strikes only within its weapon's reach. A blade that cannot reach presses forward but the track holds at the strike until it does. A redirect sends bolts back at any band, at the nearest shooter who can fire.
- **Numbers.** An extra attacker counts only when it can attack the player this exchange (in its weapon's reach, not knocked down).
- **The fire on the player** (D-740, replacing D-717's 4+ bolts) counts every shooter who can fire at the player, at any band, by its weapon's shots and its angle; a foe placed "behind" is a flanker whose fire counts triple (engine/fireGeometry.ts).
- **Deflection** takes no range penalty.

**The Force** (modifier by band):

| | Engaged | Close | Short | Medium | Long |
|---|---|---|---|---|---|
| Push, Pull, grip (Crush, Wound), a Force throw, a barrier on a foe | 0 | 0 | 0 | -2 | - |
| Choke, lightning, mind tricks, the bubble trap | 0 | 0 | 0 | - | - |
| Saber throw (its arc takes only foes in reach) | 0 | 0 | 0 | -2 | - |

- Out of reach the step is dropped with its reason ("out of reach: Trooper is at medium range; Force choke reaches close and short range"): no roll, no load.

**Area applications:**
- **A cone** (Force Wave, Shockwave, Blast, Wind, Bellow, Scream): every foe at engaged and close in front. A flanker is missed.
- **All round** (Repulse, Burst): every foe at engaged and close.
- **Force Destruction** reaches short, in front.
- **Chain Lightning** strikes its target (to short) and jumps to every foe within a band of one already struck.
- An area aims at the nearest foe in its area when the target is outside it.

**Shields:** a raised or readied barrier faces one way, and a flanker's attack passes it; a bubble covers all round. The reflex reaches for the bubble against a flanker.

### Area applications knock a group down (ruling on m9-playtest8b)
- **Knock-down:** each foe a wave beats is knocked down as well as taking the impact. It loses its next attack (no strike, no numbers, no bolts, no move) for one exchange. When the target itself held, the knocked-down foes give the Push's opening once.
- **The impact's severity** grows with the user's strength (the base technique's level): 2 from 50, 3 from 80, with the application's own as the floor.
- **Cost:** the load x (1 + 0.15 per foe in the area past the first, to 6 foes). It was 0.3.

### Terrain in bands
- **Placement.** Each fight's terrain tags are placed in bands from the narrator's words, else by the tag's default: crates close; cover close and at short; machinery close and short; furniture engaged to short; high ground and ledges at medium; floating platforms short and medium; everything else across every band.
- **Cover** belongs to the shooter who starts behind it (the player's: cover at hand, engaged or close). It gives its +2 against ranged fire and blocks lightning and thrown objects (D-192) until the shooter is engaged (moved round), moves, is thrown, or the cover is broken. A Force throw stopped by it, or a Push landing on the foe behind it, smashes it.
- **Positions** belong to a band.
  - A shooter that starts on a height holds its position.
  - The player's take-position maneuver finds one only within reach (engaged or close) when the place has positions farther off. A place with none keeps the old footing advantage.
- **Throwables:** a Force throw takes objects lying at close or short (a place's own furniture, never placed, is at hand).

### Display and narration
- **The Tactics card** shows each foe's band and cover ("2 Line troopers at short range, in cover; Darth Vexis at close"), the player's cover and the terrain by band. A Move row offers Close in, Back off, Force Speed in and Leap to the height.
- **Typed words** move too: "fall back", "with Force speed", "leap onto the catwalk". An advance with a blow named stays a strike, and the strike closes the distance itself.
- **The narrator's block** gives the distances, the terrain by band and the rule: blades only engaged, no shot beyond a weapon's reach.
- **The check** (`rangeWrong`) flags melee contact told with a foe never engaged in the passage, and a shot told from out of reach.

## 10. Group fights (m9-padawan-solo part 3, D-741; Jared, 7 Dec 2026)

Replaces D-738's reading of a pair as two duels in a row (the second foe adding +1 while the player fought the first, wounds carrying over). Code: engine/duel.ts (`sideFoes`, `splitAgainst`, `sidePressure`, `carrySideTrack`), engine/fireGeometry.ts (`angleWeight`).

- **Every duelist in reach acts each exchange.** The target fights the player on the fight's track as before. Every other duelist who can reach the player (in its weapon's reach, standing, not knocked down, bound or sealed in the bubble trap; not the foe that used the Force this exchange) fights them at once on its own track (`DuelState.sideAdv`, from the player's side). The player only defends against it: its rolls against the player's defence move its track by the build-up bands, but a won roll only pushes it back to even. At -3 it strikes: a margin of 4 lands by the strike quality bands, through precognition, the shield (a bolt past the blade meets the reflex, section 9 and D-740) and the main exchange's damage; a landed strike resets its track, a miss eases it a step. Real fights only; none in a surprise exchange.
- **The split of attention** (rolls §5's numbers term, D-158, on part 2's geometry): against any attacker, every other attacker in reach weighs on the player, a duelist by its angle (front 1, flank 2, behind 3), a minion by its kind's coordination; a side foe also by its own angle past the front (the player faces the target, not it). Rounded down, at most +3. A front pair is +1 as before; a flanker +2, a foe behind +3.
- **Minion groups** keep D-158's model: they press through the numbers term and the cut-down rule, not as side foes (they are mass, not duelists).
- **The target falls:** the next foe's own track becomes the fight's (the pressure it built meanwhile).
- **Record:** each exchange's `side` lists the side foes' rolls, tracks and landed strikes; the strike notes reach the narrator with the exchange.

