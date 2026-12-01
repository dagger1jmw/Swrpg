// An NPC's sex and pronouns (m9-playtest4 item 9; D-664). Pure: the same NPC gets the same answer on every load.
import { CANON_SEX, GIVEN_NAME_SEX, givenName, PRONOUNS, type NpcSex, type Pronouns } from '../../data/npcSex';
import { nextFloat, seedRng } from '../../engine/rng';
import { CANON_BY_ID } from '../../data/canonNpcs';
import { commandCultureAt } from './culture';

const uniform = (seed: string): number => nextFloat(seedRng(seed))[0];

/** The fields the rule reads. */
export interface SexInputs {
  id: string;
  name: string;
  speciesId: string;
  canonId: string | null;
  description?: string | undefined;
  sex?: NpcSex | undefined;
}

/**
 * A canon figure in command whose sex the lore does not state (m9-playtest4b item 3, D-667): the culture's default where it has one (a
 * Galactic Empire officer: male), else null (seeded).
 */
export function canonCultureSex(canonId: string): 'male' | 'female' | null {
  const c = CANON_BY_ID.get(canonId);
  if (!c) return null;
  for (const r of c.ranks) {
    const cult = commandCultureAt(r.faction ?? c.faction, r.role, r.fromBby);
    if (cult?.canonDefaultSex) return cult.canonDefaultSex;
  }
  return null;
}

/** 50/50 seeded by a key (an NPC's id, or a generator's seed): never changes. */
export const seededSex = (key: string): 'male' | 'female' => (uniform(`sex:${key}`) < 0.5 ? 'male' : 'female');

/** A narrator's word for a sex (npcIntroduced `sex`, plain words), or null. */
export function sexFromWord(word: string | undefined | null): NpcSex | null {
  const w = (word ?? '').trim().toLowerCase();
  if (!w) return null;
  if (/^(?:m|male|man|boy|he|him|his|he\/him)$/.test(w)) return 'male';
  if (/^(?:f|female|woman|girl|she|her|hers|she\/her)$/.test(w)) return 'female';
  if (/^(?:it|none|droid|its)$/.test(w)) return 'none';
  if (/^(?:they|them|plural|group|they\/them)$/.test(w)) return 'plural';
  return null;
}

/** The description's own words ("a stern woman", "she keeps the archive"), when they point one way only. */
export function sexFromDescription(text: string | undefined): 'male' | 'female' | null {
  const t = ` ${(text ?? '').toLowerCase()} `;
  const f = (t.match(/\b(?:she|her|hers|herself|woman|girl|lady|mother|sister|daughter|wife|aunt|grandmother|matron|queen|princess)\b/g) ?? []).length;
  const m = (t.match(/\b(?:he|him|his|himself|man|boy|father|brother|son|husband|uncle|grandfather|king|prince)\b/g) ?? []).length;
  if (f > 0 && m === 0) return 'female';
  if (m > 0 && f === 0) return 'male';
  return null;
}

/**
 * The sex the code records for an NPC: a canon figure's from the lore (or seeded from its canon id when the lore leaves it open); a
 * droid "it" unless the lore says otherwise; else what is stored (the generator's or the narrator's at introduction); else the name
 * where the pools mark it, then the description, then 50/50 seeded by the id. An old save's NPC gets the same answer every load.
 */
export function npcSexOf(n: SexInputs): NpcSex {
  if (n.canonId) return CANON_SEX[n.canonId]?.sex ?? canonCultureSex(n.canonId) ?? seededSex(n.canonId);
  if (n.sex) return n.sex;
  if (n.speciesId === 'droid') return 'none';
  return GIVEN_NAME_SEX.get(givenName(n.name)) ?? sexFromDescription(n.description) ?? seededSex(n.id);
}

/**
 * The sex given at introduction (stored): the narrator's word or the generator's, unless the name's pool marks it (the name and the sex
 * never clash), or the NPC is a droid (it, unless the lore says otherwise; the canon link comes later and wins).
 */
export function sexAtIntroduction(id: string, name: string, speciesId: string, description: string, word: string | undefined, fallback?: 'male' | 'female'): NpcSex {
  if (speciesId === 'droid') return 'none';
  return GIVEN_NAME_SEX.get(givenName(name)) ?? sexFromWord(word) ?? sexFromDescription(description) ?? fallback ?? seededSex(id);
}

export const pronounsOf = (n: SexInputs): Pronouns => PRONOUNS[npcSexOf(n)];
