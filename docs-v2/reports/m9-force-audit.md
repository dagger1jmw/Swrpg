# m9-force-audit: how Force abilities train today

Jared, 3 Dec 2026. Report only: no code or data changes.

Read: `src/data/skills.ts`, `src/engine/synergy.ts`, `src/data/progression.config.ts` (SYNERGY), `src/data/archetypes.ts` (ARCHETYPE_FORCE_ABILITIES), `src/features/character/creation.ts` (the closed form), `src/data/activities.ts` and `src/data/orderRequirements.ts` (the routine's Force drills), `src/features/progression/training.ts`, `src/engine/combatXp.ts`, `src/engine/combatForce.ts`, `src/engine/canonStats.ts`, `docs-v2/spec/force-catalog-m6.md`, D-191, D-333 to D-337, and the canon sheets (`src/data/canon/`, `Docs/SWRPG lore/SW_Characters_*.md`).

## Headline findings

1. **After creation, a player's Force abilities do not grow on the default routine.** No Order block drills an ability: every Order Force block names Force Control (or Sense or Output) as its primary. The only automatic link is Force Control synergy, and its ceiling (0.3 x Force Control) sits below every ability an Order-trained Jedi starts with. Measured on the real day loop: an Average Guardian Knight created at 30 and living the default routine to 70 ends with Telekinesis 43.2, Push 36.6, Speed 33.0, Jump 31.1 and Mind Trick 26.9. Those are exactly the values at creation, to the decimal. Over the same 40 years Force Control rises from 49.0 to 75.4.
2. **The D-191 share rule exists only in the closed form.** It is the one mechanism that ties ability strength to a core stat: ability ≈ share^(1/1.75) x Force Control. Creation and NPC generation apply it, and nothing applies it afterwards. A generated Guardian Master of 70 has Telekinesis 61.4. The player who started at 30 and lived to 70 has 43.2.
3. **Drilling an ability yourself is a career-length job.** With Temple instructors, 2 h a day and starting at 25, one ability takes about 3,100 h (4.8 years) to reach 20, 10,500 h (16 years) to 40, 16,850 h (26 years) to 60 and 22,700 h (35 years) to 80. Every ability gives the same numbers: they share one XP curve and drill ladder, and the difficulty tier plays no part. Training the parent alongside saves about 10–15% up to 20 and nothing past 40.
4. **There is no way to learn a new ability in play.** Every ability drill needs the ability already known (level 1+). No teaching event or "first lesson" exists. A Guardian can never pick up Barrier, Tutaminis or Battle Meditation. Use in play pays 0.1 XP per Force use before modifiers, against about 2,300 XP for level 20.
5. **Fighting kits are thin.** At 30, every archetype has at least one of its own combat powers below 30. Barrier, Tutaminis (Force Absorb), Battle Meditation and Lightning are missing from every routine kit except the Consular's Barrier, which sits at 28–31 from age 30 to 70. Valor, Pull, Precognition, Battle Precognition and Saber Throw are not abilities at all. The Sith Inquisitor's archetype weights list Lightning at 0.9, yet the closed form gives it Lightning 0 at every age. The Consular's Force Heal (Others) 0.8 weight goes the same way.
6. **Canon sheets keep the routine's Telekinesis-to-Push ratio but have far more powers, and their other powers sit higher.** Median ability-to-Force Control ratios on the 41 game sheets: Telekinesis 0.93 (routine 0.88), Push 0.73 (routine 0.75), Barrier 0.89, Lightning 0.93, Battle Meditation 0.98, Speed 0.78, Mind Trick 0.83 (routine 0.55–0.71). An ability a sheet leaves out comes from the plain average archetype line, not from the sheet's Force Control. Kao Cen Darach, the Grand Master with Force Control 84, plays with Push 44.9. Malgus (Force Control 88) has Speed 26.2. Vitiate (Force Control 130) has Choke 33.6.
7. **The M6 catalog lists about 196 powers in 11 families (about 200 counting the six lightning tiers singly). The game has 16.** Bringing a usual Jedi Master kit of 15 powers to 60 from scratch, trained like today's abilities, takes about 250,000 h. That is roughly 140 years of a Knight's entire 1,800 h training year.
8. **Force Sense and Force Output feed no ability.** The Force Sense synergy link points at "sensory" abilities, and none is flagged sensory. Force Output has no link at all. It sets Lightning's damage, not any ability's level.

---

## 1. Every Force ability in the game now

16 abilities (`skills.ts`). All have category `force` (technique age row, technique rust row, Force talent domain).

| Ability | Parent | Synergy in (coef / ceiling) | Synergy out | Drill (unlock) | Order-trained share (D-191) | Combat action |
| --- | --- | --- | --- | --- | --- | --- |
| Telekinesis | none | Force Control 0.03 / 0.3; Push (sub-ability) 0.15 / 0.8 | to Push 0.10 / 0.5 | levitation drill with Telekinesis named (always); push/pull drill option | all five archetypes 0.8 | throw, saber throw, recall |
| Force Push | Telekinesis | Force Control; Telekinesis (parent) 0.10 / 0.5 | to Telekinesis 0.15 / 0.8 | push/pull drills (Telekinesis 10) | all five 0.6 | push |
| Force Barrier | none | Force Control | none | Barrier hold (known) | Consular 0.45 | none (narrated) |
| Force Speed | none (body ability) | Force Control | none | Speed intervals (known) | Guardian 0.5, Sentinel 0.35, Sith Warrior 0.5 | body boost |
| Force Jump | none (body ability) | Force Control | none | Jump practice (known) | Jedi 0.45, Sith 0.45 | body boost |
| Mind Trick | none | Force Control | none | Mind Trick concentration (known) | Guardian 0.35, Consular 0.55, Sentinel 0.55, Inquisitor 0.45 | mind trick |
| Force Absorb (= Tutaminis, D-341) | none | Force Control | none | Absorb channeling (known) | none | none |
| Battle Meditation | none | Force Control | none | Battle Meditation focus (known) | none | none |
| Force Lightning | none (dark) | Force Control | none | Lightning control (known; Order teachers refuse) | none (Inquisitor weight 0.9 is unused by the closed form) | lightning (damage ∝ Force Output) |
| Force Choke | none (dark) | Force Control | none | Choke control (known) | Sith 0.5 | choke |
| Force Heal (Self) | none | Force Control | none | generic ability drill (known) | none | none |
| Force Heal (Others) | none | Force Control | none | generic ability drill (known) | none (Consular weight 0.8 unused) | none |
| Revitalize | none | Force Control | none | generic ability drill (known) | none | none |
| Electric Judgment, Deadly Sight, Morichro | none (forbidden, D-346/D-436) | Force Control | none | generic ability drill (known; Order teachers refuse) | none | narrator only |

**How an ability gains XP:**

- **Closed form (creation and NPC generation only).** Each D-191 ability's phase pace is its share x Force Control's phase pace, on top of Force Control (no hours moved). Level ≈ share^0.571 x Force Control: 0.8 → 0.88, 0.6 → 0.75, 0.55 → 0.71, 0.5 → 0.67, 0.45 → 0.63, 0.35 → 0.55.
- **Drills (play).** Only when the player puts the drill in the routine or on the Train panel. The Order blocks never do: Initiate 0.5 h, Padawan 1 h and acolyte/apprentice 1 h of `forceControlDrill` all name `primary: 'forceControl'`, so once Telekinesis is known the levitation drill still trains Force Control. A Knight's Order row is empty.
- **Synergy.** Force Control → every known ability at 0.03 of the session's credited Force Control XP, up to 0.3 x Force Control level. Telekinesis ↔ Push as above. A 25% session cap applies. An unknown ability (below 1) takes no spillover.
- **Use in play.** `COMBAT_XP.perForceUse` 0.1 x challenge x stakes (spar 0.5 to lethal 2.0) x M. A lethal fight's Push at a fair gap gives about 0.2 XP. Level 20 needs 2,327 XP, level 60 15,900.
- **Learning.** None. Every ability drill unlocks on `known` (level 1+). `knownOrTeacher` exists only for lightsaber forms.

**Hours a Temple-trained Jedi needs.** Measured on the real day loop (`advanceByRoutine`: the clamp, fatigue, the outcome roll, synergy and the age factor all live). The Average Guardian Knight at 25 (Average count) has the ability set to level 1. The drill is a locked 2 h block a day with Temple instructors (stub teacher, lead +10). The rest of the budget goes to Intelligence study, so nothing else feeds the ability. Hours are drill hours; years are calendar years from 25.

| Run | to 20 | to 40 | to 60 | to 80 |
| --- | --- | --- | --- | --- |
| Force Barrier, alone | 3,140 h (4.8 y) | 10,484 h (16.1 y) | 16,846 h (25.8 y) | 22,700 h (34.6 y) |
| Force Barrier + 2 h/day Force Control drill (its synergy parent) | 2,822 h (4.3 y) | 10,112 h (15.5 y) | 16,778 h (25.7 y) | 22,470 h (34.2 y) |
| Force Push, alone | 3,162 h (4.9 y) | 10,506 h (16.2 y) | 16,864 h (25.8 y) | 22,712 h (34.6 y) |
| Force Push + 2 h/day Telekinesis drill (its parent) | 2,692 h (4.2 y) | 9,924 h (15.3 y) | 16,722 h (25.7 y) | 22,674 h (34.6 y) |
| Telekinesis, alone | 3,146 h (4.8 y) | 10,448 h (16.1 y) | 16,908 h (25.9 y) | 22,874 h (34.8 y) |
| Force Speed, alone (physical Force load) | 2,926 h (4.5 y) | 9,890 h (15.2 y) | 16,598 h (25.4 y) | 21,736 h (33.1 y) |
| Force Absorb (Tutaminis), alone | 3,208 h (4.9 y) | 10,482 h (16.1 y) | 16,852 h (25.8 y) | 22,582 h (34.3 y) |
| Force Lightning, alone (Sith Warrior Lord at 25, master stub lead +30) | 2,950 h (4.5 y) | 9,638 h (14.8 y) | 15,988 h (24.6 y) | 20,338 h (31.3 y) |
| Barrier, 1 h/day | 2,856 h (8.8 y) | 8,131 h (25.0 y) | 14,087 h (43.0 y) | not reached in 60 y (68.8) |
| Barrier, 4 h/day | 3,680 h (2.8 y) | 12,768 h (9.8 y) | 26,412 h (20.3 y) | 34,116 h (26.1 y) |
| Barrier, 2 h/day solo (no teacher) | 3,668 h (5.7 y) | 12,168 h (18.7 y) | 18,184 h (27.9 y) | 28,794 h (44.0 y) |

Readings:

- **One curve for every ability.** The rows agree within about 5%. Speed is slightly faster: its load differs. Lightning is faster again, because the master stub teaches 30 levels ahead against the instructors' 10. Lightning also lost some XP to the 4.0x pace clamp.
- **The parent barely matters.** Spillover stops at the ceiling: 0.5 x Telekinesis for Push, 0.3 x Force Control for everything else. The 25% session cap also limits it. Training the parent alongside saves 300–470 h to 20 and nothing measurable past 40, while costing as many hours again on the parent.
- **More hours a day are less efficient.** 4 h a day reaches 60 in 20 years, not 26, but spends 57% more hours (the second session of the same activity pays less, and fatigue adds up). 1 h a day is the most hour-efficient and takes 43 years to reach 60.
- **The tier does not count.** A Complex or Advanced power trains exactly as fast as a Basic one. The catalog's tiers only feed costs (§3 of the catalog).

## 2. The core stats

Same harness, with the stat's trained XP reset to its natural baseline (0 for all three at 25).

| Stat (drill) | to 20 | to 40 | to 60 | to 80 |
| --- | --- | --- | --- | --- |
| Force Control (levitation drill) | 3,090 h (4.8 y) | 10,252 h (15.8 y) | 16,706 h (25.6 y) | 22,206 h (33.8 y) |
| Force Sense (passive awareness, casual) | 2,924 h (4.5 y) | 9,624 h (14.8 y) | 16,478 h (25.3 y) | 21,626 h (32.9 y) |
| Force Sense (active scanning, from 10; locked below 10) | 1,880 h (2.9 y) | 8,106 h (12.5 y) | 15,850 h (24.3 y) | 20,958 h (31.9 y) |
| Force Output (Output drill) | 3,158 h (4.9 y) | 10,556 h (16.2 y) | 16,870 h (25.9 y) | 22,900 h (34.9 y) |

The core stats train on the same curve as the abilities. The difference is that the Order trains them for the character: the Initiate, Padawan and apprentice rows hold daily Force Control, Sense and (Sith) Output blocks, and Knight fill keeps Force Control and Sense going. An Average Guardian reaches Force Control 49 at 30 and 70 at 70 (closed form) without the player doing anything. Force Sense also tracks Force Control by rule (D-495).

**How much each feeds the abilities:**

| Stat | Feeds the ability *level* | Feeds use |
| --- | --- | --- |
| Force Control | (a) D-191 shares, closed form only: ability ≈ 0.55–0.88 x Force Control at creation and in NPC generation. (b) Synergy: 3% of Force Control session XP, ceiling 0.3 x Force Control (Force Control 60 → ceiling 18). An Order Jedi's abilities all start above that, so it gives 0 in practice (40 lived years: 0.0 change). | Force meter capacity (`forceCapacity(FC, Willpower)`); the physical Force boost with the body abilities (species.ts `forceBoost`; D-335's cap at 115 applies when the D-333 model is switched on); the Force-user threshold. |
| Force Sense | Nothing. The `forceSense` → sensory synergy link (0.05 / 0.4) exists, but no ability carries `sensory: true`. | Sensing contests, reads, the Force-user threshold. |
| Force Output | Nothing. No synergy link. | Lightning damage (`LIGHTNING_PER_OUTPUT x Force Output x effort`); pool and scale classes under the D-333/D-334 model (off in the game). |

## 3. Battle kits

Average Human, Average count, default routine (closed form, no war years). A Jedi is a Knight at 30 and a Master at 50 and 70; a Sith is a Lord. Five war years add about 0.5–1 level everywhere.

| Archetype | Age | Force Control / Sense / Output | Telekinesis | Push | Speed | Jump | Mind Trick | Barrier | Choke | Lightning, Absorb, Battle Med., Heal |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Jedi Guardian | 30 | 49.0 / 47.6 / – | 43.2 | 36.6 | 33.0 | 31.1 | **26.9** | **0** | – | **0** |
| | 50 | 60.3 / 59.0 / – | 53.1 | 45.0 | 40.6 | 38.2 | 33.1 | **0** | – | **0** |
| | 70 | 69.7 / 68.5 / – | 61.4 | 52.1 | 46.9 | 44.2 | 38.3 | **0** | – | **0** |
| Jedi Consular | 30 | 44.2 / 45.9 / – | 38.9 | 33.0 | **0** | **28.0** | 31.4 | **28.0** | – | **0** |
| | 50 | 46.2 / 54.3 / – | 40.7 | 34.5 | **0** | **29.3** | 32.8 | **29.3** | – | **0** |
| | 70 | 48.1 / 61.5 / – | 42.4 | 35.9 | **0** | 30.5 | 34.2 | 30.5 | – | **0** |
| Jedi Sentinel | 30 | 47.7 / 47.3 / – | 42.0 | 35.6 | **26.2** | 30.2 | 33.9 | **0** | – | **0** |
| | 50 | 56.3 / 58.6 / – | 49.5 | 42.0 | 30.9 | 35.7 | 40.0 | **0** | – | **0** |
| | 70 | 63.6 / 68.0 / – | 56.0 | 47.5 | 34.9 | 40.3 | 45.2 | **0** | – | **0** |
| Sith Warrior | 30 | 41.9 / 41.1 / 40.9 | 36.9 | 31.3 | **28.2** | **26.6** | – | **0** | **28.2** | **0** |
| | 50 | 46.8 / 46.3 / 55.0 | 41.2 | 34.9 | 31.5 | **29.6** | – | **0** | 31.5 | **0** |
| | 70 | 51.0 / 50.6 / 66.3 | 44.9 | 38.1 | 34.3 | 32.3 | – | **0** | 34.3 | **0** |
| Sith Inquisitor | 30 | 42.8 / 41.7 / 47.9 | 37.7 | 32.0 | **0** | **27.2** | **27.2** | **0** | **28.8** | **0** |
| | 50 | 50.8 / 49.8 / 80.2 | 44.8 | 38.0 | **0** | 32.2 | 32.2 | **0** | 34.2 | **0** |
| | 70 | 57.7 / 56.7 / 103.6 | 50.8 | 43.1 | **0** | 36.5 | 36.5 | **0** | 38.8 | **0** |

Bold = a fighting power under 30, or missing (0 = not known; – = not that path's kit).

**What a fighting Jedi or Sith would want, and where it sits:**

- **Below 30 at 30:** Guardian Mind Trick 26.9. Consular Barrier and Jump 28.0, and only 30.5 by 70: the Consular's Knight Force Control pace is 0.089, so its D-191 abilities barely move after Knighthood. Sentinel Speed 26.2. Warrior Choke 28.2, Speed 28.2, Jump 26.6. Inquisitor Choke 28.8, Jump and Mind Trick 27.2.
- **Missing at every age:** Barrier (all but the Consular), Tutaminis/Absorb (all), Battle Meditation (all), Speed (Consular, Inquisitor), Lightning (both Sith). The Inquisitor's archetype weights put Lightning at 0.9, but its paces have no Lightning row, so the closed form gives 0 at a Force Output of 103.6. The live loop is different: once Lightning is known, the Inquisitor's default fill does drill it. A test-start Inquisitor given Lightning 28.8 at 30 lived to 41.8 at 50 and 61.3 at 70. So the closed form and the loop disagree on the Inquisitor.
- **Not abilities at all:** Force Valor, Force Pull (pull uses Telekinesis), Saber Throw (Telekinesis), Precognition and Battle Precognition (precognition has its own trial path, not an ability skill), Force Sight, Breath Control.
- **What the player actually has later:** the table above is what an NPC of that age gets. A player created at 30 keeps the age-30 row for life unless they drill (finding 1). The Guardian measured on the loop showed 0.0 change in every ability at 50 and 70.

## 4. Canon sheets

**Ratios on the game roster.** 41 complete sheets carry Force Control (the Old Republic roster, Luke and Yularen eras). Median ability / Force Control, with the D-191 ratio beside it:

| Ability | Sheets | Median ratio (range) | Median level | Routine ratio |
| --- | --- | --- | --- | --- |
| Telekinesis | 30 | 0.93 (0.85–1.03) | 84 | 0.88 |
| Force Push | 19 | 0.73 (0.64–0.98) | 68 | 0.75 |
| Force Lightning | 20 | 0.93 (0.79–0.98) | 82 | none |
| Force Barrier | 10 | 0.89 (0.72–1.00) | 92 | 0.63 (Consular only) |
| Battle Meditation | 8 | 0.98 (0.90–1.09) | 80 | none |
| Force Speed | 8 | 0.78 (0.63–0.84) | 72 | 0.59–0.67 |
| Force Absorb | 7 | 0.72 (0.69–0.83) | 78 | none |
| Mind Trick | 4 | 0.83 (0.73–0.85) | 90 | 0.55–0.71 |
| Force Choke | 2 | 0.82 (0.72–0.82) | 72 | 0.67 |
| Force Jump, Heal (Self), Heal (Others) | 1 each | 0.83, 0.80, 1.02 | | 0.63, none, none |

The routine's Telekinesis and Push match canon. Its other powers run 0.1–0.3 lower relative to Force Control, and the powers canon figures are known for (Lightning, Barrier, Battle Meditation, Absorb) are missing.

**Named figures: sheet against the routine kit at the sheet's own Force Control.** The comparison isolates the kit: an Average routine Jedi of the same age has a far lower Force Control (count and sheet), which is a separate gap.

| Figure (sheet) | Force Control | Sheet powers | Routine kit at that Force Control | Gap |
| --- | --- | --- | --- | --- |
| Yoda, 32–19 BBY (lore sheet, ruled Force Control 122) | 122 | Telekinesis 102, Push ~97, Speed ~90, Barrier 92, Absorb ~81 | Guardian: Tk 107, Push 91, Speed 82, Jump 77, MT 67 | no Barrier or Absorb |
| Palpatine, Chancellor (lore, ruled 118) | 118 | Lightning 112, Telekinesis 100, Push ~92, Mind Probe 100, Sith Alchemy 108 | Inquisitor: Tk 104, Push 88, Choke 79, Jump 75, MT 75 | no Lightning; Mind Probe and Alchemy not abilities |
| Mace Windu (lore, 92) | 92 | Telekinesis 88, Push ~72, Speed ~69, Barrier 80 | Guardian: Tk 81, Push 69, Speed 62, Jump 58, MT 51 | no Barrier |
| Vader, Dark Times (lore, ruled 110) | 110 | Choke 104, Telekinesis 106, Push ~100, Force Body 104 | Warrior: Tk 97, Push 82, Choke 74, Speed 74, Jump 70 | Choke 30 lower |
| Luke, 4 ABY (game sheet) | 82 | Telekinesis 84, Speed 59, Mind Trick 70 | Guardian: Tk 72, Push 61, Speed 55, Jump 52, MT 45 | MT 25 lower |
| Luke, 25 ABY (game sheet) | 120 | Telekinesis 124, Push 118, Barrier 96, MT 90, Absorb 86 | Guardian: Tk 106, Push 90, Speed 81, Jump 76, MT 66 | no Barrier or Absorb; Push 28 lower |
| Revan, 3,640 BBY (game sheet) | 94 | Telekinesis 92, Push 81, Speed 75, Battle Med. 92, Lightning 85 | Guardian: Tk 83, Push 70, Speed 63, Jump 60, MT 52 | no Battle Med. or Lightning |
| Malgus, 3,653 BBY (game sheet) | 88 | Telekinesis 88, Push 75, Lightning 85, Barrier 78, Choke 72 | Warrior: Tk 77, Push 66, Choke 59, Speed 59, Jump 56 | no Lightning or Barrier |
| Satele Shan, 3,643 BBY (game sheet) | 94 | Telekinesis 85, Push 68, Barrier 92, Speed 77, Absorb 78, Battle Med. 92 | Guardian: Tk 83, Push 70, Speed 63, Jump 60, MT 52 | no Barrier, Absorb or Battle Med. |
| Vitiate, 3,660 BBY (game sheet) | 130 | Telekinesis 122, Push 116, Lightning 118 | Inquisitor: Tk 114, Push 97, Choke 87, Jump 82, MT 82 | no Lightning |

Lore sheets give sub-powers as a percentage of a family stat ("Force Push 95%" of Telekinesis 102): the ~ values above are those products. The lore files' "Force Body" maps to Speed and Jump. The rest of the Old Republic roster follows the same pattern: Marr (Force Control 92: Barrier 88, Absorb 70), Jadus (98: Lightning 95), the Dread Masters (92: Battle Meditation 100), the Barsen'thor (90: Barrier 88, Heal Others 92), Darth Nox (94: Lightning 92).

**Powers a sheet leaves out** come from `canonProgressionLineAt`: the plain archetype line at the Average count (D-494), whose Force Control is 39–63, not the sheet's. Measured:

| Figure | Sheet Force Control | Line Force Control | Line-filled abilities |
| --- | --- | --- | --- |
| Kao Cen Darach (sheet lists no abilities) | 84 | 60.1 | Tk 52.9, Push 44.9, Speed 40.5, Jump 38.1, MT 33.0 |
| Ngani Zho | 76 | 46.8 | Tk 41.2, Push 35.0, Barrier 29.7, Jump 29.7, MT 33.3 |
| Syo Bakarn | 80 | 43.3 | Tk 38.1, Push 32.3, Barrier 27.4, Jump 27.4, MT 30.7 |
| Darth Zash | 82 | 50.7 | Tk 44.6, Push 37.9, Jump 32.1, MT 32.1, Choke 34.1 |
| Darth Malgus | 88 | 38.9 | Speed 26.2, Jump 24.6 |
| Satele Shan | 94 | 60.2 | Jump 38.2, MT 33.1 |
| Revan | 94 | 63.3 | Jump 40.1, MT 34.7 |
| Vitiate | 130 | 48.6 | Jump 30.8, MT 30.8, Choke 33.6 |

So a Grand Master with Force Control 84 pushes at 44.9, and the Emperor chokes at 33.6.

## 5. The M6 catalog

`force-catalog-m6.md` §5–§5l, the main tables, lightsaber forms (§5k) excluded:

| Family | Table rows | Own powers | Basic / Moderate / Complex / Advanced (table rows) |
| --- | --- | --- | --- |
| Telekinesis (§5) | 28 | 28 | 4 / 5 / 11 / 8 |
| Body enhancement (§5b) | 19 | 17 (Battlemind and Force Enrage are listed from other families) | 3 / 6 / 6 / 4 |
| Defense (§5c) | 20 | 19 (Tutaminis has a second tier row) | 4 / 2 / 7 / 7 |
| Sensory (§5d) | 17 | 16 (Force Sight has a second row) | 4 / 3 / 6 / 4 |
| Dark side (§5e) | 23 | 23 (one row holds the 6 lightning tiers) | 1 / 2 / 9 / 11 |
| Mental and social (§5f) | 19 | 19 | 2 / 0 / 8 / 9 |
| Healing and light side (§5g) | 18 | 18 | 0 / 3 / 11 / 4 |
| Nature, knowledge, miscellaneous (§5h) | 25 | 25 (Purification is a crafting technique) | 3 / 6 / 9 / 7 |
| Space-time (§5i) | 7 | 7 | 0 / 0 / 0 / 7 |
| Sith alchemy and forbidden arts (§5j) | 14 | 14 (2 NPC/story only) | 0 / 0 / 1 / 13 |
| Tradition powers (§5l) | 10 | 10 | 0 / 1 / 5 / 4 |
| **Total** | **200** | **196 (about 200 named powers counting the lightning tiers singly)** | 21 / 28 / 73 / 78 |

Tiers are counted on the table rows, duplicates included. A row that gives two tiers counts by its first (Tutaminis is Basic with tiers by level). The game has 16 of these powers.

**Estimate: a Jedi Master's usual kit to 60.** Take a 15-power Master kit from the catalog: Telekinesis, Push, Pull, Saber Throw, Jump, Speed, Valor, Breath Control, Barrier, Tutaminis, Mind Trick, Force Sight, Precognition, Battle Precognition, Heal (Self). Trained like today's abilities (§1: about 16,850 h from 1 to 60 at 2 h a day with instructors):

- **From scratch:** 15 x 16,850 ≈ **253,000 h**. A Knight's whole standard budget is about 1,800 h a year (6 h x 300 days), so that is about **140 years** of nothing else. Run three 2 h blocks a day (the hour-efficient rate) and it is still about 130 years.
- **From the D-191 starting levels (about 35–45) for the 5 kit powers the routine gives, and from scratch for the other 10:** 5 x about 6,400 h + 10 x 16,850 h ≈ 200,000 h ≈ **110 years**.
- **An 8-power combat kit only** (Telekinesis, Push, Pull, Speed, Jump, Valor, Barrier, Tutaminis) from scratch: about 135,000 h ≈ **75 years** of the full budget.
- And none of it can start: the 10 powers outside the D-191 kits can't be learned at all today (finding 4).

## 6. What already ties ability strength to the core stats, and where it falls short

| Mechanism | What it does | Where it falls short |
| --- | --- | --- |
| **D-191 shares** (`ARCHETYPE_FORCE_ABILITIES`) | Closed form only: each ability's phase pace = share x Force Control's phase pace, so level ≈ share^0.571 x Force Control at creation and in NPC generation. | (a) Never applied in play: the player's abilities freeze at creation while Force Control keeps rising (finding 1). (b) Fixed per archetype, 4–6 abilities, nothing for Barrier outside the Consular, Absorb, Battle Meditation or Lightning. (c) It reads Force Control's phase pace, so the Consular's near-zero Knight Force Control pace (0.089) freezes its abilities even in the closed form. (d) The archetype weights for Lightning (Inquisitor 0.9) and Heal (Others) (Consular 0.8) feed nothing in the closed form, but Lightning is drilled in the loop once known: closed form and loop disagree. |
| **Force Control synergy** (0.03, ceiling 0.3 x Force Control) | Spillover from Force Control sessions into every known ability. | Ceiling too low to matter: Force Control 60 → 18, Force Control 100 → 30, while Order Jedi start every ability above 26. Measured: 0.0 levels over 40 years of the default routine. Never teaches an unknown ability. |
| **Parent ↔ sub-ability synergy** (Telekinesis → Push 0.10 / 0.5; Push → Telekinesis 0.15 / 0.8) | Spillover between the one parent pair. | Only one pair has a parent. Saves about 15% to 20 and nothing past 40, and costs as many hours on the parent. The catalog's families (Pull, Throw, Wave, Grip under Telekinesis; Valor under the body family) have no parent links in code. |
| **Force Sense synergy** (0.05, ceiling 0.4 to sensory abilities) | Meant to feed the sensing powers. | Dead: no ability has `sensory: true`. |
| **Force Output** | Lightning damage; scale and pool gates under the D-333/D-334 model (off in the game). | No link to any ability level. An Inquisitor at Force Output 104 has Lightning 0 in the closed form. |
| **Body boost** (`forceBoost`: Force Control and the highest body ability) | A physical bonus from Force Control plus Speed/Jump; D-335 caps Force Control at 115 when the D-333 model is on. | Ties a physical stat to Force Control, not the ability's level. |
| **Canon line fill** (`canonLevelsAt` with the D-494 plain line) | Gives a sheet the archetype line for skills it leaves out. | The line is at the Average count, so missing powers sit at about half the sheet's Force Control (Kao Cen Darach Push 44.9 at Force Control 84; Vitiate Choke 33.6 at 130). |
| **Drill ladder and the 4.0x clamp** | The same XP curve for every Force skill. | No tier term: Advanced powers train as fast as Basic ones. At about 650 h a year per ability, nobody gets a broad kit (§5). |

## Method and runtimes

- Battle kits: `computeCreation` (Average Human, Average count, default focus, story exception on, TEST_START_DATE). Canon ratios: every complete anchor in `CANON_NPCS` with Force Control (authored values). Line fill: `canonProgressionLineAt` at each figure's first complete anchor. All under 1 s.
- Hours: `advanceByRoutine` in 30-day montage jumps from the dev Knight at 25, hours summed from the day logs' sessions of the target drill. Batch 1 (12 runs in parallel): 97 s. Batch 2 (5 runs): 52 s. Lifetime check (Guardian and Inquisitor, 30 → 70 on the default routine): 74 s. One run per configuration, one seed: these are rates, not tuning, so the 20-seed rule does not apply. The outcome roll varies a few percent between seeds.
- The harnesses were temporary test files, deleted before the commit.
