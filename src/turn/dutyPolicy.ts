// The duty player's choices (m9-missions B6, m9-tune2 item 5; moved from tests/support/dutyPlayer.ts by m9-overnight 2C11): the code's mission
// choice with the character's best skill, fights fought beat by beat and broken off when hurt and losing. "Resolve it as duty" plays a
// mission this way in code; the lifetime and missions measures use it too. Pure.
import type { Choice } from '../ai/schemas/compose';
import { SEVERITIES } from '../data/health.config';
import { APPROACHES, type ApproachId } from '../data/missions.config';
import type { DuelState } from '../engine/duel';
import { unhealedShare } from '../engine/wounds';
import { selectPerformance } from '../features/progression/selectors';
import type { GameState } from '../state/gameState';
import { missionChoices } from './missionTurn';

/** The approach a sensible player takes: the code's choice whose skill is the character's best. */
export function pickChoice(s: GameState, ch: readonly Choice[]): Choice {
  const score = (c: Choice): number => {
    const a = c.intent.missionApproach as ApproachId | undefined;
    const skill = a && a in APPROACHES ? APPROACHES[a].skill : null;
    return skill ? selectPerformance(s, skill) : -1;
  };
  return [...ch].sort((a, b) => score(b) - score(a))[0]!;
}

/** The mission approaches that are not moves of the mission itself (resolving it as duty, letting it lapse). */
export const META_APPROACHES: readonly string[] = ['asDuty', 'asDutyAlways'];

/** The code's duty moves open now (the settle-affairs day is a story choice: the player takes the trip instead). */
export const dutyChoices = (s: GameState): Choice[] => missionChoices(s).filter((c) => c.intent.actionType !== 'rest' && !META_APPROACHES.includes(String(c.intent.missionApproach ?? '')) && !/^Let the mission lapse/.test(c.label));

/** Something duty needs the player for now: a fight, a battle, or one of the code's mission moves. */
export const dutyNeedsPlayer = (s: GameState): boolean => s.combat.active !== null || s.battles.planning !== null || s.battles.ground !== null || s.battles.active !== null || dutyChoices(s).length > 0;

/**
 * The duty player withdraws (Jared, 27 Nov 2026, m9-tune2 item 5; the numbers invented): in a real fight it plays beat by beat and
 * breaks off with the game's Disengage tactic (the contest of engine/duel.ts disengageContest; a failed one fights on) when it carries
 * a moderate or worse wound and the advantage track is -2 or lower. A spar is never broken off. `enabled: false` is the old player,
 * who resolved every fight to its end in one go.
 */
export const DUTY_WITHDRAWAL = { wound: 'moderate' as (typeof SEVERITIES)[number], track: -2, enabled: true };

export function wantsOut(d: DuelState): boolean {
  const hurt = d.a.wounds.some((w) => unhealedShare(w) > 0 && SEVERITIES.indexOf(w.severity) >= SEVERITIES.indexOf(DUTY_WITHDRAWAL.wound));
  return hurt && d.advantage <= DUTY_WITHDRAWAL.track;
}
