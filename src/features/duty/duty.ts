// The duty slice (opt-2 D; m9-missions B; spec/duty.md, spec/missions.md): at home or on a mission, the mission itself, a posting
// and its leave, and the record of missions. Owned by the code: set only by the engine's events (never the narrator).
import { z } from 'zod';

export const missionStageSchema = z.object({
  id: z.string().max(40),
  label: z.string().max(80),
  kind: z.enum(['check', 'fight', 'battle', 'travel']),
  /** Check stages: the approaches that fit. */
  approaches: z.array(z.string().max(20)).max(12),
  need: z.number().int().min(1),
  progress: z.number().int().min(0),
  rating: z.number(),
  hours: z.tuple([z.number(), z.number()]),
  /** Complications on this stage (each makes it harder). */
  harder: z.number().int().min(0),
  foes: z.object({ grade: z.number().int(), count: z.tuple([z.number().int(), z.number().int()]) }).nullable(),
  battle: z.enum(['ground', 'ship']).nullable(),
  /** Travel stages: the world the stage is decided at. */
  world: z.string().max(80).nullable(),
  /** A fight or battle under way for this stage: its id (a fight) or the day it began (a battle). */
  fightId: z.string().nullable(),
  battleFrom: z.number().int().nullable(),
  status: z.enum(['pending', 'active', 'done', 'failed']),
  /** Why the stage was added (a complication stage), or null. */
  addedBy: z.string().max(120).nullable(),
});
export type MissionStage = z.infer<typeof missionStageSchema>;

export const missionCommandSchema = z.object({
  forces: z.string().min(1).max(120),
  title: z.string().max(40).nullable(),
  scope: z.array(z.enum(['ground', 'fleet'])).min(1).max(2),
  /** 'assignment': the mission is built around the Jedi (m9-jedi-command2); 'stage': the old roll's grant (saves before it). */
  source: z.enum(['assignment', 'stage', 'worldEvent']),
  why: z.string().max(160),
});
export type MissionCommand = z.infer<typeof missionCommandSchema>;

/**
 * The mission's command role (m9-jedi-command2, amends D-619): set by the code from the assignment (its type, where it was launched
 * from, who else is on it), never rolled, never by the narrator. An attached Jedi's charge for a stage is recorded here: given by
 * the officer when the stage begins, ended with the stage, and taken back by the officer when the stage goes wrong.
 */
export const missionRoleSchema = z.object({
  kind: z.enum(['alongside', 'attached', 'granted', 'rank']),
  unit: z.string().max(120).nullable(),
  officer: z.string().max(80).nullable(),
  charge: z.object({ stageId: z.string().max(40), what: z.string().max(120) }).nullable(),
  /** The officer took the charge back on a stage (why): not given again on that stage. */
  takenBack: z.object({ stageId: z.string().max(40), why: z.string().max(160) }).nullable(),
  why: z.string().max(160),
});
export type MissionRole = z.infer<typeof missionRoleSchema>;

const workTally = z.object({ alone: z.number().int().min(0), assisted: z.number().int().min(0), failed: z.number().int().min(0) });
export const padawanWorkSchema = z.object({
  role: workTally,
  solo: workTally,
  detached: workTally,
  captures: z.number().int().min(0),
  serious: z.number().int().min(0),
  /** No solo offers (and no granted solo request) before this day: a failure's months. */
  noSoloUntil: z.number().int().nullable(),
  /** The master's grant for the next assignment: a solo mission, or lent to a named Jedi. */
  request: z.object({ kind: z.enum(['solo', 'lend']), npcId: z.string().nullable(), day: z.number().int() }).nullable(),
  /** The last refused request's day (asked again only after REQUEST.againDays). */
  refusedDay: z.number().int().nullable(),
  /** The Jedi the Padawan was lent to (names, for People). */
  lentTo: z.array(z.string().max(80)).max(12),
});
export type PadawanWork = z.infer<typeof padawanWorkSchema>;
export const emptyPadawanWork = (): PadawanWork => ({ role: { alone: 0, assisted: 0, failed: 0 }, solo: { alone: 0, assisted: 0, failed: 0 }, detached: { alone: 0, assisted: 0, failed: 0 }, captures: 0, serious: 0, noSoloUntil: null, request: null, refusedDay: null, lentTo: [] });

export const missionSchema = z.object({
  id: z.string().max(40),
  type: z.string().max(40),
  title: z.string().max(80),
  objective: z.string().max(160),
  /** The mission's story thread (opened by the engine with it); a follow-up continues the same one. */
  threadTitle: z.string().max(80),
  targetWorld: z.string().max(80),
  targetPlace: z.string().max(80).nullable(),
  /** Where it was launched from and comes home to: the Temple (or the path's home), or the forward base while posted. */
  base: z.object({ name: z.string().max(80), planet: z.string().max(80).nullable() }),
  deadlineDay: z.number().int().nullable(),
  stages: z.array(missionStageSchema).max(12),
  current: z.number().int().min(0),
  complications: z.array(z.string().max(120)).max(12),
  /** outbound: travelling to the target; onSite: the stages; return: coming home; the code moves it on. */
  phase: z.enum(['outbound', 'onSite', 'return']),
  /** Set when the work is done or has failed; the mission ends on arrival at base (or at once when cut short). */
  outcome: z.enum(['success', 'failure', 'cutShort']).nullable(),
  assignedDay: z.number().int(),
  /** Who is on it besides the character (B1, B7): the master or Padawan, and allies. */
  party: z.object({ masterId: z.string().nullable(), padawanId: z.string().nullable(), allyIds: z.array(z.string()).max(6) }),
  /**
   * The escorted journey to a master who chose the character from afar (m9-playtest3 item 1d, D-652): the master's own mission
   * there (its type) and how many of its stages the master has done. On arrival the journey becomes that mission, with the master.
   * Absent: none.
   */
  joins: z.object({ type: z.string().max(40), done: z.number().int().min(0) }).optional(),
  /** A chained mission (B6): the one it followed and how many links so far. */
  chainOf: z.string().max(40).nullable(),
  chainLength: z.number().int().min(0),
  /** The character has left base since the assignment (opt-2's rule, kept). */
  leftHome: z.boolean(),
  /** The trip out to the target has begun (m9-release A11): a mission set out for is never given to someone else on the way. */
  setOut: z.boolean().optional(),
  /** Leads the narrator proposed and the code took on this mission (m9-release A13). */
  leads: z.number().int().min(0).optional(),
  /** A lead past the job (m9-release A13): a follow-up on the same thread to this world when the mission succeeds. */
  followUp: z.object({ world: z.string().max(80), why: z.string().max(160) }).nullable().optional(),
  /**
   * Military command for this mission only (m9-jedi-command, D-618): named forces the military placed under a Jedi outside the
   * Clone Wars, with a temporary title when the source gives one. Set by the code (a mission stage's grant or a validated world
   * event), never by the narrator; it ends with the mission and is never a standing service rank.
   */
  command: missionCommandSchema.nullable().optional(),
  /** The command role (m9-jedi-command2); absent in saves made before it (read from the assignment then). */
  role: missionRoleSchema.nullable().optional(),
  /** The stage whose "the mission needs you" stopped a skip (m9-playtest7 item 2): it stops once; a later skip lets the mission lapse. */
  waitTold: z.number().int().optional(),
  /**
   * m9-padawan-solo (D-739): a Padawan's own work. 'solo': a true solo mission (the master stays at base); 'detached': lent to another
   * Jedi, who leads in the master's place (`leadId`, also in the party). calledIn: the master was called in (an assisted success).
   */
  work: z.object({ kind: z.enum(['solo', 'detached']), masterId: z.string(), leadId: z.string().nullable(), leadName: z.string().max(80).optional(), calledIn: z.boolean() }).optional(),
  /**
   * A delegated role (D-739): the master hands the stage at `stage` to the Padawan, who plays it alone (the master nearby on the same
   * mission); `extra` a complication stage the role's failure inserted, played alone too; calledIn: the master was called in.
   */
  delegated: z.object({ stage: z.number().int().min(0), extra: z.number().int().min(0).nullable(), calledIn: z.boolean(), by: z.enum(['master', 'request']), what: z.string().max(80) }).nullable().optional(),
  /** The last stage index the master's delegation was decided for (D-739), and the last one the Padawan asked for. */
  considered: z.number().int().optional(),
  asked: z.number().int().optional(),
});
export type Mission = z.infer<typeof missionSchema>;

export const postingSchema = z.object({
  frontId: z.string().max(40),
  front: z.string().max(80),
  warId: z.string().max(40),
  /** The forward base or flagship: the home base while posted. */
  base: z.object({ name: z.string().max(80), planet: z.string().max(80) }),
  sinceDay: z.number().int(),
  nextLeaveDay: z.number().int(),
  /** The character has reached the base (m9-release A6): false from the posting until arrival; absent on older saves (arrived). */
  arrived: z.boolean().optional(),
  /** On the way to the base (m9-playtest6 item 3): set when the trip there begins; the days to this one are not days away. */
  enRouteUntil: z.number().int().optional(),
});
export type Posting = z.infer<typeof postingSchema>;

export const dutySliceSchema = z.object({
  status: z.enum(['home', 'mission']),
  /** The day the status began: home since the last mission ended (or the campaign began), on a mission since its assignment. */
  since: z.number().int(),
  /**
   * m9-playtest2 item 10 (D-644): away from the home base at the last midnight, and the day the character last came back to it.
   * Absent in older saves (read as at home, never away).
   */
  away: z.boolean().optional(),
  homeArrived: z.number().int().optional(),
  mission: missionSchema.nullable(),
  /** The day after a mission's end: a home day whatever the setting (opt-2 D5b). */
  homeDay: z.number().int().nullable(),
  /** A skip stopped before its end (a home day, an assignment, news): the day it was going to, for "Resume the skip". */
  /** label: the skip's own name, kept when it is resumed (m9-playtest-fixes A10, D-598). */
  resume: z.object({ targetDay: z.number().int(), label: z.string().max(80).optional(), rank: z.string().max(40).optional() }).nullable(),
  /**
   * Missions resolved as duty for the rest of a skip (m9-overnight 2C11): the player's standing choice when a mission stopped a long skip.
   * Cleared when the skip ends. Absent = ask.
   */
  autoDuty: z.boolean().optional(),
  /** A home base recorded when duty first saw the character (not for a Jedi: the Order's seat of the year is theirs). */
  home: z.object({ name: z.string().max(80), planet: z.string().max(80).nullable() }).nullable(),
  log: z.array(z.object({ day: z.number().int(), what: z.string().max(160) })),
  /** A posting to a front in a total war (B5b), or null. */
  posting: postingSchema.nullable(),
  /** Leave home from a posting (B5c): until this day the home base is the Temple again. */
  leave: z.object({ fromDay: z.number().int(), untilDay: z.number().int() }).nullable(),
  /** The record of missions (B9; the Council's test reads it) and the standing they earned. */
  record: z.object({ missions: z.number().int().min(0), successes: z.number().int().min(0), failures: z.number().int().min(0), cutShort: z.number().int().min(0), chains: z.number().int().min(0), standing: z.number() }),
  history: z.array(z.object({ id: z.string().max(40), type: z.string().max(40), title: z.string().max(80), world: z.string().max(80), outcome: z.string().max(20), startDay: z.number().int(), endDay: z.number().int() })),
  /** The next mission's number (mission ids). */
  seq: z.number().int().min(0),
  /** A narrator's proposal accepted on this day (B10: at most one a week). */
  proposalDay: z.number().int().nullable(),
  /** A narrator's proposal the code accepted, assigned at the next passage of time (B10). */
  proposal: z.object({ type: z.string().max(40), world: z.string().max(80), why: z.string().max(160) }).nullable(),
  /** Leave is counted from the first posting of a war (m9-release A8): the war and the next leave's day, kept across postings. */
  leaveClock: z.object({ warId: z.string().max(40), nextLeaveDay: z.number().int() }).nullable().optional(),
  /** Away from the posting after leave (m9-playtest5 item 5): the first midnight found away, and whether the summons went out. */
  /** days (m9-playtest6 item 3): the midnights counted away so far (days on the way to a new posting are not); absent in older saves. */
  absent: z.object({ since: z.number().int(), summoned: z.boolean(), days: z.number().int().min(0).optional() }).nullable().optional(),
  /** The day the master or the Order fetched the character back to the posting (m9-playtest7 item 9): that turn's skip is over. */
  fetchedDay: z.number().int().optional(),
  /** /allhands on|off (m9-missions A6, dev only): all hands on deck for the character's side, whatever the timeline says. */
  devAllHands: z.boolean().optional(),
  /** Duty switched off: a harness that measures the training routine alone (the lifetime runs). Never set in play. */
  off: z.boolean().optional(),
  /**
   * m9-padawan-solo (D-739): a Padawan's record of work done without the master at their side (logged events only: the trust reads it),
   * the days solo offers wait after a failure, and a request the master granted for the next assignment. Absent: none yet.
   */
  padawanWork: padawanWorkSchema.optional(),
});
export type DutySlice = z.infer<typeof dutySliceSchema>;

/**
 * The master is apart from the Padawan on this mission now (m9-padawan-solo, D-739): a delegated role on the current stage (or the
 * complication it brought), a solo mission, or a detachment, until the master is called in.
 */
export function masterApartOn(m: Mission | null | undefined): boolean {
  if (!m) return false;
  if (m.work) return !m.work.calledIn;
  const d = m.delegated;
  return !!d && !d.calledIn && (d.stage === m.current || d.extra === m.current) && m.outcome === null && m.phase === 'onSite';
}

export const emptyRecord = (): DutySlice['record'] => ({ missions: 0, successes: 0, failures: 0, cutShort: 0, chains: 0, standing: 0 });
