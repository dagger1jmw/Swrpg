// Context building (architecture §5, M2): prompt sections + state + recent raw turns + memory +
// lore + arc, each section held to its token cap (src/ai/context.config.ts), with a per-section
// report for the debug view. Pure; never mutates state. Replaces the minimal M1 builder (D-74).
import { CONTEXT_CAPS, HISTORY_STEP, JUMP_CAPS, JUMP_REPORT_MAX_EVENTS, JUMP_REPORT_MAX_SKILLS, HISTORY_NARRATIVE_MAX_CHARS, MAX_RAW_TURNS, SUMMARY_INPUT_CAP_TOKENS, type SectionName } from '../ai/context.config';
import { daysWords, type MontageReport } from '../state/montageReport';
import { handoffLines, selectCanonInCampaign, selectCaptivity, selectCaptivityNews, selectEraRules, selectShipImpounded, selectControl, selectLeaders, selectOrderSeat, selectTimelineHandoff, selectUntoldWorldEvents } from '../features/world/selectors';
import { PROMPTS } from '../ai/prompts';
import type { CallType, Message } from '../ai/provider';
import { makeEstimator } from '../ai/tokenRatio';
import { normalizeAlias, normalizeText } from '../engine/aliases';
import { dateFromAbsDay, formatClock, formatDate, formatYear, lightAt, timeOfDayLabel } from '../engine/calendar';
import { COVERT_ESCALATION, ORDER_POWER_RULES } from '../data/orderPowerRules';
import { onRecordAt, onRecordFor } from '../data/canonPlacements';
import { blockadeLines, describeTravel } from './travel';
import { selectDroidLines, selectDroidRule, selectDroids } from '../features/droids/selectors';
import { selectBattleLines } from '../features/battles/selectors';
import { SHIP_RULE, selectShipLines } from '../features/ships/selectors';
import { selectTacticLines } from '../features/tactics/selectors';
import { selectTraitLines } from '../features/traits/selectors';
import { selectEconomyLines, selectEconomyRule } from '../features/economy/selectors';
import { AI_FLAGS } from '../features/flags';
import { activeParts } from '../ai/schemas/parts';
import { rankErasAt } from '../data/eraRanks';
import { closedWorlds, mapSide, WORLD_STATES, worldStateAt } from '../data/galaxyMap';
import { healingFluidAt } from '../data/health.config';
import { holocronLine, holocronsAt } from '../data/holocrons';
import { CANON_BY_ID } from '../data/canonNpcs';
import { OLD_BODY_H, oldWords } from '../data/lifespan.config';
import { canonDepartureWords, canonOffBoard, canonStatusAt } from '../engine/canonRoster';
import { findCanonEntity } from '../lore/retrieve';
import { FATE_ACT_NOTE, NARRATION_LENGTH, STRIKE_AT, SUBDUE_TEXT, type SubdueMode } from '../data/combat.config';
import { selectIsDying, selectIsSpent, selectLasting, selectStatusLabel, selectWounds } from '../features/health/selectors';
import type { CombatDraft } from './combatTurn';
import { describeHold, duelPace, holdLine, pursuitLine } from './holdFacts';
import { combatFacts, fightHighlights, narrationParagraphs, toldExchanges, weaponText } from './combatFacts';
import { partText } from '../engine/duel';
import { lastingState, type LastingInjury, type LastingState } from '../engine/lasting';
import { woundLabel, type Wound } from '../engine/wounds';
import { rollLine, type CheckCard } from '../engine/rolls';
import { ACTIVITIES } from '../data/activities';
import { archetypeDef } from '../data/archetypes';
import { SKILL_BY_ID, SKILL_IDS } from '../data/skills';
import { speciesDef, speciesTableId } from '../data/species';
import { traitsOf } from '../data/speciesTraits';
import { PC_REF, selectAgeWords, selectCharacter, selectCharacterName, selectHumanAge, selectIsTestCharacter } from '../features/character/selectors';
import { pendingScenario } from './devScenario';
import { selectFatigue } from '../features/health/selectors';
import { selectAgeing, selectForceCountShown, selectGriefMult, selectSkillViews, selectStateOfMind, selectTierBeats } from '../features/progression/selectors';
import { selectCovertEscalation, selectRankName, selectTrialsHeldUntil } from '../features/ranks/selectors';
import { rankStateLine } from '../features/ranks/selectors';
import { selectFamilyLine } from '../features/traits/selectors';
import { REGISTRY } from '../state/registry';
import { selectDutyLine } from '../features/duty/selectors';
import { selectNow } from '../features/clock/selectors';
import { selectCurrentLocationId, selectLocationChain, selectLocations } from '../features/locations/selectors';

import { selectArc, type Chapter } from '../features/memory/selectors';
import { selectNpcPronouns, selectNpcs } from '../features/npcs/selectors';
import { selectMoodTags, selectPacingLevel, selectPresentNpcIds, selectSettlingIn, selectStaleness } from '../features/pacing/selectors';
import { selectOpenThreads } from '../features/threads/selectors';
import { LORE_INDEX } from '../lore';
import type { LoreIndex } from '../lore/parse';
import { retrieveLore } from '../lore/retrieve';
import { memoryItems, mentionedEntityIds, retrieveMemory } from '../memory/retrieve';
import type { GameState } from '../state/gameState';
import { describeInput, type TurnInput, type TurnRecord } from './record';
import type { TurnDraft } from './resolve';

// ---------------------------------------------------------------- report

export interface ContextItem {
  id: string;
  tokens: number;
  score?: number;
  note?: string;
}

export interface SectionReport {
  name: SectionName | 'resolved' | 'input' | 'schema';
  /** Null for the small uncapped parts. */
  cap: number | null;
  tokens: number;
  included: ContextItem[];
  dropped: ContextItem[];
}

export interface ContextReport {
  callType: CallType;
  /** The model the estimate was made for (the call may fall back to another). */
  model: string;
  ratio: number;
  sections: SectionReport[];
  estimatedTokens: number;
  /** Characters sent (system + messages + schema), for ratio calibration. */
  chars: number;
  /** Gemini promptTokenCount, filled in after the call. */
  actualInputTokens: number | null;
}

export interface BuiltRequest {
  system: string;
  messages: Message[];
  report: ContextReport;
}

export interface BuildOptions {
  model: string;
  /** Characters per token for this model (calibrated, D-86). */
  ratio: number;
  /** Characters of the response JSON Schema (counted, uncapped). */
  schemaChars?: number;
  lore?: LoreIndex;
  /** A retry after the narration check (D-197): the contradictions found in the discarded narration. */
  correction?: readonly string[];
  /** The turn's schema parts when the caller has them (D-520); else worked out here the same way. */
  parts?: ReadonlySet<string>;
}

type Estimate = (text: string) => number;

function finishReport(callType: CallType, opts: BuildOptions, sections: SectionReport[], system: string, messages: readonly Message[]): ContextReport {
  const schemaChars = opts.schemaChars ?? 0;
  if (schemaChars > 0) sections.push({ name: 'schema', cap: null, tokens: Math.ceil(schemaChars / opts.ratio), included: [], dropped: [] });
  const chars = system.length + messages.reduce((a, m) => a + m.text.length, 0) + schemaChars;
  return {
    callType,
    model: opts.model,
    ratio: opts.ratio,
    sections,
    estimatedTokens: sections.reduce((a, s) => a + s.tokens, 0),
    chars,
    actualInputTokens: null,
  };
}

const section = (name: SectionReport['name'], cap: number | null, text: string, est: Estimate, included: ContextItem[] = [], dropped: ContextItem[] = []): SectionReport => ({
  name,
  cap,
  tokens: text ? est(text) : 0,
  included,
  dropped,
});

// ---------------------------------------------------------------- state block

/** IDs to list first: the scene, what the player referenced or mentioned, where they are, open threads. */
function focusIds(state: GameState, referencedIds: readonly string[], playerText: string): string[] {
  return [
    ...selectPresentNpcIds(state),
    ...referencedIds,
    ...mentionedEntityIds(state, playerText),
    ...selectLocationChain(state, selectCurrentLocationId(state)).map((l) => l.id),
    ...selectOpenThreads(state).map((t) => t.id),
    // The character's master, present or not (opt-1 B3): a focus ID that always fits.
    ...(state.ranks.masterId ? [state.ranks.masterId] : []),
  ];
}

const npcLasting = (n: { health?: unknown }): LastingState => {
  const h = n.health as { wounds?: Wound[]; lasting?: LastingInjury[] } | null | undefined;
  return lastingState(h?.wounds ?? [], h?.lasting ?? []);
};

/**
 * The lasting state of everyone the narration may be about (D-237): the player character, the NPCs present, and the
 * NPCs whose fate is being chosen. Read by the narration check; only those with something missing are listed.
 */
export function lastingStates(state: GameState): { name: string; pc: boolean; cannotStand: boolean; missing: string[] }[] {
  const out: { name: string; pc: boolean; cannotStand: boolean; missing: string[] }[] = [];
  const own = lastingState(selectWounds(state), selectLasting(state));
  if (own.missing.length) out.push({ name: selectCharacterName(state), pc: true, cannotStand: own.cannotStand, missing: own.missing });
  const ids = new Set([...selectPresentNpcIds(state), ...state.combat.fates.map((f) => f.npcId)]);
  for (const id of ids) {
    const n = state.npcs.byId[id];
    if (!n) continue;
    const l = npcLasting(n);
    if (l.missing.length) out.push({ name: n.name, pc: false, cannotStand: l.cannotStand, missing: l.missing });
  }
  return out;
}

function idLines(state: GameState, focus: readonly string[]): Map<string, string> {
  const lines = new Map<string, string>();
  const npcs = [...selectNpcs(state)].sort((a, b) => b.lastSeenDay - a.lastSeenDay || a.id.localeCompare(b.id));
  const locs = [...selectLocations(state)].sort((a, b) => b.introducedTurn - a.introducedTurn || a.id.localeCompare(b.id));
  const threads = [...selectOpenThreads(state)].sort((a, b) => b.lastTurn - a.lastTurn || a.id.localeCompare(b.id));
  const all = new Map<string, string>();
  // Lasting state travels with the NPC into later scenes (D-237): a spared or captured fighter keeps a missing limb.
  // Each NPC's pronouns with the name (m9-playtest4 item 9).
  for (const n of npcs) all.set(n.id, `${n.id} = ${n.name} (${selectNpcPronouns(state, n.id).label}, ${n.role}${n.status !== 'active' ? `, ${n.status}` : ''}${npcLasting(n).text.length ? `; ${npcLasting(n).text.join('; ')}` : ''})`);
  for (const l of locs) all.set(l.id, `${l.id} = ${l.name} (${l.kind})`);
  for (const t of threads) all.set(t.id, `${t.id} = "${t.title}" (open thread)`);
  for (const id of focus) if (all.has(id)) lines.set(id, all.get(id)!);
  for (const [id, line] of all) if (!lines.has(id)) lines.set(id, line);
  return lines;
}

const PATH_LABEL: Record<string, string> = { jedi: 'Jedi', sith: 'Sith', outsider: 'Force-sensitive outsider', career: 'non-Force career' };

function characterLine(state: GameState): string {
  const c = selectCharacter(state);
  const trained = c.trainingStartAge === null ? 'untrained' : `${archetypeDef(c.archetype).name}, trained since age ${Math.round(c.trainingStartAge)}`;
  return `${speciesDef(c.speciesId).name}, ${PATH_LABEL[c.path] ?? c.path}, rank ${selectRankName(state)}, ${trained}`;
}

/**
 * The character's midi-chlorian count (D-704), for Force users only: a design value the narrator may say only in a medical test
 * (the Temple's or the order's) or when the sheet comes up. The narrator never invents a count, for anyone.
 */
function countLines(state: GameState): string[] {
  const n = selectForceCountShown(state);
  return n === null ? [] : [`Midi-chlorian count: ${n.toLocaleString('en-US')} (the Temple's or the order's measure; say it only in a medical test or when asked about the sheet; never invent a count for anyone)`];
}

/** The species traits the narrator must respect (D-473): the player's and those present, each species once, at most four. */
function speciesLines(state: GameState): string[] {
  const year = dateFromAbsDay(selectNow(state).day).year;
  const ids = new Set([selectCharacter(state).speciesId, ...selectPresentNpcIds(state).map((id) => speciesTableId(state.npcs.byId[id]?.speciesId ?? 'human'))]);
  return [...ids]
    .map((id) => ({ id, traits: traitsOf(id, year) }))
    .filter((x) => x.traits.length > 0)
    .slice(0, 4)
    .map((x) => `Species ${speciesDef(x.id).name}: ${x.traits.map((t) => t.text).join('; ')}`);
}

/** Tiredness labels and the state of mind (labels only; numbers stay in the engine). */
function conditionLine(state: GameState): string {
  const f = selectFatigue(state);
  const grief = selectGriefMult(state) < 1 ? ', grieving' : '';
  return `Condition: physical ${f.labels.p}, mental ${f.labels.m}, Force ${f.labels.f}; state of mind ${selectStateOfMind(state)}${grief}`;
}

/** Health (health §6): the derived status, wounds and lasting injuries, dying or dead. No numbers but the status label. */
function healthLine(state: GameState): string {
  if (state.health.death) return `Health: DEAD (${state.health.death.cause}). The story of this character has ended.`;
  const wounds = selectWounds(state);
  const parts = wounds.map((w) => `${woundLabel(w)} ${w.part}`);
  const lasting = selectLasting(state).map((l) => `${l.kind} (${Math.round(l.adaptation * 100)}% adapted)`);
  const dying = selectIsDying(state) ? '; DYING unless stabilized' : '';
  return `Health: ${selectStatusLabel(state)}${selectIsSpent(state) ? ', spent' : ''}${parts.length ? `; wounds: ${parts.join(', ')}` : ''}${lasting.length ? `; lasting injuries: ${lasting.join(', ')}` : ''}${dying}`;
}

/** A fight in progress (rolls §3): who is fighting whom, their status and the advantage. */
/** The player's captors while they are held (D-242, D-471): a fight's winners or a blockade's. Null when free. */
export function selectCaptors(state: GameState): { group: string; kind: string | null; names: readonly string[]; weapon?: string | undefined; blockade?: true } | null {
  const c = selectCaptivity(state);
  if (!c || state.combat.active) return null;
  return { group: c.group, kind: c.kind, names: c.names, ...(c.weapon ? { weapon: c.weapon } : {}), ...(c.source === 'blockade' ? { blockade: true as const } : {}) };
}

/**
 * The Jedi Order's rules on powers for a Jedi (D-346, D-436): the forbidden powers in force, the permissions held, and any
 * covert study the Order has discovered. The engine enforces them; the narrator only knows them.
 */
function orderPowersLine(state: GameState): string | null {
  if (state.character.path !== 'jedi') return null;
  const year = dateFromAbsDay(state.clock.now.day).year;
  const forbidden = Object.entries(ORDER_POWER_RULES)
    .filter(([, r]) => r.status === 'forbidden' && (r.fromYear === undefined || year >= r.fromYear) && (r.untilYear === undefined || year < r.untilYear))
    .map(([id]) => SKILL_BY_ID.get(id)?.name ?? id);
  const permitted = (state.ranks.powerPermissions ?? []).map((id) => SKILL_BY_ID.get(id)?.name ?? id);
  const found = [...new Set((state.ranks.covertDiscoveries ?? []).map((d) => SKILL_BY_ID.get(d.abilityId)?.name ?? d.abilityId))];
  const penalty = Math.round(state.ranks.reputationPenalty ?? 0);
  // D-448: the escalation reached (the engine tracks it; the narrator plays the consequences in the story).
  const esc = selectCovertEscalation(state);
  const reached = esc.flags.map((f) => COVERT_ESCALATION.find((x) => x.flag === f)!.text);
  // D-454: the hold on the Knight Trials, while it runs (the engine enforces it).
  const held = selectTrialsHeldUntil(state);
  return `Order rules on powers: dark-side powers are never taught${forbidden.length ? `; forbidden without a Master's permission: ${forbidden.join(', ')}` : ''}${permitted.length ? `; permitted to you: ${permitted.join(', ')}` : ''}${found.length ? `; the Order knows of your covert study of ${found.join(', ')}${penalty > 0 ? ` (standing -${penalty})` : ''}; discoveries ${esc.count}, consequences reached: ${reached.join(', ')}${held !== null ? `; the Knight Trials are held back until ${formatDate(held)} (enforced)` : ''}` : ''}`;
}

function captiveLine(state: GameState): string | null {
  const c = selectCaptors(state);
  if (!c) return null;
  const who = `${c.group}${c.kind && c.names.length ? ` (${c.names.join(', ')})` : ''}${c.weapon ? `, armed with ${c.weapon} and no other weapons` : ''}`;
  const ship = c.blockade && selectShipImpounded(state) ? ' Their ship is impounded and its cargo seized.' : '';
  // m9-playtest6 item 5: a captivity ends only for a reason; captors never simply let the character go.
  const end = ' Only the engine ends the captivity, and only for a reason: an escape the player attempts, a rescue by the master or the Order, an exchange or a ransom. Captors never simply let the character go. Until RESOLVED or STATE says so they are not freed, and go nowhere the captors do not take them; offer no travel or "head back" choice.';
  return `CAPTIVE: the player character was captured by ${who} ${c.blockade ? 'at the blockade' : 'in the last fight'}. Name these captors, and no other kind of soldier or droid, until the character is free. A blow from a captor is a story event only: it does not wound the character.${ship}${end}`;
}

function combatLine(state: GameState): string | null {
  const a = state.combat.active;
  if (!a) return state.combat.pending ? 'COMBAT: a fight is about to begin (the engine resolves it this turn).' : null;
  const d = a.duel as { a: { name: string; pushing?: boolean }; opponents: { name: string; out: boolean; engagedElsewhere: boolean }[]; advantage: number; exchange: number };
  const opp = d.opponents.map((o) => `${o.name}${o.out ? ' (out)' : o.engagedElsewhere ? ' (fighting an ally)' : ''}`).join(', ');
  const track = d.advantage > 0 ? 'the player character has the upper hand' : d.advantage < 0 ? 'the opponent has the upper hand' : 'even';
  // Pushing through (m9-tune2 addendum 3e): the narrator describes it; the code decides its numbers.
  const push = d.a.pushing ? ` ${d.a.name} is pushing through: driving on past tiredness, burning strength fast (describe the effort; the engine decides what it costs and gains).` : '';
  return `COMBAT (${a.stakes}${a.sparring ? `, ${a.sparring} sparring` : ''}): ${d.a.name} against ${opp}; ${d.exchange} exchanges so far; ${track}.${push}${a.truceOffer ? ` A truce is on offer (${a.truceOffer}); the player has not answered.` : ''}`;
}

/** The character's skills by tier, strongest first (tiers only; the RESOLVED block carries any numbers). */
function skillsLine(state: GameState): string {
  const views = selectSkillViews(state)
    .filter((v) => v.level >= 1)
    .sort((a, b) => b.levelExact - a.levelExact)
    .slice(0, 14);
  // The Temple basics floor (D-615): the field skills a Temple-trained Jedi can do at a basic level whatever the training shows.
  const basics = selectSkillViews(state).filter((v) => v.basics > v.levelExact && v.basics >= 1);
  const floorLine = basics.length ? `; Temple basics (field skills at a basic level from the Initiate years): ${basics.map((v) => v.name).join(', ')} at ${Math.floor(basics[0]!.basics + 1e-9)}` : '';
  return `Skills by tier: ${views.length ? views.map((v) => `${v.name} ${v.tier}`).join(', ') : 'none trained'}${floorLine}`;
}

function beatsLines(state: GameState): string[] {
  const beats = selectTierBeats(state);
  if (!beats.length) return [];
  return [
    `Pending milestone beats (let the scene acknowledge one, e.g. a master's recognition, then send milestoneBeatAcknowledged): ${beats
      .map((b) => (b.tier === 0 ? `${b.id} = ${b.skillId}` : `${b.id} = ${SKILL_BY_ID.get(b.skillId)?.name ?? b.skillId} reached ${b.tier}`))
      .join('; ')}`,
  ];
}

/** Activity ids for the intent call (skills-and-activities.md §4); the engine checks unlocks. */
export function activitiesLine(): string {
  return `VALID ACTIVITIES (for train or study; id = name): ${ACTIVITIES.map((a) => `${a.id} = ${a.name}`).join('; ')}`;
}

/** What a state block carries beyond the turn's own state (opt-1 B). */
export interface StateBlockOptions {
  /**
   * The day-stable world lines (the Order's seat, rank names, leaders, control, canon figures here, closed worlds, the era rules of the
   * character's side). The narrative call sends them in its WORLD block before the history instead (opt-1 C1); the intent call keeps
   * them here. Default true.
   */
  world?: boolean;
  /** VALID SKILLS (opt-1 B2): only when the reply may name a skill by id. Default true (the intent call names skills). */
  validSkills?: boolean;
}

export function stateBlock(
  state: GameState,
  est: Estimate,
  cap: number = CONTEXT_CAPS.state,
  focus: readonly string[] = [],
  playerText = '',
  opts: StateBlockOptions = {},
): { text: string; report: SectionReport } {
  const withWorld = opts.world !== false;
  const now = selectNow(state);
  const chain = selectLocationChain(state, selectCurrentLocationId(state));
  const placeNames = chain.flatMap((l) => [l.name, ...l.aliases, l.region ?? ''].filter(Boolean));
  const bby = -dateFromAbsDay(now.day).year;
  const present = selectPresentNpcIds(state).map((id) => `${state.npcs.byId[id]?.name ?? id} (${id}; ${selectNpcPronouns(state, id).label})`);
  const mood = selectMoodTags(state);
  const base = [
    'STATE',
    `Character: ${selectCharacterName(state)} (${PC_REF}), ${selectAgeWords(state)}${oldBodyWords(state)}, ${characterLine(state)}`,
    ...speciesLines(state),
    ...countLines(state),
    conditionLine(state),
    healthLine(state),
    // m9-playtest6 item 8: the Temple has healers; a wounded Jedi there is treated in the Halls of Healing.
    ...(state.health.wounds.length && chain.some((l) => /jedi temple/i.test(l.name)) ? ['Healers: the Jedi Temple has its own, in the Halls of Healing; a wounded Jedi here is treated there.'] : []),
    ...(combatLine(state) ? [combatLine(state)!] : []),
    ...(captiveLine(state) ? [captiveLine(state)!] : []),
    ...(holdLine(state) ? [holdLine(state)!] : []),
    ...(pursuitLine(state) ? [pursuitLine(state)!] : []),
    skillsLine(state),
    ...beatsLines(state),
    // m9-playtest6 item 9: the galaxy's months, never an Earth month name ("August").
    `Date: ${formatDate(now.day)} (say "Month N", never an Earth month name)`,
    ...(withWorld ? worldStableLines(state) : []),
    ...(orderPowersLine(state) ? [orderPowersLine(state)!] : []),
    ...blockadeLines(state),
    ...selectEconomyLines(state),
    ...selectDroidLines(state),
    // A ship battle (m8-ship-battles, D-517): what the engine has, and crews that remember.
    ...selectBattleLines(state),
    // Ships (m8-ship-life, D-519): the character's ships, customs and ship news. The SHIPS, DROIDS, TACTICS and ECONOMY rules go with
    // their schema part (opt-1 B1: turnRules), not here.
    ...selectShipLines(state),
    ...(withWorld ? selectTacticLines(state) : []),
    // Starting traits (M8 item 16): the character's and the present NPCs', each with its narrator note.
    ...selectTraitLines(state, selectPresentNpcIds(state)),
    // A Temple-raised character's family (m9-playtest2 item 14, D-647).
    ...(selectFamilyLine(state) ? [selectFamilyLine(state)!] : []),
    ...boardSceneLines(state, bby, namedCanonIds(state, focus, playerText, bby)),
    ...holocronLines(state, placeNames, playerText),
    // The light at this hour (m9-playtest5b item 5: a night scene was told in morning light).
    `Time: ${formatClock(now.second)} (${timeOfDayLabel(now.second)}; ${lightAt(now.second)}: the light and the hour you describe match it)`,
    `Location: ${chain.length ? chain.map((l) => `${l.name} (${l.id})`).join(', in ') : 'not recorded yet (introduce it with locationIntroduced)'}`,
    `Present (the code's; your companions are only these, with pronouns; nobody from another world comes along unless listed): ${present.length ? present.join(', ') : 'nobody recorded'}`,
    `Pacing: ${selectPacingLevel(state)}`,
    ...storyFlowLines(state),
    // Every feature's own narrator lines (m9-playtest2, D-648: no code read FeatureModule.promptSection, so DUTY, RANK, HOME DAY,
    // MISSION, SUMMONS, THE GATHERING, THE MASTER and the rest never reached the narrator). Generic, so a new feature's lines go too.
    ...featurePromptLines(state),
    `Scene mood: ${mood.length ? mood.join(', ') : 'not set'}`,
    ...(opts.validSkills !== false ? [`VALID SKILLS: ${SKILL_IDS.join(', ')}`] : []),
    'VALID IDS (use only these, or temp keys you create in this reply):',
    `${PC_REF} = ${selectCharacterName(state)} (the player character)`,
  ];
  const lines = [...base];
  // The fixed lines count against the cap (opt-1 B3). The focus IDs always go (the floor): the present NPCs, the current place and
  // the places above it, the open threads, the master and whoever the player named. Every other known ID fills what is left.
  let tokens = est(lines.join('\n'));
  const included: ContextItem[] = [];
  const dropped: ContextItem[] = [];
  const floor = new Set(focus);
  for (const [id, line] of idLines(state, focus)) {
    const t = est(`\n${line}`);
    if (floor.has(id) || tokens + t <= cap) {
      lines.push(line);
      tokens += t;
      included.push({ id, tokens: t, ...(floor.has(id) ? { note: 'focus' } : {}) });
    } else dropped.push({ id, tokens: t });
  }
  if (dropped.length) lines.push(`(${dropped.length} more known entities not listed; do not reintroduce them by name)`);
  const text = lines.join('\n');
  return { text, report: section('state', cap, text, est, included, dropped) };
}

/**
 * The lines that stay the same all day at one place (opt-1 C1): the Order's seat, the era's rank names, leaders and control, the
 * canon figures on record here, closed worlds and world states, and the era rules for the character's own side at this place. The
 * narrative call sends them as the WORLD block before the history, so a repeated request starts with the same text.
 */
function worldStableLines(state: GameState): string[] {
  const now = selectNow(state);
  const chain = selectLocationChain(state, selectCurrentLocationId(state));
  const placeNames = chain.flatMap((l) => [l.name, ...l.aliases, l.region ?? ''].filter(Boolean));
  const bby = -dateFromAbsDay(now.day).year;
  const backstory = selectCharacter(state).backstory;
  return [
    // The player's written Backstory (D-586): the character's history, true; build on it, never contradict it.
    ...(backstory ? [`Character history (the player's backstory; treat as true): ${backstory}`] : []),
    `Jedi Order: ${selectOrderSeat(state) ?? 'no standing Temple at this date'}`,
    ...rankLines(dateFromAbsDay(now.day).year),
    ...worldLines(state, placeNames),
    ...boardStableLines(state, bby, placeNames),
  ];
}

/** The WORLD block (opt-1 C1): day-stable, sent before the history in the narrative call. */
export function worldBlock(state: GameState, est: Estimate): { text: string; report: SectionReport } {
  const lines = worldStableLines(state);
  const text = lines.length ? ['WORLD (this year and this place)', ...lines].join('\n') : '';
  return { text, report: section('world', CONTEXT_CAPS.world, text, est) };
}

// ---------------------------------------------------------------- recent turns

/** The turn number of a record (stored since M2; older records use their position). */
const turnOf = (r: TurnRecord, index: number): number => r.turn ?? index + 1;

/** Newest records that fit the cap (at most MAX_RAW_TURNS, never split), oldest first. */
export function historyWindow(
  records: readonly TurnRecord[],
  capTokens: number,
  est: Estimate,
  step: number = HISTORY_STEP,
): { messages: Message[]; report: SectionReport; fromTurn: number | null } {
  const out: Message[][] = [];
  const included: ContextItem[] = [];
  let used = 0;
  let fromTurn: number | null = null;
  for (let i = records.length - 1; i >= 0 && out.length < MAX_RAW_TURNS; i--) {
    const r = records[i]!;
    // Dev sandbox commands are not story (D-180); a pending /scenario reaches the narrator as its own block.
    if (r.input.kind === 'dev') continue;
    const pair: Message[] = [
      { role: 'user', text: `PLAYER: ${describeInput(r.input)}` },
      { role: 'model', text: clipNarrative(r.narrative) },
    ];
    const cost = pair.reduce((a, m) => a + est(m.text), 0);
    if (used + cost > capTokens) break;
    used += cost;
    out.unshift(pair);
    included.unshift({ id: `turn ${turnOf(r, i)}`, tokens: cost });
    fromTurn = turnOf(r, i);
  }
  // Slide in steps (opt-1 C2): start at the oldest kept turn whose number is 1 more than a multiple of the step, so the history opens
  // with the same turns for up to `step` calls. A window with no such turn (the first turns of a campaign) is kept whole.
  const turnAt = (k: number): number => Number(included[k]!.id.slice('turn '.length));
  let first = 0;
  while (step > 1 && first < included.length && (turnAt(first) - 1) % step !== 0) first++;
  if (first > 0 && first < included.length) {
    const cut = included.splice(0, first);
    out.splice(0, first);
    used -= cut.reduce((a, c) => a + c.tokens, 0);
    fromTurn = turnAt(0);
    return { messages: out.flat(), report: { name: 'recentTurns', cap: capTokens, tokens: used, included, dropped: cut.map((c) => ({ ...c, note: `history step ${step}` })) }, fromTurn };
  }
  return { messages: out.flat(), report: { name: 'recentTurns', cap: capTokens, tokens: used, included, dropped: [] }, fromTurn };
}

/** A turn's narration as the history carries it (D-209): never more than HISTORY_NARRATIVE_MAX_CHARS. */
export function clipNarrative(text: string): string {
  if (text.length <= HISTORY_NARRATIVE_MAX_CHARS) return text;
  const cut = text.lastIndexOf(' ', HISTORY_NARRATIVE_MAX_CHARS);
  return `${text.slice(0, cut > 0 ? cut : HISTORY_NARRATIVE_MAX_CHARS)} (...)`;
}

/** Messages only (kept for callers that do not need the report). */
export function historyMessages(records: readonly TurnRecord[], capTokens = CONTEXT_CAPS.recentTurns, est: Estimate = makeEstimator(4)): Message[] {
  return historyWindow(records, capTokens, est).messages;
}

/**
 * Story flow for the narrator (architecture §8): settling-in, staleness (the choices must then include a
 * forward jump tied to a story hook, D-18), thread deadlines (D-135) and world events to tell (D-136).
 */
/**
 * The features' promptSection lines (D-648), in registry order. Three features' lines are already written above by this file and are
 * skipped here: the traits (selectTraitLines and the FAMILY line), progression (beatsLines) and the world's rolled events, hand-offs
 * and captivity news (storyFlowLines); the world's own section now holds only the summons.
 */
const PROMPT_SECTIONS_WRITTEN_HERE: ReadonlySet<string> = new Set(['traits', 'progression']);
export function featurePromptLines(state: GameState): string[] {
  return REGISTRY.flatMap((f) => (PROMPT_SECTIONS_WRITTEN_HERE.has(f.id) || !f.promptSection ? [] : (f.promptSection(state) ?? '').split('\n').filter(Boolean)));
}

function storyFlowLines(state: GameState): string[] {
  const lines: string[] = [];
  const settling = selectSettlingIn(state);
  const stale = selectStaleness(state);
  if (settling.active) lines.push(`Settling in: ${settling.daysLeft} more days at this new place. Favor moment pacing; do not suggest skipping ahead.`);
  else if (stale.stale) lines.push(`STALE: ${stale.days} days here with nothing new. The choices must include at least one forward jump (pacingHint montage or timeSkip) tied to a story hook.`);
  const due = selectOpenThreads(state).filter((t) => t.escalation > 0);
  for (const t of due) lines.push(`Deadline: "${t.title}" (${t.id}) ${t.escalation === 3 ? 'is overdue' : t.escalation === 2 ? 'is due today' : 'is due soon'}.`);
  const untold = selectUntoldWorldEvents(state);
  if (untold.length) {
    const list = untold.map((e) => `${e.significant ? '[significant] ' : ''}${e.summary}${e.refs.length ? ` (${e.refs.join(', ')})` : ''}`).join('; ');
    lines.push(`World events to tell (engine-rolled; narrate them, invent no outcome beyond them): ${list}`);
  }
  lines.push(...handoffLines(selectTimelineHandoff(state)), ...selectCaptivityNews(state));
  return lines;
}

// ---------------------------------------------------------------- resolved block

/** The montage / time-skip report as ground truth for the narration (training-routines §8). */
export function describeJump(r: MontageReport): string[] {
  const name = r.level === 'montage' ? 'MONTAGE REPORT' : 'TIME SKIP REPORT';
  const lines = [
    `${name}: ${r.fromLabel} to ${r.toLabel}, ${r.until ? `${r.daysCompleted} days (${r.until})` : `${r.daysCompleted} of ${r.requestedDays} days`} (${daysWords(r)}, ${r.hoursTrained} hours of training).`,
  ];
  // An order that stops the skip (m9-release A5): the scene of it arriving, not one line; the code's choices follow.
  const order = r.interrupted && /^(?:A mission assignment|Posted to)/.test(r.interrupted.reason);
  if (r.interrupted) lines.push(order
    ? `Interrupted on ${r.interrupted.label}: ${r.interrupted.reason}. End with a short scene of the order arriving: who brings it (a messenger, a Master of the Council, the commander), where, and what it asks, with the code's details from the DUTY and MISSION or POSTING lines. Do not begin the trip or the mission: the code's choices (set out, travel to the front, or a day to settle affairs first) come with this turn.`
    : `Interrupted on ${r.interrupted.label}: ${r.interrupted.reason}. End the narration at the moment this begins.`);
  const skills = r.skills.slice(0, JUMP_REPORT_MAX_SKILLS).map((s) => `${s.name} ${s.levelBefore === s.levelAfter ? `${s.levelAfter} (progress)` : `${s.levelBefore} -> ${s.levelAfter}`}`);
  if (skills.length) lines.push(`Growth: ${skills.join(', ')}.`);
  if (r.breakthroughs) lines.push(`Breakthrough sessions: ${r.breakthroughs}.`);
  if (r.rust.gained.length) lines.push(`Getting rusty: ${r.rust.gained.map((x) => SKILL_BY_ID.get(x.skillId)?.name ?? x.skillId).join(', ')}.`);
  if (r.relationships.length) lines.push(`Relationships: ${r.relationships.map((x) => `${x.name} (${x.npcId}) ${x.to > x.from ? 'closer' : 'more distant'}`).join(', ')}.`);
  const events = r.events.slice(0, JUMP_REPORT_MAX_EVENTS);
  if (events.length) lines.push(`Events: ${events.map((e) => `${e.label}: ${e.text}${e.significant ? ' [significant]' : ''}`).join('; ')}.`);
  if (r.adjustments.length) lines.push(`Routine adjustments: ${r.adjustments.slice(0, 5).map((a) => `${a.note} (${a.days} days)`).join('; ')}.`);
  return lines;
}


const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function describeCheck(c: CheckCard): string {
  return [
    `Check: ${c.label}, difficulty ${c.difficulty} (DC ${fmt(c.dc)}).`,
    // Every term with its source (m9-adaptation A2).
    `Roll ${rollLine(c)}.`,
    `Margin ${c.margin >= 0 ? '+' : ''}${fmt(c.margin)}: ${c.grade.toUpperCase()}.`,
  ].join(' ');
}

function formatSpan(seconds: number): string {
  if (seconds >= 2 * 86_400) return `${Math.round(seconds / 86_400)} days`;
  if (seconds < 60) return `${seconds} seconds`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} minutes`;
  const h = seconds / 3600;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} hours`;
}

export function describeTraining(t: NonNullable<TurnDraft['training']>): string[] {
  if (!t.ok) return [`Training refused by the engine: ${t.reason}. The character makes no progress at it this turn; narrate why it does not happen (or what they do instead).`];
  const c = t.card;
  const name = (id: string): string => SKILL_BY_ID.get(id)?.name ?? id;
  const lines = [
    `Training: ${c.activityName}, ${formatSpan(Math.round(c.hours * 3600))} at ${c.intensity} intensity, ${c.drillName} drills. Session outcome: ${c.outcome}${c.outcome === 'breakthrough' ? ' (a real breakthrough)' : ''}.`,
    `Progress: ${c.levels.map((l) => (l.after > l.before ? `${name(l.skillId)} improved to ${l.after} (${l.tier})` : `${name(l.skillId)} steady at ${l.after} (${l.tier})`)).join('; ')}.`,
    `Tiredness afterwards: physical ${c.tiredness.p}, mental ${c.tiredness.m}.`,
  ];
  for (const l of c.levels) for (const t2 of [21, 41, 61, 81, 101, 151]) if (l.before < t2 && l.after >= t2) lines.push(`Milestone: ${name(l.skillId)} crossed into a new tier (${l.tier}).`);
  return lines;
}

/**
 * The combat block (D-145; rewritten by D-197): an explicit outcome list. Per exchange HIT (target, location, severity)
 * or NO HIT; per step DONE, FAILED (reason) or NOT REACHED; a "Did not happen" line; each fighter's weapon. The
 * narrator may describe nothing that is not here.
 */
export function describeCombat(c: CombatDraft): string[] {
  const facts = combatFacts(c);
  const lines = [`COMBAT ${c.fightId}${c.started ? ' (the fight begins now)' : ''}: the outcome list. Narrate these exchanges in order, nothing more and nothing different.`];
  lines.push(`Weapons (the only ones in this fight): ${c.fighters.map((f) => `${f.name}: ${f.weaponName ? `an ${f.weaponName}, ` : ''}${weaponText(f.weapon)}${f.bladeColor ? `, ${f.bladeColor} blade` : ''}${f.form ? ` (${SKILL_BY_ID.get(f.form)?.name ?? f.form})` : ''}`).join('; ')}.`);
  // Range bands (m9-distances, D-721): who stands where, and the terrain by band. Melee only engaged; a shot only within reach.
  if (c.bands) lines.push(`Distances from ${c.fighters[0]?.name ?? 'the player character'} (engaged = blade reach; close = a few steps; short = across a room, 10-20 m; medium = across a hangar, 20-50 m; long = beyond): ${c.bands}. Blades, blows and grapples only with a foe engaged; a foe farther off is reached by moving, a shot or the Force. Nobody fires beyond their weapon's reach.`);
  if (c.terrainBands) lines.push(`Terrain by band: ${c.terrainBands}.`);
  // Armor as the engine has it (D-216; pass 2 gave an unarmored Jedi "your armor"): nobody wears what is not listed.
  if (c.fighters.some((f) => f.armor !== undefined)) lines.push(`Armor (the only armor in this fight): ${c.fighters.map((f) => `${f.name}: ${!f.armor || f.armor === 'none' ? 'none' : `${f.armorName ? `${f.armorName}, ` : ''}${f.armor}${f.saberResistant ? ' (saber-resistant: a lightsaber does not cut through it easily)' : ''}`}`).join('; ')}.`);
  // Strike intent (D-260): what each opponent is trying to do; the hits in the list already follow it.
  const INTENT_TEXT: Readonly<Record<string, string>> = { kill: 'strikes to kill (torso and head)', disarm: 'strikes to disarm (the weapon hand and the limbs)' };
  // A capturing fighter subdues (D-262): its hits drain stamina and never wound; it takes the player when Spent.
  const intents = c.fighters.filter((f) => f.intent).map((f) => `${f.name} ${f.intent === 'capture' ? `fights to capture: subdues with ${SUBDUE_TEXT[f.subdue as SubdueMode]?.means ?? 'stun attacks'} (no wounds; takes ${c.fighters[0]?.name ?? 'the player'} captive when Spent)` : (INTENT_TEXT[f.intent!] ?? `strikes to ${f.intent}`)}`);
  if (intents.length) lines.push(`Intent: ${intents.join('; ')}.`);
  // Outside the Force (D-192; pass 5 issue 12: "Use a Force push to create space" offered against the Vong).
  const outside = c.fighters.filter((f) => f.outsideForce && !f.out).map((f) => f.name);
  if (outside.length) lines.push(`Outside the Force: ${outside.join(', ')}. No Force push, choke, grip or mind trick can touch them, and they cannot be sensed; a thrown object, a thrown saber, Force lightning or Electric Judgment still can (D-447): offer no push, choke or mind trick against them.`);
  // Cover between shooters (D-243; pass 4 issue 7: the narrated beat in the ruins put nobody behind anything).
  if (c.cover) lines.push('Cover: the shooters on both sides fire from behind cover (the terrain has it); show them using it.');
  const pace = duelPace(c);
  if (pace) lines.push(pace);
  lines.push(...facts.lines);
  // A long passage (D-242, D-271; passes 3 and 5: 46 and 51 exchanges told as their aftermath): the highlights that
  // carry the fight's arc, and how long to tell it.
  // A long spar is told as a long spar (m9-playtest5b item 5): a session's end is told at the length of all its bouts, not of the last
  // stretch of exchanges (a 60-exchange session came back as two sentences).
  const told = toldExchanges(c);
  if (told >= NARRATION_LENGTH.highlightsFrom) {
    const key = fightHighlights(c, facts);
    if (key.length) lines.push(`Highlights (tell each one, in order; they are the fight's arc): ${key.join('; ')}.`);
    const p = narrationParagraphs(told);
    const what = told > c.narrate.length ? `the session's ${told} exchanges (${c.session!.won + c.session!.lost + c.session!.unfinished} bouts)` : `these ${c.narrate.length} exchanges`;
    // M5 final check: "about 4 paragraphs" came back as one paragraph three times. The count, the words and the blank
    // lines are spelled out, and the line overrides the pacing's usual length.
    const [lo, hi] = NARRATION_LENGTH.wordsPerParagraph;
    lines.push(
      p === 1
        ? `Length: one full paragraph (${lo} to ${hi} words) for ${what}. Tell the fight itself first, as it happened, and only then ${c.ended ? 'its end and the aftermath' : 'where it stands now'}.`
        : `Length: ${p} paragraphs for ${what}, separated by blank lines, ${lo} to ${hi} words each (${p * lo} to ${p * hi} words in all); this overrides the pacing's usual length. Not one paragraph: the first ${p - 1} tell the fight itself, as it happened, in order; the last tells ${c.ended ? 'how it was decided and the aftermath' : 'where it stands now'}.`,
    );
  }
  if (facts.steps.length) lines.push(`Steps the player asked for: ${facts.steps.map((s) => `step ${s.index + 1} ${s.label}: ${s.status} (${s.detail})`).join('; ')}.`);
  for (const n of c.notes.filter((x) => x.startsWith('intent step'))) lines.push(`Sequence: ${n}`);
  // Short of the intent (m9-fix-deflect): the player's goal stays in the prose, with how it fell short.
  if (facts.shortOfIntent.length) lines.push(`Short of the intent (tell each attempt as the player meant it, then how it fell short; never drop the goal and never tell it as done): ${facts.shortOfIntent.map((x) => `#${x.n} ${c.fighters[0]?.name ?? 'the player character'} tries to ${x.kind === 'redirect' ? x.goal : x.goal.replace(/^uses /, 'use ')}: ${x.result}`).join('; ')}.`);
  lines.push(`Hits in this passage: ${facts.hits.length ? facts.hits.map((h) => `#${h.n} on ${h.targetName} (${h.stun ? `${h.stun}: no wound, no place` : `${partText(h.part)}, ${h.severed ? 'severed' : h.severity ? `${h.severity} wound` : 'no wound'}`})`).join('; ') : 'NONE: nobody was hit, wounded or touched'}.`);
  if (facts.didNotHappen.length) lines.push(`Did not happen (never describe these as happening): ${facts.didNotHappen.join('; ')}.`);
  lines.push(`Now: ${c.fighters.map((f) => `${f.name} ${f.status}${f.lasting?.text.length ? ` (${f.lasting.text.join('; ')})` : f.lostParts.length ? ` (lost: ${f.lostParts.map(partText).join(', ')})` : ''}`).join('; ')}.`);
  // Lasting state (D-237): nobody stands on a leg that is gone or uses an arm that is gone, now or later.
  if (c.fighters.some((f) => f.lasting?.text.length)) lines.push('A fighter who cannot stand stays down: no standing up, walking, kicking or being helped to their feet. A missing arm or hand is not used.');
  // Who is still standing (D-237; pass 3: "the surviving Mandalorian" with two warriors up).
  const standing = c.fighters.filter((f) => f.id !== 'pc' && !f.out && !f.engagedElsewhere);
  // A group is several bodies (m9-playtest5b item 3): "two of the guards are down", never "the guards is down" or a group's lost arm.
  if (c.fighters.length > 2) lines.push(`Opponents still standing: ${standing.length}${standing.length ? ` (${standing.map((f) => f.name).join(', ')})` : ''}. Never write "the last", "the surviving" or "the only one left" unless exactly one stands.${c.fighters.some((f) => f.minion) ? ' A group is several bodies: say how many are down ("two of the guards are down"), never "the guards is down"; a wound or a lost limb is one fighter\'s.' : ''}`);
  // Morale (D-256): who broke in this passage, and how; they are out of the fight and are told as such.
  const broke = c.narrate.flatMap((r) => r.notes.filter((n) => /'s morale breaks: /.test(n)).map((n) => `#${r.n} ${n.replace(/'s morale breaks: /, ' ').replace(/, out of the fight$/, '')}`));
  if (broke.length) lines.push(`Morale: ${broke.join('; ')}. Each is out of the fight: tell the surrender or the flight as it happened, no more blows on them.`);
  // Who has the upper hand now (issue 19: "the droids press their advantage" while the player held +3).
  if (!c.ended) lines.push(`Advantage now: ${advantageText(c)}.`);
  // How a sparring bout ended (issue 19: a bout-ending hit softened and the loss left out).
  const point = [...c.narrate].reverse().find((r) => r.hit?.point);
  if (point && c.session) lines.push(`Bout result: ${point.hit!.by === 'A' ? `${c.fighters[0]?.name ?? 'the player character'} WON the bout with a clean touch` : `${c.fighters.find((f) => f.id === point.targetId)?.name ?? 'the opponent'} scored the clean touch and ${c.fighters[0]?.name ?? 'the player character'} LOST the bout`}. Say so plainly.`);
  // Terrain accidents (D-144, D-184): ground truth like the exchanges.
  for (const n of c.notes.filter((x) => x.startsWith('terrain: '))) lines.push(`Terrain accident: ${n.slice(9)}.`);
  // Force holds on non-Force fighters (m9-sith-vs-mundane 6): taken, kept, broken and how, let go. Ground truth like the exchanges.
  const holds = [...c.narrate.flatMap((r) => r.notes.filter((n) => n.startsWith('hold: ')).map((n) => `#${r.n} ${n.slice(6)}`)), ...c.notes.filter((n) => n.startsWith('hold: ')).map((n) => n.slice(6))];
  if (holds.length) lines.push(`Force hold (no Force of their own to resist it; held each exchange until broken): ${[...new Set(holds)].join('; ')}. A hold broken is broken exactly as written (who broke it and how); never let a victim resist it with will alone or shrug it off.`);
  if (c.holdNow) lines.push(`Still held: ${c.holdNow}. The victim cannot fight back this moment, only try to break the user's concentration.`);
  // A scene constraint (m9-sith-vs-mundane 3): what it stopped and what still binds.
  const held = c.narrate.flatMap((r) => r.notes.filter((n) => n.startsWith('constraint: ')).map((n) => `#${r.n} ${n.slice(12)}`));
  if (held.length) lines.push(`Constraint: ${held.join('; ')}.`);
  if (c.constraint) lines.push(`Constraint standing: ${c.constraint}. Narrate no reckless blow, lightning or thrown object from them while it holds.`);
  if (c.session) {
    const s = c.session;
    lines.push(`Sparring session: ${s.won + s.lost + s.unfinished} bouts so far, ${s.won} won, ${s.lost} lost${s.unfinished ? `, ${s.unfinished} unfinished` : ''}${s.ended ? `; the session ended (${s.ended === 'exchanges' ? 'time' : s.ended})` : ''}. ${c.ended ? 'Summarize the whole session from the highlights above: bouts won and lost, the telling moments' : c.beat === 'boutEnded' ? `Narrate the bout that just ended. The session goes on (D-181): after a short breather bout ${s.won + s.lost + s.unfinished + 1} begins. Do not send combatEnded` : `Bout ${s.won + s.lost + s.unfinished + 1} is in progress`}${s.injuries.length ? `, and the accident: ${s.injuries.join('; ')}` : ''}.`);
  }
  if (c.ended) lines.push(`The fight is over: ${c.ended.outcome} (${c.ended.reason === 'brokeOff' ? 'the opponent, whom the player character cannot beat, broke off and got away standing; neither beaten nor shamed' : c.ended.reason})${c.ended.playerFate ? `; the opponent's choice: ${c.ended.playerFate}` : ''}. The choices are story choices again (what the character does next), not tactical moves.`);
  // The time the stand bought (D-496): the engine's, for whoever was getting away.
  if (c.ended?.hold) lines.push(`Time bought: the player character kept ${c.fighters.find((f) => f.id === c.ended!.hold!.npcId)?.name ?? 'the duelist'} for about ${Math.round(c.ended.hold.seconds)} seconds of the fight before the way past was open; whoever was getting away here needed about ${c.ended.hold.need}. ${c.ended.hold.enough ? 'It was enough: they are away.' : 'It was not enough: they had only that time, and are not clear.'} If nobody was getting away, say nothing of it.`);
  // Who took the player (D-242; pass 3: "the remaining war droids" seized a Padawan whom line troopers had captured).
  if (c.ended?.captors) lines.push(`Captured by: ${c.ended.captors.group}${c.ended.captors.kind ? ` (${c.ended.captors.names.join(', ')}, still standing)` : ''}. Name these captors and no others.`);
  // Only for a fight still going (pass 5 issue 6: every ended fight without captors got this line too).
  if (!c.ended) lines.push('The fight goes on: end at the last exchange, at the moment the player chooses again.');
  return lines;
}

/** The advantage track in words for the narrator. */
function advantageText(c: CombatDraft): string {
  const pc = c.fighters[0]?.name ?? 'the player character';
  const last = c.narrate[c.narrate.length - 1];
  const opp = (last && c.fighters.find((f) => f.id === last.targetId)?.name) ?? 'the opponents';
  const a = c.advantage;
  if (a === 0) return 'even: neither side has the upper hand';
  const who = a > 0 ? pc : opp;
  return `${who} has the upper hand (${Math.abs(a)} of 5${Math.abs(a) >= STRIKE_AT ? ', and holds the strike' : ''}); do not describe the other side pressing an advantage`;
}

/** The care the engine applied this turn (careStarted, woundsStabilized), or a plain "none". */
export function careApplied(draft: TurnDraft): string[] {
  const out: string[] = [];
  for (const a of draft.applied) {
    const e = a.event as { type?: string; kind?: string; by?: string };
    if (e.type === 'careStarted') out.push(e.kind === 'bacta' || e.kind === 'kolto' || e.kind === 'forceHealer' || e.kind === 'field' ? e.kind : 'medical');
    if (e.type === 'woundsStabilized') out.push('stabilized');
    if (e.type === 'toxinsPurged') out.push('antidote');
    if (e.type === 'surgeryDone') out.push('surgery');
  }
  return out;
}
const CARE_TEXT: Readonly<Record<string, string>> = {
  field: 'field care (a medpac or a medic: wounds dressed, bleeding stopped, pain dulled briefly; it does not speed healing)',
  medical: 'a medical facility (a medcenter, a medbay or the Halls of Healing)',
  kolto: 'a kolto tank (the patient does nothing else meanwhile)',
  bacta: 'a bacta tank (the patient does nothing else meanwhile)',
  forceHealer: 'a Force healer',
  stabilized: 'the wounds were stabilized',
  antidote: 'the toxin was purged (an antidote or the Force)',
  surgery: 'surgery (its result is in the notes)',
};
/** The tank care in the fluid the engine chose (D-440, D-511), with the date's standard fluid named. */
function careText(kind: string, year: number | undefined): string {
  if ((kind !== 'bacta' && kind !== 'kolto') || year === undefined) return CARE_TEXT[kind] ?? kind;
  const f = healingFluidAt(year);
  return `${CARE_TEXT[kind]!} (${f.standard} is the standard healing fluid of this date${f.bacta === 'rare import' ? '; bacta is a rare import, had only in the Core and at the Temple' : f.kolto === 'rare' ? '; kolto is rare, had only in the Core and at the Temple' : ''})`;
}
function careLine(draft: TurnDraft, year?: number): string {
  const care = [...new Set(careApplied(draft))];
  return care.length
    ? `Care applied this turn: ${care.map((c) => careText(c, year)).join('; ')}. Describe no other treatment (no bacta or kolto, no Force healing) unless it is listed here.`
    : 'Care applied this turn: none. Wounds heal only by rest and time: describe no bacta, kolto, medpacs, medics or Force healing treating the character.';
}

/**
 * A ship battle's step (m8-ship-battles, D-517; Jared's brief E): the engine decided all of it. The big moments are told
 * fuller; the wrap-up closes the battle. Nothing outside these lines happens in the battle.
 */
export function describeBattle(b: NonNullable<TurnDraft['battle']>): string[] {
  const out = ['BATTLE (resolved by the engine; describe only this, in its order; never add a hit, a loss, a position or an end it does not state):'];
  for (const l of b.lines) out.push(`- ${l}`);
  if (b.big.length) out.push(`Big moments (tell each fully, a short paragraph at most): ${b.big.join(' | ')}`);
  if (b.wrap) out.push(`The battle is over. Close with a short wrap-up of it: ${b.wrap}`);
  else out.push('The battle goes on: end the narration at this moment; the player chooses the next move from the tactics menu, so offer no choices about the battle.');
  return out;
}

export function resolvedBlock(draft: TurnDraft, correction: readonly string[] = [], year?: number): string {
  const lines = ['RESOLVED (ground truth; narrate consistently with it)'];
  // A retry after the narration check (D-197): the contradictions to remove.
  if (correction.length) lines.push(`CORRECTION: your last narration of this turn contradicted RESOLVED and was discarded. Write it again without these errors: ${correction.join(' | ')}`);
  if (draft.combat) lines.push(...describeCombat(draft.combat));
  if (draft.hold) lines.push(...describeHold(draft.hold));
  if (draft.battle) lines.push(...describeBattle(draft.battle));
  if (draft.intent) lines.push(`Player action type: ${draft.intent.actionType}`);
  if (draft.checks.length === 0) lines.push('Checks: none required. Do not invent a success or failure that would need a roll.');
  for (const c of draft.checks) lines.push(describeCheck(c));
  if (draft.training) lines.push(...describeTraining(draft.training));
  if (draft.travel) lines.push(describeTravel(draft.travel));
  if (draft.jump) lines.push(...describeJump(draft.jump.report));
  if (draft.timeAdvanced) {
    lines.push(`Time already advanced by the engine: ${formatSpan(draft.timeAdvanced.seconds)} (${draft.timeAdvanced.reason}). Narrate that stretch; do not add more time.`);
  }
  // A fate the player chose for a beaten opponent (pass 5 issue 13: Kill was told as an escape from an old captivity).
  for (const a of draft.applied) for (const n of a.notes) if (n.startsWith(FATE_ACT_NOTE)) lines.push(`Fate chosen: the player character ${n.slice(FATE_ACT_NOTE.length)}, the beaten opponent of the fight just ended, here and now. Narrate exactly this act and its moment: no other fight, escape or rescue happens, and nobody else is harmed or appears.`);
  // A mission's end this turn (m9-playtest5 item 1): the code applied it before this narration; the old scene is over.
  if (draft.missionEnd) lines.push(`MISSION OVER (the code's, applied this turn; tell it plainly now): ${draft.missionEnd.line} The mission's scene has ended: narrate the outcome${draft.missionEnd.world ? ` and the character now on ${draft.missionEnd.world}` : ''}, and offer no choice from the mission's old scene (its terminals, targets, guards or stage).`);
  for (const n of draft.notices) if (n !== draft.missionEnd?.line) lines.push(`Notice: ${n}`);
  // A played trial (m9-playtest2 item 5, D-638): the code's result; the narration plays the scene to it.
  if (draft.scene) lines.push(`THE TRIAL (the code's; play this scene: the test itself, then its result exactly as given, never changed): ${draft.scene.line}`);
  // Healing is only the care the engine applied (D-197): no bacta, healer or medicine beyond this line.
  if (draft.jump || draft.intent?.actionType === 'heal' || draft.intent?.healing || careApplied(draft).length) lines.push(careLine(draft, year));
  return lines.join('\n');
}

// ---------------------------------------------------------------- memory, lore, arc

const clipTo = (text: string, capTokens: number, est: Estimate): string => {
  if (est(text) <= capTokens) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (est(`${text.slice(0, mid)}…`) <= capTokens) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo)}…`;
};

function memorySection(
  state: GameState,
  referencedIds: readonly string[],
  playerText: string,
  rawFromTurn: number | null,
  est: Estimate,
  cap: number = CONTEXT_CAPS.memory,
): { text: string; report: SectionReport } {
  const header = 'MEMORY (established in this campaign)';
  const sel = retrieveMemory(state, { referencedIds, playerText, rawFromTurn }, cap - est(header), est);
  const item = (s: (typeof sel.included)[number]): ContextItem => ({
    id: s.item.id,
    tokens: s.tokens,
    score: Math.round(s.score * 10) / 10,
    note: [s.pinned ? 'pinned' : '', s.matched.length ? `matches ${s.matched.join(', ')}` : ''].filter(Boolean).join('; ') || 'recent',
  });
  if (sel.included.length === 0) return { text: '', report: section('memory', cap, '', est, [], sel.dropped.map(item)) };
  const text = [header, ...sel.included.map((s) => `- ${s.pinned ? '[pinned] ' : ''}${s.item.text}`)].join('\n');
  return { text, report: section('memory', cap, text, est, sel.included.map(item), sel.dropped.map(item)) };
}

/** The player's words that ask about the world, so the year's timeline rows come in full (opt-1 C3; a small list, invented). */
const LORE_ASK = /\b(?:history|news|holonet|war|wars|galaxy|politics|front|events?|happening|happened|rumou?rs?|this year|what do (?:you|we|they) know|tell me about)\b/i;

/** The world the character is on: the outermost place of the chain (opt-1 C3). */
export function worldOf(state: GameState): string | null {
  return selectLocationChain(state, selectCurrentLocationId(state)).at(-1)?.id ?? null;
}

/**
 * Full or brief lore this turn (opt-1 C3, D-530): the year's timeline rows in full on the opening, when the year changed or the
 * player reached a new world since the last story turn, or when the player's words ask about the world; otherwise a one-line summary
 * of this year. Rows that name someone or somewhere in play, and the people's own entries, are sent either way.
 */
export function loreMode(state: GameState, input: TurnInput, history: readonly TurnRecord[], playerText: string): { brief: boolean; why: string } {
  if (input.kind === 'opening') return { brief: false, why: 'the opening' };
  const prev = [...history].reverse().find((r) => r.input.kind !== 'dev');
  if (!prev) return { brief: false, why: 'the first story turn' };
  if (dateFromAbsDay(prev.clockAfter.day).year !== dateFromAbsDay(selectNow(state).day).year) return { brief: false, why: 'a new year' };
  if (prev.worldAfter === undefined || prev.worldAfter !== worldOf(state)) return { brief: false, why: 'a new world' };
  if (LORE_ASK.test(playerText)) return { brief: false, why: 'the player asks' };
  return { brief: true, why: 'same year, same world' };
}

/** One line for this year's events (opt-1 C3): the first rows, each shortened, and how many more there are. */
function yearLine(year: number, rows: readonly { text: string }[]): string | null {
  const events = rows.flatMap((r) => r.text.split('\n').filter((l) => l.startsWith('- ')));
  if (!events.length) return null;
  const short = (l: string): string => {
    const body = l.replace(/^- (?:by |c\. )?[\d,–-]+ (?:BBY|ABY)(?:[–-][\d,]+ (?:BBY|ABY))?: /, '').replace(/ \([^()]*\)$/, '');
    return body.length > 110 ? `${body.slice(0, body.lastIndexOf(' ', 107))}...` : body;
  };
  const shown = events.slice(0, 3).map(short);
  return `This year (${formatYear(year)}) on record: ${shown.join('; ')}${events.length > shown.length ? ` (and ${events.length - shown.length} more)` : ''}.`;
}

function loreSection(
  state: GameState,
  referencedIds: readonly string[],
  playerText: string,
  est: Estimate,
  index: LoreIndex,
  brief = false,
): { text: string; report: SectionReport } {
  const header = 'LORE (Star Wars Legends, true at this date)';
  const ids = new Set([...selectPresentNpcIds(state), ...referencedIds]);
  const npcs = [...ids].map((id) => state.npcs.byId[id]).filter((n) => n !== undefined);
  const chain = selectLocationChain(state, selectCurrentLocationId(state));
  const locationNames = new Set<string>();
  for (const l of chain) for (const n of [l.name, ...l.aliases, l.region]) if (n) locationNames.add(normalizeText(n));
  const year = dateFromAbsDay(selectNow(state).day).year;
  const sel = retrieveLore(
    index,
    {
      year,
      canonIds: npcs.map((n) => n.canonId).filter((c): c is string => c !== null),
      names: npcs.map((n) => normalizeAlias(n.name)),
      locationNames: [...locationNames],
      playerText: normalizeText(playerText),
      ...(brief ? { brief: true } : {}),
    },
    CONTEXT_CAPS.lore - est(header),
    est,
  );
  const item = (s: (typeof sel.included)[number]): ContextItem => ({ id: s.chunk.id, tokens: s.tokens, score: s.score, note: s.why.join('; ') });
  const summary = brief ? yearLine(year, sel.yearRows ?? []) : null;
  const held = [...(sel.yearRows ?? []), ...(sel.heldBack ?? [])].map((s) => ({ ...item(s), note: 'brief: summarized or held back (opt-1 C3)' }));
  const body = [...sel.included.map((s) => s.text), ...(summary ? [summary] : [])];
  if (body.length === 0) return { text: '', report: section('lore', CONTEXT_CAPS.lore, '', est, [], [...sel.dropped.map(item), ...held]) };
  const text = [header, ...body].join('\n\n');
  return { text, report: section('lore', CONTEXT_CAPS.lore, text, est, [...sel.included.map(item), ...(summary ? [{ id: 'this year (summary)', tokens: est(summary) }] : [])], [...sel.dropped.map(item), ...held]) };
}

function arcSection(state: GameState, est: Estimate): { text: string; report: SectionReport } {
  const arc = selectArc(state);
  if (!arc) return { text: '', report: section('arc', CONTEXT_CAPS.arc, '', est) };
  const text = clipTo(`ARC (the story so far)\n${arc.text}`, CONTEXT_CAPS.arc, est);
  return { text, report: section('arc', CONTEXT_CAPS.arc, text, est, [{ id: arc.atChapter, tokens: est(text) }]) };
}

// ---------------------------------------------------------------- requests

/**
 * The narrator's standing rules (opt-1 C1): the same every turn, so a repeated request starts with the same text. The rules for this
 * turn (pacing, combat, the parts' rules, the opening) go after the history, in the turn's own message (turnRules).
 */
export function narrativeSystemPrompt(): string {
  return [PROMPTS.coreGm, PROMPTS.contract, `STORY FLAGS (flagSet): ${AI_FLAGS.join(', ')}`].join('\n\n');
}

/** The droids' business is in this scene (opt-1 B1): owned droids, a droid here, dealing, or the player's words of droids. */
function droidCue(state: GameState, parts: ReadonlySet<string>, playerText: string): boolean {
  return selectDroids(state).length > 0 || parts.has('goods') || /\bdroids?\b/i.test(playerText) || selectPresentNpcIds(state).some((id) => state.npcs.byId[id]?.role === 'droid');
}

/**
 * The rules for this turn (opt-1 B1, C1, C4): the pacing level's, the fight's (combat-narration.md and only the parts this fight
 * needs), the opening's, and the rules of each schema part sent (SHIPS with the ship part, TACTICS with training or command, ECONOMY
 * with goods, DROIDS when droids are the scene's business).
 */
export function turnRules(state: GameState, draft: TurnDraft, input: TurnInput, parts: ReadonlySet<string>): { text: string; ids: string[] } {
  const playerText = playerTextOf(input);
  const combat = draft.combat !== null || draft.hold !== undefined || state.combat.active !== null;
  const out: [string, string][] = [[`pacing-${draft.pacingLevel}`, PROMPTS.pacing[draft.pacingLevel]]];
  if (combat) {
    out.push(['combat-narration', PROMPTS.combatNarration]);
    if (draft.combat && !draft.combat.quiet && toldExchanges(draft.combat) >= NARRATION_LENGTH.highlightsFrom) out.push(['combat-long', PROMPTS.combatLong]);
    if (draft.combat?.ended || draft.combat?.session) out.push(['combat-end', PROMPTS.combatEnd]);
    // holdBegun's own test: someone here, no hold yet, not a sparring session.
    if (draft.hold !== undefined || (parts.has('people') && !state.combat.hold && state.combat.active?.session == null)) out.push(['combat-hold', PROMPTS.combatHold]);
  }
  if (input.kind === 'opening') out.push(['opening', PROMPTS.opening]);
  // The event rules that left contract.md (opt-1 C4): only when the schema offers the event (combatStarted's own test; its ships
  // field with the ship or command part; groundBattlePlanned with the command part).
  const mayStart = state.combat.active === null && state.combat.pending === null;
  if (mayStart) out.push(['combatStarted', PROMPTS.events.combatStarted]);
  if (mayStart && (parts.has('ship') || parts.has('command'))) out.push(['shipBattle', PROMPTS.events.shipBattle]);
  if (parts.has('command')) out.push(['groundBattle', PROMPTS.events.groundBattle]);
  if (parts.has('ship')) out.push(['ships', SHIP_RULE]);
  if (parts.has('training') || parts.has('command')) out.push(['tactics', selectTacticLines(state).join('\n')]);
  if (parts.has('goods')) out.push(['economy', selectEconomyRule(state).join('\n')]);
  if (droidCue(state, parts, playerText)) out.push(['droids', selectDroidRule(state).join('\n')]);
  const body = out.map(([, t]) => t).filter(Boolean);
  return { text: ['RULES FOR THIS TURN', ...body].join('\n\n'), ids: out.map(([id]) => id) };
}

/** The turn's schema parts, as the pipeline works them out (D-520). */
export function partsFor(state: GameState, draft: TurnDraft, input: TurnInput): ReadonlySet<string> {
  return activeParts(state, { timeAdvancedByDraft: draft.timeAdvanced !== null, text: playerTextOf(input), ...(draft.intent ? { intentAction: draft.intent.actionType } : {}) });
}

/** The player's own words for this turn (scanned for names; D-85). */
export function playerTextOf(input: TurnInput): string {
  return input.kind === 'typed' || input.kind === 'dev' ? input.text : input.kind === 'choice' ? input.choice.label : input.kind === 'action' || input.kind === 'beat' || input.kind === 'battle' || input.kind === 'scene' ? input.label : input.premise;
}

/**
 * A dev scenario (D-180; test campaigns only): the narration starts exactly in the situation given, through the normal
 * events. Null outside a test campaign or when there is none.
 */
export function devScenarioBlock(state: GameState, scenario: string | null, opening: boolean): string | null {
  if (!scenario || !selectIsTestCharacter(state)) return null;
  return [
    `DEV SCENARIO (a test campaign; this overrides ${opening ? 'the generated opening' : 'the current scene'}): start exactly in this situation: ${scenario}`,
    'Set it up through the normal events: locationIntroduced and locationChanged for the place, npcIntroduced for anyone present, and combatStarted (opponentRefs or minionGroups, terrainTags, stakes) when a fight is under way or about to start. Do not narrate any exchange of a fight: the engine resolves it.',
  ].join('\n');
}

/**
 * The narrative request (architecture §5; opt-1 C1 order, D-530). The stable text comes first so a repeated request starts the same:
 * the standing rules (system), then the WORLD block, the year's LORE and the ARC (one exchange before the history), then the history
 * (sliding in steps), then the turn itself: this turn's rules, the STATE, MEMORY, RESOLVED and the player's action.
 */
export function buildNarrativeRequest(state: GameState, draft: TurnDraft, input: TurnInput, history: readonly TurnRecord[], opts: BuildOptions): BuiltRequest {
  const est = makeEstimator(opts.ratio);
  const system = narrativeSystemPrompt();
  const caps = draft.jump ? JUMP_CAPS : CONTEXT_CAPS;
  const referenced = draft.intent ? [...draft.intent.targets, ...draft.intent.references] : [];
  const playerText = playerTextOf(input);
  const parts = opts.parts ?? partsFor(state, draft, input);

  const recent = historyWindow(history, caps.recentTurns, est);
  const rules = turnRules(state, draft, input, parts);
  const world = worldBlock(state, est);
  const st = stateBlock(state, est, caps.state, focusIds(state, referenced, playerText), playerText, { world: false, validSkills: parts.has('training') });
  const arc = arcSection(state, est);
  const mem = memorySection(state, referenced, playerText, recent.fromTurn, est, caps.memory);
  const mode = loreMode(state, input, history, playerText);
  const lore = loreSection(state, referenced, playerText, est, opts.lore ?? LORE_INDEX, mode.brief);
  const resolved = resolvedBlock(draft, opts.correction ?? [], dateFromAbsDay(selectNow(state).day).year);
  // A question the player asks is answered in full this reply (m9-playtest5b item 5: the NPC's answer was left unfinished).
  const asks = input.kind !== 'opening' && playerText.includes('?');
  const playerLine = input.kind === 'opening' ? `OPENING${input.premise ? `\nPlayer premise: ${input.premise}` : ''}` : `PLAYER ACTION: ${describeInput(input)}${asks ? '\nThe player asks a question: whoever is asked answers it in full in this reply (what they know, or plainly that they do not know or will not say).' : ''}`;

  const scenario = devScenarioBlock(state, input.kind === 'opening' ? (input.scenario ?? null) : pendingScenario(history), input.kind === 'opening');

  const stable = [world.text, lore.text, arc.text].filter(Boolean).join('\n\n');
  const finalText = [rules.text, st.text, mem.text, resolved, scenario, playerLine].filter(Boolean).join('\n\n');
  // The stable block opens the conversation as a user turn the model answers with a short acknowledgement, so the turns alternate.
  const head: Message[] = stable ? [{ role: 'user', text: stable }, { role: 'model', text: STABLE_ACK }] : [];
  const messages: Message[] = [...head, ...recent.messages, { role: 'user', text: finalText }];
  const loreReport = { ...lore.report, included: lore.report.included.map((i, k) => (k === 0 ? { ...i, note: `${i.note ?? ''}${i.note ? '; ' : ''}lore ${mode.brief ? 'brief' : 'full'} (${mode.why})` } : i)) };
  const rulesText = `${system}\n\n${rules.text}`;
  const sections: SectionReport[] = [
    section('gmRules', CONTEXT_CAPS.gmRules, rulesText, est, [{ id: ['core-gm', 'contract', ...rules.ids].join(' + '), tokens: est(rulesText) }]),
    world.report,
    st.report,
    recent.report,
    mem.report,
    loreReport,
    arc.report,
    section('resolved', null, resolved, est),
    section('input', null, playerLine, est),
  ];
  return { system, messages, report: finishReport('narrative', opts, sections, system, messages) };
}

/** The model's side of the stable opening exchange (opt-1 C1). */
export const STABLE_ACK = 'Understood.';

export function buildIntentRequest(state: GameState, text: string, history: readonly TurnRecord[], opts: BuildOptions): BuiltRequest {
  const est = makeEstimator(opts.ratio);
  const system = PROMPTS.intent;
  const st = stateBlock(state, est, CONTEXT_CAPS.state, focusIds(state, [], text));
  const last = history[history.length - 1];
  const lastNarrative = `LAST NARRATION (for context):\n${last ? last.narrative.slice(-1500) : '(no previous turn)'}`;
  const input = `PLAYER INPUT:\n${text}`;
  const activities = activitiesLine();
  const messages: Message[] = [{ role: 'user', text: [st.text, activities, lastNarrative, input].join('\n\n') }];
  const sections: SectionReport[] = [
    section('gmRules', CONTEXT_CAPS.gmRules, system, est, [{ id: 'intent', tokens: est(system) }]),
    st.report,
    section('state', null, activities, est, [{ id: 'valid activities', tokens: est(activities) }]),
    section('recentTurns', CONTEXT_CAPS.recentTurns, lastNarrative, est, last ? [{ id: `turn ${turnOf(last, history.length - 1)} (last 1500 chars)`, tokens: est(lastNarrative) }] : []),
    section('input', null, input, est),
  ];
  return { system, messages, report: finishReport('intent', opts, sections, system, messages) };
}

/** The summary call input (D-57): previous arc, the chapter's entities, and its turns clipped evenly to fit. */
export function buildSummaryRequest(state: GameState, chapter: Chapter, records: readonly TurnRecord[], opts: BuildOptions): BuiltRequest {
  const est = makeEstimator(opts.ratio);
  const system = PROMPTS.chapterSummary;
  const arc = selectArc(state);
  const tags = new Set([...chapter.entityIds, ...chapter.locationIds, ...chapter.threadIds]);
  const cards = memoryItems(state, null).filter((i) => i.kind !== 'fact' && i.kind !== 'chapter' && tags.has(i.id));
  const facts = memoryItems(state, null).filter((i) => i.kind === 'fact' && i.turn >= chapter.turnRange[0] && i.turn <= chapter.turnRange[1]);
  const head = [
    // m9-playtest2 item 1c (D-634): the state's rank, master and duty; the summary never records one it does not hold.
    rankStateLine(state, selectRankName(state), selectDutyLine(state)),
    // m9-playtest3 item 5: the summaries name the player character, never "the character".
    `THE PLAYER CHARACTER: ${state.character.name || 'unnamed'}`,
    `ARC (previous)\n${arc ? arc.text : 'none (this is the first chapter)'}`,
    `CHAPTER: turns ${chapter.turnRange[0]}-${chapter.turnRange[1]}, ${formatDate(chapter.dayRange[0])} to ${formatDate(chapter.dayRange[1])} (closed: ${chapter.closeReason})`,
    `PEOPLE, PLACES AND THREADS\n${cards.length ? cards.map((c) => `- ${c.text}`).join('\n') : 'none recorded'}`,
    ...(facts.length ? [`FACTS LEARNED\n${facts.map((f) => `- ${f.text}`).join('\n')}`] : []),
  ].join('\n\n');

  const turns = records.map((r, i) => ({ turn: turnOf(r, i), player: describeInput(r.input), gm: r.narrative })).filter((t) => t.turn >= chapter.turnRange[0] && t.turn <= chapter.turnRange[1]);
  const budget = SUMMARY_INPUT_CAP_TOKENS - est(head) - est(system);
  const full = turns.reduce((a, t) => a + est(t.gm) + est(t.player) + 10, 0);
  const share = full > budget && turns.length ? Math.max(40, Math.floor(budget / turns.length) - 20) : Infinity;
  const turnText = turns.map((t) => `Turn ${t.turn}\nPLAYER: ${t.player}\nGM: ${share === Infinity ? t.gm : clipTo(t.gm, share, est)}`).join('\n\n');
  const text = `${head}\n\nTURNS\n${turnText}`;
  const messages: Message[] = [{ role: 'user', text }];
  const sections: SectionReport[] = [
    section('gmRules', CONTEXT_CAPS.gmRules, system, est, [{ id: 'chapter-summary', tokens: est(system) }]),
    section('memory', null, head, est, cards.map((c) => ({ id: c.id, tokens: est(c.text) }))),
    section('recentTurns', SUMMARY_INPUT_CAP_TOKENS, turnText, est, turns.map((t) => ({ id: `turn ${t.turn}`, tokens: est(t.gm), ...(share !== Infinity ? { note: 'clipped' } : {}) }))),
  ];
  return { system, messages, report: finishReport('summary', opts, sections, system, messages) };
}

/**
 * The powers at this date (M7, D-400; src/data/worldControl.ts): who leads them, and who controls the current place and
 * its ancestors. Only what the lore states, with this campaign's changes and the freeze (D-466); inferred readings are
 * marked. Nothing when the date has no entries.
 */
function worldLines(state: GameState, placeNames: readonly string[]): string[] {
  const tag = (inferred: boolean | undefined, held: string | null): string => `${inferred ? ' [inferred]' : ''}${held === 'frozen' ? ' [held: history changed here]' : held === 'changed' ? ' [changed in this campaign]' : ''}`;
  const leaders = selectLeaders(state);
  const control = selectControl(state, placeNames);
  return [
    ...(leaders.length ? [`Leaders: ${leaders.map((l) => `${l.office}: ${l.holder}${tag(l.inferred, l.held)}`).join('; ')}`] : []),
    ...control.map((c) => `Control: ${c.place}: ${c.side} (${c.note})${tag(c.inferred, c.held)}`),
  ];
}

/** At most this many named figures' whereabouts per turn (D-420). */
const NAMED_ON_RECORD_MAX = 6;

/**
 * The canon figures named this turn (D-420): the canon links of the NPCs in focus (referenced or named), and any roster
 * figure whose lore alias appears in the player's words.
 */
function namedCanonIds(state: GameState, focus: readonly string[], playerText: string, bby: number): string[] {
  const out = new Set<string>();
  for (const id of focus) {
    const c = state.npcs.byId[id]?.canonId;
    if (c) out.add(c);
  }
  const text = ` ${normalizeText(playerText)} `;
  if (text.trim()) {
    for (const e of LORE_INDEX.entities) {
      if (!CANON_BY_ID.has(e.canonId) || e.fromYear > -bby || -bby > e.toYear) continue;
      if (e.aliases.some((a) => a.length > 3 && text.includes(` ${a} `))) out.add(e.canonId);
    }
  }
  return [...out];
}

/** How an off-board reason reads for the narrator (D-401 [4]). */
/**
 * Old for their own life (m9-lifespans item 6): past OLD_BODY_H (80), Human-equivalent, the body reads as old; the body age follows the
 * character's own lifespan, so a long-lived Master is old later than a labourer.
 */
function oldBodyWords(state: GameState): string {
  // Old by years lived (m9-overnight 1F15), the body beside it; a body old before its years (a short life) still reads old.
  const body = selectAgeing(state).bodyAge;
  const words = oldWords(selectHumanAge(state), body);
  return words ? `, ${words}` : body >= OLD_BODY_H ? `, old in body (the body of a Human of ${Math.round(body)})` : '';
}

const OFF_BOARD_TEXT = { unborn: 'not yet born', dead: 'dead', unavailable: 'out of sight', imprisoned: 'imprisoned elsewhere' } as const;

/** The character's side for era rules: the start option's, else the path's (D-401 [8]). */
const PATH_FACTION: Readonly<Record<string, string>> = { jedi: 'jediOrder', sith: 'sithEmpire' };

/**
 * The board at this place (D-401 [3], [4], [8]): the canon figures the lore places here this year (only those on the
 * board), a warning for each story NPC named after a canon figure who is off the board now (the link was refused), and
 * the era rules for this place and the factions in play. No full roster is sent.
 */
function boardFigure(state: GameState) {
  const diverged = new Set(selectNpcs(state).filter((n) => n.canonId && n.canonDiverged).map((n) => n.canonId!));
  // A figure whose recorded death did not come about in this campaign is on the board (D-467).
  const figure = (canonId: string): ReturnType<typeof selectCanonInCampaign> | undefined => {
    const n = CANON_BY_ID.get(canonId);
    return n ? selectCanonInCampaign(state, n) : undefined;
  };
  return { diverged, figure };
}

/** The character's own side for era rules and closed worlds (D-401 [8]). */
function ownFaction(state: GameState): string | undefined {
  const c = selectCharacter(state);
  return c.start?.faction ?? PATH_FACTION[c.path];
}

/** The figures the lore places here this year who are on the board (D-401 [3], D-420). */
function canonHere(state: GameState, bby: number, placeNames: readonly string[]): ReturnType<typeof onRecordAt> {
  const { diverged, figure } = boardFigure(state);
  const onBoard = (canonId: string): boolean => {
    const n = canonId ? figure(canonId) : undefined;
    return !n || canonOffBoard(n, bby) === null;
  };
  return onRecordAt(placeNames, bby).filter((p) => !diverged.has(p.canonId) && (onBoard(p.canonId) || p.imprisoned));
}

/**
 * The board at this place that stays the same all day (D-401 [3], [4], [8]; opt-1 C1 moved it to the WORLD block): the canon
 * figures on record here this year, the era rules for this place and the character's own side, closed worlds and world states.
 */
function boardStableLines(state: GameState, bby: number, placeNames: readonly string[]): string[] {
  const lines: string[] = [];
  // D-420 (Jared): every on-record whereabouts at this place, for figures on the board (or held here); never a full list. A figure
  // the campaign has diverged from (D-419) is left out: the lore's whereabouts no longer apply to them.
  const here = canonHere(state, bby, placeNames);
  if (here.length) lines.push(`Canon figures here (on record this year; introduce them only as the story reaches them): ${here.map((p) => `${p.name}: ${p.doing}`).join('; ')}`);
  const own = ownFaction(state);
  for (const r of selectEraRules(state, placeNames, own ? [own] : [])) lines.push(`Era rule: ${r.text}`);
  // Closed worlds for the character's side (D-402 [5]-[8]): names only, plus the reason when the scene is at one.
  const closed = closedWorlds(mapSide(own), bby);
  if (closed.length) lines.push(`Closed worlds this year (no known route, secret, or not yet existing; the character can't travel there without a story reason): ${closed.map((g) => g.place).join(', ')}`);
  for (const g of closed) if (placeNames.some((n) => ` ${n.toLowerCase()} `.includes(` ${g.place.toLowerCase()} `))) lines.push(`Closed world here: ${g.place}: ${g.reason}${g.storyException ? ` (allowed with a story reason: ${g.storyException})` : ''}`);
  // Destroyed worlds (D-440): the map shows debris, not a planet, from the year on.
  for (const w of WORLD_STATES) if (worldStateAt(w.place, bby) && placeNames.some((n) => ` ${n.toLowerCase()} `.includes(` ${w.place.toLowerCase()} `))) lines.push(`World state here: ${w.place} is an ${w.kind} in the ${w.system} (${w.reason}), not a planet.`);
  return lines;
}

/**
 * The board lines that follow the scene and the player's words (D-401 [4], D-420): the whereabouts of a canon figure named this turn,
 * a warning for each story NPC named after a canon figure who is off the board now, and the era rules the factions present add.
 */
function boardSceneLines(state: GameState, bby: number, named: readonly string[] = []): string[] {
  const lines: string[] = [];
  const chain = selectLocationChain(state, selectCurrentLocationId(state));
  const placeNames = chain.flatMap((l) => [l.name, ...l.aliases, l.region ?? ''].filter(Boolean));
  const { diverged, figure } = boardFigure(state);
  const hereIds = new Set(canonHere(state, bby, placeNames).map((p) => p.canonId));
  const namedLines: string[] = [];
  for (const id of named) {
    if (hereIds.has(id) || diverged.has(id) || namedLines.length >= NAMED_ON_RECORD_MAX) continue;
    const canon = figure(id);
    if (!canon) continue;
    const off = canonOffBoard(canon, bby);
    if (off && off !== 'imprisoned') {
      const why = canonStatusAt(canon, bby);
      namedLines.push(`${canon.name}: ${(off === 'dead' ? canonDepartureWords(canon, bby) : null) ?? OFF_BOARD_TEXT[off]}${why ? ` (${why.note})` : ''}`);
      continue;
    }
    const rec = onRecordFor(id, bby);
    if (rec.length) namedLines.push(`${canon.name}: ${rec.map((r) => (r.place ? `${r.doing} (${r.place})` : r.doing)).join('; ')}`);
  }
  if (namedLines.length) lines.push(`Named canon figures on record this year (whereabouts not stated are open): ${namedLines.join('; ')}`);
  const warned: string[] = [];
  for (const n of selectNpcs(state)) {
    if (n.canonId || warned.length >= 3) continue;
    const hit = findCanonEntity(LORE_INDEX, normalizeAlias(n.name), -bby);
    const canon = hit ? figure(hit.canonId) : undefined;
    const off = canon ? canonOffBoard(canon, bby) : null;
    if (canon && off) warned.push(`${n.name} (${n.id}) is not the canon ${canon.name}, who is ${(off === 'dead' ? canonDepartureWords(canon, bby) : null) ?? OFF_BOARD_TEXT[off]} this year; treat them as someone else, or correct the story`);
  }
  for (const w of warned) lines.push(`Board warning: ${w}`);
  // The era rules the factions present add to the character's own side's (those are in the WORLD block).
  const own = ownFaction(state);
  const factions = new Set<string>(own ? [own] : []);
  for (const id of selectPresentNpcIds(state)) { const f = state.npcs.byId[id]?.factionId; if (f) factions.add(f); }
  const ownRules = new Set(selectEraRules(state, placeNames, own ? [own] : []).map((r) => r.text));
  for (const r of selectEraRules(state, placeNames, [...factions])) if (!ownRules.has(r.text)) lines.push(`Era rule: ${r.text}`);
  return lines;
}

/**
 * The holocrons of the campaign's start year (D-441; src/data/holocrons.ts), resolved at the start date: those on
 * record at the current place every turn, and the whole list when the player's words name holocrons or one of them.
 * Undated holocrons are left out (pending Jared's ruling).
 */
function holocronLines(state: GameState, placeNames: readonly string[], playerText: string): string[] {
  const list = holocronsAt(dateFromAbsDay(state.clock.startDay ?? state.clock.now.day).year);
  if (!list.length) return [];
  const text = ` ${normalizeText(playerText)} `;
  const named = /\bholocrons?\b/i.test(playerText) || list.some((h) => text.includes(` ${normalizeText(h.name)} `));
  if (named) return [`Holocrons on record at the campaign's start (holder or location then; nothing else is on record, and the story may have moved them since): ${list.map(holocronLine).join('; ')}`];
  const places = placeNames.map((p) => normalizeText(p)).filter((p) => p.length > 3);
  const here = list.filter((h) => h.holder && places.some((p) => ` ${normalizeText(h.holder!)} `.includes(` ${p} `)));
  return here.length ? [`Holocrons on record at this place at the campaign's start: ${here.map(holocronLine).join('; ')}`] : [];
}

/** The era's rank names (architecture §15, D-308, D-405): one line per order in use. */
function rankLines(year: number): string[] {
  const rows = rankErasAt(year);
  return rows.length ? [`Rank names in this era: ${rows.map((r) => `${r.order} (${r.era}): ${r.names}`).join('; ')}`] : [];
}
