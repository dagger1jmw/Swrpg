// The montage report (training-routines §8; architecture §9): what a jump did, built by code from the
// day loop's logs, the applied events and the state before and after. The AI receives it to write the
// narration and invents no stat outcomes. Pure.
import { SKILL_BY_ID } from '../data/skills';
import { FORM_TRANSFER_HOURS } from '../data/progression.config';
import { formatDate } from '../engine/calendar';
import { selectNpc } from '../features/npcs/selectors';
import { selectLevel, selectRust, selectSkillXp } from '../features/progression/selectors';
import { selectThread } from '../features/threads/selectors';
import type { AppliedEvent } from './applyEvents';
import type { DayLog, RoutineAdvanceResult } from './advanceRoutine';
import type { GameState } from './gameState';

export interface SkillChange {
  skillId: string;
  name: string;
  xp: number;
  levelBefore: number;
  levelAfter: number;
}

export interface MontageReport {
  level: 'montage' | 'timeSkip';
  fromDay: number;
  toDay: number;
  fromLabel: string;
  toLabel: string;
  requestedDays: number;
  /**
   * A skip run to an event rather than a length (m9-playtest3 item 5): its words ("until the Trials open"); requestedDays is then
   * only a cap and is never shown. Absent: a skip of requestedDays.
   */
  until?: string;
  /** Calendar days that passed; `days` has one entry per morning the routine was planned. */
  daysCompleted: number;
  trainingDays: number;
  restDays: number;
  /** Days held prisoner (m9-playtest6 item 15): days without training while captive; absent when none. Not in restDays. */
  captiveDays?: number;
  hoursTrained: number;
  interrupted: { reason: string; day: number; label: string } | null;
  /** A skip to an event that got there (m9-playtest8b item 5): its stop is the event itself, not an early stop. */
  reached?: boolean;
  skills: SkillChange[];
  breakthroughs: number;
  willpowerXp: number;
  /**
   * New forms' fundamentals ramps this skip moved (m9-playtest2 item 3, D-636): "Makashi: fundamentals 12 of 20 h, +2,540 XP so
   * far". Absent in older reports.
   */
  fundamentals?: { skillId: string; name: string; hours: number; of: number; xp: number }[];
  rust: { cleared: { skillId: string; from: number; to: number }[]; gained: { skillId: string; from: number; to: number }[] };
  /** Injuries arrive with health in M5. */
  injuries: string[];
  relationships: { npcId: string; name: string; from: number; to: number }[];
  /** World events, thread deadlines, tier crossings and other notices, in order. */
  events: { day: number; label: string; text: string; significant: boolean }[];
  /** Automatic adjustments and scheduling notes with how many days each applied (training-routines §6). */
  adjustments: { note: string; days: number }[];
  /** One line per day for the day-by-day view. */
  days: { day: number; label: string; hours: number; trained: string[]; notes: string[]; events: string[] }[];
}

/** The day a captivity ended in this run (the captivity news written), or null while still held. */
const captivityEndDay = (after: GameState): number | null => (after.world.captivity ? null : after.clock.now.day);

const round = (x: number, d = 2): number => Math.round(x * 10 ** d) / 10 ** d;

export function buildMontageReport(before: GameState, run: RoutineAdvanceResult, opts: { level: 'montage' | 'timeSkip'; requestedDays: number }): MontageReport {
  const after = run.state;
  const skills: SkillChange[] = [];
  const ids = new Set([...Object.keys(before.progression.skills), ...Object.keys(after.progression.skills)]);
  for (const id of ids) {
    const xp = selectSkillXp(after, id) - selectSkillXp(before, id);
    if (xp < 0.05) continue;
    skills.push({ skillId: id, name: SKILL_BY_ID.get(id)?.name ?? id, xp: round(xp, 1), levelBefore: selectLevel(before, id), levelAfter: selectLevel(after, id) });
  }
  skills.sort((a, b) => b.xp - a.xp);

  const cleared: MontageReport['rust']['cleared'] = [];
  const gained: MontageReport['rust']['gained'] = [];
  for (const id of ids) {
    const a = selectRust(before, id);
    const b = selectRust(after, id);
    if (b < a - 0.0005) cleared.push({ skillId: id, from: round(a, 3), to: round(b, 3) });
    else if (b > a + 0.0005) gained.push({ skillId: id, from: round(a, 3), to: round(b, 3) });
  }

  const relationships: MontageReport['relationships'] = [];
  for (const [id, r] of Object.entries(after.relationships.byNpcId)) {
    const from = before.relationships.byNpcId[id]?.value ?? 0;
    if (Math.abs(r.value - from) >= 0.5) relationships.push({ npcId: id, name: selectNpc(after, id)?.name ?? id, from: round(from, 1), to: round(r.value, 1) });
  }

  const events: MontageReport['events'] = [];
  const dayOf = (a: AppliedEvent): number => Number(a.event['day'] ?? after.clock.now.day);
  for (const a of run.applied) {
    const e = a.event;
    if (e.type === 'worldEventRolled') events.push({ day: dayOf(a), label: formatDate(dayOf(a)), text: String(e['summary']), significant: e['significant'] === true });
    else if (e.type === 'threadEscalated') {
      const t = selectThread(after, String(e['threadRef']));
      const lv = Number(e['level']);
      events.push({ day: after.clock.now.day, label: '', text: `"${t?.title ?? e['threadRef']}" ${lv === 3 ? 'is overdue' : lv === 2 ? 'reached its deadline' : 'is due soon'}`, significant: lv >= 2 });
    }
  }
  // Day labels for thread events come from the day logs' notices (the hook ran that night).
  for (const d of run.days) for (const n of d.notices) if (!n.startsWith('World:') && !events.some((x) => x.text === n)) events.push({ day: d.day, label: d.label, text: n, significant: false });
  // The night that stopped the skip has no day log of its own: its notices (the Trials opening, a warning) were lost (A9, D-599).
  if (run.interrupted) for (const n of run.notices) if (!n.startsWith('World:') && !events.some((x) => x.text === n)) events.push({ day: after.clock.now.day, label: '', text: n, significant: true });
  for (const ev of events) if (!ev.label) ev.label = formatDate(ev.day);
  events.sort((x, y) => x.day - y.day);

  const counts = new Map<string, number>();
  for (const d of run.days) for (const n of new Set(d.notes)) counts.set(n, (counts.get(n) ?? 0) + 1);
  const adjustments = [...counts.entries()].map(([note, days]) => ({ note, days })).sort((a, b) => b.days - a.days);

  const trainedDays = run.days.filter((d) => d.trainingDay && !d.recovery && d.hoursTrained > 0).length;
  const captiveDays = before.world.captivity ? run.days.filter((d) => !(d.trainingDay && !d.recovery && d.hoursTrained > 0) && (d.day < (captivityEndDay(after) ?? Infinity))).length : 0;
  const breakthroughs = run.days.reduce((a, d) => a + d.sessions.filter((s) => s.outcome === 'breakthrough').length, 0);
  const willpowerXp = round(selectSkillXp(after, 'willpower') - selectSkillXp(before, 'willpower'), 1);
  const rampB = before.progression.formRamp ?? {};
  const rampA = after.progression.formRamp ?? {};
  const fundamentals = Object.entries(rampA)
    .filter(([id, a]) => a.hours !== rampB[id]?.hours)
    .map(([id, a]) => ({ skillId: id, name: SKILL_BY_ID.get(id)?.name ?? id, hours: round(a.hours, 1), of: FORM_TRANSFER_HOURS, xp: Math.round(a.given) }));
  const days = run.days.map((d: DayLog) => ({
    day: d.day,
    label: d.label,
    hours: round(d.hoursTrained, 1),
    trained: [...new Set(d.sessions.filter((s) => !s.refused).map((s) => SKILL_BY_ID.get(s.skillId)?.name ?? s.skillId))],
    notes: d.recovery ? ['recovery day'] : d.trainingDay ? [] : ['rest day'],
    events: d.notices,
  }));
  const interrupted = run.interrupted ? { ...run.interrupted, label: formatDate(run.interrupted.day) } : null;
  return {
    level: opts.level,
    fromDay: before.clock.now.day,
    toDay: after.clock.now.day,
    fromLabel: formatDate(before.clock.now.day),
    toLabel: formatDate(after.clock.now.day),
    requestedDays: opts.requestedDays,
    // Calendar days that passed (the start day to the day the jump ended), not mornings planned (D-142).
    daysCompleted: jumpDays(before.clock.now.day, after.clock.now.day),
    // A training day is a day trained (m9-playtest6 item 15: "N training days" for a rest skip or a captivity); a day without
    // training is a rest day, or a day held while a prisoner.
    trainingDays: trainedDays,
    restDays: run.days.length - trainedDays - captiveDays,
    ...(captiveDays ? { captiveDays } : {}),
    hoursTrained: round(run.days.reduce((a, d) => a + d.hoursTrained, 0), 1),
    interrupted,
    skills,
    breakthroughs,
    willpowerXp,
    ...(fundamentals.length ? { fundamentals } : {}),
    rust: { cleared, gained },
    injuries: [],
    relationships,
    events,
    adjustments,
    days,
  };
}

/**
 * The one day count of a skip (m9-playtest-fixes A10, D-598): calendar days from the day it began to the day it ended. The card,
 * the chapter's reason and the narrator's report all read it; the day loop logs every one of those days (a skip begun after the
 * wake time trains the rest of its first day), so training days + rest days = this.
 */
export const jumpDays = (fromDay: number, toDay: number): number => Math.max(0, toDay - fromDay);

/** The skip's days in words (m9-playtest6 item 15): training, rest and held days, each only when there are any. */
export function daysWords(r: Pick<MontageReport, 'trainingDays' | 'restDays' | 'captiveDays'>): string {
  const n = (x: number, one: string): string => `${x} ${one}${x === 1 ? '' : 's'}`;
  const parts = [r.trainingDays ? n(r.trainingDays, 'training day') : '', r.restDays ? (r.trainingDays ? n(r.restDays, 'rest or recovery day') : `${n(r.restDays, 'day')} of rest`) : '', r.captiveDays ? n(r.captiveDays, 'day') + ' held prisoner' : ''].filter(Boolean);
  return parts.join(', ') || 'no days';
}
