# Species (v1)

**Amended by m9-fix-species-ages (29 Nov 2026; D-603):** every rank, trial, selection and life-stage gate reads the training age (D-474 [3]): a Hutt Initiate meets the Trials at training age 10 (about 111 calendar years) and the Council of Reassignment at 13 (about 144); countdowns convert back with ageFromTraining. The narrator and the sheet show the real age with the stage in plain words. Body ageing keeps the Human-equivalent age.

Legends-only (CLAUDE.md). Lifespans and traits marked LORE CHECK must be confirmed against
Docs/SWRPG lore/ or Legends sources before M8; until then the values below are design
defaults, logged as such.

## 1. How species change the shared systems
Every species reuses the Human tables, rescaled. No separate curve per species.
  Age scaling (three ages per species since D-472): species age a maps to Human-equivalent age h by
    straight lines through birth (0 -> 0), adult (maturity -> 18), prime (the body's peak -> 30) and
    the end of a full life (lifespan -> 100; the last line carries on past it).
    A prime the lore does not give sits at the same share of adult life as a Human's 30, which keeps
    the old straight line from maturity to lifespan. Only the Wookiee has one (adult 18, prime 200).
  Lifespan L (D-728, m9-lifespans; src/engine/lifespan.ts, src/data/lifespan.config.ts; every number "about", to tune), in
    Human-equivalent years (the species' lifespan stays the anchor 100; a Human who lives 110 lives 1.1 of it):
    L = base + class term (or the Jedi term) + the elite's medical tail + the Force bonus, each draw seeded by the character's id.
    base: a triangle 85 to 140 peaking at 105 (average 110). Class: elite +10, ordinary 0, frontier -5, slum -10; a Jedi +8 in its
    place (no medicine). Medical tail: elite only, most none, some 140-160 still hale, near 300 at the extreme. Force bonus by the
    Force score (0.6 Force Control + 0.4 Meditation): typical FC-score 0: 0 | 20: 2 | 40: 8 | 55: 15 | 70: 20 | 90: 23 | 110: 25,
    plus a seeded long tail opening past a score of 60; no life without medicine passes 200. The player's and named NPCs' Force part
    is recomputed from the highest score reached (only upward). Yoda's species reads the anchor: its 900 is a Jedi's lifespan already.
    Class: the player's start option (data/lifespan.config START_CLASS), else path and archetype; a generated NPC's archetype; a
    canon figure's record (a Jedi rank at any time, even one taken as an adult: Jedi, the class term only for those who never held a
    Jedi rank; senator, admiral, crime lord: elite; smuggler, bounty hunter, criminal, Mandalorian, underworld: frontier).
    Sith Lords (D-729): elite only in an empire that gives its Lords wealth, estates and court medicine (SITH_ELITE_FACTIONS: the
    game's 'sithEmpire', the Old Republic era's Sith Empire and the Galactic Empire under its Emperor), generated or canon; outside
    one (the Rule of Two, the Brotherhood of Darkness, a lone Dark Jedi, a cult) the class of their own background (Bane, an Apatros
    miner, keeps a labourer's class).
  Body age b (D-472, D-728; src/engine/ageing.ts): up to prime b = h; after it b = 30 + (h - 30) * 70 / (L - 30), so the body
    reaches the same state at the same share of a life (the body of 100 at L). Replaces FORCE_EXTENSION (D-727).
    Narration reads a body past 80 as old.
  Canon figures with no death on record leave the board past their own lifespan, inside the lore window: never before the last date
    the record shows them alive, gone from the first date it shows them only as a Force spirit (forceSpirit; Luke, 137 ABY, recorded in
    SW_Characters_18_LegacyEra as the commonly cited date, D-729). A record
    past any natural life (Human-equivalent 200: Khem Val, Scourge) keeps 30 past its end, as built (D-726, D-727, D-728;
    engine/canonRoster.ts canonLifeEnd). They go quietly of old age off-screen (a Jedi to the pyre), or, for a Force spirit, by
    becoming one with the Force, leaving no body; the narrator's board line says so.
  Decline after prime, as a share of the peak, read at b (slow at first, faster towards old age):
    Strength, Endurance  30-35: 0 | 45: 2.5% | 55: 7.5% | 65: 15% | 75: 27.5% | 85: 43.75% | 100: 68.75% | 120: 90%
    Agility              30: 0 | 35: 1% | 45: 4.5% | 55: 11% | 65: 20% | 75: 33% | 85: 50% | 100: 76.5% | 120: 93%
    (Strength and Endurance keep the Human caps' old drop.) Nothing else declines.
  Body cap = (Human growth cap(b) + capBonus) * (1 - decline(b)), or the ceiling the lore gives, reached
    along the Human growth table: ceiling * growth cap(b) / 80 * (1 - decline(b)). bodyScale scales the
    Endurance growth cap alone (D-474, Jared: size never scales Agility, height is not strength).
  Training counts in real years; only the body follows h (D-474, Jared). Training age t: childhood runs
    at the species' pace (maturity -> 18), and from adulthood a year is a year: t = 18 + (a - maturity).
    t sets rank ages, training budgets, the learning speed of everything but the physical stats, the
    mind's natural levels and the canon knowledge bands. The closed form integrates over the years
    actually lived (a Chiss childhood is 10 of them), with the physical row read at h. An NPC still
    accrues no more past its species' full life (D-429). The 4.0x clamp's table is read at h: what ages
    in it is the Average's body.
  Physical performance = min(level * (1 - loss), body cap) + Force boost. The loss grows with each
    day's decline; a full year's training of the stat (150 h) keeps 40% of it away. It never falls:
    neither training nor a later rise in Force Control takes it back. A life before play, and every
    NPC's, counts as half-trained. Physical training past prime reads the body's age and is cut by the
    stat's decline, so an old body regains less. Canon sheets stand at their own date.
  Learning-speed age bands (progression-numbers sec 16) read t (D-474), the physical ones b.
  Rust, healing and everything else use the Human rules unless a trait says otherwise.
  Resist Aging (lore L-02): while maintained, h advances at 0.5x past maturity; lapsing
    makes h catch up at 2x until it reaches the true value.

## 2. Launch species (3,661 BBY Great Galactic War era)
  Superseded for ages and the species list by lore batch 21 (D-399): src/data/species.ts now has
  45 species (38 offered at creation, the Voss from c. 3,645 BBY; 7 NPC-only), each lifespan and
  maturity tagged lore / game stat / invented (was house default, D-472), and 23-species.md lists them. The table below
  keeps the traits (unchanged); its lifespans are the pre-batch design values.
  id          lifespan  maturity  bodyScale  traits
  human       100       18        1.00       none (baseline)
  twilek      100       18        1.00       lekku: Charisma learning x1.05 (D-113); dance/agility culture: Agility cap +5
  zabrak      100       18        1.00       resilience: Willpower learning x1.05 (D-113), pain penalties x0.9
  mirialan    100       18        1.00       Force-attuned culture: Force Control learning x1.05
  togruta     95        18        1.00       echolocation (montrals): +10% vs surprise contests
  miraluka    100       18        1.00       Force sight: no eyes; perception uses Force Sense; Force Sense learning x1.1; blinded if cut off from the Force
  chiss       110       18        1.00       tactical culture: tactics learning x1.1; Imperial ally (renown: Empire)
  cathar      100       18        1.05       claws and reflexes: unarmed base 8, Agility cap +5
  sith_pureblood 120    18        1.00       dark-side heritage: dark-tagged ability learning x1.05; Empire only
  rattataki   100       18        1.00       pain tolerance: pain penalties x0.85
  mon_calamari 100      18        0.95       amphibious; Intelligence learning x1.05
  wookiee     400       60        1.25       great strength: Strength cap +20; rage: anger state of mind triggers more easily
  Amended by D-113 (Jared): only physical stats have caps in v2, so the Twi'lek Charisma cap and
  the Zabrak Willpower cap became learning factors (x1.05, inside the 0.9-1.1 trait limit).
  All lifespans: LORE CHECK. Traits are design numbers in v2 terms (lore L-13 rule: lore
  defines the flavor, v2 specs define the mechanics), each logged.

## 3. Rules for traits
  Trait effects are limited to: a body-cap bonus (max +20), a learning factor on one
  category or skill (x0.9..x1.1), a contest modifier (+/-1 or a percentage up to 10%; +3 where the
  lore gives strong resistance to mind tricks or the Force: D-474, Jared), or a
  narrative/story rule. Learning factors count inside the 2.8 cap and the 4.0x pace clamp.
  Every trait lives in src/data/species.ts with a source line or "design".

### 3a. Lore traits (D-473: the 33 species of lore batch 21; src/data/speciesTraits.ts)
  Six kinds: body, senses, resistances, needs, social, Force. Every trait cites its species entry in
  SW_Species_OldRepublic_Part1-2; no source, no trait. Drawbacks only where the lore gives one. The
  lore gives the direction; every number is invented.
  - Body scale = the middle of the lore height / 1.75 m. It scales the Endurance ceiling alone, for
    every species (D-474). No height: 1.0. The Hutt has only a mass: 1.5 stays, invented.
  - Ceilings (training never passes them; they follow prime and decline). Strength and Agility are the
    Human 80 unless a cited entry says otherwise (D-474). Set directly: Wookiee Strength 120, Agility
    100; Hutt Strength 120; Houk Strength 115; Trandoshan Strength 100; Mirialan Agility 90. Added:
    Talz Strength +5, Endurance +5; Trandoshan and Gektl Endurance +5; Falleen Agility +5. (Twi'lek
    and Cathar keep their design Agility +5.)
  - Hide: Weequay and Gand 2 armor points (a quarter of that against a lightsaber).
  - Hazards: poison x0.25 Devaronian, x0.5 Hutt; fire, impact and falls x0.75 Weequay.
  - The Force: Falleen +3 against the mind group, Dashade +3 against everything but a thrown object
    (on the difficulty and on the target's roll); Hutt minds immune (Force abilities lore: mind tricks
    do not work on Hutts).
  - The rest (senses, needs, social, and what has no engine yet) is told to the narrator and shown on
    the sheet; a dated social trait only in its years.
  - One figure against its species: insideForce (Onimi) and ownForceTraits on CanonNpc.

## 4. Character creation and NPCs
  Species is a creation choice (character-creation.md sec 1); default human.
  NPC generation uses the NPC's species for age scaling and body caps.
  Species availability by era and faction is data (e.g. sith_pureblood: Empire only).

## 5. Required tests
 1. Human tables are unchanged by the scaling code (human maps h = a).
 2. A 120-year-old Wookiee (adult 18, prime 200) maps to Human-equivalent age 24.7 and has its lore
    ceilings (Strength 120, Agility 100; Endurance by size, 100).
 3. A Wookiee child of 9 maps to Human-equivalent age 9.
 4. Resist Aging halves h's advance past maturity and catches up at 2x after lapsing.
 5. No trait pushes a learning factor outside 0.9..1.1 or breaks the 4.0x pace clamp.
 6. Every species row has a lifespan, maturity, bodyScale and a source or "design" note.
 7. D-472: the age map, the decline, the lifespan's stretch (D-728), training, NPCs (tests/m8/speciesAges.test.ts; tests/m9/lifespans.test.ts).
 8. D-473: traits sourced and in kind, body scales, ceilings, hide, hazards, the Force, exceptions
    (tests/m8/speciesTraits.test.ts).
 9. D-474: training in real years (a Wookiee of 200 by 182 of them), size out of Strength and Agility
    (tests/m8/speciesAges.test.ts, tests/m8/speciesTraits.test.ts).
