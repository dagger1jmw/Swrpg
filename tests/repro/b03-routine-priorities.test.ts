// B3 (REPRO, partly; three of four tests expected to FAIL on 8cda5ba): an Initiate's routine priorities (Telekinesis, Force
// Push, Force Jump, Force Speed, Mind Trick at regular, Ataru focus, Meditation, Djem So) get little or no time.
// Evidence: screenshots 96df2fc6 / a69a4169 / cb2a50c7 (typical day inside "budget 5 h"), the log's "Getting rusty:
// Telekinesis 3.3%, Force Push 3.3%, Force Jump 3.3%, Mind Trick 3.3%, Force Speed 3.3%".
// Root cause (src/features/routines/scheduler.ts planDay): the Initiate's Order row is a flat 4 h (data/orderRequirements.ts:
// 62-67) taken first and never trimmed (lines 270-314); locked blocks next (316-328); the fill is only
// `Math.max(0, budget - used)` (line 331). The budget for a child of 10 or less is easy 3 h / standard 4 h / push 5 h
// (data/progression.config.ts BUDGET). So: push = 1 h a day for ALL priorities, standard (the default) = 0 h, easy = the
// Order's 4 h overrun a 3 h budget, and a 1 h locked block on push takes the last hour.
import { describe, expect, it } from 'vitest';
import { advanceByRoutine } from '../../src/state/advanceRoutine';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { previewRoutine } from '../../src/state/routinePreview';
import { jared } from './_jared';

const P = (skillId: string, weight = 2) => ({ skillId, weight });
const PRIORITIES = [P('telekinesis'), P('forcePush'), P('forceJump'), P('forceSpeed'), P('mindTrick'), P('ataru', 3), P('meditation'), P('djemSo')];
// m9-force-rework (D-709): Force Speed is a Moderate technique this young Initiate has not been taught; alone it cannot be started
// (self-discovery opens Basic techniques only), so the routine refuses it with that reason instead of training it.
const POWERS = ['telekinesis', 'forcePush', 'forceJump', 'mindTrick'];
const UNTAUGHT = ['forceSpeed'];
const routine = (effort: 'easy' | 'standard' | 'push', lockedBlocks: unknown[] = []) => ({ priorities: PRIORITIES, effort, daysPerWeek: 6, wakeSecond: 6 * 3600, sleepHours: 8, lockedBlocks, masterRef: null, fillSource: null });

/** Hours trained per skill over `days` days of the real day loop (interruptions resumed, as the player does). */
function hoursOver(state: GameState, r: unknown, days: number): { hours: Record<string, number>; trainingDays: number } {
  let s = applyEvents(REGISTRY, state, [{ type: 'routineSet', routine: r }], { source: 'player' }).state;
  const untilAbs = (s.clock.now.day + days) * 86_400 + 6 * 3600;
  const hours: Record<string, number> = {};
  let trainingDays = 0;
  for (let guard = 0; guard < 40 && s.clock.now.day * 86_400 + s.clock.now.second < untilAbs; guard++) {
    const run = advanceByRoutine(REGISTRY, s, { untilAbs, reason: 'montage', jump: true });
    for (const d of run.days) {
      if (d.sessions.length) trainingDays++;
      for (const x of d.sessions) if (!x.refused) hours[x.skillId] = (hours[x.skillId] ?? 0) + x.hours;
    }
    if (run.state.clock.now.day === s.clock.now.day && run.state.clock.now.second === s.clock.now.second) break;
    s = run.state;
  }
  return { hours, trainingDays };
}

describe('B3: an Initiate’s routine priorities', () => {
  // Corrected for m9-playtest-fixes A4 (D-592): this documented the old 1 h; the young Initiate's Order row is now 3 h, so push
  // leaves 2 h a day for the priorities, and the preview states the split. m9-floors item 1 (D-712): push is 6 h to 10, so 3 h.
  it('push, no locked block: 3 h a day for the priorities, the split stated', async () => {
    const s = (await jared('b3')).state;
    const pv = previewRoutine(REGISTRY, s, routine('push') as never);
    expect(pv.ok).toBe(true);
    expect(pv.budget).toBe(6);
    const fill = pv.typicalDay.filter((x) => x.kind === 'train' && !x.fixed).reduce((a, x) => a + x.hours, 0);
    expect(fill).toBe(3);
    expect(pv.split).toBe('Order 3 h · locked 0 h · your priorities 3 h');
    const { hours } = hoursOver(s, routine('push'), 60);
    for (const p of POWERS) expect(hours[p], p).toBeGreaterThan(0);
  });

  it('standard (the default effort): priorities should get some time in 60 days', async () => {
    const s = (await jared('b3')).state;
    const { hours } = hoursOver(s, routine('standard'), 60);
    const none = PRIORITIES.map((p) => p.skillId).filter((id) => !UNTAUGHT.includes(id) && !(hours[id]! > 0));
    expect(none, `no hours in 60 days: ${none.join(', ')}; hours: ${JSON.stringify(hours)}`).toEqual([]);
  });

  it('push with the player’s 1 h locked block (screenshot cb2a50c7): priorities should still get some time in 60 days', async () => {
    const s = (await jared('b3')).state;
    const { hours } = hoursOver(s, routine('push', [{ activityId: 'shienDjemSoBasics', startSecond: 10 * 3600, hours: 1 }]), 60);
    const none = POWERS.filter((id) => !(hours[id]! > 0));
    expect(none, `no hours in 60 days: ${none.join(', ')}; hours: ${JSON.stringify(hours)}`).toEqual([]);
  });

  it('"budget not followed": on easy the planned training hours should not pass the budget the preview shows', async () => {
    const s = (await jared('b3')).state;
    const pv = previewRoutine(REGISTRY, s, routine('easy') as never);
    const planned = pv.typicalDay.filter((x) => x.kind === 'train').reduce((a, x) => a + x.hours, 0);
    expect(planned, `budget ${pv.budget} h, planned ${planned} h`).toBeLessThanOrEqual(pv.budget);
  });
});

describe('B3 after m9-force-rework (D-709)', () => {
  it('an untaught Moderate technique in the priorities is refused alone, with the reason', async () => {
    let s = (await jared('b3')).state;
    s = applyEvents(REGISTRY, s, [{ type: 'routineSet', routine: routine('standard') }], { source: 'player' }).state;
    const run = advanceByRoutine(REGISTRY, s, { untilAbs: (s.clock.now.day + 10) * 86_400, reason: 'montage', jump: true });
    const refused = run.days.flatMap((d) => d.sessions).filter((x) => x.skillId === 'forceSpeed' && x.refused);
    expect(refused.length).toBeGreaterThan(0);
    expect(refused[0]!.refused).toMatch(/cannot be found alone/);
  });
});
