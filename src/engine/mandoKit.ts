// Mandalorian doctrine and kit against Force users, both directions (m9-mandalorian-kit, D-738; data/mundane.config COVER_PUSH, DOCTRINE,
// VIBROBLADE, WHIPCORD, SLUG_BLOCK): cover against a Push by weight, the doctrine's cover and distance, drawing a vibroblade in blade reach
// and losing an ordinary one to a lightsaber, the whipcord, molten spray from a blocked slug, and switching to kinetic rounds. Whipcords,
// slugthrowers and vibroblades are anyone's kit; only the doctrine is Mandalorian. Pure: the dice continue the duel's stream.
import { EXCHANGE_SECONDS } from '../data/combat.config';
import { BANDS, type Band } from '../data/bands.config';
import { FORCE_EFFORT, type ForceEffort, type WeaponKind } from '../data/health.config';
import { COVER_PUSH, COVER_RANK, DOCTRINE, SLUG_BLOCK, VIBROBLADE, WHIPCORD, type CoverWeight } from '../data/mundane.config';
import { BLASTER_WEAPONS, RANGED_WEAPONS, SLUGTHROWERS } from '../data/weapons';
import { FORCE_USER_MIN_LEVEL } from '../data/forceResistance.config';
import { tagsAt, type BandTerrain } from './bands';
import { harmByForce, type ForceActionRecord } from './combatForce';
import { hazardDamage } from './damage';
import { currentTarget, fighterEffectiveLevel, settleEnd, windedText, woundHitText, type DuelState, type ExchangeRecord, type Fighter } from './duel';
import { basicRoll, rollLine, type BasicRoll } from './rolls';
import { nextFloat, nextInt, type RngState } from './rng';

const isForceUser = (f: Fighter): boolean => (f.forceResistance ?? 0) > 0 || !!f.npcForce || f.forceSense >= FORCE_USER_MIN_LEVEL;
const withFighter = (s: DuelState, f: Fighter): DuelState => (f.id === s.a.id ? { ...s, a: f } : { ...s, opponents: s.opponents.map((o) => (o.id === f.id ? f : o)) });
const harmText = (d: NonNullable<ForceActionRecord['damage']>): string => (d.severity ? woundHitText(d.severity, d.part, d.vitalityLost) : windedText(d.vitalityLost ?? 0));

// ---------------------------------------------------------------- cover against a Push (brief 1)

/** The heaviest unbroken cover at a band (a cover tag with no weight set is heavy), or null for none. */
export function coverWeightAt(t: BandTerrain | undefined, broken: readonly Band[] | undefined, b: Band): CoverWeight | null {
  if ((broken ?? []).includes(b)) return null;
  let best: CoverWeight | null = null;
  for (const tag of tagsAt(t, b)) {
    if (!tag.cover) continue;
    const w = tag.coverWeight ?? 'heavy';
    if (best === null || COVER_RANK[w] > COVER_RANK[best]) best = w;
  }
  return best;
}

export type CoverPush = 'stopped' | 'shoved' | 'driven';

/**
 * A Push meeting cover (COVER_PUSH): its power is the Push's level x its effort. Light cover under driveFrom is shoved aside (the cover gone,
 * the person behind untouched); from it, and heavy or rooted cover the power can move, it is driven into the person behind; heavy cover stops
 * a Push under heavyMoves, rooted under rootedMoves.
 */
export function pushOnCover(level: number, effort: ForceEffort, weight: CoverWeight): { result: CoverPush; power: number } {
  const power = level * FORCE_EFFORT[effort];
  if (weight === 'rooted') return { result: power >= COVER_PUSH.rootedMoves ? 'driven' : 'stopped', power };
  if (weight === 'heavy') return { result: power >= COVER_PUSH.heavyMoves ? 'driven' : 'stopped', power };
  return { result: power >= COVER_PUSH.driveFrom ? 'driven' : 'shoved', power };
}

/** Too heavy to Push directly (a Basilisk war droid): as rooted cover. */
export const pushMovesImmovable = (level: number, effort: ForceEffort): boolean => level * FORCE_EFFORT[effort] >= COVER_PUSH.rootedMoves;

// ---------------------------------------------------------------- doctrine (brief 2)

/** A fighter keeping Mandalorian doctrine against a Force user (the doctrine is Mandalorian only). */
export const doctrinal = (f: Fighter, against: Fighter): boolean => f.doctrine === 'mandalorian' && !isForceUser(f) && isForceUser(against);

/**
 * Where a doctrinal fighter takes cover at the start (brief 1): the band out of blade reach with the heaviest cover in the place (the
 * player's at hand: engaged or close), or none when the place has none heavier than where it stands.
 */
export function doctrineCoverBand(f: Fighter, isPlayer: boolean, terrain: BandTerrain | undefined): Band | null {
  if (!terrain || f.doctrine !== 'mandalorian' || !RANGED_WEAPONS.includes(f.weapon)) return null;
  const bands: readonly Band[] = isPlayer ? ['engaged', 'close'] : BANDS.filter((b) => b !== 'engaged' && b !== 'long');
  let best: Band | null = null;
  let rank = -1;
  for (const b of bands) {
    const w = coverWeightAt(terrain, [], b);
    if (w !== null && COVER_RANK[w] > rank) {
      rank = COVER_RANK[w];
      best = b;
    }
  }
  return best;
}

/** The doctrine's holding-range roll (Tactics + DOCTRINE.rangeBonus, + cover) against the Force user's fighting level. */
export function doctrineRoll(rng: RngState, holder: Fighter, closer: Fighter, cover: number): { ok: boolean; a: BasicRoll; d: BasicRoll; rng: RngState } {
  const tac = holder.tactics ?? 0;
  const [a, r1] = basicRoll(rng, tac, [{ source: 'Mandalorian doctrine (keeping distance)', value: DOCTRINE.rangeBonus }, ...(cover ? [{ source: 'in cover', value: cover }] : [])], [{ source: 'Tactics', value: tac / 10 }]);
  const lvl = fighterEffectiveLevel(closer);
  const [d, r2] = basicRoll(r1, lvl, [], [{ source: `${closer.name}'s fighting level`, value: lvl / 10 }]);
  return { ok: a.total >= d.total && a.natural !== 'nat1', a, d, rng: r2 };
}

// ---------------------------------------------------------------- vibroblades (brief 3)

/** The blade drawn in blade reach, the ranged weapon back out of it (VIBROBLADE.drawGap: only when the blade is at least as good). */
export function armForReach(f: Fighter, engaged: boolean): Fighter {
  const b = f.blade;
  if (engaged && b && !b.lost && !f.holstered && RANGED_WEAPONS.includes(f.weapon) && b.level >= f.level - VIBROBLADE.drawGap) {
    const { weaponName: wn, ...rest } = f;
    return { ...rest, holstered: { weapon: f.weapon, skillId: f.skillId, level: f.level, ...(wn ? { weaponName: wn } : {}) }, weapon: 'melee', skillId: 'melee', level: b.level, weaponName: b.name };
  }
  if (!engaged && f.holstered) return unholster(f);
  return f;
}

/** The ranged weapon back in hand (the blade put away or lost). */
function unholster(f: Fighter): Fighter {
  const h = f.holstered;
  if (!h) return f;
  const { holstered: _h, weaponName: _w, ...rest } = f;
  return { ...rest, weapon: h.weapon, skillId: h.skillId, level: h.level, ...(h.weaponName ? { weaponName: h.weaponName } : {}) };
}

/** An ordinary blade in hand with nothing to turn a saber (no beskar gauntlets or vambraces): a lightsaber cuts it through. */
export const ordinaryBladeInHand = (f: Fighter): boolean => f.weapon === 'melee' && !!f.blade && !f.blade.lost && !!f.holstered && f.blade.material === 'ordinary' && !f.bladeGuard;

/** The blade cut through and lost: the ranged weapon back in hand. */
export const loseBlade = (f: Fighter): Fighter => unholster({ ...f, blade: { ...f.blade!, lost: true } });

/** A lit lightsaber in the hand (a training saber cuts nothing). */
export const saberInHand = (f: Fighter): boolean => f.weapon === 'lightsaber' && !f.saberLost;

// ---------------------------------------------------------------- slugthrowers (brief 5)

export const firesSlugs = (f: Fighter): boolean => SLUGTHROWERS.includes(f.weapon);

/**
 * A blocked slug's molten spray (SLUG_BLOCK): at engaged or close range, a minor burn at sprayChance, never worse than minor. The dice are
 * drawn only in range.
 */
export function moltenSpray(victim: Fighter, band: Band | undefined, rng0: RngState, day: number): { f: Fighter; rng: RngState; note: string | null; sprayed: boolean } {
  if (!SLUG_BLOCK.sprayBands.includes(band ?? 'engaged')) return { f: victim, rng: rng0, note: null, sprayed: false };
  const [u, r1] = nextFloat(rng0);
  if (u >= SLUG_BLOCK.sprayChance) return { f: victim, rng: r1, note: null, sprayed: false };
  const h0 = hazardDamage('fire', 1);
  const h = harmByForce(victim, h0.D, h0.bypass, r1, day, 'moltenSpray');
  // Never worse than a minor burn.
  const minor = h.damage.severity && h.damage.severity !== 'minor' ? { ...h.f, wounds: h.f.wounds.map((w, i) => (i === h.f.wounds.length - 1 ? { ...w, severity: 'minor' as const, W: Math.min(w.W, 10) } : w)) } : h.f;
  return { f: minor, rng: h.rng, note: `the blocked slug turns to molten spray: ${victim.name} takes ${h.damage.severity ? 'a minor burn' : harmText(h.damage)}`, sprayed: true };
}

/** Switch to the carried slugthrower (KINETIC: once a Force user has been seen deflecting bolts back). */
export function switchToKinetic(f: Fighter): Fighter {
  const k = f.kinetic;
  if (!k || f.out) return f;
  const { kinetic: _k, ...rest } = f;
  if (f.holstered && BLASTER_WEAPONS.includes(f.holstered.weapon)) return { ...rest, holstered: { weapon: k, skillId: f.holstered.skillId, level: f.holstered.level } };
  if (!BLASTER_WEAPONS.includes(f.weapon)) return f;
  const { weaponName: _w, ...plain } = rest;
  return { ...plain, weapon: k };
}

// ---------------------------------------------------------------- the whipcord (brief 4)

/** Whether the fighter can throw a whipcord at a foe at this band now. */
export const whipcordReady = (f: Fighter, band: Band | undefined): boolean => (f.whipcord ?? 0) > 0 && !f.out && !f.bound && WHIPCORD.bands.includes(band ?? 'engaged');

/**
 * One whipcord (WHIPCORD): the player's ('A', at the target) or an opponent's ('B', at the player). A ranged roll (d20 + the thrower's
 * fighting level / 10, the band's range term) against the target's (d20 + its fighting level / 10); a hit binds the target's arms for the
 * next exchange (engine/duel.ts reads `bound`). The cord is the exchange; the track holds.
 */
export function whipcordAttack(s0: DuelState, by: 'A' | 'B', attackerId?: string): { s: DuelState; hit: boolean } {
  const target0 = by === 'A' ? currentTarget(s0) : s0.a;
  const attacker0 = by === 'A' ? s0.a : (s0.opponents.find((o) => o.id === attackerId) ?? currentTarget(s0));
  if (!target0 || !attacker0) return { s: s0, hit: false };
  const band = by === 'A' ? target0.band : attacker0.band;
  let rng = s0.rng;
  const lvl = fighterEffectiveLevel(attacker0);
  const tl = fighterEffectiveLevel(target0);
  const [atk, r1] = basicRoll(rng, lvl, [], [{ source: 'fighting level', value: lvl / 10 }]);
  const [def, r2] = basicRoll(r1, tl, [], [{ source: `${target0.name}'s fighting level`, value: tl / 10 }]);
  rng = r2;
  const hit = atk.total > def.total && atk.natural !== 'nat1';
  const attacker: Fighter = { ...attacker0, whipcord: Math.max(0, (attacker0.whipcord ?? 1) - 1) };
  const target: Fighter = hit ? { ...target0, bound: { byId: attacker.id } } : target0;
  const free = saberInHand(target0) ? 'cutting the cord with the lightsaber' : isForceUser(target0) ? 'cutting free, or a Push or a pull on the wielder' : 'working free';
  const notes = [`${attacker.name}'s whipcord ${hit ? `binds ${target.name}'s arms: no attack next exchange and ${WHIPCORD.bindDefence} to defend (${free} takes it)` : `misses: ${target.name} slips the cord`} (${rollLine(atk)} vs ${rollLine(def)})`];
  const [secs, r3] = nextInt(rng, EXCHANGE_SECONDS.min, EXCHANGE_SECONDS.max);
  rng = r3;
  const rec: ExchangeRecord = {
    n: s0.exchange + 1,
    kind: 'buildUp',
    targetId: by === 'A' ? target.id : attacker.id,
    rollA: by === 'A' ? atk : def,
    rollB: by === 'A' ? def : atk,
    margin: by === 'A' ? atk.total - def.total : def.total - atk.total,
    advBefore: s0.advantage,
    advAfter: s0.advantage,
    striker: null,
    hit: null,
    maneuver: null,
    effA: by === 'A' ? lvl : tl,
    effB: by === 'A' ? tl : lvl,
    seconds: secs,
    notes,
    surprise: false,
    whipcord: { hit, by },
    ...(band ? { band } : {}),
  };
  let s = withFighter(withFighter({ ...s0, rng }, attacker), target);
  s = { ...s, exchange: s0.exchange + 1, seconds: s0.seconds + secs, log: [...s0.log, rec], spentNow: null };
  return { s: settleEnd(s), hit };
}

/** The ranged kind a fighter fights with, for the panel's words. */
export const kitWeapon = (f: Fighter): WeaponKind => f.holstered?.weapon ?? f.weapon;
