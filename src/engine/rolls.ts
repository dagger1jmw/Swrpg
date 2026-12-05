// Basic roll, checks and the roll card (rolls.md §1, §2, §7; D-34). Pure; randomness from the
// seeded RNG. There is no tier-gap bonus anywhere: 1 modifier point = 10 levels.
import {
  CHECK_RULES,
  CONTESTED_ONLY,
  DIFFICULTIES,
  DIFFICULTY_RATING,
  FAILURE_GRADES,
  SUCCESS_GRADES,
  type ActionType,
  type CheckGrade,
  type Difficulty,
} from '../data/checks.config';
import { rollD20, type RngState } from './rng';

export interface Modifier {
  source: string;
  value: number;
}

/** Inputs to the effective-level formula (rolls.md §1). */
export interface LevelInputs {
  level: number;
  woundPenalty: number;
  /** Lasting injuries' penalty on the skill, named apart from the wounds (m9-adaptation A1); absent = 0. */
  lasting?: number;
  rust: number;
  vitalitySpent: boolean;
  /** e(f_phys) from the progression spec §3; 1 = rested. */
  fatigueEfficiency: number;
}

export function effectiveLevel(i: LevelInputs): number {
  return (
    i.level *
    (1 - i.woundPenalty) *
    (1 - (i.lasting ?? 0)) *
    (1 - i.rust) *
    (i.vitalitySpent ? 0.9 : 1) *
    (1 - 0.25 * (1 - i.fatigueEfficiency))
  );
}

export const NATURAL_BONUS = 5;

export interface BasicRoll {
  d20: number;
  natural: 'nat20' | 'nat1' | null;
  naturalBonus: number;
  effectiveLevel: number;
  levelBonus: number;
  modifiers: Modifier[];
  total: number;
  /**
   * The level bonus term by term (m9-adaptation A1): the base level and each cut or gain folded into the effective level
   * (wounds, fatigue, rust, Spent, a style...), named. They sum to levelBonus. Absent on records from before m9-adaptation.
   */
  levelTerms?: Modifier[];
}

/** Total = d20 + effective level / 10 + modifiers; natural 20 +5, natural 1 -5. */
export function basicRoll(rng: RngState, effLevel: number, modifiers: readonly Modifier[], levelTerms?: readonly Modifier[]): [BasicRoll, RngState] {
  const [d20, next] = rollD20(rng);
  const natural = d20 === 20 ? 'nat20' : d20 === 1 ? 'nat1' : null;
  const naturalBonus = natural === 'nat20' ? NATURAL_BONUS : natural === 'nat1' ? -NATURAL_BONUS : 0;
  const levelBonus = effLevel / 10;
  const modSum = modifiers.reduce((a, m) => a + m.value, 0);
  return [
    {
      d20,
      natural,
      naturalBonus,
      effectiveLevel: effLevel,
      levelBonus,
      modifiers: [...modifiers],
      total: d20 + naturalBonus + levelBonus + modSum,
      levelTerms: levelTerms ? [...levelTerms] : [{ source: 'level', value: levelBonus }],
    },
    next,
  ];
}

/**
 * A level folded from factors, split into named terms (m9-adaptation A1): the base level / 10, then each factor's change in
 * turn (the level before it x (factor - 1) / 10), so the terms telescope to the final level / 10. Zero terms are left out.
 */
export function levelTermsOf(base: number, factors: readonly { source: string; factor: number }[], baseSource = 'level'): Modifier[] {
  const out: Modifier[] = [{ source: baseSource, value: base / 10 }];
  let cur = base;
  for (const f of factors) {
    const next = cur * f.factor;
    if (Math.abs(next - cur) > 1e-12) out.push({ source: f.source, value: (next - cur) / 10 });
    cur = next;
  }
  return out;
}

/** The terms of effectiveLevel (rolls.md §1), in its order: wounds, rust, Spent, fatigue. */
export function effectiveLevelTerms(i: LevelInputs): Modifier[] {
  return levelTermsOf(i.level, [
    { source: 'wounds', factor: 1 - i.woundPenalty },
    { source: 'lasting injuries', factor: 1 - (i.lasting ?? 0) },
    { source: 'rust', factor: 1 - i.rust },
    { source: 'Spent', factor: i.vitalitySpent ? 0.9 : 1 },
    { source: 'fatigue', factor: 1 - 0.25 * (1 - i.fatigueEfficiency) },
  ]);
}

/** Every term of a roll with its source (m9-adaptation A2): the die, the natural bonus, the level terms, the modifiers. They sum to the total. */
export function rollTerms(r: Pick<BasicRoll, 'd20' | 'naturalBonus' | 'levelBonus' | 'levelTerms' | 'modifiers'>): Modifier[] {
  return [
    { source: 'd20', value: r.d20 },
    ...(r.naturalBonus ? [{ source: r.naturalBonus > 0 ? 'natural 20' : 'natural 1', value: r.naturalBonus }] : []),
    ...(r.levelTerms ?? [{ source: 'level', value: r.levelBonus }]),
    ...r.modifiers,
  ];
}

/** A term in words: "+ level 2.5", "- fatigue 0.2" (one decimal; whole numbers bare). */
export function termText(m: Modifier, first = false): string {
  if (m.value === 0 && !first) return `± ${m.source} 0`;
  return `${m.value < 0 ? (first ? '-' : '- ') : first ? '' : '+ '}${m.source} ${termNumber(m.value)}`;
}

/** A roll line: every term with its source, then the total (m9-adaptation A1): "d20 9 + level 2.5 - fatigue 0.2 + aggressive stance 1 = 12.3". */
export function rollLine(r: Pick<BasicRoll, 'd20' | 'naturalBonus' | 'levelBonus' | 'levelTerms' | 'modifiers' | 'total'>, merge = false): string {
  const terms = rollTerms(r);
  const shown = shownTerms(merge ? mergeTerms(terms) : terms, r.total);
  const t = Math.round(r.total * 10) / 10;
  return `${shown.map((m, i) => termText(m, i === 0)).join(' ')} = ${Number.isInteger(t) ? t : t.toFixed(1)}`;
}

/**
 * The terms as shown, to one decimal, adding up to the total as shown (m9-playtest8b item 1): each term is rounded to a tenth,
 * then the tenths the rounding lost or gained go to the terms whose rounding moved them furthest (largest remainder), so the
 * line never reads 9.5 = 9.6. The total itself is the true total to a tenth.
 */
export function shownTerms(terms: readonly Modifier[], total: number): Modifier[] {
  const tenths = terms.map((m) => Math.round(m.value * 10));
  let drift = Math.round(total * 10) - tenths.reduce((a, b) => a + b, 0);
  const order = terms.map((m, i) => ({ i, rem: m.value * 10 - tenths[i]! })).filter((x) => Math.abs(x.rem) > 1e-9);
  // Short by tenths: raise the terms rounded down the most; over: lower the terms rounded up the most.
  order.sort((a, b) => (drift > 0 ? b.rem - a.rem : a.rem - b.rem));
  for (const x of order) {
    if (drift === 0) break;
    const step = drift > 0 ? 1 : -1;
    tenths[x.i]! += step;
    drift -= step;
  }
  return terms.map((m, i) => ({ source: m.source, value: tenths[i]! / 10 }));
}

/** The same source summed into one term, zero terms left out (a stance's attack and defense on a build-up roll, net 0). */
export function mergeTerms(terms: readonly Modifier[]): Modifier[] {
  const by = new Map<string, number[]>();
  for (const m of terms) by.set(m.source, [...(by.get(m.source) ?? []), m.value]);
  const out: Modifier[] = [];
  for (const [source, parts] of by) {
    const value = parts.reduce((a, b) => a + b, 0);
    const live = parts.filter((p) => Math.abs(p) > 1e-9);
    if (source === 'd20' || Math.abs(value) > 1e-9) out.push({ source, value });
    // A term that applies but cancels (m9-playtest8b item 1: an aggressive stance's +1 attack and -1 defense on a build-up
    // roll) is still shown, at 0 with its parts, so a stance the player chose never vanishes from the line.
    else if (live.length > 1) out.push({ source: `${source} (${live.map((p) => termNumber(p, true)).join(' and ')} cancel)`, value: 0 });
  }
  return out;
}

/** A term's number with its sign: "+1", "-0.5". */
const termNumber = (v: number, signed = false): string => {
  const a = Math.round(Math.abs(v) * 10) / 10;
  return `${signed ? (v < 0 ? '-' : '+') : ''}${Number.isInteger(a) ? a : a.toFixed(1)}`;
};

/** DC = 10 + difficulty rating / 10 (rating 40 -> 14; 80 -> 18). */
export function dcForRating(rating: number): number {
  return 10 + rating / 10;
}

export function gradeMargin(margin: number): CheckGrade {
  if (margin >= 0) {
    for (const [min, grade] of SUCCESS_GRADES) if (margin >= min) return grade;
    return 'narrow success';
  }
  for (const [min, grade] of FAILURE_GRADES) if (-margin >= min) return grade;
  return 'narrow failure';
}

/** The roll card (rolls.md §7): dice, bonuses, each modifier with its source, margin, outcome. */
export interface CheckCard extends BasicRoll {
  kind: 'check';
  label: string;
  skillId: string | null;
  difficulty: Difficulty;
  rating: number;
  dc: number;
  margin: number;
  success: boolean;
  grade: CheckGrade;
  notes: string[];
}

export interface CheckInput {
  label: string;
  skillId: string | null;
  levelInputs: LevelInputs;
  modifiers: readonly Modifier[];
  difficulty: Difficulty;
  notes?: readonly string[];
}

export function check(rng: RngState, input: CheckInput): [CheckCard, RngState] {
  return checkRating(rng, { ...input, rating: DIFFICULTY_RATING[input.difficulty] });
}

/** A check against any rating (a blockade's own, D-469); the card names the nearest difficulty. */
export function checkRating(rng: RngState, input: Omit<CheckInput, 'difficulty'> & { rating: number; difficulty?: Difficulty }): [CheckCard, RngState] {
  const eff = effectiveLevel(input.levelInputs);
  const [roll, next] = basicRoll(rng, eff, input.modifiers, effectiveLevelTerms(input.levelInputs));
  const { rating } = input;
  const nearest = [...DIFFICULTIES].sort((a, b) => Math.abs(DIFFICULTY_RATING[a] - rating) - Math.abs(DIFFICULTY_RATING[b] - rating))[0]!;
  const dc = dcForRating(rating);
  const margin = roll.total - dc;
  return [
    {
      ...roll,
      kind: 'check',
      label: input.label,
      skillId: input.skillId,
      difficulty: input.difficulty ?? nearest,
      rating,
      dc,
      margin,
      success: margin >= 0,
      grade: gradeMargin(margin),
      notes: [...(input.notes ?? [])],
    },
    next,
  ];
}

// ---- Engine-decided checks (D-37) ----

export function isCheckRequired(actionType: ActionType, targetCount: number, opts: { contested?: boolean; difficulty?: Difficulty } = {}): boolean {
  const rule = CHECK_RULES[actionType].required;
  if (!(rule === 'always' || (rule === 'withTargets' && targetCount > 0))) return false;
  // A5 (D-593): nothing to overcome, nothing to roll. Trivial never rolls; dialogue and investigate only when contested.
  if (opts.difficulty === 'trivial') return false;
  if (CONTESTED_ONLY.includes(actionType) && opts.contested !== true) return false;
  return true;
}

/** Clamps the AI's proposal to the action type's range; a missing proposal uses the default. */
export function clampDifficulty(
  actionType: ActionType,
  proposed: Difficulty | undefined,
): { difficulty: Difficulty; clampedFrom?: Difficulty } {
  const rule = CHECK_RULES[actionType];
  if (proposed === undefined) return { difficulty: rule.default };
  const idx = DIFFICULTIES.indexOf(proposed);
  const lo = DIFFICULTIES.indexOf(rule.min);
  const hi = DIFFICULTIES.indexOf(rule.max);
  const clamped = DIFFICULTIES[Math.min(hi, Math.max(lo, idx))] ?? rule.default;
  return clamped === proposed ? { difficulty: clamped } : { difficulty: clamped, clampedFrom: proposed };
}
