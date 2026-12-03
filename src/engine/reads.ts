// Reads and lasting familiarity (Jared, 2 Dec 2026, m9-adaptation C and D). Pure.
//
// A read is one fighter's measure of an opponent's Form or style, kept on the reader as an exchange count per key
// `${opponentId}|${style}`: it grows each exchange the reader faces that style (faster with Force Sense or Tactics), fades by one
// exchange for every other style of the same opponent each exchange (the opponent switched), and halves at a new bout of a spar.
// It never falls below the floor lasting familiarity set at the start of the fight. The bonus is count / READ.perPoint, capped.
import { FAMILIARITY, FAMILIARITY_WORDS, READ } from '../data/adaptation.config';
import { SKILL_BY_ID } from '../data/skills';
import type { Modifier } from './rolls';

/** The fighter fields reads use (a Fighter has them all). */
export interface Reader {
  id: string;
  name: string;
  form: string | null;
  skillId: string;
  style?: { id: string } | undefined;
  minion: boolean;
  forceSense: number;
  tactics?: number;
  reads?: Readonly<Record<string, number>>;
  readFloor?: Readonly<Record<string, number>>;
  faced?: Readonly<Record<string, number>>;
}

/** The Form or style a fighter shows: the lightsaber form, else the melee style, else the fighting skill. */
export const styleKey = (f: Pick<Reader, 'form' | 'style' | 'skillId'>): string => f.form ?? f.style?.id ?? f.skillId;
export const readKey = (oppId: string, style: string): string => `${oppId}|${style}`;
/** A style in words ("Shii-Cho", "Teräs Käsi"). */
export const styleName = (style: string): string => SKILL_BY_ID.get(style)?.name ?? style;

/** Whether two fighters read each other: duelists only (minions are mass, not duelists). */
export const reads = (f: Pick<Reader, 'minion'>, opp: Pick<Reader, 'minion'>): boolean => !f.minion && !opp.minion;

/** Exchanges' worth of read per exchange faced: Force Sense or Tactics speeds it. */
export const readSpeed = (f: Pick<Reader, 'forceSense' | 'tactics'>): number => 1 + (READ.speedPer100 * Math.max(0, f.forceSense, f.tactics ?? 0)) / 100;

/** The read bonus from a count (smooth, capped). */
export const readBonusOf = (count: number): number => Math.min(READ.cap, Math.max(0, count) / READ.perPoint);

/** The reader's bonus against the opponent's current style. */
export function readBonus(f: Reader, opp: Reader): number {
  if (!reads(f, opp)) return 0;
  return readBonusOf(f.reads?.[readKey(opp.id, styleKey(opp))] ?? 0);
}

/** The roll modifier for a read, named ("read Joran's Shii-Cho"), or none. */
export function readModifier(f: Reader, opp: Reader): Modifier | null {
  const v = Math.round(readBonus(f, opp) * 100) / 100;
  return v > 0 ? { source: `read ${opp.name}'s ${styleName(styleKey(opp))}`, value: v } : null;
}

/**
 * One exchange faced (C6, C7): the read on the opponent's current style grows by the reader's speed (held at the cap's count);
 * every other style of that opponent fades by one exchange, never below its floor. The raw count of exchanges faced grows by one.
 */
export function growRead<T extends Reader>(f: T, opp: Reader): T {
  if (!reads(f, opp)) return f;
  const key = readKey(opp.id, styleKey(opp));
  const prefix = `${opp.id}|`;
  const next: Record<string, number> = {};
  for (const [k, n] of Object.entries(f.reads ?? {})) next[k] = k.startsWith(prefix) && k !== key ? Math.max(f.readFloor?.[k] ?? 0, n - 1) : n;
  next[key] = Math.min(READ.cap * READ.perPoint, (next[key] ?? 0) + readSpeed(f));
  return { ...f, reads: next, faced: { ...(f.faced ?? {}), [key]: (f.faced?.[key] ?? 0) + 1 } };
}

/** A new bout of a spar (C7): every read halves, never below its floor. */
export function halveReads<T extends Reader>(f: T): T {
  if (!f.reads) return f;
  return { ...f, reads: Object.fromEntries(Object.entries(f.reads).map(([k, n]) => [k, Math.max(f.readFloor?.[k] ?? 0, n / 2)])) };
}

// ---------------------------------------------------------------- lasting familiarity (D)

/** One style's lasting record: exchanges faced, as of a day. */
export interface FamiliarityEntry {
  n: number;
  day: number;
}

/** The exchanges a record holds on a day: halved every FAMILIARITY.halfLifeDays without meeting (D13). */
export const decayedExchanges = (e: FamiliarityEntry, day: number): number => e.n * 0.5 ** (Math.max(0, day - e.day) / FAMILIARITY.halfLifeDays);

/** The read lasting familiarity gives at the start of a fight (D11): smooth, slow, capped. */
export const familiarityBonus = (exchanges: number): number => FAMILIARITY.cap * (1 - Math.exp(-Math.max(0, exchanges) / FAMILIARITY.k));

/** A record with this fight's exchanges added (decayed to today first). */
export function addFamiliarity(rec: Readonly<Record<string, FamiliarityEntry>>, faced: Readonly<Record<string, number>>, day: number): Record<string, FamiliarityEntry> {
  const out: Record<string, FamiliarityEntry> = Object.fromEntries(Object.entries(rec).map(([k, e]) => [k, { n: decayedExchanges(e, day), day }]));
  for (const [style, n] of Object.entries(faced)) if (n > 0) out[style] = { n: (out[style]?.n ?? 0) + n, day };
  return out;
}

/**
 * The reader with its reads on an opponent set from lasting familiarity (D11, D12): every style already seen starts at its bonus
 * (and that is its floor for this fight); a style never seen starts at 0.
 */
export function seedReads<T extends Reader>(f: T, oppId: string, rec: Readonly<Record<string, FamiliarityEntry>> | undefined, day: number): T {
  if (!rec || f.minion) return f;
  const reads: Record<string, number> = { ...(f.reads ?? {}) };
  const floor: Record<string, number> = { ...(f.readFloor ?? {}) };
  for (const [style, e] of Object.entries(rec)) {
    const count = familiarityBonus(decayedExchanges(e, day)) * READ.perPoint;
    if (count <= 0) continue;
    const key = readKey(oppId, style);
    reads[key] = Math.max(reads[key] ?? 0, count);
    floor[key] = Math.max(floor[key] ?? 0, count);
  }
  return { ...f, reads, readFloor: floor };
}

/** A reader's exchanges faced against one opponent, by style (for the lasting record). */
export function facedAgainst(f: Pick<Reader, 'faced'>, oppId: string): Record<string, number> {
  const prefix = `${oppId}|`;
  return Object.fromEntries(Object.entries(f.faced ?? {}).filter(([k]) => k.startsWith(prefix)).map(([k, n]) => [k.slice(prefix.length), n]));
}

/** A familiarity bonus in words ("well", "a little"), or null below the lowest. */
export function familiarityWord(bonus: number): string | null {
  for (const [min, w] of FAMILIARITY_WORDS) if (bonus >= min) return w;
  return null;
}
