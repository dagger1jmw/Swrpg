// Range bands in personal fights (m9-distances, D-721; spec/combat-scales.md section 9). Each opponent and ally sits in one band
// relative to the player; there is no NPC-to-NPC map. Every number here is invented, to tune, unless marked.
import type { WeaponKind } from './health.config';

/** Engaged: blade reach. Close: a few steps. Short: across a room (~10-20 m). Medium: across a hangar (~20-50 m). Long: beyond. */
export const BANDS = ['engaged', 'close', 'short', 'medium', 'long'] as const;
export type Band = (typeof BANDS)[number];

/** A band in the player's words (the Tactics card, the narrator's block, the roll terms). */
export const BAND_TEXT: Readonly<Record<Band, string>> = {
  engaged: 'engaged',
  close: 'close',
  short: 'short range',
  medium: 'medium range',
  long: 'long range',
};
/** What each band means, for the narrator's block. */
export const BAND_MEANING: Readonly<Record<Band, string>> = {
  engaged: 'within blade reach',
  close: 'a few steps away',
  short: 'across a room, about 10-20 m',
  medium: 'across a hangar, about 20-50 m',
  long: 'beyond 50 m',
};

/** Where fights start (brief G): a duel at close, a squad at short; an ambush the opponent springs at close, one the player springs at short. */
export const START_BAND = { duel: 'close', squad: 'short', ambushedBy: 'close', ambushing: 'short' } as const satisfies Record<string, Band>;

/**
 * Weapon modifiers by band (brief C; invented): null = out of reach. Blades and fists reach only engaged. A shooter fighting in melee fires
 * at -2. Pistols are best at close and short (-2 at medium, none at long); rifles and heavy blasters at short and medium (-2 at long).
 */
export const WEAPON_BANDS: Readonly<Record<WeaponKind, Readonly<Record<Band, number | null>>>> = {
  unarmed: { engaged: 0, close: null, short: null, medium: null, long: null },
  melee: { engaged: 0, close: null, short: null, medium: null, long: null },
  lightsaber: { engaged: 0, close: null, short: null, medium: null, long: null },
  trainingSaber: { engaged: 0, close: null, short: null, medium: null, long: null },
  blasterPistol: { engaged: -2, close: 0, short: 0, medium: -2, long: null },
  slugPistol: { engaged: -2, close: 0, short: 0, medium: -2, long: null },
  scatterGun: { engaged: -2, close: 0, short: 0, medium: -2, long: null },
  blasterRifle: { engaged: -2, close: 0, short: 0, medium: 0, long: -2 },
  slugRifle: { engaged: -2, close: 0, short: 0, medium: 0, long: -2 },
  heavy: { engaged: -2, close: 0, short: 0, medium: 0, long: -2 },
};
/** The term a shooter in blade reach takes, by name. */
export const IN_MELEE_TEXT = 'firing in melee';

/** A Force reach: the modifier by band, null = out of reach. */
export type Reach = Readonly<Record<Band, number | null>>;
const reach = (close: number | null, short: number | null, medium: number | null, long: number | null): Reach => ({ engaged: close, close, short, medium, long });
/** Push, Pull, grip and a thrown object: full at close and short, -2 at medium, not at long (brief C). */
export const REACH_PUSH = reach(0, 0, -2, null);
/** Choke, lightning, mind tricks: close and short only (brief C). */
export const REACH_NEAR = reach(0, 0, null, null);
/** The saber throw: full to short, -2 at medium (brief C). */
export const REACH_SABER_THROW = reach(0, 0, -2, null);
/** Everything at any band (a recall, one's own shield). */
export const REACH_ANY = reach(0, 0, 0, 0);

/**
 * Area applications by reach and shape (brief C): a cone hits every foe in the bands named in front of the user (a flanking or rear foe
 * is missed); all round hits every foe in them whatever the side. Chain Lightning strikes its target (close or short) and jumps to every
 * foe within close of one already struck (foes in the same band or the next).
 */
export const AREA_SHAPE: Readonly<Record<string, { shape: 'cone' | 'allRound' | 'chain'; bands: readonly Band[] }>> = {
  forceWave: { shape: 'cone', bands: ['engaged', 'close'] },
  forceShockwave: { shape: 'cone', bands: ['engaged', 'close'] },
  forceBlast: { shape: 'cone', bands: ['engaged', 'close'] },
  forceWind: { shape: 'cone', bands: ['engaged', 'close'] },
  forceBellow: { shape: 'cone', bands: ['engaged', 'close'] },
  forceScream: { shape: 'cone', bands: ['engaged', 'close'] },
  forceBurst: { shape: 'allRound', bands: ['engaged', 'close'] },
  forceRepulse: { shape: 'allRound', bands: ['engaged', 'close'] },
  forceDestruction: { shape: 'cone', bands: ['engaged', 'close', 'short'] },
  chainLightning: { shape: 'chain', bands: ['engaged', 'close', 'short'] },
};

/**
 * Area knock-down (m9-playtest8b ruling, brief D): a wave's impact severity grows with the user's strength (the base technique's level):
 * severity 2 from strength 50, 3 from 80 (invented). The application's own severity (Repulse and Destruction 2) is the floor.
 */
export const AREA_SEVERITY_AT = [
  [80, 3],
  [50, 2],
] as const satisfies readonly (readonly [number, 1 | 2 | 3])[];

/**
 * Movement (brief B; invented): one band an exchange; Force Speed and Force Jump two, Jump also clearing difficult ground and onto a
 * height. A band step into or out of difficult ground takes two exchanges' movement. The Force load of a Speed or Jump move is the
 * ability's base load (health.config FORCE_BASE_LOAD).
 */
export const MOVE = { bands: 1, speedBands: 2, jumpBands: 2, difficultExchanges: 2 } as const;
export const MOVE_VIA = ['run', 'speed', 'jump'] as const;
export type MoveVia = (typeof MOVE_VIA)[number];
export const MOVE_KINDS = ['advance', 'retreat', 'hold'] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];

/** A strong Push (heavy or all-out effort) throws two bands, a Push one (brief B). */
export const PUSH_BANDS = { standard: 1, strong: 2 } as const;

/**
 * A foe a strong Push throws lands hard (m9-distances2, D-722; invented): knocked down (loses its next attack, as a wave's knock-down) and an
 * impact whose severity grows with the user's strength as a wave's (AREA_SEVERITY_AT over this floor); thrown into an obstacle in its path
 * (a wall, machinery, a ledge's edge: the tag's `obstacle`), one severity more, at most 3.
 */
export const HEAVY_PUSH_IMPACT = { severity: 1, obstacleExtra: 1 } as const;

/**
 * A thrown foe bowls into its group-mates (m9-distances3, D-723; Jared): up to `mates` of its group in its path (the band it stood in or
 * the next) are knocked down too, as a wave's knock-down, with an impact of `severity` (not the thrown foe's). One that resists the Push
 * (Force resistance, a barrier) stays up.
 */
export const HEAVY_PUSH_BOWL = { mates: 2, severity: 1 } as const;
