// Ranks selectors (ranks.md §1-5; M7 §15, D-424): the rank, the skill minimums still unmet, standing, eligibility and the
// promotion check every rank change goes through. Pure reads of state.
import { PATH_WORDS } from '../../data/pathWords';
import { selectFormativeStanding } from '../traits/selectors';
import { archetypeDef } from '../../data/archetypes';
import { TALENT_ROLL_ORDERS } from '../../data/npcGen.config';
import { factionAtWar, sithSideAt } from '../../data/wars';
import { KNIGHT_TRIALS, RANK_BY_ID, ranksForPath } from '../../data/rankMinimums';
import { ASSUMED_STANDING, COUNCIL_SEAT, MASTER_APPROVAL, SELECTION, TAKE_PADAWAN_AGE, TRIALS, type TrialId } from '../../data/ranks.config';
import { DAYS_PER_YEAR } from '../../engine/calendar';
import { FORM_IDS, SKILL_BY_ID, TALENT_DOMAINS } from '../../data/skills';
import { ageFromTraining, speciesDef, trainingAge } from '../../data/species';
import { dateFromAbsDay } from '../../engine/calendar';
import { nextFloat, seedRng } from '../../engine/rng';
import { npcForceCount } from '../../engine/midichlorians';
import type { GameState } from '../../state/gameState';
import { computeCreation, selectCharacter, selectExactAge, selectTrainingAge } from '../character/selectors';
import { selectHasFlag, selectFlags } from '../flags/selectors';
import { selectLevelExact } from '../progression/selectors';
import type { CovertEscalationFlag } from '../../data/orderPowerRules';
import { NO_RECORD, bypassUnmet, competenceOf, covertEscalation, knightTrialsDone, orderPowerVerdict, percentileOf, standing, trialBlock, trialsHeldUntil, unmetMinimums, type OrderPowerVerdict, type TrialRecord } from './rules';

export const selectRank = (s: GameState): string => s.ranks.rank;
export const selectRankName = (s: GameState): string => RANK_BY_ID.get(s.ranks.rank)?.name ?? s.ranks.rank;
export const selectTrialRecord = (s: GameState, t: TrialId): TrialRecord => s.ranks.trials[t] ?? NO_RECORD;

/** The highest lightsaber form level (D-118). */
export const selectHighestForm = (s: GameState): number => Math.max(0, ...FORM_IDS.map((f) => selectLevelExact(s, f)));

/** A minimum key's level: '$highestForm', '$main' (the archetype's main specialty; a form main reads the highest form), or a skill. */
export function selectMinimumLevel(s: GameState, key: string): number {
  if (key === '$highestForm') return selectHighestForm(s);
  if (key === '$main') {
    const main = archetypeDef(selectCharacter(s).archetype).main;
    return main.startsWith('$') ? selectHighestForm(s) : selectLevelExact(s, main);
  }
  return selectLevelExact(s, key);
}

/** The unmet skill minimums of a rank (rankMinimums.ts). */
export const selectUnmetFor = (s: GameState, rankId: string): string[] => unmetMinimums(RANK_BY_ID.get(rankId)?.minimums ?? {}, (k) => selectMinimumLevel(s, k));

/** Years in the current rank (0 when it came with the character and no start day is known: creation counts from the start). */
export function selectYearsInRank(s: GameState): number {
  const since = s.ranks.since ?? s.clock.startDay ?? s.clock.now.day;
  return (s.clock.now.day - since) / 368;
}

/** The character's side (the start option's faction, else the path's). */
export function selectSide(s: GameState): string | null {
  const c = selectCharacter(s);
  // A Sith serves the era's Sith power by date (m9-tune2 item 4, data/wars.ts SITH_POWERS): a start's own Sith faction too, so a
  // long life follows the date (the starts are dated, so a start's faction and the date agree when it begins).
  if (c.path === 'sith' && (!c.start?.faction || c.start.faction === 'sith' || c.start.faction === 'sithEmpire')) return sithSideAt(dateFromAbsDay(s.clock.now.day).year);
  return c.start?.faction ?? (c.path === 'jedi' ? 'jediOrder' : null);
}
/** Wartime for the character's side (the one war list, data/wars.ts). */
export function selectWartime(s: GameState): boolean {
  const side = selectSide(s);
  const year = dateFromAbsDay(s.clock.now.day).year;
  return factionAtWar(side, year);
}

export const selectHeroic = (s: GameState): boolean => selectFlags(s).some((f) => f.startsWith('heroicAct:'));
export const selectDeedCount = (s: GameState): number => selectFlags(s).filter((f) => f.startsWith('deed:')).length;

/** Relationships with Knights and Masters (or Sith Lords), 0-100: the mean of the positive side of each (ranks.md §1). */
export function selectSeniorRelationships(s: GameState): number {
  const senior = new Set(['jediKnight', 'jediMaster', 'sithLord']);
  const vals = Object.values(s.npcs.byId)
    .filter((n) => senior.has(n.role) && n.status !== 'deceased')
    .map((n) => s.relationships.byNpcId[n.id]?.value ?? 0);
  return vals.length ? Math.max(0, vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
}

// ---- The skill percentile (D-66): the seeded population of NPC Initiates of the same age ----
/** One NPC of the selection population: the highest form, the Force (mean of Force Control and Force Sense) and the composite. */
export interface PopulationMember { form: number; force: number; comp: number }
const POP_CACHE = new Map<string, { members: PopulationMember[]; comp: number[] }>();
/**
 * The composite (mean of the highest form, Force Control and Force Sense) of `size` NPC Jedi of age `age` (Human) and the rank
 * (Initiates by default; D-430: a Padawan is ranked among Padawans),
 * generated by the closed form: Jedi start ages 2-5, the Force-trained talent distribution. Seeded by the campaign. They live
 * in the character's own era (opt-2 B; audit D-dates): born `age` years before `today`, so the closed form reads the curriculum
 * and the forms of that year (D-459, D-463), not 1 ABY's.
 */
export function initiatePopulation(seed: string, age: number, size: number = SELECTION.population, rank = 'initiate', today = 0, archetype = 'jediGuardian'): number[] {
  initiatePopulationDetail(seed, age, size, rank, today, archetype);
  return POP_CACHE.get(popKey(seed, age, size, rank, today, archetype))!.comp;
}

const popKey = (seed: string, age: number, size: number, rank: string, today: number, archetype: string): string => `${seed}:${Math.round(age * 12)}:${size}:${rank}:${dateFromAbsDay(today).year}${archetype === 'jediGuardian' ? '' : `:${archetype}`}`;

/**
 * The archetype a character's rank is measured among (m9-playtest8b item 5: a created Consular Knight's standing read 0, measured
 * against Guardians, whose forms are higher): a Knight or Master among their own archetype; everyone else among Guardians as before
 * (an Initiate's selection and a Padawan's record are tuned on that population).
 */
const populationArchetype = (s: GameState, rank: string): string => (s.character.path === 'jedi' && (rank === 'padawan' || rank === 'knight' || rank === 'master') && s.character.archetype.startsWith('jedi') ? s.character.archetype : 'jediGuardian');

/** The same population with each member's form and Force parts (m9-padawan-tune D-609: strength by a master's field level). */
export function initiatePopulationDetail(seed: string, age: number, size: number = SELECTION.population, rank = 'initiate', today = 0, archetype = 'jediGuardian'): PopulationMember[] {
  const draw = `${seed}:${Math.round(age * 12)}:${size}:${rank}`;
  const key = popKey(seed, age, size, rank, today, archetype);
  const hit = POP_CACHE.get(key);
  if (hit) return hit.members;
  let rng = seedRng(`initiates:${draw}`);
  const out: PopulationMember[] = [];
  for (let i = 0; i < size; i++) {
    let u: number;
    [u, rng] = nextFloat(rng);
    const start = 2 + 3 * u;
    const talents: Record<string, string> = {};
    for (const d of TALENT_DOMAINS) {
      // The Force tier follows from the count (D-706): the Order's curve, below.
      if (d === 'force') continue;
      [u, rng] = nextFloat(rng);
      let x = u;
      for (const [t, w] of TALENT_ROLL_ORDERS.order) {
        if (x < w) {
          if (t !== 'none') talents[d] = t;
          break;
        }
        x -= w;
      }
    }
    const r = computeCreation({ name: 'i', birthDay: today - Math.round(age * 368), startDay: today, speciesId: 'human', path: 'jedi', archetype, rank, trainingStartAge: Math.min(start, age - 0.01), talents, forceCount: npcForceCount(`initiates:${draw}:${i}`, 'order'), dominantHand: 'right', npc: true, ignoreTalentLimit: true, noForceKit: true } as Parameters<typeof computeCreation>[0]);
    const l = r.levels as Record<string, number>;
    const form = Math.max(0, ...FORM_IDS.map((f) => l[f] ?? 0));
    const force = ((l['forceControl'] ?? 0) + (l['forceSense'] ?? 0)) / 2;
    out.push({ form, force, comp: (form + (l['forceControl'] ?? 0) + (l['forceSense'] ?? 0)) / 3 });
  }
  if (POP_CACHE.size > 64) POP_CACHE.delete(POP_CACHE.keys().next().value!);
  POP_CACHE.set(key, { members: out, comp: out.map((m) => m.comp) });
  return out;
}

/**
 * The character's percentiles among Initiates of the same age (m9-padawan-tune D-609): the composite (D-66's), the highest form
 * and the Force (Force Control and Force Sense). 0..1.
 */
export function selectRecordPercentiles(s: GameState, size: number = SELECTION.population): { comp: number; form: number; force: number } {
  const form = selectHighestForm(s);
  const fc = selectLevelExact(s, 'forceControl');
  const fs = selectLevelExact(s, 'forceSense');
  const rank = s.ranks.rank === 'padawan' || s.ranks.rank === 'knight' || s.ranks.rank === 'master' ? s.ranks.rank : 'initiate';
  const pop = initiatePopulationDetail(s.meta.campaignId, selectTrainingAge(s), size, rank, s.clock.now.day, populationArchetype(s, rank));
  return { comp: percentileOf((form + fc + fs) / 3, pop.map((m) => m.comp)), form: percentileOf(form, pop.map((m) => m.form)), force: percentileOf((fc + fs) / 2, pop.map((m) => m.force)) };
}

/** The character's composite and its percentile among Initiates of the same age (D-66). */
export function selectSkillPercentile(s: GameState, size: number = SELECTION.population): number {
  const composite = (selectHighestForm(s) + selectLevelExact(s, 'forceControl') + selectLevelExact(s, 'forceSense')) / 3;
  // Against NPCs of the same age and rank (an Initiate among Initiates, a Padawan among Padawans; D-430).
  const rank = s.ranks.rank === 'padawan' || s.ranks.rank === 'knight' || s.ranks.rank === 'master' ? s.ranks.rank : 'initiate';
  return percentileOf(composite, initiatePopulation(s.meta.campaignId, selectTrainingAge(s), size, rank, s.clock.now.day, populationArchetype(s, rank)));
}

/** Standing points per step of the formative quiz's Order standing (invented; spec/traits.md section 9). */
export const QUIZ_ORDER_STANDING = 2;

/** Standing S, 0-100 (ranks.md §1). */
export function selectStanding(s: GameState, size?: number): number {
  // Less the standing lost to discovered covert learning (D-436); plus the little standing a Jedi's formative quiz gave with
  // the Order (M8 item 16: QUIZ_ORDER_STANDING points a step, at most +-4 steps).
  const quiz = s.character.path === 'jedi' ? selectFormativeStanding(s, 'order') * QUIZ_ORDER_STANDING : 0;
  // And what missions earned (m9-missions B9: up with success, down with failure; clamped in the duty record).
  const missions = s.duty?.record?.standing ?? 0;
  // And the life before play a created Knight or Master brings (D-721).
  return Math.max(0, standing({ percentile: selectSkillPercentile(s, size), deeds: selectDeedCount(s), relationships: selectSeniorRelationships(s) }) - (s.ranks.reputationPenalty ?? 0) + quiz + missions + (s.ranks.priorStanding ?? 0));
}

/** The standing a Jedi created at this rank starts at (D-721), or null when none is assumed (other ranks and paths). */
export function assumedStandingFor(path: string, rank: string, archetype: string): number | null {
  if (path !== 'jedi') return null;
  const a = ASSUMED_STANDING[rank];
  return a ? (a.byArchetype?.[archetype] ?? a.base) : null;
}

export { covertDiscoveryChance } from './rules';

/** The discovered covert learning and the escalation it has reached (D-448): the code tracks it; the narrator plays it. */
export function selectCovertEscalation(s: GameState): { count: number; flags: CovertEscalationFlag[] } {
  return covertEscalation(s.ranks.covertDiscoveries ?? []);
}

/** The Order's verdict on learning a power now (D-436), given whether the source is an Order teacher. */
export function selectOrderPowerVerdict(s: GameState, abilityId: string, orderTeacher: boolean): OrderPowerVerdict {
  return orderPowerVerdict({
    abilityId,
    name: SKILL_BY_ID.get(abilityId)?.name ?? abilityId,
    year: dateFromAbsDay(s.clock.now.day).year,
    path: s.character.path,
    rank: s.ranks.rank,
    permitted: (s.ranks.powerPermissions ?? []).includes(abilityId),
    orderTeacher,
  });
}

/** The master's approval conditions (flag-registry §2), the unmet ones. */
export function selectMasterApprovalUnmet(s: GameState): string[] {
  const out: string[] = [];
  if (s.ranks.rank !== 'padawan') out.push('not a Padawan');
  if (selectYearsInRank(s) < KNIGHT_TRIALS.padawanYears) out.push(`under ${KNIGHT_TRIALS.padawanYears} years as a Padawan`);
  // Every rank age reads the training age (D-474 as amended by m9-fix-species-ages, D-603).
  if (selectTrainingAge(s) < 18) out.push('under 18');
  const m = s.ranks.masterId;
  if (!m) out.push('no master recorded');
  else if ((s.relationships.byNpcId[m]?.value ?? 0) < MASTER_APPROVAL.relationship) out.push(`the master's regard under +${MASTER_APPROVAL.relationship}`);
  if (selectUnmetFor(s, 'knight').length) out.push('Knight minimums unmet');
  return out;
}

/** The last day the Knight Trials are held back by covert discoveries (D-454), or null when no hold is running now. */
export function selectTrialsHeldUntil(s: GameState): number | null {
  const until = trialsHeldUntil(s.ranks.covertDiscoveries ?? []);
  return until !== null && s.clock.now.day < until ? until : null;
}

/** The Forms II-VI competence still missing for the Initiate Trials, in words, or null (D-602: part of the opening). */
function initiateCompetenceShort(s: GameState): string | null {
  const c = TRIALS.initiate.competence;
  if (!c) return null;
  const k = competenceOf(c, (id) => selectLevelExact(s, id), dateFromAbsDay(s.clock.now.day).year);
  return k.met >= k.need ? null : `${k.need} of Forms II-VI at ${k.floor} or more (now ${k.met} of ${k.of})`;
}

/** Why a trial cannot be attempted now, or null. */
export function selectTrialBlock(s: GameState, t: TrialId): string | null {
  return trialBlock(
    t,
    {
      rank: s.ranks.rank,
      age: selectTrainingAge(s),
      padawanYears: s.ranks.rank === 'padawan' ? selectYearsInRank(s) : 0,
      masterApproval: selectHasFlag(s, 'masterApproval'),
      unmetKnight: selectUnmetFor(s, 'knight'),
      unmetInitiate: selectUnmetFor(s, 'padawan'),
      corps: s.ranks.corps !== null,
      heldUntil: selectTrialsHeldUntil(s),
      ...(t === 'initiate' ? { competenceShort: initiateCompetenceShort(s) } : {}),
    },
    selectTrialRecord(s, t),
    s.clock.now.day,
  );
}

/** The Council bypass's unmet conditions (flag-registry §3); empty = it fires. */
export function selectBypassUnmet(s: GameState, size?: number): string[] {
  return bypassUnmet({ wartime: selectWartime(s), heroic: selectHeroic(s), standing: selectStanding(s, size), age: selectTrainingAge(s), rank: s.ranks.rank, unmetKnight: selectUnmetFor(s, 'knight') });
}

/**
 * Every promotion's requirements (ranks.md §1-2; test 6). Padawan and apprentice come only from being chosen
 * (padawanChosen); Knight: the five trials (wartime credit for Courage and Flesh) or the Council bypass, and the Knight
 * minimums; Master: the minimums and a Padawan trained to Knighthood, or deeds and the Council's decision; Sith Lord: the
 * Lord minimums and a major deed. The rest of the ladder (High Council, Grand Master, Darth) is story only.
 */
export function selectPromotionCheck(s: GameState, to: string): { ok: boolean; reasons: string[] } {
  const c = selectCharacter(s);
  const def = RANK_BY_ID.get(to);
  if (!def) return { ok: false, reasons: [`unknown rank ${to}`] };
  const ladder = ranksForPath(c.path);
  const cur = ladder.find((r) => r.id === s.ranks.rank);
  if (!ladder.some((r) => r.id === to)) return { ok: false, reasons: [`${def.name} is not a rank open to ${PATH_WORDS[c.path] ?? c.path}`] };
  if (!cur || def.order !== cur.order + 1) return { ok: false, reasons: [`${def.name} is not the next rank after ${cur?.name ?? s.ranks.rank}`] };
  const reasons = [...selectUnmetFor(s, to)];
  if (selectTrainingAge(s) < def.minAge) reasons.push(`age under ${def.minAge}`);
  switch (to) {
    case 'padawan':
    case 'apprentice':
      reasons.push('a Padawan is chosen by a Knight or Master (the selection rolls), never proposed');
      break;
    case 'knight': {
      if (!selectHasFlag(s, 'councilBypassGranted')) {
        const t = knightTrialsDone(s.ranks.trials, selectWartime(s) && selectHeroic(s));
        if (!t.done) reasons.push(`trials not passed: ${t.missing.join(', ')}`);
      }
      break;
    }
    case 'master':
      if (s.ranks.padawansKnighted < 1 && selectDeedCount(s) < 1) reasons.push('no Padawan trained to Knighthood and no deeds for the Council to weigh');
      break;
    case 'lord':
      if (selectDeedCount(s) < 1) reasons.push('a Lord is recognized after a major deed (no deed on record)');
      break;
  }
  return { ok: reasons.length === 0, reasons };
}

/** A Knight may take a Padawan from 25 with the Council's approval (ranks.md §1). */
export const selectMayTakePadawan = (s: GameState): boolean => (s.ranks.rank === 'knight' || s.ranks.rank === 'master') && selectTrainingAge(s) >= TAKE_PADAWAN_AGE;
/** A High Council seat's skill and standing parts (ranks.md §1; the vacancy is a story event). */
export const selectCouncilSeatUnmet = (s: GameState, size?: number): string[] => [
  ...(s.ranks.rank !== 'master' ? ['not a Master'] : []),
  ...(selectMinimumLevel(s, '$main') < COUNCIL_SEAT.main ? [`main specialty under ${COUNCIL_SEAT.main}`] : []),
  ...(selectStanding(s, size) < COUNCIL_SEAT.standing ? [`standing under ${COUNCIL_SEAT.standing}`] : []),
];

/**
 * Pace for age in the main specialty (ranks.md §4): the character's level over the Average's at the same training years
 * (the closed form for the character's archetype, rank and start age, with no talent).
 */
export function selectPaceForAge(s: GameState): { years: number; pace: number } {
  const c = selectCharacter(s);
  const start = trainingAge(speciesDef(c.speciesId), c.trainingStartAge ?? 0);
  const age = selectTrainingAge(s);
  const years = Math.max(0, age - start);
  if (c.trainingStartAge === null || years <= 0) return { years: 0, pace: 0 };
  // The Average of the character's own era (opt-2 B; audit D-dates): born the character's training years before today.
  const today = s.clock.now.day;
  const r = computeCreation({ name: 'avg', birthDay: today - Math.round(age * 368), startDay: today, speciesId: 'human', path: c.path, archetype: c.archetype, rank: s.ranks.rank, trainingStartAge: Math.min(start, age - 0.01), talents: {}, dominantHand: 'right', npc: true } as Parameters<typeof computeCreation>[0]);
  const main = archetypeDef(c.archetype).main;
  const avg = main.startsWith('$') ? (r.highestForm?.level ?? 0) : ((r.levels as Record<string, number>)[main] ?? 0);
  return { years, pace: avg > 0 ? selectMinimumLevel(s, '$main') / avg : 0 };
}

/** How many years before the Average's age for the next rank its minimums are met (ranks.md §4), or null. */
export function selectAheadYears(s: GameState): number | null {
  const ladder = ranksForPath(selectCharacter(s).path);
  const cur = ladder.find((r) => r.id === s.ranks.rank);
  const next = cur ? ladder.find((r) => r.order === cur.order + 1) : undefined;
  if (!next?.typicalAge || selectUnmetFor(s, next.id).length) return null;
  return next.typicalAge - selectTrainingAge(s);
}

/**
 * Days for "Skip until the Trials open" (m9-playtest-fixes A9, D-599; m9-playtest2 item 4, D-637): to the Council of Reassignment's
 * age, the bound; the skip stops on the day every requirement is met, with the notice. Null when they are open, passed, or not this
 * character's.
 */
/**
 * The days a "Skip until the Trials open" plans. With the Rank card's projection (`openAge`, projectInitiateTrials on the routine),
 * the skip plans to that age and a week more (m9-playtest7 item 3: at age 7 the skip planned 2,208 days, to the Service Corps bound,
 * while the card said about 11.3): one source for both. Without it, the bound. Either way the Trials notice stops it.
 */
export const TRIALS_SKIP_MARGIN_DAYS = 7;
export function selectDaysUntilTrialsOpen(s: GameState, openAge?: number | null): number | null {
  if (s.ranks.rank !== 'initiate' || s.ranks.corps !== null || selectHasFlag(s, 'initiateTrialsPassed')) return null;
  if (selectTrialBlock(s, 'initiate') === null) return null;
  // The gates are training ages; the skip's days are calendar days (ageFromTraining converts back, D-603).
  const species = speciesDef(s.character.speciesId);
  const age = selectExactAge(s);
  const toCorps = Math.max(1, Math.floor((ageFromTraining(species, SELECTION.maxAge) - age) * DAYS_PER_YEAR));
  // m9-playtest2 item 4 (D-637): the skip runs until every requirement is met, not a fixed span: it stops on the Trials notice (the
  // ranks feature's interruption), so its end is only the bound, the Service Corps age. A second press after any other stop goes on
  // the same way.
  if (openAge !== undefined && openAge !== null && openAge > age) return Math.min(toCorps, Math.max(1, Math.ceil((openAge - age) * DAYS_PER_YEAR) + TRIALS_SKIP_MARGIN_DAYS));
  return toCorps;
}

/** The Initiate Trials' basic competence in Forms II-VI now (D-459; shown with the Trials, A9 D-599), or null. */
export function selectInitiateCompetence(s: GameState): { met: number; need: number; floor: number; of: number } | null {
  const c = TRIALS.initiate.competence;
  return c ? competenceOf(c, (k) => selectLevelExact(s, k), dateFromAbsDay(s.clock.now.day).year) : null;
}

export { selectionChance } from './rules';
/** The lightsaber build's check (D-614), rolled by the Padawan path: the Initiate Trials' Force Control check alone. */
export { buildTrial, rollTrial, trialRollLine } from './rules';
/** Rank claims in written memory (m9-playtest2 item 1c, D-634). */
export { rankClaimContradiction, rankStateLine } from './claims';
