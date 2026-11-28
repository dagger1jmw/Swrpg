// "Suggest from my backstory" (m9-fix-backstory, D-586): the player's written Backstory read by the model into trait choices.
// Pure: the prompt, the reply schema and the check of the reply against the open traits. The model only proposes; this code
// keeps a pick only when it is open for its slot (the same gates as the form), drops a contradiction, and never touches anything
// outside the trait choices (no stats, no form numbers). The call itself lives in src/turn/backstorySuggest.ts.
import { z } from 'zod';
import { BACKSTORY_MAX, mentorFieldsFor, TRAIT_BY_ID, type TraitDef, type TraitKind } from '../../data/traits';
import { CONFLICTS, eligibleTraits, mentorFieldLabel, traitRefusal, type TraitContext } from './rules';

const pick = z.object({ id: z.string().max(40), why: z.string().max(240) });
/** The model's reply: one pick and a short reason per slot. An empty id on fourth or mentorField means none. */
export const backstoryReplySchema = z.object({ origin: pick, temperament: pick, scarOrTie: pick, fourth: pick, mentorField: pick });
export type BackstoryReply = z.infer<typeof backstoryReplySchema>;

export const TRAIT_SLOTS = ['origin', 'temperament', 'scarOrTie', 'fourth'] as const;
export type TraitSlot = (typeof TRAIT_SLOTS)[number];
const SLOT_KINDS: Record<TraitSlot, readonly TraitKind[]> = { origin: ['origin'], temperament: ['temperament'], scarOrTie: ['scar', 'tie'], fourth: ['temperament', 'scar', 'tie'] };
export const SLOT_LABEL: Record<TraitSlot | 'mentorField', string> = { origin: 'Origin', temperament: 'Temperament', scarOrTie: 'Scar or tie', fourth: 'Fourth', mentorField: "Mentor's field" };

/** The traits open for a slot (the fourth: flaw-heavy only), with the character's context. */
export function slotOptions(slot: TraitSlot, ctx: TraitContext): TraitDef[] {
  const list = SLOT_KINDS[slot].flatMap((k) => eligibleTraits(ctx, k));
  return slot === 'fourth' ? list.filter((t) => t.flawHeavy) : list;
}

/** The request: a system prompt with the open traits per slot, and the backstory as the user message. */
export function buildBackstoryPrompt(backstory: string, ctx: TraitContext): { system: string; user: string } {
  const { origin: _origin, ...noOrigin } = ctx;
  const line = (t: TraitDef): string => `- ${t.id}: ${t.name}. ${t.good}. But: ${t.bad}.`;
  const block = (slot: TraitSlot): string => [`${SLOT_LABEL[slot]}${slot === 'fourth' ? ' (optional, flaw-heavy; leave the id empty unless the backstory clearly shows it)' : ''}:`, ...slotOptions(slot, noOrigin).map(line)].join('\n');
  const system = [
    'You read a Star Wars Legends character backstory written by the player and suggest starting traits for the character creator.',
    `The character: ${ctx.path}, archetype ${ctx.archetype}, species ${ctx.speciesId}, born ${Math.abs(ctx.birthYear)} ${ctx.birthYear < 0 ? 'BBY' : 'ABY'}, story starts ${Math.abs(ctx.startYear)} ${ctx.startYear < 0 ? 'BBY' : 'ABY'}.`,
    'Pick exactly one id from each list below, the one the backstory supports best; use only the ids listed. The fourth must not repeat the temperament or the scar or tie.',
    'For each pick give "why": one short sentence (under 25 words) naming what in the backstory points to it. If the backstory says nothing relevant for a slot, pick the most fitting one and say so.',
    `mentorField: only when one pick is outsideMentor, one id from: ${mentorFieldsFor(ctx.path).map((f) => `${f} (${mentorFieldLabel(f, ctx.mainFormId)})`).join(', ')}; otherwise an empty id and an empty why.`,
    'The traits only; never stats, skills or numbers.',
    '',
    ...TRAIT_SLOTS.map(block).flatMap((b) => [b, '']),
  ].join('\n');
  return { system, user: `BACKSTORY:\n${backstory.trim().slice(0, BACKSTORY_MAX)}` };
}

export interface BackstorySuggestion {
  /** The picks that are open for their slot (absent: kept as the player had it). fourth '' = none. */
  picks: { origin?: string; temperament?: string; scarOrTie?: string; fourth?: string; mentorField?: string };
  /** One line per kept pick: "Origin: Temple-raised. <why>". */
  reasons: string[];
  /** Picks the code refused (closed, unknown, a contradiction), with the reason. */
  skipped: string[];
}

/** Checks the model's reply against the open traits (the origin first, as it opens or closes others) and the contradictions. */
export function resolveBackstoryReply(reply: BackstoryReply, ctx: TraitContext): BackstorySuggestion {
  const picks: BackstorySuggestion['picks'] = {};
  const reasons: string[] = [];
  const skipped: string[] = [];
  const name = (id: string): string => TRAIT_BY_ID.get(id)?.name ?? id;
  const why = (s: string): string => s.trim().replace(/\s+/g, ' ');
  const accept = (slot: TraitSlot | 'mentorField', id: string, text: string, label = name(id)): void => {
    (picks as Record<string, string>)[slot] = id;
    if (id) reasons.push(`${SLOT_LABEL[slot]}: ${label}.${why(text) ? ` ${why(text)}` : ''}`);
  };
  const oneTrait = (slot: TraitSlot, c: TraitContext): void => {
    const id = reply[slot].id.trim();
    if (slot === 'fourth' && !id) return accept('fourth', '', '');
    const def = TRAIT_BY_ID.get(id);
    if (!def) return void skipped.push(`${SLOT_LABEL[slot]}: "${id || '(none)'}" is not a trait.`);
    if (!SLOT_KINDS[slot].includes(def.kind) || (slot === 'fourth' && !def.flawHeavy)) return void skipped.push(`${SLOT_LABEL[slot]}: ${def.name} does not go in this slot.`);
    const refusal = traitRefusal(id, c);
    if (refusal) return void skipped.push(`${SLOT_LABEL[slot]}: ${refusal}.`);
    accept(slot, id, reply[slot].why);
  };
  oneTrait('origin', ctx);
  const withOrigin: TraitContext = { ...ctx, ...(picks.origin ? { origin: picks.origin } : {}) };
  for (const slot of ['temperament', 'scarOrTie', 'fourth'] as const) oneTrait(slot, withOrigin);
  // The fourth must differ from the others and contradict none of them; a clash with the temperament drops the fourth.
  const drop = (slot: TraitSlot, because: string): void => {
    delete (picks as Record<string, string>)[slot];
    const i = reasons.findIndex((r) => r.startsWith(`${SLOT_LABEL[slot]}:`));
    if (i >= 0) reasons.splice(i, 1);
    skipped.push(`${SLOT_LABEL[slot]}: ${because}`);
  };
  if (picks.fourth && [picks.temperament, picks.scarOrTie].includes(picks.fourth)) drop('fourth', `${name(picks.fourth)} is already taken.`);
  const clash = (a: string | undefined, b: string | undefined): boolean => !!a && !!b && CONFLICTS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  if (clash(picks.fourth, picks.temperament) || clash(picks.fourth, picks.scarOrTie)) drop('fourth', `${name(picks.fourth!)} contradicts another pick.`);
  // The mentor's field: only with the outside mentor tie, and only a listed field.
  const mentor = Object.values(picks).includes('outsideMentor');
  const field = reply.mentorField.id.trim();
  if (mentor && field) {
    if (mentorFieldsFor(ctx.path).includes(field)) accept('mentorField', field, reply.mentorField.why, mentorFieldLabel(field, ctx.mainFormId));
    else skipped.push(`${SLOT_LABEL.mentorField}: "${field}" is not one of the fields.`);
  }
  return { picks, reasons, skipped };
}
