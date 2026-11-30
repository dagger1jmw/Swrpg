// Temple field basics (D-615): the floor a Temple-trained Jedi's field skills never fall below. Pure.
import { TEMPLE_BASICS, TEMPLE_BASICS_SKILLS } from '../data/templeBasics.config';

export const isTempleBasicsSkill = (id: string): boolean => (TEMPLE_BASICS_SKILLS as readonly string[]).includes(id);

/**
 * The floor at a training age for training begun at `startAge` (both training ages): 0 at the start, rising linearly to the Trials'
 * level at 10 and to the selection level at 13, flat after. A start at 10 or later rises straight to the selection level by 13; a start
 * at 13 or later has no Initiate years and no floor.
 */
export function templeBasicsFloor(trainingAge: number, startAge: number): number {
  const { trials, selection } = TEMPLE_BASICS;
  if (startAge >= selection.age || trainingAge <= startAge) return 0;
  const pts: [number, number][] = startAge < trials.age ? [[startAge, 0], [trials.age, trials.level], [selection.age, selection.level]] : [[startAge, 0], [selection.age, selection.level]];
  if (trainingAge >= selection.age) return selection.level;
  for (let i = 1; i < pts.length; i++) {
    const [a0, l0] = pts[i - 1]!;
    const [a1, l1] = pts[i]!;
    if (trainingAge <= a1) return l0 + ((l1 - l0) * (trainingAge - a0)) / (a1 - a0);
  }
  return selection.level;
}

/** The levels with the floor applied (a skill above it is unchanged). */
export function withTempleBasics(levels: Readonly<Record<string, number>>, floor: number): Readonly<Record<string, number>> {
  if (floor <= 0) return levels;
  const out: Record<string, number> = { ...levels };
  for (const id of TEMPLE_BASICS_SKILLS) out[id] = Math.max(out[id] ?? 0, floor);
  return out;
}
