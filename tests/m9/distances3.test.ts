// m9-distances3 (Jared, 5 Dec 2026; D-723): a heavy Push's thrown foe bowls into its group-mates. One block per built item of the brief;
// the calibration is the sweep's report (reports/m9-distances3.md).
import { describe, expect, it } from 'vitest';
import { HEAVY_PUSH_BOWL } from '../../src/data/bands.config';
import type { FighterDefense } from '../../src/engine/forceDefense';
import { bowledMates } from '../../src/engine/bands';
import { resolveForceAction } from '../../src/engine/combatForce';
import { hazardDamage } from '../../src/engine/damage';
import { startDuel, type DuelState, type Fighter } from '../../src/engine/duel';
import { seedRng } from '../../src/engine/rng';
import { forceUser, REAL } from '../support/duelSim';

type BandName = NonNullable<Fighter['band']>;
const shooter = (id: string, band: BandName, over: Partial<Fighter> = {}): Fighter =>
  forceUser(id, 30, { weapon: 'blasterRifle', skillId: 'blaster', form: null, minion: true, forceSense: 0, vitality: 400, maxVitality: 400, band, group: 'g0', ...over });
const duel = (opps: Fighter[], seed: string): DuelState => startDuel(forceUser('a', 90), opps, seedRng(seed));

/** Every successful heavy Push on the first foe over a few seeds. */
function heavyPushes(opps: () => Fighter[], n = 40) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = resolveForceAction(duel(opps(), `b${i}`), { side: 'A', kind: 'push', level: 90, ci: 30, effort: 'heavy', forceOutput: 40 }, 0, REAL);
    if (r.record.success) out.push(r);
  }
  expect(out.length).toBeGreaterThan(5);
  return out;
}

describe('2. a thrown foe bowls into its group-mates', () => {
  it('picks up to two mates of its own group in its path: the band it flies through first, then beside where it stood', () => {
    const t = shooter('t', 'close');
    const foes = [t, shooter('s1', 'close'), shooter('n1', 'short'), shooter('n2', 'short'), shooter('far', 'medium'), shooter('other', 'short', { group: 'g1' }), shooter('gone', 'short', { out: true })];
    expect(bowledMates(t, 'close', foes, 2).map((f) => f.id)).toEqual(['n1', 'n2']);
    expect(bowledMates(t, 'close', foes, 3).map((f) => f.id)).toEqual(['n1', 'n2', 's1']);
    expect(bowledMates(t, 'close', [t, shooter('s1', 'close'), shooter('far', 'medium')], 2).map((f) => f.id)).toEqual(['s1']);
    // A lone foe (no group) bowls nobody.
    expect(bowledMates((({ group: _g, ...lone }) => lone)(t), 'close', foes, 2)).toEqual([]);
    expect(HEAVY_PUSH_BOWL.mates).toBe(2);
  });

  it('a heavy Push knocks down two group-mates in the path, severity 1 each (not the thrown foe\'s), and they lose the next attack', () => {
    const sev1 = hazardDamage('impact', 1).D;
    for (const r of heavyPushes(() => [shooter('t', 'close'), shooter('m1', 'short'), shooter('m2', 'close'), shooter('m3', 'medium')])) {
      const rec = r.record;
      expect(rec.bowled?.map((b) => b.targetId)).toEqual(['m1', 'm2']);
      for (const b of rec.bowled!) {
        expect(b.held).toBeNull();
        expect(b.damage!.D).toBeCloseTo(sev1, 9);
      }
      // The thrown foe at strength 90 lands at severity 3; the mates' impact is the floor.
      expect(rec.damage!.D).toBeGreaterThan(sev1);
      const note = r.state.log.find((x) => x.kind === 'force')!.notes.join(' ');
      expect(note).toMatch(/t bowls into m1 and m2: m1 .*knocked down \(loses the next attack\); m2 .*knocked down/);
      // The opponents' exchange during the Push: the thrown foe and both mates are down, so it goes to m3 (the one left standing).
      const during = r.state.log[r.state.log.length - 1]!;
      expect(during.duringForce).toBe(true);
      expect(during.targetId).toBe('m3');
      // Knock-downs end with the exchange they cost.
      expect(r.state.opponents.some((o) => o.knockedDown)).toBe(false);
    }
  });

  it('with every group-mate down, nobody attacks during the Push', () => {
    for (const r of heavyPushes(() => [shooter('t', 'close'), shooter('m1', 'short'), shooter('m2', 'close')])) {
      const during = r.state.log[r.state.log.length - 1]!;
      expect(during.notes.join(' ')).toMatch(/no blow or shot can land: .*knocked down \(no attack this exchange\)/);
      expect(r.state.a.vitality).toBe(r.state.a.maxVitality);
    }
  });

  it('a mate that resists the Push stays up: Force resistance against the Push\'s roll, or a barrier', () => {
    const wall: FighterDefense = { barrier: 80, bubble: 0, forceSense: 60, forceControl: 60, shield: { power: 'barrier', mode: 'self', strength: 80, left: 5, exchanges: 0 } };
    for (const r of heavyPushes(() => [shooter('t', 'close'), shooter('jedi', 'short', { forceResistance: 400 }), shooter('shield', 'close', { defense: wall })])) {
      const by = new Map(r.record.bowled!.map((b) => [b.targetId, b]));
      expect(by.get('jedi')!.held).toMatch(/^resists \(/);
      expect(by.get('jedi')!.damage).toBeNull();
      expect(by.get('shield')!.held).toBe('its barrier holds');
      expect(by.get('shield')!.damage).toBeNull();
      expect(r.state.opponents.find((o) => o.id === 'jedi')!.vitality).toBe(400);
    }
  });

  it('nothing changes against a lone foe, a foe of another group, or a standard Push', () => {
    for (const r of heavyPushes(() => [(({ group: _g, ...lone }) => lone)(shooter('t', 'close')), shooter('m1', 'short')])) expect(r.record.bowled).toBeUndefined();
    for (const r of heavyPushes(() => [shooter('t', 'close'), shooter('m1', 'short', { group: 'g1' })])) expect(r.record.bowled).toBeUndefined();
    let n = 0;
    for (let i = 0; i < 40; i++) {
      const r = resolveForceAction(duel([shooter('t', 'close'), shooter('m1', 'short')], `s${i}`), { side: 'A', kind: 'push', level: 90, ci: 30, effort: 'standard', forceOutput: 40 }, 0, REAL);
      if (!r.record.success) continue;
      n++;
      expect(r.record.bowled).toBeUndefined();
    }
    expect(n).toBeGreaterThan(5);
  });
});
