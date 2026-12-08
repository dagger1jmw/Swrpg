// Combat slice (architecture §2 "combat"; rolls.md §3-6; D-143..D-157). Null outside a fight except for a deferred
// combatStarted waiting for the next turn's step b, the fates the player still has to choose, and a summary of the
// last fight for narration and the UI. fightsToday and the day's combat XP stay in progression (D-47).
import { z } from 'zod';
import { NPC_FATES, SPARRING_MODES } from '../../data/combat.config';
import { PLAN_KINDS } from '../../data/duelists';
import { HOLD_SETTINGS } from '../../data/holds';
import { HAZARD_TYPES, WEAPON_KINDS } from '../../data/health.config';
import { MINION_KIND_IDS } from '../../data/npcGen.config';
import { COMBAT_OUTCOMES, COMBAT_STAKES } from '../../data/progression.config';
import { TERRAIN_IDS } from '../../data/terrain';

export const pendingFightSchema = z.object({
  opponentRefs: z.array(z.string()),
  minionGroups: z.array(z.object({ kind: z.enum(MINION_KIND_IDS as [string, ...string[]]), count: z.number().int().min(1).max(12), weapon: z.enum(WEAPON_KINDS).optional(), wantAlive: z.boolean().optional() })),
  stakes: z.enum(COMBAT_STAKES),
  terrainTags: z.array(z.enum(TERRAIN_IDS as [string, ...string[]])),
  ambushClaim: z.boolean(),
  engagedElsewhere: z.array(z.string()),
  /** A spar's stakes chosen for this session as a story event (D-172), else the default by rank and place. */
  sparringMode: z.enum(SPARRING_MODES).nullable().default(null),
  /** Opponents who want the player alive (D-260): they subdue when their loadout can (D-262). Absent on older saves. */
  wantAlive: z.array(z.string()).default([]),
  /** The narrator's setup in words (m9-distances, D-721): who stands where and where the terrain lies ("troopers at short in cover"). */
  ranges: z.string().max(200).nullable().optional(),
  /** The narrator's scene constraint in words (m9-sith-vs-mundane 3): what a Force user among the foes must protect; checked at the start. */
  constraint: z.string().max(120).nullable().optional(),
  /** A personal fight inside a battle (m9-padawan-solo part 2, D-740): the foes' fire spreads over every target unless the player is singled out. */
  battle: z.object({ singledOut: z.boolean() }).optional(),
});
export type PendingFight = z.infer<typeof pendingFightSchema>;

/** A sparring session (D-168): the bouts so far, where the current bout began, how it ended, and play-out mode. */
export const sparSessionSchema = z.object({
  bouts: z.array(z.object({ winner: z.enum(['A', 'B']).nullable(), reason: z.string(), exchanges: z.number().int().min(0) })),
  boutStart: z.number().int().min(0),
  ended: z.enum(['exchanges', 'spent', 'injury', 'stopped']).nullable(),
  playing: z.boolean(),
});

/** Who each fighter is outside the duel: a named NPC or a minion of a group. */
export const fighterMetaSchema = z.object({ npcId: z.string().nullable(), minionKind: z.string().nullable(), rank: z.string().nullable() });

export const activeFightSchema = z.object({
  id: z.string(),
  startedAbs: z.number(),
  stakes: z.enum(COMBAT_STAKES),
  sparring: z.enum(SPARRING_MODES).nullable(),
  terrainTags: z.array(z.string()),
  /** The duel context and state (src/engine/duel.ts): engine-made, JSON-serializable, never written by the AI. */
  ctx: z.object({
    sparring: z.enum(SPARRING_MODES).nullable(),
    situations: z.array(z.string()),
    footing: z.number(),
    dyingRiskStakes: z.boolean(),
    /** Bout-start terrain accidents (D-144, D-184); older saves have none. */
    hazards: z.array(z.object({ chance: z.number().min(0).max(1), severity: z.union([z.literal(1), z.literal(2), z.literal(3)]), type: z.enum(HAZARD_TYPES), label: z.string(), note: z.string().optional(), minorOnly: z.boolean().optional() })).default([]),
    positionAttempt: z.number().default(0),
    /** A real fight rolls the terrain every this many exchanges (D-185); null for a sparring bout and older saves. */
    hazardEvery: z.number().int().min(1).nullable().default(null),
    /** Cover for ranged fighters and a Force-null bubble (D-192). Kept in the schema (D-216): a reload stripped them. */
    cover: z.boolean().default(false),
    forceNegated: z.boolean().default(false),
    /** The terrain tags placed in bands (m9-distances, D-721). Kept in the schema (D-216). Absent on older saves: no bands. */
    bandTerrain: z.record(z.string(), z.array(z.string())).optional(),
    /** The share of the foes' fire aimed at the player (m9-padawan-solo part 2, D-740). Absent = 1. */
    fireShare: z.number().min(0).max(1).optional(),
  }),
  duel: z.any(),
  /** Sequence state: pattern uses and the remaining throwable objects (D-146). */
  // Fractional since m9-adaptation B (a new bout halves the counts).
  patternUses: z.record(z.string(), z.number().min(0)),
  objects: z.record(z.string(), z.number().int().min(0)),
  objectSizes: z.record(z.string(), z.enum(['small', 'medium', 'large'])),
  meta: z.record(z.string(), fighterMetaSchema),
  /** The player's fighting skill at each exchange (combat XP by skill used, combat-xp §1). */
  exchangeSkills: z.array(z.string()),
  /** The exchange count at the last narrated beat (D-145: one narration covers everything since). */
  lastNarrated: z.number().int().min(0),
  /** The exchange count when the current turn's segment began. */
  segmentStart: z.number().int().min(0),
  beat: z.string().nullable(),
  /** Started by a won perception contest or surprise: +1 to the sequence cap (D-146). */
  hidden: z.boolean(),
  /** A spar's session of bouts (D-168); null for a real fight. */
  session: sparSessionSchema.nullable().default(null),
  /** Top duelists the player's plan held for when the fight began (D-493). */
  planned: z.array(z.string()).optional(),
  /** A truce the narrator offered (D-181): the player accepts it with a beat button; any other action declines it. */
  truceOffer: z.string().nullable().default(null),
  /** A field fight (m9-tune A3): begun on a mission, real stakes, not a dev fight. Absent on older saves (not one). */
  field: z.boolean().optional(),
  /**
   * m9-playtest-fixes A1 (D-589): a real fight inside the Temple that its instructors stop at the first wound (no traitor, the
   * Temple not under attack); the marked traitors whose betrayal opened it; the spar it was escalated from. Absent = none.
   */
  instructorsStop: z.boolean().optional(),
  betrayal: z.array(z.string()).optional(),
  escalatedFrom: z.string().optional(),
  /**
   * The allies fighting beside the player (m9-playtest8 item 4, D-719): the master or a mission companion present when it began. Their help
   * is a term on the player's rolls; they step in before the player is taken captive. Absent = none.
   */
  allies: z.array(z.string()).optional(),
  /**
   * A spar against an ally or the character's own master that the player's words would turn real (m9-playtest8 item 2): the code asks
   * for confirmation in the choices first. Absent = none asked.
   */
  strikeConfirm: z.boolean().optional(),
  /**
   * An Apprentice Tournament round played on the duel panel (m9-padawan-tune item 1, D-608): the round (0, 1: one-on-one; 2: the
   * free-for-all). Its end reports the round's numbers to the Padawan path. Absent = not a tournament round.
   */
  tournament: z.object({ round: z.number().int().min(0).max(2), ffa: z.boolean() }).optional(),
  /**
   * The master called in to a Padawan's work of their own (m9-padawan-solo, D-739): arrives at the next beat, fighting beside the player
   * (+2) and holding half the foes still standing. Absent = not called.
   */
  masterCall: z.object({ name: z.string(), arrived: z.boolean() }).optional(),
});
export type ActiveFight = z.infer<typeof activeFightSchema>;

export const fightSummarySchema = z.object({
  id: z.string(),
  stakes: z.enum(COMBAT_STAKES),
  outcome: z.enum(COMBAT_OUTCOMES),
  reason: z.string(),
  exchanges: z.number().int().min(0),
  seconds: z.number().min(0),
  /** What the opponent did when the player was incapacitated (D-154). */
  playerFate: z.enum(['spared', 'captured', 'left', 'killingStrike']).nullable(),
  recorded: z.boolean(),
  /** The form fought with (recording review). */
  skillId: z.string(),
  day: z.number().int(),
  /** The turn it ended in (m9-playtest2 item 14). Absent in older saves. */
  endedTurn: z.number().int().optional(),
  /** Where it was fought (D-466: a won fight can count against a world condition at its place). Absent in older saves. */
  locationId: z.string().nullable().optional(),
  /** Top duelists held off (D-491): a short delay (a Master) or a long one (the top tier), never a win. */
  heldOff: z.array(z.object({ npcId: z.string(), length: z.enum(['brief', 'long']) })).optional(),
  /** The time the player's stand bought against a top or apex duelist (D-496), and what those who fled needed there. */
  hold: z.object({ npcId: z.string(), seconds: z.number().min(0), need: z.number(), setting: z.enum(HOLD_SETTINGS), enough: z.boolean() }).optional(),
  /**
   * Each combat Force ability's share of the player's actions on each CI track it was used on, and what it counted for combat integration
   * (m9-npc-force3 item 1: once a fight, by share). Absent in older saves and fights with no Force use.
   */
  forceShares: z.array(z.object({ abilityId: z.string(), name: z.string(), track: z.enum(['force', 'other']), uses: z.number().int().min(0), actions: z.number().int().min(0), share: z.number().min(0).max(1), factor: z.number().min(0).max(1) })).optional(),
  /** The final duel state (the last turn's roll cards and narration). Engine-made. */
  duel: z.any().optional(),
  /** A sparring session's bouts and how it ended (D-168). */
  session: sparSessionSchema.nullable().optional(),
  /** After an auto-resolved session: the partners for "Play the next bout" when one can go on (D-177). */
  rematch: z.object({ opponentRefs: z.array(z.string()), sparringMode: z.enum(SPARRING_MODES).nullable() }).nullable().optional(),
  /**
   * Who took the player captive (D-242): the winning side's group, its minion kind (null for a named captor), how many
   * still stand and their names, and when and where (the following scenes read it).
   */
  captors: z.object({ group: z.string(), kind: z.string().nullable(), standing: z.number().int(), names: z.array(z.string()), atAbs: z.number(), locationId: z.string().nullable(), weapon: z.string().optional() }).nullable().optional(),
});
export type FightSummary = z.infer<typeof fightSummarySchema>;

/** One line of a plan against a top duelist, laid by a rolled check (D-493); only the engine writes it. */
export const planLineSchema = z.object({ npcId: z.string(), kind: z.enum(PLAN_KINDS), locationId: z.string().nullable(), day: z.number().int(), success: z.boolean() });

/**
 * An NPC holding a foe off while the player gets away (D-496): the whole duel, resolved when they engaged and hidden from
 * the player and the narrator until it is told. Engine-made; nothing outside the hold turn reads it.
 */
export const holdSchema = z.object({
  holderId: z.string(),
  foeId: z.string(),
  atAbs: z.number(),
  locationId: z.string().nullable(),
  setting: z.enum(HOLD_SETTINGS),
  gap: z.number(),
  exchanges: z.number().int().min(0),
  /** The fight's clock (D-497). Absent in a hold saved before. */
  seconds: z.number().min(0).optional(),
  end: z.enum(['fell', 'past', 'slipped', 'drivenOff', 'foeDown', 'stalemate']),
  /** What became of the holder. */
  holder: z.enum(['dead', 'captured', 'left', 'standing']),
  hits: z.array(z.string()),
  /** The wounds both took, as npcHealthSynced carries them. */
  health: z.object({ holder: z.any(), foe: z.any() }),
  foeDead: z.boolean(),
});
export type Hold = z.infer<typeof holdSchema>;

/** A pursuer behind a closed door, or one who lost the trail and may find it again (D-496). */
export const pursuitSchema = z.object({
  foeId: z.string(),
  kind: z.enum(['barred', 'trail']),
  /** barred: when they are through, and the vessel or building they share with the player. */
  untilAbs: z.number().nullable(),
  withinId: z.string().nullable(),
  day: z.number().int(),
  search: z.number(),
  concealed: z.boolean(),
  /** What the pursuer can call on in the search (D-497). Absent in older saves: a service. */
  support: z.enum(['service', 'order', 'organisation', 'lone']).optional(),
});
export type Pursuit = z.infer<typeof pursuitSchema>;

export const combatSliceSchema = z.object({
  /** Both absent in older saves. */
  hold: holdSchema.nullable().optional(),
  pursuits: z.array(pursuitSchema).optional(),
  /** Absent in older saves. */
  plans: z.array(planLineSchema).optional(),
  pending: pendingFightSchema.nullable(),
  active: activeFightSchema.nullable(),
  /** Incapacitated named NPCs whose fate the player chooses (spare, capture, kill). */
  /**
   * Fates the player still has to choose. atAbs (absolute second) and locationId date and place the choice so it expires
   * (issue 18: FATE_CHOICE_EXPIRY); dying: the opponent is dying, so Spare means leaving them. Absent on older saves.
   */
  fates: z.array(z.object({ npcId: z.string(), fightId: z.string(), options: z.array(z.enum(NPC_FATES)), atAbs: z.number().optional(), locationId: z.string().nullable().optional(), dying: z.boolean().optional() })),
  last: fightSummarySchema.nullable(),
  seq: z.number().int().min(1),
  /** The Tactics card's reflex toggle (D-716): off = the reflex barrier and bubble spend no Force. Absent = on. */
  reflexOff: z.boolean().optional(),
});
export type CombatSlice = z.infer<typeof combatSliceSchema>;

export const emptyCombat = (): CombatSlice => ({ pending: null, active: null, fates: [], last: null, seq: 1 });
