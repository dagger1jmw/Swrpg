// The Force card and the routine's technique practice (m9-force-rework, D-709, section G): each discipline's level and, under it,
// each started technique with its step and progress; the practice plan the Order's curriculum share and technique practice follow,
// editable (techniquePlanSet). Reads selectors only; every change is a player event the engine checks.
import { CURRICULUM_PHASE_OF_ROW, KNIGHT_TECHNIQUE_HOURS, KNOWN_PRACTICE_MULT, ORDER_TECHNIQUE_SHARE, STEP_NAMES, TECHNIQUE_BY_ID, TECHNIQUES } from '../data/forceTechniques';
import { selectCurriculumLater, selectDisciplineViews, selectForceCountShown, selectTechniquePlan, type CITrackView, type TechniqueView } from '../features/progression/selectors';
import type { GameState } from '../state/gameState';
import type { GameEvent } from '../state/types';
import { el, input } from './dom';

/** Whether the character has the Force sections at all: a Force path, or a career shown Force-sensitive. */
export const showsForce = (s: GameState): boolean => s.character.path !== 'career' || selectForceCountShown(s) !== null;

/** One CI track for the card (m9-npc-force2 item 7g): the CI a fight uses, "floor" when the rank floor is above it, a fade from its peak. */
const ciTrackText = (label: string, t: CITrackView): string => `${label} ${t.ci.toFixed(1)}${t.ci > t.earned + 1e-9 ? ` (rank floor; earned ${t.earned.toFixed(1)})` : ''}${t.fading ? ` (fading, peak ${t.peak.toFixed(1)})` : t.peak > t.earned + 0.05 ? ` (regrowing to ${t.peak.toFixed(1)})` : ''}`;

/** The combat integration lines under a technique: both tracks for each combat ability it carries. */
function ciLines(t: TechniqueView): HTMLElement[] {
  return t.ci.map((c) => el('div', { class: 'hint', text: `combat integration, ${c.name}: ${ciTrackText('vs Force users', c.force)} · ${ciTrackText('vs others', c.other)}` }));
}

function techniqueLine(t: TechniqueView): HTMLElement {
  const next = t.step.nextAt === null ? 'at its height' : `${Math.round(t.step.progress * 100)}% to ${t.step.step === 'learning' ? 'known' : t.step.step === 'known' ? 'practised' : t.step.step === 'practised' ? 'mastered' : 'specialist top'}`;
  const strength = t.strength > 0 ? ` · ${t.strength.toFixed(1)}` : '';
  const apps = t.applications.length ? ` · opens ${t.applications.slice(0, 6).join(', ')}${t.applications.length > 6 ? ` +${t.applications.length - 6}` : ''}` : '';
  return el('div', { class: 'skill-row' }, [
    el('span', { class: 'skill-name', text: `${t.name}${t.kind === 'separate' ? ' (separate)' : ''}` }),
    el('span', { class: 'skill-level', text: STEP_NAMES[t.step.step] }),
    el('div', { class: 'meter thin', attrs: { title: `${t.hours.toFixed(1)} h of practice` } }, [el('div', { class: 'meter-fill', attrs: { style: `width:${Math.round(t.step.progress * 100)}%` } })]),
    el('span', { class: 'skill-tier hint', text: `${t.tier} · ${t.hours.toFixed(1)} h · ${next}${strength}${apps}` }),
  ]);
}

/** The Character card's Force disciplines (section G). */
export function forceDisciplinesCard(s: GameState): HTMLElement | null {
  if (!showsForce(s)) return null;
  const views = selectDisciplineViews(s);
  return el('div', { class: 'card skills' }, [
    el('div', { class: 'card-title' }, [el('strong', { text: 'Force disciplines' }), el('span', { class: 'rel', text: 'level from the core stats; strength = level x step' })]),
    ...views.flatMap((d) => [
      el('div', { class: 'kv' }, [el('span', { class: 'k', text: `${d.name}: ` }), d.level.toFixed(1)]),
      ...d.techniques.flatMap((t) => [techniqueLine(t), ...ciLines(t)]),
    ]),
  ]);
}

/** The routine's technique practice (sections E, G): where the hours go, and the plan's weights to edit. */
export function techniquePracticeRows(s: GameState, send: (events: GameEvent[]) => void, busy: boolean): HTMLElement[] {
  if (!showsForce(s)) return [];
  const later = new Set(selectCurriculumLater(s).map((e) => e.id));
  const plan = Object.fromEntries(Object.entries(selectTechniquePlan(s)).filter(([id]) => !later.has(id)));
  const own = s.progression.techniquePlan && Object.keys(s.progression.techniquePlan).length > 0;
  const trainee = CURRICULUM_PHASE_OF_ROW[s.ranks.rank] !== undefined;
  // Sith terms for a Sith (m9-overnight 3.2): an apprentice, the Academy.
  const sith = s.character.path === 'sith';
  const words = Object.entries(plan).filter(([, w]) => w > 0).map(([id, w]) => `${TECHNIQUE_BY_ID.get(id)?.name ?? id} ${w}`).join(', ');
  const rows: HTMLElement[] = [
    el('div', { class: 'hint', text: `Technique practice (${own ? 'your plan' : 'the curriculum'}): ${words || 'none'}` }),
    // The curriculum's later techniques (m9-playtest8 item 16): named with the phase that teaches them.
    ...(later.size ? [el('div', { class: 'hint', text: `Taught from ${sith ? 'apprentice' : 'Padawan'}: ${[...later].map((id) => TECHNIQUE_BY_ID.get(id)?.name ?? id).join(', ')}` })] : []),
    el('div', {
      class: 'hint',
      text: trainee
        ? `${sith ? "The Academy's" : "The Order's"} Force blocks give ${Math.round(ORDER_TECHNIQUE_SHARE * 100)}% of their hours to these; a "Force technique practice" block gives all of its hours.`
        : `Technique block: the first ${KNIGHT_TECHNIQUE_HOURS} h of each day's Force work also practises the techniques you know (x${KNOWN_PRACTICE_MULT} without a teacher). A "Force technique practice" block in the routine (or the Train list) gives all its hours; use in play adds 0.25 h a use.`,
    }),
  ];
  const inputs = new Map<string, HTMLInputElement>();
  const known = TECHNIQUES.filter((t) => (s.progression.techniques?.[t.id]?.h ?? 0) > 0 || (plan[t.id] ?? 0) > 0);
  for (const t of known) {
    const box = input({ type: 'number', min: '0', max: '100', step: '0.5', value: String(plan[t.id] ?? 0) });
    box.disabled = busy;
    inputs.set(t.id, box);
    rows.push(el('div', { class: 'train-row' }, [el('span', { class: 'k', text: `${t.name} ` }), box]));
  }
  const save = el('button', { class: 'btn small', text: 'Save technique practice', on: { click: () => send([{ type: 'techniquePlanSet', plan: Object.fromEntries([...inputs].map(([id, b]) => [id, Math.max(0, Math.min(100, Number(b.value) || 0))])) }]) } });
  const reset = el('button', { class: 'btn small', text: 'Back to the curriculum', on: { click: () => send([{ type: 'techniquePlanSet', plan: {} }]) } });
  save.disabled = busy;
  reset.disabled = busy || !own;
  if (known.length) rows.push(el('div', { class: 'train-row' }, [save, reset]));
  return rows;
}
