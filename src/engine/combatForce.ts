// Combat integration and Force actions in a duel (progression-numbers §8, rolls §4, health §2; D-122, D-154), and what
// resists the Force (D-192): one pure contest for every Force use on a target, in combat and out of it. The Force load
// goes through forceMeter.ts. Saber throw and recall (D-193). Pure.
import { SKILL_BY_ID } from '../data/skills';
import { CIRCUMSTANCE, EXCHANGE_SECONDS, EXERTION_PER_EXCHANGE, FIRST_USE_MAX_GAIN, STRIKE_AT } from '../data/combat.config';
import { NIMAN_CI_FACTOR } from '../data/formMatchups';
import { FORCE_BASE_LOAD, LIGHTNING_PER_OUTPUT, FORCE_EFFORT, LOCATION_WEIGHTS, type BodyPart, type ForceEffort } from '../data/health.config';
import {
  BODY_DIFFICULTY,
  DODGE_MOD,
  FORCE_RESISTANCE_SKILLS,
  FORCE_USER_MIN_LEVEL,
  SPECIES_FORCE_TRAITS,
  TRAIT_RESISTANCE,
  LIGHTNING_DIFFICULTY,
  MIND_FORCE_RESIST_SHARE,
  MIND_TRICK_COMBAT,
  OBJECT_DIFFICULTY,
  SABER_THROW,
  type BodySize,
  type ForceGroup,
  type ForceTrait,
} from '../data/forceResistance.config';
import { OBJECT_SIZE_RULES, type ObjectSize, type TerrainTag } from '../data/terrain';
import { APPLICATION_BY_ID, AREA_APPLICATIONS, AREA_COST } from '../data/forceTechniques';
import { traitHazardFactor } from '../data/speciesTraits';
import { applyDamage, damageOf, hazardDamage, rollLocation, severityOf } from './damage';
import { applyForceLoad, forceLoadPerUse, rollCollapse } from './forceMeter';
import { basicRoll, dcForRating, rollLine, type BasicRoll, type Modifier } from './rolls';
import { nextFloat, nextInt, type RngState } from './rng';
import { cannotDuel, currentTarget, damageFighter, inCover, leavesPlace, resolveExchange, minionHitNote, engaged, fighterAgility, fighterEffectiveLevel, fighterLevelTerms, hasSaber, settleEnd, windedText, woundHitText, type DuelContext, type DuelState, type ExchangeRecord, type Fighter, type Hit, type SideId } from './duel';
import { STRIKE_QUALITY, type HitQuality } from '../data/combat.config';
import { barWound, breakOff } from './powerBar';
import { isDying, isIncapacitated, killsWhileDying, takesMinionOut, type Wound } from './wounds';
import { AREA_SEVERITY_AT, BAND_TEXT, HEAVY_PUSH_BOWL, HEAVY_PUSH_IMPACT, PUSH_BANDS, type Band } from '../data/bands.config';
import { areaFoes, bandIndex, bowledMates, forceBandMod, obstacleInPath, pushBands, stepBand } from './bands';
import { allyBarrierIncoming, auraBonus, forceCatchRoll, raiseShield, shieldActionRefusal, shieldIncoming, shieldOnFoe, statusPowerFails, THROWN_DEFENSE_TEXT, thrownDefenseRoll, type DefenseEvent, type ShieldOutcome, type ThrownDefender, type ThrownDefenseKind } from './forceDefense';
import { RAISED, TORN_THROUGH_SHARE, type ShieldPower, type ThreatKind } from '../data/forceDefense.config';
import { TUTAMINIS } from '../data/npcForce.config';
import { NON_FORCE_DODGES } from '../data/mundane.config';
import { holdHarm, holdsOn, jetpackRecovery, startHold, type HoldEvent, type JetpackRecovery } from './forceHold';
import { coverWeightAt, pushMovesImmovable, pushOnCover } from './mandoKit';
import type { CiTrack } from './appliedExperience';

/** The CI tracks as the log names them (m9-npc-force2 item 7g). */
export const CI_TRACK_TEXT: Readonly<Record<CiTrack, string>> = { force: 'vs Force users', other: 'vs others' };

/** A fight's Force shares in words (m9-npc-force3 item 1): "Force Push 34% of actions vs others (counts in full)". */
export function forceShareText(xs: readonly { name: string; track: CiTrack; share: number; factor: number }[]): string {
  // "(counts 79%)", and "(counts in full)" at 30%+ (m9-overnight 1D8).
  return xs.map((x) => `${x.name} ${Math.round(x.share * 100)}% of actions ${CI_TRACK_TEXT[x.track]} (${x.factor >= 1 - 1e-9 ? 'counts in full' : `counts ${Math.round(x.factor * 100)}%`})`).join('; ');
}

/** Integration line = 25 + CI; G = level - line (no penalty when G <= 0). */
export const ciLine = (ci: number): number => 25 + ci;

export interface CombatIntegration {
  effectiveLevel: number;
  strainMult: number;
  misfire: number;
  G: number;
}

/**
 * In combat only (progression-numbers §8): effective level = line + 0.5 G; strain x(1 + 0.015 G), max x2.0;
 * misfire 0.3% x G, max 15%. Fighting in Niman halves the G-based loss, the strain multiplier's excess and the
 * misfire chance (D-122). Reference: Force Push 70, CI 10 -> 52.5, x1.52, 10.5%.
 */
export function combatIntegration(level: number, ci: number, niman = false): CombatIntegration {
  const G = Math.max(0, level - ciLine(ci));
  const k = niman ? NIMAN_CI_FACTOR : 1;
  return {
    effectiveLevel: level - 0.5 * G * k,
    strainMult: Math.min(2, 1 + 0.015 * G * k),
    misfire: Math.min(0.15, 0.003 * G * k),
    G,
  };
}

/**
 * The combat Force actions. The shields (D-716; engine/forceDefense.ts): raise a barrier or a protection bubble around oneself,
 * hold a foe back with a barrier, seal a foe in a bubble (the trap), or ready a reaction (a standing order).
 */
export type ForceActionKind = 'push' | 'pull' | 'choke' | 'lightning' | 'throw' | 'mindTrick' | 'saberThrow' | 'recall' | 'barrier' | 'bubble' | 'holdBack' | 'trap' | 'ready' | NpcOnlyActionKind;
/**
 * Force actions only NPCs take in a duel (m9-npc-force B; engine/npcForce.ts resolves them): Heal Self, the Force resistance aura, closing or
 * breaking contact with Force Speed or a Force leap, and Force Breach on a held shield. Never in the player's action list.
 */
export type NpcOnlyActionKind = 'heal' | 'aura' | 'speed' | 'jump' | 'breach';
export const FORCE_ACTION_KINDS: readonly ForceActionKind[] = ['push', 'pull', 'choke', 'lightning', 'throw', 'mindTrick', 'saberThrow', 'recall', 'barrier', 'bubble', 'holdBack', 'trap', 'ready'];
/** The shield actions (D-716). */
export const SHIELD_ACTIONS: readonly ForceActionKind[] = ['barrier', 'bubble', 'holdBack', 'trap', 'ready'];
export const isShieldAction = (k: ForceActionKind): boolean => SHIELD_ACTIONS.includes(k);
/**
 * The skill each combat Force action rolls (the saber throw and the recall are telekinesis applications, D-193; the shields are Push
 * applications whose skill is Force Barrier, D-716).
 */
export const FORCE_ACTION_ABILITY: Record<ForceActionKind, string> = { push: 'forcePush', pull: 'telekinesis', choke: 'forceChoke', lightning: 'forceLightning', throw: 'telekinesis', mindTrick: 'mindTrick', saberThrow: 'telekinesis', recall: 'telekinesis', barrier: 'forceBarrier', bubble: 'forceBarrier', holdBack: 'forceBarrier', trap: 'forceBarrier', ready: 'forceBarrier', heal: 'forceHealSelf', aura: 'forceControl', speed: 'forceSpeed', jump: 'forceJump', breach: 'forceBreach' };
/** The resolution group of each combat Force action (D-192). The shields resolve in their own branch (D-716). */
export const FORCE_ACTION_GROUP: Record<ForceActionKind, ForceGroup> = { push: 'avoidable', pull: 'avoidable', choke: 'grip', lightning: 'avoidable', throw: 'avoidable', mindTrick: 'mind', saberThrow: 'avoidable', recall: 'object', barrier: 'unopposed', bubble: 'unopposed', holdBack: 'unopposed', trap: 'unopposed', ready: 'unopposed', heal: 'unopposed', aura: 'unopposed', speed: 'unopposed', jump: 'unopposed', breach: 'unopposed' };
/** The shield power each shield action uses. */
const SHIELD_OF: Partial<Record<ForceActionKind, ShieldPower>> = { barrier: 'barrier', bubble: 'bubble', holdBack: 'barrier', trap: 'bubble' };
/** The load of raising each shield (its first round; health §2's scale, a Push 0.15; invented). */
const SHIELD_RAISE_LOAD: Partial<Record<ForceActionKind, number>> = { barrier: 0.2, bubble: 0.5, holdBack: 0.2 + RAISED.onOtherExtra, trap: 0.5 + RAISED.onOtherExtra, ready: 0.1 };

// ---------------------------------------------------------------- the contest (D-192)

/** Why a Force use failed, as the engine decided it (the narrator explains failures only with these; D-192). */
export type ForceOutcome = 'success' | 'outOfRange' | 'skillTooLow' | 'natural1' | 'dodged' | 'cover' | 'forceResisted' | 'willResisted' | 'deflected' | 'immune' | 'forceInvisible' | 'negated' | 'forceImmune' | 'shielded' | 'shieldResisted' | 'caught' | 'cut' | 'absorbed' | 'interrupted' | 'coverHeld' | 'coverShoved' | 'immovable';
export const FORCE_OUTCOME_TEXT: Record<ForceOutcome, string> = {
  success: 'succeeds',
  outOfRange: 'fails: out of reach (the target is too far away for it)',
  skillTooLow: 'fails: the roll fell short of the difficulty (the skill was not enough this time)',
  natural1: 'fails: a natural 1 (a slip of focus)',
  dodged: 'fails: the target saw it coming and dodged',
  cover: 'fails: the target is behind cover, which blocks it',
  forceResisted: 'fails: the target resisted it with their own Force',
  willResisted: "fails: the target's will held (Willpower contest)",
  deflected: "fails: the target's lightsaber caught and absorbed it",
  immune: 'fails: the target has no mind it can touch (immune)',
  forceInvisible: 'fails: the target cannot be touched through the Force',
  negated: 'fails: the Force cannot be used here (a Force-null bubble)',
  forceImmune: "fails: the target's mastered Force resistance makes them immune (the technique's strength is under their Force Control)",
  shielded: "fails: the target's Force barrier caught it",
  shieldResisted: 'fails: the target held against it',
  caught: 'fails: the target caught it with the Force and stopped it in the air',
  cut: "fails: the target cut it apart or parried it with the lightsaber",
  absorbed: "fails: the target absorbed it with Tutaminis",
  interrupted: "fails: the hold was broken (the user's concentration broke)",
  coverHeld: 'fails: the Push meets the cover first, too heavy for it to move',
  coverShoved: 'fails: the Push shoves the light cover aside, and the target behind it is untouched',
  immovable: 'fails: the target is too heavy to Push',
};

/** What a Force use reads from its target. Null target = an object or the user's own saber. */
export interface ForceTarget {
  name: string;
  willpower: number;
  agility: number;
  /** 0 for anyone who is not a Force user (D-192: nothing else resists the Force). */
  forceResistance: number;
  traits: readonly ForceTrait[];
  bodySize: BodySize;
  inCover: boolean;
  /** Not surprised and can see it coming (only then can the target dodge). */
  canReact: boolean;
  /** Effective lightsaber form level when holding a saber (deflects lightning), else 0. */
  saberLevel: number;
  /** Immune to mind and status effects (D-716 D20), with the Force Control a power's strength must reach. Absent = not immune. */
  immune?: { forceControl: number };
  /** The Force resistance aura's bonus on the target's resistance rolls (D-716 D19), d20 points; absent = none. */
  aura?: number;
  /** Move Object strength for a Force catch of a thrown object (D-717); absent or 0 = none. */
  catchLevel?: number;
  /** The saber form level's named terms, for the cut or parry roll (D-708); absent = one term. */
  saberTerms?: Modifier[];
}

export interface ForceContestInput {
  kind: ForceActionKind;
  group: ForceGroup;
  /** The user's effective ability level and roll modifiers. */
  level: number;
  modifiers: readonly Modifier[];
  /** The level as named terms (m9-adaptation A1); absent = one "level" term. */
  levelTerms?: readonly Modifier[];
  target: ForceTarget | null;
  objectSize?: ObjectSize;
  /** A Force-null bubble (ysalamiri). */
  negated: boolean;
  /** Extra defense for the target (sequence adaptation). */
  targetDefense?: number;
  /**
   * The target's barrier or bubble against a Push or lightning (D-717): tried first, once the attack is made (past its
   * difficulty and any cover); Force resistance and the rest apply only to what gets through. Returns the shield's outcome.
   */
  barrier?: (rng: RngState) => [ShieldOutcome, RngState];
  /** A shield already raised and facing the attack (D-717): it meets the attack first, with no roll. Else the barrier comes last. */
  shieldUp?: boolean;
  /**
   * The target's Tutaminis against lightning (m9-overnight 1B3): tried after resistance and a saber's catch, before a reflex barrier.
   * Absorbed stops it; reduced lets it on to the barrier.
   */
  tutaminis?: (rng: RngState) => ['absorbed' | 'reduced' | 'none', RngState];
}

export interface ForceContestResult {
  user: BasicRoll | null;
  /** The target's roll: Willpower, Force resistance, a dodge or a saber deflection; null when nothing was rolled. */
  resist: BasicRoll | null;
  resistKind: 'willpower' | 'forceResistance' | 'dodge' | 'saber' | 'catch' | 'cut' | 'interrupt' | null;
  /** A thrown object's second chance (D-718): the Force catch roll, when the first answer failed and the target could try it. */
  catchRoll?: BasicRoll;
  /** The difficulty that applied (DC), or null for a pure contest. */
  dc: number | null;
  margin: number;
  success: boolean;
  outcome: ForceOutcome;
}

/** The difficulty of a Force use (DC), or null for the mind group's pure Willpower contest. */
export function forceDifficulty(kind: ForceActionKind, group: ForceGroup, target: ForceTarget | null, objectSize: ObjectSize | undefined): number | null {
  if (group === 'mind') return null;
  if (kind === 'lightning') return dcForRating(LIGHTNING_DIFFICULTY);
  if (kind === 'saberThrow') return dcForRating(SABER_THROW.controlDifficulty);
  if (kind === 'recall') return dcForRating(SABER_THROW.recallDifficulty);
  if (kind === 'throw' || group === 'object') return dcForRating(OBJECT_DIFFICULTY[objectSize ?? 'small']);
  return dcForRating(BODY_DIFFICULTY[target?.bodySize ?? 'humanoid']);
}

/**
 * One Force use on a target (D-192). Almost nothing resists the Force: a Force-null bubble stops it; a target outside the
 * Force cannot be touched by it except through a thrown object or lightning (D-447); a mind ability is a Willpower contest (a Force user adds
 * a share of their Force resistance; a droid or a lore-immune species cannot be affected); a grip or a Push on a Force
 * user is a Force resistance contest; an avoidable manifestation (Push, lightning, a thrown object) is dodged only by a
 * target that can react, and cover blocks lightning and thrown objects; a lightsaber catches lightning. Everything
 * else is only the difficulty.
 */
export function forceContest(rng0: RngState, i: ForceContestInput): [ForceContestResult, RngState] {
  const none = (outcome: ForceOutcome): [ForceContestResult, RngState] => [{ user: null, resist: null, resistKind: null, dc: null, margin: 0, success: false, outcome }, rng0];
  const t = i.target;
  if (i.negated) return none('negated');
  // Outside the Force (D-192, D-447): only a thrown object or lightning reaches the target (SW_Force_Powers_Part2b F7:
  // lightning, with its variants such as Electric Judgment, and Force Net were the only powers known to affect the Vong).
  if (t?.traits.includes('forceInvisible') && i.kind !== 'throw' && i.kind !== 'saberThrow' && i.kind !== 'lightning') return none('forceInvisible');
  if (i.group === 'mind' && t && (t.traits.includes('mindImmune') || t.traits.includes('droid'))) return none('immune');
  // Mastered Force resistance (D-716 D20): a mind or status power fails outright unless its strength reaches the target's Force Control.
  if (i.group === 'mind' && t?.immune && statusPowerFails(i.level, t.immune.forceControl, true)) return none('forceImmune');
  const [user, rngAfterUser] = basicRoll(rng0, i.level, i.modifiers, i.levelTerms);
  let rng = rngAfterUser;
  const base = forceDifficulty(i.kind, i.group, t, i.objectSize);
  // A species' own resistance (D-473): the mind group for the mind-resistant, everything but a thrown object for the Force-resistant.
  const touches = t && i.group !== 'object' && i.group !== 'unopposed' && i.kind !== 'throw' && i.kind !== 'saberThrow' && i.kind !== 'recall';
  const trait = touches && (t.traits.includes('forceResistant') || (i.group === 'mind' && t.traits.includes('mindResistant'))) ? TRAIT_RESISTANCE : 0;
  const dc = base === null ? null : base + trait;
  const done = (outcome: ForceOutcome, resist: BasicRoll | null, resistKind: ForceContestResult['resistKind']): [ForceContestResult, RngState] => {
    const against = Math.max(dc ?? -Infinity, resist?.total ?? -Infinity);
    return [{ user, resist, resistKind, dc, margin: user.total - (Number.isFinite(against) ? against : 0), success: outcome === 'success', outcome }, rng];
  };
  if (user.natural === 'nat1') return done('natural1', null, null);
  if (dc !== null && user.total < dc) return done('skillTooLow', null, null);
  if (!t || i.group === 'object' || i.group === 'unopposed') return done('success', null, null);
  const defense: Modifier[] = [...(i.targetDefense ? [{ source: 'adapted to the pattern', value: i.targetDefense }] : []), ...(trait ? [{ source: 'species resistance', value: trait }] : [])];
  // The Force resistance aura (D-716 D19): on resisting physical and mental powers (not on a dodge or a saber's catch).
  const aura: Modifier[] = t.aura ? [{ source: 'Force resistance aura', value: t.aura }] : [];
  let resist: BasicRoll;
  if (i.group === 'mind') {
    const fr = t.forceResistance > 0 ? [{ source: 'Force resistance', value: (t.forceResistance * MIND_FORCE_RESIST_SHARE) / 10 }] : [];
    [resist, rng] = basicRoll(rng, t.willpower, [...fr, ...defense, ...aura], named('Willpower', t.willpower));
    return done(user.total >= resist.total ? 'success' : 'willResisted', resist, 'willpower');
  }
  if (i.group === 'grip') {
    if (t.forceResistance <= 0) return done('success', null, null);
    [resist, rng] = basicRoll(rng, t.forceResistance, [...defense, ...aura], named('Force Control', t.forceResistance));
    return done(user.total >= resist.total ? 'success' : 'forceResisted', resist, 'forceResistance');
  }
  // Avoidable: cover blocks lightning and thrown objects; a saber catches lightning; a Force user counters; else a dodge.
  if (t.inCover && (i.kind === 'lightning' || i.kind === 'throw')) return done('cover', null, null);
  // The defences in order, stopping at the first that stops it (m9-overnight 1B3; playtests 9 and 9b logged "resisted with the Force" and then
  // "Reflex barrier: torn through"): a shield already raised meets it first (no roll); then Force resistance, a saber's catch of lightning,
  // Tutaminis, and last the reflex (or readied) barrier, rolled only for an attack that got through everything else.
  const shieldable = i.barrier && (i.kind === 'push' || i.kind === 'pull' || i.kind === 'lightning');
  if (shieldable && i.shieldUp) {
    let o: ShieldOutcome;
    [o, rng] = i.barrier!(rng);
    if (o === 'held') return done('shielded', null, null);
  }
  const through = (resist0: BasicRoll | null, kind0: ForceContestResult['resistKind']): [ForceContestResult, RngState] => {
    if (i.kind === 'lightning' && i.tutaminis) {
      let t: 'absorbed' | 'reduced' | 'none';
      [t, rng] = i.tutaminis(rng);
      if (t === 'absorbed') return done('absorbed', resist0, kind0);
    }
    if (shieldable && !i.shieldUp) {
      let o: ShieldOutcome;
      [o, rng] = i.barrier!(rng);
      if (o === 'held') return done('shielded', resist0, kind0);
    }
    return done('success', resist0, kind0);
  };
  // A single thrown object (D-717, D-718): no barrier and no Force resistance. First the better of a lightsaber cut or parry and
  // a dodge; if that fails, a Force catch (Move Object strength) gets a second chance.
  if (i.kind === 'throw') {
    if (!t.canReact) return done('success', null, null);
    const td: ThrownDefender = { catchLevel: t.catchLevel ?? 0, cutLevel: t.saberLevel, agility: t.agility, ...(t.saberTerms ? { cutTerms: t.saberTerms } : {}), dodgeMods: [{ source: 'dodging', value: DODGE_MOD['telekinesis'] ?? 0 }], mods: defense };
    let th: { kind: ThrownDefenseKind; roll: BasicRoll };
    [th, rng] = thrownDefenseRoll(rng, td);
    if (user.total < th.roll.total) return done(THROWN_OUTCOME[th.kind], th.roll, th.kind);
    let c: BasicRoll | null;
    [c, rng] = forceCatchRoll(rng, td);
    if (!c) return done('success', th.roll, th.kind);
    const [r0, r1] = done(c.total > user.total ? 'caught' : 'success', th.roll, th.kind);
    return [{ ...r0, catchRoll: c }, r1];
  }
  // Force resistance first (Force Control), then a lightsaber's catch of lightning.
  let held: [BasicRoll, ForceContestResult['resistKind']] | null = null;
  if (t.forceResistance > 0) {
    [resist, rng] = basicRoll(rng, t.forceResistance, [...defense, ...aura], named('Force Control', t.forceResistance));
    if (user.total < resist.total) return done('forceResisted', resist, 'forceResistance');
    held = [resist, 'forceResistance'];
  }
  if (i.kind === 'lightning' && t.saberLevel > 0 && t.canReact) {
    [resist, rng] = basicRoll(rng, t.saberLevel, defense, t.saberTerms ?? named('lightsaber form', t.saberLevel));
    if (user.total < resist.total) return done('deflected', resist, 'saber');
    held = [resist, 'saber'];
  }
  if (held) return through(held[0], held[1]);
  // No resistance without the Force (m9-sith-vs-mundane 2): a non-Force target avoids a Push, a Pull or lightning only by cover and range,
  // never by a roll; it still dodges a thrown object (above).
  if (!NON_FORCE_DODGES.includes(i.kind)) return through(null, null);
  if (!t.canReact) return through(null, null);
  [resist, rng] = basicRoll(rng, t.agility, [{ source: 'dodging', value: DODGE_MOD[i.kind === 'push' || i.kind === 'pull' ? 'forcePush' : i.kind === 'lightning' ? 'forceLightning' : i.kind] ?? 0 }, ...defense], named('Agility', t.agility));
  return user.total >= resist.total ? through(resist, 'dodge') : done('dodged', resist, 'dodge');
}

/** A resisting level as one named term (m9-playtest8b item 1): the stat it is, never a bare "level". */
const named = (source: string, level: number): Modifier[] => [{ source, value: level / 10 }];

/** A thrown-object defence's failure outcome for the user (D-717). */
const THROWN_OUTCOME: Readonly<Record<ThrownDefenseKind, ForceOutcome>> = { catch: 'caught', cut: 'cut', dodge: 'dodged' };

/** Force resistance (D-192 as amended by D-716): Force users only, their Force Control; 0 for everyone else. */
export function forceResistanceOf(levelOf: (id: string) => number): number {
  if (Math.max(levelOf('forceControl'), levelOf('forceSense')) < FORCE_USER_MIN_LEVEL) return 0;
  return Math.max(...FORCE_RESISTANCE_SKILLS.map(levelOf));
}

/**
 * A Force action's target as the CI tracks read it (m9-npc-force2 item 7a): a Force user (Force resistance, D-192: Force Control or Sense
 * 5+; or an NPC Force kit), and its best defence against the action: its Force resistance, its barrier, or its own strength in the same
 * power (the relevant discipline as its kit carries it).
 */
export function ciTargetOf(f: Fighter, kind: ForceActionKind): { forceUser: boolean; defence: number } {
  const own = f.npcForce?.powers[kind as keyof NonNullable<Fighter['npcForce']>['powers']]?.level ?? 0;
  return { forceUser: (f.forceResistance ?? 0) > 0 || !!f.npcForce, defence: Math.max(f.forceResistance ?? 0, f.defense?.barrier ?? 0, own) };
}

/** Force traits of an entity species (D-192, config). */
export const speciesForceTraits = (speciesId: string | null | undefined): readonly ForceTrait[] => (speciesId ? (SPECIES_FORCE_TRAITS[speciesId] ?? []) : []);
/**
 * A character's Force traits (D-453): the species', less the outside-the-Force trait for a per-character exception (Onimi),
 * with any other trait this one figure lacks or has against its species (D-473).
 */
export const characterForceTraits = (speciesId: string | null | undefined, insideForce = false, own?: { without?: readonly ForceTrait[]; with?: readonly ForceTrait[] }): readonly ForceTrait[] => {
  const out = speciesForceTraits(speciesId).filter((t) => !(insideForce && t === 'forceInvisible') && !own?.without?.includes(t));
  return [...out, ...(own?.with ?? []).filter((t) => !out.includes(t))];
};

/** A duel fighter as a Force target (D-192). */
export function forceTargetOf(f: Fighter, s: DuelState, ctx: DuelContext, attacker: SideId): ForceTarget {
  return {
    name: f.name,
    willpower: f.willpower,
    agility: fighterAgility(f),
    forceResistance: f.forceResistance ?? 0,
    traits: f.forceTraits ?? [],
    bodySize: f.bodySize ?? 'humanoid',
    // Cover by band (D-721): an opponent shooting from a band with unbroken cover; the player with cover at hand.
    inCover: inCover(f, f.id === s.a.id, ctx, s),
    canReact: s.surprise !== attacker && !f.out,
    saberLevel: hasSaber(f) ? fighterEffectiveLevel(f) : 0,
    ...(hasSaber(f) ? { saberTerms: fighterLevelTerms(f) } : {}),
    ...(f.defense?.catchStrength && !ctx.forceNegated ? { catchLevel: f.defense.catchStrength } : {}),
    ...(f.defense?.immune ? { immune: { forceControl: f.defense.forceControl } } : {}),
    ...(f.defense?.aura ? { aura: auraBonus(true) } : {}),
  };
}

// ---------------------------------------------------------------- Force actions in a duel

export interface ForceActionInput {
  side: SideId;
  kind: ForceActionKind;
  /** The ability's level and CI. */
  level: number;
  ci: number;
  /**
   * CI by the action's target (m9-npc-force2 item 7b): the player's track against this target and its CI, read once the target is known
   * (an area application may move it). Absent = `ci` as given, unnamed (NPCs: one value for both tracks).
   */
  ciFor?: (target: Fighter) => { ci: number; track: CiTrack };
  effort: ForceEffort;
  /** Force Output level (Lightning damage). */
  forceOutput: number;
  /** Thrown object size (throw). */
  objectSize?: ObjectSize;
  /** The terrain tag of the thrown object (throw), so the narrator names it (issue 19: "a heavy stone" in a fight of fallen timber). */
  objectTag?: string;
  /** The application used (D-709; m9-playtest8 item 3: "Force Wave" is a Push application): its use count and first-use fade. */
  appId?: string;
  /** Extra modifier on the user's roll (sequence chain bonuses). */
  bonus?: number;
  /** Extra defense for the target (sequence adaptation). */
  targetDefense?: number;
  angerChanneling?: boolean;
  /**
   * A pattern's first use counts as surprise for its opening (D-146): a successful Push or Choke then puts the user at
   * least at the strike. Applied here, before the record is written, so the card and the track agree (pass 1 issue 16).
   */
  firstUse?: boolean;
  /** The level's named term (D-708, D-709): "Push: Telekinesis 62 x practised 0.8"; absent = "level". */
  levelLabel?: string;
  /** An application's first-use penalty on the roll (D-709), negative; absent = none. */
  appPenalty?: number;
  /** A readied reaction (D-716 E23): the power and the threat it answers. */
  readyPower?: ShieldPower;
  trigger?: ThreatKind | 'any';
}

/** One minion struck by a thrown saber (D-193). */
export interface SaberThrowHit {
  targetId: string;
  roll: BasicRoll;
  defense: BasicRoll;
  margin: number;
  quality: HitQuality | null;
  cutDown: boolean;
  /** The victim's first answer to the thrown blade (D-718): a lightsaber cut or parry, or a dodge. */
  answer?: ThrownDefenseKind;
  /** The Force catch's second-chance roll, when the first answer failed (D-718), and whether it caught the blade. */
  catchRoll?: BasicRoll;
  caught?: boolean;
}

export interface ForceActionRecord {
  /** The terrain tag of a thrown object (throw). */
  objectTag?: string;
  /** The application used, when named (m9-playtest8 item 3); absent = the action's own. */
  appId?: string;
  kind: ForceActionKind;
  abilityId: string;
  side: SideId;
  user: BasicRoll | null;
  resist: BasicRoll | null;
  resistKind: ForceContestResult['resistKind'];
  /** A thrown object's Force catch, the second chance (D-718). */
  catchRoll?: BasicRoll;
  dc: number | null;
  margin: number;
  success: boolean;
  /** The engine's reason (D-192): success, or why it failed. Misfire and collapse are separate. */
  outcome: ForceOutcome;
  misfire: boolean;
  load: number;
  backlashMental: number;
  collapse: boolean;
  /** vitalityLost: what the hit took off Vitality (m9-playtest8b item 5: the hit line says it; absent on older records). */
  damage: { D: number; W: number; part: string; severity: string | null; vitalityLost?: number } | null;
  ci: CombatIntegration;
  /** The player's CI track this action used (m9-npc-force2 item 7): its target's; absent for NPCs (one value). */
  ciTrack?: CiTrack;
  seconds: number;
  /** Effective levels of user and target (combat XP gap). */
  effUser: number;
  effTarget: number;
  /** Saber throw (D-193): the strikes in the arc, and whether the saber was dropped. */
  saberHits?: SaberThrowHit[];
  saberDropped?: boolean;
  /** A heavy Push's thrown foe bowled into its group-mates (D-723): each one's impact, or how it held (null damage). */
  bowled?: { targetId: string; damage: ForceActionRecord['damage']; held: string | null }[];
  /**
   * A strong Push's throw (m9-overnight 1A2): the bands it moved the foe (or the player), what it struck, and whether it lies knocked down
   * (loses its next attack). The narration must tell all of it.
   */
  thrown?: { from: string; to: string; landedOn: string | null; down: boolean };
  /** A mind trick took a minion out of the fight (it stands down). */
  stoodDown?: boolean;
  /** The target's Force barrier or bubble against it (D-716): its rolls and result. */
  defense?: DefenseEvent[];
  /** An area application's reach (ruling 7b): each engaged foe's own roll and what it took; absent for a single target. */
  areaHits?: AreaHit[];
  /** The target's Tutaminis against lightning (m9-npc-force A4, E): both rolls, absorbed or let through reduced, and the load it cost. */
  tutaminis?: TutaminisEvent;
  /** An NPC's action (m9-npc-force F): why it chose this, its load after (a fraction of capacity), and an emergency use past its stopping point. */
  npc?: { why: string; loadAfter: number; emergency?: boolean; deeper?: boolean; closer?: boolean };
  /** A hold on a non-Force fighter (m9-sith-vs-mundane 2b): taken by this action (exchange 1) or kept, broken or let go in this exchange. */
  held?: HoldEvent;
  /** A lit jetpack against this Push or Pull (m9-sith-vs-mundane 2c): the attempt and how it went, or why there was none. */
  jetpack?: JetpackRecovery;
}

/** Tutaminis against an energy attack (A4, E): the strength roll against the attack's power. */
export interface TutaminisEvent {
  roll: BasicRoll;
  attack: BasicRoll;
  outcome: 'absorbed' | 'reduced';
  load: number;
  transformed?: boolean;
}

/** One foe an area application reached (ruling 7b): its resistance or dodge (null for the current target, rolled above), and the harm. */
export interface AreaHit {
  targetId: string;
  roll: BasicRoll | null;
  success: boolean;
  outcome: ForceOutcome;
  damage: ForceActionRecord['damage'];
}

/**
 * A foe harmed by the Force (ruling 7b): D off Vitality with `bypass` of it to a wound, as a thrown object's or Lightning's hit on the
 * target (the same rules: the power bar, a minion out when Spent or badly wounded).
 */
export function harmByForce(victim: Fighter, D: number, bypass: number, rng0: RngState, day: number, abilityId: string, at?: BodyPart): { f: Fighter; damage: NonNullable<ForceActionRecord['damage']>; rng: RngState } {
  // A fixed place (a choke's throat, m9-sith-vs-mundane) rolls no location.
  const [part, rng] = at ? [at, rng0] : rollLocation(rng0, LOCATION_WEIGHTS);
  const dmg = applyDamage(victim.vitality, D, bypass);
  const sev = severityOf(dmg.W);
  let f: Fighter = { ...victim, vitality: dmg.vitality, out: victim.out || (victim.minion && dmg.vitality <= 0) };
  let W = dmg.W;
  let severity: string | null = sev;
  if (sev) {
    const w: Wound = { id: `${victim.id}:w${victim.wounds.length + 1}`, part, severity: sev, W: dmg.W, stabilized: false, healProgress: 0, day, source: `force:${abilityId}` };
    const held = victim.aboveBar ? barWound(victim, w) : { wound: w, breaksOff: false };
    if (held.wound) f = { ...f, wounds: [...victim.wounds, held.wound], dead: victim.dead || killsWhileDying(victim.wounds, held.wound), out: f.out || (victim.minion && takesMinionOut(sev)) };
    if (held.breaksOff) f = breakOff(f);
    W = held.wound?.W ?? 0;
    severity = held.wound?.severity ?? null;
  }
  if (isDying(f.wounds) || isIncapacitated(f.wounds) || cannotDuel(f)) f = { ...f, out: true };
  return { f, damage: { D, W, part, severity, vitalityLost: victim.vitality - dmg.vitality }, rng };
}

/** The plain reason line for a Force record (the narrator explains a failure only with this; D-192). */
export function forceReason(r: ForceActionRecord): string {
  if (r.misfire) return 'misfires: combat pressure broke the concentration (combat integration)';
  if (r.collapse) return 'collapses from Force backlash: over the Force limit';
  if (r.kind === 'recall') return r.success ? 'the saber flies back to hand' : `the recall ${FORCE_OUTCOME_TEXT[r.outcome].replace(/^fails: /, 'fails: ')}`;
  if (r.success && SHIELD_SUCCESS_TEXT[r.kind]) return SHIELD_SUCCESS_TEXT[r.kind]!;
  if (r.kind === 'saberThrow' && r.success) return r.saberDropped ? 'the saber flies but is wrenched from its arc and drops nearby' : 'the saber flies its arc and returns to hand';
  if (r.kind === 'saberThrow' && r.saberDropped) return `${FORCE_OUTCOME_TEXT[r.outcome]}; the saber drops nearby (unarmed until recalled)`;
  const backlash = r.backlashMental > 0 ? ' (over the Force limit: backlash strain)' : '';
  return `${FORCE_OUTCOME_TEXT[r.outcome]}${backlash}`;
}

/** What a shield action did, in plain words (D-716). */
const SHIELD_SUCCESS_TEXT: Partial<Record<ForceActionKind, string>> = {
  barrier: 'succeeds: a Force barrier goes up (held while defending; any attack drops it)',
  bubble: 'succeeds: a protection bubble closes around the user (held while still; any attack or move drops it)',
  holdBack: 'succeeds: a barrier cast on the foe holds them back (an opening)',
  trap: 'succeeds: the foe is sealed in a protection bubble (their attacks stay inside with them)',
  ready: 'succeeds: a reaction is readied (the shield goes up without the reaction test when that attack comes)',
};

/**
 * A shield action's own resolution (D-716): refused below its strength (the sequence refuses it first, with the reason); the
 * hold-back and the trap are contests against the target's Force Control (a Force user) or Agility; raising one's own shield
 * or readying a reaction needs no roll.
 */
function shieldActionContest(rng: RngState, input: ForceActionInput, user: Fighter, target: Fighter, ctx: DuelContext): [ForceContestResult, RngState] {
  const base = { user: null, resist: null, resistKind: null, dc: null, margin: 0 } as const;
  if (ctx.forceNegated) return [{ ...base, success: false, outcome: 'negated' }, rng];
  if (shieldActionRefusal(input.kind as 'barrier', user.defense, input.readyPower) || (input.kind === 'trap' && input.side !== 'A')) return [{ ...base, success: false, outcome: 'skillTooLow' }, rng];
  if (input.kind !== 'holdBack' && input.kind !== 'trap') return [{ ...base, success: true, outcome: 'success' }, rng];
  const strength = input.kind === 'trap' ? user.defense!.bubble : user.defense!.barrier;
  const forceUser = (target.forceResistance ?? 0) > 0;
  const [c, r] = shieldOnFoe(rng, input.kind, strength, { name: target.name, forceUser, forceControl: target.defense?.forceControl ?? target.forceResistance ?? 0, agility: fighterAgility(target) });
  return [{ user: c.user, resist: c.resist, resistKind: forceUser ? 'forceResistance' : 'dodge', dc: null, margin: c.user.total - c.resist.total, success: c.success, outcome: c.success ? 'success' : c.user.natural === 'nat1' ? 'natural1' : 'shieldResisted' }, r];
}

/**
 * The threat a Force attack is to a shield (D-716 as amended by D-717): Push and lightning. A thrown object or a thrown saber is
 * met by a catch, a cut or a dodge instead.
 */
const FORCE_THREAT: Partial<Record<ForceActionKind, ThreatKind>> = { push: 'push', pull: 'push', lightning: 'lightning' };

/** What a fighter can answer a single thrown object with (D-717): a Force catch, a lightsaber cut or parry, or a dodge. */
export function thrownDefenderOf(f: Fighter, ctx: DuelContext): ThrownDefender {
  return {
    catchLevel: ctx.forceNegated ? 0 : (f.defense?.catchStrength ?? 0),
    cutLevel: hasSaber(f) ? fighterEffectiveLevel(f) : 0,
    ...(hasSaber(f) ? { cutTerms: fighterLevelTerms(f) } : {}),
    agility: fighterAgility(f),
    dodgeMods: [{ source: 'dodging', value: DODGE_MOD['saberThrow'] ?? 0 }],
  };
}

/** Unarmed after dropping the saber (D-193): Agility, no form, until a recall. */
function dropSaber(f: Fighter): Fighter {
  if (f.saberLost || !hasSaber(f)) return f;
  return { ...f, saberLost: { weapon: f.weapon, skillId: f.skillId, level: f.level, form: f.form }, weapon: 'unarmed', skillId: 'agility', level: f.agility, form: null };
}
function recoverSaber(f: Fighter): Fighter {
  if (!f.saberLost) return f;
  const l = f.saberLost;
  return { ...f, weapon: l.weapon, skillId: l.skillId, level: l.level, form: l.form, saberLost: null };
}

function qualityOf(margin: number): HitQuality | null {
  for (const [min, q] of STRIKE_QUALITY) if (margin >= min) return q;
  return null;
}

/**
 * One Force action as an exchange (rolls §4 as amended by D-192): the contest above with the effective (CI) level.
 * Push and Choke on a success give an opening (+2 advantage); Lightning does 0.4 x Force Output x effort damage; a thrown
 * object does hazard-table damage by its size; a mind trick makes a minion stand down or gives an opening; a saber throw
 * strikes up to 3 minions in its arc (or one duelist); a recall brings a dropped saber back. The Force load uses health
 * §2 through forceMeter.ts (backlash over 1.0; a collapse is incapacitation for 1-3 hours).
 */
export function resolveForceAction(s0: DuelState, input: ForceActionInput, day: number, ctx: DuelContext = { sparring: null, situations: [], footing: 0, dyingRiskStakes: false }): { state: DuelState; record: ForceActionRecord } {
  const r = forceActionOnly(s0, input, day, ctx);
  // No free turns (Jared, after combat pass 1; D-204): while the player uses the Force the opponents act, one exchange in
  // which the player only defends (unarmed after a dropped saber, with Agility). It takes no time of its own.
  if (input.side !== 'A' || r.state.end || !currentTarget(r.state)) return r;
  return { state: resolveExchange(r.state, ctx, day, { duringForce: true }), record: r.record };
}

/** The Force action alone, with no opponents' exchange after it: the player's (resolveForceAction adds that exchange) or an NPC's (npcForce.ts). */
export function forceActionOnly(s0: DuelState, input: ForceActionInput, day: number, ctx: DuelContext): { state: DuelState; record: ForceActionRecord } {
  let s = s0;
  const user = input.side === 'A' ? s.a : currentTarget(s)!;
  const target0 = input.side === 'A' ? currentTarget(s)! : s.a;
  // An area application (ruling 7b; shapes and reach by band, D-721): the foes in its cone, all round, or along its chain.
  const areaRule = input.side === 'A' && input.appId ? AREA_APPLICATIONS[input.appId] : undefined;
  const areaList = areaRule && !ctx.forceNegated ? areaFoes(input.appId!, target0, engaged(s)) : [];
  // It aims at the foes it reaches: the target when in the area, else the nearest in it.
  const target = areaList.length && !areaList.some((f) => f.id === target0.id) ? areaList[0]! : target0;
  if (target.id !== target0.id) s = { ...s, target: s.opponents.findIndex((o) => o.id === target.id) };
  // Reach by band (D-721): out of reach the action fails before any roll or load; at medium a Push, a grip or a throw takes -2. Bands are
  // distances from the player: the target's for the player's action, the NPC's own for an NPC's on the player (m9-npc-force).
  const distBand = input.side === 'A' ? target.band : user.band;
  const reachMod = distBand !== undefined && !SELF_ACTIONS.has(input.kind) ? forceBandMod(input.kind, input.appId, distBand) : 0;
  // Energy taken in by Tutaminis and transformed (A4): a bonus on the user's next Force action, spent by it.
  const charge = user.defense?.charged ?? 0;
  const outOfReach = reachMod === null;
  const niman = user.form === 'niman';
  const tci = input.ciFor ? input.ciFor(target) : null;
  const ci = combatIntegration(input.level, tci ? tci.ci : input.ci, niman);
  // The term names the track used (item 7g): "combat integration (vs Force users)".
  // Every CI term names its track (m9-overnight 1D7; Vorn's read "- combat integration 0.4"): the player's from its track, an NPC's (one CI
  // value by rank) from what its target is, a Force user or not.
  const ciTerm = `combat integration (${CI_TRACK_TEXT[tci ? tci.track : ciTargetOf(target, input.kind).forceUser ? 'force' : 'other']})`;
  const abilityId = FORCE_ACTION_ABILITY[input.kind];
  const group = FORCE_ACTION_GROUP[input.kind];
  const shieldKind = isShieldAction(input.kind);
  const baseLoad =
    shieldKind ? (SHIELD_RAISE_LOAD[input.kind] ?? 0.2) : input.kind === 'throw' && input.objectSize ? OBJECT_SIZE_RULES[input.objectSize].forceLoad : input.kind === 'saberThrow' ? SABER_THROW.baseLoad : input.kind === 'recall' ? SABER_THROW.recallLoad : input.kind === 'mindTrick' ? MIND_TRICK_COMBAT.baseLoad : (FORCE_BASE_LOAD[abilityId] ?? 0.2);
  // Against more than one foe in its area it reaches them all, and its cost grows with them.
  const area = areaRule && areaList.length > 1 && !outOfReach ? { rule: areaRule, foes: areaList } : null;
  const areaMult = area ? 1 + AREA_COST.perFoe * (Math.min(AREA_COST.maxFoes, area.foes.length) - 1) : 1;
  // No Force flows inside a Force-null bubble: no load, no roll (D-192); none out of reach either (D-721).
  const load = ctx.forceNegated || outOfReach ? 0 : forceLoadPerUse(baseLoad, input.effort, input.level, ci.strainMult) * areaMult;
  const fl = applyForceLoad({ p: user.meters.p, m: user.meters.m ?? 0, f: user.meters.f }, user.caps.f, load, input.angerChanneling ?? false);
  const [collapse, rngAfterCollapse] = rollCollapse(s.rng, fl.overLimit);
  let rng = rngAfterCollapse;
  const [mf, r1] = nextFloat(rng);
  rng = r1;
  const misfire = !ctx.forceNegated && !outOfReach && mf < ci.misfire;
  const isRecall = input.kind === 'recall';
  const tgt = isRecall ? null : forceTargetOf(target, s, ctx, input.side);
  let contest: ForceContestResult = { user: null, resist: null, resistKind: null, dc: null, margin: 0, success: false, outcome: 'skillTooLow' };
  // The target's Force barrier or bubble against a Push or lightning (D-716, D-717): raised, readied, or the reflex, tried
  // inside the contest before Force resistance.
  const defenseEvents: DefenseEvent[] = [];
  let shieldOut = 'none' as ShieldOutcome;
  let shieldedTarget = null as Fighter | null;
  // Tutaminis inside the contest (m9-overnight 1B3): after resistance and a saber's catch, before the reflex barrier.
  let tutPre = null as ReturnType<typeof tutaminisAbsorb> | null;
  const tutHook: ForceContestInput['tutaminis'] =
    input.kind === 'lightning' && (target.defense?.tutaminis ?? 0) > 0
      ? (r0) => {
          const t = tutaminisAbsorb(target, ci.effectiveLevel, r0, ctx.forceNegated === true);
          tutPre = t;
          return [t.event ? t.event.outcome : 'none', t.rng];
        }
      : undefined;
  const threat = FORCE_THREAT[input.kind];
  const barrier: ForceContestInput['barrier'] | undefined =
    threat && (target.defense || target.allyBarrier) && ctx.sparring === null && !ctx.forceNegated
      ? (r0) => {
          const attack = { side: input.side === 'A' ? ('B' as const) : ('A' as const), fighterId: target.id, threat, power: ci.effectiveLevel, label: input.kind === 'lightning' ? 'Lightning' : 'Push', surprised: !(tgt?.canReact ?? true), precogFired: false, actingWithForce: false, exchange: s.exchange };
          // An ally beside the player may put a barrier over them when their own did not stop it (m9-npc-force B). After Tutaminis, on the
          // target as Tutaminis left it (its load).
          const sh = allyBarrierIncoming(shieldIncoming(tutPre?.f ?? target, r0, attack), attack);
          shieldedTarget = sh.f;
          shieldOut = sh.outcome;
          if (sh.event) defenseEvents.push(sh.event);
          return [sh.outcome, sh.rng];
        }
      : undefined;
  // Cover against a Push (m9-mandalorian-kit 1, D-738; COVER_PUSH): the Push meets the cover before the person behind it, its power (level x
  // effort) against the cover's weight. Stopped by heavy or rooted cover it cannot move; light cover under the drive power shoved aside;
  // otherwise driven into the person (a lighter throw below). A Basilisk war droid is too heavy to Push directly, as rooted cover. Both ways.
  const coverWeight = input.kind === 'push' && !area && tgt?.inCover && target.coverBand !== undefined && ctx.bandTerrain ? coverWeightAt(ctx.bandTerrain, s.coverBroken, target.coverBand) : null;
  const onCover = coverWeight ? pushOnCover(input.level, input.effort, coverWeight) : null;
  const immovable = (input.kind === 'push' || input.kind === 'pull') && target.immovable === true && !pushMovesImmovable(input.level, input.effort);
  if (outOfReach) contest = { ...contest, outcome: 'outOfRange' };
  else if (!misfire && !collapse && onCover && onCover.result !== 'driven') contest = { ...contest, outcome: onCover.result === 'stopped' ? 'coverHeld' : 'coverShoved' };
  else if (!misfire && !collapse && immovable) contest = { ...contest, outcome: 'immovable' };
  else if (!misfire && !collapse && shieldKind) [contest, rng] = shieldActionContest(rng, input, user, target, ctx);
  else if (!misfire && !collapse) {
    // The saber throw's first roll is control: difficulty only (its strikes are rolled per target below).
    const asObject = input.kind === 'saberThrow' || isRecall;
    [contest, rng] = forceContest(rng, {
      kind: input.kind,
      group: asObject ? 'object' : group,
      level: ci.effectiveLevel,
      // The skill and the combat-integration cut, named (m9-adaptation A1).
      levelTerms: [{ source: input.levelLabel ?? 'level', value: input.level / 10 }, ...(ci.effectiveLevel !== input.level ? [{ source: ciTerm, value: (ci.effectiveLevel - input.level) / 10 }] : [])],
      modifiers: [...(input.bonus ? [{ source: 'sequence chain', value: input.bonus }] : []), ...(input.appPenalty ? [{ source: 'first uses of the application', value: input.appPenalty }] : []), ...(reachMod ? [{ source: BAND_TEXT[distBand!], value: reachMod }] : []), ...(charge ? [{ source: 'transformed energy (Tutaminis)', value: charge }] : [])],
      target: asObject ? null : tgt,
      ...(input.objectSize ? { objectSize: input.objectSize } : {}),
      negated: ctx.forceNegated === true,
      ...(input.targetDefense ? { targetDefense: input.targetDefense } : {}),
      ...(barrier && !asObject ? { barrier, ...(target.defense?.shield && target.defense.shield.mode === 'self' ? { shieldUp: true } : {}) } : {}),
      ...(tutHook && !asObject ? { tutaminis: tutHook } : {}),
    });
  }
  let success = contest.success;
  const tornShare = shieldOut === 'tornThrough' ? TORN_THROUGH_SHARE : 1;
  // Backlash mental load goes onto the user's mental meter (health §2 via forceMeter.ts; D-194).
  let updatedUser: Fighter = { ...(user.bound && (input.kind === 'push' || input.kind === 'pull') ? (({ bound: _b, ...rest }) => rest)(user) : user), meters: { ...user.meters, f: fl.meters.f, p: user.meters.p + EXERTION_PER_EXCHANGE, ...(user.meters.m !== undefined || fl.backlashMental > 0 ? { m: fl.meters.m } : {}) }, out: user.out || collapse, ...(charge && user.defense && !outOfReach && !ctx.forceNegated ? { defense: { ...user.defense, charged: 0 } } : {}) };
  const tutaminis: TutaminisEvent | null = tutPre ? (tutPre as NonNullable<typeof tutPre>).event : null;
  let updatedTarget: Fighter = shieldedTarget ?? (tutPre ? (tutPre as NonNullable<typeof tutPre>).f : target);
  let damage: ForceActionRecord['damage'] = null;
  // A strong Push's landing (D-722): knocked down, and the obstacle it struck, if any.
  let landedHard = false;
  let landedOn: TerrainTag | null = null;
  let thrownBands: { from: string; to: string } | null = null;
  // The group-mates it bowled into (D-723): each knocked down and harmed, or how it held.
  const bowled: { id: string; damage: NonNullable<ForceActionRecord['damage']> | null; held: string | null }[] = [];
  let advantage = s.advantage;
  const dir = input.side === 'A' ? 1 : -1;
  const extraRecords: ExchangeRecord[] = [];
  let saberHits: SaberThrowHit[] | undefined;
  let saberDropped = false;
  let stoodDown = false;
  let jetpack: JetpackRecovery | null = null;
  // A choke or lightning on a non-Force fighter takes hold (m9-sith-vs-mundane 2b): set below once the action has landed.
  let holdNow: HoldEvent | null = null;
  if (shieldKind) {
    if (success) {
      const d = updatedUser.defense!;
      const power = SHIELD_OF[input.kind];
      if (input.kind === 'ready') updatedUser = { ...updatedUser, defense: { ...d, readied: { power: input.readyPower ?? 'barrier', trigger: input.trigger ?? 'any' } } };
      else if (input.kind === 'holdBack') advantage = Math.max(-5, Math.min(5, advantage + dir * CIRCUMSTANCE.openingAdvantage));
      else if (input.kind === 'trap') updatedUser = { ...updatedUser, defense: { ...d, shield: raiseShield('bubble', d.bubble, 'trap', target.id) } };
      else if (power) updatedUser = { ...updatedUser, defense: { ...d, shield: raiseShield(power, power === 'barrier' ? d.barrier : d.bubble) } };
    }
  } else if (isRecall) {
    if (success) updatedUser = recoverSaber(updatedUser);
  } else if (input.kind === 'saberThrow') {
    if (!success && !misfire && !collapse && contest.outcome !== 'negated') {
      saberDropped = true;
    } else if (success) {
      // The arc (D-193): up to maxTargets engaged minions, the current target first; a duelist alone gets one strike.
      const opps = input.side === 'A' ? engaged(s).filter((o) => o.band === undefined || forceBandMod('saberThrow', undefined, o.band) !== null) : [s.a];
      const minionArc = target.minion ? [target, ...opps.filter((o) => o.id !== target.id && o.minion)].slice(0, SABER_THROW.maxTargets) : [target];
      saberHits = [];
      const formLevel = fighterEffectiveLevel(user);
      for (const victim of minionArc) {
        let roll: BasicRoll;
        [roll, rng] = basicRoll(rng, formLevel, [], fighterLevelTerms(user));
        // A thrown saber is a single thrown object (D-717, D-718): no barrier. The victim's first answer is the better of a
        // lightsaber cut or parry (the form level) and a dodge (Agility); if the blade still gets through, a Force catch (Move
        // Object strength against the thrower's control roll) gets a second chance, and a catch wrenches it from its arc: it drops.
        const td = thrownDefenderOf(victim, ctx);
        let th: { kind: ThrownDefenseKind; roll: BasicRoll };
        [th, rng] = thrownDefenseRoll(rng, td);
        const defense = th.roll;
        let margin = roll.total - defense.total;
        let catchRoll: BasicRoll | null = null;
        let caught = false;
        if (Math.round(margin) >= (victim.minion ? SABER_THROW.hitMargin : 4) && contest.user) {
          [catchRoll, rng] = forceCatchRoll(rng, td);
          if (catchRoll && catchRoll.total > contest.user.total) {
            if (SABER_THROW.interruptDropsSaber) saberDropped = true;
            margin = Math.min(margin, -1);
            caught = true;
          }
        }
        const hitBand = Math.round(margin) >= (victim.minion ? SABER_THROW.hitMargin : 4);
        const quality = qualityOf(Math.round(margin));
        const hitIt = hitBand && quality !== null && !saberDropped;
        const after0 = victim;
        let after = after0;
        let hit: ExchangeRecord['hit'] = null;
        if (hitIt) {
          const d = damageFighter(after0, quality!, Math.round(margin), user.weapon, ctx, rng, day, victim.wounds.length + 1, ctx.sparring === 'trainingSaber' || user.weapon === 'trainingSaber');
          rng = d.rng;
          after = d.f;
          hit = { by: input.side, ...d.hit, avoided: false };
        }
        if (isDying(after.wounds) || isIncapacitated(after.wounds) || cannotDuel(after)) after = { ...after, out: true };
        saberHits.push({ targetId: victim.id, roll, defense, margin, quality: hitIt ? quality : null, cutDown: hitIt && after.out, answer: th.kind, ...(catchRoll ? { catchRoll, caught } : {}) });
        if (victim.id === target.id) updatedTarget = after;
        else s = { ...s, opponents: s.opponents.map((o) => (o.id === after.id ? after : o)) };
        extraRecords.push({
          n: 0,
          kind: 'strike',
          targetId: victim.id,
          rollA: input.side === 'A' ? roll : defense,
          rollB: input.side === 'A' ? defense : roll,
          margin: input.side === 'A' ? margin : -margin,
          advBefore: s0.advantage,
          advAfter: s0.advantage,
          striker: input.side,
          hit,
          maneuver: null,
          effA: formLevel,
          effB: fighterEffectiveLevel(victim),
          seconds: 0,
          notes: [`thrown saber: ${hitIt && hit ? (victim.minion ? minionHitNote(user.name, victim.name, after, hit) : thrownDuelistHitNote(victim.name, after, hit)) : `misses ${victim.name}`}${saberDropped ? `; ${victim.name} catches it with the Force and wrenches it from its arc` : ''} (${victim.name}'s ${THROWN_DEFENSE_TEXT[th.kind]}: ${rollLine(defense)}${catchRoll && contest.user ? `; Force catch: ${rollLine(catchRoll)} vs the throw's control ${contest.user.total.toFixed(1)}` : ''})`],
          surprise: false,
        });
        if (saberDropped) break;
      }
      if (saberDropped) success = false;
    }
    if (saberDropped) updatedUser = dropSaber(updatedUser);
  } else if (success) {
    if (input.kind === 'push' || input.kind === 'choke' || input.kind === 'pull') {
      const from = advantage;
      advantage = Math.max(-5, Math.min(5, advantage + dir * CIRCUMSTANCE.openingAdvantage));
      // A first use jumps toward the strike, at most FIRST_USE_MAX_GAIN steps in one move (D-220).
      if (input.firstUse) advantage = dir > 0 ? Math.max(advantage, Math.min(STRIKE_AT, from + FIRST_USE_MAX_GAIN)) : Math.min(advantage, Math.max(-STRIKE_AT, from - FIRST_USE_MAX_GAIN));
      // A Push throws the target a band away, a strong one two; a Pull drags it nearer (D-721). An area wave knocks down instead.
      if (input.side === 'A' && input.kind !== 'choke' && !area && updatedTarget.band !== undefined) {
        // A lit jetpack in the air (m9-sith-vs-mundane 2c): a skilled flyer rides it out one band less, not knocked down, no impact.
        const by0 = pushBands(input.effort);
        [jetpack, rng] = jetpackRecovery(rng, updatedTarget, false, ci.effectiveLevel, input.effort, input.level);
        // Cover driven into the person behind it (m9-mandalorian-kit 1): one band less, no knock-down, an impact one severity less.
        const driven = onCover?.result === 'driven';
        const by = (jetpack.success ? by0 - 1 : by0) - (driven ? 1 : 0);
        const fromBand = updatedTarget.band;
        if (by > 0) updatedTarget = { ...leavesPlace(updatedTarget), band: stepBand(fromBand, input.kind === 'push' ? by : -by) };
        thrownBands = { from: fromBand, to: updatedTarget.band! };
        if (driven) {
          const sev = by0 >= PUSH_BANDS.strong && !jetpack.success ? landingSeverity(input.level, false) - 1 : 0;
          if (sev >= 1) {
            const h0 = hazardDamage('impact', sev as 1 | 2 | 3);
            const h = harmByForce(updatedTarget, h0.D * (target.speciesId ? traitHazardFactor(target.speciesId, 'impact') : 1) * tornShare, h0.bypass, rng, day, abilityId);
            rng = h.rng;
            damage = h.damage;
            updatedTarget = h.f;
          }
        }
        // A strong Push's foe lands hard (m9-distances2, D-722): knocked down, and an impact that grows with the user's strength, one
        // severity worse into an obstacle in its path.
        if (input.kind === 'push' && by0 >= PUSH_BANDS.strong && !jetpack.success && !driven) {
          landedOn = obstacleInPath(ctx.bandTerrain, fromBand, updatedTarget.band!);
          const h0 = hazardDamage('impact', landingSeverity(input.level, landedOn !== null));
          const h = harmByForce(updatedTarget, h0.D * (target.speciesId ? traitHazardFactor(target.speciesId, 'impact') : 1) * tornShare, h0.bypass, rng, day, abilityId);
          rng = h.rng;
          damage = h.damage;
          updatedTarget = h.f.out ? h.f : { ...h.f, knockedDown: true };
          landedHard = true;
          // It bowls into its group-mates in its path (m9-distances3, D-723): up to two knocked down, a light impact each; one that
          // resists the Push (its barrier, its Force resistance against the Push's roll) stays up. A foe with no group bowls nobody.
          for (const mate0 of bowledMates(target, fromBand, s.opponents, HEAVY_PUSH_BOWL.mates)) {
            let mate = mate0;
            let held: string | null = null;
            // Resistance first, then the barrier, only for one still going over (m9-overnight 1B3).
            if ((mate.forceResistance ?? 0) > 0 && contest.user) {
              let resist: BasicRoll;
              [resist, rng] = basicRoll(rng, mate.forceResistance!, mate.defense?.aura ? [{ source: 'Force resistance aura', value: auraBonus(true) }] : [], named('Force Control', mate.forceResistance!));
              if (resist.total > contest.user.total) held = `resists (${rollLine(resist)})`;
            }
            if (!held && threat && mate.defense && ctx.sparring === null && !ctx.forceNegated) {
              const sh = shieldIncoming(mate, rng, { side: 'B', fighterId: mate.id, threat, power: ci.effectiveLevel, label: 'Push', surprised: false, precogFired: false, actingWithForce: false, exchange: s.exchange });
              rng = sh.rng;
              mate = sh.f;
              if (sh.event) defenseEvents.push(sh.event);
              if (sh.outcome === 'held') held = 'its barrier holds';
            }
            let dmg: NonNullable<ForceActionRecord['damage']> | null = null;
            if (!held) {
              const b0 = hazardDamage('impact', HEAVY_PUSH_BOWL.severity);
              const hb = harmByForce(mate, b0.D * (mate.speciesId ? traitHazardFactor(mate.speciesId, 'impact') : 1), b0.bypass, rng, day, abilityId);
              rng = hb.rng;
              mate = hb.f.out ? hb.f : { ...hb.f, knockedDown: true };
              dmg = hb.damage;
            }
            bowled.push({ id: mate.id, damage: dmg, held });
            const m = mate;
            s = { ...s, opponents: s.opponents.map((o) => (o.id === m.id ? m : o)) };
          }
        }
      } else if (input.side === 'B' && input.kind !== 'choke' && updatedUser.band !== undefined) {
        // An NPC's Push throws the player back from it, a Pull drags the player in (m9-npc-force B): the distance between them changes (my
        // reading: only this foe's band moves; bands are distances from the player). A strong Push lands the player hard, knocked down: the
        // player loses the next attack (defends only) and takes the impact.
        const by0 = pushBands(input.effort);
        // The player's lit jetpack (m9-sith-vs-mundane 2c), as an NPC's above.
        [jetpack, rng] = jetpackRecovery(rng, updatedTarget, true, ci.effectiveLevel, input.effort, input.level);
        // The player's cover driven into them (m9-mandalorian-kit 1), as an NPC's above.
        const driven = onCover?.result === 'driven';
        const by = (jetpack.success ? by0 - 1 : by0) - (driven ? 1 : 0);
        const userFrom = updatedUser.band;
        if (by > 0) updatedUser = { ...updatedUser, band: stepBand(updatedUser.band, input.kind === 'push' ? by : -by) };
        thrownBands = { from: userFrom, to: updatedUser.band! };
        if (driven) {
          const sev = by0 >= PUSH_BANDS.strong && !jetpack.success ? landingSeverity(input.level, false) - 1 : 0;
          if (sev >= 1) {
            const h0 = hazardDamage('impact', sev as 1 | 2 | 3);
            const h = harmByForce(updatedTarget, h0.D * (target.speciesId ? traitHazardFactor(target.speciesId, 'impact') : 1) * tornShare, h0.bypass, rng, day, abilityId);
            rng = h.rng;
            damage = h.damage;
            updatedTarget = { ...leavesPlace(h.f) };
          } else updatedTarget = leavesPlace(updatedTarget);
        }
        if (input.kind === 'push' && by0 >= PUSH_BANDS.strong && !jetpack.success && !driven) {
          const h0 = hazardDamage('impact', landingSeverity(input.level, false));
          const h = harmByForce(updatedTarget, h0.D * (target.speciesId ? traitHazardFactor(target.speciesId, 'impact') : 1) * tornShare, h0.bypass, rng, day, abilityId);
          rng = h.rng;
          damage = h.damage;
          updatedTarget = h.f.out ? h.f : { ...leavesPlace(h.f), knockedDown: true };
          landedHard = true;
        }
      }
    }
    else if (input.kind === 'mindTrick') {
      if (target.minion && MIND_TRICK_COMBAT.minionOut) {
        updatedTarget = { ...target, out: true };
        stoodDown = true;
      } else advantage = Math.max(-5, Math.min(5, advantage + dir * MIND_TRICK_COMBAT.openingAdvantage));
    } else {
      let D: number;
      let bypass: number;
      // Tutaminis (m9-npc-force A4, E): the target's strength against the lightning's power; absorbed, or let through reduced.
      // Rolled in the contest (m9-overnight 1B3): an absorbed bolt never gets here; a reduced one lands at its share.
      const tutShare = tutPre ? (tutPre as NonNullable<typeof tutPre>).share : 1;
      if (tutaminis?.outcome !== 'absorbed') {
        if (input.kind === 'lightning') {
          D = damageOf({ weapon: 'blasterPistol', quality: 'solid', armor: 'none', saberResistant: false, base: LIGHTNING_PER_OUTPUT * input.forceOutput * FORCE_EFFORT[input.effort] }) * tornShare * tutShare;
          bypass = 0;
        } else {
          const rules = OBJECT_SIZE_RULES[input.objectSize ?? 'small'];
          const h = hazardDamage(rules.hazard, rules.severity);
          D = h.D * (target.speciesId ? traitHazardFactor(target.speciesId, rules.hazard) : 1) * tornShare;
          bypass = h.bypass;
        }
        const [part, r2] = rollLocation(rng, LOCATION_WEIGHTS);
        rng = r2;
        const dmg = applyDamage(target.vitality, D, bypass);
        const sev = severityOf(dmg.W);
        updatedTarget = { ...updatedTarget, vitality: dmg.vitality, out: target.out || (target.minion && dmg.vitality <= 0) };
        if (sev) {
          const w: Wound = { id: `${target.id}:w${target.wounds.length + 1}`, part, severity: sev, W: dmg.W, stabilized: false, healProgress: 0, day, source: `force:${abilityId}` };
          const held = target.aboveBar ? barWound(target, w) : { wound: w, breaksOff: false };
          if (held.wound) updatedTarget = { ...updatedTarget, wounds: [...target.wounds, held.wound], dead: target.dead || killsWhileDying(target.wounds, held.wound), out: updatedTarget.out || (target.minion && takesMinionOut(sev)) };
          if (held.breaksOff) updatedTarget = breakOff(updatedTarget);
          damage = { D, W: held.wound?.W ?? 0, part, severity: held.wound?.severity ?? null, vitalityLost: target.vitality - dmg.vitality };
        } else damage = { D, W: dmg.W, part, severity: sev, vitalityLost: target.vitality - dmg.vitality };
      }
    }
  }
  // An area application (ruling 7b): every other engaged foe rolls its own resistance or dodge; each it beats is thrown or struck, and
  // the current target, beaten, is thrown as well (a wave's impact on top of the Push's opening). Only with more than one foe engaged.
  const areaHits: AreaHit[] = [];
  if (area && !misfire && !collapse && contest.outcome !== 'negated') {
    const areaD = (victim: Fighter): { D: number; bypass: number } => {
      if (area.rule.effect === 'lightning') return { D: damageOf({ weapon: 'blasterPistol', quality: 'solid', armor: 'none', saberResistant: false, base: LIGHTNING_PER_OUTPUT * input.forceOutput * FORCE_EFFORT[input.effort] }), bypass: 0 };
      const h = hazardDamage('impact', areaSeverity(area.rule.severity, input.level));
      return { D: h.D * (victim.speciesId ? traitHazardFactor(victim.speciesId, 'impact') : 1), bypass: h.bypass };
    };
    // A wave knocks down each foe it beats (brief D, D-721): the foe loses its next attack; Repulse throws it back a band as well.
    const knock = (f: Fighter): Fighter => (area.rule.effect !== 'thrown' || f.out ? f : input.appId === 'forceRepulse' && f.band !== undefined ? { ...leavesPlace(f), knockedDown: true, band: stepBand(f.band, 1) } : { ...f, knockedDown: true });
    if (success && area.rule.effect === 'thrown' && !updatedTarget.out) {
      const { D, bypass } = areaD(updatedTarget);
      const h = harmByForce(updatedTarget, D * tornShare, bypass, rng, day, abilityId);
      rng = h.rng;
      updatedTarget = knock(h.f);
      areaHits.push({ targetId: target.id, roll: null, success: true, outcome: 'success', damage: h.damage });
    }
    for (const foe of area.foes) {
      if (foe.id === target.id) continue;
      const cur = s.opponents.find((o) => o.id === foe.id)!;
      let c: ForceContestResult;
      [c, rng] = forceContest(rng, {
        kind: input.kind,
        group,
        level: ci.effectiveLevel,
        levelTerms: [{ source: input.levelLabel ?? 'level', value: input.level / 10 }, ...(ci.effectiveLevel !== input.level ? [{ source: ciTerm, value: (ci.effectiveLevel - input.level) / 10 }] : [])],
        modifiers: input.appPenalty ? [{ source: 'first uses of the application', value: input.appPenalty }] : [],
        target: forceTargetOf(cur, s, ctx, input.side),
        negated: false,
      });
      let after = cur;
      let dmg: ForceActionRecord['damage'] = null;
      // Chain Lightning meets each foe's Tutaminis too (A4, E).
      let share = 1;
      if (c.success && area.rule.effect === 'lightning') {
        const t = tutaminisAbsorb(after, ci.effectiveLevel, rng, false);
        rng = t.rng;
        after = t.f;
        share = t.share;
        if (t.event?.outcome === 'absorbed') c = { ...c, success: false, outcome: 'absorbed' };
      }
      if (c.success) {
        const { D: D0, bypass } = areaD(cur);
        const D = D0 * share;
        const h = harmByForce(after, D, bypass, rng, day, abilityId);
        rng = h.rng;
        after = knock(h.f);
        dmg = h.damage;
      }
      areaHits.push({ targetId: cur.id, roll: c.resist, success: c.success, outcome: c.outcome, damage: dmg });
      s = { ...s, opponents: s.opponents.map((o) => (o.id === after.id ? after : o)) };
    }
    // The foes it knocked down give the Push's opening (once), when the target itself held.
    if (!success && area.rule.effect === 'thrown' && areaHits.some((h) => h.success)) advantage = Math.max(-5, Math.min(5, advantage + dir * CIRCUMSTANCE.openingAdvantage));
  }
  // Cover broken by a throw or a blast (D-192 as amended by D-721): a throw stopped by the cover, or a Push landing on a foe behind it,
  // smashes the cover at that band.
  // m9-mandalorian-kit 1: a Push stopped by heavy or rooted cover leaves it standing; light cover shoved aside or cover driven is gone (both ways).
  const coverHit = ctx.bandTerrain && target.coverBand !== undefined && tgt?.inCover && ((input.side === 'A' && contest.outcome === 'cover') || contest.outcome === 'coverShoved' || (success && input.kind === 'push' && (input.side === 'A' || onCover?.result === 'driven'))) ? target.coverBand : null;
  if (coverHit) s = { ...s, coverBroken: [...new Set([...(s.coverBroken ?? []), coverHit])] as Band[] };
  // The hold (m9-sith-vs-mundane 2b): a landed choke or lightning on a non-Force fighter is held, exchange after exchange, until broken.
  // A choke's first exchange is this action (an opening as before) and its first harm; lightning's first harm is the hit above.
  const holdLevel = input.level;
  const holdCi = tci ? tci.ci : input.ci;
  if (success && !area && !misfire && !collapse && !updatedTarget.out && holdsOn(input.kind, target) && tutaminis === null && !ctx.forceNegated && ctx.sparring === null) {
    if (input.kind === 'choke') {
      const hh = holdHarm(updatedTarget, { kind: 'choke', holderId: user.id, victimId: target.id, level: holdLevel, ci: holdCi, effort: input.effort, forceOutput: input.forceOutput, label: input.levelLabel ?? 'Force Choke', exchanges: 1 }, rng, day, user.intent === 'capture');
      rng = hh.rng;
      updatedTarget = hh.f;
      damage = hh.damage;
    }
    holdNow = { kind: input.kind as HoldEvent['kind'], exchange: 1, result: 'held' };
  }
  if (isDying(updatedTarget.wounds) || isIncapacitated(updatedTarget.wounds) || cannotDuel(updatedTarget)) updatedTarget = { ...updatedTarget, out: true };
  if (holdNow && updatedTarget.out) holdNow = { ...holdNow, fatal: true };
  const [secs, r3] = nextInt(rng, EXCHANGE_SECONDS.min, EXCHANGE_SECONDS.max);
  rng = r3;
  const effUser = ci.effectiveLevel;
  const effTarget = contest.resist?.effectiveLevel ?? (contest.dc !== null ? (contest.dc - 10) * 10 : target.willpower);
  if (input.side === 'A') {
    s = { ...s, a: updatedUser, opponents: s.opponents.map((o) => (o.id === updatedTarget.id ? updatedTarget : o)) };
  } else {
    s = { ...s, a: updatedTarget, opponents: s.opponents.map((o) => (o.id === updatedUser.id ? updatedUser : o)) };
  }
  // A thrown saber stopped by a Force catch (D-717): caught and wrenched from its arc. Lightning taken in whole by Tutaminis (A4): absorbed.
  const absorbed = tutaminis?.outcome === 'absorbed';
  if (absorbed) success = false;
  const outcome: ForceOutcome = shieldOut === 'held' ? 'shielded' : input.kind === 'saberThrow' && contest.success && !success ? 'caught' : absorbed ? 'absorbed' : contest.outcome;
  const record: ForceActionRecord = {
    kind: input.kind,
    abilityId,
    side: input.side,
    user: contest.user,
    resist: contest.resist,
    resistKind: contest.resistKind,
    ...(contest.catchRoll ? { catchRoll: contest.catchRoll } : {}),
    dc: contest.dc,
    margin: contest.margin,
    success,
    outcome,
    misfire,
    load,
    backlashMental: fl.backlashMental,
    collapse,
    damage,
    ci,
    ...(tci ? { ciTrack: tci.track } : {}),
    seconds: secs,
    effUser,
    effTarget,
    ...(saberHits ? { saberHits } : {}),
    ...(bowled.length ? { bowled: bowled.map((b) => ({ targetId: b.id, damage: b.damage, held: b.held })) } : {}),
    ...(landedHard && thrownBands ? { thrown: { ...thrownBands, landedOn: landedOn ? landedOn.label : null, down: !updatedTarget.out } } : {}),
    ...(input.objectTag ? { objectTag: input.objectTag } : {}),
    ...(input.appId ? { appId: input.appId } : {}),
    ...(input.kind === 'saberThrow' ? { saberDropped } : {}),
    ...(stoodDown ? { stoodDown } : {}),
    ...(defenseEvents.length ? { defense: defenseEvents } : {}),
    ...(areaHits.length ? { areaHits } : {}),
    ...(tutaminis ? { tutaminis } : {}),
    ...(holdNow ? { held: holdNow } : {}),
    ...(jetpack && (jetpack.attempted || jetpack.why !== 'no lit jetpack in the air') ? { jetpack } : {}),
  };
  const name = input.side === 'A' ? s0.a.name : user.name;
  const nameOf = (id: string): string => s.opponents.find((o) => o.id === id)?.name ?? id;
  const movedTo = updatedTarget.band !== undefined && target.band !== undefined && updatedTarget.band !== target.band && !updatedTarget.out ? `; ${target.name} is ${bandIndex(updatedTarget.band) > bandIndex(target.band) ? 'thrown back' : 'dragged in'} to ${updatedTarget.band === 'engaged' ? 'blade reach' : BAND_TEXT[updatedTarget.band]}` : '';
  const tutLine = tutaminis ? `; ${target.name}'s Tutaminis ${tutaminis.outcome === 'absorbed' ? `absorbs it${tutaminis.transformed ? ' and transforms the energy (a bonus on the next Force action)' : ', dissipating the energy'}` : 'takes in part of it: it lands reduced'} (${rollLine(tutaminis.roll)} vs ${rollLine(tutaminis.attack)}; Force load ${tutaminis.load.toFixed(2)})` : '';
  const landLine = landedHard ? `; ${target.name} lands hard${landedOn ? ` against the ${landedOn.label}` : ''}, ${damage?.severity ? woundHitText(damage.severity, damage.part, damage.vitalityLost) : windedText(damage?.vitalityLost ?? 0)}${updatedTarget.out ? '' : ', knocked down (loses the next attack)'}` : '';
  const bowlLine = bowled.length
    ? `; ${target.name} bowls into ${bowled.map((b) => nameOf(b.id)).join(' and ')}: ${bowled.map((b) => `${nameOf(b.id)} ${b.held ?? `${b.damage?.severity ? woundHitText(b.damage.severity, b.damage.part, b.damage.vitalityLost) : windedText(b.damage?.vitalityLost ?? 0)}${s.opponents.find((o) => o.id === b.id)?.out ? '' : ', knocked down (loses the next attack)'}`}`).join('; ')}`
    : '';
  const coverLine = onCover ? `; the Push meets ${target.name}'s ${coverWeight} cover first (power ${onCover.power.toFixed(0)}): ${onCover.result === 'stopped' ? 'it holds' : onCover.result === 'shoved' ? 'shoved aside, the person behind it untouched' : `driven into ${target.name} (a lighter throw, no knock-down)`}${coverHit ? `; the cover at ${BAND_TEXT[coverHit]} is gone` : ''}` : coverHit ? `; the cover at ${BAND_TEXT[coverHit]} is smashed` : '';
  const victimName = input.side === 'A' ? target.name : s0.a.name;
  const holdLine = holdNow
    ? `; ${input.kind === 'choke' ? 'the choke takes hold' : 'the lightning holds'} on ${victimName} (no Force to resist it: held each exchange until broken, by Willpower and a weapon, a partner's attack, or what the user protects)${input.kind === 'choke' && damage ? `: ${damage.severity ? woundHitText(damage.severity, damage.part, damage.vitalityLost) : windedText(damage.vitalityLost)}` : ''}${updatedTarget.out ? `; ${victimName} is out of the fight` : ''}`
    : '';
  const jetLine = jetpack?.attempted && jetpack.roll && jetpack.push ? `; ${victimName}'s jetpack ${jetpack.success ? 'fights the Push: one band less, still in the air' : 'cannot hold against it'} (${rollLine(jetpack.roll)} vs ${rollLine(jetpack.push)})` : jetpack && !jetpack.attempted && jetpack.why !== 'no lit jetpack in the air' ? `; ${victimName}'s jetpack cannot ride it out (${jetpack.why})` : '';
  const downLine = areaHits.some((h) => h.success) && area?.rule.effect === 'thrown' ? `; knocked down (they lose their next attack): ${areaHits.filter((h) => h.success).map((h) => nameOf(h.targetId)).join(', ')}` : '';
  const areaLine = areaHits.length ? `; ${APPLICATION_BY_ID.get(input.appId!)?.name ?? 'the area power'} reaches ${area!.foes.length} foes (Force cost x${areaMult.toFixed(1)}): ${areaHits.map((h) => `${nameOf(h.targetId)} ${h.success ? (h.damage ? (h.damage.severity ? woundHitText(h.damage.severity, h.damage.part, h.damage.vitalityLost) : windedText(h.damage.vitalityLost)) : 'hit') : `resists (${h.roll ? rollLine(h.roll) : h.outcome})`}`).join('; ')}` : '';
  const rec: ExchangeRecord = {
    n: s.exchange + 1,
    kind: 'force',
    targetId: input.side === 'A' ? target.id : user.id,
    rollA: input.side === 'A' ? contest.user : contest.resist,
    rollB: input.side === 'A' ? contest.resist : contest.user,
    margin: input.side === 'A' ? contest.margin : -contest.margin,
    advBefore: s0.advantage,
    advAfter: advantage,
    striker: null,
    hit: null,
    maneuver: null,
    effA: input.side === 'A' ? effUser : effTarget,
    effB: input.side === 'A' ? effTarget : effUser,
    seconds: secs,
    notes: [`${name}: ${ACTION_NAME[input.kind] ?? (SKILL_BY_ID.get(abilityId)?.name ?? abilityId)} ${forceReason(record)}${contest.dc !== null ? ` (difficulty DC ${contest.dc})` : ''}${input.kind === 'throw' && contest.resist && contest.resistKind ? `; ${target.name}'s ${THROWN_DEFENSE_TEXT[contest.resistKind as ThrownDefenseKind]}: ${rollLine(contest.resist)}${contest.catchRoll ? `; Force catch: ${rollLine(contest.catchRoll)}` : ''}` : ''}${stoodDown ? `; ${target.name} stands down` : ''}${areaLine}${downLine}${movedTo}${landLine}${bowlLine}${coverLine}${tutLine}${holdLine}${jetLine}`, ...defenseEvents.map((e) => e.line)],
    surprise: false,
    force: record,
    ...(defenseEvents.length ? { defense: defenseEvents } : {}),
  };
  const log = [...s.log, rec, ...extraRecords.map((x, k) => ({ ...x, n: rec.n + 1 + k }))];
  s = settleEnd({ ...s, advantage, rng, exchange: s.exchange + 1 + extraRecords.length, seconds: s.seconds + secs, log, spentNow: null });
  if (holdNow && !holdNow.fatal && !s.end) s = startHold(s, { kind: holdNow.kind, holderId: user.id, victimId: target.id, level: holdLevel, ci: holdCi, effort: input.effort, forceOutput: input.forceOutput, label: input.levelLabel ?? (input.kind === 'choke' ? 'Force Choke' : 'Lightning') });
  return { state: s, record };
}

/** Actions on the user alone, with no target to reach (D-721). */
const SELF_ACTIONS: ReadonlySet<ForceActionKind> = new Set(['recall', 'barrier', 'bubble', 'ready', 'heal', 'aura', 'speed', 'jump']);

/**
 * Tutaminis against lightning or an energy attack (m9-npc-force A4, E; the player and NPCs alike): d20 + Tutaminis strength / 10 against
 * d20 + the attack's power / 10. A success absorbs it; a failure lets it through at TUTAMINIS.failShare. Either way the absorbing adds load
 * for the part of the power the strength does not cover (through the backlash check); it never lowers load. Dissipating is the default;
 * a fighter set to transform (Transform energy open) carries a bonus to its next Force action. Nothing inside a Force-null bubble.
 */
export function tutaminisAbsorb(victim: Fighter, power: number, rng0: RngState, negated: boolean): { f: Fighter; rng: RngState; event: TutaminisEvent | null; share: number } {
  const tut = victim.defense?.tutaminis ?? 0;
  if (negated || !(tut > 0) || victim.out) return { f: victim, rng: rng0, event: null, share: 1 };
  const [roll, r1] = basicRoll(rng0, tut, [], [{ source: 'Tutaminis strength', value: tut / 10 }]);
  const [attack, r2] = basicRoll(r1, power, [], [{ source: 'lightning power', value: power / 10 }]);
  const absorbed = roll.natural !== 'nat1' && roll.total >= attack.total;
  const load = TUTAMINIS.loadPerPoint * Math.max(0, power - tut);
  const fl = applyForceLoad({ p: victim.meters.p, m: victim.meters.m ?? 0, f: victim.meters.f }, victim.caps.f, load);
  const [collapse, r3] = rollCollapse(r2, fl.overLimit);
  const transformed = absorbed && victim.defense?.tutaminisTransform === true;
  let f: Fighter = { ...victim, meters: { ...victim.meters, f: fl.meters.f, ...(victim.meters.m !== undefined || fl.backlashMental > 0 ? { m: fl.meters.m } : {}) }, out: victim.out || collapse };
  if (transformed && f.defense) f = { ...f, defense: { ...f.defense, charged: TUTAMINIS.transformBonus } };
  return { f, rng: r3, event: { roll, attack, outcome: absorbed ? 'absorbed' : 'reduced', load, ...(transformed ? { transformed } : {}) }, share: absorbed ? 0 : TUTAMINIS.failShare };
}

/** An area wave's impact severity by the user's strength (brief D, D-721): 2 from 50, 3 from 80; the application's own as the floor. */
export function areaSeverity(own: 1 | 2 | 3, strength: number): 1 | 2 | 3 {
  const byStrength = AREA_SEVERITY_AT.find(([at]) => strength >= at)?.[1] ?? 1;
  return Math.max(own, byStrength) as 1 | 2 | 3;
}

/** A strong Push's landing impact (D-722): a wave's severity by strength, one more into an obstacle in the foe's path, at most 3. */
export const landingSeverity = (strength: number, obstacle: boolean): 1 | 2 | 3 => Math.min(3, areaSeverity(HEAVY_PUSH_IMPACT.severity, strength) + (obstacle ? HEAVY_PUSH_IMPACT.obstacleExtra : 0)) as 1 | 2 | 3;

/** The action's name on its line where it is not the ability skill's (D-193, D-716). */
const ACTION_NAME: Partial<Record<ForceActionKind, string>> = { pull: 'Force pull', saberThrow: 'saber throw', recall: 'saber recall', barrier: 'Force barrier', bubble: 'protection bubble', holdBack: 'barrier on the foe', trap: 'bubble trap', ready: 'readied shield' };

/** True when the fighter can make a saber throw (D-193): holding a saber, telekinesis and a form at the minimums. */
export function canThrowSaber(f: Fighter, telekinesis: number): boolean {
  // A level read back from XP can sit a hair under the requirement (pass 4: /set telekinesis 15 read 14.9999...).
  const EPS = 1e-6;
  return hasSaber(f) && !f.saberLost && telekinesis >= SABER_THROW.minTelekinesis - EPS && f.level >= SABER_THROW.minForm - EPS;
}

/**
 * The thrown saber's line on a duelist (an NPC's throw on the player, or a lone duelist): the wound and, when it ends the fight, "is out
 * of the fight". "Cuts down" is the minion note (D-194) and stays the minions'.
 */
function thrownDuelistHitNote(victim: string, after: Fighter, hit: Pick<Hit, 'severity' | 'part' | 'vitalityLost'>): string {
  const what = hit.severity ? woundHitText(hit.severity, hit.part, hit.vitalityLost) : windedText(hit.vitalityLost);
  return `hits ${victim}: ${what}${after.out ? `; ${victim} is out of the fight` : ''}`;
}
