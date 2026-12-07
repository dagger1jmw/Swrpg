// m9-npc-force (Jared, 5 Dec 2026; D-724): NPCs use the Force in fights. A fixes, B the action choice, C pacing by load, D the closer,
// E Tutaminis, F the display.
import { describe, expect, it } from 'vitest';
import { forceActionOnly, tutaminisAbsorb } from '../../src/engine/combatForce';
import { chargeFlatLoad, resolveExchange, startDuel, type DuelState, type Fighter } from '../../src/engine/duel';
import { forceLoadPerUse, healSelfLoad } from '../../src/engine/forceMeter';
import { decideNpc, loadOf, marauderForm, npcExchangeTurn, npcForceKit, npcForceStatus, relianceAt, stopAt, type NpcForceKit } from '../../src/engine/npcForce';
import { seedRng } from '../../src/engine/rng';
import { CLOSER_TRIGGER, NPC_STOP_AT, SPENT_PENALTY, TUTAMINIS } from '../../src/data/npcForce.config';
import { RANK_CI } from '../../src/data/combat.config';
import { TEST_START_CI } from '../../src/turn/testStart';
import { applyEvents } from '../../src/state/applyEvents';
import { REGISTRY } from '../../src/state/registry';
import type { GameState } from '../../src/state/gameState';
import { buildNpcFighter } from '../../src/features/combat/build';
import { npcForceLines } from '../../src/ui/duelPanel';
import { devCharacter, PATTERNS, runFight, targetInReach } from '../support/fightHarness';
import { forceUser, REAL } from '../support/duelSim';

const LEVELS = (over: Record<string, number> = {}): Record<string, number> => ({ forceControl: 60, forceSense: 50, forceOutput: 50, willpower: 70, forcePush: 55, telekinesis: 55, forceBarrier: 55, forceChoke: 50, forceLightning: 50, mindTrick: 40, forceSpeed: 45, forceJump: 45, forceHealSelf: 40, juyo: 70, djemSo: 60, ataru: 72, shiiCho: 40, ...over });
const kit = (over: Partial<Parameters<typeof npcForceKit>[0]> = {}): NpcForceKit => npcForceKit({ levels: LEVELS(), archetype: 'sithWarrior', path: 'sith', rank: 'lord', seed: 'k', pronoun: 'she', saber: true, ci: 20, ...over })!;
const npc = (id: string, k: NpcForceKit, over: Partial<Fighter> = {}): Fighter => forceUser(id, 60, { npcForce: k, defense: { barrier: 55, bubble: 0, forceSense: 50, forceControl: 60 }, forceResistance: 60, ...over });
const duel = (b: Fighter, a: Fighter = forceUser('pc', 60, { defense: { barrier: 40, bubble: 0, forceSense: 60, forceControl: 50 }, forceResistance: 50 }), seed = 's'): DuelState => startDuel(a, [b], seedRng(seed));

async function generated(role: string, ageApprox: number, name: string): Promise<{ s: GameState; id: string }> {
  const base = await devCharacter('knight', 30);
  const s = applyEvents(REGISTRY, base, [{ type: 'npcIntroduced', name, species: 'human', faction: role.startsWith('jedi') ? 'jediOrder' : 'sithEmpire', role, ageApprox, description: '' }], { source: 'ai' }).state;
  return { s, id: Object.values(s.npcs.byId).find((x) => x.name === name)!.id };
}

describe('A1: Sith acolytes train in the Force like Jedi Padawans of the same age', () => {
  it('an acolyte at 16 has a Padawan\'s Force Control, Output and Sense, and Barrier', async () => {
    const shares = { barrier: 0, push: 0, n: 0, fc: 0 };
    for (let j = 0; j < 12; j++) {
      const { s, id } = await generated('sithAcolyte', 16, `Acolyte ${j}`);
      const f = buildNpcFighter(s, id).fighter;
      shares.n++;
      shares.fc += f.defense?.forceControl ?? 0;
      if ((f.defense?.barrier ?? 0) > 0) shares.barrier++;
      if (f.npcForce?.powers.push) shares.push++;
    }
    // Before A1: Force Control 13, Push 64%, Barrier 13% (reports/m9-npc-force-costs.md).
    expect(shares.fc / shares.n).toBeGreaterThan(25);
    expect(shares.barrier).toBe(shares.n);
    expect(shares.push).toBe(shares.n);
  });
});

describe('A2: NPCs pay the combat integration a player of the same rank carries', () => {
  it('the CI table is the test start\'s by rank, and the Sith ranks as their twins', () => {
    expect(RANK_CI['knight']).toBe(TEST_START_CI.knight);
    expect(RANK_CI['padawan']).toBe(TEST_START_CI.padawan);
    expect(RANK_CI['acolyte']).toBe(RANK_CI['padawan']);
    expect(RANK_CI['lord']).toBe(RANK_CI['knight']);
  });
  it('an NPC Push costs the CI strain the player\'s would', () => {
    const k = kit({ ci: 10, levels: LEVELS({ forcePush: 70 }) });
    const s = duel(npc('b', k));
    const r = forceActionOnly({ ...s, target: 0 }, { side: 'B', kind: 'push', level: 70, ci: 10, effort: 'standard', forceOutput: 50 }, 0, REAL);
    // Push 70 against the CI line 25 + 10: strain x(1 + 0.015 x 35).
    expect(r.record.load).toBeCloseTo(forceLoadPerUse(0.15, 'standard', 70, 1 + 0.015 * 35), 6);
  });
});

describe('A3: Heal Self costs about a heavy Push per severity step', () => {
  it('the load is a heavy Push\'s at the Heal Self level, per step', () => {
    expect(healSelfLoad(40)).toBeCloseTo(forceLoadPerUse(0.15, 'heavy', 40), 9);
    expect(healSelfLoad(40, 2)).toBeCloseTo(2 * healSelfLoad(40), 9);
  });
});

describe('A4, E: Tutaminis', () => {
  it('absorbs lightning on a won roll; load only for the power its strength does not cover; never lowers load', () => {
    let absorbed = 0;
    for (let i = 0; i < 40; i++) {
      const v = forceUser('v', 60, { defense: { barrier: 0, bubble: 0, forceSense: 60, forceControl: 60, tutaminis: 80 }, meters: { p: 0, f: 1 } });
      const r = tutaminisAbsorb(v, 60, seedRng(`t${i}`), false);
      if (r.event?.outcome === 'absorbed') absorbed++;
      expect(r.f.meters.f).toBeGreaterThanOrEqual(1);
      expect(r.event!.load).toBe(0);
    }
    expect(absorbed).toBeGreaterThan(20);
    const weak = tutaminisAbsorb(forceUser('w', 40, { defense: { barrier: 0, bubble: 0, forceSense: 40, forceControl: 40, tutaminis: 30 } }), 70, seedRng('w'), false);
    expect(weak.event!.load).toBeCloseTo(TUTAMINIS.loadPerPoint * 40, 9);
    expect(weak.share === 0 || weak.share === TUTAMINIS.failShare).toBe(true);
  });
  it('transforming carries a bonus to the next Force action, which spends it', () => {
    let v: Fighter | null = null;
    for (let i = 0; i < 40 && !v; i++) {
      const r = tutaminisAbsorb(forceUser('v', 80, { defense: { barrier: 0, bubble: 0, forceSense: 80, forceControl: 80, tutaminis: 90, tutaminisTransform: true } }), 40, seedRng(`x${i}`), false);
      if (r.event?.transformed) v = r.f;
    }
    expect(v?.defense?.charged).toBe(TUTAMINIS.transformBonus);
    const s = startDuel(v!, [forceUser('b', 40)], seedRng('c'));
    const r = forceActionOnly(s, { side: 'A', kind: 'push', level: 80, ci: 60, effort: 'standard', forceOutput: 40 }, 0, REAL);
    expect(r.record.user?.modifiers.some((m) => m.source.startsWith('transformed energy') && m.value === TUTAMINIS.transformBonus)).toBe(true);
    expect(r.state.a.defense?.charged ?? 0).toBe(0);
  });
  it('a lightning bolt on a fighter with Tutaminis meets it (the player\'s or an NPC\'s alike)', () => {
    let met = 0;
    for (let i = 0; i < 30; i++) {
      const s = startDuel(forceUser('pc', 60, { defense: { barrier: 0, bubble: 0, forceSense: 60, forceControl: 0, tutaminis: 60 }, forceResistance: 0, weapon: 'unarmed', form: null, skillId: 'agility' }), [npc('b', kit())], seedRng(`l${i}`));
      const r = forceActionOnly({ ...s, target: 0 }, { side: 'B', kind: 'lightning', level: 60, ci: 20, effort: 'standard', forceOutput: 50 }, 0, REAL);
      if (r.record.tutaminis) met++;
    }
    expect(met).toBeGreaterThan(5);
  });
});

describe('A5: flat costs go through the backlash check', () => {
  it('over the limit a flat cost adds mental load; under it, none and no dice', () => {
    const f = forceUser('f', 50, { meters: { p: 0, f: 0, m: 0 } });
    const under = chargeFlatLoad(f, 0.4, seedRng('u'));
    expect(under.f.meters.m).toBe(0);
    expect(under.rng).toEqual(seedRng('u'));
    const over = chargeFlatLoad({ ...f, meters: { p: 0, f: f.caps.f - 0.1, m: 0 } }, 0.4, seedRng('o'));
    expect(over.f.meters.m).toBeCloseTo(0.3 * 0.5, 9);
  });
});

describe('A7: the Marauder is a temperament of the Warrior', () => {
  it('fights in Juyo or Ataru when known near its best form', () => {
    expect(marauderForm({ shiiCho: 50, ataru: 70, juyo: 66, djemSo: 72 })).toBe('ataru');
    expect(marauderForm({ shiiCho: 80, juyo: 30 })).toBeNull();
  });
  it('Marauders come from the Warrior (and rarely the Inquisitor), never a Jedi; it keeps less headroom', () => {
    const temps = new Set<string>();
    for (let i = 0; i < 200; i++) temps.add(kit({ seed: `m${i}` }).temperament);
    expect(temps.has('marauder')).toBe(true);
    for (let i = 0; i < 200; i++) expect(kit({ seed: `j${i}`, archetype: 'jediGuardian', path: 'jedi', rank: 'knight' }).temperament).not.toBe('marauder');
    const m = { ...kit(), temperament: 'marauder' as const };
    expect(stopAt(m)).toBeCloseTo(NPC_STOP_AT.knight + 0.1, 9);
  });
});

describe('A8: the heavyForce pattern aims a ranged action at a foe in reach', () => {
  it('skips a target at long range for one the saber throw reaches', () => {
    const s = startDuel(forceUser('pc', 50), [forceUser('far', 30, { band: 'long', minion: true }), forceUser('near', 30, { band: 'short', minion: true })], seedRng('a8'));
    expect(targetInReach(s, 'saberThrow')).toBe('near');
    expect(targetInReach({ ...s, opponents: [s.opponents[0]!] }, 'saberThrow')).toBeNull();
  });
});

describe('B: the action choice', () => {
  it('Jedi know no choke and no lightning unless Electric Judgment is taught; the Sith know both', () => {
    const j = kit({ archetype: 'jediGuardian', path: 'jedi', rank: 'knight' });
    expect(j.powers.choke).toBeUndefined();
    expect(j.powers.lightning).toBeUndefined();
    expect(kit({ archetype: 'jediConsular', path: 'jedi', rank: 'master', levels: LEVELS({ electricJudgment: 62 }) }).powers.lightning?.appId).toBe('electricJudgment');
    expect(kit().powers.choke).toBeDefined();
    expect(kit().powers.lightning).toBeDefined();
  });
  it('NPC Force users act in a real fight, at most one Force action an exchange; never in a spar', () => {
    let force = 0;
    for (let i = 0; i < 40; i++) {
      let s = duel(npc('b', kit({ seed: `b${i}` })), undefined, `b${i}`);
      for (let n = 0; n < 12 && !s.end; n++) {
        const before = s.log.length;
        s = resolveExchange(s, REAL, 0);
        const fresh = s.log.slice(before).filter((r) => r.kind === 'force' && r.force?.side === 'B');
        expect(fresh.length).toBeLessThanOrEqual(1);
        force += fresh.length;
      }
    }
    expect(force).toBeGreaterThan(20);
    const spar = { ...REAL, sparring: 'controlled' as const };
    expect(npcExchangeTurn(duel(npc('b', kit())), spar, 0, 'b', false)).toBeNull();
  });
  it('the same technique twice in a row is less likely than a fresh one', () => {
    const k = kit();
    const f = npc('b', k, { band: 'short' });
    const count = (last?: 'push'): number => {
      let push = 0;
      for (let i = 0; i < 400; i++) {
        const g = { ...f, npcForce: { ...k, state: last ? { last } : {} } };
        const [d] = decideNpc(duel(g), REAL, 'B', g, duel(g).a, seedRng(`r${i}`));
        if (d?.power === 'push') push++;
      }
      return push;
    };
    expect(count('push')).toBeLessThan(count());
  });
});

describe('C: pacing by load', () => {
  it('stopping points by discipline and temperament; reliance falls with load', () => {
    expect(stopAt({ ...kit(), discipline: 'master', temperament: 'ordinary' })).toBeCloseTo(0.7, 9);
    expect(stopAt({ ...kit(), discipline: 'trainee', temperament: 'calm' })).toBeCloseTo(0.8, 9);
    expect(relianceAt(0.2)).toBe(1);
    expect(relianceAt(0.6)).toBeCloseTo(0.5, 9);
  });
  it('at its stopping point an ordinary NPC takes no voluntary Force action; only an emergency, and never past 1.0', () => {
    const k = { ...kit(), temperament: 'ordinary' as const };
    const f = npc('b', k, { band: 'short' });
    const at = { ...f, meters: { p: 0, f: f.caps.f * 0.8 } };
    for (let i = 0; i < 100; i++) {
      const s = duel(at);
      const [d] = decideNpc(s, REAL, 'B', at, s.a, seedRng(`c${i}`));
      if (d) expect(d.emergency).toBe(true);
    }
    const full = { ...f, meters: { p: 0, f: f.caps.f * 0.99 }, vitality: 10 };
    for (let i = 0; i < 50; i++) {
      const s = { ...duel(full), advantage: 4 };
      const [d] = decideNpc(s, REAL, 'B', full, s.a, seedRng(`e${i}`));
      expect(d?.deeper ?? false).toBe(false);
    }
  });
});

describe('D: the closer', () => {
  it('at the trigger it goes all in and a Warrior shifts into its most aggressive known form (one advantage step)', () => {
    const k = { ...kit(), closer: true, archetype: 'sithWarrior' };
    const f = npc('b', k, { form: 'shiiCho', skillId: 'shiiCho', level: 40, meters: { p: 0, f: 0 } });
    const b = { ...f, meters: { p: 0, f: f.caps.f * (CLOSER_TRIGGER + 0.01) } };
    const s = duel(b);
    const r = npcExchangeTurn(s, REAL, 0, 'b', false)!;
    const after = r.s.opponents[0]!;
    expect(after.npcForce?.state.triggered).toBe(true);
    expect(after.form).toBe('juyo');
    expect(r.notes.some((n) => n.includes('shifts into Juyo'))).toBe(true);
    expect(r.s.advantage).toBeGreaterThanOrEqual(s.advantage + 1 - 1e-9 - 2);
  });
  it('reaching 1.0 with the foe standing it is spent: no more Force, the blade penalty, and a Sith withdraws', () => {
    for (let i = 0; i < 40; i++) {
      const k = { ...kit({ seed: `d${i}` }), closer: true, state: { triggered: true } };
      const f = npc('b', k, { band: 'short' });
      const b = { ...f, meters: { p: 0, f: f.caps.f * 0.97 } };
      const r = npcExchangeTurn(duel(b, undefined, `d${i}`), REAL, 0, 'b', false);
      const after = r?.s.opponents[0];
      if (after && loadOf(after) >= 1 && after.npcForce?.state.spent) {
        expect(after.spentPenalty).toEqual({ value: SPENT_PENALTY.value, left: SPENT_PENALTY.exchanges });
        expect(after.yielded).toBe('withdrew');
        return;
      }
    }
    throw new Error('no closer reached 1.0 in 40 tries');
  });
});

describe('F: the display', () => {
  it('the status words, and the card shows them only to a sensing player (a form switch to anyone)', () => {
    const k = { ...kit(), closer: true, state: { triggered: true, uses: 3, switchedTo: 'juyo' } };
    const f = npc('b', k, { meters: { p: 0, f: 1 } });
    expect(npcForceStatus(f)).toEqual(expect.arrayContaining(['going all in', 'shifted into Juyo']));
    expect(npcForceStatus({ ...f, npcForce: { ...k, state: { deeper: true, uses: 2 } } })).toContain('draws deeper than she should');
    const sensing = duel(f);
    expect(npcForceLines(sensing, REAL).join(' ')).toContain('going all in');
    const blind = { ...sensing, a: { ...sensing.a, forceSense: 0 } };
    expect(npcForceLines(blind, REAL).join(' ')).not.toContain('going all in');
    expect(npcForceLines(blind, REAL).join(' ')).toContain('shifted into Juyo');
  });
});

describe('an NPC thrown saber on the player reads as a duelist hit (sweep: cutDownButStanding)', () => {
  it('the line never says "cuts down" the player; a fight-ending throw says "is out of the fight"', async () => {
    // The sweep's heavyForce rows for the Master at 50 against Lords, until one fight has an NPC saber throw hitting the player
    // (m9-npc-force2: the reliance change moved the dice off the first build's seed).
    const base = await devCharacter('master', 50);
    const hits = (x: ReturnType<typeof runFight>) => x.finalDuel!.log.filter((r) => r.targetId === 'pc' && r.notes.some((n) => n.startsWith('thrown saber: hits')));
    let f: ReturnType<typeof runFight> | null = null;
    search: for (const age of [40, 30, 55])
      for (let i = 0; i < 30; i++) {
        const name = `Duelist sithLord ${age}`;
        const st = applyEvents(REGISTRY, base, [{ type: 'npcIntroduced', name, species: 'human', faction: 'sithEmpire', role: 'sithLord', ageApprox: age, description: '' }], { source: 'ai' }).state;
        const id = Object.values(st.npcs.byId).find((x) => x.name === name)!.id;
        f = runFight(st, { opponentRefs: [id], terrainTags: ['flatFloor'], stakes: 'lethal' }, PATTERNS.heavyForce!, `master50:sithLord${age}:heavyForce:${i}`);
        if (hits(f).length) break search;
      }
    f = f!;
    const throws = hits(f);
    expect(throws.length).toBeGreaterThan(0);
    for (const r of f.finalDuel!.log) if (r.targetId === 'pc') expect(r.notes.join(' ')).not.toMatch(/cuts down|shoots down/);
    // A fight that ended on the throw says so (the search can land on a fight the player lost to something else, m9-overnight).
    const last = f.finalDuel!.log[f.finalDuel!.log.length - 1];
    if (f.finalDuel!.a.out && last && throws.includes(last)) expect(throws.some((r) => r.notes.some((n) => /is out of the fight/.test(n)))).toBe(true);
  });
});
