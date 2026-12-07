// Step b of the turn (architecture §4): RESOLVE. Pure. Produces the frozen TurnDraft once; every
// retry of the narration reuses it, so dice are never re-rolled.
import { summonsAnswered } from './skipAhead';
import { CHECK_RULES, DEFAULT_CHECK_SKILL, type ActionType } from '../data/checks.config';
import { DIFFICULTY_STAKES } from '../data/skillXp.config';
import { JUMP_LEVELS, PACING_LEVELS, PACING_RANGES, type JumpLevel, type PacingLevel } from '../data/pacing.config';
import { ACTIVITY_BY_ID, DEFAULT_ACTIVITY } from '../data/activities';
import { SKILL_BY_ID, isSkillId } from '../data/skills';
import { intentSchema, spanToSeconds, type Intent, type RequestedSpan } from '../ai/schemas/intent';
import { addCalendarMonths, formatClock, formatDate } from '../engine/calendar';
import { efficiency } from '../engine/fatigue';
import { check, clampDifficulty, gradeMargin, isCheckRequired, type CheckCard } from '../engine/rolls';
import { ABILITY_FORCE_GROUP } from '../data/forceResistance.config';
import { characterForceTraits, forceContest, forceResistanceOf, FORCE_OUTCOME_TEXT, type ForceTarget } from '../engine/combatForce';
import type { RngState } from '../engine/rng';
import { selectFatigue, selectIsDying, selectIsSpent, selectLastingPenalty, selectWoundPenalty, selectWounds } from '../features/health/selectors';
import { npcInsideForce, npcOwnForceTraits, selectNpc, selectNpcGen, selectNpcLevel } from '../features/npcs/selectors';
import { isImmune } from '../engine/forceDefense';
import { selectLevelExact } from '../features/progression/selectors';
import { masterSceneHelp, selectMasterTeacherHere } from '../features/duty/selectors';
import { STABILIZE_DIFFICULTY } from '../data/health.config';
import type { DuelState } from '../engine/duel';
import { combatActionFromBeat, combatActionFromIntent, combatDraft, combatWordsAction, reconcileCombatPayload, saysSpeech, targetFromText, type CombatDraft } from './combatTurn';
import { SPEECH_LINE } from '../data/combatWords';
import { SEQUENCE_SCHEMA_MAX } from '../data/sequence.config';
import { CONTINUE_WORDS, LEAVE_SCENE, placeInWords, SPAR_STRIKE_LINE, STOP_SPAR_WORDS } from '../data/combatWords';
import { selectLocationChain } from '../features/locations/selectors';
import type { CombatActionInput } from './record';
import { selectPacingLevel } from '../features/pacing/selectors';
import { selectPerformance, selectRust } from '../features/progression/selectors';
import { selectActionMatters, selectWorldAction } from '../features/world/selectors';
import { resolveTraining, type TrainingCard, type TrainingRequest } from '../features/progression/selectors';
import { DEFAULT_TRAINING_HOURS, expandChoice } from './expandChoice';
import { dutyChoices, DUTY_WITHDRAWAL, pickChoice, wantsOut } from './dutyPolicy';
import { postingReportMove } from '../features/duty/selectors';
import { advanceTime } from '../state/advanceTime';
import { advanceByRoutine } from '../state/advanceRoutine';
import { buildMontageReport, type MontageReport } from '../state/montageReport';
import { applyEvents, type AppliedEvent, type RejectedEvent } from '../state/applyEvents';
import type { GameState } from '../state/gameState';
import { tryEscape } from './escape';
import { tryPlan } from './planning';
import { resolveHoldTurn, type HoldTurn } from '../features/combat/selectors';
import { carePlan } from './medicine';
import { planTravel, runTravelBlockade, shipTrip, watchTravelBlockade, type TravelOutcome } from './travel';
import { missionAfterTurn, missionEndLine, tryMissionStage } from './missionTurn';
import type { GameEvent, Registry, ResolvedAction } from '../state/types';
import { decideStakes, saysStrikeForReal } from '../features/combat/selectors';
import { STRIKE_FOR_REAL } from '../data/allegiances';
import { selectCheckTraitMod, selectNpcMindTrickResist } from '../features/traits/selectors';
import { selectActiveBattle, selectBattleStep, selectBattleWaitsOnFight, selectGroundBattle, selectGroundWaitsOnFight, selectLastEndedBattle, selectLastGround } from '../features/battles/selectors';
import type { GroundInput } from './record';
import { selectDaysUntilTrialsOpen } from '../features/ranks/selectors';

/** A battle turn for the narrator (Jared's brief E): quiet when nothing big happened (the code's line or two, no AI call). */
export interface BattleDraft {
  lines: readonly string[];
  big: readonly string[];
  wrap: string | null;
  quiet: boolean;
  map: string | null;
}

/** The battle's last step as the turn tells it. */
function battleDraftOf(state: GameState, extra: readonly string[] = []): BattleDraft | null {
  const step = selectBattleStep(state);
  if (!step) return null;
  const b = selectActiveBattle(state) ?? selectLastEndedBattle(state);
  const g = selectGroundBattle(state) ?? selectLastGround(state);
  const big = [...extra, ...step.big];
  return { lines: step.lines, big, wrap: step.wrap, quiet: big.length === 0 && step.wrap === null, map: g?.map ?? b?.map ?? null };
}

/** A ground command input as the battles feature's events (m8-ground, D-522). */
function groundEvents(g: GroundInput): unknown[] {
  switch (g.act) {
    case 'order':
      return [{ type: 'groundOrdered', ...(g.orders ? { orders: g.orders } : {}) }];
    case 'auto':
      return [{ type: 'groundOrdered', auto: true }];
    case 'takeBack':
      return [{ type: 'groundOrdered', auto: false }];
    case 'scout':
      return [{ type: 'groundScouted', how: g.how ?? 'recon' }];
    case 'begin':
      return [...(g.plan || g.atPost !== undefined ? [{ type: 'groundPlanSet', ...(g.plan ? { plan: g.plan } : {}), ...(g.atPost !== undefined ? { atPost: g.atPost } : {}) }] : []), { type: 'groundBattleBegun' }];
    case 'standDown':
      return [{ type: 'groundPlanningEnded' }];
  }
}

/** Travel words with a named place (m9-playtest5 item 6; invented list): "board a freighter to Nar Shaddaa", "fly to Taris". */
const TRAVEL_TO = /\b(?:board(?:s|ed|ing)?\s+(?:a|an|the)\s+(?:[\w'-]+\s+){0,3}?(?:to|for|bound\s+for)|(?:take|takes|took|catch|catches|book|books)\s+(?:a|an|the)\s+(?:shuttle|transport|freighter|liner|ship|passage)\s+(?:to|for)|(?:fly|flies|flew|travel|travels|travelled|traveled|head|heads|headed|set\s+out|sets\s+out|leave|leaves|depart|departs|jump|jumps)\s+(?:back\s+)?(?:to|for))\s+([A-Za-z][\w']*(?:[ -][A-Z][\w']*){0,3})/i;

/** The place the player's words travel to, when it is a name (capitalised), or null. */
export function travelDestination(text: string): string | null {
  const m = TRAVEL_TO.exec(text);
  // The name runs while its words are capitalised ("Ord Mantell and look around" is Ord Mantell).
  const words = (m?.[1] ?? '').trim().split(/(?=[ -])/);
  const kept: string[] = [];
  for (const w of words) {
    if (kept.length && !/^[ -]?[A-Z]/.test(w)) break;
    kept.push(w);
  }
  const name = kept.length ? kept.join('').trim() : null;
  return name && /^[A-Z]/.test(name) && !/^(?:The|A|An|My|Your|Our)$/.test(name) ? name : null;
}

/**
 * The move to a place the player's words name (m9-playtest8b item 5): a room under the nearest building, station or ship; anything else
 * under the nearest city, world or station, on the current place's region. An existing place of that name is moved to, not made again.
 */
export function movedByWords(s: GameState, place: { name: string; kind: string }): unknown[] {
  const chain = selectLocationChain(s, s.locations.currentId);
  const above = place.kind === 'room' ? ['building', 'station', 'ship'] : ['city', 'planet', 'moon', 'station'];
  const parent = chain.find((l) => above.includes(l.kind)) ?? null;
  const here = chain[0];
  if (here && here.name.toLowerCase() === place.name.toLowerCase()) return [];
  return [{ type: 'locationIntroduced', name: place.name.slice(0, 60), kind: place.kind, region: (here?.region ?? '').slice(0, 60), ...(parent ? { parentRef: parent.id } : {}), description: '', moveHere: true }];
}

/**
 * A skip to an event that has come (m9-playtest8b item 5): "Skip until the Trials open" once the Initiate Trials are open (or passed,
 * or no longer this character's). Other skips have no event.
 */
export function untilReached(skipName: string | null, s: GameState): boolean {
  if (!skipName || !/\buntil the trials open\b/i.test(skipName)) return false;
  return selectDaysUntilTrialsOpen(s) === null;
}

/** A skip's name for "Resume the skip" (item 6): a short summary of the player's words, never the whole sentence. */
export function shortSkipLabel(text: string): string {
  const first = text.trim().split(/[.;!?,]|\s+(?:and|then|while|so)\s+/i)[0]!.trim();
  if (first.length <= 40) return first;
  const cut = first.slice(0, 40);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 20)).trim()}…`;
}

/** Actions that never carry a bodily hazard of the player's own making (m9-playtest5 item 9). */
export const NO_RISK_ACTIONS: readonly string[] = ['dialogue', 'study', 'rest', 'sleep'];

/** Sleep with no stated duration (health spec: 7 h+ is a full night). */
export const DEFAULT_SLEEP_SECONDS = 8 * 3600;

export interface TimeAdvanced {
  seconds: number;
  requested: number;
  clampedFrom?: number;
  reason: string;
  interrupted?: string;
}

/** A resolved training session, or why the requested activity was refused (M3). */
export type TrainingOutcome = { ok: true; card: TrainingCard } | { ok: false; activityId: string; reason: string };

export interface TurnDraft {
  readonly intent: Intent | null;
  readonly checks: readonly CheckCard[];
  /** The train / study session resolved by computeXp (M3); null when the turn trained nothing. */
  readonly training: TrainingOutcome | null;
  readonly timeAdvanced: TimeAdvanced | null;
  /** A montage or time skip run by the routine day loop (M4), with its report; null otherwise. */
  readonly jump: { level: JumpLevel; report: MontageReport } | null;
  /** A duel segment this turn (M5): the exchanges, the beat, quiet or narrated, the end; null outside combat. */
  readonly combat: CombatDraft | null;
  /** A trip between map worlds (M7, D-405): its engine time, or why it was refused; absent when no trip. */
  readonly travel?: TravelOutcome;
  /** An NPC's hold told with the player's escape (D-496); absent otherwise. */
  readonly hold?: HoldTurn;
  /** A ship battle's turn or round (m8-ship-battles, D-517): the code's lines, the big moments, the wrap-up; absent otherwise. */
  readonly battle?: BattleDraft;
  /** A played trial scene (m9-playtest2 item 5, D-638): the engine's result line for the narrator; absent otherwise. */
  readonly scene?: { line: string; ok: boolean };
  /** A mission that ended, failed or was sent straight on this turn (m9-playtest5 item 1): the code's line; absent otherwise. */
  readonly missionEnd?: { line: string; world: string | null };
  /** The level the narration is written at (the jump's level for a jump). */
  readonly pacingLevel: PacingLevel;
  readonly notices: readonly string[];
  /** Engine notes for the transcript (clamps, stubs, dropped refs). */
  readonly report: readonly string[];
  readonly resolvedActions: readonly ResolvedAction[];
  readonly rngAfter: RngState;
  readonly applied: readonly AppliedEvent[];
  readonly rejected: readonly RejectedEvent[];
}

export interface Resolution {
  draft: TurnDraft;
  /** State after the engine resolution, before the narrative events. */
  state: GameState;
}

const ACTION_LABELS: Record<ActionType, string> = {
  dialogue: 'Persuade',
  move: 'Move',
  travel: 'Travel',
  train: 'Train',
  study: 'Study',
  fight: 'Fight',
  forceUse: 'Use the Force',
  investigate: 'Investigate',
  heal: 'Heal',
  rest: 'Rest',
  sleep: 'Sleep',
  other: 'Act',
};

/** Default spans when a jump is requested without one (D-139). */
export const DEFAULT_JUMP_DAYS: Record<JumpLevel, number> = { montage: 30, timeSkip: 90 };

export const isJumpLevel = (l: PacingLevel | undefined): l is JumpLevel => l !== undefined && (JUMP_LEVELS as readonly string[]).includes(l);

/**
 * The pacing level for a span (D-72, extended in M4): the requested level when the span fits its range,
 * else the smallest level whose range holds it; spans past 10 years clamp to the time-skip maximum.
 */
export function pacingForSpan(seconds: number, requested?: PacingLevel, exact = false): { level: PacingLevel; seconds: number; clampedFrom?: number } {
  // A trip's time is the travel rules', never clamped (m9-release A3): past a scene's 12 h it is told as a montage of its own length.
  if (exact) {
    if (seconds <= PACING_RANGES.scene.max) return { level: seconds <= PACING_RANGES.moment.max ? 'moment' : 'scene', seconds };
    return { level: seconds <= PACING_RANGES.montage.max ? 'montage' : 'timeSkip', seconds };
  }
  const fit = (level: PacingLevel) => {
    const r = PACING_RANGES[level];
    const s = Math.min(r.max, Math.max(r.min, seconds));
    return s === seconds ? { level, seconds } : { level, seconds: s, clampedFrom: seconds };
  };
  if (requested && seconds >= PACING_RANGES[requested].min && seconds <= PACING_RANGES[requested].max) return { level: requested, seconds };
  if (isJumpLevel(requested) && seconds < PACING_RANGES[requested].min) return fit(requested);
  // Between 12 h and a day without a jump request: a long scene, clamped to 12 h (not a 1-day montage).
  if (seconds > PACING_RANGES.scene.max && seconds < PACING_RANGES.montage.min) return fit('scene');
  for (const level of PACING_LEVELS) if (seconds <= PACING_RANGES[level].max) return fit(level);
  return fit('timeSkip');
}

/** A montage or time skip: the routine day loop to the morning `days` days on (Q48), and its report. */
/**
 * The day a jump ends on (its wake time is the end, Q48). Whole calendar months and years land on the
 * same day of the month that many months later, clamped to the month's length (31-day months 1-8,
 * 30-day months 9-12; D-142); days and weeks are counted in days. A clamped span uses its seconds.
 */
export function jumpTargetDay(fromDay: number, seconds: number, span?: RequestedSpan, clamped = false): number {
  if (span && !clamped && (span.unit === 'months' || span.unit === 'years')) {
    const months = span.amount * (span.unit === 'years' ? 12 : 1);
    if (Number.isInteger(months) && months > 0) return addCalendarMonths(fromDay, months);
  }
  return fromDay + Math.max(1, Math.round(seconds / 86_400));
}

/** The morning a trip of `seconds` ends on (m9-release A3): the wake time nearest the arrival, at least the next morning. */
export function tripTargetDay(s: GameState, seconds: number): number {
  const wake = s.routines.active.wakeSecond;
  const arrive = s.clock.now.day * 86_400 + s.clock.now.second + seconds;
  // The first morning at or after the arrival (m9-overnight 2C13, amends m9-release A3's nearest morning, which ended a trip that landed
  // after midday at that morning, before the ship was down).
  return Math.max(s.clock.now.day + 1, Math.ceil((arrive - wake) / 86_400 - 1e-9));
}

export function resolveJump(registry: Registry<GameState>, initial: GameState, level: JumpLevel, targetDay: number, reason: string, rest = false, homeDays = false) {
  const days = Math.max(1, targetDay - initial.clock.now.day);
  const wake = initial.routines.active.wakeSecond;
  const untilAbs = (initial.clock.now.day + days) * 86_400 + wake;
  const run = advanceByRoutine(registry, initial, { untilAbs, reason, ...(rest ? { rest } : {}), ...(homeDays ? { homeDays } : {}), ...(level === 'timeSkip' ? { longJump: true } : {}) });
  const report = buildMontageReport(initial, run, { level, requestedDays: days });
  return { run, report, days };
}


/** The session a train / study intent asks for: its activity, or the default activity of its skill. */
export function trainingRequest(intent: Intent): Omit<TrainingRequest, 'hours'> | null {
  if (intent.actionType !== 'train' && intent.actionType !== 'study') return null;
  const skill = intent.skillId;
  const activityId = intent.activity?.activityId ?? (skill !== undefined && isSkillId(skill) ? DEFAULT_ACTIVITY[skill] : undefined);
  if (!activityId) return null;
  return {
    activityId,
    ...(intent.activity?.intensity ? { intensity: intent.activity.intensity } : {}),
    ...(skill !== undefined ? { skillId: skill } : {}),
    teacherId: intent.activity?.teacherRef ?? null,
    partnerId: intent.activity?.partnerRef ?? null,
  };
}

/**
 * What comes next after a played trial (m9-playtest3 item 2, D-653), for THE TRIAL line: before the Ruusan Reformation the first test
 * opens the second, the lightsaber build, played as its own scene; until then the lightsaber does not exist.
 */
function trialNext(s: GameState): string[] {
  const g = s.padawanPath?.gathering;
  if (g?.status === 'trialBuild') return ['This scene is the first test only. Next comes the second test, the lightsaber build, played as its own scene when the player builds it from the Rank card: the lightsaber is not built yet, so narrate no assembling, igniting or use of it and offer no choice to use it.'];
  return [];
}

/** The skill a "Use the Force" check rolls (m9-playtest5b item 3): the named Force ability when it is one, else Force Control. */
export function forceUseSkill(ability: string | undefined): string {
  return ability && SKILL_BY_ID.get(ability)?.kind === 'forceAbility' ? ability : 'forceControl';
}

/** The player's own words ask for rest (m9-playtest5b item 2; invented list): rest, a day off, recovering, taking it easy. */
export const REST_WORDS = /\b(?:rest(?:s|ing|ed)?|relax(?:es|ing)?|days?\s+off|time\s+off|recuperat\w*|recover(?:s|ing|y)?|tak(?:e|es|ing)\s+it\s+easy|lie\s+low|unwind(?:s|ing)?|do(?:es)?\s+nothing)\b/i;
/** Reading a message handed over takes minutes (item 12; invented). */
const READING_SECONDS = 10 * 60;
/** Words that read something handed to the character (item 12; invented list). */
const READ_HANDED = /\b(?:read|reads|reading|look(?:s|ing)?\s+over|scan(?:s|ning)?|skim(?:s|ming)?|review(?:s|ing)?|stud(?:y|ies|ying)|go(?:es)?\s+over|open(?:s|ing)?|check(?:s|ing)?)\b[^.!?]{0,60}\b(?:datapads?|messages?|letters?|notes?|holomessages?|holo-messages?|dispatch(?:es)?|missives?|flimsi\w*|summons|orders)\b/i;
/** The player's own words ask for a session (m9-playtest3 item 4; invented list): a span, a lesson, a class, the Archives, drills. */
const OWN_SESSION = /\b(?:for\s+(?:an?|one|two|three|four|five|several|a\s+few|\d+)\s+(?:hours?|minutes?)|\d+(?:\.\d+)?\s*(?:h|hrs?|hours?|min(?:utes?)?)\b|hours?\s+of|all\s+(?:day|morning|afternoon|evening)|study\s+session|lessons?|class(?:es)?|lectures?|courses?|in\s+the\s+archives|drills?)\b/i;
/**
 * The intent reads a datapad or message handed over (m9-playtest2 item 12, D-642): a study, investigate, train or other action
 * whose words say so. m9-playtest3 item 4 (D-655): the player's words decide, not the intent call's: "Read the datapad" with an
 * activity or an hour the intent call filled in is still minutes of reading; only the player's own span or session (a lesson, a
 * class, the Archives, "for two hours") keeps it a session.
 */
export function readsHandedText(intent: Intent, text: string | undefined): boolean {
  if (!text || !['study', 'investigate', 'other', 'train'].includes(intent.actionType)) return false;
  if (OWN_SESSION.test(text)) return false;
  return READ_HANDED.test(text);
}

/** The text says to go on as before (D-179). */
function saysContinue(text: string): boolean {
  const t = ` ${text.toLowerCase().replace(/[^a-z' ]+/g, ' ').replace(/ +/g, ' ')} `;
  return CONTINUE_WORDS.some((w) => t.includes(` ${w} `));
}

/** The text ends a sparring session (D-199); "Close" alone closes it (m9-playtest8 item 2; "close in on him" fights on). */
function saysStopSparring(text: string): boolean {
  const t = ` ${text.toLowerCase().replace(/[^a-z' ]+/g, ' ').replace(/ +/g, ' ')} `;
  return t.trim() === 'close' || t.trim() === 'close it' || STOP_SPAR_WORDS.some((w) => t.includes(` ${w} `));
}

/** The intent asks for sparring as an activity ("spar with the other Initiates for an hour"), D-177. */
function isSparringActivityIntent(intent: Intent | null): boolean {
  const id = intent?.activity?.activityId;
  return id !== undefined && ACTIVITY_BY_ID.get(id)?.sparring === true;
}

/** The longest a mission resolved as duty may take in turns (a cap on the loop; m9-overnight 2C11). */
const DUTY_AUTO_TURNS = 400;

/** One duty turn by the duty player's policy (dutyPolicy.ts), or null when duty needs nothing. */
function dutyStep(registry: Registry<GameState>, s: GameState): Resolution | null {
  if (s.combat.active) {
    const a = s.combat.active;
    const beat = DUTY_WITHDRAWAL.enabled && !a.session && wantsOut(a.duel as DuelState) ? { action: 'tactic', tactic: 'disengage' } : { action: a.session ? 'resolve' : 'continue' };
    return resolveTurn(registry, s, null, { beat: beat as CombatActionInput });
  }
  if (s.battles.planning && !s.battles.ground) {
    const r = resolveTurn(registry, s, null, { battle: { ground: { act: 'begin' } } });
    return r.state.battles.planning && !r.state.battles.ground ? resolveTurn(registry, s, null, { battle: { ground: { act: 'standDown' } } }) : r;
  }
  if (s.battles.ground) return resolveTurn(registry, s, null, { battle: { ground: { act: 'auto' } } });
  if (s.battles.active) return resolveTurn(registry, s, null, { battle: { auto: true } });
  const ch = dutyChoices(s);
  if (!ch.length) return null;
  const c = pickChoice(s, ch);
  return resolveTurn(registry, s, intentSchema.parse(expandChoice(c, () => null).intent), c.intent.missionApproach ? { mission: c.intent.missionApproach } : {});
}

/**
 * "Resolve it as duty" (m9-overnight 2C11): the mission played in code by the duty player's policy (the best-skill approach, fights fought and
 * broken off when hurt and losing, battles on the suggested plan, the code's travel), its outcome in the report; then the skip goes on to
 * its end. `always`: the same for every mission for the rest of the skip.
 */
function resolveAsDuty(registry: Registry<GameState>, initial: GameState, always: boolean): Resolution {
  let s = initial;
  const lines: string[] = [];
  if (always) s = applyEvents(registry, s, [{ type: 'dutyAutoSet', on: true }], { source: 'player' }).state;
  const title = s.duty.mission?.title ?? 'the mission';
  let last: Resolution | null = null;
  for (let i = 0; i < DUTY_AUTO_TURNS && (s.duty.status === 'mission' || s.combat.active || s.battles.active || s.battles.ground || s.battles.planning); i++) {
    const r = dutyStep(registry, s);
    if (!r || r.state === s) break;
    last = r;
    s = r.state;
  }
  const ended = s.duty.history?.[s.duty.history.length - 1];
  lines.push(`resolved as duty: ${title}${s.duty.status === 'mission' ? ' (not finished in the turns allowed; it waits for the player)' : ended ? `: ${ended.outcome}` : ''}`);
  // The skip goes on to its end.
  const left = s.duty.resume ? s.duty.resume.targetDay - s.clock.now.day : 0;
  if (s.duty.status !== 'mission' && left >= 1) {
    const r = resolveTurn(registry, s, { actionType: 'train', targets: [], references: [], unknownNames: [], requestedSpan: { amount: left, unit: 'days' }, requestedPacing: left >= 7 ? 'timeSkip' : 'montage' } as Intent, { text: 'Resume the skip' });
    return { ...r, draft: { ...r.draft, report: [...lines, ...r.draft.report] } };
  }
  const base = last ?? resolveTurn(registry, s, null, {});
  return { ...base, state: s, draft: { ...base.draft, report: [...lines, ...base.draft.report] } };
}

export function resolveTurn(registry: Registry<GameState>, initial: GameState, intent: Intent | null, opts: { beat?: CombatActionInput; text?: string; homeDays?: boolean; mission?: string; battle?: { orders?: Readonly<Record<string, unknown>>; auto?: boolean; repairs?: boolean; ground?: GroundInput }; scene?: { events: readonly unknown[]; minutes: number } } = {}): Resolution {
  // A mission resolved as duty (m9-overnight 2C11), once or for the rest of the skip.
  if (opts.mission === 'asDuty' || opts.mission === 'asDutyAlways') return resolveAsDuty(registry, initial, opts.mission === 'asDutyAlways');
  let state = initial;
  const report: string[] = [];
  const applied: AppliedEvent[] = [];
  const rejected: RejectedEvent[] = [];
  const notices: string[] = [];
  const checks: CheckCard[] = [];
  let training: TrainingOutcome | null = null;
  let timeAdvanced: TimeAdvanced | null = null;
  let jump: TurnDraft['jump'] = null;
  let travel: TravelOutcome | null = null;
  let combat: CombatDraft | null = null;
  let narrationLevel: PacingLevel | null = null;
  let hold: HoldTurn | null = null;
  let battle: BattleDraft | null = null;
  let scene: { line: string; ok: boolean } | null = null;

  const finish = (): Resolution => {
    // Missions after the turn (m9-missions B3, B4, B6, B8): the trip's end moves the character, a stage's fight or battle that ended
    // is decided, a bad wound cuts the mission short, the mission ends back at base, the Council's best are sent straight on.
    const arrived = travel?.ok === true && timeAdvanced !== null && timeAdvanced.interrupted === undefined;
    const m0 = initial.duty.mission;
    const after = missionAfterTurn(registry, state, travel, arrived, m0 ? { id: m0.id, outcome: m0.outcome } : null);
    state = after.state;
    applied.push(...after.applied);
    rejected.push(...after.rejected);
    notices.push(...after.notices);
    report.push(...after.report);
    if (after.seconds > 0) timeAdvanced = { seconds: (timeAdvanced?.seconds ?? 0) + after.seconds, requested: (timeAdvanced?.requested ?? 0) + after.seconds, reason: timeAdvanced ? `${timeAdvanced.reason}; the mission` : 'the mission' };
    // The mission's end this turn (m9-playtest5 item 1): applied before the narration, a result line in the feed and for the narrator.
    const ended = missionEndLine(initial, state, applied);
    if (ended) notices.push(ended.line);
    const draft: TurnDraft = Object.freeze({
      intent,
      checks: Object.freeze(checks),
      training,
      timeAdvanced,
      jump,
      combat,
      ...(travel ? { travel } : {}),
      ...(hold ? { hold } : {}),
      ...(battle ? { battle } : {}),
      ...(scene ? { scene } : {}),
      ...(ended ? { missionEnd: ended } : {}),
      pacingLevel: narrationLevel ?? selectPacingLevel(state),
      notices: Object.freeze(notices),
      report: Object.freeze(report),
      resolvedActions: Object.freeze([]),
      rngAfter: state.meta.rngState,
      applied: Object.freeze(applied),
      rejected: Object.freeze(rejected),
    });
    return { draft, state };
  };

  const apply = (events: unknown[], source: 'engine' | 'player' = 'engine'): AppliedEvent[] => {
    const r = applyEvents(registry, state, events, { source });
    state = r.state;
    applied.push(...r.applied);
    rejected.push(...r.rejected);
    notices.push(...r.notices);
    for (const a of r.applied) report.push(...a.notes);
    return r.applied;
  };

  // Deferred events from the previous turn come first (architecture §3, D-29): hazards, then a pending fight.
  for (const h of state.health.pendingHazards) apply([{ type: 'hazardResolved', hazard: h.hazard, severity: h.severity, cause: h.cause, fromPending: true }]);
  // A ship battle that waits on a boarding fight no longer under way: its result goes back into the battle (D-517).
  const waits = selectBattleWaitsOnFight(state);
  if (waits && !state.combat.active) apply([{ type: 'boardingFought', won: state.combat.last?.id === waits && state.combat.last.outcome === 'won' }]);
  // A ground battle that waits on the player's own fight in their sector (m8-ground, D-522): its result counts next phase.
  const groundWaits = selectGroundWaitsOnFight(state);
  if (groundWaits && !state.combat.active) apply([{ type: 'groundFightFought', won: state.combat.last?.id === groundWaits && state.combat.last.outcome === 'won' }]);
  // A ship battle's turn or round (m8-ship-battles, D-517): one step from the tactics menu, or let it play out. The engine's
  // seconds pass (a dogfight turn 5 s, a fleet round 3 min; field repairs an hour a system).
  if (opts.battle) {
    const b = opts.battle;
    const done = apply(b.ground ? groundEvents(b.ground) : [b.repairs ? { type: 'fieldRepairsMade' } : { type: 'battleOrdered', ...(b.orders ? { orders: b.orders } : {}), ...(b.auto !== undefined ? { auto: b.auto } : {}) }], 'player');
    if (done.length) {
      battle = battleDraftOf(state);
      const seconds = Math.round(selectBattleStep(state)?.seconds ?? 0);
      const why = b.ground ? (b.ground.act === 'scout' ? 'scouting' : 'ground battle') : b.repairs ? 'field repairs' : 'ship battle';
      if (seconds > 0) {
        // A ground phase is an hour and a half (1.5 h): the character's time passes as activity, not as a duel's seconds.
        const adv = advanceTime(registry, state, { seconds, reason: why, source: 'turnDraft', requested: seconds, occupation: b.repairs || b.ground ? 'activity' : 'combat' });
        state = adv.state;
        applied.push(...adv.applied);
        rejected.push(...adv.rejected);
        notices.push(...adv.notices);
        timeAdvanced = { seconds: adv.secondsAdvanced, requested: seconds, reason: why };
      }
    }
    narrationLevel = 'moment';
    return finish();
  }
  // A played trial scene (m9-playtest2 item 5, D-638): the player's events are the resolution (the engine checks and rolls them), a
  // short scene's time passes, and the narrator gets the result line.
  if (opts.scene) {
    const done = apply([...opts.scene.events], 'player');
    // A flag's note is the engine log's, never the player's feed or the narrator's line (m9-playtest3 item 2).
    const notes = done.flatMap((a) => a.notes).filter((n) => !/^flag set:/i.test(n));
    const why = rejected.map((r) => r.reason).join('; ');
    scene = done.length ? { line: [notes.join('; ') || 'done', ...trialNext(state)].join(' '), ok: true } : { line: `refused: ${why}`, ok: false };
    if (done.length) {
      for (const n of notes) if (/\bPASSED\b|\bFAILED\b|first test passed|lightsaber is built|build fails|holds|rebuil/.test(n)) notices.push(n.charAt(0).toUpperCase() + n.slice(1));
      const seconds = Math.max(60, Math.round(opts.scene.minutes * 60));
      const adv = advanceTime(registry, state, { seconds, reason: 'the trial', source: 'turnDraft', requested: seconds, occupation: 'activity' });
      state = adv.state;
      applied.push(...adv.applied);
      rejected.push(...adv.rejected);
      notices.push(...adv.notices);
      timeAdvanced = { seconds: adv.secondsAdvanced, requested: seconds, reason: 'the trial' };
    }
    narrationLevel = 'scene';
    return finish();
  }
  // Answering the engine's summons (m9-playtest2 item 1a, D-634): the summons is marked answered; its scene is the SCENE line.
  const answering = summonsAnswered(state, opts.text);
  if (answering) apply([{ type: 'summonsAnswered', id: answering.id, turn: state.meta.turn }]);
  // An action that leaves the scene closes a spar first (m9-playtest8 item 2: "I go to the lower levels and fight gang enforcers" with a
  // spar open between bouts became a real fight against the master); the turn then goes on as that action.
  const sparOpen = state.combat.active?.stakes === 'spar' && state.combat.active.session && !state.combat.active.session.ended;
  if (sparOpen && !opts.beat && intent && (intent.actionType === 'travel' || (opts.text !== undefined && LEAVE_SCENE.test(opts.text)))) {
    report.push(...apply([{ type: 'combatAction', action: 'stopSession' }], 'player').flatMap((a) => a.notes));
    report.push('the spar is closed: the player leaves the scene (m9-playtest8 item 2)');
  }
  // The player's own words move them to a local place (m9-playtest8b item 5: the header stayed "Jedi Temple" through a lower-levels fight
  // and capture): before any fight starts, so the fight is fought there and its place reads right.
  const goingTo = !opts.beat && !state.combat.active && !state.combat.hold && intent !== null && intent.actionType !== 'travel' && opts.text !== undefined ? placeInWords(opts.text) : null;
  if (goingTo) apply(movedByWords(state, goingTo));
  let started = false;
  // The fight's start notes (terrain accidents of the first bout, D-184) reach the narration with the exchanges.
  const startNotes: string[] = [];
  // The mission stage's fight comes first (m9-playtest5b item 3): when the player's turn opens the stage's own fight or battle, a
  // narrator-started fight waiting for this turn is set aside, never run ahead of it.
  if (state.combat.pending && !state.combat.active && intent && state.duty.mission) {
    const cleared: GameState = { ...state, combat: { ...state.combat, pending: null } };
    const probe = tryMissionStage(registry, cleared, intent, opts.mission ?? null);
    const opens = probe && (probe.state.combat.active !== null || probe.state.battles.active !== null || probe.state.battles.planning !== null || probe.state.battles.ground !== null);
    if (opens) report.push(...apply([{ type: 'pendingFightSetAside', why: "the mission stage's own fight runs this turn" }]).flatMap((a) => a.notes));
  }
  if (state.combat.pending && !state.combat.active) {
    // A spar begins with its first bout played (m9-overnight 1G18): the player acts each exchange; Spar it out resolves the rest.
    const sparPending = state.combat.pending.stakes === 'spar';
    startNotes.push(...apply([{ type: 'fightBegun', fromPending: true, ...(sparPending ? { playOut: true } : {}) }]).flatMap((a) => a.notes));
    started = state.combat.active !== null;
  }
  // A fight intent starts a duel directly: its single entry point (D-29); fights are duels, not a check (M5).
  const npcTargets = intent ? intent.targets.filter((t) => selectNpc(state, t) !== null) : [];
  // A request to spar with a partner (m9-playtest2 item 8, D-641) is handled once: the code's spar on the duel panel, resolved like a
  // montage as sparring asked for as an activity (D-177), never also a "Combat sparring (partner)" training session (and no
  // narrator spar on top: the fight is already the code's).
  const sparRequest = !state.combat.active && !state.combat.hold && intent?.actionType === 'train' && isSparringActivityIntent(intent) && npcTargets.length > 0 && decideStakes(state, { opponentRefs: npcTargets, byPlayer: false, asked: 'spar' }).stakes === 'spar';
  if (sparRequest) {
    startNotes.push('a request to spar: the spar only, no training session (m9-playtest2 item 8)');
    // The first bout is played, not resolved (m9-overnight 1G18; playtests gave a whole 34-exchange session in one turn for this request).
    startNotes.push(...apply([{ type: 'fightBegun', fromPending: false, opponentRefs: npcTargets, stakes: 'spar', playOut: true }]).flatMap((a) => a.notes));
    started = state.combat.active !== null;
  }
  if (!state.combat.active && !state.combat.hold && intent?.actionType === 'fight' && npcTargets.length) {
    // The code decides the stakes from state (m9-playtest-fixes A1, D-589): a sparring partner in a training place is a spar; a
    // hostile, a traitor or the player striking for real is a real fight.
    const decided = decideStakes(state, { opponentRefs: npcTargets, byPlayer: true, forReal: opts.text ? saysStrikeForReal(opts.text) : false });
    startNotes.push(`stakes ${decided.stakes}: ${decided.reason}`);
    if (decided.struckForReal) {
      const consequences: GameEvent[] = npcTargets.map((id) => ({ type: 'hostilityRecorded', npcRef: id, why: 'attacked by the player' }));
      if (state.character.path === 'jedi' || state.character.path === 'sith') consequences.push({ type: 'orderStandingLost', cause: 'attacked a fellow member of the Order', points: STRIKE_FOR_REAL.standing });
      startNotes.push(...apply(consequences).flatMap((a) => a.notes));
    }
    startNotes.push(...apply([{ type: 'fightBegun', fromPending: false, opponentRefs: npcTargets, stakes: decided.stakes }]).flatMap((a) => a.notes));
    started = state.combat.active !== null;
  }
  // Striking a sparring partner for real ends the spar and opens a real fight (A1d): never an in-place switch. A partner who is an ally or
  // the character's own master (every spar's partner: the Order, a friend, the master) is struck for real only on explicit words, asked in
  // the choices first and confirmed (m9-playtest8 item 2): never from an ambiguous action.
  let askStrike = false;
  const sparNow = state.combat.active?.stakes === 'spar' ? state.combat.active : null;
  if (sparNow && !opts.beat && opts.text && saysStrikeForReal(opts.text)) {
    if (sparNow.strikeConfirm) startNotes.push(...apply([{ type: 'sparEscalated', why: 'the player strikes for real (confirmed)', by: 'player' }], 'player').flatMap((a) => a.notes));
    else {
      startNotes.push(...apply([{ type: 'sparStrikeAsked', on: true }], 'player').flatMap((a) => a.notes));
      askStrike = true;
    }
  } else if (sparNow?.strikeConfirm) apply([{ type: 'sparStrikeAsked', on: false }], 'player');
  // "Play the next bout" after an auto-resolved spar (D-177): the same partners, played out with the beats.
  const rematch = state.combat.last?.rematch;
  if (opts.beat?.action === 'playNextBout' && !state.combat.active && rematch) {
    startNotes.push(...apply([{ type: 'fightBegun', fromPending: false, opponentRefs: rematch.opponentRefs, stakes: 'spar', ...(rematch.sparringMode ? { sparringMode: rematch.sparringMode } : {}) }]).flatMap((a) => a.notes));
    started = state.combat.active !== null;
  }
  if (opts.beat && (opts.beat.action === 'fate' || opts.beat.action === 'review')) {
    // Out-of-fight choices from the combat card: an NPC's fate, or reviewing a recording (progression-numbers §19).
    const b = opts.beat;
    apply([b.action === 'fate' ? { type: 'fateChosen', npcRef: b.npcRef, fate: b.fate } : { type: 'recordingReviewed', skillId: b.skillId }], 'player');
    return finish();
  }
  // In a fight: one combat action per turn (rolls §3, D-145); the clock advances by the exchanges' seconds (D-30).
  if (state.combat.active) {
    const before = state;
    const secondsBefore = (before.combat.active!.duel as { seconds: number }).seconds;
    const fightId = before.combat.active!.id;
    let payload = opts.beat?.action === 'playNextBout' ? { action: 'playBout' } : opts.beat ? combatActionFromBeat(opts.beat) : combatActionFromIntent(intent);
    // The confirmation asked this turn is the whole turn (m9-playtest8 item 2): no blow struck while the choice is open.
    if (askStrike) payload = { action: 'clarify' };
    // A sparring session (D-168, D-177): input that describes a specific combat action (a parry, a strike, a feint, a
    // form technique, a sequence: anything but a request to spar as an activity) plays the bout out with the beats;
    // only sparring asked for as an activity resolves like a montage.
    // Natural combat words (D-179): when the intent names no move, the player's text is read against the word list; a
    // text with no move the game can read asks back through the beat buttons instead of resolving as Continue.
    if (!opts.beat && payload['action'] === 'continue' && !isSparringActivityIntent(intent) && !(opts.text && saysContinue(opts.text))) {
      // A choice or text that starts the fight (the opening's "Draw your lightsaber and meet the charge") is the first
      // beat, not a question back (pass 5 issue 12: "not understood", and blows told at exchange 0).
      payload = (opts.text ? combatWordsAction(opts.text) : null) ?? (started ? { action: 'continue' } : { action: 'clarify' });
    }
    // Attack verbs are strike steps and named Force actions are steps (D-191): the text makes sure of both.
    if (!opts.beat && opts.text) payload = reconcileCombatPayload(opts.text, payload, SEQUENCE_SCHEMA_MAX);
    const sess = before.combat.active!.session;
    // Typed words that end a sparring session, like the Stop sparring button (D-199).
    if (!opts.beat && sess && !sess.ended && opts.text && saysStopSparring(opts.text)) payload = { action: 'stopSession' };
    else if (!opts.beat && sess && !sess.ended && !sess.playing && payload['action'] === 'continue' && !isSparringActivityIntent(intent)) payload = { action: 'playBout' };
    // The opponent the typed text aims at becomes the target first (D-212): "turn to the droids and cut at the nearest one".
    const duelNow = before.combat.active!.duel as DuelState;
    // A beat that names its target (the Deflect back button's shooter, D-585) sets it the same way.
    const aimed = opts.beat?.targetRef ? opts.beat.targetRef : !opts.beat && opts.text ? targetFromText(opts.text, duelNow.opponents.map((o) => ({ id: o.id, name: o.name, out: o.out, engagedElsewhere: o.engagedElsewhere, minion: o.minion }))) : null;
    const current = duelNow.opponents[duelNow.target];
    const retarget = aimed && aimed !== current?.id ? [{ type: 'targetSet', targetRef: aimed }] : [];
    const done = apply([...retarget, { type: 'combatAction', ...payload }], 'player');
    const notes = done.flatMap((a) => a.notes);
    const after = state;
    // A spar escalated this turn (A1d): its own seconds, then the real fight's (which opened one exchange later).
    const escalated = after.combat.active?.escalatedFrom === fightId && after.combat.last?.id === fightId;
    const secondsAfter = escalated ? ((after.combat.last!.duel as { seconds: number } | undefined)?.seconds ?? secondsBefore) + (after.combat.active!.duel as { seconds: number }).seconds : after.combat.active ? (after.combat.active.duel as { seconds: number }).seconds : after.combat.last?.id === fightId ? ((after.combat.last.duel as { seconds: number } | undefined)?.seconds ?? secondsBefore) : secondsBefore;
    const seconds = Math.max(0, secondsAfter - secondsBefore);
    combat = combatDraft(before, after, started, [...startNotes, ...notes]);
    // A boarding fight just ended: its result goes back into the ship battle (D-517), told with the fight's end.
    if (selectBattleWaitsOnFight(state) === fightId && !state.combat.active) {
      apply([{ type: 'boardingFought', won: state.combat.last?.id === fightId && state.combat.last.outcome === 'won' }]);
      battle = battleDraftOf(state);
    }
    // The player's own fight in a ground battle's sector just ended (m8-ground, D-522): back to the battle.
    if (selectGroundWaitsOnFight(state) === fightId && !state.combat.active) {
      apply([{ type: 'groundFightFought', won: state.combat.last?.id === fightId && state.combat.last.outcome === 'won' }]);
      battle = battleDraftOf(state);
    }
    // Talking in a fight (D-216): the quiet line says what ends a fight instead of only asking what the player does.
    if (combat && combat.beat === 'clarify' && opts.text && saysSpeech(opts.text)) combat = { ...combat, quietLine: SPEECH_LINE };
    // Striking a partner for real is asked first (m9-playtest8 item 2): no exchange; the choices hold the confirmation.
    if (combat && askStrike) combat = { ...combat, quietLine: SPAR_STRIKE_LINE };
    if (seconds > 0) {
      const adv = advanceTime(registry, state, { seconds, reason: 'combat', source: 'turnDraft', requested: seconds, occupation: 'combat' });
      state = adv.state;
      applied.push(...adv.applied);
      rejected.push(...adv.rejected);
      notices.push(...adv.notices);
      timeAdvanced = { seconds: adv.secondsAdvanced, requested: seconds, reason: 'combat' };
    }
    narrationLevel = 'moment';
    return finish();
  }

  // Someone is holding a foe off (D-496): this turn is the escape, whatever the player does with it. The duel was resolved
  // when they engaged; the plan meets it now.
  if (state.combat.hold && intent) {
    hold = resolveHoldTurn(state, state.combat.hold, intent.escapePlan ?? []);
    state = { ...state, meta: { ...state.meta, rngState: hold.rng } };
    const adv = advanceTime(registry, state, { seconds: hold.seconds, reason: 'escape', source: 'turnDraft', requested: hold.seconds, occupation: 'activity' });
    state = adv.state;
    applied.push(...adv.applied);
    rejected.push(...adv.rejected);
    notices.push(...adv.notices);
    timeAdvanced = { seconds: adv.secondsAdvanced, requested: hold.seconds, reason: 'escape' };
    apply([...hold.events]);
    narrationLevel = 'moment';
    return finish();
  }

  if (intent) {
    // A mission's stage (m9-missions B3): the player's approach decides it in code: a skill roll, a fight or a battle begun.
    // A typed self-inflicted hazard (m9-overnight 2B9; playtest 9b: "I jump down from the high gantry ... landing hard" rolled as "mission:
    // the approach") is a hazard roll with a possible wound, never the stage's approach; a stage choice picked from the list still is.
    const selfHazard = intent.risk !== undefined && !opts.mission && !NO_RISK_ACTIONS.includes(intent.actionType);
    const stage = selfHazard ? null : tryMissionStage(registry, state, intent, opts.mission ?? null);
    if (selfHazard && state.duty.mission) report.push('a hazard of the player’s own making: rolled as a hazard, not as the mission stage (m9-overnight 2B9)');
    if (stage) {
      state = stage.state;
      applied.push(...stage.applied);
      rejected.push(...stage.rejected);
      notices.push(...stage.notices);
      report.push(...stage.report);
      checks.push(...stage.checks);
      if (stage.seconds > 0) timeAdvanced = { seconds: stage.seconds, requested: stage.seconds, reason: 'the mission' };
      narrationLevel = stage.seconds > 12 * 3600 ? 'montage' : 'scene';
      if (narrationLevel !== selectPacingLevel(state)) apply([{ type: 'pacingSet', level: narrationLevel }]);
      return finish();
    }
    // Reading a datapad or message handed over (m9-playtest2 item 12, D-642): a few minutes, no training session and no XP.
    const reading = readsHandedText(intent, opts.text);
    if (reading) report.push('reading a datapad or message: a few minutes, no training (m9-playtest2 item 12)');
    // A train / study intent with an activity (or a skill with a default activity) is a session (M3).
    const asked = reading ? null : trainingRequest(intent);
    // No teacher or partner named while the master is here (m9-playtest5b item 2): the master teaches, never the solo rate.
    const masterHere = asked && !asked.teacherId && !asked.partnerId ? selectMasterTeacherHere(state) : null;
    const trainingReq = asked && masterHere ? (masterHere.id ? { ...asked, teacherId: masterHere.id } : { ...asked, source: { kind: 'master' as const } }) : asked;
    // A span of days with no activity named follows the routine (a montage or /skip): nothing to report there (issue 20).
    if ((intent.actionType === 'train' || intent.actionType === 'study') && !trainingReq && !intent.requestedSpan) report.push('no activity or skill named: nothing trained');

    // Duration first: it decides the pacing level (D-72).
    let spanSeconds: number | null = null;
    // Reading is minutes whatever span the intent call filled in (m9-playtest3 item 4).
    if (reading) spanSeconds = READING_SECONDS;
    else if (intent.requestedSpan) spanSeconds = spanToSeconds(intent.requestedSpan);
    else if (intent.actionType === 'sleep') spanSeconds = DEFAULT_SLEEP_SECONDS;
    else if (trainingReq) spanSeconds = DEFAULT_TRAINING_HOURS * 3600;
    if (spanSeconds === null && isJumpLevel(intent.requestedPacing)) spanSeconds = DEFAULT_JUMP_DAYS[intent.requestedPacing] * 86_400;
    // Travel between map worlds (M7, D-405): the engine's trip time, or no time when the trip is refused.
    // The player's own words say a trip (m9-playtest5 item 6: "board a freighter to Nar Shaddaa" read as a montage at home): it is
    // travel whatever the intent call made of it.
    const saidTo = opts.text && intent.actionType !== 'travel' ? travelDestination(opts.text) : null;
    const tripIntent: Intent = saidTo ? { ...intent, actionType: 'travel', unknownNames: [...intent.unknownNames, saidTo] } : intent;
    if (saidTo) report.push(`the player's words say a trip to ${saidTo}: read as travel (m9-playtest5 item 6)`);
    travel = planTravel(state, tripIntent);
    // A trip with no destination on the map (m9-playtest-fixes A8, D-596): a mission's target or a posting's base supplies one;
    // otherwise it is never run as a plain skip of the routine at home: refused, and the player is asked for a map destination.
    if (tripIntent.actionType === 'travel' && travel === null) {
      const m = state.duty.mission;
      const supplied = m && m.phase === 'outbound' ? m.targetWorld : state.duty.posting && state.duty.posting.arrived === false ? state.duty.posting.base.planet : null;
      if (supplied) travel = planTravel(state, { ...tripIntent, unknownNames: [...tripIntent.unknownNames, supplied] });
      if (travel === null) {
        // Never a skip, whatever span was asked (item 6): the player stays in the scene, and a named place off the map is queued for
        // review.
        const named = [...tripIntent.unknownNames].reverse().find((n) => /^[A-Z]/.test(n));
        if (named) apply([{ type: 'reviewQueued', name: named.slice(0, 80), context: 'travel: not on the galaxy map' }]);
        report.push(`travel refused: ${named ? `${named} is not on the galaxy map (queued for review)` : 'no destination on the galaxy map'}; days of travel are never run as a skip`);
        notices.push(named ? `${named} is not on the galaxy map yet (queued for review): you stay where you are. Name a world on the map to travel.` : 'Travel needs a destination on the galaxy map: name the world you are going to.');
        spanSeconds = null;
      }
    }
    // Leaving a posting without leave (item 6): the absence rule takes over (the master's summons, then the fetch).
    const p0 = state.duty.posting;
    if (travel?.ok && p0 && !state.duty.leave && state.duty.status !== 'mission' && p0.arrived !== false && travel.to.toLowerCase() !== p0.base.planet.toLowerCase()) notices.push(`You leave your posting at ${p0.base.name} without leave: your master will send for you.`);
    // Running a blockade (M8 item 4, D-469): the approach is played before the trip's time passes.
    const attempt = travel && !travel.ok ? runTravelBlockade(state, tripIntent, travel) : null;
    const watch = travel ? null : watchTravelBlockade(state, intent, spanSeconds !== null ? spanSeconds / 3600 : null);
    for (const act of [attempt, watch]) {
      if (!act) continue;
      if ('refused' in act) {
        report.push(`blockade: ${act.refused}`);
        if (travel?.blockade) travel = { ...travel, reason: `${travel.reason}; ${act.refused}` };
        continue;
      }
      checks.push(...act.cards);
      state = { ...state, meta: { ...state.meta, rngState: act.rng } };
      apply([...act.events]);
      if ('note' in act) report.push(act.note);
      if ('stabilize' in act && act.stabilize && selectIsDying(state)) apply([{ type: 'woundsStabilized', by: 'the captors' }]);
    }
    // A prisoner's attempt to escape (D-471).
    const escape = tryEscape(state, intent);
    if (escape && 'refused' in escape) report.push(`escape: ${escape.refused}`);
    else if (escape) {
      checks.push(escape.card);
      state = { ...state, meta: { ...state.meta, rngState: escape.rng } };
      apply([...escape.events]);
    }
    // A line of a plan against a top duelist (D-493).
    const laid = tryPlan(state, intent);
    if (laid && 'refused' in laid) report.push(`plan: ${laid.refused}`);
    else if (laid) {
      checks.push(laid.card);
      state = { ...state, meta: { ...state.meta, rngState: laid.rng } };
      apply([...laid.events]);
    }
    const handled = [attempt, watch, escape, laid].some((a) => a && !('refused' in a));
    if (attempt && !('refused' in attempt)) travel = attempt.travel;
    // The ship's part of a trip (m8-ship-life, D-519): passage, or the own ship's legs, breakdowns, costs and customs.
    if (travel?.ok) {
      const leg = shipTrip(state, intent, travel);
      state = { ...state, meta: { ...state.meta, rngState: leg.rng } };
      travel = leg.travel;
      if (travel.ok) apply([...leg.events]);
    }
    // The trip out to a mission's target begins (m9-release A11): recorded before the days pass, so a long trip is not "never set out".
    const outbound = state.duty.mission;
    if (travel?.ok && outbound?.phase === 'outbound' && outbound.setOut !== true && outbound.targetWorld.toLowerCase() === travel.to.toLowerCase()) apply([{ type: 'missionSetOut' }]);
    // The trip to a new posting's base (m9-playtest6 item 3): the days on the way are not days away from it.
    const posting = state.duty.posting;
    if (travel?.ok && posting && posting.arrived === false && posting.base.planet.toLowerCase() === travel.to.toLowerCase()) apply([{ type: 'postingEnRoute', untilDay: state.clock.now.day + Math.ceil(travel.hours! / 24) }]);
    if (travel?.ok) {
      if (intent.requestedSpan) report.push(`travel time is the engine's (${travel.hours} h), not the requested span`);
      spanSeconds = Math.round(travel.hours! * 3600);
      report.push(`travel ${travel.from} to ${travel.to}: ${travel.hours} h (${travel.parts.join(', ')})`);
      // Arrival matches departure plus travel, the wait to the morning its own line (m9-overnight 2C13; left 07:01 Day 1, travel 16 h,
      // arrived 06:00 Day 2): the trip ends on the morning nearest its arrival (m9-release A3).
      const departAbs = state.clock.now.day * 86_400 + state.clock.now.second;
      const arriveAbs = departAbs + Math.round(travel.hours! * 3600);
      const endAbs = tripTargetDay(state, Math.round(travel.hours! * 3600)) * 86_400 + state.routines.active.wakeSecond;
      const gapH = (endAbs - arriveAbs) / 3600;
      if (isJumpLevel(pacingForSpan(Math.round(travel.hours! * 3600), undefined, true).level) && Math.abs(gapH) >= 0.5) notices.push(`Travel: left ${formatClock(state.clock.now.second)} ${formatDate(state.clock.now.day)}, ${travel.hours} h in transit, arrived ${formatClock(arriveAbs % 86_400)} ${formatDate(Math.floor(arriveAbs / 86_400))}; ${gapH > 0 ? `then ${Math.round(gapH * 10) / 10} h at ${travel.to} until morning` : `arriving after the morning`}, ${formatClock(endAbs % 86_400)} ${formatDate(Math.floor(endAbs / 86_400))}.`);
    } else if (travel?.run && attempt && !('refused' in attempt)) {
      report.push(`blockade: ${travel.from} to ${travel.to}: ${travel.reason}`);
      spanSeconds = attempt.seconds;
    } else if (travel) {
      report.push(`travel refused: ${travel.reason}`);
      spanSeconds = null;
    }
    if (watch && !('refused' in watch)) spanSeconds = watch.seconds;

    // Montage and time skip (M4): the routine runs day by day to the target morning; checks and a
    // single training session do not apply (the routine is the training, D-139).
    // A trip (m9-release A3): the travel rules' hours stand; the narrator's scene-span clamp never cuts them.
    const trip = travel?.ok === true && !(watch && !('refused' in watch));
    const jumpSpan = spanSeconds !== null ? pacingForSpan(spanSeconds, trip ? undefined : intent.requestedPacing, trip) : null;
    if (jumpSpan && isJumpLevel(jumpSpan.level)) {
      const level = jumpSpan.level;
      if (jumpSpan.clampedFrom !== undefined) report.push(`requested span ${jumpSpan.clampedFrom}s clamped to ${jumpSpan.seconds}s (${level})`);
      const reason = intent.requestedSpan ? `${level} for ${intent.requestedSpan.amount} ${intent.requestedSpan.unit}` : level;
      // A trip ends on the morning nearest its arrival (m9-release A3; a montage runs the days to a wake time).
      const target = trip ? tripTargetDay(state, jumpSpan.seconds) : jumpTargetDay(state.clock.now.day, jumpSpan.seconds, intent.requestedSpan, jumpSpan.clampedFrom !== undefined);
      // Rest and care over days (D-199): the care period starts first, and the days are rest and recovery, not training.
      // A skip tagged "rest" by a character with nothing to recover from runs the routine like any montage (m9-playtest-fixes
      // A11, D-597): the same "Skip ahead" label trained 14 days or none by the tag alone.
      // m9-playtest5b item 2: days the player asks to rest are rest days, wounded or not ("rest for two days" logged training hours).
      // The tag alone still does not make a rest (D-597): the player's own words say rest, or the character has a wound to recover.
      const recovering = selectWounds(state).some((w) => w.healProgress < 1) || selectIsDying(state);
      const saysRest = opts.text === undefined || REST_WORDS.test(opts.text);
      const resting = (intent.actionType === 'rest' && (recovering || saysRest)) || intent.actionType === 'heal' || intent.actionType === 'sleep' || intent.healing !== undefined;
      // Care over the jump (medicine.md, D-511): the events, the surgery roll and the bill come from the care plan.
      if ((intent.actionType === 'heal' || intent.healing) && (selectWounds(state).length || state.health.lasting.length) && !selectIsDying(state)) {
        const plan = carePlan(state, intent.healing ?? { source: 'admit' }, jumpSpan.seconds / 3600, { dying: false });
        if (plan.rng) state = { ...state, meta: { ...state.meta, rngState: plan.rng } };
        report.push(...plan.report);
        if (plan.events.length) apply(plan.events);
      }
      // A resumed skip keeps the name of the skip it resumes (m9-playtest4 item 8: its later legs read "14 of 2201 days").
      const priorName = state.duty.resume?.label ?? null;
      // Resumed with a posting not yet reached (m9-overnight 2C11): to the posting first, then the days there.
      const reportMove = opts.text && /^resume the skip/i.test(opts.text.trim()) ? postingReportMove(state) : null;
      if (reportMove) {
        apply([reportMove]);
        report.push(`reports to the posting at ${state.duty.posting?.base.name ?? 'the front'} first (m9-overnight 2C11)`);
      }
      const j = resolveJump(registry, state, level, target, reason, resting, opts.homeDays === true);
      if (resting) report.push('rest and recovery: no training on these days');
      state = j.run.state;
      applied.push(...j.run.applied);
      rejected.push(...j.run.rejected);
      // The skip's own name, kept for "Resume the skip" (A10, D-598): a named skip ("Skip ahead: the Trials"), never a resume label.
      const resumed = !!opts.text && /^resume the skip/i.test(opts.text.trim());
      const skipName = resumed ? priorName : opts.text && !/^skip ahead$/i.test(opts.text.trim()) ? shortSkipLabel(opts.text) : null;
      // A skip to an event that got there (m9-playtest8b item 5: "Skip until the Trials open" stopped at the Trials, then offered to
      // resume with "12 days left"): reached, not stopped early; its planned days past the event were only a margin.
      const reached = j.run.interrupted !== undefined && untilReached(skipName, state);
      // Where the skip was going (opt-2 D5): kept when it stopped early, for "Resume the skip"; cleared when it ran to its end.
      const stoppedEarly = j.run.interrupted !== undefined && state.clock.now.day < target && !reached;
      // A fetch ends the skip (m9-playtest7 item 9): no "Resume the skip" set before the move.
      const fetched = state.duty.fetchedDay === state.clock.now.day;
      if ((stoppedEarly && !fetched) || state.duty.resume) apply([{ type: 'skipResumePoint', targetDay: stoppedEarly && !fetched ? target : null, ...(stoppedEarly && !fetched && skipName ? { label: skipName } : {}) }]);
      jump = { level, report: reached ? { ...j.report, reached: true } : j.report };
      narrationLevel = level;
      timeAdvanced = {
        seconds: j.run.secondsAdvanced,
        requested: spanSeconds!,
        reason,
        ...(jumpSpan.clampedFrom !== undefined ? { clampedFrom: jumpSpan.clampedFrom } : {}),
        ...(j.run.interrupted ? { interrupted: j.run.interrupted.reason } : {}),
      };
      // After a jump the story resumes in the morning: at moment on an interruption (architecture §9),
      // else at scene, so the next turn's time is not read in jump-sized units.
      apply([{ type: 'pacingSet', level: j.run.interrupted ? 'moment' : 'scene' }]);
      if (reached) report.push(`${level} reached its goal on day ${j.report.daysCompleted}: ${j.run.interrupted!.reason}`);
      else if (j.run.interrupted) report.push(`${level} interrupted on day ${j.report.daysCompleted} of ${j.days}: ${j.run.interrupted.reason}`);
      // The standing choice (m9-overnight 2C11): a mission that stops the skip is resolved as duty and the skip goes on.
      if (j.run.interrupted && state.duty.autoDuty === true && state.duty.status === 'mission' && /^(?:A mission assignment|An incident on duty)/.test(j.run.interrupted.reason)) {
        const here = finish();
        const more = resolveAsDuty(registry, here.state, false);
        return { ...more, draft: { ...more.draft, report: [...here.draft.report, ...more.draft.report], applied: [...here.draft.applied, ...more.draft.applied] } };
      }
      return finish();
    }

    // The training session is planned before the pacing decision: a refused activity changes
    // nothing (no pacing switch, no time from the draft; the AI's timeElapsed applies instead).
    let plan: ReturnType<typeof resolveTraining> | null = null;
    if (trainingReq && spanSeconds !== null) {
      plan = resolveTraining(state, { ...trainingReq, hours: pacingForSpan(spanSeconds).seconds / 3600 });
      if (!plan.ok) {
        training = { ok: false, activityId: trainingReq.activityId, reason: plan.reason };
        report.push(plan.reason);
        spanSeconds = null;
      }
    }

    const span = spanSeconds !== null ? pacingForSpan(spanSeconds, undefined, trip) : null;
    const wantedLevel = span?.level ?? intent.requestedPacing;
    if (wantedLevel && wantedLevel !== selectPacingLevel(state)) apply([{ type: 'pacingSet', level: wantedLevel }]);

    // A hazard the player's own action causes (intent.risk): damage by the health rules (D-149).
    // Never from talk (m9-playtest5 item 9: a dialogue action wounded the character): words, study and rest carry no bodily risk.
    // Nor from training that never happened (m9-playtest8 item 10: "Combat sparring (partner) is locked", then a debris wound): a refused
    // session takes no risk.
    const trainingRefused = plan !== null && !plan.ok;
    if (intent.risk && !NO_RISK_ACTIONS.includes(intent.actionType) && !trainingRefused) apply([{ type: 'hazardResolved', hazard: intent.risk.type, severity: intent.risk.severityHint, cause: `the player's action (${intent.actionType})` }]);
    else if (intent.risk && trainingRefused) report.push('no hazard: the training was refused, so nothing was done (m9-playtest8 item 10)');
    else if (intent.risk) report.push(`no hazard from a ${intent.actionType} action (m9-playtest5 item 9)`);
    // Healing (health §7, D-150): stabilizing a mortal wound is a check; care and healers apply through health events.
    if (intent.actionType === 'heal' || intent.forceAbility === 'forceHealSelf') {
      const healer = intent.healing?.healerRef && selectNpc(state, intent.healing.healerRef) ? intent.healing.healerRef : null;
      const selfForce = intent.forceAbility === 'forceHealSelf' && selectLevelExact(state, 'forceHealSelf') >= 1;
      const source = intent.healing?.source ?? (selfForce ? 'forceHealer' : 'treat');
      if (selectIsDying(state)) {
        const skill = healer ? (source === 'forceHealer' ? 'forceHealOthers' : 'medicine') : selfForce ? 'forceHealSelf' : 'medicine';
        const level = healer ? selectNpcLevel(state, healer, skill) : selectPerformance(state, skill);
        const [card, next] = check(state.meta.rngState, {
          label: 'Stabilize',
          skillId: skill,
          levelInputs: { level, woundPenalty: healer ? 0 : selectWoundPenalty(state, skill), rust: 0, vitalitySpent: healer ? false : selectIsSpent(state), fatigueEfficiency: 1 },
          modifiers: [],
          difficulty: STABILIZE_DIFFICULTY,
          notes: [healer ? `by ${selectNpc(state, healer)!.name}` : 'by the character'],
        });
        checks.push(card);
        state = { ...state, meta: { ...state.meta, rngState: next } };
        if (card.success) apply([{ type: 'woundsStabilized', by: healer ? selectNpc(state, healer)!.name : skill === 'forceHealSelf' ? 'Force healing' : 'a medpac' }]);
      }
      // Care (medicine.md, D-511): after a stabilizing check, field care still dresses the wounds; otherwise the full plan.
      if (!selectIsDying(state) && !state.health.death) {
        const plan = carePlan(state, intent.healing ?? { source: source === 'forceHealer' ? 'forceHealer' : 'treat', ...(healer ? { healerRef: healer } : {}) }, spanSeconds !== null ? spanSeconds / 3600 : null, { dying: false });
        if (plan.rng) state = { ...state, meta: { ...state.meta, rngState: plan.rng } };
        report.push(...plan.report);
        if (plan.events.length) apply(plan.events);
      }
    }

    // A mind ability on a person is a Willpower contest, never a flat difficulty (D-192): droids and lore-immune species
    // cannot be affected; a Force user adds their Force resistance.
    const mindTarget = intent.forceAbility && ABILITY_FORCE_GROUP[intent.forceAbility] === 'mind' ? npcTargets.find((t) => selectNpc(state, t)) : undefined;
    if (mindTarget && intent.forceAbility) {
      const card = mindContestCard(state, intent.forceAbility, mindTarget);
      checks.push(card.card);
      state = { ...state, meta: { ...state.meta, rngState: card.rng } };
    } else if (!handled && isCheckRequired(intent.actionType, intent.targets.length, { ...(intent.contested !== undefined ? { contested: intent.contested } : {}), ...(intent.proposedDifficulty ? { difficulty: intent.proposedDifficulty } : {}) })) {
      const { difficulty, clampedFrom } = clampDifficulty(intent.actionType, intent.proposedDifficulty);
      const notes: string[] = [];
      if (clampedFrom) notes.push(`difficulty ${clampedFrom} clamped to ${difficulty} for ${intent.actionType}`);
      const ruleNote = CHECK_RULES[intent.actionType].note;
      if (ruleNote) notes.push(ruleNote);
      // A5 (D-593): the action type's own skill when the intent names none (dialogue Charisma, investigate Investigation).
      // "Use the Force" always rolls the same skill (m9-playtest5b item 3): the Force ability named, else Force Control, never the
      // intent call's passing skill word (it gave Force Sense one turn, nothing (level 0) the next).
      const skillId = intent.actionType === 'forceUse' ? forceUseSkill(intent.forceAbility) : (intent.skillId ?? DEFAULT_CHECK_SKILL[intent.actionType] ?? null);
      // M3: real skill levels, rust and e(f_phys) (the D-56 stubs are gone); an unknown skill rolls at level 0.
      const validSkill = skillId !== null && isSkillId(skillId);
      if (skillId !== null && !validSkill) notes.push(`unknown skill ${skillId}: level 0`);
      const traitMod = selectCheckTraitMod(state, { skillId: validSkill ? skillId : null, ...(intent.situation ? { situation: intent.situation } : {}), npcTargets });
      const masterHelp = masterSceneHelp(state, [...intent.targets, ...intent.references], opts.text);
      const [card, next] = check(state.meta.rngState, {
        label: ACTION_LABELS[intent.actionType],
        skillId,
        levelInputs: {
          level: validSkill ? selectPerformance(state, skillId) : 0,
          // M5: wounds (status + location, less Willpower) and lasting injuries combine multiplicatively (rolls §1).
          // Named apart on the roll (m9-adaptation A1).
          woundPenalty: validSkill ? selectWoundPenalty(state, skillId) : 0,
          lasting: validSkill ? selectLastingPenalty(state, skillId) : 0,
          rust: validSkill ? selectRust(state, skillId) : 0,
          vitalitySpent: selectIsSpent(state),
          fatigueEfficiency: efficiency(selectFatigue(state).p),
        },
        // Starting traits (M8 item 16): +-1-2 in the trait's situation and with the kinds of NPC it names, +-2 in all.
        // The master's help on every roll he is in (m9-playtest5b item 3): +2.
        modifiers: [...(traitMod.total ? [{ source: traitMod.label, value: traitMod.total }] : []), ...(masterHelp ? [{ source: `help from ${masterHelp.who}`, value: masterHelp.value }] : [])],
        difficulty,
        notes,
      });
      checks.push(card);
      report.push(...notes);
      state = { ...state, meta: { ...state.meta, rngState: next } };
      // XP from play (m8-skills, D-513): the code logs the line, never the narrator. A rolled social exchange with an NPC is
      // a social line (a Charisma roll is a persuasion, by the target's level); a Stealth roll is Stealth used in the field.
      const play = playXpFromCheck(state, { actionType: intent.actionType, skillId: validSkill ? skillId : null, difficulty, success: card.success, rating: card.rating, npcTargets });
      if (play.length) apply(play);
      // A rolled action counts against the world conditions it is about (D-466); nothing is recorded otherwise.
      const deed = { actionType: intent.actionType, skillId: validSkill ? skillId : null, total: card.total, targets: [...new Set([...intent.targets, ...intent.references])] };
      if (selectActionMatters(state, selectWorldAction(state, deed))) apply([{ type: 'worldActionRecorded', ...deed }]);
    }

    // Training: one computeXp session, applied through engine events before its time passes (M3).
    let advanceSeconds = span?.seconds ?? null;
    let occupation: 'rest' | 'activity' | 'sleep' = intent.actionType === 'sleep' ? 'sleep' : 'rest';
    if (plan?.ok) {
      // Train / study actions roll no checks, so the planned session's dice follow the current RNG state.
      state = { ...state, meta: { ...state.meta, rngState: plan.rng } };
      apply(plan.events);
      training = { ok: true, card: plan.card };
      report.push(...plan.card.notes);
      advanceSeconds = Math.round(plan.hours * 3600);
      occupation = 'activity';
    }

    if (span && advanceSeconds !== null) {
      if (span.clampedFrom !== undefined) report.push(`requested span ${span.clampedFrom}s clamped to ${span.seconds}s (${span.level})`);
      const reason = intent.requestedSpan ? `${intent.actionType} for ${intent.requestedSpan.amount} ${intent.requestedSpan.unit}` : intent.actionType;
      const adv = advanceTime(registry, state, {
        seconds: advanceSeconds,
        reason,
        source: 'turnDraft',
        requested: spanSeconds ?? span.seconds,
        occupation,
        ...(span.clampedFrom !== undefined ? { clampedFrom: span.clampedFrom } : {}),
      });
      state = adv.state;
      applied.push(...adv.applied);
      rejected.push(...adv.rejected);
      notices.push(...adv.notices);
      timeAdvanced = {
        seconds: adv.secondsAdvanced,
        requested: spanSeconds ?? span.seconds,
        reason,
        ...(span.clampedFrom !== undefined ? { clampedFrom: span.clampedFrom } : {}),
        ...(adv.interrupted !== undefined ? { interrupted: adv.interrupted } : {}),
      };
      // Sleep resolves at its end with the health sleep rules (D-52): 7 h+ resets the meters.
      if (occupation === 'sleep') apply([{ type: 'sleepCompleted', hours: Math.round((adv.secondsAdvanced / 3600) * 100) / 100 }]);
    }

    // intent.unknownNames go to the review queue after the narrative is applied, and only if the
    // reply did not introduce them (pipeline, D-94).
  }
  return finish();
}

/**
 * XP from play for a rolled check (m8-skills, D-513; engine/playXp): a social exchange with an NPC logs a social line, or a
 * persuasion when the roll is Charisma (success 1.0, failure 0.25, by the target's Charisma or Willpower against the
 * character's Charisma); a Stealth roll is field use (by the check's rating). The check's difficulty is the stakes.
 */
export function playXpFromCheck(state: GameState, c: { actionType: string; skillId: string | null; difficulty: string; success: boolean; rating: number; npcTargets: readonly string[] }): GameEvent[] {
  const stakes = DIFFICULTY_STAKES[c.difficulty] ?? 'notable';
  const out: GameEvent[] = [];
  const target = c.npcTargets[0];
  if (c.actionType === 'dialogue' && target) {
    if (c.skillId === 'charisma') {
      const resist = Math.max(selectNpcLevel(state, target, 'charisma'), selectNpcLevel(state, target, 'willpower'));
      out.push({ type: 'playXpEarned', source: 'persuasion', success: c.success, stakes, gap: resist - selectLevelExact(state, 'charisma'), why: 'persuasion' });
    } else out.push({ type: 'playXpEarned', source: 'socialLine', stakes, why: 'a conversation with something at stake' });
  }
  if (c.skillId === 'stealth') out.push({ type: 'playXpEarned', source: 'stealth', success: c.success, stakes, gap: c.rating - selectLevelExact(state, 'stealth'), why: 'stealth in the field' });
  return out;
}

/** A mind ability on an NPC as a contest (D-192), shown as a check card whose DC is the target's roll. */
function mindContestCard(state: GameState, abilityId: string, npcId: string): { card: CheckCard; rng: RngState } {
  const npc = selectNpc(state, npcId)!;
  const lv = (id: string): number => selectNpcLevel(state, npcId, id);
  // Mastered Force resistance (D-716 D20): immune to mind and status powers under its Force Control (Sentinels from 80).
  const fr = forceResistanceOf(lv);
  const immune = fr > 0 && isImmune(lv('forceControl'), (selectNpcGen(state, npcId)?.archetype ?? '') === 'jediSentinel');
  const target: ForceTarget = { name: npc.name, willpower: lv('willpower'), agility: lv('agility'), forceResistance: fr, traits: characterForceTraits(npc.speciesId, npcInsideForce(npc), npcOwnForceTraits(npc)), bodySize: 'humanoid', inCover: false, canReact: true, saberLevel: 0, ...(immune ? { immune: { forceControl: lv('forceControl') } } : {}) };
  const level = selectPerformance(state, abilityId);
  // The target's traits (M8 item 16): a Stubborn mind resists a trick (+2 to its side, shown as -2 on the user's roll).
  const resist = selectNpcMindTrickResist(state, npcId);
  const [r, rng] = forceContest(state.meta.rngState, { kind: 'mindTrick', group: 'mind', level, modifiers: resist ? [{ source: `${npc.name}'s traits`, value: -resist }] : [], target, negated: false });
  const total = r.user?.total ?? 0;
  const against = r.resist?.total ?? total + 1;
  const card: CheckCard = {
    kind: 'check',
    // An immune mind makes no roll (D-216): the label says so instead of showing an empty d20.
    label: `${abilityId === 'mindTrick' ? 'Mind trick' : abilityId} on ${npc.name}${r.outcome === 'immune' ? ': immune, no roll' : r.outcome === 'forceImmune' ? `: immune (mastered Force resistance; Force Control ${lv('forceControl').toFixed(0)} over the technique's ${level.toFixed(0)}), no roll` : ''}`,
    skillId: abilityId,
    d20: r.user?.d20 ?? 0,
    natural: r.user?.natural ?? null,
    naturalBonus: r.user?.naturalBonus ?? 0,
    effectiveLevel: level,
    levelBonus: r.user?.levelBonus ?? 0,
    ...(r.user?.levelTerms ? { levelTerms: r.user.levelTerms } : {}),
    modifiers: r.user?.modifiers ?? [],
    total,
    difficulty: 'moderate',
    rating: Math.round((against - 10) * 10),
    dc: Math.round(against * 10) / 10,
    margin: total - against,
    success: r.success,
    grade: gradeMargin(r.user ? total - against : -10),
    // The resisting dice in full (D-216): d20, the total, and a Force user's added resistance (D-192).
    notes: r.outcome === 'immune'
      ? [`${npc.name} cannot be mind-tricked: no roll is made (immune)`]
      : [`contest: ${npc.name}'s ${r.resistKind === 'willpower' ? 'Willpower roll' : 'mind'}${r.resist ? ` d20 ${r.resist.d20} = ${r.resist.total.toFixed(1)}` : ''}${target.forceResistance > 0 ? ' (a Force user: half their Force resistance added)' : ''}`, `the mind trick ${FORCE_OUTCOME_TEXT[r.outcome]}`],
  };
  return { card, rng };
}
