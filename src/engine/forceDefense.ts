// Force barrier, protection bubble and Force resistance (m9-force-defense, Jared, 4 Dec 2026; D-716; spec/force-techniques.md
// section 5a). Pure: the shields' strengths from the Push technique, the reflex (reaction test, then the hold contest), a raised
// shield wearing down, the bubble trap and the barrier on a foe as contests, Force Breach against a shield, Force resistance from
// Force Control with its aura and immunity, and Force Control's share off the dark side's pull. The duel (duel.ts, combatForce.ts)
// and the story hazards (features/health) call these; every number lives in data/forceDefense.config.ts.
import { HAZARD_BASE, HAZARD_SEVERITY_MULT, WEAPON_BASE, type HazardType, type WeaponKind } from '../data/health.config';
import {
  DARK_PULL,
  HAZARD_POWER_PER_D,
  HAZARD_THREAT,
  RAISED,
  READIED,
  REFLEX,
  REFLEX_TRIGGER,
  REFLEX_VOLLEY_FROM,
  RESISTANCE,
  STOPS,
  THREAT_SPEED,
  THREAT_TEXT,
  TRAP,
  WEAPON_POWER_PER_BASE,
  WEAPON_THREAT,
  type ShieldPower,
  type ThreatKind,
} from '../data/forceDefense.config';
import { addFixedLoad, forceLoadPerUse, forceWithin } from './forceMeter';
import { basicRoll, rollLine, type BasicRoll, type Modifier } from './rolls';
import { nextFloat, type RngState } from './rng';
import { interp } from './interp';
import { ALLY_BARRIER, RELIANCE_BY_LOAD, SITUATION } from '../data/npcForce.config';

// ---------------------------------------------------------------- strengths

/**
 * A shield's strength (the brief's strength terms): the Push technique's strength, less the application's first-use penalty while
 * it is not familiar yet. The penalty is on the d20 scale (-2 at the first use, D-709), so it counts x10 on a strength. 0 when the
 * application is not open.
 */
export function shieldStrength(pushStrength: number, open: boolean, firstUsePenalty = 0): number {
  if (!open || !(pushStrength > 0)) return 0;
  return Math.max(0, pushStrength + 10 * Math.min(0, firstUsePenalty));
}

/** The reflex is automatic from this strength (barrier 25, bubble 50); below, the power can only be raised on purpose. */
export const hasReflex = (power: ShieldPower, strength: number): boolean => strength >= REFLEX.auto[power] - 1e-9;

/**
 * Whether the reflex fires on this threat at all (D-717): always on a Force attack, an explosion, debris, a fall or vacuum; on
 * blaster or slug fire only as a volley (REFLEX_VOLLEY_FROM bolts at once) or from a heavy repeating weapon; never on a blade or
 * blow from the fighter one is crossing blades with, nor on a single thrown object.
 */
export function reflexTriggers(threat: ThreatKind, volley: number, weapon?: WeaponKind): boolean {
  const t = REFLEX_TRIGGER[threat];
  return t === 'always' || (t === 'volley' && (weapon === 'heavy' || volley >= REFLEX_VOLLEY_FROM));
}

/** Whether a shield stops a threat at all (a choke never; falls and vacuum only a bubble). */
export const stops = (power: ShieldPower, threat: ThreatKind): boolean => STOPS[power].includes(threat);

/** An attack's power on the hold contest: a weapon's damage class. */
export const weaponPower = (weapon: WeaponKind): number => WEAPON_BASE[weapon] * WEAPON_POWER_PER_BASE;
/** A hazard's size as power. */
export const hazardPower = (type: HazardType, severity: 1 | 2 | 3): number => HAZARD_BASE[type] * HAZARD_SEVERITY_MULT[severity] * HAZARD_POWER_PER_D;
export const weaponThreat = (weapon: WeaponKind): ThreatKind => WEAPON_THREAT[weapon];
export const hazardThreat = (type: HazardType): ThreatKind | null => HAZARD_THREAT[type];

/** A lightsaber strike, lightning, a heavy weapon or an explosion counts double on a raised shield. */
export function threatWeight(threat: ThreatKind, weapon?: WeaponKind): number {
  return threat === 'saber' || threat === 'lightning' || threat === 'explosion' || weapon === 'heavy' ? RAISED.heavyWeight : 1;
}

/** How many ordinary hits a raised shield takes: barrier 1 + strength / 20, bubble 2 + strength / 15. */
export function raisedCapacity(power: ShieldPower, strength: number): number {
  const h = RAISED.hits[power];
  return h.base + Math.max(0, strength) / h.per;
}

/** The Force load of one reflex attempt (win or lose), with the mastery factor of any Force use. */
export const reflexLoad = (power: ShieldPower, strength: number): number => forceLoadPerUse(REFLEX.load[power], 'standard', strength);
/** The sustained load of a raised shield each exchange (+ on another, ally or foe). */
export const sustainLoad = (power: ShieldPower, strength: number, onOther: boolean): number => forceLoadPerUse(RAISED.sustain[power] + (onOther ? RAISED.onOtherExtra : 0), 'standard', strength);
/** Outside combat a barrier costs nothing from strength 40 (catalog); a bubble always costs. */
export const freeOutsideCombat = (power: ShieldPower, strength: number): boolean => power === 'barrier' && strength >= RAISED.barrierFreeOutsideCombatFrom - 1e-9;

// ---------------------------------------------------------------- the fighter's defense

/** A shield raised on purpose: around the holder ('self'), or a bubble sealing a foe ('trap', the foe's id). */
export interface RaisedShield {
  power: ShieldPower;
  mode: 'self' | 'trap';
  strength: number;
  /** Ordinary hits it can still take. */
  left: number;
  /** Exchanges held so far. */
  exchanges: number;
  targetId?: string;
}

/** A standing order (E23): raise this power, without the reaction test, when this threat comes. */
export interface ReadiedReaction {
  power: ShieldPower;
  trigger: ThreatKind | 'any';
}

/** A fighter's Force defenses (duel.ts Fighter.defense). Absent = none. */
export interface FighterDefense {
  /** Barrier and bubble strength (0 = not open). */
  barrier: number;
  bubble: number;
  forceSense: number;
  /** Force Control: Force resistance (D-192 as amended), the trap's and the hold-back's resistance, immunity. */
  forceControl: number;
  /** The player's Tactics-card toggle: no reflex spending. */
  reflexOff?: boolean;
  shield?: RaisedShield | null;
  readied?: ReadiedReaction | null;
  /** The aura (D19) is up. */
  aura?: boolean;
  /** Immune to mind and status effects (D20). */
  immune?: boolean;
  /** Force Breach strength (a separate technique); absent = none. */
  forceBreach?: number;
  /** Move Object strength (the Force catch against a single thrown object, D-717); absent = none. */
  catchStrength?: number;
  /** The player's Push strength, for Pushing a thrown charge back (m9-overnight-followup 3; an NPC's is its kit's). Absent = none. */
  push?: number;
  /** The exchange of the last reflex attempt: at most one a fighter an exchange (D-717). */
  reflexAt?: number;
  /** Tutaminis strength (the forceAbsorb skill; m9-npc-force A4, E): absorbs lightning and energy attacks. Absent or 0 = none. */
  tutaminis?: number;
  /** Transform the absorbed energy instead of dissipating it (Transform energy open): a bonus on the next Force action (A4). */
  tutaminisTransform?: boolean;
  /** That bonus, carried until the next Force action spends it (A4). */
  charged?: number;
}

/** What a shield did against one attack, with both rolls (D-708: every term named). */
export interface DefenseEvent {
  side: 'A' | 'B';
  fighterId: string;
  power: ShieldPower;
  /** 'ally': an ally beside the player put a barrier over them (m9-npc-force B; `by` names the ally). */
  mode: 'reflex' | 'readied' | 'raised' | 'ally';
  by?: string;
  threat: ThreatKind;
  /** It went up in time (always for a raised shield or a readied one). */
  up: boolean;
  /** It held (the attack absorbed); false = too slow, or torn through. */
  held: boolean;
  reaction: BasicRoll | null;
  dc: number | null;
  shieldRoll: BasicRoll | null;
  attackRoll: BasicRoll | null;
  load: number;
  /** A raised shield spent by this attack. */
  collapsed?: boolean;
  line: string;
}

export const POWER_NAME: Readonly<Record<ShieldPower, string>> = { barrier: 'barrier', bubble: 'bubble' };

// ---------------------------------------------------------------- the two tests

export interface ReactionInput {
  power: ShieldPower;
  strength: number;
  forceSense: number;
  threat: ThreatKind;
  surprised: boolean;
  /** Precognition fired this exchange (and did not avoid the blow): its warning helps. */
  precogWarning: boolean;
}

/**
 * Test 1, reaction (A1): does it go up in time? d20 + strength / 10 + a Force Sense share + precognition's warning - surprise,
 * against the threat's speed (a bubble's is harder). A natural 1 always fails.
 */
export function reactionTest(rng: RngState, i: ReactionInput): [{ roll: BasicRoll; dc: number; up: boolean }, RngState] {
  const mods: Modifier[] = [
    ...(i.forceSense > 0 ? [{ source: 'sensing', value: (i.forceSense * REFLEX.senseShare) / 10 }] : []),
    ...(i.precogWarning ? [{ source: 'precognition warning', value: REFLEX.precogWarning }] : []),
    ...(i.surprised ? [{ source: 'surprised', value: REFLEX.surprisePenalty }] : []),
  ];
  const [roll, r] = basicRoll(rng, i.strength, mods, [{ source: `${POWER_NAME[i.power]} strength`, value: i.strength / 10 }]);
  const dc = THREAT_SPEED[i.threat] + (i.power === 'bubble' ? REFLEX.bubbleDifficulty : 0);
  // A true tie goes to the defender (m9-overnight 2B5); the tolerance keeps a sum of tenths that lands a hair under from reading as a loss.
  return [{ roll, dc, up: roll.natural !== 'nat1' && roll.total >= dc - TIE_EPS }, r];
}

/**
 * Test 2, strength (A2): does it hold? The shield's strength against the attack's power (a Force attack: the attacker's technique
 * strength; a weapon: its damage class; a hazard: its size). Ties hold.
 */
export function holdContest(rng: RngState, power: ShieldPower, strength: number, attackPower: number, attackLabel: string): [{ shield: BasicRoll; attack: BasicRoll; held: boolean }, RngState] {
  const [shield, r1] = basicRoll(rng, strength, [], [{ source: `${POWER_NAME[power]} strength`, value: strength / 10 }]);
  const [attack, r2] = basicRoll(r1, attackPower, [], [{ source: `${attackLabel} power`, value: attackPower / 10 }]);
  return [{ shield, attack, held: shield.total >= attack.total - TIE_EPS }, r2];
}

/** Ties within this go to the defender (m9-overnight 2B5). */
const TIE_EPS = 1e-6;
/**
 * Both sides with their real decimals when a tenth would make them look equal (m9-overnight 2B5; playtest 9b: "too slow (... = 15 vs
 * lightning 15)" was 14.96 against 15).
 */
function close2(a: number, b: number): string {
  return Math.abs(a - b) < 0.1 && Math.abs(a - b) > TIE_EPS ? ` [${a.toFixed(2)} vs ${b.toFixed(2)}]` : Math.abs(a - b) <= TIE_EPS ? ' [a tie: the defender holds]' : '';
}

/** The reflex line (A4): "Reflex barrier: up in time (d20 12 + barrier strength 4.1 + sensing 1 = 17.1 vs lightsaber 13) · held (...)". */
export function defenseLine(name: string, e: Pick<DefenseEvent, 'power' | 'mode' | 'threat' | 'up' | 'held' | 'reaction' | 'dc' | 'shieldRoll' | 'attackRoll' | 'collapsed' | 'by'>): string {
  const what = `${e.mode === 'reflex' ? 'Reflex' : e.mode === 'readied' ? 'Readied' : e.mode === 'ally' ? `${e.by ?? 'An ally'}'s` : 'Raised'} ${POWER_NAME[e.power]}`;
  const vs = THREAT_TEXT[e.threat];
  const first = e.mode === 'raised' ? 'already up' : e.mode === 'ally' ? 'cast over them by an ally' : e.mode === 'readied' ? 'readied for it, up without the reaction test' : e.reaction ? `${e.up ? 'up in time' : 'too slow'} (${rollLine(e.reaction)} vs ${vs} ${e.dc}${e.dc !== null ? close2(e.reaction.total, e.dc) : ''})` : '';
  if (e.mode === 'raised') return `${name}: ${what} ${first}: absorbs the ${vs}${e.collapsed ? '; spent, it collapses' : ''}`;
  if (!e.up) return `${name}: ${what}: ${first}`;
  const second = e.shieldRoll && e.attackRoll ? `${e.held ? 'held' : 'torn through, the attack lands at about half'} (${rollLine(e.shieldRoll)} vs ${rollLine(e.attackRoll)}${close2(e.shieldRoll.total, e.attackRoll.total)})` : e.held ? 'held' : 'torn through';
  return `${name}: ${what}: ${first} · ${second}`;
}

// ---------------------------------------------------------------- one attack arriving

/** The fields a shield reads from its holder (a duel Fighter, or the player out of a fight). */
export interface ShieldHolder {
  name: string;
  defense?: FighterDefense | undefined;
  meters: { f: number };
  caps: { f: number };
}

export interface IncomingAttack {
  side: 'A' | 'B';
  fighterId: string;
  threat: ThreatKind;
  /** The attack's power (weapon class, technique strength or hazard size), and its name on the roll line. */
  power: number;
  label: string;
  weapon?: WeaponKind;
  surprised: boolean;
  precogFired: boolean;
  /** Already acting with the Force this exchange: no reflex (a readied order still fires). */
  actingWithForce: boolean;
  /** Bolts at the holder in this exchange (D-717: the reflex answers a volley, not a single bolt); absent = 1. */
  volley?: number;
  /** The exchange number, for the one-reflex-an-exchange limit (D-717); absent = no limit (a story hazard). */
  exchange?: number;
  /** From the holder's flank or behind (m9-distances, D-721): a barrier faces one way and does not stop it; a bubble does. */
  fromFlank?: boolean;
}

export type ShieldOutcome = 'none' | 'held' | 'tornThrough' | 'tooSlow';

/** Which power the reflex reaches for: the barrier where it stops the threat (an easier reaction), else the bubble. */
export function reflexPower(d: FighterDefense, threat: ThreatKind, fromFlank = false): ShieldPower | null {
  if (!fromFlank && stops('barrier', threat) && hasReflex('barrier', d.barrier)) return 'barrier';
  if (stops('bubble', threat) && hasReflex('bubble', d.bubble)) return 'bubble';
  return null;
}

/**
 * One attack or hazard arriving at a shield holder (A1-A3, B7, C13, E23). In order: a raised shield that stops it absorbs it
 * (no tests) and wears by its weight, collapsing when spent; a readied order for this threat raises its power without the
 * reaction test; else the reflex, when the holder has one, can react (not already acting with the Force), has the Force to spare
 * (the meter within its limit, like precognition) and has not switched it off: it pays its load win or lose, rolls the reaction,
 * then the hold contest. Returns the holder with its meter and shield updated.
 */
export function shieldIncoming<F extends ShieldHolder>(f: F, rng: RngState, x: IncomingAttack): { f: F; rng: RngState; outcome: ShieldOutcome; event: DefenseEvent | null } {
  const d = f.defense;
  if (!d) return { f, rng, outcome: 'none', event: null };
  const sh = d.shield;
  const faces = (p: ShieldPower): boolean => !(x.fromFlank && p === 'barrier');
  if (sh && sh.mode === 'self' && stops(sh.power, x.threat) && sh.left > 0 && faces(sh.power)) {
    const left = sh.left - threatWeight(x.threat, x.weapon);
    const collapsed = left <= 1e-9;
    const e: DefenseEvent = { side: x.side, fighterId: x.fighterId, power: sh.power, mode: 'raised', threat: x.threat, up: true, held: true, reaction: null, dc: null, shieldRoll: null, attackRoll: null, load: 0, ...(collapsed ? { collapsed } : {}), line: '' };
    e.line = defenseLine(f.name, e);
    return { f: { ...f, defense: { ...d, shield: collapsed ? null : { ...sh, left } } }, rng, outcome: 'held', event: e };
  }
  const readied = d.readied && (d.readied.trigger === 'any' || d.readied.trigger === x.threat) && stops(d.readied.power, x.threat) && faces(d.readied.power) ? d.readied : null;
  const reflexBarred = x.actingWithForce || d.reflexOff || !reflexTriggers(x.threat, x.volley ?? 1, x.weapon) || (x.exchange !== undefined && d.reflexAt === x.exchange);
  const power: ShieldPower | null = readied ? readied.power : reflexBarred ? null : reflexPower(d, x.threat, x.fromFlank === true);
  if (!power) return { f, rng, outcome: 'none', event: null };
  const strength = power === 'barrier' ? d.barrier : d.bubble;
  if (!readied && !forceWithin(f.meters.f, f.caps.f, 1.0)) return { f, rng, outcome: 'none', event: null };
  const load = reflexLoad(power, strength);
  let r = rng;
  let reaction: BasicRoll | null = null;
  let dc: number | null = null;
  let up = true;
  if (!readied) {
    let t: { roll: BasicRoll; dc: number; up: boolean };
    [t, r] = reactionTest(r, { power, strength, forceSense: d.forceSense, threat: x.threat, surprised: x.surprised, precogWarning: x.precogFired });
    reaction = t.roll;
    dc = t.dc;
    up = t.up;
  }
  let shieldRoll: BasicRoll | null = null;
  let attackRoll: BasicRoll | null = null;
  let held = false;
  if (up) {
    let h: { shield: BasicRoll; attack: BasicRoll; held: boolean };
    [h, r] = holdContest(r, power, strength, x.power, x.label);
    shieldRoll = h.shield;
    attackRoll = h.attack;
    held = h.held;
  }
  const e: DefenseEvent = { side: x.side, fighterId: x.fighterId, power, mode: readied ? 'readied' : 'reflex', threat: x.threat, up, held, reaction, dc, shieldRoll, attackRoll, load, line: '' };
  e.line = defenseLine(f.name, e);
  const next = { ...f, meters: { ...f.meters, f: addFixedLoad(f.meters.f, load) }, defense: { ...d, ...(readied ? { readied: null } : x.exchange !== undefined ? { reflexAt: x.exchange } : {}) } };
  return { f: next, rng: r, outcome: !up ? 'tooSlow' : held ? 'held' : 'tornThrough', event: e };
}

/** An ally's barrier over the player (m9-npc-force B): the ally's strength, its own Force meter and capacity, its stopping point and reliance. */
export interface AllyBarrierState {
  by: string;
  strength: number;
  f: number;
  cap: number;
  stopAt: number;
  reliance: number;
}

/**
 * An ally beside the player puts a barrier over them (m9-npc-force B: "NPC allies use the same policy and may put a barrier on the player if
 * they know it"): when the player's own shield did not stop a Force attack or a volley the reflex answers, an ally with Barrier, under its
 * stopping point, does by its reliance (falling with its load, raised for the threat), then the hold contest with its strength. The ally
 * pays a reflex barrier's load plus the cost of casting on another. A barrier faces one way: a flanker passes it.
 */
export function allyBarrierIncoming<F extends ShieldHolder & { allyBarrier?: AllyBarrierState }>(r: { f: F; rng: RngState; outcome: ShieldOutcome; event: DefenseEvent | null }, x: IncomingAttack): { f: F; rng: RngState; outcome: ShieldOutcome; event: DefenseEvent | null } {
  const a = r.f.allyBarrier;
  if (r.outcome === 'held' || r.outcome === 'tornThrough' || !a || !(a.strength > 0) || x.fromFlank || !stops('barrier', x.threat) || !reflexTriggers(x.threat, x.volley ?? 1, x.weapon)) return r;
  const load = a.cap > 0 ? a.f / a.cap : 1;
  if (load >= a.stopAt) return r;
  const [u, r1] = nextFloat(r.rng);
  if (u >= Math.min(0.9, a.reliance * interp(RELIANCE_BY_LOAD, load) * SITUATION.situationBoost)) return { ...r, rng: r1 };
  const [h, r2] = holdContest(r1, 'barrier', a.strength, x.power, x.label);
  const cost = reflexLoad('barrier', a.strength) + ALLY_BARRIER.onOtherExtra;
  const e: DefenseEvent = { side: x.side, fighterId: x.fighterId, power: 'barrier', mode: 'ally', by: a.by, threat: x.threat, up: true, held: h.held, reaction: null, dc: null, shieldRoll: h.shield, attackRoll: h.attack, load: cost, line: '' };
  e.line = defenseLine(r.f.name, e);
  return { f: { ...r.f, allyBarrier: { ...a, f: a.f + cost } }, rng: r2, outcome: h.held ? 'held' : 'tornThrough', event: e };
}

/**
 * A raised shield's upkeep at the end of an exchange (B6, C14, C17, D19): its sustained load (and the aura's); held past the
 * Force limit it drops; a very weak bubble holds only one exchange. Returns the note when something dropped.
 */
export function sustainDefense<F extends ShieldHolder>(f: F): { f: F; notes: string[] } {
  const d = f.defense;
  if (!d || (!d.shield && !d.aura)) return { f, notes: [] };
  const notes: string[] = [];
  let meter = f.meters.f;
  let shield = d.shield ?? null;
  let aura = d.aura === true;
  if (shield) {
    meter = addFixedLoad(meter, sustainLoad(shield.power, shield.strength, shield.mode === 'trap'));
    shield = { ...shield, exchanges: shield.exchanges + 1 };
    if (!forceWithin(meter, f.caps.f, 1.0)) {
      notes.push(`${f.name} cannot hold the ${POWER_NAME[shield.power]} past the Force limit: it drops`);
      shield = null;
    } else if (shield.power === 'bubble' && shield.strength < RAISED.bubbleOneExchangeBelow && shield.exchanges >= 1) {
      notes.push(`${f.name}'s bubble is too weak to hold past a moment: it fades`);
      shield = null;
    }
  }
  if (aura) {
    meter = addFixedLoad(meter, RESISTANCE.auraSustain);
    if (!forceWithin(meter, f.caps.f, 1.0)) {
      notes.push(`${f.name} cannot hold the Force resistance aura past the Force limit: it drops`);
      aura = false;
    }
  }
  return { f: { ...f, meters: { ...f.meters, f: meter }, defense: { ...d, shield, aura } }, notes };
}

/** A shield raised on purpose (B6, C14): full capacity. */
export function raiseShield(power: ShieldPower, strength: number, mode: 'self' | 'trap' = 'self', targetId?: string): RaisedShield {
  return { power, mode, strength, left: raisedCapacity(power, strength), exchanges: 0, ...(targetId ? { targetId } : {}) };
}

/** Why a shield action cannot be taken now, or null (the trap's threshold, a standing order's 50). */
export function shieldActionRefusal(kind: 'barrier' | 'bubble' | 'holdBack' | 'trap' | 'ready', d: FighterDefense | undefined, readyPower: ShieldPower = 'barrier'): string | null {
  const barrier = d?.barrier ?? 0;
  const bubble = d?.bubble ?? 0;
  if ((kind === 'barrier' || kind === 'holdBack') && barrier <= 0) return 'needs the Barrier application (Push known)';
  if (kind === 'bubble' && bubble <= 0) return 'needs the Protection Bubble application (Push known, Telekinesis 50)';
  if (kind === 'trap' && bubble < TRAP.minStrength - 1e-9) return `trapping a foe in a bubble needs bubble strength ${TRAP.minStrength} (yours ${bubble.toFixed(1)})`;
  if (kind === 'ready') {
    const s = readyPower === 'barrier' ? barrier : bubble;
    if (s < READIED.minStrength - 1e-9) return `a readied ${POWER_NAME[readyPower]} needs ${POWER_NAME[readyPower]} strength ${READIED.minStrength} (yours ${s.toFixed(1)}): the order is refused`;
  }
  return null;
}

// ---------------------------------------------------------------- a single thrown object (D-717, D-718)

/**
 * The answers to a single large thrown object (a boulder, a crate, a thrown saber): no barrier (D-717). First the better of a
 * lightsaber cut or parry and a dodge; if that fails, a Force catch gets a second chance (D-718).
 */
export type ThrownDefenseKind = 'catch' | 'cut' | 'dodge';
export const THROWN_DEFENSE_TEXT: Readonly<Record<ThrownDefenseKind, string>> = { catch: 'Force catch', cut: 'lightsaber cut or parry', dodge: 'dodge' };

/** What a defender can answer a thrown object with; a level of 0 = not available. */
export interface ThrownDefender {
  /** Move Object strength, when the defender can use the Force now (a Force user, not in a Force-null bubble). */
  catchLevel: number;
  /** The lightsaber form level, when a saber is in hand. */
  cutLevel: number;
  /** Agility. */
  agility: number;
  /** The lightsaber's own named terms on the roll (D-708); absent = "lightsaber form". */
  cutTerms?: Modifier[];
  /** Extra modifiers on the dodge (an object's dodge modifier). */
  dodgeMods?: Modifier[];
  /** Modifiers on the first answer (adapted to the pattern, and the like). */
  mods?: Modifier[];
  /** Already acting with the Force this exchange: no Force catch (D-718). */
  actingWithForce?: boolean;
}

/** The first answer (D-718): the better of a lightsaber cut or parry (saber in hand) and a dodge; the dodge on a tie. */
export function bestThrownDefense(d: ThrownDefender): { kind: 'cut' | 'dodge'; level: number } {
  return d.cutLevel > d.agility + 1e-9 ? { kind: 'cut', level: d.cutLevel } : { kind: 'dodge', level: d.agility };
}

/** The first answer's roll (D-718), its terms named (D-708). */
export function thrownDefenseRoll(rng: RngState, d: ThrownDefender): [{ kind: 'cut' | 'dodge'; roll: BasicRoll }, RngState] {
  const best = bestThrownDefense(d);
  const terms: Modifier[] = best.kind === 'cut' ? (d.cutTerms ?? [{ source: 'lightsaber form', value: best.level / 10 }]) : [{ source: 'Agility', value: best.level / 10 }];
  const mods = [...(best.kind === 'dodge' ? (d.dodgeMods ?? []) : []), ...(d.mods ?? [])];
  const [roll, r] = basicRoll(rng, best.level, mods, terms);
  return [{ kind: best.kind, roll }, r];
}

/** Whether the defender can try the Force catch (D-718): Move Object strength, and not already acting with the Force. */
export const canForceCatch = (d: ThrownDefender): boolean => d.catchLevel > 0 && d.actingWithForce !== true;

/** The second chance (D-718): a Force catch, d20 + Move Object strength / 10, named. Null when the defender can't. */
export function forceCatchRoll(rng: RngState, d: ThrownDefender): [BasicRoll | null, RngState] {
  if (!canForceCatch(d)) return [null, rng];
  return basicRoll(rng, d.catchLevel, [], [{ source: 'Move Object strength', value: d.catchLevel / 10 }]);
}

// ---------------------------------------------------------------- contests on a foe

/** What a foe resists a shield cast on them with: Force Control for a Force user, else Agility. */
export interface ShieldResist {
  name: string;
  forceUser: boolean;
  forceControl: number;
  agility: number;
}

/**
 * A shield cast on a foe (B9 hold back, C16 trap): d20 + strength / 10 (+ the trap's penalty) against d20 + Force Control / 10
 * for a Force user, else Agility / 10. Ties go to the caster.
 */
export function shieldOnFoe(rng: RngState, kind: 'holdBack' | 'trap', strength: number, t: ShieldResist): [{ user: BasicRoll; resist: BasicRoll; success: boolean }, RngState] {
  const power: ShieldPower = kind === 'trap' ? 'bubble' : 'barrier';
  const [user, r1] = basicRoll(rng, strength, kind === 'trap' ? [{ source: 'trapping a foe', value: TRAP.penalty }] : [], [{ source: `${POWER_NAME[power]} strength`, value: strength / 10 }]);
  const lvl = t.forceUser ? t.forceControl : t.agility;
  const [resist, r2] = basicRoll(r1, lvl, [], [{ source: t.forceUser ? 'Force Control' : 'Agility', value: lvl / 10 }]);
  return [{ user, resist, success: user.natural !== 'nat1' && user.total >= resist.total }, r2];
}

/** Force Suppression or Force Breach against a shield (B10, C16): d20 + its strength / 10 vs d20 + the shield's / 10. */
export function breachContest(rng: RngState, breach: number, shield: number): [{ breach: BasicRoll; shield: BasicRoll; broken: boolean }, RngState] {
  const [b, r1] = basicRoll(rng, breach, [], [{ source: 'Force Breach strength', value: breach / 10 }]);
  const [s, r2] = basicRoll(r1, shield, [], [{ source: 'shield strength', value: shield / 10 }]);
  return [{ breach: b, shield: s, broken: b.total > s.total }, r2];
}

// ---------------------------------------------------------------- Force resistance (D18-D22)

/** Force resistance (D18): the character's Force Control, Force users only (D-192); everyone else 0. */
export function forceResistanceFrom(forceControl: number, forceSense: number, minLevel: number): number {
  return Math.max(forceControl, forceSense) >= minLevel ? Math.max(0, forceControl) : 0;
}

/** The aura's bonus on a resistance roll (D19): physical and mental powers alike; d20 points. */
export const auraBonus = (on: boolean | undefined): number => (on ? RESISTANCE.auraBonus : 0);

/** Immunity (D20): from Force Control 90, or 80 for a Sentinel. */
export const immuneAt = (sentinel: boolean): number => (sentinel ? RESISTANCE.immunitySentinelAt : RESISTANCE.immunityAt);
export const isImmune = (forceControl: number, sentinel: boolean): boolean => forceControl >= immuneAt(sentinel) - 1e-9;
/** A mind or status power fails outright against an immune target unless its technique strength is at or above their Force Control. */
export const statusPowerFails = (techniqueStrength: number, targetForceControl: number, immune: boolean): boolean => immune && techniqueStrength < targetForceControl - 1e-9;

/**
 * The dark side's pull (D22): Force Control removes a share of a carried Sith artifact's or a dark place's multiplier above 1
 * (D-329), rising smoothly (smoothstep) from 0 at Force Control 40 to 0.6 at 100.
 */
export function darkPullShare(forceControl: number): number {
  const t = Math.max(0, Math.min(1, (forceControl - DARK_PULL.from) / (DARK_PULL.full - DARK_PULL.from)));
  return DARK_PULL.maxShare * t * t * (3 - 2 * t);
}
export const darkPullMultiplier = (mult: number, forceControl: number): number => (mult <= 1 ? mult : 1 + (mult - 1) * (1 - darkPullShare(forceControl)));

// ---------------------------------------------------------------- story hazards (F24)

/**
 * A story hazard against a character with the reflex (F24): the same two tests. The damage share that lands: 0 held, 0.5 torn
 * through, 1 too slow or no reflex.
 */
export function hazardShield<F extends ShieldHolder>(f: F, rng: RngState, hazard: { type: HazardType; severity: 1 | 2 | 3 }, surprised = false, exchange?: number): { f: F; rng: RngState; share: number; event: DefenseEvent | null } {
  const threat = hazardThreat(hazard.type);
  if (!threat) return { f, rng, share: 1, event: null };
  const r = shieldIncoming(f, rng, { side: 'A', fighterId: 'pc', threat, power: hazardPower(hazard.type, hazard.severity), label: THREAT_TEXT[threat], surprised, precogFired: false, actingWithForce: false, ...(exchange !== undefined ? { exchange } : {}) });
  return { f: r.f, rng: r.rng, share: r.outcome === 'held' ? 0 : r.outcome === 'tornThrough' ? 0.5 : 1, event: r.event };
}

