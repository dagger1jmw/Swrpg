// m9-jedi-command2 (Jared, 30 Nov 2026; amends D-618 to D-621): command comes from the assignment, never a roll, and admirals run
// the fleets. Every mission and posting carries a command role the code sets from the assignment (alongside, attached, granted, or
// a rank held); an attached Jedi's charge is given and taken back by the officer; a granted command ends with the mission. In the
// Clone Wars a Jedi General commands clones on the ground, advises the admiral in a fleet battle, and takes a ship only when no naval
// officer is left or the officer hands it over in the code; the narrator's fleet hand-over is refused.
import { describe, expect, it } from 'vitest';
import { MISSION_ROLES } from '../../src/data/jediCommand.config';
import { MISSION_TYPES } from '../../src/data/missions.config';
import { absDayFromDate } from '../../src/engine/calendar';
import { seedRng } from '../../src/engine/rng';
import { chargeForStage, missionRoleFor, selectCommandRole, selectJediCommandLine, selectMissionRole } from '../../src/features/battles/jediCommand';
import { adviceChance, advising, type Battle } from '../../src/features/battles/rules';
import { playerMayPlanGround, selectActiveBattle, selectBattleMenu, selectGroundPlanning } from '../../src/features/battles/selectors';
import { buildMission } from '../../src/features/duty/missions';
import { selectMissionCard } from '../../src/features/duty/selectors';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { tryMissionStage } from '../../src/turn/missionTurn';
import { frontWorld } from '../support/fronts';

const ev = (s: GameState, events: object[], source: 'ai' | 'engine' | 'player' | 'dev' = 'ai') => applyEvents(REGISTRY, s, events, { source });

function jedi(year: number, rank = 'knight'): GameState {
  const day = absDayFromDate({ year, month: 3, day: 1 });
  const s = createInitialState<GameState>(REGISTRY, {
    campaignId: 'c',
    branchId: 'b',
    seed: 'jc2',
    start: { day, second: 9 * 3600 },
    character: { name: 'Kael', birthDay: day - 30 * 368, path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    rank,
  });
  return ev(s, [{ type: 'locationIntroduced', name: frontWorld(year), kind: 'planet', region: 'Core Worlds', description: '', moveHere: true }]).state;
}
/** Posted to a front of the year (arrived, not on leave). */
const posted = (s: GameState, frontId: string, front: string, warId: string): GameState => ({
  ...s,
  duty: { ...s.duty, posting: { frontId, front, warId, base: { name: 'the forward base', planet: 'Coruscant' }, sinceDay: s.clock.now.day, nextLeaveDay: s.clock.now.day + 120, arrived: true } },
});
const TEMPLE = { name: 'the Jedi Temple', planet: 'Coruscant' };
const build = (s: GameState, type: string, id = 'm1') => buildMission(s, { type: MISSION_TYPES[type]!, world: 'Coruscant', base: TEMPLE, id, here: 'Coruscant' }, seedRng('r'));
/** A mission assigned, on site at its first stage. */
const assigned = (s: GameState, type: string): GameState => ev(s, [{ type: 'missionAssigned', mission: build(s, type).mission }], 'engine').state;
const PLAN = { type: 'groundBattlePlanned', site: 'the Aldera plains', enemy: 'five Sith infantry, armour, artillery', ours: 'four troops, armour, artillery' };
const groundRole = (s: GameState): string | undefined => selectGroundPlanning(ev(s, [PLAN]).state)?.role;
const fleet = (s: GameState, ships: string) => ev(s, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships }]);
const CW_FLEET = 'enemy: three Separatist Munificent frigates; allies: two Venator star destroyers';

describe('the command role comes from the assignment, never a roll', () => {
  it('special operations alongside; a front-help assignment attached; a Jedi-built strike granted', () => {
    const k = jedi(-3661);
    const atFront = posted(k, 'ggw.alderaan', 'the Alderaan front', 'greatGalacticWar');
    // Sent with a special-operations team from the forward base: alongside, its sergeant commands.
    const ops = missionRoleFor(atFront, { type: 'strike' })!;
    expect([ops.role.kind, ops.role.unit, ops.role.officer, ops.command]).toEqual(['alongside', 'a special-operations team', "the team's sergeant", null]);
    // Sent to help hold a front: attached to the battalion commander's staff.
    expect(missionRoleFor(atFront, { type: 'frontline' })!.role).toMatchObject({ kind: 'attached', officer: "the battalion's commander" });
    // A strike the Order sends from the Temple, built around the Jedi: granted, and recorded on the mission.
    const strike = missionRoleFor(k, { type: 'strike', party: { masterId: null } })!;
    expect(strike.role.kind).toBe('granted');
    expect(strike.command).toMatchObject({ forces: 'a special-forces squad placed under the Jedi for the strike', scope: ['ground'], source: 'assignment' });
    // A convoy's captain commands; a diplomatic mission has no unit at all.
    expect(missionRoleFor(k, { type: 'escort' })!.role).toMatchObject({ kind: 'alongside', officer: "the convoy's captain" });
    expect(missionRoleFor(k, { type: 'diplomacy' })!.role).toMatchObject({ kind: 'alongside', unit: null });
    // Who else is on it: a Padawan, or a mission with the master on it, leaves the grant to the master.
    expect(missionRoleFor(jedi(-3661, 'padawan'), { type: 'strike', party: { masterId: null } })!.role).toMatchObject({ kind: 'alongside', officer: 'your master' });
    expect(missionRoleFor(k, { type: 'strike', party: { masterId: 'npc-1' } })!.command).toBeNull();
  });
  it('the same assignment always gives the same role (no roll), and building it leaves the campaign stream alone', () => {
    const k = jedi(-3661, 'master');
    const built = Array.from({ length: 30 }, (_, i) => build(k, 'frontline', `m${i}`));
    expect(new Set(built.map((b) => b.mission.role?.kind))).toEqual(new Set(['attached']));
    expect(built.every((b) => !b.mission.command)).toBe(true);
    expect(new Set(built.map((b) => JSON.stringify(b.rng))).size).toBe(1);
    const strikes = Array.from({ length: 30 }, (_, i) => build(k, 'strike', `s${i}`));
    expect(strikes.every((b) => b.mission.role?.kind === 'granted' && b.mission.command?.source === 'assignment')).toBe(true);
    // Every mission type has its roles as data.
    for (const t of Object.keys(MISSION_TYPES)) expect(MISSION_ROLES[t], t).toBeDefined();
  });
  it('a front posting is alongside the front\'s forces; the card and the COMMAND line name the role', () => {
    const p = posted(jedi(-3660), 'ggw.alderaan', 'the Alderaan front', 'greatGalacticWar');
    expect(selectCommandRole(p)).toMatchObject({ kind: 'alongside', unit: "the front's forces" });
    expect(groundRole(p)).toBe('soldier');
    const ops = assigned(p, 'strike');
    expect(selectMissionCard(ops)?.role).toBe("alongside a special-operations team (the team's sergeant commands)");
    expect(selectJediCommandLine(ops)).toMatch(/role: alongside a special-operations team, whose officers command \(the team's sergeant\) on this mission; the Jedi leads only themselves/);
    const strike = assigned(jedi(-3661), 'strike');
    expect(selectJediCommandLine(strike)).toMatch(/role: granted .*a special-forces squad placed under the Jedi for the strike is under the player's command/);
    expect(selectMissionCard(strike)?.command).toMatch(/special-forces squad/);
  });
});

describe('attached: the officer gives a charge for a stage and can take it back', () => {
  /** A front-line engagement at its battle stage (the second). */
  function atBattle(): GameState {
    const s = assigned(jedi(-3661), 'frontline');
    return ev(s, [{ type: 'missionStageResolved', success: true, why: 'briefed' }], 'engine').state;
  }
  it('the charge is given as the stage begins, leads a sector, and is taken back when the stage goes wrong', () => {
    const s = atBattle();
    expect(s.duty.mission?.stages[s.duty.mission.current]?.id).toBe('battle');
    expect(selectMissionRole(s)).toMatchObject({ kind: 'attached', charge: null });
    // Without a charge the attached Jedi fights in the line.
    expect(groundRole(s)).toBe('soldier');
    // The battle stage opened by the code: the officer gives charge of a sector first, and the Jedi leads it.
    const step = tryMissionStage(REGISTRY, s, null, 'battle')!;
    expect(step.state.duty.mission?.role?.charge).toEqual({ stageId: 'battle', what: 'a sector of the line' });
    expect(selectGroundPlanning(step.state)?.role).toBe('leader');
    expect(selectJediCommandLine(step.state)).toMatch(/attached to the battalion's commander .*charge of a sector of the line for this stage, and can take it back/);
    // The stage goes wrong: the officer takes it back, and gives it no more on that stage.
    const given = ev(s, [{ type: 'missionChargeGiven', what: 'a sector of the line' }], 'engine').state;
    const failed = ev(given, [{ type: 'missionStageResolved', success: false, why: 'lost', complication: 'the flank gives way' }], 'engine');
    expect(failed.applied.flatMap((a) => a.notes).join(' ')).toMatch(/takes your charge back/);
    const back = failed.state;
    expect(back.duty.mission?.role).toMatchObject({ charge: null, takenBack: { stageId: 'battle' } });
    expect(chargeForStage(back, 'battle')).toBeNull();
    expect(groundRole(back)).toBe('soldier');
    expect(selectMissionCard(back)?.role).toMatch(/charge taken back/);
  });
  it('the officer can take it back at any time, and a charge ends with its stage', () => {
    const given = ev(atBattle(), [{ type: 'missionChargeGiven', what: 'a squad for one objective' }], 'engine').state;
    const taken = ev(given, [{ type: 'missionChargeTaken', why: 'the colonel wants the squad on the ridge' }], 'engine').state;
    expect(taken.duty.mission?.role).toMatchObject({ charge: null, takenBack: { why: 'the colonel wants the squad on the ridge' } });
    const done = ev(given, [{ type: 'missionStageResolved', success: true, why: 'held' }], 'engine').state;
    expect(done.duty.mission?.role?.charge).toBeNull();
    expect(done.duty.mission?.stages[done.duty.mission.current]?.id).toBe('hold');
    expect(chargeForStage(done, 'hold')).toBe('the squad holding the position');
    // Neither the narrator nor an alongside Jedi gets a charge.
    expect(ev(atBattle(), [{ type: 'missionChargeGiven', what: 'a legion' }]).rejected.length).toBe(1);
    expect(ev(assigned(jedi(-3661), 'escort'), [{ type: 'missionChargeGiven', what: 'the convoy' }], 'engine').rejected.length).toBe(1);
  });
});

describe('granted command ends with the mission', () => {
  it('a Jedi-built strike: the Jedi plans; at the mission end the command and the role are gone', () => {
    const s = assigned(jedi(-3661), 'strike');
    expect(playerMayPlanGround(s)).toBe(true);
    expect(groundRole(s)).toBe('commander');
    const ended = ev(s, [{ type: 'missionEnded', how: 'test', outcome: 'success' }], 'engine').state;
    expect(ended.duty.mission).toBeNull();
    expect(playerMayPlanGround(ended)).toBe(false);
    expect(selectCommandRole(ended)).toBeNull();
    expect(groundRole(ended)).toBe('leader');
  });
});

describe('the Clone Wars: Generals on the ground, admirals in the fleet', () => {
  it('a Jedi General commands clones on the ground by rank', () => {
    const s = assigned(jedi(-21), 'frontline');
    expect(selectMissionRole(s)).toMatchObject({ kind: 'rank' });
    expect(groundRole(s)).toBe('commander');
    expect(selectJediCommandLine(s)).toMatch(/Jedi General of the Grand Army .*in the fleet admirals and naval captains command the ships/);
  });
  it('aboard in a fleet battle the General advises; the admiral commands; the story cannot hand the fleet over', () => {
    const s = jedi(-21);
    expect(fleet(s, `${CW_FLEET}; command: the admiral is dead`).rejected[0]?.reason).toMatch(/never takes a fleet from the story/);
    expect(fleet(s, `${CW_FLEET}; role: commander`).rejected[0]?.reason).toMatch(/command goes by rank/);
    const b = selectActiveBattle(fleet(s, CW_FLEET).state)!;
    expect([b.role, b.command, b.player.commander.name]).toEqual(['crew', 'npc', 'the admiral']);
    expect(advising(b)).toBe(true);
    const menu = selectBattleMenu(fleet(s, CW_FLEET).state)!;
    expect(menu.title).toBe('Fleet battle: aboard, the admiral commands');
    expect(menu.watching).toBe(false);
    expect(menu.options.every((o) => o.group === 'advise' && o.orders.advise)).toBe(true);
    expect(menu.options.some((o) => o.orders.advise?.focus)).toBe(true);
    expect(selectJediCommandLine(fleet(s, CW_FLEET).state)).toMatch(/the admiral commands the fleet; the Jedi is aboard as an advisor/);
    // A Jedi flying in the fighter screen is a pilot, without command or advice (20 BBY: the ARC-170 enters then, D-627).
    const pilot = selectActiveBattle(fleet(jedi(-20), `${CW_FLEET}; mine: ARC-170; role: pilot`).state);
    expect([pilot?.role, pilot?.advisor ?? null]).toEqual(['pilot', null]);
  });
  it('the suggestion followed gives the tactic its effect; refused, the admiral keeps to the plan', () => {
    const s0 = fleet(jedi(-21), CW_FLEET).state;
    const b0 = selectActiveBattle(s0)!;
    const focus = b0.fleet!.b.ships[2]!.id;
    const seen = { followed: false, refused: false };
    for (let i = 0; i < 40 && !(seen.followed && seen.refused); i++) {
      const b = { ...b0, fleet: { ...b0.fleet!, rng: seedRng(`advice${i}`) } } as Battle;
      const s = { ...s0, battles: { ...s0.battles, active: b } };
      const r = ev(s, [{ type: 'battleOrdered', orders: { advise: { focus } } }], 'player');
      expect(r.rejected).toEqual([]);
      const nb = selectActiveBattle(r.state)!;
      const lines = r.state.battles.step!.lines.join(' ');
      expect(nb.advisor!.given).toBe(1);
      if (nb.advisor!.followed === 1) {
        seen.followed = true;
        expect(lines).toMatch(/the admiral follows your advice: focus fire on the/);
      } else {
        seen.refused = true;
        expect(lines).toMatch(/the admiral hears you out and keeps to the plan/);
      }
    }
    expect(seen).toEqual({ followed: true, refused: true });
    // The chance rises with Tactics and standing with the officer, within its bounds.
    expect(adviceChance({ tactics: 80, standing: 50 })).toBeGreaterThan(adviceChance({ tactics: 40, standing: 0 }));
    expect(adviceChance({ tactics: 200, standing: 100 })).toBe(0.9);
    expect(adviceChance({ tactics: 0, standing: -100 })).toBe(0.1);
  });
  it('a followed formation is flown', () => {
    const s0 = fleet(jedi(-21), CW_FLEET).state;
    const b0 = selectActiveBattle(s0)!;
    const opt = selectBattleMenu(s0)!.options.find((o) => o.orders.advise?.formation);
    expect(opt).toBeDefined();
    if (!opt) return;
    for (let i = 0; i < 40; i++) {
      const b = { ...b0, advisor: { ...b0.advisor!, tactics: 200, standing: 100 }, fleet: { ...b0.fleet!, rng: seedRng(`form${i}`) } } as Battle;
      const r = ev({ ...s0, battles: { ...s0.battles, active: b } }, [{ type: 'battleOrdered', orders: opt.orders }], 'player');
      const nb = selectActiveBattle(r.state)!;
      if (nb.advisor!.followed === 1) {
        expect(nb.fleet!.a.formation).toBe(opt.orders.advise!.formation);
        return;
      }
    }
    throw new Error('never followed at 90%');
  });
  it('the Jedi takes the ship only when the naval chain is empty, or by a recorded hand-over', () => {
    const s0 = fleet(jedi(-21), CW_FLEET).state;
    const b0 = selectActiveBattle(s0)!;
    const [own, other] = b0.fleet!.a.ships;
    // The commanding officer's ship is lost: the next naval officer takes command; the Jedi still advises.
    const lose = (b: Battle): Battle => ({ ...b, advisor: { ...b.advisor!, commanderShipId: other!.id, chain: b.advisor!.chain.filter((c) => c.shipId !== other!.id) }, fleet: { ...b.fleet!, a: { ...b.fleet!.a, ships: b.fleet!.a.ships.map((x) => (x.id === other!.id ? { ...x, destroyed: true, hull: 0 } : x)) } } });
    const withChain = ev({ ...s0, battles: { ...s0.battles, active: lose(b0) } }, [{ type: 'battleOrdered', orders: {} }], 'player').state;
    const nb = selectActiveBattle(withChain)!;
    expect(nb.role).toBe('crew');
    expect(nb.player.commander.name).toBe('the first officer');
    expect(withChain.battles.step!.big.join(' ')).toMatch(/the admiral is down; the first officer takes command/);
    // No naval officer left: the Jedi aboard takes command.
    const empty = { ...lose(b0), advisor: { ...lose(b0).advisor!, chain: [] } } as Battle;
    const taken = ev({ ...s0, battles: { ...s0.battles, active: empty } }, [{ type: 'battleOrdered', orders: {} }], 'player').state;
    const tb = selectActiveBattle(taken)!;
    expect(own!.id).toBe(tb.ownShipId);
    expect([tb.role, tb.command, tb.player.commander.name]).toEqual(['commander', 'player', 'Kael']);
    expect(tb.advisor?.tookCommand).toMatch(/no naval officer is left/);
    expect(selectBattleMenu(taken)!.title).toBe('Fleet battle: your command');
    // The commanding officer hands it over in a code-recorded event; the narrator cannot send it.
    expect(ev(s0, [{ type: 'fleetCommandHanded', why: 'the admiral is needed on the bridge of the Venator 2' }]).rejected.length).toBe(1);
    const handed = ev(s0, [{ type: 'fleetCommandHanded', why: 'the admiral is needed elsewhere' }], 'engine').state;
    expect(selectActiveBattle(handed)?.role).toBe('commander');
    expect(selectJediCommandLine(handed)).toMatch(/the Jedi now commands, for the rest of this battle only: the admiral handed over command/);
  });
  it('a canon Clone Wars Jedi\'s ship and admiral are recorded: Anakin aboard the Resolute under Admiral Yularen', () => {
    let s = ev(jedi(-21), [
      { type: 'npcIntroduced', name: 'Anakin Skywalker', species: 'human', faction: 'jediOrder', role: 'jediKnight', description: '' },
      { type: 'npcIntroduced', name: 'Wullf Yularen', species: 'human', faction: 'republic', role: 'officer', description: '' },
    ]).state;
    const anakin = Object.values(s.npcs.byId).find((n) => n.name === 'Anakin Skywalker')!;
    s = { ...s, npcs: { ...s.npcs, byId: { ...s.npcs.byId, [anakin.id]: { ...anakin, canonId: 'lore:anakin-skywalker' } } }, pacing: { ...s.pacing, scene: { ...s.pacing.scene, presentNpcIds: [anakin.id] } } };
    const b = selectActiveBattle(fleet(s, CW_FLEET).state)!;
    expect(b.fleet!.a.ships[0]!.name).toBe('Resolute');
    // Matched by canon id since m9-jedi-command3: an unlinked namesake is not the admiral; the record's own words name him.
    expect([b.player.commander.name, b.player.commander.npcId]).toEqual(['Admiral Wullf Yularen', null]);
    expect(b.advisor?.ship).toBe('Resolute');
    expect(selectJediCommandLine(fleet(s, CW_FLEET).state)).toMatch(/Admiral Wullf Yularen commands the Resolute and the fleet/);
  });
});

describe('a 3,661 BBY Knight is unchanged apart from the role', () => {
  it('no advisor and no rank in the fleet; the old ground part off a mission', () => {
    const s = jedi(-3661);
    const b = selectActiveBattle(fleet(s, 'enemy: two Imperial Harrower dreadnoughts; allies: four Thranta corvettes').state)!;
    expect([b.role, b.advisor ?? null, advising(b)]).toEqual(['crew', null, false]);
    expect(selectBattleMenu(fleet(s, 'enemy: two Imperial Harrower dreadnoughts; allies: four Thranta corvettes').state)!.watching).toBe(true);
    expect(groundRole(s)).toBe('leader');
    expect(selectCommandRole(s)).toBeNull();
  });
});
