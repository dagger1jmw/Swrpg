// The Padawan path slice (m9-padawan-path; spec padawan-path.md; D-604 to D-607; m9-padawan-tune D-608 to D-612): the Gathering
// (or before the Ruusan Reformation the master's crystal and the build as the second Initiate Trial), the Apprentice Tournaments
// (or the selection days on the record), the tournament being played, the temper record, an absent master's early choice, and the
// Service Corps encounter. Engine-owned; the narrator reads it and never writes it (it may only log a temper moment, D-610).
import { z } from 'zod';
import { CORPS_APPROACHES, HILT_DESIGN } from '../../data/padawanPath.config';

export const hiltDesignSchema = z.object({
  style: z.enum(HILT_DESIGN.style),
  material: z.enum(HILT_DESIGN.material),
  length: z.enum(HILT_DESIGN.length),
  emitter: z.enum(HILT_DESIGN.emitter),
});

/**
 * notHeld: no Gathering in the era (before the Ruusan Reformation, D-611). trialBuild: the master's crystal chose the character and
 * the build (the second Initiate Trial) waits for the design; trialFailed: the build failed, the crystal is kept for the retake.
 */
export const GATHERING_STATUSES = ['pending', 'due', 'crystal', 'rebuild', 'built', 'skipped', 'notHeld', 'trialBuild', 'trialFailed'] as const;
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
  /** Before the Reformation (D-611): the teaching master who gave the crystal (a named NPC). Absent: none. */
  givenBy: z.string().optional(),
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
  /** Exchanges fought pushing through (the temper record reads it, D-610). Absent on older records. */
  pushes: z.number().int().optional(),
  /** Taunts made in the bouts, and bouts lost gracefully (lost, not given up, in a round without a taunt): a Proud Initiate's humility record (D-616). Absent on older records. */
  taunts: z.number().int().optional(),
  graceful: z.number().int().optional(),
});
export type Profile = z.infer<typeof profileSchema>;

/** One round's numbers (engine/tournamentStats.ts RoundStats). */
export const roundStatsSchema = z.object({
  bouts: z.number().int(),
  won: z.number().int(),
  lost: z.number().int(),
  margin: z.number(),
  forceUses: z.number().int(),
  strikes: z.number().int(),
  serious: z.number().int(),
  behind: z.boolean(),
  recovered: z.boolean(),
  pushes: z.number().int(),
  surrenders: z.number().int(),
  ffa: z.boolean(),
  taunts: z.number().int().optional(),
  graceful: z.number().int().optional(),
});

export const tournamentRecordSchema = z.object({
  year: z.number().int(),
  day: z.number().int(),
  /** A tournament's profile; null on a selection day on the record alone (before the Reformation, D-611). */
  profile: profileSchema.nullable(),
  opponents: z.array(z.string()),
  chosenBy: z.string().nullable(),
  /** The master's name, type and field level, and the one-line reason (the panel). */
  master: z.object({ name: z.string(), type: z.string(), field: z.number(), canonId: z.string().nullable() }).nullable(),
  reason: z.string().nullable(),
  /** Which entrants the other masters took (NPC Initiates follow the same rules). */
  others: z.array(z.object({ entrant: z.string(), master: z.string() })),
  /** tournament (from 1,000 BBY) or record (a selection day before it, D-611). Absent on older records: a tournament. */
  kind: z.enum(['tournament', 'record']).optional(),
  /** What the masters saw of the character's temper (D-610), for the Rank card. Absent: nothing to say. */
  temperNote: z.string().optional(),
});
export type TournamentRecord = z.infer<typeof tournamentRecordSchema>;

/** The tournament being played on the duel panel (D-608): the round under way and the finished rounds' numbers. */
export const tournamentRunSchema = z.object({
  year: z.number().int(),
  day: z.number().int(),
  /** The training age at the start (the entrants are built at it). */
  age: z.number(),
  round: z.number().int().min(0).max(2),
  opponents: z.array(z.string()),
  rounds: z.array(roundStatsSchema),
});
export type TournamentRun = z.infer<typeof tournamentRunSchema>;

/**
 * A temper moment the narrator logged (D-610): a calm one or an outburst, with the day. For a Proud Initiate (D-616) the humility
 * record's moments: humble (accepting correction, losing gracefully) or gloat (gloating, a taunt).
 */
export const TEMPER_KINDS = ['calm', 'outburst', 'humble', 'gloat'] as const;
export type TemperKind = (typeof TEMPER_KINDS)[number];
export const temperEntrySchema = z.object({ day: z.number().int(), kind: z.enum(TEMPER_KINDS), why: z.string().max(120) });

/** A master chosen early from afar (D-610 a): how the new Padawan reaches them. */
export const joiningSchema = z.object({
  master: z.string(),
  world: z.string(),
  mode: z.enum(['escort', 'collect']),
  /** collect: the day the master's mission ends and they collect the Padawan. escort: the day the mission was sent (or null). */
  untilDay: z.number().int(),
  sent: z.boolean(),
  /** The master's own mission there (m9-playtest3 item 1d): its type; the Padawan joins its remaining stages. Absent: old saves. */
  missionType: z.string().optional(),
});

/** A new master's bond (m9-playtest3 item 1, D-652): see the slice's `bond`. */
export const bondSchema = z.object({
  master: z.string(),
  chosenDay: z.number().int(),
  metDay: z.number().int().nullable(),
  joinMission: z.boolean(),
  settleFrom: z.number().int().nullable(),
});
export type Bond = z.infer<typeof bondSchema>;

/** The Service Corps chance encounter (D-612). */
export const corpsEncounterSchema = z.object({
  day: z.number().int(),
  status: z.enum(['due', 'chosen', 'passed', 'leftUnmet']),
  knight: z.object({ name: z.string(), type: z.string(), field: z.number(), species: z.string(), age: z.number() }),
  mission: z.string(),
  crisis: z.string(),
  approach: z.enum(CORPS_APPROACHES).nullable(),
  /** The checks' lines and what decided it, once met. */
  outcome: z.string().nullable(),
});
export type CorpsEncounter = z.infer<typeof corpsEncounterSchema>;

export const padawanPathSliceSchema = z.object({
  gathering: gatheringSchema,
  /** The year whose tournament notice and stop were told (each once). */
  told: z.object({ notice: z.number().int().nullable(), day: z.number().int().nullable() }),
  tournaments: z.array(tournamentRecordSchema).max(10),
  /** The tournament under way on the duel panel (D-608). Absent or null: none. */
  current: tournamentRunSchema.nullable().optional(),
  /** Temper moments (D-610), the last 20. Absent: none. */
  temper: z.array(temperEntrySchema).max(20).optional(),
  /** The last month the absent-master check ran (D-610 a), and an early choice's joining. Absent: none. */
  earlyCheck: z.number().int().optional(),
  joining: joiningSchema.nullable().optional(),
  /** The Service Corps encounter (D-612), the last one. Absent: none. */
  corps: corpsEncounterSchema.nullable().optional(),
  /** The master whose meeting the narration has told (m9-playtest2 item 6, D-639): THE MASTER line runs until it is. Absent: none. */
  masterMet: z.string().nullable().optional(),
  /**
   * The new master's bond (m9-playtest3 item 1): who chose the character and when, the day they were first together (the code's
   * meeting), whether the Padawan joins the master's own mission, and the day the settling-in period counts from (the meeting, or
   * the joined mission's end). No mission or posting comes before it has run its days. Absent or null: no bond on record.
   */
  bond: bondSchema.nullable().optional(),
});
export type PadawanPathSlice = z.infer<typeof padawanPathSliceSchema>;

export const emptyGathering = (): Gathering => ({ scheduledAge: null, status: 'pending', dueDay: null, site: null, invented: false, obstacle: null, approach: null, crystalId: null, crystalName: null, colour: null, design: null, attempts: 0, rebuildDay: null });
export const emptyPadawanPath = (): PadawanPathSlice => ({ gathering: emptyGathering(), told: { notice: null, day: null }, tournaments: [] });
