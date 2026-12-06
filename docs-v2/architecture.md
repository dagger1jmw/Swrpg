# Architecture (v2)

Phase 2, 2026-11-16. This is the design every milestone builds against. Specs in
`docs-v2/spec/` define the targets and tests; this file defines where the code lives, who owns
which state, how the AI talks to the engine, and the build order. Deviations from the Phase 2
prompt pack and from earlier specs are logged in `decisions.md` (D-11 onward). The prompt
pack is not in the repo; its pacing section now lives in §8 and its story-memory section in
§7 (amended by D-59). The Fable review fixes (`fable-review.md`, `review-fixes.md`) are
D-29 to D-67.

The root cause behind most V170 bugs (bugs.md R1–R8) is that the AI wrote game state and code
tried to guard, restore or re-parse it afterward. Every rule here exists to make that
impossible: the AI returns schema-checked events, code validates and applies them, and nothing
ever parses narrative text.

Contents
1. Module layout
2. Game state
3. AI contract
4. Turn pipeline
5. Context building and prompts
6. Provider interface
7. Story memory and request budget
8. Pacing
9. Advancing time
10. Clock
11. Feature module contract
12. Progression
13. Saves
14. Testing
15. Build order
16. Open questions

---

## 1. Module layout

```
src/
  engine/      Pure shared math. rng (seeded, serializable), curve, fatigue, challenge factor,
               rolls and contests, damage, calendar math, interpolation helpers.
               Imports only src/data. No DOM, no fetch, no Math.random, no Date.now.
  data/        Typed static tables as TS: force catalog, lightsaber forms, activities,
               archetypes, species, canon NPCs, flag registry, Order calendar, galaxy
               timeline events, progression.config.ts (all tunable constants with comments
               citing their targets).
  features/<name>/
               One FeatureModule per feature (section 11): state slice, Zod schemas, event
               handlers, onTimeAdvanced, selectors, prompt section, UI panel spec.
               Imports engine, data, and other features ONLY through
               features/<other>/selectors.ts.
  state/       GameState type (composed from feature slices), feature registry,
               applyEvents, advanceTime (day-loop orchestrator), store (subscribe/dispatch).
  memory/      Deterministic retrieval, scorer, chapter-close policy. Reads selectors only.
  lore/        Loads the build-time lore index; retrieval by era, entity and location.
    generated/ lore-index.json (gitignored; produced by scripts/build-lore.ts)
  ai/          ModelProvider interface, gemini adapter, fixture provider, response-schema
               composer (Zod -> JSON Schema), context builder, usage meter.
    prompts/   Small composable prompt sections as .md files (imported with ?raw).
  turn/        The turn pipeline: intent -> resolve -> narrate -> validate -> apply -> commit.
  persist/     Storage interface, IndexedDB implementation, in-memory implementation (tests),
               save envelope, migrations, export/import.
  ui/          Rendering and player actions only. Reads state via selectors, dispatches
               actions. No game rules.
scripts/
  build-lore.ts  Parses Docs/SWRPG lore/*.md into src/lore/generated/lore-index.json.
tests/
  fixtures/ai/   Recorded model responses for pipeline tests.
```

### Dependency rule

```
ui -> turn -> (ai, memory, lore, state)
state -> features -> (engine, data)
engine -> data
ai, memory -> state types + feature selectors (never feature internals)
persist -> state types + feature migrations
```

- `engine`, `features`, `state`, `memory` and `lore` are pure: no DOM, no network, no
  `Math.random`, no wall-clock time. Randomness comes from the seeded RNG whose state lives
  in GameState; time comes from the clock slice.
- Enforced by ESLint flat config (`eslint`, `typescript-eslint`, approved D-11):
  `no-restricted-imports` per folder for the layer rule and for feature internals, and
  `no-restricted-globals` / `no-restricted-properties` for `Math.random`, `fetch`,
  `document`, `window`, `Date.now` in the pure layers. `npm run lint` joins `npm test` and
  `npm run typecheck` in the done-check.

---

## 2. Game state

One typed `GameState`, composed of feature slices. Every field has exactly one owner (the
feature named by the slice). **Source** says where the value comes from:
- **engine**: computed by code from rules and events.
- **player**: set by a player action (creation, routine editor, settings-like choices).
- **AI text**: prose or labels the AI supplies inside an event; the owning feature stores it
  verbatim after validation. Code never rewrites AI text.
- **AI amounts**: the AI supplies only bounded enums and clamped amounts. The full list:
  timeElapsed seconds (clamped to the pacing range), relationship delta -3..+3, moral weight
  1-3, emotional intensity 1-3, severityHint 1-3, ageApprox (at npcIntroduced), and a
  check's proposed difficulty (intent only, clamped per action type). Anything else numeric
  comes from the engine. Durations and intensities of activities come from the player's
  intent (clamped by pacing) or the routine, never from the AI. (Amended by D-29.)

No field is written by both code computation and AI text.

### Derived, never stored
Skill levels and tiers (from XP), age (from birth day and clock), weekday, time-of-day label,
wound status and wound penalties (from the wound list), meter capacities, max Vitality,
effective levels, alignment tier, pace-for-age. Storing any of these is a bug (health.md
test 2 generalized).

### Slices

**meta** (owner: state core)
| Field | Type / range | Source |
|---|---|---|
| schemaVersion | int | engine |
| campaignId | uuid | engine |
| branchId | uuid; new branch when an older save is played on | engine |
| turn | int >= 0, +1 per committed turn | engine |
| rngState | 4 x uint32 (sfc32) | engine |

**clock** (owner: clock; the only writer of in-game time)
| Field | Type / range | Source |
|---|---|---|
| now.day | int, absolute GSC day; day 0 = first day of 1 ABY; year 0 (0 BBY/ABY) is days -368..-1, BBY days negative | engine |
| now.second | 0-86399 (amended by D-30; was now.minute) | engine |
| lastAdvance | {seconds >= 0, reason, source: turnDraft / timeElapsed, requested?, clampedFrom?} | engine |

**pacing** (owner: pacing)
| Field | Type / range | Source |
|---|---|---|
| level | moment / scene / montage / timeSkip | engine (player requests via intent) |
| settlingIn | not stored: derived by selectSettlingIn (first 14 days after the first arrival at a major place; amended by D-138) | derived |
| lastNoveltyDay | not stored: derived from npcs.firstMetDay, threads.openedDay, locations.firstVisitDay (D-138) | derived |
| scene.locationId | not stored: selector over locations.currentId (amended by D-46) | derived |
| scene.presentNpcIds | npc id[] | AI refs, validated |
| scene.moodTags | string[] (max 5, 30 chars each) | AI text |

**character** (owner: character)
| Field | Type / range | Source |
|---|---|---|
| id | uuid (future lineage) | engine |
| name | 1-60 chars | player |
| speciesId | species table id | player |
| birthDay | absolute day | player |
| path | jedi / sith / outsider / career | player |
| archetype, focusWeights | archetype id; shares summing to 1 (amended by D-44) | player |
| trainingStartAge | within the path range | player |
| talents | {domain: none / gifted / prodigy / exceptional}, special talents as unlock ids; 3 points | player |
| homeworldId, background flags | ids | player |
| dominantHand | left / right (switches automatically on loss, Q39) | player, then engine |

**progression** (owner: progression)
| Field | Type / range | Source |
|---|---|---|
| skills[id].xp | >= 0 (effective practice hours) | engine |
| skills[id].rust | 0-0.20 (cap by category) | engine |
| skills[id].lastPracticedDay | absolute day | engine |
| E[formGroup] | {E, eSpar}: applied experience and its sparring part (progression-numbers §7; D-163); 0-120, the gains' limit (D-176) | engine |
| CI[abilityId] | {CI, ciSpar}: combat integration, combat Force abilities only (§8) | engine |
| bank[formId] | >= 0, drill XP over the ceiling, capped at 15 levels of XP | engine |
| bankReleaseUntil | absolute day or null (60-day release after a skirmish or higher, D-45) | engine |
| formsStarted, selfTaught | form ids (the fundamentals transfer once per form, D-119; self-study D-126) | engine |
| ageing | {bodyAge, loss{strength, agility, endurance}} past prime, absent until then (species.md §1; D-472) | engine |
| stateOfMind | {kind: StateOfMind enum (progression-numbers §17), intensity 1-3, sinceDay, easesByDay} | engine (AI proposes emotionalEvent; D-54) |
| grief | {intensity 1-3, sinceDay, easesByDay} or null; lingers under any stateOfMind (D-46) | engine |
| fightsToday | per skill count, reset by the day hook (moved from combat, D-47) | engine |
| combatXpToday | per skill XP before M, for the 12 XP daily cap, reset by the day hook (D-47) | engine |
| paceWindow | per skill credited XP and training hours of the rolling 365 days for the 4.0x clamp (D-48; hours by XP share, D-104 / D-109), stored as week sums plus the current week's days (D-533, engine/paceStore.ts; progression v5) | engine |
| today | the day's training state: hours per activity, post-workout window, meditation and training hours (reset at midnight; M3, D-107) | engine |
| overtrainStreak | int >= 0 | engine |
| willpowerToday | 0-3.0 | engine |
| reviewBuff, lastReviewDay | {skillId, untilDay} or null; day or null (recording review, sec 19) | engine |
| tierBeatsPending | [{id, skillId, tier, day}] | engine |

M3 builds skills[id].{xp, rust, lastPracticedDay}, stateOfMind, grief, paceWindow, today, overtrainStreak, willpowerToday and tierBeatsPending (D-107). M5 (progression v4) adds E, CI, bank, bankReleaseUntil, fightsToday, combatXpToday, reviewBuff and lastReviewDay.

**health** (owner: health)
| Field | Type / range | Source |
|---|---|---|
| meters.p, .m, .f | load >= 0 (the fraction is derived from capacity; the Force meter goes through src/engine/forceMeter.ts, D-167) | engine |
| sleepCarry | 0-0.6 | engine |
| vitalityLost | >= 0, Vitality below the derived maximum (health §3) | engine |
| wounds[] | {id, part, severity, W >= 0, stabilized, healProgress 0-1, day, source, severed?} | engine |
| lasting[] | {id, kind, part, adaptation 0-1, aid, adaptedToday, adaptDay, day} (a severed limb at once, with its prosthetic, D-149 / D-164) | engine |
| dying | {sinceAbs, untilAbs} or null | engine |
| death | {atAbs, cause} or null; set once by the engine (D-149) | engine |
| care | {kind: medical, untilAbs} or null (x2 healing; bacta and Force healing apply per session, D-150) | engine |
| suppression[] | {abilityId, sinceAbs} (M6 abilities) | engine |
| woundSeq | int >= 1 | engine |
| pendingHazards[] | deferred hazardOccurred {hazard, severity, cause} (D-29) | engine |

M3 built the meters and sleepCarry (D-107); M5 (health v2) built the rest.

**combat** (owner: combat; as built in M5)
| Field | Type / range | Source |
|---|---|---|
| pending | a deferred combatStarted {opponentRefs, minionGroups, stakes, terrainTags, ambushClaim, engagedElsewhere, sparringMode} or null (D-29, D-172) | AI refs and enums, validated |
| active | the fight: {id, startedAbs, stakes, sparring mode, terrainTags, ctx, duel (the engine DuelState: fighters, advantage -5..+5, exchange, seconds, surprise, log of exchange records), patternUses, objects, meta per fighter, exchangeSkills, lastNarrated, segmentStart, beat, hidden, session (a spar's bouts, D-168)} or null | engine (player beat actions) |
| fates[] | incapacitated named NPCs whose fate the player chooses | engine |
| last | the last fight's summary {id, stakes, outcome, reason, exchanges, seconds, playerFate, recorded, skillId, day, duel, session} or null | engine |
| seq | int >= 1 | engine |

**alignment** (owner: alignment)
| Field | Type / range | Source |
|---|---|---|
| Q | -100..+100 | engine |
| D | 0-100 | engine |
| lastNoticedTier | tier id | engine |
| philosophy | 8 values (alignment.md sec 1) | player at creation, engine on turn |
| turned | bool | engine after explicit player confirmation |
| q90 | ring of daily Q samples (90) | engine |
| lastRedemptionDay | day or null | engine |

The grief floor on D is derived (10 x progression grief intensity via a selector), not stored
(amended by D-46; griefFloor removed).

**npcs** (owner: npcs)
| Field | Type / range | Source |
|---|---|---|
| id | `npc:<slug>` stable | engine |
| name, aliases[] | 1-60 chars | AI text (npcIntroduced), aliases also engine |
| speciesId, factionId, role | registered ids / enum | AI enum, validated |
| birthDay | absolute day (from ageApprox at intro) | engine |
| archetype, talents, seed, startAge, warYears | generation inputs (npc-generation sec 4) | engine |
| canonId | canon table id or null | engine (matched by exact alias) |
| status | active / dormant / departed / deceased; the only store of NPC death (D-46) | engine (AI proposes npcStatusChanged for active / dormant / departed; deceased only from the health model, a player choice at incapacitation, or a code-run timeline event, D-33) |
| description | <= 400 chars | AI text |
| firstMetDay, lastSeenDay, lastLocationId | | engine |
| health | named NPCs: same shape as health slice; minions: none. A Dead result emits npcStatusChanged{deceased} (engine source); health never stores death itself | engine |

**relationships** (owner: relationships)
| Field | Type / range | Source |
|---|---|---|
| byNpcId.value | -100..+100 (labels derived) | engine (AI delta -3..+3) |
| byNpcId.lastDay | day | engine |

**locations** (owner: locations)
| Field | Type / range | Source |
|---|---|---|
| byId | {id `loc:<slug>`, name, aliases, kind, region, parentId?, description, firstVisitDay, introducedTurn} | name/kind/region/description AI text; ids engine. "major" is derived from kind by `CHAPTER_PLACE_KINDS`, not stored (amended by D-84) |
| currentId | location id | engine (from locationChanged) |
| currentSinceDay | day of arrival at the current place (staleness; M4, D-138) | engine (from locationChanged) |

**threads** (owner: threads)
| Field | Type / range | Source |
|---|---|---|
| byId | {id, title <= 80, stakes <= 200, status open / resolved / failed, deadlineDay?, escalation 0-3, notes[] (<= 200 each), entityRefs[], openedDay} | title/stakes/notes AI text; deadline from deadlineHint mapped by engine; escalation engine |

**flags** (owner: flags)
| Field | Type / range | Source |
|---|---|---|
| set | FlagId[] from the registered list (spec/flag-registry.md); each flag names its allowed sources (D-33) | engine / player / ai per flag |

**items** (owner: items)
| Field | Type / range | Source |
|---|---|---|
| inventory[] | {id, name, kind, props} | name AI text; kind/props engine (equipment spec) |
| credits | >= 0 | engine; no credit events until the equipment spec (D-27) |

**ranks** (owner: ranks)
| Field | Type / range | Source |
|---|---|---|
| rank | ladder id | engine (promotionProposed validated) |
| trials[] | {id, attempts 0-3, passedDay?, lastAttemptDay?} | engine |
| standing | 0-100 | engine |
| masterId, apprentices[] | npc ids | engine |

M3 builds `rank` only, chosen at creation and fixed until M7 (D-56 stub, D-107).

**routines** (owner: routines)
| Field | Type / range | Source |
|---|---|---|
| active | routine template (priorities, effort, days/week) | player |
| templates[] | saved routine templates (custom drills, Q63) | player |
| lockedBlocks[] | player-placed blocks | player |

As built in M4 (D-128, D-129): `active` = {priorities (null = archetype default), effort, daysPerWeek, wakeSecond, sleepHours, lockedBlocks, masterRef, fillSource}; `templates`; `suggested` (the AI's routineRequested, applied only when the player accepts); `fillCredit` (the fill's 0.5 h rounding carried across days, engine via routineDayPlanned).

**world** (owner: world)
| Field | Type / range | Source |
|---|---|---|
| log[] | rolled world events (last 50; D-136) | engine |
| network | the tag network's state: settled events, broken tags, progress against guards, outcomes, plot points, moved events, places changed (D-466; spec/world-events.md; replaces firedTimelineEvents and notices) | engine |
| factionState | per faction {control, morale} | engine |
| renown | per faction (D-08 list) -100..+100 | engine |

M4 builds `log` only: the rolled world events (last 50), each marked told once a narration carried it (D-136). M8 Phase A adds `network` (D-466; v2); Phase C adds `blockades` (runs, watching, heat, the ledger; D-469, D-470) and `captivity` (D-471; v5). Factions and renown arrive later in M8.

**memory** (owner: memory)
| Field | Type / range | Source |
|---|---|---|
| facts[] | {id, aboutRef (entity ID or "pc"), text <= 300, turn, day, importance minor/major} | text AI |
| playerPins[] | fact ids the player pinned. Engine pins (master, apprentices, open promises and debts, lasting injuries) are derived by a selector, never stored (D-46) | player |
| chapters[] | {id, turnRange, dayRange, locationIds, entityIds, threadIds, summary, status open / closed / summaryPending} | summary AI text; everything else engine |
| arc | {text <= ~1000 tokens, atChapter} | AI text |
| current | {startTurn, startDay, signals[]} | engine |
| review[] | {id, name, turn, context, status open / mapped / created / dismissed, entityId} unknown names awaiting the player | engine; resolved by the player, or by the engine on an exact match (D-94) |
| nextSeq | shared counter for fact / review / chapter IDs | engine |

### Outside GameState
- **Transcript**: IndexedDB, append-only, keyed by {campaignId, branchId, turn}. Each entry:
  player input, intent, TurnDraft summary, narrative, choices, applied and rejected events,
  usage. Never deleted, never sent whole.
- **Settings** (localStorage): API key, model per call type, daily limits, autoRetry on/off,
  UI preferences.
- **Usage** (localStorage): requests per model per Pacific day, input tokens per call.

---

## 3. AI contract

### Transport
Every call uses Gemini structured output: `responseMimeType: "application/json"` plus
`responseJsonSchema` generated from Zod v4 with `z.toJSONSchema()` (built into Zod; no extra
dependency). The reply is parsed by the same Zod schema. No text tags, no narrative parsing,
anywhere.

### Per-turn schema composition
The composer builds the response schema from the registry, including only the events legal
in the current state (D-15): combat events only when combat is active or the intent is a
fight; montage events only in montage; promotion only when ranks says a proposal is possible.
This keeps schema tokens down and stays within Gemini's schema-complexity limits. A test
generates every variant and checks its size against a config cap.

**Schema parts (D-520, m8-ground).** On top of legality, every AI event belongs to a part
(`EventDef.part`; `src/ai/schemas/parts.ts`). The **core** goes every turn: time, pacing,
scene end, movement (locations), people (npcIntroduced, npcStatusChanged), relationships,
facts, flags, threads, emotions, trait moments, milestone beats, hazards, the droid event and
combat starting. The situational parts go when their situation holds: **people** (someone
present: canon divergence, rank proposals, a hold), **goods** (someone to deal with or the
player's words of buying, paying or storing: trade, money, living, itemMoved), **ship** (aboard
a ship, at a port, the character's ship here, a travel turn or ship words: shipAct), **training**
(a train or study turn, the master present, a training place or training words:
routineRequested, tacticStudied), **command** (a planning scene, an officer or soldier present,
or words of battle plans: groundBattlePlanned), **fight** (a fight on or pending) and **battle**
(a ship or ground battle; no events of its own). The activity parts (goods, ship, training,
command) go one at a time: the scene itself first, then what the player's words name, then what
the state shows. A field can be situational too (`EventDef.partFields`: combatStarted's `ships`,
`sparringMode`, `engagedElsewhereRefs`): left out of the wire unless its part applies, still
valid when sent. The turn's parts are worked out once (`narrativeTurnInfo`) and used both for
the schema and for which events the reply may carry. The wire leaves out
`additionalProperties: false` (Zod still parses every reply and event). Tests:
`tests/ai/schemaParts.test.ts` (every situation under the cap; no situation loses an event it
needs).

**Plain words and field notes (D-523, D-529, opt-1).** Species, faction and role (npcIntroduced),
a minion group's kind and the terrain tags (combatStarted) and a choice's skill are plain words
the code resolves (`src/data/entityWords.ts`: an exact id or name, then word lists); an unread
word is never refused and goes to the review queue. No field carries a description in the wire:
the field notes are in contract.md and the turn's rules. An event may narrow its wire for the
state (`EventDef.wire`: traitMoment sends only the moments that can fire). Sizes: the core at its
largest 49% of the cap, every situation at most 66% (reports/opt-1.md).

### Intent call schema
This section is the single source for the AI schemas; `spec/ai-events.md` is superseded
history (D-31).

Every action that rolls dice or computes an outcome (training, Force use, tactics, healing,
hazards caused by the player's action, fights) enters ONLY through the intent and is
resolved in step b. One entry point per action (D-29).
```
intent: {
  actionType: dialogue | move | travel | train | study | fight | forceUse | investigate |
              heal | rest | sleep | other,
  targets: id[], references: id[], unknownNames: string[],
  skillId?: id,                          // the skill or ability the action uses
  proposedDifficulty?: trivial | easy | moderate | hard | extreme,
             // engine maps it to rating 10 / 30 / 50 / 70 / 90, clamped per action type
  requestedPacing?: moment | scene | montage | timeSkip, requestedSpan?: {amount, unit},
             // duration of the action; clamped to the pacing range by the engine
  activity?: { activityId, intensity?: casual | standard | intense | extreme,
               partnerRef?, teacherRef? },        // train / study (skills-and-activities.md)
  tactic?: feint | taunt | takePosition | disengage | surrender | useEnvironment,
  forceAbility?: id, effort?: light | standard | heavy | allOut,
  healing?: { source: medical | bacta | forceHealer, healerRef? },
  risk?: { type: fall | fire | explosion | crash | poison | exposure, severityHint: 1-3 }
             // a hazard the player's own action causes; resolved in step b
  sequence?: [ { kind: stance | tactic | maneuver | forceAction | strike, ..., aim? } ],
             // combat only: chained moves in the player's order, at most 5 (D-146; aim D-171)
  aim?: head | torso | leftArm | rightArm | leftLeg | rightLeg | leftHand | rightHand
             // combat only: "go for his head" aims the next strike (-2, chosen location; D-171)
}
```
- **Checks are engine-decided (D-37).** The engine decides whether a check, contest or
  perception roll is required from actionType, targets, skillId and state (a config table
  per action type), never from the AI. The AI may only propose a difficulty; the engine
  clamps it to the allowed range for that action type (config, e.g. dialogue
  trivial..hard, fight none: duels use rolls.md §3). A missing proposal uses the action
  type's default.
- Durations come from `requestedSpan` or the routine, clamped by pacing; intensity defaults
  to the activity's default. Neither is ever taken from the narrative reply (D-29).
- Sleep is an intent action (`actionType: sleep`, span from the intent) or part of a
  routine; the engine resolves it with the health and progression sleep rules (D-52).
- **Built in M3 (D-107):** train / study resolve `activity` (or the skill's default activity) through
  progression's resolveTraining and computeXp; the time passes with `occupation: activity`. An
  unknown or locked activity is refused with a reason and changes nothing. Sleep advances with
  `occupation: sleep` and ends with `sleepCompleted`. A UI-built intent enters as the `action` turn
  input (the sheet's Train button) and skips the intent call, like a choice.

### Narrative response schema
```
narrative: string       // may quote only numbers present in the resolved block
choices: [{ label, intent: { actionType, targetRef?, skillId? }, pacingHint?, threadRef? }]
                        // 2-5; compact intent (D-58), the engine fills the rest when clicked
scene: { presentNpcRefs[], moodTags[] }   // locationRef dropped: locationChanged is the only writer (D-84)
events: Event[]         // discriminated union on "type", filtered per turn
```
- A clicked choice's compact intent is expanded by the engine (default activity, span from
  pacingHint, default difficulty for the action type) and validated before step b (D-14 as
  amended by D-58).
- **Output budget (D-58, D-532).** The per-level output cap (§8) is the narrative length budget.
  JSON overhead (choices, scene, events, keys) is budgeted separately and added to
  `maxOutputTokens`, so structure never eats into the narrative: sized from the turn since
  opt-1 (`src/turn/outputBudget.ts`: opening 900, arrival 600, montage or skip 500, scene 500,
  command 400, otherwise 300).

### Event catalog (AI-sourced, narrative reply), by owning feature
The narrative reply carries only events with no dice, plus two deferred events (D-29).
Removed from the narrative schema (D-29): activityPerformed, forceUseRequested,
tacticDeclared and healingReceived. They are intent fields now (above).

| Event | Owner | Engine validation |
|---|---|---|
| timeElapsed {seconds, reason} | clock | only in the schema when the TurnDraft did not advance time; clamped to the pacing range; clamp logged (D-30) |
| sceneEnded {reason} | memory | hint for chapter close only |
| pacingSuggested {level, reason} | pacing | applied only if level = moment; else shown as a choice |
| locationIntroduced {key?, name, kind, region, parentRef?, description, moveHere} | locations | creation event; exact alias match to an existing place first; parent must exist (D-84) |
| locationChanged {locationRef} | locations | place exists; the only writer of currentId (D-84) |
| npcIntroduced {key?, name, species, faction, role, ageApprox, description} | npcs | species, faction and role are plain words the code resolves, unread words to the review queue (D-523, D-529); exact alias match to existing/canon first |
| npcStatusChanged {npcRef, state: active / dormant / departed} | npcs | the AI may not set deceased; deceased comes only from the health model (a resolved fight or hazard), a player choice at incapacitation, or a code-run Legends timeline event (engine source); deceased is one-way; `witnessed` removed (D-33); active added (D-65) |
| relationshipChanged {npcRef, delta -3..+3, reason} | relationships | npc exists; cap 1 per NPC per turn |
| factLearned {aboutRef, fact, importance, vision?} | memory | ref exists; cap 5 per turn |
| threadOpened {key?, title, stakes, deadlineHint?, entityRefs[]} | threads | refs exist |
| threadProgressed {threadRef, note} | threads | open thread |
| threadResolved {threadRef, outcome} | threads | open thread |
| flagSet {flag} | flags | registered, and `ai` is an allowed source for that flag (spec/flag-registry.md); rank-gating flags never are (D-33) |
| itemGained / itemLost {itemRef \| newItem{key?, name, kind}} | items | kind registered |
| routineRequested {priorities[], effort, spanHint} | routines | skills exist; applies to future time only, never to this turn |
| combatStarted {opponentRefs[], minionGroups[]?, stakes, terrainTags[], ambushClaim?, engagedElsewhereRefs[]?, sparringMode?} | combat | DEFERRED: applied at the start of the next turn's step b and narrated then; opponents exist (npcIntroduced or a tmp key first); ambush becomes a perception contest; minion groups by kind (D-157, D-158); sparringMode: a master's harsher stakes for one spar session, academy on the Sith path only (D-172); a spar is a session of bouts resolved like a montage (D-168) |
| holdBegun {holderRef, foeRef} | combat | someone here steps in so the player can get away (D-496; holds.md): the engine resolves their duel at once and keeps it hidden until the escape turn |
| opponentEngagement {opponentRef, engagedElsewhere} | combat | an opponent turns to fight an ally, or back (D-143 E); engine-checked against the fight |
| combatEnded {reason: interrupted, why} | combat | wounds end fights on their own; from the AI only interrupted, with the outside event (D-181); fled, surrendered and truce come from the engine (the player's beats, an engine-rolled fate, an accepted truce) |
| truceOffered {why} | combat | the opponent offers a truce; the player accepts it with a beat button, any other action declines it (D-181); not in a sparring session |
| forceVision {description} | force | narrative; may open a thread |
| hazardOccurred {hazard, severityHint 1-3, cause} | health | DEFERRED like combatStarted: a hazard the player did not cause; damage by health rules at the start of the next turn's step b. Hazards the player causes enter as intent.risk |
| emotionalEvent {type: grief / fear / anger / hatred / calm / pride / despair, intensity 1-3, cause} | progression (state of mind, mapping in progression-numbers §17) + alignment via selector-driven engine event | cap 1 per turn (D-36, D-54) |
| moralChoice {direction, weight 1-3, description} | alignment | cap 1 per turn; weight 3 dark + explicit player confirmation for a turn |
| promotionProposed {rank, grantedByRef, occasion} | ranks | requirements checked; rejected and logged if unmet |
| milestoneBeatAcknowledged {beatId} | progression | beat pending |

Summary-call event (source: summary call, D-57): chapterSummarized {chapterId,
chapterSummary, arcSummary}, owner memory. It is applied through applyEvents in its own
commit after the turn commit; if the call fails, the chapter stays summaryPending.

Player-sourced events (UI): stance/tactic at a beat, spare/capture/kill at incapacitation,
turn confirmation, routine edits, pins, review-queue resolution. Engine-sourced events
(emitted by handlers): woundInflicted, levelCrossed, threadEscalated, galaxyEventFired,
npcStatusChanged{deceased}, flagSet for engine-only flags, etc. They share the same
`applyEvents` path.

### Rules
- Events say what happened in the story. They never carry XP, levels, stat values, Vitality,
  wound severities, dates, alignment or dark-pressure values, ranks or roll results.
- References are IDs only (D-13). The context lists every ID the AI may use. New entities
  enter only through npcIntroduced, newLocation and newItem. An unknown ref is first matched
  against exact normalized aliases (case, whitespace, leading titles); there is no fuzzy
  match. If that fails the event is dropped and the name is added to `memory.review`.
- Validation is two steps: Zod, then engine validation. Failures are logged with the reason
  in the transcript and debug console, and dropped. Code never repairs or guesses.
- Narrative events that START something whose outcome needs dice (combatStarted, ambush,
  hazardOccurred) are DEFERRED: applied at the start of the next turn's step b and narrated
  then. The prompt tells the AI to end the narrative at the moment of engagement (D-29).
- **One entry point per action (D-29).** If the narrative events include an action the
  TurnDraft already resolved (same type and target), the event is rejected and logged.
- **Same-turn temp refs (D-32).** A creation event (npcIntroduced, newLocation, newItem,
  threadOpened) may carry a local key `tmp:1`, `tmp:2`, ...; later events in the same reply
  (and `scene.presentNpcRefs`) may use it. applyEvents maps each temp key to the ID it
  mints. A temp key used before its creation event, or never created, is rejected.
- **Apply order (D-32).** (1) entity creation events, (2) time (timeElapsed, when allowed),
  (3) everything else in reply order. Deferred events from the previous turn are applied in
  step b, before the intent's own resolution.
- **Per-turn caps (D-36, config `eventCaps`).** moralChoice 1 per turn; emotionalEvent 1 per
  turn; relationshipChanged 1 per NPC per turn; factLearned 5 per turn. Duplicates of the
  same type and target in one reply are merged first (first one kept, deltas not summed);
  events past a cap are rejected and logged.
- **One time writer per turn (D-30).** If the TurnDraft advanced time (duel exchanges,
  montage, skip, activity duration, sleep), timeElapsed is left out of that turn's schema.
  Otherwise the AI's timeElapsed applies, clamped to the pacing range.

### Legacy tag mapping (ai-contract-legacy.md)
| Legacy tag / scan | v2 | Note |
|---|---|---|
| SHEET JSON | dropped | code owns the character |
| WORLD JSON | dropped; location -> locationChanged, sceneNPCs -> scene | |
| Choices A-E / Custom | `choices[]` with compact intents (D-58) | free text stays the normal input |
| Pre-roll reply, NO_ROLL_NEEDED | intent call `checks` | |
| ROLL:, ROLL_OPPOSED:, ROLL_LABEL= | intent `checks`, engine rolls | |
| TIER_GAP= | dropped | rolls.md has no tier gap |
| TACTICAL= | intent.tactic (or a player beat action) | tacticDeclared removed (D-29) |
| COMBAT_START: | combatStarted | |
| COMBAT_ROUND: | dropped | engine counts exchanges |
| COMBAT_END: | combatEnded (non-wound endings); fate chosen by player at incapacitation | |
| TRAINING: | intent.activity (train / study), resolved in step b | XP by computeXp; activityPerformed removed (D-29) |
| COMBAT: | dropped | combat XP from the duel log |
| PROFICIENCY: | dropped | sub-abilities are skills with synergy |
| LOCATION= | locationChanged | |
| XP:, XP_<Stat>=, stat sets, `<Ability>=n` | dropped | |
| LIFE_STAGE=, RANK= | promotionProposed | life stage derived |
| MOMENTUM_WINDOW= | dropped | state of mind replaces it |
| WILL_OF_FORCE= | dropped (Q43) | moralChoice light |
| INJURY_ADD= | dropped | wounds from resolution, intent.risk or deferred hazardOccurred |
| INJURY_HEAL=, INJURY_HEAL_ALL, STORY_HEAL= | intent.healing (actionType heal) | healing over time by health; healingReceived removed (D-29) |
| OPP_INJURY_ADD / HEAL / HEAL_ALL / PERMANENT | dropped | NPC health is engine-owned |
| DOMINANT_HAND= | character creation; engine switch on hand loss | |
| FIGHTING_HAND= | player beat action | |
| PAIN_CHANNEL= | intent.forceAbility = painChannel | gate checked; forceUseRequested removed (D-29) |
| COMBAT_END_CRASH | engine rule (Q41) | |
| NPC_LIFECYCLE= | npcStatusChanged (active / dormant / departed); deceased engine-only | D-33 |
| RECURRING_RETURN= | dropped | NPC growth from elapsed time |
| HP=, FORCE/PHYSICAL/MENTAL_STRAIN=, FORCE_BARRIER= | dropped | health engine |
| SHATTERPOINT_PERCEIVED / ROLL / FOCUS / FOCUS_CLEAR / XP / MISREAD_RESOLVED | intent.forceAbility = shatterpoint; misread from a negative margin | focus/tunnel vision dropped (Q21); non-combat reads per force-catalog.md (D-63) |
| GENERATE_PROFILE=, PROFILE_STATS=, NPC_ROLL= | npcIntroduced | stats by npc-generation |
| INTERACTION= | relationshipChanged + scene presence | |
| KNOWN_PERSON= | npcIntroduced / factLearned | |
| PENDING_EVENT= | threadOpened with deadlineHint | |
| NPC_AGENDA= | threadOpened with the npc in entityRefs | |
| RESOLVE_EVENT=, RESOLVE_NPC_AGENDA= | threadResolved | |
| SCENE_NPCS= | scene.presentNpcRefs | |
| GALAXY_EVENT= | dropped | galaxy events are code-driven (Q49) |
| ALIGNMENT_XP=, ALIGNMENT=, DARK_PRESSURE=, SURRENDER_DISCOUNT= | moralChoice / emotionalEvent | values dropped |
| AGE= | dropped | age derived |
| CREDITS= | deferred to the equipment spec | no credit events before it (D-27) |
| "Time Elapsed:" prose, "It is now Day N" | timeElapsed {seconds} | clock clamps; omitted when the TurnDraft advanced time (D-30) |
| All 16 prose regex scans (strain, barrier, XP, dates, combat end, markdown sheet) | dropped | no narrative parsing |
| [OVERRIDE], [LORE CHECK], [SYSTEM EXPAND], [WORLD ADJUST], [CORRECTION], [AUTHOR NOTE] | OOC call: read-only, no events in its schema (Q58) | corrections via debug console only |
| BEGIN_GAME | opening turn type | |

---

## 4. Turn pipeline

### Decision: two steps, with a one-call fast path (D-14)
A single call cannot roll dice before the narrative is written. Gemini function calling would
let the model request a roll mid-generation, but that is still two HTTP requests and loses
the small cheap intent model. So the turn is two calls when needed, and one call when the
intent is already known:

```
player input
  ├─ typed text ──────────────> a. INTENT call (light model, small schema)
  ├─ clicked choice ──────────> compact intent attached to the choice, expanded by the
  │                              engine and validated -> skip a.
  └─ combat beat button ──────> structured player event -> skip a.
b. RESOLVE (engine): first the previous turn's deferred events (combatStarted, ambush,
   hazardOccurred), then every action in the intent: checks the engine requires, contests,
   activities (fatigue and XP for the requested span), Force use, tactics, healing,
   intent.risk hazards, sleep, duel exchanges up to the next beat, montage / skip day loop.
   Output: a frozen TurnDraft {intent, resolved results, timeAdvanced?, rng state after,
   report}.
c. NARRATE call (Flash): prompt sections + context + TurnDraft -> response schema (without
   timeElapsed when the TurnDraft advanced time).
d. VALIDATE events -> applyEvents -> COMMIT (state + transcript entry in one IndexedDB
   transaction) -> RENDER.
e. After commit, if the chapter closed: the summary call (light model) returns
   chapterSummarized, applied through applyEvents and committed in its own transaction
   (D-57).
```

- Context building is pure and runs once per call; it never mutates state (fixes R4).
- The TurnDraft is computed once. Every retry reuses it; dice are never re-rolled.
- Failure handling (D-16): if the narrative reply is truncated (`finishReason` MAX_TOKENS),
  one automatic fresh call with a larger output budget, counted in the usage meter, unless
  the setting `autoRetry` is off. Every other failure (invalid JSON or schema, rate limit,
  network) shows an error with a Retry button; no automatic call. Partial replies are never
  stitched.
- Typical cost per turn: 1 call (choice click, combat beat), 2 calls (typed input), plus 1
  light call at chapter close.

---

## 5. Context building and prompts

### Prompt sections (`src/ai/prompts/*.md`)
| File | Used by |
|---|---|
| core-gm.md | narrative: role, Legends-only rule, tone, the character is generic (name from state) |
| contract.md | narrative: how to use events, refs and choices; never state numbers not given |
| pacing-moment.md, pacing-scene.md, pacing-montage.md, pacing-timeskip.md | narrative: reply format and length per level |
| combat-narration.md | narrative while combat is active: narrate the exchange log |
| force-narration.md | narrative when a Force use was resolved |
| opening.md | first turn: backstory facts -> opening scene |
| intent.md | intent call |
| chapter-summary.md | summary call |
| ooc.md | OOC read-only call |

Features add their own `promptSection` (e.g. ranks adds trial-scene instructions when a trial
is active). No engine constant or table is copied into a prompt (R5): prompts point to values
that the state block supplies. Prompt files use plain quotes, never backticks.

### Request sections and token caps (config, `src/ai/context.config.ts`)
| Section | Cap (tokens) | Contents |
|---|---|---|
| gmRules | 5,000 | core-gm + contract + the turn's rules (pacing section, the fight's sections, the opening, the parts' and events' rules) |
| world | 1,000 | the day-stable lines (D-530): the Order's seat, rank names, leaders and control, canon figures here, the era rules of the character's side, closed worlds; reported, never cut |
| state | 1,500 | character summary, derived levels for relevant skills, health status, clock, pacing, scene, combat state, valid IDs list; the focus IDs always fit (D-530) |
| recentTurns | 8,000 | the newest 10-15 raw turns that fit, never split |
| memory | 4,000 | retrieved facts, chapter summaries, pinned facts (section 7) |
| lore | 3,000 | retrieved lore chunks |
| arc | 1,000 | arc summary |
| (uncapped, small) | | resolved block (TurnDraft), player input, tier beats pending |

**Order (D-530, opt-1 C1).** The stable text comes first, so a repeated request starts the same
(Gemini's implicit cache): the system text is the standing rules (core-gm, contract, the story
flags); one exchange before the history carries WORLD, LORE and ARC; then the history (sliding in
steps of `HISTORY_STEP`); then the turn's message: RULES FOR THIS TURN, STATE, MEMORY, RESOLVED and
the player's action. The year's timeline rows go in full on the opening, a new year, a new world or
when the player asks; otherwise one line for the year (the rows about who and where is in play stay).

The builder estimates tokens as characters / ratio. The ratio starts at 4 and is calibrated
per model from Gemini `usageMetadata.promptTokenCount` (no countTokens request; D-26). It
enforces every cap and reports estimated and actual usage per section to the debug console.

Pacing changes the caps (config): montage and timeSkip shrink recentTurns to 4,000 and raise
memory; output caps per level are in section 8.

### Lore retrieval
- Build time: `scripts/build-lore.ts` reads `Docs/SWRPG lore/*.md` (read-only), splits by
  heading into chunks, and tags each with an era range (parsed from the section headings, e.g.
  "MANDALORIAN WARS — 3,976–3,960 BBY"), entity names (character headings), canon IDs and
  location names. Output: `src/lore/generated/lore-index.json` (gitignored), regenerated
  before `dev`, `build` and `test`. A test checks the output is deterministic.
- Run time: filter to chunks whose era range contains the current date; score by overlap
  with scene NPC canon IDs, the current location and the intent's references; fill to the
  3,000 cap. Upcoming timeline events are included only when code decides they are relevant
  to the scene (Q49), never as a future list.
- As built in M2 (D-81, D-93, D-95): character and timeline files only (Force file in M6);
  stats and game-meta sentences stripped; timeline rows up to the current year (10 years
  back); a person's entry only when that person is in play (canon ID, name, or the player's
  words), never for a shared place, since entries span whole lives. The builder is
  `src/turn/context.ts`; the caps are in `src/ai/context.config.ts`.

---

## 6. Provider interface

```ts
interface ModelProvider {
  generateStructured<T>(
    schema: ZodType<T>,
    messages: Message[],
    opts: { callType: 'intent' | 'narrative' | 'summary' | 'ooc';
            maxOutputTokens: number; temperature: number; thinkingBudget?: number }
  ): Promise<{ data: T; usage: Usage; finishReason: FinishReason }>;
}
```
- Adapters: `gemini` (fetch; API key in the `x-goog-api-key` header, read from localStorage;
  never in a URL) and `fixture` (replays recorded responses; tests).
- Model per call type in one config value: `models: { intent, narrative, summary, ooc }`.
  Defaults: narrative = current recommended Flash, others = Flash-Lite; check the current
  names at M1 (Q59).
- Thinking budget set per call type, so small calls never come back empty (legacy sim bug 21).

---

## 7. Story memory and request budget

### Layers
1. **Transcript**: every turn in IndexedDB, never deleted, never sent whole.
2. **Fact records**: npcs, relationships, locations, items, factions, threads, facts. Owned by
   code, written only through events.
3. **Chapter summaries**: written once at chapter close, never rewritten. Tags (entityIds,
   locationIds, threadIds, dayRange, turnRange) are computed by code from the chapter's
   applied events, not by the AI.
4. **Arc summary**: capped at ~1,000 tokens, updated in the same call as each chapter summary.
5. **Recent raw turns**: the newest 10-15 that fit the cap.

### Entities
Stable IDs (`npc:`, `loc:`, `item:`, `fac:`, `thread:`) with alias lists. The AI references
IDs. Unknown names go to `memory.review`; the player resolves them in the People tab (map to an
existing entity or create one). Nothing is created silently.

### Chapter close (code decides; D-17)
Close when any of: the location changes to a different major location; a skip of 7+ days;
an AI `sceneEnded` hint with at least 8 turns in the chapter; 30 turns (config). Montages and
skips are always their own chapter (Q56). After commit, one light-model call returns
`{chapterSummary, arcSummary}` as a `chapterSummarized` event (source: summary call), applied
through applyEvents and committed in its own transaction, never written outside applyEvents
(amended by D-57). If it fails, the chapter is `summaryPending` and is retried at
the next close; its raw turns stay in the transcript. Boundaries are turn IDs, not array
slices, so turns played meanwhile are never lost (legacy story-memory bug 1).

### Retrieval (`src/memory/`)
Weights, the recency rule for unrelated items and the name-mention signal are in D-83 and D-85.
- Inputs: scene NPCs, current location, entities referenced in the intent, open threads.
- Score = tag overlap (weighted per kind) + recency decay + open-thread bonus.
- Each section fills up to its cap in score order. Pinned facts are always included: the
  character's master and apprentices, open promises and debts, lasting injuries (engine pins,
  derived by a selector), and player pins (the only stored pins, D-46).
- The scorer is an interface, `Scorer { score(item, query): number }`, combined by a
  `CompositeScorer`. An embedding scorer can be added later without changing callers.

### Call budget
Normally 1-2 calls per turn (intent on the light model when needed, narrative on Flash). The
chapter summary runs on the light model, only at chapter close. Models per call type are
config. Since D-531 (Flash for the big moments, a Settings switch, on by default) an ordinary story
turn uses Flash-Lite with Flash as the last fallback, and the turns the code picks (the opening, a
fight's or battle's end, a time skip, a major world event) and chapter summaries try Flash first.
The slow-call cap (m9-tune C, D-565): that first Flash try gets one attempt of at most 25 s
(`PREMIUM_WAIT`), with no retries on it; with no reply by then the call goes once to the call type's
main model (Flash-Lite) with its usual retries, and the status line's counter names the model it now
waits on. A narration check's retry always uses the main model. `/simulate slow <n>` (dev) stalls the
next n requests until their time limit.
A few typed phrases ("I wait", "continue") skip the intent call (D-530 C5). No continuation calls and no stitching; the only automatic extra call is the
truncation retry (section 4).

### Usage meter
Counts requests per model per day, resetting at midnight America/Los_Angeles (computed with
`Intl.DateTimeFormat`), and input tokens per call. Shown in the UI header; warns when
approaching the per-model RPM, RPD and TPM limits the player sets in settings.

---

## 8. Pacing

Four levels, stored in `pacing.level`. Per level (config):

| Level | Time per turn | Reply | Output cap (tokens) |
|---|---|---|---|
| moment | 5 s - 15 min | close detail, one beat | 700 |
| scene | 15 min - 12 h | a scene | 1,000 |
| montage | 1 - 120 days | the montage report narrated, highlights | 1,200 |
| timeSkip | 7 days - 10 years | the skip report narrated, key changes | 1,200 |

- Each level has its own prompt section, reply format and token caps.
- **Settling-in**: starts on arrival at a new major location or a new life stage. Favors moment
  for 14 in-game days or until the key NPCs are met (config). No skip suggestions during it.
- **Staleness**: 21 in-game days in one location with no new NPC, thread or location sets a
  flag in context; the choices must include at least one forward jump tied to a story hook. If
  the AI omits it, code appends a deterministic choice "Skip ahead: <top open thread>" and logs
  it (D-18). Suggest only; never auto-skip.
- Automatic switches only go to moment (combat, ambush, Dying, urgent interruption).
- The intent call reports the requested pacing level and time span.
- Settling-in and staleness are evaluated by the pacing day hook (§10, step 9).
- This section holds the prompt pack's pacing spec ("the pacing spec" in older text; D-59).

---

## 9. Advancing time

- Montage and timeSkip advance day by day through the engine (`state/advanceTime`).
- Each day runs the single ordered hook list in §10 (routine blocks first, interruption check
  last). There is no other per-day sequence (amended by D-35).
- A significant event interrupts: the loop stops at that day, pacing switches to moment, and
  the partial report is returned.
- A skip ends in the morning (the routine's wake time) unless the story sets a time (Q48,
  copied by D-63).
- **Rest and sleep (D-52).** Elapsed time not covered by an activity is rest (recovery rates
  from progression-numbers §3 and health §2-3), in story turns as well as in jumps. Sleep is
  an intent action (or a routine block) resolved by the engine; 7 h+ of sleep resets the
  meters and Vitality per the specs, 5-7 h and under 5 h carry fatigue over.
- Relationship drift continues during jumps (training partners and teachers gain from shared
  sessions; others drift slowly toward neutral).
- The AI receives the report (training-routines sec 8) and narrates it; it invents no stat
  outcomes.
- The legacy training simulator is the montage activity type; routines feed it.
- **As built in M4 (D-130, D-139).** `src/state/advanceRoutine.ts` runs a jump one day at a time as
  real timed segments through advanceTime: free time (rest) to bedtime, sleep to the wake time,
  sleepCompleted, then the scheduler's sessions (resolveTraining, the story turn's code path) with
  occupation activity and the conditional rests. The sessions are §10 slot 1; midnight falls in the
  night, so every day-end hook runs after them. A span of more than 12 hours picks montage (up to
  120 days) or time skip (to 10 years); the jump ends at the wake time; the report
  (`src/state/montageReport.ts`) is narrated; afterwards pacing is moment if interrupted, else scene.

---

## 10. Clock

- One clock feature is the only writer of `clock.now`. Dates are integers (absolute day +
  second of day, 0..86399), never strings (D-23, amended by D-30: seconds, not minutes).
  Display formats BBY/ABY with the calendar below.
- One time writer per turn (D-30): the TurnDraft's advance, or else the AI's `timeElapsed`
  {seconds}, checked against the current pacing level's range and clamped with a logged
  reason. Never both.

### Calendar (D-38; design choices, logged as such)
Legends gives 12 months and 368 days (D-03). The rest is a design choice:
| Rule | Value |
|---|---|
| Months | numbered 1-12; months 1-8 have 31 days, months 9-12 have 30 (248 + 120 = 368) |
| Years | signed: BBY negative, ABY positive; year 0 exists, as in the lore timeline (0 BBY = 0 ABY, the year of the Battle of Yavin), shown as "0 BBY/ABY" |
| Absolute day | day 0 = day 1 of month 1 of 1 ABY; year y starts at day 368 * (y - 1) (so year 0 is days -368..-1 and 1 BBY, y = -1, is days -736..-369) |
| Weeks | 7-day weeks run continuously across years; absolute day 0 is weekday 1, weekday = ((day mod 7) + 7) mod 7 + 1 |
| Labels | numbered months and weekdays (Q47); time-of-day labels derived from now.second |

### Day loop: one ordered hook list (D-35)
Every time-based feature registers `onTimeAdvanced(slice, step: TimeStep, ctx)`, the same
signature as §11, where `TimeStep` = {kind: subDay / day, fromAbs, toAbs (day + second),
seconds, occupation: rest / activity / sleep (M3, D-107; default rest), jump: montage or time skip (M4, D-134: only jumps roll world events and stop on an interruption)}. advanceTime calls the hooks in this fixed order (registry order, documented and
tested), once per day for day steps:
  1. routines: the routine's blocks in 30-minute steps (fatigue and XP via progression and
     health); in story turns, the TurnDraft's resolved activities take this slot
  2. health (healing, meter recovery, rest and sleep, dying timer)
  3. progression (rust, bank release, state-of-mind easing, grief, willpower reset,
     fightsToday and daily combat XP reset)
  4. alignment (drift, pressure decay, notice rolls)
  5. npcs and relationships (drift; NPC levels are derived from date, so aging is free)
  6. threads (deadlines, escalation, rumors, rival progress)
  7. ranks (selection rolls, trial eligibility, Council bypass check, milestones)
  8. world (owns the weighted event rolls and the scheduled Legends timeline events, faction
     state)
  9. pacing (settling-in, staleness)
 10. interruption check (stops the loop on a significant event)
- Sub-day steps (moment and scene) call the same hooks with `kind: subDay`; hooks that only
  act per day ignore them. Midnight crossings split the step and run the day hooks.
- §9 (advancing time) and §11 (module contract) refer to this list; there is no other.
- Required tests: multi-month skips; month and year rollover in the 368-day calendar,
  including 1 BBY -> 0 BBY/ABY -> 1 ABY and the 31/30-day month boundary (month 8 -> 9); the
  weekday continuing across a year boundary (day 0 is weekday 1); a birthday during a skip
  (age derived, notice in the report); an interruption mid-skip (state equals the state at
  the interruption day); the hook order is fixed; a 34-exchange duel advances the clock by
  the sum of its rolled 5-10 s exchanges, to the second.

---

## 11. Feature module contract

```ts
interface FeatureModule<S> {
  id: string;
  version: number;
  initialState(ctx: InitCtx): S;
  stateSchema: ZodType<S>;
  events: Record<string, {
    schema: ZodType;                       // composed into AI / player schemas
    source: ('ai' | 'player' | 'engine')[];
    handle(slice: S, event, ctx: ApplyCtx): { slice: S; emit?: Event[]; reject?: string };
  }>;
  onTimeAdvanced?(slice: S, step: TimeStep, ctx: ApplyCtx): { slice: S; emit?: Event[] };
  selectors: Record<string, (state: GameState) => unknown>;
  promptSection?(state: GameState): string | null;
  contextContribution?(state: GameState, budget: number): ContextPart;
  ui?: PanelSpec;
  migrations?: Record<number, (old: unknown) => unknown>;
}
```
- One registry (`src/state/registry.ts`) lists all features in the §10 hook order;
  `onTimeAdvanced` uses the §10 `TimeStep` signature everywhere (D-35).
- applyEvents implements the §3 rules: temp refs, apply order, per-turn caps and
  de-duplication, and rejection of narrative events the TurnDraft already resolved.
- `applyEvents(state, events, ctx) -> { state, applied[], rejected[{event, reason}] }` routes
  each event to its single owning feature, then runs emitted events (max depth 4; deeper is a
  bug and throws in tests). It is pure: `ctx` carries the RNG and clock.
- Event schemas are defined in their features; `src/ai/schemas/` only composes them (D-12).
- Features read other features' state only via exported selectors; ESLint enforces it.
- `src/engine/` keeps the shared math; `src/features/` holds the features.

Feature list: clock, pacing, character, progression, health, combat, force, alignment, npcs,
relationships, locations, threads, flags, items, ranks, routines, world, memory; M8 adds economy, droids, traits and battles (ship battles, D-517; spec/ship-battles.md).

---

## 12. Progression

Full targets and the legacy verification are in `spec/progression-targets.md`; the numbers
are in `spec/progression-numbers.md`, `spec/combat-xp.md` and `spec/training-routines.md`.
This section is the architecture.

- **Curve.** Time to reach level L at a steady rate ~ L^1.75: `XP(L) = K * L^1.75`, levels
  derived from XP. K is solved by running the Average profile through the real day loop
  (fatigue, age factor, rust) so it reaches 41 in 16.0 years. All constants live in
  `src/data/progression.config.ts`, each commented with the target it serves.
- **Average profile schedule (D-40).** The Average profile is a Jedi Guardian on the
  standard routine: the Order requirements for its rank (ranks.md §1a) as fixed
  commitments, filled up to the D-25 training budget by archetype shares, 300 training days
  per 368-day year. From Knight on, the main specialty takes a 0.5 share (D-41). K solves
  to 14.69 with it, and to 15.18 once D-67 was decided with the natural baseline (D-102;
  docs-v2/calc/progression-sim.mjs). Obi-Wan, Anakin and Luke use the same
  structure and change only effort (hours), talents, teachers, rank ages and combat events.
- **XP unit** = effective practice hours. Fatigue, challenge factor, drill ceiling, combat
  integration and willpower follow progression-numbers.md exactly.
- **Activity weights** are normalized to sum to 1 and split XP (0.75 main / 0.25 secondary
  share). Never additive. Synergy spillover is the only extra XP and is capped at 25%.
- **Speed multiplier M** (D-21, spec kept): talent (1.0-1.8) x cross-talent (1.0-1.1) x
  instruction (0.90-1.23: solo 0.90, partner 0.95-1.00, teacher factor up to 1.15 plus
  aptitude +/-0.05 and bond +0.03) x age (0.75-1.25 by category) x state of mind (0.80-1.30)
  x alignment (0.6-1.3 by ability side), capped at 2.8. Focus comes from hours and weights,
  not M. Combat experience comes from combat XP, E and CI, not M.
- **4.0x pace clamp (D-48).** A mechanism, not only a test: per skill, over a rolling 365-day
  window, credited XP cannot exceed 4.0 x the Average profile's yearly main-skill XP at the
  character's age x (the character's share for that skill / the Average main share). The
  excess is discarded and logged. Banked drill XP released after combat is excluded.
  Tests 2 and 24 of progression-numbers check it (progression-numbers §5).
- **One function**, `computeXp(session)`, serves every source: story turn activities,
  montage and skip days, missions, combat. Training sessions use hours, intensity, challenge,
  weights, M and a code-rolled outcome (mean 1.0); breakthroughs are the 4% x1.75 outcome,
  logged. Combat sessions take the combat branch (D-55): exchanges from the duel log,
  combat-xp.md §1 exactly, and the fight outcome (won / lost / fled / truce) instead of the
  rolled session outcome.
- **No skill-tier gates** (D-20). Lightsaber forms are gated by the drill ceiling (25 + E),
  combat Force abilities by combat integration, and teaching by the teacher factor. Physical
  stats and non-combat Force abilities have no gates. Crossing 21, 41, 61, 81 or 101 adds a
  `tierBeatsPending` entry; the next scene acknowledges it (a master's recognition, Temple
  reputation) and a fact record is written. It never holds back XP or levels.
- **Ranks** (Knight, Master, Council) are story-granted with skill minimums (ranks.md); the AI
  can only propose.
- **Natural baseline (D-102).** Strength, Agility and Endurance start at half the body cap
  for the age and species, Willpower at an age curve; training adds on top in XP terms
  (progression-numbers §11a). Levels stay derived.
- **Closed form (D-105).** NPC and created-character levels use measured phase paces per
  archetype (npc-generation §1, §3), so they match the day loop within +/-0.3 level.
- **Form plans and the fundamentals transfer (D-118, D-119).** Initiates train Shii-Cho; from
  Padawan a form plan splits the master session and the solo hour among any forms, with an
  optional Knight+ plan. A form's first session starts it at 0.75 x the highest form (outside the
  clamp). The calibration targets apply to the highest form; K = 11.683 (D-120 rank-minimum reset
  and proportional fill trimming).
- **Physical performance** = min(trained level, species body cap for age) + Force boost
  (grows with Force Control and body abilities). The boost offsets decline so effective
  performance can peak in the 60s, but age wins eventually. Force, knowledge and technique
  skills are not age-capped.
- **Lifetime test**: the Average profile runs 95 in-game years (so its Legendary target at
  77.5 years is inside the run) and the other three profiles run 70, through `advanceTime`
  with real routines and scripted combat events (amended by D-49). Fails if any milestone is
  outside +/-20% of its target, if any profile beats the max (Anakin) profile's pace, or if
  any pace exceeds 4.0x.

### Legacy features this changes
| Legacy | v2 |
|---|---|
| 100 x 1.07^n curve | K * L^1.75 |
| Story-turn tier multiplier (up to x3.5) and AI-chosen outcome (up to x3) | removed; one computeXp with code-rolled outcome |
| Additive secondary weights (~2x total) | normalized weight split |
| Flat talent multipliers (x1.2-1.3, Battle Meditation x3.33) | domain talent levels inside M; special talents become unlock flags (Q17, D-05) |
| Strain talents (Iron Mind, Natural Telekinetic Burst, Unbreakable Spirit) | small health bonuses, e.g. +0.5 meter capacity (Q18) |
| Momentum windows | removed; state of mind and rolled breakthroughs (Q46) |
| Proficiencies / sub-ability percentages and trickle | sub-abilities are main-curve skills linked by synergy (Q19) |
| Shatterpoint 500 x 1.07^L track | an ability on the main curve, shatterpoint perception only, XP cost x3 |
| Training simulator | montage activity type with the routine scheduler |
| COMBAT: / COMBAT_END XP | per-exchange combat XP from the duel log |

---

## 13. Saves

- **Storage**: IndexedDB through a `Storage` interface (an in-memory implementation is used in
  tests; no fake-indexeddb dependency). Stores: `campaigns`, `snapshots` (autosave + 5
  slots), `transcript` keyed by {campaignId, branchId, turn}.
- **Autosave** happens in the turn commit transaction. Saving mid-combat and mid-montage is
  allowed: all state is serializable (Q60).
- **Branches**: loading an older slot and playing on starts a new branchId, so no transcript
  entry is ever deleted.
- **Envelope**: `{format: "swrpg-v2", envelopeVersion, featureVersions: {id: n}, savedAt,
  state}`. Load runs envelope migrations, then each feature's migrations from its stored
  version, then validates the whole state with Zod. A number outside its schema range is
  clamped to the range with a logged warning and the load goes on (D-176); a structurally
  broken save (wrong types, missing or unknown fields, a failed migration, a newer version)
  is refused with a message; there is no partial load. Each migration ships with a fixture test.
- **Export / import**: one JSON file with the envelope (state includes fact records, chapter
  summaries and arc summary) plus the transcript.
- **V170 saves are not imported**; v2 starts a new campaign.
- **Backups and the installed app** (m9-release B, D-559): the export goes through the share sheet where it can take a file (the iPad), else a download; a reminder after 5 chapters or 7 days since the last export (`persist/backup.ts`; the record in localStorage). The app asks for persistent storage on start and shows it, with the space used, in Settings. On iOS the Home Screen app's storage is its own, apart from Safari's: a first-run note says so. Steps for Jared: docs-v2/install.md.

---

## 14. Testing

- **Engine**: a unit test for every function, and every spec's "Required tests" list.
- **Features**: handler tests for valid events, invalid events (rejected with a reason) and
  onTimeAdvanced hooks.
- **Pipeline**: recorded model responses in `tests/fixtures/ai/*.json`, replayed by the
  fixture provider. Covers: happy path; invalid event dropped; unknown ref goes to review;
  truncation gives one retry with identical dice; autoRetry off gives no retry; a 429 gives no
  automatic call; a choice click makes one call; chapter close makes the summary call;
  OOC calls change nothing.
- **Architecture**: lint boundaries; a test asserts every event type has exactly one owner
  and every tag in ai-contract-legacy.md appears in the mapping table; every composed response
  schema stays under the size cap.
- **Determinism**: same seed and inputs give identical state (duels, montages, NPCs).
- **Lifetime test** (section 12) runs in `npm run test:lifetime` and `npm run test:all`, not in `npm test` (CLAUDE.md golden rule 6): test:all at the end of each milestone and before any change to progression numbers.
- `npm test`, `npm run typecheck` and `npm run lint` must pass before any task is done.

---

## 15. Build order

These milestones replace the prompt pack's Phases 3-8 (D-28; the table is amended by D-34 and
D-56). Each milestone is its own session: plan mode first, then build. The specs (and the
pack prompts, where a section is not yet in this file) are checklists for the matching
milestone. Each milestone ends **playable locally (`npm run dev`), tested and committed** on
the `rebuild` branch. Nothing deploys to GitHub Pages until the Phase 9 cutover; the deploy
workflow keeps its main-only trigger. Since m9-release (D-559) it builds the app and publishes `dist/`: the
manifest and icons (`public/`), and a hand-written service worker (`sw/service-worker.js`, written to `dist/sw.js` with
the build's file list by a small plugin in `vite.config.ts`; no PWA framework) that caches the app shell for offline
starts and shows "A new version is ready: reload" for a new build. `npm run build` checks the result
(`scripts/check-dist.ts`): every path relative, for the `/Swrpg/` project path.

The clock and the module contract come first, before any feature.

| # | Milestone | Contents | Playable as |
|---|---|---|---|
| M1 | Core and talk to the GM | Scaffold (Vite, TS strict, Vitest, Zod, ESLint); rng; calendar math; basic roll and checks as pure engine (rolls.md §1, §2, §7; D-34); FeatureModule, registry, applyEvents (temp refs, apply order, caps); clock in seconds and advanceTime (hook order, tests); pacing (moment, scene); provider, gemini and fixture adapters; settings and API key; minimal character (name, birth date, start date); two-step pipeline with the choice fast path and engine-decided checks; transcript and autosave; usage meter | Free story with a working clock and real dice |
| M2 | Memory and lore | npcs (identity), locations, threads, facts, relationships; People tab and review queue; chapters and arc (chapterSummarized); context builder with caps and report; lore index and retrieval; export/import | Long campaigns that remember |
| M3 | Progression and creation | Skills and activities (spec/skills-and-activities.md), curve, fatigue meters, computeXp, synergy, rust, state of mind, intent-driven activities (train / study / sleep), rest, the 4.0x clamp, NPC closed form and the Human body-cap table (moved from M5/M8, D-56), the species table and natural baseline (D-102, D-103), computed character creation, sheet UI, tier beats | Train in story and grow |
| M4 | Time advance | Montage and timeSkip, routine scheduler, settling-in and staleness, thread deadlines, weighted events, interruptions, lifetime test (scripted combat via combat-xp.md math) | Skip months and years |
| M5 | Combat and health (**complete**, 2026-11-20; D-143..D-275) | Duels and beats (sequences, Force actions, sparring sessions, aimed strikes), Vitality, wounds by weapon and margin, healing (medical, bacta, Force healing), lasting injuries and prosthetics, NPC generation (talents, variance, minions by kind, canon era rosters), combat XP, E and CI from the duel log, the drill ceiling and bank, the Force meter module; lifetime test re-run with real duels on 6 seeds | Fight |
| M6 | Force and alignment | Catalog data, Force meter, Force use, combat integration, Shatterpoint, alignment, dark pressure, concealment | Use the Force |
| M7 | Ranks and milestones | Ladders, trials, standing, Order requirements, Council of Reassignment, Council bypass, flag registry sources for rank flags | Advance in the Order |
| M8 | World | Timeline events, factions, renown, equipment spec and items/credits, species table | A living galaxy |
| M9 | Polish | Save slots UI, migrations hardening, responsive layout (iPad first), debug console | Release candidate (Phase 9 cutover) |

**M5 complete (2026-11-20).** Built and tuned over five browser passes and a final check (docs-v2/testing/): duels with beats, typed sequences and Force actions, sparring sessions, Vitality and wounds by weapon and margin, healing, lasting injuries and prosthetics, NPC generation and minions by kind, capture by subduing, morale and Sith withdrawal, the narration check, combat XP and the lifetime harness with real duels. Last runs: test:all 1089/1089, sweep with no issues, spread with every gate on all 80 lifetimes (D-275 and the decisions before it).

### Recorded for M5 (D-122, Jared)
- **Niman (Form VI) in combat:** matchups 0 in every situation (rolls.md §5). Force abilities used
  while fighting in Niman get half the combat-integration penalty (progression-numbers §8: the
  G-based effective-level loss, strain multiplier and misfire chance are halved).
- **Jar'Kai:** dual blades (needs the equipment, M8 equipment spec) and Niman 30+. Jar'Kai and
  Niman are linked by 0.25 variant synergy (both ways, progression-numbers §14).
- The progression-side Niman rules are built in M3 (D-121).

### Future work recorded during M5 (D-143, D-144, D-155)
- **Canon rosters for every era (D-155).** Every lore era gets a canon roster with the same level of detail as era 09
  (births, deaths, dated level snapshots, roles over time; presence computed from the campaign date), one file per
  era in `src/data/canon/` matching `Docs/SWRPG lore/SW_Characters_NN_*.md`, added over time. Era 09 came first only
  because it is Jared's preferred start; the system favours no year.
- **Legacy-era One Sith academy (D-144):** add to SITH_ACADEMIES if a Legacy-era campaign is supported and the lore
  supports live-blade training.
- **A full ally side in duels (D-143 E):** allies fight their own engagements; until then they are story-only and
  opponents can be marked engagedElsewhere.
- **Character traits (D-143 M, end of production):** first entry Tactical Fighter, +1 to the sequence cap. Traits are
  also where specialists improve against odds that stay as they are for the average fighter (Jared, D-243): for
  example a gunslinger trait for a blaster career (the smuggler at 30 against 4 line troopers in the open wins 64%,
  accepted as is for an untraited career). Blink (Jared, 2026-11-20; D-267; record only, not built): a latent
  precognition for a character who is not Force-sensitive (Legends: Nova Stihl), a small version of precognitive
  defense with no Force load.
- **M8 equipment (D-158):** saber-resistant armor and weapons for anyone but Mandalorians (cortosis weave, personal
  beskar, phrik); until then STUB_WEAPONS gives saber resistance only through the Mandalorian beskar-by-era rule.
- **M6 secondary-form growth (Jared, 2026-11-18):** fighting experience should partly carry over between forms. Design
  default to evaluate: a secondary form's drill ceiling uses its own E plus a share of the main form's E, and fighting
  in a secondary form earns E for that form. Measured stall (step 9): second forms reach about 40-53 and then gain about
  3 levels in 20 years (Average Ataru 41.5 at 40, 44.8 at 60; Obi-Wan Ataru 51.0 / 52.9; the swordmaster 40.4 / 43.6),
  because E grows only in the form group fought with and peer sparring E stops at 15.
  **Settled (D-278; not built):** own E plus half the main form's E (design default, tuned with the lifetime harness);
  fighting in a secondary form during a duel earns E for that form. Lore: "Form Rules (M6)" in the Force lore file.
- **M6 free form switch (Jared):** a form change costs 0 advantage when both forms are at 61+ (Master tier), with the
  secondary-form growth above and cleave. **Settled (D-278; not built):** 0 advantage when both forms are 61+; below
  that the M5 switch cost applies. Lore: "Form Rules (M6)".
- **M6 Makashi precision (Jared, D-187; not built):** the aimed-strike penalty (D-171, -2) scales with Makashi level
  while fighting in Makashi: -2 at 0 to 0 at 61+ (design default, linear). No effect in any other form. **Settled
  (D-278; not built):** as written. Lore: "Form Rules (M6)".
- **M6 marks of contact as techniques (Jared, D-187; not built):** **Settled (D-278; not built):** the Force lore file's
  "Form Rules (M6)" section now has the lore entry with all nine marks (sun djem: disarm action; shiim: no aiming
  needed; cho mai: hand; cho sun: arm; cho mok: limb; shiak: torso; sai cha: head; sai tok: torso, higher difficulty;
  mou kei: one aimed strike hits two limbs, higher difficulty), shared by every Jedi form; each targeting mark is a
  learnable technique. The numbers below are still set at build time. Earlier record: learnable techniques, each lowering the aimed-strike
  penalty for its own target location from -2 toward 0 with technique skill: cho mai (the weapon hand), cho sun (the
  weapon arm), cho mok (a limb, arm or leg), mou kei (a circular cut through several limbs: one aimed strike may hit
  two limb locations, at a higher difficulty), sai cha (decapitation: head) and shiak (a stab: torso). Both items feed
  the D-171 aimed-strike rule only. *Lore (D-188):* Docs/SWRPG lore/SW_Lightsaber_Combat_Marks_Zones_Techniques.md §1
  (Legends) defines all six, so the lore gap is filled; its "Game notes" are design suggestions, not lore. The lore
  also lists sai tok (cutting in two at the waist) and sun djem (disarming, the Shii-Cho aim; the existing disarm
  maneuver). Numbers still to set at build time: the stacking with Makashi precision, the technique skill's curve and
  mou kei's difficulty.
- **M6 Zone 4, the back (Jared, D-188; not built):** a strike from behind (lore §2: Zone 4, "almost always fatal") lands
  on the back when it follows a won take-position, or hits a fleeing or surprised opponent, with a lethal location
  rule for that zone. The location rule and its numbers are set at build time.
- **M6 riposte (Jared, D-188; not built):** a counter right after a successful defense (lore §4), as a Makashi and Djem
  So form trait (lore §5: Makashi Riposte, Fluid Riposte); with cleave and the free form switch.
- **M6 Trakata (Jared, D-188; not built):** switching the blade off and on mid-fight to slip a defense (lore §4), as a
  high-risk tactic: a large opening on success, a big penalty if the opponent reads it.
- **Shiim in narration (Jared, D-188; not built):** the narration term for a minor saber wound (lore §1: a minor wound
  from the blade's edge), e.g. in the combat narration prompt's wording for minor saber hits; no rule change.
- **M6 / M7 peacetime Sith Force growth (Jared):** the lifetime harness profile needs Force use in its trials so CI can
  grow (the harness duels log no Force uses), the dark-side bonuses come in M6 and the Sith Order schedule in M7. Re-run
  the Sidious-like report (D-175) after M6.
- **M6 weapon hand lost (Jared; measured in D-175, not adopted):** losing the weapon hand or arm disarms the fighter and
  takes them out of the saber fight (they can still flee, surrender, use the Force, or draw with the off hand at the
  off-hand penalty).
- **M6 downed fighters (Jared, after combat pass 1; D-198):** a fighter who has lost a leg (or is otherwise down but
  conscious) should be able to surrender, and to use the Force from the ground, instead of the fight simply ending for
  them. Built as is for M5 (fine as built, Jared); comes with NPC Force actions in M6. The weapon-arm rule (D-198) stays
  switched off until then.
- **M6 NPC Force actions and free turns (D-204):** the defend-only exchange during a Force action is for the player's
  Force actions; when NPCs get Force actions in M6, the player gets the same exchange during theirs.
- **M6 Force reserve redesign: tests to re-measure (D-167).** Everything that reads Force-meter values goes through
  src/engine/forceMeter.ts. Tests that depend on those values: tests/engine/forceMeter.test.ts (the interface and the
  isolation check); tests/engine/health.test.ts test 8 (capacity, loads, backlash and collapse); tests/engine/duel.test.ts
  (precognitive defense: the 1.0 limit and the 0.4 load; Force actions: load and Lightning; sequences: the exhausted cap);
  tests/features/health.test.ts and tests/features/progression.test.ts (meter recovery, meditation, training load);
  tests/features/routines.test.ts and tests/turn/trainingPipeline.test.ts (day projection and tiredness, which include f);
  tests/turn/combatPipeline.test.ts (the duel call budget, which precog lengthens); tests/lifetime/duelTables.test.ts (the
  rolls §8 tables: precog and Force Sense in every duel); and every lifetime profile (tests/lifetime/*: fighters' Force
  capacity, precog in the real duels, training f load), whose fight schedules are tuned against today's values.
- **Canon Clone Wars masters:** canon levels for Agen Kolar, Saesee Tiin, Kit Fisto and Mace Windu (with his
  shatterpoint perception) come with the Clone Wars era roster; the D-175 4v1 used estimates.
- **M7 playable 3,661 BBY start (Jared, 2026-11-21; D-400):** the start options below and the 3,661 settlements of lore
  batches 12–21 are turned into docs-v2/spec/m7-start-checklist.md, the canonical M7 start checklist (same format as the M6
  checklist). First pass built: the default start date, the board filter and canon-link refusal, the control and leaders
  table, and the species at creation.
- **M7 Order schedule (D-165, Jared):** a 13-year-old Padawan's fixed Order day alone ends near f 0.97 against the
  standard tiredness limit 0.9 even when fresh; the Order schedule is revisited with the Order requirements in M7.
- **M7 era rank names for the narrator (Jared, 2026-11-21; not built).** The narrator cannot read the topical lore files
  (the D-81 lore index holds only the character files and the timeline), so the D-308 table of Sith rank names by era
  (and the D-298 Jedi ranks by era) goes into src/data as era-keyed data, and the context builder adds the current
  era's rank names to the narrator's state block. Same pattern as D-320's role era gating. Source:
  Docs/SWRPG lore/SW_Sith_Training_AllEras_Part1.md and _Part2.md (cross-era rank tables).
- **M7 Jedi Council path, roles and wartime postings (Jared, 2026-11-21, lore batch 4; D-356, D-357; lore:
  SW_Jedi_Ranks_Councils_Roles_AllEras_Part1.md and _Part2.md; design notes, not decisions).**
  - A player Jedi's path to the Council: Master rank, then noted as "Old Guard", then a limited-term seat in a crisis,
    then a long-term seat, then a lifetime seat on a vacancy. In the Clone Wars a Chancellor's appointment gives a seat
    without Master rank. In the NJO a seat opens by unanimous vote, and vacancies can last years.
  - NPC role generation draws from the specialist roles table filtered by era: no Service Corps after 19 BBY, and Jedi
    Generals only in war eras.
  - The Clone Wars order of battle (10 High Generals, 20 Senior Generals, 80 corps, 320 legions, 1,280 regiments with
    Padawan Commanders) is the default for a Jedi's wartime posting.
- **M7 Force tradition candidates (Jared, 2026-11-21, lore batch 5; D-359; lore: SW_Force_Traditions_AllEras_Part1.md
  and _Part2.md, Game notes; candidates only, nothing decided).**
  - *Playable backgrounds:* Baran Do Sage (Kel Dor), Luka Sene member (Miraluka), Keetael adept (Draethos), Jal Shey
    neophyte (any species, non-combat), Wardens of the Sky apprentice, Order of Shasa adept (Selkath), Ysanna
    tribesperson (Ossus, New Republic era), Blazing Chain raider (Unknown Regions), Dathomiri witch (Allyan clan, from c.
    600 BBY), Antarian Ranger (non-Force, c. 620 BBY to the NJO), Disciple of Twilight, Altisian Jedi (late Republic and
    Dark Times), Agents of Ossus cell member (Dark Times), Kilian Squire (Imperial era), Thuwisten (Tyia), Gray Paladin
    (late Republic and Dark Times).
  - *Teacher NPCs:* an Aing-Tii monk for fold space and flow-walking (very rare; could be a quest reward), a Baran Do
    master for *ayna-seff*, a Luka Sene Mentor for Field Detection, a Fallanassi adept (illusion and immersion; they
    rarely teach men), a Theran Listener for Force-listening, a witch clan elder for "spells".
  - *Antagonist traditions:* Sorcerers of Tund, Krath (Great Sith War era), Mecrosa assassins (Tapani), Ember of Vahl
    (Legacy era), Sorcerers of Rhand, Nightsisters (any era after Allya), Seyugi Dervishes, Bando Gora (c. 44–32 BBY),
    the Wyrd (Clone Wars Cularin), Blackguard.
  - *Era gating:* spawn traditions from Part 2's "who exists in each era" table; "y" cells are optional.
- **M7 SWTOR protagonists and career paths (Jared, 2026-11-21, lore batch 6; D-360 to D-362; lore:
  SW_SWTOR_Era_Power_Structures_Part1.md and _Part2.md).**
  - *SWTOR protagonists as canon NPCs:* the class heroes (Hero of Tython, the Barsen'thor, the Emperor's Wrath, Lord
    Kallig / Darth Nox, Cipher Nine, Havoc Squad's commander, the Outlander) appear in the timeline only by title.
    Default: canon NPCs known by title, with species, gender and name left open unless the player meets them. The
    narrator never gives them fixed names. **Closed (Jared, lore batch 12, D-377):** players can't take over a SWTOR
    class-story protagonist. All eight stay title-only canon NPCs whose paths a player character can cross (as allies,
    rivals, patrons or enemies), consistent with their recorded deeds and dates.
  - *Design backlog (not now, D-377):* consider letting the player become the leader figure in the KOTFE/KOTET era (the
    Outlander / Alliance Commander role), possibly in place of the canon Outlander. Undecided; it needs its own design
    pass.
  - *Design backlog (not now, D-728):* the player learning to become one with the Force (to pass without a body and linger as a
    Force spirit): rare, secret knowledge in Legends, found by a few Jedi alone or taught (Qui-Gon to Yoda and Obi-Wan). Not built;
    only a canon figure the lore shows as a Force spirit passes that way (Luke).
  - *Backlog (not now, D-729):* fill in the Force sheets properly for the 60 canon Force users with no Force Control on any sheet.
    Their lifespans' Force score is invented by rank for now (engine/canonRoster.ts CANON_ROLE_FORCE: initiate 10, Padawan 30,
    acolyte 35, dark Jedi and Inquisitor 45, Knight 45, Sith Lord 50, Master 55; D-728).
  - *Career paths (candidates, nothing decided):* the Game notes paths: a Sith PC through a Sphere's pyramid to the
    Council; non-Sith Imperial careers; Jedi, Republic and SIS careers.
- **M7 start locations: Coruscant and the Temple (Jared, 2026-11-21, lore batch 8; D-364, D-365; lore:
  SW_Coruscant_Jedi_Temple_OldRepublic_Part1.md and _Part2.md).**
  - Use Part 2's location table and Part 1's attested Temple features as the start-location data. Every Temple room or
    city location the campaign adds gets a data flag `invented: true`, so canon and invented places stay distinguishable.
  - *Outings (candidates):* Senate Plaza crowds, the Coruscant Spaceport, the Galactic Market, relief work in the
    starving lower levels, The Works as forbidden ground.
- **M7 Imperial-born and slave-born starts (Jared, 2026-11-21, lore batch 9; D-366 to D-368; lore:
  SW_Dromund_Kaas_KaasCity_OldRepublic_Part1.md and _Part2.md, Game notes; candidates).** An Imperial-born start: a
  military-family townhouse, private Force instructors, Imperial Guard sentries as childhood idols, the jungle edge,
  parade routes, and departure for Korriban as the opening transition. The slave-born Force-sensitive route (sent to
  Korriban "willing or not", D-366).
- **M7 Jedi starts in the Great Galactic War (Jared, 2026-11-21, lore batch 13; D-378, D-379; lore:
  SW_Jedi_Temple_Life_GGW_Part1.md, Game notes; candidates).** Apprenticeship as a sequence of Masters, with field
  postings to specialists. The 3661 BBY Hydian Way crisis as an event chain: Council debate, the Devaron strike, food
  riots, surrender talk, smuggler relief in 3660. The Corellian Jedi academy (green robes, marriage allowed, Jedi
  Credits; by 3653 BBY) as an alternative Jedi start. **Flagged for M7 design, not a default:** a Padawan PC who is an
  unknowing Child of the Emperor (the Syo Bakarn pattern).
- **M7 Coruscant in 3661 BBY (Jared, 2026-11-21, lore batch 14; D-380, D-381; lore: SW_Coruscant_City_GGW_Part1.md,
  Game notes; candidates).** A food-price index by level for 3661–3660 BBY (numbers `invented`); the 3661 riots from the
  street; the 3660 relief (cheering crowds, an empty podium at Visz's medal ceremony); security tiers (SSOs and CSF in
  the Senate District, the CSF in the mid-levels, the Underworld Police below).
- **M7 Mandalorian starts (Jared, 2026-11-21, lore batch 15; D-382, D-383; lore: SW_Mandalorians_GGW_Part1.md, Game
  notes; candidates).** Five start options: a nomad mercenary who refused the Sith in 3667; a blockade warrior under the
  Lesser; a member of one of the future schism clans (Ordo, Itera, Kelborn, Cadera); a Vizla-style Imperial contractor;
  a Republic-side exception (no institutional backing; seen as traitors by the Lesser's followers). Design hooks:
  blockade picket duty (hail, warn, intercept; sourced), a stigma track (arue'tal), the rare death duel (Geroya be
  Haran, a Cold War custom).
- **M7 underworld starts (Jared, 2026-11-21, lore batch 16; D-384, D-385; lore: SW_NarShaddaa_HuttSpace_GGW_Part1.md,
  Game notes; candidates).** Three starting homes: Undercity orphan, Cartel dock mechanic, freelance smuggler (all
  sourced to Hylo Visz's life). Faction hooks: a Hutt patron (neutral, pays both ways), the Exchange (debt-driven),
  Drayen's rising syndicate, Imperial Diplomatic Service courting (from 3667). A debt track (Hutt investment expects a
  return; Exchange debt escalates; figures `invented`). Bounty work: low Republic payouts and heavy taxes push hunters
  to underworld contracts.
- **M7 Republic military starts (Jared, 2026-11-21, lore batch 17; D-386, D-387; lore: SW_Republic_Military_GGW_Part1.md,
  Game notes; candidates).** A trooper: a post-Alderaan recruit (joined c. 3667), a veteran of four to six years in 3661,
  with Hoth survivors' stories around them. A pilot: Liberators off a Valor-class cruiser (the *Intercessor* carried 110
  fighters). A spy: an SIS start inside the 3661 Shange operation, a morally gray abduction.
- **M7 Imperial non-Sith starts (Jared, 2026-11-21, lore batch 18; D-388, D-389; lore:
  SW_Imperial_Military_Intelligence_GGW_Part1.md, Game notes; candidates).** A soldier: a conscript aged about 18–40 in
  the 25–30-year term; a Rim Campaign posting gives Ord Radama's rise and fall as an arc. A junior naval officer: captain
  of a Gage-class transport, with demotion back to one as a setback. An agent: a Minder or Fixer under a Watcher,
  handling Mandalorians during the blockade. Design hook (a mechanic, not lore): a "Sith displeasure" track for officers
  serving under a Sith Lord. Alien Imperial routes (D-388 [10]): a Chiss agent or liaison, a Force-sensitive slave sent
  to Korriban, or an informer outside the formal ranks.
- **M7 signature moves (Jared, 2026-11-21, lore batch 10; D-371; not built).** Consider giving named lightsaber
  maneuvers (the Named maneuvers table in SW_Force_Abilities_Forms_v3_complete.md: Sarlacc Sweep, Makashi riposte,
  Falling Avalanche, Assured Strike and the rest) mechanical effects. In M6 they are narrator flavour on existing actions.
- **M7 forbidden powers and Order reputation (D-346, Jared, 2026-11-21; not built).** A Knight learning a forbidden
  power (Electric Judgment, Deadly Sight, Morichro from 1000 BBY) needs a Master's permission; learning it covertly
  risks the character's standing in the Order. Build with Order standing.
- **M7 teaching (D-163):** characters with the instructor role get a higher share of drill XP above the ceiling
  (design default 25% -> 35%) for the forms they teach.
- **M6 precognition softening killing blows (Jared, D-267; measured, not adopted; with the precognition redesign).**
  Part of precognitive defense (Legends: precognition, danger sense and battle precognition are one power): when
  precognition does not avoid a hit that would be mortal, a second chance drops the wound one step, min(0.6, Force
  Sense / 150), halved against a Force-user attacker, at PRECOG.load. Measured (20 seeds; code in commit 7cf3a63): alone
  it cut mortal wounds per life to 2.10 / 4.80 / 10.00 / 0.35 (Obi-Wan / Luke / Anakin / the Average; from 2.35 / 5.75 /
  14.05 / 0.35); on top of the non-saber mortal band (b30) only 5.45 -> 5.30 for Anakin, since its full chance is against
  non-Force attackers, whose hits the band already caps; the Average failed Y_avg on 2-3 more seeds. The D-158 rows moved
  0.4 points at most; the rolls §8 tables 0.7 at most, all on target.
- **M8 prepared Jedi hunters (Jared, D-267; not built).** A hunter (an NPC or a player) who prepares for a specific Force
  user gets setup bonuses from traps and planning: a prepared ambush (surprise plus a starting advantage), chosen ground
  (terrain and cover) and anti-Jedi gear (slugthrowers, scatter guns, flamethrowers, whipcords, nets, cortosis armor,
  ysalamiri). With the non-saber mortal band (D-267: mortal only from margin 30), this is how a non-Force fighter can
  realistically reach a killing blow on a Jedi. Preparation takes time and resources in the story (a contract, scouting,
  buying gear).
  *Doctrine (lore batch 2026-11-21; Docs/SWRPG lore/SW_Weapons_Armor_AllEras.md, Game notes and "Anti-Jedi gear"):*
  a prepared hunter follows Revan's and HK-47's doctrine rather than duelling: flame, slugs, sonics, mines, nets,
  attacks on the Jedi's companions and sniping from cover. These are the attacks a saber cannot redirect or cannot
  block at all (D-292), so they are the hunter's default loadout.
- **M8 equipment spec ideas (lore batch 2026-11-21; not built).** From the Game notes of
  Docs/SWRPG lore/SW_Lightsabers_Crystals_Materials_AllEras.md (suggestions, not lore), with D-285..D-294:
  - *Crystal slots:* one primary crystal (sets the colour and the base blade) and up to two focusing crystals or
    modifiers (the sources' "one required, three ideal").
  - *Crystal modifiers by rarity:* KOTOR-style effects (deflection, ion damage against droids, stun, fire) as
    modifiers; the rarer the crystal, the stronger the effect.
  - *Cortosis shut-off versus parry-only materials:* refined cortosis drops the blade for a short time (D-289);
    phrik, beskar, songsteel, ultrachrome and cortosis-weave parry with no shut-off.
  - *Ultrachrome melt threshold:* it parries, but melts under sustained contact.
  - *Synthetic blades that can break a Jedi blade:* a standard synthetic (usually red) crystal gives a slightly
    stronger blade with a rare chance to "break" a standard saber's blade by overloading it, but is less manoeuvrable
    and less stable (lore file, "Synthetic lightsaber crystals"); the chance is set at build time.
  - *Lambent crystal (lore batch 11, D-372):* harvested under planetary or dovin-basal gravity; an attuned user gets a
    vague sense of the Yuuzhan Vong. Users: Anakin Solo (26 ABY), Cade Skywalker (137 ABY).
  - *Crystal availability by era:* Adega first, Ilum from c. 22,800 BBY (D-288); Ilum-only for Jedi between Ruusan and
    the Purge; crystal sites razed under the Empire.
- **M8 Yuuzhan Vong gear (Jared, 2026-11-21, lore batch 11; D-372 to D-374; lore: SW_YuuzhanVong_Gear_Part1-3.md;
  design rules, not lore; not built).**
  - *Bonding:* D-374 (living weapons bond to their captor; strangers need a bonding event).
  - *Castes:* no weapon bans by caste. Rank items (tsaisi, command cloak, grafted armour, Steng's Talons, Cloak of Nuun)
    are socially locked; a non-entitled Vong carrying one commits a serious offence. Shaper-hand weapons need the graft.
  - *Stun immunity:* Vong ignore stun settings and spray-stick shocks; snap bugs barely affect them.
  - *Pain cost:* most biots worn on or put into the body (masquer, cloaker, fighting claw, implants) hurt the wearer;
    the gnullith is the exception. Implants risk rejection (Shamed status); Steng's Talons rarely survive implantation;
    Yorik-Kul slowly kills.
  - *Availability by era:* pre-war, Praetorite agents only; war (25–29 ABY), outsiders get gear by capture only (live
    armour is rare); post-war, thud and razor bugs are contraband used by the underworld, and the Jedi train against
    modified vonduun armour; Legacy era, rare, through Vong exiles, Nei Rin's shapers, feral biots on Wayland and One
    Sith labs. Prices and training times have no source: invent them at M8, tagged `invented`.
  - *Embrace of Pain:* a character held in it can't use the Force; long exposure pushes toward the dark side through
    the existing fall-path mechanics, with no new system.
  - *Vongsense and the Force targeting rule:* D-372, D-373 (catalog §5d).
- **M8 prosthetic damage (D-164):** a hit to a prosthetic limb becomes equipment damage to the prosthetic (repair,
  malfunction, loss). Until then such a hit costs Vitality only: no wound and no sever.
- **Cleave (D-158):** keeping the advantage after taking a minion out; a candidate Shii-Cho / Sokan form trait
  against groups (M6 or later). **Settled for M6 (D-278; not built):** Shii-Cho and Shien at 41+, against a group, keep
  the advantage after taking out a minion (Sokan is not included). Lore: "Form Rules (M6)" in the Force lore file.
- **M8 cybernetics as equipment, by quality tier (Jared, 2026-11-19; not built).** With the prosthetic damage above.
  To revisit then (Jared, 2026-11-20): a leg lost together with an arm adapts slowly (17% at day 40 against 64% alone),
  since the arm wound blocks the form drills the leg adapts from; accepted for M5 as a slower recovery (D-273).
  - *Quality (well fitted):* a cybernetic hand or arm gives unarmed damage base x1.5; +2 against disarm, and no
    dropped weapon on a natural 1; a cybernetic arm gives +1 to knockdown and position contests and to the power forms
    (Djem So, Shien), never to lightsaber damage. No precision penalty.
  - *Basic prosthetic:* no bonuses; -1 to precision (Makashi precision and aimed strikes).
  - *Crude or deliberately painful* (Vader's, by Palpatine's design): the quality tier's strength bonuses, -1 to
    precision, and chronic pain as a standing mental-fatigue load. For M6, chronic pain can feed anger for dark-side
    channeling.
  - *All tiers:* ion weapons and Force lightning can short the limb out for 1-3 exchanges, and no Force lightning can be
    cast through a cybernetic hand (Legends: Dark Lord: The Rise of Darth Vader).
  - *Weight:* heavy full-limb cybernetics give a small penalty to acrobatics (Ataru, Force jumps, Agility dodges).
    Armor weight is separate, in the M8 armor system: heavy armor costs acrobatics for anyone who wears it (most of
    Vader's lost agility was the suit).
- **M6 Force loss from lost living tissue (Jared, 2026-11-19; not built).** A permanent multiplier on Force learning and
  on the Force ceiling, scaled by the tissue lost: a hand about 2%, an arm or a leg about 5% each, major burns or organ
  loss more (design defaults). Calibration checks: Luke (one hand) barely affected; Vader (four limbs, burns, lungs) at
  about half. Never a direct cut to current levels. Trandoshans regenerate limbs and are exempt (Legends).
  **Superseded (2026-11-21):** the hand ~2% / limb ~5% learning multiplier above is replaced by the M6 Reserve Spec's
  rule: a 5 / 10 / 20% loss plus 15 points off the Force ceiling. Kept here as the earlier record. Mapping (Reserve Spec
  §7 table): a hand or minor part 5% + 15 points; a major limb (arm or leg) 10% + 15 points; extensive life support
  (burns, artificial lungs) 20% + 15 points. Losses stack per replacement, the percentage and the flat 15-point ceiling
  cut alike (Vader: 4 x 10% + 20% = 60%, plus 5 x 15 = 75 points off the ceiling), and apply when the cybernetic is
  fitted.
  **Superseded again (D-323, 2026-11-21, lore batch 2):** a single limb never lowers the ceiling; only a large share of
  the living body does (approved, D-323 amended: permanent loss = max(0, share lost − 0.30) × 1.3), plus a recoverable
  psychological part.
  M6 checklist item 15.

### Dev tools (D-178, D-180; dev mode ?dev=1, test campaigns only)
Testing aids, never part of normal play. Behind the ?dev=1 flag, and only in a campaign made by the dev test start
(character.testCharacter, D-178); a normal campaign refuses every dev command and saves nothing.
- **Test start (D-178):** rank and age, an Average Jedi Guardian from the closed form. An optional scenario box (D-180)
  overrides the generated opening: the narrator gets a DEV SCENARIO block (start exactly in that situation) and still
  proposes normal bounded events (combatStarted with minionGroups, terrain tags, NPCs) through the usual contract and
  validation. The scenario is kept on the campaign record so a reloaded opening uses it.
- **Dev commands (D-180, src/turn/devCommands.ts):** a slash command in the chat box is handled in code before the
  intent call, with no AI call, and emits normal engine events through applyEvents, so the rules stay the same:
  /fight, /spar, /wound, /heal, /set, /e, /ci, /fatigue, /skip, /time, /place, /scenario, /help (unknown commands show
  the help). Normal events are reused where they exist (fightBegun with minion groups and play-out, npcIntroduced,
  npcCanonLinked, healthSynced, locationCreatedByPlayer, locationChanged, the montage jump through resolveTurn, the
  clock through advanceTime, its one writer). Dev-only events exist only where no normal event sets the value
  (devSkillSet, devESet, devCISet, devFatigueSet, devHealed, devNpcLevelsSet); they take the dev event source and
  refuse outside a test campaign themselves. Each command is a turn record (input kind dev) with a short "[DEV]" line:
  in the transcript and the save, left out of the story history sent to the AI. /scenario holds until the next
  narrated turn (read from the transcript).

### Stubs each milestone uses (D-56)
A milestone may only depend on a later one through a named stub, replaced when that
milestone is built. Each stub is a function in `src/data/stubs.ts` with a test that its value
holds until replaced.
| Stub | Value until replaced | Used by | Replaced in |
|---|---|---|---|
| Effective level modifiers in rolls (wound penalty, Vitality spent) | 0 / false | M1 checks | M5 |
| Effective level modifiers in rolls (rust, fatigue) | 0 / e(f) = 1 | M1-M2 checks | M3 (replaced: progression rust, health e(f_phys)) |
| Skill levels for M1-M2 checks | from the minimal character's computed creation: none in M1, so checks use level 0 plus the circumstance modifiers | M1-M2 | M3 (replaced: progression performance levels) |
| Teacher levels | the Average profile's closed-form level at the teacher's age (no per-NPC variance) | M3-M4 | M5 (NPC generation) |
| Order requirements | the ranks.md §1a table as static data, rank fixed at creation; the lifetime test changes rank with the engine-only rankSet (D-131) | M3-M4 lifetime test, routines | M7 |
| Order instruction (D-124) | Temple instructors = a teacher 10 levels ahead (x1.05), an unnamed master 30 ahead (x1.15), Temple peers an even partner (x1.00), teacher aptitude 0 | M4 routines, lifetime test | M5 (NPC generation), M7 (masters) |
| Alignment multiplier in M | 1.0 | M3-M5 | M6 |
| State-of-mind effects of alignment (dark pressure > 50) | D = 0 | M3-M5 | M6 |
| Species body caps | Human table only (progression-numbers §11); replaced early by species.md in M3 (D-103) | M3 | M3 |
| Combat events in the lifetime test | scripted fightResolved events through the built combat branch of computeXp (D-127; STUB_SCRIPTED_COMBAT) | M4 | M5 (real duel log) |
| Fight intents (D-70) | one engine check against the clamped difficulty (`STUB_FIGHT_AS_SINGLE_CHECK`) | M1-M4 | M5 (duels, rolls.md §3) |

The species spec is written (spec/species.md) and built in M3 (D-103). Planned specs (not yet written; named "planned" wherever cited): formerly the species spec (M8; Human
body cap is in progression-numbers §11) and the equipment spec (M8; D-27).

---

## 16. Open questions

Answered by Jared on 2026-11-16 (logged in decisions.md):
1. ESLint and typescript-eslint as dev dependencies: yes (D-11).
2. Pacing ranges, settling-in 14 days, staleness 21 days, chapter max 30 turns as starting
   defaults: yes.
3. Code-appended "Skip ahead" choice when the AI omits the forward jump: yes (D-18).
4. Choice fast path: yes (D-14).
5. Interpolated training budget by age: approved (D-25).
6. No credit events before the equipment spec: yes (D-27).

Answered in M1 (2026-11-16): the Gemini models, transport and free-tier limits (D-68; limits unverified until Jared checks AI Studio).

Still open (to settle in the named milestone):
- M8: species LORE CHECKs (lifespans and traits in spec/species.md are design defaults; the table itself is built in M3, D-103).
- M8: the equipment spec (planned: prices, credits economy, lightsaber properties).
- D-67 is decided (M3, D-102): natural baseline, no conditioning hour, Knight Force Sense
  minimum 26, K = 15.18, and the phase-pace closed form (D-105).
