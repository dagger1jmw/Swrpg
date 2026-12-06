// Who of the canon rosters is present at a campaign date, and as what (npc-generation.md §5; D-155; date-agnostic since
// D-412). Pure. Years are BBY as positive numbers (a campaign year y < 0 is |y| BBY; ABY years are negative BBY here).
// Everything here is calculated from the figure's dated spans at the date asked: rank and role, side, status, location
// and age. A figure is present in a year when born by then, not dead before it (the death year itself counts: the
// figure lives part of it), not off the board by a status span, and old enough for the role held then.
import { CANON_NPCS, type CanonNpc } from '../data/canonNpcs';
import type { CanonSpan, RankSpan, StatusKind, StatusSpan } from '../data/canon/types';
import type { FactionId, NpcRole } from '../data/entities.config';
import { ROLE_MIN_AGE } from '../data/npcGen.config';
import { CANON_PLACEMENTS, type CanonPlacement } from '../data/canonPlacements';
import { FULL_LIFE_H } from '../data/ageing.config';
import { ARCHETYPE_CLASS, ELITE_TITLES, FORCE_MAX_H, ROLE_CLASS, SITH_ELITE_FACTIONS } from '../data/lifespan.config';
import { forceScore, lifespanH, type Lifestyle } from './lifespan';

/** A record past any natural life keeps this many Human-equivalent years past its end (Khem Val; as built, D-727). */
const PAST_RECORD_H = 30;
/**
 * The Force score of a canon Force user with no Force Control on any sheet (m9-lifespans; invented, near the generator's measured medians:
 * Padawans 24 at 16 and 42 at 30, Knights 39-48, Masters 48-54, acolytes 25-49): by the highest Force role on the record.
 */
const CANON_ROLE_FORCE: Readonly<Partial<Record<string, number>>> = { initiate: 10, padawan: 30, sithAcolyte: 35, darkJedi: 45, inquisitor: 45, jediKnight: 45, sithLord: 50, jediMaster: 55 };
import { humanEquivalentAge, SPECIES_BY_ID, speciesTableId } from '../data/species';

/** Campaign calendar year (negative = BBY) to BBY. */
export const toBby = (year: number): number => -year;

/** Whether a span covers `bby` (an open end runs to the figure's death, or on). */
export function spanCovers(s: CanonSpan, bby: number, deathBby?: number): boolean {
  return bby <= s.fromBby && bby >= (s.toBby ?? deathBby ?? -Infinity);
}

/**
 * The rank, role or office held at `bby`: the latest-starting span that covers it, and of two starting together the
 * shorter (an office inside a rank wins).
 */
export function canonRankAt(n: CanonNpc, bby: number): RankSpan | null {
  const len = (r: RankSpan) => r.fromBby - (r.toBby ?? n.deathBby ?? -Infinity);
  let best: RankSpan | null = null;
  for (const r of n.ranks) if (spanCovers(r, bby, n.deathBby) && (!best || r.fromBby < best.fromBby || (r.fromBby === best.fromBby && len(r) < len(best)))) best = r;
  return best;
}

/** The role at `bby`; before the first rank span (a child), 'civilian'. */
export function canonRoleAt(n: CanonNpc, bby: number): NpcRole {
  return canonRankAt(n, bby)?.role ?? 'civilian';
}

const JEDI_ROLES: readonly string[] = ['initiate', 'padawan', 'jediKnight', 'jediMaster'];
const DARK_ROLES: readonly string[] = ['sithLord', 'sithAcolyte', 'darkJedi', 'darkAcolyte', 'inquisitor'];
/**
 * When a figure who was a Jedi fell, BBY (Jared, D-503): its dated fall, else its first dark rank after a Jedi one. Null: no
 * Jedi before it, or no fall.
 */
export function canonFallBby(n: Pick<CanonNpc, 'ranks' | 'events'>): number | null {
  const jedi = n.ranks.filter((r) => JEDI_ROLES.includes(r.role)).map((r) => r.fromBby);
  if (!jedi.length) return null;
  const first = Math.max(...jedi);
  const fall = (n.events ?? []).filter((e) => e.kind === 'fall' && e.bby <= first).map((e) => e.bby);
  if (fall.length) return Math.max(...fall);
  const dark = n.ranks.filter((r) => DARK_ROLES.includes(r.role) && r.fromBby < first).map((r) => r.fromBby);
  return dark.length && !n.ranks.some((r) => DARK_ROLES.includes(r.role) && r.fromBby >= first) ? Math.max(...dark) : null;
}

/** The side served at `bby`: the rank span's, else the entry's. */
export function canonFactionAt(n: CanonNpc, bby: number): FactionId {
  return canonRankAt(n, bby)?.faction ?? n.faction;
}

/** How strongly a status keeps a figure off the board (the strongest covering span wins). */
const STATUS_WEIGHT: Readonly<Record<StatusKind, number>> = { imprisoned: 6, stasis: 5, captured: 4, missing: 3, offRecord: 2, exiled: 1, active: 0 };

/** The status at `bby` other than 'active' (the strongest covering span), or null. */
export function canonStatusAt(n: CanonNpc, bby: number): StatusSpan | null {
  let best: StatusSpan | null = null;
  for (const s of n.status ?? []) if (s.kind !== 'active' && spanCovers(s, bby, n.deathBby) && (!best || STATUS_WEIGHT[s.kind] > STATUS_WEIGHT[best.kind])) best = s;
  return best;
}



export function canonAgeAt(n: CanonNpc, bby: number): number {
  return n.birthBby - bby;
}

/** Years spent in stasis between birth and `bby` (a figure doesn't age or train in stasis; D-414). */
export function canonStasisYears(n: CanonNpc, bby: number): number {
  let years = 0;
  for (const s of n.status ?? []) {
    if (s.kind !== 'stasis') continue;
    const from = Math.min(s.fromBby, n.birthBby);
    const to = Math.max(s.toBby ?? bby, bby);
    if (to <= from) years += from - to;
  }
  return years;
}

/** The figure's lived age at `bby`: calendar age less the years in stasis. */
export function canonLivedAgeAt(n: CanonNpc, bby: number): number {
  return Math.max(0, canonAgeAt(n, bby) - canonStasisYears(n, bby));
}

const FORCE_ROLES: readonly string[] = ['initiate', 'padawan', 'jediKnight', 'jediMaster', 'darkJedi', 'sithAcolyte', 'sithLord'];

/** A canon Force user: a Jedi or Sith archetype, or a Force role held on the record. */
export function canonForceUser(n: CanonNpc): boolean {
  return /^(jedi|sith)/.test(n.archetype) || n.ranks.some((r) => FORCE_ROLES.includes(r.role));
}

/** The latest date on a figure's record (BBY, smallest): any dated end or start of a rank, status or place span, or a sheet. */
export function canonLastRecordBby(n: CanonNpc): number {
  let last = n.birthBby;
  for (const x of [...n.ranks, ...(n.status ?? []), ...(n.locations ?? [])]) last = Math.min(last, x.fromBby, x.toBby ?? Infinity);
  for (const a of n.anchors) last = Math.min(last, a.bby);
  return last;
}

/**
 * How a canon figure lives (m9-lifespans items 2-3), from the record: a Jedi rank at any time (a former Jedi raised in the Temple too,
 * or one trained as an adult: Luke) takes the Jedi lifestyle; a senator, a crime lord or an admiral is elite, and a Sith Lord of an
 * empire that keeps its Lords (SITH_ELITE_FACTIONS; m9-lifespans2 item 1, D-729); a smuggler, bounty hunter, criminal, Mandalorian or
 * one of the underworld is frontier; everyone else ordinary. A Sith Lord outside such an empire takes the class of the rest of the record.
 */
export function canonLifestyle(n: CanonNpc): Lifestyle {
  if (n.ranks.some((r) => JEDI_ROLES.includes(r.role))) return 'jedi';
  const imperialLord = (r: CanonNpc['ranks'][number]) => r.role === 'sithLord' && SITH_ELITE_FACTIONS.includes(r.faction ?? n.faction);
  if (ARCHETYPE_CLASS[n.archetype] === 'elite' || n.ranks.some((r) => imperialLord(r) || ROLE_CLASS[r.role] === 'elite' || ELITE_TITLES.test(r.title))) return 'elite';
  if (ARCHETYPE_CLASS[n.archetype] === 'frontier' || n.faction === 'underworld' || n.faction === 'mandalorians' || n.ranks.some((r) => ROLE_CLASS[r.role] === 'frontier')) return 'frontier';
  return 'ordinary';
}

/**
 * A canon figure's Force score by `bby` (m9-lifespans items 4-5): the highest on its sheets up to that date (only ever upward), else
 * its first sheet's; one with no Force Control on any sheet reads the generator's typical score for its highest Force role, or 0.
 */
export function canonForceScore(n: CanonNpc, bby: number = -Infinity): number {
  const sheets = n.anchors.filter((a) => a.levels['forceControl'] !== undefined);
  if (!sheets.length) return Math.max(0, ...n.ranks.map((r) => CANON_ROLE_FORCE[r.role] ?? 0));
  const by = sheets.filter((a) => a.bby >= bby);
  const pick = by.length ? by : [sheets.reduce((x, y) => (y.bby > x.bby ? y : x))];
  return Math.max(...pick.map((a) => forceScore(a.levels['forceControl']!, a.levels['meditation'])));
}

/** A canon figure's lifespan, Human-equivalent years (m9-lifespans): seeded by the canon id; a species whose lifespan holds the Force (Yoda's) reads the anchor. */
export function canonLifespanH(n: CanonNpc, bby: number = -Infinity): number {
  const species = SPECIES_BY_ID.get(speciesTableId(n.speciesId)) ?? SPECIES_BY_ID.get('human')!;
  return species.lifespanIncludesForce ? FULL_LIFE_H : lifespanH(n.canonId, canonLifestyle(n), canonForceScore(n, bby));
}

/**
 * Where a figure with no death on record stands against their own lifespan at `bby` (m9-lifespans item 6): null while alive. Inside the
 * lore window: never gone before the last date the record shows them alive, and gone from the first date it shows them only as a Force
 * spirit. A record that shows a life past any natural one (past FORCE_MAX_H, Human-equivalent: Khem Val, kept alive by other means) keeps
 * PAST_RECORD_H years past the record's end, as built; one merely past its own drawn lifespan is clamped to the record's end. Lived age
 * counts (stasis years do not age the body); droids never age; Vitiate's record still follows him.
 */
export function canonLifeEnd(n: CanonNpc, bby: number): 'forceSpirit' | 'oldAge' | null {
  if (n.deathBby !== undefined || n.speciesId === 'droid') return null;
  const last = canonLastRecordBby(n);
  if (bby >= last) return null;
  if (n.forceSpirit && bby <= n.forceSpirit.fromBby) return 'forceSpirit';
  const species = SPECIES_BY_ID.get(speciesTableId(n.speciesId)) ?? SPECIES_BY_ID.get('human')!;
  const life = canonLifespanH(n, bby);
  const atRecord = humanEquivalentAge(species, canonLivedAgeAt(n, last));
  const bound = atRecord > FORCE_MAX_H ? atRecord + PAST_RECORD_H : Math.max(life, atRecord);
  if (humanEquivalentAge(species, canonLivedAgeAt(n, bby)) <= bound) return null;
  return n.forceSpirit ? 'forceSpirit' : 'oldAge';
}

/**
 * A figure with no death on record is gone once past their own lifespan (m9-lifespans, D-728; was m9-npc-force3's fixed 100 / 130): the
 * lore stops following most figures long before they die, and an open death left them on the board for ever.
 */
export const pastLifeEnd = (n: CanonNpc, bby: number): boolean => canonLifeEnd(n, bby) !== null;

/**
 * How a figure with no death on record left, in the words the news reaches the player in (m9-lifespans item 6), or null: quietly, of old
 * age, off-screen (a Jedi's body given to the pyre); or, for a figure the lore shows as a Force spirit, by letting go and becoming one
 * with the Force, leaving no body.
 */
export function canonDepartureWords(n: CanonNpc, bby: number): string | null {
  const end = canonLifeEnd(n, bby);
  if (end === 'forceSpirit') return 'gone: let go and became one with the Force, leaving no body; seen since only as a Force spirit';
  if (end === 'oldAge') return canonLifestyle(n) === 'jedi' ? 'dead: died quietly of old age; the body was given to the pyre' : 'dead: died quietly of old age';
  return null;
}

export type Absence = 'unborn' | 'dead' | 'unavailable' | 'tooYoung';

/** Null when present; otherwise why not. */
export function canonAbsence(n: CanonNpc, bby: number): Absence | null {
  const off = canonOffBoard(n, bby);
  if (off === 'unborn' || off === 'dead') return off;
  if (off) return 'unavailable';
  // Present means present in a role: a child before their first rank span (or too young for it) is not. A rank date the
  // lore records beats the role's minimum age (Jared, 2026-11-25; D-512): only an estimated span is held to it.
  const rank = canonRankAt(n, bby);
  if (!rank || (rank.estimate && canonAgeAt(n, bby) < (ROLE_MIN_AGE[rank.role] ?? 0))) return 'tooYoung';
  return null;
}

export function canonPresentAt(bby: number, roster: readonly CanonNpc[] = CANON_NPCS): CanonNpc[] {
  return roster.filter((n) => canonAbsence(n, bby) === null);
}

// ---- Who is on the board (M7; D-400; from the spans since D-412) ----

/** Why a canon figure is off the board at a date. Children are on the board (as children), so 'tooYoung' is not here. */
export type OffBoard = 'unborn' | 'dead' | 'unavailable' | 'imprisoned';

/**
 * Null when the figure can be on the board in `bby`; otherwise why not: unborn, dead, imprisoned (a prison span), or
 * unavailable (in stasis, missing, captured, or off the record). An exiled figure stays on the board. A child is on the
 * board as a child.
 */
export function canonOffBoard(n: CanonNpc, bby: number): OffBoard | null {
  if (bby > n.birthBby) return 'unborn';
  if (n.deathBby !== undefined && bby < n.deathBby) return 'dead';
  if (n.deathBby === undefined && pastLifeEnd(n, bby)) return 'dead';
  const s = canonStatusAt(n, bby);
  if (!s || s.kind === 'exiled') return null;
  return s.kind === 'imprisoned' ? 'imprisoned' : 'unavailable';
}

const living = new WeakMap<CanonNpc, CanonNpc>();
/**
 * The figure without the death on record (D-467: the event that causes it diverged in this campaign, or the campaign's own
 * NPC has outlived it): whatever they held at their death they still hold.
 */
export function withoutDeath(n: CanonNpc): CanonNpc {
  if (n.deathBby === undefined) return n;
  const hit = living.get(n);
  if (hit) return hit;
  const { deathBby, deathSource: _s, ...rest } = n;
  const open = <T extends CanonSpan>(spans: readonly T[]): T[] => spans.map((x) => (x.toBby === deathBby ? { ...x, toBby: undefined } : x));
  const out: CanonNpc = { ...rest, ranks: open(n.ranks), ...(n.status ? { status: open(n.status) } : {}) };
  living.set(n, out);
  return out;
}

/** Where the lore holds a figure prisoner in `bby` (a location span marked imprisoned), or null. */
export function prisonOf(canonId: string, bby: number): CanonPlacement | null {
  return CANON_PLACEMENTS.find((p) => p.imprisoned && p.canonId === canonId && bby <= p.fromBby && bby >= p.toBby) ?? null;
}

/** The canon figures on the board at a date (bby), each entry once (the first era file wins, as in CANON_BY_ID). */
export function canonBoardAt(bby: number, roster: readonly CanonNpc[] = CANON_NPCS): CanonNpc[] {
  const seen = new Set<string>();
  return roster.filter((n) => {
    if (seen.has(n.canonId) || canonOffBoard(n, bby) !== null) return false;
    seen.add(n.canonId);
    return true;
  });
}
