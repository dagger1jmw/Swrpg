// m9-playtest6 item 5 (Fable's mission playtest on da91c11): captivity. Seen on Devaron, Day 11 of Month 5, 3,661 BBY: released
// on day 14 with "the captors let the player character go"; the cards never said the character was held; travel was offered.
import { describe, expect, it } from 'vitest';
import { CAPTIVITY_LIMIT_DAYS } from '../../src/data/captivity.config';
import { absDayFromDate } from '../../src/engine/calendar';
import { seedRng } from '../../src/engine/rng';
import { selectDutyLine } from '../../src/features/duty/selectors';
import { selectPrisonerLine } from '../../src/features/world/selectors';
import { advanceTime } from '../../src/state/advanceTime';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import type { Registry } from '../../src/state/types';
import type { Choice } from '../../src/ai/schemas/compose';
import { capturedCannot } from '../../src/turn/pipeline';
import { missionChoices } from '../../src/turn/missionTurn';

const START = absDayFromDate({ year: -3661, month: 5, day: 11 });
const FAST: Registry<GameState> = REGISTRY.map((f) => {
  if (f.id === 'world') return f;
  const { onTimeAdvanced: _hook, ...rest } = f;
  return rest;
});
const padawan = (): GameState => {
  const s = createInitialState<GameState>(FAST, {
    campaignId: 'c',
    branchId: 'b',
    seed: 'cap6',
    start: { day: START, second: 8 * 3600 },
    character: { name: 'Kael', birthDay: START - 17 * 368, path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    rank: 'padawan',
  });
  const r = applyEvents(FAST, s, [{ type: 'npcIntroduced', name: 'Master Orren Vash', species: 'human', faction: 'jediOrder', role: 'jediMaster', ageApprox: 50, description: '' }], { source: 'engine' });
  const id = Object.values(r.state.npcs.byId).find((n) => n.name === 'Master Orren Vash')!.id;
  return applyEvents(FAST, r.state, [{ type: 'masterSet', npcRef: id }], { source: 'engine' }).state;
};
const began = { type: 'captivityBegan', source: 'fight', sourceId: 'fight-1', group: '4 Devaronian raiders', kind: 'thug', names: [], weapon: null, security: 110, atAbs: START * 86_400 + 8 * 3600 };
const held = (s: GameState): GameState => applyEvents(FAST, s, [began], { source: 'engine' }).state;
const pass = (s: GameState, days: number): GameState => advanceTime(FAST, s, { seconds: days * 86_400, reason: 't', source: 'turnDraft' }).state;

describe('item 5: captivity', () => {
  it('a Jedi is never simply let go at the limit: rescued by the master, exchanged, or moved on', () => {
    const ends = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const s0 = held(padawan());
      const x = pass({ ...s0, meta: { ...s0.meta, rngState: seedRng(`lim${i}`) } }, CAPTIVITY_LIMIT_DAYS + 1);
      const news = x.world.captivityNews?.text ?? '';
      if (!x.world.captivity) ends.add(news.split(':')[0]!);
      expect(news).not.toMatch(/let (you|the player character) go|player character/);
    }
    expect([...ends].every((e) => /^(Master Orren Vash came for you and broke you out|you were exchanged for prisoners your side held)$/.test(e)), [...ends].join(' | ')).toBe(true);
    expect(ends.size).toBeGreaterThan(0);
  });

  it('the cards say the character is a prisoner', () => {
    const s = pass(held(padawan()), 2);
    expect(selectPrisonerLine(s)).toBe('Prisoner of 4 Devaronian raiders (held 2 days)');
    expect(selectDutyLine(s)).toMatch(/^A prisoner of 4 Devaronian raiders/);
    expect(selectPrisonerLine(padawan())).toBeNull();
  });

  it('no travel or "head back" choice is offered while held', () => {
    const s = held(padawan());
    expect(missionChoices(s)).toEqual([]);
    const c = (label: string, actionType = 'other'): Choice => ({ label, intent: { actionType } }) as Choice;
    expect(capturedCannot(c('Board a shuttle to Coruscant', 'travel'))).toBe(true);
    expect(capturedCannot(c('Head back to the Temple'))).toBe(true);
    expect(capturedCannot(c('Return to the forward base'))).toBe(true);
    expect(capturedCannot(c('Test the cell door'))).toBe(false);
    expect(capturedCannot(c('Reach out to your master through the Force'))).toBe(false);
  });
});
