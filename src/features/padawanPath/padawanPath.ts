// The Padawan path slice (m9-padawan-path; spec padawan-path.md; D-604 to D-607): the Gathering, the Apprentice Tournaments and
// the master's choosing. Engine-owned; the narrator reads it and never writes it.
import { z } from 'zod';
import { HILT_DESIGN } from '../../data/padawanPath.config';

export const hiltDesignSchema = z.object({
  style: z.enum(HILT_DESIGN.style),
  material: z.enum(HILT_DESIGN.material),
  length: z.enum(HILT_DESIGN.length),
  emitter: z.enum(HILT_DESIGN.emitter),
});

export const GATHERING_STATUSES = ['pending', 'due', 'crystal', 'rebuild', 'built', 'skipped'] as const;
export const CAVE_APPROACHES = ['face', 'still', 'withdraw'] as const;
export type CaveApproach = (typeof CAVE_APPROACHES)[number];

export const gatheringSchema = z.object({
  /** The training age it comes at (seeded per campaign), or null before the first day hook. */
  scheduledAge: z.number().nullable(),
  status: z.enum(GATHERING_STATUSES),
  dueDay: z.number().int().nullable(),
  site: z.string().nullable(),
  /** No attestation for the date: the scene is invented (research queue). */
  invented: z.boolean(),
  /** The cave's inner obstacle, from the character's traits: the trait (or none), the words, the approach that grows past it. */
  obstacle: z.object({ traitId: z.string().nullable(), text: z.string(), growth: z.enum(CAVE_APPROACHES).nullable(), toward: z.string().nullable() }).nullable(),
  approach: z.enum(CAVE_APPROACHES).nullable(),
  crystalId: z.string().nullable(),
  crystalName: z.string().nullable(),
  colour: z.string().nullable(),
  design: hiltDesignSchema.nullable(),
  attempts: z.number().int().min(0),
  rebuildDay: z.number().int().nullable(),
});
export type Gathering = z.infer<typeof gatheringSchema>;

export const profileSchema = z.object({
  bouts: z.number().int(),
  won: z.number().int(),
  /** Mean margin at the bouts' ends: the share of Vitality the player kept over the opponent's (-1..1). */
  margin: z.number(),
  forceUses: z.number().int(),
  /** Restraint 0..1: fewer serious blows than the bouts gave chances for. */
  restraint: z.number(),
  /** Composure 0..1: recovered from behind, pushed through, never surrendered. */
  composure: z.number(),
  /** The free-for-all: bouts won there and whether the player stood to the end. */
  ffaWon: z.number().int(),
  ffaStood: z.boolean(),
});
export type Profile = z.infer<typeof profileSchema>;

export const tournamentRecordSchema = z.object({
  year: z.number().int(),
  day: z.number().int(),
  profile: profileSchema,
  opponents: z.array(z.string()),
  chosenBy: z.string().nullable(),
  /** The master's name, type and field level, and the one-line reason (the panel). */
  master: z.object({ name: z.string(), type: z.string(), field: z.number(), canonId: z.string().nullable() }).nullable(),
  reason: z.string().nullable(),
  /** Which entrants the other masters took (NPC Initiates follow the same rules). */
  others: z.array(z.object({ entrant: z.string(), master: z.string() })),
});
export type TournamentRecord = z.infer<typeof tournamentRecordSchema>;

export const padawanPathSliceSchema = z.object({
  gathering: gatheringSchema,
  /** The year whose tournament notice and stop were told (each once). */
  told: z.object({ notice: z.number().int().nullable(), day: z.number().int().nullable() }),
  tournaments: z.array(tournamentRecordSchema).max(10),
});
export type PadawanPathSlice = z.infer<typeof padawanPathSliceSchema>;

export const emptyGathering = (): Gathering => ({ scheduledAge: null, status: 'pending', dueDay: null, site: null, invented: false, obstacle: null, approach: null, crystalId: null, crystalName: null, colour: null, design: null, attempts: 0, rebuildDay: null });
export const emptyPadawanPath = (): PadawanPathSlice => ({ gathering: emptyGathering(), told: { notice: null, day: null }, tournaments: [] });
