// NPCs use the Force in fights (m9-npc-force, Jared, 5 Dec 2026; D-724). Each exchange an NPC Force user picks one action: a blade exchange
// (the default), a Force action, a move (closing with Force Speed or a leap; plain moves stay the band rules', D-721) or, for the Sith, the
// tactical withdrawal as it was (D-263, D-268). Its choice reads its reliance, the situation, its load against the stopping point its
// discipline and temperament keep, how comfortable it is with each technique, and, for the rare closer, the moment it goes all in. Every
// Force action resolves through the player's own rules (combatForce.ts forceActionOnly): the same contests, costs, backlash and defences.
// Every number is data/npcForce.config.ts. Pure; the dice continue the duel's stream.
import { FORCE_BASE_LOAD } from '../data/health.config';
import { APPLICATION_BY_ID, DISCIPLINE_NAMES, STEP_NAMES, TECHNIQUE_BY_ID, type Discipline } from '../data/forceTechniques';
import { RESISTANCE } from '../data/forceDefense.config';
import { FORCE_USER_MIN_LEVEL, SABER_THROW } from '../data/forceResistance.config';
import { BAND_TEXT, type Band } from '../data/bands.config';
import { TERRAIN_BY_ID, type ObjectSize } from '../data/terrain';
import { EXCHANGE_SECONDS } from '../data/combat.config';
import { FORM_IDS } from '../data/skills';
import {
  ACTION_WEIGHTS,
  CLOSER_CHANCE,
  CLOSER_FORM_NEAR_BEST,
  CLOSER_FORMS,
  CLOSER_RELIANCE,
  CLOSER_TRIGGER,
  COMFORT,
  HEAL_SELF,
  HEAVY_EFFORT_UNDER,
  MARAUDER_FORM_SHARE,
  MARAUDER_FORMS,
  NPC_RELIANCE,
  NPC_RELIANCE_OTHER,
  NPC_RELIANCE_TRAINEE,
  NPC_STOP_AT,
  RELIANCE_BY_LOAD,
  SHEET_FAVOURED_WEIGHT,
  SHEET_RELIANCE_RATIO,
  SITUATION,
  SPENT_PENALTY,
  STRAIN_SHOWN_AT,
  TEMPERAMENT_DEFAULT,
  TEMPERAMENT_HEADROOM,
  TEMPERAMENT_SHARES,
  type NpcDiscipline,
  type Temperament,
} from '../data/npcForce.config';
import type { ForceEffort } from '../data/health.config';
import { CONSTRAINT_FORBIDS, FORCE_FIRST, NPC_TOOLS, PRIDE, REGRIP_WAIT, SITH_VS_MUNDANE, UNCOUNTERABLE } from '../data/mundane.config';
import { areaMeansReady, outsideForce } from './mundaneTools';
import { bandIndex, forceBandMod, stepBand } from './bands';
import { CI_TRACK_TEXT, ciTargetOf, combatIntegration, forceActionOnly, type ForceActionKind, type ForceActionRecord } from './combatForce';
import { applyForceLoad, forceFraction, forceLoadPerUse, healSelfLoad, rollCollapse } from './forceMeter';
import { breachContest } from './forceDefense';
import { disciplineLevels } from './forceTechniques';
import { readBonus } from './reads';
import { interp } from './interp';
import { basicRoll, dcForRating, rollLine, type BasicRoll } from './rolls';
import { nextFloat, nextInt, seedRng, type RngState } from './rng';
import { SEVERITIES, type Severity } from '../data/health.config';
import { currentTarget, isRanged, hasSaber, settleEnd, type DuelContext, type DuelState, type ExchangeRecord, type Fighter, type SideId } from './duel';

// ---------------------------------------------------------------- the kit

/** What an NPC can do with the Force in a fight (brief B). `close` is Force Speed or a leap; `escape` Speed out of blade reach. */
export type NpcPower = 'push' | 'pull' | 'choke' | 'lightning' | 'throw' | 'mindTrick' | 'saberThrow' | 'barrier' | 'heal' | 'aura' | 'speed' | 'jump' | 'breach';

/** One power: its strength (the ability's level), its step (strength / discipline: known 0.6, practised 0.8, mastered 1.0+), its threshold. */
export interface NpcPowerDef {
  level: number;
  step: number;
  /** The application's opening threshold (0 for a base): a strength only just past it is rarely used (brief C5). */
  threshold: number;
  appId?: string;
  /** The roll's named level term (D-708): "Push: Telekinesis 62 x practised 0.8". */
  label: string;
}

/** The fight state the policy keeps (brief B-D): what it used last, what the foe stopped, the closer's turn, backlash, spent. */
export interface NpcForceState {
  last?: NpcPower;
  blocked?: Partial<Record<NpcPower, number>>;
  triggered?: boolean;
  spent?: boolean;
  backlashed?: boolean;
  deeper?: boolean;
  straining?: boolean;
  switchedTo?: string;
  uses?: number;
  /**
   * Blade pride against a non-Force foe (m9-sith-vs-mundane 4): the pressure built so far, and whether the fighter is pressed (it turns to
   * the Force). The exchange of its first Force action in the fight (the measurement reads it).
   */
  pressure?: number;
  pressed?: boolean;
  firstForceAt?: number;
  /** A scene constraint stopped its lethal Force (m9-sith-vs-mundane 3): said once a fight. */
  heldBack?: boolean;
}

export interface NpcForceKit {
  archetype: string;
  side: 'jedi' | 'sith' | 'other';
  discipline: NpcDiscipline;
  temperament: Temperament;
  closer: boolean;
  reliance: number;
  /** Combat integration (A2): the CI a player of the same rank and assumed standing carries; on every Force action. */
  ci: number;
  forceOutput: number;
  pronoun: 'she' | 'he' | 'they' | 'it';
  powers: Partial<Record<NpcPower, NpcPowerDef>>;
  /** Powers its canon sheet lists (brief B): favoured. */
  favoured?: readonly NpcPower[];
  /** Its forms and their levels (the closer's switch, D). */
  forms: Readonly<Record<string, number>>;
  state: NpcForceState;
  /**
   * How a Sith fights a non-Force foe (m9-sith-vs-mundane 4): an Inquisitor almost entirely with the Force; a Warrior or an acolyte with
   * blade pride (the blade first, the Force only when pressed) or, the powerful and composed, Force first. Absent for Jedi and others.
   */
  vsMundane?: 'inquisitor' | 'pride' | 'forceFirst';
}

export interface NpcKitInput {
  levels: Readonly<Record<string, number>>;
  archetype: string;
  path: string;
  rank: string | null;
  /** Seeds the temperament and the closer (a generated NPC's seed). */
  seed: string;
  /** A canon figure: reliance and favoured powers from its sheet; no temperament roll and never a closer (no record says so). */
  sheet?: Readonly<Record<string, number>>;
  pronoun: NpcForceKit['pronoun'];
  saber: boolean;
  ci: number;
}

/** Each power's ability skill and technique (the strength and step read these). */
const POWER_SOURCE: Readonly<Record<Exclude<NpcPower, 'aura' | 'breach'>, { skill: string; technique: string; appId?: string; name: string }>> = {
  push: { skill: 'forcePush', technique: 'push', name: 'Push' },
  pull: { skill: 'telekinesis', technique: 'pull', name: 'Pull' },
  choke: { skill: 'forceChoke', technique: 'grip', appId: 'forceChoke', name: 'Force Choke' },
  lightning: { skill: 'forceLightning', technique: 'lightning', name: 'Lightning' },
  throw: { skill: 'telekinesis', technique: 'moveObject', appId: 'forceThrow', name: 'Force Throw' },
  mindTrick: { skill: 'mindTrick', technique: 'mindTrick', name: 'Mind trick' },
  saberThrow: { skill: 'telekinesis', technique: 'moveObject', appId: 'saberThrow', name: 'Saber throw' },
  barrier: { skill: 'forceBarrier', technique: 'push', appId: 'barrier', name: 'Barrier' },
  heal: { skill: 'forceHealSelf', technique: 'healSelf', name: 'Heal Self' },
  speed: { skill: 'forceSpeed', technique: 'speed', name: 'Force Speed' },
  jump: { skill: 'forceJump', technique: 'jump', name: 'Force Jump' },
};

const stepName = (step: number): string => (step >= 1.0 - 1e-6 ? (step > 1.0 + 1e-6 ? STEP_NAMES.specialist : STEP_NAMES.mastered) : step >= 0.8 - 1e-6 ? STEP_NAMES.practised : STEP_NAMES.known);
const trainee = (rank: string | null): boolean => rank === null || ['initiate', 'padawan', 'acolyte', 'apprentice'].includes(rank);

/** A temperament from the archetype's shares, seeded (A7). */
function rollTemperament(archetype: string, seed: string): Temperament {
  const shares = TEMPERAMENT_SHARES[archetype];
  if (!shares) return TEMPERAMENT_DEFAULT;
  const [u] = nextFloat(seedRng(`${seed}:temperament`));
  let acc = 0;
  for (const [t, p] of shares) {
    acc += p;
    if (u < acc) return t;
  }
  return shares[shares.length - 1]![0];
}

/**
 * An NPC's Force kit from its levels (m9-npc-force B): null for anyone who is not a Force user or knows no combat power. Jedi never take a
 * choke or other dark use on people, and lightning only as Electric Judgment when taught; the Sith use everything they know.
 */
export function npcForceKit(i: NpcKitInput): NpcForceKit | null {
  const lv = (k: string): number => i.levels[k] ?? 0;
  if (Math.max(lv('forceControl'), lv('forceSense')) < FORCE_USER_MIN_LEVEL) return null;
  const side: NpcForceKit['side'] = i.path === 'jedi' ? 'jedi' : i.path === 'sith' ? 'sith' : 'other';
  const disc = disciplineLevels((st) => lv(st));
  const powers: Partial<Record<NpcPower, NpcPowerDef>> = {};
  const def = (p: NpcPower, level: number, technique: string, name: string, appId?: string): void => {
    if (!(level > 0)) return;
    const d = TECHNIQUE_BY_ID.get(technique)?.discipline as Discipline | undefined;
    const dl = d ? disc[d] : level;
    const step = dl > 0 ? Math.min(1.1, level / dl) : 1;
    const threshold = appId ? (APPLICATION_BY_ID.get(appId)?.threshold ?? 0) : 0;
    powers[p] = { level, step, threshold, ...(appId ? { appId } : {}), label: d ? `${name}: ${DISCIPLINE_NAMES[d]} ${dl.toFixed(0)} x ${stepName(step)} ${step.toFixed(2)}` : name };
  };
  for (const [p, src] of Object.entries(POWER_SOURCE) as [Exclude<NpcPower, 'aura' | 'breach'>, (typeof POWER_SOURCE)[keyof typeof POWER_SOURCE]][]) {
    if (p === 'choke' && side === 'jedi') continue;
    if (p === 'lightning' && side === 'jedi') continue;
    // The Pull is a Padawan technique of the Jedi list; the Sith academies teach none (forceTechniques curricula).
    if (p === 'pull' && (side !== 'jedi' || trainee(i.rank) || lv('forcePush') <= 0)) continue;
    if (p === 'saberThrow' && (!i.saber || lv('telekinesis') < SABER_THROW.minTelekinesis)) continue;
    def(p, lv(src.skill), src.technique, src.name, src.appId);
  }
  // A Jedi's lightning is Electric Judgment, only when taught (D-709).
  if (side === 'jedi' && lv('electricJudgment') > 0) def('lightning', lv('electricJudgment'), 'lightning', 'Electric Judgment', 'electricJudgment');
  // The Force resistance aura (D-716 D19): a Control Pain application (threshold 35); every Jedi learns Control Pain (the curriculum). Its
  // strength read from the Self discipline at the step of the NPC's Push (my reading: the levels carry no Control Pain skill).
  const auraApp = APPLICATION_BY_ID.get('forceResistance');
  const auraStrength = side === 'jedi' ? disc.self * (powers.push?.step ?? 0.6) : 0;
  if (auraApp && auraStrength >= auraApp.threshold) powers.aura = { level: auraStrength, step: powers.push?.step ?? 0.6, threshold: auraApp.threshold, appId: 'forceResistance', label: `Force resistance aura: Self ${disc.self.toFixed(0)} x ${stepName(powers.push?.step ?? 0.6)}` };
  if (lv('forceBreach') > 0) powers.breach = { level: lv('forceBreach'), step: 1, threshold: 0, label: `Force Breach ${lv('forceBreach').toFixed(0)}` };
  if (!Object.keys(powers).length) return null;
  const generated = !i.sheet;
  const temperament = generated ? rollTemperament(i.archetype, i.seed) : TEMPERAMENT_DEFAULT;
  const closerP = generated ? (CLOSER_CHANCE[i.archetype]?.[temperament] ?? 0) : 0;
  const closer = closerP > 0 && nextFloat(seedRng(`${i.seed}:closer`))[0] < closerP;
  let reliance = trainee(i.rank) ? NPC_RELIANCE_TRAINEE : (NPC_RELIANCE[i.archetype] ?? NPC_RELIANCE_OTHER);
  let favoured: NpcPower[] | undefined;
  if (i.sheet) {
    // A sheeted figure (brief B): reliance by how its strongest combat power compares with its best form; the powers listed are favoured.
    const sheet = i.sheet;
    const listed = (Object.entries(POWER_SOURCE) as [NpcPower, { skill: string }][]).filter(([p, src]) => powers[p] && (sheet[src.skill] ?? 0) > 0).map(([p]) => p);
    favoured = listed;
    const bestPower = Math.max(0, ...listed.map((p) => powers[p]!.level));
    const bestForm = Math.max(1, ...FORM_IDS.map((f) => i.levels[f] ?? 0));
    if (bestPower > 0) reliance *= Math.max(SHEET_RELIANCE_RATIO[0], Math.min(SHEET_RELIANCE_RATIO[1], bestPower / bestForm));
  }
  const forms = Object.fromEntries(FORM_IDS.filter((f) => (i.levels[f] ?? 0) > 0).map((f) => [f, i.levels[f]!]));
  return {
    archetype: i.archetype,
    side,
    discipline: i.rank === 'master' ? 'master' : trainee(i.rank) ? 'trainee' : 'knight',
    temperament,
    closer,
    reliance,
    ci: i.ci,
    forceOutput: lv('forceOutput'),
    pronoun: i.pronoun,
    powers,
    ...(favoured?.length ? { favoured } : {}),
    forms,
    state: {},
    ...(side === 'sith' ? { vsMundane: sithVsMundane(i, temperament) } : {}),
  };
}

/**
 * A Sith's way against non-Force foes (m9-sith-vs-mundane 4): Inquisitors past their training go to the Force; Warriors and acolytes (any
 * Sith in training fights as a Warrior, with less Force to spend) have blade pride unless the seeded roll makes them Force-first: the
 * composed temperaments' share times a Force Control factor.
 */
function sithVsMundane(i: NpcKitInput, temperament: Temperament): NonNullable<NpcForceKit['vsMundane']> {
  if (i.archetype === 'sithInquisitor' && !trainee(i.rank)) return 'inquisitor';
  const fc = i.levels['forceControl'] ?? 0;
  const fcF = interp([[FORCE_FIRST.fcLow, FORCE_FIRST.fcFloor], [FORCE_FIRST.fcHigh, 1]], fc);
  const p = (FORCE_FIRST.byTemperament[temperament] ?? 0) * fcF;
  return nextFloat(seedRng(`${i.seed}:forceFirst`))[0] < p ? 'forceFirst' : 'pride';
}

/** Not a Force user (m9-sith-vs-mundane 2): no Force resistance, no kit, no Force defences. */
export const isMundane = (f: Fighter): boolean => (f.forceResistance ?? 0) <= 0 && !f.npcForce && !f.defense;

/** A non-Force foe fighting beside others (brief 4's group): the player with a partner or allies, or more than one foe engaged. */
const inGroup = (s: DuelState, side: SideId, foe: Fighter): boolean => (side === 'B' ? !!foe.partner || !!foe.help : s.opponents.filter((o) => !o.out && !o.engagedElsewhere && isMundane(o)).length > 1);

/** The scene constraint binding this NPC now (m9-sith-vs-mundane 3), or null. */
const constrainedBy = (s: DuelState, id: string): boolean => !!s.constraint && !s.constraint.used && s.constraint.npcId === id;

/** The form a Marauder fights in (A7): Juyo or Ataru when known near its best form's level, else its best. */
export function marauderForm(forms: Readonly<Record<string, number>>): string | null {
  const best = Math.max(0, ...Object.values(forms));
  const pick = MARAUDER_FORMS.map((f) => [f, forms[f] ?? 0] as const).filter(([, l]) => l > 0 && l >= best * MARAUDER_FORM_SHARE).sort((a, b) => b[1] - a[1])[0];
  return pick ? pick[0] : null;
}

// ---------------------------------------------------------------- reading the fight

/** The load, as a fraction of capacity. */
export const loadOf = (f: Fighter): number => (f.caps.f > 0 ? forceFraction(f.meters.f, f.caps.f) : 1);
/** Where voluntary Force use stops (C1): the discipline's point, moved by the temperament's headroom; a triggered closer goes to 1.0. */
export function stopAt(k: NpcForceKit): number {
  if (k.closer && k.state.triggered) return 1;
  return NPC_STOP_AT[k.discipline] - TEMPERAMENT_HEADROOM[k.temperament];
}
/** Reliance by load (C2): full below 30%, half at 60%. */
export const relianceAt = (load: number): number => interp(RELIANCE_BY_LOAD, load);
/** May go past 1.0 (C3): only a reckless or enraged Sith. */
export const mayDrawDeeper = (k: NpcForceKit): boolean => k.side === 'sith' && (k.temperament === 'reckless' || k.temperament === 'marauder');
const pronounOf = (k: NpcForceKit): string => (k.pronoun === 'they' ? 'they' : k.pronoun);

/** The NPC's view of the fight this exchange (brief B's situations). */
interface Situation {
  dist: Band;
  engaged: boolean;
  /** The track against the NPC, in steps (positive = losing). */
  against: number;
  /** Ahead on the body (m9-overnight 1C4): its Vitality share above its foe's. Losing the track while ahead on the body is no danger. */
  aheadOnBody: boolean;
  hurt: boolean;
  foeBeaten: boolean;
  foeSpamming: boolean;
  foeMind: boolean;
  /** The foe's last Force action at the NPC was a lethal one (lightning, a choke, a strong Push). */
  lethal: boolean;
  foeShield: boolean;
  foeRanged: boolean;
  /** The foe is outside the Force and has an area weapon left (m9-overnight-followup 3): a grenade, a detonator, a rocket, flame. */
  foeArea: boolean;
  objects: ObjectSize | null;
}

const worstWound = (f: Fighter): Severity | null => f.wounds.filter((w) => w.healProgress < 1).reduce<Severity | null>((w, x) => (w === null || SEVERITIES.indexOf(x.severity) > SEVERITIES.indexOf(w) ? x.severity : w), null);

function situation(s: DuelState, ctx: DuelContext, side: SideId, f: Fighter, foe: Fighter): Situation {
  const dist: Band = (side === 'B' ? f.band : foe.band) ?? 'engaged';
  const foeSide: SideId = side === 'B' ? 'A' : 'B';
  const recent = s.log.filter((r) => r.n > s.exchange - SITUATION.window && r.force && r.force.side === foeSide);
  const worst = worstWound(f);
  const objs = Object.values(ctx.bandTerrain ?? {}).flat().map((id) => TERRAIN_BY_ID.get(id ?? '')?.objects?.size).find((x) => x !== undefined) ?? null;
  return {
    dist,
    engaged: dist === 'engaged',
    against: side === 'B' ? s.advantage : -s.advantage,
    aheadOnBody: f.vitality / Math.max(1e-9, f.maxVitality) > foe.vitality / Math.max(1e-9, foe.maxVitality),
    hurt: f.vitality <= SITUATION.badlyHurt * f.maxVitality || (worst !== null && SEVERITIES.indexOf(worst) >= SEVERITIES.indexOf('severe')),
    foeBeaten: foe.vitality <= SITUATION.foeBeaten * foe.maxVitality,
    foeSpamming: recent.length >= SITUATION.spamming,
    foeMind: recent.some((r) => r.force!.kind === 'mindTrick'),
    // Lethal: lightning, a choke, or a Push that landed the NPC hard (a strong one: it did harm).
    lethal: recent.some((r) => r.force!.kind === 'lightning' || r.force!.kind === 'choke' || (r.force!.kind === 'push' && r.force!.damage !== null)),
    foeShield: !!foe.defense?.shield,
    foeRanged: isRanged(foe),
    foeArea: outsideForce(foe) && areaMeansReady(foe, undefined).length > 0,
    objects: objs as ObjectSize | null,
  };
}

/** The Force action kind a power resolves as (the NPC-only ones resolve here). */
const KIND_OF: Readonly<Record<NpcPower, ForceActionKind>> = { push: 'push', pull: 'pull', choke: 'choke', lightning: 'lightning', throw: 'throw', mindTrick: 'mindTrick', saberThrow: 'saberThrow', barrier: 'barrier', heal: 'heal', aura: 'aura', speed: 'speed', jump: 'jump', breach: 'breach' };
/** Attack powers: heavy effort may apply; the closer chooses among these. */
const ATTACK_POWERS: readonly NpcPower[] = ['lightning', 'choke', 'push', 'saberThrow', 'throw', 'pull'];
const HEAVY_OK: ReadonlySet<NpcPower> = new Set(['push', 'lightning', 'choke', 'throw']);

/** Whether a power reaches the foe from here (D-721's reach; `close` needs distance to close; Heal Self needs to be out of blade reach). */
function reaches(p: NpcPower, x: Situation, def: NpcPowerDef): boolean {
  if (p === 'speed' || p === 'jump') return bandIndex(x.dist) >= bandIndex('close');
  if (p === 'heal') return !x.engaged;
  if (p === 'barrier' || p === 'aura' || p === 'breach') return true;
  void def;
  return forceBandMod(KIND_OF[p], undefined, x.dist) !== null;
}

/** Comfort (C5): the step's weight, a threshold only just met, a power blocked twice, the same twice in a row, a sheet's favourite. */
function comfort(k: NpcForceKit, p: NpcPower, def: NpcPowerDef, desperate: boolean, closerOn: boolean): number {
  let w = def.step >= 1 - 1e-6 ? COMFORT.mastered : def.step >= 0.8 - 1e-6 ? COMFORT.practised : COMFORT.known;
  if (def.threshold > 0 && def.level < def.threshold + COMFORT.nearThreshold && !desperate) w *= COMFORT.nearThresholdWeight;
  if ((k.state.blocked?.[p] ?? 0) >= 2) w *= closerOn ? 0 : COMFORT.blockedTwice;
  if (k.state.last === p && !closerOn) w *= COMFORT.repeat;
  if (k.favoured?.includes(p)) w *= SHEET_FAVOURED_WEIGHT;
  return w;
}

/** The estimated load of a power (to keep an emergency within 1.0): base x effort x mastery x CI strain, as forceActionOnly charges it. */
function costOf(k: NpcForceKit, p: NpcPower, effort: ForceEffort): number {
  const def = k.powers[p]!;
  const base = p === 'barrier' ? 0.2 : p === 'saberThrow' ? SABER_THROW.baseLoad : p === 'speed' ? (FORCE_BASE_LOAD['forceSpeed'] ?? 0.15) : p === 'jump' ? (FORCE_BASE_LOAD['forceJump'] ?? 0.1) : p === 'heal' ? (FORCE_BASE_LOAD['forcePush'] ?? 0.15) : p === 'aura' ? RESISTANCE.auraSustain : (FORCE_BASE_LOAD[POWER_SOURCE[p as 'push']?.skill ?? 'forcePush'] ?? 0.2);
  if (p === 'speed' || p === 'jump') return base;
  const ci = combatIntegration(def.level, k.ci);
  return forceLoadPerUse(base, p === 'heal' ? 'heavy' : effort, def.level, ci.strainMult);
}

/** A decision: the power, its effort, why, and whether it is an emergency past the stopping point (or past 1.0). */
export interface NpcDecision {
  power: NpcPower;
  effort: ForceEffort;
  why: string;
  emergency?: boolean;
  deeper?: boolean;
  /** Speed out of blade reach (breaking contact) rather than closing. */
  escape?: boolean;
}

/** Weighted pick (the dice continue the stream). */
function pick<T extends { w: number }>(rng: RngState, xs: readonly T[]): [T | null, RngState] {
  const total = xs.reduce((a, x) => a + x.w, 0);
  if (!(total > 0)) return [null, rng];
  const [u, r] = nextFloat(rng);
  let acc = 0;
  for (const x of xs) {
    acc += x.w / total;
    if (u < acc) return [x, r];
  }
  return [xs[xs.length - 1]!, r];
}

/**
 * The NPC's choice this exchange (brief B-D): null = a blade exchange. Emergencies first when at or past its stopping point (C3); else the
 * voluntary roll: reliance x load, raised when the situation calls for the Force; then the action by weight.
 */
export function decideNpc(s: DuelState, ctx: DuelContext, side: SideId, f: Fighter, foe: Fighter, rng0: RngState): [NpcDecision | null, RngState] {
  const k = f.npcForce!;
  const st = k.state;
  if (st.spent || st.backlashed || f.out) return [null, rng0];
  const x = situation(s, ctx, side, f, foe);
  const load = loadOf(f);
  const stop = stopAt(k);
  const closerOn = k.closer && st.triggered === true;
  const desperate = x.against >= SITUATION.losingBadly || x.hurt;
  // Re-gripping (m9-overnight 4.4): a hold on this foe broken in the last REGRIP_WAIT exchanges: no choke or held lightning on it yet.
  const regrip = isMundane(foe) && s.log.some((r) => r.n > s.exchange - REGRIP_WAIT && r.force?.held?.result === 'broken' && (r.force.side === side) && r.targetId === (side === 'B' ? f.id : foe.id));
  const has = (p: NpcPower): boolean => !!k.powers[p] && reaches(p, x, k.powers[p]!) && !(regrip && (p === 'choke' || p === 'lightning'));
  let rng = rng0;
  // Emergencies (C3): at or past the stopping point, only these, and only up to 1.0 (a reckless or enraged Sith past it).
  if (load >= stop && !closerOn) {
    const em: NpcDecision[] = [];
    if (x.lethal && has('barrier') && !f.defense?.shield) em.push({ power: 'barrier', effort: 'standard', why: 'a barrier against a lethal Force attack' });
    // Only in real danger (m9-overnight 1C4; playtest 9: Vorn's "escape Push, losing badly in blade reach" while she led): in blade reach,
    // the track at least losingBadly against it, and not ahead on the body. The reason names the track.
    if (x.engaged && x.against >= SITUATION.losingBadly && !x.aheadOnBody && has('push')) em.push({ power: 'push', effort: 'standard', why: `an escape Push, losing badly in blade reach (track ${x.against} against)` });
    if (x.hurt && has('heal')) em.push({ power: 'heal', effort: 'heavy', why: 'Heal Self to stay up' });
    const first = em[0];
    if (!first) return [null, rng];
    const over = load + costOf(k, first.power, first.effort) / Math.max(1e-9, f.caps.f) > 1;
    if (over && !mayDrawDeeper(k)) return [null, rng];
    let u: number;
    [u, rng] = nextFloat(rng);
    if (u >= SITUATION.emergencyChance) return [null, rng];
    return [{ ...first, emergency: true, ...(over ? { deeper: true } : {}) }, rng];
  }
  // The voluntary roll (C2): reliance falling with load; a triggered closer's rising instead (D).
  const cands: { power: NpcPower; w: number; why: string; situational: boolean; escape?: boolean }[] = [];
  const add = (p: NpcPower, w: number, why: string, situational = false, escape = false): void => {
    if (!has(p) || w <= 0) return;
    if (bound && CONSTRAINT_FORBIDS.includes(p)) return;
    const c = comfort(k, p, k.powers[p]!, desperate, closerOn) * uncounterable(p);
    if (c > 0) cands.push({ power: p, w: w * c * (situational ? SITUATION.situationBoost : 1), why, situational, ...(escape ? { escape } : {}) });
  };
  if (f.saberLost) return [null, rng];
  // Against a non-Force foe (m9-sith-vs-mundane 4): blade pride keeps a Warrior on the blade until pressed; an Inquisitor and the Force-first
  // lean on the Force about twice as hard, the attacks no soldier can counter first.
  const vsM = k.side === 'sith' && isMundane(foe) ? (k.vsMundane ?? null) : null;
  if (vsM === 'pride' && !st.pressed && !closerOn) return [null, rng];
  const leaning = vsM === 'inquisitor' || vsM === 'forceFirst';
  const uncounterable = (p: NpcPower): number => (!leaning || !ATTACK_POWERS.includes(p) && p !== 'mindTrick' ? 1 : UNCOUNTERABLE.includes(p) ? SITH_VS_MUNDANE.uncounterable : SITH_VS_MUNDANE.counterable);
  // A scene constraint (brief 3): no lethal Force near what it protects (lightning, a thrown object or saber).
  const bound = constrainedBy(s, f.id);
  if (x.foeShield) add('breach', ACTION_WEIGHTS.breach, "Force Breach on the foe's shield", true);
  if (x.foeMind && !f.defense?.aura) add('aura', ACTION_WEIGHTS.aura, 'the aura against mind powers', true);
  if (x.foeSpamming && !f.defense?.shield) add('barrier', ACTION_WEIGHTS.barrier, 'a barrier against the Force powers coming at it', true);
  if (x.hurt) add('heal', ACTION_WEIGHTS.heal, 'Heal Self out of blade reach', true);
  // A deliberate barrier against area weapons (m9-overnight-followup 3; the held shield's usual load and wear): no saber turns a blast.
  if (x.foeArea && !f.defense?.shield) add('barrier', ACTION_WEIGHTS.barrier * NPC_TOOLS.barrierWeight, 'a barrier against the grenades and rockets', true);
  if (x.engaged) {
    if (x.against >= SITUATION.losing) {
      add('push', ACTION_WEIGHTS.push, 'a Push to break contact', true);
      add(k.powers.speed ? 'speed' : 'jump', ACTION_WEIGHTS.close, 'Force Speed out of blade reach', true, true);
    } else add('push', ACTION_WEIGHTS.push, 'a Push');
    add('choke', ACTION_WEIGHTS.choke, 'a choke');
    add('lightning', ACTION_WEIGHTS.lightning, 'lightning');
    add('mindTrick', ACTION_WEIGHTS.mindTrick, 'a mind trick');
  } else {
    const reach = ['short', 'medium'].includes(x.dist);
    add('push', ACTION_WEIGHTS.push, 'a Push at range', reach);
    if (!isRanged(f)) add('pull', ACTION_WEIGHTS.pull, 'a Pull to drag the foe in', reach);
    if (hasSaber(f)) add('saberThrow', ACTION_WEIGHTS.saberThrow, 'a saber throw at range', reach);
    add('lightning', ACTION_WEIGHTS.lightning, 'lightning', reach);
    if (x.objects) add('throw', ACTION_WEIGHTS.throw, 'a Force throw', reach);
    add('choke', ACTION_WEIGHTS.choke, 'a choke');
    add('mindTrick', ACTION_WEIGHTS.mindTrick, 'a mind trick');
    if (!isRanged(f)) add(k.powers.speed ? 'speed' : 'jump', ACTION_WEIGHTS.close * (x.foeRanged ? 1.5 : 1), x.foeRanged ? 'closing on a shooter with the Force' : 'closing with the Force', reach || x.foeRanged);
    if (x.foeRanged && !f.defense?.shield) add('barrier', ACTION_WEIGHTS.barrier * 0.5, 'a barrier against the shooting', true);
  }
  // Bound by a whipcord (m9-mandalorian-kit 4): only a Push or a pull on the cord's wielder frees it with the Force; else it cuts free.
  if (f.bound) for (let i = cands.length - 1; i >= 0; i--) if (cands[i]!.power !== 'push' && cands[i]!.power !== 'pull') cands.splice(i, 1);
  if (!cands.length) return [null, rng];
  let p = closerOn ? Math.min(CLOSER_RELIANCE.max, k.reliance * CLOSER_RELIANCE.mult) : k.reliance * relianceAt(load);
  if (!closerOn && leaning) p = Math.min(SITH_VS_MUNDANE.maxReliance, p * (vsM === 'inquisitor' ? SITH_VS_MUNDANE.inquisitorMult : SITH_VS_MUNDANE.forceFirstMult));
  if (!closerOn && cands.some((c) => c.situational)) p = Math.min(0.9, p * SITUATION.situationBoost);
  const [u, rngU] = nextFloat(rng);
  rng = rngU;
  if (u >= p) return [null, rng];
  // A triggered closer (D): its strongest attack, mastered first, aimed to finish; a power blocked twice is skipped (comfort 0).
  let chosen: (typeof cands)[number] | null;
  if (closerOn) {
    const attacks = cands.filter((c) => ATTACK_POWERS.includes(c.power)).sort((a, b) => Number(k.powers[b.power]!.step >= 1) - Number(k.powers[a.power]!.step >= 1) || k.powers[b.power]!.level - k.powers[a.power]!.level);
    chosen = attacks[0] ?? null;
    if (!chosen) [chosen, rng] = pick(rng, cands);
  } else [chosen, rng] = pick(rng, cands);
  if (!chosen) return [null, rng];
  // Heavy effort only while load is low or the moment is decisive (C5); a closer always.
  const decisive = x.foeBeaten || x.against >= SITUATION.losingBadly;
  // A constraint allows no reckless effort (brief 3): a heavy Push or choke could break what it protects.
  const effort: ForceEffort = HEAVY_OK.has(chosen.power) && !bound && (closerOn || load < HEAVY_EFFORT_UNDER || decisive) ? 'heavy' : chosen.power === 'heal' ? 'heavy' : 'standard';
  // Voluntary use never crosses the stopping point by its own cost unless the closer (D) or the cost is all it has left to spend.
  return [{ power: chosen.power, effort, why: chosen.why, ...(chosen.escape ? { escape: true } : {}) }, rng];
}

// ---------------------------------------------------------------- acting

const withFighter = (s: DuelState, f: Fighter): DuelState => (f.id === s.a.id ? { ...s, a: f } : { ...s, opponents: s.opponents.map((o) => (o.id === f.id ? f : o)) });
const fighterIn = (s: DuelState, id: string): Fighter | undefined => (s.a.id === id ? s.a : s.opponents.find((o) => o.id === id));
const withState = (f: Fighter, st: Partial<NpcForceState>): Fighter => (f.npcForce ? { ...f, npcForce: { ...f.npcForce, state: { ...f.npcForce.state, ...st } } } : f);

/** The outcomes that count as the foe stopping a power (brief C5: "a power the foe has resisted or blocked twice is used less"). */
export const BLOCKED: ReadonlySet<string> = new Set(['forceResisted', 'willResisted', 'deflected', 'shielded', 'shieldResisted', 'caught', 'cut', 'dodged', 'absorbed', 'forceImmune', 'immune', 'interrupted', 'coverHeld', 'coverShoved', 'immovable']);

/** The closer's turn at the trigger (D): goes all in, and a Warrior or Guardian shifts into its most aggressive known form. */
function closerTurn(s: DuelState, side: SideId, f0: Fighter, notes: string[]): DuelState {
  const k = f0.npcForce!;
  let f = withState(f0, { triggered: true });
  notes.push(`${f.name} is going all in: the Force drawn hard to finish it (a closer at ${(loadOf(f) * 100).toFixed(0)}% load)`);
  let st = s;
  if (k.archetype === 'sithWarrior' || k.archetype === 'jediGuardian') {
    const order = CLOSER_FORMS[k.side === 'jedi' ? 'jedi' : 'sith'];
    const known = order.filter((x) => (k.forms[x] ?? 0) > 0);
    const best = Math.max(0, ...known.map((x) => k.forms[x]!));
    const to = known.find((x) => k.forms[x]! >= best * CLOSER_FORM_NEAR_BEST) ?? null;
    // A scene constraint (m9-sith-vs-mundane 3): no reckless blows, so no all-out switch or aggressive stance.
    if (constrainedBy(st, f.id)) {
      notes.push(`${f.name} holds back from reckless blows (it must protect ${st.constraint!.what})`);
      return withFighter(st, f);
    }
    if (to && to !== f.form && hasSaber(f) && !f.saberLost) {
      // The mid-duel form switch (D-708): one advantage step toward the foe; the foe's read on the old form no longer applies (it reads the
      // new one from what it has seen of it: off guard when that is less).
      const foe = side === 'B' ? st.a : currentTarget(st);
      const readOld = foe ? readBonus(foe, f) : 0;
      f = withState({ ...f, form: to, skillId: to, level: k.forms[to]! }, { switchedTo: to });
      const readNew = foe ? readBonus(foe, f) : 0;
      st = { ...st, advantage: Math.max(-5, Math.min(5, st.advantage + (side === 'B' ? 1 : -1))) };
      notes.push(`${f.name} shifts into ${FORM_NAME[to] ?? to} (form change: one step of advantage given up${foe && readOld - readNew > 0.05 ? `; ${foe.name}'s read drops from +${readOld.toFixed(1)} to +${readNew.toFixed(1)}: caught off guard` : ''})`);
    } else if (!to || to === f.form) {
      if (f.stance !== 'aggressive') {
        f = { ...f, stance: 'aggressive' };
        notes.push(`${f.name} takes the aggressive stance${to === f.form ? ` (already in ${FORM_NAME[to!] ?? to})` : ' (no aggressive form known)'}`);
      }
    }
  }
  return withFighter(st, f);
}
const FORM_NAME: Readonly<Record<string, string>> = { juyo: 'Juyo', vaapad: 'Vaapad', djemSo: 'Djem So', ataru: 'Ataru', shien: 'Shien' };

/** A record for an NPC-only action (heal, aura, speed, jump, breach), shaped like forceActionOnly's so the card and the narrator read it. */
function npcOnlyRecord(s: DuelState, side: SideId, user: Fighter, foe: Fighter, kind: ForceActionKind, x: { user: BasicRoll | null; dc: number | null; success: boolean; outcome: ForceActionRecord['outcome']; load: number; backlash: number; collapse: boolean; line: string; level: number; ci: number; seconds: number }): ExchangeRecord {
  const ci = combatIntegration(x.level, x.ci);
  const force: ForceActionRecord = { kind, abilityId: ABILITY_OF[kind] ?? kind, side, user: x.user, resist: null, resistKind: null, dc: x.dc, margin: x.user && x.dc !== null ? x.user.total - x.dc : 0, success: x.success, outcome: x.outcome, misfire: false, load: x.load, backlashMental: x.backlash, collapse: x.collapse, damage: null, ci, seconds: x.seconds, effUser: ci.effectiveLevel, effTarget: 0 };
  return { n: s.exchange + 1, kind: 'force', targetId: side === 'B' ? user.id : foe.id, rollA: side === 'A' ? x.user : null, rollB: side === 'B' ? x.user : null, margin: 0, advBefore: s.advantage, advAfter: s.advantage, striker: null, hit: null, maneuver: null, effA: 0, effB: 0, seconds: x.seconds, notes: [x.line], surprise: false, force };
}
const ABILITY_OF: Partial<Record<ForceActionKind, string>> = { heal: 'forceHealSelf', aura: 'forceControl', speed: 'forceSpeed', jump: 'forceJump', breach: 'forceBreach' };

/** Heal Self, the aura, Speed and a leap, Force Breach: resolved here (A3; B). Each pays its load through the backlash check. */
function npcOnlyAction(s0: DuelState, side: SideId, user0: Fighter, foe0: Fighter, d: NpcDecision): { s: DuelState; record: ForceActionRecord } {
  const k = user0.npcForce!;
  const def = k.powers[d.power]!;
  let rng = s0.rng;
  let user = user0;
  let foe = foe0;
  let s = s0;
  const ci = combatIntegration(def.level, k.ci);
  let roll: BasicRoll | null = null;
  let dc: number | null = null;
  let success = true;
  let outcome: ForceActionRecord['outcome'] = 'success';
  let line: string;
  let load: number;
  if (d.power === 'heal') {
    // One severity step of the worst wound a use (A3): d20 + Heal Self (CI cut named) vs the wound's difficulty; a heavy Push's load.
    const worst = user.wounds.filter((w) => w.healProgress < 1).sort((a, b) => SEVERITIES.indexOf(b.severity) - SEVERITIES.indexOf(a.severity))[0];
    dc = dcForRating(HEAL_SELF.dcRating[worst?.severity ?? 'minor'] ?? 10);
    [roll, rng] = basicRoll(rng, ci.effectiveLevel, [], [{ source: def.label, value: def.level / 10 }, ...(ci.effectiveLevel !== def.level ? [{ source: `combat integration (${CI_TRACK_TEXT[ciTargetOf(foe, 'push').forceUser ? 'force' : 'other']})`, value: (ci.effectiveLevel - def.level) / 10 }] : [])]);
    success = !!worst && roll.natural !== 'nat1' && roll.total >= dc;
    outcome = !worst ? 'skillTooLow' : roll.natural === 'nat1' ? 'natural1' : success ? 'success' : 'skillTooLow';
    load = healSelfLoad(def.level, 1, ci.strainMult);
    if (success && worst) {
      const lower = SEVERITIES[SEVERITIES.indexOf(worst.severity) - 1];
      user = { ...user, wounds: lower ? user.wounds.map((w) => (w.id === worst.id ? { ...w, severity: lower } : w)) : user.wounds.filter((w) => w.id !== worst.id) };
    }
    line = `${user.name}: Heal Self ${success ? `succeeds: the ${worst!.severity} wound to the ${worst!.part.replace(/([A-Z])/g, ' $1').toLowerCase()} eases a step` : 'fails: the roll fell short of the difficulty'} (${rollLine(roll)} vs DC ${dc})`;
  } else if (d.power === 'aura') {
    load = forceLoadPerUse(RESISTANCE.auraSustain, 'standard', def.level, ci.strainMult);
    user = user.defense ? { ...user, defense: { ...user.defense, aura: true } } : user;
    line = `${user.name}: raises the Force resistance aura (+${RESISTANCE.auraBonus} against Force powers while held; ${def.label})`;
  } else if (d.power === 'speed' || d.power === 'jump') {
    load = FORCE_BASE_LOAD[d.power === 'speed' ? 'forceSpeed' : 'forceJump'] ?? 0.1;
    const from = (side === 'B' ? user.band : foe.band) ?? 'engaged';
    const to: Band = d.escape ? 'close' : stepBand(from, -2);
    if (side === 'B') user = { ...user, band: to };
    else foe = { ...foe, band: to };
    // Out of blade reach with Force Speed (breaking contact): the track back to even; no free strike (too fast to follow).
    if (d.escape) s = { ...s, advantage: 0 };
    line = d.escape ? `${user.name} breaks contact with Force Speed: out of blade reach to ${BAND_TEXT.close} (the track back to even)` : `${user.name} closes ${d.power === 'speed' ? 'with Force Speed' : 'with a Force leap'} from ${BAND_TEXT[from]} to ${to === 'engaged' ? 'blade reach' : BAND_TEXT[to]}`;
  } else {
    // Force Breach on the foe's held shield (B10): its strength against the shield's.
    load = forceLoadPerUse(0.3, 'standard', def.level, ci.strainMult);
    const sh = foe.defense?.shield;
    if (sh && foe.defense) {
      let b: { breach: BasicRoll; shield: BasicRoll; broken: boolean };
      [b, rng] = breachContest(rng, def.level, sh.strength);
      roll = b.breach;
      success = b.broken;
      outcome = success ? 'success' : 'shieldResisted';
      if (success) foe = { ...foe, defense: { ...foe.defense, shield: null } };
      line = `${user.name}: Force Breach ${success ? `tears ${foe.name}'s ${sh.power} down` : `fails against ${foe.name}'s ${sh.power}`} (${rollLine(b.breach)} vs ${rollLine(b.shield)})`;
    } else line = `${user.name}: Force Breach finds no shield to break`;
  }
  const fl = applyForceLoad({ p: user.meters.p, m: user.meters.m ?? 0, f: user.meters.f }, user.caps.f, load);
  const [collapse, r2] = rollCollapse(rng, fl.overLimit);
  rng = r2;
  user = { ...user, meters: { ...user.meters, f: fl.meters.f, ...(user.meters.m !== undefined || fl.backlashMental > 0 ? { m: fl.meters.m } : {}) }, out: user.out || collapse };
  if (collapse) line += `; ${user.name} collapses from Force backlash: out of the fight`;
  const [secs, r3] = nextInt(rng, EXCHANGE_SECONDS.min, EXCHANGE_SECONDS.max);
  rng = r3;
  const rec = npcOnlyRecord(s, side, user, foe, KIND_OF[d.power], { user: roll, dc, success, outcome, load, backlash: fl.backlashMental, collapse, line, level: def.level, ci: k.ci, seconds: secs });
  s = withFighter(withFighter(s, user), foe);
  s = settleEnd({ ...s, rng, exchange: s.exchange + 1, seconds: s.seconds + secs, log: [...s.log, rec], spentNow: null });
  return { s, record: rec.force! };
}

/** Pronoun-aware phrase: "draws deeper than she should". */
const deeperText = (f: Fighter): string => `${f.name} draws deeper than ${pronounOf(f.npcForce!)} should`;

/**
 * One NPC's turn (brief B-D): drops a held shield whose threat has passed, turns the closer at its trigger, decides, and acts. Returns null
 * when it takes a blade exchange (and changed nothing).
 */
function npcTurn(s0: DuelState, ctx: DuelContext, day: number, side: SideId, id: string): { s: DuelState; notes: string[]; acted: boolean } | null {
  let s = s0;
  const notes: string[] = [];
  let f = fighterIn(s, id)!;
  const foe = side === 'B' ? s.a : currentTarget(s);
  if (!foe || foe.out) return null;
  const k = f.npcForce!;
  let changed = false;
  // A held shield drops when the threat it answers stops, or past the stopping point except against a lethal attack (C4).
  if (f.defense?.shield?.mode === 'self') {
    const x = situation(s, ctx, side, f, foe);
    const threat = x.foeSpamming || x.lethal || (x.foeRanged && !x.engaged);
    if (!threat || (loadOf(f) >= stopAt(k) && !x.lethal)) {
      notes.push(`${f.name} lets the ${f.defense.shield.power} drop${threat ? ' (past the point it keeps in reserve)' : ' (the threat it answered has passed)'}`);
      f = { ...f, defense: { ...f.defense, shield: null } };
      s = withFighter(s, f);
      changed = true;
    }
  }
  // Blade pride against a non-Force foe (m9-sith-vs-mundane 4): pressure builds while the track is against it or it is badly hurt, twice as
  // fast against a group; at the mark it turns to the Force.
  if (k.side === 'sith' && k.vsMundane === 'pride' && !k.state.pressed && isMundane(foe)) {
    const x = situation(s, ctx, side, f, foe);
    const add = ((x.against >= 1 ? PRIDE.behind : 0) + (x.hurt ? PRIDE.hurt : 0)) * (inGroup(s, side, foe) ? PRIDE.groupMult : 1);
    if (add > 0) {
      const pressure = (k.state.pressure ?? 0) + add;
      const pressed = pressure >= PRIDE.breakAt;
      f = withState(f, { pressure, pressed });
      s = withFighter(s, f);
      changed = true;
      if (pressed) notes.push(`${f.name} is pressed: blade pride gives way and ${pronounOf(k)} turns to the Force`);
    }
  }
  // A scene constraint (m9-sith-vs-mundane 3): its lethal Force held back near what it protects, said once.
  if (constrainedBy(s, f.id) && !k.state.heldBack) {
    const barred = CONSTRAINT_FORBIDS.filter((p) => k.powers[p as NpcPower]).map((p) => (p === 'saberThrow' ? 'saber throws' : p === 'throw' ? 'thrown objects' : p));
    if (barred.length) {
      f = withState(f, { heldBack: true });
      s = withFighter(s, f);
      changed = true;
      notes.push(`constraint: ${f.name} holds back ${barred.join(', ')} and every reckless blow: ${pronounOf(k)} must protect ${s.constraint!.what}`);
    }
  }
  // The closer's trigger (D): at about 60% load, it goes all in.
  if (k.closer && !k.state.triggered && !k.state.spent && loadOf(f) >= CLOSER_TRIGGER) {
    s = closerTurn(s, side, f, notes);
    f = fighterIn(s, id)!;
    changed = true;
  }
  // A dropped saber comes back first (D-193): a recall, when the Force is there to spend.
  let decision: NpcDecision | null = null;
  let rng = s.rng;
  if (f.saberLost && !k.state.spent && !k.state.backlashed && loadOf(f) < 1) decision = { power: 'saberThrow', effort: 'standard', why: 'recalling the dropped saber' };
  else [decision, rng] = decideNpc(s, ctx, side, f, foe, rng);
  s = { ...s, rng };
  if (!decision) return changed || rng !== s0.rng ? { s, notes, acted: false } : null;
  if (side === 'B') s = { ...s, target: s.opponents.findIndex((o) => o.id === id) };
  const before = s;
  const loadBefore = loadOf(f);
  let record: ForceActionRecord;
  const recallNow = f.saberLost && decision.why === 'recalling the dropped saber';
  const kind: ForceActionKind = recallNow ? 'recall' : KIND_OF[decision.power];
  if (kind === 'heal' || kind === 'aura' || kind === 'speed' || kind === 'jump' || kind === 'breach') {
    const r = npcOnlyAction(s, side, f, foe, decision);
    s = r.s;
    record = r.record;
  } else {
    const def = recallNow ? { level: f.defense?.catchStrength ?? k.powers.saberThrow?.level ?? 0, label: 'Saber recall' } : k.powers[decision.power]!;
    const r = forceActionOnly(s, { side, kind, level: def.level, ci: k.ci, effort: decision.effort, forceOutput: k.forceOutput, levelLabel: def.label, ...((def as NpcPowerDef).appId && kind !== 'barrier' && kind !== 'saberThrow' && kind !== 'throw' && kind !== 'choke' ? { appId: (def as NpcPowerDef).appId! } : {}), ...(kind === 'throw' ? { objectSize: situation(s, ctx, side, f, foe).objects ?? 'small' } : {}) }, day, ctx);
    s = r.state;
    record = r.record;
  }
  // The record carries why and the load after (F); the kit its state (C5, D).
  const after = fighterIn(s, id) ?? f;
  const loadAfter = loadOf(after);
  const idx = before.log.length;
  const npcInfo = { why: decision.why, loadAfter, ...(decision.emergency ? { emergency: true } : {}), ...(decision.deeper || (loadBefore <= 1 && loadAfter > 1) ? { deeper: true } : {}), ...(k.closer && after.npcForce?.state.triggered ? { closer: true } : {}) };
  s = { ...s, log: s.log.map((r, i) => (i === idx && r.force ? { ...r, force: { ...r.force, npc: npcInfo }, notes: [`${r.notes[0] ?? ''} [${decision!.why}${decision!.effort === 'heavy' && kind !== 'heal' ? ', heavy effort' : ''}; load ${(loadAfter * 100).toFixed(0)}%]`, ...r.notes.slice(1)] } : r)) };
  let g = fighterIn(s, id);
  if (!g) return { s, notes, acted: true };
  const blocked = BLOCKED.has(record.outcome) ? { blocked: { ...(g.npcForce!.state.blocked ?? {}), [decision.power]: (g.npcForce!.state.blocked?.[decision.power] ?? 0) + 1 } } : {};
  g = withState(g, { last: decision.power, uses: (g.npcForce!.state.uses ?? 0) + 1, ...blocked, ...(g.npcForce!.state.firstForceAt === undefined ? { firstForceAt: before.exchange + 1 } : {}) });
  // Strain shown once it passes the mark (F), and drawing deeper past 1.0 (C3).
  if (!g.npcForce!.state.straining && loadAfter >= STRAIN_SHOWN_AT) {
    g = withState(g, { straining: true });
    notes.push(`${g.name} is straining (Force load ${(loadAfter * 100).toFixed(0)}%)`);
  }
  if (loadAfter > 1 && !g.npcForce!.state.deeper) {
    g = withState(g, { deeper: true });
    notes.push(`${deeperText(g)} (Force load ${(loadAfter * 100).toFixed(0)}%, past the limit: backlash risk)`);
  }
  // Backlash (C6): the same rules as the player; the NPC then fights on with the blade, defends, or withdraws (Sith).
  if (record.backlashMental > 0 && !g.out) {
    g = withState(g, { backlashed: true });
    notes.push(`${g.name} suffers Force backlash (+${record.backlashMental.toFixed(2)} mental load): no more Force this fight; ${k.side === 'sith' && (g.withdraw ?? 0) > 0 ? 'fights on with the blade, or withdraws' : 'fights on with the blade'}`);
  }
  // The closer spent (D): it reached 1.0 with the foe standing: no Force for the rest of the fight, a blade penalty, and a Sith withdraws.
  if (k.closer && g.npcForce!.state.triggered && !g.npcForce!.state.spent && loadAfter >= 1 && !foe.out) {
    g = withState({ ...g, spentPenalty: { value: SPENT_PENALTY.value, left: SPENT_PENALTY.exchanges } }, { spent: true });
    notes.push(`${g.name} is spent: the Force gives out (no more Force this fight; ${SPENT_PENALTY.value} on the blade for ${SPENT_PENALTY.exchanges} exchanges)`);
    if (k.side === 'sith' && side === 'B' && !g.out) {
      g = { ...g, out: true, yielded: 'withdrew' };
      notes.push(`${g.name} withdraws: breaks off the fight and escapes, out of the fight`);
    }
  }
  s = withFighter(s, g);
  if (g.out) s = settleEnd(s);
  return { s, notes, acted: true };
}

/**
 * The NPC Force users' turns in one exchange (brief B): the foe faced (side B), then an NPC on the player's side (a hold's side A). Null
 * when nobody acted or changed anything. Never in a spar (no agreed Force spar exists yet: the brief's "Force powers only in an agreed
 * Force spar"), nor inside a Force-null bubble.
 */
export function npcExchangeTurn(s0: DuelState, ctx: DuelContext, day: number, foeId: string | null, _duringForce: boolean): { s: DuelState; notes: string[]; bForce: boolean; aForce: boolean } | null {
  if (ctx.sparring !== null || ctx.forceNegated) return null;
  let s = s0;
  const notes: string[] = [];
  let bForce = false;
  let aForce = false;
  let any = false;
  const b = foeId ? s.opponents.find((o) => o.id === foeId) : undefined;
  if (b?.npcForce && !b.out && !b.minion && !b.engagedElsewhere) {
    const r = npcTurn(s, ctx, day, 'B', b.id);
    if (r) {
      s = r.s;
      notes.push(...r.notes);
      bForce = r.acted;
      any = true;
    }
  }
  if (!s.end && s.a.npcForce && !s.a.out && currentTarget(s)) {
    const r = npcTurn(s, ctx, day, 'A', s.a.id);
    if (r) {
      s = r.s;
      notes.push(...r.notes);
      aForce = r.acted;
      any = true;
    }
  }
  return any ? { s, notes, bForce, aForce } : null;
}

/** Each NPC Force user's load after an exchange (G): a fraction of capacity, for the record. */
export function npcLoadSnapshot(s: DuelState): { npcLoad?: Record<string, number> } {
  const out: Record<string, number> = {};
  for (const f of [s.a, ...s.opponents]) if (f.npcForce && f.caps.f > 0) out[f.id] = Math.round(loadOf(f) * 1000) / 1000;
  return Object.keys(out).length ? { npcLoad: out } : {};
}

/**
 * What a sensing player reads of an NPC's Force (the Tactics card, F): "drawing on the Force", "straining", "draws deeper than she should",
 * "going all in", "spent", and its form switch. Empty for a fighter with no kit, or when nothing shows yet.
 */
export function npcForceStatus(f: Fighter): string[] {
  const k = f.npcForce;
  if (!k) return [];
  const st = k.state;
  const load = loadOf(f);
  const out: string[] = [];
  // The states by load (m9-overnight 1C5; playtest 9: Vorn read "straining" from exchange 30 to 93 at 87-99%): "spent" at 1.0, "nearly
  // spent" from its stopping point (its voluntary Force use is over), "straining" from STRAIN_SHOWN_AT; a closer "going all in" instead.
  const spent = st.spent || (load >= 1 - 1e-9 && !st.deeper);
  const nearly = !spent && !st.triggered && load >= stopAt(k);
  if (spent) out.push('spent');
  else if (st.triggered) out.push('going all in');
  else if (nearly) out.push('nearly spent');
  if (st.deeper && !spent) out.push(`draws deeper than ${pronounOf(k)} should`);
  else if (!spent && !nearly && !st.triggered && load >= STRAIN_SHOWN_AT) out.push('straining');
  else if (!spent && !nearly && !st.triggered && (st.uses ?? 0) > 0) out.push('drawing on the Force');
  if (st.backlashed && !spent) out.push('backlash: no more Force this fight');
  if (st.switchedTo) out.push(`shifted into ${FORM_NAME[st.switchedTo] ?? st.switchedTo}`);
  return out;
}
