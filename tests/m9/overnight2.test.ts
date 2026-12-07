// m9-overnight part 2 (Jared, 6 Dec 2026; D-732): playtests 9b and 9c. Money and possessions (A), fights (B), people, time and place (C).
import { describe, expect, it } from 'vitest';
import { smugglerStart } from '../../src/data/shipLife.config';
import { minionKindPlausible } from '../../src/data/npcGen.config';
import { defenseLine, reactionTest } from '../../src/engine/forceDefense';
import { settleEnd, startDuel } from '../../src/engine/duel';
import { seedRng } from '../../src/engine/rng';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createMemoryStorage } from '../../src/persist/storage';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput, type TestStartArchetype, type TestStartRank } from '../../src/turn/testStart';
import { selectTrainOptions } from '../../src/features/progression/selectors';
import { selectOutsideForce } from '../../src/features/progression/training';
import { canonInProse } from '../../src/turn/pipeline';
import { checkNarration } from '../../src/turn/narrationCheck';
import { expandChoice } from '../../src/turn/expandChoice';
import { tripTargetDay } from '../../src/turn/resolve';
import { seedRng as rng } from '../../src/engine/rng';
import type { TurnDraft } from '../../src/turn/resolve';
import { forceUser } from '../support/duelSim';
import { CLONE_WARS_DATE, LORE_TEST_DATE } from '../support/dates';
import type { CalendarDate } from '../../src/engine/calendar';

async function start(archetype: TestStartArchetype, rank: TestStartRank, age: number, date: CalendarDate, backstory?: string): Promise<GameState> {
  const input = testStartInput({ name: 'Test', rank, age, startDate: date, startSecond: DEFAULT_START_SECOND, archetype });
  const withStory = backstory ? { ...input, backstory } : input;
  return (await createCampaign(REGISTRY, createMemoryStorage(), withStory, { campaignId: `o2-${archetype}-${age}-${backstory ? 'b' : 'n'}`, branchId: 'b' }, 'h')).state;
}
const apply = (s: GameState, events: unknown[], source: 'ai' | 'engine' | 'player' = 'ai') => applyEvents(REGISTRY, s, events as never, { source });

describe('A1: pay comes from the job\'s terms', () => {
  it('an offer sets the going rate; no advance unless offered; never paid the turn it is offered; completion pays the agreed sum', async () => {
    let s = await start('smuggler', 'knight', 30, CLONE_WARS_DATE);
    const before = s.economy.wallet.republic;
    const offered = apply(s, [{ type: 'money', kind: 'contract', size: 'large', stage: 'offer' }]);
    expect(offered.rejected).toEqual([]);
    const job = offered.state.economy.openJobs![0]!;
    // A newcomer: the lower half of tier 3's band (20,000-40,000, log scale).
    expect(job.total).toBeGreaterThanOrEqual(20_000);
    expect(job.total).toBeLessThanOrEqual(28_300);
    expect(offered.state.economy.wallet.republic).toBe(before);
    expect(offered.applied.flatMap((a) => a.notes).join(' ')).toMatch(/terms the player states are not applied/);
    s = offered.state;
    // Paid at once (playtest 9b: "for 2,000 credits up front" was paid 20,900 on the spot): refused this turn.
    expect(apply(s, [{ type: 'money', kind: 'contract', stage: 'completion' }]).rejected[0]?.reason).toMatch(/not before the work is done/);
    if (!job.advance) expect(apply(s, [{ type: 'money', kind: 'contract', stage: 'advance' }]).rejected[0]?.reason).toMatch(/carries no advance/);
    s = { ...s, meta: { ...s.meta, turn: s.meta.turn + 1 } };
    const done = apply(s, [{ type: 'money', kind: 'contract', stage: 'completion', size: 'lavish' }]);
    expect(done.state.economy.wallet.republic).toBe(before + job.total);
    expect(done.state.economy.openJobs).toEqual([]);
    expect(done.state.economy.jobsDone).toBe(1);
  });
  it('a day\'s living is on the ledger (the 50 credits: modest living left the wallet with no line)', async () => {
    const s = await start('smuggler', 'knight', 30, CLONE_WARS_DATE);
    const r = applyEvents(REGISTRY, s, [{ type: 'devSkip', days: 2 } as never], { source: 'dev' });
    void r;
    const { advanceTime } = await import('../../src/state/advanceTime');
    const a = advanceTime(REGISTRY, s, { seconds: 2 * 86_400, reason: 'test', source: 'turnDraft' });
    const living = a.state.economy.log.filter((x) => /^living \(/.test(x.reason));
    expect(living.length).toBe(1);
    expect(living[0]!.reason).toMatch(/^living \(\w+\), 2 days$/);
    const sum = a.state.economy.log.reduce((t, x) => t + x.credits, 0);
    expect(s.economy.wallet.republic + sum).toBe(a.state.economy.wallet.republic);
  });
});

describe('A2: a smuggler on their own starts with a light freighter of the era', () => {
  it('owned in 22 BBY (a YT-1300); none for one in a crew; a debt when the background says so', async () => {
    expect(smugglerStart({ archetype: 'smuggler', path: 'career', backstory: 'I fly my own ship.' })).toEqual({ solo: true, debt: false });
    expect(smugglerStart({ archetype: 'smuggler', path: 'career', backstory: 'I owe a Hutt for the ship.' })).toEqual({ solo: true, debt: true });
    expect(smugglerStart({ archetype: 'smuggler', path: 'career', backstory: 'First mate on the Wayward Star.' })).toEqual({ solo: false, debt: false });
    const solo = await start('smuggler', 'knight', 30, CLONE_WARS_DATE, 'Flies alone, owes the Hutts for the ship.');
    const ships = Object.values(solo.ships.ships);
    expect(ships.map((x) => x.classId)).toEqual(['yt1300']);
    expect(ships[0]!.hold).toBe('owned');
    expect(solo.economy.loans.length).toBe(1);
    const crew = await start('smuggler', 'knight', 30, CLONE_WARS_DATE, 'A deckhand aboard the Wayward Star.');
    expect(Object.keys(crew.ships.ships)).toEqual([]);
  });
  it('the narration gives no ship the sheet lacks', () => {
    const draft = { intent: null, checks: [], training: null, timeAdvanced: null, jump: null, combat: null, pacingLevel: 'scene', notices: [], report: [], resolvedActions: [], rngAfter: rng('x'), applied: [], rejected: [] } as unknown as TurnDraft;
    const kinds = checkNarration('You climb aboard your battered light freighter and fire up the engines.', draft, false, { player: [], shipsOwned: 0 }).map((x) => x.kind);
    expect(kinds).toContain('gearGranted');
    expect(checkNarration('You climb aboard your battered light freighter.', draft, false, { player: [], shipsOwned: 1 }).map((x) => x.kind)).not.toContain('gearGranted');
  });
});

describe('A3: a non-Force character is offered only what it can learn', () => {
  it('no lightsaber forms or Force training on a smuggler\'s Train card', async () => {
    const s = await start('smuggler', 'knight', 30, CLONE_WARS_DATE);
    expect(selectOutsideForce(s)).toBe(true);
    const offered = selectTrainOptions(s);
    expect(offered.some((o) => o.group === 'forms' || o.group === 'force')).toBe(false);
    expect(offered.length).toBeGreaterThan(0);
  });
});

describe('B: fights', () => {
  it('4: a fighter at 0 Vitality is down at once', () => {
    const s = startDuel(forceUser('pc', 50, { vitality: 0 }), [forceUser('b', 50)], seedRng('z'));
    expect(settleEnd(s).end).toEqual({ winner: 'B', reason: 'spent' });
    const t = startDuel(forceUser('pc', 50), [forceUser('b', 50, { vitality: 0 })], seedRng('z'));
    expect(settleEnd(t).end?.winner).toBe('A');
  });
  it('5: a true tie goes to the defender; near ties show their decimals', () => {
    let ups = 0;
    for (let i = 0; i < 400; i++) {
      const [r] = reactionTest(seedRng(`t${i}`), { power: 'barrier', strength: 50, forceSense: 0, threat: 'lightning', surprised: false, precogWarning: false });
      if (Math.abs(r.roll.total - r.dc) < 1e-9) expect(r.up || r.roll.natural === 'nat1').toBe(true);
      if (r.up) ups++;
    }
    expect(ups).toBeGreaterThan(0);
    const line = defenseLine('Vorn', { power: 'barrier', mode: 'reflex', threat: 'lightning', up: false, held: false, reaction: { d20: 9, natural: null, naturalBonus: 0, levelBonus: 5.96, levelTerms: [{ source: 'barrier strength', value: 5.96 }], modifiers: [], total: 14.96, effectiveLevel: 59.6 } as never, dc: 15, shieldRoll: null, attackRoll: null });
    expect(line).toMatch(/\[14\.96 vs 15\.00\]/);
  });
  it('8: foes fit the date (no B1s before Geonosis); and the place\'s holder', () => {
    expect(minionKindPlausible('battleDroid', { year: -22, month: 1, day: 1 }, 'Corellia')).toMatchObject({ kind: 'thug' });
    expect(minionKindPlausible('battleDroid', { year: -22, month: 1, day: 1 }, 'Corellia').note).toMatch(/Geonosis on 22 BBY 5:21/);
    expect(minionKindPlausible('battleDroid', { year: -22, month: 5, day: 21 }, null).kind).toBe('battleDroid');
    expect(minionKindPlausible('battleDroid', { year: -32, month: 3, day: 1 }, 'Naboo').kind).toBe('battleDroid');
    expect(minionKindPlausible('cloneTrooper', { year: -25, month: 1, day: 1 }, null).kind).toBe('thug');
  });
});

describe('C: people, time and place', () => {
  it('10: canon figures named in the scene join People, checked against the date', async () => {
    const s = await start('jediConsular', 'knight', 30, LORE_TEST_DATE);
    const r = canonInProse(s, 'In the Council chamber, Grand Master Zym listens while Satele Shan speaks of the blockade.');
    const names = r.events.filter((e) => e.type === 'npcIntroduced').map((e) => e['name']);
    expect(names).toEqual(expect.arrayContaining(['Zym']));
    // A bare one-word name without a title is not read as the figure.
    expect(canonInProse(s, 'Zym is a strange word.').events).toEqual([]);
    const after = applyEvents(REGISTRY, s, r.events as never, { source: 'engine' }).state;
    expect(Object.values(after.npcs.byId).some((n) => n.canonId === 'lore:zym')).toBe(true);
  });
  it('13: a trip ends on the first morning at or after its arrival', () => {
    const s = { clock: { now: { day: 100, second: 7 * 3600 + 60 } }, routines: { active: { wakeSecond: 6 * 3600 } } } as unknown as GameState;
    // 07:01 + 16 h = 23:01 Day 100: the morning of Day 101.
    expect(tripTargetDay(s, 16 * 3600)).toBe(101);
    // 07:01 + 34 h = 17:01 Day 101: the morning of Day 102 (before: Day 101, eleven hours before it landed).
    expect(tripTargetDay(s, 34 * 3600)).toBe(102);
  });
  it('14: a world by name in a choice is kept for travel, no "dropped" note', () => {
    const r = expandChoice({ label: 'Set out for Fondor', intent: { actionType: 'travel', targetRef: 'Fondor' } } as never, () => null);
    expect(r.notes).toEqual([]);
    expect(r.intent.unknownNames).toEqual(['Fondor']);
  });
});
