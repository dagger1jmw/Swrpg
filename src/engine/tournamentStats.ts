// The Apprentice Tournament's performance numbers (m9-padawan-path D-605; m9-padawan-tune item 1, D-608). Pure: one round's numbers
// from its duel log and sparring session, and the profile from the rounds. A round played beat by beat on the duel panel and one
// resolved in code read the same log the same way, so the profile is the same either way.
import type { DuelState } from './duel';
import type { SparSessionState } from './sparSession';

/** One round (a one-on-one sparring session, or the free-for-all): what the performance profile reads. */
export interface RoundStats {
  bouts: number;
  won: number;
  lost: number;
  /** The Vitality share kept against the opponents' at the round's end (-1..1). */
  margin: number;
  forceUses: number;
  /** The player's strikes, and the serious ones among them (severe, critical, mortal). */
  strikes: number;
  serious: number;
  /** The track went to -2 or worse; and the round was won from there. */
  behind: boolean;
  recovered: boolean;
  /** Exchanges fought pushing through. */
  pushes: number;
  /** Bouts given up (a surrender, or the session stopped by the player). */
  surrenders: number;
  ffa: boolean;
  /** Taunts the player made (D-616); bouts lost to the opponent, not given up, in a round without a taunt (losing gracefully). */
  taunts?: number | undefined;
  graceful?: number | undefined;
}

/** One round's numbers from its log (from `fromExchange` on: a played round's log can carry earlier exchanges). */
export function roundStats(duel: DuelState, session: SparSessionState, ffa: boolean, fromExchange = 0): RoundStats {
  const log = duel.log.filter((x) => x.n > fromExchange);
  let strikes = 0;
  let serious = 0;
  let pushes = 0;
  let low = false;
  for (const x of log) {
    if (x.kind === 'strike' && x.striker === 'A') {
      strikes++;
      if (x.hit && (x.hit.severity === 'severe' || x.hit.severity === 'critical' || x.hit.severity === 'mortal')) serious++;
    }
    if (x.pushA) pushes++;
    if (x.advBefore <= -2) low = true;
  }
  const won = session.bouts.filter((b) => b.winner === 'A').length;
  const lost = session.bouts.filter((b) => b.winner === 'B').length;
  const a = duel.a;
  const foe = duel.opponents.reduce((acc, o) => acc + o.vitality / Math.max(1, o.maxVitality), 0) / Math.max(1, duel.opponents.length);
  return {
    bouts: session.bouts.length,
    won,
    lost,
    margin: a.vitality / Math.max(1, a.maxVitality) - foe,
    forceUses: log.filter((x) => x.kind === 'force' && x.force?.side === 'A').length,
    strikes,
    serious,
    behind: low,
    recovered: low && won > 0,
    pushes,
    surrenders: session.bouts.filter((b) => /surrender|stopped/.test(b.reason)).length,
    ffa,
    taunts: duel.tauntsA ?? 0,
    graceful: (duel.tauntsA ?? 0) > 0 ? 0 : session.bouts.filter((b) => b.winner === 'B' && !/surrender|stopped/.test(b.reason)).length,
  };
}

/** The performance profile from the rounds (D-605's formula, unchanged; `pushes` kept for the temper record, D-610). */
export function profileFromRounds(rounds: readonly RoundStats[]): { bouts: number; won: number; margin: number; forceUses: number; restraint: number; composure: number; ffaWon: number; ffaStood: boolean; pushes: number; taunts: number; graceful: number } {
  const sum = (f: (r: RoundStats) => number): number => rounds.reduce((a, r) => a + f(r), 0);
  const strikes = sum((r) => r.strikes);
  const behind = rounds.filter((r) => r.behind).length;
  const recovered = rounds.filter((r) => r.recovered).length;
  const pushes = sum((r) => r.pushes);
  const ffa = rounds.find((r) => r.ffa);
  return {
    bouts: sum((r) => r.bouts),
    won: sum((r) => r.won),
    margin: rounds.length ? sum((r) => r.margin) / rounds.length : 0,
    forceUses: sum((r) => r.forceUses),
    restraint: strikes ? 1 - sum((r) => r.serious) / strikes : 1,
    composure: Math.max(0, Math.min(1, 0.5 + (behind ? (recovered / behind) * 0.3 : 0.15) + Math.min(0.2, pushes * 0.02) - sum((r) => r.surrenders) * 0.25)),
    ffaWon: ffa?.won ?? 0,
    ffaStood: ffa ? ffa.lost === 0 : true,
    pushes,
    taunts: sum((r) => r.taunts ?? 0),
    graceful: sum((r) => r.graceful ?? 0),
  };
}
