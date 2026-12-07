// Training resolution (architecture §4 step b, §12): turns an intent's activity into one computeXp
// session and the engine events that apply it. Feature rule code: pure, reads other features
// through selectors. An unknown or locked activity is rejected with a reason and never mapped to a
// nearby one (D-07, skills-and-activities.md §2).
import { PATH_WORDS, pathsInWords, ranksInWords } from '../../data/pathWords';
import { locationPenalty, type Wound } from '../../engine/wounds';
import { ACCELERATED_PATH, FORCE_RICH_FACTOR, FRONT_PACE, INSTRUCTOR_SHARE, INTENSITY, MAJOR_NEXUS_FACTOR, NEXUS_SITE_FACTOR, ORDER_SPARRING_CLASSES, RECORDING_REVIEW_BONUS } from '../../data/progression.config';
import { forceFraction } from '../../engine/forceMeter';
import { sparringE, splitDrillXp, type SparE } from '../../engine/appliedExperience';
import { ACTIVITIES, ACTIVITY_BY_ID, DRILL_RATINGS, DRILL_RATING_NAMES, isPhysicalActivity, type ActivityDef, type Intensity, type Unlock } from '../../data/activities';
import { FORM_TRANSFER_HOURS, FORM_TRANSFER_SHARE, PASSION_DARK_PRESSURE_PER_HOUR, STEP_HOURS } from '../../data/progression.config';
import { CATEGORY_RULES, FORM_IDS, SKILL_BY_ID } from '../../data/skills';
import { FORCE_USER_MIN_LEVEL } from '../../data/forceResistance.config';
import { WARS } from '../../data/wars';
import { JARKAI_NIMAN_MIN } from '../../data/formMatchups';
import {
  STUB_ALIGNMENT_MULT,
  STUB_DARK_PRESSURE,
  STUB_INSTRUCTOR_LEAD,
  STUB_MASTER_LEAD,
  STUB_TEACHER_APTITUDE,
} from '../../data/stubs';
import { TRAINING_RECORD_BY_ID, type TrainingRecordDef } from '../../data/trainingRecords';
import { STYLE_BY_ID, STYLE_IDS } from '../../data/martialStyles';
import type { SpeciesId } from '../../data/entities.config';
import { serviceBranchOf } from '../../data/serviceRanks';
import { styleAccess } from '../../engine/martialStyles';
import { insightOpen } from '../../engine/playXp';
import { dateFromAbsDay } from '../../engine/calendar';
import { VAAPAD_MASTER_LEVEL, vaapadAccess, type VaapadTeacher } from './formAccess';
import { ageFactor } from '../../engine/ageFactor';
import { pickDrillRating, type Effort } from '../../engine/challenge';
import { FORCE_XP_TRIAL } from '../../engine/forceXpTrial';
import { forceSessionRating, recordChallenge, trialMeditation } from './forceXpTrialHook';
import { fmtRampHours, rampPending, rampStep, transferXp, type FormRamp } from '../../engine/forms';
import { saberGateOpen } from '../../data/initiateCurriculum';
import { selectSpillGate } from './spillGate';
import { computeTrainingXp, type SessionSplit, type TrainingResult } from '../../engine/computeXp';
import { levelExact, tierOf, xpForLevel } from '../../engine/curve';
import { skillLevel, skillTotalXp } from '../../engine/statFloor';
import { tirednessLabel } from '../../engine/fatigue';
import { instructionFactor } from '../../engine/instruction';
import { selectMasterTeacherHere } from '../duty/selectors';
import { clampCredit, paceCap } from '../../engine/paceClamp';
import { windowSums } from '../../engine/paceStore';
import { nextFloat, type RngState } from '../../engine/rng';
import { bodyDecline, isPhysicalStat } from '../../engine/ageing';
import { humanEquivalentAge, speciesLearning } from '../../engine/species';
import { conditionedCap, conditionedM, crossTalentMult, isAcceleratedSkill, isChannelEligible, isForceSkill, isForceXpSkill, speedM, stateMult, talentMult } from '../../engine/speed';
import { selectCurrentLocationId, selectLocationChain } from '../locations/selectors';
import { forceBonusAt, type NexusLeaning } from '../../data/forceNexus';
import { speciesDef } from '../../data/species';
import { APPLICATION_BY_ID, CURRICULUM_PHASE_OF_ROW, KNOWN_PRACTICE_MULT, LIGHTNING_MIN_OUTPUT, ORDER_TECHNIQUE_SHARE, SOURCE_NAMES, TECHNIQUE_BY_ID, curriculumFor, techniqueOfSkill, type TechniqueDef, type TechniqueSource } from '../../data/forceTechniques';
import { practiceRate, sourceRefusal, splitCurriculum, splitKnown, splitPlan, stepOf } from '../../engine/forceTechniques';
import { selectForceCountShown, selectTechniqueHours, selectTechniquePlan } from './selectors';
import type { GameState } from '../../state/gameState';
import type { GameEvent } from '../../state/types';
import { selectCharacter, selectExactAge, selectPath, selectTrainingAge } from '../character/selectors';
import { selectTraitLearning } from '../traits/selectors';
import { selectNow } from '../clock/selectors';
import { selectInjuredSkills, selectIsDying, selectIsIncapacitated, selectMeters } from '../health/selectors';
import { selectNpc, selectNpcAgeOrDefault, selectNpcLevel } from '../npcs/selectors';
import { covertDiscoveryChance, selectOrderPowerVerdict, selectRank } from '../ranks/selectors';
import { selectRelationship } from '../relationships/selectors';
import {
  selectBank,
  selectCapacities,
  selectDespairMult,
  selectDrillCeiling,
  selectE,
  selectForceCount,
  selectGriefMult,
  selectLevelExact,
  selectAgeing,
  selectNatural,
  selectTrainedPerformance,
  selectRust,
  selectSkillXp,
  selectStateOfMind,
} from './selectors';

/**
 * Who teaches a session (D-124, D-125). `npc` / `partner` are NPC refs; `record` an archive record or
 * holocron; `instructor` (Temple instructors), `master` (a master with no NPC named) and `peers`
 * (Temple peers, an even partner) are the Order stubs; `solo` trains alone (self-study when the form is
 * new, D-126).
 */
export type TrainingSource =
  | { kind: 'npc'; id: string }
  | { kind: 'partner'; id: string }
  | { kind: 'record'; id: string }
  | { kind: 'instructor' }
  | { kind: 'master' }
  | { kind: 'peers' }
  | { kind: 'solo' };

export interface TrainingRequest {
  activityId: string;
  intensity?: Intensity | undefined;
  /** The intent's skillId: picks the primary when the activity offers a choice. */
  skillId?: string | undefined;
  hours: number;
  teacherId?: string | null | undefined;
  partnerId?: string | null | undefined;
  /** Overrides teacherId / partnerId when present (routines, the Train panel). */
  source?: TrainingSource | undefined;
  /** The routine's effort picks the drill band (training-routines §3); default from the intensity. */
  drillEffort?: Effort | undefined;
  /** m8-skills (D-513): the melee style a style-training session trains (data/martialStyles.ts). */
  styleId?: string | undefined;
  /** m8-skills (D-513): the culture a culture-study session reads (a faction id; cultural insight). */
  culture?: string | undefined;
  /** m9-force-rework (D-709): the technique a technique-practice session practises (else skillId when it names one, else the plan). */
  techniqueId?: string | undefined;
  /**
   * D-710: hours of this Force session that also count as the Knight's technique practice (the routine's technique block, up to
   * KNIGHT_TECHNIQUE_HOURS a day of the Force work), split over the techniques known.
   */
  techniqueHours?: number | undefined;
  /** Engine only (the routine's diplomacy block, D-715): the session pays no fatigue Willpower (D-51). */
  noFatigueWillpower?: boolean | undefined;
}

export interface TrainingCard {
  activityId: string;
  activityName: string;
  primaries: string[];
  hours: number;
  effectiveHours: number;
  intensity: Intensity;
  drillRating: number;
  drillName: string;
  challenge: number;
  outcome: string;
  outcomeMult: number;
  instruction: { mode: string; factor: number; teacherId?: string; partnerId?: string };
  /** Each primary's M and its parts (why a session is fast or slow; the clamp report reads it). */
  speed: Record<string, SpeedParts>;
  /** XP credited per skill (rounded to 0.01). */
  credited: Record<string, number>;
  /**
   * After the session, per credited skill: total XP (natural baseline included, so it lines up with
   * the curve XP(L) = K * L^1.75), the displayed level, and the total XP the next level needs.
   */
  totals: Record<string, { xp: number; level: number; nextXp: number }>;
  discarded: Record<string, number>;
  /** Levels of the primaries before and after (displayed, natural baseline included). */
  levels: { skillId: string; before: number; after: number; tier: string }[];
  tiredness: { p: string; m: string; f: string };
  notes: string[];
}

export type TrainingPlan = { ok: false; reason: string } | { ok: true; card: TrainingCard; events: GameEvent[]; rng: RngState; hours: number };

const known = (s: GameState, id: string): boolean => selectLevelExact(s, id) >= 1;

function resolvePrimaries(s: GameState, a: ActivityDef, skillId: string | undefined): Record<string, number> | string {
  const c = selectCharacter(s);
  const p = a.primary;
  switch (p.kind) {
    case 'skill':
      return { [p.skill]: 1 };
    case 'options': {
      if (skillId && p.options.includes(skillId)) return { [skillId]: 1 };
      // A Force ability takes no XP since D-709: an unnamed choice trains the core stat; naming the ability practises its technique.
      const pick = p.options.find((o) => known(s, o) && SKILL_BY_ID.get(o)?.kind !== 'forceAbility') ?? p.options[p.options.length - 1]!;
      return { [pick]: 1 };
    }
    case 'anyForm': {
      if (skillId && FORM_IDS.includes(skillId)) return { [skillId]: 1 };
      if (c.mainFormId) return { [c.mainFormId]: 1 };
      const best = [...FORM_IDS].sort((x, y) => selectLevelExact(s, y) - selectLevelExact(s, x))[0]!;
      return { [best]: 1 };
    }
    case 'formPair': {
      const first = skillId && FORM_IDS.includes(skillId) ? skillId : (c.mainFormId ?? null);
      const others = FORM_IDS.filter((f) => f !== first).sort((x, y) => selectLevelExact(s, y) - selectLevelExact(s, x));
      const second = c.secondFormId && c.secondFormId !== first ? c.secondFormId : others[0];
      if (!first || !second) return 'form combination drills need two forms';
      return { [first]: 1, [second]: 1 };
    }
    case 'anyAbility': {
      if (!skillId) return 'name the Force ability to drill';
      if (SKILL_BY_ID.get(skillId)?.kind !== 'forceAbility') return `${SKILL_BY_ID.get(skillId)?.name ?? 'that'} is not a Force ability`;
      return { [skillId]: 1 };
    }
  }
}

function resolveSecondaries(s: GameState, a: ActivityDef, primaries: Record<string, number>): Record<string, number> {
  const c = selectCharacter(s);
  const out: Record<string, number> = {};
  for (const [k, w] of Object.entries(a.secondaries)) {
    if (k === '$mainForm') {
      // The main form (no activity uses it since D-450 dropped teaching's review share; kept for the token).
      if (c.mainFormId && !(c.mainFormId in primaries)) out[c.mainFormId] = (out[c.mainFormId] ?? 0) + w;
    } else if (k === '$secondForm') {
      if (c.secondFormId && !(c.secondFormId in primaries)) out[c.secondFormId] = (out[c.secondFormId] ?? 0) + w;
    } else if (k === '$knownForms') {
      const forms = FORM_IDS.filter((f) => !(f in primaries) && known(s, f));
      for (const f of forms) out[f] = (out[f] ?? 0) + w / forms.length;
    } else if (k === '$pairedStat') {
      const other = 'agility' in primaries ? 'strength' : 'agility';
      out[other] = (out[other] ?? 0) + w;
    } else if (!(k in primaries)) out[k] = (out[k] ?? 0) + w;
  }
  return out;
}

interface UnlockCtx {
  state: GameState;
  primary: string;
  primaries: Record<string, number>;
  teacher: boolean;
  partner: boolean;
  /** The fundamentals transfer this session would give (D-119): level gates read the level after it (D-173). */
  transfer: Readonly<Record<string, number>>;
  /** The fundamentals ramps after this session (D-636). */
  ramp: Readonly<Record<string, FormRamp>>;
  /** Vaapad's teacher, if this session's teacher qualifies (D-370). */
  vaapadTeacher: VaapadTeacher | null;
  /** This session's training record, if any. */
  recordId: string | null;
  /** m8-skills (D-513): why this session cannot train its melee style (styleSource), or null when it can. */
  styleRefusal: string | null;
  /** m8-audit A6c: this session's teacher knows the primary (teacherKnows). */
  teacherKnows: boolean;
}

/** A named NPC teacher as a Vaapad teacher (D-370): Windu (teaching is his permission), Bulq, or a Vaapad master. */
function vaapadTeacherOf(s: GameState, teacherId: string | null): VaapadTeacher | null {
  if (!teacherId) return null;
  const canonId = selectNpc(s, teacherId)?.canonId ?? null;
  if (canonId === 'lore:mace-windu') return { kind: 'windu', permission: true };
  if (canonId === 'lore:sora-bulq') return { kind: 'bulq' };
  return (selectNpcLevel(s, teacherId, 'vaapad') ?? 0) >= VAAPAD_MASTER_LEVEL ? { kind: 'master' } : null;
}

/** A skill's exact level once `add` XP is credited (a floor stat's floor a minimum only, D-713). */
function levelAfterCredit(s: GameState, id: string, add: number): number {
  return skillLevel(id, selectSkillXp(s, id) + add, selectNatural(s, id));
}

/** A skill's level with this session's fundamentals transfer, if any (D-173); `full`: with the whole running ramp (D-636). */
function levelAfterTransfer(ctx: UnlockCtx, id: string, full = false): number {
  const r = ctx.ramp[id];
  const t = full && r ? r.target - r.given + (ctx.transfer[id] ?? 0) : (ctx.transfer[id] ?? 0);
  return t > 0 ? levelExact((ctx.state.progression.skills[id]?.xp ?? 0) + t) : selectLevelExact(ctx.state, id);
}

function unlockFails(u: Unlock, ctx: UnlockCtx): string | null {
  const s = ctx.state;
  const skill = (id: string): string => (id === '$primary' ? ctx.primary : id);
  const name = (id: string): string => SKILL_BY_ID.get(id)?.name ?? id;
  switch (u.kind) {
    case 'always':
      return null;
    case 'supervisedOrLevel':
      // The fundamentals the ramp is bringing count for drilling unsupervised (D-173 with D-636: a Knight starting Shii-Cho knows them).
      return ctx.teacher || levelAfterTransfer(ctx, u.skill, true) >= u.min ? null : `needs a teacher present until ${name(u.skill)} reaches ${u.min}`;
    case 'level':
      return levelAfterTransfer(ctx, skill(u.skill)) >= u.min ? null : `needs ${name(skill(u.skill))} ${u.min}`;
    case 'known':
      return known(s, skill(u.skill)) ? null : `${name(skill(u.skill))} is not known yet`;
    case 'knownOrTeacher':
      return known(s, skill(u.skill)) || ctx.teacher ? null : `${name(skill(u.skill))} is not known yet (a teacher can start it)`;
    case 'formsKnown':
      return FORM_IDS.filter((f) => known(s, f)).length >= u.min ? null : `needs ${u.min} known forms`;
    case 'pairMin':
      return Object.keys(ctx.primaries).every((f) => selectLevelExact(s, f) >= u.min) ? null : `needs both forms at ${u.min}`;
    case 'anyAbilityLevel':
      return [...SKILL_BY_ID.values()].some((d) => d.kind === 'forceAbility' && selectLevelExact(s, d.id) >= u.min) ? null : `needs a Force ability at ${u.min}`;
    case 'rank':
      return u.ranks.includes(selectRank(s)) ? null : `only for ${ranksInWords(u.ranks)}`;
    case 'notRank':
      return u.ranks.includes(selectRank(s)) ? `not for ${u.ranks.join(' or ')}` : null;
    case 'path':
      return u.paths.includes(selectPath(s)) ? null : `only for ${pathsInWords(u.paths)}`;
    case 'formGate': {
      if (known(s, ctx.primary)) return null;
      if (ctx.primary !== 'vaapad') return `${name(ctx.primary)} is not known yet`;
      const a = vaapadAccess({
        year: dateFromAbsDay(selectNow(s).day).year,
        teacher: ctx.vaapadTeacher,
        records: ctx.recordId === 'record:njoFormVII',
        // Light side only: until alignment is built (M6), the Sith path stands in for a dark-side character.
        lightSide: selectPath(s) !== 'sith',
        juyoLevel: selectLevelExact(s, 'juyo'),
      });
      return a.ok ? null : a.reason;
    }
    case 'teacherKnows':
      return known(s, ctx.primary) || ctx.teacherKnows ? null : `needs a teacher who knows ${name(ctx.primary)}`;
    case 'hasApprentice':
      return s.ranks.apprenticeId ? null : `needs ${selectPath(s) === 'sith' ? 'an apprentice' : 'a Padawan'} of your own`;
    case 'partner':
      return ctx.partner ? null : 'needs a training partner present';
    case 'partnerOrTeacher':
      return ctx.partner || ctx.teacher ? null : 'needs someone to talk it through with (a teacher, a partner or peers)';
    case 'service':
      return u.archetypes.includes(selectCharacter(s).archetype) || (s.ranks.service && !s.ranks.service.enlisted && u.branches.includes(serviceBranchOf(s.ranks.service.ladderId))) ? null : 'only for officers, staff postings and the intelligence services';
    case 'styleSource':
      return ctx.styleRefusal;
  }
}

/** The parts of a skill's M (progression-numbers §5, D-418): the multipliers before the 2.8 cap, the place and path after. */
export interface SpeedParts {
  talent: number;
  crossTalent: number;
  instruction: number;
  age: number;
  state: number;
  species: number;
  /** A Force-rich place (Force skills only; inside the 2.8 cap). */
  place: number;
  /** The accelerated path (past the cap). */
  accelerated: number;
  /** Reviewing a recording of one's own fight. */
  review: number;
  /** The starting traits' learning factor (spec/traits.md section 3; inside the cap). */
  traits: number;
  /** The front pace W (m9-tune2 item 1; forms and Force skills while posted at a front in a total war; past the cap). */
  front: number;
  /** The M used: speedM's (capped) times the conditions and the review. */
  m: number;
}

/** M per skill with its parts (progression-numbers §5): talent x cross-talent x instruction x age x state x alignment x species, capped at 2.8. */
export function speedPartsFor(s: GameState, instruction: number, opts: { play?: boolean } = {}): (skill: string) => SpeedParts | null {
  const c = selectCharacter(s);
  const traitLearn = selectTraitLearning(s);
  const t = selectTrainingAge(s);
  const body = selectAgeing(s).bodyAge;
  const state = selectStateOfMind(s);
  const grief = selectGriefMult(s);
  const despair = selectDespairMult(s);
  const conditions = selectTrainingConditions(s);
  const frontPace = selectFrontPace(s);
  const forceCount = selectForceCount(s);
  return (skill: string): SpeedParts | null => {
    const def = SKILL_BY_ID.get(skill);
    if (!def) return null;
    const parts = {
      talent: talentMult(c.talents, skill, forceCount),
      crossTalent: crossTalentMult(c.talents, skill, forceCount),
      instruction,
      // An old body regains less (D-472): physical training reads the body's age and what is left of its peak.
      age: isPhysicalStat(skill) ? ageFactor('physical', body) * (1 - bodyDecline(skill, body)) : ageFactor(CATEGORY_RULES[def.category].ageRow, t),
      state: stateMult(state, skill, { grief, despair, darkPressure: STUB_DARK_PRESSURE }),
      alignment: STUB_ALIGNMENT_MULT,
      species: speciesLearning(c.speciesId, skill),
      traits: traitLearn(skill, opts.play === true),
    };
    const m = speedM(parts).m;
    const review = reviewBuff(s, skill);
    const front = frontPaced(skill, c.path) ? frontPace : 1;
    return {
      talent: parts.talent,
      crossTalent: parts.crossTalent,
      instruction,
      age: parts.age,
      state: parts.state,
      species: parts.species,
      place: isForceSkill(skill) ? conditions.forceFactor : 1,
      accelerated: conditions.accelerated && isAcceleratedSkill(skill) ? ACCELERATED_PATH.mult : 1,
      review,
      traits: parts.traits,
      front,
      m: conditionedM(m, skill, conditions) * review * front,
    };
  };
}

/**
 * The skills the front pace speeds (m9-tune2 item 1; m9-tune3 item 3), by path: for the Jedi and Sith, the lightsaber forms, the
 * Force skills and powers, and Force Knowledge (a knowledge-category skill, but the Consular's main Force study: Jared's target for
 * the Consular is on it); for a non-Force career, its weapon skills (FRONT_PACE.careerSkills: Blaster, Melee, Gunnery).
 */
export function frontPaced(skill: string, path: string): boolean {
  if (path === 'jedi' || path === 'sith') return FORM_IDS.includes(skill) || isForceXpSkill(skill) || skill === 'forceKnowledge';
  return FRONT_PACE.careerSkills.includes(skill);
}

/**
 * The front pace W now (m9-tune2 item 1, FRONT_PACE): the archetype's W while duty holds the character at a front in a total war
 * (posted, arrived at the base and not on leave); 1 otherwise (peace, a limited war, a visit, a trip to the front, leave).
 */
export function selectFrontPace(s: GameState): number {
  const p = s.duty?.posting;
  if (!p || p.arrived === false || s.duty.leave) return 1;
  if (WARS.find((w) => w.id === p.warId)?.intensity !== 'total') return 1;
  return FRONT_PACE.byArchetype[selectCharacter(s).archetype ?? ''] ?? 1;
}

/** M per skill (progression-numbers §5): talent x cross-talent x instruction x age x state x alignment x species, capped at 2.8. */
export function speedFor(s: GameState, instruction: number, opts: { play?: boolean } = {}): (skill: string) => number {
  const parts = speedPartsFor(s, instruction, opts);
  return (skill: string): number => parts(skill)?.m ?? 1;
}

/**
 * The character's leaning for the place bonus (D-432): the path's until alignment exists (M6): a Jedi light, a Sith dark,
 * anyone else balanced (a balanced place only). Design default.
 */
export function selectCharacterLeaning(s: GameState): NexusLeaning {
  const path = selectCharacter(s).path;
  return path === 'jedi' ? 'light' : path === 'sith' ? 'dark' : 'balanced';
}

/** The special training conditions in force now (D-418, D-432): the accelerated path, and a Force-rich place's factor. */
export function selectTrainingConditions(s: GameState): { accelerated: boolean; forceRich: boolean; forceFactor: number; site: string | null } {
  const names = selectLocationChain(s, selectCurrentLocationId(s)).flatMap((l) => [l.name, ...l.aliases, l.region ?? ''].filter(Boolean));
  const bonus = forceBonusAt(names, dateFromAbsDay(selectNow(s).day).year, selectCharacterLeaning(s), { world: FORCE_RICH_FACTOR, major: MAJOR_NEXUS_FACTOR, site: NEXUS_SITE_FACTOR });
  return { accelerated: selectCharacter(s).trainingPath === 'accelerated', forceRich: bonus !== null, forceFactor: bonus?.factor ?? 1, site: bonus?.nexus.name ?? null };
}

/** Reviewing a recording of one's own fight: +5% XP to that skill for 3 days (progression-numbers §19, D-154). */
function reviewBuff(s: GameState, skill: string): number {
  const b = s.progression.reviewBuff;
  return b && b.skillId === skill && selectNow(s).day <= b.untilDay ? 1 + RECORDING_REVIEW_BONUS : 1;
}

/**
 * The D-48 clamp (D-457, Jared: the ceiling limits prodigy speed, never focus): a skill's cap is 4.0 x the Average's XP per
 * hour in that skill at the window's start age x the character's hours in that skill in the window, this session's
 * included (a session's hours by XP share, D-109). Hours in other skills never change it. The table is read at the
 * Human-equivalent age: what ages in it is the Average's body (its tiredness and its stats).
 */
export function clampFor(s: GameState): (skill: string, wanted: number, sessionHours: number) => { credited: number; discarded: number } {
  const c = selectCharacter(s);
  const today = selectNow(s).day;
  const win = s.progression.paceWindow;
  const windowAge = humanEquivalentAge(speciesDef(c.speciesId), selectExactAge(s) - 365 / 368);
  const accelerated = c.trainingPath === 'accelerated';
  const front = selectFrontPace(s);
  return (skill, wanted, sessionHours) => {
    // The window's sums from the compact store (opt-1 F, D-533): the edge week counts whole with 4 of its days inside.
    const sums = windowSums(win[skill], today);
    const skillHours = sums.hours + sessionHours;
    const used = sums.xp;
    // The accelerated path (D-418) and the front pace (m9-tune2 item 1) are the conditions allowed past the 4.0x ceiling.
    return clampCredit(wanted, used, conditionedCap(paceCap(skill, windowAge, skillHours), skill, accelerated) * (frontPaced(skill, c.path) ? front : 1));
  };
}

/** The intensity and effort for a session (training-routines §3: push picks gap +10..+20). */
const effortFor = (i: Intensity): Effort => (i === 'intense' || i === 'extreme' ? 'push' : 'standard');

/** One Train-list entry (m8-fixes G6): open, or greyed with the reason; entries the path closes are left out. */
export interface TrainOption {
  id: string;
  name: string;
  group: string;
  open: boolean;
  why?: string;
}

/** An academy or the Temple (m9-overnight 3.1): Initiates or acolytes are always there to spar with. */
const ACADEMY_PLACE = /\b(?:temple|academy|enclave|praxeum|training (?:yard|hall|grounds|salle))\b/i;
export function atAcademy(s: GameState): boolean {
  return selectLocationChain(s, selectCurrentLocationId(s)).some((l) => ACADEMY_PLACE.test(l.name) || l.aliases.some((x) => ACADEMY_PLACE.test(x)));
}

/** Places that keep instructors (the Temple, an academy, a training hall): a session there has a teacher at hand. */
const INSTRUCTOR_PLACE = /temple|academy|enclave|praxeum|barracks|training/i;

/**
 * What the Train list offers (m8-fixes G6: a Jedi Padawan was offered Warblade training on Korriban, Force Lightning and Force
 * Choke control). The rule: an activity the character's path closes is left out (a path-only activity of another path; a
 * dark-side power a Jedi does not already know, which the Order never teaches); every other activity is tried with the
 * teacher actually at hand (the master when present, the instructors of a Temple or academy, else nobody) through the same rules
 * the session uses, and greyed with the reason when it would be refused (an unknown power: "needs a teacher who knows it").
 */
/** Why the character cannot train at all now (m9-missions A5): dead, dying, or too badly hurt to fight; null when they can. */
export function trainingUnfit(s: GameState): string | null {
  if (s.health.death) return 'no training: the character is dead';
  if (selectIsDying(s)) return 'no training while dying';
  if (selectIsIncapacitated(s)) return 'no training while too badly hurt to fight';
  return null;
}

/** The student ranks: a session gated to them is hidden once the character has moved past them (m9-missions A5). */
const STUDENT_RANKS: readonly string[] = ['initiate', 'padawan', 'acolyte', 'apprentice'];

/**
 * A character outside the Force (m9-overnight 2A3; playtest 9c: a smuggler's Train card listed "Makashi basics" ... "Force Lightning control"):
 * not on a Force path, no Force talent, and Force Control and Sense under a Force user's (FORCE_USER_MIN_LEVEL).
 */
export function selectOutsideForce(s: GameState): boolean {
  const path = selectPath(s);
  if (path === 'jedi' || path === 'sith') return false;
  if ((s.character.talents?.force ?? 'none') !== 'none') return false;
  return Math.max(selectLevelExact(s, 'forceControl'), selectLevelExact(s, 'forceSense')) < FORCE_USER_MIN_LEVEL;
}
/** Saber training already begun (any lightsaber form at level 1+): a non-Force character with it may keep training its forms. */
export const selectHasSaberTraining = (s: GameState): boolean => FORM_IDS.some((id) => selectLevelExact(s, id) >= 1);

export function selectTrainOptions(s: GameState): TrainOption[] {
  const path = selectPath(s);
  // Only what the character can learn (m9-overnight 2A3): no Force training outside the Force, no lightsaber forms without saber training.
  const outside = selectOutsideForce(s);
  const saber = selectHasSaberTraining(s);
  // The master by the code's presence rule (m9-playtest5b item 2), not the narrator's scene list.
  const master = selectMasterTeacherHere(s);
  const here = selectLocationChain(s, selectCurrentLocationId(s)).map((l) => l.name).join(' ');
  const source: TrainingSource = master ? (master.id ? { kind: 'npc', id: master.id } : { kind: 'master' }) : INSTRUCTOR_PLACE.test(here) ? { kind: 'instructor' } : { kind: 'solo' };
  const out: TrainOption[] = [];
  for (const a of ACTIVITIES) {
    const pathGate = a.unlock.find((u): u is Extract<Unlock, { kind: 'path' }> => u.kind === 'path');
    if (pathGate && !pathGate.paths.includes(path)) continue;
    const power = a.primary.kind === 'skill' ? a.primary.skill : null;
    if (a.dark && path === 'jedi' && !(power && known(s, power))) continue;
    if (outside && (a.group === 'force' || (power !== null && SKILL_BY_ID.get(power)?.category === 'force'))) continue;
    if (outside && !saber && (a.group === 'forms' || (power !== null && SKILL_BY_ID.get(power)?.kind === 'form'))) continue;
    // A student's session (the Padawan's with the master) is not shown once the character has moved past the student ranks.
    const rankGate = a.unlock.find((u): u is Extract<Unlock, { kind: 'rank' }> => u.kind === 'rank');
    if (rankGate && rankGate.ranks.every((r) => STUDENT_RANKS.includes(r)) && !STUDENT_RANKS.includes(selectRank(s))) continue;
    // An option that cannot apply is hidden (m9-overnight 3.2: "Teaching a Padawan (not now)" on a Sith acolyte): teaching needs a student
    // of one's own; a Sith teaches an apprentice.
    if (a.unlock.some((u) => u.kind === 'hasApprentice') && !s.ranks.apprenticeId) continue;
    const name = path === 'sith' ? a.name.replace(/\ba Padawan\b/g, 'an apprentice').replace(/^Padawan\b/, 'Apprentice').replace(/\bPadawan\b/g, 'apprentice').replace(/\bthe Order\b/g, 'the Academy') : a.name;
    const plan = resolveTraining(s, { activityId: a.id, hours: 1, source });
    if (plan.ok) out.push({ id: a.id, name, group: a.group, open: true });
    else {
      const raw = plan.reason.replace(new RegExp(`^${a.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: is locked)?: `), '');
      const why = /is not known yet$/.test(raw) && power && SKILL_BY_ID.get(power)?.kind === 'forceAbility' ? 'needs a teacher who knows it' : raw;
      out.push({ id: a.id, name, group: a.group, open: false, why });
    }
  }
  return out;
}

export function resolveTraining(initial: GameState, req: TrainingRequest): TrainingPlan {
  let s = initial;
  const a = ACTIVITY_BY_ID.get(req.activityId);
  if (!a) return { ok: false, reason: `unknown activity "${req.activityId}" (no nearby activity is used)` };
  // No training while dying or unable to fight (Jared, 27 Nov 2026, m9-missions A5): the Train list shows the reason.
  const unfit = trainingUnfit(s);
  if (unfit) return { ok: false, reason: `${a.name}: ${unfit}` };
  const prim = resolvePrimaries(s, a, req.skillId);
  if (typeof prim === 'string') return { ok: false, reason: `${a.name}: ${prim}` };
  for (const id of Object.keys(prim)) if (!SKILL_BY_ID.has(id)) return { ok: false, reason: `${a.name}: unknown skill ${id}` };
  const primary = Object.keys(prim)[0]!;
  // The saber gate covers all of a Jedi Initiate's lightsaber training, free training included (D-459, D-460).
  if (Object.keys(prim).some((id) => SKILL_BY_ID.get(id)?.kind === 'form') && selectPath(s) === 'jedi' && selectRank(s) === 'initiate' && !saberGateOpen((id) => selectLevelExact(s, id)))
    return { ok: false, reason: `${a.name}: the Initiate saber classes are not open yet (basic Force Control and study first)` };
  // An academy always has students to spar with (m9-overnight 3.1; playtest 9d: "I challenge another acolyte in the training yard" was
  // "locked: needs a training partner present"): a session that needs a partner, with none named, pairs with the peers there.
  const needsPartner = a.unlock.some((u) => u.kind === 'partner');
  const peersHere = needsPartner && !req.partnerId && (req.source === undefined || (req.source.kind !== 'partner' && req.source.kind !== 'peers' && req.source.kind !== 'record')) && atAcademy(s);
  const source: TrainingSource | null = peersHere
    ? { kind: 'peers' }
    : (req.source ?? (req.teacherId ? { kind: 'npc', id: req.teacherId } : req.partnerId ? { kind: 'partner', id: req.partnerId } : null));
  const teacherId = source?.kind === 'npc' ? source.id : null;
  const partnerId = source?.kind === 'partner' ? source.id : req.source === undefined ? (req.partnerId ?? null) : null;
  const record = source?.kind === 'record' ? TRAINING_RECORD_BY_ID.get(source.id) : undefined;
  if (source?.kind === 'record') {
    if (!record) return { ok: false, reason: `unknown training record ${source.id}` };
    if (record.kind === 'archive' && !record.paths.includes(selectPath(s))) return { ok: false, reason: `${record.name} is not open to ${PATH_WORDS[selectPath(s)] ?? selectPath(s)}` };
    if (record.levels[primary] === undefined) return { ok: false, reason: `${record.name} does not cover ${SKILL_BY_ID.get(primary)?.name ?? primary}` };
    if (record.fromYear !== undefined && dateFromAbsDay(selectNow(s).day).year < record.fromYear) return { ok: false, reason: `${record.name} does not exist yet` };
    if (record.places) {
      const here = selectLocationChain(s, selectCurrentLocationId(s)).flatMap((l) => [l.name, ...l.aliases, l.region ?? '']).map((x) => ` ${x.toLowerCase()} `);
      if (!record.places.some((p) => here.some((h) => h.includes(` ${p.toLowerCase()} `)))) return { ok: false, reason: `${record.name} can be studied only at ${record.places.join(' or ')}` };
    }
  }
  const teaching = teacherId !== null || record !== undefined || source?.kind === 'instructor' || source?.kind === 'master';
  // The Jedi Order's rules on powers (D-346, D-436): an Order teacher (the Temple's instructors, a Jedi master or Jedi
  // teacher, Jedi records) refuses a forbidden or dark-side power; learning it any other way is covert.
  const orderTeacher =
    source?.kind === 'instructor' || source?.kind === 'master' || (teacherId !== null && selectNpc(s, teacherId)?.factionId === 'jediOrder') || (record !== undefined && (record.paths.includes('jedi') || record.tradition === 'jedi'));
  const verdict = SKILL_BY_ID.get(primary)?.kind === 'forceAbility' ? selectOrderPowerVerdict(s, primary, orderTeacher) : ({ kind: 'open' } as { kind: 'open'; note?: string });
  if (verdict.kind === 'refused') return { ok: false, reason: verdict.reason };
  const partnered = partnerId !== null || source?.kind === 'peers';
  // Fundamentals transfer (D-119, spread over the first hours by m9-playtest2 item 3, D-636): a new lightsaber form moves 1/20 of
  // the way to 0.75 x the highest form's XP (fixed at its first session) with each hour trained in it, over its first
  // FORM_TRANSFER_HOURS, outside the 4.0x clamp; the total is the old one-session transfer. Worked out before the unlock checks, so
  // a level gate reads the level after this session's part (D-173: Shii-Cho's teacher gate).
  const transfer: Record<string, number> = {};
  const ramp: Record<string, FormRamp> = {};
  const formXp = (id: string): number => s.progression.skills[id]?.xp ?? 0;
  const sessionHours = Math.min(12, Math.max(STEP_HOURS, Math.round(Math.min(req.hours, a.maxSessionHours ?? Infinity) / STEP_HOURS) * STEP_HOURS));
  const primTotal = Object.values(prim).reduce((x, y) => x + y, 0) || 1;
  for (const id of Object.keys(prim)) {
    if (SKILL_BY_ID.get(id)?.kind !== 'form') continue;
    const step = rampStep(s.progression, id, sessionHours * (prim[id]! / primTotal), () => transferXp(id, formXp));
    if (!step) continue;
    ramp[id] = step.ramp;
    if (step.xp > 0) transfer[id] = step.xp;
  }
  // The Padawan specialty transfer (D-460, Jared): fundamentals carry into the form a Padawan specializes in. The main
  // form's first session as a Jedi past Initiate starts it at max(its XP, 0.75 x Form I's XP), once, outside the clamp. A
  // fundamentals ramp still running on the main form counts as given (its rest arrives with its hours).
  const main = selectCharacter(s).mainFormId;
  let specialty: { form: string; xp: number } | null = null;
  if (main && main in prim && !s.progression.specialtyTransfer && selectPath(s) === 'jedi' && selectRank(s) !== 'initiate') {
    const pending = ramp[main] ? ramp[main].target - ramp[main].given : rampPending(s.progression, main);
    const x = Math.max(0, FORM_TRANSFER_SHARE * formXp('shiiCho') - (formXp(main) + (transfer[main] ?? 0) + pending));
    specialty = { form: main, xp: x };
  }
  const d119 = { ...transfer };
  if (specialty && specialty.xp > 0) transfer[specialty.form] = (transfer[specialty.form] ?? 0) + specialty.xp;
  // m8-skills (D-513): a melee style starts only with a teacher or a recorded source of it (the who-teaches-outsiders
  // rulings); once held, training and fighting grow it.
  const styleId = a.style ? (req.styleId ?? null) : null;
  let styleRefusal: string | null = null;
  if (a.style) {
    if (!styleId || !STYLE_BY_ID.has(styleId)) styleRefusal = `name the style to train (${STYLE_IDS.map((id) => STYLE_BY_ID.get(id)!.name).join(', ')})`;
    else if ((s.progression.styles?.[styleId]?.p ?? 0) <= 0) {
      const npc = teacherId ? selectNpc(s, teacherId) : null;
      styleRefusal = styleAccess(styleId, {
        year: dateFromAbsDay(selectNow(s).day).year,
        student: { species: selectCharacter(s).speciesId as SpeciesId, forceSensitive: selectPath(s) !== 'career' },
        teacher: npc ? { species: npc.speciesId, faction: npc.factionId, holds: npc.styles?.[styleId] ?? 0 } : null,
        record: record?.styles?.includes(styleId) ?? false,
      });
    }
  }
  // A teacher who knows the primary (m8-audit A6c): a record that covers it (checked above), the instructors or the master's session,
  // or a named teacher with the skill.
  const teacherKnows = record !== undefined || source?.kind === 'instructor' || source?.kind === 'master' || (teacherId !== null && selectNpcLevel(s, teacherId, primary) >= 1);
  const ctx: UnlockCtx = { state: s, primary, primaries: prim, teacher: teaching, partner: partnered, transfer, ramp, vaapadTeacher: vaapadTeacherOf(s, teacherId), recordId: record?.id ?? null, styleRefusal, teacherKnows };
  const selfStudyStart: string[] = [];
  // Jar'Kai needs Niman 30 (D-122; the ruling deleted unread in opt-2, applied in m9-missions A4): any session whose primary is
  // Jar'Kai, from the basics on, whatever else unlocks it.
  if (Object.keys(prim).includes('jarKai') && levelAfterTransfer(ctx, 'niman') < JARKAI_NIMAN_MIN) return { ok: false, reason: `${a.name} is locked: Jar'Kai needs Niman ${JARKAI_NIMAN_MIN}` };
  // Force techniques (D-709): who may teach, what may be started, and the hours the session gives.
  const tech = techniqueSession(s, a, prim, req, { source, teacherId, record: record ?? null, orderTeacher });
  if (typeof tech === 'string') return { ok: false, reason: `${a.name}: ${tech}` };
  for (const u of a.unlock) {
    // A Force ability's drill opens with a source (D-709: a technique can be started in play); techniqueSession checked it.
    if (u.kind === 'known' && SKILL_BY_ID.get(primary)?.kind === 'forceAbility') continue;
    const fail = unlockFails(u, ctx);
    // Self-study (D-126): an unknown form's basics drill opens without a teacher; slow (solo x0.90 and
    // a drill rating one step lower while the form stays self-taught).
    if (fail && u.kind === 'knownOrTeacher' && SKILL_BY_ID.get(primary)?.kind === 'form') {
      selfStudyStart.push(primary);
      continue;
    }
    if (fail) return { ok: false, reason: `${a.name} is locked: ${fail}` };
  }
  const secondaries = resolveSecondaries(s, a, prim);

  const transferNotes = Object.entries(ramp).map(([id, rp]) => {
    const name = SKILL_BY_ID.get(id)?.name ?? id;
    const of = id === 'niman' ? 'the average of Forms I, III, IV and V' : 'the highest form';
    return `fundamentals transfer: ${name} ${fmtRampHours(rp.hours)} of ${FORM_TRANSFER_HOURS} h toward ${Math.round(FORM_TRANSFER_SHARE * 100)}% of ${of} (+${(d119[id] ?? 0).toFixed(1)} XP this session, ${Math.round(rp.given).toLocaleString('en-US')} of ${Math.round(rp.target).toLocaleString('en-US')} XP so far, outside the pace limit)`;
  });
  if (specialty && specialty.xp > 0)
    transferNotes.push(`specialty transfer: ${SKILL_BY_ID.get(specialty.form)?.name ?? specialty.form} starts at ${Math.round(FORM_TRANSFER_SHARE * 100)}% of Form I (+${specialty.xp.toFixed(1)} XP, outside the pace limit)`);
  if (Object.keys(transfer).length) {
    const skills = { ...s.progression.skills };
    for (const [id, x] of Object.entries(transfer)) skills[id] = { ...(skills[id] ?? { xp: 0, rust: 0, lastPracticedDay: null }), xp: formXp(id) + x };
    s = { ...s, progression: { ...s.progression, skills } };
  }
  const split: SessionSplit = { primaries: prim, secondaries };

  const notes: string[] = [];
  const maxH = a.maxSessionHours ?? Infinity;
  let hours = Math.max(STEP_HOURS, Math.round(Math.min(req.hours, maxH) / STEP_HOURS) * STEP_HOURS);
  if (req.hours > maxH) notes.push(`${a.name} is limited to ${maxH} h per session`);
  if (hours > 12) hours = 12;
  const intensity = req.intensity ?? a.defaultIntensity;

  // Instruction (§15, §19): the teacher's level in THIS skill (stub: the Average closed form at their age).
  const studentLevel = selectLevelExact(s, primary);
  // M5: a named NPC's own level in this skill (NPC generation; canon NPCs from their sheet), replacing the teacher stub.
  const levelAt = (id: string | null): number | null => (id && selectNpc(s, id) ? selectNpcLevel(s, id, primary) : null);
  const bond = (id: string | null): boolean => (id ? (selectRelationship(s, id)?.value ?? 0) >= 20 : false);
  const npcTeacherLevel = levelAt(teacherId);
  const pLevel = source?.kind === 'peers' ? studentLevel : levelAt(partnerId);
  if (teacherId && npcTeacherLevel === null) notes.push(`teacher ${teacherId} is unknown: counted as a partner`);
  // Order stubs (D-124): instructors and an unnamed master teach a fixed number of levels ahead.
  const tLevel =
    npcTeacherLevel ??
    (record ? record.levels[primary]! : source?.kind === 'instructor' ? studentLevel + STUB_INSTRUCTOR_LEAD : source?.kind === 'master' ? studentLevel + STUB_MASTER_LEAD : null);
  if (source?.kind === 'instructor') notes.push('Temple instructors (stub teacher, D-124)');
  if (source?.kind === 'master') notes.push('master (stub teacher until masters exist, D-124)');
  if (record) notes.push(`${record.name} (teaches at level ${tLevel})${record.kind !== 'archive' ? '; possession is trusted until items exist (M8)' : ''}`);
  const instr = instructionFactor({
    studentLevel,
    ...(tLevel !== null && (teacherId || record || source?.kind === 'instructor' || source?.kind === 'master')
      ? { teacher: { level: tLevel, bond: bond(teacherId), aptitude: STUB_TEACHER_APTITUDE, ...(record ? { holocron: true, physical: SKILL_BY_ID.get(primary)?.category === 'technique' } : {}) } }
      : {}),
    ...((partnerId || source?.kind === 'peers') && pLevel !== null
      ? { partner: { level: pLevel, bond: bond(partnerId) } }
      : teacherId && npcTeacherLevel === null
        ? { partner: { level: studentLevel, bond: bond(teacherId) } }
        : {}),
  });
  if (instr.note) notes.push(instr.note);

  // Drill rating (training-routines §3): Basic always; higher with a teacher at that rating or own level >= rating - 10.
  const available = DRILL_RATINGS.filter((r) => r === DRILL_RATINGS[0] || (tLevel !== null && tLevel >= r) || studentLevel >= r - 10);
  // The trained level: the Temple basics floor never shapes training (D-615).
  const challengeLevel = selectTrainedPerformance(s, primary) * (1 - selectRust(s, primary));
  let drillRating = pickDrillRating(challengeLevel, req.drillEffort ?? effortFor(intensity), available);
  // Self-study (D-126): a self-taught form trained without teaching drills one rating lower.
  const selfTaught = !teaching && Object.keys(prim).some((id) => selfStudyStart.includes(id) || s.progression.selfTaught.includes(id));
  if (selfTaught) {
    const lower = [...available].filter((r) => r < drillRating).pop();
    if (lower !== undefined) drillRating = lower;
    notes.push(`self-study: no teacher, drilled at a lower rating (${DRILL_RATING_NAMES[drillRating] ?? drillRating})`);
  }

  // The Force XP trial (engine/forceXpTrial.ts; harness only, off in the game): a Force-discipline session trains on an
  // exercise whose rating replaces the ladder's, and draws on the trial reserve; meditation refills it.
  const drillEffort = req.drillEffort ?? effortFor(intensity);
  let challengeMult = 1;
  if (FORCE_XP_TRIAL.enabled && a.group === 'force') {
    const t = forceSessionRating(s, primary, hours, drillEffort === 'push' ? 'push' : 'standard', challengeLevel);
    drillRating = t.rating;
    challengeMult = t.mult;
    notes.push(t.note);
  }
  if (FORCE_XP_TRIAL.enabled && a.group === 'meditation') trialMeditation(s, hours);

  const state = selectStateOfMind(s);
  const parts = speedPartsFor(s, instr.factor);
  const m = (skill: string): number => parts(skill)?.m ?? 1;
  const clamp = clampFor(s);

  const caps = selectCapacities(s);
  const before: Record<string, number> = Object.fromEntries(Object.keys(prim).map((id) => [id, Math.floor(selectLevelExact(s, id) + 1e-9)]));
  const r: TrainingResult = computeTrainingXp({
    activityId: a.id,
    load: a.load,
    physical: isPhysicalActivity(a),
    meditation: a.group === 'meditation',
    hours,
    intensity,
    drillRating,
    challengeLevel,
    split,
    meters: selectMeters(s),
    caps,
    day: { hoursByActivity: s.progression.today.hoursByActivity, postWindow: s.progression.today.postWindow, lastPhysicalHeavy: s.progression.today.lastPhysicalHeavy },
    halveFatigueWillpower: s.progression.overtrainStreak >= 2,
    ...(req.noFatigueWillpower ? { noFatigueWillpower: true } : {}),
    willpowerToday: s.progression.willpowerToday,
    m,
    levelOf: (id) => selectLevelExact(s, id),
    xpOf: (id) => selectSkillXp(s, id),
    naturalOf: (id) => selectNatural(s, id),
    mayLearn: selectSpillGate(s),
    clamp,
    rng: s.meta.rngState,
    ...(challengeMult !== 1 ? { challengeMult } : {}),
  });
  if ((FORCE_XP_TRIAL.enabled || FORCE_XP_TRIAL.collect) && a.group === 'force') recordChallenge(s, primary, drillEffort, challengeLevel, r.hours, r.challenge);
  notes.push(...transferNotes, ...r.notes);
  if ((state === 'fear' || state === 'anger' || state === 'hatred') && Object.keys(prim).some(isChannelEligible)) {
    notes.push(`channeling ${state}: +${(PASSION_DARK_PRESSURE_PER_HOUR * r.effectiveHours).toFixed(1)} dark pressure (recorded with alignment in M6)`);
  }

  // The drill ceiling on lightsaber forms (progression-numbers §7; D-45): below 25 + E the XP applies in full; past it
  // 25% applies and 75% is banked (cap 15 levels). Applied here so the card, the event and the save agree.
  const credited: Record<string, number> = { ...r.credited };
  // m8-skills (D-513): talking tactics over with a peer teaches at half the base rate (Jared); a master's multiplier applies.
  if (a.peerRate !== undefined && !teaching) {
    for (const k of Object.keys(credited)) credited[k] = credited[k]! * a.peerRate;
    notes.push(`with a peer, not a teacher: x${a.peerRate} XP`);
  }
  const banked: Record<string, number> = {};
  for (const [id, x] of Object.entries(r.credited)) {
    if (SKILL_BY_ID.get(id)?.kind !== 'form' || x <= 0) continue;
    const split = splitDrillXp(selectSkillXp(s, id) + (transfer[id] ?? 0), x, selectE(s, id), selectBank(s, id));
    credited[id] = split.applied;
    if (split.banked > 0) banked[id] = split.banked;
    if (split.banked > 0 || split.overflow > 0) {
      const lost = split.overflow > 0 ? `, ${split.overflow.toFixed(2)} lost (bank full)` : '';
      notes.push(`${SKILL_BY_ID.get(id)!.name}: drill ceiling ${selectDrillCeiling(s, id).toFixed(1)}: ${split.applied.toFixed(2)} XP applied, ${split.banked.toFixed(2)} banked${lost}`);
    }
  }
  // The instructor's share (D-433, Jared): teaching a Padawan, the teacher gains INSTRUCTOR_SHARE.share of the student's
  // drill XP in the drilled form (the session's form, else the teacher's main form), at most maxPerHour a session hour,
  // inside the 4.0x clamp, counted as teaching. The student's drill XP is modelled: the session's effective hours at a
  // standard drill, the student's age factor and the teacher's instruction factor (the student's level from the NPC).
  const apprentice = a.id === 'teachingPadawan' ? s.ranks.apprenticeId : null;
  const taughtForm = req.skillId && SKILL_BY_ID.get(req.skillId)?.kind === 'form' ? req.skillId : selectCharacter(s).mainFormId;
  if (apprentice && taughtForm && selectNpc(s, apprentice)) {
    const teacherLevel = selectLevelExact(s, taughtForm);
    const studentLevel = selectNpcLevel(s, apprentice, taughtForm) ?? 0;
    const teach = instructionFactor({ studentLevel, teacher: { level: teacherLevel, bond: (selectRelationship(s, apprentice)?.value ?? 0) >= 20, aptitude: STUB_TEACHER_APTITUDE } }).factor;
    const studentXp = r.effectiveHours * INTENSITY.standard.xp * ageFactor('technique', selectNpcAgeOrDefault(s, apprentice)) * teach;
    const share = Math.min(INSTRUCTOR_SHARE.share * studentXp, INSTRUCTOR_SHARE.maxPerHour * r.hours);
    const had = r.credited[taughtForm] ?? 0;
    const got = Math.max(0, clamp(taughtForm, had + share, r.hours).credited - had);
    if (got > 0) {
      credited[taughtForm] = (credited[taughtForm] ?? 0) + got;
      notes.push(`instructor's share: +${got.toFixed(2)} XP to ${SKILL_BY_ID.get(taughtForm)?.name ?? taughtForm} (${Math.round(INSTRUCTOR_SHARE.share * 100)}% of the student's drill XP, counted as teaching)`);
    }
  }
  // Force abilities hold no XP (D-709): the session's practice goes to the technique as hours (below).
  for (const k of Object.keys(credited)) if (SKILL_BY_ID.get(k)?.kind === 'forceAbility') delete credited[k];
  const techHours = tech.hours(r.hours);
  for (const [id, hh] of Object.entries(techHours)) notes.push(`${TECHNIQUE_BY_ID.get(id)?.name ?? id}: +${hh.toFixed(2)} h of practice (${tech.why})`);
  // A skill a wound rests (the routine's "rest until the wound heals", m9-playtest5 item 10) gains nothing from another session's
  // spill: no secondary credit, no fundamentals or specialty transfer. A session the player chose on that skill keeps its own XP.
  const resting = new Set(selectInjuredSkills(s).rest.filter((k) => !(k in prim)));
  for (const k of resting) {
    if ((credited[k] ?? 0) > 0) notes.push(`${SKILL_BY_ID.get(k)?.name ?? k}: resting until the wound heals, no XP`);
    delete credited[k];
    delete banked[k];
    delete transfer[k];
    delete d119[k];
  }
  if (specialty && resting.has(specialty.form)) specialty = null;
  // Covert learning (D-436): the session may be discovered (COVERT_LEARNING), which costs Order standing.
  let rngAfter = r.rng;
  let discovered = false;
  if (verdict.kind === 'covert') {
    notes.push(verdict.reason);
    let u: number;
    [u, rngAfter] = nextFloat(rngAfter);
    discovered = u < covertDiscoveryChance(r.hours);
    if (discovered) notes.push('the Order has learned of it: your standing falls');
  } else if (verdict.kind === 'open' && verdict.note) notes.push(verdict.note);
  const round = (rec: Record<string, number>): Record<string, number> => Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, Math.round(v * 100) / 100]));
  const levels = Object.keys(prim).map((id) => {
    const after = Math.floor(levelAfterCredit(s, id, credited[id] ?? 0) + 1e-9);
    return { skillId: id, before: before[id]!, after, tier: tierOf(after) };
  });
  const totals: TrainingCard['totals'] = {};
  for (const [id, v] of Object.entries(credited)) {
    if (v < 0.05) continue;
    const natural = selectNatural(s, id);
    const total = skillTotalXp(id, selectSkillXp(s, id) + v, natural);
    const level = Math.floor(levelAfterCredit(s, id, v) + 1e-9);
    totals[id] = { xp: Math.round(total * 10) / 10, level, nextXp: Math.round(xpForLevel(level + 1) * 10) / 10 };
  }
  const card: TrainingCard = {
    activityId: a.id,
    activityName: a.name,
    primaries: Object.keys(prim),
    hours: r.hours,
    effectiveHours: Math.round(r.effectiveHours * 100) / 100,
    intensity,
    drillRating,
    drillName: DRILL_RATING_NAMES[drillRating] ?? String(drillRating),
    challenge: Math.round(r.challenge * 100) / 100,
    outcome: r.outcome.name,
    outcomeMult: r.outcome.mult,
    instruction: { mode: instr.mode, factor: Math.round(instr.factor * 1000) / 1000, ...(teacherId ? { teacherId } : {}), ...(partnerId ? { partnerId } : {}) },
    speed: Object.fromEntries(Object.keys(prim).flatMap((id) => { const p = parts(id); return p ? [[id, p]] : []; })),
    credited: round(credited),
    totals,
    discarded: round(r.discarded),
    levels,
    tiredness: { p: tirednessLabel(r.meters.p / caps.p), m: tirednessLabel(r.meters.m / caps.m), f: tirednessLabel(forceFraction(r.meters.f, caps.f)) },
    notes,
  };
  // Sparring for E (D-163): peer or stronger partner by the partner's level in this form (a teacher's, a named
  // partner's, the Order stubs'; peers are even). Order classes count only when taught (D-143 A).
  const taughtClass = ORDER_SPARRING_CLASSES.includes(a.id) && (source?.kind === 'instructor' || source?.kind === 'master' || teacherId !== null);
  const sparE: SparE | undefined = a.sparring || taughtClass ? sparringE(studentLevel, tLevel ?? pLevel ?? studentLevel) : undefined;
  // m8-skills (D-513): the style's proficiency grows by the session's effective hours times the teacher's factor (Melee
  // speeds it, engine/martialStyles); culture study at Intelligence 80+ adds insight hours against the culture's forces.
  const styleGainEvent = styleId && !styleRefusal ? { id: styleId, hours: Math.round(r.effectiveHours * instr.factor * 1000) / 1000 } : null;
  if (styleGainEvent) notes.push(`${STYLE_BY_ID.get(styleId!)!.name}: ${styleGainEvent.hours.toFixed(2)} h of style practice`);
  const insightEvent = a.insight && req.culture && insightOpen(selectLevelExact(s, 'intelligence')) ? { culture: req.culture, hours: r.hours } : null;
  if (a.insight && !insightEvent) notes.push(req.culture ? 'cultural insight needs Intelligence 80' : 'name the culture studied for cultural insight');
  // Only a bodily skill works the injured part (m9-playtest5 item 9: a planning session's Tactics read a head wound's penalty and
  // made the wound worse): academic, knowledge and wisdom study never marks it.
  const bodily = (k: string): boolean => !['academic', 'knowledge', 'wisdom'].includes(SKILL_BY_ID.get(k)?.category ?? 'physical');
  const injuredTrained = r.hours > 0 ? Object.keys(prim).filter((k) => bodily(k) && (s.health.wounds as Wound[]).some((w) => !w.severed && locationPenalty([w], k) > 0)) : [];
  const events: GameEvent[] = [
    {
      type: 'activityResolved',
      activityId: a.id,
      primaries: Object.keys(prim),
      hours: r.hours,
      windowHours: r.windowHours,
      credited,
      ...(Object.keys(banked).length ? { banked } : {}),
      practiceHours: r.practiceHours,
      ...(Object.keys(d119).length ? { transfer: d119 } : {}),
      ...(Object.keys(ramp).length ? { ramp } : {}),
      ...(specialty ? { specialty } : {}),
      // D-126: forms started by self-study become self-taught; a taught session ends that.
      ...(selfStudyStart.length ? { selfTaughtStarted: selfStudyStart } : {}),
      ...(teaching ? { taught: Object.keys(prim).filter((id) => s.progression.selfTaught.includes(id)) } : {}),
      fatigueWillpower: r.fatigueWillpower,
      meditation: a.group === 'meditation',
      // Sparring for applied experience E (progression-numbers §7): partner sparring, and the Order classes that count
      // as sparring when taught (D-143 A: the Initiate forms class with instructors, the Padawan master session).
      ...(sparE ? { sparring: sparE.source, sparCap: sparE.cap } : {}),
      day: r.day,
      ...(styleGainEvent ? { style: styleGainEvent } : {}),
      ...(insightEvent ? { insight: insightEvent } : {}),
      ...(Object.keys(techHours).length ? { techniques: techHours } : {}),
      ...(tech.taught.length ? { appsTaught: tech.taught } : {}),
    },
    { type: 'activityLoad', activityId: a.id, meters: r.meters },
    ...(discovered ? [{ type: 'covertLearningDiscovered', abilityId: primary }] : []),
    // Training a part a wound penalizes (health §7; opt-2 E2): the health feature halves that day's healing and rolls the risk.
    ...(injuredTrained.length ? [{ type: 'injuredPartTrained', skills: injuredTrained }] : []),
  ];
  return { ok: true, card, events, rng: rngAfter, hours: r.hours };
}


// ---------------------------------------------------------------- Force techniques (m9-force-rework, D-709)

const TRAINEE_RANKS: readonly string[] = ['initiate', 'padawan', 'acolyte', 'apprentice'];

const scaleBy = (hours: Record<string, number>, rate: (id: string) => number): Record<string, number> => Object.fromEntries(Object.entries(hours).map(([id, h]) => [id, h * rate(id)]));
/** The source named on the card, with the known-technique rate where it applies (D-710). */
const practiceWhy = (source: TechniqueSource, rates: readonly number[]): string =>
  source !== 'teacher' && rates.some((r) => r === KNOWN_PRACTICE_MULT) ? `${SOURCE_NAMES[source]}; a known technique practised without a teacher x${KNOWN_PRACTICE_MULT}` : SOURCE_NAMES[source];

interface TechniqueSession {
  /** Practice hours per technique for the session's hours (source-weighted). */
  hours: (sessionHours: number) => Record<string, number>;
  /** Applications the session taught (Electric Judgment from its teacher). */
  taught: string[];
  why: string;
}

/** The Order's teachers know every open technique (no lock); a rare one needs a named teacher who has it. */
function teacherKnowsTechnique(s: GameState, t: TechniqueDef, src: { source: TrainingSource | null; teacherId: string | null }): boolean {
  if (src.teacherId) {
    if (t.skill) return selectNpcLevel(s, src.teacherId, t.skill) >= 1;
    return t.lock.kind === 'none' && selectNpcLevel(s, src.teacherId, 'forceControl') >= 20;
  }
  return (src.source?.kind === 'instructor' || src.source?.kind === 'master') && t.lock.kind === 'none';
}

/**
 * What a session gives the techniques (D-709). A technique drill (an ability's drill, or technique practice) practises one technique
 * (or the plan's) at the source's rate; a technique still being learned needs a source that may teach it. An Order Force block of a
 * trainee rank (taught by the instructors or the master) gives ORDER_TECHNIQUE_SHARE of its hours to the curriculum (the player's
 * plan, where set). Returns a refusal string when the session may not run.
 */
function techniqueSession(s: GameState, a: ActivityDef, prim: Record<string, number>, req: TrainingRequest, src: { source: TrainingSource | null; teacherId: string | null; record: TrainingRecordDef | null; orderTeacher: boolean }): TechniqueSession | string {
  const none: TechniqueSession = { hours: () => ({}), taught: [], why: '' };
  // A career character has no techniques unless Force-sensitive (D-704: the count shown).
  if (selectPath(s) === 'career' && selectForceCountShown(s) === null) return none;
  const primary = Object.keys(prim)[0]!;
  const sourceKind: TechniqueSource = src.record ? 'text' : src.teacherId || src.source?.kind === 'instructor' || src.source?.kind === 'master' ? 'teacher' : 'self';
  const named = req.techniqueId ?? (req.skillId && TECHNIQUE_BY_ID.has(req.skillId) ? req.skillId : req.skillId ? techniqueOfSkill(req.skillId) : null);
  const drilled = a.id === 'techniquePractice' ? named : SKILL_BY_ID.get(primary)?.kind === 'forceAbility' ? techniqueOfSkill(primary) : null;
  const rank = selectRank(s);
  const forceOutput = selectLevelExact(s, 'forceOutput');
  const isSith = selectPath(s) === 'sith';
  // Lightning's gate (D-709, section E): the academies teach it once a Sith's Force Output allows; a drill in play is not gated.
  const gateRefusal = (t: TechniqueDef): string | null => (t.id === 'lightning' && forceOutput < LIGHTNING_MIN_OUTPUT ? `Lightning needs Force Output ${LIGHTNING_MIN_OUTPUT} (${forceOutput.toFixed(1)} now)` : null);
  // The Order's rules on powers (D-346, D-436): an ability's drill already took its verdict (an Electric Judgment drill under a Master's
  // permission practises Lightning, its base); technique practice takes the technique's own, or refuses a dark one from an Order teacher.
  const viaAbility = SKILL_BY_ID.get(primary)?.kind === 'forceAbility';
  const orderRefusal = (t: TechniqueDef): string | null => {
    if (viaAbility) return null;
    if (t.skill && SKILL_BY_ID.get(t.skill)?.kind === 'forceAbility') {
      const v = selectOrderPowerVerdict(s, t.skill, src.orderTeacher);
      return v.kind === 'refused' ? v.reason : null;
    }
    return src.orderTeacher && t.side === 'dark' ? `the Jedi Order does not teach ${t.name}` : null;
  };
  if (a.id === 'techniquePractice' || drilled) {
    const wanted = drilled ? [drilled] : Object.keys(splitPlan(1, selectTechniquePlan(s)));
    if (!wanted.length) return 'name the technique to practise';
    const ids: string[] = [];
    for (const id of wanted) {
      const t = TECHNIQUE_BY_ID.get(id);
      if (!t) return `unknown technique ${id}`;
      const learning = stepOf(selectTechniqueHours(s, id), t.tier).step === 'learning';
      const refusal = orderRefusal(t) ?? (learning
        ? sourceRefusal(t, sourceKind, { sithSource: src.record ? src.record.paths.includes('sith') || src.record.tradition === 'sith' : isSith && sourceKind === 'teacher', tradition: src.record?.tradition ?? null, teacherKnows: teacherKnowsTechnique(s, t, src) })
        : null);
      if (refusal && drilled) return refusal;
      if (!refusal) ids.push(id);
    }
    if (!ids.length) return 'no technique in the practice plan can be practised here';
    const weights = drilled ? { [drilled]: 1 } : Object.fromEntries(ids.map((id) => [id, selectTechniquePlan(s)[id] ?? 0]));
    // A teacher who has an application learned only from teaching (Electric Judgment) teaches it with its base.
    const taught = drilled && sourceKind === 'teacher' && src.teacherId ? [...APPLICATION_BY_ID.values()].filter((x) => x.base === drilled && x.lock?.kind === 'taughtOnly' && x.skill && selectNpcLevel(s, src.teacherId!, x.skill) >= 1).map((x) => x.id) : [];
    // Each technique at its own rate (D-710): a known one practised without a teacher x0.8; a new one at the source's rate.
    const rate = (id: string): number => practiceRate(sourceKind, stepOf(selectTechniqueHours(s, id), TECHNIQUE_BY_ID.get(id)!.tier).step === 'learning');
    return { hours: (h) => scaleBy(splitPlan(h, weights), rate), taught, why: practiceWhy(sourceKind, ids.map(rate)) };
  }
  // The Knight's technique block (D-710): from Knighthood on, part of the day's Force work also practises the techniques known.
  const knightHours = req.techniqueHours ?? 0;
  if (knightHours > 0 && a.group === 'force' && !TRAINEE_RANKS.includes(rank)) {
    // The player's own plan when set; else the archetype's curriculum weights over every technique known.
    const plan = s.progression.techniquePlan ?? {};
    const known = [...TECHNIQUE_BY_ID.values()]
      .filter((t) => stepOf(selectTechniqueHours(s, t.id), t.tier).step !== 'learning' && orderRefusal(t) === null && !(selectPath(s) === 'jedi' && t.side === 'dark'))
      .map((t) => t.id);
    if (!known.length) return none;
    const rate = practiceRate(sourceKind, false);
    const usePlan = Object.keys(plan).length > 0;
    return {
      hours: (h) => {
        const take = Math.min(knightHours, h) * rate;
        return usePlan ? splitPlan(take, plan, (id) => known.includes(id)) : splitKnown(take, curriculumFor(selectPath(s), selectCharacter(s).archetype), known);
      },
      taught: [],
      why: `the Knight's technique practice (${usePlan ? 'the practice plan' : 'the known techniques'}, ${practiceWhy(sourceKind, [rate])})`,
    };
  }
  // The Order's curriculum share (section E): a trainee's Force block with the instructors or the master.
  const orderBlock = a.group === 'force' && TRAINEE_RANKS.includes(rank) && (src.source?.kind === 'instructor' || src.source?.kind === 'master');
  if (!orderBlock) return none;
  const phase = CURRICULUM_PHASE_OF_ROW[rank]!;
  const open = (id: string): boolean => {
    const t = TECHNIQUE_BY_ID.get(id);
    return t !== undefined && t.lock.kind === 'none' && gateRefusal(t) === null && orderRefusal(t) === null && (t.id !== 'lightning' || isSith);
  };
  const plan = s.progression.techniquePlan;
  const curriculum = curriculumFor(selectPath(s), selectCharacter(s).archetype);
  return {
    hours: (h) => {
      const share = h * ORDER_TECHNIQUE_SHARE * practiceRate('teacher', true);
      return plan && Object.keys(plan).length ? splitPlan(share, plan, open) : splitCurriculum(share, curriculum, phase, open);
    },
    taught: [],
    why: `the ${Math.round(ORDER_TECHNIQUE_SHARE * 100)}% curriculum share of the Order's Force block`,
  };
}
