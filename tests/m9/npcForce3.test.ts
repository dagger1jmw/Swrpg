// m9-npc-force3 (Jared, 5 Dec 2026; D-726): combat integration by share, once a fight (item 1); canon figures past the longest life leave
// the board and a refused creation master is passed over, so a Sith acolyte can be created at every era start (item 3).
import { describe, expect, it } from 'vitest';
import { CI_GAIN, CI_SHARE, SPAR_CI_CAP } from '../../src/data/progression.config';
import { SITH_POWERS } from '../../src/data/wars';
import { CANON_BY_ID } from '../../src/data/canonNpcs';
import { ciFightShares, ciShareFactor, gainCITrack, ciTrackAt } from '../../src/engine/appliedExperience';
import { canonLastRecordBby, canonOffBoard, pastLifeEnd } from '../../src/engine/canonRoster';
import { absDayFromDate } from '../../src/engine/calendar';
import { selectCIEarned } from '../../src/features/progression/selectors';
import { creationSithMasterEvents } from '../../src/features/padawanPath/rules';
import { createMemoryStorage } from '../../src/persist/storage';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput } from '../../src/turn/testStart';
import { xpForLevel } from '../../src/engine/curve';
import { devCharacter, PATTERNS, runFight } from '../support/fightHarness';
import { CLONE_WARS_DATE, LORE_TEST_YEAR, TEST_YEAR } from '../support/dates';

const START = absDayFromDate({ year: TEST_YEAR, month: 1, day: 1 });
const fresh = (): GameState =>
  createInitialState<GameState>(REGISTRY, {
    campaignId: 'c1',
    branchId: 'b1',
    seed: 's',
    start: { day: START, second: 7 * 3600 },
    character: { name: 'Kael', birthDay: START - 30 * 368, path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    startingXp: { soresu: xpForLevel(40), forcePush: xpForLevel(50) },
    startingCI: { forcePush: { CI: 30, ciSpar: 0 } },
    rank: 'initiate',
  });
const fight = (x: { stakes?: string; uses: number; track?: 'force' | 'other'; actions?: { force: number; other: number } }) => ({
  type: 'fightResolved',
  stakes: x.stakes ?? 'lethal',
  outcome: 'won',
  exchanges: [{ skillId: 'soresu', gap: 0 }],
  forceUses: Array.from({ length: x.uses }, () => ({ abilityId: 'forcePush', gap: 0, track: x.track ?? 'other' })),
  foes: { force: (x.track ?? 'other') === 'force', other: (x.track ?? 'other') === 'other' },
  ...(x.actions ? { trackActions: x.actions } : {}),
  opponentGap: 0,
});
const apply = (s: GameState, events: unknown[]): GameState => applyEvents(REGISTRY, s, events as never, { source: 'engine' }).state;
const earned = (s: GameState, track: 'force' | 'other' = 'other') => selectCIEarned(s, 'forcePush', track);

describe('item 1: combat integration by share, once a fight', () => {
  it('f(r) = 0.25 + 0.75 x min(1, r / 0.3): a quarter for a single use, full from a 30% share', () => {
    expect(CI_SHARE).toEqual({ floor: 0.25, full: 0.3 });
    expect(ciShareFactor(0)).toBeCloseTo(0.25, 9);
    expect(ciShareFactor(0.15)).toBeCloseTo(0.625, 9);
    expect(ciShareFactor(0.3)).toBeCloseTo(1, 9);
    expect(ciShareFactor(0.9)).toBe(1);
  });

  it('shares count each ability on each track over the actions against foes of that track; an older event counts a full fight', () => {
    const uses = [...Array(3).fill({ abilityId: 'forcePush', track: 'other' }), { abilityId: 'forcePush', track: 'force' }, ...Array(6).fill({ abilityId: 'telekinesis', track: 'other' })];
    const sh = ciFightShares(uses, { force: 40, other: 20 });
    const by = (a: string, t: string) => sh.find((x) => x.abilityId === a && x.track === t)!;
    expect(by('forcePush', 'other')).toMatchObject({ uses: 3, actions: 20, share: 0.15 });
    expect(by('forcePush', 'force').share).toBeCloseTo(1 / 40, 9);
    expect(by('telekinesis', 'other').factor).toBe(1);
    expect(ciFightShares(uses).every((x) => x.share === 1 && x.factor === 1)).toBe(true);
  });

  it('one gain a fight: 50 uses gain no more than the uses that make 30% of the actions; a single use in a long fight a quarter', () => {
    const base = fresh();
    const g = (e: ReturnType<typeof fight>) => earned(apply(base, [e])) - earned(base);
    const full = CI_GAIN.lethal * (1 - 30 / 120);
    expect(g(fight({ uses: 50, actions: { force: 0, other: 60 } }))).toBeCloseTo(full, 9);
    expect(g(fight({ uses: 3, actions: { force: 0, other: 10 } }))).toBeCloseTo(full, 9);
    expect(g(fight({ uses: 1, actions: { force: 0, other: 80 } }))).toBeCloseTo(full * ciShareFactor(1 / 80), 9);
    expect(g(fight({ uses: 1, actions: { force: 0, other: 80 } }))).toBeGreaterThan(full * 0.25);
    // Only the track used gains; the other holds.
    expect(earned(apply(base, [fight({ uses: 10, actions: { force: 0, other: 20 } })]), 'force')).toBeCloseTo(earned(base, 'force'), 9);
  });

  it('the spar cap of 20 and the faster regrowth still hold, on the factor-scaled gain', () => {
    let t = ciTrackAt(19.95, 19.95);
    t = gainCITrack(t, 'spar', 1);
    expect(t.ciSpar).toBeLessThanOrEqual(SPAR_CI_CAP + 1e-9);
    const faded = { ...ciTrackAt(40), idle: 30 };
    const plain = gainCITrack({ ...ciTrackAt(20) }, 'serious', 0.5).CI - 20;
    expect(gainCITrack(faded, 'serious', 0.5).CI - 20).toBeCloseTo(2 * plain, 6);
  });

  it('a real fight records its shares in the summary and the notes, and gains each ability once', async () => {
    const s0 = await devCharacter('knight', 30, CLONE_WARS_DATE);
    const before = { push: selectCIEarned(s0, 'forcePush', 'other'), tk: selectCIEarned(s0, 'telekinesis', 'other') };
    const f = runFight(s0, { minionGroups: [{ kind: 'battleDroid', count: 6 }], terrainTags: ['flatFloor'], stakes: 'lethal' }, PATTERNS['mixed']!, 'f3-test:0');
    const shares = f.state.combat.last?.forceShares ?? [];
    expect(shares.length).toBeGreaterThan(0);
    for (const x of shares) {
      expect(x.track).toBe('other');
      expect(x.share).toBeCloseTo(x.uses / x.actions, 2);
      expect(x.factor).toBeCloseTo(ciShareFactor(x.uses / x.actions), 2);
    }
    expect(f.notes.some((n) => n.startsWith('the Force in this fight'))).toBe(true);
    // Once a fight: no ability gains past one full lethal fight on its track.
    for (const [id, b] of [['forcePush', before.push], ['telekinesis', before.tk]] as const) {
      expect(selectCIEarned(f.state, id, 'other') - b).toBeLessThanOrEqual(CI_GAIN.lethal * (1 - b / 120) + 1e-9);
    }
  });
});

describe('item 3: canon figures past the longest life, and the creation master', () => {
  it('Parkanas Tark (born 3681 BBY, no death on record) is on the board in the Cold War and gone by the Clone Wars', () => {
    const n = CANON_BY_ID.get('lore:parkanas-tark')!;
    expect(n.deathBby).toBeUndefined();
    expect(pastLifeEnd(n, 3599)).toBe(false);
    expect(canonOffBoard(n, 3599)).toBeNull();
    expect(pastLifeEnd(n, 22)).toBe(true);
    expect(canonOffBoard(n, 22)).toBe('dead');
  });

  it('while the record follows a figure the lore stands, however long the life; one already past it keeps a stretch past the record', () => {
    const vitiate = CANON_BY_ID.get('lore:vitiate')!;
    expect(pastLifeEnd(vitiate, 3661)).toBe(false);
    const khem = CANON_BY_ID.get('lore:khem-val')!;
    expect(canonLastRecordBby(khem)).toBe(3644);
    expect(pastLifeEnd(khem, 3643)).toBe(false);
  });

  const eraStarts = [...new Set([...SITH_POWERS.map((p) => -p.fromBby), LORE_TEST_YEAR, TEST_YEAR, CLONE_WARS_DATE.year])].sort((a, b) => a - b);
  it.each(eraStarts)('a Sith acolyte (Warrior and Inquisitor at 16) is created with a master in %i', async (year) => {
    for (const archetype of ['sithWarrior', 'sithInquisitor'] as const) {
      const input = testStartInput({ name: 'Test', rank: 'padawan', age: 16, startDate: { year, month: 1, day: 1 }, startSecond: DEFAULT_START_SECOND, archetype });
      const { test: _test, ...plain } = input;
      const s = (await createCampaign(REGISTRY, createMemoryStorage(), plain, { campaignId: `f3-${year}-${archetype}`, branchId: 'b' }, 'f3')).state;
      expect(s.ranks.rank).toBe('apprentice');
      const m = s.npcs.byId[s.ranks.masterId ?? ''];
      expect(m, `${archetype} ${year}`).toBeDefined();
      if (m?.canonId) expect(pastLifeEnd(CANON_BY_ID.get(m.canonId)!, -year)).toBe(false);
    }
  });

  it('a master passed over is not picked again: the next eligible one, then a generated Lord', async () => {
    const input = testStartInput({ name: 'Test', rank: 'padawan', age: 16, startDate: { year: -3599, month: 1, day: 1 }, startSecond: DEFAULT_START_SECOND, archetype: 'sithWarrior' });
    const s = (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: 'f3-skip', branchId: 'b' }, 'f3')).state;
    const firstId = s.ranks.masterId!;
    const first = s.npcs.byId[firstId]!.name;
    const unset = { ...s, ranks: { ...s.ranks, masterId: null } } as GameState;
    const setRef = (ev: unknown[]) => (ev.find((e) => (e as { type: string }).type === 'masterSet') as { npcRef: string } | undefined)?.npcRef ?? null;
    const again = creationSithMasterEvents(unset, [first]);
    expect(setRef(again)).not.toBeNull();
    expect([first, firstId]).not.toContain(setRef(again));
  });
});
