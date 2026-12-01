// Command by faction culture (m9-playtest4b item 3, D-667). Pure: the same NPC gets the same draw on every load.
import { COMMAND_CULTURES, SITH_OTHER_DEFAULT, type CommandCulture } from '../../data/factionCulture';
import { nextFloat, seedRng } from '../../engine/rng';

const uniform = (seed: string): number => nextFloat(seedRng(seed))[0];

/** The culture a faction's commander or holder of power follows at a year (BBY positive), or null for the plain rule. */
export function commandCultureAt(faction: string, role: string, bby: number): CommandCulture | null {
  const c = COMMAND_CULTURES.find((x) => x.factions.includes(faction) && bby <= x.fromBby && bby >= x.toBby);
  // The Sith Order's other states after the Sith empires (no lore of their own recorded): as the Sith empires.
  const found = c ?? (faction === 'sith' ? (COMMAND_CULTURES.find((x) => x.id === SITH_OTHER_DEFAULT) ?? null) : null);
  return found && found.roles.includes(role) ? found : null;
}

/** The culture's draw for one NPC (seeded by its id): sex and species. */
export function commandDraw(id: string, c: CommandCulture): { sex: 'male' | 'female'; species: string } {
  const sex = uniform(`culture:sex:${id}`) < c.femaleShare ? 'female' : 'male';
  if (uniform(`culture:alien:${id}`) < c.alienShare) return { sex, species: c.aliens[Math.floor(uniform(`culture:alienPick:${id}`) * c.aliens.length)]! };
  const total = c.core.reduce((a, [, w]) => a + w, 0);
  let u = uniform(`culture:core:${id}`) * total;
  for (const [sp, w] of c.core) {
    if ((u -= w) < 0) return { sex, species: sp };
  }
  return { sex, species: c.core[0]![0] };
}

/** A rare commander here (a woman in Imperial command, an alien in any of these): among the top of the field. */
export function rareInCommand(c: CommandCulture, sex: string, species: string): boolean {
  if (c.rareWomen && sex === 'female') return true;
  return !['other', 'unknown', 'droid'].includes(species) && !c.core.some(([sp]) => sp === species);
}
