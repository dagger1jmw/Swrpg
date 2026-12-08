// Missions in the turn (m9-missions B3, B4, B6, B8; spec/missions.md). Pure: the code decides each stage from the player's
// approach (a skill roll, a fight, a battle, or travel), moves the character on a mission's travel, evacuates a badly wounded
// character, sends the Council's best straight on, and offers the mission's choices. The narrator tells it; it never resolves a
// stage, moves the character between worlds or ends the mission.
import type { Choice } from '../ai/schemas/compose';
import type { Intent } from '../ai/schemas/intent';
import { MENTION_ONLY, PLANETS } from '../data/galaxyMap';
import { APPROACHES, FORCE_APPROACHES, MISSION_TYPES, STAGE_RULES, type ApproachId } from '../data/missions.config';
import { minionKindForYear, minionKindPlausible } from '../data/npcGen.config';
import { dateFromAbsDay } from '../engine/calendar';
import { selectControl } from '../features/world/selectors';
import { efficiency } from '../engine/fatigue';
import { nextFloat, type RngState } from '../engine/rng';
import { checkRating, rollLine, type CheckCard } from '../engine/rolls';
import { callInTest, delegateChance, delegationTest, lendTest, requestOpen, selectTrust, soloTest, warFrontWorld, allHandsNow, allHandsWorld, allyBonus, approachFor, approachRating, buildMission, chainRoll, complicationLine, councilBestReason, currentStage, failsMission, frontsFor, pickMissionType, postingFor, selectCurrentWorld, selectDutySide, selectHomeBase, selectSideWar, stageFoeCount, woundVerdict, worldOpen, type Mission } from '../features/duty/selectors';
import { selectFatigue, selectIsSpent, selectLastingPenalty, selectWoundPenalty, selectWounds } from '../features/health/selectors';
import { selectLevelExact, selectPerformance, selectRust } from '../features/progression/selectors';
import { DIFFICULTY_STAKES } from '../data/skillXp.config';
import { selectStanding } from '../features/ranks/selectors';
import { resolveLocationRef } from '../features/locations/selectors';
import { chargeForStage } from '../features/battles/selectors';
import { advanceTime } from '../state/advanceTime';
import { fieldPractice } from '../state/fieldPractice';
import { applyEvents, type AppliedEvent, type RejectedEvent } from '../state/applyEvents';
import type { GameState } from '../state/gameState';
import type { GameEvent, Registry } from '../state/types';
import { planTravel, type TravelOutcome } from './travel';
import { baseHealDays } from '../engine/healing';
import { selectSettlingIn } from '../features/padawanPath/selectors';
import { selectTurnInPlay } from '../features/clock/selectors';

/** What a mission step did to the turn: the state after it and what to add to the draft. */
export interface MissionStep {
  state: GameState;
  applied: AppliedEvent[];
  rejected: RejectedEvent[];
  notices: string[];
  report: string[];
  checks: CheckCard[];
  seconds: number;
}

const yearOf = (s: GameState): number => dateFromAbsDay(s.clock.now.day).year;
const forceUser = (s: GameState): boolean => s.character.path === 'jedi' || s.character.path === 'sith' || s.character.path === 'outsider';

/** A runner for engine events and time on a state (collects what the turn's draft needs). */
function runner(registry: Registry<GameState>, initial: GameState) {
  const out: MissionStep = { state: initial, applied: [], rejected: [], notices: [], report: [], checks: [], seconds: 0 };
  const apply = (events: readonly unknown[]): AppliedEvent[] => {
    const r = applyEvents(registry, out.state, events, { source: 'engine' });
    out.state = r.state;
    out.applied.push(...r.applied);
    out.rejected.push(...r.rejected);
    out.notices.push(...r.notices);
    for (const a of r.applied) out.report.push(...a.notes);
    return r.applied;
  };
  /** A short session on the routine's plan after the day's work, when the day allows one (m9-tune A2; state/fieldPractice.ts). */
  const practice = (): void => {
    const p = fieldPractice(registry, out.state);
    if (!p.line) return;
    out.state = p.state;
    out.applied.push(...p.applied);
    out.rejected.push(...p.rejected);
    out.notices.push(...p.notices);
    out.seconds += p.seconds;
    out.report.push(`mission: ${p.line}`);
  };
  /**
   * Hours pass on the mission: work by day, a night's sleep between (no free day on a mission, B11); a working day ends with practice.
   * `onDay`: run as each further working day begins (the days past the first, which the player does not play; D-712).
   */
  const pass = (hours: number, occupation: 'activity' | 'rest', why: string, onDay?: () => void): void => {
    let left = Math.max(0, hours);
    while (left > 0) {
      const chunk = Math.min(left, 16);
      const r = advanceTime(registry, out.state, { seconds: Math.round(chunk * 3600), reason: why, source: 'turnDraft', occupation });
      out.state = r.state;
      out.applied.push(...r.applied);
      out.rejected.push(...r.rejected);
      out.notices.push(...r.notices);
      out.seconds += r.secondsAdvanced;
      left -= chunk;
      if (left > 0) {
        if (occupation === 'activity') practice();
        const z = advanceTime(registry, out.state, { seconds: 8 * 3600, reason: `${why}: the night`, source: 'turnDraft', occupation: 'sleep' });
        out.state = z.state;
        out.applied.push(...z.applied);
        out.rejected.push(...z.rejected);
        out.notices.push(...z.notices);
        out.seconds += z.secondsAdvanced;
        apply([{ type: 'sleepCompleted', hours: 8 }]);
        if (occupation === 'activity') onDay?.();
      }
    }
  };
  const rng = (): RngState => out.state.meta.rngState;
  const setRng = (r: RngState): void => {
    out.state = { ...out.state, meta: { ...out.state.meta, rngState: r } };
  };
  const draw = (): number => {
    const [u, r] = nextFloat(rng());
    setRng(r);
    return u;
  };
  return { out, apply, pass, practice, rng, setRng, draw };
}

/** The words a mission uses for who holds its place: "Imperial-held", "Sith-occupied", "a Hutt world" (m9-overnight 2B8). */
const HOLDER_WORDS: readonly (readonly [RegExp, string])[] = [
  [/\b(?:imperial|sith|empire)[- ](?:held|occupied|controlled|garrison\w*)\b|\bheld by the (?:sith )?empire\b|\bunder (?:imperial|sith) (?:control|occupation)\b/i, 'sithEmpire'],
  [/\b(?:republic)[- ](?:held|occupied|controlled)\b|\bheld by the republic\b/i, 'republic'],
  [/\b(?:separatist|confederacy|cis)[- ](?:held|occupied|controlled)\b|\bheld by the (?:separatists|confederacy)\b/i, 'confederacy'],
  [/\bmandalorian[- ](?:held|occupied|controlled)\b/i, 'mandalorians'],
  [/\bhutt[- ](?:held|controlled)\b|\bhutt space\b/i, 'hutts'],
];
/** Who holds a mission's place: the dated control table, else the mission's own words; null when neither says. */
export function placeHolder(s: GameState, m: Mission, where: string | null | undefined): string | null {
  if (where) {
    const c = selectControl(s, [where]).find((x) => x.side !== 'contested' && x.side !== 'neutral' && x.side !== 'unknown to the galaxy');
    if (c) return c.side;
  }
  const text = [m.title, m.objective, ...m.stages.map((st) => `${st.label} ${'text' in st ? String((st as { text?: string }).text ?? '') : ''}`)].join(' ');
  for (const [re, side] of HOLDER_WORDS) if (re.test(text)) return side;
  return null;
}

/** The enemy a mission's fight stage meets, by the side's war and the year (B3): a minion kind of the era. */
function enemyKind(s: GameState, m: Mission): string {
  const side = selectDutySide(s);
  const war = selectSideWar(s);
  const year = yearOf(s);
  // The war's soldiers fight only on its fronts this year (m9-playtest5 item 15: Sith troopers in Coruscant's underlevels before the
  // Sacking): elsewhere a mission meets hirelings, agents' muscle at most.
  const st = currentStage(m);
  const where = st?.world ?? m.targetWorld;
  const peaceful = !war || ['investigation', 'diplomacy', 'escort', 'manhunt', 'infiltration'].includes(m.type) || !warFrontWorld(s, where);
  let want = 'thug';
  // Whoever holds the place (m9-overnight 2B8; playtest 9b: an Imperial-held Fondor reconnaissance in 3,661 met "3 Thugs" twice): the
  // control table, else the mission's own words for the holder; an enemy-held place fields the holder's soldiers.
  const holder = placeHolder(s, m, where);
  const enemyHeld = holder !== null && holder !== side && !(holder === 'republic' && side === 'jediOrder') && !(holder === 'jediOrder' && side === 'republic');
  if (enemyHeld) {
    want = holder === 'sithEmpire' || holder === 'sith' ? 'sithTrooper' : holder === 'mandalorians' ? 'mandalorian' : holder === 'hutts' ? 'thug' : holder === 'republic' ? (war?.id === 'cloneWars' ? 'cloneTrooper' : 'trooper') : holder === 'confederacy' ? 'battleDroid' : 'trooper';
    return minionKindPlausible(minionKindForYear(want, year).kind, dateFromAbsDay(s.clock.now.day), where ?? null).kind;
  }
  if (!peaceful) {
    if (side === 'sithEmpire' || side === 'sith') want = 'trooper';
    else if (war?.id === 'cloneWars') want = 'battleDroid';
    else if (war?.id === 'yuuzhanVongWar') want = 'yuuzhanVongWarrior';
    else if (war?.id === 'galacticCivilWar') want = 'stormtrooper';
    else if (war?.id === 'greatGalacticWar' || war?.id === 'galacticWar') want = 'sithTrooper';
    else if (war) want = 'trooper';
  }
  return minionKindForYear(want, year).kind;
}

/**
 * The master's decision for the current stage of their own mission (m9-padawan-solo, D-739): once a stage, a stage that needs only one
 * Jedi is handed to the Padawan when the age, trust and ability tests hold, at the trust's chance (DELEGATE). Engine events only.
 */
function considerDelegation(run: ReturnType<typeof runner>): void {
  const s = run.out.state;
  const m = s.duty.mission;
  if (!m || s.duty.status !== 'mission' || m.phase !== 'onSite' || m.outcome !== null || m.considered === m.current || m.delegated) return;
  const st = m.stages[m.current];
  if (!st || st.kind === 'travel' || st.kind === 'battle' || st.fightId !== null) return;
  const t = delegationTest(s, m);
  if (!t.what || !t.trust) return;
  const delegate = t.ok && run.draw() < delegateChance(t.trust);
  run.apply([{ type: 'missionDelegation', delegate, by: 'master', what: t.what, why: t.why }]);
  if (delegate) run.out.report.push(`mission: ${t.why} (${st.label}): the Padawan takes it alone`);
}

/** The master called in (D-739): help in range after its delay; the work counts as assisted. */
function callIn(run: ReturnType<typeof runner>): MissionStep {
  const c = callInTest(run.out.state);
  if (!c.ok) {
    run.out.notices.push(`No help in range: ${c.why}.`);
    run.out.report.push(`mission: calling the master in refused (${c.why})`);
    return run.out;
  }
  run.pass(c.hours, 'activity', 'mission: waiting for the master');
  run.apply([{ type: 'missionMasterCalled', why: c.why }]);
  run.out.report.push(`mission: ${c.master} called in (${c.why}; ${c.hours} h)`);
  return run.out;
}

/**
 * The Padawan's request (D-739; the player's say): take the current stage alone ('askRole'), a mission of their own ('askSolo', 18+),
 * or to be lent to a named Jedi ('askLend:<npc id>'). Each is a trust and ability check; a refusal says why. Null for anything else.
 */
export function tryPadawanRequest(registry: Registry<GameState>, state: GameState, explicit: string | null): MissionStep | null {
  if (!explicit || !/^ask(?:Role|Solo|Lend:)/.test(explicit)) return null;
  const run = runner(registry, state);
  if (explicit === 'askRole') {
    const m = state.duty.mission;
    const t = m ? delegationTest(state, m) : null;
    if (!m || !t || !t.what) {
      run.out.notices.push('There is no part of this stage to take alone.');
      return run.out;
    }
    run.apply([{ type: 'missionDelegation', delegate: t.ok, by: 'request', what: t.what, why: t.why }]);
    run.out.notices.push(t.ok ? `Granted: ${t.why}.` : `Refused: ${t.why}.`);
    run.out.report.push(`mission: asked to take ${t.what} alone: ${t.ok ? 'granted' : `refused (${t.why})`}`);
    return run.out;
  }
  const kind = explicit === 'askSolo' ? 'solo' : 'lend';
  const npcId = kind === 'lend' ? explicit.slice('askLend:'.length) : null;
  const t = kind === 'solo' ? soloTest(state, null) : lendTest(state);
  run.apply([{ type: 'padawanRequestAnswered', kind, granted: t.ok, npcId, why: t.why }]);
  run.out.notices.push(t.ok ? `Granted: ${t.why}; ${kind === 'solo' ? 'your next assignment is your own, of a kind you can take alone' : 'your next assignment is at their side'}.` : `Refused: ${t.why}.`);
  run.out.report.push(`padawan: asked for ${kind === 'solo' ? 'a mission of your own' : 'to be lent to another Jedi'}: ${t.ok ? 'granted' : `refused (${t.why})`}`);
  return run.out;
}

/** The Padawan's request choices at home (D-739): a mission of their own (18+), to be lent to a Jedi here. None while one waits. */
export function padawanRequestChoices(s: GameState): Choice[] {
  const t = selectTrust(s);
  if (!t || s.duty.status !== 'home' || !requestOpen(s) || s.combat.active) return [];
  const out: Choice[] = [];
  const age = soloTest(s, null);
  if (!/comes only from/.test(age.why)) out.push({ label: `Ask ${t.master} for a mission of your own`, intent: { actionType: 'other', missionApproach: 'askSolo' } });
  const roles = s.character.path === 'sith' ? ['sithLord'] : ['jediKnight', 'jediMaster'];
  for (const id of s.pacing.scene.presentNpcIds) {
    const n = s.npcs.byId[id];
    if (n && n.id !== t.masterId && n.status === 'active' && roles.includes(n.role)) out.push({ label: `Ask ${t.master} to lend you to ${n.name} for a mission`, intent: { actionType: 'other', missionApproach: `askLend:${n.id}` } });
  }
  return out.slice(0, 3);
}

/**
 * A turn's approach to the current stage (B3): a check rolled, a fight or a battle begun. Null when the mission has no stage on
 * site or the turn takes no approach to it (the turn is story; the stage waits).
 */
export function tryMissionStage(registry: Registry<GameState>, state: GameState, intent: Intent | null, explicit: string | null): MissionStep | null {
  const m = state.duty.mission;
  const stage = currentStage(m);
  if (!m || !stage || stage.kind === 'travel' || stage.battleFrom !== null) return null;
  if (state.combat.active || state.battles.active || state.battles.ground || state.battles.planning) return null;
  // A stage fight that is no longer being fought (m9-playtest5 item 2: interrupted by the narrator) never locks the stage.
  if (stage.fightId !== null && stageFightLive(state, stage.fightId)) return null;
  if (explicit === 'callIn') return callIn(runner(registry, state));
  const approach = approachFor(stage, intent, explicit, forceUser(state));
  if (approach === null && !(explicit === 'battle' && stage.kind === 'battle') && !(explicit === 'go' && stage.kind !== 'check')) return null;
  const run = runner(registry, state);
  // The master's decision for this stage comes before the first attempt (D-739); the attempt reads the state after it.
  considerDelegation(run);
  return attemptStage(run, explicit, approach);
}

/** The attempt itself, on the state after the master's decision (a delegated role leaves the master out of the party's help). */
function attemptStage(run: ReturnType<typeof runner>, explicit: string | null, approach: ApproachId | null): MissionStep {
  const { apply } = run;
  const state = run.out.state;
  const m = state.duty.mission!;
  const stage = currentStage(m)!;
  // An attached Jedi (m9-jedi-command2): the officer gives them charge of a task within the unit as the stage begins (data).
  const charge = chargeForStage(state, stage.id);
  if (charge) apply([{ type: 'missionChargeGiven', what: charge }]);
  if (stage.kind === 'battle' || explicit === 'battle') {
    const foe = enemyKind(state, m);
    const count = stage.battle === 'ship' ? 3 : 6;
    const before = state.battles.history.length;
    // A fleet action in plain words the battle code reads (the side's classes of each kind in service).
    // A mission's fleet grant (D-618; now only a granted role or a world event) puts the player in command; the ground grant is read
    // by who plans, and an attached Jedi's charge by the part they take.
    const fleetGrant = m.command?.scope.includes('fleet') === true;
    if (stage.battle === 'ship') apply([{ type: 'shipBattleProposed', what: `enemy: ${count} frigates, two corvettes; allies: ${count} frigates, two corvettes${fleetGrant ? '; role: commander' : ''}` }]);
    // A front-line engagement holds a position (its objective): the player's side defends it.
    else apply([{ type: 'groundBattlePlanned', site: m.targetWorld, enemy: `${count} ${foe === 'battleDroid' ? 'B1s' : 'troops'}, artillery`, ours: '6 troops, armour, artillery', ...(m.type === 'frontline' ? { defending: true } : {}) }]);
    const isOpen = (): boolean => run.out.state.battles.planning !== null || run.out.state.battles.active !== null || run.out.state.battles.ground !== null;
    // A fleet action stays a ship battle (m9-playtest5 item 3): refused, it is proposed again with the plainest in-service kind (one
    // corvette a side); it is never fought as a duel and never marked done unfought.
    if (stage.battle === 'ship' && !isOpen()) apply([{ type: 'shipBattleProposed', what: `enemy: ${count} corvettes; allies: ${count} corvettes${fleetGrant ? '; role: commander' : ''}` }]);
    const opened = isOpen();
    if (!opened && stage.battle === 'ship') {
      const why = run.out.rejected.map((r) => r.reason).join('; ') || 'refused';
      run.out.report.push(`mission: the fleet action could not be opened (${why}); the stage waits`);
      run.out.notices.push(`The fleet action could not be joined now (${why}).`);
      return run.out;
    }
    if (!opened) {
      // The battle could not be opened (the code's checks refused it): it is fought in the line instead, as a fight.
      run.out.report.push(`mission: the battle could not be opened (${run.out.rejected.map((r) => r.reason).join('; ') || 'refused'}); fought in the line`);
      return startFight(run, m, stage, state);
    }
    apply([{ type: 'missionStageStarted', fightId: null, battleFrom: before }]);
    run.out.report.push(`mission: ${stage.label}: the battle is opened (${stage.battle === 'ship' ? 'a fleet action' : 'a ground battle'})`);
    return run.out;
  }
  if (stage.kind === 'fight' || approach === 'fight') return startFight(run, m, { ...stage, foes: stage.foes ?? { grade: 2, count: [2, 5] } }, state);
  // A check (B3): the approach's skill against the stage's rating, the allies' help, the wounds and fatigue as any roll.
  const a = APPROACHES[approach as ApproachId];
  const skill = a.skill!;
  const { rating, fit } = approachRating(stage, approach as ApproachId);
  const own = selectPerformance(state, skill);
  const help = allyBonus(state, m, skill, own);
  const [card, r1] = checkRating(state.meta.rngState, {
    label: `${stage.label}: ${a.label.toLowerCase()}`,
    skillId: skill,
    levelInputs: {
      level: own,
      woundPenalty: selectWoundPenalty(state, skill),
      lasting: selectLastingPenalty(state, skill),
      rust: selectRust(state, skill),
      vitalitySpent: selectIsSpent(state),
      fatigueEfficiency: efficiency(selectFatigue(state).p),
    },
    modifiers: [...(help.value ? [{ source: `help from ${help.who.join(', ')}`, value: help.value }] : []), ...(STAGE_RULES.experience[state.ranks.rank] ? [{ source: 'field experience', value: STAGE_RULES.experience[state.ranks.rank]! }] : [])],
    rating,
    notes: [fit ? 'an approach that fits the stage' : 'a poor fit for this stage (harder)', ...(stage.harder ? [`${stage.harder} complication(s) make it harder`] : [])],
  });
  run.setRng(r1);
  run.out.checks.push(card);
  const [lo, hi] = stage.hours;
  const hours = Math.round((lo + run.draw() * (hi - lo)) * 10) / 10;
  if (card.success) apply([{ type: 'missionStageResolved', success: true, why: `${a.label} (margin ${card.margin.toFixed(1)})` }]);
  else {
    const comp = complicationLine(m, run.draw());
    const fail = failsMission(m);
    apply([{ type: 'missionStageResolved', success: false, why: `${a.label} failed (margin ${card.margin.toFixed(1)})`, complication: comp, ...(fail ? { failMission: true } : card.margin <= -5 ? { insert: true } : {}) }]);
  }
  // XP from the roll (m9-tune A4; before, only a Stealth roll taught anything): the skill it read learns from field use.
  apply(stageXp(run.out.state, approach as ApproachId, skill, card));
  // A social stage's days past the first (m9-floors item 5b, D-712): days of talk the player does not play, each a social line at the
  // stage's stakes as live play gives, whoever does the talking (a Padawan in the party earns it too).
  const social = socialStage(stage) ? (): void => void apply(socialDayXp(card)) : undefined;
  run.pass(hours, 'activity', `mission: ${stage.label}`, social);
  run.out.report.push(`mission: ${stage.label}: ${a.label.toLowerCase()} rolled ${rollLine(card)} against DC ${card.dc.toFixed(1)} (${card.success ? 'success' : 'failure'}); ${hours} h`);
  run.practice();
  return run.out;
}

/** The approaches that are talk (m9-tune A4): a conversation with something at stake, so a social line (Charisma) as well. */
const SOCIAL_APPROACHES: readonly ApproachId[] = ['persuade', 'influence', 'read'];

/** A social stage (D-712): a check where talking your way through fits (negotiation, a diplomatic handover, questioning, a cover). */
export const socialStage = (stage: { kind: string; approaches?: readonly string[] }): boolean => stage.kind === 'check' && (stage.approaches ?? []).includes('persuade');

/** A day of a social stage the player does not play (D-712): a social line at the stage's stakes (the check's difficulty). */
export const socialDayXp = (card: CheckCard): GameEvent[] => [{ type: 'playXpEarned', source: 'socialLine', stakes: DIFFICULTY_STAKES[card.difficulty] ?? 'notable', why: "a day of a mission's talks" }];

/**
 * XP from a stage's roll (m9-tune A4): Stealth by its field-use rule, Charisma by the persuasion rule (the stage's rating as the
 * resistance), every other skill by the field-check rule; a social approach on another skill (influence, read them) adds a
 * social line. Stakes from the check's difficulty; the gap is the rating against the skill.
 */
export function stageXp(s: GameState, approach: ApproachId, skill: string, card: CheckCard): GameEvent[] {
  const stakes = DIFFICULTY_STAKES[card.difficulty] ?? 'notable';
  const gap = card.rating - selectLevelExact(s, skill);
  const base = { type: 'playXpEarned', success: card.success, stakes, gap } as const;
  const out: GameEvent[] = [];
  if (skill === 'stealth') out.push({ ...base, source: 'stealth', why: 'stealth in the field' });
  else if (skill === 'charisma') out.push({ ...base, source: 'persuasion', why: 'talking your way through a mission' });
  else out.push({ ...base, source: 'fieldCheck', skillId: skill, why: `${APPROACHES[approach].label.toLowerCase()} on a mission`.slice(0, 120) });
  if (SOCIAL_APPROACHES.includes(approach) && skill !== 'charisma') out.push({ type: 'playXpEarned', source: 'socialLine', stakes, why: "a mission's talks" });
  return out;
}

/** A fight stage begun (B3: the combat engine decides it): minions of the era, a share held by the allies on the mission (B7). */
function startFight(run: ReturnType<typeof runner>, m: Mission, stage: NonNullable<ReturnType<typeof currentStage>>, s0: GameState): MissionStep {
  const kind = enemyKind(s0, m);
  const count = stageFoeCount(stage, m, run.draw());
  run.apply([{ type: 'fightBegun', fromPending: false, opponentRefs: [], minionGroups: [{ kind, count }], stakes: 'serious', terrainTags: [] }]);
  const id = run.out.state.combat.active?.id ?? null;
  if (id) {
    run.apply([{ type: 'missionStageStarted', fightId: id, battleFrom: null }]);
    run.out.report.push(`mission: ${stage.label}: a fight against ${count} (${kind})${m.party.masterId || m.party.padawanId ? '; your companion holds the rest' : ''}`);
  } else run.out.report.push(`mission: ${stage.label}: the fight could not begin (${run.out.rejected.map((r) => r.reason).join('; ')})`);
  return run.out;
}

/** A stage's fight is still being fought: a fight is under way or about to begin (its own, or one in its place). */
export function stageFightLive(s: GameState, _fightId: string): boolean {
  return s.combat.active !== null || s.combat.pending !== null;
}

const WORLDS = [...PLANETS, ...MENTION_ONLY];
const isMapWorld = (name: string | null | undefined): name is string => !!name && WORLDS.some((p) => p.name.toLowerCase() === name.toLowerCase());

/** The engine's move to a map world (created when new): a mission's travel ends there in code (B4). */
function moveTo(s: GameState, world: string): GameEvent[] {
  const id = resolveLocationRef(s, world);
  if (id) return [{ type: 'locationChanged', locationRef: id }];
  const w = WORLDS.find((p) => p.name.toLowerCase() === world.toLowerCase())!;
  return [{ type: 'locationIntroduced', name: w.name, kind: 'planet', region: w.region || 'Outer Rim Territories', description: '', moveHere: true }];
}

/**
 * After a turn (B3, B4, B6, B8): the code moves the character at the end of a mission's trip, decides a stage whose fight or battle
 * has ended, cuts the mission short for a bad wound (an evacuation home for a severe one), ends it back at base, and sends the
 * Council's best straight on when the work is done.
 */
export function missionAfterTurn(registry: Registry<GameState>, state: GameState, travel: TravelOutcome | null, arrived: boolean, atStart: { id: string; outcome: string | null } | null = null): MissionStep {
  const run = runner(registry, state);
  const { apply, out } = run;
  // The trip's end (B4; m9-release A12: every trip, not only the code's own): the code moves the character to the world, and a
  // mission's arrival is recorded. The narrator never moves the character between worlds.
  if (travel?.ok && arrived && isMapWorld(travel.to)) {
    if (selectCurrentWorld(out.state)?.toLowerCase() !== travel.to.toLowerCase()) apply(moveTo(out.state, travel.to));
    const m = out.state.duty.mission;
    if (m && m.phase === 'outbound' && m.targetWorld.toLowerCase() === travel.to.toLowerCase()) apply([{ type: 'missionArrived', where: 'target' }]);
    const st = m ? currentStage(m) : null;
    if (m && st?.kind === 'travel' && st.world?.toLowerCase() === travel.to.toLowerCase()) apply([{ type: 'missionArrived', where: 'stage' }]);
  }
  const m0 = out.state.duty.mission;
  const stage = currentStage(m0);
  // A fight stage's fight is over (B3: the combat engine's result stands). m9-playtest5 item 2: interrupted (the narrator's alarm, an
  // outside event), the stage is offered again; a substitute fight fought after it decides it as the stage's own would have.
  const last = out.state.combat.last;
  if (m0 && stage?.fightId && !out.state.combat.active && last && (last.id !== stage.fightId || last.outcome === 'interrupted')) {
    if (last.id !== stage.fightId && last.outcome === 'won') apply([{ type: 'missionStageResolved', success: true, why: 'the fight was won (a fight in place of the stage fight)' }]);
    else {
      apply([{ type: 'missionStageStarted', fightId: null, battleFrom: null }]);
      out.report.push(`mission: ${stage.label}: the stage fight ended unfinished (${last.id === stage.fightId ? 'interrupted' : `a later fight ${last.outcome}`}); the stage is offered again`);
    }
  } else if (m0 && stage?.fightId && !out.state.combat.active && last?.id === stage.fightId) {
    const o = last.outcome;
    if (o === 'won') apply([{ type: 'missionStageResolved', success: true, why: 'the fight was won' }]);
    else {
      const comp = o === 'fled' ? 'driven back' : o === 'lost' ? 'beaten in the fight' : complicationLine(m0, run.draw());
      apply([{ type: 'missionStageResolved', success: false, why: `the fight ended: ${o}`, complication: comp, ...(failsMission(m0) || o === 'lost' ? { failMission: failsMission(m0) || o === 'lost' } : {}) }]);
    }
  }
  // A battle opened at a battle stage by the story (the narrator's groundBattlePlanned or shipBattleProposed, m9-playtest6 item 1: a
  // routed defeat on Ziost was offered again 15 minutes later) is the stage's battle: linked while it stands, decided when it ends.
  const b0 = out.state.battles;
  const endedNow = (b0.ended?.turn ?? -1) === selectTurnInPlay(out.state) && b0.history.length > 0;
  const mLink = out.state.duty.mission;
  const stL = currentStage(mLink);
  if (mLink && mLink.phase === 'onSite' && mLink.outcome === null && stL?.kind === 'battle' && stL.battleFrom === null) {
    // Of the stage's kind (a ground stage, a ground battle; a fleet action, a ship battle), never a blockade run on the way in.
    const ground = stL.battle !== 'ship';
    const open = ground ? b0.ground !== null || b0.planning !== null : b0.active !== null && !b0.active.blockade;
    const last = b0.history[b0.history.length - 1];
    if (open) apply([{ type: 'missionStageStarted', fightId: null, battleFrom: b0.history.length }]);
    else if (endedNow && last && (last.kind === 'ground') === ground && last.trigger !== 'blockade') apply([{ type: 'missionStageStarted', fightId: null, battleFrom: b0.history.length - 1 }]);
  }
  // A battle stage's battle is over (B3: the battle engine's result stands).
  const st2 = currentStage(out.state.duty.mission);
  const b = out.state.battles;
  if (st2?.battleFrom !== null && st2?.battleFrom !== undefined && b.active === null && b.ground === null && b.planning === null) {
    // The record is the battle's that ended this turn, or one added since the stage began (the history keeps the last 30, so its
    // length alone stops growing after 30 battles).
    const rec = b.history.length > st2.battleFrom || (b.ended?.turn ?? -1) === selectTurnInPlay(out.state) ? b.history[b.history.length - 1]! : null;
    if (rec?.outcome === 'won') apply([{ type: 'missionStageResolved', success: true, why: `the battle was won (${rec.reason})` }]);
    // Lost, or stood down from (the battle went on without you): the stage closes; a lost battle is never fought again (item 7).
    else apply([{ type: 'missionStageResolved', success: false, why: rec ? `the battle was ${rec.outcome}` : 'the battle went on without you', complication: rec ? `the battle was ${rec.outcome}` : 'the battle went on without you', ...(failsMission(out.state.duty.mission!) ? { failMission: true } : { close: true }) }]);
  }
  // Wounds (B8): a severe wound or worse ends the character's part (evacuated home, cut short); a moderate one sends them back
  // outside an all-hands situation; a minor one carries on.
  const m1 = out.state.duty.mission;
  const battleOpen = out.state.battles.active !== null || out.state.battles.ground !== null || out.state.battles.planning !== null;
  if (m1 && m1.outcome === null && !out.state.combat.active && !battleOpen && !out.state.health.death) {
    const verdict = woundVerdict(selectWounds(out.state), allHandsNow(out.state) !== null);
    if (verdict) {
      const evac = verdict.what === 'evacuate';
      apply([{ type: 'missionOutcome', outcome: 'cutShort', why: `${evac ? 'evacuated' : 'sent back'}: a ${verdict.wound.severity} wound` }]);
      if (evac && out.state.duty.posting) apply([{ type: 'postingEnded', why: `evacuated with a ${verdict.wound.severity} wound` }]);
      const home = evac ? selectHomeBase(out.state) : m1.base;
      const to = home?.planet ?? null;
      // An evacuation is treatment (m9-playtest6 item 8): the wounds dressed for the trip (no bleeding, no infection on the way),
      // then medical care where the healers are (the Temple's Halls of Healing, a base's medbay) until the worst wound is healed.
      if (evac) apply([{ type: 'careStarted', kind: 'field', hours: 0 }]);
      if (to && isMapWorld(to) && selectCurrentWorld(out.state)?.toLowerCase() !== to.toLowerCase()) {
        const trip = planTravel(out.state, { actionType: 'travel', targets: [], references: [], unknownNames: [to] } as Intent);
        const hours = trip?.ok ? trip.hours! : 48;
        run.pass(hours, 'rest', evac ? 'evacuated home' : 'sent back to base');
        apply(moveTo(out.state, to));
        out.report.push(`mission: ${evac ? 'evacuated' : 'sent back'} to ${to} (${hours} h)`);
      }
      if (evac) {
        const left = Math.max(1, ...selectWounds(out.state).map((w) => (1 - w.healProgress) * baseHealDays(w) / 2));
        apply([{ type: 'careStarted', kind: 'medical', hours: Math.min(24 * 120, Math.ceil(left * 24)) }]);
      }
      apply([{ type: 'missionEnded', how: evac ? 'evacuated home' : 'sent back to base', outcome: 'cutShort' }]);
      return out;
    }
  }
  // The work done (B6): the Council's best sent straight on; everyone else heads back to base.
  const m2 = out.state.duty.mission;
  // The work done this turn (the mission the turn began with, with no outcome then).
  const doneNow = atStart !== null ? atStart.id === m2?.id && atStart.outcome === null : !m0?.outcome;
  // A new Padawan's first work at the master's side ends at base (m9-playtest3 item 1d): no follow-up or chain on top of it; the
  // settling-in comes before the next mission.
  // At most one "sent straight on" in a row (m9-playtest5 item 11): a mission that was itself sent on ends at base, then the normal gap.
  if (m2 && m2.outcome === 'success' && m2.phase === 'return' && doneNow && selectSettlingIn(out.state) === null && m2.chainLength < 1) {
    // A lead past the job (m9-release A13): the follow-up on the same thread, for anyone.
    if (m2.followUp) chain(run, 'followUp', m2.followUp.world);
    else {
      const best = councilBestReason(out.state, selectStanding(out.state)) !== null;
      const how = chainRoll(out.state, best, run.draw(), run.draw(), allHandsNow(out.state) !== null);
      if (how) chain(run, how);
    }
  }
  // Back at base with the work done or failed: the mission ends at once (B4).
  const m3 = out.state.duty.mission;
  if (m3 && m3.outcome !== null) {
    const here = selectCurrentWorld(out.state);
    if (here && m3.base.planet && here.toLowerCase() === m3.base.planet.toLowerCase()) apply([{ type: 'missionEnded', how: 'back at base', outcome: m3.outcome }]);
  }
  // The master's decision for the stage now current (D-739), so the card and the choices show a delegated role before it is tried.
  if (!out.state.combat.active) considerDelegation(run);
  return out;
}

/**
 * The code's line for a mission that ended, failed or was sent straight on during the turn (m9-playtest5 item 1), from the state at
 * the turn's start and after the engine's resolution: the outcome, its reason, where the character is now and what comes next. It is
 * the feed's result line and the narrator's MISSION OVER line; null when the mission goes on.
 */
export function missionEndLine(before: GameState, after: GameState, applied: readonly AppliedEvent[]): { line: string; world: string | null } | null {
  const mb = before.duty.mission;
  if (!mb) return null;
  const ma = after.duty.mission;
  const name = mb.title.replace(/^Mission: /, '');
  const whereBefore = (selectCurrentWorld(before) ?? '').toLowerCase();
  const here = selectCurrentWorld(after);
  const moved = here !== null && here.toLowerCase() !== whereBefore;
  // A mission cut short by its stages (m9-playtest6 item 4) names the stage that failed.
  const failedStage = (after.duty.mission ?? mb).stages.find((st) => st.status === 'failed');
  const why = [...applied].reverse().find((a) => a.event.type === 'missionOutcome')?.event['why'] ?? (failedStage ? `${failedStage.label} failed` : undefined);
  // "a strike on Alderaan", never "a strike on Alderaan (Alderaan)" (m9-playtest6 item 10).
  const titled = (m: { title: string; targetWorld: string }): string => {
    const t = m.title.replace(/^Mission: /, '');
    return t.toLowerCase().includes(m.targetWorld.toLowerCase()) ? t : `${t} (${m.targetWorld})`;
  };
  const posting = applied.some((a) => a.event.type === 'postingEnded') ? '; your posting has ended' : '';
  if (ma && ma.id !== mb.id) {
    const how = [...applied].reverse().find((a) => a.event.type === 'missionChained')?.event['how'];
    const word = how === 'front' ? 'to another front' : how === 'recall' ? 'by an urgent recall' : 'to a follow-up';
    return { line: `Mission over: ${name} is done; you are sent straight on ${word}: ${titled(ma)}.`, world: null };
  }
  if (!ma) {
    const h = after.duty.history.at(-1);
    const outcome = h?.id === mb.id ? h.outcome : (mb.outcome ?? 'failure');
    const word = outcome === 'success' ? 'is done' : outcome === 'cutShort' ? `was cut short${typeof why === 'string' ? ` (${why})` : ''}` : 'has failed';
    return { line: `Mission over: ${name} ${word}${moved ? `; you are now on ${here}` : ''}${posting}.`, world: moved ? here : null };
  }
  if (mb.outcome === null && ma.outcome !== null) {
    const word = ma.outcome === 'success' ? 'done' : ma.outcome === 'failure' ? 'failed' : 'cut short';
    return { line: `Mission ${word}: ${name}${typeof why === 'string' ? ` (${why})` : ''}; head back to ${ma.base.name}.`, world: null };
  }
  return null;
}

/** Sent straight on (B6b): a follow-up on the same thread to the next world, another front, or an urgent recall. */
function chain(run: ReturnType<typeof runner>, how: 'followUp' | 'front' | 'recall', leadWorld: string | null = null): void {
  const s = run.out.state;
  const m = s.duty.mission!;
  const here = selectCurrentWorld(s);
  let base = m.base;
  let world: string | null = leadWorld;
  let type = MISSION_TYPES[m.type]!;
  if (how === 'front') {
    const p = postingFor(s, run.draw(), run.draw(), s.duty.posting?.frontId);
    if (p) {
      run.apply([{ type: 'postingAssigned', posting: p }]);
      base = { ...p.base };
      world = p.base.planet;
      type = MISSION_TYPES['frontline']!;
    }
  } else if (how === 'recall') {
    world = allHandsWorld(s);
    type = MISSION_TYPES['frontline']!;
  }
  if (!world) {
    // A follow-up: the plot leads on to the next world (a curated world, or a front of the war), the same story thread.
    const side = selectDutySide(s);
    const war = selectSideWar(s);
    const fronts = war && side ? frontsFor(war.id, side, yearOf(s), s).map((f) => f.world) : [];
    const pool = [...fronts, 'Alderaan', 'Ord Mantell', 'Taris', 'Nar Shaddaa', 'Tatooine', 'Corellia', 'Ryloth', 'Dantooine'].filter((w) => worldOpen(s, w) && w.toLowerCase() !== (here ?? '').toLowerCase());
    world = pool[Math.min(pool.length - 1, Math.floor(run.draw() * pool.length))]!;
    if (how === 'followUp') type = pickMissionType(s, run.draw());
  }
  const sx = run.out.state;
  const built = buildMission(sx, { type, world, base, id: `m${sx.duty.seq + 1}`, chainOf: m.id, chainLength: m.chainLength + 1, here, ...(how === 'followUp' ? { threadTitle: m.threadTitle } : {}) }, sx.meta.rngState);
  run.setRng(built.rng);
  if (how !== 'followUp') run.apply([{ type: 'threadOpened', title: built.mission.threadTitle, stakes: how === 'recall' ? 'An urgent recall from the Council.' : 'Moved to another front.', entityRefs: [] }]);
  run.apply([{ type: 'missionChained', how, mission: built.mission }]);
}

/**
 * The mission's own choices (B3, B4, B5): set out for the target, the approaches to the current stage, go in to a fight or take
 * a place in a battle, follow the trail, head back; travel to the front, home on leave, back from leave. The code's, first.
 */
export function missionChoices(s: GameState): Choice[] {
  const out: Choice[] = [];
  // Held (m9-playtest6 item 5): no trip, no "head back", no stage; the escape choices are the code's own.
  if (s.world.captivity) return out;
  const m = s.duty.mission;
  const here = (selectCurrentWorld(s) ?? '').toLowerCase();
  const travel = (label: string, world: string): Choice => ({ label, intent: { actionType: 'travel', targetRef: world } });
  if (s.duty.status === 'mission' && m) {
    if (m.outcome !== null) {
      if (m.base.planet && here !== m.base.planet.toLowerCase()) out.push(travel(`Head back to ${m.base.name}`, m.base.planet));
      return out;
    }
    // A mission that stopped a long skip (m9-overnight 2C11): played, or resolved as duty in code (once, or for the rest of the skip).
    const skipLeft = s.duty.resume ? s.duty.resume.targetDay - s.clock.now.day : 0;
    if (m.phase === 'outbound' && skipLeft >= 1 && !m.leftHome) {
      return [
        travel(`Play this mission: set out for ${m.targetWorld} (${MISSION_TYPES[m.type]?.name ?? 'the mission'})`, m.targetWorld),
        { label: `Resolve it as duty, then skip on (${skipLeft} day${skipLeft === 1 ? '' : 's'} left)`, intent: { actionType: 'other', missionApproach: 'asDuty' } },
        { label: 'Resolve missions as duty for the rest of the skip', intent: { actionType: 'other', missionApproach: 'asDutyAlways' } },
      ];
    }
    if (m.phase === 'outbound') return [travel(`Set out for ${m.targetWorld} (${MISSION_TYPES[m.type]?.name ?? 'the mission'})`, m.targetWorld)];
    const st = currentStage(m);
    // Stopped by "the mission needs you" (m9-playtest7 item 2): the stage's own choices go to it, and this one lets it lapse.
    const lapse: Choice | null = m.phase === 'onSite' && m.waitTold === m.current && s.duty.resume && s.duty.resume.targetDay > s.clock.now.day
      ? { label: `Let the mission lapse and skip on (${s.duty.resume.targetDay - s.clock.now.day} days left)`, intent: { actionType: 'train' }, pacingHint: s.duty.resume.targetDay - s.clock.now.day >= 7 ? 'timeSkip' : 'montage', spanDays: s.duty.resume.targetDay - s.clock.now.day }
      : null;
    // Invariant (m9-playtest5 item 2): an open stage always has a choice that can resolve it; only a fight or battle under way holds it.
    if (!st || (st.fightId && stageFightLive(s, st.fightId)) || st.battleFrom !== null) return out;
    // Routine duty turned into something mid-skip (m9-overnight-followup 4): played through the stage's own choices, or resolved as duty.
    const asDuty: Choice[] = MISSION_TYPES[m.type]?.incident && skipLeft >= 1
      ? [
          { label: `Resolve it as duty, then skip on (${skipLeft} day${skipLeft === 1 ? '' : 's'} left)`, intent: { actionType: 'other', missionApproach: 'asDuty' } },
          { label: 'Resolve missions as duty for the rest of the skip', intent: { actionType: 'other', missionApproach: 'asDutyAlways' } },
        ]
      : [];
    // A Padawan's own work (D-739): call the master in while apart (in range); ask to take a stage that needs one Jedi alone.
    const call = callInTest(s);
    const ask = !m.delegated && m.asked !== m.current ? delegationTest(s, m) : null;
    const own: Choice[] = [
      ...(call.ok && st.kind !== 'travel' && !(st.fightId && stageFightLive(s, st.fightId)) ? [{ label: `Call ${call.master} in (${call.why})`, intent: { actionType: 'other' as const, missionApproach: 'callIn' } }] : []),
      ...(ask?.what && ask.trust ? [{ label: `Ask ${ask.trust.master} to let you take ${ask.what} yourself`, intent: { actionType: 'other' as const, missionApproach: 'askRole' } }] : []),
    ];
    const withLapse = (cs: Choice[]): Choice[] => [...cs, ...own, ...asDuty, ...(lapse && !asDuty.length ? [lapse] : [])];
    if (st.kind === 'travel' && st.world) return [travel(`${st.label[0]!.toUpperCase()}${st.label.slice(1)}: travel to ${st.world}`, st.world)];
    if (st.kind === 'fight') return withLapse([{ label: `Go in: ${st.label} (a fight)`, intent: { actionType: 'other', missionApproach: 'go' } }]);
    if (st.kind === 'battle') return withLapse([{ label: `Take your place: ${st.label} (${st.battle === 'ship' ? 'a fleet action' : 'a battle'})`, intent: { actionType: 'other', missionApproach: 'battle' } }]);
    const fu = forceUser(s);
    // Up to four of the stage's ordinary approaches, then its Force approaches for a Force user (m9-tune B1: influence, read them).
    const isForce = (a: string): boolean => FORCE_APPROACHES.includes(a as ApproachId);
    const shown = [...st.approaches.filter((a) => !isForce(a)).slice(0, 4), ...(fu ? st.approaches.filter(isForce) : [])];
    for (const a of shown) {
      const def = APPROACHES[a as ApproachId];
      if (!def) continue;
      out.push({ label: `${st.label[0]!.toUpperCase()}${st.label.slice(1)}: ${def.label.toLowerCase()}`, intent: { actionType: 'other', missionApproach: a } });
    }
    return withLapse(out);
  }
  const p = s.duty.posting;
  const home = selectHomeBase(s);
  if (p && s.duty.leave && home?.planet && here !== home.planet.toLowerCase()) out.push(travel(`Go home on leave to ${home.name}`, home.planet));
  else if (p && !s.duty.leave && here !== p.base.planet.toLowerCase()) {
    out.push(travel(`Travel to ${p.front} (${p.base.name})`, p.base.planet));
    // A new posting not yet taken up (m9-release A5): a day to settle affairs at home first.
    if (p.arrived === false && s.duty.status === 'home') out.push({ label: 'Take a day to settle your affairs first', intent: { actionType: 'rest' }, pacingHint: 'montage', spanDays: 1 });
  }
  return out;
}
