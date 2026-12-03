// Reading an opponent (Jared, 2 Dec 2026, m9-adaptation C and D). Every number here is invented, to tune.

/**
 * In-fight reads (C): every duelist (never a minion) builds a read on the opponent's Form or style while facing it, as a
 * modifier on all their rolls against that opponent. Smooth: +1 per `perPoint` exchanges faced, capped at `cap`. Force Sense or
 * Tactics speeds it: each exchange counts 1 + `speedPer100` x (the better of the two) / 100 exchanges.
 */
export const READ = {
  perPoint: 4,
  cap: 2,
  speedPer100: 1,
} as const;

/**
 * Lasting familiarity (D): each pair of fighters keeps the exchanges faced against each Form or style seen. A fight between them
 * starts each side's read at `cap` x (1 - exp(-exchanges / `k`)) for every Form already seen (the read then grows in the fight
 * as usual, never past READ.cap). The record fades by half every `halfLifeDays` without meeting.
 */
export const FAMILIARITY = {
  k: 100,
  cap: 2,
  halfLifeDays: 2 * 368,
} as const;

/** The People card's words for a familiarity bonus (at least this, the word). */
export const FAMILIARITY_WORDS: readonly (readonly [number, string])[] = [
  [1.5, 'well'],
  [0.75, 'fairly well'],
  [0.2, 'a little'],
];
