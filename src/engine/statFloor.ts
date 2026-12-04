// The Intelligence and Charisma floors (m9-floors, D-712; the rule since m9-floors2, D-713, Jared, 3 Dec 2026). Pure.
//
// The floor is only a minimum: level = max(the floor by age, the level all the XP earned from 0 gives). Training does not stack on
// top of it (everyday life already teaches the first ~30 points that training would), so a character who trains gets the level its
// XP gives, and the floor matters only for those who do not train. The other natural baselines (the body, Willpower) stay additive
// (D-102).
import { levelExact, levelWithNatural, xpForLevel } from './curve';

/** The skills whose natural level is a floor (D-712). */
export const FLOOR_STATS: readonly string[] = ['intelligence', 'charisma'];
export const isFloorStat = (id: string): boolean => FLOOR_STATS.includes(id);

/** A skill's exact level from its XP and its natural level (the minimum, for a floor stat). */
export function skillLevel(id: string, xp: number, natural: number): number {
  return isFloorStat(id) ? Math.max(natural, levelExact(xp)) : levelWithNatural(xp, natural);
}

/** The total XP a level reads (the skill card's): a floor stat's own XP, at least the floor's; else the natural level's + trained. */
export function skillTotalXp(id: string, xp: number, natural: number): number {
  return isFloorStat(id) ? Math.max(xpForLevel(natural), Math.max(0, xp)) : xpForLevel(natural) + Math.max(0, xp);
}
