// Automatic model fallback on an exhausted daily quota (D-80). Each call type has an ordered model
// list in Settings. A model counts as exhausted for the rest of the Pacific day when the API
// answered with a daily-quota 429, or when the usage meter shows its requests-per-day limit
// reached. The router picks the first model in the list that is not exhausted; after the Pacific
// midnight reset the first model is used again. Per-minute 429s never cause a fallback. One API
// key only. Pure functions plus a small stateful router; wall-clock time is injected.
import { DEFAULT_MODEL_LISTS, type ModelLimits } from './models.config';
import { AiError, type CallType } from './provider';
import { pacificDate, summarizeUsage, type UsageLog } from './usage';

/** model -> Pacific date (YYYY-MM-DD) on which its daily quota was exhausted. */
export type QuotaState = Record<string, string>;

export type SkipReason = 'dailyQuota' | 'rpdReached';

export interface ModelChoice {
  model: string;
  /** The first model in the list (the one used when nothing is exhausted). */
  primary: string;
  skipped: { model: string; reason: SkipReason }[];
  /** Every model in the list is exhausted today; the primary is used anyway (the API decides). */
  allExhausted: boolean;
}

export function isExhaustedToday(quota: QuotaState, model: string, nowMs: number): boolean {
  return quota[model] === pacificDate(nowMs);
}

export function chooseModel(
  list: readonly string[],
  quota: QuotaState,
  usage: UsageLog,
  limits: Readonly<Record<string, ModelLimits>>,
  nowMs: number,
): ModelChoice {
  const primary = list[0];
  if (primary === undefined) throw new Error('chooseModel: empty model list');
  const skipped: ModelChoice['skipped'] = [];
  for (const model of list) {
    if (isExhaustedToday(quota, model, nowMs)) {
      skipped.push({ model, reason: 'dailyQuota' });
      continue;
    }
    const rpd = limits[model]?.rpd;
    if (rpd !== undefined && summarizeUsage(usage, model, limits[model] ?? {}, nowMs).requestsToday >= rpd) {
      skipped.push({ model, reason: 'rpdReached' });
      continue;
    }
    return { model, primary, skipped, allExhausted: false };
  }
  return { model: primary, primary, skipped, allExhausted: true };
}

/** Marks the model exhausted for today and drops entries from earlier days. */
export function markExhausted(quota: QuotaState, model: string, nowMs: number): QuotaState {
  const today = pacificDate(nowMs);
  const kept = Object.fromEntries(Object.entries(quota).filter(([, d]) => d === today));
  return { ...kept, [model]: today };
}

/** A 429 the API says is a per-day quota. Per-minute and unidentified 429s are not. */
export function isDailyQuotaError(e: unknown): boolean {
  return e instanceof AiError && e.kind === 'rateLimit' && e.quotaScope === 'day';
}

/** A model's short name for the player (m9-playtest2 item 2): Flash, Flash-Lite, or the id. */
export const modelWord = (m: string): string => (/flash-lite/i.test(m) ? 'Flash-Lite' : /flash/i.test(m) ? 'Flash' : m);
/** Short names, or the real ids where two models of the list share one (D-96: "Flash" named both 3.6 and 3.8). */
const modelsWord = (ms: readonly string[], list: readonly string[]): string => ms.map((m) => wordIn(m, list)).join(' and ');
const wordIn = (m: string, list: readonly string[]): string => (list.filter((x) => modelWord(x) === modelWord(m)).length > 1 ? m : modelWord(m));

const CALL_LABELS: Record<CallType, string> = { narrative: '', intent: 'Intent: ', summary: 'Summary: ', ooc: 'OOC: ', guard: 'Guard: ' };

/** Header notices, one per call type that is currently on a fallback model. */
export function fallbackNotices(
  lists: Readonly<Partial<Record<CallType, readonly string[]>>>,
  quota: QuotaState,
  usage: UsageLog,
  limits: Readonly<Record<string, ModelLimits>>,
  nowMs: number,
): string[] {
  const out: string[] = [];
  for (const callType of Object.keys(lists) as CallType[]) {
    const list = lists[callType];
    if (!list?.length) continue;
    const c = chooseModel(list, quota, usage, limits, nowMs);
    const prefix = CALL_LABELS[callType];
    if (c.allExhausted && list.length > 0 && c.skipped.length > 0) {
      out.push(`${prefix}${modelsWord(c.skipped.map((s) => s.model), list)}'s daily limit is used up (all devices share it) and no model is left; requests may fail until the reset (Pacific midnight)`);
    } else if (c.model !== c.primary) {
      // Real model IDs: "Flash" named both 3.6-flash and 3.8-flash (D-96).
      // m9-playtest2 item 2 (D-635): the key's quota is shared with every device; the counter here is this browser's only.
      out.push(`${prefix}${modelsWord(c.skipped.map((s) => s.model), list)}'s daily limit is used up (all devices share it); using ${wordIn(c.model, list)}`);
    }
  }
  return out;
}

/** The next model in the list after `after` that is not exhausted today, or null (D-240: one try on overload). */
export function nextModelAfter(list: readonly string[], after: string, quota: QuotaState, usage: UsageLog, limits: Readonly<Record<string, ModelLimits>>, nowMs: number): string | null {
  const i = list.indexOf(after);
  for (const model of list.slice(i + 1)) {
    if (isExhaustedToday(quota, model, nowMs)) continue;
    const rpd = limits[model]?.rpd;
    if (rpd !== undefined && summarizeUsage(usage, model, limits[model] ?? {}, nowMs).requestsToday >= rpd) continue;
    return model;
  }
  return null;
}

/** Flash for the big moments (opt-1 D, D-531): on or off, and which model. */
export interface Routing {
  on: boolean;
  model: string;
}

/**
 * The model order for one call (opt-1 D): with routing on, a big moment (narrative) or a chapter summary tries the premium model
 * first, then the rest of the list; an ordinary story turn runs the list with the premium model moved to the end (the last fallback,
 * when every other model's day is spent). Off, or for the other call types, the list as set.
 */
export function routedList(list: readonly string[], callType: CallType, premium: boolean, routing: Routing | undefined): readonly string[] {
  if (!routing?.on || (callType !== 'narrative' && callType !== 'summary')) return list;
  const rest = list.filter((m) => m !== routing.model);
  if (premium) return [routing.model, ...rest];
  if (callType === 'narrative' && rest.length) return list.includes(routing.model) ? [...rest, routing.model] : rest;
  return list;
}

export interface ModelRouter {
  /** `premium`: a big moment or a chapter summary (opt-1 D); the routing decides what it changes. */
  choose(callType: CallType, premium?: boolean): ModelChoice;
  /** The next usable model after this one in the call type's order (D-240). Absent on older routers. */
  next?(callType: CallType, after: string, premium?: boolean): string | null;
  markExhausted(model: string): void;
  /** A model that answered again (m9-playtest2 item 2): its exhausted mark is cleared. Absent on older routers. */
  clearExhausted?(model: string): void;
  /** Whether a model is marked exhausted today (the header's "limit reached"). Absent on older routers. */
  isExhausted?(model: string): boolean;
  notices(): string[];
}

export interface RouterDeps {
  /** A call type missing from the lists (the guard, in settings saved before it) uses DEFAULT_MODEL_LISTS. */
  getLists(): Readonly<Partial<Record<CallType, readonly string[]>>>;
  getLimits(): Readonly<Record<string, ModelLimits>>;
  getUsage(): UsageLog;
  getQuota(): QuotaState;
  setQuota(q: QuotaState): void;
  now(): number;
  /** Flash for the big moments (opt-1 D); absent = off. */
  getRouting?(): Routing;
}

export function createModelRouter(d: RouterDeps): ModelRouter {
  const listOf = (callType: CallType): readonly string[] => d.getLists()[callType] ?? DEFAULT_MODEL_LISTS[callType];
  return {
    choose: (callType, premium = false) => chooseModel(routedList(listOf(callType), callType, premium, d.getRouting?.()), d.getQuota(), d.getUsage(), d.getLimits(), d.now()),
    // The next in the call type's order, else another available model from the other call types' lists (m9-playtest4 item 6: an
    // intent or guard list with only Flash-Lite falls back to the narrative list's other model on a 503).
    next: (callType, after, premium = false) => {
      const own = routedList(listOf(callType), callType, premium, d.getRouting?.());
      const inOwn = nextModelAfter(own, after, d.getQuota(), d.getUsage(), d.getLimits(), d.now());
      if (inOwn) return inOwn;
      const lists = d.getLists();
      const others = [...new Set((Object.keys(DEFAULT_MODEL_LISTS) as CallType[]).flatMap((t) => [...(lists[t] ?? DEFAULT_MODEL_LISTS[t])]))].filter((m) => m !== after && !own.includes(m));
      return nextModelAfter([after, ...others], after, d.getQuota(), d.getUsage(), d.getLimits(), d.now());
    },
    markExhausted: (model) => d.setQuota(markExhausted(d.getQuota(), model, d.now())),
    clearExhausted: (model) => {
      const q = d.getQuota();
      if (q[model] === undefined) return;
      const { [model]: _gone, ...rest } = q;
      d.setQuota(rest);
    },
    isExhausted: (model) => isExhaustedToday(d.getQuota(), model, d.now()),
    notices: () => fallbackNotices(d.getLists(), d.getQuota(), d.getUsage(), d.getLimits(), d.now()),
  };
}
