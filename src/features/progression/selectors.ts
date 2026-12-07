// Progression selectors: every level, tier, capacity and effective level is derived here, never
// stored (architecture §2 "Derived, never stored").
import { styleNow } from '../../engine/martialStyles';
import { SKILLS, SKILL_BY_ID, type PhysicalStat } from '../../data/skills';
import { levelExact, tierOf, xpForLevel } from '../../engine/curve';
import { isFloorStat, skillLevel, skillTotalXp } from '../../engine/statFloor';
import { ciTrackNow, drillCeiling, type CiTrack } from '../../engine/appliedExperience';
import { RANK_CI } from '../../data/combat.config';
import { capacities, type Capacities } from '../../engine/fatigue';
import { lastingPenalty, type LastingInjury } from '../../engine/lasting';
import { CAPACITY_ENDURANCE_KINDS } from '../../data/health.config';
import { assumedAgeing, bodyAge, type Ageing } from '../../engine/ageing';
import { forceScore, lifeDraws, lifespan, lifestyleOf, type Lifespan, type Lifestyle } from '../../engine/lifespan';
import { START_CLASS } from '../../data/lifespan.config';
import { bodyCapAt, forceBoost, naturalLevel, physicalPerformance } from '../../engine/species';
import { speciesDef, trainingAge } from '../../data/species';
import { isTempleBasicsSkill, templeBasicsFloor } from '../../engine/templeBasics';
import { forceCeiling, forceCountOf, isCeiledSkill, isForceSensitiveCount } from '../../engine/midichlorians';
import type { StateOfMind, TierName } from '../../data/progression.config';
import type { GameState } from '../../state/gameState';
import { selectExactAge, selectSpeciesId, selectTrainingAge } from '../character/selectors';
import { activeState, despairMult, griefMult, type TierBeat } from './progression';
import { ABILITY_MAP, APPLICATION_BY_ID, CURRICULUM_PHASE_OF_ROW, DISCIPLINES, DISCIPLINE_NAMES, TECHNIQUE_BY_ID, curriculumFor, techniqueOfSkill, type ApplicationDef, type Discipline, type TechniqueDef } from '../../data/forceTechniques';
import { abilityLevelFrom, applicationOpen, disciplineLevel, firstUsePenalty, stepOf, techniqueStrength, techniqueTermLabel, type StepState } from '../../engine/forceTechniques';

export const selectSkillXp = (s: GameState, id: string): number => s.progression.skills[id]?.xp ?? 0;
export const selectRust = (s: GameState, id: string): number => s.progression.skills[id]?.rust ?? 0;
export const selectNatural = (s: GameState, id: string): number => naturalLevel(id, selectSpeciesId(s), selectExactAge(s));

/**
 * Total exact level: trained XP plus the natural baseline (progression-numbers §11a). A Force ability's level is its technique's
 * strength since D-709: the discipline its core stats give times the technique's step (an application: its base's, once open).
 */
export function selectLevelExact(s: GameState, id: string): number {
  if (SKILL_BY_ID.get(id)?.kind === 'forceAbility') return selectAbilityLevel(s, id);
  const level = skillLevel(id, selectSkillXp(s, id), selectNatural(s, id));
  // The Force stats never pass the count's ceiling (D-704); XP past it earns nothing.
  return isCeiledSkill(id) ? Math.min(level, selectForceCeiling(s)) : level;
}

/** The character's midi-chlorian count (D-704): the stored one, else the Force tier's anchor (older saves). */
export const selectForceCount = (s: GameState): number => forceCountOf(s.character);
/** The Force-skill ceiling the count gives (D-704). */
export const selectForceCeiling = (s: GameState): number => forceCeiling(selectForceCount(s));
/**
 * The count as the sheet shows it, for Force users only (D-704; measured at the Temple or by their order): the Jedi, Sith and
 * outsider paths, and a career character created Force-sensitive. Null for everyone else (the count stays hidden).
 */
export function selectForceCountShown(s: GameState): number | null {
  const c = s.character;
  if (c.path === 'career') return c.forceCount !== undefined && isForceSensitiveCount(c.forceCount) ? c.forceCount : null;
  return c.trainingStartAge === null && c.forceCount === undefined ? null : selectForceCount(s);
}

/**
 * Temple field basics (D-615): the floor a Temple-trained Jedi's field skills never fall below, by the training age through the Initiate
 * years (0 for any other skill, path, or a character with no training start). Not the trained level: XP, rust, the pace and the
 * calibration read selectLevelExact; checks, the duel and the sheet read the usable level.
 */
export function selectTempleBasics(s: GameState, id: string): number {
  const c = s.character;
  if (c.path !== 'jedi' || c.trainingStartAge === null || !isTempleBasicsSkill(id)) return 0;
  return templeBasicsFloor(selectTrainingAge(s), trainingAge(speciesDef(c.speciesId), c.trainingStartAge));
}

/** The level a skill is used at (D-615): the trained level, or the Temple basics floor when that is higher. */
export const selectUsableLevel = (s: GameState, id: string): number => Math.max(selectLevelExact(s, id), selectTempleBasics(s, id));

/** The displayed level (floor). */
export const selectLevel = (s: GameState, id: string): number => Math.floor(selectLevelExact(s, id) + 1e-9);


/** The highest Force body-ability level (progression-numbers §11). */
export function selectBodyAbilityLevel(s: GameState): number {
  let best = 0;
  for (const sk of SKILLS) if (sk.bodyAbility) best = Math.max(best, selectLevelExact(s, sk.id));
  return best;
}

export const selectForceBoost = (s: GameState): number => forceBoost(selectLevelExact(s, 'forceControl'), selectBodyAbilityLevel(s));
/** The body age now (D-472): the species' age map, slowed after prime by Force Control. */
/** The Force score now (m9-lifespans item 4): 0.6 Force Control + 0.4 Meditation. */
export const selectForceScoreNow = (s: GameState): number => forceScore(selectLevelExact(s, 'forceControl'), selectLevelExact(s, 'meditation'));
/** How the character lives (m9-lifespans items 2-3): the start option's class or the Jedi lifestyle, else by path and archetype. */
export function selectLifestyle(s: GameState): Lifestyle {
  const c = s.character;
  return (c.start ? START_CLASS[c.start.optionId] : undefined) ?? lifestyleOf(c.path, c.archetype);
}
/** The character's lifespan, Human-equivalent years (m9-lifespans item 5): seeded by the id; the Force part from the highest score reached. */
export const selectLifespan = (s: GameState): Lifespan => lifespan(lifeDraws(s.character.id), selectLifestyle(s), Math.max(s.progression.ageing?.lifeForce ?? 0, selectForceScoreNow(s)));
export const selectBodyAgeNow = (s: GameState): number => bodyAge(speciesDef(selectSpeciesId(s)), selectExactAge(s), selectLifespan(s).h);
/** The body's ageing: the tracked record, or the one a life before play leaves. */
export const selectAgeing = (s: GameState): Ageing => s.progression.ageing ?? assumedAgeing(selectBodyAgeNow(s));
export const selectBodyCap = (s: GameState, stat: PhysicalStat): number => bodyCapAt(selectSpeciesId(s), stat, selectAgeing(s).bodyAge);

/**
 * Physical performance = min(level less the age loss, body cap) + Force boost; other skills are their level, or the Temple basics floor
 * when that is higher (D-615: a usable level; none of its skills is physical).
 */
export function selectPerformance(s: GameState, id: string): number {
  return Math.max(selectTrainedPerformance(s, id), selectTempleBasics(s, id));
}

/**
 * A physical stat's performance before the body's decline (m9-overnight 1F16): the trained level under the body cap, with the Force boost,
 * no ageing loss. Vitality takes the decline once, on its whole body part (engine/vitality.ts maxVitalityAged).
 */
export function selectPerformanceUnaged(s: GameState, id: string): number {
  const level = selectLevelExact(s, id);
  const trained = SKILL_BY_ID.get(id)?.category !== 'physical' ? level : physicalPerformance(id, level, bodyCapAt(selectSpeciesId(s), id as PhysicalStat, selectAgeing(s).bodyAge), selectForceBoost(s), 0);
  return Math.max(trained, selectTempleBasics(s, id));
}

/** The performance of the trained level alone (no Temple basics floor): what training's own challenge reads (D-615). */
export function selectTrainedPerformance(s: GameState, id: string): number {
  const level = selectLevelExact(s, id);
  if (SKILL_BY_ID.get(id)?.category !== 'physical') return level;
  const stat = id as PhysicalStat;
  const a = selectAgeing(s);
  return physicalPerformance(id, level, bodyCapAt(selectSpeciesId(s), stat, a.bodyAge), selectForceBoost(s), a.loss[stat]);
}


/** Meter capacities from Endurance, Willpower and Force Control, cut by the overtraining streak. */
export function selectCapacities(s: GameState): Capacities {
  return capacities(capacityEndurance(selectPerformance(s, 'endurance'), s.health.lasting as readonly LastingInjury[]), selectLevelExact(s, 'willpower'), selectLevelExact(s, 'forceControl'), s.progression.overtrainStreak);
}

/**
 * Endurance as the fatigue meters read it (Jared, D-252): a lost leg's Endurance penalty (progression-numbers §18:
 * P 0.15 x (1 - adaptation)) cuts the capacity, in and out of fights. Only the kinds in CAPACITY_ENDURANCE_KINDS.
 */
export function capacityEndurance(endurance: number, lasting: readonly LastingInjury[]): number {
  return endurance * (1 - lastingPenalty(lasting.filter((l) => CAPACITY_ENDURANCE_KINDS.includes(l.kind)), 'endurance'));
}

export const selectStateOfMind = (s: GameState): StateOfMind => activeState(s.progression.stateOfMind, s.clock.now.day);
export const selectGriefMult = (s: GameState): number => griefMult(s.progression.grief, s.clock.now.day);
export const selectDespairMult = (s: GameState): number => despairMult(s.progression.stateOfMind, s.clock.now.day);
export const selectTierBeats = (s: GameState): readonly TierBeat[] => s.progression.tierBeatsPending;
export const selectOvertrainStreak = (s: GameState): number => s.progression.overtrainStreak;

export interface SkillView {
  id: string;
  name: string;
  category: string;
  kind: string;
  /** Trained XP only. */
  xp: number;
  /** Total XP on the curve (natural baseline included): level = floor((xpTotal / K)^(1/1.75)). */
  xpTotal: number;
  /** Total XP where the current displayed level starts. */
  levelXp: number;
  /** Total XP the next level needs. */
  nextXp: number;
  level: number;
  levelExact: number;
  natural: number;
  performance: number;
  rust: number;
  tier: TierName;
  /** The Temple basics floor (D-615), 0 when none; the sheet shows it when it is above the trained level. */
  basics: number;
  /**
   * A floor stat below its floor (D-712; m9-playtest8b item 2): the exact level its own XP gives, so training below the floor shows.
   * Absent when the XP is at or above the floor (the level is the trained level) and for every other skill.
   */
  trained?: number;
}

/** Every skill the character has (trained XP or a natural baseline), for the sheet and the prompt. */
export function selectSkillViews(s: GameState): SkillView[] {
  const out: SkillView[] = [];
  for (const sk of SKILLS) {
    // A Force ability (D-709): its derived strength, shown when known; it holds no XP of its own.
    if (sk.kind === 'forceAbility') {
      const exact = selectAbilityLevel(s, sk.id);
      if (exact <= 0) continue;
      const level = Math.floor(exact + 1e-9);
      out.push({ id: sk.id, name: sk.name, category: sk.category, kind: sk.kind, xp: 0, xpTotal: xpForLevel(exact), levelXp: xpForLevel(level), nextXp: xpForLevel(level + 1), level, levelExact: exact, natural: 0, performance: exact, rust: 0, tier: tierOf(level), basics: 0 });
      continue;
    }
    const xp = selectSkillXp(s, sk.id);
    const natural = selectNatural(s, sk.id);
    const basics = selectTempleBasics(s, sk.id);
    if (xp <= 0 && natural <= 0 && basics <= 0) continue;
    const exact = skillLevel(sk.id, xp, natural);
    const level = Math.floor(exact + 1e-9);
    const xpTotal = skillTotalXp(sk.id, xp, natural);
    const trained = isFloorStat(sk.id) && levelExact(Math.max(0, xp)) < natural ? levelExact(Math.max(0, xp)) : undefined;
    out.push({ id: sk.id, name: sk.name, category: sk.category, kind: sk.kind, xp, xpTotal, levelXp: xpForLevel(level), nextXp: xpForLevel(level + 1), level, levelExact: exact, natural, performance: selectPerformance(s, sk.id), rust: selectRust(s, sk.id), tier: tierOf(level), basics, ...(trained !== undefined ? { trained } : {}) });
  }
  return out;
}

// Training resolution is a pure read of the state plus a request (it returns events; it changes
// nothing), so it is part of the feature's public selector surface for the turn layer.
// The Force XP trial (harness only; off in the game): the day planner's strain trim and report.
export { forceHours, recordPlan, strainTrim } from './forceXpTrialHook';
export { resolveTraining, type SpeedParts, type TrainingCard, type TrainingPlan, type TrainingRequest, type TrainingSource } from './training';

// ---- Applied experience, combat integration, the drill ceiling (progression-numbers §7-8; M5) ----
const groupOf = (id: string): string => SKILL_BY_ID.get(id)?.formGroup ?? id;
/** E of a lightsaber form's group. */
export const selectE = (s: GameState, formId: string): number => s.progression.E[groupOf(formId)]?.E ?? 0;
/**
 * The player's rank floor on CI (m9-npc-force2 item 1): the baseline NPCs of the same rank carry (RANK_CI: Padawan, acolyte, apprentice
 * 10; Knight, Master, Lord 20; an Initiate 0), read from the current rank; ranks outside the table (no Order rank) have none.
 */
export const selectCIFloor = (s: GameState): number => RANK_CI[s.ranks.rank] ?? 0;
/** A CI track's earned value now (its fade applied; m9-npc-force2 item 7), without the floor. */
export const selectCIEarned = (s: GameState, abilityId: string, track: CiTrack): number => {
  const c = s.progression.CI[abilityId];
  return c ? ciTrackNow(c[track]) : 0;
};
/**
 * CI of a combat Force ability on a track (§8; m9-npc-force2 items 1 and 7): max(the rank floor, the track's earned CI now). Without a
 * track, the higher of the two (the card's summary).
 */
export const selectCI = (s: GameState, abilityId: string, track?: CiTrack): number =>
  Math.max(selectCIFloor(s), track ? selectCIEarned(s, abilityId, track) : Math.max(selectCIEarned(s, abilityId, 'force'), selectCIEarned(s, abilityId, 'other')));
/** Drill ceiling = 25 + E. */
export const selectDrillCeiling = (s: GameState, formId: string): number => drillCeiling(selectE(s, formId));
export const selectBank = (s: GameState, formId: string): number => s.progression.bank[formId] ?? 0;

/** Melee styles held now (m8-skills, D-513): proficiency after fading, by style id. */
export function selectStyles(s: GameState): Record<string, number> {
  const day = s.clock.now.day;
  return Object.fromEntries(Object.entries(s.progression.styles ?? {}).map(([id, st]) => [id, styleNow(st, day)]));
}


// The Train list (m8-fixes G6): what the path and the teachers at hand make available, for the UI.
export { selectHasSaberTraining, selectOutsideForce, selectTrainOptions, type TrainOption } from './training';


// ---- Force techniques (m9-force-rework, D-709; spec/force-techniques.md) ----

/** A discipline's level from the core stats (section A). */
export const selectDisciplineLevel = (s: GameState, d: Discipline): number => disciplineLevel(d, (stat) => selectLevelExact(s, stat));
export const selectTechniqueHours = (s: GameState, id: string): number => s.progression.techniques?.[id]?.h ?? 0;
const techniqueFloor = (s: GameState, id: string): number => s.progression.techniques?.[id]?.floor ?? 0;
/** An application learned only from a teacher is open once taught (D-709: Electric Judgment). */
const appKnown = (s: GameState, appId: string): boolean => APPLICATION_BY_ID.get(appId)?.lock?.kind !== 'taughtOnly' || (s.progression.appsTaught ?? []).includes(appId);

const techniquePin = (s: GameState, id: string): number | undefined => s.progression.techniques?.[id]?.pin;

/** A technique's strength now (section B); a dev pin (D-180) in its place. */
export function selectTechniqueStrength(s: GameState, id: string): number {
  const t = TECHNIQUE_BY_ID.get(id);
  if (!t) return 0;
  const pin = techniquePin(s, id);
  if (pin !== undefined) return pin;
  return techniqueStrength(selectDisciplineLevel(s, t.discipline), selectTechniqueHours(s, id), t.tier, techniqueFloor(s, id));
}

/** A Force ability skill's level (section F): what selectLevelExact returns for it. */
export function selectAbilityLevel(s: GameState, skill: string): number {
  const m = ABILITY_MAP[skill];
  const tech = m ? (m.kind === 'technique' ? m.id : APPLICATION_BY_ID.get(m.id)!.base) : null;
  const pin = tech ? techniquePin(s, tech) : undefined;
  if (pin !== undefined) return m!.kind === 'application' && !appKnown(s, m!.id) ? 0 : pin;
  return abilityLevelFrom(skill, (id) => selectTechniqueHours(s, id), (d) => selectDisciplineLevel(s, d), (id) => techniqueFloor(s, id), (id) => appKnown(s, id));
}

/** Whether an application is open now (section C): base known, threshold met, taught where it must be. */
export function selectApplicationOpen(s: GameState, appId: string): boolean {
  const a = APPLICATION_BY_ID.get(appId);
  if (!a || !appKnown(s, appId)) return false;
  const b = TECHNIQUE_BY_ID.get(a.base)!;
  return applicationOpen(a, selectDisciplineLevel(s, b.discipline), selectTechniqueHours(s, b.id));
}

/**
 * Why an application cannot be used now, or null when it is open (m9-playtest8 item 3: "Force Wave" became a plain Push): the base not
 * known, taught only, or the discipline under the application's threshold ("your Telekinesis 28 is below the Force Wave's threshold 35").
 */
export function selectApplicationWhyNot(s: GameState, appId: string): string | null {
  const a = APPLICATION_BY_ID.get(appId);
  if (!a) return `${appId} is not an application`;
  if (selectApplicationOpen(s, appId)) return null;
  const b = TECHNIQUE_BY_ID.get(a.base)!;
  if (!appKnown(s, appId)) return `${a.name} is learned only from a teacher`;
  const disc = selectDisciplineLevel(s, b.discipline);
  if (disc < a.threshold - 1e-9) return `your ${DISCIPLINE_NAMES[b.discipline]} ${disc.toFixed(1)} is below the ${a.name}'s threshold ${a.threshold}`;
  return `${a.name} needs ${b.name} known first`;
}

/** The first-use penalty on an application's roll (section C). */
export const selectFirstUsePenalty = (s: GameState, appId: string): number => firstUsePenalty(s.progression.appUses?.[appId] ?? 0);

/** The level term a roll names for an ability (D-708, D-709): "Push: Telekinesis 62 x practised 0.8". */
export function selectAbilityTerm(s: GameState, skill: string): string {
  const m = ABILITY_MAP[skill];
  if (!m) return 'level';
  const t = TECHNIQUE_BY_ID.get(m.kind === 'technique' ? m.id : APPLICATION_BY_ID.get(m.id)!.base)!;
  const name = m.kind === 'technique' ? t.name : `${APPLICATION_BY_ID.get(m.id)!.name} (${t.name})`;
  return techniqueTermLabel(name, t.discipline, selectDisciplineLevel(s, t.discipline), selectTechniqueHours(s, t.id), t.tier, techniqueFloor(s, t.id));
}

export interface TechniqueView {
  id: string;
  name: string;
  tier: TechniqueDef['tier'];
  kind: TechniqueDef['kind'];
  hours: number;
  step: StepState;
  strength: number;
  /** Applications open now. */
  applications: string[];
  /** The combat Force abilities this technique carries, each with both CI tracks (m9-npc-force2 item 7g). */
  ci: CIView[];
}
/** One CI track as the card shows it: the CI used in a fight (the rank floor applied), the earned value, its peak, and whether it fades. */
export interface CITrackView {
  ci: number;
  earned: number;
  peak: number;
  fading: boolean;
}
export interface CIView {
  abilityId: string;
  name: string;
  force: CITrackView;
  other: CITrackView;
}

/** Both CI tracks of a combat Force ability (m9-npc-force2 items 1, 7g). */
export function selectCIView(s: GameState, abilityId: string): CIView {
  const c = s.progression.CI[abilityId];
  const floor = selectCIFloor(s);
  const view = (t: CiTrack): CITrackView => {
    const earned = c ? ciTrackNow(c[t]) : 0;
    return { ci: Math.max(floor, earned), earned, peak: c?.[t].peak ?? 0, fading: !!c && earned < c[t].CI - 1e-9 };
  };
  return { abilityId, name: SKILL_BY_ID.get(abilityId)?.name ?? abilityId, force: view('force'), other: view('other') };
}

/** The combat Force abilities (skills.ts forceAbility, not non-combat) a technique carries: its own skill and its applications'. */
function combatAbilitiesOf(techniqueId: string): string[] {
  return SKILLS.filter((d) => d.kind === 'forceAbility' && d.forceUse !== 'nonCombat' && techniqueOfSkill(d.id) === techniqueId).map((d) => d.id);
}
export interface DisciplineView {
  id: Discipline;
  name: string;
  level: number;
  techniques: TechniqueView[];
}

/** The Character card's Force section (section G): each discipline's level and its known or started techniques. */
export function selectDisciplineViews(s: GameState): DisciplineView[] {
  const started = Object.entries(s.progression.techniques ?? {}).filter(([, t]) => t.h > 0).map(([id]) => id);
  return DISCIPLINES.map((d) => {
    const level = selectDisciplineLevel(s, d);
    const techniques = started
      .map((id) => TECHNIQUE_BY_ID.get(id))
      .filter((t): t is TechniqueDef => t !== undefined && t.discipline === d)
      .map((t) => {
        const hours = selectTechniqueHours(s, t.id);
        const apps = [...APPLICATION_BY_ID.values()].filter((a: ApplicationDef) => a.base === t.id && selectApplicationOpen(s, a.id)).map((a) => a.name);
        const ci = combatAbilitiesOf(t.id).filter((id) => selectLevelExact(s, id) > 0).map((id) => selectCIView(s, id));
        return { id: t.id, name: t.name, tier: t.tier, kind: t.kind, hours, step: stepOf(hours, t.tier), strength: selectTechniqueStrength(s, t.id), applications: apps, ci };
      })
      .sort((a, b) => b.hours - a.hours);
    return { id: d, name: DISCIPLINE_NAMES[d], level, techniques };
  });
}

/**
 * The curriculum's techniques the character's phase does not teach yet (m9-playtest8 item 16: Pull, Grip, Speed and five more stood on
 * an Initiate's curriculum line for three years and never started; they are taught from the Padawan years): empty past the Initiate rows
 * or with the player's own plan.
 */
export function selectCurriculumLater(s: GameState): { id: string; from: 'padawan' }[] {
  if (s.progression.techniquePlan && Object.keys(s.progression.techniquePlan).length) return [];
  if (CURRICULUM_PHASE_OF_ROW[s.ranks.rank] !== 'initiate') return [];
  return curriculumFor(s.character.path, s.character.archetype).filter((e) => e.from === 'padawan').map((e) => ({ id: e.id, from: 'padawan' as const }));
}

/** The technique practice plan in force (section E): the player's, else the curriculum's weights. */
export function selectTechniquePlan(s: GameState): Record<string, number> {
  if (s.progression.techniquePlan && Object.keys(s.progression.techniquePlan).length) return { ...s.progression.techniquePlan };
  return Object.fromEntries(curriculumFor(s.character.path, s.character.archetype).map((e) => [e.id, Math.round(e.weight * 10) / 10]));
}
