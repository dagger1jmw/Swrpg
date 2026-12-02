// Progression selectors: every level, tier, capacity and effective level is derived here, never
// stored (architecture §2 "Derived, never stored").
import { styleNow } from '../../engine/martialStyles';
import { SKILLS, SKILL_BY_ID, type PhysicalStat } from '../../data/skills';
import { levelWithNatural, tierOf, xpForLevel } from '../../engine/curve';
import { drillCeiling } from '../../engine/appliedExperience';
import { capacities, type Capacities } from '../../engine/fatigue';
import { lastingPenalty, type LastingInjury } from '../../engine/lasting';
import { CAPACITY_ENDURANCE_KINDS } from '../../data/health.config';
import { assumedAgeing, bodyAge, type Ageing } from '../../engine/ageing';
import { bodyCapAt, forceBoost, naturalLevel, physicalPerformance } from '../../engine/species';
import { speciesDef, trainingAge } from '../../data/species';
import { isTempleBasicsSkill, templeBasicsFloor } from '../../engine/templeBasics';
import { forceCeiling, forceCountOf, isCeiledSkill, isForceSensitiveCount } from '../../engine/midichlorians';
import type { StateOfMind, TierName } from '../../data/progression.config';
import type { GameState } from '../../state/gameState';
import { selectExactAge, selectSpeciesId, selectTrainingAge } from '../character/selectors';
import { activeState, despairMult, griefMult, type TierBeat } from './progression';

export const selectSkillXp = (s: GameState, id: string): number => s.progression.skills[id]?.xp ?? 0;
export const selectRust = (s: GameState, id: string): number => s.progression.skills[id]?.rust ?? 0;
export const selectNatural = (s: GameState, id: string): number => naturalLevel(id, selectSpeciesId(s), selectExactAge(s));

/** Total exact level: trained XP plus the natural baseline (progression-numbers §11a). */
export function selectLevelExact(s: GameState, id: string): number {
  const level = levelWithNatural(selectSkillXp(s, id), selectNatural(s, id));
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
export const selectBodyAgeNow = (s: GameState): number => bodyAge(speciesDef(selectSpeciesId(s)), selectExactAge(s), selectLevelExact(s, 'forceControl'));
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
}

/** Every skill the character has (trained XP or a natural baseline), for the sheet and the prompt. */
export function selectSkillViews(s: GameState): SkillView[] {
  const out: SkillView[] = [];
  for (const sk of SKILLS) {
    const xp = selectSkillXp(s, sk.id);
    const natural = selectNatural(s, sk.id);
    const basics = selectTempleBasics(s, sk.id);
    if (xp <= 0 && natural <= 0 && basics <= 0) continue;
    const exact = levelWithNatural(xp, natural);
    const level = Math.floor(exact + 1e-9);
    const xpTotal = xpForLevel(natural) + xp;
    out.push({ id: sk.id, name: sk.name, category: sk.category, kind: sk.kind, xp, xpTotal, levelXp: xpForLevel(level), nextXp: xpForLevel(level + 1), level, levelExact: exact, natural, performance: selectPerformance(s, sk.id), rust: selectRust(s, sk.id), tier: tierOf(level), basics });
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
/** CI of a combat Force ability. */
export const selectCI = (s: GameState, abilityId: string): number => s.progression.CI[abilityId]?.CI ?? 0;
/** Drill ceiling = 25 + E. */
export const selectDrillCeiling = (s: GameState, formId: string): number => drillCeiling(selectE(s, formId));
export const selectBank = (s: GameState, formId: string): number => s.progression.bank[formId] ?? 0;

/** Melee styles held now (m8-skills, D-513): proficiency after fading, by style id. */
export function selectStyles(s: GameState): Record<string, number> {
  const day = s.clock.now.day;
  return Object.fromEntries(Object.entries(s.progression.styles ?? {}).map(([id, st]) => [id, styleNow(st, day)]));
}


// The Train list (m8-fixes G6): what the path and the teachers at hand make available, for the UI.
export { selectTrainOptions, type TrainOption } from './training';
