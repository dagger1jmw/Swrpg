// A group of enemies is several bodies (m9-playtest5b item 3). A narrator may introduce a group as one NPC ("the guards", "a Sith
// patrol", sex "they"); fought as one fighter it read "the guards is down" and "the guards: the left arm is severed". The fight takes
// it as a minion group instead: each body its own fighter, numbered within its kind. Pure.
import { DEFAULT_MINION_KIND, minionKindFromWords } from '../../data/entityWords';
import { MINION_COUNT } from '../../data/npcGen.config';
import type { selectNpcs } from '../npcs/selectors';

type Npc = ReturnType<typeof selectNpcs>[number];

/** Nouns that name a group of people, plural or collective (invented list). */
const GROUP_NOUN = /\b(?:guards|troopers|soldiers|thugs|droids|mercenaries|pirates|raiders|bandits|warriors|assassins|acolytes|cultists|hunters|gangsters|enforcers|men|marines|sentries|militiamen|militia|fighters|attackers|gunmen|slavers|smugglers|brutes|beasts|creatures|squad|patrol|gang|band|crew|mob|pack|platoon|unit|detachment|garrison|escort|party|cell|lance)\b/i;
const COUNT_WORDS: Readonly<Record<string, number>> = { two: 2, pair: 2, couple: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, dozen: 12 };
/** Bodies in a group whose words give no number (invented). */
export const GROUP_DEFAULT_COUNT = 3;

/** Whether an NPC record stands for a group: the code's "they" (a group entry), or a name that is a group noun. */
export function isGroupNpc(n: Pick<Npc, 'name' | 'sex' | 'canonId'>): boolean {
  if (n.canonId) return false;
  if (n.sex === 'plural') return true;
  // The name's last word is a group noun: plural ("Sith Guards", "the troopers"), or collective with an article or in lower case
  // ("the patrol", "a squad"); a person's name is neither ("Hunter", "Crew Vos").
  const name = n.name.trim();
  const last = name.split(/\s+/).pop() ?? '';
  if (!GROUP_NOUN.test(last)) return false;
  const plural = /(?:s|men|militia)$/i.test(last);
  return plural || /^the\s/i.test(name) || /^\d|^(?:a|an|some|two|three|four|five|six|seven|eight|nine|ten|several)\s/i.test(name) || last === last.toLowerCase();
}

/** The bodies in a group: a number in its words ("two guards", "a pair of", "a dozen"), else the default. */
export function groupCount(text: string): number {
  const t = text.toLowerCase();
  const digit = /\b(\d{1,2})\b/.exec(t);
  const word = Object.keys(COUNT_WORDS).find((w) => new RegExp(`\\b${w}\\b`).test(t));
  const n = digit ? Number(digit[1]) : word ? COUNT_WORDS[word]! : /\bseveral\b|\bsquad\b|\bpatrol\b/.test(t) ? 4 : GROUP_DEFAULT_COUNT;
  return Math.min(MINION_COUNT.max, Math.max(2, n));
}

/** A group NPC as a minion group: its kind from its name, then its description, then its role; the count from the same words. */
export function groupAsMinions(n: Pick<Npc, 'name' | 'description' | 'role'>): { kind: string; count: number } {
  const kind = minionKindFromWords(n.name) ?? minionKindFromWords(n.description) ?? minionKindFromWords(n.role) ?? DEFAULT_MINION_KIND;
  return { kind, count: groupCount(`${n.name} ${n.description}`) };
}
