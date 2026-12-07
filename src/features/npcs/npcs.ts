import { z } from 'zod';
import { FACTIONS, LIMITS, NPC_ROLES, NPC_STATES, SPECIES } from '../../data/entities.config';
import { TALENT_LEVELS } from '../../data/progression.config';
import { TALENT_DOMAINS } from '../../data/skills';
import { lastingSchema, woundSchema } from '../health/selectors';
import { NPC_SEXES } from '../../data/npcSex';
import { npcSexOf } from './sex';

/** Generation inputs (npc-generation §4): stored, never the levels; levels are recomputed from the date. */
export const npcGenSchema = z.object({
  archetype: z.string(),
  path: z.enum(['jedi', 'sith', 'outsider', 'career']),
  talents: z.partialRecord(z.enum(TALENT_DOMAINS), z.enum(TALENT_LEVELS)),
  startAge: z.number().min(0),
  warYears: z.number().min(0),
  rank: z.string(),
  seed: z.string(),
  minionGrade: z.number().int().min(1).max(5).nullable(),
  /** The midi-chlorian count drawn at generation (D-706); absent on inputs stored before it (a draw for the path's group). */
  forceCount: z.number().int().min(0).optional(),
  /** The faction served at generation (m9-lifespans2, D-729: a Sith Lord's class); absent on inputs stored before it (the NPC's own). */
  faction: z.string().optional(),
});
export type NpcGen = z.infer<typeof npcGenSchema>;

/** A named NPC's health: the same shape as the player's (health §9), status derived. */
export const npcHealthSchema = z.object({ vitalityLost: z.number().min(0), wounds: z.array(woundSchema), lasting: z.array(lastingSchema) });
export type NpcHealth = z.infer<typeof npcHealthSchema>;

export const npcSchema = z.object({
  id: z.string().regex(/^npc:/),
  name: z.string().min(1).max(LIMITS.name),
  aliases: z.array(z.string().max(LIMITS.name)),
  speciesId: z.enum(SPECIES),
  factionId: z.enum(FACTIONS),
  role: z.enum(NPC_ROLES),
  /** From ageApprox at introduction; null when unknown. Age is derived, never stored. */
  birthDay: z.number().int().nullable(),
  /** Lore canon ID (`lore:<slug>`), matched by exact alias in era (D-81). */
  canonId: z.string().nullable(),
  /** The only store of NPC death (D-46); deceased comes only from the engine (D-33). */
  status: z.enum(NPC_STATES),
  description: z.string().max(LIMITS.description),
  /**
   * What the player said of this person (m8-fixes G4: a quiz note, "My older sister still writes from Alderaan"): the relation and
   * homeworld the code could read, and the note itself in plain words for the narrator. Absent for everyone else.
   */
  relation: z.string().max(60).optional(),
  homeworld: z.string().max(60).optional(),
  playerNote: z.string().max(200).optional(),
  firstMetDay: z.number().int(),
  lastSeenDay: z.number().int(),
  lastLocationId: z.string().nullable(),
  /**
   * Where the code has put this NPC away from the character (m9-playtest3 item 1b): a master chosen from afar is on their mission's
   * world, or back at the home base while the character is elsewhere. Set and cleared only by the engine (npcWhereaboutsSet,
   * npcJoinedCharacter); while set, the NPC is not with the character and People shows it. Absent = with the story as last seen.
   */
  whereabouts: z.object({ world: z.string().max(80), place: z.string().max(80).nullable(), why: z.string().max(160), untilDay: z.number().int().nullable() }).optional(),
  /**
   * The NPC's sex (m9-playtest4 item 9, D-664): code-owned, set at introduction (the generator's draw, the name's pool, the narrator's
   * word, else 50/50 seeded by the id) and by the canon link (the lore's). Pronouns follow (data/npcSex.ts). Filled for older saves by
   * the v3 migration from the same rule.
   */
  sex: z.enum(NPC_SEXES).optional(),
  /**
   * A rare commander in a faction whose command is narrow (m9-playtest4b item 3, D-667): a woman in Imperial command, an alien in
   * Imperial or Sith command. Set at introduction; generated with every talent one step higher (the top of the field).
   */
  standout: z.boolean().optional(),
  /**
   * The archetype the narrator named (m9-overnight 1E12, 2B7): read at introduction from its archetype word, name or description, when the
   * role can have it; the generator uses it instead of its own draw. Absent = the generator's draw.
   */
  archetypeHint: z.string().max(40).optional(),
  /** Turn of introduction (for recency in retrieval). */
  introducedTurn: z.number().int().min(0),
  /** Generation inputs (M5), stored when the NPC first enters a scene or a fight; null until then. */
  gen: npcGenSchema.nullable(),
  health: npcHealthSchema.nullable(),
  /** Dev sandbox only (D-180): fixed levels that replace the generated ones (a test opponent at a set level). */
  devLevels: z.record(z.string(), z.number().min(0)).optional(),
  /** Melee styles the NPC holds and can teach (m8-skills, D-513): proficiency 0-1 by style id (npcStyleSet). */
  styles: z.record(z.string(), z.number().min(0).max(1)).optional(),
  /**
   * Lasting familiarity between this NPC and the player (m9-adaptation D10, engine/reads.ts): the exchanges each has faced against
   * each Form or style of the other, as of a day (they fade by half every FAMILIARITY.halfLifeDays). knowsYou: this NPC against the
   * player's Forms; youKnow: the player against this NPC's. Absent = never fought.
   */
  familiarity: z
    .object({
      knowsYou: z.record(z.string(), z.object({ n: z.number().min(0), day: z.number().int() })),
      youKnow: z.record(z.string(), z.object({ n: z.number().min(0), day: z.number().int() })),
    })
    .optional(),
  /**
   * The role whose rank and default age the NPC keeps after an era correction (D-320): a Sith acolyte made a Dark Jedi
   * keeps the acolyte's rank, so the correction never changes balance. Absent = the role itself.
   */
  rankRole: z.enum(NPC_ROLES).optional(),
  /**
   * A canon figure the campaign has diverged from (D-419): killed, captured, turned or removed from their post, and the
   * day. From that day the figure keeps no later canon promotions (its growth follows only the rank spans begun by then)
   * and the lore's later whereabouts no longer apply. One-way; absent = the figure follows its canon spans. recordedBy
   * (D-466): only what the engine recorded (a death, a capture in a fight) breaks a world-event role; absent = narrator.
   */
  canonDiverged: z.object({ day: z.number().int(), reason: z.enum(['killed', 'captured', 'turned', 'removed']), recordedBy: z.enum(['engine', 'narrator']).optional() }).optional(),
  /**
   * A recorded change to a canon figure's training (Jared, D-506): its master killed before or during the apprenticeship, the
   * apprenticeship broken, or another order joined. It takes the figure off its canon line from that day (its levels follow the
   * ranks begun by then); unlike canonDiverged it leaves the lore's whereabouts and world-event roles alone. One-way.
   */
  canonTraining: z.object({ day: z.number().int(), reason: z.enum(['masterKilled', 'apprenticeshipBroken', 'joinedOrder']), recordedBy: z.enum(['engine', 'narrator']) }).optional(),
  /**
   * A hidden allegiance the code recorded (m9-playtest-fixes A1, D-589): a betrayal in play (deed), or a canon or generated mark
   * copied here when it is revealed. Never written by the narrator; the player sees it only once revealedDay is set. Absent = none
   * recorded (the canon table and the generator may still mark the NPC: features/npcs/allegiance.ts).
   */
  allegiance: z.object({ serves: z.enum(FACTIONS), sinceDay: z.number().int(), source: z.enum(['canon', 'generated', 'deed']), revealedDay: z.number().int().nullable(), note: z.string().max(200).optional() }).optional(),
  /** A hostility the code recorded (a revealed traitor, a partner struck for real, a backed narrator reveal). Absent = none. */
  hostility: z.object({ sinceDay: z.number().int(), why: z.string().max(160) }).optional(),
});

export const npcsSliceSchema = z.object({
  byId: z.record(z.string(), npcSchema),
  /** The cold store (opt-2 H2): the health of NPCs dead and unseen for a year, by id. Absent = none. Never read in a turn. */
  cold: z.record(z.string(), npcHealthSchema).optional(),
  /** Training changes of canon figures not in play yet (D-506), applied when one is linked to its canon figure. */
  canonTraining: z.record(z.string(), z.object({ day: z.number().int(), reason: z.enum(['masterKilled', 'apprenticeshipBroken', 'joinedOrder']), recordedBy: z.enum(['engine', 'narrator']) })).optional(),
});

export type Npc = z.infer<typeof npcSchema>;
export type NpcsSlice = z.infer<typeof npcsSliceSchema>;

/** v1 -> v2 (M5): no generation inputs and no health yet (generated lazily). */
export function migrateNpcsV1(old: unknown): NpcsSlice {
  const o = old as { byId: Record<string, Omit<Npc, 'gen' | 'health'>> };
  return { byId: Object.fromEntries(Object.entries(o.byId).map(([id, n]) => [id, { ...n, gen: null, health: null }])) };
}

/**
 * v2 -> v3 (m9-playtest4 item 9, D-664): every NPC gets its sex by the code's rule (the lore for a canon figure; a generated NPC's
 * follows its name where the pools mark it, else its description, else 50/50 seeded by its id). The same answer on every load.
 */
export function migrateNpcsSex(old: unknown): NpcsSlice {
  const o = old as NpcsSlice;
  return { ...o, byId: Object.fromEntries(Object.entries(o.byId).map(([id, n]) => [id, n.sex ? n : { ...n, sex: npcSexOf(n) }])) };
}
