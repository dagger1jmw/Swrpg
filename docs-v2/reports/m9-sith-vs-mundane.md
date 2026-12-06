# m9-sith-vs-mundane: Sith against non-Force fighters (Jared, 6 Dec 2026)

Decision D-730. Spec: force-techniques.md section 5c (new), ai-events.md (combatStarted `constraint`). Legends basis: Boba Fett against Vader, and the lore file's grip entry (SW_Force_Powers_Part2a F2, F7: "any break in concentration frees the target"; counters: blinding or persuading the user, leaping away, Fett's jetpack, pushing or shooting the user).

**Not found:** `docs-v2/reports/m9-playtest9.md` is not in the repo (no file by that name anywhere). Item 1 was built from the line the brief quotes.

## Results

| Gate | Result |
|---|---|
| npm run typecheck, npm run lint | clean |
| npm test | 3,093 green (153 s) |
| npm run test:all | 3,155 green (1,597 s, run alone) |
| npm run sweep | 123 green, no issues (3,806 s, run alone): the combat sweep 10,380 fights in 664 s, this brief's 11,520 in 194 s |
| Published | no (Jared reviews the new rows first) |

- **New tests:** tests/m9/sithVsMundane.test.ts (18) and the sweep tests/sweep/sithVsMundane.test.ts.
- **Changed tests, all by the brief's rules:**
  - tests/engine/duel.test.ts: the adaptation test's target is now a Force user, since only Force Sense reads a Force pattern and a non-Force target is never rolled against.
  - tests/engine/forceResistance.test.ts: a non-Force target dodges a thrown object, never a Push.
  - tests/features/worldGates.test.ts: the power-bar test's swordmaster now has Force Control and Sense 30, still below Master. With no Force at all, Malgus's held choke beat him outright in 19 of 20 seeds, so the bar was rarely reached; the test is about the bar.
- **Changed harness:** tests/support/fightHarness.ts now takes a scene constraint and a setup hook (a partner, a lit jetpack).
- All vitest runs were from PowerShell. A two-line fix (a stopped shot's roll on the record; a stray dice call in the jetpack burst) landed during the first test:all, so test:all was run again; the counts above are the second run, which was alone and on the final code.

## 1. Reads need the Force

**The cause of the Playtest 9 line.** A move between bands logged its pattern as `move:advance`, and the pattern text had no case for moves, so it fell through to the Force-action wording: "Force move:advance". Moves are never rolled against (no sequence step reads them); the line was the Tactics card alone, shown for any opponent.

**Now:**
- A move's pattern says how it was made: `move:advance` on foot, `move:advance:speed` or `:jump` by the Force. The card reads "advances", "backing off", "Force Speed advances".
- Only a reader with Force Sense 20+ (a Force user, FORCE_USER_MIN_LEVEL) adapts to a Force pattern: a Force action and what it sets up, or a Force move. Anyone reads the physical patterns: strikes, parries, redirects, maneuvers, feints and taunts, footwork.
- The same rule gates the roll (the adaptation bonus in a typed sequence) and the card.
- Physical adaptation is unchanged (+1 a use, at most +3). The brief's "through Tactics" is already how the Form and style reads run (D-708 C: speed x(1 + max(Force Sense, Tactics) / 100)); the pattern count has no speed term, and I did not add one.

## 2. No resistance without the Force

**What changed in the contest.** Willpower already resisted only mind powers: a non-Force target was never rolled against with Willpower or Force Control for a choke, grip, Push, Pull or lightning. What it did get was an **Agility dodge** against a Push, a Pull or lightning. Item 2's list of defences names a dodge only for a thrown object, so that dodge is gone (data/mundane.config NON_FORCE_DODGES: a thrown object and a thrown saber keep it). A Force user's defences are unchanged.

**Holds (2b).** A landed choke or lightning on a non-Force fighter (a droid's lightning too; a droid has no throat to choke) is held. Each held exchange is the whole exchange:
1. Each **partner** attacks the user: an ally beside the held player, or, when the player holds, the victim's group-mates in reach. The roll is d20 + its level / 10 + its means' value against d20 + the user's fighting level / 10. A success forces the user to defend and the hold breaks (no opening).
2. The **victim** tries to break the user's concentration: d20 + Willpower / 10 + the means' interrupt value against d20 + the user's Force Control / 10. A success breaks it and leaves the user open: it loses its next attack, as a Wave knockdown. The held player chooses the means; otherwise the best is tried.
3. Still held: the **harm**, then the user's **sustain load** (half the power's base load at standard effort, through the CI strain and the backlash check).
   - A choke takes a quarter of maximum Vitality an exchange (x effort, x the strength factor). Past Vitality, the throat is wounded.
   - Lightning does its hit again.
   - A holder fighting to capture (D-262) takes Vitality only and takes the victim when Spent.

The user lets go at its stopping point (an NPC, D-724; a reckless or Marauder Sith goes on to 1.0) or at the Force limit (the player). Any action of the player's other than fighting on lets the player's own hold go.

| Means | Value | Notes |
|---|---|---|
| thermal detonator, grenade, flamethrower, rocket | +4 (about) | area weapons that force a move; a detonator or a grenade is spent |
| blaster | +2 (about) | a user with Force Control 50+ may stop the shot by blade or hand while holding (a roll; stopped = no interrupt) |
| feint | +0 (about) | |
| jetpack burst | +0 (about) | choke only; 35% chance of a minor wound to the victim, win or lose (invented) |
| exploiting the constraint | Tactics + 6 (about) | brief 3 |

The player's means come from what they carry (thermal detonators, grenades, a flamethrower). NPCs carry theirs by archetype or minion kind (invented, by Legends habit): Mandalorians a flamethrower and a twin-thruster jetpack; bounty hunters and elite troopers a thermal detonator; soldiers and line troopers a grenade.

**Jetpack (2c).** Built as the brief gives it.
- It works only if the pack is lit before the Push lands (a setting on the panel, no exchange), and only for a skilled flyer: no jetpack skill exists, so the mean of Agility and Tactics must be 60+.
- The roll is d20 + skill / 10 + thrust against d20 + the Push's power / 10.
- Success: one band less, not knocked down, no impact wound.
- Never against a Push that overpowers the thrust: power / 10 at least 4 over the thrust (invented), or a heavy or all-out Push from a user of 60+ (invented). Never against a choke, a grip or lightning.

Thrust by model (invented, Legends names): twin-thruster (Shae Vizla's GGW armour) +6, Z-6 (Fett's) +5, JT-12 (Jango's) +4, rocket pack +2. A jetpack row is in the price list at the Z-6's Legends 300 cr.

## 3. Scene constraints

**Sources.** All are validated in code and bind the strongest named Force user among the foes:
- **The narrator.** combatStarted `constraint` in words. It is refused unless a named Force user fights and the words read as cargo, a captive or cover.
- **Mission stages** (my reading of "specific missions"): a rescue's captives and an escort's charge, at 50% (invented). They apply only with a named Force user among that fight's foes.
- **"Specific NPCs present."** This needs a field on the NPC record that nothing sets yet. It is not built; I can add it with the first NPC that needs it.

**While it holds,** the NPC uses no heavy effort, no all-in form switch or aggressive stance, and no lightning, Force throw or saber throw. RESOLVED gets "X holds back lightning, thrown objects and every reckless blow: it must protect Y" once a fight, and the standing line while it lasts.

**Exploiting it** is Tactics + 6 against the NPC's Force Control, as an action or as the held victim's means. Success: the NPC breaks off to save it and is out of the fight.

**One try a fight (my reading).** My first build let the player try every other turn, and the constraint won 93-100% of fights in 3-5 exchanges. Fett's was one gambit, so now a failure leaves the NPC guarding it: the constraint still binds the NPC, but cannot be exploited again.

**How often:**
- **Combat sweep:** 0 of 10,380 fights (none names one).
- **This sweep:** 270 of 11,520, only the rows built for it.
- **Generated missions** (4,000 drawn for a soldier at 30): 2,000 (50%) have a fight stage that could carry one (escort 1,500, rescue 500). The constraint also needs a named Force user among that fight's foes, and no generated mission fight fields one, so **realised: 0**.
- So in play it comes only from the narrator, or from a mission fight the narrator adds a Sith to: rare, as asked.

**Against a 0-4% control at gap 0,** one exploit attempt every other turn while it stands (then fighting on):

| | Inquisitor | Warrior | acolyte |
|---|---|---|---|
| soldier | 80.0 | 90.0 | 70.0 |
| bounty hunter | 76.7 | 83.3 | 70.0 |
| smuggler | 80.0 | 83.3 | 86.7 |

Win % (n 30 each).

This is strong. The Sith here are scaled down to the player's fighting level (Force Control about 35-45), so Tactics 50 + 6 succeeds about 75%. Against a real Sith Lord (Force Control 60-70) it would be nearer 50%.

## 4. The Sith against non-Force foes

- **Inquisitors** (past their training): reliance x2 against a non-Force foe (at most 0.9). What a soldier cannot counter is weighted x2: a choke, lightning, a hard Push. The rest is weighted x0.5.
- **Warriors and acolytes** (any Sith in training fights as a Warrior) are seeded **proud** or **Force first**.
  - The Force-first chance comes from temperament (calm or disciplined 1.0, ordinary 0.6, reckless 0.2, Marauder 0; invented), times a Force Control factor: 0.5 at 25 or less, 1 at 60 or more.
  - A proud fighter stays on the blade until **pressed**: +1 pressure each exchange the track is against it, +2 while badly hurt, x2 against a group (a partner or allies beside the player). It is pressed at 3, or at once when a hold is broken or the constraint exploited.
  - A Force-first fighter leans on the Force as an Inquisitor does (x2).
- The load pacing (headroom, falloff, emergencies) is unchanged, and an emergency is allowed even to the proud.

**Blade pride share:**
- **Warriors: 77.8%** (1,179 of 1,515; 79.4 / 71.7 / 83.4% at gaps 0 / +20 / -20, because the dev scaling moves Force Control with the gap). Target about 75%.
- **Acolytes: 59.4%** (they include Inquisitor trainees, whose temperaments are more composed).

**The exchange of the first Force action, proud Warriors:**

| gap | one on one: median (mean of those who used it; never) | against a group | ratio of medians |
|---|---|---|---|
| 0 | 16 (13.9; 27.7%) | 9 (9.5; 8.9%) | 1.8x |
| +20 | 30 (14.9; 47.3%) | 13 (11.7; 20.7%) | 2.3x |
| -20 | 12 (11.9; 11.8%) | 7 (8.3; 5.2%) | 1.7x |

- **Which statistic to read.** The median counts a fight that ended first as later than any exchange. Many one-on-one fights end before a proud Warrior is ever pressed, which biases the plain mean down: on the means the group is only 1.3-1.4x sooner.
- **Result.** On the median it is about twice as soon (the brief's about 2), so PRIDE.groupMult stays at the brief's 2.
- **Acolytes** run about 1.5x (medians 20 / 14, never / 17, 17 / 11).
- **Force-first Warriors** first use the Force at exchange 2 (median), alone or against a group.

## 5. Both directions

The player's choke or lightning on a soldier holds by the same rules.
- The soldier tries its own means each exchange; its group-mates in reach attack the player as partners.
- The panel says what is held and that any other action lets it go.

Jedi are untouched: no Jedi NPC chokes, and Electric Judgment as a hold applies only to non-Force targets.

**A Sith Inquisitor player at 40 choking every other turn, 60 fights a row:**

| Foes | won | holds a fight | broken a fight | fights with a fatal hold |
|---|---|---|---|---|
| 1 trooper | 100% | 2.05 | 1.52 | 33.3% |
| 4 troopers | 98.3% | 7.33 | 6.52 | 46.7% |
| 4 Mandalorians | 100% | 13.07 | 10.68 | 91.7% |

- **Against a group,** 62.2% of the player's holds were broken by a group-mate's attack and 22.1% by the victim.
- **One on one,** the victim broke 74.0%.
- Group-mates' grenades and flamethrowers broke 60-62% of their attempts.

## 6. Display and narration

- **Held player.** The panel shows "X holds you in a Force choke (exchange n): no Force to resist it. Break their concentration." Each means is a button with its value: "thermal detonator +4 (2 left)", "blaster +2 (Vex may stop the shot)", "feint +0", "jetpack burst +0 (risks a minor wound)", "go for the captive +6 (Tactics)". Any other action while held becomes the best means, with a note saying so.
- **Holding player.** "You hold the choke on X (exchange n): Next beat keeps it; any other action lets it go."
- **Constraint.** Its line, and the one-try exploit button.
- **Jetpack.** A "Jetpack lit" toggle among the settings.
- **Beats.** A kept hold with nothing new is a quiet beat ("the hold goes on", no AI call). Taken, broken, let go, or wounding is narrated.
- **The log** names every term (D-708).
- **RESOLVED** gets:
  - "Force hold (no Force of their own to resist it; held each exchange until broken): #n ..." with who broke it and how;
  - "Still held: ..." while one is on;
  - "Constraint: ..." when one stopped an attack, and "Constraint standing: ..." while it lasts.

## 7. The sweep

Script: `tests/sweep/sithVsMundane.test.ts` (part of `npm run sweep`).
- Three non-Force test starts at 30: soldier, bounty hunter, smuggler.
- Opponents: generated Sith Inquisitors, Warriors (a Sith Lord set to the archetype) and acolytes. Each is scaled so its best form sits at the player's fighting level plus the gap (dev levels, as D-268's rows).
- Willpower and Tactics set together: low 25, mid 50, high 75.
- With and without two thermal detonators. Alone, or with a partner (a soldier of the player's level with a blaster rifle, the detonator when the row has them, and an ally's +2 help).
- 10 Sith a row x 3 fights.
- A **control row** gives the same Sith no Force at all, so the blaster against the blade shows apart from the Force.

**Win % by Sith and gap,** pooled over the three archetypes and Willpower/Tactics. Each setup cell is 270 fights; the control is 90.

| Sith, gap | control (no Force) | alone, no area | alone, area | partner, no area | partner, area | fights with a fatal hold (alone, no area) |
|---|---|---|---|---|---|---|
| Inquisitor -20 | 31.1 | 14.4 | 18.9 | 41.1 | 43.7 | 18.1 |
| Inquisitor 0 | 4.4 | 1.1 | 0.4 | 2.6 | 4.8 | 79.3 |
| Inquisitor +20 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 97.8 |
| Warrior -20 | 33.3 | 24.1 | 26.7 | 61.1 | 62.6 | 0.4 |
| Warrior 0 | 0.0 | 5.2 | 5.2 | 18.5 | 22.6 | 2.6 |
| Warrior +20 | 0.0 | 0.0 | 1.1 | 2.2 | 4.4 | 13.0 |
| acolyte -20 | 26.7 | 27.4 | 14.8 | 55.5 | 53.3 | 0 |
| acolyte 0 | 1.1 | 1.9 | 4.4 | 10.7 | 8.5 | 0 |
| acolyte +20 | 0.0 | 1.1 | 0.4 | 2.6 | 2.2 | 0 |

**Best and worst cases** (90 fights each):

| | partner + area + high W/T | alone, no area, low W/T |
|---|---|---|
| Inquisitor -20 / 0 / +20 | 41.1 / 6.7 / 0.0 | 16.7 / 0.0 / 0.0 |
| Warrior -20 / 0 / +20 | 62.2 / 16.7 / 3.3 | 24.5 / 5.6 / 0.0 |
| acolyte -20 / 0 / +20 | 57.8 / 7.8 / 3.3 | 33.3 / 1.1 / 0.0 |

**By Willpower and Tactics** (gap 0; win %, then fights with a fatal hold; 180 fights each):

| | low | mid | high |
|---|---|---|---|
| Inquisitor, alone | 0.6 / 76.1 | 0.0 / 78.9 | 1.7 / 75.6 |
| Inquisitor, partner | 3.9 / 65.0 | 2.8 / 70.5 | 4.5 / 66.7 |
| Warrior, alone | 3.9 / 5.6 | 5.5 / 5.5 | 6.1 / 4.4 |
| Warrior, partner | 22.8 / 0.0 | 20.0 / 2.8 | 18.9 / 0.6 |

**Archetypes at gap 0:**
- The smuggler (fighting level 26.7) does best against Inquisitors: 5.3% won, 38.1% of fights with a fatal hold.
- The soldier (44.6) and the bounty hunter (44.4) do worst: 0.8% and 0.6% won, 88% and 90% fatal.
- The reason: the Sith is scaled to the player's level, so the smuggler's is the weakest Sith (Force Control and choke strength lower).

**What this shows against the brief's expectation:**
- **Alone without area weapons it is near-hopeless at every gap,** as expected. Against an Inquisitor at a matched level, 79% of fights end in a fatal hold.
- **At a matched fighting level a non-Force fighter is already near-hopeless before any Force is used.** The control (the same Sith with no Force) wins 0-4%: the blaster against the blade (saber deflection, the form matchups) is the existing duel engine's, untouched here. So "a real chance" can only show where the blade fight itself is winnable: Sith 20 below.
  - There a partner roughly doubles the odds against every kind of Sith.
  - Against Warriors at a matched level, a partner takes 5% to 19-23% (the control is 0%). The proud Warrior's late Force gives openings when its holds are broken.
- **Area weapons** break more holds (thermal detonator 66-73% an attempt, against a blaster's 48-64% alone). They barely move wins, because two detonators run out and the Inquisitor simply chokes again.
- **Willpower and Tactics** move the break rate a good deal (blaster against Inquisitors alone: 48.3% low, 55.0% mid, 64.4% high; detonator 66.2 to 72.6%; against Warriors 55.2 to 69.7%). They barely move wins, for the same reason: a broken hold is followed by the next choke.
- **The exploitable constraint** is the one lever that wins at a matched level: 70-90%.

**Holds** (taken, then who broke them, then how many killed):

| Sith and setup | taken | broken by the victim | by a partner | fatal | fatal on the hold's first exchange |
|---|---|---|---|---|---|
| Inquisitor, alone | 3,728 | 68.7% | | 27.6% | 476 |
| Inquisitor, partner | 4,153 | 21.2% | 52.8% | 21.9% | 641 |
| Warrior, alone | 1,509 | 90.4% | | 6.6% | 46 |
| Warrior, partner | 1,973 | 26.8% | 67.3% | 3.8% | 52 |
| acolytes | 0 | | | | |

- Acolytes know no choke or lightning (D-724 A1's curricula), so they never take a hold.
- "Fatal on the first exchange" is the choke or lightning action itself finishing a victim already worn down.

**Break rate a held exchange, by means:**
- **Alone, against an Inquisitor** (Willpower and Tactics low / mid / high): blaster 48.3 / 55.0 / 64.4%; thermal detonator 66.2 / 68.0 / 72.6%.
- **Alone, against a Warrior:** blaster 55.2 / 67.8 / 69.7%; thermal detonator 66.7 / 71.6 / 78.8%.
- **The partner's own attack:** blaster 49.2% (Inquisitor) and 56.3% (Warrior); thermal detonator 66.4% and 67.6%.
- **Jetpack rows** (blaster against Inquisitors, all flyers): 34.0%.
- **Blaster stops.** Every blaster number includes the shots a Force Control 50+ user stopped; at a matched level few of these Sith reach 50.

**Jetpack recovery** (a bounty hunter with a lit Z-6, thrust +5; each Sith Push or Pull on the player):

| Flying skill | pusher under 50 | pusher 50-70 | pusher 70+ |
|---|---|---|---|
| 45 | 298 pushes, no attempt (not skilled enough) | 52, none | 7, none |
| 65 | 268 pushes: 247 attempted, 197 rode it out (79.8%); 21 overpowered | 57: 4 attempted, all succeeded; 53 overpowered | 14, all overpowered |
| 85 | 292: all attempted, 243 succeeded (83.2%) | 43: 13 attempted, 11 succeeded (84.6%); 30 overpowered | none |

## 8. The existing rows (Jedi players)

**Combat sweep against my baseline at HEAD (03defed),** the same seeds, both runs today:
- **Every duel row is identical** (0 of 244 duel rows changed).
- **The D-268 withdrawal share is identical:** 88 of 319 won (27.6%).
- **Balanced, aggressive and aimed minion rows are identical.**
- **Only rows that Push changed** (mixed, heavyForce, the wave rows): 114 of 489 rows.
  - The cause: minions no longer dodge a Push (item 2). In the baseline, minions dodged a Push 124,965 times across the squad rows, stopping 14.3%; that tally is gone.
  - The D-158 rates rows (n 300): mean +0.05 points, from -6.3 (Knight 50 against 4 droidekas, heavyForce: 91.3 to 85.0) to +3.3. Every Push now lands and throws a droideka back out of blade reach to shoot.
  - The per-config minion rows (n 8-40): mean -0.17, from -15.0 to +17.5, which is noise at those sizes.
- **Willpower** never resisted physical Force for anyone, before or after (only mind powers). The duel rows' only possible change was a non-Force user's dodge, and the duel opponents are all Force users.

## Open for Jared

1. **The matched-level base.** At a matched fighting level a non-Force blaster fighter wins 0-4% against a Sith with no Force at all. That is the existing duel engine (saber deflection, the form matchups), not this brief. If a "real chance" at a matched level is wanted, it is a duel-engine question, not a hold number.
2. **The Inquisitors' re-choke.** Breaks rise with Willpower and Tactics as they should, but each broken hold is soon followed by another (reliance about 0.8 against a soldier). To give a held fighter more room, the levers are mine and invented:
   - the choke's harm (a quarter of maximum Vitality an exchange, x effort: a heavy choke takes half);
   - how long a broken hold leaves the user open.
   Neither was tuned; both are only my starting values.
3. **The constraint** wins 70-90% against these level-matched Sith. It is one gambit a fight (my reading; the first build allowed repeats and won 93-100%). The +6 is the brief's "about" value; keep or lower it?
4. **Partner sources.**
   - In play the partner is the first ally present (the master or a mission companion), its own weapon and archetype means.
   - The minion kits are invented: Mandalorians a flamethrower and a twin-thruster pack (lit, airborne out of blade reach); bounty hunters and elite troopers a thermal detonator; soldiers and line troopers a grenade.
5. **Not built.** "Specific NPCs present" as a constraint source (an NPC record field) needs a first NPC that wants it.
6. **The missing report.** `docs-v2/reports/m9-playtest9.md` was not in the repo.
