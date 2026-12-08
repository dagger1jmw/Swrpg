// m9-distances (Jared, 5 Dec 2026; D-721): range bands and terrain in personal fights. One block per item of the brief (A to H); the
// calibration (I) is the sweep's report. Fighters with no band play as before (the existing combat tests are that guard).
import { describe, expect, it } from 'vitest';
import { AREA_COST } from '../../src/data/forceTechniques';
import { WEAPON_BANDS } from '../../src/data/bands.config';
import { areaFoes, bandsLine, forceBandMod, forceReachWhy, moveBands, placeTerrain, setupBands, startingBand, terrainLine } from '../../src/engine/bands';
import { areaSeverity, forceContest, resolveForceAction, type ForceTarget } from '../../src/engine/combatForce';
import { currentTarget, fireAtPlayer, inCover, resolveExchange, startDuel, type DuelContext, type DuelState, type Fighter } from '../../src/engine/duel';
import { shieldIncoming, weaponPower, type FighterDefense } from '../../src/engine/forceDefense';
import { objectWithinReach, redirectOptions, runSequence } from '../../src/engine/sequence';
import { seedRng } from '../../src/engine/rng';
import { applyEvents } from '../../src/state/applyEvents';
import { REGISTRY } from '../../src/state/registry';
import { resolveTurn } from '../../src/turn/resolve';
import { describeCombat } from '../../src/turn/context';
import { moveFromWords, type CombatDraft } from '../../src/turn/combatTurn';
import { rangeIssues } from '../../src/turn/narrationCheck';
import { rangeLines } from '../../src/ui/duelPanel';
import { initiatePopulation, selectSkillPercentile, selectStanding } from '../../src/features/ranks/selectors';
import { percentileOf } from '../../src/features/ranks/rules';
import { selectHighestForm } from '../../src/features/ranks/selectors';
import { selectLevelExact } from '../../src/features/progression/selectors';
import { selectTrainingAge } from '../../src/features/character/selectors';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput } from '../../src/turn/testStart';
import { createMemoryStorage } from '../../src/persist/storage';
import { forceUser, REAL } from '../support/duelSim';
import { devCharacter } from '../support/fightHarness';
import { CLONE_WARS_DATE } from '../support/dates';
import type { CombatActionInput } from '../../src/turn/record';
import type { GameState } from '../../src/state/gameState';

const shooter = (id: string, band: NonNullable<Fighter['band']>, over: Partial<Fighter> = {}): Fighter => forceUser(id, 30, { weapon: 'blasterRifle', skillId: 'blaster', form: null, minion: true, forceSense: 0, vitality: 10, maxVitality: 10, band, ...over });
const blade = (id: string, band: NonNullable<Fighter['band']>, over: Partial<Fighter> = {}): Fighter => forceUser(id, 40, { band, ...over });
const duel = (a: Fighter, opps: Fighter[], seed = 's', over: Partial<DuelState> = {}): DuelState => ({ ...startDuel(a, opps, seedRng(seed)), ...over });
const ctxWith = (bandTerrain: DuelContext['bandTerrain']): DuelContext => ({ ...REAL, bandTerrain });
const PROFILE = { levelOf: () => 60, ciOf: () => 20, forceOutput: 40, trickLevel: 40 };

/** A fight begun through the real events (combatStarted, then the first turn), with its active duel. */
async function begin(base: GameState, ev: Record<string, unknown>, seed = 'b'): Promise<GameState> {
  const s0 = { ...base, meta: { ...base.meta, rngState: seedRng(seed) } };
  const s1 = applyEvents(REGISTRY, s0, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: ['flatFloor'], ...ev }], { source: 'ai' }).state;
  return resolveTurn(REGISTRY, s1, null, { beat: { action: 'narrate' } as CombatActionInput }).state;
}
const activeDuel = (s: GameState): DuelState => s.combat.active!.duel as DuelState;

describe('A. bands', () => {
  it('five bands relative to the player; a fighter with no band reads as engaged and is reached as before', () => {
    const a = forceUser('a', 50);
    const legacy = forceUser('b', 50);
    const d = duel(a, [legacy]);
    expect(currentTarget(d)!.band).toBeUndefined();
    // No band: the exchange has no movement line and no band term.
    const after = resolveExchange(d, REAL, 0);
    const rec = after.log[0]!;
    expect(rec.band).toBeUndefined();
    expect(rec.notes.join(' ')).not.toMatch(/closes|picks a way/);
  });
  it('a squad holds a band together and splits when its melee members advance', () => {
    const a = forceUser('a', 60);
    const d = duel(a, [shooter('s1', 'short'), shooter('s2', 'short'), blade('m1', 'short', { minion: true })]);
    const after = resolveExchange(d, REAL, 0);
    const band = (id: string): string => after.opponents.find((o) => o.id === id)!.band!;
    // The player closed on the target's group (short to close); the melee member closed again to blade reach; the shooters held.
    expect(band('s2')).toBe('close');
    expect(band('m1')).toBe('engaged');
  });
});

describe('B. movement', () => {
  it('melee foes close one band an exchange; shooters hold; a knocked-down foe does not move', () => {
    const r = moveBands({ weapon: 'blasterPistol' }, [blade('m', 'medium'), shooter('s', 'medium'), blade('k', 'short', { knockedDown: true })], 's', { kind: 'hold' }, undefined, {});
    expect(r.bands).toEqual({ m: 'short', s: 'medium', k: 'short' });
  });
  it('the player closes on a far target automatically when nobody is engaged and the weapon cannot reach; a shooter in range holds', () => {
    const melee = moveBands({ weapon: 'lightsaber' }, [shooter('s', 'short')], 's', { kind: 'auto' }, undefined, {});
    expect(melee.bands['s']).toBe('close');
    const gun = moveBands({ weapon: 'blasterPistol' }, [shooter('s', 'short')], 's', { kind: 'auto' }, undefined, {});
    expect(gun.bands['s']).toBe('short');
  });
  it('into blade reach comes only the target: the rest of its group stop a few steps off', () => {
    const r = moveBands({ weapon: 'lightsaber' }, [shooter('s1', 'close'), shooter('s2', 'close')], 's1', { kind: 'advance' }, undefined, {});
    expect(r.bands).toEqual({ s1: 'engaged', s2: 'close' });
  });
  it('leaving blade reach gives the engaged melee foe a free strike (the exchange is its strike)', () => {
    const r = moveBands({ weapon: 'blasterPistol' }, [blade('m', 'engaged')], 'm', { kind: 'retreat' }, undefined, {});
    expect(r.freeStrikeBy).toBe('m');
    // The foe spends its exchange on the strike: the player has gained a band.
    expect(r.bands['m']).toBe('close');
    const a = forceUser('a', 50, { weapon: 'blasterPistol', skillId: 'blaster', form: null });
    const after = resolveExchange(duel(a, [blade('m', 'engaged')]), REAL, 0, { move: { kind: 'retreat' } });
    expect(after.log[0]!.striker).toBe('B');
    expect(after.log[0]!.notes.join(' ')).toMatch(/free strike/);
  });
  it('Force Speed and Force Jump cover two bands; Jump clears difficult ground, which otherwise takes two exchanges a band', () => {
    const debris = placeTerrain(['debris']);
    const speed = moveBands({ weapon: 'lightsaber' }, [shooter('s', 'medium')], 's', { kind: 'advance', via: 'speed' }, undefined, {});
    expect(speed.bands['s']).toBe('close');
    const slow1 = moveBands({ weapon: 'lightsaber' }, [shooter('s', 'short')], 's', { kind: 'advance' }, debris, {});
    expect(slow1.bands['s']).toBe('short');
    expect(slow1.steps[0]!.picking).toBe(true);
    const slow2 = moveBands({ weapon: 'lightsaber' }, [shooter('s', 'short')], 's', { kind: 'advance' }, debris, slow1.progress);
    expect(slow2.bands['s']).toBe('close');
    const jump = moveBands({ weapon: 'lightsaber' }, [shooter('s', 'short')], 's', { kind: 'advance', via: 'jump' }, debris, {});
    expect(jump.bands['s']).toBe('engaged');
  });
  it('slippery ground risks a slip on a move (the tag\'s own hazard roll)', () => {
    const r = moveBands({ weapon: 'lightsaber' }, [shooter('s', 'short')], 's', { kind: 'advance', via: 'speed' }, placeTerrain(['slippery']), {});
    expect(r.steps.some((x) => x.id === 'pc' && x.slip?.id === 'slippery')).toBe(true);
    let slips = 0;
    for (let i = 0; i < 400; i++) {
      const after = resolveExchange(duel(forceUser('a', 50), [blade('m', 'medium')], `sl${i}`), ctxWith(placeTerrain(['slippery'])), 0, { move: { kind: 'advance', via: 'speed' } });
      if (after.log[0]!.notes.some((n) => /slipped while moving/.test(n))) slips++;
    }
    // 5% each for the player's move and the foe's (the tag's chance).
    expect(slips).toBeGreaterThan(15);
    expect(slips).toBeLessThan(80);
  });
  it('Push throws a band (a strong Push two), Pull drags one nearer, Repulse knocks every close foe back a band', () => {
    let pushed = false;
    let pulled = false;
    let repulsed = false;
    for (let i = 0; i < 40 && !(pushed && pulled && repulsed); i++) {
      const a = forceUser('a', 70);
      const p = resolveForceAction(duel(a, [shooter('t', 'close')], `p${i}`), { side: 'A', kind: 'push', level: 70, ci: 30, effort: 'heavy', forceOutput: 40 }, 0, REAL);
      if (p.record.success) {
        pushed = true;
        expect(p.state.opponents[0]!.band).toBe('medium');
      }
      const q = resolveForceAction(duel(a, [shooter('t', 'short')], `q${i}`), { side: 'A', kind: 'pull', level: 70, ci: 30, effort: 'standard', forceOutput: 40 }, 0, REAL);
      if (q.record.success) {
        pulled = true;
        expect(q.record.load).toBeGreaterThan(0);
        expect(q.state.log.find((r) => r.kind === 'force')!.notes.join(' ')).toMatch(/dragged in to close/);
      }
      const r = resolveForceAction(duel(a, [shooter('t', 'close'), shooter('u', 'close')], `r${i}`), { side: 'A', kind: 'push', level: 70, ci: 30, effort: 'standard', forceOutput: 40, appId: 'forceRepulse' }, 0, REAL);
      const hits = r.record.areaHits ?? [];
      for (const h of hits.filter((x) => x.success)) {
        repulsed = true;
        const before = r.state.log.find((x) => x.kind === 'force');
        expect(before).toBeDefined();
        expect(['short', 'medium']).toContain(r.state.opponents.find((o) => o.id === h.targetId)!.band);
      }
    }
    expect(pushed && pulled && repulsed).toBe(true);
  });
});

describe('C. weapons and powers by band', () => {
  it('blades reach only engaged; pistols -2 at medium and none at long; rifles -2 at long; a shooter in melee -2', () => {
    for (const w of ['lightsaber', 'melee', 'unarmed'] as const) expect(Object.entries(WEAPON_BANDS[w]).filter(([, v]) => v !== null).map(([b]) => b)).toEqual(['engaged']);
    expect(WEAPON_BANDS.blasterPistol).toEqual({ engaged: -2, close: 0, short: 0, medium: -2, long: null });
    expect(WEAPON_BANDS.blasterRifle).toMatchObject({ engaged: -2, short: 0, medium: 0, long: -2 });
  });
  it('the roll names the band term: a trooper at medium with a pistol fires at "medium range -2"; one in blade reach "firing in melee -2"', () => {
    const a = forceUser('a', 50);
    const far = resolveExchange(duel(a, [shooter('t', 'medium', { weapon: 'blasterPistol' })]), REAL, 0, { move: { kind: 'hold' } });
    expect(far.log[0]!.rollB!.modifiers).toContainEqual({ source: 'medium range', value: -2 });
    const near = resolveExchange(duel(a, [shooter('t', 'engaged')]), REAL, 0);
    expect(near.log[0]!.rollB!.modifiers).toContainEqual({ source: 'firing in melee', value: -2 });
  });
  it('a lightsaber cannot strike a foe at range: the track holds at the strike until the blade reaches', () => {
    const a = forceUser('a', 80);
    const after = resolveExchange(duel(a, [shooter('t', 'medium', { weapon: 'blasterPistol' })], 's', { advantage: 3 }), REAL, 0, { move: { kind: 'hold' } });
    expect(after.log[0]!.striker).toBeNull();
    expect(after.advantage).toBeLessThanOrEqual(3);
  });
  it('a pistol at long range cannot fire: it closes to medium and fires at -2 in the same exchange', () => {
    const a = forceUser('a', 50);
    const after = resolveExchange(duel(a, [shooter('t', 'long', { weapon: 'blasterPistol' })]), REAL, 0, { move: { kind: 'hold' } });
    expect(after.opponents[0]!.band).toBe('medium');
    expect(after.log[0]!.rollB!.modifiers).toContainEqual({ source: 'medium range', value: -2 });
  });
  it('nobody in reach either way: a closing exchange with no rolls, the track held', () => {
    const a = forceUser('a', 50);
    const after = resolveExchange(duel(a, [blade('m', 'medium')], 's', { advantage: 2 }), REAL, 0, { move: { kind: 'hold' } });
    expect(after.log[0]!.rollA).toBeNull();
    expect(after.log[0]!.notes.join(' ')).toMatch(/no blow or shot can land: m is at short range/);
    expect(after.advantage).toBe(2);
    expect(after.opponents[0]!.band).toBe('short');
  });
  it('Force reach: Push, Pull and grip full to short, -2 at medium, none at long; choke, lightning and mind tricks close and short only; the saber throw -2 at medium', () => {
    expect([forceBandMod('push', undefined, 'short'), forceBandMod('push', undefined, 'medium'), forceBandMod('push', undefined, 'long')]).toEqual([0, -2, null]);
    expect([forceBandMod('choke', undefined, 'short'), forceBandMod('choke', undefined, 'medium')]).toEqual([0, null]);
    expect(forceBandMod('choke', 'forceCrush', 'medium')).toBe(-2);
    expect([forceBandMod('lightning', undefined, 'short'), forceBandMod('mindTrick', undefined, 'medium')]).toEqual([0, null]);
    expect(forceBandMod('saberThrow', undefined, 'medium')).toBe(-2);
    expect(forceReachWhy('choke', undefined, { name: 'Trooper', band: 'medium' }, 'Force choke')).toMatch(/out of reach: Trooper is at medium range; Force choke reaches close and short range/);
  });
  it('a Force action out of reach is dropped with its reason: no roll and no load', () => {
    const a = forceUser('a', 60);
    const r = runSequence({ duel: duel(a, [shooter('t', 'medium')]), patternUses: {}, objects: {} }, REAL, 0, [{ kind: 'forceAction', action: 'choke' }], 1, {}, PROFILE);
    expect(r.results[0]!.status).toBe('dropped');
    expect(r.results[0]!.note).toMatch(/out of reach/);
    expect(r.state.duel.log).toHaveLength(0);
    const direct = resolveForceAction(duel(a, [shooter('t', 'long')]), { side: 'A', kind: 'push', level: 60, ci: 30, effort: 'standard', forceOutput: 40 }, 0, REAL);
    expect(direct.record.outcome).toBe('outOfRange');
    expect(direct.record.load).toBe(0);
    expect(direct.record.user).toBeNull();
  });
  it('a Push at medium takes "medium range -2" on its roll', () => {
    const a = forceUser('a', 60);
    for (let i = 0; i < 10; i++) {
      const r = resolveForceAction(duel(a, [shooter('t', 'medium')], `m${i}`), { side: 'A', kind: 'push', level: 60, ci: 30, effort: 'standard', forceOutput: 40 }, 0, REAL);
      if (r.record.user) {
        expect(r.record.user.modifiers).toContainEqual({ source: 'medium range', value: -2 });
        return;
      }
    }
    throw new Error('no Push was rolled');
  });
  it('area shapes: a Wave hits engaged and close in front (not a flanker); Repulse all round; Destruction reaches short; chain lightning jumps within close', () => {
    const t = shooter('t', 'engaged');
    const foes = [t, shooter('c', 'close'), shooter('f', 'close', { flank: true }), shooter('s', 'short'), shooter('m', 'medium')];
    expect(areaFoes('forceWave', t, foes).map((f) => f.id)).toEqual(['t', 'c']);
    expect(areaFoes('forceRepulse', t, foes).map((f) => f.id)).toEqual(['t', 'c', 'f']);
    expect(areaFoes('forceDestruction', t, foes).map((f) => f.id)).toEqual(['t', 'c', 's']);
    // Chain: from the target, every foe within a band of one already struck, any distance along the chain.
    expect(areaFoes('chainLightning', shooter('x', 'short'), [shooter('x', 'short'), shooter('y', 'medium'), shooter('z', 'long')]).map((f) => f.id)).toEqual(['x', 'y', 'z']);
    expect(areaFoes('chainLightning', shooter('x', 'medium'), [shooter('x', 'medium')])).toEqual([]);
  });
  it('the fire on the player counts every shooter who can fire at them, at any band; not one out of reach or knocked down (D-740)', () => {
    const a = forceUser('a', 60);
    const opps = [shooter('a1', 'short'), shooter('a2', 'medium'), shooter('a3', 'long'), shooter('p1', 'long', { weapon: 'blasterPistol' }), shooter('k1', 'short', { knockedDown: true })];
    expect(fireAtPlayer(duel(a, opps), { sparring: null, situations: [], footing: 0, dyingRiskStakes: true }).shots).toBe(3);
  });
  it('a raised barrier faces one way: a flanking attack passes it; a bubble covers all round', () => {
    const def: FighterDefense = { barrier: 80, bubble: 80, forceSense: 60, forceControl: 60, shield: { power: 'barrier', mode: 'self', strength: 80, left: 5, exchanges: 0 } };
    const holder = { name: 'Jedi', defense: def, meters: { f: 0 }, caps: { f: 6 } };
    const bolt = { side: 'A' as const, fighterId: 'pc', threat: 'blaster' as const, power: weaponPower('blasterRifle'), label: 'blaster', weapon: 'blasterRifle' as const, surprised: false, precogFired: false, actingWithForce: false, overflow: false };
    expect(shieldIncoming(holder, seedRng('f'), bolt).outcome).toBe('held');
    expect(shieldIncoming(holder, seedRng('f'), { ...bolt, fromFlank: true }).outcome).toBe('none');
    const bubble = { ...holder, defense: { ...def, shield: { power: 'bubble' as const, mode: 'self' as const, strength: 80, left: 5, exchanges: 0 } } };
    expect(shieldIncoming(bubble, seedRng('f'), { ...bolt, fromFlank: true }).outcome).toBe('held');
  });
  it('a redirect aims at the nearest shooter who can fire', () => {
    const a = forceUser('a', 60);
    const d = duel(a, [blade('m', 'engaged'), shooter('far', 'medium'), shooter('near', 'close'), shooter('out', 'long', { weapon: 'blasterPistol' })]);
    expect(redirectOptions(d).shooters.map((x) => x.id)).toEqual(['near', 'far']);
  });
});

describe('D. area applications knock a group down', () => {
  it('each foe a wave beats is knocked down: it loses its next attack (no strike, no numbers) and the knock-down ends with that exchange', () => {
    let checked = false;
    for (let i = 0; i < 60 && !checked; i++) {
      const a = forceUser('a', 70);
      const opps = [shooter('t', 'engaged'), shooter('u', 'close'), shooter('v', 'close')];
      const r = resolveForceAction(duel(a, opps, `w${i}`), { side: 'A', kind: 'push', level: 70, ci: 30, effort: 'standard', forceOutput: 40, appId: 'forceWave' }, 0, REAL);
      const down = (r.record.areaHits ?? []).filter((h) => h.success).map((h) => h.targetId);
      if (down.length < 2) continue;
      checked = true;
      const during = r.state.log[r.state.log.length - 1]!;
      expect(during.duringForce).toBe(true);
      // The foes knocked down added no numbers to the opponents' exchange during the wave.
      const numbers = during.rollB?.modifiers.find((m) => m.source === 'numbers')?.value ?? 0;
      expect(numbers).toBeLessThanOrEqual(3 - down.filter((id) => id !== during.targetId).length);
      expect(r.state.opponents.every((o) => !o.knockedDown)).toBe(true);
      expect(r.state.log.find((x) => x.kind === 'force')!.notes.join(' ')).toMatch(/knocked down \(they lose their next attack\)/);
    }
    expect(checked).toBe(true);
  });
  it('the impact grows with strength: severity 2 from 50, 3 from 80; the application\'s own as the floor', () => {
    expect([areaSeverity(1, 40), areaSeverity(1, 50), areaSeverity(1, 79), areaSeverity(1, 80), areaSeverity(2, 30)]).toEqual([1, 2, 2, 3, 2]);
  });
  it('the cost per extra foe is 0.15', () => {
    expect(AREA_COST.perFoe).toBe(0.15);
    const a = forceUser('a', 70);
    const one = resolveForceAction(duel(a, [shooter('t', 'engaged')], 'c'), { side: 'A', kind: 'push', level: 70, ci: 30, effort: 'standard', forceOutput: 40, appId: 'forceWave' }, 0, REAL).record.load;
    const three = resolveForceAction(duel(a, [shooter('t', 'engaged'), shooter('u', 'close'), shooter('v', 'close')], 'c'), { side: 'A', kind: 'push', level: 70, ci: 30, effort: 'standard', forceOutput: 40, appId: 'forceWave' }, 0, REAL).record.load;
    expect(three / one).toBeCloseTo(1.3, 6);
  });
});

describe('E. terrain in bands', () => {
  it('placed from the narrator\'s words, else each tag\'s default (crates close, cover close and short, a height at medium, debris across)', () => {
    expect(placeTerrain(['crates', 'cover', 'highGround', 'debris'])).toEqual({ engaged: ['debris'], close: ['crates', 'cover', 'debris'], short: ['cover', 'debris'], medium: ['highGround', 'debris'], long: ['debris'] });
    const t = placeTerrain(['crates', 'ledge', 'debris'], 'crates at short; a catwalk at long; debris everywhere');
    expect(t.short).toContain('crates');
    expect(t.close ?? []).not.toContain('crates');
    expect(t.long).toContain('ledge');
    expect(t.engaged).toContain('debris');
    expect(terrainLine(t)).toMatch(/every band: debris/);
  });
  it('cover at a band: a shooter who starts behind it defends +2 against ranged fire and is covered against lightning and throws, until closed with, moved or the cover is broken', async () => {
    const base = await devCharacter('knight', 50, CLONE_WARS_DATE);
    const s = await begin(base, { minionGroups: [{ kind: 'trooper', count: 3 }], terrainTags: ['cover'], ranges: 'troopers at short in cover' });
    const d = activeDuel(s);
    const ctx = s.combat.active!.ctx as DuelContext;
    expect(d.opponents.every((o) => o.coverBand === 'short')).toBe(true);
    const far = d.opponents.find((o) => o.band !== 'engaged')!;
    expect(inCover(far, false, ctx, d)).toBe(true);
    expect(inCover({ ...far, band: 'engaged' }, false, ctx, d)).toBe(false);
    expect(inCover(far, false, ctx, { coverBroken: ['short'] })).toBe(false);
  });
  it('a Force throw at a foe in cover is stopped by it and smashes it', () => {
    const t = shooter('t', 'short', { coverBand: 'short' });
    const ctx = ctxWith(placeTerrain(['cover']));
    for (let i = 0; i < 40; i++) {
      const r = resolveForceAction(duel(forceUser('a', 70), [t], `c${i}`), { side: 'A', kind: 'throw', level: 70, ci: 30, effort: 'standard', forceOutput: 40, objectSize: 'medium', objectTag: 'debris' }, 0, ctx);
      if (r.record.outcome !== 'cover') continue;
      expect(r.state.coverBroken).toEqual(['short']);
      expect(r.state.log.find((x) => x.kind === 'force')!.notes.join(' ')).toMatch(/the cover at short range is smashed/);
      return;
    }
    throw new Error('no throw reached the cover');
  });
  it('lightning is blocked by the cover (D-192), by band', () => {
    const tgt: ForceTarget = { name: 'T', willpower: 30, agility: 30, forceResistance: 0, traits: [], bodySize: 'humanoid', inCover: true, canReact: true, saberLevel: 0 };
    for (let i = 0; i < 20; i++) {
      const [c] = forceContest(seedRng(`l${i}`), { kind: 'lightning', group: 'avoidable', level: 90, modifiers: [], target: tgt, negated: false });
      if (c.user && c.outcome !== 'natural1' && c.outcome !== 'skillTooLow') {
        expect(c.outcome).toBe('cover');
        return;
      }
    }
  });
  it('a position belongs to a band: the take-position maneuver finds nothing within reach when the heights are farther off', () => {
    const a = { ...forceUser('a', 80), pendingManeuver: 'position' as const };
    const ctx = ctxWith(placeTerrain(['highGround']));
    for (let i = 0; i < 40; i++) {
      const after = resolveExchange(duel(a, [blade('b', 'engaged', { level: 20 })], `pos${i}`, { advantage: 3 }), ctx, 0);
      if (!after.log[0]!.maneuver) continue;
      expect(after.a.position).toBe(0);
      expect(after.log[0]!.notes.join(' ')).toMatch(/no position within reach/);
      return;
    }
    throw new Error('no maneuver landed');
  });
  it('a shooter that starts on a height holds it; a Jump onto a height within reach takes it', async () => {
    const base = await devCharacter('knight', 50, CLONE_WARS_DATE);
    const s = await begin(base, { minionGroups: [{ kind: 'trooper', count: 2 }], terrainTags: ['ledge'], ranges: 'troopers on the catwalk at medium' });
    expect(activeDuel(s).opponents.every((o) => o.band === 'medium' && o.position === 2)).toBe(true);
    const ctx = ctxWith(placeTerrain(['ledge'], 'a catwalk at short'));
    const after = resolveExchange(duel(forceUser('a', 60), [blade('b', 'medium')]), ctx, 0, { move: { kind: 'hold', via: 'jump', onto: true } });
    expect(after.a.position).toBe(2);
    expect(after.a.meters.f).toBeGreaterThan(0);
  });
  it('a Force throw takes from close or short: objects lying farther off are out of reach', () => {
    const ctx = ctxWith(placeTerrain(['machinery'], 'heavy machinery at long'));
    expect(objectWithinReach(ctx, 'machinery')).toBe(false);
    expect(objectWithinReach(ctxWith(placeTerrain(['crates'])), 'crates')).toBe(true);
    // A place's own furniture, never placed, is at hand.
    expect(objectWithinReach(ctx, 'furniture')).toBe(true);
    const r = runSequence({ duel: duel(forceUser('a', 60), [blade('b', 'close')]), patternUses: {}, objects: { machinery: 2 } }, ctx, 0, [{ kind: 'forceAction', action: 'throw' }], 1, { machinery: 'large' }, PROFILE);
    expect(r.results[0]!.note).toMatch(/nothing to throw within reach/);
  });
});

describe('F. display and narration', () => {
  const draft = (over: Partial<CombatDraft>): CombatDraft => ({ fightId: 'f', started: false, records: [], narrate: [], beat: null, quiet: false, quietLine: null, ended: null, session: null, advantage: 0, fighters: [{ id: 'pc', name: 'Jared', vitality: 60, maxVitality: 60, status: 'Unhurt', out: false, engagedElsewhere: false, minion: false, weapon: 'lightsaber', form: 'soresu', lostParts: [] }, { id: 'v', name: 'Darth Vexis', vitality: 60, maxVitality: 60, status: 'Unhurt', out: false, engagedElsewhere: false, minion: false, weapon: 'lightsaber', form: 'djemSo', lostParts: [], band: 'short' }, { id: 't1', name: 'Line trooper 1', vitality: 10, maxVitality: 10, status: 'Unhurt', out: false, engagedElsewhere: false, minion: true, weapon: 'blasterPistol', form: null, lostParts: [], band: 'long' }], notes: [], ...over });
  it('the Tactics card shows each foe\'s band and cover, and the terrain by band', () => {
    const t1 = shooter('t1', 'short', { name: 'Line trooper 1', coverBand: 'short' });
    const t2 = shooter('t2', 'short', { name: 'Line trooper 2', coverBand: 'short' });
    const sith = blade('sith', 'close', { name: 'Darth Vexis' });
    const d = duel(forceUser('a', 50), [t1, t2, sith]);
    const lines = rangeLines(d, ctxWith(placeTerrain(['cover', 'crates'])));
    expect(lines[0]).toBe('Foes: 2 Line troopers at short range, in cover; Darth Vexis at close');
    expect(lines.join(' | ')).toMatch(/Terrain: close: cover, crates and containers; short range: cover/);
    expect(bandsLine([sith], () => false)).toBe('Darth Vexis at close');
  });
  it('the narrator\'s block gives the bands, the terrain and the rule (blades only engaged)', () => {
    const lines = describeCombat(draft({ bands: 'Darth Vexis at short range; Line trooper 1 at long range', terrainBands: 'close: crates and containers' })).join('\n');
    expect(lines).toMatch(/Distances from Jared .*: Darth Vexis at short range; Line trooper 1 at long range\. Blades, blows and grapples only with a foe engaged/);
    expect(lines).toMatch(/Terrain by band: close: crates and containers\./);
  });
  it('the check flags melee contact with a foe never engaged, and a shot from out of range; it leaves the closing in and an engaged foe alone', () => {
    const c = draft({});
    expect(rangeIssues('Jared slashes at Darth Vexis, blades locking.', c).map((x) => x.kind)).toEqual(['rangeWrong']);
    expect(rangeIssues('Line trooper 1 fires a bolt at Jared.', c).map((x) => x.kind)).toEqual(['rangeWrong']);
    expect(rangeIssues('Jared closes toward Darth Vexis across the hall.', c)).toEqual([]);
    expect(rangeIssues('Jared tries to reach Darth Vexis.', c)).toEqual([]);
    const engagedNow = draft({ fighters: [c.fighters[0]!, { ...c.fighters[1]!, band: 'engaged' }] });
    expect(rangeIssues('Jared slashes at Darth Vexis, blades locking.', engagedNow)).toEqual([]);
  });
  it('typed movement words: back off, Force Speed, a leap onto a height; an advance with a blow named stays a strike', () => {
    expect(moveFromWords('I fall back behind the crates')).toEqual({ action: 'move', move: 'retreat', via: 'run' });
    expect(moveFromWords('I close the distance with Force speed')).toEqual({ action: 'move', move: 'advance', via: 'speed' });
    expect(moveFromWords('I leap onto the catwalk')).toEqual({ action: 'move', move: 'hold', via: 'jump', onto: true });
    expect(moveFromWords('I charge in and cut him down')).toBeNull();
    expect(moveFromWords('I leap aside')).toBeNull();
  });
});

describe('G. starting bands', () => {
  it('a duel starts at close, a squad at short; an ambush sprung on the player at close; the setup\'s words win', async () => {
    expect(startingBand({ minion: false }, { surprise: null })).toBe('close');
    expect(startingBand({ minion: true }, { surprise: null })).toBe('short');
    expect(startingBand({ minion: true }, { surprise: 'B' })).toBe('close');
    expect(startingBand({ minion: true }, { surprise: null, placed: 'long' })).toBe('long');
    const placed = setupBands('the troopers at medium; Vexis behind you, close', [{ id: 't', name: 'Line trooper 1', kind: 'trooper' }, { id: 'v', name: 'Darth Vexis', kind: null }]);
    expect(placed.bands).toEqual({ t: 'medium', v: 'close' });
    expect([...placed.flank]).toEqual(['v']);
    const base = await devCharacter('knight', 50, CLONE_WARS_DATE);
    const squad = await begin(base, { minionGroups: [{ kind: 'trooper', count: 3 }] });
    expect(activeDuel(squad).opponents.map((o) => o.band)).toEqual(['short', 'short', 'short']);
    expect(squad.combat.active!.ctx.bandTerrain).toEqual({ engaged: ['flatFloor'], close: ['flatFloor'], short: ['flatFloor'], medium: ['flatFloor'], long: ['flatFloor'] });
  });
});

describe('H. standing rulings', () => {
  it('a created Knight starts at 30, a Master at 50 (the assumed standing of a life before play), not the bare formula', async () => {
    const k = await devCharacter('knight', 30);
    const m = await devCharacter('master', 50);
    // The prior is measured against a 100-member sample at creation, the standing against the full population: within 2.
    expect(Math.abs(selectStanding(k) - 30)).toBeLessThan(2);
    expect(Math.abs(selectStanding(m) - 50)).toBeLessThan(2);
    expect(k.ranks.priorStanding).toBeGreaterThan(20);
    // A created Padawan brings none.
    expect((await devCharacter('padawan', 16)).ranks.priorStanding).toBeUndefined();
    // Three campaigns created, each building a standing population: about 2.4 s alone, over 5 s under the full suite's load.
  }, 30_000);
  it('a Padawan Consular is measured among Consular Padawans', async () => {
    const input = testStartInput({ name: 'Consular', rank: 'padawan', age: 16, startDate: CLONE_WARS_DATE, startSecond: DEFAULT_START_SECOND, archetype: 'jediConsular' });
    const s = (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: 'h-cons', branchId: 'b' }, 'consular')).state;
    const composite = (selectHighestForm(s) + selectLevelExact(s, 'forceControl') + selectLevelExact(s, 'forceSense')) / 3;
    const pop = initiatePopulation(s.meta.campaignId, selectTrainingAge(s), 200, 'padawan', s.clock.now.day, 'jediConsular');
    expect(selectSkillPercentile(s, 200)).toBe(percentileOf(composite, pop));
  });
});
