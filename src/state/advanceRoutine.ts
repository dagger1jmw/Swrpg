// The routine day loop (architecture §9, §10; training-routines §6-7; D-130). Montages, time skips and
// the lifetime test advance through here, one day at a time:
//   free time (rest) until bedtime -> sleep until the wake time -> sleepCompleted ->
//   the scheduler's plan for the day: each session through resolveTraining (the same code path as a
//   story turn's training) and advanceTime with occupation activity; the conditional rests and the gaps
//   around locked blocks as rest.
// The routine's sessions are §10 slot 1: they happen during the day, so every day-end hook (health,
// progression, ..., world, pacing) runs after them, at midnight, in registry order. Midnight falls in the
// night's sleep for any normal routine. A hook's interruption stops the loop; an interruption during the
// night lets the sleep finish, so the story resumes in the morning (Q48). Pure.
import { selectAtHome } from '../features/duty/home';
import { formatDate } from '../engine/calendar';
import { selectFatigue, selectMaxFraction } from '../features/health/selectors';
import { resolveTraining, type SpeedParts } from '../features/progression/selectors';
import { planDay, selectActiveRoutine, selectFillCredit, type PlannedBlock } from '../features/routines/selectors';
import { advanceTime } from './advanceTime';
import { applyEvents, type AppliedEvent, type RejectedEvent, type UnknownRef } from './applyEvents';
import type { GameState } from './gameState';
import type { GameEvent, Occupation, Registry } from './types';

const DAY = 86_400;

export interface SessionLog {
  activityId: string;
  skillId: string;
  hours: number;
  /** XP credited per skill (rounded to 0.01). */
  credited: Record<string, number>;
  outcome: string;
  refused?: string;
  /** The challenge factor of the drill (a gap below -20 is an easy drill, training-routines §5). */
  challenge?: number;
  notes?: string[];
  /** A fill block (the budget's free hours) rather than a fixed one (Order, locked, daily life); pace measurement reads it. */
  fill?: boolean;
  /** XP the 4.0x clamp discarded per skill (rounded to 0.01; the card's). */
  discarded?: Record<string, number>;
  /** The card's session factors (reports: intensity, effective hours, outcome, instruction, each primary's M parts). */
  factors?: { intensity: string; effectiveHours: number; outcomeMult: number; instruction: number; speed: Record<string, SpeedParts> };
}

export interface DayLog {
  /** Absolute day (the waking day). */
  day: number;
  label: string;
  trainingDay: boolean;
  recovery: boolean;
  sessions: SessionLog[];
  hoursTrained: number;
  /** Scheduling and adjustment notes (training-routines §6). */
  notes: string[];
  /** Notices from the day's hooks (birthdays, world events, thread deadlines, ...). */
  notices: string[];
  endF: number;
}

export interface RoutineAdvanceResult {
  state: GameState;
  applied: AppliedEvent[];
  rejected: RejectedEvent[];
  notices: string[];
  unknownRefs: UnknownRef[];
  days: DayLog[];
  secondsAdvanced: number;
  interrupted?: { reason: string; day: number };
}

/** The first wake time at or after `abs` (absolute seconds). */
export function nextWakeAbs(abs: number, wakeSecond: number): number {
  const day = Math.floor(abs / DAY);
  const today = day * DAY + wakeSecond;
  return today >= abs ? today : today + DAY;
}

const absOf = (s: GameState): number => s.clock.now.day * DAY + s.clock.now.second;

/**
 * Runs the routine until `untilAbs` (normally a wake time), or until a hook interrupts. `untilAbs` is
 * clamped so the loop always ends at a wake time.
 */
/** Why a skip stops this morning for a home day, or null (opt-2 D5). */
function homeDayStop(s: GameState, freeDay: boolean, setting: boolean): string | null {
  const d = s.duty;
  if (d.status !== 'home' || !selectAtHome(s)) return null;
  if (d.homeDay === s.clock.now.day) return 'A home day after the mission';
  if (setting && freeDay) return 'A free day at home';
  return null;
}

export function advanceByRoutine(registry: Registry<GameState>, initial: GameState, opts: { untilAbs: number; reason: string; jump?: boolean; rest?: boolean; homeDays?: boolean; longJump?: boolean }): RoutineAdvanceResult {
  const jump = opts.jump ?? true;
  const firstDay = initial.clock.now.day;
  let state = initial;
  const applied: AppliedEvent[] = [];
  const rejected: RejectedEvent[] = [];
  const notices: string[] = [];
  const unknownRefs: UnknownRef[] = [];
  const days: DayLog[] = [];
  const startAbs = absOf(state);
  let interrupted: { reason: string; day: number } | undefined;
  let dayNotices: string[] = [];

  const apply = (events: readonly GameEvent[]): AppliedEvent[] => {
    const r = applyEvents(registry, state, events, { source: 'engine' });
    state = r.state;
    applied.push(...r.applied);
    rejected.push(...r.rejected);
    notices.push(...r.notices);
    dayNotices.push(...r.notices);
    unknownRefs.push(...r.unknownRefs);
    return r.applied;
  };
  // The jump's very first time step stopped (m9-playtest8 item 6): a stop that stood from the start.
  let firstStepStopped = false;
  /** Advances `seconds`; returns false when a hook interrupted. */
  const pass = (seconds: number, occupation: Occupation, why: string): boolean => {
    const secs = Math.round(seconds);
    if (secs <= 0) return true;
    const first = absOf(state) === startAbs;
    const r = advanceTime(registry, state, { seconds: secs, reason: why, source: 'turnDraft', occupation, jump, ...(opts.longJump ? { longJump: true } : {}) });
    state = r.state;
    applied.push(...r.applied);
    rejected.push(...r.rejected);
    notices.push(...r.notices);
    dayNotices.push(...r.notices);
    unknownRefs.push(...r.unknownRefs);
    if (r.interrupted !== undefined && !interrupted) {
      interrupted = { reason: r.interrupted, day: state.clock.now.day };
      firstStepStopped = first;
      return false;
    }
    return true;
  };
  /** Everything the run has done so far, to go back to (m9-playtest8 item 6). */
  const capture = () => ({ state, applied: [...applied], rejected: [...rejected], notices: [...notices], dayNotices: [...dayNotices], unknownRefs: [...unknownRefs], days: [...days], interrupted, firstStepStopped });
  const restore = (c: ReturnType<typeof capture>): void => {
    state = c.state;
    applied.splice(0, applied.length, ...c.applied);
    rejected.splice(0, rejected.length, ...c.rejected);
    notices.splice(0, notices.length, ...c.notices);
    dayNotices = [...c.dayNotices];
    unknownRefs.splice(0, unknownRefs.length, ...c.unknownRefs);
    days.splice(0, days.length, ...c.days);
    interrupted = c.interrupted;
    firstStepStopped = c.firstStepStopped;
  };

  const runBlock = (b: PlannedBlock, effort: 'easy' | 'standard' | 'push', log: DayLog): boolean => {
    const plan = resolveTraining(state, {
      activityId: b.activityId,
      skillId: b.skillId,
      hours: b.hours,
      source: b.source,
      intensity: b.intensity,
      drillEffort: effort === 'push' ? 'push' : 'standard',
      ...(b.techniqueHours ? { techniqueHours: b.techniqueHours } : {}),
      ...(b.noFatigueWillpower ? { noFatigueWillpower: true } : {}),
    });
    if (!plan.ok) {
      log.sessions.push({ activityId: b.activityId, skillId: b.skillId, hours: 0, credited: {}, outcome: 'refused', refused: plan.reason });
      log.notes.push(`refused: ${plan.reason}`);
      return true;
    }
    state = { ...state, meta: { ...state.meta, rngState: plan.rng } };
    apply(plan.events);
    // Teachers and partners grow closer through shared sessions (architecture §9, D-137).
    const npc = plan.card.instruction.teacherId ?? plan.card.instruction.partnerId;
    if (npc) apply([{ type: 'sharedTraining', npcId: npc, hours: plan.hours }]);
    const c = plan.card;
    log.sessions.push({
      activityId: b.activityId,
      skillId: b.skillId,
      hours: plan.hours,
      credited: c.credited,
      outcome: c.outcome,
      challenge: c.challenge,
      notes: c.notes,
      ...(b.fill ? { fill: true } : {}),
      ...(Object.keys(c.discarded).length ? { discarded: c.discarded } : {}),
      factors: { intensity: c.intensity, effectiveHours: c.effectiveHours, outcomeMult: c.outcomeMult, instruction: c.instruction.factor, speed: c.speed },
    });
    log.hoursTrained += plan.hours;
    return pass(plan.hours * 3600, 'activity', `routine: ${plan.card.activityName}`);
  };

  // A skip begun after the wake time trains the rest of its first day from the current hour (m9-playtest-fixes A10, D-598): that day
  // was free time, in no count, and its training lost.
  let partialDay = jump && (() => {
    const r0 = selectActiveRoutine(state);
    const sec = state.clock.now.second;
    return sec > r0.wakeSecond && sec < r0.wakeSecond + DAY - r0.sleepHours * 3600;
  })();
  while (absOf(state) < opts.untilAbs && !interrupted) {
    const routine = selectActiveRoutine(state);
    const now = absOf(state);
    const wake = partialDay ? now : nextWakeAbs(now, routine.wakeSecond);
    const bedToday = state.clock.now.day * DAY + routine.wakeSecond + DAY - routine.sleepHours * 3600;
    const partial = partialDay;
    partialDay = false;
    if (wake !== now) {
      // Evening and night: free time until bedtime, then sleep to the wake time (D-52).
      const bed = wake - routine.sleepHours * 3600;
      if (now < bed && !pass(Math.min(bed, opts.untilAbs) - now, 'rest', 'routine: free time')) break;
      if (absOf(state) >= opts.untilAbs) break;
      const sleepFrom = absOf(state);
      const ok = pass(wake - sleepFrom, 'sleep', 'routine: sleep');
      // An interruption in the night: the sleep still finishes, so the story resumes in the morning.
      if (!ok && absOf(state) < wake) pass(wake - absOf(state), 'sleep', 'routine: sleep');
      apply([{ type: 'sleepCompleted', hours: Math.round(((absOf(state) - sleepFrom) / 3600) * 100) / 100 }]);
      if (interrupted) break;
      continue;
    }
    if (now >= opts.untilAbs) break;

    // Morning: the day's plan. Notices from the night (midnight hooks) belong to this day.
    // A skip that begins with this day's plan, before any time has passed: kept to go back to (m9-playtest8 item 6).
    const fresh = absOf(state) === startAbs ? capture() : null;
    // The player rests (D-199: "I rest for a week while a medic treats my arm"): rest and recovery days, no training.
    const planned = planDay(state, routine, selectFillCredit(state));
    // Home days (opt-2 D5): a skip stops on the morning after a mission (always), and on the routine's free day at home when
    // the setting asks; never on its own first morning (a resumed skip goes on), never on a mission (no free day there).
    if (jump && state.clock.now.day > firstDay) {
      const why = homeDayStop(state, !planned.trainingDay, opts.homeDays === true);
      if (why) {
        interrupted = { reason: why, day: state.clock.now.day };
        break;
      }
    }
    const plan = opts.rest ? { ...planned, trainingDay: false, recovery: true, items: [], notes: ['rest and recovery: the character rests'] } : planned;
    const log: DayLog = { day: state.clock.now.day, label: formatDate(state.clock.now.day), trainingDay: plan.trainingDay, recovery: plan.recovery, sessions: [], hoursTrained: 0, notes: [...plan.notes], notices: dayNotices, endF: 0 };
    days.push(log);
    if (plan.trainingDay && !plan.recovery) apply([{ type: 'routineDayPlanned', fillCredit: plan.fillCredit }]);
    for (const item of plan.items) {
      const t = absOf(state);
      // The partial first day ends at bedtime.
      if (partial && t >= Math.min(bedToday, opts.untilAbs)) break;
      const at = state.clock.now.day * DAY + item.startSecond;
      if (at > t && !pass(at - t, 'rest', 'routine: break')) break;
      if (item.kind === 'rest') {
        // §4 rule 5: rest between physical blocks only when f_phys has passed 0.7; a rest the plan needs to stay under the
        // tiredness limit is always taken (D-456: a rest before a trim).
        if ((!item.conditional || selectFatigue(state).p > 0.7) && !pass(item.hours * 3600, 'rest', 'routine: rest')) break;
        continue;
      }
      if (!runBlock(item, routine.effort, log)) break;
    }
    // A stop that stood from the skip's start (m9-playtest8 item 6: "The mission needs you" stopped a 7-day skip after its first 2 h block,
    // which had already paid its XP; skipped again, it paid again): the block's training is the time actually elapsed, which is none. The
    // run goes back to the start and passes one second, where a standing stop lands again; a stop that only came with the block's hours
    // (it does not land in that second) keeps the block as it was.
    if (interrupted && fresh && firstStepStopped && log.hoursTrained > 0) {
      const ran = capture();
      restore(fresh);
      if (!pass(1, 'rest', 'routine: the skip is stopped before it starts')) break;
      restore(ran);
    }
    log.endF = Math.round(selectMaxFraction(state) * 100) / 100;
    // The evening and the night collect the next day's notices.
    dayNotices = [];
    if (interrupted) break;
    // Next: free time and the night (loop top). Guard: a plan that ends past the next wake time moves on.
    if (absOf(state) === now) pass(1, 'rest', 'routine: free time');
  }
  const out: RoutineAdvanceResult = { state, applied, rejected, notices, unknownRefs, days, secondsAdvanced: absOf(state) - startAbs };
  if (interrupted) out.interrupted = interrupted;
  return out;
}
