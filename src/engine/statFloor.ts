// The Intelligence and Charisma floors (m9-floors items 2-4, Jared, 3 Dec 2026; D-712). Pure.
//
// A floor, not added XP: the level is max(floor, the level of trained XP + lift). The lift is the XP the floor has lifted the skill
// by: whenever XP is credited while the skill sits under the floor, the lift first rises so the skill stands on the floor, and the new
// XP counts from there (XP earned below the floor is not wasted). A character above the floor keeps its level and gains nothing
// passive. The other natural baselines (the body, Willpower) stay additive (D-102).
import { levelExact, levelWithNatural, xpForLevel } from './curve';

/** The skills whose natural level is a floor (D-712). */
export const FLOOR_STATS: readonly string[] = ['intelligence', 'charisma'];
export const isFloorStat = (id: string): boolean => FLOOR_STATS.includes(id);

/** A skill's exact level from its trained XP, its floor lift and its natural level (the floor for a floor stat). */
export function skillLevel(id: string, xp: number, lift: number, natural: number): number {
  if (!isFloorStat(id)) return levelWithNatural(xp, natural);
  return Math.max(natural, levelExact(Math.max(0, xp) + Math.max(0, lift)));
}

/** The lift once XP is credited at this floor: raised so the skill stands on the floor before the new XP lands. Others: 0. */
export function liftOnCredit(id: string, xp: number, lift: number, natural: number): number {
  if (!isFloorStat(id)) return lift;
  return Math.max(lift, xpForLevel(natural) - Math.max(0, xp));
}

/**
 * The lift of a life lived in closed form (creation and generated NPCs): the most the floor stood above the trained XP at any age of
 * the life (the same as crediting the XP a little at a time on the way). `samples`: the trained XP and the floor at ages up to now.
 */
export function liftOverLife(samples: readonly { xp: number; natural: number }[]): number {
  let lift = 0;
  for (const p of samples) lift = Math.max(lift, xpForLevel(p.natural) - Math.max(0, p.xp));
  return lift;
}

/** The total XP a level reads (the display's): trained + lift for a floor stat (at least the floor's), else natural's + trained. */
export function skillTotalXp(id: string, xp: number, lift: number, natural: number): number {
  if (!isFloorStat(id)) return xpForLevel(natural) + Math.max(0, xp);
  return Math.max(xpForLevel(natural), Math.max(0, xp) + Math.max(0, lift));
}
