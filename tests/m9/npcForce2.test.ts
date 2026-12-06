// m9-npc-force2 (Jared, 5 Dec 2026; D-725): the player's rank floor on CI (item 1), NPC reliance by archetype (item 2), and CI by opponent
// type: two tracks per combat Force ability, the far-below rule, fading by fights and the faster regrowth (item 7).
import { describe, expect, it } from 'vitest';
import { CI_TRACK } from '../../src/data/progression.config';
import { NPC_RELIANCE, NPC_RELIANCE_TRAINEE } from '../../src/data/npcForce.config';
import { RANK_CI } from '../../src/data/combat.config';
import { ciAbilityAt, ciFightCounts, ciTrackAt, ciTrackNow, ciTrackOf, gainCI, gainCITrack, idleCITrack } from '../../src/engine/appliedExperience';
import { ciTargetOf, forceActionOnly } from '../../src/engine/combatForce';
import { startDuel } from '../../src/engine/duel';
import { seedRng } from '../../src/engine/rng';
import { absDayFromDate } from '../../src/engine/calendar';
import { migrateProgressionV8, type ProgressionSlice } from '../../src/features/progression/progression';
import { selectCI, selectCIEarned, selectDisciplineViews } from '../../src/features/progression/selectors';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { xpForLevel } from '../../src/engine/curve';
import { devCharacter, PATTERNS, runFight } from '../support/fightHarness';
import { forceUser, REAL } from '../support/duelSim';
import { TEST_YEAR } from '../support/dates';

const START = absDayFromDate({ year: TEST_YEAR, month: 1, day: 1 });
const fresh = (rank: string, startingCI: Record<string, { CI: number; ciSpar: number }> = {}): GameState =>
  createInitialState<GameState>(REGISTRY, {
    campaignId: 'c1',
    branchId: 'b1',
    seed: 's',
    start: { day: START, second: 7 * 3600 },
    character: { name: 'Kael', birthDay: START - 30 * 368, path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    startingXp: { soresu: xpForLevel(40), forcePush: xpForLevel(50) },
    startingCI,
    rank,
  });
const fight = (x: { stakes?: string; uses?: { abilityId: string; gap: number; track?: 'force' | 'other' }[]; foes?: { force: boolean; other: boolean } }) => ({
  type: 'fightResolved',
  stakes: x.stakes ?? 'serious',
  outcome: 'won',
  exchanges: [{ skillId: 'soresu', gap: 0 }],
  forceUses: x.uses ?? [],
  ...(x.foes ? { foes: x.foes } : {}),
  opponentGap: 0,
});
const apply = (s: GameState, events: unknown[]): GameState => applyEvents(REGISTRY, s, events as never, { source: 'engine' }).state;

describe('item 1: the player carries the rank baseline NPCs carry, as a floor', () => {
  it('Padawan 10, Knight and Master 20, Initiate 0: CI = max(floor, earned) on both tracks', () => {
    for (const rank of ['initiate', 'padawan', 'knight', 'master'] as const) {
      const s = fresh(rank);
      expect(selectCI(s, 'forcePush', 'force'), rank).toBe(RANK_CI[rank]);
      expect(selectCI(s, 'forcePush', 'other'), rank).toBe(RANK_CI[rank]);
      expect(selectCIEarned(s, 'forcePush', 'force')).toBe(0);
    }
    // Earned above the floor counts as earned; the floor does not stack on it.
    const s = fresh('knight', { forcePush: { CI: 27, ciSpar: 0 } });
    expect(selectCI(s, 'forcePush', 'force')).toBe(27);
  });
  it('gains go to the earned value, not on top of the floor (as the Charisma and Intelligence floors, D-713)', () => {
    let s = fresh('knight');
    s = apply(s, [fight({ stakes: 'lethal', uses: [{ abilityId: 'forcePush', gap: 0, track: 'force' }], foes: { force: true, other: false } })]);
    expect(selectCIEarned(s, 'forcePush', 'force')).toBeCloseTo(2, 6);
    expect(selectCI(s, 'forcePush', 'force')).toBe(20);
  });
  it('a Knight made by normal creation in peacetime (no war years) fights at CI 20, not 0', async () => {
    const s = await devCharacter('knight', 30);
    expect(selectCI(s, 'forcePush', 'force')).toBeGreaterThanOrEqual(20);
  });
});

describe('item 2: base reliance by archetype', () => {
  it('Inquisitor > Warrior and Consular > Sentinel > Guardian, trainees low', () => {
    expect(NPC_RELIANCE['sithInquisitor']!).toBeGreaterThan(NPC_RELIANCE['sithWarrior']!);
    expect(NPC_RELIANCE['sithWarrior']!).toBeGreaterThan(NPC_RELIANCE['jediSentinel']!);
    expect(NPC_RELIANCE['jediConsular']!).toBeGreaterThan(NPC_RELIANCE['jediSentinel']!);
    expect(NPC_RELIANCE['jediSentinel']!).toBeGreaterThan(NPC_RELIANCE['jediGuardian']!);
    expect(NPC_RELIANCE['jediGuardian']!).toBeGreaterThanOrEqual(NPC_RELIANCE_TRAINEE);
  });
});

describe('item 7: two CI tracks, fading by fights', () => {
  it('a use counts toward its target\'s track; a Force user far below counts as everyone else (Yoda disarming Ventress)', () => {
    expect(ciTrackOf(60, null)).toBe('other');
    expect(ciTrackOf(60, { forceUser: false, defence: 0 })).toBe('other');
    expect(ciTrackOf(60, { forceUser: true, defence: 60 - CI_TRACK.farBelow + 1 })).toBe('force');
    expect(ciTrackOf(60, { forceUser: true, defence: 60 - CI_TRACK.farBelow })).toBe('other');
    // The best defence: resistance, barrier or the target's own strength in the power.
    const f = forceUser('t', 30, { forceResistance: 20, defense: { barrier: 45, bubble: 0, forceSense: 20, forceControl: 20 } });
    expect(ciTargetOf(f, 'push')).toEqual({ forceUser: true, defence: 45 });
    expect(ciTargetOf(forceUser('m', 30, { forceResistance: 0 }), 'push').forceUser).toBe(false);
  });
  it('holds for 10 idle fights of its type, then fades smoothly toward half its peak over the next 20', () => {
    const t = ciTrackAt(40);
    expect(ciTrackNow(idleCITrack(t, CI_TRACK.holdFights))).toBe(40);
    expect(ciTrackNow(idleCITrack(t, CI_TRACK.holdFights + CI_TRACK.fadeFights))).toBeCloseTo(20, 9);
    expect(ciTrackNow(idleCITrack(t, 100))).toBeCloseTo(20, 9);
    let prev = 40;
    for (let n = 10; n <= 30; n++) {
      const v = ciTrackNow(idleCITrack(t, n));
      expect(v).toBeLessThanOrEqual(prev + 1e-12);
      expect(prev - v).toBeLessThan(2.5); // no step
      prev = v;
    }
  });
  it('below its peak a track regrows twice as fast until it is back; then the usual rate', () => {
    const faded = idleCITrack(ciTrackAt(40), 30);
    const g = gainCITrack(faded, 'serious');
    expect(g.CI - 20).toBeCloseTo(2 * (gainCI({ CI: 20, ciSpar: 0 }, 'serious').CI - 20), 9);
    expect(g.idle).toBe(0);
    expect(g.peak).toBe(40);
    const atPeak = gainCITrack(ciTrackAt(40), 'serious');
    expect(atPeak.CI - 40).toBeCloseTo(gainCI({ CI: 40, ciSpar: 0 }, 'serious').CI - 40, 9);
    expect(atPeak.peak).toBe(atPeak.CI);
  });
  it('sparring CI stays capped at 20 with the faster regrowth', () => {
    let t = { ...ciTrackAt(30, 19.95), idle: 30 };
    for (let i = 0; i < 50; i++) t = gainCITrack(t, 'spar');
    expect(t.ciSpar).toBeLessThanOrEqual(20 + 1e-9);
  });
  it('fights count by type; a spar a quarter on the Force-user track', () => {
    expect(ciFightCounts({ stakes: 'serious', forceFoe: true, otherFoe: true })).toEqual({ force: 1, other: 1 });
    expect(ciFightCounts({ stakes: 'lethal', forceFoe: false, otherFoe: true })).toEqual({ force: 0, other: 1 });
    expect(ciFightCounts({ stakes: 'spar', forceFoe: true, otherFoe: false })).toEqual({ force: CI_TRACK.sparFight, other: 0 });
  });
  it('a fight: uses grow their own track; unused tracks count the fight only when it was of their type', () => {
    let s = fresh('knight', { forcePush: { CI: 30, ciSpar: 0 } });
    // Minion fights with Push used on them: the other track grows; the Force-user track never counts them.
    for (let i = 0; i < 12; i++) s = apply(s, [fight({ uses: [{ abilityId: 'forcePush', gap: 0, track: 'other' }], foes: { force: false, other: true } })]);
    expect(s.progression.CI['forcePush']!.other.CI).toBeGreaterThan(30);
    expect(s.progression.CI['forcePush']!.force).toEqual({ CI: 30, ciSpar: 0, peak: 30, idle: 0 });
    // Force-user fights without Push: the Force-user track's idle count runs; the other track's does not.
    for (let i = 0; i < 25; i++) s = apply(s, [fight({ foes: { force: true, other: false } })]);
    expect(s.progression.CI['forcePush']!.force.idle).toBe(25);
    expect(s.progression.CI['forcePush']!.other.idle).toBe(0);
    expect(selectCIEarned(s, 'forcePush', 'force')).toBeLessThan(30);
    expect(selectCIEarned(s, 'forcePush', 'force')).toBeGreaterThan(15);
    // Spars: a quarter of a fight each on the Force-user track.
    const before = s.progression.CI['forcePush']!.force.idle;
    for (let i = 0; i < 4; i++) s = apply(s, [fight({ stakes: 'spar', foes: { force: true, other: false } })]);
    expect(s.progression.CI['forcePush']!.force.idle).toBeCloseTo(before + 1, 9);
    // Using it again stops the fade.
    s = apply(s, [fight({ uses: [{ abilityId: 'forcePush', gap: 0, track: 'force' }], foes: { force: true, other: false } })]);
    expect(s.progression.CI['forcePush']!.force.idle).toBe(0);
  });
  it('item 7e: an old save\'s CI is copied into both tracks, peak = current', () => {
    const old = { CI: { forcePush: { CI: 33.5, ciSpar: 4 } } } as unknown as ProgressionSlice;
    expect(migrateProgressionV8(old).CI['forcePush']).toEqual(ciAbilityAt(33.5, 4));
  });
  it('item 7b, 7g: a Push on a minion uses the other track, on a Sith Lord the Force-user track; the log term names it', async () => {
    const k = await devCharacter('knight', 30);
    const vsMinions = runFight(k, { minionGroups: [{ kind: 'militia', count: 4 }], terrainTags: ['flatFloor'] }, PATTERNS['mixed']!, 'f2:minions');
    const minionPush = vsMinions.log.find((r) => r.kind === 'force' && r.force?.side === 'A' && r.force.kind === 'push');
    expect(minionPush?.force?.ciTrack).toBe('other');
    const named = applyEvents(REGISTRY, k, [{ type: 'npcIntroduced', name: 'Track Lord', species: 'human', faction: 'sithEmpire', role: 'sithLord', ageApprox: 40, description: '' }], { source: 'ai' }).state;
    const id = Object.values(named.npcs.byId).find((x) => x.name === 'Track Lord')!.id;
    const vsSith = runFight(named, { opponentRefs: [id], terrainTags: ['flatFloor'] }, PATTERNS['mixed']!, 'f2:sith');
    const sithPush = vsSith.log.find((r) => r.kind === 'force' && r.force?.side === 'A' && r.force.kind === 'push');
    expect(sithPush?.force?.ciTrack).toBe('force');
    // The fight's end gives the use to its track.
    expect(vsMinions.state.progression.CI['forcePush']!.other.CI).toBeGreaterThan(k.progression.CI['forcePush']!.other.CI);
    expect(vsMinions.state.progression.CI['forcePush']!.force.CI).toBe(k.progression.CI['forcePush']!.force.CI);
  });
  it('item 7g: the roll names the track ("combat integration (vs Force users)") when the CI cuts the level', () => {
    const a = forceUser('pc', 60, { forceResistance: 50 });
    const b = forceUser('b', 60, { forceResistance: 60 });
    const s = startDuel(a, [b], seedRng('t'));
    const r = forceActionOnly(s, { side: 'A', kind: 'push', level: 70, ci: 0, effort: 'standard', forceOutput: 30, ciFor: (t) => ({ ci: 10, track: ciTrackOf(70, ciTargetOf(t, 'push')) }) }, 0, REAL);
    expect(r.record.ciTrack).toBe('force');
    expect(JSON.stringify(r.record.user)).toContain('combat integration (vs Force users)');
    expect(r.record.ci.effectiveLevel).toBeCloseTo(70 - 0.5 * (70 - 35), 9);
  });
  it('item 7g: the Force card lists both tracks under the technique', () => {
    const s = fresh('knight', { forcePush: { CI: 25, ciSpar: 0 } });
    const push = selectDisciplineViews(s).flatMap((d) => d.techniques).find((t) => t.id === 'push');
    const ci = push?.ci.find((c) => c.abilityId === 'forcePush');
    expect(ci?.force.ci).toBe(25);
    expect(ci?.other.ci).toBe(25);
  });
});
