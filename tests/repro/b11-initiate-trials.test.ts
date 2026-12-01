// B11 (REPRO, expected to FAIL on 8cda5ba): the Initiate Trials have an "Attempt" button and no way to skip to the day they
// open; worse, nothing ever says they HAVE opened.
// Eligibility (src/features/ranks/rules.ts:115-119, trialBlock): rank Initiate, not in the Corps, age 10 or more
// (data/rankMinimums.ts:85 INITIATE_TRIALS.minAge 10, not 11), and the Padawan minimums met (rankMinimums.ts:43: highest form
// 24, Force Control 19). The player's character met all of it on his 10th birthday (Shii-Cho 34, Force Control 22).
// Root cause:
//  - no "skip to eligible" exists: the only jump buttons are fixed spans (src/ui/routineEditor.ts:42, 238-242) and nothing in
//    src/turn or src/features/ranks computes the day a trial opens;
//  - the ranks day hook (src/features/ranks/index.ts:395-447) raises no notice and no interruption when the block lifts; the
//    disabled button carries its reason only in the HTML title attribute (src/ui/sidePanel.ts:266), a hover tooltip a tablet
//    never shows;
//  - the Trials are the ONLY door to Padawan: the monthly selection roll needs the initiateTrialsPassed flag (ranks/index.ts:
//    427-433), and at 13 the Council of Reassignment sends an unchosen Initiate to the Service Corps (index.ts:421-426). A
//    player who trains and skips, as this one did, is never offered a master and ends in the Agricultural Corps.
import { describe, expect, it } from 'vitest';
import { selectExactAge } from '../../src/features/character/selectors';
import { selectTrialBlock } from '../../src/features/ranks/selectors';
import { advanceByRoutine } from '../../src/state/advanceRoutine';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { jared } from './_jared';

/** 92-day montages on the default routine, resumed after every interruption, to the given age. */
function skipTo(s0: GameState, age: number): { state: GameState; told: string[]; openedAt: number | null } {
  let s = s0;
  const told: string[] = [];
  let openedAt: number | null = null;
  for (let i = 0; i < 400 && selectExactAge(s) < age; i++) {
    const run = advanceByRoutine(REGISTRY, s, { untilAbs: (s.clock.now.day + 92) * 86_400 + 6 * 3600, reason: 'montage', jump: true });
    s = run.state;
    if (openedAt === null && selectTrialBlock(s, 'initiate') === null) openedAt = selectExactAge(s);
    for (const n of [...run.notices, ...(run.interrupted ? [run.interrupted.reason] : [])]) if (/trial/i.test(n)) told.push(n);
  }
  return { state: s, told, openedAt };
}

describe('B11: the Initiate Trials', () => {
  it('documents the rule (passes): closed at 7 for age alone, open at 10 with the minimums met', async () => {
    const s = (await jared('b11')).state;
    // m9-fix-trials (D-602): the block lists every missing requirement.
    expect(selectTrialBlock(s, 'initiate')).toMatch(/^the Initiate Trials open when you have: age 10/);
    // m9-playtest2 (D-636, D-649): the Forms II-VI competence takes the survey's first 5 hours a form (about 10.11 for this character).
    const later = skipTo(s, 10.3);
    expect(later.openedAt).not.toBeNull();
    expect(later.openedAt!).toBeLessThan(10.3);
    expect(selectTrialBlock(later.state, 'initiate')).toBeNull();
  }, 60_000);

  it('a skip that crosses the day the Trials open says so (a notice or a stop)', async () => {
    const r = skipTo((await jared('b11')).state, 10.5);
    expect(r.openedAt).not.toBeNull();
    expect(r.told, 'notices or interruptions that mention the Trials').not.toEqual([]);
  }, 60_000);

  // Corrected for m9-playtest-fixes A9 (D-599): the bug was the Corps with the Trials never mentioned. Now the opening is told with a
  // stop, and a warning stops the skip a year before the Council of Reassignment; a player who still never attempts the Trials goes
  // to the Service Corps at 13 by design (ranks.md section 1), so the corps itself is no longer asserted.
  it('a player who only trains and skips is told the Trials opened and warned a year before the Service Corps', async () => {
    const r = skipTo((await jared('b11')).state, 13.3);
    expect(r.told.some((n) => /may now attempt the Initiate Trials/.test(n)), r.told.join(' | ')).toBe(true);
    expect(r.told.some((n) => /until the Council of Reassignment/.test(n)), r.told.join(' | ')).toBe(true);
  }, 120_000);
});
