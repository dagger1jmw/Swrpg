// m9-fix-trials (Jared, 29 Nov 2026; D-602): the Initiate Trials match readiness. No attempt before every requirement is met;
// the pass chance follows how far above the minimums the Initiate is; a failure costs about four months, never the career.
import { describe, expect, it } from 'vitest';
import { INITIATE_TRIALS } from '../../src/data/rankMinimums';
import { TRIALS } from '../../src/data/ranks.config';
import { seedRng } from '../../src/engine/rng';
import { selectExactAge } from '../../src/features/character/selectors';
import { selectTrialBlock } from '../../src/features/ranks/selectors';
import { selectTournamentOpen } from '../../src/features/padawanPath/selectors';
import { retakeWaitDays, rollTrial } from '../../src/features/ranks/rules';
import { selectLevelExact } from '../../src/features/progression/selectors';
import { advanceByRoutine } from '../../src/state/advanceRoutine';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { playTurn, type Session } from '../../src/turn/pipeline';
import { devCharacter } from '../support/fightHarness';
import { deps, jared, narrative } from '../repro/_jared';

const N = 6000;
const player = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'player' });

/** The pass rate over N seeds for fixed Form I and Force Control levels, the Forms II-VI competence met. */
function passRate(shiiCho: number, forceControl: number): number {
  const levels: Record<string, number> = { shiiCho, forceControl, makashi: 20, soresu: 20, ataru: 20, shien: 20, djemSo: 20, niman: 20 };
  let passed = 0;
  for (let i = 0; i < N; i++) if (rollTrial(seedRng(`t${i}`), TRIALS.initiate, (k) => levels[k] ?? 0, 0, -3651).passed) passed++;
  return passed / N;
}

/** Days of the routine until the age, in 14-day steps (interruptions resumed). */
function skipToAge(s0: GameState, age: number): GameState {
  let s = s0;
  for (let i = 0; i < 400 && selectExactAge(s) < age; i++) s = advanceByRoutine(REGISTRY, s, { untilAbs: (s.clock.now.day + 14) * 86_400 + 6 * 3600, reason: 'montage', jump: true }).state;
  return s;
}

describe('m9-fix-trials: the Initiate Trials match readiness', () => {
  it('pass rates: about 65% at the minimums, about 90% well above them, never above 97% or below 40% once eligible', () => {
    const min = passRate(INITIATE_TRIALS.minimums.shiiCho, INITIATE_TRIALS.minimums.forceControl);
    const well = passRate(34, 25);
    const jaredRate = passRate(34, 22);
    const top = passRate(80, 80);
    console.info(`[trials] at the minimums ${(min * 100).toFixed(1)}%, Jared (34, 22) ${(jaredRate * 100).toFixed(1)}%, well above (34, 25) ${(well * 100).toFixed(1)}%, far above (80, 80) ${(top * 100).toFixed(1)}%`);
    expect(min).toBeGreaterThan(0.6);
    expect(min).toBeLessThan(0.7);
    expect(well).toBeGreaterThan(0.86);
    expect(well).toBeLessThan(0.93);
    expect(top).toBeLessThanOrEqual(0.97);
    expect(jaredRate).toBeGreaterThan(min);
    expect(jaredRate).toBeLessThan(well);
  });

  it('the Average at 10, 11 and 12: its pass rate when eligible (reported)', async () => {
    const out: string[] = [];
    for (const age of [10, 11, 12]) {
      const s = await devCharacter('initiate', age);
      const sc = selectLevelExact(s, 'shiiCho');
      const fc = selectLevelExact(s, 'forceControl');
      const block = selectTrialBlock(s, 'initiate');
      out.push(`age ${age}: Shii-Cho ${sc.toFixed(1)}, Force Control ${fc.toFixed(1)}, ${block ? `not open (${block})` : `open, pass ${(passRate(sc, fc) * 100).toFixed(1)}%`}`);
    }
    console.info(`[trials] the Average: ${out.join('; ')}`);
    expect(out).toHaveLength(3);
  }, 60_000);

  it('an opening-day attempt cannot happen: the Trials open only with the Forms II-VI competence', async () => {
    let s = skipToAge((await jared('ft-open')).state, 9.9);
    // Day by day across the 10th birthday: whenever the block is lifted, the competence is there, and before that the attempt is refused.
    // m9-playtest2 item 3 (D-636): the fundamentals arrive over each form's first 20 hours, so the competence takes months of survey.
    for (let i = 0; i < 400 && selectTrialBlock(s, 'initiate') !== null; i++) {
      const r = player(s, [{ type: 'trialAttempted', trial: 'initiate' }]);
      expect(r.rejected.length).toBe(1);
      if (selectExactAge(s) >= 10) expect(selectTrialBlock(s, 'initiate')).toMatch(/Forms II-VI/);
      s = advanceByRoutine(REGISTRY, s, { untilAbs: (s.clock.now.day + 1) * 86_400 + 6 * 3600, reason: 'montage', jump: true }).state;
    }
    expect(selectTrialBlock(s, 'initiate')).toBeNull();
    const r = player(s, [{ type: 'trialAttempted', trial: 'initiate' }]);
    expect(r.rejected).toEqual([]);
    expect(r.applied.flatMap((a) => a.notes).join(' ')).not.toMatch(/Forms II-VI at 18\+: [0-3] of/);
  }, 300_000);

  it('a failure waits about four months, shown as a date; three failures before 13 still allow a fourth try', async () => {
    // m9-playtest2 (D-636, D-649): the Trials open about 10.11 for this character (the survey's fundamentals take 5 hours a form).
    const s0 = skipToAge((await jared('ft-retake')).state, 10.3);
    expect(selectTrialBlock(s0, 'initiate')).toBeNull();
    const day = s0.clock.now.day;
    const failed = { ...s0, ranks: { ...s0.ranks, trials: { initiate: { passed: false, fails: 1, lastDay: day } } } };
    expect(retakeWaitDays('initiate')).toBe(123);
    expect(retakeWaitDays('skill')).toBe(368);
    expect(selectTrialBlock(failed, 'initiate')).toMatch(/^a retake waits until .+ \(123 days left\)$/);
    const third = { ...s0, ranks: { ...s0.ranks, trials: { initiate: { passed: false, fails: 3, lastDay: day - 130 } } } };
    expect(selectTrialBlock(third, 'initiate')).toBeNull();
    const r = player(third, [{ type: 'trialAttempted', trial: 'initiate' }]);
    expect(r.rejected).toEqual([]);
    expect(r.state.ranks.pendingChoice).toBe(false);
  }, 120_000);

  it('the full path from 7 to Padawan passes on most seeds (no dice chosen)', async () => {
    let chosen = 0;
    const SEEDS = 6;
    for (let k = 0; k < SEEDS; k++) {
      let session: Session = await jared(`ftpath${k}`);
      const reply = narrative('The days pass at the Temple.');
      const { deps: d } = deps(Array.from({ length: 400 }, () => reply));
      for (let i = 0; i < 120 && session.state.ranks.rank === 'initiate' && session.state.ranks.corps === null; i++) {
        // m9-padawan-tune (D-611): before the Ruusan Reformation the second test is the lightsaber build.
        if (session.state.padawanPath.gathering.status === 'trialBuild') {
          session = { ...session, state: player(session.state, [{ type: 'lightsaberDesigned', design: { style: 'straight', material: 'durasteel', length: 'standard', emitter: 'plain' } }]).state };
          continue;
        }
        if (selectTrialBlock(session.state, 'initiate') === null) {
          session = { ...session, state: player(session.state, [{ type: 'trialAttempted', trial: 'initiate' }]).state };
          continue;
        }
        // m9-padawan-path (D-606): the Apprentice Tournament chooses the master for a Jedi entrant.
        if (selectTournamentOpen(session.state)) {
          session = { ...session, state: player(session.state, [{ type: 'tournamentFought' }]).state };
          continue;
        }
        session = (await playTurn(d, session, { kind: 'choice', choice: { label: 'Skip ahead', intent: { actionType: 'train' }, pacingHint: 'montage', spanDays: 31 } as never })).session;
      }
      if (session.state.ranks.rank === 'padawan') chosen++;
    }
    console.info(`[trials] full path: ${chosen} of ${SEEDS} seeds chosen as a Padawan`);
    expect(chosen).toBeGreaterThanOrEqual(SEEDS - 1);
  }, 300_000);
});
