# m9-jedi-command2: command comes from the assignment, and admirals run the fleets

Jared, 30 Nov 2026. Decisions D-622 to D-625 (amend D-618 and D-619; D-619's roll is superseded). Specs: ground-command.md section 1a (the command role), ship-battles.md (advising, the naval chain, canon ships), missions.md (the role on the mission record). Tests: tests/m9/jediCommand2.test.ts (13 new); tests/m9/jediCommand.test.ts (3 updated for the removed roll).

## 1. No roll: the role comes from the assignment

The 25% / 50% grant roll (`MISSION_COMMAND`, `missionCommandGrant`) is gone. `missionRoleFor` sets the role when the code builds the mission, from its type, where it is launched from (a forward base: the military's operation; the Temple or home: the Order's), and who else is on it. It is saved on the mission (`role`). Saves made before this read it from the assignment.

| Mission type | Launched from a forward base | Launched from home |
| --- | --- | --- |
| strike | alongside a special-operations team (the team's sergeant commands) | **granted**: a special-forces squad (the Order planned it around the Jedi; no officer of the squad is senior) |
| frontline | **attached** to the battalion commander (charge: a sector of the line at the battle stage, the squad holding the position at the hold stage) | the same |
| fleet | alongside the task force (its commodore) | the same |
| rescue | alongside a rescue team (its lieutenant) | alongside no unit |
| recon | alongside a scout team (its sergeant) | alongside no unit |
| escort | alongside the convoy (its captain) | the same |
| infiltration, manhunt, investigation, diplomacy, joinMaster | alongside no unit | the same |

The data is `MISSION_ROLES` and `POSTING_ROLE` in src/data/jediCommand.config.ts. The unit and officer words are invented.

Who else is on it:
- A Padawan, or a mission with the master on it, leaves a grant to the master. The Padawan is alongside, with "your master" as the officer.
- A commissioned Jedi has no mission role: the commission commands, as before.
- In the Clone Wars, ground missions are by rank (General or Commander), and the fleet action is alongside the admiral.
- On the Army of Light's fronts, a Knight or Master is by rank (the Order's own army).

A front posting is alongside the front's forces: by rank in the Clone Wars, and the Order's own army on the Army of Light's fronts.

**A reading to check.** Your examples put "a ground officer sending the Jedi to help hold a front" under alongside, but the tests ask for "a front-help assignment attached". I read these as two different things:
- The posting itself (being at the front) is alongside.
- The front-line engagement mission ("hold the line on X") is attached, with a charge.

Say if you meant otherwise.

**In a ground battle the player doesn't command:**
- Alongside: the Jedi fights in the line (`soldier`).
- Attached: the Jedi leads the sector of the officer's charge (`leader`), or fights in the line without one.
- Granted: the Jedi plans.
- Rank: the old rules.
- Off a mission and off a posting nothing changes (a Jedi leads a sector).

So a 3,661 BBY Knight is unchanged except through the role. On a posting or an alongside mission they now fight in the line rather than leading a sector. That is the visible change.

## 2. The attached charge (D-623)

The charge is recorded on the mission's role, per stage:
- The code gives it as the stage begins (`tryMissionStage` sends the engine-only `missionChargeGiven`).
- It ends when the stage ends.
- The officer takes it back when the stage goes wrong (a failed stage). The code can also take it back at any time (`missionChargeTaken`).
- Once taken back on a stage, it is not given again on that stage.

The card shows "Your part: attached to the battalion's commander (the battalion holding the line); your charge: a sector of the line". The COMMAND line says the same.

## 3. The Clone Wars fleet (D-624)

- **Who commands.** A Clone Wars fleet battle's commanding officer is "the admiral". If a recorded canon Jedi is present or on the mission, it is that Jedi's admiral.
- **Hand-overs refused.** The narrator's fleet hand-over (`command: ...`) is refused for a Jedi in every era, the Clone Wars included: "a Jedi never takes a fleet from the story...". A story request for `role: commander` is refused by rank, as before.
- **Advising.** A Knight or Master (no commission) serving aboard is an advisor. The menu ("Fleet battle: aboard, the admiral commands") offers:
  - "Advise" on a known formation
  - focus fire on an enemy ship
  - advance, hold, or fall back
- **Whether the officer follows.** The chance is `FLEET_ADVICE`: 0.4 + 0.01 per Tactics point over 40 + 0.003 per point of standing with the officer (the relationship, -100 to 100), kept within 0.1 to 0.9. These numbers are invented. A followed suggestion is merged into the officer's orders and has the tactic's normal effect (tested: a followed formation is flown). A refused one gets "hears you out and keeps to the plan".
- **Fighters and meditation.** A Jedi in the fighter screen is a pilot, with no advice or command. Battle meditation is untouched.
- **The naval chain.** It is the first officer, then each other capital ship's captain.
  - An officer is lost with their ship.
  - The commanding officer is also lost when their ship is out, or when the flagship drops to crippled or worse in a round and the bridge is struck (`BRIDGE_CASUALTY` 25%, invented).
  - Command runs down the chain. Only when the chain is empty, and the Jedi's ship is still in the fight, does the Jedi take command. The menu becomes "your command" and the COMMAND line says how it happened.
- **A recorded hand-over.** `fleetCommandHanded` is engine-only (refused from the narrator) and is the officer's code-recorded hand-over. Nothing sends it yet (backlog).
- **Canon ships.** `CLONE_WARS_FLAGSHIPS` records Anakin Skywalker aboard the Resolute, commanded by Admiral Wullf Yularen (22 to 19 BBY). With Anakin present, our first Venator is the Resolute and Yularen commands (his NPC's Tactics, if he has been met). **Flagged:** the lore files don't record the Resolute or Yularen's Clone Wars command. The record comes from your brief (The Clone Wars, 2008, which is Legends-era). Yularen has no canon id in the roster, so he is matched by name.

## 4. The COMMAND line (D-625)

The line now names:
- the role: alongside (which unit, who commands), attached (to whom, and the charge or that it was taken back), or granted (what)
- the grant, as before
- in the Clone Wars, that admirals command the fleet
- in a fleet battle, who commands the ship and fleet and that the Jedi advises, or how the Jedi came to command

The mission card adds "Your part".

## 5. Tests and runs

New tests (tests/m9/jediCommand2.test.ts):
- Each kind of role is set with no roll: special operations alongside, the front-line engagement attached, the Jedi-built strike granted, plus escort and diplomacy. A Padawan, or a master on the mission, leaves the grant to the master. The role is the same across 30 mission ids, and building a mission leaves the campaign's random stream alone.
- The posting's role, the card and the COMMAND line.
- An attached charge given by the code as the battle stage opens (the Jedi leads a sector), taken back when the stage fails (and not given again on that stage), taken back at any time, and ended with its stage. The narrator can't give one, and an alongside Jedi gets none.
- A granted command ends with the mission.
- In 21 BBY:
  - a General commands clones on the ground
  - aboard in a fleet battle the General advises; the suggestion is both followed and refused across seeds
  - the chance's bounds hold, and a followed formation is flown
  - the next naval officer takes over when the commander's ship is lost
  - the Jedi takes command only when the chain is empty
  - the recorded hand-over works from the engine and is refused from the narrator
  - the narrator's fleet hand-over is refused
  - Anakin's Resolute under Yularen
- A 3,661 BBY Knight in a fleet battle: no advisor, still watching.

Runs:
- typecheck and lint: clean.
- npm test: 214 files, 2,484 tests green (75 s).
- test:all: 232 files, 2,546 tests green (1,174 s, 19 min 36 s).

Calibration: the lifetime runs keep duty off and give no advice orders, so no calibrated line moves. The bridge-casualty roll uses the fleet battle's own random stream, and only when a Jedi General is aboard.

## 6. Backlog

- A rule or world event that sends `fleetCommandHanded` (the rare hand-over) and `missionCommandGranted`.
- More Clone Wars ships and admirals (Obi-Wan and others) once the lore files carry them. The Resolute itself should go into a lore file.
- Should a Jedi aboard outside the Clone Wars advise too? It is kept to the Clone Wars as asked, so a 3,661 BBY Knight aboard still only watches.
- The numbers to tune: the advice chance, the bridge-casualty chance, and the naval chain's captains at the side's ordinary crew level.
- An alongside Jedi in a ground battle now fights in the line, so they earn less sector-leading XP. Watch it in the next missions measurement.
