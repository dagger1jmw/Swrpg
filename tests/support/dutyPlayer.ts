// A player for duty with no narrator (m9-missions B6, m9-release A11, A15): takes the code's mission choices (the approach with the
// best skill), fights beat by beat and withdraws when hurt and losing (m9-tune2 item 5), begins battles on the suggested plan and lets
// them play out, and travels where the code says. Used by the missions measure (tests/missions) and by the lifetime harness's
// missions-on run (LIFETIME_MISSIONS=on, report only). The policy itself is the game's (src/turn/dutyPolicy.ts, m9-overnight 2C11: the
// "Resolve it as duty" choice plays a mission the same way).
import { intentSchema } from '../../src/ai/schemas/intent';
import { REGISTRY } from '../../src/state/registry';
import type { GameState } from '../../src/state/gameState';
import { expandChoice } from '../../src/turn/expandChoice';
import { resolveTurn, type Resolution } from '../../src/turn/resolve';
import { dutyChoices, dutyFightBeat, DUTY_WITHDRAWAL, pickChoice } from '../../src/turn/dutyPolicy';

export { dutyChoices, dutyNeedsPlayer, DUTY_WITHDRAWAL, pickChoice, wantsOut } from '../../src/turn/dutyPolicy';

/** Withdrawals tried and won (report only; the lifetime harness and the missions measure read and reset it). */
export const dutyWithdrawals = { tried: 0, away: 0 };

function fightTurn(s: GameState): Resolution {
  const a = s.combat.active!;
  const beat = dutyFightBeat(s);
  if (!DUTY_WITHDRAWAL.enabled || a.session) return resolveTurn(REGISTRY, s, null, { beat: { action: 'resolve' } as never });
  // The master called in to a Padawan's work of their own (m9-padawan-solo, D-739) before breaking off.
  if (beat.tactic !== 'disengage') return resolveTurn(REGISTRY, s, null, { beat: beat as never });
  dutyWithdrawals.tried += 1;
  const r = resolveTurn(REGISTRY, s, null, { beat: { action: 'tactic', tactic: 'disengage' } as never });
  if (r.state.combat.active === null && r.state.combat.last?.reason === 'disengaged') dutyWithdrawals.away += 1;
  return r;
}

/** One duty turn played, or null when duty needs nothing. */
export function playDutyTurn(s: GameState): Resolution | null {
  if (s.combat.active) return fightTurn(s);
  if (s.battles.planning && !s.battles.ground) {
    const r = resolveTurn(REGISTRY, s, null, { battle: { ground: { act: 'begin' } } });
    return r.state.battles.planning && !r.state.battles.ground ? resolveTurn(REGISTRY, s, null, { battle: { ground: { act: 'standDown' } } }) : r;
  }
  if (s.battles.ground) return resolveTurn(REGISTRY, s, null, { battle: { ground: { act: 'auto' } } });
  if (s.battles.active) return resolveTurn(REGISTRY, s, null, { battle: { auto: true } });
  const ch = dutyChoices(s);
  if (!ch.length) return null;
  const c = pickChoice(s, ch);
  return resolveTurn(REGISTRY, s, intentSchema.parse(expandChoice(c, () => null).intent), c.intent.missionApproach ? { mission: c.intent.missionApproach } : {});
}
