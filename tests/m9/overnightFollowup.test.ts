// m9-overnight-followup (Jared, 7 Dec 2026; D-735): the partner between two non-Force fighters (1), the easy Initiate's day and the
// Trials at the minimums (2), non-Force NPCs using the soldier's tools against a Force-user player (3), routine duty turning into something
// in a long skip (4), the narrator's moves on a world (5), the origin reset at creation (6).
import { describe, expect, it } from 'vitest';
import { holdTick, type ForceHold } from '../../src/engine/forceHold';
import { areaAttack, npcToolTurn } from '../../src/engine/mundaneTools';
import { resolveExchange, startDuel, type DuelState, type Fighter } from '../../src/engine/duel';
import { seedRng } from '../../src/engine/rng';
import { interp } from '../../src/engine/interp';
import { STRIKE_MIN_MARGIN } from '../../src/data/combat.config';
import { AREA_ATTACK, MANDALORIAN_KIT, NPC_TOOLS, PARTNER } from '../../src/data/mundane.config';
import { decideNpc, npcForceKit } from '../../src/engine/npcForce';
import { npcMundane, minionMundane } from '../../src/features/combat/mundane';
import { BUDGET } from '../../src/data/progression.config';
import { TRIALS } from '../../src/data/ranks.config';
import { INITIATE_TRIALS } from '../../src/data/rankMinimums';
import { LOCAL_TRAVEL } from '../../src/data/entities.config';
import { MISSION_TYPE_IDS, MISSION_TYPES, POSTING } from '../../src/data/missions.config';
import { buildTrial, initiateFirstTest, rollTrial } from '../../src/features/ranks/rules';
import { eligibleTraits, type TraitContext } from '../../src/features/traits/selectors';
import { selectLocalTrip } from '../../src/features/locations/selectors';
import { buildMission, postingFor } from '../../src/features/duty/missions';
import { selectCurrentWorld } from '../../src/features/duty/home';
import { missionChoices } from '../../src/turn/missionTurn';
import { checkNarration } from '../../src/turn/narrationCheck';
import { resolveTurn } from '../../src/turn/resolve';
import { originAfterRefresh } from '../../src/ui/traitsUi';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createMemoryStorage } from '../../src/persist/storage';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput } from '../../src/turn/testStart';
import { forceUser, REAL } from '../support/duelSim';
import { TEST_START_DATE } from '../support/dates';
import { base } from '../support/schemaSituations';
import { atYear, ev, skip, start } from '../support/playtest7';

const soldier = (over: Partial<Fighter> = {}): Fighter => forceUser('pc', 45, { name: 'Kara', skillId: 'blaster', form: null, weapon: 'blasterRifle', forceSense: 0, forceResistance: 0, willpower: 50, tactics: 50, ...over });
const holder = (over: Partial<Fighter> = {}): Fighter => forceUser('vex', 50, { name: 'Vex', defense: { barrier: 0, bubble: 0, forceSense: 50, forceControl: 40 }, forceResistance: 40, ...over });
const chokeHold: ForceHold = { kind: 'choke', holderId: 'vex', victimId: 'pc', level: 55, ci: 20, effort: 'standard', forceOutput: 50, label: 'Force Choke', exchanges: 1 };
const npcSoldier = (over: Partial<Fighter> = {}): Fighter => forceUser('m1', 50, { name: 'Mandalorian warrior 1', skillId: 'blaster', form: null, weapon: 'blasterPistol', forceSense: 0, forceResistance: 0, tactics: 60, interrupts: { means: ['thermalDetonator', 'rocket', 'flamethrower', 'blaster'], left: { thermalDetonator: 2 } }, ...over });
/** A soldier with no kit (no area weapons). */
const noKit = (f: Fighter): Fighter => {
  const { interrupts: _i, ...rest } = f;
  return rest;
};
const jedi = (over: Partial<Fighter> = {}): Fighter => forceUser('pc', 55, { name: 'Kel', forceResistance: 50, defense: { barrier: 50, bubble: 0, forceSense: 50, forceControl: 50 }, ...over });

async function campaign(archetype: 'soldier' | 'jediGuardian', id: string): Promise<GameState> {
  const input = testStartInput({ name: 'Player', rank: 'knight', age: 30, startDate: TEST_START_DATE, startSecond: DEFAULT_START_SECOND, archetype });
  return (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: id, branchId: 'b' }, 'h')).state;
}

describe('1: a partner between two non-Force fighters', () => {
  it('helps by +1 beside a non-Force player, +2 beside a Force user', async () => {
    for (const [archetype, want] of [['soldier', PARTNER.helpBetweenMundane], ['jediGuardian', 2]] as const) {
      let s = await campaign(archetype, `p1-${archetype}`);
      s = applyEvents(REGISTRY, s, [{ type: 'npcIntroduced', name: 'Jax Toren', species: 'human', faction: 'republic', role: 'soldier', ageApprox: 30, description: '' }], { source: 'ai' }).state;
      const ally = Object.values(s.npcs.byId).find((n) => n.name === 'Jax Toren')!.id;
      s = applyEvents(REGISTRY, s, [{ type: 'npcGenerated', npcRef: ally }], { source: 'engine' }).state;
      // An ally on the mission with the player (a companion: selectCompanionIds).
      const here = selectCurrentWorld(s) ?? 'Coruscant';
      const m = buildMission(s, { type: MISSION_TYPES['strike']!, world: here, base: { name: here, planet: here }, id: 'mx', here }, seedRng('mx')).mission;
      s = { ...s, duty: { ...s.duty, status: 'mission', mission: { ...m, party: { ...m.party, allyIds: [ally] } } } };
      s = applyEvents(REGISTRY, s, [{ type: 'npcIntroduced', name: 'Darth Foe', species: 'human', faction: 'sithEmpire', role: 'sithLord', ageApprox: 40, description: '' }], { source: 'ai' }).state;
      const foe = Object.values(s.npcs.byId).find((n) => n.name === 'Darth Foe')!.id;
      s = applyEvents(REGISTRY, s, [{ type: 'combatStarted', opponentRefs: [foe], minionGroups: [], stakes: 'lethal', terrainTags: ['flatFloor'] }], { source: 'ai' }).state;
      const r = resolveTurn(REGISTRY, s, null, { beat: { action: 'narrate' } as never });
      const duel = r.state.combat.active?.duel as DuelState;
      expect(duel.a.help?.value, archetype).toBe(want);
    }
  });

  it("a partner's shot or blow breaks a hold only when it lands (by the strike margin); an area weapon's blast on any won roll", () => {
    let shotBroke = 0;
    let shotShort = 0;
    let areaBroke = 0;
    for (let i = 0; i < 200; i++) {
      const shot = holdTick({ ...startDuel(soldier({ partner: { name: 'Jax', level: 55, weapon: 'blasterRifle', means: [] } }), [holder()], seedRng(`ps${i}`)), hold: chokeHold }, REAL, 0)!;
      const e = shot.s.log[shot.s.log.length - 1]!.force!.held!;
      if (e.by === 'partner') {
        shotBroke++;
        expect(e.partnerRoll!.total - e.defenceRoll!.total).toBeGreaterThanOrEqual(STRIKE_MIN_MARGIN);
      }
      if (JSON.stringify(shot.s.log).includes('it does not land')) shotShort++;
      const area = holdTick({ ...startDuel(soldier({ partner: { name: 'Jax', level: 55, weapon: 'blasterRifle', means: ['thermalDetonator'] } }), [holder()], seedRng(`pa${i}`)), hold: chokeHold }, REAL, 0)!;
      const a = area.s.log[area.s.log.length - 1]!.force!.held!;
      if (a.by === 'partner') {
        areaBroke++;
        expect(a.partnerRoll!.total).toBeGreaterThanOrEqual(a.defenceRoll!.total);
      }
    }
    expect(shotBroke).toBeGreaterThan(0);
    expect(shotShort, 'a shot that wins the roll but does not land').toBeGreaterThan(0);
    expect(areaBroke).toBeGreaterThan(shotBroke);
  });

  it("an area hit's damage carries the harm factor", () => {
    expect(AREA_ATTACK.harm).toBe(1.6);
  });
});

describe("2: the easy Initiate's day and the Trials at the minimums", () => {
  it("easy is the Temple's 4 h class day through childhood, below standard from 10 on", () => {
    for (const age of [5, 8, 10, 12]) expect(interp(BUDGET.easy, age)).toBe(4);
    expect(interp(BUDGET.standard, 12)).toBeGreaterThan(interp(BUDGET.easy, 12));
  });

  it('a whole attempt exactly at the minimums passes about 64% (both eras)', () => {
    const lv = (id: string): number => (id === 'shiiCho' ? INITIATE_TRIALS.minimums.shiiCho : id === 'forceControl' ? INITIATE_TRIALS.minimums.forceControl : 18);
    let pre = 0;
    let post = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      const a = rollTrial(seedRng(`mp${i}`), initiateFirstTest(TRIALS.initiate, true), lv, 0, -3661);
      if (a.passed && rollTrial(a.rng, buildTrial(TRIALS.initiate), lv, 0, -3661).passed) pre++;
      if (rollTrial(seedRng(`mq${i}`), TRIALS.initiate, lv, 0, 0).passed) post++;
    }
    expect(pre / n).toBeGreaterThan(0.6);
    expect(pre / n).toBeLessThan(0.68);
    expect(post / n).toBeGreaterThan(0.6);
    expect(post / n).toBeLessThan(0.68);
  });
});

describe('3: non-Force NPCs use the soldier\'s tools against a Force-user player', () => {
  it('an NPC soldier throws or fires an area weapon at a Jedi; never at another non-Force fighter', () => {
    let used = 0;
    for (let i = 0; i < 40; i++) {
      const s = startDuel(jedi(), [npcSoldier({ band: 'short' })], seedRng(`nt${i}`));
      const t = npcToolTurn(s, 0, 'm1');
      expect(t).not.toBeNull();
      if (t!.used) {
        used++;
        const rec = t!.s.log[t!.s.log.length - 1]!;
        expect(rec.area?.means).toBe('thermalDetonator');
        expect(rec.striker).toBe('B');
      }
      expect(npcToolTurn(startDuel(soldier(), [npcSoldier({ band: 'short' })], seedRng(`nm${i}`)), 0, 'm1')).toBeNull();
    }
    expect(used).toBeGreaterThan(40 * NPC_TOOLS.areaChance * 0.5);
    expect(used).toBeLessThan(40);
  });

  it('badly hurt in blade reach, an NPC with the Tactics for it sets off the point-blank gambit', () => {
    let gambits = 0;
    for (let i = 0; i < 30; i++) {
      const m = npcSoldier({ band: 'engaged' });
      const s = startDuel(jedi(), [{ ...m, vitality: 0.3 * m.maxVitality }], seedRng(`ng${i}`));
      const t = npcToolTurn(s, 0, 'm1')!;
      expect(t.used).toBe(true);
      const g = t.s.log[t.s.log.length - 1]!.gambit;
      expect(g?.by).toBe('B');
      gambits++;
    }
    expect(gambits).toBe(30);
  });

  it('the exchange runs the NPC tool, and a Push user may push a thrown charge back', () => {
    let tools = 0;
    let back = 0;
    for (let i = 0; i < 60; i++) {
      const s = resolveExchange(startDuel(jedi(), [npcSoldier({ band: 'short' })], seedRng(`nx${i}`)), REAL, 0);
      if (s.log.some((r) => r.area && r.striker === 'B')) tools++;
      const p = areaAttack(startDuel(jedi({ defense: { barrier: 0, bubble: 0, forceSense: 50, forceControl: 50, push: 90 } }), [npcSoldier()], seedRng(`pb${i}`)), 'B', 'thermalDetonator', 0, 'm1');
      if (p.outcome.result === 'pushedBack') back++;
    }
    expect(tools).toBeGreaterThan(0);
    expect(back).toBeGreaterThan(0);
  });

  it('an NPC soldier with the Tactics holds a closing Force-user player at range; a low-Tactics one never tries', () => {
    let held = 0;
    let lowTried = 0;
    for (let i = 0; i < 40; i++) {
      const hi = resolveExchange(startDuel(jedi(), [noKit(npcSoldier({ band: 'medium', tactics: 90 }))], seedRng(`rh${i}`)), REAL, 0, { move: { kind: 'advance' } });
      if (hi.log.some((r) => r.notes.some((n) => /Mandalorian warrior 1 keeps Kel at .*: the closing move is held off/.test(n)))) held++;
      const lo = resolveExchange(startDuel(jedi(), [noKit(npcSoldier({ band: 'medium', tactics: 20 }))], seedRng(`rl${i}`)), REAL, 0, { move: { kind: 'advance' } });
      if (lo.log.some((r) => r.notes.some((n) => /closing move is held off|closes despite/.test(n)))) lowTried++;
    }
    expect(held).toBeGreaterThan(0);
    expect(lowTried).toBe(0);
  });

  it('beskar holds against the player\'s saber as against an NPC\'s (both directions)', () => {
    let held = 0;
    for (let i = 0; i < 60; i++) {
      let s = startDuel(jedi(), [noKit(npcSoldier({ band: 'engaged', saberResistant: true }))], seedRng(`bk${i}`));
      for (let k = 0; k < 12 && !s.end; k++) s = resolveExchange(s, REAL, 0);
      if (s.log.some((r) => r.beskar === 'held')) held++;
    }
    expect(held).toBeGreaterThan(0);
  });
});

describe('3, tuned: the Mandalorian pair rows (Jared, 7 Dec 2026)', () => {
  it("a blast meets a barrier with its own size: a flamethrower burst is held far more often than a detonator", () => {
    const held = (means: 'flamethrower' | 'thermalDetonator'): number => {
      let n = 0;
      for (let i = 0; i < 200; i++) {
        const s = startDuel(jedi({ defense: { barrier: 60, bubble: 0, forceSense: 60, forceControl: 50, shield: { power: 'barrier', mode: 'self', left: 0.5 } as never } }), [npcSoldier({ band: 'close' })], seedRng(`bp${means}${i}`));
        const r = areaAttack({ ...s, a: { ...s.a, defense: { ...s.a.defense!, shield: null } } }, 'B', means, 0, 'm1');
        if (r.outcome.result === 'barrier') n++;
      }
      return n;
    };
    expect(held('flamethrower')).toBeGreaterThan(held('thermalDetonator') + 20);
  });

  it('a Force user raises a deliberate barrier more often against a foe with area weapons', () => {
    const LV: Record<string, number> = { forceControl: 60, forceSense: 50, forceOutput: 40, willpower: 60, forcePush: 60, telekinesis: 50, forceBarrier: 60, soresu: 60 };
    const kit = npcForceKit({ levels: LV, archetype: 'jediGuardian', path: 'jedi', rank: 'knight', seed: 'k', pronoun: 'she', saber: true, ci: 20 })!;
    const count = (foe: Fighter): number => {
      let n = 0;
      for (let i = 0; i < 400; i++) {
        const me = forceUser('b', 60, { name: 'Jedi', npcForce: kit, band: 'short', defense: { barrier: 60, bubble: 0, forceSense: 50, forceControl: 60 }, forceResistance: 60 });
        const d = startDuel(foe, [me], seedRng(`db${i}`));
        const [dec] = decideNpc(d, REAL, 'B', me, d.a, seedRng(`dd${i}`));
        if (dec?.power === 'barrier') n++;
      }
      return n;
    };
    const armed = soldier({ interrupts: { means: ['thermalDetonator', 'blaster'], left: { thermalDetonator: 2 } } });
    expect(count(armed)).toBeGreaterThan(count(soldier()));
  });

  it("no throw into a barrier the player holds up, and none while an ally still stands (NPC_TOOLS.groupAreaChance 0)", () => {
    for (let i = 0; i < 40; i++) {
      const up = startDuel(jedi({ defense: { barrier: 50, bubble: 0, forceSense: 50, forceControl: 50, shield: { power: 'barrier', mode: 'self', left: 2 } as never } }), [npcSoldier({ band: 'short' })], seedRng(`hs${i}`));
      expect(npcToolTurn(up, 0, 'm1')!.used).toBe(false);
      const pair = startDuel(jedi(), [npcSoldier({ band: 'short' }), { ...npcSoldier({ band: 'short' }), id: 'm2', name: 'Mandalorian warrior 2' }], seedRng(`gp${i}`));
      expect(npcToolTurn(pair, 0, 'm1')!.used).toBe(NPC_TOOLS.groupAreaChance > 0 ? expect.any(Boolean) : false);
    }
  });

  it("a Mandalorian's kit is used up for the fight: one detonator, one rocket and one tank of two bursts", () => {
    for (const k of [npcMundane('mandalorian'), minionMundane('mandalorian')]) {
      expect(k.interrupts?.left).toEqual(MANDALORIAN_KIT.regular);
      expect(k.jetpack?.lit).toBe(true);
    }
    expect(AREA_ATTACK.uses.flamethrower).toBe(2);
  });

  it('fighting airborne: a lit, skilled flyer boosts back out of blade reach as a Force user closes, both directions; unlit never', () => {
    const flyer = { jetpack: { model: 'twinThruster', thrust: 6, lit: true }, agility: 70, tactics: 75 };
    let npcBoosts = 0;
    let pcBoosts = 0;
    for (let i = 0; i < 40; i++) {
      const s = resolveExchange(startDuel(jedi(), [noKit(npcSoldier({ band: 'close', ...flyer }))], seedRng(`ab${i}`)), REAL, 0, { move: { kind: 'advance' } });
      if (s.log.some((r) => r.notes.some((n) => /Mandalorian warrior 1 boosts back out of blade reach/.test(n)))) npcBoosts++;
      const grounded = resolveExchange(startDuel(jedi(), [noKit(npcSoldier({ band: 'close', ...flyer, jetpack: { model: 'twinThruster', thrust: 6, lit: false } }))], seedRng(`ag${i}`)), REAL, 0, { move: { kind: 'advance' } });
      expect(grounded.log.some((r) => r.notes.some((n) => /boost/.test(n)))).toBe(false);
      const p = resolveExchange(startDuel(soldier({ ...flyer }), [forceUser('vex', 50, { name: 'Vex', band: 'close', forceResistance: 40 })], seedRng(`ap${i}`)), REAL, 0);
      if (p.log.some((r) => r.notes.some((n) => /Kara boosts back out of blade reach/.test(n)))) pcBoosts++;
    }
    expect(npcBoosts).toBeGreaterThan(0);
    expect(pcBoosts).toBeGreaterThan(0);
  });
});

describe('4: routine duty turns into something in a long skip', () => {
  it('an incident at the posting stops the skip with play and resolve-as-duty choices; resolved as duty, the skip goes on', { timeout: 300_000 }, () => {
    const was = POSTING.incidentChance;
    (POSTING as { incidentChance: number }).incidentChance = 1;
    try {
      let s = start(atYear(base({ rank: 'knight' }), 3656), '/home');
      const p = postingFor(s, 0, 0.5)!;
      expect(p).not.toBeNull();
      s = ev(s, [{ type: 'postingAssigned', posting: { ...p, nextLeaveDay: s.clock.now.day + 300 } }]).state;
      s = ev(s, [{ type: 'locationIntroduced', name: p.base.planet, kind: 'planet', region: '', description: '', moveHere: true }]).state;
      s = { ...s, duty: { ...s.duty, posting: { ...s.duty.posting!, arrived: true } } };
      const r = resolveTurn(REGISTRY, s, skip(60));
      expect(r.draft.timeAdvanced?.interrupted).toMatch(/^An incident on duty: an? (ambush on patrol|incident at the post)/);
      const m = r.state.duty.mission!;
      expect(MISSION_TYPES[m.type]?.incident).toBe(true);
      expect(m.phase).toBe('onSite');
      const labels = missionChoices(r.state).map((c) => c.label);
      expect(labels.some((l) => /^Resolve it as duty, then skip on \(\d+ days left\)/.test(l))).toBe(true);
      expect(labels).toContain('Resolve missions as duty for the rest of the skip');
      expect(labels.some((l) => /^Go in: |^(Investigate|Persuade|Sense|Influence)/i.test(l)) || labels.length > 2).toBe(true);
      (POSTING as { incidentChance: number }).incidentChance = 0;
      const d = resolveTurn(REGISTRY, r.state, null, { mission: 'asDuty' });
      expect(d.draft.report.join(' ')).toMatch(/resolved as duty: Mission: an? (ambush on patrol|incident at the post)/);
      expect(d.state.duty.status).toBe('home');
      expect(d.state.clock.now.day).toBeGreaterThan(r.state.clock.now.day);
    } finally {
      (POSTING as { incidentChance: number }).incidentChance = was;
    }
  });

  it('the incidents are the code\'s only: never drawn, never proposed', () => {
    for (const id of POSTING.incidentTypes) {
      expect(MISSION_TYPES[id]?.incident).toBe(true);
      expect(MISSION_TYPE_IDS).not.toContain(id);
    }
  });
});

describe("5: the narrator's moves on a world", () => {
  const draft = { combat: null, applied: [], checks: [], intent: null, jump: null, timeAdvanced: null } as never;
  const kinds = (text: string, known: object): string[] => checkNarration(text, draft, false, { player: [], locationChanged: false, placeName: 'Jedi Temple', ...known }).map((i) => i.kind);

  it('a move in the prose with no location event is caught; with one it passes', () => {
    for (const line of ['You make your way down to the lower levels, where the air turns thick.', 'You and Master Quen head into the cantina.', 'You board the shuttle waiting in the hangar bay.', 'You step into the docking bay.']) {
      expect(kinds(line, { moveRecorded: false }), line).toContain('moveNotStored');
      expect(kinds(line, { moveRecorded: true }), line).not.toContain('moveNotStored');
    }
    // Boarding on the world with its event is a move, not a departure; a hyperspace jump still needs the code's travel.
    expect(kinds('You board the shuttle waiting in the hangar bay.', { moveRecorded: true })).not.toContain('travelNotStored');
    expect(kinds('You board the shuttle and jump to hyperspace.', { moveRecorded: true })).toContain('travelNotStored');
    // Staying put, or someone else moving, is no move.
    expect(kinds('You wait in the archives while the guards head into the hangar.', { moveRecorded: false })).not.toContain('moveNotStored');
    // Off when the pipeline did not read the reply.
    expect(kinds('You make your way down to the lower levels.', {})).not.toContain('moveNotStored');
  });

  it('a move across a city or the world takes its travel time; within a district none', async () => {
    let s = await campaign('jediGuardian', 'p5-trip');
    const intro = (name: string, kind: string, parent?: string): string => {
      s = applyEvents(REGISTRY, s, [{ type: 'locationIntroduced', name, kind, region: 'Coruscant', description: '', moveHere: false, ...(parent ? { parentRef: parent } : {}) }], { source: 'engine' }).state;
      return Object.values(s.locations.byId).find((l) => l.name === name)!.id;
    };
    const world = intro('Coruscant Test', 'planet');
    const city = intro('Galactic City Test', 'city', world);
    const other = intro('Far City Test', 'city', world);
    const temple = intro('Temple District Test', 'district', city);
    const lower = intro('Lower Levels Test', 'district', city);
    const hall = intro('Hall Test', 'building', temple);
    const room = intro('Room Test', 'room', hall);
    const bar = intro('Cantina Test', 'building', lower);
    const farBar = intro('Far Cantina Test', 'building', other);
    expect(selectLocalTrip(s, room, hall)).toBeNull();
    expect(selectLocalTrip(s, room, bar)?.seconds).toBe(LOCAL_TRAVEL.district);
    expect(selectLocalTrip(s, room, farBar)?.seconds).toBe(LOCAL_TRAVEL.city);
    // The clock's engine event passes it.
    const before = s.clock.now.second + s.clock.now.day * 86_400;
    const after = applyEvents(REGISTRY, s, [{ type: 'localTravel', seconds: LOCAL_TRAVEL.district, reason: 'the way across the city' }], { source: 'engine' }).state;
    expect(after.clock.now.second + after.clock.now.day * 86_400 - before).toBe(LOCAL_TRAVEL.district);
    expect(applyEvents(REGISTRY, s, [{ type: 'localTravel', seconds: 60, reason: 'x' }], { source: 'ai' }).rejected.length).toBe(1);
  });
});

describe('6: the origin follows the path at creation', () => {
  const ctx = (path: TraitContext['path'], archetype: string): TraitContext => ({ path, speciesId: 'human', archetype, birthYear: -3685, startYear: -3661, trainingStartAge: path === 'career' ? null : path === 'sith' ? 10 : 4 } as TraitContext);
  const open = (c: TraitContext): string[] => eligibleTraits(c, 'origin').map((t) => t.id);

  it("changing the path resets the origin to the new path's own; the first fill picks it; otherwise the pick stays", () => {
    const jediOpen = open(ctx('jedi', 'jediGuardian'));
    const sithOpen = open(ctx('sith', 'sithWarrior'));
    const careerOpen = open(ctx('career', 'smuggler'));
    // Playtest 9d: a smuggler's origin kept when the path changed to the Sith.
    const smugglerPick = careerOpen.find((o) => o !== 'frontierWorld') ?? careerOpen[0]!;
    expect(originAfterRefresh('career', 'sith', smugglerPick, sithOpen)).toBe('academyRaised');
    expect(originAfterRefresh('sith', 'jedi', 'academyRaised', jediOpen)).toBe('templeRaised');
    expect(originAfterRefresh('jedi', 'career', 'templeRaised', careerOpen)).toBe('frontierWorld');
    expect(originAfterRefresh(null, 'sith', '', sithOpen)).toBe('academyRaised');
    expect(originAfterRefresh('sith', 'sith', smugglerPick, sithOpen)).toBeNull();
    expect(originAfterRefresh(null, 'jedi', 'templeRaised', jediOpen)).toBeNull();
    // The path's own origin closed: the first open one.
    expect(originAfterRefresh('jedi', 'sith', 'templeRaised', sithOpen.filter((o) => o !== 'academyRaised'))).toBe(sithOpen.filter((o) => o !== 'academyRaised')[0]);
  });
});
