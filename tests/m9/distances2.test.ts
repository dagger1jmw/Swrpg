// m9-distances2 (Jared, 5 Dec 2026; D-722): a strong Push's foe lands hard, and the last step into blade reach is exempt from difficult
// ground. One block per item of the brief; the calibration is the sweep's report.
import { describe, expect, it } from 'vitest';
import { moveBands, obstacleInPath, placeTerrain } from '../../src/engine/bands';
import { landingSeverity, resolveForceAction } from '../../src/engine/combatForce';
import { reachesPlayer, startDuel, type DuelContext, type DuelState, type Fighter } from '../../src/engine/duel';
import { seedRng } from '../../src/engine/rng';
import { forceUser, REAL } from '../support/duelSim';

const shooter = (id: string, band: NonNullable<Fighter['band']>, over: Partial<Fighter> = {}): Fighter => forceUser(id, 30, { weapon: 'blasterRifle', skillId: 'blaster', form: null, minion: true, forceSense: 0, vitality: 10, maxVitality: 10, band, ...over });
const duelist = (id: string, band: NonNullable<Fighter['band']>): Fighter => forceUser(id, 30, { band, vitality: 400, maxVitality: 400 });
const duel = (a: Fighter, opps: Fighter[], seed = 's'): DuelState => startDuel(a, opps, seedRng(seed));
const ctxWith = (bandTerrain: DuelContext['bandTerrain']): DuelContext => ({ ...REAL, bandTerrain });

/** The first successful Push of `effort` over a few seeds. */
function firstPush(target: Fighter, effort: 'standard' | 'heavy', ctx: DuelContext, level = 70) {
  for (let i = 0; i < 60; i++) {
    const r = resolveForceAction(duel(forceUser('a', level), [target], `h${i}`), { side: 'A', kind: 'push', level, ci: 30, effort, forceOutput: 40 }, 0, ctx);
    if (r.record.success) return r;
  }
  throw new Error('no Push landed in 60 seeds');
}

describe('1. a strong Push\'s foe lands hard', () => {
  it('impact severity grows with strength as a wave\'s (2 from 50, 3 from 80); an obstacle in the path adds one, at most 3', () => {
    expect(landingSeverity(30, false)).toBe(1);
    expect(landingSeverity(50, false)).toBe(2);
    expect(landingSeverity(80, false)).toBe(3);
    expect(landingSeverity(30, true)).toBe(2);
    expect(landingSeverity(50, true)).toBe(3);
    expect(landingSeverity(90, true)).toBe(3);
  });
  it('a heavy Push keeps its two bands, knocks the foe down and harms it; a standard Push does neither', () => {
    const heavy = firstPush(duelist('t', 'close'), 'heavy', REAL);
    const t = heavy.state.opponents[0]!;
    expect(t.band).toBe('medium');
    expect(heavy.record.damage).not.toBeNull();
    expect(t.vitality).toBeLessThan(400);
    expect(heavy.state.log.find((r) => r.kind === 'force')!.notes.join(' ')).toMatch(/lands hard, .*knocked down \(loses the next attack\)/);
    const standard = firstPush(duelist('t', 'close'), 'standard', REAL);
    expect(standard.state.log.find((r) => r.kind === 'force')!.notes.join(' ')).toMatch(/thrown back to short range$/);
    expect(standard.state.opponents[0]!.knockedDown).toBeUndefined();
    expect(standard.record.damage).toBeNull();
  });
  it('the thrown foe strikes an obstacle in its path (machinery, a wall, a ledge\'s edge), not one at the band it stood in', () => {
    expect(obstacleInPath(placeTerrain(['machinery'], 'heavy machinery at short'), 'close', 'medium')?.id).toBe('machinery');
    expect(obstacleInPath(placeTerrain(['ledge']), 'close', 'medium')?.id).toBe('ledge');
    expect(obstacleInPath(placeTerrain(['confined']), 'close', 'medium')?.id).toBe('confined');
    expect(obstacleInPath(placeTerrain(['machinery'], 'heavy machinery at close'), 'close', 'medium')).toBeNull();
    expect(obstacleInPath(placeTerrain(['debris']), 'close', 'medium')).toBeNull();
    const hit = firstPush(duelist('t', 'close'), 'heavy', ctxWith(placeTerrain(['machinery'], 'heavy machinery at short')));
    expect(hit.state.log.find((r) => r.kind === 'force')!.notes.join(' ')).toMatch(/lands hard against the heavy machinery/);
  });
  it('a shooter thrown away loses its next attack (the exchange the opponents take during the Push) instead of firing freely', () => {
    let n = 0;
    for (let i = 0; i < 40; i++) {
      const r = resolveForceAction(duel(forceUser('a', 70), [shooter('t', 'close', { vitality: 400, maxVitality: 400 })], `f${i}`), { side: 'A', kind: 'push', level: 70, ci: 30, effort: 'heavy', forceOutput: 40 }, 0, REAL);
      if (!r.record.success) continue;
      n++;
      const after = r.state.log.slice(r.state.log.findIndex((x) => x.kind === 'force') + 1);
      // A rifle reaches medium, but the knocked-down shooter makes no attack; the knock-down ends with the exchange it cost.
      expect(after).toHaveLength(1);
      expect(after[0]!.notes.join(' ')).toMatch(/no blow or shot can land: t is at medium range, knocked down/);
      expect(r.state.a.vitality).toBe(r.state.a.maxVitality);
      expect(r.state.opponents[0]!.knockedDown).toBeUndefined();
    }
    expect(n).toBeGreaterThan(10);
  });
  it('a knocked-down foe does not reach the player', () => {
    expect(reachesPlayer({ ...shooter('t', 'short'), knockedDown: true })).toBe(false);
  });
});

describe('2. difficult ground: the last step into blade reach is exempt', () => {
  const debris = placeTerrain(['debris']);
  it('the player steps from close into blade reach in one exchange; short to close still takes two', () => {
    const last = moveBands({ weapon: 'lightsaber' }, [shooter('s', 'close')], 's', { kind: 'advance' }, debris, {});
    expect(last.bands['s']).toBe('engaged');
    expect(last.steps[0]!.picking).toBeUndefined();
    const far = moveBands({ weapon: 'lightsaber' }, [shooter('s', 'short')], 's', { kind: 'advance' }, debris, {});
    expect(far.bands['s']).toBe('short');
    expect(far.steps[0]!.picking).toBe(true);
  });
  it('a melee foe closes from close into blade reach in one exchange; from short it picks its way for two', () => {
    const blade = (id: string, band: NonNullable<Fighter['band']>): Fighter => forceUser(id, 40, { band });
    const near = moveBands({ weapon: 'lightsaber' }, [blade('m', 'close')], 'm', { kind: 'hold' }, debris, {});
    expect(near.bands['m']).toBe('engaged');
    const far1 = moveBands({ weapon: 'lightsaber' }, [blade('m', 'short')], 'm', { kind: 'hold' }, debris, {});
    expect(far1.bands['m']).toBe('short');
    const far2 = moveBands({ weapon: 'lightsaber' }, [blade('m', 'short')], 'm', { kind: 'hold' }, debris, far1.progress);
    expect(far2.bands['m']).toBe('close');
  });
});
