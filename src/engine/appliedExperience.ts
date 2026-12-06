// Applied experience E (per lightsaber form group), combat integration CI (per combat Force ability), the drill
// ceiling and the bank (progression-numbers §7, §8; combat-xp §3; D-45; D-143 A). Pure.
import {
  CI_GAIN,
  CI_SHARE,
  CI_TRACK,
  DRILL_CEILING,
  E_GAIN,
  E_SCALE,
  E_STRONGER_GAP,
  SPAR_CI_CAP,
  SPAR_E_CAP,
  SPAR_GROUP,
  SPAR_STRONGER,
  type CombatStakes,
  type ESource,
} from '../data/progression.config';
import { levelExact, xpForLevel } from './curve';

export interface EState {
  E: number;
  /** The part of E that came from sparring (capped at 15 with peers, D-163 with stronger partners). */
  eSpar: number;
}

/** One E gain, scaled by (1 - E/120); sparring sources stop once sparring E reaches `sparCap` (15 unless D-163). */
export function gainE(s: EState, source: ESource, sparCap: number = SPAR_E_CAP): EState {
  const sparring = source === 'sparPeer' || source === 'sparStronger';
  let g = E_GAIN[source] * Math.max(0, 1 - s.E / E_SCALE);
  if (sparring) g = Math.min(g, Math.max(0, sparCap - s.eSpar));
  return { E: s.E + g, eSpar: s.eSpar + (sparring ? g : 0) };
}

export interface SparE {
  source: 'sparPeer' | 'sparStronger';
  /** Sparring E stops at this. */
  cap: number;
}

/**
 * Sparring for E (D-163): a partner at least 10 levels above the student's form level (a master counts only then)
 * raises sparring E toward the partner's main-form level minus 25 at the stronger rate; anyone else is a peer
 * (sparring E capped at 15).
 */
export function sparringE(ownLevel: number, partnerLevel: number): SparE {
  if (partnerLevel >= ownLevel + SPAR_STRONGER.minGap) return { source: 'sparStronger', cap: Math.max(SPAR_E_CAP, partnerLevel - SPAR_STRONGER.targetBelow) };
  return { source: 'sparPeer', cap: SPAR_E_CAP };
}

/** Group sparring (D-163): 2-3 partners count as one at the strongest's level + 10 per extra partner (at most 3 count). */
export function sparGroupLevel(levels: readonly number[]): number {
  if (!levels.length) return 0;
  const extra = Math.min(levels.length, SPAR_GROUP.maxPartners) - 1;
  return Math.max(...levels) + SPAR_GROUP.perExtra * extra;
}

/** The E gain of a fight by stakes (combat-xp §3); a spar is with a peer or a stronger partner (D-163). */
export function eGainFor(stakes: CombatStakes, opts: { opponentGap: number; ownLevel: number }): { source: ESource; cap?: number } {
  if (stakes === 'spar') return sparringE(opts.ownLevel, opts.ownLevel + opts.opponentGap);
  if (stakes === 'lethal') return { source: opts.opponentGap >= E_STRONGER_GAP ? 'lethalStronger' : 'lethal' };
  return { source: stakes };
}

export interface CIState {
  CI: number;
  ciSpar: number;
}

/** One CI gain, scaled by (1 - CI/120) and the fight's share factor (m9-npc-force3: once a fight); sparring CI capped at 20. */
export function gainCI(s: CIState, stakes: CombatStakes, factor = 1): CIState {
  let g = CI_GAIN[stakes === 'spar' ? 'spar' : stakes] * Math.max(0, 1 - s.CI / E_SCALE) * factor;
  if (stakes === 'spar') g = Math.min(g, Math.max(0, SPAR_CI_CAP - s.ciSpar));
  return { CI: s.CI + g, ciSpar: s.ciSpar + (stakes === 'spar' ? g : 0) };
}

// ---------------------------------------------------------------- CI by opponent type (m9-npc-force2 item 7)

/** The two CI tracks of a combat Force ability: against Force users, and against everyone else (non-Force fighters, minions, beasts, droids). */
export type CiTrack = 'force' | 'other';
export const CI_TRACKS: readonly CiTrack[] = ['force', 'other'];

/** One track: CI as of its last use, its sparring part, the peak reached, and fights of its type since its last use (a spar counts 0.25). */
export interface CITrackState extends CIState {
  peak: number;
  idle: number;
}
export type CIAbility = Readonly<Record<CiTrack, CITrackState>>;

const smoothstep01 = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** A fresh track at a CI (its peak the same, nothing idle): creation, and old saves (item 7e). */
export const ciTrackAt = (CI: number, ciSpar = 0): CITrackState => ({ CI, ciSpar, peak: CI, idle: 0 });
/** Both tracks at one CI (creation, the v8 -> v9 save migration, the dev command). */
export const ciAbilityAt = (CI: number, ciSpar = 0): CIAbility => ({ force: ciTrackAt(CI, ciSpar), other: ciTrackAt(CI, ciSpar) });

/**
 * A track's CI now (item 7c): held for CI_TRACK.holdFights idle fights of its type, then fading toward CI_TRACK.floorShare of its peak over
 * the next CI_TRACK.fadeFights (a smoothstep: no step at either end). Never below the floor, never above its own last value.
 */
export function ciTrackNow(t: CITrackState): number {
  const past = t.idle - CI_TRACK.holdFights;
  if (past <= 0) return t.CI;
  const floor = Math.min(t.CI, t.peak * CI_TRACK.floorShare);
  return t.CI - (t.CI - floor) * smoothstep01(past / CI_TRACK.fadeFights);
}

/**
 * A fight's gain on a track (item 7a; once a fight since m9-npc-force3): the stakes' gain as gainCI times the share factor, from the track's
 * faded value; below its peak the gain is CI_TRACK.regrowFactor times larger until the peak is back (as styles regrow,
 * engine/martialStyles.ts); the idle count restarts.
 */
export function gainCITrack(t: CITrackState, stakes: CombatStakes, factor = 1): CITrackState {
  const cur = ciTrackNow(t);
  const spar = stakes === 'spar';
  const g = gainCI({ CI: cur, ciSpar: t.ciSpar }, stakes, factor).CI - cur;
  let add = g;
  if (cur < t.peak - 1e-9 && g > 0) {
    // Back to the peak at the faster rate; any rest of the use at the usual rate.
    const fast = g * CI_TRACK.regrowFactor;
    add = cur + fast <= t.peak ? fast : t.peak - cur + (1 - (t.peak - cur) / fast) * g;
  }
  // Sparring CI stays capped at SPAR_CI_CAP (the faster regrowth included).
  if (spar) add = Math.min(add, Math.max(0, SPAR_CI_CAP - t.ciSpar));
  const CI = Math.min(E_SCALE, cur + add);
  return { CI, ciSpar: t.ciSpar + (spar ? CI - cur : 0), peak: Math.max(t.peak, CI), idle: 0 };
}

/** Fights of a track's type in which the ability went unused on it (item 7c): the fade's clock. The value is fixed at the faded one. */
export const idleCITrack = (t: CITrackState, fights: number): CITrackState => (fights > 0 ? { ...t, idle: t.idle + fights } : t);

/**
 * The track a use counts toward (item 7a): its target's. A Force user counts as everyone else when the technique's level stands at least
 * CI_TRACK.farBelow above the target's best defence against it (its Force resistance, barrier or the relevant discipline).
 */
export function ciTrackOf(level: number, target: { forceUser: boolean; defence: number } | null): CiTrack {
  if (!target || !target.forceUser) return 'other';
  return level - target.defence >= CI_TRACK.farBelow ? 'other' : 'force';
}

/** The fights of each type one fight counts as for the fade (item 7c): any Force-user foe, any other foe; a spar a quarter on the Force-user track. */
export function ciFightCounts(x: { stakes: CombatStakes; forceFoe: boolean; otherFoe: boolean }): Record<CiTrack, number> {
  if (x.stakes === 'spar') return { force: CI_TRACK.sparFight, other: 0 };
  return { force: x.forceFoe ? 1 : 0, other: x.otherFoe ? 1 : 0 };
}

/** The share factor (m9-npc-force3 item 1): f(r) = CI_SHARE.floor + (1 - floor) x min(1, r / CI_SHARE.full). */
export function ciShareFactor(r: number): number {
  return CI_SHARE.floor + (1 - CI_SHARE.floor) * Math.min(1, Math.max(0, r) / CI_SHARE.full);
}

/** One ability's part in a fight on one track: its uses, the player's actions against foes of that track, the share and its factor. */
export interface CiFightShare {
  abilityId: string;
  track: CiTrack;
  uses: number;
  actions: number;
  share: number;
  factor: number;
}

/**
 * Each ability's share of the player's actions on each track it was used on (m9-npc-force3 item 1): its uses there over all the player's
 * actions against foes of that track (blade, Force, movement; a reflex counts as an action of the power it used). `actions` absent (an
 * older event) reads each ability as a full fight's share.
 */
export function ciFightShares(uses: readonly { abilityId: string; track?: CiTrack }[], actions?: Readonly<Record<CiTrack, number>>): CiFightShare[] {
  const count = new Map<string, number>();
  for (const u of uses) {
    const k = `${u.abilityId}:${u.track ?? 'force'}`;
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  return [...count.entries()].map(([k, n]) => {
    const i = k.lastIndexOf(':');
    const track = k.slice(i + 1) as CiTrack;
    const all = actions ? Math.max(n, actions[track]) : n;
    const share = n / all;
    return { abilityId: k.slice(0, i), track, uses: n, actions: all, share, factor: ciShareFactor(share) };
  });
}

/** Drill ceiling = 25 + E. */
export const drillCeiling = (E: number): number => DRILL_CEILING.base + E;

/** Bank cap: the XP needed for 15 levels above the current level. */
export function bankCap(xp: number): number {
  const lvl = levelExact(xp);
  return xpForLevel(lvl + DRILL_CEILING.bankLevels) - xp;
}

export interface DrillSplit {
  applied: number;
  banked: number;
  /** XP lost because the bank was full. */
  overflow: number;
}

/**
 * Splits drill XP for a lightsaber form against the ceiling (progression-numbers §7; D-45: sparring counts as drill).
 * Below the ceiling it applies in full; past it, 25% applies and 75% goes to the bank, up to the bank cap.
 */
export function splitDrillXp(xp: number, wanted: number, E: number, bank: number): DrillSplit {
  if (wanted <= 0) return { applied: 0, banked: 0, overflow: 0 };
  const ceilXp = xpForLevel(drillCeiling(E));
  const below = Math.max(0, Math.min(wanted, ceilXp - xp));
  const above = wanted - below;
  const appliedAbove = above * DRILL_CEILING.aboveShare;
  const toBank = above - appliedAbove;
  const room = Math.max(0, bankCap(xp + below + appliedAbove) - bank);
  const banked = Math.min(toBank, room);
  return { applied: below + appliedAbove, banked, overflow: toBank - banked };
}

/**
 * One day of bank release (progression-numbers §7): while the release window is open, 10% of the remaining bank,
 * up to the new ceiling. Returns the XP released (outside the 4.0x clamp).
 */
export function releaseBank(xp: number, bank: number, E: number): number {
  if (bank <= 0) return 0;
  const room = Math.max(0, xpForLevel(drillCeiling(E)) - xp);
  return Math.min(bank * DRILL_CEILING.releaseShare, room);
}

/** Any skirmish or higher opens a new 60-day release window (D-45). */
export const releaseUntil = (day: number): number => day + DRILL_CEILING.releaseDays;
