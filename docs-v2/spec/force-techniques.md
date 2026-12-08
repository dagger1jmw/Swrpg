# Force techniques: disciplines, steps and applications (m9-force-rework)

Jared, 3 Dec 2026. Decisions: D-709, D-710 (m9-force-rework2: Jedi Force Output, the known-technique rate, the Knight's technique block, the inventory's applications). Answers `docs-v2/reports/m9-force-audit.md`. Data: `src/data/forceTechniques.ts`. Math: `src/engine/forceTechniques.ts`. Selectors: `src/features/progression/selectors.ts` (Force techniques block). Tests: `tests/m9/forceTechniques.test.ts`, `tests/m9/forceRework2.test.ts`.

Every number below is invented, to tune. The targets come from the audit's findings; the tests pin the rules, not the numbers.

## 1. The model in one paragraph

The core stats (Force Control, Force Output, Force Sense, Willpower) train as before. Six **disciplines** are derived from them; nothing trains a discipline directly. A **technique** is learned in **steps** by practice hours. Its strength is the discipline level times the step factor, so every known technique rises when the core stats rise. An **application** has no training of its own: it needs its base technique known and the base's discipline at a threshold. **Separate techniques** have their own steps on their own discipline and are mostly locked. The 16 Force ability skills stay in the skill list (combat, canon sheets and prompts read them), but they hold no XP: each one's level is its technique's strength, or its application's base strength once the application is open.

## 2. Disciplines (section A)

| Discipline | Level |
|---|---|
| Telekinesis | 0.6 Force Control + 0.4 Force Output |
| Self (body and self-control) | 0.8 Force Control + 0.2 Force Output |
| Healing | 0.6 Force Control + 0.4 Force Sense |
| Sense | Force Sense |
| Mind | 0.6 Force Sense + 0.4 Willpower |
| Energy | 0.6 Force Output + 0.4 Force Control |

The core stats are read as the selectors give them, with the count's ceiling (D-704) applied.

## 3. Steps (section B)

| Step | Strength factor | Hours to reach it (Basic) |
|---|---|---|
| learning | 0 (cannot be used) | 0 |
| known | 0.6 | 40 |
| practised | 0.8 | 200 |
| mastered | 1.0 | 800 |
| specialist | rises smoothly from 1.0 to 1.1 | a further 1,600 h past mastered |

- **Tier multiplier on the hours:** Basic x1, Moderate x1.5, Complex x2, Advanced x4 (the catalog tiers).
- **Steps are discrete** below mastered, as the brief sets. The specialist step is smooth. A smooth curve through all the steps is possible if wanted (CLAUDE.md rule 7); it is not proposed here.
- **Sources** (hours count at this rate):
  - a teacher (master, Temple instructors, Academy) x1.0, always;
  - a technique already known, practised without a teacher (alone, or from a holocron or text) x0.8 (D-710);
  - learning a new technique: from a holocron or text x0.7; alone x0.3.
- **Starting a technique** (any hours while still "learning") needs a source that may teach it:
  - Self-discovery opens Basic techniques only.
  - A rare technique needs a teacher or record that has it.
  - Sith sorcery needs Sith texts, holocrons or a Sith teacher.
  - A tradition technique needs that tradition.
  - A forbidden one is never found alone.
- **Practising a known technique** may be done from any source: a teacher x1.0, anything else x0.8 (Jared, 3 Dec 2026; D-710). The x0.3 self rate is only for learning a new technique with no source. A holocron's x0.7 is for learning from it; practising a known technique from one counts x0.8, as alone does (a record is never worse than none).
- **Use in play** counts as practice: 0.25 h per Force use in a fight, to the use's technique (no source rate). An application's use count also grows (first-use penalty, §5).
- **The Order's rules on powers** (D-346, D-436) still apply:
  - An ability's drill keeps its verdict.
  - Technique practice takes the verdict of the technique's own ability skill.
  - Technique practice of a dark technique with no ability skill is refused by an Order teacher.

## 4. In play

- **Activity:** `techniquePractice` ("Force technique practice"). It practises the named technique (`techniqueId`, or a technique id in `skillId`), else the practice plan. Force Control trains with it as with the levitation drill.
- **The ability drills** (push/pull drills, Barrier hold, Speed intervals, ...) practise their ability's technique and credit the ability no XP. Their secondaries train as before.
- **The push/pull drill's** old "Telekinesis 10" gate is replaced by the technique rules.
- **The levitation drill** without a named skill trains Force Control. Naming Telekinesis practises Move Object.
- **The dev sandbox's `/set <ability> <level>`** pins the technique at that exact strength (test campaigns only).

## 5. Applications (section C)

- **No training of their own.** An application is open when its base is known and the base's discipline is at its threshold. Its level is the base's strength.
- **First-use penalty:** -2 on its roll, fading smoothly to 0 over 5 uses.
- **Seeded familiarity (D-711).** A character created with years of practice knows the ordinary applications of its known bases. At creation, every open application of a known base starts with its first-use penalty gone (its use count at 5). The same rule applies to the player, the sweep's scripted player and generated NPCs.
  - **Exceptions keep the penalty until first used in play** (amended by D-712: a Sith starts familiar with the dark uses on people):
    - for a character with no dark side history (until the alignment system exists, that means not on the Sith path): every dark-side application, Lightning's variants included, and the dark-side uses on people: Force Choke, Force Crush, Force Kill, Force Wound, Heart Stun, Force Corrupt, Mind Control, Consume Essence (D-713), Mind Probe, Force Fear (Force Scream and Inflict Pain are dark-side applications). A Sith starts past the penalty on those its threshold opens;
    - for everyone: any rare, taught-only or tradition-locked application, plus Saber Barrier and Telekinetic Lightsaber Combat.
  - Lore check: Mace Windu never practised crush, so a Jedi takes the penalty on Force Crush the first time.
  - Old saves (v5) get the same seeding when converted.
- **Force cost** by tier (10 / 15 / 25 / 40, catalog §3). Scale classes raise it when the M6 catalog integration wires costs.
- **Deeds follow the use:**
  - A choke, crush or wound on a person is dark.
  - A grip on an object is neutral.
  - Generated Jedi NPCs never take a dark use. The player may make one (the deed is theirs).
  - The alignment system does not exist yet, so the deed is tagged in the data only (open question 6).
  - Amended by D-719 (m9-playtest8 item 15): a fight's first dark-side use on a person (not a droid) records a dark deed (`darkDeedRecorded`, counted on the ranks slice): a dark-on-person or dark application, or a dark technique (Lightning). One a fight. A Jedi loses 10 Order standing for it (invented; `DARK_DEED`). The dark side's own pressure still waits for alignment. A non-Force victim gets no resistance roll (the lore: Vader's officers).
- **Protection Bubble** needs stillness. Its threshold (50) is above Barrier's (12). The shields and Force resistance in play: section 5a (D-716).
- **Tutaminis:** absorbing energy, then dissipating it, transforming it, or channelling it into the user's own powers (Plagueis turning blaster fire into lightning; Corran Horn feeding it into his telekinesis). Redirecting energy back out is Deflection, a Push application.
- **Electric Judgment** opens only when taught (`appsTaught`).
- **Combat Force actions:**
  - Push, Lightning and Mind Trick roll their base technique.
  - Choke, Throw, Saber Throw and Saber Recall are applications: their base's strength once open, with the first-use penalty.
  - Every roll names its terms (D-708), e.g. "Push: Telekinesis 62 x practised 0.8".
  - **Applications by name (D-719, m9-playtest8 item 3).** The player's words naming an application (`COMBAT_APPLICATIONS`: Force Wave, Blast, Burst, Wind, Shockwave, Repulse, Bellow, Punch, Kick, Scream, Destruction on Push; Force Crush and Wound on Choke; Force Shock, Chain Lightning and Lightning Stream on Lightning; Force Throw) roll as that application: the base's strength once it is open, its first-use penalty and use count, its name on the roll. Not open: the reason ("your Telekinesis 28.0 is below the Force Wave's threshold 35"), never the plain base action.
  - **Area applications (D-720, m9-playtest8b ruling 7b; amends D-719's "no area effect yet").** Force Wave, Blast, Burst, Wind, Bellow, Shockwave, Scream, Repulse, Destruction and Chain Lightning (`AREA_APPLICATIONS`) reach every engaged foe in a fight with more than one (a squad: the group). Each foe rolls its own resistance or dodge against the user's roll. A Push-family wave throws each foe it beats: an impact (severity 1; Repulse and Destruction 2), on top of the Push's opening on the current target; Chain Lightning strikes each with the Lightning's damage. The Force cost is the action's load x (1 + 0.3 x each engaged foe past the first, counted to 6) (`AREA_COST`, invented, to tune). In a one-on-one duel they act on the one foe as before. Every other application by name is still its base action on the target.
  - **The first-use fade counts the fight's own uses (D-719, item 14):** the penalty reads the stored count plus this fight's uses, so it steps down with each use (-2, -1.6, -1.2 ...).
  - **Throwables (D-719, item 3):** a fight whose terrain has none takes its place's own (furniture in a building, room, station or ship; crates in a city or district; loose rock outdoors), objects only, drawn from the fight's own seed. An object the player's words name that the fight never counted is there once, when nothing else is left to throw (D-199 otherwise).

## 5a. Shields and Force resistance (D-716, D-717, D-718)

Barrier and Protection Bubble are Push applications; Force Resistance is a Control Pain application (moved from Tutaminis). The numbers live in `src/data/forceDefense.config.ts` (all invented, to tune); the rules in `src/engine/forceDefense.ts`.

- **Strength.** Shield strength = the Push technique's strength (Telekinesis x the Push step factor) less 10 x the application's first-use penalty while it is unfamiliar.
- **The reflex (two rolls, D-708 terms named).**
  - Automatic from barrier strength 25 and bubble strength 50; below that the power can only be raised on purpose.
  - **What it answers (D-717).** A Jedi's first answer to a blade, a bolt or a thrown object is the lightsaber or the body; the reflex is for what those can't handle, and for Force attacks. It fires on: any Force attack (Push and every Push application, lightning and its variants); blaster or slug fire only past what the blade can deflect (m9-padawan-solo part 2, D-740, replacing the 4-bolt volley: the shots aimed at the character this exchange, each shooter's weapon's shots (a repeater 4) x its angle (front 1, flank 2, behind 3; front fire x0.5 while in cover) x the share of fire on the character (split with allies at their side; about 0.35 in a battle unless singled out), against the blade's capacity formFactor x (2 + 0.16 x the effective form level): about 10 for a Knight, about 20 for a Shien or Soresu master, none without a lightsaber in hand; a landed bolt is an overflow bolt with the chance overflow / shots, and only such a bolt meets the reflex, at its normal load); explosions and blasts, grenades included; mass projectiles and debris (a rockslide, a collapse, shrapnel, Ballistakinesis); and the bubble's falls and vacuum. It never fires on a melee or lightsaber strike from the fighter one is crossing blades with, on a single blaster bolt (the lightsaber deflects and redirects, the existing deflection rules: the exchange roll), or on a single thrown object (below).
  - At most one reflex attempt per fighter per exchange.
  - Against a Force attack the barrier is tried first; Force Control resistance (and a saber's catch of lightning) applies to whatever gets through.
  - Not when surprised-and-acting, not while already using the Force this exchange (unless a readied order applies), not with the reflex switched off, not in spars or a Force-null bubble, and only while the Force meter is within 1.0.
  - Reaction: d20 + strength / 10 + Force Sense x 0.25 / 10 + precognition's warning 2 (if it fired) - surprise 6, against the threat's speed (lightning 15, blaster and projectile 14, saber and explosion 13, melee 12, Push and debris 11, thrown 9, fall and vacuum 8; bubble +3). A natural 1 fails.
  - Hold: shield strength against the attack's power (a Force attack's technique strength; a weapon's base damage x 1.25; a hazard's D x 2); ties hold. Held = absorbed. Lost = torn through: a strike lands one quality step lower, lightning or a thrown object at x0.5, a Push still lands.
  - Cost: load 0.3 (barrier) or 0.5 (bubble) per attempt, win or lose. The Tactics card's "Reflex barrier" toggle turns it off.
  - Practice: each reflex use is 0.25 h of Push and one use of the application.
- **Raised barrier.** The turn's action; already up (no reaction roll). The holder defends and moves but does not attack; any attacking action drops it. Takes 1 + strength / 20 ordinary hits (a lightsaber, lightning, a heavy weapon or an explosion counts 2); collapses when spent. Raised on purpose (or readied), it stops anything it can, lightsaber strikes included (D-717 keeps this). Load 0.2 an exchange (+0.1 on another). Stops bolts, projectiles, thrown objects, debris, blasts and explosions (grenades included; D-719) and sound, lightsaber strikes, Push and lightning; never a choke. Free outside combat from strength 40.
  - On an ally or on a foe ("hold back": a contest, +2 opening).
  - Force Suppression or Force Breach collapses it as a contest.
- **Protection bubble.** Personal: the user's body and at most one more person, never a group shield. Takes 2 + strength / 15 hits; stops everything a barrier does plus vacuum and falls; a blade or blow striking it costs the striker 2 Vitality. Raising it takes stillness and the exchange; holding it the user only defends and cannot move. Load 0.5 an exchange. Below strength 35 it holds one exchange. Reflex from strength 50, at +3 difficulty.
  - **The trap:** from bubble strength 60 (anyone with the bubble; normal first-use rules), a contest of bubble strength - 3 against the target's Force Control (Agility for a non-Force user). The trapped foe's shots rebound on them as a graze; they break out by wearing it down (pounding it each exchange) or with Force Breach.
- **Standing orders.** "I raise a barrier when I sense lightning coming": from barrier (or bubble) strength 50, the order fires once on that trigger with no reaction roll, and the player gives up the exchange's attack. Below 50 it is refused with the reason.
- **A single large thrown object (D-717, D-718).** A boulder, a tree, a crate or a thrown saber meets no barrier. Cover still blocks a thrown object first. The first answer is the better of a lightsaber cut or parry (the form level, saber in hand) and a dodge (Agility). If that fails and the defender can use the Force (and isn't already acting with it this exchange), a Force catch (Move Object strength) gets a second chance: against the throw's roll for a thrown object, against the thrower's control roll for a thrown saber. Both rolls are shown with their terms named (D-708). A thrown saber stopped by the catch is wrenched from its arc and drops.
- **Story hazards.** A narrated explosion, collapse, fall or blast (`hazardResolved`, terrain hazards) rolls the same reflex (an explosion or grenade reaches the barrier's reflex as debris does, D-719); a hold stops the wound, a tear-through halves it, and the line goes in the RESOLVED block.
- **Force resistance.**
  - Passive: the resistance roll is Force Control alone (Barrier and Absorb no longer stand in for it).
  - The aura: a Control Pain use (the Force Resistance application, threshold 35), +3 to resistance against physical and mental powers, personal only, load 0.3 an exchange.
  - Immunity: from Force Control 90 (80 for a Jedi Sentinel), mind and status powers fail outright unless the user's technique strength in them is at or above the target's Force Control. Push, choke and lightning stay contests.
  - Dark side objects and places: Force Control removes a share of a carried Sith artifact's or a dark place's multiplier above 1, rising smoothly from 0 at Force Control 40 to 0.6 at 100 (engine only until the alignment system exists).
  - Alignment neutral (D-342).
- **Later:** shared war-shields held by several Jedi (Wall of Light's company).

## 5b. NPCs use the Force in fights (D-724)

The rules live in `src/engine/npcForce.ts`; every number in `src/data/npcForce.config.ts` ("about" values, to tune only on Jared's word). Named NPC Force users in real fights carry a kit (their powers' strengths and steps, reliance, discipline, temperament, closer, CI); minions carry none and never use the Force; nobody does in a spar.

- **The choice.** Each exchange an NPC Force user takes a blade exchange (the default), a Force action, a Force move (closing with Force Speed or a leap; Speed out of blade reach when losing engaged) or, for the Sith, the tactical withdrawal (D-263, D-268). A Force action is its own record, resolved by the player's rules (contests, costs, backlash, defences; every term named), then an exchange in which the NPC only defends; a held NPC shield is defend-only too.
- **Reliance** sets the base chance (D-725 targets, Force actions per 10 exchanges in exchanges 1-10 of a matched duel: Inquisitor about 3, Warrior and Consular about 2, Sentinel about 1.5, Guardian about 1, acolytes and Padawans about 1; a canon figure's from its sheet, its listed powers favoured), falling with load (full below 30%, half at 60%) and raised when the situation calls for the Force.
- **Situations.** At short or medium: Push, Pull, the saber throw, lightning, a Force throw, closing. Engaged and losing: a Push to break contact, or Speed. Against a shooter at range: close, or a barrier. The foe spamming Force powers: a barrier; Breach on a held shield. Mind powers aimed at it: the aura. Badly hurt: Heal Self out of blade reach, or the withdrawal (Sith).
- **Restrictions.** At most one Force action an exchange; the same technique twice running less likely. Jedi never choke, crush or use the dark side on people; lightning only as Electric Judgment when taught. The Sith use everything they know.
- **Pacing.** Voluntary use stops at the discipline's point (Master 70%, Knight or Lord 75%, Padawan or acolyte 85%; calm or disciplined keep 5% more, reckless or Marauder 10% less). Past it only emergencies, up to 1.0: a barrier against a lethal Force attack, an escape Push, a heal to stay up. Only a reckless or enraged Sith goes past 1.0 ("draws deeper than she should"). Held shields drop when their threat passes. Mastered and practised techniques are preferred; a threshold only just met is rare; a power the foe stopped twice is used less; heavy effort only at low load or when the moment is decisive. Backlash as the player's; then no more Force that fight.
- **The closer** (about 1 in 12 generated Sith, mostly Marauder Warriors; about 1 in 40 Jedi, reckless Guardians only): at about 60% load it goes all in (reliance rising, its strongest techniques, heavy, headroom ignored); a Warrior or Guardian shifts into its most aggressive known form (D-708's cost), else the aggressive stance; at 1.0 with the foe standing it is spent (no Force, −2 on the blade for 3 exchanges; a Sith withdraws).
- **The Marauder** is a rage-driven temperament of the Warrior, not a rank: Juyo or Ataru, less headroom, likelier to be a closer.
- **Combat integration (A2):** an NPC carries the CI a player of its rank and assumed standing carries (Padawan 10, Knight or Master 20), one value for both of the player's tracks (D-725). The player carries the same as a floor (progression-numbers §8).
- **Tutaminis (A4, E):** against lightning and Chain Lightning, the player's and NPCs' alike: strength against the attack's power; absorbed, or let through at half. The load is for the power the strength does not cover; it never lowers load. Dissipating is the default; transforming gives +2 on the next Force action.
- **Heal Self (A3):** about a heavy Push's load per severity step healed.
- **Flat costs (A5):** Speed and Jump moves, precognition and shatterpoint go through the backlash check.
- **Allies.** A hold's NPC uses the same policy; an ally beside the player who knows Barrier may put one over the player against a Force attack or a bolt past the blade (D-740).
- **Display.** The log names each NPC Force action's terms, its reason and its load; the Tactics card shows a sensing player each NPC's state (drawing on the Force, straining, drawing deeper, going all in, spent) and its form switches; the narrator gets them in RESOLVED.

## 5c. Against non-Force fighters (D-730)

The rules live in `src/engine/forceHold.ts` (holds, interrupts, the jetpack, the scene constraint) and `src/engine/npcForce.ts` (the Sith's choices); every number in `src/data/mundane.config.ts` ("about" values to tune on Jared's word, the rest marked invented). Legends basis: Boba Fett against Vader; SW_Force_Powers_Part2a F2, F7 ("any break in concentration frees the target"; shooting or pushing the user, leaping away, Fett's jetpack). A non-Force fighter is one with no Force resistance, no NPC kit and no Force defences.

- **Reads need the Force.** Only a reader with Force Sense (a Force user's, 20+) adapts to a Force pattern (a Force action and what it sets up, a move by Force Speed or a leap); anyone reads the physical patterns (blade, footwork, fire). A plain move is "advances" or "backing off", never a "Force move".
- **No resistance without the Force.** A non-Force target gets no roll against a choke, a grip, lightning, a Push or a Pull: only line of sight, cover and range avoid them. It still dodges a thrown object or a thrown saber. Willpower resists only mind powers.
- **Holds.** A landed choke or lightning on a non-Force fighter is held exchange after exchange (a choke's first exchange is the action: its opening and first harm). Each held exchange is the whole exchange: (1) each partner attacks the user (an ally beside the held player; the victim's group-mates when the player holds); a hit, a blast or fire in its position forces it to defend and the hold breaks; (2) the victim tries to break the user's concentration: d20 + Willpower / 10 + the means' interrupt value against d20 + the user's Force Control / 10; a success ends the hold and leaves the user open (it loses its next attack, as a Wave knockdown); (3) else the harm (a choke a share of maximum Vitality, the throat wounded past it; lightning its hit again; a capturing holder Vitality only, D-262) and the user's sustain load. The user lets go at its stopping point (NPCs, D-724) or the Force limit (the player); any action of the player's but fighting on lets its own hold go.
- **Interrupt values** (about): area weapons that force a move +4 (a thermal detonator, a grenade, a flamethrower, a rocket); a blaster +2, which a user with Force Control 50+ may stop by blade or hand while holding (a roll; stopped = no interrupt); a feint +0; a jetpack burst while choked +0, risking a minor wound. A thermal detonator or a grenade is spent. The player's means come from what they carry; NPCs' by archetype or minion kind.
- **The jetpack** (Push and Pull only): already lit and airborne (lighting it in response is too late); a very skilled flyer (no jetpack skill: the mean of Agility and Tactics, 60+); d20 + skill / 10 + the model's thrust against d20 + the Push's power / 10; success: one band less, not knocked down, no impact wound. Never against one that overpowers the thrust (power / 10 at least 4 over it, or a heavy or all-out Push from a user of 60+), a choke, lightning or a grip. Thrust by model: twin-thruster (Mandalorian) +6, Z-6 +5, JT-12 +4, rocket pack +2. A setting on the panel (no exchange).
- **The scene constraint** (the casket rule), uncommon: something an NPC Force user must protect (cargo, a captive needed alive, cover), from the narrator's words (combatStarted `constraint`, refused unless a named Force user is among the foes and the words read as one of the three), a mission stage's own (a rescue's captives, an escort's charge: only with a named Force user among that fight's foes) or a named NPC's scene. While it holds the NPC strikes no reckless blows (no heavy effort, no all-in switch) and uses no lightning, Force throw or saber throw. A non-Force fighter can exploit it once a fight (Fett's gambit): Tactics + 6 against the NPC's Force Control, as an action or as the held victim's means; success makes the NPC break off to save it (out of the fight); a failure leaves it guarding.
- **The Sith's choices** against a non-Force foe: Inquisitors lean on the Force (reliance x2, at most 0.9), favouring what a soldier cannot counter (a choke, lightning, a hard Push) x2 over the rest x0.5. Warriors and acolytes: about 75% blade pride (the blade until pressed: pressure builds each exchange the track is against them or they are badly hurt, twice as fast against a group; a hold broken or a constraint exploited presses them at once), the rest Force first (as an Inquisitor), the composed temperaments and higher Force Control more often. The load pacing applies throughout.
- **Both directions.** The player's choke or lightning on a soldier holds by the same rules; the soldier and its group-mates interrupt with their own means. Jedi are unchanged: their Force use on people is the counterable kind.
- **Display.** Held, the panel shows "Break their concentration" with each means and its value; holding, the hold's state; a constraint, its line and the exploit button. A kept hold with nothing new is a quiet beat (no AI call); taken, broken, let go or wounding is narrated. The log names every term; RESOLVED says when a hold is broken and how, a hold still on, and when a constraint stopped an attack.

## 6. The curriculum (section E)

- **The share:** the Initiate and Padawan Force blocks (and the Sith acolyte and apprentice rows) give 25% of their hours to curriculum techniques, taught at x1.0.
- **Initiates (and acolytes)** take the techniques marked Initiate. **Padawans (and apprentices)** take the whole list. The routine card names the rest for an Initiate as "Taught from Padawan" (D-719, m9-playtest8 item 16: they stood on the Initiate's practice line for three years).
- **The core stats keep their full XP from the block** (ruled, Jared, 3 Dec 2026; D-710): practising a technique also exercises the core stats it reads, so the same hours count for both. `ORDER_SHARE_CUTS_CORE` stays false.
- **Jedi by Knighthood:**
  - Initiate: Move Object 2, Push 1.5, Jump 1, Life Sense 1.
  - Padawan: Pull, Grip (objects), Speed, Enhance Attribute, Control Pain, Precognition, Mind trick, Heal Self, 1 each.
  - Barrier is a Push application, so it opens as soon as Push is known (the Initiates learn it).
- **Sith academies:**
  - Initiate: Move Object 1.5, Push 1.5, Jump 1.
  - Padawan: Grip 1.5, Lightning 1 (once Force Output reaches 20), Speed 1, Enhance Attribute 1.
  - Move Object is added to the brief's list and kept (Jared, D-710: thrown objects and the saber throw, Vader's style).
- **Archetype weights** (a multiplier per discipline, plus extra techniques):

| Archetype | Discipline multipliers | Extra techniques |
|---|---|---|
| Guardian | Self x2, Telekinesis x2 | none |
| Consular | Mind x2, Healing x2 | Heal Others, Tutaminis |
| Sentinel | Sense x2 | Magnify Senses |
| Warrior | Self x2, Telekinesis x2 | none |
| Inquisitor | Energy x3, Mind x2 | Mind Trick |

- **The player's practice plan** (`techniquePlanSet`; the routine card) replaces the curriculum's weights for the Order share and for technique practice. An empty plan returns to the curriculum.
- **Creation and NPC generation** integrate the same share over the Initiate and Padawan years (closed form, 300 training days a year).
- **The Knight's technique block** (D-710; invented): from Knighthood on (Knight, Master, Sith Lord), the first `KNIGHT_TECHNIQUE_HOURS` (1 h) of each training day's Force work (the routine's Force Control, Force Sense and Force Output sessions) also counts as practice of the techniques already known, x0.8 without a teacher. The scheduler marks those hours on the day's plan; the session's core-stat XP is unchanged (the same hours count for both). The split is the archetype's curriculum weights over the known techniques (one known from outside the curriculum at weight 1), or the player's practice plan when set. Ability drills in the fill (the Inquisitor's Lightning, the Consular's Heal Others) practise their own technique as before, now at x0.8. The closed form gives the Knight years the same: min(1 h, the fill's Force-work hours) a day, plus the fill's ability drills, x0.8, over the techniques known at Knighthood.

## 6a. A Jedi's Force Output (D-710)

- No Jedi routine has an Output block, so generated Jedi had Force Output 0 (D-709 finding 2). Raw Force strength is not a dark side trait in Legends.
- **The rule (the D-191 share rule):** every Force Control XP a Jedi gains also gives a share to Force Output, on top (Force Control keeps all of it; no hours move). The closed form takes the same share of Force Control's phase pace, focus included.
- **Shares** (invented; from the brief's example split of the Force blocks, Control 50% / Sense 30% / Output 20%, i.e. Output 0.4 of Control, archetype-weighted): Guardian 0.6, Sentinel 0.4, Consular 0.25 (other Jedi archetypes 0.4). Level is about share^0.571 x Force Control's.
- The discipline weights (section A) are unchanged. The Sith keep their own Output training (the apprentice row's block).

## 7. Old saves and canon (section F)

- **Old saves** (progression v5 to v6): each ability's level converts to the step whose strength is closest to it, never lower. Below mastered that is the lowest step at or above the old level. Between mastered and the specialist top, the hours are set so the strength equals the old level. Past the top, the technique is a full specialist and keeps the old level as a floor. Abilities that share a base keep the higher result.
- **Converted applications** carry no first-use penalty; the other ordinary open applications are seeded as at creation (D-711). The ability skills' XP is removed.
- **Starting ability XP from older callers** converts the same way.
- **Canon sheets:**
  - A listed power keeps its sheet value.
  - An unlisted power the figure's line knows is derived from the sheet's own core stats at "practised" (discipline x 0.8), never under the generator's line (D-494).
  - Kao Cen Darach's Push: 44.9 before, 66.6 after.
  - Vitiate's Choke: 33.6 before, 104.0 after.
- **The Inquisitor** gets Lightning in the academy once its Force Output reaches 20. Its Knight-phase paces are re-measured with Lightning known and drilled (D-710). Generated Inquisitor NPCs keep the Knight Willpower pace their D-499/D-500 lines were calibrated on (`NPC_WILLPOWER_KNIGHT_PACE`), until Jared rules on the new one.

## 8. The family map

Generated from `src/data/forceTechniques.ts`. Format: name, then threshold on the base's discipline; side where it is not neutral; lock where there is one; [the ability skill it carries].

### Telekinesis

**Move Object** (base, basic, neutral; carries `telekinesis`). Applications (12): Force Throw 15; Saber Throw 25; Saber Recall 10; Levitation 25; Floating Meditation 30; Force Whirlwind 50; Ballistakinesis 55; Saber Barrier 70; Telekinetic Lightsaber Combat 65; Force Flight 75; Projectile Guidance 35 (tradition: Ysanna); Sand Levitation 5.

**Push** (base, basic, neutral; carries `forcePush`). Applications (17): Barrier 12 [`forceBarrier`]; Protection Bubble 50 still; Deflection 35; Force Wave 35; Force Blast 30; Projected Fighting 35; Force Burst 45; Force Wind 45; Force Shockwave 55; Force Orb 50; Force Sphere 55; Force Repulse 70; Force Destruction 85 dark; Force Bellow 20; Force Scream 50 dark; Force Punch 25; Force Kick 25.

**Pull** (base, basic, neutral). Applications (2): Force Disarm 20; Force Rend 70 dark.

**Grip** (base, complex, neutral). Applications (12): Force Choke 20 dark on a person [`forceChoke`]; Crush (object) 35; Force Crush 50 dark on a person; Force Wound 45 dark on a person; Force Kill 80 dark; Force Stun 30; Force Slow 25 dark; Force Stasis 55; Stasis Field 80; Heart Stun 75 dark; Crush Opposition 80 dark; Force-stick 25.


### Self

**Speed** (base, moderate, neutral; carries `forceSpeed`). Applications (2): Burst of Speed 15; Force Reflex 40.

**Jump** (base, basic, neutral; carries `forceJump`). Applications (3): Force Leap (combat) 20; Force Somersault 15; Art of Movement 25.

**Enhance Attribute** (base, basic, neutral). Applications (9): Force Valor 40; Remove Fatigue 30; Battlemind 45; Force Enrage 35 dark; Hatred 35 dark; Force Body 75; Alchaka 20; Contort/Escape 20; Short-term Memory Enhancement 25.

**Control Pain** (base, complex, neutral). Applications (9): Breath Control 30; Tapas 30; Reduce Injury 50; Crucitorn 70; Shrug off a Stun 35; Remain Conscious 20; Control Disease 35; Return to Consciousness 40; Force Resistance 35 (moved from Tutaminis, D-716).

**Hibernation Trance** (base, complex, neutral). Applications (6): Altus sopor 12; Force Sustenance 40; Serenity (Trance) 50 light; Palawa Trance 60 (tradition: Followers of Palawa); Restful Sleep in Danger 30; Place in Hibernation Trance 45.

**Force Stealth** (base, complex, neutral). Applications (6): Force Clouding 45; Force Scattering 55; Force Cloak 70; Shadow Armor 65 (tradition: Disciples of Twilight); Quy'Tek Meditation 40; Meditation of Emptiness 50.


### Healing

**Heal Self** (base, complex, light; carries `forceHealSelf`). Applications (4): Detoxify Poison 25 light; Healing Trance 30 light; Parasite Expulsion 40 light (tradition: Korunnai); Revitalization of the Whuffa 70 dark (tradition: Nightsisters).

**Heal Others** (base, complex, light; carries `forceHealOthers`). Applications (12): Cure Disease 40 light; Cleanse Mind 45 light; Voss Healing Ritual 50 light (tradition: Voss Mystics); Force Harmony 70 light; Force Affliction 55 dark; Force Plague 80 dark; Control Another's Pain 20 light; Remove Another's Fatigue 25 light; Detoxify Poison in Another 30 light; Control Another's Disease 35 light; Purification (healing) 55 light; Curato Salva 60 light.


### Sense

**Life Sense** (base, basic, neutral). Applications (12): Sense Force 12; Sense Force Potential 40; Track by the Force 30; Revelation 50 light (tradition: Disciples of Ragnos); Vongsense 60 (rare); Field Detection 45 (tradition: Luka Sene); Life Detection 10; Clear Mind 15; Weather Sense 20; Predict Natural Disaster 50; Life Web 55; Sense of the Veshet 35 (tradition: Nightsisters).

**Magnify Senses** (base, basic, neutral). Applications (10): Force Sight 15; Technometry 50; Darksight 60 dark (tradition: Sorcerers of Rhand); Force Smell 15; Shift Sense 30; Shadow Vision 35; Eyes of the Force 40; Ears of the Chiroptix 30 (tradition: Nightsisters); Poison Sense 25 (tradition: tasar crystal bearers); Hyperthermia 35 (tradition: tasar crystal bearers).

**Precognition** (base, complex, neutral). Applications (6): Battle Precognition 60; Instinctive Astrogation 45; Danger Sense 20; Ayna-seff 50 (tradition: Baran Do); Sense Path 45; Fighting-sight 65 advanced (tradition: Aing-Tii; D-711).

**Farsight** (base, complex, neutral). Applications (4): Farseeing (distance) 50; Locate a Nexus 40; Thoughtful Looking 35; Ice Image 45 (tradition: the Doomed).


### Mind

**Receptive Telepathy** (base, moderate, neutral). Applications (11): Force Empathy 12; Comprehend Speech 25; Mind Probe 50 dark on a person; Animal Bond 20; Force Familiar 40; Life Bond 55; Theran Force-listening 60 (tradition: Theran Listeners); Animal Telepathy 20; Beast Language 30; Truth-sense 35; Merge Senses 45.

**Projective Telepathy** (base, moderate, neutral). Applications (15): Projected Message 15; Inflict Pain 35 dark; Malacia 45; Neural Storm 60 dark; Mind Shard 50; Memory Walk 55 dark; Force Corrupt 75 dark; Waves of Darkness 60 dark; Corruption 55 dark; Inspire 45 light; Force Scribe 55 light (tradition: Fallanassi); Control Web 65 dark (tradition: Nightsisters); Force Call 30; Mind-touch 50; Ion Generation 35 (tradition: tasar crystal bearers).

**Mind Trick** (base, basic, neutral; carries `mindTrick`). Applications (21): Thought Shield 15; Force Blinding 35; Force Persuasion 45; Force Confusion 45; Force Fear 40 dark on a person (Summon fear is this application, D-711); Force Illusion 55; Dopplegänger (projection) 70; Memory Rub 65; Mind Twist 60 dark; Force Horror 65 dark; Force Insanity 75 dark; Mind Control 70 dark; Beast Control 30; Sutta Chwituskak 75 dark; Force Immersion 70 light (tradition: Fallanassi); Masquerade 55 (tradition: Sorcerers of Tund); Dim Other's Senses 30; Mnemotherapy 60; Dreamscape 65; Mesmerism 40 (tradition: Nightsisters); Mirror Illusion 55 (tradition: Fallanassi).


### Energy

**Lightning** (base, complex, dark; carries `forceLightning`). Applications (18): Force Shock 12 dark; Chain Lightning 50 dark; Force Tempest 55 dark; Sith Barrage 50 dark; Lightning Shield 55 dark; Lightning Grenade 60 dark; Sith Seeker 60 dark; Lightning Stream 40 dark; Force Storm (lightning) 80 dark; Force Maelstrom 85 dark; Darkshear 75 dark; Electric Judgment 60 light (taught only) [`electricJudgment`]; Kinetite 70 light (taught only); Lightning Burst 50 dark; Sickening Blast 55 dark; Hassat-durr 65 dark; Lightning Bomb 65 dark; Lightning Storm 70 dark.

**Tutaminis** (base, basic, neutral; carries `forceAbsorb`). Applications (9): Absorb blaster fire 20; Absorb lightning 45; Dissipate energy 25; Transform energy 65; Channel absorbed energy 55; Energy Resistance 30; Force-flash 20; Ionize 45; Electronic Manipulation 65.

**Pyrokinesis** (base, moderate, neutral). Applications (5): Combustion 70; Ignite 15; Wall of Flame 50; Convection 40; Fireball Belch 30 (tradition: Thok).

**Alter Environment** (base, complex, neutral). Applications (9): Cryokinesis 50; Plant Surge 35; Summon Storm 70; Fog and Whirlwind 40; Dark Energy Trap 60 dark; Elemental Shaping 55 (tradition: Shapers of Kro Var); Noise-dampening Bubble 35; Sound Mimicry 40; Adiabatic Shield 45.


### Separate techniques (41)

| Technique | Discipline | Tier | Side | Lock | Ability skill |
|---|---|---|---|---|---|
| Battle Meditation | Mind | advanced | light | rare | `battleMeditation` |
| Force Light | Healing | complex | light | rare |  |
| Force Weapon | Energy | moderate | neutral | rare |  |
| Revitalize | Healing | complex | light | rare | `revitalize` |
| Transfer Force | Healing | complex | light | rare |  |
| Force Vision | Sense | advanced | neutral | rare |  |
| Psychometry | Sense | complex | neutral | rare |  |
| Shatterpoint | Sense | advanced | neutral | rare |  |
| Force-meld | Mind | complex | light | rare |  |
| Force Suppression | Mind | complex | neutral | rare |  |
| Force Breach | Energy | advanced | neutral | rare |  |
| Sever Force | Mind | advanced | light | rare |  |
| Morichro | Self | advanced | light | forbidden | `morichro` |
| Deadly Sight | Energy | advanced | dark | forbidden | `deadlySight` |
| Wall of Light | Healing | advanced | light | rare |  |
| False Light Side Aura | Mind | advanced | dark | sith |  |
| Force Enlightenment | Sense | advanced | light | rare |  |
| Force Bond | Mind | complex | neutral | rare |  |
| Mechu-deru | Energy | complex | dark | rare |  |
| Mind Walking | Sense | advanced | neutral | rare |  |
| Force Ghost | Sense | advanced | light | rare |  |
| Teleportation | Energy | advanced | dark | sith |  |
| Phase | Self | advanced | neutral | rare |  |
| Dimension Shift | Telekinesis | advanced | neutral | rare |  |
| Art of the Small | Self | advanced | neutral | rare |  |
| Fold Space | Telekinesis | advanced | neutral | tradition: Aing-Tii |  |
| Flow-Walking | Sense | advanced | neutral | tradition: Aing-Tii |  |
| Force Drain | Energy | complex | dark | sith | one application: Consume Essence 60, advanced, dark (D-711) |
| Essence Transfer | Mind | advanced | dark | sith |  |
| Midi-chlorian Manipulation | Healing | advanced | dark | sith |  |
| Sith Alchemy | Energy | advanced | dark | sith |  |
| Sith Sorcery workings | Mind | advanced | dark | sith |  |
| Mask | Mind | advanced | dark | sith |  |
| Mechu-deru Vitae | Energy | advanced | dark | sith |  |
| Stygian Art | Mind | advanced | dark | sith |  |
| Force Walk | Mind | advanced | dark | sith |  |
| Supernova | Energy | advanced | dark | sith |  |
| Thought Bomb | Mind | advanced | dark | sith |  |
| Taint | Mind | complex | dark | sith |  |
| Possession | Mind | advanced | dark | sith |  |
| Dark Transfer | Healing | advanced | dark | sith |  |

### Drops (9)

- Force Sense (foundational): the core stat itself (Force Sense), not a technique.
- Purification (crystal): a crafting technique (D-343), not a power.
- Force Imbuing (gear): crafting (Jal Shey), not a power.
- Spirit Ichor: a Nightsister ritual item, not a power.
- Oneness: a story event (a surge past the pool ceiling).
- Force Storm (wormhole): story scale (planets and fleets); a story event.
- Sith necromancy: NPC and story only (D-348).
- Dark Plague: NPC and story only (D-348).
- Ta-Ree powers: out of scope (catalog §5l).

Counts: 23 bases, 215 applications, 41 separate techniques, 9 drops.

D-709 sorted 155 applications from force-catalog-m6 §5-§5l. D-710 compared them with the sorted inventory (`force-power-inventory.md`, 166 application rows): 58 of its rows were missing and are added (thresholds and tiers invented). Of the other inventory rows, 7 are already in the data under another name (Battle sense = Battle Precognition, Daen nosi = Locate a Nexus, Force Track = Track by the Force, Force projection = Dopplegänger (projection), Force storm (weather) = Summon Storm, Injure/Kill = Force Kill, Resist Stun = Shrug off a Stun), and 4 are not applications here: Glowball and Golden flash (Force Light's), Mass Force drain (Force Drain's) and Attune armor (Imbue item's) sit on separate techniques. D-711 (Jared) placed the other three: Consume Essence is an application of Force Drain (the only application on a separate technique), Fighting-sight an application of Precognition, and Summon fear is Mind trick's Force Fear (an alias, like the seven above). The data keeps the catalog's applications the inventory does not list, so the total is above 166.

## 9. Open questions (for Jared)

1. **Deeds.** The alignment system is not built (M6), so dark uses are tagged in the data and not recorded as deeds.
2. **Canon unlisted powers and the Knight block.** A canon figure's unlisted power reads its sheet's core stats at "practised". With the Knight block, the generated line now reaches mastered or specialist by Master age, so a canon Master's unlisted power can sit under a generated peer's (the Inquisitor Lords' Mind Trick, 1-2 points under the line with the NPC Willpower). Option: read the step the figure's own line reaches, never under practised.
3. **The Inquisitor NPCs' Willpower.** The re-measured Knight pace (0.648 -> 1.127) would put the generated line 9 above Darth Acina's sheet (D-500 allows +3). NPCs keep the calibrated pace for now. D-711 traced the rise to fatigue Willpower, not the Lightning drill's weight: D-500's x1.4 made up for a line held low by the refused drill. On the new pace no single multiplier keeps all five figures in the window (reports/m9-force-rework3.md).
4. **Placements:** settled by D-711.
