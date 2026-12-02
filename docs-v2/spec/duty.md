# Duty, missions, skips and home days (v1)

**Amended by m9-playtest-fixes (29 Nov 2026; D-594, D-595, D-596):** a rank with no missions (an Initiate, an acolyte, a civilian) is never moved off the home base by the narrator (moves refused and logged), and the mission guard reads the rank and catches the idea (deployment, posting, departure, promotion, assigned master), with a RANK line in STATE. A significant rolled event's content (who, why, where) is the code's and fitted to the rank; the engine's own summons is exempt from the guard and comes with the code's "Answer the summons" choice. A trip with no map destination is refused, never a skip of the home routine.

**Amended by m9-playtest2 (30 Nov 2026; D-634, D-643 to D-645, D-648):** the DUTY, RANK, HOME DAY, MISSION, POSTING and COMMAND lines now reach the narrator (no code read the features' prompt sections before, D-648). Answering the engine's summons plays its code content as a fixed SCENE line and the answer choice is gone; a visitor's stop line is its coded content. On a turn with a summons, a Council scene or a skip stop, for a rank with no missions, a Flash-Lite yes/no rank guard reads the narration with the rank and duty line (yes: rewritten once, then the sentences cut); summaries and the narrator's facts never record a rank, master or posting the state lacks (D-634). The phrase guard keeps its military terms and reads the weaker words only of the character (D-645). The duty card's "Off duty N days" counts from the last mission's end, the last arrival at the home base or the rank's start (D-644), and so does the daily roll's count (m9-playtest2b, D-650); the quiet first two days stay.

**Amended by m9-playtest3 (30 Nov 2026; D-652):** a new Padawan's settling-in (padawan-path.md section 7a) holds the daily roll, postings and accepted proposals: nothing comes while the master is away, before the meeting, or in the first 14 days at the master's side (from the end of the master's mission for a Padawan who joined one).

**Amended by m9-playtest4 (30 Nov 2026; D-656, D-659, D-661 to D-663):** the master travels with a Padawan on postings and missions; nobody the code does not move comes along (the scene list drops NPCs last seen on another world). The engine's own posting or mission is never flagged as an offer; day counts may be the training days, the rest days or their sum; vague plural spans are wide ranges. Trouble nearby touches the character only by the code's draw (5%, doubled in a war zone or on a mission front, minor wounds only: m9-playtest4b, D-666; the stop line says "You're caught in ..."); the narrator's hazard is refused on a skip's stop turn. A posting's start and end move the home base, so "Off duty N days" counts from the arrival there. A resumed skip keeps its name. A busy Gemini reply is retried twice, then another model.

Jared, 26 Nov 2026 (opt-2 D). Decision: D-538. Report: docs-v2/reports/opt-2.md (D). **Every number here is invented, to tune**; the list is in section 8.

**Amended by m9-missions (27 Nov 2026; [missions.md](missions.md), D-547 to D-553):** a mission is now a code-owned record with stages, travel and an end at base (missions.md); its thread no longer ends it. While posted in a total war, home is the forward base. The daily roll runs only at home (at base) and not on leave. The Padawan scale is 1.2, and only for a Padawan without a master (a Padawan with a master shares the master's). The DUTY line forbids assigning, offering or hinting at a mission. Dev: `/mission`, `/allhands`, `/home`.

**Amended by m9-release (27 Nov 2026; [missions.md](missions.md), D-554 to D-558):** at a forward base the gap between missions is 2-5 days (section 3, `MISSION_ROLL_FRONT`); a posting reads "Posted to ..., not yet left" until the character arrives; a skip stopped by an order is told as the order arriving, with the code's choices and, for a posting, a day to settle affairs (section 6); the DUTY line's ban on summons is enforced on the opening too, with a summons phrase list, and a narrator's choice that offers a mission or a summons is dropped (section 7).

Code:
- Data: `src/data/duty.config.ts` (the roll, the scales, the mission names, the injury threshold, the all-hands tail); `src/data/worldNetwork.ts` (`turnFor`, `allHands` on timeline events; set in worldNetwork3661.ts).
- Feature: `src/features/duty/` (slice, events, the day hook; `home.ts` home base and "touches the character"; `rules.ts` the roll, the injury check, all hands; `selectors.ts` the side panel's and narrator's lines, a home day's people).
- Wiring: the world feature's skip stops (`features/world/index.ts`), home-day stops in the routine's day loop (`state/advanceRoutine.ts`), the resume point (`turn/resolve.ts`), "Resume the skip" (`turn/skipAhead.ts`, `turn/pipeline.ts`), the Settings switch (`ai/settings.ts`, `ui/app.ts`), the health card (`ui/healthCard.ts`).
- Tests: `tests/opt2/duty.test.ts`. Measurements: `tests/measure/missionSpacing.measure.ts`, `tests/measure/skipStops.measure.ts`.

## 1. What existed before

No mission, assignment or posting state. Missions were a rolled world event ("A mission is offered", significant, 1 in 150 a day shared among the significant kinds) and the Order's mission funds (economy). A skip stopped on any hook's interruption: the timeline events marked `interrupts`, every significant rolled world event, thread deadlines, debt collectors, captivity, death. Built on: the threads (a mission is a thread), the world's day roll and timeline, the routine's day loop, the wounds.

## 2. Duty status (code-owned)

- **At home (off duty)** or **on a mission**, in the duty slice. Set only by the engine's `missionAssigned` and `missionEnded`; the narrator can send neither.
- **A mission** opens its thread (engine `threadOpened`, "Mission: an escort") with it.
- **A mission ends** (m9-missions): back at its base with its outcome, cut short by a wound, or given to someone else when never set out for (missions.md sections 5 and 8). Its thread no longer ends it (opt-2's rule, retired).
- **Home base:** a Jedi's is the Order's seat of the year (the Temple; none while the Order is homeless); everyone else's is the world duty first saw them on (the academy, the barracks, the home port). At home: the place or one above it is the home base, or the character stands on the home world at large.
- **On screen:** the health card's "Duty:" line (on a mission: what and for how long; off duty: days, at or away from home).

## 3. The daily mission roll

- At each midnight at home, off duty: the chance that day is a Weibull hazard of shape 2.5 in the days off duty, none in the first 2 days, scaled so half are assigned by the median. The same roll in story days and in skips: a skip stops on the day it comes up.
- **On a front** (m9-release A7): while posted at the forward base, the roll uses its own numbers: none on the first day back, median 3.5 days, shape 4, so 9 in 10 gaps are 2-5 days. The rank's scale stretches the part after the quiet day.
- **Medians:** a Jedi Knight 35 days in peace, 10 at war (the character's side at war by the one war list). Scales: a Padawan or apprentice 1.2 without a master (m9-missions A2, B7; was 1.6), a Knight or Lord 1, a Master 1.2; soldiers, officers, pilots, gunners, snipers, agents and Mandalorians 1, analysts 1.2, smugglers and bounty hunters 1.3; Initiates, acolytes and civilians none. A career's side is its start's faction or its service (the Republic Army is the Republic's).
- No roll while dead, held, in a fight or in a battle.
- **Retired:** the rolled world event "A mission is offered" (one source of missions).

## 4. Injured and recovering

- **Read from the wounds** (never stored). An unhealed wound (less than three quarters healed) blocks an assignment; the roll is held back and logged ("held back: a severe wound to the left arm").
- **Minor** is the lowest band of health.md section 5 (W 1-9).
- **All hands on deck:** the character's side (with its allies) is in a timeline event marked `allHands` while it runs, or for 14 days after it settles: a minor wound does not block; anything worse still does. Marked (a reading): the Battle on the Hydian Way (the Republic and the Order), the Sacking of Coruscant (all four sides), the Desolator crisis (the Republic and the Order), Karrid's assault, the Battle of Corellia, the Battle of Ilum and the Emperor's Voice killed (all four).
- **On screen:** the health card's fitness line ("Fit for duty", "Recovering: ... not fit for an assignment yet").

## 5. What stops a skip

- A mission assignment; anything touching the character, their people or their place: a thread deadline, collectors, captivity, death, the rolled significant events (a summons, a visitor with news, trouble nearby, a thread's turn).
- A timeline event marked `interrupts` stops only when it touches the character: one of its places is where the character is or their home, one of its people is someone they have met, or it is a major turn for their side (`turnFor`: the Treaty, the Sacking, the Treaty's collapse; the Battle of Ilum and the Voice's death for the Empire). Otherwise it goes into the skip's report (its "World:" notice) and the skip goes on.
- Home days (section 6).

## 6. Home days

- **The Settings switch** "Stop time skips on free days at home" (off by default): a skip also stops on the morning of the routine's free day at home, off duty.
- **The day after a mission** is a home day whatever the switch says: a skip running over it stops that morning.
- Never on the skip's own first morning (a resumed skip goes on), never on a mission (no free day there).
- **"Resume the skip"**: when a skip stops before its end (a home day, an assignment, news), the day it was going to is kept; at home and off duty the code offers "Resume the skip (N days left)" as the first choice. The player can play day after day for as long as they like (the daily roll still runs) and resume when they choose; nothing forces it.
- **A home day's choices** come from who is there: the narrator gets a HOME DAY line with the masters and officers at home (forms, techniques, tactics), friends (bond 30+) and rivals (-20 or less), the places (for a Jedi the Archives, the training halls, the meditation gardens), and the character's own open threads.

## 7. The narrator's state line

"DUTY (the code's; narrate it, never change it: missions are assigned and ended by the code): <duty line>. <fitness line>." every turn, and the HOME DAY line on a home day.

## 8. Every invented number

| Number | Where |
| --- | --- |
| No assignment in the first 2 days; Weibull shape 2.5 | `MISSION_ROLL` |
| On a front: none the first day, median 3.5, shape 4 (m9-release A7) | `MISSION_ROLL_FRONT` |
| Medians 35 days (peace), 10 (war) | `MISSION_ROLL` |
| Scales by rank and career | `MISSION_SCALE_BY_RANK`, `MISSION_SCALE_BY_CAREER` |
| Mission names by path and war | `MISSION_KINDS` |
| Healed enough at 0.75 | `DUTY_INJURY` |
| All hands 14 days after an event settles; which events are all hands and turns (readings) | `ALL_HANDS_TAIL_DAYS`, worldNetwork3661.ts |
| A friend at bond 30, a rival at -20 (the home day's line) | `selectHomeDayLine` |
| Duty log 30 entries | `DUTY_LOG_MAX` |
| The harness's 14-day missions (measurements only) | `tests/measure/*` |

## 9. m9-playtest5 amendments (Jared, 1 Dec 2026; D-673, D-676)

- **Away from a posting** (D-673): off the forward base after leave ends, not on a mission. Day 3 away: the master (or the Order, or the commander) summons the character back (a notice and a skip stop). Day 14: they come to fetch them (moved to the base; standing lost 0.5 a day away plus 3). A return of their own after 2 grace days costs 0.5 a day. No missions and no leave while away; leave accrues only at the posting (each day away puts the next leave a day later); its clock starts at the arrival (never before 90 days after it); never "a trip home" from home. Leaving the posting without leave says so. All invented, to tune (`AWOL`, data/missions.config.ts). *Amended by m9-playtest6 (D-701):* the same rule for a posting never reported to, counted from the posting date; the days on the way to the base (from the day the trip there begins) are not days away, and the Posting card's leave countdown pauses while away. While posted, a rolled summons is a duty of the posting at its base; away from it, only the absence rule summons. A Padawan at the front has its own roll, `MISSION_ROLL_FRONT_PADAWAN` (median 7 days). *Amended by m9-playtest7 (D-702):* a posting never reported to counts its days from the day after the posting (posted on day N, the summons on day N+3 says 3 days); a fetch ends the skip (no "Resume the skip" after it) and drops the narrator's choices naming the place left behind. In a time skip a routine summons is attended and noted, never a stop; the Trials' opening still stops.
- **Fit for duty** (D-676): a severe-or-worse wound counts until it has healed (not at 75%): the side panel says Recovering, and no assignment comes.
