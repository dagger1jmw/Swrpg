// Shared helpers for the m9-playtest7 tests (tests/m9/playtest7.test.ts and playtest7b.test.ts).
import { expect } from 'vitest';
import { REGISTRY } from '../../src/state/registry';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { intentSchema } from '../../src/ai/schemas/intent';
import { runDevCommand } from '../../src/turn/devCommands';

export const ev = (s: GameState, events: object[], source: 'ai' | 'engine' | 'dev' | 'player' = 'engine') => applyEvents(REGISTRY, s, events, { source });
export const start = (s: GameState, cmd: string): GameState => {
  const r = runDevCommand(REGISTRY, { ...s, character: { ...s.character, testCharacter: true } }, cmd);
  expect(r.ok, r.line).toBe(true);
  return r.state;
};
export const intent = (o: object) => intentSchema.parse({ actionType: 'other', targets: [], references: [], unknownNames: [], ...o });
export const skip = (days: number) => intent({ actionType: 'train', requestedPacing: days >= 7 ? 'timeSkip' : 'montage', requestedSpan: { amount: days, unit: 'days' } });
/** The state moved to a year (BBY), the character's age kept. */
export const atYear = (s0: GameState, bby: number): GameState => {
  const day = s0.clock.now.day + Math.round((3661 - bby) * 368);
  return { ...s0, character: { ...s0.character, birthDay: s0.character.birthDay + (day - s0.clock.now.day) }, clock: { ...s0.clock, now: { ...s0.clock.now, day } }, duty: { ...s0.duty, since: day }, ranks: { ...s0.ranks, since: day } };
};
