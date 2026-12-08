// The blade against fire, and where attacks come from (m9-padawan-solo parts 2 and 3; D-740, D-741). Pure. A Jedi or Sith blade
// deflects almost any fire it can reach: its capacity per exchange against the shots actually aimed at the fighter, where shots from the
// flanks and from behind count more (one blade cannot cover every angle at once). The reflex barrier answers only the overflow. The same
// angles weigh on a defender facing several attackers at once (part 3).
import { BLADE_DEFLECTION } from '../data/forceDefense.config';
import type { WeaponKind } from '../data/health.config';

/** What the geometry reads of a fighter (duel.ts Fighter has all of it). */
export interface AngleFighter {
  weapon: WeaponKind;
  flank?: boolean;
  rear?: boolean;
}

/** An attacker's angle weight on one defender: front 1, flank 2, behind 3 (BLADE_DEFLECTION). */
export const angleWeight = (f: AngleFighter): number => (f.rear ? BLADE_DEFLECTION.rear : f.flank ? BLADE_DEFLECTION.flank : 1);

/** A ranged weapon's shots in one exchange (a repeater more); 0 for a blade or a blow. */
export const shotsOf = (w: WeaponKind): number => BLADE_DEFLECTION.shots[w] ?? 0;

/**
 * The blade's deflection capacity this exchange: formFactor x (base + perLevel x effective form level). The effective level carries
 * fatigue and wounds. No lightsaber in hand: none.
 */
export function deflectionCapacity(x: { saberInHand: boolean; form: string | null; effectiveLevel: number }): number {
  if (!x.saberInHand) return 0;
  const k = (x.form && BLADE_DEFLECTION.formFactor[x.form]) || 1;
  return k * (BLADE_DEFLECTION.base + BLADE_DEFLECTION.perLevel * Math.max(0, x.effectiveLevel));
}

/** The fire on one defender this exchange: the weighted shots aimed at them, the blade's capacity, and the overflow past it. */
export interface FireLoad {
  shots: number;
  capacity: number;
  overflow: number;
}

/**
 * The shots aimed at the defender this exchange: each shooter that can fire at them, its weapon's shots x its angle (front fire x
 * coverFront while the defender is in cover), all x the share of fire that falls on the defender (allies at their side, a battle).
 */
export function fireLoad(shooters: readonly AngleFighter[], o: { capacity: number; inCover: boolean; share: number }): FireLoad {
  let shots = 0;
  for (const f of shooters) {
    const w = angleWeight(f);
    shots += shotsOf(f.weapon) * w * (w === 1 && o.inCover ? BLADE_DEFLECTION.coverFront : 1);
  }
  shots *= Math.max(0, Math.min(1, o.share));
  return { shots, capacity: o.capacity, overflow: Math.max(0, shots - o.capacity) };
}

/** The share of fire on the defender: split with the allies at their side; in a battle about a third, unless singled out. */
export const fireShare = (allies: number, battle: { singledOut: boolean } | null): number => (battle && !battle.singledOut ? BLADE_DEFLECTION.battleShare : 1) / (1 + Math.max(0, allies));

/** The chance a landed bolt is one the blade could not reach (an overflow bolt): overflow / shots. */
export const overflowChance = (l: FireLoad): number => (l.shots > 0 ? l.overflow / l.shots : 0);
