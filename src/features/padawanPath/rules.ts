// The Padawan path's rules (m9-padawan-path; spec padawan-path.md; D-604 to D-607; m9-padawan-tune D-608 to D-612). Pure over
// state: the Gathering's schedule, site, cave obstacle, crystal and build (before the Ruusan Reformation the teaching master's
// crystal and the build as the second Initiate Trial); the Apprentice Tournament's rounds (the duel engine's sparring sessions,
// played on the duel panel or resolved in code, D-168) and performance profile; the watching masters, the Initiate's type, field
// lean and strength, ambition and temper, and the choosing; an absent master's early choice; the Service Corps encounter.
import { ENTRANT_NAMES_BY_SEX, MASTER_NAMES_BY_SEX } from '../../data/npcSex';
import { seededSex } from '../npcs/selectors';
import { APPRENTICESHIPS } from '../../data/canon/apprenticeships';
import { INITIATE_TRIALS } from '../../data/rankMinimums';
import { CANON_NPCS } from '../../data/canonNpcs';
import {
  CANON_UNORTHODOX, CHOOSE_CHANCE, HUMILITY, CHOOSE_CHANCE_RECORD, CORPS_CRISES, CORPS_ENCOUNTER, CORPS_MISSIONS, CRYSTAL_ROLL, CURVED_HILT_MAKASHI, EARLY_SELECTION, FIELD_BAND, FIELD_BASE, FIELD_TRAIT_LEAN, GATHERING,
  GATHERING_SITES, MASTER_FLAGS, MASTER_TEMPERAMENTS, MASTER_TOPUP_SPREAD, RECORD_STRENGTH, SELECTION_WEIGHTS, SITE_COLOURS, TEMPER, TEMPER_TRACK, TEMPERAMENT_COMPLEMENTS,
  TOP_MASTERS, TOURNAMENT, TYPE_OF_ARCHETYPE, preRuusan, type HiltDesign, type JediType,
} from '../../data/padawanPath.config';
import { crystalAvailability, crystalNameAt, crystalsFromWorld, type Crystal } from '../../data/crystals';
import { ageFromTraining, speciesDef, trainingAge } from '../../data/species';
import { TRAIT_BY_ID } from '../../data/traits';
import { loadoutFor } from '../../data/weapons';
import { DAYS_PER_YEAR, absDayFromDate, dateFromAbsDay } from '../../engine/calendar';
import { canonAgeAt, canonFactionAt, canonOffBoard, canonRankAt, canonRoleAt, spanCovers } from '../../engine/canonRoster';
import { fightExchanges } from '../../engine/combatXp';
import { startDuel, type DuelState, type Fighter } from '../../engine/duel';
import { rollNpcInputs } from '../../engine/npcGen';
import { checkRating, type CheckCard } from '../../engine/rolls';
import { nextFloat, seedRng, type RngState } from '../../engine/rng';
import { newSession, runSession, sessionTally } from '../../engine/sparSession';
import { profileFromRounds, roundStats, type RoundStats } from '../../engine/tournamentStats';
import type { GameState } from '../../state/gameState';
import type { GameEvent } from '../../state/types';
import { selectCharacter, selectTrainingAge } from '../character/selectors';
import { buildContext, buildPlayerFighter, fighterFromLevels } from '../combat/selectors';
import { pickMissionType, sameNamed, selectHomeBase, worldOpen } from '../duty/selectors';
import { creationSpecies, npcLevelsFor, selectNpcs } from '../npcs/selectors';
import { selectLevelExact, selectPerformance } from '../progression/selectors';
import { TRIALS } from '../../data/ranks.config';
import { buildTrial, rollTrial, selectRecordPercentiles, selectSide, selectStanding, trialRollLine } from '../ranks/selectors';
import { selectTraitHoldings } from '../traits/selectors';
import type { CaveApproach, CorpsEncounter, Gathering, PadawanPathSlice, Profile } from './padawanPath';

const FORMS = ['shiiCho', 'makashi', 'soresu', 'ataru', 'shien', 'djemSo', 'niman'];
const yearOf = (s: GameState): number => dateFromAbsDay(s.clock.now.day).year;
const uniform = (seed: string): number => nextFloat(seedRng(seed))[0];
const heldIds = (s: GameState): string[] => selectTraitHoldings(s).map((h) => h.id);
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Before the Ruusan Reformation now (D-611): no Gathering, the build as the second Initiate Trial, no tournament. */
export const selectPreRuusan = (s: GameState): boolean => preRuusan(yearOf(s));

// ---------------------------------------------------------------- the Gathering (D-604)

/** The training age the Gathering comes at: seeded per campaign inside the window, before the Initiate Trials. */
export const gatheringAge = (s: GameState): number => GATHERING.window[0] + uniform(`${s.meta.campaignId}:gathering`) * (GATHERING.window[1] - GATHERING.window[0]);

/** The site for the date: the nearest documented crystal source (Ilum from 3,951 BBY, Dantooine before); invented before 1,000 BBY. */
export function gatheringSite(year: number): { world: string; invented: boolean } {
  const row = GATHERING_SITES.find((r) => year >= r.fromYear && year <= r.toYear) ?? GATHERING_SITES[GATHERING_SITES.length - 1]!;
  return { world: row.world, invented: year < GATHERING.attestedFrom };
}

/** The cave's inner obstacle, from the character's traits (a scar with a fear first, else the temperament). */
export function caveObstacle(s: GameState): NonNullable<Gathering['obstacle']> {
  const held = heldIds(s);
  const scar = held.find((id) => TRAIT_BY_ID.get(id)?.fear);
  if (scar) return { traitId: scar, text: `the cave shows ${TRAIT_BY_ID.get(scar)!.fear}`, growth: 'face', toward: null };
  const GROW: Readonly<Record<string, { growth: CaveApproach; toward: string; text: string }>> = {
    hotHeaded: { growth: 'still', toward: 'patient', text: 'a vision that taunts and provokes, and will not yield to anger' },
    reckless: { growth: 'still', toward: 'cautious', text: 'a sheer ledge to a crystal that only a careful hand can reach' },
    stubborn: { growth: 'withdraw', toward: 'patient', text: 'a passage that closes the harder it is pushed' },
    proud: { growth: 'still', toward: 'disciplined', text: 'a reflection that mocks every boast' },
    ambitious: { growth: 'still', toward: 'disciplined', text: 'a crystal that dims whenever it is grasped for glory' },
    cautious: { growth: 'face', toward: 'idealistic', text: 'a darkness that must be walked into without knowing its end' },
    reserved: { growth: 'face', toward: 'loyal', text: 'voices of the clan calling for help in the dark' },
    curious: { growth: 'still', toward: 'patient', text: 'a hundred glittering passages, each pulling away from the one true crystal' },
  };
  const t = held.find((id) => GROW[id]);
  if (t) return { traitId: t, text: GROW[t]!.text, growth: GROW[t]!.growth, toward: GROW[t]!.toward };
  return { traitId: null, text: 'a doubt: whether the Force will answer at all', growth: null, toward: null };
}

/** The trait nudge the player's approach gives (the existing trait rules, D-525 moments): never stats or skills. */
export function caveNudge(o: NonNullable<Gathering['obstacle']>, approach: CaveApproach): GameEvent[] {
  if (!o.traitId || o.growth !== approach) return [];
  if (o.toward === null) return [{ type: 'traitMoment', moment: 'fearFaced', traitId: o.traitId, why: 'faced it in the crystal cave of the Gathering' }];
  return [{ type: 'traitMoment', moment: 'temperamentTested', traitId: o.traitId, toward: o.toward, why: 'the crystal cave of the Gathering' }];
}

/**
 * The crystal chooses: a roll by crystal rarity and the Force profile, among the site's crystals for the date; and the colour.
 * Before the Reformation (D-611) the site's crystals are what the teaching master offers (the Order's source of the date).
 */
export function chooseCrystal(s: GameState, site: string): { crystal: Crystal; name: string; colour: string } {
  const year = yearOf(s);
  const pool = crystalsFromWorld(site, year).filter((c) => c.kind === 'natural');
  const force = (selectLevelExact(s, 'forceControl') + selectLevelExact(s, 'forceSense')) / 2;
  const w = (c: Crystal): number => (crystalAvailability(c, year).rare ? CRYSTAL_ROLL.rareWeight + CRYSTAL_ROLL.rarePerForceLevel * force : CRYSTAL_ROLL.commonWeight);
  const total = pool.reduce((a, c) => a + w(c), 0);
  let u = uniform(`${s.meta.campaignId}:crystal`) * total;
  let crystal = pool[0]!;
  for (const c of pool) {
    u -= w(c);
    if (u <= 0) {
      crystal = c;
      break;
    }
  }
  // The colour follows the Force profile: a Force-leaning Initiate's crystal answers green, a blade-leaning one's blue (the Ilum pair).
  const colours = SITE_COLOURS[site] ?? ['blue', 'green'];
  const blade = Math.max(...FORMS.map((f) => selectLevelExact(s, f)));
  const lean = force / Math.max(1, force + blade);
  const v = uniform(`${s.meta.campaignId}:colour`);
  const colour = colours.length > 2 && v > 0.9 ? colours[2]! : v < 1 - lean ? colours[0]! : colours[1]!;
  return { crystal, name: crystalNameAt(crystal, year), colour };
}

/**
 * The build (m9-padawan-tune2, D-614): a lightsaber is built through the Force, so the build rolls Force Control only, in every era, as
 * the Initiate Trials' Force Control check (readiness-shaped: the needed roll at the minimum, the readiness bonus to the full gain, a
 * natural 1 fails). Repair never enters it. A failure keeps the crystal (the Gathering: rebuilt on the next free day; before the
 * Reformation: a failed Trials attempt).
 */
export function buildRoll(s: GameState, rng: RngState): { ok: boolean; line: string; rng: RngState } {
  const r = rollTrial(rng, buildTrial(TRIALS.initiate), (id) => selectLevelExact(s, id), 0);
  const line = r.rolls.map((x) => `Build the lightsaber: ${trialRollLine(x)}`).join('; ');
  return { ok: r.passed, line, rng: r.rng };
}

/** The curved hilt's bonus to the Makashi level a duel reads (D-604), from the character's own built lightsaber. */
export function hiltMakashiBonus(design: HiltDesign | null | undefined, form: string | null): number {
  return design?.style === 'curved' && form === 'makashi' ? CURVED_HILT_MAKASHI : 0;
}

/**
 * The teaching master before the Reformation (D-611): the clan's or enclave's master who gives the crystal. The master the character
 * already has as a teacher when one is known (a Jedi Master of the campaign), else a named generated one, seeded per campaign.
 */
export function teachingMaster(s: GameState): { name: string; npcId: string | null } {
  const known = selectNpcs(s).find((n) => n.status === 'active' && n.factionId === 'jediOrder' && n.role === 'jediMaster');
  if (known) return { name: known.name, npcId: known.id };
  // The sex first, then a name from that pool (m9-playtest4 item 9).
  const masters = MASTER_NAMES_BY_SEX[seededSex(`${s.meta.campaignId}:teacher`)].filter((n) => n.startsWith('Master '));
  return { name: masters[Math.floor(uniform(`${s.meta.campaignId}:teacher`) * masters.length)]!, npcId: null };
}

// ---------------------------------------------------------------- the Apprentice Tournament (D-605, D-608)

/** This year's tournament day (absolute); before the Reformation the masters' selection day on the record (D-611). */
export const tournamentDay = (year: number): number => absDayFromDate({ year, month: TOURNAMENT.month, day: TOURNAMENT.day });

/** An NPC Initiate of the character's stage, from the selection population's closed form, as a fighter with a training saber. */
function entrant(s: GameState, i: number, year: number, age: number, day: number): { fighter: Fighter; name: string } {
  const pool = ENTRANT_NAMES_BY_SEX[seededSex(`${s.meta.campaignId}:${year}:entrant:${i}`)];
  const name = pool[Math.floor(uniform(`${s.meta.campaignId}:${year}:entrant:${i}`) * pool.length)]!;
  const gen = rollNpcInputs({ campaignSeed: s.meta.campaignId, npcId: `entrant:${year}:${i}`, role: 'initiate', faction: 'jediOrder', age, year, species: 'human' });
  const levels = npcLevelsFor(gen, 'human', age, day);
  return { name, fighter: fighterFromLevels(`entrant:${i}`, name, levels, { ...loadoutFor(gen.archetype, 'initiate'), weapon: 'trainingSaber' }, { minion: false, vitalityLost: 0, wounds: [], lasting: [], shatterpoint: 0, lightSide: true }) };
}

/** The tournament's entrants this year (names; deterministic by the campaign and the year). */
export const tournamentEntrants = (s: GameState, year: number, age: number, day: number): { fighter: Fighter; name: string }[] => Array.from({ length: TOURNAMENT.opponents }, (_, i) => entrant(s, i, year, age, day));

/**
 * One round's opponents (D-605): two one-on-one bouts, then the free-for-all with everyone at once (one entrant tied up with another
 * at any time). The same fighters whether the round is played on the duel panel or resolved in code (D-608).
 */
export function roundOpponents(s: GameState, run: { year: number; age: number; day: number }, round: number): { opponents: Fighter[]; ffa: boolean } {
  const opps = tournamentEntrants(s, run.year, run.age, run.day);
  if (round < 2) return { opponents: [opps[round]!.fighter], ffa: false };
  return { opponents: opps.map((o, i) => ({ ...o.fighter, id: `ffa:${i}`, engagedElsewhere: i === 2 })), ffa: true };
}

export interface TournamentRun {
  profile: Profile;
  opponents: string[];
  /** The fights' logs as XP events (spars), and the RNG after them. */
  events: GameEvent[];
  rng: RngState;
}

/** The whole tournament resolved in code (the Resolve option, and NPC measurement): the same rounds and the same stats. */
export function runTournament(s: GameState): TournamentRun {
  const year = yearOf(s);
  const day = s.clock.now.day;
  const run = { year, age: selectTrainingAge(s), day };
  const ctx = buildContext(s, ['flatFloor'], 'spar', 'trainingSaber');
  const me = (): Fighter => ({ ...buildPlayerFighter(s, false), weapon: 'trainingSaber' });
  let rng = s.meta.rngState;
  const events: GameEvent[] = [];
  const rounds: RoundStats[] = [];
  for (let k = 0; k < 3; k++) {
    const { opponents, ffa } = roundOpponents(s, run, k);
    const d0: DuelState = startDuel(me(), opponents, rng);
    const r = runSession(d0, newSession(), ctx as never, day);
    rng = r.duel.rng;
    rounds.push(roundStats(r.duel, r.session, ffa));
    const tally = sessionTally(r.session);
    const a = r.duel.a;
    const exchanges = fightExchanges(r.duel.log, { skillAt: () => a.skillId, boutLengths: r.session.bouts.map((b) => b.exchanges), willpower: a.willpower });
    if (exchanges.length) events.push({ type: 'fightResolved', stakes: 'spar', outcome: tally.won > tally.lost ? 'won' : tally.lost > tally.won ? 'lost' : 'truce', exchanges, forceUses: [], opponentGap: Math.max(...opponents.map((o) => o.level)) - a.level });
  }
  return { profile: profileFromRounds(rounds), opponents: tournamentEntrants(s, year, run.age, day).map((o) => o.name), events, rng };
}

// ---------------------------------------------------------------- master selection (D-606, D-609)

export type MasterRank = 'knight' | 'master' | 'highMaster' | 'council';

export interface MasterCandidate {
  name: string;
  canonId: string | null;
  /** A known NPC's id, when the master is already in the campaign. */
  npcId: string | null;
  type: JediType;
  field: number;
  temperament: string | null;
  species: string;
  age: number;
  /** D-610: rank (higher rank reads as more willing to take a difficult student), wisdom 0..1 and the unorthodox flag. */
  rank?: MasterRank;
  wisdom?: number;
  unorthodox?: boolean;
  /** An absent master (D-610 a): on a mission or front posting at this world. */
  away?: string;
}

/** The Initiate's type: the archetype's, unless the trained levels lean clearly to another (by a quarter). */
export function initiateType(s: GameState): JediType {
  const base = TYPE_OF_ARCHETYPE[selectCharacter(s).archetype] ?? 'guardian';
  const lv = (k: string): number => selectLevelExact(s, k);
  const scores: Record<JediType, number> = {
    guardian: Math.max(...FORMS.map(lv)),
    consular: (lv('forceKnowledge') + lv('forceSense') + lv('charisma')) / 3 * 1.3,
    sentinel: (lv('investigation') + lv('forceSense') + lv('stealth')) / 3 * 1.3,
  };
  const best = (Object.keys(scores) as JediType[]).sort((a, b) => scores[b] - scores[a])[0]!;
  return scores[best] > scores[base] * 1.25 ? best : base;
}

/** The Initiate's field lean 0..1: combat aptitude (forms, the Trials, the tournament) and nature (traits and the profile). */
export function fieldLean(s: GameState, p: Profile | null): number {
  const form = Math.max(...FORMS.map((f) => selectLevelExact(s, f)));
  const force = (selectLevelExact(s, 'forceControl') + selectLevelExact(s, 'forceSense')) / 2;
  // Aptitude against the Trials' readiness range (D-602: the minimum to the well-prepared level), so an exceptional Initiate reads as one.
  const unit = (v: number, lo: number, hi: number): number => clamp01((v - lo) / (hi - lo));
  const aptitude = unit(form, INITIATE_TRIALS.minimums.shiiCho, 34) * 0.5 + unit(force, INITIATE_TRIALS.minimums.forceControl, 25) * 0.25 + (p ? (p.won / Math.max(1, p.bouts)) * 0.25 : 0.1);
  const nature = heldIds(s).reduce((a, id) => a + (FIELD_TRAIT_LEAN[id] ?? 0), 0) + (p ? (p.composure - 0.5) * 0.2 : 0);
  return clamp01(0.15 + aptitude * 0.7 + nature);
}

/** A canon figure's rank for the choosing (D-610): a Council seat or a Grand Master's title from the rank span's title. */
function canonRank(title: string | undefined, role: string): MasterRank {
  if (title && /council|grand master/i.test(title)) return 'council';
  if (title && /high master|battlemaster/i.test(title)) return 'highMaster';
  return role === 'jediMaster' ? 'master' : 'knight';
}

/** A canon Jedi Knight or Master at the home base that year, free to take a Padawan (no canon student at the date; D-427). */
function canonMasters(s: GameState): MasterCandidate[] {
  const bby = -yearOf(s);
  const home = selectHomeBase(s);
  if (!home) return [];
  const met = new Map(selectNpcs(s).filter((n) => n.canonId).map((n) => [n.canonId!, n.id]));
  return CANON_NPCS.filter((n) => {
    if (canonOffBoard(n, bby) !== null || canonFactionAt(n, bby) !== 'jediOrder') return false;
    if (!['jediKnight', 'jediMaster'].includes(canonRoleAt(n, bby))) return false;
    if (trainingAge(speciesDef(creationSpecies(n.speciesId)), canonAgeAt(n, bby)) < 25) return false;
    if (canonSlotClosed(n.canonId, bby)) return false;
    return (n.locations ?? []).some((l) => spanCovers(l, bby) && (sameNamed(l.place, home.name) || (home.planet !== null && sameNamed(l.place, home.planet))));
  }).map((n) => {
    const type = TYPE_OF_ARCHETYPE[n.archetype] ?? 'guardian';
    const rank = canonRank(canonRankAt(n, bby)?.title, canonRoleAt(n, bby));
    return {
      name: n.name, canonId: n.canonId, npcId: met.get(n.canonId) ?? null, type,
      field: clamp01(FIELD_BASE[type] + (uniform(`${n.canonId}:field`) - 0.5) * 0.3),
      temperament: null, species: creationSpecies(n.speciesId), age: canonAgeAt(n, bby),
      rank, wisdom: rank === 'knight' ? 0.4 : rank === 'master' ? 0.65 : 0.85, unorthodox: CANON_UNORTHODOX[n.canonId] !== undefined,
    };
  });
}

/** A canon master's slot is closed when a canon student of theirs is in their apprenticeship at the date. */
export const canonSlotClosed = (canonId: string, bby: number): boolean => APPRENTICESHIPS.some((a) => a.master === canonId && bby <= a.fromBby && (a.toBby === undefined || bby >= a.toBby));

/** Names drawn without repeats for a year's generated masters (a repeat used to drop a master from the pool, D-609). */
function namesFor(seed: string, n: number, taken: ReadonlySet<string>): string[] {
  // The sex first (50/50), then a name from that pool (m9-playtest4 item 9); the other pool when one runs out.
  const pools = { male: MASTER_NAMES_BY_SEX.male.filter((x) => !taken.has(x)), female: MASTER_NAMES_BY_SEX.female.filter((x) => !taken.has(x)) };
  const out: string[] = [];
  let rng = seedRng(`${seed}:names`);
  for (let i = 0; i < n && pools.male.length + pools.female.length > 0; i++) {
    let u: number;
    let v: number;
    [v, rng] = nextFloat(rng);
    [u, rng] = nextFloat(rng);
    const want = v < 0.5 ? 'male' : 'female';
    const pool = pools[want].length ? pools[want] : pools[want === 'male' ? 'female' : 'male'];
    out.push(pool.splice(Math.floor(u * pool.length), 1)[0]!);
  }
  return out;
}

/** A generated master's flags (D-610): rank from the name and the shares, wisdom, and the rare unorthodox flag; seeded. */
function generatedFlags(seed: string, name: string): { rank: MasterRank; wisdom: number; unorthodox: boolean } {
  const u = uniform(`${seed}:rank`);
  const knight = name.startsWith('Knight ');
  const rank: MasterRank = knight ? 'knight' : u < MASTER_FLAGS.councilShare ? 'council' : u < MASTER_FLAGS.councilShare + MASTER_FLAGS.highMasterShare ? 'highMaster' : 'master';
  const w = uniform(`${seed}:wisdom`);
  return { rank, wisdom: rank === 'knight' ? 0.25 + 0.3 * w : rank === 'master' ? 0.5 + 0.35 * w : 0.75 + 0.25 * w, unorthodox: uniform(`${seed}:unorthodox`) < MASTER_FLAGS.unorthodoxShare };
}

/** Generated Knights and Masters watching this year: three of each type, field-heavy, between and Temple-based (seeded by the year). */
function generatedMasters(s: GameState, year: number, taken: ReadonlySet<string>): MasterCandidate[] {
  const types: JediType[] = ['guardian', 'guardian', 'guardian', 'consular', 'consular', 'consular', 'sentinel', 'sentinel', 'sentinel'];
  const FIELDS = [0.78, 0.5, 0.22];
  const names = namesFor(`${s.meta.campaignId}:${year}`, TOURNAMENT.generatedMasters, taken);
  return types.slice(0, names.length).map((type, i) => {
    const seed = `${s.meta.campaignId}:${year}:master:${i}`;
    const name = names[i]!;
    const temperament = MASTER_TEMPERAMENTS[Math.floor(uniform(`${seed}:t`) * MASTER_TEMPERAMENTS.length)]!;
    const field = clamp01(FIELDS[i % 3]! + (FIELD_TRAIT_LEAN[temperament] ?? 0) + (uniform(`${seed}:f`) - 0.5) * 0.15);
    return { name, canonId: null, npcId: null, type, field, temperament, species: 'human', age: 30 + Math.floor(uniform(`${seed}:a`) * 30), ...generatedFlags(seed, name) };
  });
}

/** Every master watching: known Jedi Knights and Masters at home with no Padawan, canon figures there, and the generated ones. */
export function watchingMasters(s: GameState): MasterCandidate[] {
  const year = yearOf(s);
  const known: MasterCandidate[] = selectNpcs(s)
    .filter((n) => n.status === 'active' && n.factionId === 'jediOrder' && (n.role === 'jediKnight' || n.role === 'jediMaster') && !n.canonId && n.id !== s.ranks.masterId)
    .map((n) => {
      const type = TYPE_OF_ARCHETYPE[n.gen?.archetype ?? ''] ?? 'guardian';
      const rank: MasterRank = n.role === 'jediMaster' ? 'master' : 'knight';
      return { name: n.name, canonId: null, npcId: n.id, type, field: FIELD_BASE[type], temperament: null, species: n.speciesId, age: 40, rank, wisdom: rank === 'master' ? 0.6 : 0.35, unorthodox: false };
    });
  const canon = canonMasters(s);
  const names = new Set<string>();
  const first = [...known, ...canon].filter((m) => (names.has(m.name) ? false : (names.add(m.name), true)));
  return [...first, ...generatedMasters(s, year, names)];
}

/**
 * The pool for an Initiate (D-609): the masters of the type, topped up with generated ones so that at least TOP_MASTERS sit within
 * half the field band of the lean (the field band never shrinks the pool for a strong lean). Seeded by the year and the lean's place.
 */
export function masterPool(s: GameState, type: JediType, lean: number, exclude: ReadonlySet<string> = new Set()): MasterCandidate[] {
  const year = yearOf(s);
  const all = watchingMasters(s);
  const pool = all.filter((m) => m.type === type && !exclude.has(m.name));
  // Close candidates: within half the band, so the masters who roll suit the lean (a strong lean gets field-heavy masters, D-606).
  const near = pool.filter((m) => Math.abs(m.field - lean) <= FIELD_BAND / 2).length;
  if (near >= TOP_MASTERS) return pool;
  const taken = new Set([...all.map((m) => m.name), ...exclude]);
  const extra = namesFor(`${s.meta.campaignId}:${year}:topup:${type}:${Math.round(lean * 20)}`, TOP_MASTERS - near, taken);
  return [
    ...pool,
    ...extra.map((name, i) => {
      const seed = `${s.meta.campaignId}:${year}:topup:${type}:${i}`;
      const field = clamp01(lean + (i - (extra.length - 1) / 2) * MASTER_TOPUP_SPREAD);
      return { name, canonId: null, npcId: null, type, field, temperament: MASTER_TEMPERAMENTS[Math.floor(uniform(`${seed}:t`) * MASTER_TEMPERAMENTS.length)]!, species: 'human', age: 30 + Math.floor(uniform(`${seed}:a`) * 30), ...generatedFlags(seed, name) };
    }),
  ];
}

/** From this unconventionality a master counts as unconventional (a Master of good wisdom, field-heavy, or unorthodox; invented). */
export const UNCONVENTIONAL_AT = 0.6;

/** How unconventional a master is (D-610 a): rank and wisdom, field-heavy work, the unorthodox flag; 0..1. */
export function unconventionality(m: MasterCandidate): number {
  const rankW = m.rank === 'council' ? 1 : m.rank === 'highMaster' ? 0.75 : m.rank === 'master' ? 0.5 : 0;
  return clamp01(Math.max((rankW + (m.wisdom ?? 0.4)) / 2, m.field >= 0.65 ? 0.6 : 0, m.unorthodox ? 1 : 0));
}

/** How well a master fits the Initiate (the ranking, D-606): the field match and the complement (record), and the tournament; 0..1. */
export function masterScore(s: GameState, m: MasterCandidate, p: Profile | null, lean: number, unconventionalBonus = 0): { score: number; complement: boolean } {
  const held = heldIds(s);
  const complement = m.temperament !== null && held.some((id) => (TEMPERAMENT_COMPLEMENTS[id] ?? []).includes(m.temperament!));
  const record = Math.max(0, 1 - Math.abs(lean - m.field)) * 0.75 + (complement ? 0.25 : 0);
  const tour = p ? tournamentStrength(p, m) : 0.5;
  return { score: SELECTION_WEIGHTS.record * record + SELECTION_WEIGHTS.tournament * tour + unconventionalBonus * unconventionality(m), complement };
}

/**
 * The tournament's strength for a master (D-609, smooth in the field level): a Temple master values restraint and composure; a
 * field-heavy master values wins, the free-for-all and the margin as well (the better of the two counts, so a field-heavy master
 * never thinks less of a restrained Initiate). Never falls as the results rise, nor as the master's field level does. 0..1.
 */
export function tournamentStrength(p: Profile, m: Pick<MasterCandidate, 'field'>): number {
  const fieldPart = (p.won / Math.max(1, p.bouts)) * 0.6 + (p.ffaStood ? 0.2 : 0) + Math.max(0, p.margin) * 0.2;
  const templePart = p.restraint * 0.5 + p.composure * 0.5;
  return clamp01((1 - m.field) * templePart + m.field * Math.max(fieldPart, templePart));
}

/**
 * The record's strength for a master (D-609): a Temple master looks at the Force (Force Control and Force Sense), a field-heavy one
 * at the blade as well (the better percentile counts); plus standing's other parts. Never falls with the master's field level.
 */
export function recordStrength(s: GameState, m: Pick<MasterCandidate, 'field'>): number {
  const pct = selectRecordPercentiles(s);
  const extra = Math.min(RECORD_STRENGTH.standingExtraCap, Math.max(0, selectStanding(s) - 50 * pct.comp) / 100);
  return clamp01((1 - m.field) * pct.force + m.field * Math.max(pct.form, pct.force) + extra);
}

/** How strong the Initiate is for this master (D-609): record and tournament 60/40; the record alone before the Reformation. */
export function strengthFor(s: GameState, m: Pick<MasterCandidate, 'field'>, p: Profile | null, recordOnly: boolean): number {
  const r = recordStrength(s, m);
  if (recordOnly) return r;
  return SELECTION_WEIGHTS.record * r + SELECTION_WEIGHTS.tournament * (p ? tournamentStrength(p, m) : 0.5);
}

// ---------------------------------------------------------------- ambition and temper (D-610)

/** The character's temper track: Ambitious (ambition), Hot-headed or Reckless (fire), or none. */
export function temperTrack(s: GameState): { trait: string; track: 'ambition' | 'fire' } | null {
  const id = heldIds(s).find((x) => TEMPER_TRACK[x]);
  return id ? { trait: id, track: TEMPER_TRACK[id]! } : null;
}

/** The talent score (D-610): the record percentile among Initiates of the stage 60%, the tournament's win share 40% (record alone without one). */
export function talentScore(s: GameState, p: Profile | null): number {
  const pct = selectRecordPercentiles(s).comp;
  return p && p.bouts > 0 ? 0.6 * pct + 0.4 * (p.won / p.bouts) : pct;
}

/** The selection's index for the character: 1 at the first tournament or selection day, 2 at the next... */
export const selectionIndex = (slice: PadawanPathSlice | undefined): number => (slice?.tournaments.length ?? 0) + 1;

/**
 * The level-headedness record (D-610 b), -1..1: the tournament's composure, restraint and pushing through, and the temper moments
 * logged since `sinceDay` (calm ones, an outburst). With what the masters noticed, in words.
 */
export function levelHeadedness(s: GameState, p: Profile | null, sinceDay: number): { L: number; noticed: string | null; flaw: boolean } {
  const log = (s.padawanPath?.temper ?? []).filter((t) => t.day >= sinceDay);
  const calm = log.filter((t) => t.kind === 'calm').length;
  const outbursts = log.filter((t) => t.kind === 'outburst').length;
  const pushes = p?.pushes ?? 0;
  const reckless = pushes >= TEMPER.recklessPushes;
  const comp = p ? Math.max(-1, Math.min(1, (p.composure - 0.6) / 0.3)) : 0;
  const restr = p ? Math.max(-1, Math.min(1, (p.restraint - 0.8) / 0.2)) : 0;
  const temper = Math.max(-1, Math.min(0.6, 0.3 * calm - 0.8 * outbursts));
  const L = Math.max(-1, Math.min(1, 0.35 * comp + 0.15 * restr + (reckless ? -0.3 : 0) + temper));
  const flaw = outbursts > 0 || reckless || (p !== null && p.composure < 0.45);
  const noticed = outbursts > 0
    ? 'the masters noted your temper: an outburst is on record'
    : reckless
      ? 'the masters noted your reckless pushing in the bouts'
      : p !== null && p.composure < 0.45
        ? `the masters noted your temper in the ${p.ffaStood ? 'bouts' : 'free-for-all'}`
        : L >= 0.4
          ? 'your restraint since last year was noticed'
          : null;
  return { L, noticed, flaw };
}

/**
 * A Proud Initiate's humility record (D-616), -1..1: bouts lost gracefully and humble moments (accepting correction) for it, taunts in
 * the bouts and gloats against it (either a confirmed flaw). Composure and restraint are the temper's record, not pride's.
 */
export function humilityRecord(s: GameState, p: Profile | null, sinceDay: number): { L: number; noticed: string | null; flaw: boolean } {
  const log = (s.padawanPath?.temper ?? []).filter((t) => t.day >= sinceDay);
  const humble = log.filter((t) => t.kind === 'humble').length;
  const gloats = log.filter((t) => t.kind === 'gloat').length;
  const taunts = p?.taunts ?? 0;
  const graceful = Math.min(HUMILITY.gracefulMax, HUMILITY.gracefulLoss * (p?.graceful ?? 0));
  const moments = Math.max(-1, Math.min(HUMILITY.momentsMax, HUMILITY.humble * humble + HUMILITY.gloat * gloats));
  const L = Math.max(-1, Math.min(1, graceful + moments + HUMILITY.taunt * taunts));
  const flaw = gloats > 0 || taunts > 0;
  const noticed = gloats > 0
    ? 'the masters noted your pride: gloating is on record'
    : taunts > 0
      ? 'the masters noted your taunts in the bouts'
      : L >= 0.4
        ? 'your humility since last year was noticed'
        : null;
  return { L, noticed, flaw };
}

/** The record a track Initiate's recovery reads (D-616): humility for Proud, level-headedness for the others. */
export function temperRecord(s: GameState, p: Profile | null, sinceDay: number): { L: number; noticed: string | null; flaw: boolean } {
  return temperTrack(s)?.trait === 'proud' ? humilityRecord(s, p, sinceDay) : levelHeadedness(s, p, sinceDay);
}

/** The trait's word for the Rank card (D-616: pride for Proud). */
const temperWord = (t: { trait: string; track: 'ambition' | 'fire' }): { fire: string; weighed: string } =>
  t.trait === 'proud' ? { fire: 'pride', weighed: 'pride' } : t.track === 'ambition' ? { fire: 'ambition', weighed: 'ambition' } : { fire: 'fire', weighed: 'temper' };

/**
 * The trait's effect on the chance (D-610): a talented track Initiate has none (the unconventional masters weigh them higher
 * instead); an untalented one -15% at the first selection, then the penalty halves each time and the level-headedness record moves
 * it either way (a composed year turns it into a bonus, a confirmed flaw deepens it). Never below the floor: never denial.
 */
export function temperEffect(s: GameState, p: Profile | null, k: number, sinceDay: number): { mult: number; talented: boolean; note: string | null } {
  const t = temperTrack(s);
  if (!t) return { mult: 1, talented: false, note: null };
  const words = temperWord(t);
  if (talentScore(s, p) >= TEMPER.backsAt) return { mult: 1, talented: true, note: `your ${words.fire} read as a student above the others, who needs the right guidance` };
  if (k <= 1) return { mult: TEMPER.firstPenalty, talented: false, note: `the masters weighed your ${words.weighed} against what your record shows` };
  const lh = temperRecord(s, p, sinceDay);
  const base = 1 - (1 - TEMPER.firstPenalty) * Math.pow(TEMPER.penaltyDecay, k - 1);
  const mult = Math.max(TEMPER.floor, Math.min(TEMPER.ceiling, base + TEMPER.recordWeight * lh.L));
  return { mult, talented: false, note: lh.noticed };
}

// ---------------------------------------------------------------- the choosing (D-606, D-609, D-610)

export interface Choosing {
  master: MasterCandidate | null;
  score: number;
  reason: string | null;
  /** The masters who rolled: name, fit score, strength and chance. */
  ranked: { name: string; score: number; strength: number; chance: number }[];
  /** P(chosen) over the masters who rolled (1 - the product of their misses). */
  odds: number;
  temperNote: string | null;
  rng: RngState;
}

/** The masters who roll for the Initiate, in order, with each one's chance (D-609, D-610). Pure; chooseMaster draws from it. */
export function rollingMasters(s: GameState, p: Profile | null, exclude: ReadonlySet<string> = new Set(), opts: { recordOnly?: boolean; k?: number; sinceDay?: number } = {}): { ranked: { m: MasterCandidate; score: number; complement: boolean; strength: number; chance: number }[]; temperNote: string | null; lean: number; odds: number } {
  const recordOnly = opts.recordOnly ?? selectPreRuusan(s);
  const type = initiateType(s);
  const lean = fieldLean(s, recordOnly ? null : p);
  const k = opts.k ?? selectionIndex(s.padawanPath);
  const sinceDay = opts.sinceDay ?? (s.padawanPath?.tournaments.at(-1)?.day ?? -Infinity);
  const temper = temperEffect(s, recordOnly ? null : p, k, sinceDay);
  const bonus = temper.talented ? TEMPER.unconventionalBonus : 0;
  const pool = masterPool(s, type, lean, exclude);
  const all = pool.map((m) => ({ m, ...masterScore(s, m, recordOnly ? null : p, lean, bonus) })).sort((a, b) => b.score - a.score || a.m.name.localeCompare(b.m.name));
  // Only masters whose field level suits the Initiate's lean (a band; the pool always has enough there, D-609). For a talented
  // Initiate on the ambition or temper track, unconventional masters of the type are considered whatever their field (D-610 a).
  const near = all.filter((x) => Math.abs(x.m.field - lean) <= FIELD_BAND || (temper.talented && unconventionality(x.m) >= UNCONVENTIONAL_AT));
  const ranked = (near.length ? near : all).slice(0, TOP_MASTERS).map((x) => {
    const strength = strengthFor(s, x.m, p, recordOnly);
    const line = recordOnly ? CHOOSE_CHANCE_RECORD : CHOOSE_CHANCE;
    const chance = Math.min(0.95, (line.min + (line.max - line.min) * strength) * temper.mult);
    return { ...x, strength, chance };
  });
  const odds = 1 - ranked.reduce((a, x) => a * (1 - x.chance), 1);
  return { ranked, temperNote: temper.note, lean, odds };
}

/** P(chosen) at a selection now (D-609): the same masters and chances the choosing draws from. */
export const selectionOdds = (s: GameState, p: Profile | null, opts: { recordOnly?: boolean; k?: number } = {}): number => rollingMasters(s, p, new Set(), opts).odds;

/** The top masters of the Initiate's type each roll to choose, in order; the first who does is the master. */
export function chooseMaster(s: GameState, p: Profile | null, rng: RngState, exclude: ReadonlySet<string> = new Set(), opts: { recordOnly?: boolean; k?: number } = {}): Choosing {
  const r0 = rollingMasters(s, p, exclude, opts);
  const recordOnly = opts.recordOnly ?? selectPreRuusan(s);
  const ranked = r0.ranked.map((x) => ({ name: x.m.name, score: x.score, strength: x.strength, chance: x.chance }));
  let r = rng;
  for (const c of r0.ranked) {
    let u: number;
    [u, r] = nextFloat(r);
    if (u < c.chance) return { master: c.m, score: c.score, reason: reasonLine(s, c.m, recordOnly ? null : p, r0.lean, c.complement, r0.temperNote, recordOnly), ranked, odds: r0.odds, temperNote: r0.temperNote, rng: r };
  }
  return { master: null, score: 0, reason: null, ranked, odds: r0.odds, temperNote: r0.temperNote, rng: r };
}

const FIELD_WORDS = (f: number): string => (f >= 0.65 ? 'often in hard field work' : f >= 0.4 ? 'between the Temple and the field' : 'mostly at the Temple');
const RANK_WORDS: Readonly<Record<MasterRank, string>> = { knight: 'Knight', master: 'Master', highMaster: 'High Master', council: 'Council member' };

/** The panel's one line: the deciding factors in words. */
function reasonLine(s: GameState, m: MasterCandidate, p: Profile | null, lean: number, complement: boolean, temperNote: string | null, recordOnly: boolean): string {
  const form = FORMS.map((f) => [f, selectLevelExact(s, f)] as const).sort((a, b) => b[1] - a[1])[0]!;
  const parts = [`a ${m.type} like you`, FIELD_WORDS(m.field), ...(m.rank === 'council' || m.rank === 'highMaster' ? [RANK_WORDS[m.rank]] : []), ...(m.unorthodox ? ['known for unorthodox ways'] : [])];
  const why: string[] = [];
  if (lean >= 0.6 && m.field >= 0.6) why.push('your blade work and boldness');
  else if (lean < 0.4 && m.field < 0.4) why.push('your patience and study');
  else why.push(`your ${form[0] === 'shiiCho' ? 'Shii-Cho' : form[0]}`);
  if (recordOnly) why.push('your record in the clan');
  else if (p && p.won / Math.max(1, p.bouts) >= 0.5) why.push('how you fought in the tournament');
  else if (p && p.composure >= 0.65) why.push('your calm in the tournament');
  if (complement) why.push('a steady hand for your temper');
  return `${m.name} (${parts.join(', ')}) chose you for ${why.join(', ')}.${temperNote ? ` ${temperNote[0]!.toUpperCase()}${temperNote.slice(1)}.` : ''}`;
}

/** The events that make the chosen master the character's (introduced first when new). */
/**
 * The events that make a candidate the character's master: introduced when new (the People note names the character, never "the
 * character": m9-playtest3 item 5; `{who}` in `why` is the character's name), chosen and set.
 */
export function masterEvents(m: MasterCandidate, who: string, why = 'chose {who} at the Apprentice Tournament', together = true): GameEvent[] {
  const said = why.replace(/\{who\}/g, who || 'you');
  // A master who chooses where the Padawan is (m9-playtest4 item 1a) is recorded with them there (whereabouts cleared, seen here today);
  // from then on they move together. An absent master's choice passes together = false (whereabouts set instead).
  const join: GameEvent[] = together ? [{ type: 'npcJoinedCharacter', npcRef: m.npcId ?? m.name }] : [];
  if (m.npcId) return [{ type: 'padawanChosen', knightRef: m.npcId }, { type: 'masterSet', npcRef: m.npcId }, ...join];
  const age = Math.round(m.canonId ? m.age : ageFromTraining(speciesDef(m.species), m.age));
  const role = /^Master /.test(m.name) ? 'jediMaster' : 'jediKnight';
  return [
    { type: 'npcIntroduced', name: m.name, species: m.species, faction: 'jediOrder', role, ageApprox: age, description: `a Jedi ${role === 'jediMaster' ? 'Master' : 'Knight'} (${m.type}, ${FIELD_WORDS(m.field)}) who ${said}` },
    { type: 'padawanChosen', knightRef: m.name },
    { type: 'masterSet', npcRef: m.name },
    ...join,
  ];
}

/**
 * A character created as a Padawan (m9-playtest6 item 2, D-701): the master who took them, picked by the normal selection rules
 * (the masters of the character's type near their field lean, ranked by fit and temperament, each rolling in turn; the best fit
 * when none rolls), introduced and set at once, at the Padawan's side. Empty for anyone else or when a master is already set.
 * The masterSet is applied without padawanChosen: the rank is already Padawan and its start day stays.
 */
export function creationMasterEvents(s: GameState, exclude: readonly string[] = []): GameEvent[] {
  if (s.character.path !== 'jedi' || s.ranks.rank !== 'padawan' || s.ranks.masterId !== null) return [];
  const rng = seedRng(`${s.meta.campaignId}:creationMaster`);
  const ex = new Set(exclude);
  const drawn = chooseMaster(s, null, rng, ex, { recordOnly: true, k: 0 });
  const m = drawn.master ?? rollingMasters(s, null, ex, { recordOnly: true, k: 0 }).ranked[0]?.m ?? null;
  if (!m) return [];
  return masterEvents(m, s.character.name, 'took {who} as a Padawan', true).filter((e) => e.type !== 'padawanChosen');
}

/** Sith Lords who never take a new apprentice as a stand-in master: the Emperor and his Wrath (m9-adaptation H20). */
const SITH_STAND_IN_EXCLUDED: readonly string[] = ['lore:vitiate', 'lore:scourge'];
/** Rank titles above taking an Academy apprentice: the Emperor and the Dark Council. */
const SITH_STAND_IN_TOO_HIGH: readonly string[] = ['Sith Emperor', 'Dark Councilor'];

/**
 * The canon Sith Lords who could be a stand-in master at the date (m9-adaptation H20): Sith Lords of the character's Sith order
 * at the date, on the board, below the Dark Council, with no canon apprentice of their own then, 25+ in training years; the
 * character's own archetype (warrior, inquisitor) first. Exported for tests.
 */
export function sithStandInCandidates(s: GameState): { canonId: string; name: string; species: string; age: number; archetype: string }[] {
  const bby = -yearOf(s);
  const side = selectSide(s);
  const met = new Map(selectNpcs(s).filter((n) => n.canonId).map((n) => [n.canonId!, n] as const));
  const arch = selectCharacter(s).archetype;
  return CANON_NPCS.filter((n) => {
    if (SITH_STAND_IN_EXCLUDED.includes(n.canonId) || canonOffBoard(n, bby) !== null || canonRoleAt(n, bby) !== 'sithLord') return false;
    if (side !== null && canonFactionAt(n, bby) !== side) return false;
    if (SITH_STAND_IN_TOO_HIGH.includes(canonRankAt(n, bby)?.title ?? '')) return false;
    if (canonSlotClosed(n.canonId, bby) || met.get(n.canonId)?.status === 'deceased') return false;
    return trainingAge(speciesDef(creationSpecies(n.speciesId)), canonAgeAt(n, bby)) >= 25;
  })
    .map((n) => ({ canonId: n.canonId, name: n.name, species: creationSpecies(n.speciesId), age: canonAgeAt(n, bby), archetype: n.archetype }))
    .sort((a, b) => Number(b.archetype === arch) - Number(a.archetype === arch) || a.name.localeCompare(b.name));
}

/**
 * A Sith apprentice created at that rank (m9-adaptation H20, D-708): a stand-in master at once, as a Padawan gets one, until Sith
 * apprentice selection is designed (backlog). A canon Sith Lord of the era's order where the lore has a fitting one free (seeded
 * by the campaign, the character's archetype first), else a generated Lord of that order (the generator's count rule holds: no
 * generated count of 19,000+). Introduced, set as master (marked a stand-in) and at the apprentice's side.
 */
export function creationSithMasterEvents(s: GameState, exclude: readonly string[] = []): GameEvent[] {
  if (s.character.path !== 'sith' || s.ranks.rank !== 'apprentice' || s.ranks.masterId !== null) return [];
  const side = selectSide(s) ?? 'sithEmpire';
  // A master refused at creation is passed over (m9-npc-force3 item 3): the next eligible one, else a generated Lord.
  const all = sithStandInCandidates(s).filter((c) => !exclude.includes(c.name));
  const arch = selectCharacter(s).archetype;
  const fit = all.filter((c) => c.archetype === arch);
  const pool = fit.length ? fit : all;
  const why = `took ${s.character.name || 'you'} as an apprentice (a stand-in master until Sith apprentice selection is designed)`;
  const set = (ref: string): GameEvent[] => [{ type: 'masterSet', npcRef: ref, standIn: true }, { type: 'npcJoinedCharacter', npcRef: ref }];
  if (pool.length) {
    const c = pool[Math.floor(uniform(`${s.meta.campaignId}:sithMaster`) * pool.length)]!;
    const known = selectNpcs(s).find((n) => n.canonId === c.canonId);
    if (known) return set(known.id);
    return [{ type: 'npcIntroduced', name: c.name, species: c.species, faction: side, role: 'sithLord', ageApprox: Math.round(c.age), description: `a Sith Lord who ${why}` }, { type: 'npcCanonLinked', npcRef: c.name, canonId: c.canonId }, ...set(c.name)];
  }
  const seed = `${s.meta.campaignId}:sithMaster:generated`;
  const names = [...MASTER_NAMES_BY_SEX.male, ...MASTER_NAMES_BY_SEX.female].map((x) => `Lord ${x.split(' ').pop()}`).filter((x) => !exclude.includes(x));
  const name = names[Math.floor(uniform(seed) * names.length)] ?? 'Lord Vaer';
  return [{ type: 'npcIntroduced', name, species: 'human', faction: side, role: 'sithLord', ageApprox: 35 + Math.floor(uniform(`${seed}:a`) * 25), description: `a Sith Lord who ${why}` }, ...set(name)];
}

// ---------------------------------------------------------------- early selection by an absent master (D-610 a)

/**
 * The monthly check (code-owned): a talented track Initiate (talent at the early bar, too far ahead to wait another year) can be
 * chosen between selections by a suited master who is away on a mission or front posting. The master fits the type rule, the lean
 * and leans unconventional; the world and the days left on their duty are drawn. Null when nothing fires.
 */
export function earlyChoice(s: GameState, rng: RngState, monthKey: number): { master: MasterCandidate; daysLeft: number; missionType: string; rng: RngState } | null {
  if (!temperTrack(s)) return null;
  const last = s.padawanPath?.tournaments.at(-1);
  const p = last?.profile && s.clock.now.day - last.day <= DAYS_PER_YEAR ? last.profile : null;
  if (talentScore(s, p) < TEMPER.earlyAt) return null;
  const [u, r] = nextFloat(rng);
  if (u >= EARLY_SELECTION.monthly) return null;
  const type = initiateType(s);
  const lean = fieldLean(s, p);
  const seed = `${s.meta.campaignId}:early:${monthKey}`;
  const taken = new Set(watchingMasters(s).map((m) => m.name));
  const name = namesFor(seed, 1, taken)[0] ?? 'Master Orla Venn';
  // Only a world the travel rules reach (m9-playtest3 item 1a): the Padawan may be sent there.
  const all = ['Ord Mantell', 'Alderaan', 'Corellia', 'Taris', 'Balmorra', 'Ryloth', 'Dantooine', 'Bothawui', 'Kashyyyk', 'Onderon'];
  const worlds = all.filter((w) => worldOpen(s, w));
  const pool = worlds.length ? worlds : all;
  const world = pool[Math.floor(uniform(`${seed}:world`) * pool.length)]!;
  const flags = generatedFlags(seed, name);
  // A suited master for a student above the others: unconventional by rank, field work or ways (at least a Master).
  const master: MasterCandidate = {
    name: name.replace(/^Knight /, 'Master '), canonId: null, npcId: null, type, field: clamp01(Math.max(lean, 0.6)),
    temperament: MASTER_TEMPERAMENTS[Math.floor(uniform(`${seed}:t`) * MASTER_TEMPERAMENTS.length)]!, species: 'human', age: 40 + Math.floor(uniform(`${seed}:a`) * 20),
    rank: flags.rank === 'knight' ? 'master' : flags.rank, wisdom: Math.max(0.6, flags.wisdom), unorthodox: flags.unorthodox, away: world,
  };
  const [lo, hi] = EARLY_SELECTION.missionDaysLeft;
  const daysLeft = Math.round(lo + uniform(`${seed}:days`) * (hi - lo));
  // The master's own mission there (m9-playtest3 item 1d): a type of the path and war, one decided on that world (no travel stage).
  const missionType = pickMissionType(s, uniform(`${seed}:mission`), (t) => !t.stages.some((st) => st.kind === 'travel')).id;
  return { master, daysLeft, missionType, rng: r };
}

// ---------------------------------------------------------------- the Service Corps encounter (D-612)

/** The encounter when the Corps chance fires: a Knight of the type on a mission crosses the character's path; a crisis is drawn. */
export function corpsEncounterFor(s: GameState, rng: RngState): { encounter: CorpsEncounter; rng: RngState } {
  let r = rng;
  const draw = (): number => {
    let u: number;
    [u, r] = nextFloat(r);
    return u;
  };
  const type = initiateType(s);
  const corps = s.ranks.corps ?? 'agricultural';
  const crises = CORPS_CRISES[corps] ?? CORPS_CRISES['agricultural']!;
  const taken = new Set(watchingMasters(s).map((m) => m.name));
  const name = namesFor(`${s.meta.campaignId}:corps:${s.clock.now.day}`, 1, taken)[0] ?? 'Knight Caddo Rill';
  const field = clamp01(FIELD_BASE[type] + (draw() - 0.5) * 0.3);
  return {
    encounter: {
      day: s.clock.now.day,
      status: 'due',
      knight: { name, type, field, species: 'human', age: 30 + Math.floor(draw() * 25) },
      mission: CORPS_MISSIONS[Math.floor(draw() * CORPS_MISSIONS.length)]!,
      crisis: crises[Math.floor(draw() * crises.length)]!,
      approach: null,
      outcome: null,
    },
    rng: r,
  };
}

/**
 * The crisis met (D-612): composure (Willpower) and judgement (Force Sense) are rolled; the steady approach shows judgement. The
 * Knight chooses only with growth: the steady approach, both checks passed, and a level-headedness record that does not confirm
 * a flaw over the last year.
 */
export function corpsResolve(s: GameState, approach: 'steady' | 'bold' | 'wait', rng: RngState): { chosen: boolean; line: string; rng: RngState } {
  let r = rng;
  const roll = (skillId: string, rating: number, label: string): CheckCard => {
    const [card, next] = checkRating(r, { label, skillId, levelInputs: { level: selectPerformance(s, skillId), woundPenalty: 0, rust: 0, vitalitySpent: false, fatigueEfficiency: 1 }, modifiers: [], rating, notes: [] });
    r = next;
    return card;
  };
  const composure = roll('willpower', CORPS_ENCOUNTER.composureRating, 'Keep your composure in the crisis: Willpower');
  const judgement = roll('forceSense', CORPS_ENCOUNTER.judgementRating, 'Read what the crisis needs: Force Sense');
  const lh = temperRecord(s, null, s.clock.now.day - DAYS_PER_YEAR);
  const growth = approach === 'steady' && composure.success && judgement.success && !lh.flaw;
  const cards = [composure, judgement].map((c) => `${c.label} ${c.total.toFixed(1)} vs DC ${c.dc} ${c.success ? 'pass' : 'fail'}`).join('; ');
  const why = growth
    ? 'composure and good judgement under pressure, and a steady record'
    : approach !== 'steady'
      ? `the ${approach === 'bold' ? 'rash' : 'hesitant'} way the crisis was met`
      : lh.flaw
        ? temperTrack(s)?.trait === 'proud' ? 'pride still on record' : 'a temper still on record'
        : 'the crisis got the better of the character';
  return { chosen: growth, line: `${cards}; ${growth ? 'growth shown' : 'no growth shown'}: ${why}`, rng: r };
}

/** Days a year in the 368-day calendar (the tournament's yearly cycle). */
export const YEAR_DAYS = DAYS_PER_YEAR;
