// The turn pipeline (architecture §4): intent -> resolve -> narrate -> validate -> apply -> commit.
// prepareTurn does a (intent call, typed input only) and b (resolve, once). narrateTurn does c-d
// and can be retried with the same PendingTurn: the TurnDraft and its dice are never recomputed.
// summarizeChapters is e: after a commit that closed a chapter, the light-model summary call,
// applied through applyEvents and committed in its own transaction (D-57).
// Failure policy (D-16 as amended by D-80): one automatic fresh call when the narrative is
// truncated and autoRetry is on, and one automatic call on the next model in the call type's list
// when the API reports the daily quota exhausted. Every other failure (including per-minute 429s)
// surfaces as a TurnError for a Retry button. A failed summary leaves the chapter summaryPending.
import { canonAgeAt, canonFactionAt, canonPresentAt, canonRoleAt } from '../engine/canonRoster';
import { onRecordFor } from '../data/canonPlacements';
import type { ZodType } from 'zod';
import { isDailyQuotaError, modelWord, type ModelRouter } from '../ai/fallback';
import { toGeminiSchema } from '../ai/jsonSchema';
import { CALL_SETTINGS, DAILY_LIMIT_RETRY_MS, OVERLOAD_RETRY, PREMIUM_WAIT, THINKING_HEADROOM_TOKENS, TRUNCATION_RETRY_FACTOR, overloadDelayMs } from '../ai/models.config';
import { AiError, type CallOptions, type CallType, type Message, type ModelProvider, type StructuredResult, type Usage } from '../ai/provider';
import { composeNarrativeSchema, narrativeEventTypes, type Choice, type NarrativeReply } from '../ai/schemas/compose';
import { APPROACHES } from '../data/missions.config';
import { currentStage, mapWorldName, selectCurrentWorld, selectWorldOf } from '../features/duty/selectors';
import { selectLocalTrip, selectLocationChain } from '../features/locations/selectors';
import { intentSchema, normalizeIntent, type Intent } from '../ai/schemas/intent';
import { summaryReplySchema } from '../ai/schemas/summary';
import type { Settings } from '../ai/settings';
import { selectShipsUntold } from '../features/ships/selectors';
import { ratioFor, type TokenRatios } from '../ai/tokenRatio';
import { SUMMARY_RETRIES_PER_CLOSE } from '../data/memory.config';
import { PACING_OUTPUT_CAPS } from '../data/pacing.config';
import { normalizeAlias } from '../engine/aliases';
import { dateFromAbsDay } from '../engine/calendar';
import { checkNarration, combatSummary, hintsAtMission, masterSentence, namesIn, repeatLogLines, rewordable, settleNarration, type MissionScope, type NarrationIssue } from './narrationCheck';
import { cutSentences, RANK_GUARD_SYSTEM, rankGuardCorrection, rankGuardMessages, rankGuardReason, rankGuardSchema, type RankGuardReply } from './rankGuard';
import { selectMasterMeeting, selectRiteFacts } from '../features/padawanPath/selectors';
import { rankClaimContradiction } from '../features/ranks/selectors';
import { selectNoMissionsRank } from '../features/duty/selectors';
import { longPassageProseTokens, toldExchanges } from './combatFacts';
import { selectWounds } from '../features/health/selectors';
import { selectNow } from '../features/clock/selectors';
import { selectOpenReview, selectPendingChapters } from '../features/memory/selectors';
import { selectNpcs } from '../features/npcs/selectors';
import { LORE_INDEX } from '../lore';
import { TRIALS } from '../data/ranks.config';
import { findCanonEntity } from '../lore/retrieve';
import { roleInEra } from '../data/npcGen.config';
import { buildChapterClosed, decideChapterClose, type ChapterTurn } from '../memory/chapterClose';
import { makeEnvelope } from '../persist/envelope';
import type { CampaignRecord, Storage, TranscriptEntry } from '../persist/storage';
import { applyEvents, type AppliedEvent, type RejectedEvent, type UnknownRef } from '../state/applyEvents';
import type { GameState } from '../state/gameState';
import type { GameEvent, NarrativeTurnInfo, Registry } from '../state/types';
import { activeParts } from '../ai/schemas/parts';
import { buildIntentRequest, buildNarrativeRequest, buildSummaryRequest, lastingStates, playerTextOf, worldOf, selectCaptors, type BuiltRequest, type ContextReport } from './context';
import { MINION_KINDS } from '../data/npcGen.config';
import { enemyWeaponFromWords } from '../data/combatWords';
import { expandChoice } from './expandChoice';
import type { CallRecord, TurnInput, TurnRecord } from './record';
import { typedShortcut } from './shortcuts';
import { premiumReason, SUMMARY_PREMIUM } from './premium';
import { jsonAllowance } from './outputBudget';
import { fightMinionRef, refResolver, resolveIntentRefs } from './refs';
import { resolveTurn, type Resolution, type TurnDraft } from './resolve';
import { resumeSkipChoice, summonsAnswerChoice, skipAheadChoice } from './skipAhead';
import { choicesAfterTurn, outsideForceOpponents, sparStrikeChoices, withoutForceOnImmune } from './fightChoices';
import { blockadeChoices } from './travel';
import { missionChoices, padawanRequestChoices } from './missionTurn';
import { escapeChoices } from './escape';
import { holdChoices } from './holdFacts';
import { selectWorldIdsToTell } from '../features/world/selectors';

export interface TurnDeps {
  registry: Registry<GameState>;
  provider: ModelProvider;
  /** Picks the model per call type from its ordered list and records exhausted daily quotas (D-80). */
  router: ModelRouter;
  storage: Storage;
  getSettings(): Settings;
  /** Wall-clock time for savedAt and the usage meter (not game time). */
  wallClock(): { ms: number; iso: string };
  /** Called once per model request that reached the API (usage meter). */
  recordCall?(model: string, usage: Usage | null, outcome?: string): void;
  /** A daily-limit 429 is authoritative (m9-playtest5 item 14): the model's counter for today is set to its limit. */
  recordQuotaFull?(model: string): void;
  /** Calibrated characters-per-token per model (D-86); default 4. */
  getTokenRatios?(): TokenRatios;
  /** One calibration observation: characters sent and Gemini's promptTokenCount. */
  recordTokenRatio?(model: string, chars: number, promptTokens: number): void;
  /** Every request as built (debug view; kept in memory only, D-87). */
  onRequest?(request: DebugRequest): void;
  /** A status line while a call is retried (D-240: "Gemini is busy, retrying…"); null when it is over. */
  onStatus?(text: string | null): void;
  /** A model call begins (m9-release A1): the status line names what the turn waits on and counts the seconds. */
  onCall?(call: { callType: CallType; model: string }): void;
  /** Waits between overload retries (D-240); tests pass an instant one. Defaults to setTimeout. */
  sleep?(ms: number): Promise<void>;
  /** A number in [0, 1) for the retry jitter; defaults to the wall clock's milliseconds (pacing, not game dice). */
  jitter?(): number;
}

export interface DebugRequest {
  callType: CallType;
  system: string;
  messages: readonly Message[];
  report: ContextReport;
}

export interface Session {
  state: GameState;
  history: TurnRecord[];
  campaign: CampaignRecord;
}

export interface PendingTurn {
  readonly input: TurnInput;
  readonly intent: Intent | null;
  readonly resolution: Resolution;
  readonly calls: readonly CallRecord[];
  readonly intentNotes: readonly string[];
  readonly intentReport?: ContextReport;
  /** Set when the narrative arrived but the commit failed: Retry only re-commits. */
  readonly reply?: NarrativeReply;
  readonly narrativeReport?: ContextReport;
}

export type TurnStage = 'intent' | 'narrate' | 'commit';

export class TurnError extends Error {
  readonly stage: TurnStage;
  readonly pending: PendingTurn | undefined;
  readonly calls: readonly CallRecord[];
  override readonly cause: unknown;

  constructor(stage: TurnStage, cause: unknown, calls: readonly CallRecord[], pending?: PendingTurn) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = 'TurnError';
    this.stage = stage;
    this.cause = cause;
    this.calls = calls;
    this.pending = pending;
  }
}

type BaseOptions = Omit<CallOptions, 'model'>;

function callOptions(callType: CallType, system: string, maxOutputTokens: number): BaseOptions {
  const cfg = CALL_SETTINGS[callType];
  return {
    callType,
    system,
    maxOutputTokens,
    temperature: cfg.temperature,
    ...(cfg.thinking ? { thinking: cfg.thinking } : {}),
  };
}

/**
 * A failed call counts on the usage meter only when the API replied 2xx (an empty, cut-off, blocked or malformed
 * reply) or 429 (Jared, D-226; combat pass 2 balance row 14: 503s counted), or when it reached the API and was cut off waiting (a timeout,
 * m9-overnight 1E14: the slow-call cap's abandoned Flash calls were billed by Google but never counted, so the meter read "20 left" until the
 * daily-limit reply). A 5xx or other HTTP error, a network error or no key is not a request against the quota.
 */
export const countsOnMeter = (e: unknown): boolean => !(e instanceof AiError && (e.kind === 'network' || e.kind === 'noKey' || (e.kind === 'http' && e.status !== 429)));

/** One model call, recorded for the transcript and the usage meter. */
async function tracked<T>(deps: TurnDeps, calls: CallRecord[], opts: CallOptions, run: () => Promise<{ data: T; usage: Usage }>): Promise<T> {
  // m9-release A1: each call says what it waits on (the status line shows it with the seconds waited) and records how long it took.
  const t0 = deps.wallClock().ms;
  deps.onCall?.({ callType: opts.callType, model: opts.model });
  try {
    const r = await run();
    // A model that answers again clears its exhausted mark (m9-playtest2 item 2, D-635).
    deps.router.clearExhausted?.(opts.model);
    calls.push({ callType: opts.callType, model: opts.model, usage: r.usage, outcome: 'ok', ms: Math.max(0, deps.wallClock().ms - t0) });
    deps.recordCall?.(opts.model, r.usage);
    return r.data;
  } catch (e) {
    const usage = e instanceof AiError ? (e.usage ?? null) : null;
    const outcome = e instanceof AiError ? (e.kind === 'rateLimit' ? `rateLimit:${e.quotaScope ?? 'unknown'}` : e.kind) : 'error';
    calls.push({ callType: opts.callType, model: opts.model, usage, outcome, ms: Math.max(0, deps.wallClock().ms - t0) });
    if (countsOnMeter(e)) deps.recordCall?.(opts.model, usage, outcome);
    throw e;
  }
}

/**
 * One logical model call with daily-quota fallback (D-80): use the router's model; if the API
 * says that model's daily quota is exhausted, mark it and call the next model in the list. Each
 * model is tried at most once; a per-minute or unidentified 429 is rethrown (Retry button).
 */
/** A reply the server could not give now (D-240): a 5xx, or no reply in time. Never a 4xx, a 429 or a bad reply. */
export const isOverload = (e: unknown): boolean => e instanceof AiError && (e.kind === 'timeout' || (e.kind === 'http' && (e.status ?? 0) >= 500));

/**
 * One model on overload (D-240): the call, then up to OVERLOAD_RETRY.retries retries with backoff and jitter, the busy
 * note shown while waiting. Any other error is thrown at once. The same request every time: the turn's draft is fixed.
 */
async function withOverloadRetry<T>(deps: TurnDeps, notes: string[], model: string, call: () => Promise<T>, retries: number, busyRetries: number = retries): Promise<T> {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let n = 0; ; n++) {
    try {
      const out = await call();
      if (n > 0) deps.onStatus?.(null);
      return out;
    } catch (e) {
      // A busy reply (5xx) and no reply at all (a timeout) each have their own limit (m8-fixes E2).
      const limit = e instanceof AiError && e.kind === 'timeout' ? retries : busyRetries;
      if (!isOverload(e) || n >= limit) {
        if (n > 0) deps.onStatus?.(null);
        throw e;
      }
      // Jitter from the wall clock's milliseconds: pacing only, never game dice (which stay on the seeded RNG).
      const wait = overloadDelayMs(n + 1, deps.jitter ? deps.jitter() : (deps.wallClock().ms % 1000) / 1000);
      notes.push(`${model}: ${e instanceof AiError && e.kind === 'timeout' ? 'no reply in time' : `busy (${(e as AiError).status ?? 'server error'})`}; retry ${n + 1} of ${limit} in ${(wait / 1000).toFixed(1)} s`);
      deps.onStatus?.(`Gemini is busy, retrying… (${n + 1} of ${limit})`);
      await sleep(wait);
    }
  }
}

async function callModel<T>(
  deps: TurnDeps,
  calls: CallRecord[],
  notes: string[],
  base: BaseOptions,
  run: (opts: CallOptions) => Promise<StructuredResult<T>>,
): Promise<T> {
  const tried = new Set<string>();
  let lastDaily: unknown = null;
  for (;;) {
    const choice = deps.router.choose(base.callType, base.premium !== undefined);
    if (tried.has(choice.model)) throw lastDaily;
    tried.add(choice.model);
    if (choice.model !== choice.primary) {
      const why = choice.skipped.map((s) => `${s.model} ${s.reason === 'dailyQuota' ? 'daily quota exhausted' : 'requests-per-day limit reached'}`).join(', ');
      const note = `${base.callType}: using fallback ${choice.model} (${why})`;
      if (!notes.includes(note)) notes.push(note);
    }
    // The slow-call cap (m9-tune C): the stronger model on a big moment gets one try of PREMIUM_WAIT.timeoutMs; no reply by then and
    // the main model (the call type's own first) takes the call once, with its usual retries.
    const main = base.premium !== undefined ? deps.router.choose(base.callType, false).model : null;
    const capped = main !== null && main !== choice.model && !tried.has(main);
    const opts: CallOptions = { ...base, model: choice.model, ...(capped ? { timeoutMs: PREMIUM_WAIT.timeoutMs } : {}) };
    try {
      if (capped) {
        try {
          return await tracked(deps, calls, opts, () => run(opts));
        } catch (e) {
          // A big moment's model out of quota (m9-playtest2 item 2, D-635): any 429 goes to the main model at once, never a wait or a
          // Retry; a daily one marks it until the reset, so the next big moment skips it.
          const limited = e instanceof AiError && e.kind === 'rateLimit';
          if (!(e instanceof AiError && e.kind === 'timeout') && !limited) throw e;
          if (isDailyQuotaError(e)) {
            deps.router.markExhausted(choice.model);
            deps.recordQuotaFull?.(choice.model);
          }
          tried.add(main);
          notes.push(limited ? `${base.callType}: ${modelWord(choice.model)}'s ${isDailyQuotaError(e) ? 'daily limit is used up (all devices share it)' : 'rate limit was hit'}; using ${modelWord(main)} at once` : `${base.callType}: ${choice.model} gave no reply in ${Math.round(PREMIUM_WAIT.timeoutMs / 1000)} s (the slow-call cap); the main model ${main} instead`);
          if (limited) deps.onStatus?.(`${modelWord(choice.model)}'s daily limit is used up (all devices share it); using ${modelWord(main)}`);
          const { premium: _big, ...plain } = base;
          const mainOpts: CallOptions = { ...plain, model: main };
          return await withOverloadRetry(deps, notes, main, () => tracked(deps, calls, mainOpts, () => run(mainOpts)), OVERLOAD_RETRY.retries, OVERLOAD_RETRY.busyRetries);
        }
      }
      return await withOverloadRetry(deps, notes, choice.model, () => tracked(deps, calls, opts, () => run(opts)), OVERLOAD_RETRY.retries, OVERLOAD_RETRY.busyRetries);
    } catch (e) {
      // Busy (m8-fixes E2: at once) or still timing out after the retries (D-240): the next model in the order, which keeps the
      // retries (it is the last one tried), then the turn's Retry.
      if (isOverload(e) && OVERLOAD_RETRY.nextModel) {
        const next = deps.router.next?.(base.callType, choice.model, base.premium !== undefined) ?? null;
        if (!next || tried.has(next)) throw e;
        tried.add(next);
        const timedOut = e instanceof AiError && e.kind === 'timeout';
        notes.push(timedOut ? `${base.callType}: ${choice.model} still no reply after ${OVERLOAD_RETRY.retries} retries; trying ${next}` : `${base.callType}: ${choice.model} busy (${(e as AiError).status ?? 'server error'}); switching to ${next} at once`);
        deps.onStatus?.(`Gemini is busy, trying ${next}…`);
        const nextOpts: CallOptions = { ...base, model: next };
        try {
          return await withOverloadRetry(deps, notes, next, () => tracked(deps, calls, nextOpts, () => run(nextOpts)), OVERLOAD_RETRY.retries);
        } finally {
          deps.onStatus?.(null);
        }
      }
      if (!isDailyQuotaError(e)) throw e;
      // m9-playtest5 item 14: Google sometimes answers once more after its "daily limit" 429, so one more try on the same model after
      // DAILY_LIMIT_RETRY_MS; a second daily 429 is final: the model is marked and its counter set to the limit.
      const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
      notes.push(`${base.callType}: ${choice.model} answered with its daily limit; one more try in ${DAILY_LIMIT_RETRY_MS / 1000} s`);
      deps.onStatus?.(`${modelWord(choice.model)}'s daily limit: one more try in ${DAILY_LIMIT_RETRY_MS / 1000} s…`);
      await sleep(DAILY_LIMIT_RETRY_MS);
      deps.onStatus?.(null);
      try {
        return await tracked(deps, calls, opts, () => run(opts));
      } catch (e2) {
        if (!isDailyQuotaError(e2)) throw e2;
      }
      deps.router.markExhausted(choice.model);
      deps.recordQuotaFull?.(choice.model);
      lastDaily = e;
    }
  }
}

const schemaChars = (schema: ZodType): number => JSON.stringify(toGeminiSchema(schema)).length;

/** Build options for a call type: the ratio of the model the router will use first. */
function buildOpts(deps: TurnDeps, callType: CallType, schema: ZodType, premium = false): { model: string; ratio: number; schemaChars: number } {
  const model = deps.router.choose(callType, premium).model;
  return { model, ratio: ratioFor(deps.getTokenRatios?.() ?? {}, model), schemaChars: schemaChars(schema) };
}

/** After a call: actual prompt tokens into the report, and one ratio calibration sample (D-86). */
function settleReport(deps: TurnDeps, req: BuiltRequest, calls: readonly CallRecord[], callType: CallType): ContextReport {
  const last = [...calls].reverse().find((c) => c.callType === callType && c.outcome === 'ok' && c.usage);
  if (!last?.usage) return req.report;
  deps.recordTokenRatio?.(last.model, req.report.chars, last.usage.inputTokens);
  return { ...req.report, model: last.model, actualInputTokens: last.usage.inputTokens };
}

/**
 * A clicked choice that would attempt a waiting mission stage with no approach on it (m9-release A2): a check stage on site, a story
 * choice (not travel, rest or sleep) with no mission approach and no skill an approach reads. Such a choice takes the intent call.
 */
export function untaggedStageChoice(s: GameState, c: Choice): boolean {
  const st = currentStage(s.duty.mission);
  if (!st || st.kind !== 'check' || st.fightId !== null || s.combat.active || s.combat.pending) return false;
  if (c.intent.missionApproach || ['travel', 'rest', 'sleep'].includes(c.intent.actionType)) return false;
  const skill = c.intent.skillId;
  return !(skill && Object.values(APPROACHES).some((a) => a.skill === skill));
}

/**
 * The other world a narrator's location event would move the character to (m9-release A12), or null: a locationChanged to a place
 * on another map world, or a locationIntroduced with moveHere named for, or under, another world. Unknown places pass.
 */
export function narratorMoveWorld(s: GameState, e: GameEvent): string | null {
  const here = selectCurrentWorld(s);
  if (!here) return null;
  let there: string | null = null;
  if (e.type === 'locationChanged') {
    const id = s.locations.byId[String(e['locationRef'])] ? String(e['locationRef']) : null;
    there = id ? selectWorldOf(s, id) : null;
  } else if (e.type === 'locationIntroduced' && e['moveHere'] === true) {
    const parent = typeof e['parentRef'] === 'string' && s.locations.byId[e['parentRef']] ? e['parentRef'] : null;
    there = mapWorldName(String(e['name'] ?? '')) ?? (parent ? selectWorldOf(s, parent) : null) ?? mapWorldName(typeof e['region'] === 'string' ? e['region'] : null);
  }
  return there !== null && there.toLowerCase() !== here.toLowerCase() ? there : null;
}

/** A narrator's fight is barred at this stage (m9-release A2): a stage waits on site and this turn failed no check on it. */
export function stageFightBarred(s: GameState, draft: TurnDraft): boolean {
  const st = currentStage(s.duty.mission);
  if (!st || st.kind === 'travel') return false;
  return !draft.applied.some((a) => a.event.type === 'missionStageResolved' && (a.event as { success?: boolean }).success === false);
}

/** a + b: intent (typed input only) and engine resolution. Rolls dice exactly once. */
export async function prepareTurn(deps: TurnDeps, session: Session, input: TurnInput): Promise<PendingTurn> {
  // Dev commands never reach the AI (D-180): they run in code through commitDevCommand.
  if (input.kind === 'dev') throw new Error('a dev command is not a story turn (use commitDevCommand)');
  const calls: CallRecord[] = [];
  let intent: Intent | null = null;
  const intentNotes: string[] = [];
  let intentReport: ContextReport | undefined;
  const resolve = refResolver(deps.registry, session.state);

  const shortcut = input.kind === 'typed' ? typedShortcut(session.state, input.text) : null;
  if (input.kind === 'typed' && shortcut) {
    // A typed phrase a choice would cover (opt-1 C5): read by the code, no intent call.
    intent = shortcut;
    intentNotes.push(`typed shortcut "${input.text.trim()}": ${shortcut.actionType}, no intent call (opt-1 C5)`);
  } else if (input.kind === 'typed') {
    const req = buildIntentRequest(session.state, input.text, session.history, buildOpts(deps, 'intent', intentSchema));
    deps.onRequest?.({ callType: 'intent', ...req });
    const base = callOptions('intent', req.system, CALL_SETTINGS.intent.maxOutputTokens + THINKING_HEADROOM_TOKENS);
    try {
      const raw = normalizeIntent(await callModel(deps, calls, intentNotes, base, (opts) => deps.provider.generateStructured(intentSchema, req.messages, opts)));
      const checked = resolveIntentRefs(raw, resolve, fightMinionRef(session.state));
      intent = checked.intent;
      intentNotes.push(...checked.notes);
    } catch (e) {
      throw new TurnError('intent', e, calls);
    }
    intentReport = settleReport(deps, req, calls, 'intent');
  } else if (input.kind === 'choice' && untaggedStageChoice(session.state, input.choice)) {
    // A narrator's choice that attempts a mission stage with no approach on it (m9-release A2): read like typed text, by the intent
    // call, so the same approach rule (B3) applies ("Infiltrate the maintenance bay" is Stealth: slip in unseen).
    const req = buildIntentRequest(session.state, input.choice.label, session.history, buildOpts(deps, 'intent', intentSchema));
    deps.onRequest?.({ callType: 'intent', ...req });
    const base = callOptions('intent', req.system, CALL_SETTINGS.intent.maxOutputTokens + THINKING_HEADROOM_TOKENS);
    try {
      const raw = normalizeIntent(await callModel(deps, calls, intentNotes, base, (opts) => deps.provider.generateStructured(intentSchema, req.messages, opts)));
      const checked = resolveIntentRefs(raw, resolve, fightMinionRef(session.state));
      intent = checked.intent;
      intentNotes.push(`a choice with no approach during a mission stage: read by the intent call (m9-release A2)`, ...checked.notes);
    } catch (e) {
      throw new TurnError('intent', e, calls);
    }
    intentReport = settleReport(deps, req, calls, 'intent');
  } else if (input.kind === 'choice') {
    const expanded = expandChoice(input.choice, resolve);
    intent = expanded.intent;
    intentNotes.push(...expanded.notes);
  } else if (input.kind === 'action') {
    // A full intent from the UI (the sheet's Train button): validated like any intent, no call.
    const parsed = intentSchema.safeParse(input.intent);
    if (!parsed.success) throw new TurnError('intent', new Error(`invalid action: ${parsed.error.issues[0]?.message ?? 'schema'}`), calls);
    const checked = resolveIntentRefs(normalizeIntent(parsed.data), resolve, fightMinionRef(session.state));
    intent = checked.intent;
    intentNotes.push(...checked.notes);
  }

  // A combat beat button (M5, D-145) skips the intent call; its action resolves in step b.
  // The player's own words reach step b for the natural combat words (D-179).
  const text = input.kind === 'typed' ? input.text : input.kind === 'choice' ? input.choice.label : undefined;
  // Home days (opt-2 D5a): the Settings switch reaches the skip as an option; the state never holds it.
  const homeDays = deps.getSettings().stopOnHomeDays === true ? { homeDays: true } : {};
  // A mission's stage approach from the code's own choice (m9-missions B3).
  const missionApproach = input.kind === 'choice' && input.choice.intent.missionApproach ? { mission: input.choice.intent.missionApproach } : {};
  // A played trial scene from the Rank card (m9-playtest2 item 5, D-638): its events are the resolution.
  const sceneOpt = input.kind === 'scene' ? { scene: { events: input.events, minutes: input.minutes } } : {};
  const resolved0 = resolveTurn(deps.registry, session.state, intent, { ...missionApproach, ...sceneOpt, ...(input.kind === 'beat' ? { beat: input.action } : input.kind === 'battle' ? { battle: { ...(input.orders ? { orders: input.orders } : {}), ...(input.auto !== undefined ? { auto: input.auto } : {}), ...(input.repairs ? { repairs: true } : {}), ...(input.ground ? { ground: input.ground } : {}) } } : text !== undefined ? { text } : {}), ...homeDays });
  // A skip to an event (m9-playtest3 item 5: "Skip until the Trials open"): the report carries its words, never the cap's length.
  // A resumed leg of it keeps the words (m9-playtest4 item 8): "Resume the skip: Skip until the Trials open (14 days left)".
  const resumedName = input.kind === 'choice' ? /^resume the skip:\s*skip (until [^(]+?)\s*\(\d+ days? left\)$/i.exec(input.choice.label)?.[1] ?? null : null;
  const until = input.kind === 'action' && /^skip until /i.test(input.label) ? input.label.replace(/^skip /i, '') : resumedName;
  const jump = resolved0.draft.jump;
  const resolution = until && jump ? { ...resolved0, draft: { ...resolved0.draft, jump: { ...jump, report: { ...jump.report, until } } } } : resolved0;
  return { input, intent, resolution, calls, intentNotes, ...(intentReport ? { intentReport } : {}) };
}

/**
 * Review queue after the reply is applied (architecture §7, D-94): unknown event refs, plus the
 * intent's unknown names that the reply did not introduce. Open items whose name now matches an
 * entity exactly are resolved by the engine (mapped), so a name introduced later leaves the queue.
 */
function reviewFollowUps(registry: Registry<GameState>, state: GameState, unknown: readonly UnknownRef[], intent: Intent | null): GameEvent[] {
  const resolve = refResolver(registry, state);
  const out: GameEvent[] = unknown.map((u) => ({ type: 'reviewQueued', name: u.name.slice(0, 80), context: `${u.eventType}.${u.field}` }));
  for (const name of intent?.unknownNames ?? []) {
    if (resolve(name) === null) out.push({ type: 'reviewQueued', name: name.slice(0, 80), context: `player input (${intent!.actionType})` });
  }
  for (const r of selectOpenReview(state)) {
    if (r.kind && r.kind !== 'name') continue; // a word item (species, role, faction, minion, terrain) is settled by the player, never by a name match
    const id = resolve(r.name);
    if (id !== null) out.push({ type: 'reviewResolved', reviewId: r.id, resolution: 'mapped', entityRef: id });
  }
  return out;
}

/**
 * New NPCs whose exact name matches an in-era lore person get their canon ID (D-81). A new NPC with no canon match whose
 * dark-side role does not exist in this era (a generic "Sith Lord" in 500 BBY) gets the era's role (D-320); a canon
 * figure keeps the narrator's role (Darth Maul in 32 BBY stays a Sith).
 */
function canonEvents(before: GameState, after: GameState): GameEvent[] {
  const year = dateFromAbsDay(selectNow(after).day).year;
  const out: GameEvent[] = [];
  for (const n of selectNpcs(after)) {
    if (before.npcs.byId[n.id] || n.canonId) continue;
    const hit = findCanonEntity(LORE_INDEX, normalizeAlias(n.name), year);
    if (hit) out.push({ type: 'npcCanonLinked', npcRef: n.id, canonId: hit.canonId });
    else if (!roleInEra(n.role, year)) out.push({ type: 'npcRoleEraCorrected', npcRef: n.id });
  }
  return out;
}

/** Titles that mark a one-word canon name as a person in prose ("Grand Master Zym", "Darth Angral"). */
const CANON_TITLES = /(?:grand master|master|darth|lord|lady|knight|padawan|general|admiral|captain|commander|moff|chancellor|supreme chancellor|emperor|empress|minister|senator|mandalore the)\s+$/i;
/**
 * Canon figures the narration names in a scene (m9-overnight 2C10; playtest 9b: "Grand Master Zym" and "Satele Shan" in the Council chamber,
 * People stayed empty): each one on the board at the date (canonPresentAt) and not already a person of the campaign is introduced and linked.
 * A multi-word name is matched whole; a one-word name only after a title. Where the lore places the figure this year, the scene must be
 * there (one of the place's names); a figure placed elsewhere is left out and logged.
 */
export function canonInProse(state: GameState, narrative: string): { events: GameEvent[]; notes: string[] } {
  const bby = -dateFromAbsDay(selectNow(state).day).year;
  const have = new Set(Object.values(state.npcs.byId).map((n) => n.canonId).filter((x): x is string => !!x));
  const names = new Set(Object.values(state.npcs.byId).map((n) => n.name.toLowerCase()));
  const here = selectLocationChain(state, state.locations.currentId).flatMap((l) => [l.name, ...l.aliases, l.region ?? '']).map((x) => x.toLowerCase()).filter(Boolean);
  const events: GameEvent[] = [];
  const notes: string[] = [];
  for (const n of canonPresentAt(bby)) {
    if (have.has(n.canonId) || names.has(n.name.toLowerCase())) continue;
    const esc = n.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = new RegExp(`\\b${esc}\\b`).exec(narrative);
    if (!m) continue;
    if (!n.name.includes(' ') && !CANON_TITLES.test(narrative.slice(Math.max(0, m.index - 24), m.index))) continue;
    const placed = onRecordFor(n.canonId, bby).filter((r) => r.place);
    if (placed.length && !placed.some((r) => here.some((h) => h.includes(r.place.toLowerCase()) || r.place.toLowerCase().includes(h)))) {
      notes.push(`canon figure named but on record elsewhere this year (${n.name}: ${placed.map((r) => r.place).join(', ')}): not added to People`);
      continue;
    }
    events.push({ type: 'npcIntroduced', name: n.name, species: n.speciesId, faction: canonFactionAt(n, bby), role: canonRoleAt(n, bby), ageApprox: Math.round(canonAgeAt(n, bby)), description: `${n.name}, met in the scene` });
    events.push({ type: 'npcCanonLinked', npcRef: n.name, canonId: n.canonId });
    notes.push(`canon figure met in the scene: ${n.name} (${n.canonId}) added to People`);
  }
  return { events, notes };
}

/** The chapter's committed turns, as the memory code reads them. */
export function chapterTurns(history: readonly TurnRecord[]): ChapterTurn[] {
  return history.map((r, i) => ({
    turn: r.turn ?? i + 1,
    day: r.clockAfter.day,
    events: [...r.draft.applied, ...r.applied].map((a) => a.event),
  }));
}

/** What the schema composer knows of this turn (D-15, D-30, D-520): time, the player's words, the intent, and so the parts. */
export function narrativeTurnInfo(state: GameState, draft: TurnDraft, input: TurnInput): NarrativeTurnInfo {
  const base: NarrativeTurnInfo = { timeAdvancedByDraft: draft.timeAdvanced !== null, text: playerTextOf(input), ...(draft.intent ? { intentAction: draft.intent.actionType } : {}) };
  return { ...base, parts: activeParts(state, base) };
}

/**
 * The code's own telling of a turn whose state the code already decided (m8-fixes E1): a battle step's lines (and its wrap-up), or
 * a fight's code-written summary. Null for a turn that needs the narrator (the story itself).
 */
export function codeOnlyNarrative(draft: TurnDraft): string | null {
  if (draft.battle) {
    const lines = [...draft.battle.lines, ...draft.battle.big.filter((x) => !draft.battle!.lines.includes(x)), ...(draft.battle.wrap ? [draft.battle.wrap] : [])];
    return lines.length ? lines.join(' ') : null;
  }
  if (draft.combat && !draft.combat.quiet) {
    const lines = combatSummary(draft.combat);
    return lines.length ? lines.join(' ') : null;
  }
  return null;
}

/** c + d: narrate (with the one truncation retry), validate, apply, commit. Safe to retry. */
export async function narrateTurn(deps: TurnDeps, session: Session, pending: PendingTurn): Promise<{ session: Session; record: TurnRecord }> {
  const calls: CallRecord[] = [...pending.calls];
  const settings = deps.getSettings();
  const { draft, state: resolved } = pending.resolution;
  let reply = pending.reply;
  let narrativeReport = pending.narrativeReport;
  const modelNotes: string[] = [];

  // A quiet beat (D-145): no AI call. The feed shows the roll cards and one code-template line; no events, no choices
  // (the beat buttons are the choices).
  // A battle turn with no big moment (m8-ship-battles, D-517): the code's line or two, no AI call; the menu is the choice.
  // The narrate-every-turn setting (m8-ship-life Part A2, D-518; off by default) sends every battle turn to the narrator.
  const quietBattle = draft.battle !== undefined && draft.battle.quiet && settings.narrateEveryBattleTurn !== true;
  const quiet = draft.combat?.quiet === true || quietBattle;
  // The narration failed and the code's own lines stand (m8-fixes E1): no events, no scene change, no narration check.
  let codeOnly = false;
  // A trial scene the engine refused (m9-playtest2 item 5): no narration, the reason stands.
  if (!reply && draft.scene && !draft.scene.ok) {
    reply = { narrative: `Not now: ${draft.scene.line.replace(/^refused: /, '')}`, choices: [], scene: { moodTags: [], presentNpcRefs: [] }, events: [] };
    codeOnly = true;
  }
  if (!reply && quiet) reply = { narrative: quietBattle ? draft.battle!.lines.join(' ') : (draft.combat!.quietLine ?? ''), choices: [], scene: { moodTags: [], presentNpcRefs: [] }, events: [] };
  // The turn's schema parts (D-520): worked out once, for the schema sent and for the events the reply may carry.
  const turnInfo = narrativeTurnInfo(resolved, draft, pending.input);
  if (!reply) {
    const schemas = composeNarrativeSchema(deps.registry, resolved, turnInfo);
    // A big moment (opt-1 D): the router may give this one call the stronger model.
    const premium = premiumReason(resolved, draft, pending.input);
    if (premium) modelNotes.push(`a big moment (${premium}): the stronger model first when routing is on (opt-1 D)`);
    const req = buildNarrativeRequest(resolved, draft, pending.input, session.history, { ...buildOpts(deps, 'narrative', schemas.wire, premium !== null), ...(turnInfo.parts ? { parts: turnInfo.parts } : {}) });
    deps.onRequest?.({ callType: 'narrative', ...req });
    // A long fight passage asks for up to four paragraphs (D-271): its prose budget replaces the pacing cap when larger.
    const longFight = draft.combat && !draft.combat.quiet ? longPassageProseTokens(toldExchanges(draft.combat)) : 0;
    // The JSON allowance from what the turn can carry (opt-1 E): an opening or an arrival gets more than D-58's flat 300.
    const budget = Math.max(PACING_OUTPUT_CAPS[draft.pacingLevel], longFight) + jsonAllowance(draft, pending.input, turnInfo.parts ?? new Set()) + THINKING_HEADROOM_TOKENS;
    const first: BaseOptions = { ...callOptions('narrative', req.system, budget), wireSchema: schemas.wire, ...(premium ? { premium } : {}) };
    const narrate = (opts: CallOptions) => deps.provider.generateStructured(schemas.parse, req.messages, opts);
    try {
      try {
        reply = await callModel(deps, calls, modelNotes, first, narrate);
      } catch (e) {
        if (!(e instanceof AiError && e.kind === 'truncated' && settings.autoRetry)) throw e;
        const second = { ...first, maxOutputTokens: Math.ceil(budget * TRUNCATION_RETRY_FACTOR) };
        reply = await callModel(deps, calls, modelNotes, second, narrate);
      }
    } catch (e) {
      // A state the code already decided (m8-fixes E1: a battle's step, a resolved fight): the code's own lines stand and the
      // turn commits, so the battle stays playable. Anything else keeps the Retry.
      const fallback = codeOnlyNarrative(draft);
      if (!fallback) throw new TurnError('narrate', e, calls, { ...pending, calls });
      modelNotes.push(`narration failed (${e instanceof Error ? e.message.slice(0, 120) : 'error'}); the code's own lines stand (m8-fixes E1)`);
      reply = { narrative: fallback, choices: [], scene: { moodTags: [], presentNpcRefs: [] }, events: [] };
      codeOnly = true;
    }
    if (!codeOnly) narrativeReport = settleReport(deps, req, calls, 'narrative');

    // The narration check (D-197): a narration that contradicts the resolved block is retried once with the same
    // TurnDraft and the contradictions listed; if the retry still contradicts it, code-written lines replace it.
    const woundedOrHealing = selectWounds(resolved).length > 0 || draft.jump !== null || draft.intent?.actionType === 'heal';
    // Lasting state (D-237): who in the scene cannot stand or lacks a limb, before and after the turn (a spared or
    // captured fighter keeps it).
    const lastingNow = lastingStates(resolved);
    const lasting = [...lastingNow, ...lastingStates(session.state).filter((l) => !lastingNow.some((x) => x.name === l.name))];
    // The captors while the player is their prisoner (D-242): the kind's noun, as its label ends.
    const held = selectCaptors(resolved);
    const captors = held?.kind ? { kind: held.kind, group: held.group, noun: (MINION_KINDS.find((k) => k.id === held.kind)?.label ?? held.kind).toLowerCase().split(/\s+/).pop()!.replace(/s$/, '') } : null;
    // A check stage that waited and was not rolled this turn (m9-release A2): its outcome is not the narrator's to tell.
    const waiting = currentStage(session.state.duty.mission);
    const rolled = draft.applied.some((a) => a.event.type === 'missionStageResolved' || a.event.type === 'missionStageStarted');
    const stageWaiting = waiting && waiting.kind === 'check' && !rolled && !draft.combat ? waiting.label : null;
    // A stage rolled and failed this turn (m9-playtest6 item 6): told as a success, it is caught.
    const failedNow = draft.applied.some((a) => a.event.type === 'missionStageResolved' && a.event['success'] === false);
    const stageFailed = waiting && waiting.kind === 'check' && failedNow && !draft.combat ? waiting.label : null;
    // m9-playtest2 items 6 and 1a (D-639, D-634): a new master's meeting to tell; the answered summons' scene to stay on.
    const meeting = selectMasterMeeting(resolved);
    const answered = resolved.world.log.find((e) => e.kind === 'summons' && e.answeredTurn === resolved.meta.turn);
    const summonsScene = answered ? { who: answered.summary.split(/\s+summons\s+/i)[0] ?? '', line: answered.summary } : null;
    const known = { player: [...selectWounds(session.state), ...selectWounds(resolved)].map((w) => w.part), lasting, captors, stageWaiting, stageFailed, mission: { ...missionScopeOf(resolved), playerTravel: draft.intent?.actionType === 'travel' || draft.travel !== undefined, engineOrder: engineOrdered(session.state, resolved) }, locationChanged: resolved.locations.currentId !== session.state.locations.currentId, placeName: resolved.locations.currentId ? (resolved.locations.byId[resolved.locations.currentId]?.name ?? 'the same place') : 'the same place', masterMeeting: meeting ? { name: meeting.name, possessive: meeting.possessive } : null, summonsScene, rites: selectRiteFacts(resolved), missionEnd: draft.missionEnd ?? null, future: futureDayCounts(resolved), past: pastDayCounts(resolved), shipsOwned: Object.keys(resolved.ships?.ships ?? {}).length };
    // The previous story reply (dev commands are not story): a narration that repeats it is a contradiction (D-210).
    const previous = [...session.history].reverse().find((r) => r.input.kind !== 'dev' && r.narrative)?.narrative ?? null;
    // Gear in the prose needs its event in the same reply (m9-playtest5 item 12): read from the reply being checked.
    // A move in the prose needs its location event in the same reply (m9-overnight-followup 5): read from the reply being checked.
    const moveRecorded = (): boolean => (reply?.events ?? []).some((e) => e.type === 'locationChanged' || (e.type === 'locationIntroduced' && e['moveHere'] === true));
    const recheck = (text: string): NarrationIssue[] => checkNarration(text, draft, woundedOrHealing, { ...known, moveRecorded: moveRecorded(), gearRecorded: draft.applied.some((a) => a.event.type === 'itemAcquired') || (reply?.events ?? []).some((e) => e.type === 'trade' && e['dir'] !== 'sell') }, previous);
    const kindsOf = (list: readonly NarrationIssue[]): string => list.map((i) => i.kind).join(', ');
    let issues = codeOnly ? [] : recheck(reply.narrative);
    // Each "repeated" flag with its earlier sentence (m9-playtest5 ruling c), so the next playtest can judge them.
    modelNotes.push(...repeatLogLines(issues));
    // Engine terms that a swap of words settles (D-236): reworded in code, checked again, no retry call.
    const reworded = rewordable(reply.narrative, issues, recheck);
    if (reworded !== null) {
      modelNotes.push(`narration check: ${issues.length} engine term(s) in the prose ("${issues[0]!.sentence.slice(0, 160)}"); reworded in code, no retry`);
      reply = { ...reply, narrative: reworded };
    } else if (issues.length) {
      // The quote is the offending sentence; an omission has none, so its correction is shown.
      const quoted = issues.find((i) => i.sentence)?.sentence ?? issues[0]!.text;
      modelNotes.push(`narration check: ${issues.length} contradiction(s) with RESOLVED (${kindsOf(issues)}): "${quoted.slice(0, 160)}"; retrying once`);
      // The retry uses the main model (m9-tune C): a big moment's stronger model is tried once, never twice in a turn.
      const retryReq = buildNarrativeRequest(resolved, draft, pending.input, session.history, { ...buildOpts(deps, 'narrative', schemas.wire, false), correction: issues.map((i) => i.text), ...(turnInfo.parts ? { parts: turnInfo.parts } : {}) });
      deps.onRequest?.({ callType: 'narrative', ...retryReq });
      const retryOpts: BaseOptions = { ...callOptions('narrative', retryReq.system, budget), wireSchema: schemas.wire };
      let second: typeof reply | null = null;
      let retryFailed = false;
      try {
        second = await callModel(deps, calls, modelNotes, retryOpts, (opts: CallOptions) => deps.provider.generateStructured(schemas.parse, retryReq.messages, opts));
      } catch (e) {
        retryFailed = true;
        modelNotes.push(`narration check: the retry failed (${e instanceof Error ? e.message : 'error'})`);
      }
      if (second) {
        reply = second;
        issues = recheck(reply.narrative);
        modelNotes.push(...repeatLogLines(issues).map((l) => l.replace('narration check: ', 'narration check (the retry): ')));
      }
      if (retryFailed && issues.length) {
        // The retry never answered (m9-playtest4 item 6: a 503 on the checker's retry cut correct sentences): the original narration
        // stands, nothing cut; only a meeting still untold gets the code's one sentence (item 2).
        const untold = meeting && issues.some((i) => i.kind === 'masterNotTold');
        modelNotes.push(`narration check: the retry got no reply; the first narration stands uncut (${kindsOf(issues)})${untold ? '; the meeting sentence appended' : ''}`);
        if (untold) reply = { ...reply, narrative: `${reply.narrative.trimEnd()}\n\n${masterSentence({ name: meeting.name, possessive: meeting.possessive })}` };
      } else if (issues.length) {
        // Settled in code (D-236): terms swapped when that is enough (checked again), else the summary; no sentence
        // of a fight's narration is ever cut out.
        const settled = settleNarration(reply.narrative, draft, issues, recheck, meeting ? { name: meeting.name, possessive: meeting.possessive } : null);
        const how = settled.how === 'reworded' ? 'engine terms reworded in code' : settled.how === 'summary' ? 'code-written summary used instead' : 'the offending sentences removed';
        // The sentence that still contradicts, as the first firing quotes one (pass 5 issue 7: "sever" with no quote).
        const still = issues.find((i) => i.sentence)?.sentence ?? issues[0]!.text;
        modelNotes.push(`narration check: ${second ? 'still contradicting RESOLVED' : 'the first reply stands and contradicts RESOLVED'} (${kindsOf(issues)}): "${still.slice(0, 160)}"; ${how}`);
        reply = { ...reply, narrative: settled.narrative };
      } else modelNotes.push('narration check: the retry is consistent');
      // A mission's end still left out (m9-playtest5 item 1): the code's line closes the narration; the narrator's choices, still in the
      // mission's old scene, are dropped (the code's own come below).
      if (draft.missionEnd && issues.some((i) => i.kind === 'missionEndUntold')) {
        reply = { ...reply, narrative: `${reply.narrative.trimEnd()}\n\n${draft.missionEnd.line}`, choices: [] };
        modelNotes.push("narration check: the mission's end still untold; the code's line appended and the narrator's choices dropped (m9-playtest5 item 1)");
      }
    }

    // The rank guard (m9-playtest2 item 1b, D-634): a Flash-Lite yes/no check of the idea, on a turn with a summons, a Council scene
    // or a skip stop, for a rank with no missions; a yes is rewritten once, a second yes has its sentences cut.
    const guardWhy = codeOnly ? null : rankGuardReason(resolved, draft, reply.narrative, playerTextOf(pending.input));
    if (guardWhy) {
      const guardOpts = callOptions('guard', RANK_GUARD_SYSTEM, CALL_SETTINGS.guard.maxOutputTokens + THINKING_HEADROOM_TOKENS);
      const ask = async (text: string): Promise<RankGuardReply | null> => {
        try {
          return await callModel(deps, calls, modelNotes, guardOpts, (opts) => deps.provider.generateStructured(rankGuardSchema, rankGuardMessages(resolved, text), opts));
        } catch (e) {
          modelNotes.push(`rank guard: the check failed (${e instanceof Error ? e.message.slice(0, 120) : 'error'}); the narration stands`);
          return null;
        }
      };
      const first = await ask(reply.narrative);
      modelNotes.push(`rank guard (${guardWhy}): ${first === null ? 'no answer' : first.breaks ? `yes: "${(first.sentences[0] ?? '').slice(0, 160)}"; rewriting once` : 'no'}`);
      if (first?.breaks) {
        const fixReq = buildNarrativeRequest(resolved, draft, pending.input, session.history, { ...buildOpts(deps, 'narrative', schemas.wire, false), correction: [rankGuardCorrection(first)], ...(turnInfo.parts ? { parts: turnInfo.parts } : {}) });
        deps.onRequest?.({ callType: 'narrative', ...fixReq });
        let rewriteFailed = false;
        try {
          reply = await callModel(deps, calls, modelNotes, { ...callOptions('narrative', fixReq.system, budget), wireSchema: schemas.wire }, (opts: CallOptions) => deps.provider.generateStructured(schemas.parse, fixReq.messages, opts));
        } catch (e) {
          rewriteFailed = true;
          modelNotes.push(`rank guard: the rewrite failed (${e instanceof Error ? e.message.slice(0, 120) : 'error'}); the narration stands uncut (m9-playtest4 item 6)`);
        }
        const again = rewriteFailed ? null : await ask(reply.narrative);
        if (again?.breaks) {
          reply = { ...reply, narrative: cutSentences(reply.narrative, again.sentences.length ? again.sentences : first.sentences) };
          modelNotes.push(`rank guard: still yes after the rewrite; ${again.sentences.length || first.sentences.length} sentence(s) cut`);
        } else if (!rewriteFailed) modelNotes.push('rank guard: the rewrite is clean');
      }
    }
  }

  // d. Validate and apply the narrative events (AI source), then the scene object. Only the event
  // types legal this turn pass (D-15); e.g. timeElapsed is refused when the draft advanced time (D-30).
  const legal = new Set(narrativeEventTypes(deps.registry, resolved, turnInfo));
  const notLegal: RejectedEvent[] = [];
  // A fight this turn, or a hazard the engine already resolved this turn (a terrain fall, an intent's risk): the narrator's
  // hazardOccurred would apply the same accident twice or wound the player outside the fight's rules (D-212). While the
  // fight is still active it is kept (no damage, the cause of an environmentCollapse interruption); after it ended in
  // this turn's draft, it is refused.
  const engineHazard = draft.applied.some((a) => a.event.type === 'hazardResolved') || (draft.combat?.notes ?? []).some((n) => n.startsWith('terrain: '));
  const replyEvents = reply.events.filter((e) => {
    if (!legal.has(e.type)) {
      notLegal.push({ event: e, reason: `event type ${e.type} is not allowed this turn` });
      return false;
    }
    // A fight during a mission stage (m9-release A2) only as the code's own: the fight approach, or a failed check's complication
    // this turn. Otherwise the stage waits for the player's approach.
    if (e.type === 'combatStarted' && stageFightBarred(resolved, draft)) {
      notLegal.push({ event: e, reason: "combatStarted refused: during a mission stage a fight comes only from the code (the fight approach, or a failed check's complication) (m9-release A2)" });
      return false;
    }
    // All travel is the code's (m9-release A12): the narrator never moves the character to another world; a trip goes through the
    // travel rules (a travel choice or the player's words), and the code moves the character at its end.
    const toWorld = narratorMoveWorld(resolved, e);
    if (toWorld !== null) {
      notLegal.push({ event: e, reason: `${e.type} refused: moving between worlds (to ${toWorld}) is the code's travel; offer a travel choice instead (m9-release A12)` });
      return false;
    }
    // A skip's stop passes the character by (m9-playtest4 item 7: "Trouble breaks out nearby: a speeder crash" left a narrator's hazard
    // that wounded them on resuming): only the code's own draw puts them in it, and its stop line says so.
    if (e.type === 'hazardOccurred' && draft.jump?.report.interrupted) {
      notLegal.push({ event: e, reason: "hazardOccurred refused: a skip's stop passes without involvement; only the code puts the character in an event (its stop line says so) (m9-playtest4 item 7)" });
      return false;
    }
    // A crash or a trip's accident is the travel rules' (m9-playtest5 item 9: a narrator-invented crash wounded the character): the
    // engine rolls it (a blockade's fire, a misjump) and applies it itself; the narrator's own is refused.
    if (e.type === 'hazardOccurred' && (e['hazard'] === 'crash' || draft.travel !== undefined) && !resolved.combat.active) {
      notLegal.push({ event: e, reason: 'hazardOccurred refused: a crash or an accident on a trip comes only from the travel rules\' own roll (m9-playtest5 item 9)' });
      return false;
    }
    if (e.type === 'hazardOccurred' && !resolved.combat.active && (draft.combat !== null || engineHazard)) {
      notLegal.push({ event: e, reason: draft.combat ? 'hazardOccurred refused: during and right after a fight, hazards come only from the engine\'s terrain rolls (D-212)' : 'hazardOccurred refused: the engine already resolved a hazard this turn (D-212)' });
      return false;
    }
    return true;
  });
  const events: unknown[] = quiet || codeOnly ? [] : [...replyEvents, { type: 'sceneUpdated', moodTags: reply.scene.moodTags, presentNpcRefs: reply.scene.presentNpcRefs }];
  const result = applyEvents(deps.registry, resolved, events, { source: 'ai', resolved: draft.resolvedActions });
  const rejected: RejectedEvent[] = [...notLegal, ...result.rejected];
  const appliedAll: AppliedEvent[] = [...result.applied];

  // Engine follow-ups: unknown names to the review queue, canon links for new NPCs, and the weapon the player's words gave the enemies
  // of a fight the narrator opened this turn (m9-playtest8b item 5).
  const named = resolved.combat.pending === null && result.state.combat.pending?.minionGroups.length ? enemyWeaponFromWords(playerTextOf(pending.input)) : null;
  // Canon figures the narration names in the scene join People (m9-overnight 2C10).
  const metCanon = quiet || codeOnly ? { events: [], notes: [] } : canonInProse(result.state, reply.narrative);
  modelNotes.push(...metCanon.notes);
  // A narrator's move to another part of the world takes its travel time (m9-overnight-followup 5): what the turn had not passed already.
  const trip = result.state.locations.currentId !== resolved.locations.currentId ? selectLocalTrip(result.state, resolved.locations.currentId, result.state.locations.currentId) : null;
  const passed = (result.state.clock.now.day - session.state.clock.now.day) * 86_400 + (result.state.clock.now.second - session.state.clock.now.second);
  const tripLeft = trip ? Math.round(trip.seconds - Math.max(0, passed)) : 0;
  if (trip && tripLeft > 0) modelNotes.push(`location: the move ${trip.why} takes ${Math.round(trip.seconds / 60)} min; ${Math.round(tripLeft / 60)} min added`);
  const followUps = [...reviewFollowUps(deps.registry, result.state, result.unknownRefs, draft.intent), ...canonEvents(resolved, result.state), ...metCanon.events, ...(named ? [{ type: 'pendingMinionsArmed', weapon: named }] : []), ...(trip && tripLeft > 0 ? [{ type: 'localTravel', seconds: tripLeft, reason: `the way ${trip.why}` }] : [])];
  let state: GameState = result.state;
  if (followUps.length) {
    const f = applyEvents(deps.registry, state, followUps, { source: 'engine' });
    state = f.state;
    appliedAll.push(...f.applied);
    rejected.push(...f.rejected);
  }
  state = { ...state, meta: { ...state.meta, turn: state.meta.turn + 1 } };

  // World events and timeline news this narration was given are now told (D-136, D-466).
  const told = selectWorldIdsToTell(resolved);
  // The money lines this narration was shown (the economy, M8 item 5).
  const moneyTold = resolved.economy.log.filter((x) => x.toldTurn === null).length;
  // m9-playtest2 item 6 (D-639): a narration that named the new master told the meeting; THE MASTER line ends.
  const met = selectMasterMeeting(resolved);
  const tellEvents = [...(met && !codeOnly && namesIn(reply.narrative, met.name) ? [{ type: 'masterMeetingTold', npcRef: met.id }] : []), ...(told.length ? [{ type: 'worldEventsTold', ids: told, turn: state.meta.turn }] : []), ...(moneyTold ? [{ type: 'economyTold', count: moneyTold, turn: state.meta.turn }] : []), ...(!quiet && selectShipsUntold(resolved) ? [{ type: 'shipsTold' }] : [])];
  if (tellEvents.length) {
    const w = applyEvents(deps.registry, state, tellEvents, { source: 'engine' });
    state = w.state;
    appliedAll.push(...w.applied);
    rejected.push(...w.rejected);
  }

  // Staleness (architecture §8, D-18): if the story is stale and no choice jumps forward, code appends a
  // deterministic "Skip ahead" choice and logs it. Suggest only; never auto-skip.
  // D-181: a finished fight offers story choices only (the combat slice decides, not the narration).
  // A choice may name an NPC this same reply introduced by its temp key (pass 4: "choice targetRef tmp:npc1 is not a
  // valid ID; dropped" on an opening's first button): the key becomes the minted ID, as for the reply's own events.
  const replyChoices = reply.choices.map((c) => {
    const t = c.intent.targetRef;
    const id = t ? result.tempMap[t] : undefined;
    return id ? { ...c, intent: { ...c.intent, targetRef: id } } : c;
  });
  // The narrator never offers a mission or a summons to one as a choice (m9-release A4): such a choice is dropped (the code's own
  // mission choices come below).
  const assigned = [...draft.applied, ...appliedAll].some((a) => a.event.type === 'missionAssigned' || a.event.type === 'postingAssigned');
  // For a rank with no missions the idea is caught (deploy, post, depart, promote; A7); the engine's own summons is answerable (A6).
  const hinted = [...(assigned ? [] : replyChoices.filter((c) => hintsAtMission(c.label, missionScopeOf(state)))), ...replyChoices.filter((c) => usesUnbuiltBlade(state, c.label))];
  const fc = choicesAfterTurn(state, draft.combat !== null, hinted.length ? replyChoices.filter((c) => !hinted.includes(c)) : replyChoices);
  // Opponents outside the Force (D-192; M5 final check): no Force push, choke, lightning or mind trick offered against
  // them, from the turn that starts the fight (pending or active).
  const immune = withoutForceOnImmune(state, fc.choices);
  // Held (m9-playtest6 item 5): a choice that cannot work while a prisoner (a trip, "head back", leaving) is not offered.
  const held = state.world.captivity ? immune.choices.filter((c) => !capturedCannot(c)) : immune.choices;
  // Moved by the code this turn (m9-playtest7 item 9: fetched to Devaron, the narrator still offered Temple choices): a choice that
  // names the place left behind is dropped.
  const leftBehind = state.duty.fetchedDay === state.clock.now.day && session.state.duty.fetchedDay !== state.duty.fetchedDay ? placesLeftBehind(session.state, state) : [];
  const choices = leftBehind.length ? held.filter((c) => !leftBehind.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(c.label))) : held;
  // A blockade in the way: code offers what is open (D-469).
  choices.push(...blockadeChoices(draft.travel), ...escapeChoices(state), ...holdChoices(state));
  // Striking a sparring partner for real waits on its confirmation (m9-playtest8 item 2): the two choices first.
  choices.unshift(...sparStrikeChoices(state).filter((c) => !choices.some((x) => x.label === c.label)));
  // While a ship battle goes on the tactics menu holds the choices (m8-ship-battles, D-517).
  // A ground battle likewise (m8-ground, D-522): its panel holds the phase's orders.
  const inBattle = state.battles.active !== null || state.battles.ground !== null;
  if (inBattle) choices.splice(0);
  // "Resume the skip" (opt-2 D5b, D5d): the code's own choice, first, while a paused skip has days left and the character is at
  // home off duty.
  const resume = inBattle ? null : resumeSkipChoice(state);
  if (resume) choices.unshift(resume);
  // The engine's own summons comes with the code's choice to answer it (A6, D-595), first.
  const answer = inBattle ? null : summonsAnswerChoice(state);
  if (answer && !choices.some((c) => c.label === answer.label)) choices.unshift(answer);
  // A mission's own choices (m9-missions B3, B4, B5): the code's, first; while a fight or battle runs, its panel holds them.
  if (!inBattle && !state.combat.active) choices.unshift(...missionChoices(state).filter((c) => !choices.some((x) => x.label === c.label)));
  // A Padawan's own requests at home (m9-padawan-solo, D-739), after the story's choices.
  if (!inBattle && !state.combat.active) choices.push(...padawanRequestChoices(state).filter((c) => !choices.some((x) => x.label === c.label)));
  const skip = inBattle ? null : skipAheadChoice(state, choices);
  const skipNotes: string[] = fc.dropped ? [`fight over: ${fc.dropped} tactical choice(s) dropped (D-181)`] : [];
  if (hinted.length) skipNotes.push(`narrator's choice(s) offering a mission or a summons dropped (m9-release A4): ${hinted.map((c) => `"${c.label}"`).join(', ')}`);
  if (immune.dropped) skipNotes.push(`outside the Force (${outsideForceOpponents(state).join(', ')}): ${immune.dropped} Force choice(s) dropped`);
  if (skip) {
    choices.push(skip);
    skipNotes.push(`staleness: appended "${skip.label}" (${skip.spanDays} days; D-18)`);
  }

  const record: TurnRecord = {
    turn: state.meta.turn,
    input: pending.input,
    draft: {
      ...(draft.battle ? { battle: draft.battle } : {}),
      ...(draft.scene ? { scene: draft.scene } : {}),
      ...(draft.missionEnd ? { missionEnd: draft.missionEnd } : {}),
      intent: draft.intent,
      checks: draft.checks,
      training: draft.training,
      timeAdvanced: draft.timeAdvanced,
      jump: draft.jump,
      combat: draft.combat,
      pacingLevel: draft.pacingLevel,
      notices: [...draft.notices, ...result.notices],
      report: [...pending.intentNotes, ...draft.report, ...modelNotes, ...skipNotes],
      resolvedActions: draft.resolvedActions,
      applied: [...draft.applied],
      rejected: [...draft.rejected],
    },
    narrative: reply.narrative,
    choices,
    moodTags: quiet ? (session.history[session.history.length - 1]?.moodTags ?? []) : reply.scene.moodTags,
    applied: appliedAll,
    rejected,
    calls,
    clockAfter: { ...selectNow(state) },
    worldAfter: worldOf(state),
    context: { ...(pending.intentReport ? { intent: pending.intentReport } : {}), ...(narrativeReport ? { narrative: narrativeReport } : {}) },
  };

  // Chapter close (D-17): decided by code, applied in this same commit.
  const decision = decideChapterClose(session.state, state, draft.timeAdvanced?.seconds ?? 0, { jump: draft.jump !== null });
  if (decision) {
    const closeEvent = buildChapterClosed(state, decision, chapterTurns([...session.history, record]));
    const c = applyEvents(deps.registry, state, [closeEvent], { source: 'engine' });
    if (c.rejected.length) record.rejected.push(...c.rejected);
    else {
      state = c.state;
      const chapter = state.memory.chapters[state.memory.chapters.length - 1]!;
      record.applied.push(...c.applied);
      record.chapterClosed = { chapterId: chapter.id, reason: decision.reason, turnRange: chapter.turnRange };
    }
  }

  const wall = deps.wallClock();
  const entry: TranscriptEntry<TurnRecord> = {
    campaignId: state.meta.campaignId,
    branchId: state.meta.branchId,
    turn: state.meta.turn,
    savedAt: wall.iso,
    data: record,
  };
  const campaign: CampaignRecord = { ...session.campaign, lastPlayedAt: wall.iso };
  try {
    await deps.storage.commitTurn(makeEnvelope(deps.registry, state, wall.iso), campaign, entry);
  } catch (e) {
    throw new TurnError('commit', e, calls, { ...pending, calls, reply, ...(narrativeReport ? { narrativeReport } : {}) });
  }
  return { session: { state, history: [...session.history, record], campaign }, record };
}

export interface SummaryOutcome {
  chapterId: string;
  ok: boolean;
  error?: string;
  calls: CallRecord[];
  report?: ContextReport;
  notes: string[];
}

/**
 * e. Summarizes pending chapters, oldest first, at most SUMMARY_RETRIES_PER_CLOSE (D-89). Each
 * success is applied through applyEvents and committed on its own (D-57). A failure stops the
 * loop and leaves that chapter summaryPending for the next close or the manual retry; no
 * automatic retry beyond the D-80 daily-quota fallback.
 */
export async function summarizeChapters(deps: TurnDeps, session: Session): Promise<{ session: Session; outcomes: SummaryOutcome[] }> {
  let current = session;
  const outcomes: SummaryOutcome[] = [];
  for (const chapter of selectPendingChapters(session.state).slice(0, SUMMARY_RETRIES_PER_CLOSE)) {
    const calls: CallRecord[] = [];
    const notes: string[] = [];
    // A chapter summary writes the campaign's memory: a big moment for the router (opt-1 D).
    const req = buildSummaryRequest(current.state, chapter, current.history, buildOpts(deps, 'summary', summaryReplySchema, true));
    deps.onRequest?.({ callType: 'summary', ...req });
    const base: BaseOptions = { ...callOptions('summary', req.system, CALL_SETTINGS.summary.maxOutputTokens + THINKING_HEADROOM_TOKENS), premium: SUMMARY_PREMIUM };
    try {
      let data = await callModel(deps, calls, notes, base, (opts) => deps.provider.generateStructured(summaryReplySchema, req.messages, opts));
      // m9-playtest2 item 1c (D-634): a summary that records a rank, master, posting or deployment the state does not hold is asked
      // for once more with the contradiction named; a second contradiction is refused (the chapter stays pending).
      const wrong = rankClaimContradiction(`${data.chapterSummary}\n${data.arcSummary}`, current.state);
      if (wrong) {
        notes.push(`summary check: ${wrong}; asked again once`);
        const fix: Message[] = [...req.messages, { role: 'user', text: `CORRECTION: your summary contradicted the STATE line (${wrong}). Write both summaries again; record only what the state holds.` }];
        const { premium: _p, ...plain } = base;
        data = await callModel(deps, calls, notes, plain, (opts) => deps.provider.generateStructured(summaryReplySchema, fix, opts));
        const still = rankClaimContradiction(`${data.chapterSummary}\n${data.arcSummary}`, current.state);
        if (still) throw new Error(`summary refused: it contradicts the state (${still})`);
      }
      const event = { type: 'chapterSummarized', chapterId: chapter.id, chapterSummary: data.chapterSummary, arcSummary: data.arcSummary };
      const r = applyEvents(deps.registry, current.state, [event], { source: 'summary' });
      if (r.rejected.length) throw new Error(`summary rejected: ${r.rejected.map((x) => x.reason).join('; ')}`);
      const wall = deps.wallClock();
      const campaign: CampaignRecord = { ...current.campaign, lastPlayedAt: wall.iso };
      await deps.storage.commitTurn(makeEnvelope(deps.registry, r.state, wall.iso), campaign, null);
      current = { ...current, state: r.state, campaign };
      outcomes.push({ chapterId: chapter.id, ok: true, calls, report: settleReport(deps, req, calls, 'summary'), notes });
    } catch (e) {
      outcomes.push({ chapterId: chapter.id, ok: false, error: e instanceof Error ? e.message : String(e), calls, report: req.report, notes });
      break;
    }
  }
  return { session: current, outcomes };
}

/** The whole turn, plus the chapter summary when the turn closed a chapter. On a TurnError with
 * `pending`, retry with narrateTurn(deps, session, error.pending). */
export async function playTurn(deps: TurnDeps, session: Session, input: TurnInput): Promise<{ session: Session; record: TurnRecord; summaries: SummaryOutcome[] }> {
  const turn = await narrateTurn(deps, session, await prepareTurn(deps, session, input));
  if (!turn.record.chapterClosed) return { ...turn, summaries: [] };
  const s = await summarizeChapters(deps, turn.session);
  return { session: s.session, record: turn.record, summaries: s.outcomes };
}

/**
 * The mission guard's scope (m9-playtest-fixes A6, A7, D-594): a rank with no missions (the idea is caught, not a phrase), and the
 * engine's own summons rolled in the last day (its words and its answer are the code's, never cut).
 */
/** The lightsaber's words (m9-playtest3 item 2; invented list): testing, igniting or wielding a new or own blade. */
const OWN_BLADE = /\b(?:(?:new|your|own|the\s+new)\s+(?:blade|lightsaber|saber)|ignit(?:e|es|ing)\s+(?:it|your|the)\b)/i;
/**
 * A narrator's choice that uses a lightsaber the character has not built yet (m9-playtest3 item 2): while the crystal waits for its
 * build (the Gathering's, or the second Initiate Trial before the Ruusan Reformation), "Test the new blade in the sparring ring" is
 * dropped.
 */
export function usesUnbuiltBlade(s: GameState, label: string): boolean {
  const g = s.padawanPath?.gathering.status;
  return (g === 'crystal' || g === 'rebuild' || g === 'trialBuild' || g === 'trialFailed') && OWN_BLADE.test(label);
}

/**
 * The engine posted the character or assigned a mission during this turn (a skip included; m9-playtest4 item 4): its own orders are
 * told, never flagged as offers.
 */
export function engineOrdered(before: GameState, after: GameState): boolean {
  const pa = after.duty?.posting ?? null;
  const pb = before.duty?.posting ?? null;
  if (pa && (!pb || pa.front !== pb.front || pa.base.name !== pb.base.name)) return true;
  const ma = after.duty?.mission ?? null;
  const mb = before.duty?.mission ?? null;
  return ma !== null && (mb === null || ma.assignedDay !== mb.assignedDay);
}

export function missionScopeOf(s: GameState): MissionScope {
  const today = s.clock.now.day;
  const engineSummons = s.world.log.some((e) => e.kind === 'summons' && e.day >= today - 1);
  // The posting, leave and mission the character already has (m9-playtest5 item 8): telling them is never an offer.
  const p = s.duty?.posting ?? null;
  const m = s.duty?.mission ?? null;
  const names = [...(p ? [p.front, p.base.name, p.base.planet] : []), ...(m ? [m.targetWorld, m.title.replace(/^Mission: /, '')] : [])];
  return { noMissions: selectNoMissionsRank(s), engineSummons, ...(names.length || p ? { existing: { names, posted: p !== null } } : {}) };
}

/**
 * The places a code move left behind this turn (m9-playtest7 item 9): the world and its places before, when the character is on
 * another world now; the Temple too when they left it. Empty when the character did not change worlds.
 */
export function placesLeftBehind(before: GameState, after: GameState): string[] {
  const was = selectCurrentWorld(before);
  const now = selectCurrentWorld(after);
  if (!was || !now || was.toLowerCase() === now.toLowerCase()) return [];
  const names = selectLocationChain(before, before.locations.currentId).map((l) => l.name).filter((n) => n.length >= 4);
  return [...new Set([...names, was, ...(names.some((n) => /temple/i.test(n)) ? ['Temple'] : [])])];
}

/** A choice a prisoner cannot take (m9-playtest6 item 5): travel, or going back, home or away in words. */
export function capturedCannot(c: Choice): boolean {
  return c.intent.actionType === 'travel' || /\b(head|go|come|fly|travel) (back|home)\b|\breturn (to|home)\b|\b(leave|depart) (for|the)\b|\b(set out|board \w+) (for|to)\b/i.test(c.label);
}

/** Days from today to the character's dated things (m9-playtest5 item 8): the next leave, leave's end, a deadline, the Trials' retake. */
/** Days since the character's dated past (m9-playtest7 item 12): the last assignment, the last mission's end, the return home, the posting. */
export function pastDayCounts(s: GameState): number[] {
  const today = s.clock.now.day;
  const assigned = [...(s.duty?.log ?? [])].reverse().find((l) => l.what.startsWith('assigned'))?.day;
  const days = [assigned, s.duty?.mission?.assignedDay, s.duty?.history?.at(-1)?.endDay, s.duty?.history?.at(-1)?.startDay, s.duty?.homeArrived, s.duty?.posting?.sinceDay];
  return [...new Set(days.filter((d): d is number => typeof d === 'number' && d < today).map((d) => today - d))];
}

export function futureDayCounts(s: GameState): number[] {
  const today = s.clock.now.day;
  const p = s.duty?.posting ?? null;
  const days = [p?.nextLeaveDay, s.duty?.leave?.untilDay, s.duty?.mission?.deadlineDay ?? undefined, s.duty?.resume?.targetDay];
  const t = s.ranks?.trials?.initiate;
  if (t?.lastDay !== null && t?.lastDay !== undefined && t.fails > 0) days.push(t.lastDay + (TRIALS.initiate.retakeWaitDays ?? 368));
  return days.filter((d): d is number => typeof d === 'number' && d > today).map((d) => d - today);
}
