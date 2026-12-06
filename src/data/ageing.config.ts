// Ageing (Jared, 2026-11-24; M8 checklist item 2, D-472; docs-v2/spec/species.md section 1). EVERY number here is `invented`,
// for Jared to rule on. Ages are Human-equivalent (h): adult 18, prime 30, the end of a full life 100, for every species.
import type { PhysicalStat } from './skills';

/** Human-equivalent prime: the body's peak, and the age the decline and the lifespan's stretch count from. */
export const PRIME_H = 30;
/** The anchor lifespan: a body reads its own age for a life of 100 (m9-lifespans: the average Human lives about 110). */
export const FULL_LIFE_H = 100;

/**
 * The share of the body's peak lost by body age: slow at first, faster towards old age; only these stats decline. Strength
 * and Endurance keep the drop the Human body caps already had (80 to 25 over ages 35 to 100, progression-numbers section 11);
 * Agility starts to fall sooner.
 */
const FRAME: readonly (readonly [number, number])[] = [
  [30, 0],
  [35, 0],
  [45, 0.025],
  [55, 0.075],
  [65, 0.15],
  [75, 0.275],
  [85, 0.4375],
  [100, 0.6875],
  [120, 0.9],
];
export const BODY_DECLINE: Readonly<Record<PhysicalStat, readonly (readonly [number, number])[]>> = {
  strength: FRAME,
  endurance: FRAME,
  agility: [
    [30, 0],
    [35, 0.01],
    [45, 0.045],
    [55, 0.11],
    [65, 0.2],
    [75, 0.33],
    [85, 0.5],
    [100, 0.765],
    [120, 0.93],
  ],
};

// FORCE_EXTENSION (D-472, D-727) is gone (m9-lifespans, D-728): the body's years after prime stretch with each character's own
// lifespan (data/lifespan.config.ts, engine/lifespan.ts; engine/ageing.ts bodyAgeFromH).

/** Training a stat this many hours a year counts as full training; full training keeps this share of each year's loss away. */
export const AGE_TRAINING = { fullHoursPerYear: 150, keeps: 0.4 } as const;
/** What a life before play (and every NPC's) is assumed to have trained, as a share of full training. */
export const ASSUMED_TRAINING = 0.5;
