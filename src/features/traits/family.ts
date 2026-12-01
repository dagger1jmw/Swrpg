// A Temple-raised character's family (m9-playtest2 item 14, D-647): taken to the Temple as a small child, they know no family but
// what the record holds (a relative the player named: a quiz note, a tie). The narrator never introduces a parent, sibling or other
// relative of theirs as fact. Pure.
import type { GameState } from '../../state/gameState';

/** A relative of the character's own (invented list). */
const OWN_RELATIVE = /\b(?:your|the\s+character's|his|her|their)\s+(?:birth\s+|own\s+|real\s+|long-lost\s+|lost\s+|older\s+|younger\s+|little\s+|elder\s+|twin\s+)?(?:mother|father|mum|mom|dad|parents?|brother|sister|siblings?|aunt|uncle|cousin|grandmother|grandfather|grandparents?|family)\b/i;

/** The character was raised in the Temple (the origin trait). */
export const selectTempleRaised = (s: GameState): boolean => s.traits?.held?.some((h) => h.id === 'templeRaised') === true;

/** Relatives the record holds: NPCs with a recorded relation (the player's words). */
export function selectRecordedRelatives(s: GameState): string[] {
  return Object.values(s.npcs.byId).filter((n) => typeof n.relation === 'string' && /mother|father|brother|sister|sibling|aunt|uncle|cousin|grand|parent/i.test(n.relation)).map((n) => `${n.name} (${n.relation})`);
}

/** Text that makes a relative of a Temple-raised character a fact, when none is recorded; the matching words or null. */
export function inventedRelative(text: string, s: GameState): string | null {
  if (!selectTempleRaised(s) || selectRecordedRelatives(s).length) return null;
  return OWN_RELATIVE.exec(text)?.[0] ?? null;
}

/** The narrator's FAMILY line for a Temple-raised character. */
export function selectFamilyLine(s: GameState): string | null {
  if (!selectTempleRaised(s)) return null;
  const known = selectRecordedRelatives(s);
  return `FAMILY (the code's): Temple-raised, brought to the Temple as a small child; ${known.length ? `the only relatives on record: ${known.join(', ')}` : 'no family is on record'}. Never introduce a parent, sibling or other relative of the character as fact, nor news from one.`;
}
