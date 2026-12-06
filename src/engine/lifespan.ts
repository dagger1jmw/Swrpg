// Lifespans (m9-lifespans, D-728; spec/species.md §1): each character's lifespan from a seeded base curve, a class or Jedi term,
// the elite's medical tail and the Force bonus, in Human-equivalent years. Pure.
import {
  ARCHETYPE_CLASS,
  BASE_LIFESPAN,
  CLASS_TERM,
  FORCE_MAX_H,
  FORCE_SCORE,
  FORCE_TAIL,
  FORCE_TAIL_REACH,
  FORCE_TYPICAL,
  JEDI_TERM,
  MEDICAL_MAX_H,
  MEDICAL_TAIL,
  SITH_ELITE_FACTIONS,
  type LifeClass,
} from '../data/lifespan.config';
import { hashUnit } from './economy';
import { interp } from './interp';

/** A character's three seeded draws in [0, 1): the base curve, the medical tail, the Force tail. Fixed by the id. */
export interface LifeDraws {
  base: number;
  medical: number;
  force: number;
}
export const lifeDraws = (id: string): LifeDraws => ({ base: hashUnit(`${id}:life`), medical: hashUnit(`${id}:life:medical`), force: hashUnit(`${id}:life:force`) });

/** How a life is lived: a class (item 2), or the Jedi lifestyle in its place (item 3). */
export type Lifestyle = LifeClass | 'jedi';

/** The base curve at u (item 1): the triangle's inverse. */
export function baseLifespan(u: number): number {
  const { min, mode, max } = BASE_LIFESPAN;
  const cut = (mode - min) / (max - min);
  return u < cut ? min + Math.sqrt(u * (max - min) * (mode - min)) : max - Math.sqrt((1 - u) * (max - min) * (max - mode));
}

/** The Force score (item 4): 0.6 Force Control + 0.4 Meditation; one with no Meditation reads its Force Control. */
export const forceScore = (forceControl: number, meditation?: number): number =>
  FORCE_SCORE.forceControl * forceControl + FORCE_SCORE.meditation * (meditation ?? forceControl);

/** The Force bonus (item 4): the typical part plus the seeded tail, which opens past a score of about 60. */
export const forceBonus = (score: number, u: number): number => interp(FORCE_TYPICAL, score) + interp(FORCE_TAIL_REACH, score) * interp(FORCE_TAIL, u);

/** The parts of a lifespan, for reports and tests. */
export interface Lifespan {
  base: number;
  term: number;
  medical: number;
  force: number;
  /** The lifespan, Human-equivalent years. */
  h: number;
}

/**
 * A lifespan (items 1-4): base + class term (or the Jedi term) + the elite's medical tail + the Force bonus. A life without medicine
 * stops at FORCE_MAX_H (200), one with it at MEDICAL_MAX_H (300). Monotone in the Force score: training never shortens a life.
 */
export function lifespan(draws: LifeDraws, style: Lifestyle, score: number): Lifespan {
  const base = baseLifespan(draws.base);
  const term = style === 'jedi' ? JEDI_TERM : CLASS_TERM[style];
  const medical = style === 'elite' ? interp(MEDICAL_TAIL, draws.medical) : 0;
  const force = forceBonus(Math.max(0, score), draws.force);
  return { base, term, medical, force, h: Math.min(base + term + medical + force, medical > 0 ? MEDICAL_MAX_H : FORCE_MAX_H) };
}

export const lifespanH = (id: string, style: Lifestyle, score: number): number => lifespan(lifeDraws(id), style, score).h;

/**
 * Class by archetype (generated NPCs, a player with no start option); the Jedi path takes the Jedi lifestyle; a generated Sith Lord
 * serving an empire that keeps its Lords (SITH_ELITE_FACTIONS) is elite, as a canon one is; any other takes its background's class
 * (m9-lifespans2 item 1, D-729). `rank` and `faction`: generated NPCs only, whose rank is fixed; a player's rank changes, so the player
 * passes neither and takes the start option's class.
 */
export const lifestyleOf = (path: string, archetype: string, rank?: string, faction?: string): Lifestyle =>
  path === 'jedi' ? 'jedi' : path === 'sith' && rank === 'lord' && faction !== undefined && SITH_ELITE_FACTIONS.includes(faction) ? 'elite' : (ARCHETYPE_CLASS[archetype] ?? 'ordinary');
