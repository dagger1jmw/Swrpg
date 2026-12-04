// v6 -> v7 (m9-floors, D-712): Intelligence and Charisma became floors. An old save's level there was its trained XP on top of D-427's
// small additive natural level; the lift that keeps that level is the XP of the old natural level on the day of the save, so the
// character keeps its level (or stands on the new floor where that is higher). Pure.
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
    const lift = xpForLevel(interp(table, t));
    if (lift > 0) skills[id] = { ...st, lift: Math.max(st.lift ?? 0, lift) };
  }
  return { ...slice, skills };
}
