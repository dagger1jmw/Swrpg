// Range bands in personal fights (m9-distances, D-721; spec/combat-scales.md section 9). Pure: each opponent sits in one band relative
// to the player (no NPC-to-NPC map); movement, reach, cover and terrain by band. A fighter with no band is engaged, so fights saved
// before bands, and every caller that never sets one, play exactly as before.
import { AREA_SHAPE, BANDS, BAND_TEXT, IN_MELEE_TEXT, MOVE, PUSH_BANDS, REACH_ANY, REACH_NEAR, REACH_PUSH, REACH_SABER_THROW, START_BAND, WEAPON_BANDS, type Band, type MoveKind, type MoveVia, type Reach } from '../data/bands.config';
import type { WeaponKind } from '../data/health.config';
import { TERRAIN_BY_ID, type TerrainTag } from '../data/terrain';
import { terrainFromWords, minionKindFromWords } from '../data/entityWords';
import { RANGED_WEAPONS } from '../data/weapons';
import type { Modifier } from './rolls';

/** Terrain tags by band (the fight's own tags, placed). */
export type BandTerrain = Partial<Record<Band, string[]>>;

/** What the band rules read from a fighter. */
export interface BandFighter {
  id: string;
  name: string;
  weapon: WeaponKind;
  band?: Band;
  flank?: boolean;
  knockedDown?: boolean;
  out: boolean;
  engagedElsewhere: boolean;
  minion: boolean;
  group?: string;
}

export const bandIndex = (b: Band): number => BANDS.indexOf(b);
export const bandAt = (i: number): Band => BANDS[Math.max(0, Math.min(BANDS.length - 1, i))]!;
/** A fighter's band; none set = engaged (every fight before bands). */
export const bandOf = (f: { band?: Band | undefined }): Band => f.band ?? 'engaged';
export const stepBand = (b: Band, d: number): Band => bandAt(bandIndex(b) + d);
const isRangedWeapon = (w: WeaponKind): boolean => RANGED_WEAPONS.includes(w);

/** The weapon's modifier at a band, or null when it cannot reach there (brief C). */
export const weaponBandMod = (w: WeaponKind, b: Band): number | null => WEAPON_BANDS[w][b];
/** Whether a fighter's weapon reaches a band. */
export const reachesBand = (w: WeaponKind, b: Band): boolean => weaponBandMod(w, b) !== null;
/** The roll term a weapon takes at a band ("medium range -2", "firing in melee -2"), or null. */
export function bandTerm(w: WeaponKind, b: Band): Modifier | null {
  const m = weaponBandMod(w, b);
  if (!m) return null;
  return { source: b === 'engaged' && isRangedWeapon(w) ? IN_MELEE_TEXT : BAND_TEXT[b], value: m };
}

// ---------------------------------------------------------------- terrain by band

/** The tags placed at a band. */
export const tagsAt = (t: BandTerrain | undefined, b: Band): TerrainTag[] => (t?.[b] ?? []).map((id) => TERRAIN_BY_ID.get(id)).filter((x): x is TerrainTag => !!x);
/** Cover at a band, unless broken (a throw or a blast, D-192 as amended by D-721). */
export const coverAt = (t: BandTerrain | undefined, broken: readonly Band[] | undefined, b: Band): boolean => !(broken ?? []).includes(b) && tagsAt(t, b).some((x) => x.cover);
/** The best position a band holds (high ground, a doorway: rolls section 5), 0 none. */
export const positionAt = (t: BandTerrain | undefined, b: Band): 0 | 1 | 2 => Math.max(0, ...tagsAt(t, b).map((x) => x.position ?? 0)) as 0 | 1 | 2;
/** A height a band holds (high ground, ledges, a catwalk): the position a foe standing there holds without a maneuver, and a Jump's goal. */
export const heightAt = (t: BandTerrain | undefined, b: Band): 0 | 1 | 2 => Math.max(0, ...tagsAt(t, b).filter((x) => !x.cover).map((x) => x.position ?? 0)) as 0 | 1 | 2;
export const difficultAt = (t: BandTerrain | undefined, b: Band): boolean => tagsAt(t, b).some((x) => x.difficult);
/**
 * The obstacle a foe thrown from one band to another strikes (m9-distances2, D-722): the first obstacle tag (a wall, machinery, a ledge's
 * edge) in a band past where it stood, up to where it lands; null for none. Its own band is where it stood, not its path.
 */
export function obstacleInPath(t: BandTerrain | undefined, from: Band, to: Band): TerrainTag | null {
  for (let i = bandIndex(from) + 1; i <= bandIndex(to); i++) {
    const hit = tagsAt(t, BANDS[i]!).find((x) => x.obstacle);
    if (hit) return hit;
  }
  return null;
}
/**
 * The group-mates a thrown foe bowls into (m9-distances3, D-723): up to `max` of its group, still in the fight, standing in its path: the
 * band it was thrown from or the next. Nearest the line of the throw first: the band it flies through, then beside where it stood (a
 * reading; bands have no sideways place), each in the group's order. None for a foe with no group.
 */
export function bowledMates<F extends BandFighter>(thrown: F, from: Band, foes: readonly F[], max: number): F[] {
  if (!thrown.group) return [];
  const mates = foes.filter((o) => o.id !== thrown.id && o.group === thrown.group && !o.out && !o.engagedElsewhere);
  const inPath = (b: Band): F[] => mates.filter((o) => bandOf(o) === b);
  const next = stepBand(from, 1);
  return [...(next !== from ? inPath(next) : []), ...inPath(from)].slice(0, max);
}
/** A slippery band's slip (the tag's hazard: the existing hazard rules), or null. */
export const slipAt = (t: BandTerrain | undefined, b: Band): TerrainTag | null => tagsAt(t, b).find((x) => x.positionAttempt !== undefined && x.positionAttempt < 0 && x.hazard) ?? null;

/** The bands a phrase names ("close", "across the hangar"); "across" alone, "everywhere" or "all round" names every band. */
const BAND_WORDS: readonly (readonly [Band | 'all', RegExp])[] = [
  ['all', /\b(?:across|everywhere|throughout|all (?:round|around|over)|every(?:where)?)\b(?! the)/i],
  ['engaged', /\bengaged\b|\bblade(?:'s)? reach\b|\bin melee\b|\bhand[- ]to[- ]hand\b|\bface[- ]to[- ]face\b|\bwithin reach\b/i],
  ['medium', /\bmedium\b|\bmid[- ]?range\b|\bacross the (?:hangar|bay|plaza|courtyard|square|field|yard)\b/i],
  ['long', /\blong(?: range)?\b|\bfar\b|\bdistant\b|\bin the distance\b|\bbeyond\b|\bsnipers?\b/i],
  ['short', /\bshort\b|\bacross the (?:room|chamber|hall|corridor|street|cantina|bar|deck)\b/i],
  ['close', /\bclose\b|\bnear(?:by)?\b|\ba few (?:steps|paces|metres|meters)\b|\barm'?s length\b|\bbeside\b/i],
];
function bandsIn(text: string): Band[] | null {
  for (const [b, re] of BAND_WORDS) if (re.test(text)) return b === 'all' ? [...BANDS] : [b];
  return null;
}

/**
 * Where each terrain tag lies (brief E): the narrator's setup words first ("crates close; a catwalk at medium; debris across"), else the
 * tag's own default (crates close, cover close and at short, a height at medium; terrain with no default lies across every band). Only
 * the fight's own tags are placed; a tag the words place keeps only the words' bands.
 */
export function placeTerrain(tags: readonly string[], setup?: string | null): BandTerrain {
  const placed = new Map<string, Set<Band>>();
  for (const clause of clauses(setup ?? '')) {
    const bands = bandsIn(clause);
    if (!bands) continue;
    // "Troopers at short in cover": the fight's cover lies at that band too.
    const words = clause.replace(/\bin cover\b/i, ' cover ');
    const id = terrainFromWords(stripBandWords(words));
    if (id && tags.includes(id)) for (const b of bands) (placed.get(id) ?? placed.set(id, new Set()).get(id)!).add(b);
    if (/\bin cover\b|\bbehind cover\b/i.test(clause)) for (const t of tags) if (TERRAIN_BY_ID.get(t)?.cover) for (const b of bands) (placed.get(t) ?? placed.set(t, new Set()).get(t)!).add(b);
  }
  const out: Record<string, string[]> = {};
  for (const t of tags) {
    const def = TERRAIN_BY_ID.get(t);
    if (!def) continue;
    const bands = placed.get(t) ? [...placed.get(t)!] : (def.bands ?? BANDS);
    for (const b of bands) (out[b] ??= []).push(t);
  }
  return out as BandTerrain;
}

const clauses = (text: string): string[] => text.split(/[;.\n]|,(?![^(]*\))| and (?=[a-z])/i).map((x) => x.trim()).filter(Boolean);
const stripBandWords = (text: string): string => BAND_WORDS.reduce((t, [, re]) => t.replace(new RegExp(re.source, 'gi'), ' '), text);

/**
 * The narrator's setup for the opponents (brief G): each clause that names a band and an opponent (by name, first name or its group's
 * kind words) places that opponent or group; "behind", "flank" or "rear" marks a flanking foe (a raised barrier faces one way).
 */
export function setupBands(setup: string | null | undefined, opponents: readonly { id: string; name: string; kind: string | null }[]): { bands: Record<string, Band>; flank: Set<string>; rear: Set<string> } {
  const bands: Record<string, Band> = {};
  const flank = new Set<string>();
  // Behind the player (m9-padawan-solo part 2, D-740): a flanker too, whose fire counts triple against the blade.
  const rear = new Set<string>();
  const all = clauses(setup ?? '');
  const names = (clause: string): boolean => opponents.some((o) => nameWords(o.name).some((w) => clause.toLowerCase().includes(w))) || minionKindFromWords(clause) !== null;
  for (const [k, clause] of all.entries()) {
    // "Vexis behind you, close": a band in the next clause, when that clause names nobody, belongs to this one.
    const next = all[k + 1];
    const b = bandsIn(clause) ?? (next && !names(next) ? bandsIn(next) : null);
    const lower = clause.toLowerCase();
    const flanking = /\bbehind (?:you|me|him|her|them)\b|\bflank(?:ing|s)?\b|\brear\b|\bfrom behind\b/i.test(clause);
    const behind = /\bbehind (?:you|me|him|her|them)\b|\brear\b|\bfrom behind\b/i.test(clause);
    const kind = minionKindFromWords(clause);
    const hit = opponents.filter((o) => (o.kind !== null && (o.kind === kind || lower.includes(o.name.toLowerCase().replace(/\s+\d+$/, '')))) || nameWords(o.name).some((w) => new RegExp(`\\b${escapeRe(w)}\\b`).test(lower)));
    for (const o of hit) {
      if (b && b.length === 1) bands[o.id] = b[0]!;
      if (flanking) flank.add(o.id);
      if (behind) rear.add(o.id);
    }
  }
  return { bands, flank, rear };
}
/** The words of a name that pick out its bearer: the whole name, and each word of 4+ letters that is not a title. */
const TITLES = new Set(['darth', 'master', 'lord', 'lady', 'knight', 'captain', 'commander', 'general', 'admiral', 'sergeant', 'lieutenant', 'padawan', 'jedi', 'sith']);
const nameWords = (name: string): string[] => [name.toLowerCase(), ...name.toLowerCase().split(/\s+/).filter((w) => w.length >= 4 && !TITLES.has(w) && !/^\d+$/.test(w))];
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The starting band of each opponent (brief G): the setup's, else a duel's close, a squad's short, an ambush's. */
export function startingBand(o: { minion: boolean }, x: { surprise: 'A' | 'B' | null; placed?: Band }): Band {
  if (x.placed) return x.placed;
  if (x.surprise === 'B') return START_BAND.ambushedBy;
  if (x.surprise === 'A') return START_BAND.ambushing;
  return o.minion ? START_BAND.squad : START_BAND.duel;
}

// ---------------------------------------------------------------- Force reach

/** A Force action's reach by band (brief C). */
export function forceReach(kind: string, appId?: string): Reach {
  if (appId && AREA_SHAPE[appId]) {
    const a = AREA_SHAPE[appId]!;
    const r = Object.fromEntries(BANDS.map((b) => [b, a.bands.includes(b) ? 0 : null])) as Record<Band, number | null>;
    return r;
  }
  if (appId === 'forceCrush' || appId === 'forceWound') return REACH_PUSH;
  switch (kind) {
    case 'push':
    case 'pull':
    case 'throw':
    case 'holdBack':
      return REACH_PUSH;
    case 'choke':
    case 'lightning':
    case 'mindTrick':
    case 'trap':
      return REACH_NEAR;
    case 'saberThrow':
      return REACH_SABER_THROW;
    default:
      return REACH_ANY;
  }
}
/** The Force action's modifier at a band ("medium range -2"), or null out of reach. */
export const forceBandMod = (kind: string, appId: string | undefined, b: Band): number | null => forceReach(kind, appId)[b];
/** Why a Force action cannot reach its target, or null (the step is dropped with this reason, no roll). */
export function forceReachWhy(kind: string, appId: string | undefined, target: { name: string; band?: Band }, label: string): string | null {
  const b = bandOf(target);
  if (forceBandMod(kind, appId, b) !== null) return null;
  const r = forceReach(kind, appId);
  const can = BANDS.filter((x) => r[x] !== null && x !== 'engaged').map((x) => BAND_TEXT[x]);
  return `out of reach: ${target.name} is at ${BAND_TEXT[b]}; ${label} reaches ${can.length ? can.join(' and ') : 'only blade reach'}`;
}

/**
 * The foes an area application reaches (brief C): a cone, every foe in its bands in front (not flanking); all round, every foe in its
 * bands; a chain, its target (close or short) and every foe within close of one already struck (the same band or the next). Ordered
 * with the target first. Foes out of the fight, fighting an ally or knocked down still count as bodies in the way: only out and elsewhere
 * are left out.
 */
export function areaFoes<F extends BandFighter>(appId: string, target: F, foes: readonly F[]): F[] {
  const a = AREA_SHAPE[appId];
  const live = foes.filter((f) => !f.out && !f.engagedElsewhere);
  if (!a) return live;
  const inBands = (f: F): boolean => a.bands.includes(bandOf(f));
  if (a.shape === 'chain') {
    if (!inBands(target)) return [];
    const hit: F[] = [target];
    let grew = true;
    while (grew) {
      grew = false;
      for (const f of live) if (!hit.some((h) => h.id === f.id) && hit.some((h) => Math.abs(bandIndex(bandOf(h)) - bandIndex(bandOf(f))) <= 1)) {
        hit.push(f);
        grew = true;
      }
    }
    return hit;
  }
  const inArea = live.filter((f) => inBands(f) && (a.shape === 'allRound' || !f.flank));
  return [...inArea.filter((f) => f.id === target.id), ...inArea.filter((f) => f.id !== target.id)];
}

/** How far a Push throws (brief B): a strong Push (heavy or all-out effort) two bands. */
export const pushBands = (effort: string): number => (effort === 'heavy' || effort === 'allOut' ? PUSH_BANDS.strong : PUSH_BANDS.standard);

// ---------------------------------------------------------------- movement

/** The player's movement for an exchange: an explicit move, or auto (close on a target out of reach; hold otherwise). */
export interface PlayerMove {
  kind: MoveKind | 'auto';
  via?: MoveVia;
  /** A Jump onto a height (a catwalk, a ledge): the position it holds, taken within the jump's reach. */
  onto?: boolean;
}

/** One fighter's step this exchange, as the movement phase decided it. */
export interface BandStep {
  id: string;
  from: Band;
  to: Band;
  /** Half-way through difficult ground: no band change yet. */
  picking?: boolean;
  /** Crossed slippery ground: roll the tag's hazard (the existing hazard rules). */
  slip?: TerrainTag;
}

/**
 * The movement phase at the start of an exchange (brief B). NPCs: melee foes close one band (two exchanges a band through difficult
 * ground, except the last step from close into blade reach); shooters hold, closing only when out of their weapon's reach; a knocked-down foe does not move. The player: `auto` closes one
 * band toward the target when nobody is engaged and the player's weapon cannot reach it (a shooter only when out of range); advance
 * moves toward the target's group (into blade reach, only the target: the rest of the group stop a few steps off, at close); retreat
 * moves away from everyone (from blade reach, every engaged melee foe would strike: the caller gives the first a free strike). Force
 * Speed and Jump cover two bands; Jump clears difficult ground. Returns each fighter's new band (opponents by id) and the steps taken.
 */
export function moveBands<F extends BandFighter>(
  player: { weapon: WeaponKind; moveLeft?: number },
  opponents: readonly F[],
  targetId: string | null,
  move: PlayerMove,
  terrain: BandTerrain | undefined,
  progress: Readonly<Record<string, number>>,
): { bands: Record<string, Band>; steps: BandStep[]; progress: Record<string, number>; freeStrikeBy: string | null; playerMoved: boolean } {
  const bands: Record<string, Band> = Object.fromEntries(opponents.map((o) => [o.id, bandOf(o)]));
  const next: Record<string, number> = { ...progress };
  const steps: BandStep[] = [];
  const live = opponents.filter((o) => !o.out && !o.engagedElsewhere);
  const target = live.find((o) => o.id === targetId) ?? live[0] ?? null;
  let freeStrikeBy: string | null = null;
  let playerMoved = false;
  // A step of `by` bands for one mover through `crossed` bands (difficult ground: half speed unless a Jump; every exchange of picking a
  // way through counts toward the step).
  // The last step from close into blade reach is a few paces: one exchange whatever the ground (m9-distances2, D-722).
  const stepFor = (key: string, crossed: readonly Band[], by: number, jump: boolean, intoReach = false): number => {
    const hard = !jump && !intoReach && crossed.some((b) => difficultAt(terrain, b));
    if (!hard) {
      delete next[key];
      return by;
    }
    const done = (next[key] ?? 0) + 1;
    const need = MOVE.difficultExchanges;
    const bandsNow = Math.floor((done * by) / need);
    if (bandsNow < 1) {
      next[key] = done;
      return 0;
    }
    delete next[key];
    return Math.min(by, bandsNow);
  };
  // The player first.
  const engagedNow = live.some((o) => bands[o.id] === 'engaged' && !o.knockedDown);
  let kind = move.kind;
  if (kind === 'auto') {
    const tb = target ? bands[target.id]! : 'engaged';
    kind = target && !engagedNow && !reachesBand(player.weapon, tb) ? 'advance' : 'hold';
  }
  const pBands = move.via === 'speed' ? MOVE.speedBands : move.via === 'jump' ? MOVE.jumpBands : MOVE.bands;
  if (kind === 'advance' && target && bands[target.id] !== 'engaged') {
    const from = bands[target.id]!;
    const crossed = BANDS.slice(0, bandIndex(from) + 1);
    const by = stepFor('pc', crossed, pBands, move.via === 'jump', from === 'close');
    if (by > 0) {
      playerMoved = true;
      // The target's group comes nearer with it; into blade reach only the target, the rest a few steps off.
      for (const o of live.filter((x) => bands[x.id] === from)) bands[o.id] = o.id === target.id ? stepBand(from, -by) : bandAt(Math.max(1, bandIndex(from) - by));
      const slip = crossed.map((b) => slipAt(terrain, b)).find((x) => x);
      if (slip && move.via !== 'jump') steps.push({ id: 'pc', from, to: bands[target.id]!, slip });
      else steps.push({ id: 'pc', from, to: bands[target.id]! });
    } else steps.push({ id: 'pc', from, to: from, picking: true });
  } else if (kind === 'retreat') {
    const engagedMelee = live.filter((o) => bands[o.id] === 'engaged' && !o.knockedDown && !isRangedWeapon(o.weapon));
    const crossed = [...new Set(live.map((o) => bands[o.id]!))];
    const by = stepFor('pc', crossed, pBands, move.via === 'jump');
    if (by > 0) {
      playerMoved = true;
      if (engagedMelee.length) freeStrikeBy = engagedMelee[0]!.id;
      for (const o of live) bands[o.id] = stepBand(bands[o.id]!, by);
      const slip = crossed.map((b) => slipAt(terrain, b)).find((x) => x);
      steps.push({ id: 'pc', from: 'engaged', to: stepBand('engaged', by), ...(slip && move.via !== 'jump' ? { slip } : {}) });
    } else steps.push({ id: 'pc', from: 'engaged', to: 'engaged', picking: true });
  }
  // Then the opponents. A foe taking the free strike spends its exchange on it.
  for (const o of live) {
    if (o.knockedDown || o.id === freeStrikeBy) continue;
    const at = bands[o.id]!;
    if (at === 'engaged') continue;
    const wants = !reachesBand(o.weapon, at);
    if (!wants) continue;
    const by = stepFor(o.id, [at, stepBand(at, -1)], MOVE.bands, false, at === 'close');
    if (by <= 0) {
      steps.push({ id: o.id, from: at, to: at, picking: true });
      continue;
    }
    const to = stepBand(at, -by);
    const slip = slipAt(terrain, at) ?? slipAt(terrain, to) ?? undefined;
    steps.push({ id: o.id, from: at, to, ...(slip ? { slip } : {}) });
    bands[o.id] = to;
  }
  return { bands, steps, progress: next, freeStrikeBy, playerMoved };
}

// ---------------------------------------------------------------- words for the card and the narrator

/**
 * The foes by band in words (brief F): "2 Line troopers at short, in cover; Darth Vexis at close". Groups of the same kind at the same band
 * are counted; a flanking foe says so.
 */
export function bandsLine<F extends BandFighter>(opponents: readonly F[], cover: (o: F) => boolean): string {
  const live = opponents.filter((o) => !o.out && !o.engagedElsewhere && o.band !== undefined);
  const parts: string[] = [];
  const seen = new Set<string>();
  const kindOf = (o: F): string => o.name.replace(/\s+\d+$/, '');
  const plural = (w: string): string => (/s$/i.test(w) ? w : `${w}s`);
  for (const o of live) {
    if (seen.has(o.id)) continue;
    const b = bandOf(o);
    const same = o.minion ? live.filter((x) => x.minion && bandOf(x) === b && kindOf(x) === kindOf(o) && !!x.flank === !!o.flank && cover(x) === cover(o)) : [o];
    for (const x of same) seen.add(x.id);
    const who = same.length > 1 ? `${same.length} ${plural(kindOf(o))}` : o.name;
    const extra = [cover(o) ? 'in cover' : null, o.flank ? 'on the flank' : null, o.knockedDown ? 'knocked down' : null].filter(Boolean);
    parts.push(`${who} ${b === 'engaged' ? 'engaged (blade reach)' : `at ${BAND_TEXT[b]}`}${extra.length ? `, ${extra.join(', ')}` : ''}`);
  }
  return parts.join('; ');
}

/** The terrain by band in words: "close: crates and containers; short: cover; every band: debris". */
export function terrainLine(t: BandTerrain | undefined, broken?: readonly Band[]): string {
  if (!t) return '';
  const everywhere = new Set<string>(BANDS.every((b) => (t[b] ?? []).length) ? (t.engaged ?? []).filter((id) => BANDS.every((b) => (t[b] ?? []).includes(id))) : []);
  const parts: string[] = [];
  if (everywhere.size) parts.push(`every band: ${[...everywhere].map((id) => TERRAIN_BY_ID.get(id)?.label ?? id).join(', ')}`);
  for (const b of BANDS) {
    const here = (t[b] ?? []).filter((id) => !everywhere.has(id));
    if (here.length) parts.push(`${BAND_TEXT[b]}: ${here.map((id) => `${TERRAIN_BY_ID.get(id)?.label ?? id}${TERRAIN_BY_ID.get(id)?.cover && (broken ?? []).includes(b) ? ' (broken)' : ''}`).join(', ')}`);
  }
  return parts.join('; ');
}
