// Sith against non-Force fighters (m9-sith-vs-mundane, Jared, 6 Dec 2026). A choke or lightning on someone who is not a Force user is held,
// exchange after exchange, until it is broken or the victim is out (brief 2b): the victim breaks it by breaking the user's concentration
// (Willpower plus a weapon's interrupt value against the user's Force Control), a partner by forcing the user to defend or move, the user by
// letting go (its stopping point, or the Force limit). A jetpack already lit and airborne may ride out a Push or a Pull (brief 2c). A scene
// constraint (the casket rule, brief 3) stops the NPC's reckless blows and lethal Force, and a non-Force fighter can exploit it. Both
// directions: the player's choke on a soldier holds the same way. Every number is data/mundane.config.ts. Pure; the dice continue the duel's
// stream. Every roll names its terms (D-708).
import { CIRCUMSTANCE, EXCHANGE_SECONDS, STRIKE_MIN_MARGIN } from '../data/combat.config';
import { FORCE_BASE_LOAD, FORCE_EFFORT, LIGHTNING_PER_OUTPUT, type ForceEffort } from '../data/health.config';
import {
  AREA_MEANS,
  BLASTER_STOP,
  CONSTRAINT_FORBIDS,
  CONSTRAINT_TEXT,
  CONSTRAINT_WORDS,
  HOLD,
  INTERRUPT_TEXT,
  INTERRUPT_VALUE,
  JETPACK_BURST_WOUND,
  JETPACK_DEFAULT_MODEL,
  JETPACK_MODELS,
  JETPACK_RECOVERY,
  SINGLE_USE_MEANS,
  type ConstraintKind,
  type InterruptMeans,
  type SustainedKind,
} from '../data/mundane.config';
import { RANGED_WEAPONS } from '../data/weapons';
import { combatIntegration, harmByForce, type ForceActionRecord } from './combatForce';
import { damageOf } from './damage';
import { applyForceLoad, forceLoadPerUse, rollCollapse } from './forceMeter';
import { forceBandMod } from './bands';
import { basicRoll, rollLine, type BasicRoll } from './rolls';
import { nextFloat, nextInt, type RngState } from './rng';
import { cannotDuel, engaged, fighterEffectiveLevel, fighterLevelTerms, hasSaber, reachesPlayer, settleEnd, woundHitText, windedText, type DuelContext, type DuelState, type ExchangeRecord, type Fighter, type SideId } from './duel';
import { isDying, isIncapacitated } from './wounds';
import { isMundane, loadOf, mayDrawDeeper, stopAt } from './npcForce';

// ---------------------------------------------------------------- state

/** A Force user's sustained attack on a non-Force fighter (brief 2b). Lives on the duel until it is broken or let go. */
export interface ForceHold {
  kind: SustainedKind;
  holderId: string;
  victimId: string;
  /** The power's strength (its roll's level) and the user's CI: the sustain load reads them. */
  level: number;
  ci: number;
  effort: ForceEffort;
  /** Force Output (lightning's damage). */
  forceOutput: number;
  /** The power's named term ("Force Choke: Telekinesis 62 x practised 0.8"). */
  label: string;
  /** Exchanges held so far (the first is the action that took hold). */
  exchanges: number;
}

/** What a fighter can break a hold with, and how many of a single-use means are left. */
export interface InterruptKit {
  means: readonly InterruptMeans[];
  left?: Partial<Record<InterruptMeans, number>>;
}

/** A jetpack (brief 2c): its model's thrust rating and whether it is lit (a lit pack keeps its wearer airborne). */
export interface Jetpack {
  model: string;
  thrust: number;
  lit: boolean;
}

/** A partner fighting beside a non-Force fighter (brief 2b): attacks the Force user while it holds. */
export interface Partner {
  name: string;
  level: number;
  weapon: Fighter['weapon'];
  means: readonly InterruptMeans[];
}

/** A scene constraint (brief 3): what an NPC Force user must protect, where it came from, and whether it was exploited. */
export interface SceneConstraint {
  npcId: string;
  kind: ConstraintKind;
  what: string;
  source: 'mission' | 'npc' | 'narrator';
  /** Exploited: the NPC broke off to save it (it no longer binds). */
  used?: boolean;
  /** Gone for once (one gambit a fight, as Fett's): a failed try leaves the NPC guarding it; it still binds, but cannot be exploited again. */
  tried?: boolean;
}

/** A hold exchange's record (on the Force record): how it went this exchange. */
export interface HoldEvent {
  kind: SustainedKind;
  /** The exchange of the hold (1 = the action that took hold). */
  exchange: number;
  /** held: kept this exchange; broken by the victim or a partner; let go by the user; ended because the victim is out. */
  result: 'held' | 'broken' | 'released';
  by?: 'victim' | 'partner' | 'holder' | 'constraint';
  means?: InterruptMeans | 'strike';
  /** The hold took the victim out of the fight. */
  fatal?: boolean;
  /** Each partner's attack this exchange and whether it broke the hold. */
  partners?: { name: string; means: InterruptMeans | 'strike'; broke: boolean }[];
  /** The partner's attack and the user's defence; the victim's roll and the user's Force Control; a blaster stopped by the user. */
  partnerRoll?: BasicRoll;
  defenceRoll?: BasicRoll;
  stopRoll?: BasicRoll;
  shotRoll?: BasicRoll;
}

// ---------------------------------------------------------------- who

/** Not a Force user (brief 2), as the NPC policy reads it: one definition (npcForce). A droid counts; its throat does not (no choke hold). */
export { isMundane };

/** The holder's Force Control (the interrupt's opposition): its defences' figure, else its Force resistance. */
export const holderForceControl = (f: Fighter): number => f.defense?.forceControl ?? f.forceResistance ?? 0;

const fighterIn = (s: DuelState, id: string): Fighter | undefined => (s.a.id === id ? s.a : s.opponents.find((o) => o.id === id));
const withFighter = (s: DuelState, f: Fighter): DuelState => (f.id === s.a.id ? { ...s, a: f } : { ...s, opponents: s.opponents.map((o) => (o.id === f.id ? f : o)) });

/** Whether a sustained attack on this victim becomes a hold (brief 2b): a non-Force victim; a choke needs a throat (no droid). */
export function holdsOn(kind: string, victim: Fighter): kind is SustainedKind {
  if (kind !== 'choke' && kind !== 'lightning') return false;
  if (!isMundane(victim)) return false;
  return !(kind === 'choke' && victim.forceTraits?.includes('droid'));
}

/** The hold the action just took (brief 2b): the first exchange of it is the action itself. */
export function startHold(s: DuelState, h: Omit<ForceHold, 'exchanges'>): DuelState {
  return { ...s, hold: { ...h, exchanges: 1 } };
}

// ---------------------------------------------------------------- means

/** The means a fighter has to break a hold now (brief 2b): carried area weapons with uses left, its blaster, a feint, a jetpack burst. */
export function interruptMeans(f: Fighter, kind: SustainedKind, constraint: SceneConstraint | null, holderId: string): InterruptMeans[] {
  const out: InterruptMeans[] = [];
  for (const m of f.interrupts?.means ?? []) if (!SINGLE_USE_MEANS.includes(m) || (f.interrupts?.left?.[m] ?? 0) > 0) if (!out.includes(m)) out.push(m);
  if (RANGED_WEAPONS.includes(f.weapon) && !out.includes('blaster')) out.push('blaster');
  out.push('feint');
  // A jetpack burst while choked (brief 2b): only a choke; any pack, lit or not (the burst is lighting it).
  if (f.jetpack && kind === 'choke') out.push('jetpackBurst');
  if (constraint && !constraint.used && !constraint.tried && constraint.npcId === holderId) out.push('constraint');
  return out;
}

/** The stat a means rolls (brief 2b, 3): Tactics to exploit a constraint, Willpower otherwise. */
const meansStat = (f: Fighter, m: InterruptMeans): { name: string; level: number } => (m === 'constraint' ? { name: 'Tactics', level: f.tactics ?? 0 } : { name: 'Willpower', level: f.willpower });

/** The best means for its roll (stat / 10 + value), a reusable area weapon before a single-use one, never a burst over a feint. */
export function bestMeans(f: Fighter, means: readonly InterruptMeans[]): InterruptMeans {
  const score = (m: InterruptMeans): number => meansStat(f, m).level / 10 + INTERRUPT_VALUE[m] - (SINGLE_USE_MEANS.includes(m) ? 0.01 : 0) - (m === 'jetpackBurst' ? 0.02 : 0);
  return [...means].sort((x, y) => score(y) - score(x))[0] ?? 'feint';
}

/** A partner's attack means: its best area weapon, else its blaster, else a blade or a blow ("strike", +0). */
const partnerMeans = (p: Partner): InterruptMeans | 'strike' => p.means.find((m) => AREA_MEANS.includes(m)) ?? (RANGED_WEAPONS.includes(p.weapon) ? 'blaster' : 'strike');
const meansValue = (m: InterruptMeans | 'strike'): number => (m === 'strike' ? 0 : INTERRUPT_VALUE[m]);
const meansText = (m: InterruptMeans | 'strike'): string => (m === 'strike' ? 'a blade or a blow' : INTERRUPT_TEXT[m]);

/** One use of a single-use means spent. */
function spend(f: Fighter, m: InterruptMeans): Fighter {
  if (!SINGLE_USE_MEANS.includes(m) || !f.interrupts) return f;
  return { ...f, interrupts: { ...f.interrupts, left: { ...(f.interrupts.left ?? {}), [m]: Math.max(0, (f.interrupts.left?.[m] ?? 0) - 1) } } };
}

/**
 * A skilled Force user stops a shot while it holds (brief 2b): from Force Control 50, the better of its blade (saber in hand) and its Force
 * Control against the shooter's level. Null when it cannot try.
 */
function stopShot(rng: RngState, holder: Fighter, shooterLevel: number, shooterName: string): { stopped: boolean; stop: BasicRoll; shot: BasicRoll; rng: RngState } | null {
  const fc = holderForceControl(holder);
  if (fc < BLASTER_STOP.forceControlFrom) return null;
  const blade = hasSaber(holder) && !holder.saberLost ? fighterEffectiveLevel(holder) : 0;
  const useBlade = blade > fc;
  const [stop, r1] = basicRoll(rng, Math.max(blade, fc), [], useBlade ? fighterLevelTerms(holder) : [{ source: 'Force Control (stopping the shot by hand)', value: fc / 10 }]);
  const [shot, r2] = basicRoll(r1, shooterLevel, [], [{ source: `${shooterName}'s shot`, value: shooterLevel / 10 }]);
  return { stopped: stop.total >= shot.total, stop, shot, rng: r2 };
}

// ---------------------------------------------------------------- the hold each exchange

/** The power's sustain load each exchange it is kept (brief 2b): its base load's share at standard effort, through the CI strain. */
export function sustainLoad(h: ForceHold): number {
  const base = FORCE_BASE_LOAD[h.kind === 'choke' ? 'forceChoke' : 'forceLightning'] ?? 0.2;
  return forceLoadPerUse(base * HOLD.loadShare, 'standard', h.level, combatIntegration(h.level, h.ci).strainMult);
}

/**
 * One exchange's harm (brief 2b): a choke takes a share of the victim's Vitality (past it, the throat is wounded); lightning its hit again. A
 * holder fighting to capture (D-262: a choke to unconsciousness, low-power lightning) takes Vitality only, never a wound: the victim is taken
 * when Spent.
 */
export function holdHarm(victim: Fighter, h: ForceHold, rng: RngState, day: number, capture = false): { f: Fighter; damage: NonNullable<ForceActionRecord['damage']>; rng: RngState } {
  const [lo, hi] = HOLD.strengthClamp;
  const D0 = h.kind === 'choke'
    ? victim.maxVitality * HOLD.chokeShare * FORCE_EFFORT[h.effort] * Math.max(lo, Math.min(hi, h.level / HOLD.strengthAt))
    : damageOf({ weapon: 'blasterPistol', quality: 'solid', armor: 'none', saberResistant: false, base: LIGHTNING_PER_OUTPUT * h.forceOutput * FORCE_EFFORT[h.effort] });
  const D = capture ? Math.min(D0, victim.vitality) : D0;
  return harmByForce(victim, D, 0, rng, day, h.kind === 'choke' ? 'forceChoke' : 'forceLightning', h.kind === 'choke' ? 'head' : undefined);
}

/** Why the holder lets go before this exchange, or null (brief 2b; D-724's stopping points for NPCs; the Force limit for the player). */
function letGo(s: DuelState, ctx: DuelContext, h: ForceHold, holder: Fighter, victim: Fighter): string | null {
  if (ctx.forceNegated) return 'the Force cannot be used here';
  if (holder.knockedDown) return `${holder.name} is knocked down`;
  // The victim out of the power's reach (a band moved).
  const band = holder.id === s.a.id ? victim.band : holder.band;
  if (band !== undefined && forceBandMod(h.kind, undefined, band) === null) return `${victim.name} is out of its reach`;
  // Past the Force limit with this exchange's load (the meter's own check).
  const over = applyForceLoad({ p: holder.meters.p, m: holder.meters.m ?? 0, f: holder.meters.f }, holder.caps.f, sustainLoad(h)).overLimit;
  if (holder.npcForce) {
    const k = holder.npcForce;
    if (k.state.spent || k.state.backlashed) return `${holder.name} has no more Force to give it`;
    if (loadOf(holder) >= stopAt(k) && !mayDrawDeeper(k)) return `${holder.name} lets go to keep ${k.pronoun === 'it' ? 'its' : k.pronoun === 'she' ? 'her' : k.pronoun === 'he' ? 'his' : 'their'} reserve (Force load ${(loadOf(holder) * 100).toFixed(0)}%)`;
    if (over && !mayDrawDeeper(k)) return `${holder.name} lets go at the Force limit`;
    return null;
  }
  return over ? `the hold slips: ${holder.name}'s Force load is at the limit` : null;
}

/** A hold's line in words: "Darth Vex holds the choke on Kara (exchange 3): ..." */
const holdName = (k: SustainedKind): string => (k === 'choke' ? 'the choke' : 'the lightning');

/**
 * The hold's exchange (brief 2b), before anything else in the exchange: the user's letting go, the partners' attacks, the victim's attempt,
 * then the harm and the sustain load. Null when there is no hold; `acted` false when it ended before this exchange (the exchange then runs
 * as usual). The held exchange is the whole exchange: neither side strikes.
 */
export function holdTick(s0: DuelState, ctx: DuelContext, day: number): { s: DuelState; notes: string[]; acted: boolean } | null {
  const h = s0.hold;
  if (!h) return null;
  let s = s0;
  const notes: string[] = [];
  const holder0 = fighterIn(s, h.holderId);
  const victim0 = fighterIn(s, h.victimId);
  const clear = (st: DuelState): DuelState => {
    const { hold: _h, interruptChoice: _c, ...rest } = st;
    return rest;
  };
  if (!holder0 || !victim0 || holder0.out || victim0.out || s.end) return { s: clear(s), notes, acted: false };
  let holder: Fighter = holder0;
  let victim: Fighter = victim0;
  const why = letGo(s, ctx, h, holder, victim);
  if (why) {
    notes.push(`hold: ${holder.name} lets ${holdName(h.kind)} on ${victim.name} go (${why})`);
    return { s: clear(s), notes, acted: false };
  }
  let rng = s.rng;
  const holderSide: SideId = holder.id === s.a.id ? 'A' : 'B';
  const constraint = s.constraint ?? null;
  const ev: HoldEvent = { kind: h.kind, exchange: h.exchanges + 1, result: 'held' };
  const lines: string[] = [];
  // 1. The partners (brief 2b): an ally beside the player held, or the victim's group-mates attacking the player who holds; each attacks the
  // user: a hit, a blast or fire in its position forces it to defend or move, and the hold breaks.
  const partners: Partner[] =
    holderSide === 'B'
      ? (victim.partner ? [victim.partner] : [])
      : engaged(s)
          .filter((o) => o.id !== victim.id && !o.out && !o.knockedDown && reachesPlayer(o))
          .map((o) => ({ name: o.name, level: fighterEffectiveLevel(o), weapon: o.weapon, means: interruptMeans(o, h.kind, null, h.holderId).filter((m) => AREA_MEANS.includes(m)) }));
  const tried: NonNullable<HoldEvent['partners']> = [];
  for (const p of partners) {
    const m = partnerMeans(p);
    if (m === 'blaster') {
      const st = stopShot(rng, holder, p.level, p.name);
      if (st) {
        rng = st.rng;
        if (st.stopped) {
          lines.push(`${p.name} fires; ${holder.name} stops the shot without letting go (${rollLine(st.stop)} vs ${rollLine(st.shot)})`);
          tried.push({ name: p.name, means: m, broke: false });
          continue;
        }
      }
    }
    const [atk, r1] = basicRoll(rng, p.level, meansValue(m) ? [{ source: meansText(m), value: meansValue(m) }] : [], [{ source: `${p.name}'s attack`, value: p.level / 10 }]);
    const [def, r2] = basicRoll(r1, fighterEffectiveLevel(holder), [], fighterLevelTerms(holder));
    rng = r2;
    // Only an attack that lands or forces a move breaks it (m9-overnight-followup 1): an area weapon's blast or fire in its position on a
    // won roll; a shot or a blow only when it hits (wins by the strike margin).
    const need = m !== 'strike' && AREA_MEANS.includes(m) ? 0 : STRIKE_MIN_MARGIN;
    if (atk.total - def.total >= need && atk.natural !== 'nat1') {
      ev.result = 'broken';
      ev.by = 'partner';
      ev.means = m;
      ev.partnerRoll = atk;
      ev.defenceRoll = def;
      lines.push(`${p.name} attacks ${holder.name} with ${meansText(m)}: forced to defend, ${holder.name} loses ${holdName(h.kind)} on ${victim.name} (${rollLine(atk)} vs ${rollLine(def)})`);
      tried.push({ name: p.name, means: m, broke: true });
      break;
    }
    lines.push(`${p.name} attacks ${holder.name} with ${meansText(m)} but cannot break ${holdName(h.kind)}${atk.total >= def.total && atk.natural !== 'nat1' ? ': it does not land, and nothing forces a move' : ''} (${rollLine(atk)} vs ${rollLine(def)})`);
    tried.push({ name: p.name, means: m, broke: false });
  }
  if (tried.length) ev.partners = tried;
  // 2. The victim (brief 2b): Willpower plus the means' interrupt value against the user's Force Control; exploiting a constraint is
  // Tactics plus its value (brief 3). The player's choice for this exchange, else the best means.
  if (ev.result === 'held') {
    const avail = interruptMeans(victim, h.kind, constraint, h.holderId);
    const chosen = victim.id === s.a.id && s.interruptChoice && avail.includes(s.interruptChoice) ? s.interruptChoice : bestMeans(victim, avail);
    ev.means = chosen;
    let stopped = false;
    if (chosen === 'blaster') {
      const st = stopShot(rng, holder, fighterEffectiveLevel(victim), victim.name);
      if (st) {
        rng = st.rng;
        if (st.stopped) {
          stopped = true;
          ev.stopRoll = st.stop;
          ev.shotRoll = st.shot;
          ev.defenceRoll = st.stop;
          lines.push(`${victim.name} fires at ${holder.name}, who stops the shot without letting go (${rollLine(st.stop)} vs ${rollLine(st.shot)})`);
        }
      }
    }
    if (!stopped) {
      const stat = meansStat(victim, chosen);
      const fc = holderForceControl(holder);
      const [v, r1] = basicRoll(rng, stat.level, INTERRUPT_VALUE[chosen] ? [{ source: INTERRUPT_TEXT[chosen], value: INTERRUPT_VALUE[chosen] }] : [], [{ source: stat.name, value: stat.level / 10 }]);
      const [c, r2] = basicRoll(r1, fc, [], [{ source: `${holder.name}'s Force Control`, value: fc / 10 }]);
      rng = r2;
      ev.defenceRoll = c;
      const broke = v.total >= c.total && v.natural !== 'nat1';
      lines.push(`${victim.name} tries to break ${holder.name}'s concentration with ${chosen === 'constraint' && constraint ? constraint.what : INTERRUPT_TEXT[chosen]}: ${broke ? 'it breaks' : 'it holds'} (${rollLine(v)} vs ${rollLine(c)})`);
      if (broke) {
        ev.result = 'broken';
        ev.by = chosen === 'constraint' ? 'constraint' : 'victim';
        // The victim's roll is the record's resist roll.
        ev.shotRoll = v;
      } else ev.shotRoll = v;
      // The constraint is one gambit a fight (Fett's): tried and failed, the NPC guards it from now on.
      if (chosen === 'constraint' && !broke && constraint) s = { ...s, constraint: { ...constraint, tried: true } };
    }
    victim = spend(victim, chosen);
    // A jetpack burst while choked (brief 2b): a chance of a minor wound to the victim, win or lose.
    if (chosen === 'jetpackBurst') {
      const [u, r3] = nextFloat(rng);
      rng = r3;
      if (u < JETPACK_BURST_WOUND) {
        const w = { id: `${victim.id}:w${victim.wounds.length + 1}`, part: 'torso' as const, severity: 'minor' as const, W: 3, stabilized: false, healProgress: 0, day, source: 'jetpack burst' };
        victim = { ...victim, wounds: [...victim.wounds, w] };
        lines.push(`the burst slams ${victim.name} into the ground: a minor wound to the torso`);
      }
    }
  }
  // 3. Held: the harm and the user's load. Broken: the user is open (a victim's own break, as a Wave knockdown); a constraint exploited
  // makes the user break off to save what it protects (brief 3).
  let damage: ForceActionRecord['damage'] = null;
  let load = 0;
  let backlash = 0;
  let collapse = false;
  if (ev.result === 'held') {
    const harm = holdHarm(victim, h, rng, day, holder.intent === 'capture');
    rng = harm.rng;
    victim = harm.f;
    damage = harm.damage;
    load = sustainLoad(h);
    const fl = applyForceLoad({ p: holder.meters.p, m: holder.meters.m ?? 0, f: holder.meters.f }, holder.caps.f, load);
    const [col, r4] = rollCollapse(rng, fl.overLimit);
    rng = r4;
    collapse = col;
    backlash = fl.backlashMental;
    holder = { ...holder, meters: { ...holder.meters, f: fl.meters.f, ...(holder.meters.m !== undefined || fl.backlashMental > 0 ? { m: fl.meters.m } : {}) }, out: holder.out || collapse };
    if (isDying(victim.wounds) || isIncapacitated(victim.wounds) || cannotDuel(victim)) victim = { ...victim, out: true };
    if (victim.out) ev.fatal = true;
    lines.push(`${holder.name} holds ${holdName(h.kind)} on ${victim.name} (exchange ${ev.exchange} of it): ${damage.severity ? woundHitText(damage.severity, damage.part, damage.vitalityLost) : windedText(damage.vitalityLost)}${victim.out ? `; ${victim.name} ${h.kind === 'choke' ? 'is choked into unconsciousness' : 'falls under the lightning'}: out of the fight` : ''} (Force load ${load.toFixed(2)})${collapse ? `; ${holder.name} collapses from Force backlash` : ''}`);
  } else if (ev.by === 'victim') {
    holder = { ...holder, knockedDown: true };
    lines.push(`${holder.name} is left open (loses the next attack)`);
  } else if (ev.by === 'constraint' && constraint) {
    holder = { ...holder, out: true, yielded: 'withdrew' };
    lines.push(`${holder.name} breaks off the fight to save ${constraint.what} (${CONSTRAINT_TEXT[constraint.kind]}): out of the fight`);
    s = { ...s, constraint: { ...constraint, used: true } };
  }
  // A broken hold presses a proud fighter (brief 4) and counts as the power blocked (D-724 C5).
  if (ev.result === 'broken' && holder.npcForce) {
    const st = holder.npcForce.state;
    holder = { ...holder, npcForce: { ...holder.npcForce, state: { ...st, pressed: true, blocked: { ...(st.blocked ?? {}), [h.kind]: (st.blocked?.[h.kind] ?? 0) + 1 } } } };
  }
  const [secs, r5] = nextInt(rng, EXCHANGE_SECONDS.min, EXCHANGE_SECONDS.max);
  rng = r5;
  const ci = combatIntegration(h.level, h.ci);
  const userRoll = ev.defenceRoll ?? null;
  const victimRoll = ev.result === 'broken' && ev.by === 'partner' ? (ev.partnerRoll ?? null) : (ev.shotRoll ?? null);
  const record: ForceActionRecord = {
    kind: h.kind,
    abilityId: h.kind === 'choke' ? 'forceChoke' : 'forceLightning',
    side: holderSide,
    user: userRoll,
    resist: victimRoll,
    resistKind: 'interrupt',
    dc: null,
    margin: userRoll && victimRoll ? userRoll.total - victimRoll.total : 0,
    success: ev.result === 'held',
    outcome: ev.result === 'held' ? 'success' : 'interrupted',
    misfire: false,
    load,
    backlashMental: backlash,
    collapse,
    damage,
    ci,
    seconds: secs,
    effUser: h.level,
    effTarget: victim.willpower,
    held: ev,
  };
  const rec: ExchangeRecord = {
    n: s.exchange + 1,
    kind: 'force',
    targetId: holderSide === 'A' ? victim.id : holder.id,
    rollA: holderSide === 'A' ? userRoll : victimRoll,
    rollB: holderSide === 'A' ? victimRoll : userRoll,
    margin: holderSide === 'A' ? record.margin : -record.margin,
    advBefore: s.advantage,
    advAfter: s.advantage,
    striker: null,
    hit: null,
    maneuver: null,
    effA: holderSide === 'A' ? h.level : victim.willpower,
    effB: holderSide === 'A' ? victim.willpower : h.level,
    seconds: secs,
    notes: [`hold: ${lines.join('; ')}`],
    surprise: false,
    force: record,
  };
  s = withFighter(withFighter(s, holder), victim);
  const held = ev.result === 'held' && !victim.out && !holder.out;
  s = { ...s, rng, exchange: s.exchange + 1, seconds: s.seconds + secs, log: [...s.log, rec], spentNow: null };
  // The player's chosen means is for this exchange only (brief 6).
  s = held ? (({ interruptChoice: _c, ...rest }) => ({ ...rest, hold: { ...h, exchanges: h.exchanges + 1 } }))(s) : clear(s);
  if (!held && ev.result === 'held') notes.push(`hold: ${holdName(h.kind)} on ${victim.name} ends: ${victim.out ? `${victim.name} is out` : `${holder.name} is out`}`);
  return { s: settleEnd(s), notes, acted: true };
}

// ---------------------------------------------------------------- the jetpack (brief 2c)

/** A jetpack model from an item's words; the default class when none is named. */
export function jetpackModel(words: string | null | undefined): string {
  for (const [id, m] of Object.entries(JETPACK_MODELS)) if (words && m.words.test(words)) return id;
  return JETPACK_DEFAULT_MODEL;
}
export const jetpackOf = (model: string, lit = false): Jetpack => ({ model, thrust: JETPACK_MODELS[model]?.thrust ?? JETPACK_MODELS[JETPACK_DEFAULT_MODEL]!.thrust, lit });

/** The flying skill (brief 2c): no jetpack skill exists, so the mean of Agility and Tactics. */
export const flyingSkill = (f: Fighter): number => ((f.agility ?? 0) + (f.tactics ?? 0)) / 2;

/** Airborne on a lit pack (brief 2c): the player when lit; an NPC when lit and out of blade reach. */
export const airborne = (f: Fighter, isPlayer: boolean): boolean => f.jetpack?.lit === true && (isPlayer || f.band !== 'engaged');

export interface JetpackRecovery {
  attempted: boolean;
  /** Why no roll: not lit or not airborne, not a skilled flyer, overpowered. */
  why?: string;
  success: boolean;
  roll?: BasicRoll;
  push?: BasicRoll;
}

/**
 * A Push or a Pull on a lit, airborne jetpack (brief 2c): a very skilled flyer rolls d20 + skill / 10 + thrust against d20 + the power / 10.
 * Never against one that overpowers the thrust (power / 10 at least `overpowerBy` above it, or a heavy or all-out Push from a strong user).
 */
export function jetpackRecovery(rng: RngState, f: Fighter, isPlayer: boolean, power: number, effort: ForceEffort, strength: number): [JetpackRecovery, RngState] {
  const jp = f.jetpack;
  if (!jp || !airborne(f, isPlayer)) return [{ attempted: false, success: false, why: 'no lit jetpack in the air' }, rng];
  const skill = flyingSkill(f);
  if (skill < JETPACK_RECOVERY.skillFrom) return [{ attempted: false, success: false, why: `not a skilled enough flyer (Agility and Tactics ${skill.toFixed(0)}, needs ${JETPACK_RECOVERY.skillFrom})` }, rng];
  const strong = (effort === 'heavy' || effort === 'allOut') && strength >= JETPACK_RECOVERY.strongUser;
  if (strong || power / 10 - jp.thrust >= JETPACK_RECOVERY.overpowerBy) return [{ attempted: false, success: false, why: `the Push overpowers the ${JETPACK_MODELS[jp.model]?.name ?? 'jetpack'}'s thrust` }, rng];
  const [roll, r1] = basicRoll(rng, skill, [{ source: `${JETPACK_MODELS[jp.model]?.name ?? 'jetpack'} thrust`, value: jp.thrust }], [{ source: 'flying (Agility and Tactics)', value: skill / 10 }]);
  const [push, r2] = basicRoll(r1, power, [], [{ source: 'the Push', value: power / 10 }]);
  return [{ attempted: true, success: roll.total >= push.total && roll.natural !== 'nat1', roll, push }, r2];
}

// ---------------------------------------------------------------- the scene constraint (brief 3)

/** A constraint's kind from the narrator's words, or null (refused). */
export function constraintKindFromWords(words: string): ConstraintKind | null {
  for (const [re, k] of CONSTRAINT_WORDS) if (re.test(words)) return k;
  return null;
}

/** Whether a constraint binds this NPC now. */
export const boundBy = (s: Pick<DuelState, 'constraint'>, id: string): SceneConstraint | null => (s.constraint && !s.constraint.used && s.constraint.npcId === id ? s.constraint : null);

/** The NPC's Force power a constraint forbids (lethal around what it protects). */
export const constraintForbids = (power: string): boolean => CONSTRAINT_FORBIDS.includes(power);

/**
 * Exploiting the constraint as an action, outside a hold (brief 3): d20 + Tactics / 10 + 6 against d20 + the NPC's Force Control / 10. A
 * success makes it break off to save what it protects (out of the fight); a failure is an opening for it. Its own exchange.
 */
export function exploitConstraint(s0: DuelState, ctx: DuelContext): DuelState {
  void ctx;
  const c = s0.constraint;
  const npc = c ? s0.opponents.find((o) => o.id === c.npcId) : undefined;
  if (!c || c.used || c.tried || !npc || npc.out) return s0;
  const pc = s0.a;
  const tactics = pc.tactics ?? 0;
  const fc = holderForceControl(npc);
  const [v, r1] = basicRoll(s0.rng, tactics, [{ source: INTERRUPT_TEXT.constraint, value: INTERRUPT_VALUE.constraint }], [{ source: 'Tactics', value: tactics / 10 }]);
  const [d, r2] = basicRoll(r1, fc, [], [{ source: `${npc.name}'s Force Control`, value: fc / 10 }]);
  const [secs, r3] = nextInt(r2, EXCHANGE_SECONDS.min, EXCHANGE_SECONDS.max);
  const ok = v.total >= d.total && v.natural !== 'nat1';
  const adv = ok ? s0.advantage : Math.max(-5, s0.advantage - CIRCUMSTANCE.openingAdvantage);
  const line = ok
    ? `constraint: ${pc.name} goes for ${c.what}; ${npc.name} breaks off the fight to save it (${CONSTRAINT_TEXT[c.kind]}) and ${pc.name} gets away: escaped, not won (${rollLine(v)} vs ${rollLine(d)})`
    : `constraint: ${pc.name} goes for ${c.what}, but ${npc.name} keeps it safe, guards it from now on, and the move leaves an opening (${rollLine(v)} vs ${rollLine(d)})`;
  const rec: ExchangeRecord = { n: s0.exchange + 1, kind: 'buildUp', targetId: npc.id, rollA: v, rollB: d, margin: v.total - d.total, advBefore: s0.advantage, advAfter: adv, striker: null, hit: null, maneuver: null, effA: tactics, effB: fc, seconds: secs, notes: [line], surprise: false };
  let s: DuelState = { ...s0, rng: r3, advantage: adv, exchange: s0.exchange + 1, seconds: s0.seconds + secs, log: [...s0.log, rec], spentNow: null, constraint: { ...c, tried: true } };
  if (ok) {
    // The Force user breaks off to protect what it guards and the player gets away (m9-overnight 4.5): escaped, not a win.
    s = withFighter(s, { ...npc, out: true, yielded: 'withdrew' });
    s = { ...s, constraint: { ...c, used: true }, end: { winner: null, reason: 'escaped' } };
    if (s.hold?.holderId === npc.id) {
      const { hold: _h, ...rest } = s;
      s = rest;
    }
  } else if (npc.npcForce) s = withFighter(s, { ...npc, npcForce: { ...npc.npcForce, state: { ...npc.npcForce.state, pressed: true } } });
  return settleEnd(s);
}

/** The constraint line for the panel and the narrator: "Darth Vex must protect the captives (a captive it needs alive)". */
export function constraintLine(s: DuelState): string | null {
  const c = s.constraint;
  if (!c || c.used) return null;
  const npc = s.opponents.find((o) => o.id === c.npcId);
  if (!npc || npc.out) return null;
  return `${npc.name} must protect ${c.what} (${CONSTRAINT_TEXT[c.kind]}): no reckless blows, no lightning or thrown objects near it`;
}

/** The interrupt choices a held player has (brief 6): "thermal detonator +4", with the stat each rolls. */
export function interruptChoices(s: DuelState): { means: InterruptMeans; label: string }[] {
  const h = s.hold;
  if (!h || h.victimId !== s.a.id) return [];
  const holder = fighterIn(s, h.holderId);
  if (!holder) return [];
  return interruptMeans(s.a, h.kind, s.constraint ?? null, h.holderId).map((m) => ({
    means: m,
    label: `${m === 'constraint' && s.constraint ? `go for ${s.constraint.what}` : INTERRUPT_TEXT[m]} ${INTERRUPT_VALUE[m] >= 0 ? '+' : ''}${INTERRUPT_VALUE[m]}${m === 'constraint' ? ' (Tactics)' : ''}${SINGLE_USE_MEANS.includes(m) ? ` (${s.a.interrupts?.left?.[m] ?? 0} left)` : ''}${m === 'jetpackBurst' ? ' (risks a minor wound)' : ''}${m === 'blaster' && holderForceControl(holder) >= BLASTER_STOP.forceControlFrom ? ` (${holder.name} may stop the shot)` : ''}`,
  }));
}
