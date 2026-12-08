// Side panel (D-100): tabs Character, Possessions and Tactics (m8-ship-life), People (with the review queue, architecture §7), Places,
// Threads, Memory, Debug (M2 debug view). Rendering and player actions only: reads state through
// selectors, sends player events back to the app.
import { decayedExchanges, familiarityBonus, familiarityWord, styleName, type FamiliarityEntry } from '../engine/reads';
import { CAVE_APPROACHES, selectAfterTrialsLine, selectCorpsEncounter, selectGathering, selectLastMasterReason, selectLastTemperNote, selectMasterStatusLine, selectTournamentOpen, selectTournamentRun } from '../features/padawanPath/selectors';
import { CORPS_APPROACHES, HILT_DESIGN, hiltMaterialsFor } from '../data/padawanPath.config';
import { formPlanEditor } from './formPlanEditor';
import { DEFAULT_FORM_PLAN, PADAWAN_PLAN_HOURS } from '../features/character/selectors';
import type { ContextReport, SectionReport } from '../turn/context';
import type { DebugRequest, SummaryOutcome } from '../turn/pipeline';
import type { TurnInput, TurnRecord } from '../turn/record';
import { ACTIVITIES, ACTIVITY_BY_ID, INTENSITIES, type ActivityDef } from '../data/activities';
import { archetypeDef } from '../data/archetypes';
import { FORM_IDS, SKILLS, SKILL_BY_ID } from '../data/skills';
import { selectPlanForms, selectPlanToday } from '../features/routines/selectors';
import type { TrialsProjection } from '../state/trialsProjection';
import { trialsLines } from './routineEditor';
import { PRIME_H } from '../data/ageing.config';
import { SPECIES_BY_ID, speciesDef } from '../data/species';
import { FACTIONS, NPC_ROLES, SPECIES as SPECIES_IDS } from '../data/entities.config';
import type { ReviewItem } from '../features/memory/selectors';
import { traitsOf } from '../data/speciesTraits';
import { selectCharacter, selectPlannedMainForm } from '../features/character/selectors';
import { selectFatigue } from '../features/health/selectors';
import { selectAbilityTerm, selectAgeing, selectForceCountShown, selectGriefMult, selectSkillViews, selectStateOfMind, selectTierBeats, selectTrainOptions, type SkillView } from '../features/progression/selectors';
import { selectHasSaberTraining, selectOutsideForce } from '../features/progression/selectors';
import { selectRankName } from '../features/ranks/selectors';
import { dateFromAbsDay, formatClock, formatDate, timeOfDayLabel } from '../engine/calendar';
import { selectAgeWords, selectBirthDay, selectCharacterName, selectHumanAge } from '../features/character/selectors';
import { JUST_PAST_PRIME_YEARS, oldWords } from '../data/lifespan.config';
import { selectNow } from '../features/clock/selectors';
import { selectCurrentLocationId, selectLocationChain, selectLocations } from '../features/locations/selectors';
import { selectArc, selectChapters, selectCurrentChapter, selectFacts, selectOpenReview, selectPlayerPins } from '../features/memory/selectors';
import { selectNpcAge, selectNpcGen, selectNpcPronouns, selectNpcs } from '../features/npcs/selectors';
import { ROLE_ARCHETYPES } from '../data/npcGen.config';
import { selectCompanionIds, selectPadawanWork, selectTrustWords, workWords } from '../features/duty/selectors';
import { selectPacingLevel, selectPresentNpcIds } from '../features/pacing/selectors';
import { selectRelationship, selectRelationshipLabel } from '../features/relationships/selectors';
import { selectOpenThreads, selectThreads } from '../features/threads/selectors';
import { selectPrisonerLine } from '../features/world/selectors';
import type { GameState } from '../state/gameState';
import type { GameEvent } from '../state/types';
import { renderHealthCard } from './healthCard';
import { renderMissionCard } from './missionCard';
import { selectTraitRows, selectTraitsEmptyNote } from '../features/traits/selectors';
import { KNIGHT_TRIAL_IDS, TRIALS, type TrialId } from '../data/ranks.config';
import { selectMayTakePadawan, selectSide, selectStanding, selectTrialBlock } from '../features/ranks/selectors';
import { el } from './dom';
import { forceDisciplinesCard, techniquePracticeRows } from './forceCard';
import { renderPossessions } from './possessionsTab';
import { renderTactics } from './tacticsTab';

export type PanelTab = 'character' | 'possessions' | 'tactics' | 'people' | 'places' | 'threads' | 'memory' | 'debug';

export interface SidePanelProps {
  state: GameState;
  campaignName: string;
  history: readonly TurnRecord[];
  tab: PanelTab;
  /** The Initiate Trials' projection on the active routine (m9-playtest2b item 3, D-651). */
  trials?: TrialsProjection | null | 'pending';
  busy: boolean;
  debugRequests: readonly DebugRequest[];
  summaryLog: readonly SummaryOutcome[];
  error: string | null;
  setTab(tab: PanelTab): void;
  /** Collapses the docked panel or closes the drawer. */
  close(): void;
  /** Applies player events and commits them (pins, review resolutions). */
  playerEvents(events: GameEvent[]): void;
  retrySummaries(): void;
  /** Plays a turn from a UI-built intent (the sheet's Train button, M3). */
  act(input: TurnInput): void;
  /** Opens the routine editor (M4). */
  openRoutine(): void;
}

export const PANEL_TABS: Record<PanelTab, string> = { character: 'Character', possessions: 'Possessions', tactics: 'Tactics', people: 'People', places: 'Places', threads: 'Threads', memory: 'Memory', debug: 'Debug' };

const nameOf = (s: GameState, id: string): string =>
  id === 'pc' ? s.character.name : (s.npcs.byId[id]?.name ?? s.locations.byId[id]?.name ?? s.threads.byId[id]?.title ?? id);

const kv = (label: string, value: string | null | undefined): HTMLElement | null => (value ? el('div', { class: 'kv' }, [el('span', { class: 'k', text: `${label}: ` }), value]) : null);

export function renderSidePanel(p: SidePanelProps): HTMLElement {
  const reviewCount = selectOpenReview(p.state).length;
  const tabs = el(
    'div',
    { class: 'tabs', attrs: { role: 'tablist' } },
    (Object.keys(PANEL_TABS) as PanelTab[]).map((t) =>
      el('button', {
        class: t === p.tab ? 'tab active' : 'tab',
        text: t === 'people' && reviewCount ? `${PANEL_TABS[t]} (${reviewCount})` : PANEL_TABS[t],
        attrs: { role: 'tab', 'aria-selected': String(t === p.tab) },
        on: { click: () => p.setTab(t) },
      }),
    ),
  );
  const body =
    p.tab === 'character'
      ? character(p)
      : p.tab === 'possessions'
        ? renderPossessions(p.state)
        : p.tab === 'tactics'
          ? renderTactics(p.state)
          : p.tab === 'people'
        ? [...(reviewCount ? [el('h3', { text: `Needs review (${reviewCount})` }), ...review(p), el('h3', { text: 'People' })] : []), ...people(p)]
        : p.tab === 'places'
          ? places(p)
          : p.tab === 'threads'
            ? threads(p)
            : p.tab === 'memory'
              ? memory(p)
              : debug(p);
  return el('aside', { class: 'box side', attrs: { 'aria-label': 'Side panel' } }, [
    el('div', { class: 'box-head side-head' }, [
      tabs,
      el('button', { class: 'icon', text: '×', attrs: { 'aria-label': 'Close panel', title: 'Close panel' }, on: { click: p.close } }),
    ]),
    p.error ? el('div', { class: 'error side-error', text: p.error }) : null,
    el('div', { class: 'box-body', attrs: { 'data-scroll': `panel-${p.tab}` } }, body),
  ]);
}

function empty(text: string): HTMLElement[] {
  return [el('p', { class: 'hint', text })];
}

const CATEGORY_LABEL: Record<string, string> = {
  physical: 'Body',
  wisdom: 'Will and meditation',
  force: 'Force',
  technique: 'Combat and technique',
  knowledge: 'Knowledge',
  academic: 'Academic and social',
};
const ORDER = ['physical', 'wisdom', 'force', 'technique', 'knowledge', 'academic'];

const num = (x: number): string => x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function meter(label: string, f: number, cap: number, word: string): HTMLElement {
  const bar = el('div', { class: 'meter' }, [el('div', { class: `meter-fill${f > 1 ? ' over' : f > 0.8 ? ' high' : ''}`, attrs: { style: `width:${Math.min(100, Math.round(f * 100))}%` } })]);
  return el('div', { class: 'meter-row' }, [el('span', { class: 'k', text: label }), bar, el('span', { class: 'meter-text', text: `${num(f * cap)} / ${num(cap)} · ${word}` })]);
}

function skillRow(v: SkillView, s?: GameState): HTMLElement {
  // A Force ability (D-709) holds no XP: its line names the discipline and the step it comes from.
  if (v.kind === 'forceAbility' && s)
    return el('div', { class: 'skill-row' }, [
      el('span', { class: 'skill-name', text: v.name }),
      el('span', { class: 'skill-level', text: String(v.level) }),
      el('span', { class: 'skill-tier hint', text: selectAbilityTerm(s, v.id) }),
    ]);
  // Real numbers: level, total XP / XP the next level needs, rust (the bar shows the same progress).
  const span = Math.max(1e-9, v.nextXp - v.levelXp);
  const progress = Math.min(1, Math.max(0, (v.xpTotal - v.levelXp) / span));
  const perf = v.category === 'physical' && Math.abs(v.performance - v.levelExact) > 0.05 ? ` · performance ${v.performance.toFixed(1)}` : '';
  // The Temple basics floor (D-615), shown plainly when it is above the trained level.
  const basics = v.basics > v.levelExact ? ` · Temple basics: ${Math.floor(v.basics + 1e-9)}` : '';
  // A floor stat below its floor (D-712; m9-playtest8b item 2): the level its own XP gives beside the floor, and that XP against
  // the floor's, so training below the floor shows.
  if (v.trained !== undefined) {
    const floorXp = Math.max(1e-9, v.xpTotal);
    const own = Math.max(0, v.xp);
    return el('div', { class: 'skill-row' }, [
      el('span', { class: 'skill-name', text: v.name }),
      el('span', { class: 'skill-level', text: floorLevelText(v) }),
      el('div', { class: 'meter thin', attrs: { title: `${num(own)} / ${num(floorXp)} XP` } }, [el('div', { class: 'meter-fill', attrs: { style: `width:${Math.round(Math.min(1, own / floorXp) * 100)}%` } })]),
      el('span', { class: 'skill-tier hint', text: `trained XP ${num(own)} / ${num(floorXp)} to pass the floor · ${v.tier} · rust ${(v.rust * 100).toFixed(1)}%` }),
    ]);
  }
  return el('div', { class: 'skill-row' }, [
    el('span', { class: 'skill-name', text: v.name }),
    el('span', { class: 'skill-level', text: String(v.level) }),
    el('div', { class: 'meter thin', attrs: { title: `${num(v.xpTotal)} / ${num(v.nextXp)} XP` } }, [el('div', { class: 'meter-fill', attrs: { style: `width:${Math.round(progress * 100)}%` } })]),
    el('span', { class: 'skill-tier hint', text: `XP ${num(v.xpTotal)} / ${num(v.nextXp)} · ${v.tier} · rust ${(v.rust * 100).toFixed(1)}%${perf}${basics}` }),
  ]);
}

/** The order card's title (m9-playtest8b item 3): the character's own order or faction, never "The Order" for a Sith. */
export function orderCardTitle(side: string | null, path: string): string {
  const named: Readonly<Record<string, string>> = { jediOrder: 'The Jedi Order', sithEmpire: 'The Sith Empire', sith: 'The Sith' };
  return (side && named[side]) ?? (path === 'sith' ? 'The Sith' : 'The Jedi Order');
}

/** A floor stat's level below its floor (m9-playtest8b item 2): "30 (floor; trained 18.4)". */
export const floorLevelText = (v: Pick<SkillView, 'level' | 'trained'>): string => (v.trained === undefined ? String(v.level) : `${v.level} (floor; trained ${v.trained.toFixed(1)})`);

/** Primary choices an activity offers (null = fixed primary). */
function primaryChoices(a: ActivityDef, known: (id: string) => boolean): string[] | null {
  switch (a.primary.kind) {
    case 'skill':
      return null;
    case 'options':
      return [...a.primary.options];
    case 'anyForm':
    case 'formPair':
      return FORM_IDS.filter(known);
    case 'anyAbility':
      return SKILLS.filter((x) => x.kind === 'forceAbility' && known(x.id)).map((x) => x.id);
  }
}

/** The Train panel: activity, primary (when the activity offers a choice), hours and intensity. */
function trainPanel(p: SidePanelProps): HTMLElement {
  const s = p.state;
  const views = new Map(selectSkillViews(s).map((v) => [v.id, v]));
  const known = (id: string): boolean => (views.get(id)?.level ?? 0) >= 1;
  const groups = ['forms', 'force', 'meditation', 'physical', 'study', 'career'] as const;
  const groupLabel: Record<string, string> = { forms: 'Lightsaber forms', force: 'Force', meditation: 'Meditation', physical: 'Physical', study: 'Study', career: 'Careers' };
  // Only what the character's path and teachers make available (m8-fixes G6): the path's own activities, greyed with the reason when
  // they would be refused now; another path's are left out.
  const offered = selectTrainOptions(s);
  const activity = el(
    'select',
    { attrs: { 'aria-label': 'Activity' } },
    groups.map((g) =>
      el('optgroup', { attrs: { label: groupLabel[g]! } }, offered.filter((a) => a.group === g).map((a) => {
        // Closed entries stay choosable with a short mark (opt-2 I3): iOS's picker cuts long texts, so the reason is shown under the
        // select for the chosen entry, and Train waits.
        return el('option', { text: a.open ? a.name : `${a.name} (not now)`, attrs: { value: a.id } });
      })),
    ),
  );
  const c = selectCharacter(s);
  const openIds = new Set(offered.filter((a) => a.open).map((a) => a.id));
  const wanted = c.mainFormId && c.mainFormId === 'shiiCho' ? 'shiiChoBasics' : (ACTIVITIES.find((a) => a.primary.kind === 'skill' && a.primary.skill === c.mainFormId)?.id ?? 'shiiChoBasics');
  activity.value = openIds.has(wanted) ? wanted : (offered.find((a) => a.open)?.id ?? wanted);
  const primary = el('select', { attrs: { 'aria-label': 'Skill' } });
  const hours = el('select', { attrs: { 'aria-label': 'Hours' } }, [0.5, 1, 1.5, 2, 3, 4].map((h) => el('option', { text: `${h} h`, attrs: { value: String(h) } })));
  hours.value = '1';
  const intensity = el('select', { attrs: { 'aria-label': 'Intensity' } }, [el('option', { text: 'default intensity', attrs: { value: '' } }), ...INTENSITIES.map((i) => el('option', { text: i, attrs: { value: i } }))]);
  const fillPrimary = (): void => {
    const a = ACTIVITY_BY_ID.get(activity.value)!;
    const choices = primaryChoices(a, known);
    primary.replaceChildren(...(choices ?? []).map((id) => el('option', { text: SKILL_BY_ID.get(id)?.name ?? id, attrs: { value: id } })));
    primary.hidden = !choices || choices.length === 0;
    if (c.mainFormId && choices?.includes(c.mainFormId)) primary.value = c.mainFormId;
  };
  const reason = el('p', { class: 'hint train-why' });
  const btn = el('button', { text: 'Train', on: { click: () => go() } });
  const showReason = (): void => {
    const o = offered.find((x) => x.id === activity.value);
    reason.textContent = o && !o.open ? `Not now: ${o.why}` : '';
    reason.hidden = !(o && !o.open);
    btn.disabled = p.busy || !!(o && !o.open);
  };
  activity.addEventListener('change', fillPrimary);
  activity.addEventListener('change', showReason);
  fillPrimary();
  showReason();
  function go(): void {
    const a = ACTIVITY_BY_ID.get(activity.value)!;
    const skillId = !primary.hidden && primary.value ? primary.value : a.primary.kind === 'skill' ? a.primary.skill : undefined;
    const h = Number(hours.value);
    const actionType = a.group === 'study' ? 'study' : 'train';
    p.act({
      kind: 'action',
      label: `Train: ${a.name}${skillId && a.primary.kind !== 'skill' ? ` (${SKILL_BY_ID.get(skillId)?.name})` : ''}, ${h} h${intensity.value ? `, ${intensity.value}` : ''}`,
      intent: {
        actionType,
        targets: [],
        references: [],
        unknownNames: [],
        ...(skillId ? { skillId } : {}),
        requestedSpan: { amount: h, unit: 'hours' },
        activity: { activityId: a.id, ...(intensity.value ? { intensity: intensity.value as (typeof INTENSITIES)[number] } : {}) },
      },
    });
  }
  return el('div', { class: 'card train' }, [
    el('div', { class: 'card-title' }, [el('strong', { text: 'Train' })]),
    el('div', { class: 'train-row' }, [activity, primary]),
    reason,
    el('div', { class: 'train-row' }, [hours, intensity, btn]),
    el('p', { class: 'hint', text: 'The engine resolves the session (fatigue, XP, outcome) and the GM narrates it. Locked activities are refused with the reason.' }),
  ]);
}

/** The routine in force and the button to edit it or skip ahead with it (M4). */
function routineCard(p: SidePanelProps): HTMLElement {
  const r = p.state.routines.active;
  const prios = r.priorities ? r.priorities.map((x) => `${SKILL_BY_ID.get(x.skillId)?.name ?? x.skillId} ${x.weight === 3 ? 'focus' : x.weight === 2 ? 'regular' : 'light'}`).join(', ') : 'archetype default';
  const btn = el('button', { text: 'Routine and montage…', on: { click: () => p.openRoutine() } });
  btn.disabled = p.busy;
  return el('div', { class: 'card train' }, [
    el('div', { class: 'card-title' }, [el('strong', { text: 'Routine' }), el('span', { class: 'rel', text: `${r.effort}, ${Math.round(r.daysPerWeek * 10) / 10} days a week` })]),
    el('div', { class: 'hint', text: prios }),
    ...techniquePracticeRows(p.state, (events) => p.playerEvents(events), p.busy),
    p.state.routines.suggested ? el('div', { class: 'warn-line', text: 'The story suggested a routine: open the editor to accept or dismiss it.' }) : null,
    el('div', { class: 'train-row' }, [btn]),
  ]);
}

/** The sheet's forms (m9-playtest2 item 14): every form started, in the plan or the routine, or at level 1 or more. */
function sheetForms(s: GameState, views: readonly SkillView[]): string[] {
  const c = selectCharacter(s);
  const plan = selectPlanForms(s);
  const priorities = new Set((s.routines.active.priorities ?? []).map((p) => p.skillId));
  const level = (id: string): number => views.find((v) => v.id === id)?.levelExact ?? 0;
  // Outside the Force without saber training (m9-overnight 2A3: "Forms: Shii-Cho" on a smuggler and a soldier): only forms trained to 1+.
  const onlyTrained = selectOutsideForce(s) && !selectHasSaberTraining(s);
  return FORM_IDS.filter((id) => level(id) >= 1 || (!onlyTrained && (s.progression.formsStarted.includes(id) || (plan[id] ?? 0) > 0 || priorities.has(id))))
    .sort((a, b) => level(b) - level(a))
    .map((id) => `${SKILL_BY_ID.get(id)?.name ?? id}${id === c.mainFormId ? ' (main)' : id === c.secondFormId ? ' (second)' : ''}`);
}

/**
 * The Order card (M7 §15, D-424 and D-430): rank, standing, the master and Padawan, and the trials. Every button sends a
 * player event the engine checks (trialAttempted, trialFailureChoice, masterSet, apprenticeTaken, apprenticeKnighted);
 * a disabled trial shows why.
 */
function ordersCard(p: SidePanelProps): HTMLElement[] {
  const s = p.state;
  const path = selectCharacter(s).path;
  if (path !== 'jedi' && path !== 'sith') return [];
  const npcs = selectNpcs(s).filter((n) => n.status !== 'deceased');
  const masters = npcs.filter((n) => ['jediMaster', 'jediKnight', 'sithLord'].includes(n.role));
  const pupils = npcs.filter((n) => ['padawan', 'sithAcolyte', 'initiate'].includes(n.role));
  const send = (e: GameEvent): void => p.playerEvents([e]);
  // A trial is a played scene (m9-playtest2 item 5, D-638): the turn applies it, the engine log shows its checks, the narrator tells it.
  const playTrial = (label: string, e: GameEvent, minutes: number): void => p.act({ kind: 'scene', label, events: [e], minutes });
  const trials = (s.ranks.rank === 'initiate' ? ['initiate'] : s.ranks.rank === 'padawan' ? [...KNIGHT_TRIAL_IDS] : []) as TrialId[];
  const trialRow = (t: TrialId): HTMLElement => {
    const rec = s.ranks.trials[t];
    const block = selectTrialBlock(s, t);
    // Between the two tests before the Ruusan Reformation (m9-playtest4 item 5): the first test passed, the build next.
    const between = t === 'initiate' && !rec?.passed && s.padawanPath?.gathering?.status === 'trialBuild';
    const status = rec?.passed ? 'passed' : between ? 'the first test passed; next: build your lightsaber' : rec?.fails ? `failed ${rec.fails}x` : 'not attempted';
    // Knight Trial buttons only once the rank can attempt them (m9-playtest2 item 14).
    const hideButton = t !== 'initiate' && block !== null;
    // The block's reason as visible text (A9, D-599): a tablet never shows a hover tooltip.
    return el('div', {}, [
      // While the build is under way, no Attempt (m9-overnight 3.4: pressing it was rejected): the hilt is designed below.
      el('div', { class: 'kv' }, [el('span', { class: 'k', text: `${TRIALS[t].name}: ` }), `${status} `, rec?.passed || hideButton || between ? null : el('button', { text: 'Attempt', attrs: { ...(block || p.busy ? { disabled: 'true' } : {}), title: block ?? TRIALS[t].note }, on: { click: () => playTrial(`Attempt ${TRIALS[t].name}`, { type: 'trialAttempted', trial: t }, 90) } })]),
      !rec?.passed && block && !between ? el('div', { class: 'hint', text: `Not yet: ${block}` }) : null,
      between ? el('div', { class: 'hint', text: 'Next: design the hilt and build the lightsaber (below).' }) : null,
    ]);
  };
  const select = (label: string, list: typeof npcs, onPick: (id: string) => void): HTMLElement | null => {
    if (!list.length) return null;
    const sel = el('select', {}, [el('option', { text: 'choose…', attrs: { value: '' } }), ...list.map((n) => el('option', { text: n.name, attrs: { value: n.id } }))]) as HTMLSelectElement;
    sel.addEventListener('change', () => sel.value && onPick(sel.value));
    return el('div', { class: 'kv' }, [el('span', { class: 'k', text: `${label}: ` }), sel]);
  };
  return [
    el('div', { class: 'card' }, [
      el('div', { class: 'card-title' }, [el('strong', { text: orderCardTitle(selectSide(s), path) }), el('span', { class: 'rel', text: selectRankName(s) })]),
      kv('Standing', selectStanding(s).toFixed(0)),
      // Held (m9-playtest6 item 5).
      kv('Held', selectPrisonerLine(s)),
      kv('Master', s.ranks.masterId ? `${nameOf(s, s.ranks.masterId)}${s.ranks.masterStandIn ? ' (a stand-in until Sith apprentice selection is designed)' : ''}` : null),
      // The Knight who chose the character, offered as the master in one press (A9, D-599).
      !s.ranks.masterId && s.ranks.chosenBy && s.npcs.byId[s.ranks.chosenBy] ? el('button', { text: `Accept ${nameOf(s, s.ranks.chosenBy)} as your master`, on: { click: () => send({ type: 'masterSet', npcRef: s.ranks.chosenBy! }) } }) : null,
      !s.ranks.masterId && (s.ranks.rank === 'padawan' || s.ranks.rank === 'apprentice') ? select('Set your master', masters, (id) => send({ type: 'masterSet', npcRef: id })) : null,
      kv('Padawan', s.ranks.apprenticeId ? nameOf(s, s.ranks.apprenticeId) : null),
      selectMayTakePadawan(s) && !s.ranks.apprenticeId ? select('Take a Padawan', pupils, (id) => send({ type: 'apprenticeTaken', npcRef: id })) : null,
      s.ranks.apprenticeId ? el('button', { text: 'Your Padawan is knighted', on: { click: () => send({ type: 'apprenticeKnighted' }) } }) : null,
      s.ranks.corps ? kv('Service Corps', s.ranks.corps) : null,
      ...(trials.some((t) => t !== 'initiate') && trials.every((t) => t === 'initiate' || (selectTrialBlock(s, t) !== null && !s.ranks.trials[t]))
        ? [el('div', { class: 'hint', text: 'The Knight Trials: not open to you yet.' })]
        : trials.map(trialRow)),
      // The projection only while the Trials wait (m9-playtest4 item 5: hidden once passed).
      ...(s.ranks.rank === 'initiate' && !s.ranks.trials.initiate?.passed ? trialsLines(p.trials) : []),
      // The Padawan path (m9-padawan-path, D-604 to D-607): the Gathering, the build, the tournament, the master's reason.
      ...padawanPathRows(s, send, p.busy, playTrial),
      s.ranks.pendingChoice
        ? el('div', { class: 'kv' }, ['A third failure: ', ...([['serviceCorps', 'Service Corps'], ['remainPadawan', 'Remain a Padawan in service'], ['leaveOrder', 'Leave the Order']] as const).map(([c, label]) => el('button', { text: label, on: { click: () => send({ type: 'trialFailureChoice', choice: c }) } }))])
        : null,
    ]),
  ];
}

/** Character tab: the M3 sheet (identity, condition, skills, Train) plus who and where. */
/** The character's traits (m8-fixes G3): each with its upside and downside, and the person it is tied to. */
function traitsCard(s: GameState): HTMLElement {
  const rows = selectTraitRows(s);
  const src: Readonly<Record<string, string>> = { creation: 'chosen at creation', quiz: 'from the formative years', event: 'from the story' };
  return el('div', { class: 'card traits' }, [
    el('div', { class: 'card-title' }, [el('strong', { text: 'Traits' })]),
    ...(rows.length
      ? rows.map((r) =>
          el('div', { class: 'trait-row' }, [
            el('div', {}, [el('strong', { text: r.name }), el('span', { class: 'hint', text: ` · ${r.kind} · ${src[r.source] ?? r.source}` })]),
            el('div', { class: 'hint', text: r.note }),
            kv('Upside', r.good),
            kv('Downside', r.bad),
            r.tie ? kv('Tied to', `${r.tie.name}${r.tie.npcId ? (() => { const n = s.npcs.byId[r.tie!.npcId!]; return n ? `${n.relation ? ` (your ${n.relation})` : ''}${n.status === 'deceased' ? ', dead' : ''}` : ''; })() : ' (not met yet)'}`) : null,
          ]),
        )
      : [el('p', { class: 'hint', text: selectTraitsEmptyNote(s) })]),
  ]);
}

function character(p: SidePanelProps): HTMLElement[] {
  const s = p.state;
  const now = selectNow(s);
  const chain = selectLocationChain(s, selectCurrentLocationId(s));
  const present = selectPresentNpcIds(s).map((id) => nameOf(s, id));
  const c = selectCharacter(s);
  const ageing = selectAgeing(s);
  const speciesTraits = [...speciesDef(c.speciesId).notes, ...traitsOf(c.speciesId, dateFromAbsDay(now.day).year).map((t) => t.text)];
  const f = selectFatigue(s);
  const grief = selectGriefMult(s);
  const beats = selectTierBeats(s);
  // The count replaces the Force tier (D-704): the sheet shows the count for Force users, never the old tier.
  const talents = Object.entries(c.talents).filter(([d, l]) => d !== 'force' && l && l !== 'none').map(([d, l]) => `${l} (${d})`);
  const count = selectForceCountShown(s);
  const views = selectSkillViews(s);
  const byCat = ORDER.map((cat) => ({ cat, rows: views.filter((v) => v.category === cat && Math.max(v.levelExact, v.basics) >= 0.5).sort((a, b) => Math.max(b.levelExact, b.basics) - Math.max(a.levelExact, a.basics)) })).filter((g) => g.rows.length);
  return [
    el('div', { class: 'card' }, [
      el('div', { class: 'card-title' }, [el('strong', { text: selectCharacterName(s) }), el('span', { class: 'rel', text: `${selectAgeWords(s)}${oldWords(selectHumanAge(s), ageing.bodyAge) ? `, ${oldWords(selectHumanAge(s), ageing.bodyAge)}` : ''}` })]),
      kv('Species', speciesDef(c.speciesId).name),
      speciesTraits.length ? kv('Species traits', speciesTraits.join('; ')) : null,
      // "Just past its prime" for a body only a little past it (m9-overnight 1F17: a body at 40 read "past its prime: reads as a Human of 38").
      ageing.bodyAge > PRIME_H ? kv('Body', `${ageing.bodyAge - PRIME_H < JUST_PAST_PRIME_YEARS ? 'just past its prime' : 'past its prime'}: reads as a Human of ${Math.round(ageing.bodyAge)}`) : null,
      kv('Path', `${c.path}, ${archetypeDef(c.archetype).name}`),
      kv('Rank', selectRankName(s)),
      // The master's trust in plain words (m9-padawan-solo, D-739), and the work done without them.
      selectTrustWords(s) ? kv('Your master', selectTrustWords(s)!) : null,
      selectTrustWords(s) && workWords(selectPadawanWork(s)) ? kv('Work of your own', workWords(selectPadawanWork(s))!) : null,
      kv('Training', c.trainingStartAge === null ? 'untrained' : `since age ${c.trainingStartAge}`),
      // Every form in training or above level 1 (m9-playtest2 item 14), highest first; the main and second forms marked.
      kv('Forms', sheetForms(s, views).join(', ') || 'none'),
      // The form plan (m9-playtest-fixes A13, D-601): an Initiate's training is the curriculum, the plan waits for Padawan; changeable
      // any time with the same editor as creation.
      ...formPlanRows(s, p),
      kv('Talents', talents.join(', ') || 'none'),
      count !== null ? kv('Midi-chlorian count', count.toLocaleString('en-US')) : null,
      kv('Dominant hand', c.dominantHand),
      c.unbalanced ? el('div', { class: 'unbalanced', text: 'Unbalanced campaign: created with the talent point limit ignored.' }) : null,
    ]),
    el('div', { class: 'card' }, [
      el('div', { class: 'card-title' }, [el('strong', { text: 'Condition' }), el('span', { class: 'rel', text: `${selectStateOfMind(s)}${grief < 1 ? ` · grief x${grief.toFixed(2)}` : ''}` })]),
      meter('Physical', f.p, f.capacity.p, f.labels.p),
      meter('Mental', f.m, f.capacity.m, f.labels.m),
      meter('Force', f.f, f.capacity.f, f.labels.f),
      s.progression.overtrainStreak ? kv('Overtrained', `${s.progression.overtrainStreak} day(s) in a row`) : null,
      beats.length ? kv('Pending beats', beats.map((b) => (b.tier === 0 ? b.skillId : `${SKILL_BY_ID.get(b.skillId)?.name ?? b.skillId} reached ${b.tier}`)).join('; ')) : null,
    ]),
    traitsCard(s),
    ...[renderMissionCard(s)].filter((x): x is HTMLElement => x !== null),
    renderHealthCard(s, (events) => p.playerEvents(events)),
    ...ordersCard(p),
    routineCard(p),
    trainPanel(p),
    ...byCat.map((g) => el('div', { class: 'card skills' }, [el('div', { class: 'card-title' }, [el('strong', { text: CATEGORY_LABEL[g.cat] ?? g.cat })]), ...g.rows.map((v) => skillRow(v, s))])),
    ...[forceDisciplinesCard(s)].filter((x): x is HTMLElement => x !== null),
    el('div', { class: 'card' }, [
      kv('Born', formatDate(selectBirthDay(s))),
      kv('Now', `${formatDate(now.day)}, ${formatClock(now.second)} (${timeOfDayLabel(now.second)})`),
      kv('Where', chain.length ? chain.map((l) => l.name).join(', in ') : 'not recorded yet'),
      kv('With', present.length ? present.join(', ') : 'nobody'),
      kv('Pacing', selectPacingLevel(s)),
      kv('Open threads', selectOpenThreads(s).map((t) => t.title).join('; ') || 'none'),
    ]),
    el('div', { class: 'card' }, [
      kv('Campaign', p.campaignName),
      kv('Turn', String(s.meta.turn)),
      kv('Chapter', `${selectChapters(s).length + 1} (since turn ${Math.max(1, selectCurrentChapter(s).startTurn)})`),
    ]),
  ];
}

/** The engine's archetype and rank for a generated person (m9-overnight 1E12): "Jedi Consular, Knight". Null for canon figures and roles with one archetype. */
function trainedAs(s: GameState, n: { id: string; role: string; canonId: string | null; gen: { archetype: string; rank: string } | null }): string | null {
  if (n.canonId || (!n.gen && (ROLE_ARCHETYPES[n.role]?.length ?? 0) < 2)) return null;
  const g = n.gen ?? selectNpcGen(s, n.id);
  if (!g) return null;
  const rank = g.rank === 'none' || g.rank === 'career' ? '' : `, ${g.rank.charAt(0).toUpperCase()}${g.rank.slice(1)}`;
  return `${archetypeDef(g.archetype).name}${rank}`;
}

/** The People card's familiarity line (m9-adaptation D13): "knows your Soresu well; you know Joran's Shii-Cho a little". */
export function duelFamiliarity(n: { name: string; familiarity?: { knowsYou: Record<string, FamiliarityEntry>; youKnow: Record<string, FamiliarityEntry> } | undefined }, day: number): string | undefined {
  const f = n.familiarity;
  if (!f) return undefined;
  const words = (rec: Record<string, FamiliarityEntry>): [string, string][] =>
    Object.entries(rec)
      .map(([k, e]) => [k, familiarityBonus(decayedExchanges(e, day))] as const)
      .sort((a, b) => b[1] - a[1])
      .flatMap(([k, b]) => { const w = familiarityWord(b); return w ? [[styleName(k), w] as [string, string]] : []; });
  const parts = [...words(f.knowsYou).map(([k, w]) => `knows your ${k} ${w}`), ...words(f.youKnow).map(([k, w]) => `you know ${n.name}'s ${k} ${w}`)];
  return parts.length ? parts.join('; ') : undefined;
}

function people(p: SidePanelProps): HTMLElement[] {
  const s = p.state;
  const present = new Set(selectPresentNpcIds(s));
  // The code's companions (m9-playtest4 item 1a): the master travels with the character; People shows where, not a stale last sighting.
  const companions = new Set(selectCompanionIds(s));
  const here = selectLocationChain(s, s.locations.currentId).map((l) => l.name).join(', ');
  const npcs = [...selectNpcs(s)].sort((a, b) => Number(present.has(b.id)) - Number(present.has(a.id)) || b.lastSeenDay - a.lastSeenDay || a.name.localeCompare(b.name));
  if (!npcs.length) return empty('Nobody yet. People the GM introduces appear here.');
  const facts = selectFacts(s);
  return npcs.map((n) => {
    const rel = selectRelationship(s, n.id);
    const age = selectNpcAge(s, n.id);
    const about = facts.filter((f) => f.aboutRef === n.id);
    return el('div', { class: `card${present.has(n.id) ? ' present' : ''}` }, [
      el('div', { class: 'card-title' }, [
        el('strong', { text: n.name }),
        el('span', { class: `rel rel-${selectRelationshipLabel(s, n.id)}`, text: `${selectRelationshipLabel(s, n.id)}${rel ? ` (${rel.value})` : ''}` }),
      ]),
      el('div', { class: 'hint', text: [n.id, n.speciesId, selectNpcPronouns(s, n.id).label, n.factionId, n.role, age !== null ? `about ${age}` : null, n.status, present.has(n.id) ? 'here now' : null].filter(Boolean).join(' · ') }),
      n.description ? el('p', { text: n.description }) : null,
      kv('Also known as', n.aliases.join(', ')),
      // What the engine fights them as (m9-overnight 1E12): the generator's archetype and rank, never the narrator's words.
      kv('Trained as', trainedAs(s, n)),
      kv('Last change', rel?.lastReason),
      // Lasting familiarity (m9-adaptation D13): what each knows of the other's Forms from fighting.
      kv('Duels', duelFamiliarity(n, s.clock.now.day)),
      // Where the code has put them (m9-playtest3 item 1b): a master on their mission's world is shown there, not where last seen.
      n.whereabouts ? kv('Where now', `${n.whereabouts.why}${n.whereabouts.untilDay !== null ? ` (until about ${formatDate(n.whereabouts.untilDay)})` : ''}`) : companions.has(n.id) ? kv('Where now', `with you${here ? `, at ${here}` : ''}`) : null,
      kv('Last seen', `${formatDate(n.lastSeenDay)}${n.lastLocationId ? `, ${nameOf(s, n.lastLocationId)}` : ''}`),
      kv('Canon', n.canonId),
      about.length ? el('ul', { class: 'facts' }, about.map((f) => el('li', { text: f.text }))) : null,
    ]);
  });
}

function places(p: SidePanelProps): HTMLElement[] {
  const s = p.state;
  const locs = selectLocations(s);
  if (!locs.length) return empty('No places yet.');
  const current = selectCurrentLocationId(s);
  const children = (parent: string | null): HTMLElement[] =>
    locs
      .filter((l) => l.parentId === parent || (parent === null && l.parentId !== null && !s.locations.byId[l.parentId]))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((l) =>
        el('li', {}, [
          el('div', { class: 'card' }, [
            el('div', { class: 'card-title' }, [el('strong', { text: l.name }), l.id === current ? el('span', { class: 'rel rel-friendly', text: 'you are here' }) : null]),
            el('div', { class: 'hint', text: [l.id, l.kind, l.region, l.firstVisitDay !== null ? `first visit ${formatDate(l.firstVisitDay)}` : 'not visited'].filter(Boolean).join(' · ') }),
            l.description ? el('p', { text: l.description }) : null,
            kv('Also known as', l.aliases.join(', ')),
          ]),
          el('ul', { class: 'tree' }, children(l.id)),
        ]),
      );
  return [el('ul', { class: 'tree' }, children(null))];
}

function threads(p: SidePanelProps): HTMLElement[] {
  const s = p.state;
  const list = [...selectThreads(s)].sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open') || b.lastTurn - a.lastTurn);
  if (!list.length) return empty('No story threads yet.');
  return list.map((t) =>
    el('div', { class: `card${t.status === 'open' ? '' : ' closed'}` }, [
      el('div', { class: 'card-title' }, [el('strong', { text: t.title }), el('span', { class: `rel rel-${t.status === 'open' ? 'neutral' : t.status === 'resolved' ? 'friendly' : 'hostile'}`, text: t.status === 'cutShort' ? 'cut short' : t.status })]),
      el('div', { class: 'hint', text: [t.id, `opened ${formatDate(t.openedDay)}`, t.deadlineDay !== null ? `deadline ${formatDate(t.deadlineDay)}` : null].filter(Boolean).join(' · ') }),
      kv('Stakes', t.stakes),
      kv('Involves', t.entityRefs.map((id) => nameOf(s, id)).join(', ')),
      t.notes.length ? el('ul', { class: 'facts' }, t.notes.map((n) => el('li', { text: n }))) : null,
    ]),
  );
}

function memory(p: SidePanelProps): HTMLElement[] {
  const s = p.state;
  const arc = selectArc(s);
  const chapters = selectChapters(s);
  const pins = new Set(selectPlayerPins(s));
  const pending = chapters.filter((c) => c.status === 'summaryPending').length;
  const facts = selectFacts(s);
  const out: HTMLElement[] = [];
  out.push(el('h3', { text: 'Arc' }), arc ? el('p', { text: arc.text }) : el('p', { class: 'hint', text: 'Written when the first chapter closes.' }));
  out.push(el('h3', { text: `Chapters (open one started at turn ${Math.max(1, s.memory.current.startTurn)})` }));
  if (pending) {
    const btn = el('button', { class: 'secondary', text: `Retry ${pending} pending summar${pending === 1 ? 'y' : 'ies'}`, on: { click: p.retrySummaries } });
    btn.disabled = p.busy;
    out.push(btn);
  }
  if (!chapters.length) out.push(el('p', { class: 'hint', text: 'No closed chapters yet.' }));
  for (const c of [...chapters].reverse()) {
    out.push(
      el('div', { class: 'card' }, [
        el('div', { class: 'card-title' }, [el('strong', { text: `Turns ${c.turnRange[0]}-${c.turnRange[1]}` }), el('span', { class: `rel ${c.status === 'closed' ? 'rel-friendly' : 'rel-unfriendly'}`, text: c.status === 'closed' ? 'summarized' : 'summary pending' })]),
        el('div', { class: 'hint', text: `${formatDate(c.dayRange[0])} to ${formatDate(c.dayRange[1])} · closed: ${c.closeReason}` }),
        c.summary ? el('p', { text: c.summary }) : null,
        kv('People', c.entityIds.map((id) => nameOf(s, id)).join(', ')),
        kv('Places', c.locationIds.map((id) => nameOf(s, id)).join(', ')),
      ]),
    );
  }
  out.push(el('h3', { text: 'Facts' }), el('p', { class: 'hint', text: 'Pinned facts are always sent to the GM.' }));
  if (!facts.length) out.push(el('p', { class: 'hint', text: 'No facts yet.' }));
  for (const f of [...facts].reverse()) {
    const box = el('input', { attrs: { type: 'checkbox', 'aria-label': 'Pin' } });
    box.checked = pins.has(f.id);
    box.disabled = p.busy;
    box.addEventListener('change', () => p.playerEvents([{ type: 'factPinned', factId: f.id, pinned: box.checked }]));
    out.push(
      el('label', { class: 'fact' }, [box, el('span', {}, [el('strong', { text: `${nameOf(s, f.aboutRef)}: ` }), f.text, el('span', { class: 'hint', text: ` (${f.importance}, turn ${f.turn})` })])]),
    );
  }
  return out;
}

function review(p: SidePanelProps): HTMLElement[] {
  const s = p.state;
  const items = selectOpenReview(s);
  if (!items.length) return empty('Nothing to review. Names the GM or you use that match nobody known appear here.');
  const entities = [
    ...selectNpcs(s).map((n) => ({ id: n.id, label: `${n.name} (person)`, kind: 'npc' as const })),
    ...selectLocations(s).map((l) => ({ id: l.id, label: `${l.name} (place)`, kind: 'loc' as const })),
  ];
  return items.map((r) => (r.kind && r.kind !== 'name' ? wordReview(p, r) : nameReview(p, r, entities)));
}

/** Labels for the role and faction pickers (opt-1 A1): the ids read as words. */
const wordLabel = (id: string): string => id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

/**
 * A word the code could not read (m8-fixes A1, opt-1 A1). An NPC's species, role or faction: pick one, or dismiss to keep it as it
 * is ("other" / "unknown"). A fight's minion kind or terrain word: shown with what the code used, dismiss only.
 */
function wordReview(p: SidePanelProps, r: ReviewItem): HTMLElement {
  const npc = r.npcId ? p.state.npcs.byId[r.npcId] : undefined;
  const dismiss = (text: string): HTMLButtonElement => {
    const b = el('button', { class: 'secondary', text, on: { click: () => p.playerEvents([{ type: 'reviewResolved', reviewId: r.id, resolution: 'dismissed' }]) } });
    b.disabled = p.busy;
    return b;
  };
  if (r.kind === 'minion' || r.kind === 'terrain') {
    return el('div', { class: 'card' }, [
      el('div', { class: 'card-title' }, [el('strong', { text: `${r.kind === 'minion' ? 'Fighters' : 'Terrain'} "${r.name}"` })]),
      el('div', { class: 'hint', text: `turn ${r.turn} · ${r.context}` }),
      el('div', { class: 'row' }, [dismiss('Dismiss')]),
    ]);
  }
  const pickers: Record<'species' | 'role' | 'faction', { ids: readonly string[]; label: (x: string) => string; event: (id: string, v: string) => GameEvent; kept: string }> = {
    species: { ids: SPECIES_IDS.filter((x) => x !== 'unknown' && x !== 'other'), label: speciesLabel, event: (id, v) => ({ type: 'npcSpeciesSet', npcRef: id, species: v }), kept: 'other' },
    role: { ids: NPC_ROLES.filter((x) => x !== 'other'), label: wordLabel, event: (id, v) => ({ type: 'npcRoleSet', npcRef: id, role: v }), kept: 'other' },
    faction: { ids: FACTIONS.filter((x) => x !== 'unknown'), label: wordLabel, event: (id, v) => ({ type: 'npcFactionSet', npcRef: id, faction: v }), kept: 'unknown' },
  };
  const kind = (r.kind ?? 'species') as keyof typeof pickers;
  const k = pickers[kind];
  const title = kind[0]!.toUpperCase() + kind.slice(1);
  const select = el('select', { attrs: { 'aria-label': `${title} for ${npc?.name ?? r.name}` } }, [
    el('option', { text: `${title}...`, attrs: { value: '' } }),
    ...k.ids.map((x) => el('option', { text: k.label(x), attrs: { value: x } })),
  ]);
  const set = el('button', { class: 'secondary', text: `Set ${kind}`, on: { click: () => {
    if (!select.value || !npc) return;
    p.playerEvents([k.event(npc.id, select.value), { type: 'reviewResolved', reviewId: r.id, resolution: 'mapped', entityRef: npc.id }]);
  } } });
  set.disabled = p.busy || !npc;
  return el('div', { class: 'card' }, [
    el('div', { class: 'card-title' }, [el('strong', { text: `${title} "${r.name}"` })]),
    el('div', { class: 'hint', text: `turn ${r.turn} · ${npc ? `${npc.name}, kept as "${k.kept}" until settled` : r.context}` }),
    el('div', { class: 'row' }, [select, set, dismiss(`Keep as ${k.kept}`)]),
  ]);
}

function nameReview(p: SidePanelProps, r: ReviewItem, entities: readonly { id: string; label: string; kind: 'npc' | 'loc' }[]): HTMLElement {
  {
    const select = el('select', { attrs: { 'aria-label': `Map ${r.name} to` } }, [
      el('option', { text: 'Map to...', attrs: { value: '' } }),
      ...entities.map((e) => el('option', { text: e.label, attrs: { value: e.id } })),
    ]);
    const map = (): void => {
      const target = entities.find((e) => e.id === select.value);
      if (!target) return;
      const alias: GameEvent = target.kind === 'npc' ? { type: 'npcAliasAdded', npcRef: target.id, alias: r.name } : { type: 'locationAliasAdded', locationRef: target.id, alias: r.name };
      p.playerEvents([alias, { type: 'reviewResolved', reviewId: r.id, resolution: 'mapped', entityRef: target.id }]);
    };
    const btn = (text: string, onClick: () => void, cls = 'secondary'): HTMLButtonElement => {
      const b = el('button', { class: cls, text, on: { click: onClick } });
      b.disabled = p.busy;
      return b;
    };
    return el('div', { class: 'card' }, [
      el('div', { class: 'card-title' }, [el('strong', { text: r.name })]),
      el('div', { class: 'hint', text: `turn ${r.turn} · from ${r.context}` }),
      el('div', { class: 'row' }, [
        select,
        btn('Map', map),
        btn('New person', () => p.playerEvents([{ type: 'npcCreatedByPlayer', name: r.name }, { type: 'reviewResolved', reviewId: r.id, resolution: 'created', entityRef: r.name }])),
        btn('New place', () => p.playerEvents([{ type: 'locationCreatedByPlayer', name: r.name }, { type: 'reviewResolved', reviewId: r.id, resolution: 'created', entityRef: r.name }])),
        btn('Dismiss', () => p.playerEvents([{ type: 'reviewResolved', reviewId: r.id, resolution: 'dismissed' }])),
      ]),
    ]);
  }
}

// ---------------------------------------------------------------- debug

function sectionTable(r: ContextReport): HTMLElement {
  const rows = r.sections.map((sec) =>
    el('tr', { class: sec.cap !== null && sec.tokens > sec.cap ? 'over' : '' }, [
      el('td', { text: sec.name }),
      el('td', { class: 'num', text: String(sec.tokens) }),
      el('td', { class: 'num', text: sec.cap !== null ? String(sec.cap) : '-' }),
      el('td', { class: 'num', text: String(sec.included.length) }),
      el('td', { class: 'num', text: String(sec.dropped.length) }),
    ]),
  );
  return el('table', { class: 'debug' }, [
    el('tr', {}, ['Section', 'Est. tokens', 'Cap', 'Items', 'Dropped'].map((h) => el('th', { text: h }))),
    ...rows,
    el('tr', { class: 'total' }, [el('td', { text: 'total (estimated)' }), el('td', { class: 'num', text: String(r.estimatedTokens) }), el('td', { text: '' }), el('td', { text: '' }), el('td', { text: '' })]),
    el('tr', { class: 'total' }, [el('td', { text: 'actual input tokens' }), el('td', { class: 'num', text: r.actualInputTokens !== null ? String(r.actualInputTokens) : 'n/a' }), el('td', { text: '' }), el('td', { text: '' }), el('td', { text: '' })]),
  ]);
}

function sectionDetails(sec: SectionReport): HTMLElement | null {
  if (!sec.included.length && !sec.dropped.length) return null;
  const line = (i: SectionReport['included'][number]): string => `${i.id}  ${i.tokens} tok${i.score !== undefined ? `  score ${i.score}` : ''}${i.note ? `  (${i.note})` : ''}`;
  return el('details', { class: 'log' }, [
    el('summary', { text: `${sec.name}: ${sec.included.length} included, ${sec.dropped.length} dropped` }),
    el('pre', { text: [...sec.included.map(line), ...(sec.dropped.length ? ['-- dropped --', ...sec.dropped.map(line)] : [])].join('\n') }),
  ]);
}

function reportBlock(title: string, r: ContextReport): HTMLElement {
  return el('div', { class: 'card' }, [
    el('div', { class: 'card-title' }, [el('strong', { text: title }), el('span', { class: 'hint', text: `${r.model} · ${r.ratio} chars/token` })]),
    sectionTable(r),
    ...r.sections.map(sectionDetails),
  ]);
}

function debug(p: SidePanelProps): HTMLElement[] {
  const out: HTMLElement[] = [];
  const withReports = p.history.filter((h) => h.context?.narrative || h.context?.intent).slice(-5).reverse();
  out.push(el('h3', { text: 'What was sent (newest turns)' }));
  if (!withReports.length) out.push(el('p', { class: 'hint', text: 'No reports yet (turns played before M2 have none).' }));
  for (const h of withReports) {
    out.push(el('div', { class: 'hint', text: `Turn ${h.turn ?? '?'}: ${h.input.kind === 'typed' ? h.input.text : h.input.kind === 'choice' ? h.input.choice.label : 'opening'}${h.chapterClosed ? ` · closed ${h.chapterClosed.chapterId} (${h.chapterClosed.reason})` : ''}` }));
    if (h.context?.intent) out.push(reportBlock('Intent call', h.context.intent));
    if (h.context?.narrative) out.push(reportBlock('Narrative call', h.context.narrative));
  }
  if (p.summaryLog.length) {
    out.push(el('h3', { text: 'Summary calls (this session)' }));
    for (const s of [...p.summaryLog].reverse()) {
      out.push(el('div', { class: 'card' }, [el('div', { text: `${s.chapterId}: ${s.ok ? 'ok' : `failed: ${s.error ?? ''}`}` }), s.report ? sectionTable(s.report) : null]));
    }
  }
  out.push(el('h3', { text: 'Full requests (this session, newest first)' }));
  if (!p.debugRequests.length) out.push(el('p', { class: 'hint', text: 'Kept in memory only for the last requests of this session.' }));
  for (const r of [...p.debugRequests].reverse()) {
    out.push(
      el('details', { class: 'log' }, [
        el('summary', { text: `${r.callType} · ${r.report.estimatedTokens} est. tokens${r.report.actualInputTokens !== null ? ` · ${r.report.actualInputTokens} actual` : ''}` }),
        el('pre', { text: [`--- SYSTEM ---\n${r.system}`, ...r.messages.map((m) => `--- ${m.role.toUpperCase()} ---\n${m.text}`)].join('\n\n') }),
      ]),
    );
  }
  return out;
}

/** A species id's readable name (the species table's, else the id spelled out). */
function speciesLabel(id: string): string {
  const snake = id.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
  return SPECIES_BY_ID.get(id)?.name ?? SPECIES_BY_ID.get(snake)?.name ?? id.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}

/** The sheet's form plan rows (A13, D-601): what is trained now, the plan in words, and its editor. */
function formPlanRows(s: GameState, p: { playerEvents(events: GameEvent[]): void }): (HTMLElement | null)[] {
  const c = selectCharacter(s);
  if (c.path !== 'jedi' && c.path !== 'sith') return [];
  const young = s.ranks.rank === 'initiate' || s.ranks.rank === 'acolyte';
  const words = (plan: Readonly<Record<string, number>>): string =>
    Object.entries(plan)
      .filter(([, h]) => h > 0)
      .sort((x, y) => y[1] - x[1])
      .map(([f, h]) => `${SKILL_BY_ID.get(f)?.name ?? f} ${Math.round(h * 100) / 100} h`)
      .join(', ');
  const plan = c.formPlan ? (s.ranks.rank === 'padawan' || s.ranks.rank === 'apprentice' || young ? c.formPlan.padawan : c.formPlan.knight) : null;
  const editor = formPlanEditor(PADAWAN_PLAN_HOURS, c.formPlan?.padawan ?? DEFAULT_FORM_PLAN, () => undefined);
  const today = selectPlanToday(s);
  const soloNow = today.filter((x) => x.with === 'solo').reduce((a, x) => a + x.hours, 0);
  const box = el('details', {}, [
    el('summary', { text: 'Change the form plan' }),
    el('div', { class: 'hint', text: `${PADAWAN_PLAN_HOURS} h a day from Padawan: 2 h with the master, 1 h solo; the largest share trains with the master.${today.length && soloNow < 1 - 1e-9 ? ` At this age the solo hour is ${Math.round(soloNow * 100) / 100} h (the full hour from 18), so the plan's last ${Math.round((1 - soloNow) * 100) / 100} h waits until then.` : ''}` }),
    editor.node,
    el('button', { class: 'small', text: 'Save form plan', on: { click: () => p.playerEvents([{ type: 'formPlanSet', plan: editor.read() }]) } }),
  ]);
  return [
    young ? kv('Training now', s.character.path === 'sith' ? 'the warblade class (Form I)' : 'Shii-Cho; survey of Forms I-VI from 10') : null,
    // The plan's largest form becomes the main form at the promotion (m9-formplan G19, D-708).
    young && selectPlannedMainForm(s) ? kv('Main form from Padawan', SKILL_BY_ID.get(selectPlannedMainForm(s)!)?.name ?? selectPlannedMainForm(s)!) : null,
    plan ? kv(young ? 'Form plan (from Padawan)' : 'Form plan', words(plan)) : null,
    // As the day trains it now (m9-playtest5b item 2): the solo hour is 0.5 h to 17 (D-431).
    today.length ? kv('Trained daily now', today.map((x) => `${SKILL_BY_ID.get(x.form)?.name ?? x.form} ${Math.round(x.hours * 100) / 100} h ${x.with === 'master' ? 'with the master' : 'solo'}`).join(', ')) : null,
    box,
  ];
}

/** The Rank card's Padawan path rows: the cave's choice, the design screen, the rebuild date, the tournament and the master's reason. */
function padawanPathRows(s: GameState, send: (e: GameEvent) => void, busy: boolean, playTrial: (label: string, e: GameEvent, minutes: number) => void): (HTMLElement | null)[] {
  const g = selectGathering(s);
  const rows: (HTMLElement | null)[] = [];
  if (g?.status === 'due' && g.obstacle) {
    const label: Readonly<Record<string, string>> = { face: 'Face it', still: 'Be still and wait', withdraw: 'Step back, then return' };
    rows.push(
      el('div', { class: 'kv' }, [el('span', { class: 'k', text: 'The Gathering: ' }), `${g.site}'s crystal caves. ${g.obstacle.text}.`]),
      el('div', { class: 'train-row' }, CAVE_APPROACHES.map((a) => el('button', { class: 'small', text: label[a] ?? a, attrs: busy ? { disabled: 'true' } : {}, on: { click: () => send({ type: 'gatheringCaveEntered', approach: a }) } }))),
    );
  }
  // Before the Ruusan Reformation (D-611): the teaching master's crystal; the build is the second Initiate Trial.
  if (g?.status === 'trialFailed') rows.push(el('div', { class: 'hint', text: `The lightsaber build failed, and with it this attempt at the Trials. ${g.givenBy ?? 'Your master'}'s ${(g.crystalName ?? '').replace(/\s+crystals?$/i, '')} crystal is kept for the retake.` }));
  if (g && (g.status === 'crystal' || g.status === 'rebuild' || g.status === 'trialBuild')) {
    const pick = (label: string, options: readonly string[]): HTMLSelectElement => el('select', { attrs: { 'aria-label': label } }, options.map((o) => el('option', { text: o, attrs: { value: o } }))) as HTMLSelectElement;
    const style = pick('Hilt style', HILT_DESIGN.style);
    // Rare materials need rank (m9-overnight 3.5): an Initiate or Padawan has the Temple's standard training materials.
    const material = pick('Material', hiltMaterialsFor(s.ranks.rank));
    const length = pick('Length', HILT_DESIGN.length);
    const emitter = pick('Emitter', HILT_DESIGN.emitter);
    rows.push(
      el('div', { class: 'kv' }, [el('span', { class: 'k', text: 'Your crystal: ' }), `${g.crystalName}, ${g.colour}${g.status === 'trialBuild' && g.givenBy ? ` (from ${g.givenBy})` : ''}`]),
      g.status === 'rebuild' ? el('div', { class: 'hint', text: `The first build failed; the crystal is kept. Rebuilt on the next free day (${g.rebuildDay !== null ? formatDate(g.rebuildDay) : 'soon'}).` }) : null,
      g.status === 'trialBuild' ? el('div', { class: 'hint', text: 'The second Initiate Trial: build your lightsaber (no Gathering before the Ruusan Reformation). A failed build fails this attempt at the Trials.' }) : null,
      el('div', { class: 'hint', text: 'Design the hilt (a curved hilt suits Makashi; the rest is your own look). The build is a test of Force Control.' }),
      el('div', { class: 'train-row' }, [style, material, length, emitter]),
      el('button', { class: 'small', text: g.status === 'rebuild' ? 'Keep this design for the rebuild' : g.status === 'trialBuild' ? 'Build the lightsaber (the second trial)' : 'Build the lightsaber', attrs: busy ? { disabled: 'true' } : {}, on: { click: () => { const e = { type: 'lightsaberDesigned', design: { style: style.value, material: material.value, length: length.value, emitter: emitter.value } } as never as GameEvent; if (g.status === 'rebuild') send(e); else playTrial(g.status === 'trialBuild' ? 'Build the lightsaber (the second trial)' : 'Build the lightsaber', e, 240); } } }),
    );
  }
  // The tournament is played on the duel panel, round by round (D-608); Resolve to end there resolves the rest of a round.
  if (selectTournamentOpen(s)) rows.push(el('button', { text: 'Fight in the Apprentice Tournament', attrs: { title: 'Two one-on-one bouts and the free-for-all, played on the duel panel (Resolve to end resolves the rest of a round)', ...(busy ? { disabled: 'true' } : {}) }, on: { click: () => send({ type: 'tournamentFought' }) } }));
  const run = selectTournamentRun(s);
  if (run) rows.push(el('div', { class: 'hint', text: `The Apprentice Tournament: round ${run.round + 1} of 3 (${run.round === 2 ? 'the free-for-all' : `against ${run.opponents[run.round] ?? 'an entrant'}`}), on the duel panel.` }));
  // The Service Corps encounter (D-612): the Knight and the crisis, and how to meet it.
  const enc = selectCorpsEncounter(s);
  if (enc) {
    const words: Readonly<Record<string, string>> = { steady: 'Take charge, calmly', bold: 'Rush in', wait: 'Hold back for the Knight' };
    rows.push(
      el('div', { class: 'kv' }, [el('span', { class: 'k', text: 'At your Corps posting: ' }), `${enc.knight.name}, a Jedi ${enc.knight.type} ${enc.mission}, is here when ${enc.crisis}.`]),
      el('div', { class: 'train-row' }, CORPS_APPROACHES.map((a) => el('button', { class: 'small', text: words[a] ?? a, attrs: busy ? { disabled: 'true' } : {}, on: { click: () => send({ type: 'corpsEncounterMet', approach: a }) } }))),
    );
  }
  const reason = selectLastMasterReason(s);
  if (reason) rows.push(el('div', { class: 'hint', text: reason }));
  // Where the new master is and what comes next (m9-playtest3 item 1a, 1d): the same state the travel choice and the narrator read.
  const status = selectMasterStatusLine(s);
  if (status) rows.push(el('div', { class: 'hint', text: status }));
  // After the Initiate Trials (item 2): what comes next.
  const next = selectAfterTrialsLine(s);
  if (next) rows.push(el('div', { class: 'hint', text: next }));
  // A selection that chose no one: what the masters saw (D-610 b).
  const temper = s.ranks.rank === 'initiate' ? selectLastTemperNote(s) : null;
  if (temper) rows.push(el('div', { class: 'hint', text: `At the last selection ${temper}.` }));
  return rows;
}
