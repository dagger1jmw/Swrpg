// m9-jedi-command (D-618; Jared, 30 Nov 2026): Jedi hold military rank only in the Clone Wars. Elsewhere a Jedi commands military
// forces only by a grant the code records on a mission (ended with it); Jedi-only forces may always be led; a commission is a
// personal career apart from the Order's ranks.
import { describe, expect, it } from 'vitest';
import { MISSION_COMMAND } from '../../src/data/jediCommand.config';
import { MISSION_TYPES } from '../../src/data/missions.config';
import { absDayFromDate } from '../../src/engine/calendar';
import { seedRng } from '../../src/engine/rng';
import { canonJediCommandAt, inCloneWars, jediCommandBasis, missionCommandGrant, npcMayCommand, selectGrandArmyTitle, selectJediCommandLine, storyHandoverAllowed } from '../../src/features/battles/jediCommand';
import { playerMayPlanGround, selectActiveBattle, selectGroundPlanning } from '../../src/features/battles/selectors';
import { playerMayCommand } from '../../src/features/battles/setup';
import { buildMission } from '../../src/features/duty/missions';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { withGrant } from '../support/schemaSituations';

const ev = (s: GameState, events: object[], source: 'ai' | 'engine' | 'player' | 'dev' = 'ai') => applyEvents(REGISTRY, s, events, { source });

function jedi(year: number, rank = 'knight'): GameState {
  const day = absDayFromDate({ year, month: 3, day: 1 });
  const s = createInitialState<GameState>(REGISTRY, {
    campaignId: 'c',
    branchId: 'b',
    seed: 'jc',
    start: { day, second: 9 * 3600 },
    character: { name: 'Kael', birthDay: day - 30 * 368, path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    rank,
  });
  return ev(s, [{ type: 'locationIntroduced', name: 'Coruscant', kind: 'planet', region: 'Core Worlds', description: '', moveHere: true }]).state;
}
const fleet = (s: GameState, ships: string) => ev(s, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships }]);
/** Tactics enough for a commission's entry minimum (XP, as the missions tests set it). */
const tactician = (s: GameState): GameState => ({ ...s, progression: { ...s.progression, skills: { ...s.progression.skills, tactics: { ...(s.progression.skills['tactics'] ?? {}), xp: 3000 } } } }) as GameState;
const PLAN = { type: 'groundBattlePlanned', site: 'the Aldera plains', enemy: 'five Sith infantry, armour, artillery', ours: 'four troops, armour, artillery' };
const role = (s: GameState, over: object = {}): string | undefined => selectGroundPlanning(ev(s, [{ ...PLAN, ...over }]).state)?.role;

describe('outside the Clone Wars a Jedi holds no military rank', () => {
  it('a Knight in 3,661 BBY cannot plan a ground battle without a grant, can with a mission grant, and loses it at the mission end', () => {
    const s = jedi(-3661);
    expect(inCloneWars(-3661)).toBe(false);
    expect(selectGrandArmyTitle(s)).toBeNull();
    expect(playerMayPlanGround(s)).toBe(false);
    expect(role(s)).toBe('leader');
    const g = withGrant(s);
    expect(g.duty.mission?.command?.forces).toBe('the 3rd Coruscant battalion');
    expect(jediCommandBasis(g, 'ground')).toBe('grant');
    expect(playerMayPlanGround(g)).toBe(true);
    expect(role(g)).toBe('commander');
    // The grant lives on the mission: it ends with it, and no service rank is left behind.
    const ended = ev(g, [{ type: 'missionEnded', how: 'test', outcome: 'success' }], 'engine').state;
    expect(ended.duty.mission).toBeNull();
    expect(playerMayPlanGround(ended)).toBe(false);
    expect(ended.ranks.service).toBeUndefined();
    expect(role(ended)).toBe('leader');
  });
  it('the narrator can neither grant command nor hand it over to a Jedi', () => {
    const s = withGrant(jedi(-3661));
    const noGrant = jedi(-3661);
    const sent = ev(noGrant, [{ type: 'missionCommandGranted', command: { forces: 'a legion', title: 'General', scope: ['ground'], source: 'worldEvent', why: 'story' } }]);
    expect(sent.rejected.length).toBe(1);
    expect(storyHandoverAllowed(noGrant)).toBe(false);
    const handed = ev(noGrant, [{ ...PLAN, commandHanded: 'the colonel is dead' }]);
    expect(selectGroundPlanning(handed.state)?.role).toBe('leader');
    expect(handed.applied.flatMap((a) => a.notes).join(' ')).toMatch(/no military rank outside the Clone Wars/);
    // With a grant recorded, the story's hand-over is moot but allowed.
    expect(storyHandoverAllowed(s)).toBe(true);
  });
  it('the fleet: a Jedi commands only by a fleet grant; the story cannot hand one over', () => {
    const words = 'enemy: two Imperial Harrower dreadnoughts; allies: four Thranta corvettes';
    const s = jedi(-3661);
    expect(playerMayCommand(s)).toBe(false);
    expect(fleet(s, `${words}; command: the admiral is dead`).rejected[0]?.reason).toMatch(/no military rank/);
    const g = withGrant(s, ['fleet']);
    expect(playerMayCommand(g)).toBe(true);
    expect(selectActiveBattle(fleet(g, `${words}; role: commander`).state)?.role).toBe('commander');
    // A ground grant is not a fleet.
    expect(playerMayCommand(withGrant(s, ['ground']))).toBe(false);
  });
  it('the narrator reads the rule and the grant in its COMMAND line', () => {
    expect(selectJediCommandLine(jedi(-3661))).toMatch(/holds no military rank/);
    expect(selectJediCommandLine(withGrant(jedi(-3661), ['ground'], 'Commander of the Relief'))).toMatch(/the 3rd Coruscant battalion is under the player's command as Commander of the Relief .*ends with the mission/);
    expect(selectJediCommandLine(jedi(-3661, 'initiate'))).toBeNull();
  });
});

describe('the Clone Wars: Jedi Generals and Jedi Commanders', () => {
  it('a Knight in 21 BBY is a Jedi General and plans', () => {
    const s = jedi(-21);
    expect(selectGrandArmyTitle(s)).toBe('Jedi General');
    expect(jediCommandBasis(s, 'ground')).toBe('grandArmy');
    expect(playerMayPlanGround(s)).toBe(true);
    expect(role(s)).toBe('commander');
    expect(selectJediCommandLine(s)).toMatch(/Jedi General of the Grand Army/);
    expect(selectGrandArmyTitle(jedi(-21, 'master'))).toBe('Jedi General');
  });
  it('a Padawan in 21 BBY is a Jedi Commander (a sector under the General; the story may hand command over)', () => {
    const s = jedi(-21, 'padawan');
    expect(selectGrandArmyTitle(s)).toBe('Jedi Commander');
    expect(selectJediCommandLine(s)).toMatch(/Jedi Commander .*under a Jedi General/);
    expect(role(s)).toBe('leader');
    expect(role(s, { commandHanded: 'the General is down' })).toBe('commander');
  });
  it('the years are the Clone Wars only (22-19 BBY)', () => {
    expect([-23, -22, -19, -18].map(inCloneWars)).toEqual([false, true, true, false]);
    expect(selectGrandArmyTitle(jedi(-18))).toBeNull();
  });
});

describe('Jedi-only forces may always be led', () => {
  it('a force of Jedi in any era', () => {
    for (const year of [-3661, -500, 10]) {
      const s = jedi(year);
      expect(role(s, { ours: 'two companies of Jedi' }), String(year)).toBe('commander');
      expect(role(s), String(year)).toBe('leader');
    }
    // A Padawan does not lead the Order's own force by rank.
    expect(role(jedi(-3661, 'padawan'), { ours: 'two companies of Jedi' })).toBe('leader');
  });
  it('the Army of Light on its fronts is the Order\'s own army', () => {
    const s0 = jedi(-1001);
    const posted = { ...s0, duty: { ...s0.duty, posting: { frontId: 'ldw.ruusan', front: 'the Ruusan campaign', warId: 'lightAndDarknessWar', base: { name: 'the Army of Light\'s camp on Ruusan', planet: 'Ruusan' }, sinceDay: s0.clock.now.day, nextLeaveDay: s0.clock.now.day + 120, arrived: true } } };
    expect(jediCommandBasis(s0, 'ground')).toBeNull();
    expect(jediCommandBasis(posted, 'ground')).toBe('jediArmy');
    expect(selectJediCommandLine(posted)).toMatch(/Army of Light/);
    // The Republic's fronts of other wars are attachments, not command.
    const ggw = jedi(-3660);
    const atAlderaan = { ...ggw, duty: { ...ggw.duty, posting: { frontId: 'ggw.alderaan', front: 'the Alderaan front', warId: 'greatGalacticWar', base: { name: 'the Republic garrison on Alderaan', planet: 'Alderaan' }, sinceDay: ggw.clock.now.day, nextLeaveDay: ggw.clock.now.day + 120, arrived: true } } };
    expect(playerMayPlanGround(atAlderaan)).toBe(false);
  });
});

describe('a commission is a personal career; it gives no Order rank', () => {
  it('a commissioned Jedi on a service ladder in 10 ABY keeps the Order rank separate', () => {
    const s = tactician(jedi(10));
    expect(playerMayPlanGround(s)).toBe(false);
    const joined = ev(s, [{ type: 'serviceJoined', ladderId: 'newRepublicArmy' }], 'engine');
    expect(joined.rejected).toEqual([]);
    const c = joined.state;
    expect(c.ranks.service?.ladderId).toBe('newRepublicArmy');
    expect(c.ranks.rank).toBe('knight');
    expect(playerMayPlanGround(c)).toBe(true);
    expect(storyHandoverAllowed(c)).toBe(true);
    expect(selectJediCommandLine(c)).toMatch(/holds no military rank.*personal commission in the New Republic Army as lieutenant, a career apart from the Order's ranks/);
    // The commission does not make the code's mission grant (the service is the command).
    expect(missionCommandGrant(c, { id: 'm1', type: 'frontline' })).toBeNull();
    // Leaving the service leaves the Order rank as it was.
    const left = ev(c, [{ type: 'serviceLeft' }], 'player').state;
    expect([left.ranks.rank, left.ranks.service]).toEqual(['knight', undefined]);
  });
  it('the ladders a Jedi takes in the lore exist: the Alliance Army (Luke), the New Republic Navy (Jaina Solo)', () => {
    expect(ev(tactician(jedi(3)), [{ type: 'serviceJoined', ladderId: 'allianceArmy' }], 'engine').rejected).toEqual([]);
    expect(ev(tactician(jedi(25)), [{ type: 'serviceJoined', ladderId: 'newRepublicNavy' }], 'engine').rejected).toEqual([]);
  });
});

describe('the mission grant (a battle stage) and canon commands', () => {
  it('front-line engagements and fleet actions, Knights and Masters at their chance, never in the Clone Wars, seeded by the mission', () => {
    const k = jedi(-3661);
    const n = 400;
    const share = (s: GameState, type: string): number => Array.from({ length: n }, (_, i) => missionCommandGrant(s, { id: `m${i}`, type })).filter(Boolean).length / n;
    expect(Math.abs(share(k, 'frontline') - MISSION_COMMAND.chance['knight']!)).toBeLessThan(0.07);
    expect(Math.abs(share(jedi(-3661, 'master'), 'fleet') - MISSION_COMMAND.chance['master']!)).toBeLessThan(0.08);
    expect(share(k, 'diplomacy')).toBe(0);
    expect(share(jedi(-3661, 'padawan'), 'frontline')).toBe(0);
    expect(share(jedi(-21), 'frontline')).toBe(0);
    expect(missionCommandGrant(k, { id: 'm7', type: 'frontline' })).toEqual(missionCommandGrant(k, { id: 'm7', type: 'frontline' }));
    // Built into the mission without moving the campaign's random stream.
    const built = Array.from({ length: 40 }, (_, i) => buildMission(k, { type: MISSION_TYPES['frontline']!, world: 'Taris', base: { name: 'the Jedi Temple', planet: 'Coruscant' }, id: `m${i}` }, seedRng('r')));
    expect(built.some((b) => b.mission.command?.scope[0] === 'ground')).toBe(true);
    expect(new Set(built.map((b) => JSON.stringify(b.rng))).size).toBe(1);
  });
  it('canon Jedi commanders keep their dated commands; Clone Wars NPC Jedi are Generals; others need a basis', () => {
    expect(canonJediCommandAt('lore:revan', -3961)?.title).toBe('Supreme Commander');
    expect(canonJediCommandAt('lore:revan', -3950)).toBeNull();
    expect(canonJediCommandAt('lore:meetra-surik', -3960)?.title).toBe('Jedi General');
    expect(canonJediCommandAt('lore:satele-shan', -3667)).not.toBeNull();
    expect(canonJediCommandAt('lore:orgus-din', -3661)?.forces).toMatch(/Minos Cluster/);
    expect(canonJediCommandAt('lore:kao-cen-darach', -3681)).not.toBeNull();
    const npc = (s0: GameState, name: string, r: string, canonId: string | null): [GameState, string] => {
      const s = ev(s0, [{ type: 'npcIntroduced', name, species: 'human', faction: 'jediOrder', role: r, description: '' }]).state;
      const id = Object.values(s.npcs.byId).find((x) => x.name === name)!.id;
      return [{ ...s, npcs: { ...s.npcs, byId: { ...s.npcs.byId, [id]: { ...s.npcs.byId[id]!, canonId } } } }, id];
    };
    const [orgus, oid] = npc(jedi(-3661), 'Orgus Din', 'jediMaster', 'lore:orgus-din');
    expect(npcMayCommand(orgus, oid, 'ground')).toBe(true);
    expect(npcMayCommand(orgus, oid, 'fleet')).toBe(false);
    const [braga, bid] = npc(jedi(-3640), 'Tol Braga', 'jediMaster', 'lore:tol-braga');
    expect(npcMayCommand(braga, bid, 'ground')).toBe(false);
    expect(npcMayCommand(braga, bid, 'ground', { jediOnly: true })).toBe(true);
    const [plain, pid] = npc(jedi(-3661), 'Master Vel', 'jediMaster', null);
    expect(npcMayCommand(plain, pid, 'ground')).toBe(false);
    const [cw, cid] = npc(jedi(-21), 'Master Vel', 'jediMaster', null);
    expect(npcMayCommand(cw, cid, 'ground')).toBe(true);
    // A Jedi NPC named to command without a basis: the commanding officer plans instead.
    const planned = ev(plain, [{ ...PLAN, commander: 'Master Vel' }]).state;
    expect(selectGroundPlanning(planned)?.ours.commander.npcId ?? null).toBeNull();
  });
});
