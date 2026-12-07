// Typed multi-step sequences in combat (D-146, Jared). Pure. The engine resolves the steps in order as exchanges, the
// opponent rolling every step; all dice resolve before one narration call. A step's success passes its bonus to the
// next (an opening's advantage, split defense when a thrown object and a strike land together, building pressure
// +1 per success up to +3). The chain stops at the first failed step or when the opponent reaches a strike; the
// remaining steps are dropped, not refunded. A natural 1 always fails a step.
import { CIRCUMSTANCE, FIRST_USE_MAX_GAIN, STRIKE_AT, type Maneuver, type Stance, type Tactic } from '../data/combat.config';
import { SEQUENCE_ADAPTATION, SEQUENCE_CAP, SEQUENCE_CHAIN } from '../data/sequence.config';
import type { BodyPart, ForceEffort } from '../data/health.config';
import { TERRAIN_BY_ID, type ObjectSize } from '../data/terrain';
import { canThrowSaber, FORCE_ACTION_ABILITY, forceReason, resolveForceAction, type ForceActionKind, type ForceActionRecord } from './combatForce';
import { beatAfter, currentTarget, defendNote, engaged, exchangeOutcomeText, hasSaber, hitText, partText, reachesPlayer, redirectNote, resolveExchange, runUntilBeat, settleEnd, type DuelContext, type DuelState, type ExchangeRecord, type Fighter, type RunMode } from './duel';
import type { CiTrack } from './appliedExperience';
import { AREA_SHAPE, BAND_TEXT, type Band } from '../data/bands.config';
import { areaFoes, bandIndex, forceReachWhy } from './bands';
import { APPLICATION_BY_ID } from '../data/forceTechniques';
import { BLASTER_WEAPONS, RANGED_WEAPONS, SLUGTHROWERS } from '../data/weapons';
import type { BeatReason } from '../data/combat.config';
import type { Modifier } from './rolls';
import { SKILL_BY_ID } from '../data/skills';
import { FORCE_USER_MIN_LEVEL } from '../data/forceResistance.config';
import { basicRoll } from './rolls';
import { POWER_NAME, shieldActionRefusal } from './forceDefense';
import { THREAT_TEXT, type ShieldPower, type ThreatKind } from '../data/forceDefense.config';

export type SequenceStep =
  | { kind: 'stance'; stance: Stance }
  | { kind: 'tactic'; tactic: Extract<Tactic, 'feint' | 'taunt'> }
  | { kind: 'maneuver'; maneuver: Maneuver }
  | { kind: 'forceAction'; action: ForceActionKind; effort?: ForceEffort; objectTag?: string; readyPower?: ShieldPower; trigger?: ThreatKind | 'any'; appId?: string }
  | { kind: 'strike'; aim?: BodyPart }
  /** Send the shooter's blaster bolts back (m9-fix-deflect): the main form against the shooter's Blaster roll. */
  | { kind: 'redirect' }
  /** Defend (m9-fix-parry): one exchange, the opponent's strike against the player's defence (rolls §3, DEFEND). */
  | { kind: 'defend' };

export interface CapInputs {
  rank: string;
  mainFormLevel: number;
  /** The level of the Force skill the sequence uses (0 when it uses none). */
  forceSkillLevel: number;
  hidden: boolean;
  mentalFraction: number;
  /** Spent, or a fatigue or Force meter above 1.0. */
  exhausted: boolean;
}

/** The length cap, in order: rank and skill base, then stealth, then fatigue; never below 1 (D-146). */
export function sequenceCap(i: CapInputs): number {
  let cap = SEQUENCE_CAP.byRank[i.rank] ?? SEQUENCE_CAP.min;
  if (i.mainFormLevel >= SEQUENCE_CAP.masteryLevel && i.forceSkillLevel >= SEQUENCE_CAP.masteryLevel) cap = Math.max(cap, SEQUENCE_CAP.masteryCap);
  if (i.hidden) cap += SEQUENCE_CAP.stealthBonus;
  if (i.exhausted) cap -= SEQUENCE_CAP.exhaustedPenalty;
  else if (i.mentalFraction >= SEQUENCE_CAP.highMentalFraction) cap -= SEQUENCE_CAP.highMentalPenalty;
  return Math.max(SEQUENCE_CAP.min, cap);
}

/** A step's pattern for opponent adaptation: the Force ability plus the maneuver it sets up, or the step itself. */
export function patternOf(step: SequenceStep, next?: SequenceStep): string {
  if (step.kind === 'forceAction') return `${step.action}+${next?.kind === 'maneuver' ? next.maneuver : next?.kind ?? 'none'}`;
  if (step.kind === 'maneuver') return `maneuver:${step.maneuver}`;
  if (step.kind === 'tactic') return `tactic:${step.tactic}`;
  return step.kind;
}

/**
 * A pattern used (m9-adaptation B3): its count grows by one; every other pattern's count fades by one use (a stance is a setting,
 * not a pattern step: it fades nothing). Counts at 0 are dropped.
 */
export function usePattern(uses: Readonly<Record<string, number>>, pattern: string, setting = false): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(uses)) {
    const v = k === pattern || setting ? n : Math.max(0, n - SEQUENCE_ADAPTATION.fadePerOtherStep);
    if (v > 0) out[k] = v;
  }
  out[pattern] = (uses[pattern] ?? 0) + 1;
  return out;
}

/** A new bout of a spar (m9-adaptation B4): every pattern's count halves. */
export function halvePatterns(uses: Readonly<Record<string, number>>): Record<string, number> {
  return Object.fromEntries(Object.entries(uses).map(([k, n]) => [k, n * SEQUENCE_ADAPTATION.newBoutShare] as const).filter(([, n]) => n > 0.01));
}

/** The adaptation bonus a count gives (capped at SEQUENCE_ADAPTATION.max). */
export const adaptationOf = (count: number): number => Math.min(SEQUENCE_ADAPTATION.max, count * SEQUENCE_ADAPTATION.perUse);

/** Moves in words (m9-sith-vs-mundane 1): a plain move is footwork, never a "Force move". */
const MOVE_TEXT: Readonly<Record<string, string>> = { advance: 'advances', retreat: 'backing off', hold: 'holding ground' };
const VIA_TEXT: Readonly<Record<string, string>> = { speed: 'Force Speed', jump: 'Force leap' };

/**
 * A Force pattern (m9-sith-vs-mundane 1): a Force action and what it sets up, or a move by Force Speed or a leap. Strikes, parries, redirects,
 * maneuvers, feints and taunts, stances and moves on foot are physical (blade, movement, fire).
 */
export function isForcePattern(p: string): boolean {
  if (p.startsWith('move:')) return p.split(':')[2] !== undefined;
  return !(p === 'strike' || p === 'defend' || p === 'redirect' || p === 'stance' || p.startsWith('maneuver:') || p.startsWith('tactic:'));
}

/**
 * Who can read a pattern (m9-sith-vs-mundane 1, Playtest 9: "Mandalorian warrior 1 is reading your Force move"): reading a Force move needs
 * Force Sense (a Force user's, FORCE_USER_MIN_LEVEL); anyone reads the physical patterns.
 */
export const canReadPattern = (reader: Pick<Fighter, 'forceSense'> | undefined, p: string): boolean => !isForcePattern(p) || (reader?.forceSense ?? 0) >= FORCE_USER_MIN_LEVEL;

/** A move's pattern (m9-sith-vs-mundane 1): "move:advance" on foot, "move:advance:speed" by Force Speed. */
export const movePattern = (kind: string, via: string): string => (via === 'speed' || via === 'jump' ? `move:${kind}:${via}` : `move:${kind}`);

/** A pattern in words, for the roll and the Tactics card: "strikes", "feints", "Force push then a strike". */
export function patternText(p: string): string {
  if (p.startsWith('move:')) {
    const [, kind, via] = p.split('+')[0]!.split(':');
    return via ? `${VIA_TEXT[via] ?? via} ${MOVE_TEXT[kind!] ?? kind}` : (MOVE_TEXT[kind!] ?? `${kind} moves`);
  }
  if (p === 'strike') return 'strikes';
  if (p === 'defend') return 'parries';
  if (p === 'redirect') return 'redirects';
  if (p === 'stance') return 'stance changes';
  if (p.startsWith('maneuver:')) return `${p.slice(9)} attempts`;
  if (p.startsWith('tactic:')) return `${p.slice(7)}s`;
  const [a, b] = p.split('+');
  const then = !b || b === 'none' ? '' : b === 'strike' ? ' then a strike' : b === 'maneuver' ? ' then a maneuver' : ` then ${b}`;
  return `Force ${a === 'saberThrow' ? 'saber throws' : a === 'mindTrick' ? 'mind tricks' : a}${then}`;
}

export interface SequenceState {
  duel: DuelState;
  /** Uses of each pattern this fight (adaptation). */
  patternUses: Readonly<Record<string, number>>;
  /** Remaining throwable objects by terrain tag (seeded per fight). */
  objects: Readonly<Record<string, number>>;
}

export interface ForceProfile {
  /** The action's level; with an application named (m9-playtest8 item 3), its base's strength once the application is open, else 0. */
  levelOf(action: ForceActionKind, appId?: string): number;
  ciOf(action: ForceActionKind): number;
  /** CI by the action's target (m9-npc-force2 item 7b): the track against it and its CI. Absent = ciOf for every target. */
  ciFor?(action: ForceActionKind, target: Fighter, level: number): { ci: number; track: CiTrack };
  forceOutput: number;
  /** Charisma / Intelligence / form level for feints and taunts (rolls §5). */
  trickLevel: number;
  /** The action's level as its roll names it (D-708, D-709: "Push: Telekinesis 62 x practised 0.8"); absent = "level". */
  termOf?(action: ForceActionKind, appId?: string): string;
  /**
   * An application's first-use penalty (D-709), 0 or negative; absent = none. The fight's own uses so far count (m9-playtest8 item 14:
   * still -2 after four uses in one fight): log is the fight's log.
   */
  firstUsePenaltyOf?(action: ForceActionKind, appId?: string, log?: readonly ExchangeRecord[]): number;
  /** Why a named application cannot be used (its base unknown, its discipline under the threshold), or null (m9-playtest8 item 3). */
  whyNotApp?(action: ForceActionKind, appId: string): string | null;
}

export interface StepResult {
  index: number;
  step: SequenceStep;
  success: boolean;
  /** resolved (it succeeded), failed (rolled and failed), dropped (never attempted, the reason in the note; D-191). */
  status: 'resolved' | 'failed' | 'dropped';
  note: string;
}

export interface SequenceResult {
  state: SequenceState;
  results: StepResult[];
  /** Steps never resolved: truncated by the cap, or dropped after the chain stopped. */
  truncated: SequenceStep[];
  dropped: SequenceStep[];
  /** One line per step the intent returned (D-191: no silent drops): resolved, failed, or dropped with the reason. */
  lines: string[];
  stopReason: 'completed' | 'stepFailed' | 'opponentStrike' | 'fightEnded';
}

/** Resolves a typed sequence for side A against the current target (D-146). */
export function runSequence(
  s0: SequenceState,
  ctx: DuelContext,
  day: number,
  steps: readonly SequenceStep[],
  cap: number,
  objectSizes: Readonly<Record<string, ObjectSize>>,
  force: ForceProfile,
): SequenceResult {
  // A stance is a setting, not an action (D-182): it does not count toward the cap (D-199).
  let actions = 0;
  let cut = steps.length;
  for (let k = 0; k < steps.length; k++) {
    if (steps[k]!.kind === 'stance') continue;
    actions++;
    if (actions > cap) {
      cut = k;
      break;
    }
  }
  const used = steps.slice(0, cut);
  const truncated = steps.slice(cut);
  let strikeNote = '';
  let st = s0;
  const results: StepResult[] = [];
  let pressure = 0;
  let splitDefense = false;
  let stopReason: SequenceResult['stopReason'] = 'completed';
  for (let i = 0; i < used.length; i++) {
    const step = used[i]!;
    const pattern = patternOf(step, used[i + 1]);
    const prior = st.patternUses[pattern] ?? 0;
    const firstUse = prior === 0;
    // Only a Force-sensing target reads a Force pattern (m9-sith-vs-mundane 1).
    const adapt = canReadPattern(st.duel.opponents[st.duel.target], pattern) ? Math.round(adaptationOf(prior) * 100) / 100 : 0;
    const bonus: Modifier[] = [];
    if (pressure) bonus.push({ source: 'building pressure', value: pressure });
    if (splitDefense && (step.kind === 'strike' || step.kind === 'maneuver')) bonus.push({ source: 'split defense', value: SEQUENCE_CHAIN.splitDefense });
    const defense: Modifier[] = adapt ? [{ source: `adapted to ${patternText(pattern)}`, value: adapt }] : [];
    st = { ...st, patternUses: usePattern(st.patternUses, pattern, step.kind === 'stance') };
    let success: boolean;
    let held = false;
    let note: string;
    // A redirect aims at a shooter (m9-fix-deflect): the target when it fires a blaster (the one named: the turn set it),
    // else the first engaged blaster shooter (the nearest: the fight lists the engaged in order).
    if (step.kind === 'redirect') st = { ...st, duel: aimAtShooter(st.duel) };
    const duel = st.duel;
    // A step that cannot be attempted is dropped with its reason and the chain goes on (D-191: no silent drops).
    const cannot = cannotAttempt(step, duel, force);
    if (cannot) {
      // An ability the character does not know is FAILED with that reason (D-210): nothing is rolled, no exchange.
      results.push({ index: i, step, success: false, status: cannot.startsWith(UNKNOWN_PREFIX) ? 'failed' : 'dropped', note: cannot });
      continue;
    }
    if (step.kind === 'stance') {
      st = { ...st, duel: { ...duel, a: { ...duel.a, stance: step.stance } } };
      success = true;
      note = `${step.stance} stance set`;
    } else if (step.kind === 'tactic') {
      // Opening contest (rolls §5): d20 + trick level / 10 vs d20 + Willpower or Force Sense / 10.
      const target = duel.opponents[duel.target]!;
      const [u, r1] = basicRoll(duel.rng, force.trickLevel, bonus);
      // A taunt meets the target's traits (M8 item 16): a Proud fighter rises to it (-2 on resisting).
      const tauntTrait = step.tactic === 'taunt' && target.traits?.taunt ? [{ source: `${target.name}'s traits`, value: target.traits.taunt }] : [];
      const [d, r2] = basicRoll(r1, Math.max(target.willpower, target.forceSense), [...defense, ...tauntTrait], [{ source: target.willpower >= target.forceSense ? 'Willpower' : 'Force Sense', value: Math.max(target.willpower, target.forceSense) / 10 }]);
      success = u.total >= d.total && u.natural !== 'nat1';
      // A first use jumps toward the strike, at most FIRST_USE_MAX_GAIN steps in one move (D-220).
      const gain = success ? (firstUse ? Math.min(FIRST_USE_MAX_GAIN, Math.max(CIRCUMSTANCE.openingAdvantage, STRIKE_AT - duel.advantage)) : CIRCUMSTANCE.openingAdvantage) : 0;
      st = { ...st, duel: { ...duel, rng: r2, advantage: Math.min(5, duel.advantage + gain), ...(step.tactic === 'taunt' ? { tauntsA: (duel.tauntsA ?? 0) + 1 } : {}) } };
      note = `${success ? 'an opening' : 'seen through'}: ${duel.a.name} d20 ${u.d20} = ${u.total.toFixed(1)} vs ${target.name} d20 ${d.d20} = ${d.total.toFixed(1)} (margin ${(u.total - d.total).toFixed(1)})`;
    } else if (step.kind === 'forceAction') {
      // A named application the character cannot use yet (m9-playtest8 item 3): the reason, never a plain Push in its place.
      const notYet = step.appId && force.whyNotApp ? force.whyNotApp(step.action, step.appId) : null;
      if (notYet) {
        results.push({ index: i, step, success: false, status: 'dropped', note: notYet });
        continue;
      }
      let size: ObjectSize | undefined;
      let thrown: string | undefined;
      if (step.action === 'throw') {
        // An object the story names that the fight's supply never counted (m9-playtest8 item 3, D-719: "the crates" the narrator described,
        // in a fight begun with no terrain): it is there, once, when the fight has nothing else left to throw (else D-199: "a rock" in a
        // forest of fallen timber throws timber). A supply used up stays used up.
        const nothingElse = Object.values(st.objects).every((n) => n <= 0);
        if (step.objectTag !== undefined && nothingElse && st.objects[step.objectTag] === undefined && TERRAIN_BY_ID.get(step.objectTag)?.objects) {
          st = { ...st, objects: { ...st.objects, [step.objectTag]: 1 } };
        }
        // The object named, or any other throwable the fight still has (D-199): "a rock" in a forest of fallen timber throws timber. A Force
        // throw takes from close or short (D-721): objects lying farther off are out of reach.
        const near = (k: string): boolean => objectWithinReach(ctx, k);
        const named = step.objectTag !== undefined && (st.objects[step.objectTag] ?? 0) > 0 && near(step.objectTag) ? step.objectTag : undefined;
        const tag = named ?? Object.keys(st.objects).find((k) => (st.objects[k] ?? 0) > 0 && near(k));
        if (!tag || (st.objects[tag] ?? 0) <= 0) {
          const far = Object.keys(st.objects).some((k) => (st.objects[k] ?? 0) > 0 && !near(k));
          results.push({ index: i, step, success: false, status: 'dropped', note: far ? 'nothing to throw within reach: a Force throw takes from close or short, and what is left lies farther off' : 'nothing left to throw here' });
          continue;
        }
        size = objectSizes[tag] ?? TERRAIN_BY_ID.get(tag)?.objects?.size;
        thrown = tag;
        st = { ...st, objects: { ...st.objects, [tag]: (st.objects[tag] ?? 0) - 1 } };
      }
      const r = resolveForceAction(
        duel,
        {
          side: 'A',
          kind: step.action,
          level: force.levelOf(step.action, step.appId),
          ci: force.ciOf(step.action),
          ...(force.ciFor ? { ciFor: (t: Fighter) => force.ciFor!(step.action, t, force.levelOf(step.action, step.appId)) } : {}),
          effort: step.effort ?? 'standard',
          forceOutput: force.forceOutput,
          ...(size ? { objectSize: size } : {}),
          ...(thrown ? { objectTag: thrown } : {}),
          bonus: bonus.reduce((a, m) => a + m.value, 0),
          targetDefense: adapt,
          // A pattern's first use counts as surprise for its opening bonus (D-146), applied inside the action (issue 16).
          firstUse,
          ...(force.termOf ? { levelLabel: force.termOf(step.action, step.appId) } : {}),
          ...(force.firstUsePenaltyOf && force.firstUsePenaltyOf(step.action, step.appId, duel.log) < 0 ? { appPenalty: force.firstUsePenaltyOf(step.action, step.appId, duel.log) } : {}),
          ...(step.appId ? { appId: step.appId } : {}),
          ...(step.readyPower ? { readyPower: step.readyPower } : {}),
          ...(step.trigger ? { trigger: step.trigger } : {}),
        },
        day,
        ctx,
      );
      success = r.record.success;
      const next = r.state;
      const from = duel.log.length;
      st = { ...st, duel: { ...next, log: next.log.map((e, k) => (k >= from ? { ...e, step: i } : e)) } };
      splitDefense = success && step.action === 'throw';
      note = success ? forceSuccessText(r.record, duel.opponents[duel.target]?.name ?? 'the target') : forceReason(r.record);
    } else if (step.kind === 'defend') {
      // Defend (m9-fix-parry): the opponent's strike against the player's defence, whatever the track (also when the
      // opponent holds the strike: the defence is the answer to it). A parry that holds or better keeps the chain going.
      const after = resolveExchange(duel, ctx, day, { step: i, defend: true });
      const rec = after.log[after.log.length - 1]!;
      const o = rec.defend ?? 'held';
      success = o === 'parried' || o === 'opening' || o === 'riposte';
      held = o === 'held';
      st = { ...st, duel: after };
      const tgt = after.opponents.find((x) => x.id === rec.targetId);
      const plain = exchangeOutcomeText(rec, tgt?.name ?? 'the opponent', tgt?.out === true).text;
      note = `${defendNote(o, duel.a.name, tgt?.name ?? 'the opponent')} (${plain})`;
      splitDefense = false;
    } else if (duel.advantage <= -STRIKE_AT) {
      // The opponent holds the strike when this step comes up (D-199, as Jared confirmed after combat pass 2): their
      // strike is the exchange, the step is NOT REACHED with that reason, and the chain stops.
      const struck = settleEnd(resolveExchange(duel, ctx, day));
      const rec = struck.log[struck.log.length - 1]!;
      const who = struck.opponents.find((o) => o.id === rec.targetId)?.name ?? 'the opponent';
      strikeNote = initiativeNote(who, duel.a.name, rec);
      st = { ...st, duel: struck };
      stopReason = st.duel.end ? 'fightEnded' : 'opponentStrike';
      break;
    } else {
      if (step.kind === 'maneuver') st = { ...st, duel: { ...duel, a: { ...duel.a, pendingManeuver: step.maneuver } } };
      // An aimed strike step (D-171).
      if (step.kind === 'strike' && step.aim) st = { ...st, duel: { ...st.duel, a: { ...st.duel.a, aim: step.aim } } };
      const before = st.duel;
      // A strike step against a minion is a strike roll, not a build-up contest (D-191).
      const target = before.opponents[before.target];
      const forceStrike = step.kind === 'strike' && target?.minion === true;
      const redirect = step.kind === 'redirect';
      const after = resolveExchange(before, ctx, day, { a: bonus, bDefense: defense, step: i, forceStrike, ...(redirect ? { redirect } : {}) });
      const rec = after.log[after.log.length - 1]!;
      const natural1 = rec.rollA?.natural === 'nat1';
      if (redirect && rec.redirect === 'sentBack') success = true;
      else if (rec.kind === 'strike' && rec.striker === 'A') success = !!rec.maneuver || (!!rec.hit && !rec.hit.avoided);
      else success = after.advantage > before.advantage;
      if (natural1) success = false;
      // A strike step's build-up that only holds (the tie band; the track where it was) is not a failure (Jared, D-219):
      // the chain goes on, without the building-pressure bonus. Lost ground, a miss or a natural 1 still stop it.
      held = !success && !natural1 && (step.kind === 'strike' || redirect) && rec.kind === 'buildUp' && after.advantage === before.advantage && !(rec.hit && rec.hit.by === 'B' && !rec.hit.avoided);
      st = { ...st, duel: after };
      // Plain outcome (D-197): a real hit says hits with its location and severity; a build-up gains ground, holds or loses it.
      const tgt = after.opponents.find((o) => o.id === rec.targetId);
      note = exchangeOutcomeText(rec, tgt?.name ?? 'the opponent', tgt?.out === true).text;
      // A redirect says how it went against the intent (sent back, or short of it and how), then the plain outcome.
      if (redirect && rec.redirect) note = rec.redirect === 'sentBack' ? `${redirectNote('sentBack', duel.a.name, tgt?.name ?? 'the shooter')}: ${note}` : `${redirectNote(rec.redirect, duel.a.name, tgt?.name ?? 'the shooter')} (${note})`;
      if (step.kind !== 'maneuver') splitDefense = false;
    }
    st = { ...st, duel: settleEnd(st.duel) };
    results.push({ index: i, step, success, status: success || held ? 'resolved' : 'failed', note: held ? `${note}; the chain goes on` : note });
    if (st.duel.end) {
      stopReason = 'fightEnded';
      break;
    }
    if (!success && !held) {
      stopReason = 'stepFailed';
      break;
    }
    if (st.duel.advantage <= -STRIKE_AT && i < used.length - 1) {
      // The opponent holds the strike and takes it now (D-199): that exchange is resolved and is why the chain stops.
      const struck = settleEnd(resolveExchange(st.duel, ctx, day));
      const rec = struck.log[struck.log.length - 1]!;
      const who = struck.opponents.find((o) => o.id === rec.targetId)?.name ?? 'the opponent';
      strikeNote = initiativeNote(who, duel.a.name, rec);
      st = { ...st, duel: struck };
      stopReason = st.duel.end ? 'fightEnded' : 'opponentStrike';
      break;
    }
    if (held) pressure = 0;
    else if (step.kind !== 'stance') pressure = Math.min(SEQUENCE_CHAIN.pressureMax, pressure + SEQUENCE_CHAIN.pressurePerStep);
  }
  const dropped = used.slice(results.length);
  const why = stopReason === 'stepFailed' ? 'an earlier step failed' : strikeNote ? strikeNote : stopReason === 'opponentStrike' ? 'the opponent seized the strike' : 'the fight ended';
  const lines = [
    ...results.map((r) => stepLine(r.index, r.step, r.status, r.note)),
    ...dropped.map((d, k) => stepLine(results.length + k, d, 'dropped', why)),
    ...truncated.map((d, k) => stepLine(used.length + k, d, 'dropped', `past the sequence cap of ${cap}`)),
  ];
  return { state: st, results, truncated, dropped, stopReason, lines };
}

/** Why the rest of a sequence was not reached: the opponent held the initiative and struck (D-199). */
function initiativeNote(who: string, pc: string, rec: ExchangeRecord): string {
  return `${who} had the initiative and struck first (#${rec.n}: ${rec.hit && !rec.hit.avoided && rec.hit.by === 'B' ? hitText(rec.hit, pc) : rec.maneuver ? `a ${rec.maneuver.kind} maneuver` : 'the strike did not land'})`;
}

/** Step statuses in the log and the narrator's block (D-197). */
export const STEP_STATUS_TEXT = { resolved: 'DONE', failed: 'FAILED', dropped: 'NOT REACHED' } as const;
/** One step's line: "step 2 strike: DONE (hits B1 battle droid 1: moderate wound to the left arm; out of the fight)". */
export const stepLine = (index: number, step: SequenceStep, status: StepResult['status'], detail: string): string => `step ${index + 1} ${stepLabel(step)}: ${STEP_STATUS_TEXT[status]} (${detail})`;

/** What a successful Force step did, in plain words. */
function forceSuccessText(r: ForceActionRecord, target: string): string {
  if (r.kind === 'saberThrow') {
    const hits = (r.saberHits ?? []).filter((h) => h.quality).length;
    return `the saber flies its arc (${hits} of ${(r.saberHits ?? []).length} strikes hit; each is listed) and returns to hand`;
  }
  if (r.kind === 'recall') return 'the saber flies back to hand';
  if (r.kind === 'barrier' || r.kind === 'bubble' || r.kind === 'ready') return forceReason(r).replace(/^succeeds: /, '');
  if (r.kind === 'holdBack') return `the barrier holds ${target} back: an opening`;
  if (r.kind === 'trap') return `${target} is sealed in a protection bubble`;
  if (r.kind === 'mindTrick') return r.stoodDown ? `${target} stands down and leaves the fight` : `${target} hesitates: an opening`;
  if (r.damage) return r.damage.D <= 0 ? `${target} is struck but unharmed (no damage)` : r.damage.severity ? `hits ${target}: ${r.damage.severity} wound to the ${partText(r.damage.part)}` : `hits ${target}: no wound (winded)`;
  return `${target} is thrown off balance: an opening, no injury`;
}

/** A step's name for the log. */
export function stepLabel(step: SequenceStep): string {
  if (step.kind === 'forceAction') return SHIELD_STEP_LABEL[step.action]?.(step) ?? (step.action === 'saberThrow' ? 'saber throw' : step.action === 'recall' ? 'saber recall' : step.action === 'mindTrick' ? 'mind trick' : `Force ${step.action}`);
  if (step.kind === 'maneuver') return `maneuver (${step.maneuver})`;
  if (step.kind === 'tactic') return step.tactic;
  if (step.kind === 'stance') return `stance (${step.stance})`;
  if (step.kind === 'redirect') return 'redirect (send the bolts back)';
  if (step.kind === 'defend') return 'defend (parry)';
  return step.aim ? `strike (aimed at the ${partText(step.aim)})` : 'strike';
}

/** The shield steps' names (D-716). */
const SHIELD_STEP_LABEL: Partial<Record<ForceActionKind, (s: Extract<SequenceStep, { kind: 'forceAction' }>) => string>> = {
  barrier: () => 'raise a Force barrier',
  bubble: () => 'raise a protection bubble',
  holdBack: () => 'barrier on the foe (hold back)',
  trap: () => 'bubble trap',
  ready: (s) => `ready a ${POWER_NAME[s.readyPower ?? 'barrier']} for ${s.trigger && s.trigger !== 'any' ? `a ${THREAT_TEXT[s.trigger]}` : 'any attack'}`,
};

/** The reason for a step whose ability the character does not know (D-210). */
export const UNKNOWN_PREFIX = "you don't know ";

/** Why a step cannot be attempted at all, or null (D-191, D-193). */
function cannotAttempt(step: SequenceStep, duel: DuelState, force: ForceProfile): string | null {
  if (step.kind === 'redirect') return cannotRedirect(duel);
  if (step.kind !== 'forceAction') return null;
  const ability = FORCE_ACTION_ABILITY[step.action];
  if (force.levelOf(step.action) < 1) return `${UNKNOWN_PREFIX}${SKILL_BY_ID.get(ability)?.name ?? ability}`;
  if (step.action === 'saberThrow' && !canThrowSaber(duel.a, force.levelOf(step.action))) return duel.a.saberLost ? 'the saber is on the ground: recall it first' : 'needs a lightsaber in hand, telekinesis 15 and a form 10';
  if (step.action === 'recall' && !duel.a.saberLost) return 'the saber is already in hand';
  // A shield below its strength, or a readied order under 50, is refused with the reason (D-716 C16, E23): no exchange.
  if (step.action === 'barrier' || step.action === 'bubble' || step.action === 'holdBack' || step.action === 'trap' || step.action === 'ready') {
    const why = shieldActionRefusal(step.action, duel.a.defense, step.readyPower ?? 'barrier');
    if (why) return why;
    if (step.action === 'trap' && duel.a.defense?.shield) return 'already holding a shield: drop it first';
  }
  // Out of reach by band (D-721): dropped with the reason, no roll and no load. An area application needs a foe in its area.
  const near = currentTarget(duel);
  if (near?.band !== undefined && !['recall', 'barrier', 'bubble', 'ready'].includes(step.action)) {
    const label = step.appId ? (APPLICATION_BY_ID.get(step.appId)?.name ?? step.appId) : stepLabel(step);
    if (step.appId && AREA_SHAPE[step.appId]) {
      if (!areaFoes(step.appId, near, engaged(duel)).length) return `out of reach: no foe within ${label}'s area (${AREA_SHAPE[step.appId]!.bands.map((b) => BAND_TEXT[b]).join(', ')}${AREA_SHAPE[step.appId]!.shape === 'cone' ? ', in front' : ''})`;
    } else {
      const why = forceReachWhy(step.action, step.appId, near, label);
      if (why) return why;
    }
  }
  // A mind trick on a mind it cannot touch costs nothing (D-194).
  const t = duel.opponents[duel.target];
  if (step.action === 'mindTrick' && t) {
    const traits = t.forceTraits ?? [];
    if (traits.includes('droid')) return "droids can't be mind-tricked";
    if (traits.includes('forceInvisible')) return `${t.name} cannot be touched through the Force`;
    if (traits.includes('mindImmune')) return `${t.name} can't be mind-tricked`;
  }
  return null;
}

/** A blaster shooter firing at the player (engaged, not out; within its weapon's reach and not knocked down, D-721): a redirect's target. */
const isFacingShooter = (o: DuelState['opponents'][number]): boolean => !o.out && !o.engagedElsewhere && BLASTER_WEAPONS.includes(o.weapon) && reachesPlayer(o);

/** A Force throw takes from close or short (D-721): a tag placed there, or one the bands never placed (the place's own furniture). */
export function objectWithinReach(ctx: DuelContext, tag: string): boolean {
  const t = ctx.bandTerrain;
  if (!t) return true;
  const placed = (Object.entries(t) as [Band, readonly string[] | undefined][]).filter(([, ids]) => (ids ?? []).includes(tag)).map(([b]) => b);
  return !placed.length || placed.some((b) => bandIndex(b) <= bandIndex('short'));
}

/**
 * Whether a redirect can be tried, and at whom (m9-fix-deflect, D-583; the duel panel's Deflect back button, D-585). One
 * reading for the typed step and the button. `shooters`: the engaged blaster shooters, the default first (the target when it
 * shoots, else the first engaged one; fights have no distances yet). `reason`: why it cannot be tried, or null. `relevant`:
 * someone in the fight fires a ranged weapon (the button is shown only then).
 */
export interface RedirectOptions {
  shooters: { id: string; name: string }[];
  reason: string | null;
  relevant: boolean;
}

export function redirectOptions(duel: DuelState): RedirectOptions {
  const t = duel.opponents[duel.target];
  // The nearest shooter first (D-721), the target first when it shoots.
  const facing = [...duel.opponents.filter(isFacingShooter)].sort((x, y) => bandIndex(x.band ?? 'engaged') - bandIndex(y.band ?? 'engaged'));
  const ordered = t && isFacingShooter(t) ? [t, ...facing.filter((o) => o.id !== t.id)] : facing;
  const shooters = ordered.map((o) => ({ id: o.id, name: o.name }));
  const relevant = duel.opponents.some((o) => !o.out && RANGED_WEAPONS.includes(o.weapon));
  let reason: string | null = null;
  if (!hasSaber(duel.a) || duel.a.saberLost) reason = 'needs a lightsaber in hand to send the bolts back';
  else if (!shooters.length) {
    const live = duel.opponents.filter((o) => !o.out && !o.engagedElsewhere);
    // Slugs melt on the blade and are never sent back (D-200).
    if (live.some((o) => SLUGTHROWERS.includes(o.weapon))) reason = 'slugs melt on the blade: they cannot be sent back';
    else if (duel.opponents.some((o) => !o.out && o.engagedElsewhere && BLASTER_WEAPONS.includes(o.weapon))) reason = 'no blaster fire at you: the shooters are fighting an ally';
    else reason = 'no blaster fire to send back: no opponent here is shooting a blaster';
  }
  return { shooters, reason, relevant };
}

/** The duel aimed at a blaster shooter for a redirect: the target when it fires a blaster, else the first engaged one. */
function aimAtShooter(duel: DuelState): DuelState {
  const first = redirectOptions(duel).shooters[0];
  const k = first ? duel.opponents.findIndex((o) => o.id === first.id) : -1;
  return k >= 0 && k !== duel.target ? { ...duel, target: k } : duel;
}

/** Why a redirect cannot be tried (m9-fix-deflect), or null: it needs a saber in hand and blaster fire to send back. */
function cannotRedirect(duel: DuelState): string | null {
  return redirectOptions(duel).reason;
}

/**
 * Whether the passive buttons (Next beat, Fight on, Resolve to end) should try a recall first (D-208): the player is
 * unarmed with their own saber on the ground, knows telekinesis, and the Force reaches here.
 */
export function canAutoRecall(duel: DuelState, ctx: DuelContext, force: ForceProfile): boolean {
  return !!duel.a.saberLost && !duel.end && !ctx.forceNegated && force.levelOf('recall') >= 1;
}

export interface PassiveRun {
  state: SequenceState;
  records: ExchangeRecord[];
  beat: BeatReason | null;
  /** Step lines of the automatic recalls ("auto recall: step 1 saber recall: DONE (...)"). */
  lines: string[];
  /** Terrain accidents from the exchanges run (D-185). */
  notes: string[];
}

/**
 * A passive button's run (D-208, combat pass 2 blocker): when the player is unarmed with a recallable saber nearby,
 * the first action is a recall (a Force action, with the opponents' exchange of D-204). A failed recall is retried at
 * the next opportunity: Next beat stops after the attempt (a Force-action beat); Fight on stops after a failed attempt
 * (the next press tries again) and goes on after a good one; Resolve to end retries until the saber is back or the fight
 * ends. Then the exchanges run as before (runUntilBeat). Typed play is unchanged.
 */
export function runPassive(
  s0: SequenceState,
  ctx: DuelContext,
  day: number,
  mode: RunMode,
  objectSizes: Readonly<Record<string, ObjectSize>>,
  force: ForceProfile,
  maxExchanges = 400,
): PassiveRun {
  let st = s0;
  const records: ExchangeRecord[] = [];
  const lines: string[] = [];
  for (let tries = 0; tries < maxExchanges && canAutoRecall(st.duel, ctx, force); tries++) {
    const from = st.duel.log.length;
    const r = runSequence(st, ctx, day, [{ kind: 'forceAction', action: 'recall' }], 1, objectSizes, force);
    st = r.state;
    records.push(...st.duel.log.slice(from));
    lines.push(...r.lines.map((l) => `auto recall: ${l}`));
    if (st.duel.end) return { state: st, records, beat: beatAfter(st.duel), lines, notes: [] };
    if (mode === 'beat' || (mode === 'fightOn' && st.duel.a.saberLost)) return { state: st, records, beat: 'forceAction', lines, notes: [] };
  }
  const run = runUntilBeat(st.duel, ctx, day, mode, maxExchanges);
  return { state: { ...st, duel: run.state }, records: [...records, ...run.records], beat: run.beat ?? (lines.length && !run.records.length ? 'forceAction' : null), lines, notes: run.notes };
}
