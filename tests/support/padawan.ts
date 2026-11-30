// Test support for the Padawan path (m9-padawan-tune, D-608 to D-612): characters on their own timelines (the tournament day of
// their own year: never a clock moved back across the years, which left the old calibration's ages negative), the Average and
// Jared before and after the Ruusan Reformation, and the build's design.
import { createMemoryStorage } from '../../src/persist/storage';
import { dateFromAbsDay } from '../../src/engine/calendar';
import { tournamentDay } from '../../src/features/padawanPath/rules';
import { advanceByRoutine } from '../../src/state/advanceRoutine';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createCampaign } from '../../src/turn/campaign';
import { devCharacter } from './fightHarness';
import { JARED_INPUT } from '../repro/_jared';

export const DESIGN = (style = 'straight') => ({ style, material: 'durasteel', length: 'standard', emitter: 'plain' });
export const player = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'player' });
export const engine = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'engine' });
export const passed = (s: GameState): GameState => engine(s, [{ type: 'flagSet', flag: 'initiateTrialsPassed' }]).state;

/** Lives the routine on to an absolute day (a montage jump; stops are resumed). */
export function liveTo(s0: GameState, day: number): GameState {
  let s = s0;
  for (let i = 0; i < 80 && s.clock.now.day < day; i++) s = advanceByRoutine(REGISTRY, s, { untilAbs: day * 86_400 + 9 * 3600, reason: 'montage', jump: true }).state;
  return s;
}

/** The first day of the next month (the calendar's months, not 31 days). */
export function nextMonthStart(day: number): number {
  let d = day + 1;
  while (dateFromAbsDay(d).day !== 1) d++;
  return d;
}

/** The Average on a tournament day at a training age (a test start dated on the day itself). */
export const averageOn = async (age: number, year: number): Promise<GameState> => passed(await devCharacter('initiate', age, { year, month: 6, day: 15 }));

/** Jared's character (the playtest's creation input), born `shift` years later than in the playtest (0: 3,669 BBY, start 3,661 BBY). */
export async function jaredAt(campaignId: string, shift = 0, traits?: Partial<NonNullable<typeof JARED_INPUT.traits>>): Promise<GameState> {
  const input = {
    ...JARED_INPUT,
    birthDate: { ...JARED_INPUT.birthDate, year: JARED_INPUT.birthDate.year + shift },
    startDate: { ...JARED_INPUT.startDate, year: JARED_INPUT.startDate.year + shift },
    ...(traits ? { traits: { ...JARED_INPUT.traits!, ...traits } } : {}),
  };
  return (await createCampaign(REGISTRY, createMemoryStorage(), input as never, { campaignId, branchId: 'b1' }, 'x')).state;
}

/** Jared lived on to a year's tournament (or selection) day, with the Trials passed. */
export const jaredOnDay = (s: GameState, year: number): GameState => passed(liveTo(s, tournamentDay(year)));

/** Earlier selections that chose no one (the selection index k = n + 1), on the days of the previous years. */
export function withPriorSelections(s: GameState, n: number): GameState {
  const now = s.clock.now.day;
  const recs = Array.from({ length: n }, (_, i) => ({ year: 0, day: now - 368 * (n - i), profile: null, opponents: [], chosenBy: null, master: null, reason: null, others: [], kind: 'tournament' as const }));
  return { ...s, padawanPath: { ...s.padawanPath, tournaments: [...s.padawanPath.tournaments, ...recs] } };
}

/** The character holding these traits instead of their own temperament (the rest kept). */
export function withTemperament(s: GameState, id: string): GameState {
  const keep = s.traits.held.filter((h) => !['curious', 'ambitious', 'hotHeaded', 'reckless', 'patient', 'cautious', 'proud', 'stubborn', 'reserved', 'witty', 'disciplined', 'compassionate', 'idealistic', 'loyal'].includes(h.id));
  return { ...s, traits: { ...s.traits, held: [...keep, { id, since: s.clock.now.day, source: 'creation' as const }] } } as GameState;
}
