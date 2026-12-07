import { tirednessLabel, type Meters } from '../../engine/fatigue';
import { forceFraction } from '../../engine/forceMeter';
import { SUPPRESSION_POWERS } from '../../data/health.config';
import type { GameState } from '../../state/gameState';
import { SKILL_BY_ID, SKILL_IDS } from '../../data/skills';
import { SEVERITIES } from '../../data/health.config';
import { aidCap, lastingAffects, lastingPenalty, type LastingInjury } from '../../engine/lasting';
import { maxVitalityAged, maxVitalityWithLasting } from '../../engine/vitality';
import { isDying, isIncapacitated, locationPenalty, statusLabel, woundLabel, woundPenalty, type Wound } from '../../engine/wounds';
import { selectAgeing, selectBodyAbilityLevel, selectCapacities, selectLevelExact, selectPerformanceUnaged } from '../progression/selectors';
import type { HealthSlice } from './health';

export const selectMeters = (s: GameState): Meters => s.health.meters;

export interface Fatigue {
  p: number;
  m: number;
  f: number;
  capacity: { p: number; m: number; f: number };
  labels: { p: string; m: string; f: string };
}

/** Meter fractions f = meter / capacity and their labels (derived, never stored). */
export function selectFatigue(s: GameState): Fatigue {
  const caps = selectCapacities(s);
  const m = s.health.meters;
  const p = m.p / caps.p;
  const mm = m.m / caps.m;
  const f = forceFraction(m.f, caps.f);
  return { p, m: mm, f, capacity: caps, labels: { p: tirednessLabel(p), m: tirednessLabel(mm), f: tirednessLabel(f) } };
}

/** Day-end tiredness for the overtraining streak: the higher of the physical and mental fractions. */
export const selectMaxFraction = (s: GameState): number => {
  const f = selectFatigue(s);
  return Math.max(f.p, f.m);
};

// ---- Vitality, wounds and status (health §3-6; M5). All derived; nothing here is stored. ----

export function selectMaxVitality(s: GameState): number {
  // The body's age (m9-overnight 1F16): the decline taken once on the body part, as Endurance takes it.
  const base = maxVitalityAged({ endurance: selectPerformanceUnaged(s, 'endurance'), strength: selectPerformanceUnaged(s, 'strength'), bodyAbility: selectBodyAbilityLevel(s) }, selectAgeing(s).loss.endurance ?? 0);
  // The lasting injuries' Endurance penalty (D-255).
  return maxVitalityWithLasting(base, lastingPenalty(s.health.lasting as readonly LastingInjury[], 'endurance'));
}
export const selectVitality = (s: GameState): number => Math.max(0, selectMaxVitality(s) - s.health.vitalityLost);
export const selectIsSpent = (s: GameState): boolean => selectVitality(s) <= 0;
export const selectWounds = (s: GameState): readonly Wound[] => s.health.wounds as readonly Wound[];
/**
 * The active wounds in a few words, worst first, for beside the Vitality bar (m8-fixes D2): health.md section 3 keeps wounds and
 * Vitality apart on purpose (M5 balance row 19: a clean saber hit can make a mortal wound and leave Vitality full), so the bar
 * itself does not show a wound; this line does. Null with no wounds.
 */
export function selectWoundTag(s: GameState, partText: (part: string) => string = (p) => p): string | null {
  const ws = [...selectWounds(s)].sort((a, b) => SEVERITIES.indexOf(b.severity) - SEVERITIES.indexOf(a.severity));
  const w = ws[0];
  if (!w) return null;
  const sev = woundLabel(w);
  return `${sev} wound (${partText(w.part)})${ws.length > 1 ? ` +${ws.length - 1} more` : ''}`;
}
export const selectLasting = (s: GameState): readonly LastingInjury[] => s.health.lasting as readonly LastingInjury[];
export const selectStatusLabel = (s: GameState): string => (s.health.death ? 'Dead' : statusLabel(selectWounds(s)));
export const selectIsDying = (s: GameState): boolean => s.health.death === null && isDying(selectWounds(s));
export const selectIsIncapacitated = (s: GameState): boolean => isIncapacitated(selectWounds(s));
export const selectDeath = (s: GameState): HealthSlice['death'] => s.health.death;
/** The total wound penalty on a skill (rolls §1): status + location, less Willpower resistance, capped at 50%. */
/** The share of wound penalties the active suppression powers remove (health §8; the strongest one, at most 0.8). */
export function selectSuppression(s: GameState): number {
  let best = 0;
  for (const a of s.health.suppression) {
    const p = SUPPRESSION_POWERS[a.abilityId];
    if (!p) continue;
    best = Math.max(best, p.skill === null ? p.max : Math.min(p.max, selectLevelExact(s, p.skill) / p.per));
  }
  return Math.min(0.8, best);
}
export const selectWoundPenalty = (s: GameState, skillId: string): number => woundPenalty(selectWounds(s), skillId, { willpower: selectLevelExact(s, 'willpower'), suppression: selectSuppression(s) });
/** The lasting-injury penalty on a skill (progression-numbers §18). */
export const selectLastingPenalty = (s: GameState, skillId: string): number => lastingPenalty(selectLasting(s), skillId);

/**
 * Skills the routine must not train normally (training-routines §6): those a moderate-or-worse wound penalizes
 * (rest until healed), and those a lasting injury affects (adaptation training).
 */
export function selectInjuredSkills(s: GameState): { rest: string[]; adapt: string[] } {
  const wounds = selectWounds(s).filter((w) => w.severity !== 'minor');
  const rest = SKILL_IDS.filter((id) => wounds.some((w) => locationPenalty([w], id) > 0));
  // A lost leg's form penalty (D-251) does not make form practice adaptation training: forms count toward the leg at
  // LEG_FORM_SHARE only (D-230), so the routine trains them as before.
  const legForm = (l: LastingInjury, id: string): boolean => l.kind === 'lostLeg' && SKILL_BY_ID.get(id)?.kind === 'form';
  const adapt = SKILL_IDS.filter((id) => !rest.includes(id) && selectLasting(s).some((l) => lastingAffects(l, id) && !legForm(l, id) && l.adaptation < aidCap(l) - 1e-9));
  return { rest, adapt };
}

/** The wound and lasting-injury schemas, shared with NPC health (npcs feature; the same shape, health §9). */
export { lastingSchema, woundSchema } from './health';
