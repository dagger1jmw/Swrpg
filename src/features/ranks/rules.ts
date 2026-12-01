// Rank rules (ranks.md §1-5, flag-registry.md §2-3; M7 §15, D-424). Pure: no DOM, no network, no state access; the
// selectors feed them. Every promotion is a story event the player plays: code checks the requirements, rolls the
// checks and applies the result; the AI only proposes.
import { SKILL_BY_ID } from '../../data/skills';
import { COVERT_ESCALATION, COVERT_LEARNING, ORDER_POWER_RULES, TRIALS_HOLD, type CovertEscalationFlag } from '../../data/orderPowerRules';
import { DAYS_PER_YEAR, formatDate } from '../../engine/calendar';
import { formExistsAt } from '../../data/initiateCurriculum';
import { COUNCIL_BYPASS, DEED_POINTS, DEEDS_PAST, KNIGHT_TRIAL_IDS, PACE_MILESTONES, SELECTION, STANDING_WEIGHTS, TRIALS, TRIAL_RULES, type PaceMilestone, type TrialDef, type TrialId } from '../../data/ranks.config';
import { KNIGHT_TRIALS } from '../../data/rankMinimums';
import { basicRoll, dcForRating, type BasicRoll } from '../../engine/rolls';
import type { RngState } from '../../engine/rng';

/** A trial's record: failures, whether it is passed, and the day of the last attempt. */
export interface TrialRecord {
  passed: boolean;
  fails: number;
  lastDay: number | null;
}
export const NO_RECORD: TrialRecord = { passed: false, fails: 0, lastDay: null };

/** The skill minimums of a rank row (rankMinimums.ts) that are not met. '$main' and '$highestForm' are resolved by the caller. */
export function unmetMinimums(mins: Readonly<Record<string, number>>, levelOf: (key: string) => number): string[] {
  return Object.entries(mins)
    .filter(([k, min]) => levelOf(k) < min)
    .map(([k, min]) => `${k === '$main' ? 'main specialty' : k === '$highestForm' ? 'highest form' : (SKILL_BY_ID.get(k)?.name ?? k)} ${levelOf(k).toFixed(1)} < ${min}`); // names, never ids (m9-playtest2 item 14)
}

/** The share of a population below a composite (0-1), the skill percentile of standing (D-66). */
export function percentileOf(composite: number, population: readonly number[]): number {
  if (!population.length) return 0.5;
  let below = 0;
  for (const p of population) if (p < composite) below++;
  return below / population.length;
}

/** The deeds score (D-424, D-435): DEED_POINTS a deed to 100 at DEEDS_PAST.from, then diminishing returns toward 130. */
export function deedScore(n: number): number {
  if (n <= DEEDS_PAST.from) return Math.max(0, n) * DEED_POINTS;
  return DEEDS_PAST.from * DEED_POINTS + DEEDS_PAST.extra * (1 - Math.exp(-(n - DEEDS_PAST.from) / DEEDS_PAST.scale));
}

/**
 * Standing S (ranks.md §1): 50% skill percentile, 30% deeds, 20% relationships with Knights and Masters; up to 109 with
 * deeds past the fifth (D-435).
 */
export function standing(i: { percentile: number; deeds: number; relationships: number }): number {
  const deeds = deedScore(i.deeds);
  const rel = Math.max(0, Math.min(100, i.relationships));
  return STANDING_WEIGHTS.percentile * 100 * i.percentile + STANDING_WEIGHTS.deeds * deeds + STANDING_WEIGHTS.relationships * rel;
}

/** The Order's verdict on learning a power (D-436): open, refused by an Order teacher, or covert (allowed, at a risk). */
export type OrderPowerVerdict = { kind: 'open'; note?: string } | { kind: 'refused'; reason: string } | { kind: 'covert'; reason: string };

/**
 * The Jedi Order's rules on a power (D-346, D-436; ORDER_POWER_RULES): only Jedi-path characters are bound. A forbidden
 * power in force is open to a Master in its controlled-study years and to anyone with a Master's permission; a dark-side
 * power never is. Otherwise an Order teacher (the Temple's instructors, a Jedi master, Jedi records) refuses it, and
 * learning it any other way is covert.
 */
export function orderPowerVerdict(i: { abilityId: string; name: string; year: number; path: string; rank: string; permitted: boolean; orderTeacher: boolean }): OrderPowerVerdict {
  const rule = ORDER_POWER_RULES[i.abilityId];
  if (i.path !== 'jedi' || !rule || rule.status === 'open') return { kind: 'open' };
  if (rule.status === 'forbidden') {
    if ((rule.fromYear !== undefined && i.year < rule.fromYear) || (rule.untilYear !== undefined && i.year >= rule.untilYear)) return { kind: 'open' };
    if (i.rank === 'master' && (rule.masterStudyFromYear === undefined || i.year >= rule.masterStudyFromYear)) return { kind: 'open', note: `${i.name}: a Master's controlled study (D-346)` };
    if (i.permitted) return { kind: 'open', note: `${i.name}: learned with a Master's permission (D-346)` };
  }
  const what = rule.status === 'forbidden' ? `forbidden by the Jedi Order (a Master's permission is needed)` : 'a dark-side power the Jedi Order never teaches';
  if (i.orderTeacher) return { kind: 'refused', reason: `${i.name} is ${what}` };
  return { kind: 'covert', reason: `${i.name} is ${what}: learning it covertly risks your standing in the Order` };
}

/**
 * The escalation reached by these discoveries (D-448; COVERT_ESCALATION): the count steps (reprimand, Council summons,
 * trials held back) and, once a dark-side power is among them, the Council's judgment. The code tracks; the narrator plays.
 */
export function covertEscalation(discoveries: readonly { abilityId: string }[]): { count: number; flags: CovertEscalationFlag[] } {
  const count = discoveries.length;
  const dark = discoveries.some((d) => ORDER_POWER_RULES[d.abilityId]?.status === 'darkSide');
  const flags = COVERT_ESCALATION.filter((e) => (e.atCount !== undefined && count >= e.atCount) || (e.darkSide && dark)).map((e) => e.flag);
  return { count, flags };
}

/**
 * The last day the Knight Trials are held back by covert discoveries (D-454; TRIALS_HOLD), or null: from the 3rd discovery
 * on, each adds a year, counted from the later of its day and the hold already running. Eligible again from this day.
 */
export function trialsHeldUntil(discoveries: readonly { day: number }[]): number | null {
  let until: number | null = null;
  [...discoveries]
    .sort((a, b) => a.day - b.day)
    .forEach((d, i) => {
      if (i + 1 < TRIALS_HOLD.fromCount) return;
      until = Math.max(until ?? -Infinity, d.day) + Math.round(TRIALS_HOLD.yearsPerDiscovery * DAYS_PER_YEAR);
    });
  return until;
}

/** The chance a covert session is discovered (D-436): COVERT_LEARNING.perHour a session hour, at most maxChance. */
export const covertDiscoveryChance = (hours: number): number => Math.min(COVERT_LEARNING.maxChance, COVERT_LEARNING.perHour * Math.max(0, hours));

/** The monthly chance a Knight or Master chooses an Initiate (S / 940; ranks.md §1, D-120). */
export const selectionChance = (s: number): number => Math.max(0, Math.min(1, s / SELECTION.divisor));

/** Why a trial may not be attempted now, or null (ranks.md §1: eligibility; retakes after 1 year; three failures end it). */
export function trialBlock(
  trial: TrialId,
  c: { rank: string; age: number; padawanYears: number; masterApproval: boolean; unmetKnight: readonly string[]; unmetInitiate: readonly string[]; corps: boolean; heldUntil?: number | null; competenceShort?: string | null },
  record: TrialRecord,
  today: number,
): string | null {
  const def = TRIALS[trial];
  if (record.passed) return `${def.name} is already passed`;
  if (!def.noFailureLimit && record.fails >= TRIAL_RULES.maxFailures) return `${def.name} was failed ${TRIAL_RULES.maxFailures} times: no more attempts`;
  const wait = retakeWaitDays(trial);
  if (record.lastDay !== null && today - record.lastDay < wait) return `a retake waits until ${formatDate(record.lastDay + wait)} (${Math.ceil(wait - (today - record.lastDay))} days left)`;
  if (trial === 'initiate') {
    if (c.rank !== 'initiate' || c.corps) return 'the Initiate Trials are for Initiates in the Temple';
    // Every requirement, so an attempt that cannot pass is never offered (m9-fix-trials, D-602).
    const missing = [...(c.age < 10 ? ['age 10'] : []), ...c.unmetInitiate, ...(c.competenceShort ? [c.competenceShort] : [])];
    if (missing.length) return `the Initiate Trials open when you have: ${missing.join('; ')}`;
    return null;
  }
  if (c.rank !== 'padawan') return 'the Knight Trials are for Padawans';
  if (c.age < 18) return 'the Knight Trials open at age 18';
  // D-454: held back after the 3rd covert discovery (a year each), lifting on its own.
  if (c.heldUntil != null && today < c.heldUntil) return `the Knight Trials are held back after covert study was discovered (${c.heldUntil - today} days left)`;
  if (c.padawanYears < KNIGHT_TRIALS.padawanYears) return `${KNIGHT_TRIALS.padawanYears} years as a Padawan first (${c.padawanYears.toFixed(1)} so far)`;
  if (!c.masterApproval) return "the master's approval is needed";
  if (c.unmetKnight.length) return `unmet Knight minimums: ${c.unmetKnight.join(', ')}`;
  return null;
}

/** The retake wait after a failure (days): the trial's own (the Initiate Trials about four months, D-602), else a year. */
export const retakeWaitDays = (trial: TrialId): number => TRIALS[trial].retakeWaitDays ?? TRIAL_RULES.retakeWaitDays;

/**
 * The readiness bonus (D-602): the whole gain over the minimum (the level's own tenth plus this) reaches `points` at the full
 * level, rising linearly from the minimum; past the full level the level's tenth carries on alone.
 */
export function readinessBonus(level: number, r: { min: number; full: number }, points: number): number {
  const t = Math.max(0, Math.min(1, (level - r.min) / (r.full - r.min)));
  return Math.max(0, points * t - Math.max(0, level - r.min) / 10);
}

/** One trial check's roll (rolls.md §1): d20 + level / 10 against DC 10 + rating / 10. */
export interface TrialRoll extends BasicRoll {
  skill: string;
  dc: number;
  success: boolean;
}

/** A total meets a DC as the card shows them, to one decimal (m9-playtest5b item 1): equal passes. */
export const meetsShown = (total: number, dc: number): boolean => Math.round(total * 10) >= Math.round(dc * 10);

/**
 * A trial's checks (ranks.md §1). `levelOf` gives the effective level of a skill (the Flesh trial's fatigue is applied by
 * the caller); the Spirit trial's DC is 10 + dark pressure / 5 + 4.
 */
export function rollTrial(rng: RngState, def: TrialDef, levelOf: (skill: string) => number, darkPressure: number, year?: number): { passed: boolean; rolls: TrialRoll[]; rng: RngState; competence?: { met: number; need: number; floor: number; of: number } } {
  let r = rng;
  const rolls: TrialRoll[] = [];
  for (const chk of def.checks) {
    const level = levelOf(chk.skill);
    // Readiness-shaped (D-602): DC base + minimum / 10, and the bonus for being above the minimum.
    const shaped = chk.readiness && def.readiness ? { dc: def.readiness.base + chk.readiness.min / 10, bonus: readinessBonus(level, chk.readiness, def.readiness.points) } : null;
    const [roll, next] = basicRoll(r, level, shaped && shaped.bonus > 0 ? [{ source: 'readiness', value: shaped.bonus }] : []);
    r = next;
    const dc = shaped ? shaped.dc : def.id === 'spirit' ? 10 + darkPressure / 5 + 4 : dcForRating(chk.rating);
    // A roll equal to the target passes, at the precision the card shows (m9-playtest5b item 1: "7.4 against 7.4" was 7.36 < 7.4).
    rolls.push({ ...roll, skill: chk.skill, dc, success: roll.natural !== 'nat1' && meetsShown(roll.total, dc) });
  }
  const comp = def.competence ? competenceOf(def.competence, levelOf, year) : undefined;
  return { passed: rolls.filter((x) => x.success).length >= def.need && (comp ? comp.met >= comp.need : true), rolls, rng: r, ...(comp ? { competence: comp } : {}) };
}

/**
 * A trial check's line (m9-playtest3 item 2): the skill's name and level, then the roll (d20 + level / 10, plus the readiness bonus
 * for a readiness-shaped check) against the DC. The roll is not the level: "Shii-Cho 35: rolled 13.4 against 7.4, pass".
 */
export function trialRollLine(x: TrialRoll): string {
  return `${SKILL_BY_ID.get(x.skill)?.name ?? x.skill} ${x.effectiveLevel.toFixed(0)}: rolled ${x.total.toFixed(1)} against ${x.dc.toFixed(1)}, ${x.success ? 'pass' : 'fail'}${x.natural === 'nat1' ? ' (a natural 1)' : ''}`;
}

/**
 * The Initiate Trials as attempted at a date (D-614): from the Ruusan Reformation on, as defined; before it the build is the second
 * test, so the first test leaves the build's check (Force Control) to it and the whole attempt is still two readiness checks.
 */
export function initiateFirstTest(def: TrialDef, preReformation: boolean): TrialDef {
  if (!preReformation || !def.buildCheck) return def;
  const checks = def.checks.filter((c) => c.skill !== def.buildCheck);
  return { ...def, checks, need: Math.max(0, def.need - (def.checks.length - checks.length)) };
}

/** The lightsaber build as a check (D-614): the Initiate Trials' Force Control check alone, readiness-shaped (a natural 1 fails), no competence. */
export function buildTrial(def: TrialDef): TrialDef {
  const { competence: _c, ...rest } = def;
  return { ...rest, checks: def.checks.filter((c) => c.skill === def.buildCheck), need: 1 };
}

/**
 * Basic competence (D-459): how many form groups reach the floor (a group reads its best form). Only the forms that exist
 * at the year count (D-463); with fewer groups, all but one are needed (4 of 5 when all exist).
 */
export function competenceOf(c: NonNullable<TrialDef['competence']>, levelOf: (skill: string) => number, year?: number): { met: number; need: number; floor: number; of: number } {
  const groups = c.groups.map((g) => g.filter((f) => formExistsAt(f, year))).filter((g) => g.length > 0);
  const met = groups.filter((g) => Math.max(...g.map(levelOf)) >= c.floor).length;
  return { met, need: Math.min(c.need, Math.max(0, groups.length - 1)), floor: c.floor, of: groups.length };
}

/** The Knight Trials done: each passed, or credited by a wartime heroic act (Courage and Flesh only; ranks.md §1). */
export function knightTrialsDone(records: Readonly<Record<string, TrialRecord>>, heroic: boolean): { done: boolean; missing: string[] } {
  const missing = KNIGHT_TRIAL_IDS.filter((t) => !(records[t]?.passed || (heroic && TRIALS[t].heroicCredit)));
  return { done: missing.length === 0, missing: missing.map((t) => TRIALS[t].name) };
}

/** The Council bypass conditions (flag-registry §3); the unmet ones, empty when it fires. */
export function bypassUnmet(c: { wartime: boolean; heroic: boolean; standing: number; age: number; rank: string; unmetKnight: readonly string[] }): string[] {
  const out: string[] = [];
  if (!c.wartime) out.push('not wartime');
  if (!c.heroic) out.push('no heroic act');
  if (c.standing < COUNCIL_BYPASS.standing) out.push(`standing ${c.standing.toFixed(0)} < ${COUNCIL_BYPASS.standing}`);
  if (c.age < COUNCIL_BYPASS.minAge) out.push(`age under ${COUNCIL_BYPASS.minAge}`);
  if (c.rank !== 'padawan') out.push('not a Padawan');
  if (c.unmetKnight.length) out.push('Knight minimums unmet');
  return out;
}


/** The pace-for-age milestones due now (ranks.md §4; PACE_MILESTONES), not yet reached. */
export function paceMilestonesDue(c: { years: number; pace: number; aheadYears: number | null; reached: readonly string[] }): PaceMilestone[] {
  if (c.years < PACE_MILESTONES.afterYears) return [];
  const due: PaceMilestone[] = [];
  if (c.pace >= PACE_MILESTONES.noticed.pace) due.push('noticed');
  if (c.pace >= PACE_MILESTONES.prodigyTalk.pace) due.push('prodigyTalk');
  if (c.aheadYears !== null && c.aheadYears >= PACE_MILESTONES.aheadOfTime.years) due.push('aheadOfTime');
  return due.filter((m) => !c.reached.includes(m));
}
