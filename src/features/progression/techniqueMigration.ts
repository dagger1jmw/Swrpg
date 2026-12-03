// v5 -> v6 (m9-force-rework, D-709): an old save's Force abilities become technique steps. Each ability's level converts to the
// step whose strength is closest to it, never lower (engine/forceTechniques convertOldLevel), measured against the discipline its
// core stats give on the day of the save. Abilities that share a base (Push and Barrier; Grip and Choke) keep the higher result.
// The ability skills' XP is removed: their levels are derived from the techniques since. Pure.
import { APPLICATION_BY_ID, ABILITY_MAP, FIRST_USE, TECHNIQUE_BY_ID, type CoreForceStat } from '../../data/forceTechniques';
import { SKILL_BY_ID } from '../../data/skills';
import { DAYS_PER_YEAR } from '../../engine/calendar';
import { levelWithNatural } from '../../engine/curve';
import { convertOldLevel, disciplineLevel, seededAppUses } from '../../engine/forceTechniques';
import { forceCeiling, forceCountOf, isCeiledSkill } from '../../engine/midichlorians';
import { naturalLevel } from '../../engine/species';
import type { ProgressionSlice, TechniqueState } from './progression';

interface RawCharacter {
  speciesId?: string;
  birthDay?: number;
  forceCount?: number;
  talents?: Record<string, string>;
  path?: string;
}

/** A skill's level on a day from the slice's XP (natural baseline and the Force ceiling included). */
function coreLevelOf(slice: ProgressionSlice, ch: RawCharacter, day: number): (id: string) => number {
  const species = ch.speciesId ?? 'human';
  const age = Math.max(0, (day - (ch.birthDay ?? day)) / DAYS_PER_YEAR);
  const ceiling = forceCeiling(forceCountOf(ch as Parameters<typeof forceCountOf>[0]));
  return (id) => {
    const lv = levelWithNatural(slice.skills[id]?.xp ?? 0, naturalLevel(id, species, age));
    return isCeiledSkill(id) ? Math.min(lv, ceiling) : lv;
  };
}

/**
 * Seeded familiarity (Jared, 3 Dec 2026; D-711): a character created with years of practice (or an old save's, which had no
 * first-use penalty) starts with every ordinary open application of its known bases past the first-use penalty. The exceptions
 * keep it until first used in play (engine keepsFirstUse). Dark side history: the Sith path (no alignment record exists yet).
 * Counts already recorded are kept when higher.
 */
export function seedFamiliarity(slice: ProgressionSlice, ch: RawCharacter, day: number): ProgressionSlice {
  const core = coreLevelOf(slice, ch, day);
  const seeded = seededAppUses((id) => slice.techniques?.[id]?.h ?? 0, (d) => disciplineLevel(d, core), ch.path === 'sith');
  if (!Object.keys(seeded).length) return slice;
  const appUses: Record<string, number> = { ...(slice.appUses ?? {}) };
  for (const [id, n] of Object.entries(seeded)) appUses[id] = Math.max(appUses[id] ?? 0, n);
  return { ...slice, appUses };
}

/** The conversion itself, from the slice and what the save says of the character (tests call it directly). */
export function convertAbilities(slice: ProgressionSlice, ch: RawCharacter, day: number): ProgressionSlice {
  const level = coreLevelOf(slice, ch, day);
  const core = (stat: CoreForceStat): number => level(stat);
  const techniques: Record<string, TechniqueState> = { ...(slice.techniques ?? {}) };
  const appUses: Record<string, number> = { ...(slice.appUses ?? {}) };
  const appsTaught = new Set(slice.appsTaught ?? []);
  const skills = { ...slice.skills };
  for (const [skill, m] of Object.entries(ABILITY_MAP)) {
    if (SKILL_BY_ID.get(skill)?.kind !== 'forceAbility' || !skills[skill]) continue;
    const old = level(skill);
    delete skills[skill];
    if (old < 1) continue;
    const techId = m.kind === 'technique' ? m.id : APPLICATION_BY_ID.get(m.id)!.base;
    const t = TECHNIQUE_BY_ID.get(techId)!;
    const conv = convertOldLevel(old, disciplineLevel(t.discipline, core), t.tier);
    const prev = techniques[techId];
    const h = Math.max(prev?.h ?? 0, conv.hours);
    const floor = Math.max(prev?.floor ?? 0, conv.floor);
    techniques[techId] = { h, ...(floor > 0 ? { floor } : {}) };
    // A power already used carries no first-use penalty; one learned only from a teacher counts as taught.
    if (m.kind === 'application') {
      appUses[m.id] = Math.max(appUses[m.id] ?? 0, FIRST_USE.fadeUses);
      if (APPLICATION_BY_ID.get(m.id)!.lock?.kind === 'taughtOnly') appsTaught.add(m.id);
    }
  }
  return { ...slice, skills, techniques, appUses, ...(appsTaught.size ? { appsTaught: [...appsTaught] } : {}) };
}

export function migrateProgressionV5(old: unknown, state?: Record<string, unknown>): ProgressionSlice {
  const slice = old as ProgressionSlice;
  const ch = (state?.['character'] ?? {}) as RawCharacter;
  const clock = state?.['clock'] as { now?: { day?: unknown } } | undefined;
  const day = typeof clock?.now?.day === 'number' ? clock.now.day : (ch.birthDay ?? 0);
  return seedFamiliarity(convertAbilities(slice, ch, day), ch, day);
}
