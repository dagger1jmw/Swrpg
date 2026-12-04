// Force technique math (m9-force-rework, D-709; spec/force-techniques.md). Pure: discipline levels from the core stats, the step a
// technique's practice hours reach, its strength, the conversion of an old ability level, the first-use penalty of an
// application, and the curriculum's split of the Order's Force block hours. No state, no DOM.
import {
  APPLICATION_BY_ID,
  DISCIPLINE_NAMES,
  DISCIPLINE_WEIGHTS,
  FIRST_USE,
  KNOWN_PRACTICE_MULT,
  SOURCE_MULT,
  STEP_FACTOR,
  STEP_HOURS_BASIC,
  STEP_NAMES,
  TECHNIQUE_BY_ID,
  TIER_HOURS_MULT,
  ABILITY_MAP,
  type ApplicationDef,
  type CoreForceStat,
  type CurriculumEntry,
  type CurriculumPhase,
  type Discipline,
  type Step,
  type TechniqueDef,
  type TechniqueSource,
  type TechniqueTier,
  DISCIPLINES,
} from '../data/forceTechniques';

/** A discipline's level: the weighted sum of its core stats (section A). */
export function disciplineLevel(d: Discipline, core: (stat: CoreForceStat) => number): number {
  let sum = 0;
  for (const [stat, w] of Object.entries(DISCIPLINE_WEIGHTS[d]) as [CoreForceStat, number][]) sum += w * Math.max(0, core(stat));
  return sum;
}

export function disciplineLevels(core: (stat: CoreForceStat) => number): Record<Discipline, number> {
  return Object.fromEntries(DISCIPLINES.map((d) => [d, disciplineLevel(d, core)])) as Record<Discipline, number>;
}

/** The hours at which each step starts for a tier, and where specialist tops out. */
export function stepHours(tier: TechniqueTier): { known: number; practised: number; mastered: number; specialistEnd: number } {
  const m = TIER_HOURS_MULT[tier];
  return { known: STEP_HOURS_BASIC.known * m, practised: STEP_HOURS_BASIC.practised * m, mastered: STEP_HOURS_BASIC.mastered * m, specialistEnd: (STEP_HOURS_BASIC.mastered + STEP_HOURS_BASIC.specialistSpan) * m };
}

export interface StepState {
  step: Step;
  /** The strength factor at these hours (specialist rises smoothly to its maximum). */
  factor: number;
  /** Progress toward the next step, 0-1 (1 at the specialist maximum). */
  progress: number;
  /** Hours where the next step starts (the specialist maximum for a specialist); null when topped out. */
  nextAt: number | null;
}

/** The step practice hours reach (section B). */
export function stepOf(hours: number, tier: TechniqueTier): StepState {
  const h = Math.max(0, hours);
  const b = stepHours(tier);
  const frac = (from: number, to: number): number => Math.min(1, Math.max(0, (h - from) / (to - from)));
  if (h < b.known) return { step: 'learning', factor: STEP_FACTOR.learning, progress: frac(0, b.known), nextAt: b.known };
  if (h < b.practised) return { step: 'known', factor: STEP_FACTOR.known, progress: frac(b.known, b.practised), nextAt: b.practised };
  if (h < b.mastered) return { step: 'practised', factor: STEP_FACTOR.practised, progress: frac(b.practised, b.mastered), nextAt: b.mastered };
  if (h <= b.mastered + 1e-9) return { step: 'mastered', factor: STEP_FACTOR.mastered, progress: 0, nextAt: b.specialistEnd };
  const p = frac(b.mastered, b.specialistEnd);
  // Heavy use past mastered: mastered stays the step name until the first hour beyond it, then specialist grows to 1.1.
  return { step: 'specialist', factor: STEP_FACTOR.mastered + (STEP_FACTOR.specialistMax - STEP_FACTOR.mastered) * p, progress: p, nextAt: p >= 1 ? null : b.specialistEnd };
}

/** A technique's strength: discipline level x step factor (section B), never under a converted save's floor while known. */
export function techniqueStrength(discipline: number, hours: number, tier: TechniqueTier, floor = 0): number {
  const st = stepOf(hours, tier);
  const v = discipline * st.factor;
  return st.step === 'learning' ? 0 : Math.max(v, floor);
}

/** The step factor's name and value as a roll names it ("practised 0.8"). */
export function stepTerm(hours: number, tier: TechniqueTier): string {
  const st = stepOf(hours, tier);
  return `${STEP_NAMES[st.step]} ${st.factor.toFixed(st.step === 'specialist' ? 2 : 1)}`;
}

/**
 * An old save's ability level as technique hours (section F): the step whose strength is closest to the old level, never lower.
 * Below mastered the steps are discrete (the lowest step at or above the old level); between mastered and the specialist maximum
 * the hours are set so the strength equals it; past the maximum the technique is a full specialist and keeps the old level as its
 * floor.
 */
export function convertOldLevel(oldLevel: number, discipline: number, tier: TechniqueTier): { hours: number; floor: number } {
  const b = stepHours(tier);
  if (oldLevel < 1) return { hours: 0, floor: 0 };
  for (const [hours, f] of [
    [b.known, STEP_FACTOR.known],
    [b.practised, STEP_FACTOR.practised],
    [b.mastered, STEP_FACTOR.mastered],
  ] as const) {
    if (discipline * f >= oldLevel - 1e-9) return { hours, floor: 0 };
  }
  const max = discipline * STEP_FACTOR.specialistMax;
  if (max >= oldLevel && discipline > 0) {
    const p = (oldLevel / discipline - STEP_FACTOR.mastered) / (STEP_FACTOR.specialistMax - STEP_FACTOR.mastered);
    // A hair past the exact point, so floating point never puts the strength under the old level.
    return { hours: Math.min(b.specialistEnd, b.mastered + p * (b.specialistEnd - b.mastered) + 1e-6), floor: 0 };
  }
  return { hours: b.specialistEnd, floor: oldLevel };
}

/** Practice hours a session gives, by its source (section B). */
export const sourceHours = (hours: number, source: TechniqueSource): number => Math.max(0, hours) * SOURCE_MULT[source];

/**
 * The rate practice hours count at (D-710): a teacher x1.0 always; a technique already known, practised without a teacher (alone or
 * from a holocron or text), x0.8; a new technique learned from a holocron or text x0.7, alone x0.3.
 */
export const practiceRate = (source: TechniqueSource, learning: boolean): number => (source === 'teacher' ? SOURCE_MULT.teacher : learning ? SOURCE_MULT[source] : KNOWN_PRACTICE_MULT);

/** Whether a technique may be started from this source (section B, D): self-discovery opens Basic techniques only; locks hold. */
export function sourceRefusal(t: TechniqueDef, source: TechniqueSource, ctx: { sithSource: boolean; tradition: string | null; teacherKnows: boolean }): string | null {
  if (source === 'self' && t.tier !== 'basic') return `${t.name} is ${t.tier}: it cannot be found alone (a teacher or a holocron or text is needed)`;
  switch (t.lock.kind) {
    case 'none':
      return null;
    case 'rare':
      return source === 'self' ? `${t.name} is rare: only someone who knows it, or a record of it, can teach it` : source === 'teacher' && !ctx.teacherKnows ? `the teacher does not know ${t.name}` : null;
    case 'sith':
      return ctx.sithSource ? null : `${t.name} is Sith sorcery: only Sith texts, holocrons or a Sith teacher hold it`;
    case 'tradition':
      return ctx.tradition === t.lock.tradition ? null : `${t.name} belongs to the ${t.lock.tradition}: only that tradition teaches it`;
    case 'forbidden':
      return source === 'self' ? `${t.name} is forbidden lore: it is never found alone` : null;
    case 'taughtOnly':
      return source === 'teacher' ? null : `${t.name} is learned only from a teacher`;
  }
}

/** The first-use penalty on an application's roll (section C): -2, fading smoothly to 0 over about 5 uses. */
export function firstUsePenalty(uses: number): number {
  const left = Math.max(0, 1 - Math.max(0, uses) / FIRST_USE.fadeUses);
  return left > 0 ? -FIRST_USE.penalty * left : 0;
}

/** Whether an application is open: its base known and the base's discipline at the threshold (section C). */
export function applicationOpen(a: ApplicationDef, discipline: number, baseHours: number): boolean {
  const b = TECHNIQUE_BY_ID.get(a.base);
  if (!b) return false;
  return stepOf(baseHours, b.tier).step !== 'learning' && discipline >= a.threshold - 1e-9;
}

/**
 * Whether an application keeps its first-use penalty at creation until first used in play (Jared, 3 Dec 2026; D-711, D-712): any
 * application that is rare, taught-only or a tradition's (a lock, or marked 'rare') for everyone; a dark-side application, a dark-side
 * use on people included (Choke, Crush, Wound, Mind Probe, Force Fear: darkOnPerson; Force Kill, Heart Stun, Force Corrupt, Mind
 * Control, Consume Essence: marked 'darkOnPerson', D-713), only for a character with no dark side history (m9-floors item 6: a Sith starts familiar with them).
 */
export function keepsFirstUse(a: ApplicationDef, darkHistory: boolean): boolean {
  if (a.lock || a.firstUseKept === 'rare') return true;
  return (a.side === 'dark' || a.darkOnPerson === true || a.firstUseKept === 'darkOnPerson') && !darkHistory;
}

/**
 * Seeded familiarity (D-711): a character created with years of practice knows the ordinary applications of its known bases.
 * Every open application (its base known, its discipline at the threshold) that does not keep its penalty starts at the fade-out
 * use count. Used at creation and in NPC generation alike; play adds uses from there.
 */
export function seededAppUses(hoursOf: (id: string) => number, disc: (d: Discipline) => number, darkHistory: boolean): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of APPLICATION_BY_ID.values()) {
    const b = TECHNIQUE_BY_ID.get(a.base);
    if (!b || keepsFirstUse(a, darkHistory)) continue;
    if (applicationOpen(a, disc(b.discipline), hoursOf(b.id))) out[a.id] = FIRST_USE.fadeUses;
  }
  return out;
}

/** An ability skill's level from technique hours and discipline levels (section F): its technique's strength, or its application's base strength once open. */
export function abilityLevelFrom(skill: string, hoursOf: (id: string) => number, disc: (d: Discipline) => number, floorOf: (id: string) => number = () => 0, appKnown: (id: string) => boolean = () => true): number {
  const m = ABILITY_MAP[skill];
  if (!m) return 0;
  if (m.kind === 'technique') {
    const t = TECHNIQUE_BY_ID.get(m.id)!;
    return techniqueStrength(disc(t.discipline), hoursOf(t.id), t.tier, floorOf(t.id));
  }
  const a = APPLICATION_BY_ID.get(m.id)!;
  const b = TECHNIQUE_BY_ID.get(a.base)!;
  if (!appKnown(a.id)) return 0;
  const d = disc(b.discipline);
  if (!applicationOpen(a, d, hoursOf(b.id))) return 0;
  return techniqueStrength(d, hoursOf(b.id), b.tier, floorOf(b.id));
}

/** The roll's named level term (D-708): "Push: Telekinesis 62 x practised 0.8". */
export function techniqueTermLabel(name: string, d: Discipline, discipline: number, hours: number, tier: TechniqueTier, floor = 0): string {
  const st = stepOf(hours, tier);
  const base = `${name}: ${DISCIPLINE_NAMES[d]} ${discipline.toFixed(0)} x ${stepTerm(hours, tier)}`;
  return floor > discipline * st.factor + 1e-9 ? `${base} (kept at ${floor.toFixed(1)} from the old save)` : base;
}

/**
 * The curriculum's split of Order Force block hours (section E): each open technique takes its weight's share of the hours.
 * `open` says whether a technique is taught in this phase (its first phase reached, Lightning's Force Output gate).
 */
export function splitCurriculum(hours: number, curriculum: readonly CurriculumEntry[], phase: CurriculumPhase, open: (id: string) => boolean = () => true): Record<string, number> {
  const list = curriculum.filter((e) => (phase === 'padawan' || e.from === 'initiate') && open(e.id));
  const total = list.reduce((a, e) => a + e.weight, 0);
  if (total <= 0 || hours <= 0) return {};
  return Object.fromEntries(list.map((e) => [e.id, (hours * e.weight) / total]));
}

/** Split hours by a player's technique plan (weights by technique id; zero weights skipped). */
export function splitPlan(hours: number, plan: Readonly<Record<string, number>>, open: (id: string) => boolean = () => true): Record<string, number> {
  const list = Object.entries(plan).filter(([id, w]) => w > 0 && TECHNIQUE_BY_ID.has(id) && open(id));
  const total = list.reduce((a, [, w]) => a + w, 0);
  if (total <= 0 || hours <= 0) return {};
  return Object.fromEntries(list.map(([id, w]) => [id, (hours * w) / total]));
}

/**
 * The Knight's technique block (D-710): hours split over the techniques already known, each at its curriculum weight (the
 * archetype's, both phases; a technique known from outside the curriculum at weight 1).
 */
export function splitKnown(hours: number, curriculum: readonly CurriculumEntry[], known: readonly string[]): Record<string, number> {
  if (hours <= 0 || !known.length) return {};
  const w = new Map<string, number>();
  for (const e of curriculum) w.set(e.id, (w.get(e.id) ?? 0) + e.weight);
  const list = known.map((id) => [id, w.get(id) ?? 1] as const).filter(([, x]) => x > 0);
  const total = list.reduce((a, [, x]) => a + x, 0);
  return total > 0 ? Object.fromEntries(list.map(([id, x]) => [id, (hours * x) / total])) : {};
}
