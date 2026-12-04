// Intelligence and Charisma became floors (m9-floors, D-712; a minimum only since m9-floors2, D-713): the level is max(floor, the level
// of all the XP). An old save's level there was its trained XP on top of D-427's small additive natural level, so each migration folds
// what the old rule added into the skill's XP, and the character keeps its level (or stands on the floor where that is higher). Pure.
import { DAYS_PER_YEAR } from '../../engine/calendar';
import { xpForLevel } from '../../engine/curve';
import { interp } from '../../engine/interp';
import { speciesDef, trainingAge } from '../../data/species';
import type { ProgressionSlice } from './progression';

/** D-427's natural Intelligence and Charisma by training age (D-474), the additive levels the old saves were built on. */
const D427_NATURAL: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  intelligence: [
    [4, 4],
    [10, 8],
    [16, 12],
    [20, 14],
    [30, 16],
    [60, 18],
  ],
  charisma: [
    [4, 3],
    [10, 6],
    [16, 9],
    [20, 11],
    [30, 13],
    [60, 15],
  ],
};

export function migrateProgressionV6(old: unknown, state?: Record<string, unknown>): ProgressionSlice {
  const slice = old as ProgressionSlice;
  const ch = (state?.['character'] ?? {}) as { speciesId?: string; birthDay?: number };
  const clock = state?.['clock'] as { now?: { day?: unknown } } | undefined;
  const day = typeof clock?.now?.day === 'number' ? clock.now.day : (ch.birthDay ?? 0);
  const age = Math.max(0, (day - (ch.birthDay ?? day)) / DAYS_PER_YEAR);
  const t = trainingAge(speciesDef(ch.speciesId ?? 'human'), age);
  const skills = { ...slice.skills };
  for (const [id, table] of Object.entries(D427_NATURAL)) {
    const st = skills[id];
    if (!st || st.xp <= 0) continue;
    // v6 -> v7: the old natural level's XP on the day of the save joins the skill's XP.
    skills[id] = { ...st, xp: st.xp + xpForLevel(interp(table, t)) };
  }
  return { ...slice, skills };
}

/** v7 -> v8 (D-713): a save made under m9-floors' lift rule; the lift joins the skill's XP (the same level), and the field goes. */
export function migrateProgressionV7(old: unknown): ProgressionSlice {
  const slice = old as ProgressionSlice;
  const skills: ProgressionSlice['skills'] = {};
  for (const [id, st] of Object.entries(slice.skills)) {
    const { lift, ...rest } = st as typeof st & { lift?: number };
    skills[id] = lift && lift > 0 ? { ...rest, xp: rest.xp + lift } : rest;
  }
  return { ...slice, skills };
}
