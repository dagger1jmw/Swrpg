// m9-overnight part 4 (Jared, 6 Dec 2026; D-734): a soldier's real chance against a Force user. Reads (1), area weapons, holding range, the
// ambush, the point-blank gambit, Mandalorian kit and beskar (2), re-gripping (4), the scene constraint as an escape (5).
import { describe, expect, it } from 'vitest';
import { canReadPattern } from '../../src/engine/sequence';
import { areaAttack, pointBlankGambit } from '../../src/engine/mundaneTools';
import { resolveExchange, startDuel, type DuelState, type Fighter } from '../../src/engine/duel';
import { exploitConstraint } from '../../src/engine/forceHold';
import { seedRng } from '../../src/engine/rng';
import { SEVERITIES } from '../../src/data/health.config';
import { MEANS_BY_ARCHETYPE, MEANS_BY_MINION_KIND } from '../../src/data/mundane.config';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createMemoryStorage } from '../../src/persist/storage';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput } from '../../src/turn/testStart';
import { forceUser, REAL } from '../support/duelSim';
import { runFight } from '../support/fightHarness';
import { TEST_START_DATE } from '../support/dates';

const soldierF = (over: Partial<Fighter> = {}): Fighter => ({ ...forceUser('pc', 50, { weapon: 'blasterRifle', forceResistance: 0, forceSense: 0, ...over }) });
const kit = (left: Record<string, number> = { thermalDetonator: 3 }) => ({ interrupts: { means: ['thermalDetonator', 'fragGrenade', 'rocket', 'flamethrower', 'blaster'] as never, left: left as never } });

describe('1: only a reader with Force Sense picks up a Force pattern', () => {
  it('a soldier reads the blade, never the Force', () => {
    expect(canReadPattern({ forceSense: 0 }, 'push+strike')).toBe(false);
    expect(canReadPattern({ forceSense: 0 }, 'strike')).toBe(true);
    expect(canReadPattern({ forceSense: 30 }, 'push+strike')).toBe(true);
  });
});

describe('2a: area weapons are not deflected by a lightsaber', () => {
  it('the Force user gets clear, raises a barrier, or rarely pushes a charge back; a hit is a blast; a charge is spent', () => {
    const results = new Map<string, number>();
    for (let i = 0; i < 200; i++) {
      const sith = forceUser('b', 50, { defense: { barrier: 55, bubble: 0, forceSense: 50, forceControl: 50 }, forceResistance: 50, npcForce: { powers: { push: { level: 60 } } } as never });
      const s = startDuel(soldierF(kit()), [sith], seedRng(`ar${i}`));
      const r = areaAttack(s, 'A', 'thermalDetonator', 0);
      results.set(r.outcome.result, (results.get(r.outcome.result) ?? 0) + 1);
      expect(r.s.a.interrupts?.left?.['thermalDetonator']).toBe(2);
      const rec = r.s.log[r.s.log.length - 1]!;
      expect(rec.notes[0]).toMatch(/no lightsaber deflects it/);
    }
    expect([...results.keys()].sort()).toEqual(expect.arrayContaining(['barrier', 'clear', 'hit']));
    expect(results.get('pushedBack') ?? 0).toBeLessThan(results.get('barrier') ?? 0);
  });
});

describe('2b: holding range', () => {
  it('a high-Tactics soldier keeps a closing Force user at range sometimes; a low-Tactics one never tries', () => {
    let held = 0;
    let lowTried = 0;
    for (let i = 0; i < 40; i++) {
      const sith = forceUser('b', 50, { band: 'medium', weapon: 'lightsaber', forceResistance: 50 });
      const hi = resolveExchange(startDuel(soldierF({ tactics: 90 }), [sith], seedRng(`hr${i}`)), REAL, 0);
      if (hi.log.some((r) => r.notes.some((n) => /the closing move is held off/.test(n)))) held++;
      const lo = resolveExchange(startDuel(soldierF({ tactics: 20 }), [sith], seedRng(`lr${i}`)), REAL, 0);
      if (lo.log.some((r) => r.notes.some((n) => /closing move is held off|closes despite/.test(n)))) lowTried++;
    }
    expect(held).toBeGreaterThan(0);
    expect(lowTried).toBe(0);
  });
});

describe('2d: the point-blank gambit', () => {
  it('in blade reach: on success both take a heavy blast, the user\'s wound at least as bad', () => {
    let ok = 0;
    for (let i = 0; i < 60; i++) {
      const sith = forceUser('b', 40, { band: 'engaged' });
      const s = startDuel(soldierF({ tactics: 80, ...kit({ thermalDetonator: 1 }) }), [sith], seedRng(`g${i}`));
      const r = pointBlankGambit(s, 0);
      if (!r.ok) continue;
      ok++;
      const worst = (f: DuelState['a']) => Math.max(-1, ...f.wounds.map((w) => SEVERITIES.indexOf(w.severity)));
      const foe = r.s.opponents[0]!;
      expect(worst(r.s.a)).toBeGreaterThanOrEqual(worst(foe));
    }
    expect(ok).toBeGreaterThan(0);
  });
});

describe('2e-f: Mandalorian kit and beskar', () => {
  it('Mandalorians carry the flamethrower, wrist rockets and detonators', () => {
    expect(MEANS_BY_ARCHETYPE['mandalorian']).toEqual(['flamethrower', 'rocket', 'thermalDetonator']);
    expect(MEANS_BY_MINION_KIND['mandalorian']).toEqual(['flamethrower', 'rocket', 'thermalDetonator']);
  });
  it('a lightsaber strike against beskar names +4 beskar on the defence, or -2 for a precision strike at the gaps', () => {
    let held = 0;
    let gaps = 0;
    for (let i = 0; i < 40; i++) {
      for (const precision of [false, true]) {
        const mando = forceUser('b', 50, { weapon: 'blasterPistol', saberResistant: true, armor: 'heavy', forceResistance: 0 });
        const s0 = startDuel(forceUser('pc', 50, { weapon: 'lightsaber', ...(precision ? { precision: true } : {}) }), [mando], seedRng(`b${i}${precision}`));
        const s = resolveExchange({ ...s0, advantage: 3 }, REAL, 0);
        for (const r of s.log) {
          const terms = [...(r.rollA?.modifiers ?? []), ...(r.rollB?.modifiers ?? [])].map((m) => m.source);
          if (r.beskar === 'held') {
            held++;
            expect(terms).toContain('beskar');
          }
          if (r.beskar === 'gaps') {
            gaps++;
            expect(terms).toContain('precision strike at the gaps in the beskar');
          }
        }
      }
    }
    expect(held).toBeGreaterThan(0);
    expect(gaps).toBeGreaterThan(0);
  });
});

describe('5: the scene constraint ends in an escape, not a win', () => {
  it('a successful exploit ends the fight with no winner (escaped)', () => {
    let escaped = 0;
    for (let i = 0; i < 30; i++) {
      const sith = forceUser('b', 30, { npcForce: { powers: {}, state: {} } as never });
      const s = { ...startDuel(soldierF({ tactics: 90 }), [sith], seedRng(`c${i}`)), constraint: { npcId: 'b', kind: 'captive' as const, what: 'the captive', source: 'narrator' as const } };
      const r = exploitConstraint(s, REAL);
      if (r.end?.reason === 'escaped') {
        escaped++;
        expect(r.end.winner).toBeNull();
      }
    }
    expect(escaped).toBeGreaterThan(0);
  });
});

describe('2c: a planned ambush gives the first strike', () => {
  it('a successful ambush plan on the foe: the player strikes first', async () => {
    const input = testStartInput({ name: 'Trooper', rank: 'knight', age: 30, startDate: TEST_START_DATE, startSecond: DEFAULT_START_SECOND, archetype: 'soldier' });
    let s: GameState = (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: 'amb', branchId: 'b' }, 'h')).state;
    s = applyEvents(REGISTRY, s, [{ type: 'npcIntroduced', name: 'Darth Ambushed', species: 'human', faction: 'sithEmpire', role: 'sithLord', ageApprox: 40, description: '' }], { source: 'ai' }).state;
    const id = Object.values(s.npcs.byId).find((x) => x.name === 'Darth Ambushed')!.id;
    s = { ...s, combat: { ...s.combat, plans: [{ npcId: id, kind: 'ambush', locationId: s.locations.currentId, day: s.clock.now.day, success: true }] } };
    const f = runFight(s, { opponentRefs: [id] }, () => ({ action: 'continue' }), 'amb', 2);
    expect(f.notes.join(' ') + JSON.stringify(f.log.slice(0, 1))).toMatch(/planned ambush holds|surprise/);
  }, 60_000);
});
