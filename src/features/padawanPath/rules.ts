// The Padawan path's rules (m9-padawan-path; spec padawan-path.md; D-604 to D-607). Pure over state: the Gathering's schedule,
// site, cave obstacle, crystal and build; the Apprentice Tournament's bouts (the duel engine's code-resolved sparring sessions,
// D-168) and performance profile; the watching masters, the Initiate's type and field lean, and the choosing.
import { APPRENTICESHIPS } from '../../data/canon/apprenticeships';
import { INITIATE_TRIALS } from '../../data/rankMinimums';
import { CANON_NPCS } from '../../data/canonNpcs';
import { CRYSTAL_ROLL, CHOOSE_FIT, CURVED_HILT_MAKASHI, ENTRANT_NAMES, FIELD_BASE, FIELD_TRAIT_LEAN, GATHERING, GATHERING_SITES, LIGHTSABER_BUILD, MASTER_NAMES, MASTER_TEMPERAMENTS, FIELD_BAND, SELECTION_WEIGHTS, SITE_COLOURS, TEMPERAMENT_COMPLEMENTS, TOP_MASTERS, TOURNAMENT, TYPE_OF_ARCHETYPE, type HiltDesign, type JediType } from '../../data/padawanPath.config';
import { crystalAvailability, crystalNameAt, crystalsFromWorld, type Crystal } from '../../data/crystals';
import { ageFromTraining, speciesDef, trainingAge } from '../../data/species';
import { TRAIT_BY_ID } from '../../data/traits';
import { loadoutFor } from '../../data/weapons';
import { DAYS_PER_YEAR, absDayFromDate, dateFromAbsDay } from '../../engine/calendar';
import { canonAgeAt, canonFactionAt, canonOffBoard, canonRoleAt, spanCovers } from '../../engine/canonRoster';
import { fightExchanges } from '../../engine/combatXp';
import { startDuel, type DuelState, type Fighter } from '../../engine/duel';
import { rollNpcInputs } from '../../engine/npcGen';
import { check, type CheckCard } from '../../engine/rolls';
import { nextFloat, seedRng, type RngState } from '../../engine/rng';
import { newSession, runSession, sessionTally } from '../../engine/sparSession';
import type { GameState } from '../../state/gameState';
import type { GameEvent } from '../../state/types';
import { selectCharacter, selectTrainingAge } from '../character/selectors';
import { buildContext, buildPlayerFighter, fighterFromLevels } from '../combat/selectors';
import { sameNamed, selectHomeBase } from '../duty/selectors';
import { creationSpecies, npcLevelsFor, selectNpcs } from '../npcs/selectors';
import { selectLevelExact, selectPerformance } from '../progression/selectors';
import { selectStanding, selectionChance } from '../ranks/selectors';
import { selectTraitHoldings } from '../traits/selectors';
import type { CaveApproach, Gathering, Profile } from './padawanPath';

const FORMS = ['shiiCho', 'makashi', 'soresu', 'ataru', 'shien', 'djemSo', 'niman'];
const yearOf = (s: GameState): number => dateFromAbsDay(s.clock.now.day).year;
const uniform = (seed: string): number => nextFloat(seedRng(seed))[0];
const heldIds = (s: GameState): string[] => selectTraitHoldings(s).map((h) => h.id);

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

/** The crystal chooses: a roll by crystal rarity and the Force profile, among the site's crystals for the date; and the colour. */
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

/** The build: Repair and Force Control checks; both must pass. A failure keeps the crystal and waits for the next free day. */
export function buildRoll(s: GameState, rng: RngState): { ok: boolean; cards: CheckCard[]; rng: RngState } {
  const cards: CheckCard[] = [];
  let r = rng;
  for (const [skillId, rating] of [['repair', LIGHTSABER_BUILD.repairRating], ['forceControl', LIGHTSABER_BUILD.forceControlRating]] as const) {
    const [card, next] = check(r, { label: `Build the lightsaber: ${skillId === 'repair' ? 'Repair' : 'Force Control'}`, skillId, levelInputs: { level: selectPerformance(s, skillId), woundPenalty: 0, rust: 0, vitalitySpent: false, fatigueEfficiency: 1 }, modifiers: [], difficulty: rating >= 30 ? 'moderate' : 'easy', notes: [] });
    cards.push(card);
    r = next;
  }
  return { ok: cards.every((c) => c.success), cards, rng: r };
}

/** The curved hilt's bonus to the Makashi level a duel reads (D-604), from the character's own built lightsaber. */
export function hiltMakashiBonus(design: HiltDesign | null | undefined, form: string | null): number {
  return design?.style === 'curved' && form === 'makashi' ? CURVED_HILT_MAKASHI : 0;
}

// ---------------------------------------------------------------- the Apprentice Tournament (D-605)

/** This year's tournament day (absolute). */
export const tournamentDay = (year: number): number => absDayFromDate({ year, month: TOURNAMENT.month, day: TOURNAMENT.day });

/** An NPC Initiate of the character's stage, from the selection population's closed form, as a fighter with a training saber. */
function entrant(s: GameState, i: number, year: number): { fighter: Fighter; name: string } {
  const t = selectTrainingAge(s);
  const name = ENTRANT_NAMES[Math.floor(uniform(`${s.meta.campaignId}:${year}:entrant:${i}`) * ENTRANT_NAMES.length)]!;
  const gen = rollNpcInputs({ campaignSeed: s.meta.campaignId, npcId: `entrant:${year}:${i}`, role: 'initiate', faction: 'jediOrder', age: t, year, species: 'human' });
  const levels = npcLevelsFor(gen, 'human', t, s.clock.now.day);
  return { name, fighter: fighterFromLevels(`entrant:${i}`, name, levels, { ...loadoutFor(gen.archetype, 'initiate'), weapon: 'trainingSaber' }, { minion: false, vitalityLost: 0, wounds: [], lasting: [], shatterpoint: 0, lightSide: true }) };
}

export interface TournamentRun {
  profile: Profile;
  opponents: string[];
  /** The fights' logs as XP events (spars), and the RNG after them. */
  events: GameEvent[];
  rng: RngState;
}

/** Two one-on-one bouts, then a free-for-all: the duel engine's code-resolved sparring sessions with training sabers. */
export function runTournament(s: GameState): TournamentRun {
  const year = yearOf(s);
  const day = s.clock.now.day;
  const ctx = buildContext(s, ['flatFloor'], 'spar', 'trainingSaber');
  const me = (): Fighter => ({ ...buildPlayerFighter(s, false), weapon: 'trainingSaber' });
  const opps = Array.from({ length: TOURNAMENT.opponents }, (_, i) => entrant(s, i, year));
  let rng = s.meta.rngState;
  const events: GameEvent[] = [];
  let bouts = 0;
  let won = 0;
  let marginSum = 0;
  let forceUses = 0;
  let serious = 0;
  let strikes = 0;
  let recovered = 0;
  let behind = 0;
  let pushes = 0;
  let surrenders = 0;
  let ffaWon = 0;
  let ffaStood = true;
  const rounds: { opponents: Fighter[]; ffa: boolean }[] = [
    { opponents: [opps[0]!.fighter], ffa: false },
    { opponents: [opps[1]!.fighter], ffa: false },
    // The free-for-all: everyone at once; one entrant is tied up with another at any time (engaged elsewhere).
    { opponents: opps.map((o, i) => ({ ...o.fighter, id: `ffa:${i}`, engagedElsewhere: i === 2 })), ffa: true },
  ];
  for (const round of rounds) {
    const d0: DuelState = startDuel(me(), round.opponents, rng);
    const r = runSession(d0, newSession(), ctx as never, day);
    rng = r.duel.rng;
    const tally = sessionTally(r.session);
    bouts += r.session.bouts.length;
    won += tally.won;
    if (round.ffa) {
      ffaWon += tally.won;
      ffaStood = tally.lost === 0;
    }
    for (const b of r.session.bouts) if (/surrender/.test(b.reason)) surrenders++;
    const log = r.duel.log;
    forceUses += log.filter((x) => x.kind === 'force' && x.force?.side === 'A').length;
    for (const x of log) {
      if (x.kind === 'strike' && x.striker === 'A') {
        strikes++;
        if (x.hit && (x.hit.severity === 'severe' || x.hit.severity === 'critical' || x.hit.severity === 'mortal')) serious++;
      }
      if (x.pushA) pushes++;
    }
    // From behind: the track at -2 or worse in a bout the player won.
    let low = false;
    for (const x of log) if (x.advBefore <= -2) low = true;
    if (low) {
      behind++;
      if (tally.won > 0) recovered++;
    }
    const a = r.duel.a;
    const foe = r.duel.opponents.reduce((acc, o) => acc + o.vitality / Math.max(1, o.maxVitality), 0) / Math.max(1, r.duel.opponents.length);
    marginSum += a.vitality / Math.max(1, a.maxVitality) - foe;
    const exchanges = fightExchanges(log, { skillAt: () => a.skillId, boutLengths: r.session.bouts.map((b) => b.exchanges), willpower: a.willpower });
    if (exchanges.length) events.push({ type: 'fightResolved', stakes: 'spar', outcome: tally.won > tally.lost ? 'won' : tally.lost > tally.won ? 'lost' : 'truce', exchanges, forceUses: [], opponentGap: Math.max(...round.opponents.map((o) => o.level)) - a.level });
  }
  const profile: Profile = {
    bouts,
    won,
    margin: marginSum / rounds.length,
    forceUses,
    restraint: strikes ? 1 - serious / strikes : 1,
    composure: Math.max(0, Math.min(1, 0.5 + (behind ? (recovered / behind) * 0.3 : 0.15) + Math.min(0.2, pushes * 0.02) - surrenders * 0.25)),
    ffaWon,
    ffaStood,
  };
  return { profile, opponents: opps.map((o) => o.name), events, rng };
}

// ---------------------------------------------------------------- master selection (D-606)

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
  const unit = (v: number, lo: number, hi: number): number => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  const aptitude = unit(form, INITIATE_TRIALS.minimums.shiiCho, 34) * 0.5 + unit(force, INITIATE_TRIALS.minimums.forceControl, 25) * 0.25 + (p ? (p.won / Math.max(1, p.bouts)) * 0.25 : 0.1);
  const nature = heldIds(s).reduce((a, id) => a + (FIELD_TRAIT_LEAN[id] ?? 0), 0) + (p ? (p.composure - 0.5) * 0.2 : 0);
  return Math.max(0, Math.min(1, 0.15 + aptitude * 0.7 + nature));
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
    return { name: n.name, canonId: n.canonId, npcId: met.get(n.canonId) ?? null, type, field: Math.max(0, Math.min(1, FIELD_BASE[type] + (uniform(`${n.canonId}:field`) - 0.5) * 0.3)), temperament: null, species: creationSpecies(n.speciesId), age: canonAgeAt(n, bby) };
  });
}

/** A canon master's slot is closed when a canon student of theirs is in their apprenticeship at the date. */
export const canonSlotClosed = (canonId: string, bby: number): boolean => APPRENTICESHIPS.some((a) => a.master === canonId && bby <= a.fromBby && (a.toBby === undefined || bby >= a.toBby));

/** Generated Knights and Masters watching this year: three of each type, field-heavy, between and Temple-based (seeded by the year). */
function generatedMasters(s: GameState, year: number): MasterCandidate[] {
  const types: JediType[] = ['guardian', 'guardian', 'guardian', 'consular', 'consular', 'consular', 'sentinel', 'sentinel', 'sentinel'];
  const FIELDS = [0.78, 0.5, 0.22];
  return types.slice(0, TOURNAMENT.generatedMasters).map((type, i) => {
    const seed = `${s.meta.campaignId}:${year}:master:${i}`;
    const name = MASTER_NAMES[Math.floor(uniform(seed) * MASTER_NAMES.length)]!;
    const temperament = MASTER_TEMPERAMENTS[Math.floor(uniform(`${seed}:t`) * MASTER_TEMPERAMENTS.length)]!;
    const field = Math.max(0, Math.min(1, FIELDS[i % 3]! + (FIELD_TRAIT_LEAN[temperament] ?? 0) + (uniform(`${seed}:f`) - 0.5) * 0.15));
    return { name, canonId: null, npcId: null, type, field, temperament, species: 'human', age: 30 + Math.floor(uniform(`${seed}:a`) * 30) };
  });
}

/** Every master watching: known Jedi Knights and Masters at home with no Padawan, canon figures there, and the generated ones. */
export function watchingMasters(s: GameState): MasterCandidate[] {
  const year = yearOf(s);
  const known: MasterCandidate[] = selectNpcs(s)
    .filter((n) => n.status === 'active' && n.factionId === 'jediOrder' && (n.role === 'jediKnight' || n.role === 'jediMaster') && !n.canonId && n.id !== s.ranks.masterId)
    .map((n) => {
      const type = TYPE_OF_ARCHETYPE[n.gen?.archetype ?? ''] ?? 'guardian';
      return { name: n.name, canonId: null, npcId: n.id, type, field: FIELD_BASE[type], temperament: null, species: n.speciesId, age: 40 };
    });
  const canon = canonMasters(s);
  const generated = generatedMasters(s, year);
  const names = new Set<string>();
  return [...known, ...canon, ...generated].filter((m) => (names.has(m.name) ? false : (names.add(m.name), true)));
}

/** How well a master fits the Initiate: the record and traits (60%) and the tournament (40%), within the type; 0..1. */
export function masterScore(s: GameState, m: MasterCandidate, p: Profile | null, lean: number): { score: number; complement: boolean } {
  const held = heldIds(s);
  const complement = m.temperament !== null && held.some((id) => (TEMPERAMENT_COMPLEMENTS[id] ?? []).includes(m.temperament!));
  const record = Math.max(0, 1 - Math.abs(lean - m.field)) * 0.75 + (complement ? 0.25 : 0);
  // A field-heavy master values wins and the free-for-all; a Temple master restraint and composure.
  const tour = p ? (m.field >= 0.5 ? (p.won / Math.max(1, p.bouts)) * 0.6 + (p.ffaStood ? 0.2 : 0) + Math.max(0, p.margin) * 0.2 : p.restraint * 0.5 + p.composure * 0.5) : 0.5;
  return { score: SELECTION_WEIGHTS.record * record + SELECTION_WEIGHTS.tournament * Math.max(0, Math.min(1, tour)), complement };
}

export interface Choosing {
  master: MasterCandidate | null;
  score: number;
  reason: string | null;
  ranked: { name: string; score: number }[];
  rng: RngState;
}

/** The top masters of the Initiate's type each roll to choose, in order; the first who does is the master. */
export function chooseMaster(s: GameState, p: Profile | null, rng: RngState, exclude: ReadonlySet<string> = new Set()): Choosing {
  const type = initiateType(s);
  const lean = fieldLean(s, p);
  const pool = watchingMasters(s).filter((m) => m.type === type && !exclude.has(m.name));
  const all = pool.map((m) => ({ m, ...masterScore(s, m, p, lean) })).sort((a, b) => b.score - a.score || a.m.name.localeCompare(b.m.name));
  // Only masters whose field level suits the Initiate's lean roll (a band), else every master of the type.
  const near = all.filter((x) => Math.abs(x.m.field - lean) <= FIELD_BAND);
  const ranked = near.length ? near : all;
  const yearly = 1 - Math.pow(1 - selectionChance(selectStanding(s)), 12);
  let r = rng;
  for (const c of ranked.slice(0, TOP_MASTERS)) {
    let u: number;
    [u, r] = nextFloat(r);
    const chance = Math.min(1, yearly * (CHOOSE_FIT.min + (CHOOSE_FIT.max - CHOOSE_FIT.min) * c.score));
    if (u < chance) return { master: c.m, score: c.score, reason: reasonLine(s, c.m, p, lean, c.complement), ranked: ranked.map((x) => ({ name: x.m.name, score: x.score })), rng: r };
  }
  return { master: null, score: 0, reason: null, ranked: ranked.map((x) => ({ name: x.m.name, score: x.score })), rng: r };
}

const FIELD_WORDS = (f: number): string => (f >= 0.65 ? 'often in hard field work' : f >= 0.4 ? 'between the Temple and the field' : 'mostly at the Temple');

/** The panel's one line: the deciding factors in words. */
function reasonLine(s: GameState, m: MasterCandidate, p: Profile | null, lean: number, complement: boolean): string {
  const form = FORMS.map((f) => [f, selectLevelExact(s, f)] as const).sort((a, b) => b[1] - a[1])[0]!;
  const parts = [`a ${m.type} like you`, FIELD_WORDS(m.field)];
  const why: string[] = [];
  if (lean >= 0.6 && m.field >= 0.6) why.push('your blade work and boldness');
  else if (lean < 0.4 && m.field < 0.4) why.push('your patience and study');
  else why.push(`your ${form[0] === 'shiiCho' ? 'Shii-Cho' : form[0]}`);
  if (p && p.won / Math.max(1, p.bouts) >= 0.5) why.push('how you fought in the tournament');
  else if (p && p.composure >= 0.65) why.push('your calm in the tournament');
  if (complement) why.push('a steady hand for your temper');
  return `${m.name} (${parts.join(', ')}) chose you for ${why.join(', ')}.`;
}

/** The events that make the chosen master the character's (introduced first when new). */
export function masterEvents(m: MasterCandidate, s: GameState): GameEvent[] {
  if (m.npcId) return [{ type: 'padawanChosen', knightRef: m.npcId }, { type: 'masterSet', npcRef: m.npcId }];
  const age = Math.round(m.canonId ? m.age : ageFromTraining(speciesDef(m.species), m.age));
  const role = /^Master /.test(m.name) ? 'jediMaster' : 'jediKnight';
  void s;
  return [
    { type: 'npcIntroduced', name: m.name, species: m.species, faction: 'jediOrder', role, ageApprox: age, description: `a Jedi ${role === 'jediMaster' ? 'Master' : 'Knight'} (${m.type}, ${FIELD_WORDS(m.field)}) who chose the character at the Apprentice Tournament` },
    { type: 'padawanChosen', knightRef: m.name },
    { type: 'masterSet', npcRef: m.name },
  ];
}

/** Days a year in the 368-day calendar (the tournament's yearly cycle). */
export const YEAR_DAYS = DAYS_PER_YEAR;
