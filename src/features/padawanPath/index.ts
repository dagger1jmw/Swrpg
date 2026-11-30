// The Padawan path feature (m9-padawan-path; spec padawan-path.md; D-604 to D-607). Jedi only. The Gathering (a scheduled clan
// trip at training age 9-10, the cave, the crystal, the build), the yearly Apprentice Tournament, and the master's choosing that
// replaces the monthly selection roll for the tournament's entrants. Engine-owned: the narrator tells it, never changes it.
import { z } from 'zod';
import { GATHERING, TOURNAMENT } from '../../data/padawanPath.config';
import { dateFromAbsDay, formatDate, fromAbsSecond } from '../../engine/calendar';
import type { GameState } from '../../state/gameState';
import type { FeatureModule, GameEvent, HandleResult } from '../../state/types';
import { selectTrainingAge } from '../character/selectors';
import { selectHasFlag } from '../flags/selectors';
import { isTrainingDay } from '../routines/selectors';
import { CAVE_APPROACHES, emptyGathering, emptyPadawanPath, hiltDesignSchema, padawanPathSliceSchema, type CaveApproach, type PadawanPathSlice, type TournamentRecord } from './padawanPath';
import { buildRoll, caveNudge, caveObstacle, chooseCrystal, chooseMaster, gatheringAge, gatheringSite, masterEvents, runTournament, tournamentDay } from './rules';
import { selectGathering, selectMasterReason, selectTournamentEligible, selectTournamentOpen, selectTournaments } from './selectors';

type R = HandleResult<PadawanPathSlice>;

const isJediInitiate = (s: GameState): boolean => s.character.path === 'jedi' && s.ranks.rank === 'initiate' && s.ranks.corps === null;

/** The next free day of the routine from a day on (a failed build waits for it). */
function nextFreeDay(s: GameState, from: number): number {
  const per = s.routines.active.daysPerWeek;
  for (let d = from; d < from + 14; d++) if (!isTrainingDay(d, per)) return d;
  return from + 7;
}

export const padawanPathFeature: FeatureModule<PadawanPathSlice, GameState> = {
  id: 'padawanPath',
  version: 1,
  initialState: () => emptyPadawanPath(),
  emptyState: () => emptyPadawanPath(),
  stateSchema: padawanPathSliceSchema,
  events: {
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
        return {
          slice: { ...slice, gathering: { ...g, status: 'crystal', approach, crystalId: c.crystal.id, crystalName: c.name, colour: c.colour } },
          emit: [...caveNudge(g.obstacle, approach), { type: 'flagSet', flag: 'gatheringDone' }],
          notes: [`the Gathering: ${g.obstacle.text}; met by ${approach}${grew ? ' (it grows past it)' : ''}. The crystal chose: ${c.name}, ${c.colour}`],
        };
      },
    },
    /** The player's design: the build rolls Repair and Force Control; a failure keeps the crystal and waits for the next free day. */
    lightsaberDesigned: {
      schema: z.object({ type: z.literal('lightsaberDesigned'), design: hiltDesignSchema }),
      sources: ['player'],
      handle: (slice, e, ctx): R => {
        const g = slice.gathering;
        const design = hiltDesignSchema.parse(e['design']);
        if (g.status === 'rebuild') return { slice: { ...slice, gathering: { ...g, design } }, notes: [`the new design waits for the rebuild on ${formatDate(g.rebuildDay ?? ctx.state.clock.now.day)}`] };
        if (g.status !== 'crystal' || !g.crystalId) return { reject: 'there is no crystal waiting for a hilt' };
        const b = buildRoll(ctx.state, ctx.state.meta.rngState);
        const card = b.cards.map((c) => `${c.label} ${c.total.toFixed(1)} vs DC ${c.dc} ${c.success ? 'pass' : 'fail'}`).join('; ');
        if (b.ok) return { slice: { ...slice, gathering: { ...g, design, status: 'built', attempts: g.attempts + 1 } }, rng: b.rng, emit: [{ type: 'lightsaberAdded', crystalId: g.crystalId, crystalName: g.crystalName ?? g.crystalId, colour: g.colour ?? 'blue', design }], notes: [`the lightsaber is built (${card})`] };
        const day = nextFreeDay(ctx.state, ctx.state.clock.now.day + 1);
        return { slice: { ...slice, gathering: { ...g, design, status: 'rebuild', attempts: g.attempts + 1, rebuildDay: day } }, rng: b.rng, notes: [`the build fails (${card}): the crystal is kept; rebuilt on the next free day, ${formatDate(day)}`] };
      },
    },
    /** The player fights the Apprentice Tournament: two bouts and a free-for-all, then the watching masters choose. */
    tournamentFought: {
      schema: z.object({ type: z.literal('tournamentFought') }),
      sources: ['player'],
      handle: (slice, _e, ctx): R => {
        const s = ctx.state;
        if (!selectTournamentOpen(s)) return { reject: 'the Apprentice Tournament is not today (or it is already fought, or not for this character)' };
        const year = dateFromAbsDay(s.clock.now.day).year;
        const t = runTournament(s);
        const sAfter: GameState = { ...s, meta: { ...s.meta, rngState: t.rng } };
        const c = chooseMaster(sAfter, t.profile, t.rng);
        const emit: GameEvent[] = [...t.events];
        const taken = new Set<string>();
        if (c.master) {
          emit.push(...masterEvents(c.master, s));
          taken.add(c.master.name);
        }
        // The other entrants follow the same rules: the next masters take them (recorded; they are not persisted people).
        const others: TournamentRecord['others'] = [];
        let rng = c.rng;
        for (const name of t.opponents) {
          const o = chooseMaster(sAfter, null, rng, taken);
          rng = o.rng;
          if (o.master) {
            taken.add(o.master.name);
            others.push({ entrant: name, master: o.master.name });
          }
        }
        const rec: TournamentRecord = {
          year,
          day: s.clock.now.day,
          profile: t.profile,
          opponents: t.opponents,
          chosenBy: c.master?.npcId ?? c.master?.name ?? null,
          master: c.master ? { name: c.master.name, type: c.master.type, field: Math.round(c.master.field * 100) / 100, canonId: c.master.canonId } : null,
          reason: c.reason,
          others,
        };
        const p = t.profile;
        return {
          slice: { ...slice, tournaments: [...slice.tournaments, rec].slice(-10) },
          rng,
          emit,
          notes: [
            `the Apprentice Tournament: ${p.won} of ${p.bouts} bouts won${p.ffaStood ? ', stood to the end of the free-for-all' : ''}; ${p.forceUses} Force uses; restraint ${p.restraint.toFixed(2)}, composure ${p.composure.toFixed(2)}`,
            c.master ? c.reason! : 'no master chose this year: the next tournament, or the Service Corps at 13',
            ...(c.master ? ['choose your form plan on the sheet'] : []),
          ],
        };
      },
    },
  },
  onTimeAdvanced: (slice, step, ctx) => {
    if (!step.endsDay) return { slice };
    const s = ctx.state;
    const day = fromAbsSecond(step.toAbs).day;
    const notices: string[] = [];
    let interrupt: string | undefined;
    let next = slice;
    let rng = s.meta.rngState;
    const emit: GameEvent[] = [];
    // The Gathering (D-604): scheduled once, at a seeded training age in the window, before the Initiate Trials.
    if (s.character.path === 'jedi') {
      let g = next.gathering;
      if (g.status === 'pending' && g.scheduledAge === null) {
        const age = gatheringAge(s);
        g = s.ranks.rank !== 'initiate' || selectTrainingAge(s) > GATHERING.window[1] + 1 ? { ...g, scheduledAge: age, status: 'skipped' } : { ...g, scheduledAge: age };
      }
      if (g.status === 'pending' && isJediInitiate(s) && g.scheduledAge !== null && selectTrainingAge(s) >= g.scheduledAge && !selectHasFlag(s, 'initiateTrialsPassed')) {
        const site = gatheringSite(dateFromAbsDay(day).year);
        g = { ...g, status: 'due', dueDay: day, site: site.world, invented: site.invented, obstacle: caveObstacle(s) };
        interrupt = 'The Gathering';
        notices.push(`The Gathering: your clan travels to ${site.world}'s crystal caves. Meet the cave on the Rank card${site.invented ? ' (no Gathering is attested for this era: invented, after the later rite)' : ''}.`);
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
    // The Apprentice Tournament (D-605): a notice and a stop a week before, and on the day.
    if (selectTournamentEligible(s)) {
      const year = dateFromAbsDay(day).year;
      const tday = tournamentDay(year);
      if (next.told.notice !== year && day >= tday - TOURNAMENT.noticeDays && day < tday) {
        next = { ...next, told: { ...next.told, notice: year } };
        notices.push(`The Apprentice Tournament is in ${tday - day} days (${formatDate(tday)}): the watching masters choose their Padawans there.`);
        interrupt ??= 'The Apprentice Tournament draws near';
      } else if (next.told.day !== year && day >= tday && day <= tday + 1) {
        next = { ...next, told: { ...next.told, day: year } };
        notices.push('The Apprentice Tournament is today: fight it from the Rank card.');
        interrupt ??= 'The Apprentice Tournament';
      }
    }
    if (next === slice && !notices.length && !emit.length) return { slice };
    return { slice: next, rng, ...(notices.length ? { notices } : {}), ...(emit.length ? { emit } : {}), ...(interrupt !== undefined ? { interrupt } : {}) };
  },
  selectors: { gathering: selectGathering, tournaments: selectTournaments },
  promptSection: (s) => {
    const g = s.padawanPath?.gathering;
    const lines: string[] = [];
    if (g?.status === 'due' && g.obstacle) lines.push(`THE GATHERING (the code's; tell it, never change it): the clan is in ${g.site}'s crystal caves. The cave's inner obstacle: ${g.obstacle.text}. The player chooses how to meet it; no crystal yet.`);
    if (g?.status === 'crystal' || (g?.status === 'built' && g.dueDay !== null && s.clock.now.day - g.dueDay <= 3)) lines.push(`THE CRYSTAL (the code's): ${g.crystalName}, ${g.colour}; it chose the character.${g.status === 'built' ? ' The lightsaber is built.' : ' The hilt is not built yet.'}`);
    const reason = selectMasterReason(s);
    if (reason) lines.push(`THE MASTER (the code's; play the meeting, never change who): ${reason}`);
    return lines.length ? lines.join('\n') : null;
  },
};

export const emptyGatheringState = emptyGathering;
