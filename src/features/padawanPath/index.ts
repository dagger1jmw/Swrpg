// The Padawan path feature (m9-padawan-path, D-604 to D-607; m9-padawan-tune, D-608 to D-612; spec padawan-path.md). Jedi only.
// The Gathering (a scheduled clan trip at training age 9-10, the cave, the crystal, the build; before the Ruusan Reformation none:
// the teaching master's crystal and the build are the second Initiate Trial), the yearly Apprentice Tournament played on the duel
// panel (before the Reformation the selection day on the record), the master's choosing, an absent master's early choice and the
// Service Corps encounter. Engine-owned: the narrator tells it and may log a temper moment, never changes it.
import { z } from 'zod';
import { CORPS_APPROACHES, CORPS_ENCOUNTER, EARLY_SELECTION, GATHERING, TEMPER_TRACK, TOURNAMENT, hiltMaterialsFor, preRuusan, type JediType } from '../../data/padawanPath.config';
import { dateFromAbsDay, formatDate, fromAbsSecond } from '../../engine/calendar';
import { CRYSTALS } from '../../data/crystals';
import type { RngState } from '../../engine/rng';
import { profileFromRounds, type RoundStats } from '../../engine/tournamentStats';
import type { GameState } from '../../state/gameState';
import type { FeatureModule, GameEvent, HandleResult } from '../../state/types';
import { selectTrainingAge } from '../character/selectors';
import { selectHasFlag } from '../flags/selectors';
import { isTrainingDay } from '../routines/selectors';
import { selectAtHome, selectHomeBase, selectNpcHere } from '../duty/selectors';
import { selectSettlingIn } from './settling';
import { pronounsForName, selectNpcPronouns } from '../npcs/selectors';
import { CAVE_APPROACHES, TEMPER_KINDS, emptyGathering, emptyPadawanPath, hiltDesignSchema, padawanPathSliceSchema, roundStatsSchema, type Bond, type CaveApproach, type TemperKind, type PadawanPathSlice, type Profile, type TournamentRecord } from './padawanPath';
import {
  buildRoll, caveNudge, creationMasterEvents, creationSithMasterEvents, caveObstacle, chooseCrystal, chooseMaster, corpsEncounterFor, corpsResolve, earlyChoice, gatheringAge, gatheringSite, masterEvents, roundOpponents, runTournament, teachingMaster,
  temperTrack, tournamentDay, tournamentEntrants, type MasterCandidate,
} from './rules';
import { selectGathering, selectMasterMeeting, selectMasterReason, selectSelectionEligible, selectTournamentEligible, selectTournamentOpen, selectTournaments } from './selectors';

type R = HandleResult<PadawanPathSlice>;

const isJediInitiate = (s: GameState): boolean => s.character.path === 'jedi' && s.ranks.rank === 'initiate' && s.ranks.corps === null;
const yearOfDay = (day: number): number => dateFromAbsDay(day).year;

/** The next free day of the routine from a day on (a failed build waits for it). */
function nextFreeDay(s: GameState, from: number): number {
  const per = s.routines.active.daysPerWeek;
  for (let d = from; d < from + 14; d++) if (!isTrainingDay(d, per)) return d;
  return from + 7;
}

/** A temper moment appended (the last 20 kept). */
const withTemper = (slice: PadawanPathSlice, day: number, kind: TemperKind, why: string): PadawanPathSlice => ({ ...slice, temper: [...(slice.temper ?? []), { day, kind, why: why.slice(0, 120) }].slice(-20) });

/**
 * The choosing after a tournament (or on a selection day on the record): the master, the other entrants, the record, the notes.
 * Shared by the code-resolved tournament, the played one's last round and the selection day.
 */
function finishSelection(slice: PadawanPathSlice, s: GameState, o: { year: number; day: number; profile: Profile | null; opponents: string[]; rng: RngState }): { slice: PadawanPathSlice; emit: GameEvent[]; notes: string[]; rng: RngState } {
  const recordOnly = o.profile === null;
  const sNow: GameState = { ...s, meta: { ...s.meta, rngState: o.rng } };
  const c = chooseMaster(sNow, o.profile, o.rng, new Set(), { recordOnly });
  const emit: GameEvent[] = [];
  const taken = new Set<string>();
  if (c.master) {
    emit.push(...masterEvents(c.master, s.character.name, recordOnly ? 'chose {who} from the clan on the record' : undefined));
    taken.add(c.master.name);
  }
  // The other entrants follow the same rules: the next masters take them (recorded; they are not persisted people).
  const others: TournamentRecord['others'] = [];
  let rng = c.rng;
  for (const name of o.opponents) {
    const x = chooseMaster(sNow, null, rng, taken, { k: 1 });
    rng = x.rng;
    if (x.master) {
      taken.add(x.master.name);
      others.push({ entrant: name, master: x.master.name });
    }
  }
  const rec: TournamentRecord = {
    year: o.year,
    day: o.day,
    profile: o.profile,
    opponents: o.opponents,
    chosenBy: c.master?.npcId ?? c.master?.name ?? null,
    master: c.master ? { name: c.master.name, type: c.master.type, field: Math.round(c.master.field * 100) / 100, canonId: c.master.canonId } : null,
    reason: c.reason,
    others,
    kind: recordOnly ? 'record' : 'tournament',
    ...(c.temperNote ? { temperNote: c.temperNote } : {}),
  };
  const p = o.profile;
  const notes = [
    ...(p ? [`the Apprentice Tournament: ${p.won} of ${p.bouts} bouts won${p.ffaStood ? ', stood to the end of the free-for-all' : ''}; ${p.forceUses} Force uses; restraint ${p.restraint.toFixed(2)}, composure ${p.composure.toFixed(2)}`] : ['the selection day: the masters weigh the Initiates on their record (no tournament before the Ruusan Reformation)']),
    c.master ? c.reason! : `no master chose this year${c.temperNote ? ` (${c.temperNote})` : ''}: the next ${recordOnly ? 'selection day' : 'tournament'}, or the Service Corps at 13`,
    ...(c.master ? ['choose your form plan on the sheet'] : []),
  ];
  // The bond (m9-playtest3 item 1, D-652): chosen at the home base, so the master is here and the meeting is at once.
  const bond = c.master ? { bond: newBond(c.master.name, o.day, o.day) } : {};
  return { slice: { ...slice, current: null, tournaments: [...slice.tournaments, rec].slice(-10), ...bond }, emit, notes, rng };
}

/** A new master's bond (m9-playtest3 item 1): met on `metDay` (null: not yet), settling in from the meeting unless a mission is joined. */
const newBond = (master: string, day: number, metDay: number | null, joinMission = false): Bond => ({ master, chosenDay: day, metDay, joinMission, settleFrom: joinMission || metDay === null ? null : metDay });

/** A crystal's real name and where that kind is found (m9-playtest3 item 2): "Relacite (Adegan), an Adegan crystal of ...". */
function crystalWords(id: string, name: string): string {
  const c = CRYSTALS.find((x) => x.id === id);
  // One "crystal" and one pair of brackets (m9-playtest4 item 5: "the Ilum crystal crystal (Ilum's crystal caves (Unknown Regions))").
  const base = `the ${name.replace(/\s+crystals?$/i, '')} crystal`;
  return c ? `${base} (${c.origin.replace(/\s*\(([^)]*)\)/g, ', $1')})` : base;
}

/** The candidate an encounter's Knight or an early master stands for. */
const asCandidate = (k: { name: string; type: string; field: number; species: string; age: number }): MasterCandidate => ({ name: k.name, canonId: null, npcId: null, type: k.type as JediType, field: k.field, temperament: null, species: k.species, age: k.age });

export const padawanPathFeature: FeatureModule<PadawanPathSlice, GameState> = {
  id: 'padawanPath',
  version: 1,
  initialState: () => emptyPadawanPath(),
  emptyState: () => emptyPadawanPath(),
  stateSchema: padawanPathSliceSchema,
  events: {
    /** Engine only, at creation (m9-playtest6 item 2, D-701): a character created as a Padawan gets the master who took them. */
    startMasterPicked: {
      /** exclude: masters refused on an earlier try (m9-npc-force3 item 3): creation passes them over. */
      schema: z.object({ type: z.literal('startMasterPicked'), exclude: z.array(z.string()).max(50).optional() }),
      sources: ['engine'],
      handle: (slice, e, ctx) => {
        // A Sith apprentice gets a stand-in master the same way (m9-adaptation H20).
        const ex = (e['exclude'] as string[] | undefined) ?? [];
        const emit = [...creationMasterEvents(ctx.state, ex), ...creationSithMasterEvents(ctx.state, ex)];
        return emit.length ? { slice, emit } : { slice };
      },
    },
    /** The player meets the cave's obstacle: the trait nudge (existing trait rules), and the crystal chooses. */
    gatheringCaveEntered: {
      schema: z.object({ type: z.literal('gatheringCaveEntered'), approach: z.enum(CAVE_APPROACHES) }),
      sources: ['player'],
      handle: (slice, e, ctx): R => {
        const g = slice.gathering;
        if (g.status !== 'due' || !g.site || !g.obstacle) return { reject: 'the Gathering is not under way' };
        const approach = e['approach'] as CaveApproach;
        const c = chooseCrystal(ctx.state, g.site);
        const grew = g.obstacle.growth === approach;
        // Growing past a temper's obstacle is a calm handling of a trait moment (the temper record, D-610); past pride's, a humble one (D-616).
        const calm = grew && g.obstacle.traitId !== null && TEMPER_TRACK[g.obstacle.traitId] !== undefined;
        const kind: TemperKind = g.obstacle.traitId === 'proud' ? 'humble' : 'calm';
        const base = { ...slice, gathering: { ...g, status: 'crystal' as const, approach, crystalId: c.crystal.id, crystalName: c.name, colour: c.colour } };
        return {
          slice: calm ? withTemper(base, ctx.state.clock.now.day, kind, 'grew past the cave of the Gathering') : base,
          emit: [...caveNudge(g.obstacle, approach), { type: 'flagSet', flag: 'gatheringDone' }],
          notes: [`the Gathering: ${g.obstacle.text}; met by ${approach}${grew ? ' (it grows past it)' : ''}. The crystal chose: ${c.name}, ${c.colour}`],
        };
      },
    },
    /**
     * Engine: before the Ruusan Reformation the first Initiate test passed opens the second, the build (D-611): the teaching master
     * gives the crystal (the Order's source of the date) and the crystal chooses the character among what is offered. A crystal kept
     * from a failed build is used again.
     */
    trialBuildBegun: {
      schema: z.object({ type: z.literal('trialBuildBegun') }),
      sources: ['engine'],
      handle: (slice, _e, ctx): R => {
        const s = ctx.state;
        const g = slice.gathering;
        const teacher = teachingMaster(s);
        const emit: GameEvent[] = teacher.npcId === null && !s.npcs.byId[g.givenBy ?? ''] && !Object.values(s.npcs.byId).some((n) => n.name === teacher.name)
          ? [{ type: 'npcIntroduced', name: teacher.name, species: 'human', faction: 'jediOrder', role: 'jediMaster', ageApprox: 60, description: 'the clan\'s teaching Jedi Master, who gives the Initiates their crystals for the second trial' }]
          : [];
        if (g.crystalId && g.status === 'trialFailed') return { slice: { ...slice, gathering: { ...g, status: 'trialBuild' } }, emit, notes: [`the second test: the lightsaber build again, with ${crystalWords(g.crystalId, g.crystalName ?? g.crystalId)} ${g.givenBy ?? teacher.name} gave (design the hilt on the Rank card)`] };
        const site = gatheringSite(dateFromAbsDay(s.clock.now.day).year).world;
        const c = chooseCrystal(s, site);
        return {
          slice: { ...slice, gathering: { ...g, status: 'trialBuild', site, crystalId: c.crystal.id, crystalName: c.name, colour: c.colour, givenBy: teacher.name } },
          emit,
          notes: [`the first test is behind you; for the second, ${teacher.name} offers the Order's crystals from ${site}, and ${crystalWords(c.crystal.id, c.name)} answers you (${c.colour}). The lightsaber is not built yet: design the hilt and build it on the Rank card, the second test`],
        };
      },
    },
    /** The player's design: the build rolls Force Control (D-614; as the Gathering's build, or as the second Initiate Trial). */
    lightsaberDesigned: {
      schema: z.object({ type: z.literal('lightsaberDesigned'), design: hiltDesignSchema }),
      sources: ['player'],
      handle: (slice, e, ctx): R => {
        const g = slice.gathering;
        const design = hiltDesignSchema.parse(e['design']);
        // Rare materials need rank (m9-overnight 3.5): the Temple's standard training materials for an Initiate or Padawan.
        if (!hiltMaterialsFor(ctx.state.ranks.rank).includes(design.material)) return { reject: `${design.material} is not to hand: a ${ctx.state.ranks.rank} builds from the standard training materials` };
        if (g.status === 'rebuild') return { slice: { ...slice, gathering: { ...g, design } }, notes: [`the new design waits for the rebuild on ${formatDate(g.rebuildDay ?? ctx.state.clock.now.day)}`] };
        if ((g.status !== 'crystal' && g.status !== 'trialBuild') || !g.crystalId) return { reject: 'there is no crystal waiting for a hilt' };
        const b = buildRoll(ctx.state, ctx.state.meta.rngState);
        const card = b.line;
        const added: GameEvent = { type: 'lightsaberAdded', crystalId: g.crystalId, crystalName: g.crystalName ?? g.crystalId, colour: g.colour ?? 'blue', design };
        // The second Initiate Trial (D-611): a failed build is a failed Trials attempt (the crystal is kept for the retake).
        if (g.status === 'trialBuild') {
          if (b.ok) return { slice: { ...slice, gathering: { ...g, design, status: 'built', attempts: g.attempts + 1 } }, rng: b.rng, emit: [added, { type: 'initiateBuildResolved', passed: true }], notes: [`the lightsaber is built (${card}): the second test passed`] };
          return { slice: { ...slice, gathering: { ...g, design, status: 'trialFailed', attempts: g.attempts + 1 } }, rng: b.rng, emit: [{ type: 'initiateBuildResolved', passed: false }], notes: [`the build fails (${card}): the Trials are failed this time; the crystal is kept for the retake`] };
        }
        if (b.ok) return { slice: { ...slice, gathering: { ...g, design, status: 'built', attempts: g.attempts + 1 } }, rng: b.rng, emit: [added], notes: [`the lightsaber is built (${card})`] };
        const day = nextFreeDay(ctx.state, ctx.state.clock.now.day + 1);
        return { slice: { ...slice, gathering: { ...g, design, status: 'rebuild', attempts: g.attempts + 1, rebuildDay: day } }, rng: b.rng, notes: [`the build fails (${card}): the crystal is kept; rebuilt on the next free day, ${formatDate(day)}`] };
      },
    },
    /**
     * The player fights the Apprentice Tournament: two bouts and a free-for-all, played beat by beat on the duel panel (D-608), each
     * round with Resolve to end as the player's option; or, with resolve, all resolved in code at once. Then the masters choose.
     */
    tournamentFought: {
      schema: z.object({ type: z.literal('tournamentFought'), resolve: z.boolean().optional() }),
      sources: ['player'],
      handle: (slice, e, ctx): R => {
        const s = ctx.state;
        if (!selectTournamentOpen(s)) return { reject: 'the Apprentice Tournament is not today (or it is already fought, under way, before the Ruusan Reformation, or not for this character)' };
        const year = dateFromAbsDay(s.clock.now.day).year;
        if (e['resolve'] === true) {
          const t = runTournament(s);
          const f = finishSelection(slice, s, { year, day: s.clock.now.day, profile: t.profile, opponents: t.opponents, rng: t.rng });
          return { slice: f.slice, rng: f.rng, emit: [...t.events, ...f.emit], notes: f.notes };
        }
        if (s.combat.active) return { reject: 'a fight is already in progress' };
        const run = { year, day: s.clock.now.day, age: selectTrainingAge(s) };
        const names = tournamentEntrants(s, year, run.age, run.day).map((o) => o.name);
        const r0 = roundOpponents(s, run, 0);
        return {
          slice: { ...slice, current: { ...run, round: 0, opponents: names, rounds: [] } },
          emit: [{ type: 'tournamentBoutBegun', round: 0, ffa: r0.ffa, opponents: r0.opponents }],
          notes: [`the Apprentice Tournament begins: ${names.join(', ')}; two one-on-one bouts, then the free-for-all`],
        };
      },
    },
    /** Engine: a played round ended (the combat feature's conclusion, D-608): the next round, or the choosing after the third. */
    tournamentRoundEnded: {
      schema: z.object({ type: z.literal('tournamentRoundEnded'), round: z.number().int().min(0).max(2), stats: roundStatsSchema }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        const cur = slice.current;
        if (!cur) return { slice };
        const rounds = [...cur.rounds, e['stats'] as RoundStats];
        const round = Number(e['round']);
        if (round < 2) {
          const next = roundOpponents(ctx.state, cur, round + 1);
          return { slice: { ...slice, current: { ...cur, round: round + 1, rounds } }, emit: [{ type: 'tournamentBoutBegun', round: round + 1, ffa: next.ffa, opponents: next.opponents }], notes: [`round ${round + 1} of the Apprentice Tournament is over; round ${round + 2} begins`] };
        }
        const f = finishSelection(slice, ctx.state, { year: cur.year, day: cur.day, profile: profileFromRounds(rounds), opponents: cur.opponents, rng: ctx.state.meta.rngState });
        return { slice: f.slice, rng: f.rng, emit: f.emit, notes: f.notes };
      },
    },
    /**
     * The narrator logs a temper moment of an Initiate on the ambition or temper track (D-610): a calm handling of a provocation or a
     * trait moment, or an anger outburst; for a Proud Initiate (D-616) a humble moment (accepting correction, losing gracefully) or a
     * gloat (gloating, a taunt). The masters' choosing reads the record; it never changes a trait, stat or skill.
     */
    /** Engine (m9-playtest2 item 6, D-639): a narration told the new master's meeting (it named them); THE MASTER line ends. */
    masterMeetingTold: {
      schema: z.object({ type: z.literal('masterMeetingTold'), npcRef: z.string() }),
      sources: ['engine'],
      handle: (slice, e, ctx) => {
        const b = slice.bond;
        const met = b && b.metDay === null ? { bond: { ...b, metDay: ctx.state.clock.now.day, settleFrom: b.joinMission ? null : ctx.state.clock.now.day } } : {};
        return { slice: { ...slice, masterMet: String(e['npcRef']), ...met } };
      },
    },
    temperShown: {
      schema: z.object({ type: z.literal('temperShown'), kind: z.enum(TEMPER_KINDS), why: z.string().min(1).max(120) }),
      sources: ['ai', 'engine'],
      narrative: (s) => s.character.path === 'jedi' && s.ranks.rank === 'initiate' && temperTrack(s) !== null,
      handle: (slice, e, ctx): R => {
        const t = temperTrack(ctx.state);
        if (!t) return { reject: 'temperShown is for an Initiate who is Ambitious, Hot-headed, Reckless or Proud' };
        const kind = e['kind'] as TemperKind;
        const proud = t.trait === 'proud';
        if (proud !== (kind === 'humble' || kind === 'gloat')) return { reject: proud ? 'the record of a Proud Initiate is humility: send humble or gloat' : 'send calm or outburst (humble and gloat are for a Proud Initiate)' };
        return { slice: withTemper(slice, ctx.state.clock.now.day, kind, String(e['why'])), notes: [`temper on record: ${String(e['kind'])} (${String(e['why'])})`] };
      },
    },
    /** Engine: the Corps chance fired (D-612): a Knight on a mission crosses the character's path at the posting; a crisis tests them. */
    corpsEncounterBegun: {
      schema: z.object({ type: z.literal('corpsEncounterBegun') }),
      sources: ['engine'],
      handle: (slice, _e, ctx): R => {
        const s = ctx.state;
        if (s.ranks.rank !== 'initiate' || !s.ranks.corps) return { reject: 'not in the Service Corps' };
        const c = corpsEncounterFor(s, s.meta.rngState);
        return { slice: { ...slice, corps: c.encounter }, rng: c.rng, notes: [`${c.encounter.knight.name}, a Jedi ${c.encounter.knight.type} ${c.encounter.mission}, crosses your path at the ${s.ranks.corps} Corps posting: ${c.encounter.crisis}. Meet the crisis (the Rank card)`] };
      },
    },
    /** The player meets the Corps crisis (D-612): composure and judgement rolled; the Knight chooses only on growth shown. */
    corpsEncounterMet: {
      schema: z.object({ type: z.literal('corpsEncounterMet'), approach: z.enum(CORPS_APPROACHES) }),
      sources: ['player'],
      handle: (slice, e, ctx): R => {
        const enc = slice.corps;
        if (!enc || enc.status !== 'due') return { reject: 'no Knight is at the posting' };
        const approach = e['approach'] as (typeof CORPS_APPROACHES)[number];
        const r = corpsResolve(ctx.state, approach, ctx.state.meta.rngState);
        const done = { ...enc, approach, status: r.chosen ? ('chosen' as const) : ('passed' as const), outcome: r.line };
        if (!r.chosen) return { slice: { ...slice, corps: done }, rng: r.rng, notes: [`the crisis: ${r.line}. ${enc.knight.name} finishes the mission and moves on; the Corps goes on`] };
        return {
          slice: { ...slice, corps: done, bond: newBond(enc.knight.name, ctx.state.clock.now.day, ctx.state.clock.now.day), tournaments: [...slice.tournaments, { year: dateFromAbsDay(ctx.state.clock.now.day).year, day: ctx.state.clock.now.day, profile: null, opponents: [], chosenBy: enc.knight.name, master: { name: enc.knight.name, type: enc.knight.type, field: Math.round(enc.knight.field * 100) / 100, canonId: null }, reason: `${enc.knight.name} (a ${enc.knight.type} like you, ${enc.mission}) chose you at your Corps posting for the growth you showed in the crisis.`, others: [], kind: 'record' as const }].slice(-10) },
          rng: r.rng,
          emit: masterEvents(asCandidate(enc.knight), ctx.state.character.name, `crossed {who}'s path at a Service Corps posting while ${enc.mission}, and chose them`),
          notes: [`the crisis: ${r.line}. ${enc.knight.name} chooses you as a Padawan`],
        };
      },
    },
  },
  onTimeAdvanced: (slice, step, ctx) => {
    if (!step.endsDay) return { slice };
    const s = ctx.state;
    const day = fromAbsSecond(step.toAbs).day;
    const year = yearOfDay(day);
    const notices: string[] = [];
    let interrupt: string | undefined;
    let next = slice;
    let rng = s.meta.rngState;
    const emit: GameEvent[] = [];
    if (s.character.path === 'jedi') {
      // The Gathering (D-604): scheduled once, at a seeded training age in the window, before the Initiate Trials; none before the
      // Ruusan Reformation (D-611: the teaching master gives the crystal at the second trial).
      let g = next.gathering;
      if (g.status === 'pending' && g.scheduledAge === null) {
        const age = gatheringAge(s);
        g = s.ranks.rank !== 'initiate' || selectTrainingAge(s) > GATHERING.window[1] + 1 ? { ...g, scheduledAge: age, status: 'skipped' } : { ...g, scheduledAge: age };
      }
      if (g.status === 'pending' && isJediInitiate(s) && g.scheduledAge !== null && selectTrainingAge(s) >= g.scheduledAge && !selectHasFlag(s, 'initiateTrialsPassed')) {
        if (preRuusan(year)) g = { ...g, status: 'notHeld' };
        else {
          const site = gatheringSite(year);
          g = { ...g, status: 'due', dueDay: day, site: site.world, invented: site.invented, obstacle: caveObstacle(s) };
          interrupt = 'The Gathering';
          notices.push(`The Gathering: your clan travels to ${site.world}'s crystal caves. Meet the cave on the Rank card.`);
        }
      }
      // A failed build is rebuilt on the free day it waited for, with the design kept.
      if (g.status === 'rebuild' && g.rebuildDay !== null && day >= g.rebuildDay && g.crystalId && g.design) {
        const b = buildRoll(s, rng);
        rng = b.rng;
        if (b.ok) {
          emit.push({ type: 'lightsaberAdded', crystalId: g.crystalId, crystalName: g.crystalName ?? g.crystalId, colour: g.colour ?? 'blue', design: g.design });
          g = { ...g, status: 'built', attempts: g.attempts + 1, rebuildDay: null };
          notices.push('The lightsaber is rebuilt, and holds.');
        } else {
          g = { ...g, attempts: g.attempts + 1, rebuildDay: nextFreeDay(s, day + 1) };
          notices.push(`The rebuild fails again; the crystal is kept for the next free day (${formatDate(g.rebuildDay!)}).`);
        }
      }
      next = g === next.gathering ? next : { ...next, gathering: g };
    }
    // The Apprentice Tournament (D-605), or before the Reformation the selection day on the record (D-611): a notice a week before,
    // and the day itself.
    if (selectTournamentEligible(s)) {
      const tday = tournamentDay(year);
      const pre = preRuusan(year);
      if (next.told.notice !== year && day >= tday - TOURNAMENT.noticeDays && day < tday) {
        next = { ...next, told: { ...next.told, notice: year } };
        notices.push(pre ? `In ${tday - day} days (${formatDate(tday)}) the masters choose their Padawans from the clans, on the record (no tournament before the Ruusan Reformation).` : `The Apprentice Tournament is in ${tday - day} days (${formatDate(tday)}): the watching masters choose their Padawans there.`);
        interrupt ??= pre ? 'The masters choose soon' : 'The Apprentice Tournament draws near';
      } else if (next.told.day !== year && day >= tday && day <= tday + 1) {
        next = { ...next, told: { ...next.told, day: year } };
        if (pre && selectSelectionEligible(s) && !next.tournaments.some((t) => t.year === year)) {
          const f = finishSelection(next, s, { year, day, profile: null, opponents: [], rng });
          next = f.slice;
          rng = f.rng;
          emit.push(...f.emit);
          notices.push(...f.notes);
          // m9-playtest2 item 6 (D-639): the stop says a master has chosen, and who.
          const chosen = f.slice.tournaments.at(-1)?.master?.name;
          interrupt ??= chosen ? `A master has chosen you: ${chosen}` : 'The masters choose: no master this year';
        } else if (!pre) {
          notices.push('The Apprentice Tournament is today: fight it from the Rank card.');
          interrupt ??= 'The Apprentice Tournament';
        }
      }
    }
    // Early selection by an absent master (D-610 a): a monthly check, in every era.
    const monthKey = year * 100 + dateFromAbsDay(day).month;
    if (dateFromAbsDay(day).day === 1 && selectSelectionEligible(s) && next.earlyCheck !== monthKey && !emit.some((x) => x.type === 'padawanChosen')) {
      next = { ...next, earlyCheck: monthKey };
      const early = earlyChoice(s, rng, monthKey);
      if (early) {
        rng = early.rng;
        const m = early.master;
        const free = s.duty?.status === 'home' && !s.duty.posting && !s.duty.off;
        const escort = free && early.daysLeft >= EARLY_SELECTION.escortFromDays;
        const away = m.away ?? 'the field';
        const until = day + early.daysLeft;
        // One destination (m9-playtest3 item 1a, D-652): the code picks the journey or the wait, and the Rank card, the travel choice
        // and the narration all read it from `joining`; no posting or mission runs on top while the master is away.
        const reason = `${m.name} (a ${m.type} like you, away on a mission to ${away}) chose you early: too far ahead to wait another year; your ${temperTrack(s)?.trait === 'proud' ? 'pride' : temperTrack(s)?.track === 'fire' ? 'fire' : 'ambition'} read as a student above the others.`;
        emit.push(...masterEvents(m, s.character.name, `chose {who} early, from a mission on ${away}`, false));
        // The master's location is real state (item 1b): on their mission's world until the Padawan reaches them or they return.
        emit.push({ type: 'npcWhereaboutsSet', npcRef: m.name, world: away, place: null, why: `on a mission on ${away}`, untilDay: until });
        next = {
          ...next,
          joining: { master: m.name, world: away, mode: escort ? 'escort' : 'collect', untilDay: escort ? day : until, sent: false, missionType: early.missionType },
          bond: newBond(m.name, day, null, escort),
          tournaments: [...next.tournaments, { year, day, profile: null, opponents: [], chosenBy: m.name, master: { name: m.name, type: m.type, field: Math.round(m.field * 100) / 100, canonId: null }, reason, others: [], kind: 'record' as const }].slice(-10),
        };
        const pm = pronounsForName(m.name, m.canonId, m.species);
        notices.push(`${reason} ${escort ? `You are sent, escorted, to join ${pm.object} on ${away}.` : `You wait at the Temple; ${pm.subject} collects you at the end of ${pm.possessive} mission (about ${formatDate(until)}).`}`);
        interrupt ??= `A master has chosen you: ${m.name}`;
      }
    }
    // The early choice's joining: the code sends the Padawan (escorted travel to the master's world; the master joins them there,
    // duty's missionArrived), or the master returns at the mission's end and collects them at the home base (D-610 a, item 1).
    const j = next.joining;
    const master = s.ranks.masterId ? s.npcs.byId[s.ranks.masterId] : undefined;
    if (j && s.ranks.rank === 'padawan') {
      if (j.mode === 'escort' && !j.sent && s.ranks.masterId && s.duty?.status === 'home' && !s.duty.posting) {
        emit.push({ type: 'joinMasterSent', world: j.world, missionType: j.missionType ?? 'recon' });
        next = { ...next, joining: { ...j, sent: true } };
        notices.push(`You are sent, escorted, to join ${j.master} on ${j.world}.`);
      } else if (j.mode === 'escort' && j.sent && s.duty?.status === 'home' && master?.whereabouts) {
        // The journey ended without reaching the master (refused or given up): they collect the Padawan at their mission's end instead.
        const until = Math.max(day + 1, master.whereabouts.untilDay ?? day + 30);
        next = { ...next, joining: { ...j, mode: 'collect', untilDay: until }, ...(next.bond ? { bond: { ...next.bond, joinMission: false } } : {}) };
        const pj = selectNpcPronouns(s, j.master);
        notices.push(`The journey to ${j.world} did not reach ${j.master}; ${pj.subject} collects you at the end of ${pj.possessive} mission (about ${formatDate(until)}).`);
      } else if (j.mode === 'collect' && day >= j.untilDay) {
        next = { ...next, joining: null };
        // Back at the home base (item 1b): with the Padawan there, together at once; elsewhere, the master waits at the base.
        const home = selectHomeBase(s);
        const atHome = selectAtHome(s);
        if (master && atHome) emit.push({ type: 'npcJoinedCharacter', npcRef: master.id });
        else if (master && home) emit.push({ type: 'npcWhereaboutsSet', npcRef: master.id, world: home.planet ?? home.name, place: home.name, why: `back at ${home.name} from ${j.world}`, untilDay: null });
        const pr = selectNpcPronouns(s, j.master);
        notices.push(`${j.master} returns from ${j.world} and takes you up as ${pr.possessive} Padawan${atHome ? '' : ` (${pr.subject} waits for you at ${home?.name ?? 'the home base'})`}.`);
        interrupt ??= 'Your master returns';
      } else if (j.mode === 'escort' && j.sent && s.duty?.status === 'home' && !master?.whereabouts) next = { ...next, joining: null };
    }
    // The bond (item 1c, 1d): the first day together is the code's meeting; the settling-in counts from it, or from the end of the
    // master's mission the Padawan joined.
    const bd = next.bond;
    if (bd && master && s.ranks.rank === 'padawan' && master.name === bd.master) {
      const together = selectNpcHere(s, master);
      if (master.whereabouts && together) emit.push({ type: 'npcJoinedCharacter', npcRef: master.id });
      let nb = bd;
      if (nb.metDay === null && together) nb = { ...nb, metDay: day, settleFrom: nb.joinMission ? null : day };
      if (nb.joinMission && nb.metDay !== null && nb.settleFrom === null && s.duty?.status === 'home') nb = { ...nb, settleFrom: day };
      if (nb !== bd) next = { ...next, bond: nb };
    }
    // The Corps encounter: the Knight moves on if the crisis is never met (D-612).
    const enc = next.corps;
    if (enc && enc.status === 'due' && day > enc.day + CORPS_ENCOUNTER.staysDays) {
      next = { ...next, corps: { ...enc, status: 'leftUnmet', outcome: 'the crisis passed without the character; the Knight moved on' } };
      notices.push(`${enc.knight.name} finishes the mission and moves on; the Corps goes on.`);
    }
    if (next === slice && !notices.length && !emit.length) return { slice };
    return { slice: next, rng, ...(notices.length ? { notices } : {}), ...(emit.length ? { emit } : {}), ...(interrupt !== undefined ? { interrupt } : {}) };
  },
  selectors: { gathering: selectGathering, tournaments: selectTournaments },
  promptSection: (s) => {
    const pp = s.padawanPath;
    const g = pp?.gathering;
    const lines: string[] = [];
    if (g?.status === 'due' && g.obstacle) lines.push(`THE GATHERING (the code's; tell it, never change it): the clan is in ${g.site}'s crystal caves. The cave's inner obstacle: ${g.obstacle.text}. The player chooses how to meet it; no crystal yet.`);
    // The crystal note follows the era (D-611): before the Reformation the teaching master gave it, for the second trial.
    // The crystal's real name and source (m9-playtest3 item 2): never another crystal or another world's.
    const crystal = g?.crystalId ? crystalWords(g.crystalId, g.crystalName ?? g.crystalId) : '';
    if (g && g.givenBy && (g.status === 'trialBuild' || g.status === 'trialFailed' || (g.status === 'built' && s.clock.now.day - (pp?.tournaments.at(-1)?.day ?? s.clock.now.day) <= 3))) lines.push(`THE CRYSTAL (the code's; name it exactly so): ${crystal}, ${g.colour}, from the Order's store of crystals once gathered on ${g.site ?? "the Order's worlds"}; ${g.givenBy} offered them to you here in the Temple and this one chose you. You never travelled to ${g.site ?? 'the crystal caves'} for it: before the Ruusan Reformation the teaching master gives the crystals and there is no trek (m9-playtest4 item 3). The build is the second Initiate Trial, a scene of its own (no Gathering before the Ruusan Reformation).${g.status === 'trialBuild' ? ' Not built yet: no lightsaber exists until the build passes.' : g.status === 'trialFailed' ? ' The build failed; the crystal is kept for the retake.' : ' The lightsaber is built.'}`);
    else if (g?.status === 'crystal' || (g?.status === 'built' && g.dueDay !== null && s.clock.now.day - g.dueDay <= 3)) lines.push(`THE CRYSTAL (the code's; name it exactly so): ${crystal}, ${g.colour}, from ${g.site ?? 'the caves'}; it chose you.${g.status === 'built' ? ' The lightsaber is built.' : ' The hilt is not built yet.'}`);
    const cur = pp?.current;
    if (cur) lines.push(`THE APPRENTICE TOURNAMENT (the code's): round ${cur.round + 1} of 3 (${cur.round === 2 ? 'the free-for-all' : 'one-on-one'}) against ${cur.round === 2 ? cur.opponents.join(', ') : cur.opponents[cur.round]}; the masters watch. Tell the bouts as the duel engine resolves them.`);
    const enc = pp?.corps;
    if (enc?.status === 'due') lines.push(`THE CORPS ENCOUNTER (the code's; play it, never decide it): ${enc.knight.name}, a Jedi ${enc.knight.type} ${enc.mission}, is at the character's Service Corps posting when ${enc.crisis}. The player meets the crisis (steady, bold or wait); the code decides whether the Knight chooses them.`);
    const j = pp?.joining;
    const away = s.ranks.masterId ? s.npcs.byId[s.ranks.masterId]?.whereabouts : undefined;
    if (j && s.ranks.rank === 'padawan' && away) lines.push(`THE ABSENT MASTER (the code's; never change it): ${j.master} chose you early from a mission on ${j.world} and is there now, not with you; you have not met yet. ${j.mode === 'escort' ? `You are sent, escorted, to join ${selectNpcPronouns(s, j.master).object} on ${j.world}; ${j.master} appears only when you arrive there.` : `You wait at the home base; ${selectNpcPronouns(s, j.master).subject} collects you at the end of ${selectNpcPronouns(s, j.master).possessive} mission (about ${formatDate(j.untilDay)}). Never narrate ${j.master} present before then.`}`);
    else if (s.ranks.rank === 'padawan' && away && s.ranks.masterId) lines.push(`YOUR MASTER (the code's): ${s.npcs.byId[s.ranks.masterId]!.name} is ${away.why}, not with you; never narrate ${selectNpcPronouns(s, s.ranks.masterId).object} present.`);
    // m9-playtest2 item 6 (D-639): a fixed line until a narration tells the meeting (the master named), then the reason for the month.
    const meeting = selectMasterMeeting(s);
    const reason = selectMasterReason(s);
    if (meeting) lines.push(`THE MASTER (the code's scene; tell it first, before anything else, and never change who): ${meeting.line}`);
    else if (reason) lines.push(`THE MASTER (the code's; the meeting is told, never change who): ${reason}`);
    const settling = selectSettlingIn(s);
    if (settling && !away && s.duty?.status === 'home') lines.push(`SETTLING IN (the code's): ${settling}; no mission, posting or departure comes before then.`);
    const track = temperTrack(s);
    if (track && s.ranks.rank === 'initiate' && s.character.path === 'jedi')
      lines.push(track.trait === 'proud'
        ? 'PRIDE (the masters watch a Proud Initiate for humility): send temperShown humble when the scene shows the character losing gracefully or accepting correction, gloat when they gloat over a win or taunt someone.'
        : 'TEMPER (the masters watch an Initiate on the ambition or temper track): send temperShown (calm or outburst) when the scene shows the character handling a provocation calmly or losing their temper.');
    return lines.length ? lines.join('\n') : null;
  },
};

export const emptyGatheringState = emptyGathering;
