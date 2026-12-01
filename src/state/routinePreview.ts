// Routine preview (training-routines §5): shown before the player approves a routine. It runs the routine
// for 7 days on a copy of the state through the real day loop (no world rolls, nothing is kept) and reports
// the typical day, its tiredness curve, the projected XP per skill per week, and warnings. Pure.
import { ACTIVITY_BY_ID } from '../data/activities';
import { RUST } from '../data/progression.config';
import { CATEGORY_RULES, SKILL_BY_ID } from '../data/skills';
import { formatClock } from '../engine/calendar';
import { challengeFactor } from '../engine/challenge';
import { selectCapacities, selectSkillXp } from '../features/progression/selectors';
import { orderBlocks, planDay, projectDay, routineSchema, selectPlanForms, type PlannedBlock, type Routine } from '../features/routines/selectors';
import { selectInjuredSkills, selectMeters, selectWounds } from '../features/health/selectors';
import { afterSleep } from '../engine/fatigue';
import { advanceByRoutine } from './advanceRoutine';
import { applyEvents } from './applyEvents';
import type { GameState } from './gameState';
import type { Registry } from './types';

export interface PreviewItem {
  start: string;
  kind: 'train' | 'rest';
  label: string;
  hours: number;
  skillId?: string;
  source?: string;
  fixed?: boolean;
  locked?: boolean;
}

export interface RoutinePreview {
  ok: boolean;
  error?: string;
  typicalDay: PreviewItem[];
  budget: number;
  projectedEndF: number;
  /** Tiredness through the typical day (fractions of capacity). */
  curve: { hour: number; fp: number; fm: number }[];
  weeklyXp: { skillId: string; name: string; xp: number }[];
  trainingDaysPerWeek: number;
  warnings: string[];
  /** The day's split, always stated (A4, D-592): "Order 3 h · locked 1 h · your priorities 1 h". */
  split: string;
  /** The week's training days in words, with why they differ from the days set (m9-playtest2 item 13). */
  weekNote?: string;
}

/** "6 training days" or "5 training days (6 a week set; 1 recovery day)" (item 13). */
function weekNote(days: readonly { trainingDay: boolean; recovery: boolean; hoursTrained: number }[], set: number): string {
  const train = days.filter((d) => d.trainingDay && !d.recovery).length;
  const n = (k: number, w: string): string => `${k} ${w}${k === 1 ? '' : 's'}`;
  const head = n(train, 'training day');
  const rec = days.filter((d) => d.trainingDay && d.recovery).length;
  const empty = days.filter((d) => d.trainingDay && !d.recovery && d.hoursTrained <= 0).length;
  const want = Math.round(set * (days.length / 7));
  if (train >= want && !empty) return head;
  const why = [rec ? n(rec, 'recovery day') : '', empty ? `${n(empty, 'day')} with no hours left` : '', !rec && !empty ? `the ${set} days a week fall unevenly across this ${days.length}-day window` : ''].filter(Boolean).join('; ');
  return `${head} (${set} a week set; ${why})`;
}

const EASY_DRILL_CHALLENGE = challengeFactor(-20);
const sourceLabel = (b: PlannedBlock): string => (b.source.kind === 'npc' || b.source.kind === 'partner' || b.source.kind === 'record' ? `${b.source.kind} ${b.source.id}` : b.source.kind);

export function previewRoutine(registry: Registry<GameState>, initial: GameState, routineIn: Routine): RoutinePreview {
  const parsed = routineSchema.safeParse(routineIn);
  const empty: RoutinePreview = { ok: false, typicalDay: [], budget: 0, projectedEndF: 0, curve: [], weeklyXp: [], trainingDaysPerWeek: 0, warnings: [], split: '' };
  if (!parsed.success) return { ...empty, error: parsed.error.issues[0]?.message ?? 'invalid routine' };
  const set = applyEvents(registry, initial, [{ type: 'routineSet', routine: parsed.data }], { source: 'player' });
  if (set.rejected.length) return { ...empty, error: set.rejected[0]!.reason };
  const s = set.state;
  const routine = parsed.data;

  // The typical day: today's plan as if it were a training day (the week below shows the real pattern).
  const typical = planDay(s, { ...routine, daysPerWeek: 7 }, s.routines.fillCredit, { fromSleep: true });
  const items: PreviewItem[] = typical.items.map((it) =>
    it.kind === 'rest'
      ? { start: formatClock(it.startSecond), kind: 'rest', label: 'Rest (if tired)', hours: it.hours }
      : {
          start: formatClock(it.startSecond),
          kind: 'train',
          label: ACTIVITY_BY_ID.get(it.activityId)?.name ?? it.activityId,
          hours: it.hours,
          skillId: it.skillId,
          source: sourceLabel(it),
          fixed: it.fixed,
          locked: it.locked,
        },
  );
  const blocks = typical.items.filter((x): x is PlannedBlock => x.kind === 'train');
  const curve = projectDay(orderBlocks(blocks.filter((b) => !b.locked)).concat(blocks.filter((b) => b.locked)), afterSleep(selectMeters(s), routine.sleepHours), selectCapacities(s)).curve;

  // A week through the real day loop: seven mornings (m9-playtest2 item 13: a preview opened after today's wake planned only six, so
  // 6 days a week set showed "5 training days").
  const wake = routine.wakeSecond;
  const untilAbs = (s.clock.now.day + 7 + (s.clock.now.second > wake ? 1 : 0)) * 86_400 + wake;
  const run = advanceByRoutine(registry, s, { untilAbs, reason: 'preview', jump: false });
  const weeklyXp: RoutinePreview['weeklyXp'] = [];
  for (const id of new Set([...Object.keys(s.progression.skills), ...Object.keys(run.state.progression.skills)])) {
    const xp = selectSkillXp(run.state, id) - selectSkillXp(s, id);
    if (xp >= 0.05) weeklyXp.push({ skillId: id, name: SKILL_BY_ID.get(id)?.name ?? id, xp: Math.round(xp * 10) / 10 });
  }
  weeklyXp.sort((a, b) => b.xp - a.xp);

  const warnings: string[] = [];
  const over = run.days.filter((d) => d.endF > 1.0).length;
  if (typical.projectedEndF > 1.0 || over) warnings.push(`Overtraining risk: ${over ? `${over} of 7 days end` : 'the typical day ends'} above tiredness 1.0.`);
  for (const n of typical.notes) if (/over the/.test(n)) warnings.push(n);
  // Skills that will start rusting: trained, not practiced this week, past the grace period by its end.
  const practiced = new Set(run.days.flatMap((d) => d.sessions.filter((x) => !x.refused).map((x) => x.skillId)));
  const end = run.state.clock.now.day;
  const rusting: string[] = [];
  for (const [id, st] of Object.entries(s.progression.skills)) {
    const def = SKILL_BY_ID.get(id);
    if (!def || st.xp <= 0 || practiced.has(id) || st.lastPracticedDay === null) continue;
    const grace = RUST[CATEGORY_RULES[def.category].rustRow].graceDays;
    if (end - (run.state.progression.skills[id]?.lastPracticedDay ?? st.lastPracticedDay) >= grace) rusting.push(def.name);
  }
  if (rusting.length) warnings.push(`Starting to rust (unused past the grace period): ${rusting.join(', ')}.`);
  const notes = run.days.flatMap((d) => d.sessions.flatMap((x) => x.notes ?? []));
  if (notes.some((n) => /no teaching benefit/.test(n))) warnings.push('A teacher is no longer ahead of you in a skill: look for a new teacher or a holocron.');
  const easy = [...new Set(run.days.flatMap((d) => d.sessions.filter((x) => (x.challenge ?? 1) <= EASY_DRILL_CHALLENGE + 1e-9).map((x) => SKILL_BY_ID.get(x.skillId)?.name ?? x.skillId)))];
  if (easy.length) warnings.push(`Easy drills (more than 20 levels below you): ${easy.join(', ')}. Find a harder drill or a teacher.`);
  const refused = [...new Set(run.days.flatMap((d) => d.sessions.filter((x) => x.refused).map((x) => x.refused!)))];
  for (const r of refused) warnings.push(`Refused: ${r}`);
  for (const n of new Set(run.days.flatMap((d) => d.notes))) if (/unavailable|trimmed/.test(n)) warnings.push(n);
  // The drill ceiling (25 + E, M5) and the injury adjustments (training-routines §5-6), from the typical day and the week.
  // Near-identical injury lines merge into one (m9-playtest6 item 12): the days' "injury: X rest until the wound heals" notes become
  // one line with every skill they name, and the bad wounds one line together.
  const dayNotes = [...new Set([...typical.notes, ...run.days.flatMap((d) => d.notes)])];
  const RESTING = /^injury: (.+) rest until the wound heals$/;
  const resting = [...new Set(dayNotes.flatMap((n) => RESTING.exec(n)?.[1]?.split(', ') ?? []))];
  for (const n of dayNotes) if (/drill ceiling|injury/.test(n) && !RESTING.test(n)) warnings.push(n);
  // A severe wound always shows its warning (m9-playtest5 item 10), whether or not today's plan holds a skill it rests.
  const injured = selectInjuredSkills(s).rest;
  const bad = selectWounds(s).filter((x) => ['severe', 'critical', 'mortal'].includes(x.severity));
  const names = [...new Set([...injured.map((k) => SKILL_BY_ID.get(k)?.name ?? k), ...resting])];
  const list = `${names.slice(0, 6).join(', ')}${names.length > 6 ? ' and more' : ''}`;
  if (bad.length) {
    const which = bad.map((w) => `a ${w.severity} wound (${Math.round(w.healProgress * 100)}% healed)`).join(', ');
    const one = bad.length === 1;
    warnings.push(`${which.charAt(0).toUpperCase()}${which.slice(1)}: ${names.length ? `${list} rest until ${one ? 'it heals' : 'they heal'}` : `rest ${one ? 'it until it heals' : 'them until they heal'}`}; training an injured part slows its healing and may make it worse.`);
  } else if (resting.length) warnings.push(`injury: ${list} rest until the wound heals`);
  // A form in the plan that gets no hours this week (D-174): the priorities leave it out, so it never starts or grows.
  const unused = Object.entries(selectPlanForms(s))
    .filter(([f, h]) => h > 0 && !practiced.has(f) && !injured.includes(f))
    .map(([f]) => SKILL_BY_ID.get(f)?.name ?? f);
  if (unused.length) warnings.push(`In your form plan but given no hours by your priorities: ${unused.join(', ')}. Add ${unused.length > 1 ? 'them' : 'it'} to the priorities or take ${unused.length > 1 ? 'them' : 'it'} out of the plan.`);

  // The split of the typical day (A4, D-592), and priorities that get under 1 h a week each, by name.
  const hoursOf = (pick: (b: PlannedBlock) => boolean): number => blocks.filter(pick).reduce((a, b) => a + b.hours, 0);
  const fmtH = (h: number): string => `${Math.round(h * 10) / 10} h`;
  // m9-playtest2 item 13 (D-646): the lines say what the day does. The saber class's give-back (D-592) is shown as its own part, the
  // daily-life blocks (outside the budget, D-427) apart from the Order's, and Order plus locked over the budget is warned of.
  const giveBack = typical.giveBack ?? 0;
  const lifeH = hoursOf((b) => b.life === true);
  const order = hoursOf((b) => b.fixed && !b.locked && b.life !== true) - giveBack;
  const lockedH = hoursOf((b) => b.locked === true);
  const free = hoursOf((b) => b.fill);
  const split = `Order ${fmtH(order)}${giveBack > 0 ? `, +${fmtH(giveBack)} saber class while no priorities` : ''} · locked ${fmtH(lockedH)} · your priorities ${fmtH(free)}${lifeH > 0 ? ` · daily life ${fmtH(lifeH)} (outside the budget)` : ''}`;
  if (order + lockedH > typical.budget + 1e-9) warnings.push(`The Order's ${fmtH(order)} and your locked ${fmtH(lockedH)} are over the day's budget of ${fmtH(typical.budget)}: they are kept, so the day runs ${fmtH(order + lockedH - typical.budget)} over and nothing is left for your priorities. Drop a locked block or raise the effort.`);
  if (routine.priorities && routine.priorities.length) {
    const weekly: Record<string, number> = {};
    for (const d of run.days) for (const x of d.sessions) if (!x.refused && x.fill) weekly[x.skillId] = (weekly[x.skillId] ?? 0) + x.hours;
    const starved = routine.priorities.filter((p) => (weekly[p.skillId] ?? 0) < 1).map((p) => SKILL_BY_ID.get(p.skillId)?.name ?? p.skillId);
    if (starved.length) warnings.push(`Under 1 h a week each for your priorities: ${starved.join(', ')} (${split}). Raise the effort, drop a locked block or list fewer priorities.`);
  }

  return {
    ok: true,
    split,
    typicalDay: items,
    // The hours the day's blocks take inside the budget (m9-playtest5b item 2): the budget interpolates by age (4.96 h at 12.4) and
    // the fill goes in 0.5 h steps, so "budget 5 h" showed over a 4.5 h day. Over the budget, the budget itself (the warning says so).
    budget: Math.round((order + giveBack + lockedH > typical.budget + 1e-9 ? typical.budget : order + giveBack + lockedH + free) * 10) / 10,
    projectedEndF: Math.round(typical.projectedEndF * 100) / 100,
    curve,
    weeklyXp,
    trainingDaysPerWeek: run.days.filter((d) => d.trainingDay && !d.recovery).length,
    weekNote: weekNote(run.days, routine.daysPerWeek),
    warnings: [...new Set(warnings)],
  };
}
