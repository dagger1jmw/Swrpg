// m9-force-defense2 (Jared, 4 Dec 2026; D-717): the reflex barrier is for mass threats and Force attacks, not blades or single
// objects. A single large thrown object is met by a Force catch, a lightsaber cut or parry, or a dodge. One block per item of the brief.
import { describe, expect, it } from 'vitest';
import { REFLEX_VOLLEY_FROM } from '../../src/data/forceDefense.config';
import { forceContest, resolveForceAction, thrownDefenderOf, type ForceTarget } from '../../src/engine/combatForce';
import { resolveExchange, startDuel, volleyAtPlayer, type DuelState } from '../../src/engine/duel';
import { bestThrownDefense, raiseShield, reflexTriggers, shieldIncoming, thrownDefenseRoll, weaponPower, type FighterDefense } from '../../src/engine/forceDefense';
import { hazardOnAll } from '../../src/engine/terrainHazard';
import { seedRng } from '../../src/engine/rng';
import { forceUser, REAL } from '../support/duelSim';

const def = (over: Partial<FighterDefense> = {}): FighterDefense => ({ barrier: 80, bubble: 80, forceSense: 60, forceControl: 60, ...over });
const holder = (over: Partial<FighterDefense> = {}) => ({ name: 'Jedi', defense: def(over), meters: { f: 0 }, caps: { f: 6 } });
const bolt = { side: 'A' as const, fighterId: 'pc', threat: 'blaster' as const, power: weaponPower('blasterRifle'), label: 'blaster', weapon: 'blasterRifle' as const, surprised: false, precogFired: false, actingWithForce: false };
const many = <T,>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const shooter = (id: string, weapon: 'blasterRifle' | 'heavy' = 'blasterRifle') => forceUser(id, 20, { weapon, skillId: 'blaster', form: null, minion: true, forceSense: 0, vitality: 10, maxVitality: 10 });

describe('1. reflex triggers', () => {
  it('fires on Force attacks, explosions and debris; on blaster or slug fire only as a volley of 4+ or from a heavy repeater; never on a blade, a blow or a single thrown object', () => {
    for (const t of ['push', 'lightning', 'explosion', 'debris'] as const) expect(reflexTriggers(t, 1), t).toBe(true);
    for (const t of ['blaster', 'projectile'] as const) {
      expect(reflexTriggers(t, 1, 'blasterRifle'), t).toBe(false);
      expect(reflexTriggers(t, REFLEX_VOLLEY_FROM - 1, 'blasterRifle'), t).toBe(false);
      expect(reflexTriggers(t, REFLEX_VOLLEY_FROM, 'blasterRifle'), t).toBe(true);
    }
    expect(reflexTriggers('blaster', 1, 'heavy')).toBe(true);
    for (const t of ['saber', 'melee', 'thrown'] as const) expect(reflexTriggers(t, 10), t).toBe(false);
  });
  it('a single bolt or a lightsaber strike gets no reflex (no Force spent); a volley does', () => {
    const single = shieldIncoming(holder(), seedRng('s'), { ...bolt, volley: 1 });
    expect(single.outcome).toBe('none');
    expect(single.f.meters.f).toBe(0);
    expect(shieldIncoming(holder(), seedRng('s'), { ...bolt, threat: 'saber', weapon: 'lightsaber', power: weaponPower('lightsaber') }).outcome).toBe('none');
    expect(shieldIncoming(holder(), seedRng('s'), { ...bolt, volley: 4 }).outcome).not.toBe('none');
  });
  it('in a duel the opponent’s lightsaber strikes never meet a reflex barrier, however strong', () => {
    let strikes = 0;
    for (let i = 0; i < 200; i++) {
      const a = forceUser('a', 60, { defense: def({ barrier: 95, bubble: 95 }) });
      const b = forceUser('b', 80);
      const s = resolveExchange({ ...startDuel(a, [b], seedRng(`d${i}`)), advantage: -3 }, REAL, 0);
      const rec = s.log[s.log.length - 1]!;
      if (rec.striker === 'B') strikes++;
      expect(rec.defense ?? []).toEqual([]);
    }
    expect(strikes).toBeGreaterThan(50);
  });
  it('the player’s strikes never meet the opponent’s reflex barrier either', () => {
    for (let i = 0; i < 200; i++) {
      const a = forceUser('a', 80);
      const b = forceUser('b', 60, { defense: def({ barrier: 95, bubble: 95 }) });
      const s = resolveExchange({ ...startDuel(a, [b], seedRng(`p${i}`)), advantage: 3 }, REAL, 0);
      expect(s.log[s.log.length - 1]!.defense ?? []).toEqual([]);
    }
  });
  it('against a squad: 3 shooters get the deflection only; 4 or more shooters at once, or one heavy repeater, get the reflex', () => {
    const run = (opps: ReturnType<typeof shooter>[], tag: string): number => {
      let reflexes = 0;
      for (let i = 0; i < 150; i++) {
        const a = forceUser('a', 60, { defense: def() });
        const s = resolveExchange({ ...startDuel(a, opps, seedRng(`${tag}${i}`)), advantage: -3 }, REAL, 0);
        reflexes += (s.log[s.log.length - 1]!.defense ?? []).filter((e) => e.mode === 'reflex').length;
      }
      return reflexes;
    };
    const three = [shooter('m1'), shooter('m2'), shooter('m3')];
    const four = [...three, shooter('m4')];
    expect(volleyAtPlayer(startDuel(forceUser('a', 60), three, seedRng('v')), three[0]!)).toBe(3);
    expect(volleyAtPlayer(startDuel(forceUser('a', 60), four, seedRng('v')), four[0]!)).toBe(4);
    expect(run(three, 'three')).toBe(0);
    expect(run(four, 'four')).toBeGreaterThan(0);
    expect(run([shooter('h', 'heavy')], 'heavy')).toBeGreaterThan(0);
  });
  it('a narrated explosion still meets the reflex bubble', () => {
    const a = forceUser('a', 60, { defense: def() });
    const outs = many(40, (i) => hazardOnAll({ ...startDuel(a, [forceUser('b', 40)], seedRng(`e${i}`)) }, { type: 'explosion', severity: 2, cause: 'a grenade' }, 0));
    expect(outs.some((d) => d.notes.some((n) => /Reflex bubble/.test(n)))).toBe(true);
  });
});

describe('1. Force attacks: the barrier first, Force Control resistance on whatever gets through', () => {
  const target = (o: Partial<ForceTarget> = {}): ForceTarget => ({ name: 'Sith', willpower: 50, agility: 40, forceResistance: 60, traits: [], bodySize: 'humanoid', inCover: false, canReact: true, saberLevel: 0, ...o });
  it('a held barrier stops a Push before any resistance roll; a barrier torn through still leaves the resistance roll', () => {
    const held = forceContest(seedRng('h'), { kind: 'push', group: 'avoidable', level: 90, modifiers: [], target: target(), negated: false, barrier: (r) => ['held', r] })[0];
    expect(held.outcome).toBe('shielded');
    expect(held.resist).toBeNull();
    const torn = many(60, (i) => forceContest(seedRng(`t${i}`), { kind: 'push', group: 'avoidable', level: 60, modifiers: [], target: target(), negated: false, barrier: (r) => ['tornThrough', r] })[0]);
    expect(torn.filter((x) => x.user && x.user.natural !== 'nat1' && x.dc !== null && x.user.total >= x.dc).every((x) => x.resistKind === 'forceResistance')).toBe(true);
    expect(torn.some((x) => x.outcome === 'forceResisted')).toBe(true);
  });
  it('in a duel a Force-strong foe’s reflex barrier meets the player’s Push and lightning, once an exchange', () => {
    const b = forceUser('b', 60, { defense: def(), forceResistance: 40 });
    const s = startDuel(forceUser('a', 80), [b], seedRng('f'));
    const pushes = many(60, (i) => resolveForceAction({ ...s, rng: seedRng(`fp${i}`) }, { side: 'A', kind: 'push', level: 80, ci: 60, effort: 'standard', forceOutput: 40 }, 0, REAL).record);
    expect(pushes.some((r) => (r.defense ?? []).some((e) => e.mode === 'reflex'))).toBe(true);
    expect(pushes.some((r) => r.outcome === 'shielded')).toBe(true);
    expect(pushes.some((r) => r.outcome === 'forceResisted' && (r.defense ?? []).length > 0)).toBe(true);
    const bolts = many(60, (i) => resolveForceAction({ ...s, rng: seedRng(`fl${i}`) }, { side: 'A', kind: 'lightning', level: 80, ci: 60, effort: 'standard', forceOutput: 60 }, 0, REAL).record);
    expect(bolts.some((r) => (r.defense ?? []).some((e) => e.threat === 'lightning'))).toBe(true);
  });
});

describe('2. a single thrown object: catch, cut or dodge, never the barrier', () => {
  it('the engine picks the best available answer: the Force catch, the lightsaber, or Agility', () => {
    expect(bestThrownDefense({ catchLevel: 70, cutLevel: 60, agility: 40 }).kind).toBe('catch');
    expect(bestThrownDefense({ catchLevel: 30, cutLevel: 60, agility: 40 }).kind).toBe('cut');
    expect(bestThrownDefense({ catchLevel: 0, cutLevel: 0, agility: 40 }).kind).toBe('dodge');
    const [r] = thrownDefenseRoll(seedRng('c'), { catchLevel: 70, cutLevel: 60, agility: 40 });
    expect((r.roll.levelTerms ?? []).map((t) => t.source)).toEqual(['Move Object strength']);
  });
  it('a thrown crate at a barrier-holder is not met by the barrier: the defence is the catch, the cut or the dodge, named', () => {
    const b = forceUser('b', 50, { defense: def({ catchStrength: 75 }), forceResistance: 60 });
    const s = startDuel(forceUser('a', 80), [b], seedRng('t'));
    const recs = many(40, (i) => resolveForceAction({ ...s, rng: seedRng(`tc${i}`) }, { side: 'A', kind: 'throw', level: 80, ci: 60, effort: 'standard', forceOutput: 40, objectSize: 'medium' }, 0, REAL).record);
    for (const r of recs) expect(r.defense ?? []).toEqual([]);
    const contested = recs.filter((r) => r.resistKind);
    expect(contested.length).toBeGreaterThan(0);
    for (const r of contested) expect(r.resistKind).toBe('catch');
    expect(recs.some((r) => r.outcome === 'caught')).toBe(true);
    // No catch and a saber in hand: the lightsaber answers it.
    const c = startDuel(forceUser('a', 80), [forceUser('c', 50)], seedRng('t'));
    const cut = many(20, (i) => resolveForceAction({ ...c, rng: seedRng(`tk${i}`) }, { side: 'A', kind: 'throw', level: 80, ci: 60, effort: 'standard', forceOutput: 40, objectSize: 'medium' }, 0, REAL).record).filter((r) => r.resistKind);
    expect(cut.length).toBeGreaterThan(0);
    for (const r of cut) expect(r.resistKind).toBe('cut');
  });
  it('a thrown saber meets the victim’s best answer, no barrier; a Force catch that stops it wrenches it from its arc', () => {
    const b = forceUser('b', 40, { defense: def({ catchStrength: 90 }) });
    expect(thrownDefenderOf(b, REAL).catchLevel).toBe(90);
    expect(thrownDefenderOf(b, { ...REAL, forceNegated: true }).catchLevel).toBe(0);
    const s = startDuel(forceUser('a', 60), [b], seedRng('st'));
    const recs = many(40, (i) => resolveForceAction({ ...s, rng: seedRng(`st${i}`) }, { side: 'A', kind: 'saberThrow', level: 60, ci: 60, effort: 'standard', forceOutput: 40 }, 0, REAL).record);
    for (const r of recs) expect(r.defense ?? []).toEqual([]);
    const hits = recs.flatMap((r) => r.saberHits ?? []);
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(h.answer).toBe('catch');
    expect(recs.some((r) => r.saberDropped)).toBe(true);
  });
});

describe('3. a barrier raised on purpose still stops a lightsaber strike, counting double', () => {
  it('raised, it absorbs the strike and wears by 2', () => {
    let absorbed = 0;
    for (let i = 0; i < 100; i++) {
      const a = forceUser('a', 60, { defense: def({ shield: raiseShield('barrier', 80) }) });
      const s = resolveExchange({ ...startDuel(a, [forceUser('b', 80)], seedRng(`r${i}`)), advantage: -3 }, REAL, 0);
      const ev = (s.log[s.log.length - 1]!.defense ?? []).find((e) => e.mode === 'raised');
      if (!ev) continue;
      absorbed++;
      expect(ev.threat).toBe('saber');
      expect(s.a.defense!.shield?.left ?? 0).toBeCloseTo(raiseShield('barrier', 80).left - 2);
    }
    expect(absorbed).toBeGreaterThan(0);
  });
});

describe('4. at most one reflex attempt a fighter an exchange', () => {
  it('a second threat in the same exchange gets no reflex and costs nothing; the next exchange it may fire again', () => {
    const first = shieldIncoming(holder(), seedRng('o'), { ...bolt, threat: 'explosion', power: 30, exchange: 7 });
    expect(first.outcome).not.toBe('none');
    const second = shieldIncoming(first.f, seedRng('o2'), { ...bolt, threat: 'push', power: 30, exchange: 7 });
    expect(second.outcome).toBe('none');
    expect(second.f.meters.f).toBe(first.f.meters.f);
    expect(shieldIncoming(first.f, seedRng('o3'), { ...bolt, threat: 'push', power: 30, exchange: 8 }).outcome).not.toBe('none');
  });
  it('a raised shield is not limited: it absorbs every hit it can', () => {
    const h = holder({ shield: raiseShield('barrier', 80), reflexAt: 3 });
    expect(shieldIncoming(h, seedRng('x'), { ...bolt, volley: 1, exchange: 3 }).outcome).toBe('held');
  });
});

describe('the duel state stays sound', () => {
  it('a Force-strong duelist fight still ends', () => {
    let s: DuelState = startDuel(forceUser('a', 60, { defense: def({ barrier: 60 }) }), [forceUser('b', 70, { defense: def({ barrier: 90 }) })], seedRng('end'));
    for (let i = 0; i < 400 && !s.end; i++) s = resolveExchange(s, REAL, 0);
    expect(s.end).not.toBeNull();
  });
});
