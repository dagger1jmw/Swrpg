// m9-force-defense2 (Jared, 4 Dec 2026; D-717): the reflex barrier is for mass threats and Force attacks, not blades or single
// objects. A single large thrown object is met by a Force catch, a lightsaber cut or parry, or a dodge. One block per item of the brief.
import { describe, expect, it } from 'vitest';
import { forceContest, resolveForceAction, thrownDefenderOf, type ForceTarget } from '../../src/engine/combatForce';
import { fireAtPlayer, resolveExchange, startDuel, type DuelState } from '../../src/engine/duel';
import { bestThrownDefense, canForceCatch, forceCatchRoll, raiseShield, reflexTriggers, shieldIncoming, thrownDefenseRoll, weaponPower, type FighterDefense } from '../../src/engine/forceDefense';
import { hazardOnAll } from '../../src/engine/terrainHazard';
import { seedRng } from '../../src/engine/rng';
import { forceUser, REAL } from '../support/duelSim';

const def = (over: Partial<FighterDefense> = {}): FighterDefense => ({ barrier: 80, bubble: 80, forceSense: 60, forceControl: 60, ...over });
const holder = (over: Partial<FighterDefense> = {}) => ({ name: 'Jedi', defense: def(over), meters: { f: 0 }, caps: { f: 6 } });
const bolt = { side: 'A' as const, fighterId: 'pc', threat: 'blaster' as const, power: weaponPower('blasterRifle'), label: 'blaster', weapon: 'blasterRifle' as const, surprised: false, precogFired: false, actingWithForce: false };
const many = <T,>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const shooter = (id: string, weapon: 'blasterRifle' | 'heavy' = 'blasterRifle') => forceUser(id, 20, { weapon, skillId: 'blaster', form: null, minion: true, forceSense: 0, vitality: 10, maxVitality: 10 });

describe('1. reflex triggers', () => {
  it('fires on Force attacks, explosions and debris; on blaster or slug fire only for a bolt past the blade (D-740); never on a blade, a blow or a single thrown object', () => {
    for (const t of ['push', 'lightning', 'explosion', 'debris'] as const) expect(reflexTriggers(t, false), t).toBe(true);
    for (const t of ['blaster', 'projectile'] as const) {
      expect(reflexTriggers(t, false), t).toBe(false);
      expect(reflexTriggers(t, true), t).toBe(true);
    }
    for (const t of ['saber', 'melee', 'thrown'] as const) expect(reflexTriggers(t, true), t).toBe(false);
  });
  it('a bolt the blade handles or a lightsaber strike gets no reflex (no Force spent); a bolt past the blade does', () => {
    const single = shieldIncoming(holder(), seedRng('s'), { ...bolt, overflow: false });
    expect(single.outcome).toBe('none');
    expect(single.f.meters.f).toBe(0);
    expect(shieldIncoming(holder(), seedRng('s'), { ...bolt, threat: 'saber', weapon: 'lightsaber', power: weaponPower('lightsaber') }).outcome).toBe('none');
    expect(shieldIncoming(holder(), seedRng('s'), { ...bolt, overflow: true }).outcome).not.toBe('none');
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
  it('against a squad in front the blade handles it (no reflex, D-740); surrounded, the overflow meets the reflex', () => {
    const run = (opps: ReturnType<typeof shooter>[], tag: string): number => {
      let reflexes = 0;
      for (let i = 0; i < 150; i++) {
        const a = forceUser('a', 60, { defense: def() });
        const s = resolveExchange({ ...startDuel(a, opps, seedRng(`${tag}${i}`)), advantage: -3 }, REAL, 0);
        reflexes += (s.log[s.log.length - 1]!.defense ?? []).filter((e) => e.mode === 'reflex').length;
      }
      return reflexes;
    };
    const six = many(6, (i) => shooter(`m${i}`));
    const ctx = { sparring: null, situations: [], footing: 0, dyingRiskStakes: true };
    expect(fireAtPlayer(startDuel(forceUser('a', 60), six, seedRng('v')), ctx).shots).toBe(6);
    expect(fireAtPlayer(startDuel(forceUser('a', 60), six, seedRng('v')), ctx).overflow).toBe(0);
    expect(run(six, 'six')).toBe(0);
    expect(run([shooter('h', 'heavy')], 'heavy')).toBe(0);
    // Surrounded: two in front, two on the flanks (x2), two behind (x3): 12 shots against the Shii-Cho Knight's 13.3 at 60 do not
    // overflow; eight around do.
    const around = many(8, (i) => ({ ...shooter(`s${i}`), ...(i >= 2 && i < 5 ? { flank: true } : i >= 5 ? { flank: true, rear: true } : {}) }));
    expect(fireAtPlayer(startDuel(forceUser('a', 60), around, seedRng('v')), ctx).overflow).toBeGreaterThan(0);
    expect(run(around, 'around')).toBeGreaterThan(0);
  });
  it('a narrated explosion still meets the reflex (the barrier first since D-719, else the bubble)', () => {
    const a = forceUser('a', 60, { defense: def() });
    const outs = many(40, (i) => hazardOnAll({ ...startDuel(a, [forceUser('b', 40)], seedRng(`e${i}`)) }, { type: 'explosion', severity: 2, cause: 'a grenade' }, 0));
    expect(outs.some((d) => d.notes.some((n) => /Reflex (?:barrier|bubble)/.test(n)))).toBe(true);
  });
});

describe('1. Force attacks: resistance first, the reflex barrier last, only for what got through (m9-overnight 1B3, amends D-717)', () => {
  const target = (o: Partial<ForceTarget> = {}): ForceTarget => ({ name: 'Sith', willpower: 50, agility: 40, forceResistance: 60, traits: [], bodySize: 'humanoid', inCover: false, canReact: true, saberLevel: 0, ...o });
  it('a resisted Push never rolls the barrier; a raised shield still meets it first with no roll; a barrier only after resistance failed', () => {
    let calls = 0;
    const seen = many(80, (i) => forceContest(seedRng(`t${i}`), { kind: 'push', group: 'avoidable', level: 60, modifiers: [], target: target(), negated: false, barrier: (r) => (calls++, ['tornThrough', r]) })[0]);
    // Every barrier roll came after the resistance was beaten.
    const past = seen.filter((x) => x.resistKind === 'forceResistance' && x.outcome === 'success').length;
    expect(calls).toBe(past);
    expect(seen.some((x) => x.outcome === 'forceResisted')).toBe(true);
    // Held by the barrier: after the resistance roll, which it beat.
    const held = forceContest(seedRng('h'), { kind: 'push', group: 'avoidable', level: 99, modifiers: [{ source: 'x', value: 30 }], target: target(), negated: false, barrier: (r) => ['held', r] })[0];
    expect(held.outcome).toBe('shielded');
    expect(held.resistKind).toBe('forceResistance');
    // A shield already raised meets it before the resistance (no roll of its own).
    const up = forceContest(seedRng('h'), { kind: 'push', group: 'avoidable', level: 90, modifiers: [], target: target(), negated: false, shieldUp: true, barrier: (r) => ['held', r] })[0];
    expect(up.outcome).toBe('shielded');
    expect(up.resist).toBeNull();
  });
  it('lightning: a saber that catches it, or Tutaminis that absorbs it, leaves no barrier roll', () => {
    let calls = 0;
    const caught = many(60, (i) => forceContest(seedRng(`s${i}`), { kind: 'lightning', group: 'avoidable', level: 40, modifiers: [], target: target({ forceResistance: 0, saberLevel: 80 }), negated: false, barrier: (r) => (calls++, ['tornThrough', r]) })[0]);
    expect(caught.some((x) => x.outcome === 'deflected')).toBe(true);
    expect(calls).toBe(caught.filter((x) => x.outcome === 'success').length);
    let bar = 0;
    const tut = forceContest(seedRng('u'), { kind: 'lightning', group: 'avoidable', level: 99, modifiers: [{ source: 'x', value: 30 }], target: target({ forceResistance: 0 }), negated: false, tutaminis: (r) => ['absorbed', r], barrier: (r) => (bar++, ['tornThrough', r]) })[0];
    expect(tut.outcome).toBe('absorbed');
    expect(bar).toBe(0);
  });
  it('in a duel a Force-strong foe’s reflex barrier meets the player’s Push and lightning, once an exchange', () => {
    const b = forceUser('b', 60, { defense: def(), forceResistance: 40 });
    const s = startDuel(forceUser('a', 80), [b], seedRng('f'));
    const pushes = many(60, (i) => resolveForceAction({ ...s, rng: seedRng(`fp${i}`) }, { side: 'A', kind: 'push', level: 80, ci: 60, effort: 'standard', forceOutput: 40 }, 0, REAL).record);
    expect(pushes.some((r) => (r.defense ?? []).some((e) => e.mode === 'reflex'))).toBe(true);
    expect(pushes.some((r) => r.outcome === 'shielded')).toBe(true);
    // Resisted: no barrier rolled or logged (playtest 9: "resisted with the Force" then "Reflex barrier: torn through").
    expect(pushes.filter((r) => r.outcome === 'forceResisted').every((r) => (r.defense ?? []).length === 0)).toBe(true);
    expect(pushes.some((r) => r.outcome === 'forceResisted')).toBe(true);
    const bolts = many(60, (i) => resolveForceAction({ ...s, rng: seedRng(`fl${i}`) }, { side: 'A', kind: 'lightning', level: 80, ci: 60, effort: 'standard', forceOutput: 60 }, 0, REAL).record);
    expect(bolts.some((r) => (r.defense ?? []).some((e) => e.threat === 'lightning'))).toBe(true);
  });
});

describe('2. a single thrown object: cut or dodge first, the Force catch as a second chance (D-718), never the barrier', () => {
  it('the first answer is the better of the lightsaber and the dodge; the catch is never the first answer', () => {
    expect(bestThrownDefense({ catchLevel: 90, cutLevel: 60, agility: 40 }).kind).toBe('cut');
    expect(bestThrownDefense({ catchLevel: 90, cutLevel: 0, agility: 40 }).kind).toBe('dodge');
    const [r] = thrownDefenseRoll(seedRng('c'), { catchLevel: 90, cutLevel: 60, agility: 40, cutTerms: [{ source: 'Soresu', value: 6 }] });
    expect((r.roll.levelTerms ?? []).map((t) => t.source)).toEqual(['Soresu']);
  });
  it('the Force catch rolls only when the defender can use the Force and is not already acting with it; its terms are named', () => {
    expect(canForceCatch({ catchLevel: 70, cutLevel: 0, agility: 40 })).toBe(true);
    expect(canForceCatch({ catchLevel: 0, cutLevel: 0, agility: 40 })).toBe(false);
    expect(canForceCatch({ catchLevel: 70, cutLevel: 0, agility: 40, actingWithForce: true })).toBe(false);
    const [c] = forceCatchRoll(seedRng('k'), { catchLevel: 70, cutLevel: 0, agility: 40 });
    expect((c!.levelTerms ?? []).map((t) => t.source)).toEqual(['Move Object strength']);
    expect(forceCatchRoll(seedRng('k'), { catchLevel: 70, cutLevel: 0, agility: 40, actingWithForce: true })[0]).toBeNull();
  });
  it('a thrown crate at a barrier-holder: no barrier; the cut first, and the catch only after the cut fails, both rolls on the line', () => {
    const b = forceUser('b', 50, { agility: 30, defense: def({ catchStrength: 75 }), forceResistance: 60 });
    const s = startDuel(forceUser('a', 80), [b], seedRng('t'));
    const res = many(60, (i) => resolveForceAction({ ...s, rng: seedRng(`tc${i}`) }, { side: 'A', kind: 'throw', level: 80, ci: 60, effort: 'standard', forceOutput: 40, objectSize: 'medium' }, 0, REAL));
    const recs = res.map((x) => x.record);
    for (const r of recs) expect(r.defense ?? []).toEqual([]);
    const contested = recs.filter((r) => r.resistKind);
    expect(contested.length).toBeGreaterThan(0);
    for (const r of contested) {
      expect(r.resistKind).toBe('cut');
      // The catch rolls only when the cut failed.
      if (r.outcome === 'cut') expect(r.catchRoll).toBeUndefined();
      else expect(r.catchRoll).toBeDefined();
    }
    expect(recs.some((r) => r.outcome === 'cut')).toBe(true);
    expect(recs.some((r) => r.outcome === 'caught')).toBe(true);
    expect(recs.some((r) => r.outcome === 'success' && r.catchRoll)).toBe(true);
    const caughtLine = res.find((x) => x.record.outcome === 'caught')!.state.log.flatMap((r) => r.notes).find((n) => /Force catch:/.test(n));
    expect(caughtLine).toMatch(/lightsaber cut or parry: .*Force catch: .*Move Object strength/);
    // No Force: the cut or dodge alone.
    const c = startDuel(forceUser('a', 80), [forceUser('c', 50)], seedRng('t'));
    const plain = many(20, (i) => resolveForceAction({ ...c, rng: seedRng(`tk${i}`) }, { side: 'A', kind: 'throw', level: 80, ci: 60, effort: 'standard', forceOutput: 40, objectSize: 'medium' }, 0, REAL).record).filter((r) => r.resistKind);
    expect(plain.length).toBeGreaterThan(0);
    for (const r of plain) expect(r.catchRoll).toBeUndefined();
  });
  it('a thrown saber: no barrier; the cut first, then the Force catch against the throw; a catch wrenches it from its arc', () => {
    const b = forceUser('b', 40, { agility: 30, defense: def({ catchStrength: 90 }) });
    expect(thrownDefenderOf(b, REAL).catchLevel).toBe(90);
    expect(thrownDefenderOf(b, { ...REAL, forceNegated: true }).catchLevel).toBe(0);
    const s = startDuel(forceUser('a', 70), [b], seedRng('st'));
    const recs = many(60, (i) => resolveForceAction({ ...s, rng: seedRng(`st${i}`) }, { side: 'A', kind: 'saberThrow', level: 60, ci: 60, effort: 'standard', forceOutput: 40 }, 0, REAL).record);
    for (const r of recs) expect(r.defense ?? []).toEqual([]);
    const hits = recs.flatMap((r) => r.saberHits ?? []);
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) {
      expect(h.answer).toBe('cut');
      // The first answer stopped it: no catch roll. Through it: the catch rolls.
      if (h.margin < 4 && !h.caught) expect(h.catchRoll).toBeUndefined();
      if (h.caught) expect(h.quality).toBeNull();
    }
    expect(hits.some((h) => h.catchRoll)).toBe(true);
    expect(recs.some((r) => r.saberDropped && r.outcome === 'caught')).toBe(true);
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
    expect(shieldIncoming(h, seedRng('x'), { ...bolt, overflow: false, exchange: 3 }).outcome).toBe('held');
  });
});

describe('the duel state stays sound', () => {
  it('a Force-strong duelist fight still ends', () => {
    let s: DuelState = startDuel(forceUser('a', 60, { defense: def({ barrier: 60 }) }), [forceUser('b', 70, { defense: def({ barrier: 90 }) })], seedRng('end'));
    for (let i = 0; i < 400 && !s.end; i++) s = resolveExchange(s, REAL, 0);
    expect(s.end).not.toBeNull();
  });
});
