// Vitality, the short-term buffer (health.md §3). Pure. Vitality can never cause death or incapacitation.
import { VITALITY, VITALITY_RECOVERY } from '../data/health.config';

export interface VitalityInputs {
  endurance: number;
  strength: number;
  /** The Force body-ability level (progression-numbers §11). */
  bodyAbility: number;
}

/** Max Vitality = 20 + 0.6 End + 0.3 Str + 0.2 body ability (youngling 32, Knight 63.5, Master 97). */
export function maxVitality(i: VitalityInputs): number {
  return VITALITY.base + VITALITY.endurance * i.endurance + VITALITY.strength * i.strength + VITALITY.bodyAbility * i.bodyAbility;
}

/**
 * Max Vitality as the body ages (m9-overnight 1F16; playtest 9: a created Master of 105 had 115 against a Knight of 28 at 76): the base,
 * plus the body part (Endurance, Strength and the body ability, each before the decline) times what the body keeps (1 - the Endurance
 * loss share, the same share Endurance's own level loses). The Force boost and the body ability decline with the body now, as Endurance does.
 */
export function maxVitalityAged(i: VitalityInputs, enduranceLoss: number): number {
  const keep = 1 - Math.max(0, Math.min(1, enduranceLoss));
  return VITALITY.base + (maxVitality(i) - VITALITY.base) * keep;
}

/**
 * Max Vitality with the lasting injuries' Endurance penalty (Jared, D-255, design default): max x (1 - the combined
 * lasting Endurance penalty), each injury's P x (1 - adaptation) (a lost leg 0.15, burns or lung damage 0.4).
 */
export function maxVitalityWithLasting(max: number, lastingEndurancePenalty: number): number {
  return max * (1 - Math.max(0, Math.min(1, lastingEndurancePenalty)));
}

export type VitalityRecovery = 'rest' | 'light' | 'combat';

/** Recovery over `hours`: rest 50% of max per hour, light activity 15%, none in combat. */
export function recoverVitality(current: number, max: number, hours: number, kind: VitalityRecovery): number {
  const rate = kind === 'rest' ? VITALITY_RECOVERY.restPerHour : kind === 'light' ? VITALITY_RECOVERY.lightPerHour : 0;
  return Math.min(max, current + rate * max * Math.max(0, hours));
}


