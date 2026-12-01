// Command by faction culture (m9-playtest4b item 3, D-667; m9-playtest5b item 7). Pure: the same NPC gets the same draw on every load.
import { COMMAND_CULTURES, type CommandCulture } from '../../data/factionCulture';
import { nextFloat, seedRng } from '../../engine/rng';

const uniform = (seed: string): number => nextFloat(seedRng(seed))[0];

/**
 * The culture a faction's commander or holder of power follows at a year (BBY positive), or null for the plain rule. The row must
 * hold the role too (the Fel Empire's officers and the One Sith's Lords share the years 130-138 ABY). No stand-in: a Sith faction
 * with no row of its own keeps the plain rule (m9-playtest5b item 7; it read as the Old Republic-era Sith Empire before). A
 * canon-only row (the Rule of Two) has no draw.
 */
export function commandCultureAt(faction: string, role: string, bby: number): CommandCulture | null {
  const c = COMMAND_CULTURES.find((x) => x.factions.includes(faction) && x.roles.includes(role) && bby <= x.fromBby && bby >= x.toBby) ?? null;
  return c && !c.canonOnly ? c : null;
}

/** The culture's draw for one NPC (seeded by its id): sex, and species (null where the culture leaves it open: the narrator's). */
export function commandDraw(id: string, c: CommandCulture): { sex: 'male' | 'female'; species: string | null } {
  const sex = uniform(`culture:sex:${id}`) < c.femaleShare ? 'female' : 'male';
  if (c.speciesOpen || !c.core.length) return { sex, species: null };
  if (uniform(`culture:alien:${id}`) < c.alienShare) return { sex, species: c.aliens[Math.floor(uniform(`culture:alienPick:${id}`) * c.aliens.length)]! };
  const total = c.core.reduce((a, [, w]) => a + w, 0);
  let u = uniform(`culture:core:${id}`) * total;
  for (const [sp, w] of c.core) {
    if ((u -= w) < 0) return { sex, species: sp };
  }
  return { sex, species: c.core[0]![0] };
}

/** A rare commander here (a woman in Imperial command, an alien in any of these): among the top of the field. Never where open. */
export function rareInCommand(c: CommandCulture, sex: string, species: string): boolean {
  if (c.rareWomen && sex === 'female') return true;
  if (c.speciesOpen || !c.core.length) return false;
  return !['other', 'unknown', 'droid'].includes(species) && !c.core.some(([sp]) => sp === species);
}
