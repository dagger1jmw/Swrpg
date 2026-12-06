// Ageing (species.md section 1; D-472; m9-lifespans, D-728): body age, the physical decline after prime, stretched by each
// character's own lifespan. Pure.
import { AGE_TRAINING, ASSUMED_TRAINING, BODY_DECLINE, FULL_LIFE_H, PRIME_H } from '../data/ageing.config';
import { PHYSICAL_STATS, type PhysicalStat } from '../data/skills';
import { humanEquivalentAge, type SpeciesDef } from '../data/species';
import { interp } from './interp';

export const isPhysicalStat = (id: string): id is PhysicalStat => (PHYSICAL_STATS as readonly string[]).includes(id);

/**
 * Body age (m9-lifespans item 6; replaces D-727's FORCE_EXTENSION): the years after prime stretch with the character's lifespan
 * (Human-equivalent), so a body reaches the same state at the same share of a life: prime + (h - prime) x (100 - prime) / (lifespan -
 * prime). A lifespan of 100 (the anchor) leaves body age = h; a Master who will live to 140 ages more slowly than a labourer who will
 * live to 100. The years up to prime never stretch: decline starts at 30 for everyone.
 */
export function bodyAgeFromH(h: number, lifespanH: number = FULL_LIFE_H): number {
  if (h <= PRIME_H) return h;
  return PRIME_H + ((h - PRIME_H) * (FULL_LIFE_H - PRIME_H)) / Math.max(1, lifespanH - PRIME_H);
}

/** A character's body age (Human-equivalent) at an age, with its lifespan (Human-equivalent). A species whose lifespan holds the Force (Yoda's) reads the anchor. */
export const bodyAge = (species: SpeciesDef, age: number, lifespanH: number = FULL_LIFE_H): number =>
  bodyAgeFromH(humanEquivalentAge(species, age), species.lifespanIncludesForce === true ? FULL_LIFE_H : lifespanH);

/** The share of the peak the body itself has lost (0 up to prime). */
export const bodyDecline = (stat: PhysicalStat, body: number): number => interp(BODY_DECLINE[stat], body);

/** What training leaves of a loss: all of it untrained, less the kept share at full training. */
const lossKept = (share: number): number => 1 - AGE_TRAINING.keeps * Math.min(1, Math.max(0, share));

/** The share of a trained level lost to age, for a life trained at `share` (NPCs, and a character's life before play). */
export const ageLoss = (stat: PhysicalStat, body: number, share: number = ASSUMED_TRAINING): number => bodyDecline(stat, body) * lossKept(share);

export interface Ageing {
  /** The oldest body age reached: a longer lifespan later slows ageing, it never undoes it. */
  bodyAge: number;
  /** The highest Force score reached (m9-lifespans item 5): the lifespan is recomputed from it, only ever upward. */
  lifeForce?: number | undefined;
  loss: Readonly<Record<PhysicalStat, number>>;
}

/** Ageing for a life lived before play. */
export const assumedAgeing = (body: number): Ageing => ({
  bodyAge: body,
  loss: { strength: ageLoss('strength', body), agility: ageLoss('agility', body), endurance: ageLoss('endurance', body) },
});

/**
 * One day on: the loss grows with the body's decline, slowed by the last year's training of each stat, and never falls. The highest
 * Force score reached is kept with it (m9-lifespans item 5).
 */
export function ageingStep(prev: Ageing, bodyNow: number, hoursPerYear: (stat: PhysicalStat) => number, lifeForce?: number): Ageing {
  const body = Math.max(prev.bodyAge, bodyNow);
  const force = lifeForce === undefined ? prev.lifeForce : Math.max(prev.lifeForce ?? 0, lifeForce);
  if (body === prev.bodyAge) return force === prev.lifeForce ? prev : { ...prev, lifeForce: force };
  const loss = { ...prev.loss };
  for (const s of PHYSICAL_STATS) {
    const d = bodyDecline(s, body) - bodyDecline(s, prev.bodyAge);
    if (d > 0) loss[s] = Math.min(1, loss[s] + d * lossKept(hoursPerYear(s) / AGE_TRAINING.fullHoursPerYear));
  }
  return { bodyAge: body, loss, ...(force !== undefined ? { lifeForce: force } : {}) };
}
