# m9-jedi-command: Jedi hold military rank only in the Clone Wars

Jared, 30 Nov 2026. Decisions D-618 to D-621. Spec: ground-command.md section 1a (new); ship-battles.md and missions.md amended. Tests: tests/m9/jediCommand.test.ts (13).

## 1. Every place that gave a Jedi command or rank, and what happened to it

| Place | Before | Now |
| --- | --- | --- |
| `features/battles/selectors.ts` `playerMayPlanGround` | Any Jedi Knight or Master planned ground battles ("the Order's generals"), in every era | Only a Clone Wars Knight or Master, a mission's ground grant, the Army of Light's fronts, or a force of Jedi only; a commission by its service (unchanged) |
| `features/battles/groundSetup.ts` `planningFromProposal`: the story's hand-over (`commandHanded`) | Anyone the story handed command to planned | Refused for a Jedi outside the Clone Wars (the Jedi leads a sector; the refusal is a note on the event). Everyone else as before |
| `groundSetup.ts`: an NPC named `commander` | Any NPC, Jedi included | A Jedi NPC needs a basis (a Clone Wars Knight or Master, a canon command of the year, the Order's own army, a force of Jedi); otherwise the commanding officer plans |
| `features/battles/setup.ts` `playerMayCommand` (fleet) and the fleet proposal | No Jedi default; the story could hand any Jedi a fleet | A mission's fleet grant commands; the story's hand-over to a Jedi outside the Clone Wars is refused. The blockade run reads the same `playerMayCommand` (a grant counts) |
| `turn/missionTurn.ts`: battle stages | A front-line engagement's ground battle was planned by any Knight (the old rule); a fleet action never in command | By the mission's grant: ground through `playerMayPlanGround`; a fleet grant opens the fleet action in command |
| `data/eraRanks.ts` (the narrator's rank names) | The late Republic row already said "Jedi Commander and Jedi General in the Clone Wars"; the New Sith Wars row said "General" | The New Sith Wars "General" now reads as the Order's own armies' title (the Army of Light), not a Republic rank |
| The narrator's STATE lines | Only the Order rank ("rank Knight"); GROUND PLANNING follows the role | New COMMAND line for a Padawan, Knight or Master: the Grand Army title, or "holds no military rank", the mission's grant, the Army of Light, a personal commission |
| `ai/schemas/parts.ts` (the command schema part) | "plan / attack / defend" pulled in the command part for anyone who may plan | Follows the gate: a Jedi without a basis gets the part by the command words or roles only, as a Padawan did |
| The tactics panel (`ui/groundPanel.ts`, the battle menus) | Read the planning's role | Unchanged: it follows the role, which the gate now decides |
| Commanders in battle setup (`commanderOf`'s `jedi` flag) | Marks an NPC commander a Jedi for the boarding rule | Unchanged (not a rank) |
| The wounded commander (`command.ts`, D-527) | Rank-free: whoever commands | Unchanged |
| The boarding rule (`jediLeavesCommand`, `playerJedi`) | What a Jedi in command does when boarded | Unchanged (applies only to a Jedi who commands) |
| Front postings (`postingEligible`) and war years (`WAR_YEAR_SHARE`, `FRONT_PACE`) | Knights and Masters posted in total wars; XP pace | Unchanged: an attachment and an XP rule, not a rank |
| The `fleetCommand` flag | Engine-only flag | Unchanged (not a Jedi default) |
| The mission card | | Shows "Under your command: <forces>, for this mission only" |

## 2. The grant

On the mission record (`command`: forces, title, scope ground and/or fleet, source, why). Set only by the code: when a front-line engagement or a fleet action is built for a Knight (25%) or Master (50%) outside the Clone Wars and away from the Army of Light (seeded by the mission id, never the campaign stream), or by the engine-only `missionCommandGranted` (for a validated world event; no world event sends it yet). It ends with the mission (the record goes). The numbers are invented, to tune.

## 3. Jedi-only forces

A Knight or Master always leads a force of Jedi: the new ground unit `jedi` ("two companies of Jedi"; invented numbers) when our side's units are all Jedi, and the Army of Light on the Light and Darkness War's Republic fronts (`jediArmy` on ldw.ruusan and ldw.korriban).

## 4. Commissions

`serviceJoined` has no path restriction, and the ladders exist where the lore puts Jedi in service: the Alliance Army (-2 to 4; Luke), the New Republic Army and Defense Fleet (4 on; Luke, Jaina Solo). Tested: a Knight joins the New Republic Army in 10 ABY, plans by the commission, keeps the Order rank Knight, and leaves the service with the rank unchanged. A commissioned Jedi gets no mission grant (the service is the command).

## 5. Canon commanders

`CANON_JEDI_COMMANDS` holds the dated commands (Revan, Meetra Surik, Satele Shan, Orgus Din, Tol Braga's strike team as a Jedi-only force, Kao Cen Darach; several spans are readings, marked). Clone Wars Generals need no record (the era rule). Hand-set Tactics untouched.

## 6. Calibration

The lifetime runs keep duty off, so no played mission or battle enters a calibrated line; the grant's roll never moves the campaign stream. test:all passed (231 files, 2,533 tests, 19 min 39 s). The effect in play: a Jedi Knight at war now mostly leads a sector, so command XP (Tactics) from played battles is lower for a Jedi without a grant than before. Not a calibrated measure; flagged for the next missions measurement.

## 7. Backlog

- A world event that sends `missionCommandGranted` (a canon campaign that integrates the Jedi, the all-hands events).
- The grant's chances (25% / 50%) are invented: tune against play.
- The side panel shows the Order rank only; it could show "Jedi General" in the Clone Wars and the grant.
- Should a Clone Wars Jedi General command a fleet by rank? Kept as before (only by the story's hand-over, which stands in the Clone Wars).
