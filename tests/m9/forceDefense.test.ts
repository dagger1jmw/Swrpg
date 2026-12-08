// m9-force-defense (Jared, 4 Dec 2026; D-716): Force barrier, protection bubble and Force resistance on the Force-techniques model.
// One block per item of the brief (A1-G25; the balance item is the sweep's report).
import { describe, expect, it } from 'vitest';
import { RAISED, REFLEX, RESISTANCE, THREAT_SPEED, TRAP, READIED } from '../../src/data/forceDefense.config';
import { FORCE_RESISTANCE_SKILLS } from '../../src/data/forceResistance.config';
import { APPLICATION_BY_ID } from '../../src/data/forceTechniques';
import { forceContest, forceResistanceOf, resolveForceAction, type ForceTarget } from '../../src/engine/combatForce';
import { resolveExchange, startDuel, trappedId, type DuelState, type Fighter } from '../../src/engine/duel';
import {
  breachContest,
  darkPullMultiplier,
  darkPullShare,
  defenseLine,
  freeOutsideCombat,
  hasReflex,
  hazardShield,
  holdContest,
  isImmune,
  raiseShield,
  raisedCapacity,
  reactionTest,
  reflexLoad,
  shieldActionRefusal,
  shieldIncoming,
  shieldStrength,
  stops,
  sustainDefense,
  threatWeight,
  weaponPower,
  type FighterDefense,
} from '../../src/engine/forceDefense';
import { hazardOnAll } from '../../src/engine/terrainHazard';
import { seedRng } from '../../src/engine/rng';
import { runSequence } from '../../src/engine/sequence';
import { applyEvents } from '../../src/state/applyEvents';
import { REGISTRY } from '../../src/state/registry';
import { selectPlayerDefense } from '../../src/features/combat/selectors';
import { selectTechniqueHours } from '../../src/features/progression/selectors';
import { devCharacter, PATTERNS, runFight } from '../support/fightHarness';
import { forceUser, REAL } from '../support/duelSim';

const def = (over: Partial<FighterDefense> = {}): FighterDefense => ({ barrier: 60, bubble: 60, forceSense: 40, forceControl: 60, ...over });
const holder = (over: Partial<FighterDefense> = {}, f = 0) => ({ name: 'Jedi', defense: def(over), meters: { f }, caps: { f: 6 } });
// A bolt past the blade's capacity (D-740, replacing D-717's volley: the reflex answers only the overflow).
const blasterBolt = { side: 'A' as const, fighterId: 'pc', threat: 'blaster' as const, power: weaponPower('blasterRifle'), label: 'blaster', weapon: 'blasterRifle' as const, surprised: false, precogFired: false, actingWithForce: false, overflow: true };
const many = <T,>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const rate = (xs: boolean[]): number => xs.filter(Boolean).length / xs.length;

describe('strength terms: the Push technique, less the first-use penalty', () => {
  it('barrier and bubble strength are the Push strength while familiar; an unfamiliar one loses the penalty x10; 0 when not open', () => {
    expect(shieldStrength(62, true, 0)).toBe(62);
    expect(shieldStrength(62, true, -2)).toBe(42);
    expect(shieldStrength(62, true, -1)).toBe(52);
    expect(shieldStrength(62, false, 0)).toBe(0);
    expect(shieldStrength(0, true, 0)).toBe(0);
  });
  it('a created Knight has both open at Push strength (seeded familiarity), and the bubble is not open for an Initiate', async () => {
    const k = await devCharacter('knight', 50);
    const d = selectPlayerDefense(k)!;
    expect(d.barrier).toBeGreaterThan(25);
    expect(d.bubble).toBe(d.barrier);
    const i = await devCharacter('initiate', 10);
    expect(selectPlayerDefense(i)?.bubble ?? 0).toBe(0);
  });
});

describe('A1: reaction, does it go up in time?', () => {
  it('automatic from barrier strength 25 and bubble strength 50; below, only raised on purpose', () => {
    expect([hasReflex('barrier', 24.9), hasReflex('barrier', 25), hasReflex('bubble', 49.9), hasReflex('bubble', 50)]).toEqual([false, true, false, true]);
    const weak = shieldIncoming(holder({ barrier: 20, bubble: 0 }), seedRng('w'), blasterBolt);
    expect(weak.outcome).toBe('none');
  });
  it('d20 + strength / 10 + sensing + warning - surprise against the threat speed; every term named; a natural 1 always fails', () => {
    const rolls = many(400, (i) => reactionTest(seedRng(`r${i}`), { power: 'barrier', strength: 90, forceSense: 80, threat: 'thrown', surprised: false, precogWarning: true })[0]);
    const t = rolls[0]!;
    expect(t.dc).toBe(THREAT_SPEED.thrown);
    expect(t.roll.levelTerms).toEqual([{ source: 'barrier strength', value: 9 }]);
    expect(t.roll.modifiers.map((m) => m.source)).toEqual(['sensing', 'precognition warning']);
    expect(t.roll.modifiers[0]!.value).toBeCloseTo((80 * REFLEX.senseShare) / 10);
    // Room for error even at second nature: a natural 1 fails whatever the total.
    const ones = rolls.filter((r) => r.roll.d20 === 1);
    expect(ones.length).toBeGreaterThan(0);
    expect(ones.every((r) => !r.up)).toBe(true);
    expect(rolls.filter((r) => r.roll.d20 !== 1).every((r) => r.up)).toBe(true);
  });
  it('faster threats are harder; surprise is a large penalty; the bubble reacts harder', () => {
    const up = (threat: 'lightning' | 'push' | 'fall', surprised = false, power: 'barrier' | 'bubble' = 'barrier') => rate(many(600, (i) => reactionTest(seedRng(`s${i}`), { power, strength: 40, forceSense: 40, threat, surprised, precogWarning: false })[0].up));
    expect(THREAT_SPEED.lightning).toBeGreaterThan(THREAT_SPEED.push);
    expect(THREAT_SPEED.push).toBeGreaterThan(THREAT_SPEED.fall);
    expect(up('lightning')).toBeLessThan(up('push'));
    expect(up('push', true)).toBeLessThan(up('push') - 0.2);
    expect(up('push', false, 'bubble')).toBeLessThan(up('push'));
  });
  it('no reflex while already acting with the Force this exchange, or with the Force meter past its limit', () => {
    expect(shieldIncoming(holder(), seedRng('a'), { ...blasterBolt, actingWithForce: true }).outcome).toBe('none');
    expect(shieldIncoming(holder({}, 6.5), seedRng('a'), blasterBolt).outcome).toBe('none');
  });
});

describe('A2: strength, does it hold?', () => {
  it('the shield strength against the attack power; a strong attack tears through a weak barrier more often', () => {
    const held = (s: number, p: number) => rate(many(600, (i) => holdContest(seedRng(`h${i}`), 'barrier', s, p, 'x')[0].held));
    expect(held(90, 10)).toBeGreaterThan(0.75);
    expect(held(10, 90)).toBeLessThan(0.25);
    expect(held(60, 60)).toBeGreaterThan(held(40, 60));
    expect(weaponPower('lightsaber')).toBeGreaterThan(weaponPower('blasterPistol'));
  });
  it('a torn-through strike lands about half (one quality step lower) in a duel', () => {
    // Over many seeds a defender with a weak reflex barrier takes some heavy-repeater strikes torn through: the hit lands, never
    // as a critical (D-740: the reflex answers fire past the blade: a repeater in front, two more behind a young Jedi; a barrier faces
    // the bolt from the front, D-721).
    let torn = 0;
    for (let i = 0; i < 300 && torn < 3; i++) {
      const a = forceUser('a', 30, { defense: def({ barrier: 26, bubble: 0 }) });
      const b = forceUser('b', 50, { weapon: 'heavy' });
      const behind = [1, 2].map((k) => forceUser(`r${k}`, 50, { weapon: 'heavy', flank: true, rear: true }));
      let s: DuelState = { ...startDuel(a, [b, ...behind], seedRng(`t${i}`)), advantage: -3 };
      s = resolveExchange(s, REAL, 0);
      const rec = s.log[s.log.length - 1]!;
      const ev = rec.defense?.find((x) => x.up && !x.held);
      if (ev && rec.hit && !rec.hit.avoided) {
        torn++;
        expect(rec.hit.quality).not.toBe('critical');
      }
    }
    expect(torn).toBeGreaterThan(0);
  });
});

describe('A3: cost, each attempt costs Force win or lose; the toggle', () => {
  it('the load goes on the meter whether it went up or not', () => {
    const outs = many(200, (i) => shieldIncoming(holder({ barrier: 30 }), seedRng(`c${i}`), { ...blasterBolt, threat: 'lightning', power: 70 }));
    expect(outs.some((o) => o.outcome === 'tooSlow')).toBe(true);
    for (const o of outs) expect(o.f.meters.f).toBeCloseTo(reflexLoad('barrier', 30));
  });
  it('switched off on the Tactics card, no reflex and no Force spent', () => {
    const o = shieldIncoming(holder({ reflexOff: true }), seedRng('off'), blasterBolt);
    expect(o.outcome).toBe('none');
    expect(o.f.meters.f).toBe(0);
  });
  it('the reflexSet setting carries across fights and sets the fight', async () => {
    const k = await devCharacter('knight', 50);
    const off = applyEvents(REGISTRY, k, [{ type: 'reflexSet', on: false }], { source: 'player' }).state;
    expect(off.combat.reflexOff).toBe(true);
    expect(selectPlayerDefense(off)?.reflexOff).toBe(true);
    const f = runFight(off, { minionGroups: [{ kind: 'trooper', count: 3 }], terrainTags: ['flatFloor'] }, PATTERNS['balanced']!, 'toggle');
    expect(f.finalDuel!.log.some((r) => (r.defense ?? []).some((x) => x.side === 'A' && x.mode === 'reflex'))).toBe(false);
  });
});

describe('A4: both rolls shown with every term named', () => {
  it('the line names the reaction terms, the threat and both hold rolls', () => {
    const o = many(50, (i) => shieldIncoming(holder({ barrier: 41 }), seedRng(`l${i}`), { ...blasterBolt, threat: 'lightning', power: 50, label: 'Lightning' })).find((x) => x.outcome === 'held' || x.outcome === 'tornThrough')!;
    expect(o.event!.line).toMatch(/^Jedi: Reflex barrier: up in time \(d20 \d+ .*\+ barrier strength 4\.1 \+ sensing 1 = [\d.]+ vs lightning 15\) · (held|torn through.*) \(d20 \d+ .*barrier strength 4\.1 = [\d.-]+ vs d20 \d+ .*Lightning power 5 = [\d.-]+\)$/);
    expect(defenseLine('X', { power: 'bubble', mode: 'raised', threat: 'explosion', up: true, held: true, reaction: null, dc: null, shieldRoll: null, attackRoll: null, collapsed: true })).toBe('X: Raised bubble already up: absorbs the explosion; spent, it collapses');
  });
});

describe('A5: a reflex use counts as practice of Push', () => {
  it('in a fight: 0.25 h of Push per reflex attempt, and the application use count grows', async () => {
    const k = await devCharacter('knight', 30);
    const h0 = selectTechniqueHours(k, 'push');
    const u0 = k.progression.appUses?.['barrier'] ?? 0;
    // A fight with at least one reflex attempt (m9-overnight-followup 3: Mandalorians boosting out of blade reach changed the 'practice'
    // seed's fight to one with none).
    const reflexes = (x: ReturnType<typeof runFight>): number => x.finalDuel!.log.flatMap((r) => (r.defense ?? []).filter((d) => d.side === 'A' && d.mode !== 'raised')).length;
    // Surrounded (D-740: in front the blade handles the fire; from every side it overflows).
    const around = (d: DuelState): DuelState => ({ ...d, opponents: d.opponents.map((o, i) => (i >= 2 ? { ...o, flank: true, rear: true } : o)) });
    let f = runFight(k, { minionGroups: [{ kind: 'mandalorian', count: 6 }], terrainTags: ['flatFloor'], setup: around }, PATTERNS['balanced']!, 'practice');
    for (let i = 1; i < 12 && reflexes(f) === 0; i++) f = runFight(k, { minionGroups: [{ kind: 'mandalorian', count: 6 }], terrainTags: ['flatFloor'], setup: around }, PATTERNS['balanced']!, `practice${i}`);
    const n = reflexes(f);
    expect(n).toBeGreaterThan(0);
    expect(selectTechniqueHours(f.state, 'push') - h0).toBeCloseTo(0.25 * n);
    expect((f.state.progression.appUses?.['barrier'] ?? 0) + (f.state.progression.appUses?.['protectionBubble'] ?? 0) - u0 - (k.progression.appUses?.['protectionBubble'] ?? 0)).toBe(n);
  });
  it('out of a fight (a story hazard): the forceReflexUsed event', async () => {
    const k = await devCharacter('knight', 50);
    const s = applyEvents(REGISTRY, k, [{ type: 'forceReflexUsed', appId: 'barrier' }], { source: 'engine' }).state;
    expect(selectTechniqueHours(s, 'push') - selectTechniqueHours(k, 'push')).toBeCloseTo(0.25);
  });
});

describe('B6-B8: a Force barrier raised on purpose', () => {
  const duelWith = (d: Partial<FighterDefense>, opp: Partial<Fighter> = {}) => startDuel(forceUser('a', 60, { defense: def(d) }), [forceUser('b', 60, opp)], seedRng('raise'));
  const force = (s: DuelState, kind: 'barrier' | 'bubble' | 'holdBack' | 'trap' | 'ready', extra = {}) => resolveForceAction(s, { side: 'A', kind, level: 60, ci: 30, effort: 'standard', forceOutput: 30, ...extra }, 0, REAL);
  it('raising it is the turn\'s action: already up, no reaction test; the opponents act while the player only defends', () => {
    const r = force(duelWith({}), 'barrier');
    expect(r.record.success).toBe(true);
    expect(r.state.a.defense!.shield).toMatchObject({ power: 'barrier', mode: 'self' });
    expect(r.state.log[r.state.log.length - 1]!.duringForce).toBe(true);
  });
  it('holding it, every exchange is defend-only (no strike by the holder) and costs its upkeep', () => {
    let s = force(duelWith({}), 'barrier').state;
    s = { ...s, advantage: 4 };
    const f0 = s.a.meters.f;
    s = resolveExchange(s, REAL, 0);
    const rec = s.log[s.log.length - 1]!;
    expect(rec.striker).not.toBe('A');
    expect(rec.duringForce).toBe(true);
    expect(rec.seconds).toBeGreaterThan(0);
    expect(s.a.meters.f).toBeGreaterThan(f0);
  });
  it('it wears down: about 1 + strength / 20 ordinary hits; a lightsaber strike, lightning or a heavy weapon counts double; then it collapses', () => {
    expect(raisedCapacity('barrier', 60)).toBe(4);
    expect(raisedCapacity('bubble', 60)).toBe(6);
    expect([threatWeight('saber'), threatWeight('lightning'), threatWeight('blaster', 'heavy'), threatWeight('blaster', 'blasterRifle')]).toEqual([2, 2, 2, 1]);
    let h = { name: 'J', defense: def({ shield: raiseShield('barrier', 20) }), meters: { f: 0 }, caps: { f: 6 } };
    const one = shieldIncoming(h, seedRng('x'), { ...blasterBolt, threat: 'saber', weapon: 'lightsaber' });
    expect(one.outcome).toBe('held');
    expect(one.event!.collapsed).toBe(true);
    h = one.f;
    expect(h.defense!.shield).toBeNull();
  });
  it('it stops bolts, projectiles, thrown objects, debris, blasts, sabers, Push and lightning; a choke is internal and not stopped', () => {
    // A blast is an explosion (m9-playtest8 item 1, D-719): the barrier stops it too.
    for (const t of ['blaster', 'projectile', 'thrown', 'debris', 'saber', 'push', 'lightning', 'explosion'] as const) expect(stops('barrier', t), t).toBe(true);
    for (const t of ['fall', 'vacuum'] as const) expect(stops('barrier', t), t).toBe(false);
    // A Push on a raised barrier is caught; a choke goes through it.
    const target = forceUser('b', 40, { defense: def({ shield: raiseShield('barrier', 60) }), forceResistance: 0 });
    const s = startDuel(forceUser('a', 80), [target], seedRng('p'));
    const pushes = many(40, (i) => resolveForceAction({ ...s, rng: seedRng(`p${i}`) }, { side: 'A', kind: 'push', level: 80, ci: 60, effort: 'standard', forceOutput: 40 }, 0, REAL).record);
    expect(pushes.some((r) => r.outcome === 'shielded')).toBe(true);
    const chokes = many(40, (i) => resolveForceAction({ ...s, rng: seedRng(`k${i}`) }, { side: 'A', kind: 'choke', level: 80, ci: 60, effort: 'standard', forceOutput: 40 }, 0, REAL).record);
    expect(chokes.some((r) => r.outcome === 'shielded')).toBe(false);
    expect(chokes.some((r) => r.success)).toBe(true);
  });
});

describe('B9-B11: on others, Force Suppression or Breach, outside combat', () => {
  it('cast on a foe it holds them back as a contest (Force Control, or Agility for a non-Force user): an opening', () => {
    const res = many(100, (i) => resolveForceAction(startDuel(forceUser('a', 60, { defense: def() }), [forceUser('b', 60, { forceResistance: 60, defense: def({ forceControl: 60 }) })], seedRng(`hb${i}`)), { side: 'A', kind: 'holdBack', level: 60, ci: 30, effort: 'standard', forceOutput: 30 }, 0, REAL).record);
    expect(res.some((r) => r.success)).toBe(true);
    expect(res.some((r) => r.outcome === 'shieldResisted')).toBe(true);
    expect(res.find((r) => r.resist)!.resist!.levelTerms![0]!.source).toBe('Force Control');
  });
  it('on another (ally or foe) it costs +1 a round', () => {
    expect(RAISED.onOtherExtra).toBeCloseTo(0.1);
  });
  it('Force Breach collapses it as a contest', () => {
    const r = many(400, (i) => breachContest(seedRng(`b${i}`), 95, 15)[0].broken);
    expect(rate(r)).toBeGreaterThan(0.75);
    expect(rate(many(400, (i) => breachContest(seedRng(`b${i}`), 15, 95)[0].broken))).toBeLessThan(0.25);
  });
  it('outside combat a barrier is free from strength 40 (a bubble never)', () => {
    expect([freeOutsideCombat('barrier', 39), freeOutsideCombat('barrier', 40), freeOutsideCombat('bubble', 90)]).toEqual([false, true, false]);
  });
});

describe('C12-C17: the protection bubble', () => {
  it('personal: raised around the user only (a trap is the only use on a foe); its threshold is above the barrier\'s', () => {
    expect(APPLICATION_BY_ID.get('protectionBubble')!.threshold).toBeGreaterThan(APPLICATION_BY_ID.get('barrier')!.threshold);
    expect(APPLICATION_BY_ID.get('protectionBubble')!.still).toBe(true);
    expect(raiseShield('bubble', 60).mode).toBe('self');
  });
  it('stronger (2 + strength / 15); stops vacuum, explosions and falls; stings a striker with a blade', () => {
    for (const t of ['explosion', 'fall', 'vacuum'] as const) expect(stops('bubble', t)).toBe(true);
    let s: DuelState = { ...startDuel(forceUser('a', 60, { defense: def({ shield: raiseShield('bubble', 60) }) }), [forceUser('b', 90)], seedRng('st')), advantage: -4 };
    let stung = false;
    for (let i = 0; i < 6 && !stung; i++) {
      s = resolveExchange({ ...s, advantage: -4 }, REAL, 0);
      stung = s.log[s.log.length - 1]!.notes.some((n) => /stung/.test(n));
    }
    expect(stung).toBe(true);
    expect(s.opponents[0]!.vitality).toBeLessThan(s.opponents[0]!.maxVitality);
  });
  it('raising it takes the exchange; holding it the user defends only', () => {
    const r = resolveForceAction(startDuel(forceUser('a', 60, { defense: def() }), [forceUser('b', 60)], seedRng('bub')), { side: 'A', kind: 'bubble', level: 60, ci: 30, effort: 'standard', forceOutput: 30 }, 0, REAL);
    expect(r.state.a.defense!.shield?.power).toBe('bubble');
    expect(r.state.log[r.state.log.length - 1]!.duringForce).toBe(true);
  });
  it('the reflex bubble only from strength 50, and harder (a larger reaction difficulty); it answers an explosion', () => {
    expect(shieldIncoming(holder({ barrier: 0, bubble: 49 }), seedRng('e'), { ...blasterBolt, threat: 'explosion', power: 50 }).outcome).toBe('none');
    // With no barrier reflex (D-719: a barrier answers an explosion first when it has one).
    const o = many(30, (i) => shieldIncoming(holder({ barrier: 0, bubble: 70 }), seedRng(`e${i}`), { ...blasterBolt, threat: 'explosion', power: 50 }));
    expect(o.every((x) => x.event?.power === 'bubble')).toBe(true);
    expect(o[0]!.event!.dc).toBe(THREAT_SPEED.explosion + REFLEX.bubbleDifficulty);
  });
  it('the trap: from bubble strength 60 only, a contest at -3 against Force Control (or Agility); refused with the reason below', () => {
    expect(shieldActionRefusal('trap', def({ bubble: 59 }))).toMatch(/needs bubble strength 60 \(yours 59\.0\)/);
    expect(shieldActionRefusal('trap', def({ bubble: TRAP.minStrength }))).toBeNull();
    const rs = many(60, (i) => resolveForceAction(startDuel(forceUser('a', 70, { defense: def({ bubble: 70 }) }), [forceUser('b', 50, { forceResistance: 50 })], seedRng(`tr${i}`)), { side: 'A', kind: 'trap', level: 70, ci: 30, effort: 'standard', forceOutput: 30 }, 0, REAL));
    const won = rs.find((r) => r.record.success)!;
    expect(won.record.user!.modifiers).toEqual([{ source: 'trapping a foe', value: TRAP.penalty }]);
    expect(trappedId(won.state)).toBe('b');
  });
  it('a sealed shooter\'s bolts rebound into it; it breaks out by wearing the wall down, or with Force Breach', () => {
    const shooter = forceUser('t', 30, { weapon: 'blasterRifle', form: null, skillId: 'blaster', minion: true, forceSense: 0, vitality: 40, maxVitality: 40 });
    let s: DuelState = startDuel(forceUser('a', 70, { defense: def({ bubble: 70, shield: raiseShield('bubble', 70, 'trap', 't') }) }), [shooter], seedRng('reb'));
    s = resolveExchange(s, REAL, 0);
    expect(s.log[s.log.length - 1]!.notes.some((n) => /rebounds into t/.test(n))).toBe(true);
    expect(s.opponents[0]!.vitality).toBeLessThan(40);
    // A blade wears it down.
    const blade = forceUser('k', 60);
    let w: DuelState = startDuel(forceUser('a', 70, { defense: def({ bubble: 20, shield: { ...raiseShield('bubble', 70, 'trap', 'k'), left: 1.5 } }) }), [blade], seedRng('wear'));
    w = resolveExchange(w, REAL, 0);
    expect(trappedId(w)).toBeNull();
    expect(w.log[w.log.length - 1]!.notes.some((n) => /worn through/.test(n))).toBe(true);
    // Force Breach tears it open.
    const breacher = forceUser('z', 60, { defense: def({ forceBreach: 95 }) });
    let br: DuelState = startDuel(forceUser('a', 70, { defense: def({ shield: raiseShield('bubble', 40, 'trap', 'z') }) }), [breacher], seedRng('breach'));
    br = resolveExchange(br, REAL, 0);
    expect(trappedId(br)).toBeNull();
  });
  it('at very low strength a bubble holds only one exchange', () => {
    const weak = { name: 'J', defense: def({ shield: raiseShield('bubble', RAISED.bubbleOneExchangeBelow - 1) }), meters: { f: 0 }, caps: { f: 6 } };
    expect(sustainDefense(weak).f.defense!.shield).toBeNull();
    const strong = { ...weak, defense: def({ shield: raiseShield('bubble', 60) }) };
    expect(sustainDefense(strong).f.defense!.shield).not.toBeNull();
  });
});

describe('D18-D22: Force resistance', () => {
  it('D18: the resistance is Force Control alone (Force users only); Barrier and Absorb no longer stand in', () => {
    expect(FORCE_RESISTANCE_SKILLS).toEqual(['forceControl']);
    const lv = (m: Record<string, number>) => (id: string) => m[id] ?? 0;
    expect(forceResistanceOf(lv({ forceControl: 40, forceBarrier: 70, forceAbsorb: 65 }))).toBe(40);
    expect(forceResistanceOf(lv({ forceControl: 3, forceSense: 4, forceBarrier: 70 }))).toBe(0);
  });
  const target: ForceTarget = { name: 't', willpower: 40, agility: 40, forceResistance: 60, traits: [], bodySize: 'humanoid', inCover: false, canReact: true, saberLevel: 0 };
  it('D19: the aura adds +3 on resisting physical and mental powers, 3 a round, personal only', () => {
    const r = forceContest(seedRng('aura'), { kind: 'choke', group: 'grip', level: 90, modifiers: [], target: { ...target, aura: RESISTANCE.auraBonus }, negated: false })[0];
    expect(r.resist?.modifiers).toContainEqual({ source: 'Force resistance aura', value: 3 });
    const m = forceContest(seedRng('aura2'), { kind: 'mindTrick', group: 'mind', level: 90, modifiers: [], target: { ...target, aura: 3 }, negated: false })[0];
    expect(m.resist?.modifiers).toContainEqual({ source: 'Force resistance aura', value: 3 });
    const up = sustainDefense({ name: 'J', defense: def({ aura: true }), meters: { f: 0 }, caps: { f: 6 } });
    expect(up.f.meters.f).toBeCloseTo(RESISTANCE.auraSustain);
    const over = sustainDefense({ name: 'J', defense: def({ aura: true }), meters: { f: 5.9 }, caps: { f: 6 } });
    expect(over.f.defense!.aura).toBe(false);
    // A Self-discipline use (was a Tutaminis application).
    expect(APPLICATION_BY_ID.get('forceResistance')!.base).toBe('controlPain');
  });
  it('D20: immunity from Force Control 90 (Sentinels 80): a mind power fails unless its strength reaches the target\'s Force Control; Push and choke stay contests', () => {
    expect([isImmune(89, false), isImmune(90, false), isImmune(80, true), isImmune(79, true)]).toEqual([false, true, true, false]);
    const imm = { ...target, forceResistance: 92, immune: { forceControl: 92 } };
    const weak = forceContest(seedRng('i1'), { kind: 'mindTrick', group: 'mind', level: 80, modifiers: [], target: imm, negated: false })[0];
    expect(weak.outcome).toBe('forceImmune');
    expect(weak.user).toBeNull();
    const strong = forceContest(seedRng('i2'), { kind: 'mindTrick', group: 'mind', level: 95, modifiers: [], target: imm, negated: false })[0];
    expect(strong.outcome).not.toBe('forceImmune');
    const choke = forceContest(seedRng('i3'), { kind: 'choke', group: 'grip', level: 60, modifiers: [], target: imm, negated: false })[0];
    expect(choke.outcome).not.toBe('forceImmune');
  });
  it('D21: alignment stays neutral', () => {
    expect(APPLICATION_BY_ID.get('forceResistance')!.side).toBe('neutral');
    expect(APPLICATION_BY_ID.get('barrier')!.side).toBe('neutral');
    expect(APPLICATION_BY_ID.get('protectionBubble')!.side).toBe('neutral');
  });
  it('D22: Force Control lowers the pull of a carried Sith artifact or a dark place (a share of the multiplier above 1)', () => {
    expect(darkPullShare(40)).toBe(0);
    expect(darkPullShare(100)).toBeCloseTo(0.6);
    expect(darkPullMultiplier(1.5, 30)).toBe(1.5);
    // A Sentinel at Force Control 90 near a Sith artifact (x1.5): about x1.27.
    expect(darkPullMultiplier(1.5, 90)).toBeCloseTo(1 + 0.5 * (1 - darkPullShare(90)));
    expect(darkPullMultiplier(1.5, 90)).toBeLessThan(1.3);
    expect(darkPullMultiplier(0.8, 90)).toBe(0.8);
  });
});

describe('E23: standing orders', () => {
  const step = (power: 'barrier' | 'bubble', trigger: 'saber' | 'lightning' | 'any') => ({ kind: 'forceAction' as const, action: 'ready' as const, readyPower: power, trigger });
  const profile = { levelOf: () => 60, ciOf: () => 30, forceOutput: 30, trickLevel: 30 };
  it('refused below strength 50, with the reason, and no exchange', () => {
    const s = startDuel(forceUser('a', 60, { defense: def({ barrier: 45 }) }), [forceUser('b', 60)], seedRng('ro'));
    const r = runSequence({ duel: s, patternUses: {}, objects: {} }, REAL, 0, [step('barrier', 'saber')], 1, {}, profile);
    expect(r.lines[0]).toMatch(/needs barrier strength 50 \(yours 45\.0\): the order is refused/);
    expect(r.state.duel.log).toHaveLength(0);
    expect(READIED.minStrength).toBe(50);
  });
  it('accepted, the player gives up the attack that exchange, and the first saber strike raises the barrier without the reaction test (once)', () => {
    const s0 = startDuel(forceUser('a', 60, { defense: def({ barrier: 60, reflexOff: true }) }), [forceUser('b', 90)], seedRng('rd'));
    const r = runSequence({ duel: s0, patternUses: {}, objects: {} }, REAL, 0, [step('barrier', 'saber')], 1, {}, profile);
    let s = r.state.duel;
    expect(s.log[s.log.length - 1]!.duringForce).toBe(true);
    let fired = s.log.flatMap((x) => x.defense ?? []).find((e) => e.mode === 'readied');
    for (let i = 0; i < 30 && !fired && !s.end; i++) {
      s = resolveExchange({ ...s, advantage: -4 }, REAL, 0);
      fired = s.log.flatMap((x) => x.defense ?? []).find((e) => e.mode === 'readied');
    }
    expect(fired).toBeDefined();
    expect(fired!.reaction).toBeNull();
    expect(fired!.line).toMatch(/readied for it, up without the reaction test/);
    const after = s.log.findIndex((x) => (x.defense ?? []).some((e) => e.mode === 'readied'));
    expect(s.log.slice(after + 1).flatMap((x) => x.defense ?? []).some((e) => e.mode === 'readied')).toBe(false);
  });
});

describe('F24: story hazards', () => {
  it('an explosion against a bubble reflex: held stops the wound, torn through halves it; the same tests', () => {
    const o = many(200, (i) => hazardShield(holder({ bubble: 70 }), seedRng(`hz${i}`), { type: 'explosion', severity: 2 }));
    expect(new Set(o.map((x) => x.share))).toEqual(new Set([0, 0.5, 1]));
    expect(hazardShield(holder(), seedRng('fire'), { type: 'fire', severity: 2 }).share).toBe(1);
  });
  it('a narrated hazard that ends a fight rolls the reflex for each fighter with one', () => {
    const d = startDuel(forceUser('a', 60, { defense: def({ bubble: 90 }) }), [forceUser('b', 60)], seedRng('hoa'));
    const r = hazardOnAll(d, { type: 'explosion', severity: 2, cause: 'the reactor blows' }, 0);
    // The barrier answers an explosion first when it has one (D-719); this fighter's default barrier is strong.
    expect(r.notes.some((n) => /^a: Reflex (?:barrier|bubble)/.test(n))).toBe(true);
  });
  it('the player\'s hazardResolved: the shield line in the notes, the reflex counted as Push practice', async () => {
    const k = await devCharacter('master', 60);
    const d = selectPlayerDefense(k)!;
    expect(d.bubble).toBeGreaterThanOrEqual(50);
    let seen = false;
    for (let i = 0; i < 12 && !seen; i++) {
      const s = { ...k, meta: { ...k.meta, rngState: seedRng(`hz-${i}`) } };
      const r = applyEvents(REGISTRY, s, [{ type: 'hazardResolved', hazard: 'explosion', severity: 2, cause: 'a blast' }], { source: 'engine' });
      const notes = r.applied.flatMap((a) => a.notes ?? []);
      if (notes.some((n) => /Reflex (?:barrier|bubble)/.test(n))) {
        seen = true;
        expect(selectTechniqueHours(r.state, 'push') - selectTechniqueHours(k, 'push')).toBeCloseTo(0.25);
      }
    }
    expect(seen).toBe(true);
  });
});

describe('the cost scale', () => {
  it('the reflex load falls with mastery (the Force-use mastery factor) and the bubble costs more', () => {
    expect(reflexLoad('barrier', 80)).toBeLessThan(reflexLoad('barrier', 20));
    expect(reflexLoad('bubble', 60)).toBeGreaterThan(reflexLoad('barrier', 60));
  });
});
