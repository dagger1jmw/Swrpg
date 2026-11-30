// B10 (REPRO, expected to FAIL on 8cda5ba): a skip's three day counts disagree.
// Evidence (play log): "1 of 14 days ... 0 training days, 0 rest or recovery days ... Chapter closed (jump of 0 days)" while the
// narration says "For thirteen days following your arrival"; also "7 of 7 days / 5 training days, 1 rest or recovery day /
// jump of 6 days", "80 of 80 / jump of 79", "30 of 30 / jump of 29", "3 of 3 / jump of 2".
// Root cause: three counters with three definitions.
//  - src/state/montageReport.ts:116 daysCompleted = calendar-day difference (after.day - before.day);
//  - montageReport.ts:117-118 trainingDays / restDays = the MORNINGS the day loop planned (run.days). A skip begun after the
//    wake time spends the rest of its first day as "free time" then sleep (src/state/advanceRoutine.ts:171-178): that day is
//    in neither count, and its training is lost;
//  - src/memory/chapterClose.ts:51 `Math.floor(timeAdvancedSeconds / 86_400)`: the same skip is under N x 24 h, so N - 1.
// The narrator's "thirteen days" is prose only: nothing in src/turn/narrationCheck.ts compares a narrated day count with the
// report, and the montage prompt gets "1 of 14 days" (src/turn/context.ts:499) beside a requested span of 14.
import { describe, expect, it } from 'vitest';
import { seedRng } from '../../src/engine/rng';
import { decideChapterClose } from '../../src/memory/chapterClose';
import { advanceTime } from '../../src/state/advanceTime';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { resolveTurn } from '../../src/turn/resolve';
import { jared } from './_jared';

const skip = (s: GameState, days: number) => resolveTurn(REGISTRY, s, { actionType: 'train', targets: [], references: [], unknownNames: [], requestedPacing: 'montage', requestedSpan: { amount: days, unit: 'days' } } as never, { text: 'Skip ahead' });
/** The story is at 10:00 (a scene was played that morning), as it was every time the player skipped from a scene. */
async function midMorning(): Promise<GameState> {
  const s0 = (await jared('b10')).state;
  return advanceTime(REGISTRY, s0, { seconds: 3 * 3600, reason: 'scene', source: 'turnDraft' }).state;
}
const chapterDays = (before: GameState, after: GameState, seconds: number): number => {
  const d = decideChapterClose({ ...before, meta: { ...before.meta, turn: 4 } }, { ...after, meta: { ...after.meta, turn: 5 } }, seconds, { jump: true });
  return Number(/jump of (\d+) days/.exec(d?.reason ?? '')?.[1]);
};

describe('B10: montage bookkeeping', () => {
  it('a full 7-day skip from 10:00: days completed = training days + rest days = the chapter’s jump days', async () => {
    const s = await midMorning();
    const r = skip(s, 7);
    const rep = r.draft.jump!.report;
    expect(rep.interrupted).toBeNull();
    expect(rep.daysCompleted).toBe(7);
    expect.soft(rep.trainingDays + rep.restDays, `training ${rep.trainingDays} + rest ${rep.restDays}`).toBe(rep.daysCompleted);
    expect.soft(chapterDays(s, r.state, r.draft.timeAdvanced!.seconds), 'chapter close').toBe(rep.daysCompleted);
  });

  it('a 14-day skip stopped at the first midnight: "1 of 14 days" is one day in every count', async () => {
    const s0 = await midMorning();
    // A seed that rolls a significant world event on the first night, found by search (corrected for m9-playtest-fixes A10, D-598:
    // the first day now trains from the current hour, which draws dice before the night, so the old fixed seed x10 moved).
    let s = s0;
    let r = skip(s, 14);
    for (let i = 0; i < 4000; i++) {
      s = { ...s0, meta: { ...s0.meta, rngState: seedRng(`x${i}`) } };
      r = skip(s, 14);
      if (r.draft.jump!.report.interrupted && r.draft.jump!.report.daysCompleted === 1) break;
    }
    const rep = r.draft.jump!.report;
    expect(rep.interrupted).not.toBeNull();
    expect(rep.daysCompleted).toBe(1);
    expect(rep.requestedDays).toBe(14);
    expect.soft(rep.trainingDays + rep.restDays, `training ${rep.trainingDays} + rest ${rep.restDays}`).toBe(1);
    expect.soft(chapterDays(s, r.state, r.draft.timeAdvanced!.seconds), 'chapter close').toBe(1);
  }, 120_000);
});
