// Registered terrain tags for combatStarted (architecture §3; rolls §5; Jared, D-143). The AI picks tags from
// this list; the engine owns every effect. Tags may also hold throwable objects for Force throws in sequences,
// each with a size class (Force load and hazard damage) and a per-fight supply seeded from the tag.
import type { HazardType } from './health.config';
import type { MatchupSituation } from './formMatchups';
import type { Band } from './bands.config';
import type { CoverWeight } from './mundane.config';

export const OBJECT_SIZES = ['small', 'medium', 'large'] as const;
export type ObjectSize = (typeof OBJECT_SIZES)[number];
/** Force throw by size: base Force load (before effort and mastery) and hazard severity of the hit. */
export const OBJECT_SIZE_RULES: Record<ObjectSize, { forceLoad: number; hazard: HazardType; severity: 1 | 2 | 3 }> = {
  small: { forceLoad: 0.1, hazard: 'impact', severity: 1 },
  medium: { forceLoad: 0.25, hazard: 'impact', severity: 2 },
  large: { forceLoad: 0.5, hazard: 'impact', severity: 3 },
};

export interface TerrainTag {
  id: string;
  label: string;
  /** Matchup situation this terrain creates (confined, open terrain, zero gravity). */
  situation?: MatchupSituation;
  /** Both sides' footing (rolls §5: unstable footing -1). */
  footing?: number;
  /**
   * Accident per bout (per 10 exchanges in a real fight): chance and severity (Jared, D-143, D-144). note: what
   * happens, for the narration; minorOnly: the wound stays in the minor band (D-185).
   */
  hazard?: { chance: number; severity: 1 | 2 | 3; type: HazardType; note?: string; minorOnly?: boolean };
  /** Position available to take with a maneuver: +1 held, +2 decisive (rolls §5). */
  position?: 1 | 2;
  /** Throwable objects: size and the supply range per fight. */
  objects?: { size: ObjectSize; supply: readonly [number, number] };
  /** Modifier to take-position attempts (the position maneuver's margin): slippery ground -1 (Jared, D-184). */
  positionAttempt?: number;
  /** Ranged fighters here are behind cover: it blocks lightning and thrown objects (D-192). */
  cover?: boolean;
  /**
   * The cover's weight against a Push, by the objects' size (m9-mandalorian-kit 1, D-738; data/mundane.config COVER_PUSH): light, heavy or
   * rooted. Cover with none set is heavy.
   */
  coverWeight?: CoverWeight;
  /** A Force-null bubble (ysalamiri, D-192): no Force use works. */
  forceNegation?: boolean;
  /** Difficult ground (m9-distances, D-721): a band step into or out of it takes two exchanges' movement (debris, ice, rubble). */
  difficult?: boolean;
  /**
   * Where the tag lies when the narrator does not place it (m9-distances, D-721; invented): crates close, cover close and at short, a height
   * at medium, debris and rough ground across every band. Absent = every band (the whole place).
   */
  bands?: readonly Band[];
  /**
   * Something a thrown foe strikes (m9-distances2, D-722; invented): walls in a confined space, machinery, crates, cover, a ledge's or a
   * platform's edge. A foe a heavy Push throws into a band holding one takes an impact one severity worse.
   */
  obstacle?: boolean;
}

export const TERRAIN_TAGS: readonly TerrainTag[] = [
  // About 1 in 200 bouts a minor injury even on good ground (Jared, D-144, D-185).
  { id: 'flatFloor', label: 'flat floor', hazard: { chance: 0.005, severity: 1, type: 'fall', note: 'turns an ankle, pulls a muscle or takes a bruise', minorOnly: true } },
  { id: 'confined', label: 'confined space', situation: 'confined', obstacle: true },
  { id: 'open', label: 'open ground', situation: 'openTerrain' },
  { id: 'unevenGround', label: 'uneven ground', footing: -1, hazard: { chance: 0.03, severity: 1, type: 'fall' }, difficult: true },
  { id: 'slippery', label: 'slippery surface', footing: -1, hazard: { chance: 0.05, severity: 1, type: 'fall' }, positionAttempt: -1, difficult: true },
  { id: 'ledge', label: 'ledges and drops', position: 2, hazard: { chance: 0.04, severity: 2, type: 'fall' }, bands: ['medium'], obstacle: true },
  { id: 'floatingPlatforms', label: 'floating platforms', footing: -1, position: 2, hazard: { chance: 0.06, severity: 3, type: 'fall' }, bands: ['short', 'medium'], obstacle: true },
  { id: 'highGround', label: 'high ground', position: 2, bands: ['medium'] },
  { id: 'cover', label: 'cover', position: 1, cover: true, coverWeight: 'heavy', bands: ['close', 'short'], obstacle: true },
  { id: 'zeroGravity', label: 'zero gravity', situation: 'zeroGravity', footing: -1 },
  { id: 'looseRock', label: 'loose rock', objects: { size: 'small', supply: [3, 6] }, hazard: { chance: 0.02, severity: 1, type: 'fall' }, difficult: true },
  { id: 'debris', label: 'debris', objects: { size: 'medium', supply: [2, 4] }, difficult: true },
  /** Forests, jungles, swamps (Jared, D-180 follow-up): logs and heavy branches to throw; supply like debris. */
  /** Ice fields, glaciers, Ilum's caves, Hoth (Jared, D-184): chunks of ice to throw. */
  { id: 'iceChunks', label: 'chunks of ice', objects: { size: 'medium', supply: [2, 5] }, difficult: true },
  { id: 'fallenTimber', label: 'fallen branches and logs', objects: { size: 'medium', supply: [2, 4] }, difficult: true },
  { id: 'crates', label: 'crates and containers', objects: { size: 'medium', supply: [2, 5] }, position: 1, cover: true, coverWeight: 'light', bands: ['close'], obstacle: true },
  // Cover by weight (m9-mandalorian-kit 1, D-738; invented placement as the cover tag's): light (small crates, barrels, loose debris), heavy
  // (large crates, stacked cargo, consoles), rooted (shipping containers, walls, pillars, bolted machinery, vehicles).
  { id: 'lightCover', label: 'light cover (barrels, small crates)', objects: { size: 'small', supply: [2, 5] }, position: 1, cover: true, coverWeight: 'light', bands: ['close', 'short'], obstacle: true },
  { id: 'heavyCover', label: 'heavy cover (large crates, stacked cargo, consoles)', position: 1, cover: true, coverWeight: 'heavy', bands: ['close', 'short'], obstacle: true },
  { id: 'rootedCover', label: 'rooted cover (containers, pillars, walls, vehicles)', position: 1, cover: true, coverWeight: 'rooted', bands: ['close', 'short'], obstacle: true },
  { id: 'machinery', label: 'heavy machinery', objects: { size: 'large', supply: [1, 2] }, bands: ['close', 'short'], obstacle: true },
  /** Furniture and fittings in a building, a room, a station or a ship (m9-playtest8 item 3, D-719): chairs, benches, tables. Invented. */
  { id: 'furniture', label: 'furniture and fittings', objects: { size: 'medium', supply: [2, 4] }, bands: ['engaged', 'close', 'short'] },
  /** Ysalamiri in the area (D-192; Characters_14, Thrawn): a bubble where the Force cannot be used. */
  { id: 'ysalamiri', label: 'ysalamiri (a Force-null bubble)', forceNegation: true },
  { id: 'fire', label: 'fire', hazard: { chance: 0.03, severity: 2, type: 'fire' } },
];

export const TERRAIN_IDS: readonly string[] = TERRAIN_TAGS.map((t) => t.id);

/**
 * The throwables a place has when the fight's terrain names none (m9-playtest8 item 3, D-719: Force throw always said "nothing left to
 * throw here", since a fight the player starts has no terrain tags): furniture indoors, crates in a city's streets, loose rock outdoors.
 * Objects only: the tag's hazards and footing come only from the fight's own terrain tags.
 */
export const PLACE_OBJECTS: Readonly<Record<string, string>> = {
  building: 'furniture',
  room: 'furniture',
  station: 'furniture',
  ship: 'furniture',
  city: 'crates',
  district: 'crates',
  wilderness: 'looseRock',
  planet: 'looseRock',
  moon: 'looseRock',
  other: 'looseRock',
};
export const TERRAIN_BY_ID: ReadonlyMap<string, TerrainTag> = new Map(TERRAIN_TAGS.map((t) => [t.id, t]));
