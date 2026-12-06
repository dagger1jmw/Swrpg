// The transcript entry payload for one committed turn (architecture §2 "Transcript").
import type { Choice } from '../ai/schemas/compose';
import type { Intent } from '../ai/schemas/intent';
import type { CallType, Usage } from '../ai/provider';
import type { AppliedEvent, RejectedEvent } from '../state/applyEvents';
import type { ContextReport } from './context';
import type { TrainingOutcome, TurnDraft } from './resolve';

export type TurnInput =
  | { kind: 'typed'; text: string }
  | { kind: 'choice'; choice: Choice }
  /** scenario: a dev test start's situation, which overrides the generated opening (D-180). */
  | { kind: 'opening'; premise: string; scenario?: string }
  /** A full intent built by the UI (the sheet's Train button); skips the intent call like a choice (M3). */
  | { kind: 'action'; intent: Intent; label: string }
  /** A combat beat button (M5, D-145): a combat action; skips the intent call; quiet beats make no call at all. */
  | { kind: 'beat'; action: CombatActionInput; label: string }
  /** A dev sandbox command (D-180; dev mode, test campaigns only): handled in code, no AI call. */
  | { kind: 'dev'; text: string }
  /** A ship battle's turn or round from the tactics menu (m8-ship-battles, D-517): skips the intent call; quiet turns make no call. */
  | { kind: 'battle'; label: string; orders?: BattleOrdersInput; auto?: boolean; repairs?: boolean; ground?: GroundInput }
  /**
   * A played scene from the Rank card (m9-playtest2 item 5, D-638): a trial attempt or the lightsaber build. The player's events are
   * checked and applied by the engine as the turn's resolution (its rolls in the engine log), a short scene's time passes, and the
   * narrator tells it from the THE TRIAL line. No intent call.
   */
  | { kind: 'scene'; label: string; events: readonly unknown[]; minutes: number };

/** A ground command input (m8-ground, D-522): a phase's orders, let it play out or take back; in the planning scene, scout, begin
 * (with the plan as set on the map) or stand down. */
export interface GroundInput {
  act: 'order' | 'auto' | 'takeBack' | 'scout' | 'begin' | 'standDown';
  orders?: Readonly<Record<string, unknown>>;
  how?: 'recon' | 'intelligence';
  plan?: Readonly<Record<string, unknown>>;
  atPost?: boolean;
}

/** The battle orders a menu sends (the battles feature's BattleOrders). */
export type BattleOrdersInput = Readonly<Record<string, unknown>>;

/** The combat action a beat button sends (the combat feature's combatAction event, without its type). */
export interface CombatActionInput {
  action: 'acceptTruce' | 'tactic' | 'maneuver' | 'aim' | 'formChange' | 'force' | 'shatterpoint' | 'sequence' | 'fightOn' | 'narrate' | 'resolve' | 'continue' | 'playBout' | 'stopSession' | 'playNextBout' | 'fate' | 'review' | 'move' | 'interrupt' | 'exploit';
  /** interrupt (m9-sith-vs-mundane 6): the means the held player tries this exchange. */
  means?: string;
  /** move (m9-distances, D-721): advance, retreat or hold; by foot, Force Speed or Force Jump; onto a height. */
  move?: string;
  via?: string;
  onto?: boolean;
  /** aim: the body part (D-171). */
  part?: string;
  tactic?: string;
  maneuver?: string;
  form?: string;
  force?: { kind: string; effort?: string; objectTag?: string };
  targetRef?: string;
  steps?: unknown[];
  /** fate: an incapacitated NPC's fate (spare, capture, kill). */
  npcRef?: string;
  fate?: string;
  /** review: the skill whose recording is reviewed. */
  skillId?: string;
}

export interface CallRecord {
  callType: CallType;
  model: string;
  usage: Usage | null;
  outcome: 'ok' | string;
  /** Wall-clock milliseconds the call took (m9-release A1), so a slow turn shows which call held it. */
  ms?: number;
}

export interface TurnRecord {
  /** The committed turn number (M2; older records have none). */
  turn?: number;
  input: TurnInput;
  /** `training` is absent on records from before M3, `jump` before M4, `combat` before M5. */
  draft: Omit<TurnDraft, 'rngAfter' | 'applied' | 'rejected' | 'training' | 'jump' | 'combat'> & {
    applied: AppliedEvent[];
    rejected: RejectedEvent[];
    training?: TrainingOutcome | null;
    jump?: TurnDraft['jump'];
    combat?: TurnDraft['combat'];
  };
  narrative: string;
  choices: Choice[];
  moodTags: string[];
  applied: AppliedEvent[];
  rejected: RejectedEvent[];
  calls: CallRecord[];
  /** In-game time after the turn, for the feed. */
  clockAfter: { day: number; second: number };
  /** The world (the outermost place) the turn ended on (opt-1 C3: the lore's timeline rows come again on a new world). Absent on older records. */
  worldAfter?: string | null;
  /** What was sent and its token counts, per call (debug view; M2). */
  context?: { intent?: ContextReport; narrative?: ContextReport };
  /** Set when this turn closed a chapter (M2). */
  chapterClosed?: { chapterId: string; reason: string; turnRange: [number, number] };
}

/** What the player did, as one line for history and display. */
export function describeInput(input: TurnInput): string {
  if (input.kind === 'typed') return input.text;
  if (input.kind === 'choice') return input.choice.label;
  if (input.kind === 'action') return input.label;
  if (input.kind === 'beat') return input.label;
  if (input.kind === 'dev') return input.text;
  if (input.kind === 'battle') return input.label;
  if (input.kind === 'scene') return input.label;
  return input.premise ? `(Opening) ${input.premise}` : '(Opening)';
}
