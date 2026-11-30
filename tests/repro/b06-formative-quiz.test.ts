// B6 (REPRO, expected to FAIL on 8cda5ba): the youngling's formative quiz, taken at the first long skip (age about 8.9),
// asks "The Gathering" (the crystal cave) and nothing follows from it: no time passes, no crystal, no lightsaber, no trials.
// Root cause:
//  - src/data/formativeEvents.ts:122 gives init.gathering ages [8, 13]; src/features/traits/rules.ts:359-360 (eventFits)
//    only asks whether that band overlaps the skipped window, and quizPlan (rules.ts:424, QUIZ_LIMITS.minScenes 4) must
//    fill four scenes from a one-year window, so an 8-year-old who has not sat the Initiate Trials (minimum age 10,
//    data/rankMinimums.ts:85) gets the Gathering;
//  - the quiz is by design a look BACK over the days the skip already passed (traits/index.ts:338-352 sets the window
//    from the skip; the formativeQuizTaken handler, index.ts:122-193, writes facts, traits, bonds and nudges only). It
//    never advances the clock and grants nothing, so a scene worded as a milestone reads as one that did not happen.
import { describe, expect, it } from 'vitest';
import { FORMATIVE_EVENT_BY_ID } from '../../src/data/formativeEvents';
import { INITIATE_TRIALS } from '../../src/data/rankMinimums';
import { selectExactAge } from '../../src/features/character/selectors';
import { selectHasFlag } from '../../src/features/flags/selectors';
import { selectQuizPlan } from '../../src/features/traits/selectors';
import { advanceTime } from '../../src/state/advanceTime';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { jared } from './_jared';

/** Skips in 92-day montages, resumed after every interruption, until the quiz comes due (as the player did). */
async function quizDue(): Promise<GameState> {
  let s = (await jared('b6')).state;
  for (let i = 0; i < 60 && s.traits.quiz.status === 'pending'; i++) s = advanceTime(REGISTRY, s, { seconds: 92 * 86_400, reason: 'montage', source: 'turnDraft', jump: true }).state;
  expect(s.traits.quiz.status).toBe('due');
  return s;
}

describe('B6: the youngling’s formative quiz', () => {
  it('does not ask the Gathering (the crystal cave) of an Initiate under the Trials age who has not passed them', async () => {
    const s = await quizDue();
    const age = selectExactAge(s);
    expect(age).toBeLessThan(INITIATE_TRIALS.minAge);
    expect(selectHasFlag(s, 'initiateTrialsPassed')).toBe(false);
    const titles = selectQuizPlan(s)!.events.map((id) => FORMATIVE_EVENT_BY_ID.get(id)!.title);
    expect(titles, `age ${age.toFixed(2)}, scenes: ${titles.join(' | ')}`).not.toContain('The Gathering');
  });

  it('documents the design (passes): taking the quiz moves no time and changes neither rank nor possessions', async () => {
    const s = await quizDue();
    const answers = selectQuizPlan(s)!.events.map((id) => ({ eventId: id, choiceId: FORMATIVE_EVENT_BY_ID.get(id)!.choices[0]!.id }));
    const r = applyEvents(REGISTRY, s, [{ type: 'formativeQuizTaken', answers }], { source: 'player' });
    expect(r.rejected).toEqual([]);
    expect(r.state.clock.now).toEqual(s.clock.now);
    expect(r.state.ranks.rank).toBe('initiate');
    expect(r.state.possessions).toEqual(s.possessions);
  });
});
