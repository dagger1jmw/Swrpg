// Duty, missions, postings and home days (Jared, 26-27 Nov 2026; opt-2 D, m9-missions B; spec/duty.md, spec/missions.md). The
// status (on a mission or at home), the mission record and its stages, postings and leave are the code's: the day hook rolls the
// daily assignment while at home, posts the character in a total war, sends them on leave, and ends a mission when they are back
// at base; the turn (turn/missionTurn.ts) decides the stages. The narrator only tells it, and may propose a mission the story
// suggests (missionProposed), which the code checks.
import { z } from 'zod';
import { DUTY_LOG_MAX } from '../../data/duty.config';
import { AWOL, COMPLICATION_STAGES, LEAD_STAGE, LEADS, MISSION_HISTORY_MAX, MISSION_STANDING, MISSION_TYPES, MISSION_TYPE_IDS, POSTING, STAGE_RULES } from '../../data/missions.config';
import { PLANETS } from '../../data/galaxyMap';
import { dateFromAbsDay, fromAbsSecond } from '../../engine/calendar';
import { nextFloat } from '../../engine/rng';
import type { GameState } from '../../state/gameState';
import type { FeatureModule, GameEvent, InitCtx } from '../../state/types';
import { selectWounds } from '../health/selectors';
import { selectNpcLevels as selectNpcLevelsFor } from '../npcs/selectors';
import { FORM_IDS } from '../../data/skills';
import { resolveLocationRef, selectLocationChain } from '../locations/selectors';
import { dutySliceSchema, emptyPadawanWork, emptyRecord, missionCommandSchema, missionSchema, postingSchema, type DutySlice, type Mission, type MissionCommand } from './duty';
import { aloneStanding, lendTest, selectTrust, soloTest, workRecorded, type WorkKind } from './padawanSolo';
import { MASTER_NAMES } from '../../data/padawanPath.config';
import { SOLO } from '../../data/padawanSolo.config';
import { DETACH, TRUST } from '../../data/padawanSolo.config';
import type { RngState } from '../../engine/rng';
const SITH_CALL_STANDING = TRUST.sithCallStanding;
import { selectJediCommandLine, selectYoungPadawan } from '../battles/selectors';
import { selectAtHome, selectAtPlace, selectCurrentWorld, selectHomeBase } from './home';
import { buildMission, fitWorldToType, worldOpen, frontRunning, migrateDutyV2, missionBase, pickMissionType, pickWorld, postingEligible, postingFor, stageFromDef, stageNeedsPlayer } from './missions';
import { allHandsNow, injuryBlock, missionChance, missionMedian, missionRoll } from './rules';
import { selectSettlingIn } from '../padawanPath/selectors';
import { selectOpenThreads } from '../threads/selectors';
import { offDutyFrom, selectDutyLine, selectDutyPromptLine, selectFitnessLine, selectHomeDayLine, selectMissionPromptLine, selectPostingPromptLine, selectRankRuleLine } from './selectors';

type R = { slice: DutySlice; notes?: string[]; emit?: GameEvent[] } | { reject: string };

const initial = (day: number): DutySlice => ({ status: 'home', since: day, mission: null, homeDay: null, resume: null, home: null, log: [], posting: null, leave: null, record: emptyRecord(), history: [], seq: 0, proposalDay: null, proposal: null });
const logged = (slice: DutySlice, day: number, what: string): DutySlice['log'] => [...slice.log, { day, what: what.slice(0, 160) }].slice(-DUTY_LOG_MAX);
const PART: Readonly<Record<string, string>> = { torso: 'torso', head: 'head', leftArm: 'left arm', rightArm: 'right arm', leftLeg: 'left leg', rightLeg: 'right leg', leftHand: 'left hand', rightHand: 'right hand' };
const short = (m: Mission): string => m.title.replace(/^Mission: /, '');
const yearOfDay = (day: number): number => dateFromAbsDay(day).year;

/** Whether a mission roll or a posting can come at all today: alive, not dying, not held, not in a fight or a battle. */
function canBeAssigned(s: GameState): boolean {
  return s.health.death === null && s.world.captivity === null && s.battles.active === null && s.battles.ground === null && s.combat.active === null;
}

/** A mission's end in the record and the history (B9): counts, standing, the history line. */
function recorded(slice: DutySlice, m: Mission, outcome: string, day: number, chained = false): Pick<DutySlice, 'record' | 'history'> {
  const r = slice.record;
  // Work done alone grows standing more (m9-padawan-solo, D-739): a solo mission done without calling the master in.
  const alone = outcome === 'success' && m.work?.kind === 'solo' && !m.work.calledIn ? aloneStanding('solo') : 0;
  const delta = (outcome === 'success' ? MISSION_STANDING.success : outcome === 'failure' ? MISSION_STANDING.failure : MISSION_STANDING.cutShort) + alone;
  const record = {
    missions: r.missions + 1,
    successes: r.successes + (outcome === 'success' ? 1 : 0),
    failures: r.failures + (outcome === 'failure' ? 1 : 0),
    cutShort: r.cutShort + (outcome === 'cutShort' ? 1 : 0),
    chains: r.chains + (chained ? 1 : 0),
    standing: Math.max(MISSION_STANDING.min, Math.min(MISSION_STANDING.max, r.standing + delta)),
  };
  const history = [...slice.history, { id: m.id, type: m.type, title: m.title, world: m.targetWorld, outcome, startDay: m.assignedDay, endDay: day }].slice(-MISSION_HISTORY_MAX);
  return { record, history };
}

/**
 * The mission's story thread closed with the mission (m9-playtest5 item 13: a finished mission's thread stayed open, so the skip offered
 * "Skip ahead: Mission: ..." and rolled "the situation around" it): resolved on a success, failed otherwise. The code owns a mission's
 * thread as it owns the mission (an amendment to "code never resolves a thread").
 */
function missionThreadClosed(s: GameState, title: string, outcome: string, note: string): GameEvent[] {
  const open = selectOpenThreads(s).filter((t) => t.title === title);
  // The thread says what the Mission card says (m9-playtest8 item 8): a mission cut short is cut short on its thread too.
  return open.map((t) => ({ type: 'missionThreadClosed', threadRef: t.id, outcome: outcome === 'success' ? 'resolved' : outcome === 'cutShort' ? 'cutShort' : 'failed', note: note.slice(0, 200) }));
}

/**
 * A Padawan's own mission ended (m9-padawan-solo, D-739): a solo mission or a detachment goes on the record (alone, assisted or failed;
 * a capture and a serious failure on top); a detachment leaves the lead's form familiar and the lead on People. Cut short: nothing.
 */
function missionWork(slice: DutySlice, s: GameState, m: Mission, outcome: string, day: number): { work?: DutySlice['padawanWork']; emit: GameEvent[]; notes: string[] } {
  if (!m.work || outcome === 'cutShort') return { emit: [], notes: [] };
  const kind: WorkKind = m.work.kind;
  const captured = s.world.captivity !== null;
  const how = outcome === 'success' ? (m.work.calledIn ? 'assisted' : 'alone') : 'failed';
  let work = workRecorded(slice.padawanWork, kind, how, day, { captured, serious: outcome === 'failure' && captured });
  const emit: GameEvent[] = [];
  const notes = [`${kind === 'solo' ? 'solo mission' : 'detachment'} on the record: ${how}${captured ? ' (captured)' : ''}`];
  const lead = m.work.leadId ? s.npcs.byId[m.work.leadId] : undefined;
  if (kind === 'detached' && lead) {
    work = { ...work, lentTo: [...work.lentTo.filter((x) => x !== lead.name), lead.name].slice(-12) };
    const form = leadForm(s, lead.id);
    if (form) emit.push({ type: 'familiarityRecorded', npcRef: lead.id, knowsYou: {}, youKnow: { [form]: DETACH.familiarity } });
  }
  if (how === 'failed' && captured) notes.push('a serious failure: your master summons you back to the Temple when you are free');
  return { work, emit, notes };
}

/** The lead's best form (a detachment makes it familiar), or null. */
function leadForm(s: GameState, id: string): string | null {
  const lv = s.npcs.byId[id]?.gen ? Object.entries(selectNpcLevelsFor(s, id)).filter(([k]) => FORM_IDS.includes(k) && k !== 'jarKai').sort((a, b) => b[1] - a[1])[0] : undefined;
  return lv && lv[1] > 0 ? lv[0] : null;
}

/** A stage's world (a travel stage) or the mission's target: where the stage is decided. */
const withStage = (m: Mission, i: number, patch: Partial<Mission['stages'][number]>): Mission => ({ ...m, stages: m.stages.map((st, j) => (j === i ? { ...st, ...patch } : st)) });

/**
 * The mission after its current stage is done: the next stage active, or the work done and the way home. The outcome follows the
 * stages (m9-playtest6 item 4: a battle lost on Alderaan, then "Mission done", standing +3): success only when no stage failed; a
 * stage closed as failed (a battle lost or abandoned) with a later stage done is cut short.
 */
function advanced(m: Mission): Mission {
  const done = withStage(m, m.current, { status: 'done', fightId: null, battleFrom: null });
  const next = m.current + 1;
  if (next >= done.stages.length) return { ...done, outcome: done.stages.some((st) => st.status === 'failed') ? 'cutShort' : 'success', phase: 'return' };
  return withStage({ ...done, current: next }, next, { status: 'active' });
}

/**
 * The master's own mission the escorted Padawan joins on arrival (m9-playtest3 item 1d): its type on the journey's world, on site, the
 * stages the master has done marked done, the master in the party; the journey's id, base, thread and assignment day kept.
 */
function joinedMission(s: GameState, m: Mission, masterId: string): Mission {
  const type = MISSION_TYPES[m.joins!.type] ?? MISSION_TYPES['recon']!;
  const { mission } = buildMission(s, { type, world: m.targetWorld, base: m.base, id: m.id, threadTitle: m.threadTitle, here: m.targetWorld }, s.meta.rngState);
  const done = Math.min(m.joins!.done, mission.stages.length - 1);
  const stages = mission.stages.map((st, i) => ({ ...st, status: i < done ? ('done' as const) : i === done ? ('active' as const) : ('pending' as const), progress: i < done ? st.need : 0 }));
  const { joins: _j, ...rest } = m;
  return { ...rest, type: type.id, title: `${mission.title} (with your master)`.slice(0, 80), objective: mission.objective, stages, current: done, phase: 'onSite', leftHome: true, deadlineDay: null, party: { ...m.party, masterId }, ...(mission.role ? { role: mission.role } : {}) };
}

/**
 * A Padawan's assignment shaped by the master's trust (m9-padawan-solo, D-739): a granted request first (a mission of their own, of a
 * type they can take alone; lent to the named Jedi), else a true solo mission at SOLO.chance when every test holds, else a detachment
 * to another Jedi at DETACH.chance when the master agrees. Otherwise the master's own mission, unchanged.
 */
function shapeForPadawan(s: GameState, m: Mission, rng0: RngState, base: { name: string; planet: string | null }): { mission: Mission; emit: GameEvent[]; rng: RngState; how: string | null } {
  let rng = rng0;
  const trust = selectTrust(s);
  if (!trust || m.party.masterId !== trust.masterId || m.joins) return { mission: m, emit: [], rng, how: null };
  const w = s.duty.padawanWork;
  const req = w?.request ?? null;
  const solo = (x: Mission): Mission => ({ ...x, title: `${x.title} (your own)`.slice(0, 80), party: { ...x.party, masterId: null }, work: { kind: 'solo', masterId: trust.masterId, leadId: null, calledIn: false } });
  if (req?.kind === 'solo') {
    if (soloTest(s, m).ok) return { mission: solo(m), emit: [], rng, how: 'a mission of your own (granted)' };
    // A type the Padawan can take alone, on the same world (the request was granted on trust; the type comes from the ability).
    for (const t of SOLO.types) {
      const b = buildMission(s, { type: MISSION_TYPES[t]!, world: m.targetWorld, base, id: m.id, here: null }, rng);
      if (soloTest(s, b.mission).ok) return { mission: solo(b.mission), emit: [], rng: b.rng, how: 'a mission of your own (granted)' };
    }
    return { mission: m, emit: [], rng, how: null };
  }
  let u: number;
  [u, rng] = nextFloat(rng);
  if (!req && u < SOLO.chance && soloTest(s, m).ok) return { mission: solo(m), emit: [], rng, how: 'a mission of your own' };
  [u, rng] = nextFloat(rng);
  if ((req?.kind === 'lend' || u < DETACH.chance) && lendTest(s).ok) {
    const lead = pickLead(s, trust.masterId, req?.npcId ?? null, rng);
    rng = lead.rng;
    if (lead.name) {
      const work = { kind: 'detached' as const, masterId: trust.masterId, leadId: lead.id, leadName: lead.name, calledIn: false };
      return { mission: { ...m, title: `${m.title} (with ${lead.name})`.slice(0, 80), party: { ...m.party, masterId: lead.id }, work }, emit: lead.introduce, rng, how: `lent to ${lead.name}` };
    }
  }
  return { mission: m, emit: [], rng, how: null };
}

/** The Jedi a Padawan is lent to: the one asked for, else a known Knight or Master of the side (half the time), else a new one (Jedi only). */
function pickLead(s: GameState, masterId: string, wanted: string | null, rng0: RngState): { id: string | null; name: string | null; introduce: GameEvent[]; rng: RngState } {
  let rng = rng0;
  const master = s.npcs.byId[masterId];
  const sith = s.character.path === 'sith';
  const roles = sith ? ['sithLord'] : ['jediKnight', 'jediMaster'];
  const ok = (n: GameState['npcs']['byId'][string]): boolean => n.status === 'active' && n.id !== masterId && roles.includes(n.role) && !n.whereabouts && (!master || n.factionId === master.factionId);
  const w = wanted ? s.npcs.byId[wanted] : undefined;
  if (w && ok(w)) return { id: w.id, name: w.name, introduce: [], rng };
  const known = Object.values(s.npcs.byId).filter(ok);
  let u: number;
  [u, rng] = nextFloat(rng);
  if (known.length && (u < 0.5 || sith)) {
    [u, rng] = nextFloat(rng);
    const k = known[Math.min(known.length - 1, Math.floor(u * known.length))]!;
    return { id: k.id, name: k.name, introduce: [], rng };
  }
  if (sith) return { id: null, name: null, introduce: [], rng };
  const used = new Set(Object.values(s.npcs.byId).map((n) => n.name));
  const free = MASTER_NAMES.filter((n) => !used.has(n));
  if (!free.length) return { id: null, name: null, introduce: [], rng };
  [u, rng] = nextFloat(rng);
  const name = free[Math.min(free.length - 1, Math.floor(u * free.length))]!;
  const role = /^Master /.test(name) ? 'jediMaster' : 'jediKnight';
  [u, rng] = nextFloat(rng);
  const age = Math.round((role === 'jediMaster' ? 45 : 30) + u * 20);
  return { id: null, name, introduce: [{ type: 'npcIntroduced', name, species: 'human', faction: master?.factionId ?? 'jediOrder', role, ageApprox: age, description: `a Jedi ${role === 'jediMaster' ? 'Master' : 'Knight'} who asked for a Padawan's help on a mission` }], rng };
}

export const dutyFeature: FeatureModule<DutySlice, GameState> = {
  id: 'duty',
  version: 2,
  initialState: (ctx: InitCtx) => initial(ctx.start.day),
  // A save from before duty: at home since its own day.
  emptyState: (raw) => initial(((raw['clock'] ?? {}) as { now?: { day?: number } }).now?.day ?? 0),
  stateSchema: dutySliceSchema,
  // v2 (m9-missions B12): the mission record, postings, leave and the record of missions; an opt-2 mission becomes a record.
  migrations: { 2: (old, raw) => migrateDutyV2(old as Record<string, unknown>, raw) },
  events: {
    /** Engine only: a mission the code built (the daily roll, an accepted proposal, a dev command). The narrator never assigns one. */
    missionAssigned: {
      schema: z.object({ type: z.literal('missionAssigned'), mission: missionSchema }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        if (slice.status === 'mission') return { reject: 'already on a mission' };
        const day = ctx.state.clock.now.day;
        let m = e['mission'] as Mission;
        // A lead introduced with the assignment (D-739) is found by name.
        if (m.work?.kind === 'detached' && !m.work.leadId && m.work.leadName) {
          const lead = Object.values(ctx.state.npcs.byId).find((n) => n.name === m.work!.leadName);
          if (!lead) return { reject: `the lead ${m.work.leadName} is not known` };
          m = { ...m, work: { ...m.work, leadId: lead.id }, party: { ...m.party, masterId: lead.id } };
        }
        // A request the master granted is used by the assignment it shaped (m9-padawan-solo, D-739).
        const pw = slice.padawanWork && m.work && slice.padawanWork.request ? { padawanWork: { ...slice.padawanWork, request: null } } : {};
        const how = m.work?.kind === 'solo' ? ' (a mission of your own)' : m.work?.kind === 'detached' ? ' (lent to another Jedi)' : '';
        return { slice: { ...slice, ...pw, status: 'mission', since: day, mission: m, seq: slice.seq + 1, proposal: null, log: logged(slice, day, `assigned: ${short(m)}${how}`) }, notes: [`mission assigned: ${short(m)}${how}`] };
      },
    },
    /** Engine only: the character has reached the target world (outbound) or a travel stage's world (B4). */
    missionArrived: {
      schema: z.object({ type: z.literal('missionArrived'), where: z.enum(['target', 'stage']) }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        const m = slice.mission;
        if (slice.status !== 'mission' || !m) return { reject: 'not on a mission' };
        const day = ctx.state.clock.now.day;
        if (e['where'] === 'target') {
          if (m.phase !== 'outbound') return { reject: 'not on the way out' };
          // The master who chose the character from afar is here (m9-playtest3 item 1d): the journey becomes the master's own mission,
          // its remaining stages worked at the master's side; the master is with the character from now on.
          const masterId = ctx.state.ranks.masterId;
          if (m.joins && masterId) {
            const joined = joinedMission(ctx.state, m, masterId);
            const who = ctx.state.npcs.byId[masterId]?.name ?? 'your master';
            return {
              slice: { ...slice, mission: joined, log: logged(slice, day, `arrived at ${m.targetWorld}: joined ${who}`) },
              emit: [{ type: 'npcJoinedCharacter', npcRef: masterId }],
              notes: [`arrived at ${m.targetWorld}: ${who} is here; you join the work at their side (${joined.stages[joined.current]?.label ?? ''})`],
            };
          }
          const next = withStage({ ...m, phase: 'onSite', leftHome: true }, m.current, { status: 'active' });
          return { slice: { ...slice, mission: next, log: logged(slice, day, `arrived at ${m.targetWorld}`) }, notes: [`arrived at ${m.targetWorld}: ${next.stages[next.current]?.label ?? ''}`] };
        }
        const st = m.stages[m.current];
        if (m.phase !== 'onSite' || st?.kind !== 'travel') return { reject: 'no travel stage now' };
        const next = advanced({ ...m, leftHome: true });
        return { slice: { ...slice, mission: next, log: logged(slice, day, `${st.label}: reached ${st.world ?? 'the next world'}`) }, notes: [`${st.label}: done`] };
      },
    },
    /** Engine only (m9-release A11): the trip out to the target begins; a long trip no longer reads as never setting out. */
    missionSetOut: {
      schema: z.object({ type: z.literal('missionSetOut') }),
      sources: ['engine'],
      handle: (slice): R => {
        const m = slice.mission;
        if (slice.status !== 'mission' || !m || m.phase !== 'outbound') return { reject: 'no mission to set out for' };
        return { slice: { ...slice, mission: { ...m, setOut: true } } };
      },
    },
    /**
     * Engine only (m9-jedi-command, D-618): the military places named forces under the character for this mission (a validated
     * world event, or a stage's grant made after the mission was built). It lives on the mission and ends with it. The narrator
     * can never send it (a story hand-over of command is refused for a Jedi outside the Clone Wars).
     */
    missionCommandGranted: {
      schema: z.object({ type: z.literal('missionCommandGranted'), command: missionCommandSchema }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        const m = slice.mission;
        if (slice.status !== 'mission' || !m || m.outcome !== null) return { reject: 'command is granted only for a mission under way' };
        if (selectYoungPadawan(ctx.state)) return { reject: 'a young Padawan serves only alongside the master: no command is granted (m9-playtest5 item 11)' };
        const c = e['command'] as MissionCommand;
        const what = `command for the mission: ${c.forces}${c.title ? ` (${c.title})` : ''}`;
        return { slice: { ...slice, mission: { ...m, command: c }, log: logged(slice, ctx.state.clock.now.day, what) }, notes: [what] };
      },
    },
    /**
     * Engine only (m9-jedi-command2): the officer an attached Jedi serves under gives them charge of a task within the unit for the
     * current stage (a sector of the line, a squad for one objective). Recorded on the mission's role; it ends with the stage.
     */
    missionChargeGiven: {
      schema: z.object({ type: z.literal('missionChargeGiven'), what: z.string().min(1).max(120) }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        const m = slice.mission;
        const role = m?.role;
        if (!m || m.phase !== 'onSite' || m.outcome !== null) return { reject: 'no stage on site' };
        if (!role || role.kind !== 'attached') return { reject: 'only an attached Jedi is given a charge by the officer' };
        const st = m.stages[m.current]!;
        const what = `${role.officer ?? 'the officer'} gives you charge of ${String(e['what'])} (${st.label})`;
        return { slice: { ...slice, mission: { ...m, role: { ...role, charge: { stageId: st.id, what: String(e['what']) }, takenBack: null } }, log: logged(slice, ctx.state.clock.now.day, what) }, notes: [what] };
      },
    },
    /** Engine only (m9-jedi-command2): the officer takes an attached Jedi's charge back (why). */
    missionChargeTaken: {
      schema: z.object({ type: z.literal('missionChargeTaken'), why: z.string().min(1).max(160) }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        const m = slice.mission;
        const role = m?.role;
        if (!m || !role || !role.charge) return { reject: 'no charge to take back' };
        const what = `${role.officer ?? 'the officer'} takes your charge back: ${String(e['why'])}`;
        return { slice: { ...slice, mission: { ...m, role: { ...role, charge: null, takenBack: { stageId: role.charge.stageId, why: String(e['why']).slice(0, 160) } } }, log: logged(slice, ctx.state.clock.now.day, what) }, notes: [what] };
      },
    },
    /** Engine only: a fight or battle begun for the current stage (B3). */
    missionStageStarted: {
      schema: z.object({ type: z.literal('missionStageStarted'), fightId: z.string().nullable(), battleFrom: z.number().int().nullable() }),
      sources: ['engine'],
      handle: (slice, e): R => {
        const m = slice.mission;
        if (!m || m.phase !== 'onSite') return { reject: 'no stage on site' };
        return { slice: { ...slice, mission: withStage(m, m.current, { status: 'active', fightId: (e['fightId'] as string | null) ?? null, battleFrom: (e['battleFrom'] as number | null) ?? null }) } };
      },
    },
    /**
     * Engine only: the current stage decided (B3). A success counts toward the stage; a failure brings a complication (harder, and
     * on a bad failure a complication stage first); the mission fails only when the code says so (failMission).
     */
    missionStageResolved: {
      schema: z.object({ type: z.literal('missionStageResolved'), success: z.boolean(), why: z.string().max(160), complication: z.string().max(120).optional(), insert: z.boolean().optional(), failMission: z.boolean().optional(), close: z.boolean().optional() }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        let m = slice.mission;
        if (!m || m.phase !== 'onSite' || m.outcome !== null) return { reject: 'no stage on site' };
        const st = m.stages[m.current]!;
        const day = ctx.state.clock.now.day;
        // A delegated role (m9-padawan-solo, D-739): its stage (or the complication stage it brought) is the Padawan's alone.
        const d = m.delegated ?? null;
        const onRole = d !== null && d.stage === m.current;
        if (e['success'] === true) {
          const counted = withStage(m, m.current, { progress: st.progress + 1, fightId: null, battleFrom: null });
          // An attached Jedi's charge ends with its stage (m9-jedi-command2).
          const next0 = st.progress + 1 >= st.need ? advanced(counted) : counted;
          const next1 = st.progress + 1 >= st.need && next0.role?.charge?.stageId === st.id ? { ...next0, role: { ...next0.role, charge: null } } : next0;
          const what = next1.outcome === 'success' ? `${st.label}: done; the work is done` : st.progress + 1 >= st.need ? `${st.label}: done` : `${st.label}: progress ${st.progress + 1} of ${st.need}`;
          if (onRole && st.progress + 1 >= st.need) {
            const how = d.calledIn ? 'assisted' : 'alone';
            const extra = how === 'alone' ? aloneStanding('role') : 0;
            const record = extra ? { ...slice.record, standing: Math.min(MISSION_STANDING.max, slice.record.standing + extra) } : slice.record;
            return { slice: { ...slice, record, mission: { ...next1, delegated: null }, padawanWork: workRecorded(slice.padawanWork, 'role', how, day), log: logged(slice, day, `${what} (your role: ${how === 'alone' ? 'done alone' : 'done with your master called in'})`) }, notes: [what, `delegated role on the record: ${how}`] };
          }
          const next = d && d.extra === m.current && st.progress + 1 >= st.need ? { ...next1, delegated: { ...d, extra: null } } : next1;
          return { slice: { ...slice, mission: next, log: logged(slice, day, what) }, notes: [what] };
        }
        // A delegated role lost (the stage closed failed, or the mission failed on it): on the record; captured or the mission lost is serious.
        const roleLost = d !== null && (d.stage === m.current || d.extra === m.current) && (e['failMission'] === true || e['close'] === true);
        const captured = ctx.state.world.captivity !== null;
        const roleWork = roleLost ? { padawanWork: workRecorded(slice.padawanWork, 'role', 'failed', day, { captured, serious: e['failMission'] === true }) } : {};
        const roleNote = roleLost ? [`delegated role on the record: failed${captured ? ' (captured)' : e['failMission'] === true ? ' (the objective lost)' : ''}`] : [];
        const comp = String(e['complication'] ?? 'things go wrong');
        // The stage went wrong: the officer takes an attached Jedi's charge back (m9-jedi-command2).
        const back = m.role?.charge?.stageId === st.id ? `the stage went wrong (${comp})`.slice(0, 160) : null;
        const backNote = back ? [`${m.role!.officer ?? 'the officer'} takes your charge back: ${back}`] : [];
        if (back) m = { ...m, role: { ...m.role!, charge: null, takenBack: { stageId: st.id, why: back } } };
        if (e['failMission'] === true) {
          const failed = withStage({ ...m, complications: [...m.complications, comp].slice(-12), outcome: 'failure', phase: 'return', ...(roleLost ? { delegated: null } : {}) }, m.current, { status: 'failed', fightId: null, battleFrom: null });
          return { slice: { ...slice, ...roleWork, mission: failed, log: logged(slice, day, `${short(m)} failed: ${comp}`) }, notes: [`the mission has failed: ${comp}`, ...roleNote] };
        }
        // A stage that cannot be tried again (m9-playtest5 item 7: a battle lost, or one the character stood down from, "the battle went
        // on without you"): it closes as failed and the mission moves on; past the last stage the mission has failed.
        if (e['close'] === true) {
          const closed = withStage({ ...m, complications: [...m.complications, comp].slice(-12) }, m.current, { status: 'failed', fightId: null, battleFrom: null });
          const last = m.current + 1 >= m.stages.length;
          const moved: Mission = last ? { ...closed, outcome: 'failure', phase: 'return' } : withStage({ ...closed, current: m.current + 1 }, m.current + 1, { status: 'active' });
          const what = last ? `${st.label}: closed (${comp}); the mission has failed` : `${st.label}: closed (${comp}); on to ${moved.stages[moved.current]!.label}`;
          return { slice: { ...slice, ...roleWork, mission: roleLost ? { ...moved, delegated: null } : moved, log: logged(slice, day, what) }, notes: [what, ...backNote, ...roleNote] };
        }
        let next: Mission = withStage({ ...m, complications: [...m.complications, comp].slice(-12) }, m.current, { harder: st.harder + 1, fightId: null, battleFrom: null });
        if (e['insert'] === true && next.stages.length < 12) {
          const extra = stageFromDef(COMPLICATION_STAGES[st.kind === 'fight' ? 'check' : 'fight']!, null, comp);
          const stages = [...next.stages];
          stages.splice(m.current, 0, { ...extra, status: 'active' });
          stages[m.current + 1] = { ...stages[m.current + 1]!, status: 'pending' };
          next = { ...next, stages };
          // The role's failure brought the complication: the Padawan plays it alone too, and the role's stage moves one on.
          if (onRole) next = { ...next, delegated: { ...d, stage: d.stage + 1, extra: m.current } };
        }
        return { slice: { ...slice, mission: next, log: logged(slice, day, `complication: ${comp}`) }, notes: [`complication: ${comp}`, ...backNote] };
      },
    },
    /** Engine only: the mission's outcome before the way home (B8 cut short; a deadline passed; B3 failed). */
    missionOutcome: {
      schema: z.object({ type: z.literal('missionOutcome'), outcome: z.enum(['success', 'failure', 'cutShort']), why: z.string().max(160) }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        const m = slice.mission;
        if (!m || m.outcome !== null) return { reject: 'no mission under way' };
        const outcome = e['outcome'] as Mission['outcome'];
        return { slice: { ...slice, mission: { ...m, outcome, phase: 'return' }, log: logged(slice, ctx.state.clock.now.day, `${short(m)}: ${outcome} (${String(e['why'])})`) }, notes: [`${short(m)}: ${outcome} (${String(e['why'])})`] };
      },
    },
    /** Engine only: back at base (B4), given to someone else, or cut short: the record, the history and the standing (B9). */
    missionEnded: {
      schema: z.object({ type: z.literal('missionEnded'), how: z.string().min(1).max(120), outcome: z.enum(['success', 'failure', 'cutShort']).optional() }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        const m = slice.mission;
        if (slice.status !== 'mission' || !m) return { reject: 'not on a mission' };
        const day = ctx.state.clock.now.day;
        const outcome = (e['outcome'] as string | undefined) ?? m.outcome ?? 'failure';
        const what = `${short(m)} ended: ${outcome} (${String(e['how'])})`;
        // A home day only after a mission taken up (m9-playtest6 item 7): never after one given to someone else unstarted.
        const taken = m.leftHome || m.setOut === true || m.phase !== 'outbound';
        const w = missionWork(slice, ctx.state, m, outcome, day);
        return { slice: { ...slice, status: 'home', since: day, mission: null, homeDay: taken ? day + 1 : null, ...recorded(slice, m, outcome, day), ...(w.work ? { padawanWork: w.work } : {}), log: logged(slice, day, what) }, notes: [what, ...w.notes], emit: [...missionThreadClosed(ctx.state, m.threadTitle, outcome, what), ...w.emit] };
      },
    },
    /** Engine only (B6): the Council's best sent straight on: the mission done is recorded and the next one begins where they are. */
    missionChained: {
      schema: z.object({ type: z.literal('missionChained'), how: z.enum(['followUp', 'front', 'recall']), mission: missionSchema }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        const m = slice.mission;
        if (slice.status !== 'mission' || !m) return { reject: 'not on a mission' };
        const day = ctx.state.clock.now.day;
        const next = e['mission'] as Mission;
        const how = e['how'] === 'followUp' ? 'a follow-up' : e['how'] === 'front' ? 'another front' : 'an urgent recall';
        const what = `${short(m)} done; sent straight on (${how}): ${short(next)}`;
        // A follow-up goes on with the same thread; another front or a recall closes the old one (m9-playtest5 item 13).
        const close = next.threadTitle !== m.threadTitle ? missionThreadClosed(ctx.state, m.threadTitle, m.outcome ?? 'success', what) : [];
        const w = missionWork(slice, ctx.state, m, m.outcome ?? 'success', day);
        return { slice: { ...slice, mission: next, since: day, seq: slice.seq + 1, ...recorded(slice, m, m.outcome ?? 'success', day, true), ...(w.work ? { padawanWork: w.work } : {}), log: logged(slice, day, what) }, notes: [what, ...w.notes], emit: [...close, ...w.emit] };
      },
    },
    /**
     * Engine only (m9-padawan-solo, D-739): the master's decision for the current stage of their own mission: handed to the Padawan
     * as a delegated role (by the master's choice or the Padawan's request, granted), or kept. Decided once a stage.
     */
    missionDelegation: {
      schema: z.object({ type: z.literal('missionDelegation'), delegate: z.boolean(), by: z.enum(['master', 'request']), what: z.string().max(80), why: z.string().max(160) }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        const m = slice.mission;
        if (slice.status !== 'mission' || !m || m.phase !== 'onSite' || m.outcome !== null) return { reject: 'no stage on site' };
        const day = ctx.state.clock.now.day;
        const by = e['by'] as 'master' | 'request';
        const asked = by === 'request' ? { asked: m.current } : {};
        if (e['delegate'] !== true) {
          const refused = by === 'request' ? { padawanWork: { ...(slice.padawanWork ?? emptyPadawanWork()), refusedDay: day } } : {};
          return { slice: { ...slice, ...refused, mission: { ...m, considered: m.current, ...asked } }, notes: by === 'request' ? [`request refused: ${String(e['why'])}`] : [] };
        }
        const what = String(e['what']);
        const st = m.stages[m.current]!;
        const line = `your master hands you ${what} (${st.label}): you take it alone`;
        return { slice: { ...slice, mission: { ...m, considered: m.current, ...asked, delegated: { stage: m.current, extra: null, calledIn: false, by, what } }, log: logged(slice, day, line) }, notes: [line] };
      },
    },
    /**
     * Engine only (D-739): the master called in to a delegated role or a solo mission in range: the work counts as assisted from now on.
     * A Sith apprentice's call costs standing with the master.
     */
    missionMasterCalled: {
      schema: z.object({ type: z.literal('missionMasterCalled'), why: z.string().max(160) }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        const m = slice.mission;
        if (slice.status !== 'mission' || !m) return { reject: 'not on a mission' };
        const day = ctx.state.clock.now.day;
        let next: Mission;
        if (m.work && m.work.kind === 'solo' && !m.work.calledIn) next = { ...m, work: { ...m.work, calledIn: true }, party: { ...m.party, masterId: m.work.masterId } };
        else if (m.delegated && !m.delegated.calledIn) next = { ...m, delegated: { ...m.delegated, calledIn: true } };
        else return { reject: 'no work apart from the master to call them in to' };
        const line = `your master is called in: ${String(e['why'])}`;
        const emit: GameEvent[] = ctx.state.character.path === 'sith' ? [{ type: 'orderStandingLost', cause: 'called your master for help', points: SITH_CALL_STANDING }] : [];
        return { slice: { ...slice, mission: next, log: logged(slice, day, line) }, notes: [line], emit };
      },
    },
    /** Engine only (D-739): the master's answer to the Padawan's request for a mission of their own, or to be lent to a named Jedi. */
    padawanRequestAnswered: {
      schema: z.object({ type: z.literal('padawanRequestAnswered'), kind: z.enum(['solo', 'lend']), granted: z.boolean(), npcId: z.string().nullable(), why: z.string().max(160) }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        const day = ctx.state.clock.now.day;
        const w = slice.padawanWork ?? emptyPadawanWork();
        const kind = e['kind'] as 'solo' | 'lend';
        const line = `${kind === 'solo' ? 'asked for a mission of your own' : 'asked to be lent to another Jedi'}: ${e['granted'] === true ? 'granted' : 'refused'} (${String(e['why'])})`;
        const padawanWork = e['granted'] === true ? { ...w, request: { kind, npcId: (e['npcId'] as string | null) ?? null, day } } : { ...w, refusedDay: day };
        return { slice: { ...slice, padawanWork, log: logged(slice, day, line) }, notes: [line] };
      },
    },
    /** Engine only: an assignment came up but a wound held it back (the injury check). */
    missionHeldBack: {
      schema: z.object({ type: z.literal('missionHeldBack'), why: z.string().min(1).max(120) }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => ({ slice: { ...slice, log: logged(slice, ctx.state.clock.now.day, `held back: ${String(e['why'])}`) } }),
    },
    /**
     * Engine only (m9-padawan-tune, D-610 a): a master who chose the character early from a mission sends for them. The code assigns
     * the joinMaster mission to the master's world with the master in the party (escorted travel); the turn plays it like any mission.
     */
    joinMasterSent: {
      schema: z.object({ type: z.literal('joinMasterSent'), world: z.string().min(1).max(80), missionType: z.string().max(40).optional() }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        if (slice.status === 'mission') return { reject: 'already on a mission' };
        const s = ctx.state;
        const day = s.clock.now.day;
        const id = `mission-${slice.seq + 1}`;
        const world = String(e['world']);
        // joinMaster has no elsewhere travel stage, so the build draws nothing from the stream.
        const { mission } = buildMission(s, { type: MISSION_TYPES['joinMaster']!, world, base: missionBase(s, selectHomeBase(s)), id }, s.meta.rngState);
        // The master is on the other end, not on the journey (m9-playtest3 item 1d): with the character only from the arrival.
        const type = MISSION_TYPES[String(e['missionType'] ?? '')] ? String(e['missionType']) : 'recon';
        const m: Mission = { ...mission, party: { ...mission.party, masterId: null }, joins: { type, done: 1 } };
        return { slice: { ...slice, status: 'mission', since: day, mission: m, seq: slice.seq + 1, proposal: null, log: logged(slice, day, `sent to join the master: ${short(m)}`) }, notes: [`mission assigned: ${short(m)} (escorted, to join your master)`] };
      },
    },
    /** Engine only (B5b): posted to a front in a total war; the forward base is home while posted. */
    postingAssigned: {
      schema: z.object({ type: z.literal('postingAssigned'), posting: postingSchema }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        const p = e['posting'] as DutySlice['posting'] & object;
        // A new home base (m9-playtest4 item 8): the duty card's "Off duty N days" counts from the arrival there, not from the selection.
        return { slice: { ...slice, posting: p, leave: null, away: true, leaveClock: { warId: p.warId, nextLeaveDay: p.nextLeaveDay }, log: logged(slice, ctx.state.clock.now.day, `posted to ${p.front}`) }, notes: [`posted to ${p.front} (${p.base.name})`] };
      },
    },
    /** Engine only (m9-playtest6 item 3): the trip to a new posting's base has begun; it ends on `untilDay`. */
    postingEnRoute: {
      schema: z.object({ type: z.literal('postingEnRoute'), untilDay: z.number().int() }),
      sources: ['engine'],
      handle: (slice, e): R => {
        if (!slice.posting || slice.posting.arrived !== false) return { reject: 'no posting still to reach' };
        return { slice: { ...slice, posting: { ...slice.posting, enRouteUntil: Number(e['untilDay']) } } };
      },
    },
    /** Engine only (B5b): the posting ends: its front's war events ended, a recall, or an evacuation. */
    postingEnded: {
      schema: z.object({ type: z.literal('postingEnded'), why: z.string().min(1).max(120) }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        if (!slice.posting) return { reject: 'not posted' };
        const what = `the posting to ${slice.posting.front} ends (${String(e['why'])})`;
        return { slice: { ...slice, posting: null, leave: null, away: true, log: logged(slice, ctx.state.clock.now.day, what) }, notes: [what] };
      },
    },
    /** Engine only (B5c): leave home from a posting begins (the Temple is home until it ends). */
    leaveStarted: {
      schema: z.object({ type: z.literal('leaveStarted'), untilDay: z.number().int() }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        if (!slice.posting) return { reject: 'not posted' };
        const day = ctx.state.clock.now.day;
        return { slice: { ...slice, leave: { fromDay: day, untilDay: Number(e['untilDay']) }, log: logged(slice, day, `leave until day ${Number(e['untilDay'])}`) }, notes: ['leave begins'] };
      },
    },
    /** Engine only (B5c): leave is over; the next leave is set. */
    leaveEnded: {
      schema: z.object({ type: z.literal('leaveEnded'), nextLeaveDay: z.number().int() }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        if (!slice.posting || !slice.leave) return { reject: 'not on leave' };
        return { slice: { ...slice, leave: null, posting: { ...slice.posting, nextLeaveDay: Number(e['nextLeaveDay']) }, leaveClock: { warId: slice.posting.warId, nextLeaveDay: Number(e['nextLeaveDay']) }, log: logged(slice, ctx.state.clock.now.day, 'leave over') }, notes: ['leave is over: back to the front'] };
      },
    },
    /**
     * The narrator's proposal (B10): a mission the story suggests (a lead found in play). The code checks it like other proposals:
     * off duty, missions at this rank, at most one a week, a known type, a world on the map. Accepted, the code assigns it at the
     * next passage of time; the narrator never assigns it.
     */
    missionProposed: {
      schema: z.object({ type: z.literal('missionProposed'), missionType: z.enum(MISSION_TYPE_IDS as [string, ...string[]]), world: z.string().min(1).max(60), why: z.string().min(1).max(160) }),
      sources: ['ai'],
      // In the people part (D-520): a lead found in play comes from someone present; the core schema stays under its cap.
      part: 'people',
      narrative: (s) => s.duty.status === 'home' && !s.duty.off,
      handle: (slice, e, ctx): R => {
        const s = ctx.state;
        const day = s.clock.now.day;
        if (slice.status !== 'home') return { reject: 'a mission is under way: the code ends it before another' };
        if (missionMedian(s) === null) return { reject: 'no missions at this rank' };
        const settling = selectSettlingIn(s);
        if (settling) return { reject: `no mission yet for a new Padawan: ${settling}` };
        if (slice.proposalDay !== null && day - slice.proposalDay < 7) return { reject: 'a proposal was taken this week' };
        const world = PLANETS.find((p) => p.name.toLowerCase() === String(e['world']).trim().toLowerCase());
        if (!world) return { reject: `${String(e['world'])} is not a world on the map` };
        if (!worldOpen(s, world.name)) return { reject: `${world.name} is not open to the character by the travel rules (closed this year, or off the charted routes)` };
        // A strike or a battle in a war goes to its fronts (m9-playtest7 item 10).
        const def = MISSION_TYPES[String(e['missionType'])]!;
        const fitted = fitWorldToType(s, def, world.name, 0);
        if (fitted.world !== world.name || fitted.type.id !== def.id) return { reject: `${def.name} in this war goes to its fronts this year, and ${world.name} is not one (a rescue or a job against criminals may go anywhere)` };
        return { slice: { ...slice, proposal: { type: String(e['missionType']), world: world.name, why: String(e['why']) }, proposalDay: day }, notes: [`the code will assign it: ${MISSION_TYPES[String(e['missionType'])]!.name} on ${world.name}`] };
      },
    },
    /**
     * The narrator's lead (m9-release A13): found in play on an investigation or a manhunt, checked like other proposals. "here" adds
     * a stage after the current one (follow the lead); "world" adds the trip to another map world and a stage there; "followUp" sets
     * a follow-up mission on the same thread, assigned by the code when this one succeeds. Never decides or ends a stage.
     */
    missionLeadFound: {
      schema: z.object({ type: z.literal('missionLeadFound'), lead: z.enum(['here', 'world', 'followUp']), world: z.string().max(60).optional(), why: z.string().min(1).max(160) }),
      sources: ['ai'],
      narrative: (s) => {
        const m = s.duty.mission;
        return s.duty.status === 'mission' && m !== null && m.phase === 'onSite' && m.outcome === null && LEADS.types.includes(m.type) && (m.leads ?? 0) < LEADS.maxPerMission;
      },
      handle: (slice, e, ctx): R => {
        const m = slice.mission;
        if (slice.status !== 'mission' || !m || m.phase !== 'onSite' || m.outcome !== null) return { reject: 'no mission on site' };
        if (!LEADS.types.includes(m.type)) return { reject: `leads are followed on investigations and manhunts, not ${MISSION_TYPES[m.type]?.name ?? m.type}` };
        if ((m.leads ?? 0) >= LEADS.maxPerMission) return { reject: `this mission has taken its ${LEADS.maxPerMission} leads` };
        const st = m.stages[m.current];
        if (st?.fightId || st?.battleFrom !== null && st?.battleFrom !== undefined) return { reject: 'not in the middle of a fight or battle' };
        const why = String(e['why']);
        const lead = String(e['lead']);
        const day = ctx.state.clock.now.day;
        const here = selectCurrentWorld(ctx.state);
        const world = e['world'] !== undefined ? PLANETS.find((p) => p.name.toLowerCase() === String(e['world']).trim().toLowerCase())?.name ?? null : null;
        if (lead !== 'here' && !world) return { reject: `${String(e['world'] ?? 'no world')} is not a world on the map` };
        if (lead !== 'here' && !worldOpen(ctx.state, world!)) return { reject: `${world} is not open to the character by the travel rules (closed this year, or off the charted routes)` };
        if (lead === 'world' && here && world!.toLowerCase() === here.toLowerCase()) return { reject: 'that lead is on this world: a lead here' };
        const n = (m.leads ?? 0) + 1;
        if (lead === 'followUp') {
          return { slice: { ...slice, mission: { ...m, leads: n, followUp: { world: world!, why } }, log: logged(slice, day, `a lead past the job: ${world} (${why})`) }, notes: [`lead: a follow-up on ${world} when this succeeds`] };
        }
        const add = lead === 'world' ? [stageFromDef({ id: 'leadTrip', label: 'follow the lead', kind: 'travel' }, world, why), stageFromDef(LEAD_STAGE, null, why)] : [stageFromDef(LEAD_STAGE, null, why)];
        if (m.stages.length + add.length > 12) return { reject: 'the mission has no room for another stage' };
        const stages = [...m.stages];
        stages.splice(m.current + 1, 0, ...add);
        return { slice: { ...slice, mission: { ...m, stages, leads: n }, log: logged(slice, day, `a lead: ${why}${lead === 'world' ? ` (to ${world})` : ''}`) }, notes: [`lead taken: ${add.map((x) => x.label).join(', ')}`] };
      },
    },
    /** Dev only (/allhands, m9-missions A6): all hands on deck for the character's side, on or off. */
    devAllHandsSet: {
      schema: z.object({ type: z.literal('devAllHandsSet'), on: z.boolean() }),
      sources: ['dev'],
      handle: (slice, e): R => {
        const { devAllHands: _drop, ...rest } = slice;
        return { slice: e['on'] === true ? { ...rest, devAllHands: true } : rest };
      },
    },
    /** Player: missions resolved as duty for the rest of the skip, or asked again (m9-overnight 2C11). */
    dutyAutoSet: {
      schema: z.object({ type: z.literal('dutyAutoSet'), on: z.boolean() }),
      sources: ['player', 'engine'],
      handle: (slice, e): R => {
        const { autoDuty: _drop, ...rest } = slice;
        return { slice: e['on'] === true ? { ...rest, autoDuty: true } : rest, notes: [e['on'] === true ? 'missions are resolved as duty for the rest of the skip' : 'missions stop the skip again'] };
      },
    },
    /** Engine only: where a skip was going when it stopped (for "Resume the skip"); null when a skip ran to its end. */
    skipResumePoint: {
      schema: z.object({ type: z.literal('skipResumePoint'), targetDay: z.number().int().nullable(), label: z.string().max(80).optional() }),
      sources: ['engine'],
      handle: (slice, e, ctx): R => {
        if (e['targetDay'] === null) {
          // The skip is over: its standing choice on missions with it (m9-overnight 2C11).
          const { autoDuty: _drop, ...rest } = slice;
          return { slice: { ...rest, resume: null } };
        }
        // A resumed skip keeps its own name (A10): the first stop's label stays.
        const label = typeof e['label'] === 'string' ? e['label'] : slice.resume?.label;
        // The rank when it stopped (m9-overnight 2C11): a skip named for the Trials ends once the rank moves on.
        const rank = slice.resume?.rank ?? ctx.state.ranks.rank;
        return { slice: { ...slice, resume: { targetDay: Number(e['targetDay']), ...(label ? { label } : {}), rank } } };
      },
    },
  },
  onTimeAdvanced: (slice, step, ctx) => {
    const s = ctx.state;
    let next = slice;
    // A home base for a career or a Sith (a Jedi's is the Order's seat): the world they are on when duty first sees them.
    if (!next.home && s.character.path !== 'jedi' && s.locations.currentId) {
      const chain = selectLocationChain(s, s.locations.currentId);
      const world = chain.find((l) => l.kind === 'planet' || l.kind === 'moon') ?? chain[0];
      if (world) next = { ...next, home: { name: world.name, planet: world.kind === 'planet' || world.kind === 'moon' ? world.name : null } };
    }
    // m9-playtest2 item 10 (D-644): the day the character came back to the home base, for the duty card's "Off duty N days".
    const atHomeNow = selectAtHome(s);
    if (!atHomeNow && next.away !== true) next = { ...next, away: true };
    else if (atHomeNow && next.away === true) next = { ...next, away: false, homeArrived: fromAbsSecond(step.toAbs).day };
    if (next.off) return { slice: next };
    const sx: GameState = { ...s, duty: next };
    const emit: GameEvent[] = [];
    const notices: string[] = [];
    let rng = s.meta.rngState;
    let u: number;
    const day = fromAbsSecond(step.toAbs).day;

    // On a mission (B1, B4): the code ends it at base; a deadline or a mission never set out for fails it; a stage that needs the
    // player stops a skip (B11).
    if (next.status === 'mission' && next.mission) {
      let m = next.mission;
      const atBase = selectAtPlace(sx, m.base);
      if (!atBase && !m.leftHome) m = { ...m, leftHome: true };
      next = { ...next, mission: m };
      const local = m.base.planet !== null && m.base.planet.toLowerCase() === m.targetWorld.toLowerCase();
      if (atBase && m.outcome !== null && (m.leftHome || local)) {
        emit.push({ type: 'missionEnded', how: 'back at base', outcome: m.outcome });
        notices.push(`Duty: ${short(m)} is over (${m.outcome}, back at base).`);
      } else if (atBase && m.outcome === null && m.leftHome && !local && m.phase !== 'outbound') {
        emit.push({ type: 'missionEnded', how: 'came back with the work undone', outcome: 'failure' });
        notices.push(`Duty: ${short(m)} is over: you came back with the work undone.`);
      } else if (step.endsDay && m.outcome === null && m.phase === 'outbound' && m.setOut !== true && day - m.assignedDay > STAGE_RULES.setOutDays) {
        emit.push({ type: 'missionEnded', how: 'never set out: given to someone else', outcome: 'failure' });
        notices.push(`Duty: ${short(m)} was given to someone else (you never set out).`);
      } else if (step.endsDay && m.outcome === null && m.deadlineDay !== null && day > m.deadlineDay) {
        emit.push({ type: 'missionOutcome', outcome: 'failure', why: 'the deadline passed' });
        notices.push(`Duty: ${short(m)} has failed: the deadline passed.`);
      }
      // A stage that needs the player stops a skip once (m9-playtest7 item 2: "The mission needs you" stopped every skip, about 9
      // calls): the stop offers going to it or letting it lapse; a skip after that lets the mission lapse and runs on.
      let interrupt: string | undefined;
      if (!emit.length && step.jump && stageNeedsPlayer(m)) {
        if (m.waitTold !== m.current) {
          next = { ...next, mission: { ...m, waitTold: m.current } };
          interrupt = `The mission needs you: ${m.stages[m.current]!.label}`;
        } else if (step.endsDay) {
          emit.push({ type: 'missionEnded', how: 'let lapse: given to someone else', outcome: 'failure' });
          notices.push(`Duty: you let ${short(m)} lapse; it is given to someone else.`);
        }
      }
      return { slice: next, ...(emit.length ? { emit, notices } : {}), ...(interrupt ? { interrupt } : {}) };
    }

    if (!step.endsDay) return { slice: next };
    // A new Padawan settles in first (m9-playtest3 item 1d, D-652): no posting, proposal or daily roll until the master is here, the
    // meeting has played and the settling-in days have run; the master's own whereabouts decide where the Padawan goes meanwhile.
    if (!next.posting && selectSettlingIn(sx) !== null) return { slice: next };
    const year = yearOfDay(day);
    // Postings and leave, at midnight (B5b, B5c).
    if (next.posting) {
      let p = next.posting;
      // The posting's base reached (m9-release A6): from now on the line reads "at" or "away from" the base.
      const atBase = selectAtPlace(sx, p.base);
      if (p.arrived === false && atBase) {
        // The leave clock starts at the arrival (m9-playtest5 item 5: leave came the day after first reaching the front).
        const nextLeaveDay = Math.max(p.nextLeaveDay, day + POSTING.leaveEvery[0]);
        p = { ...p, arrived: true, nextLeaveDay };
        next = { ...next, posting: p, ...(next.leaveClock ? { leaveClock: { ...next.leaveClock, nextLeaveDay } } : {}) };
      }
      // Away from the posting after leave (m9-playtest5 item 5): the master's summons, then the fetch; standing lost by the days away;
      // leave accrues only at the posting. The same for a posting never reported to (m9-playtest6 item 3), counted from the posting
      // date; the days on the way there are not days away.
      const neverReported = p.arrived === false;
      const enRoute = neverReported && p.enRouteUntil !== undefined && day <= p.enRouteUntil;
      if (!next.leave && !atBase && !enRoute) {
        // Never reported: the days since the posting, not counting its own day (m9-playtest7 item 8: posted on day 2, the summons came
        // on day 4 saying "3 days").
        const absent0 = next.absent ?? { since: neverReported ? p.sinceDay + 1 : day, summoned: false };
        const daysAway = (absent0.days ?? day - absent0.since) + 1;
        const absent = { ...absent0, days: daysAway };
        const nextLeaveDay = p.nextLeaveDay + 1;
        p = { ...p, nextLeaveDay };
        next = { ...next, posting: p, absent, ...(next.leaveClock ? { leaveClock: { ...next.leaveClock, nextLeaveDay } } : {}) };
        const master = s.ranks.masterId ? (s.npcs.byId[s.ranks.masterId]?.name ?? null) : null;
        const who = master ?? (s.character.path === 'jedi' ? 'The Order' : 'Your commander');
        if (daysAway >= AWOL.fetchDay && canBeAssigned(s)) {
          const points = Math.round((AWOL.standingPerDay * daysAway + AWOL.fetchStanding) * 10) / 10;
          const placeId = resolveLocationRef(sx, p.base.planet);
          const w = PLANETS.find((x) => x.name.toLowerCase() === p.base.planet.toLowerCase());
          const move: GameEvent = placeId ? { type: 'locationChanged', locationRef: placeId } : { type: 'locationIntroduced', name: w?.name ?? p.base.planet, kind: 'planet', region: w?.region || 'Outer Rim Territories', description: '', moveHere: true };
          emit.push(move, { type: 'orderStandingLost', cause: `${daysAway} days away from the posting to ${p.front}; fetched back`, points: Math.min(50, points) });
          notices.push(`Duty: ${who} comes to fetch you back to ${p.base.name} (${p.front}) after ${daysAway} days away from your posting; standing -${points}.`);
          return { slice: { ...next, absent: null, fetchedDay: day }, emit, notices, interrupt: `${who} comes to fetch you back to ${p.base.name}` };
        }
        if (daysAway >= AWOL.summonDay && !absent.summoned) {
          notices.push(neverReported ? `Duty: ${who} summons you to report to your posting at ${p.base.name} (${p.front}): ${daysAway} days since you were posted, and you have not reported.` : `Duty: ${who} summons you back to your posting at ${p.base.name} (${p.front}): ${daysAway} days since your leave ended.`);
          return { slice: { ...next, absent: { ...absent, summoned: true } }, notices, interrupt: neverReported ? `${who} summons you to report to ${p.base.name}` : `${who} summons you back to ${p.base.name}` };
        }
      } else if (atBase && next.absent) {
        // Back of their own accord: the days away cost standing past the grace days.
        const daysAway = next.absent.days ?? day - next.absent.since;
        next = { ...next, absent: null };
        if (daysAway > AWOL.graceDays) {
          const points = Math.round(AWOL.standingPerDay * daysAway * 10) / 10;
          emit.push({ type: 'orderStandingLost', cause: `${daysAway} days away from the posting to ${p.front}`, points: Math.min(50, points) });
          notices.push(`Duty: back at ${p.base.name} after ${daysAway} days away from your posting; standing -${points}.`);
          return { slice: next, emit, notices };
        }
      }
      if (!frontRunning(p.frontId, year)) {
        emit.push({ type: 'postingEnded', why: "the front's war events have ended" });
        notices.push(`Duty: the posting to ${p.front} ends: its war events are over.`);
        return { slice: next, emit, notices, interrupt: `The posting to ${p.front} ends` };
      }
      if (next.leave && day >= next.leave.untilDay) {
        [u, rng] = nextFloat(rng);
        const [lo, hi] = POSTING.leaveEvery;
        emit.push({ type: 'leaveEnded', nextLeaveDay: day + Math.round(lo + u * (hi - lo)) });
        notices.push(`Duty: leave is over; back to ${p.base.name}.`);
        // Routine duty in a long skip (m9-overnight 2C11): leave comes and goes in the skip's summary, without stopping it.
        return { slice: next, rng, emit, notices, ...(step.longJump ? {} : { interrupt: 'Leave is over: back to the front' }) };
      }
      // Leave only at the posting (m9-playtest5 item 5): never while away, and never "a trip home" from home.
      if (!next.leave && p.arrived !== false && atBase && day >= p.nextLeaveDay && canBeAssigned(s)) {
        [u, rng] = nextFloat(rng);
        const [lo, hi] = POSTING.leaveDays;
        emit.push({ type: 'leaveStarted', untilDay: day + Math.round(lo + u * (hi - lo)) });
        notices.push(`Duty: leave from ${p.front}: a trip home.`);
        return { slice: next, rng, emit, notices, ...(step.longJump ? {} : { interrupt: 'Leave: a trip home' }) };
      }
      // Routine duty that turns into something (m9-overnight-followup 4): in a long skip at the posting, a patrol ambushed or trouble at the
      // post becomes a real event on the spot: the skip stops, to play it or resolve it as duty, like a mission.
      if (step.longJump && !next.leave && p.arrived !== false && atBase && canBeAssigned(s)) {
        [u, rng] = nextFloat(rng);
        if (u < POSTING.incidentChance) {
          let v: number;
          [v, rng] = nextFloat(rng);
          const ids = POSTING.incidentTypes;
          const type = MISSION_TYPES[ids[Math.min(ids.length - 1, Math.floor(v * ids.length))]!]!;
          const built = buildMission(sx, { type, world: p.base.planet, base: { name: p.base.name, planet: p.base.planet }, id: `m${next.seq + 1}`, here: selectCurrentWorld(sx) }, rng);
          rng = built.rng;
          emit.push({ type: 'threadOpened', title: built.mission.threadTitle, stakes: `Routine duty at ${p.front} turned into something.`, entityRefs: [] }, { type: 'missionAssigned', mission: built.mission });
          notices.push(`Duty: routine duty at ${p.base.name} turns into something: ${short(built.mission)}.`);
          return { slice: next, rng, emit, notices, interrupt: `An incident on duty: ${short(built.mission)}` };
        }
      }
    } else if (postingEligible(s) && canBeAssigned(s) && !injuryBlock(selectWounds(s), false)) {
      let v: number;
      [u, rng] = nextFloat(rng);
      [v, rng] = nextFloat(rng);
      const posting = postingFor(s, u, v);
      if (posting) {
        emit.push({ type: 'postingAssigned', posting });
        notices.push(`Duty: posted to ${posting.front} (${posting.base.name}).`);
        return { slice: next, rng, emit, notices, interrupt: `Posted to ${posting.front}` };
      }
    }
    if (next.leave) return { slice: next, ...(rng !== s.meta.rngState ? { rng } : {}) };

    const base = missionBase(sx, selectHomeBase(sx));
    // A narrator's proposal the code accepted (B10): assigned now.
    if (next.proposal && canBeAssigned(s)) {
      const p = next.proposal;
      const type = MISSION_TYPES[p.type]!;
      const built = buildMission(sx, { type, world: p.world, base, id: `m${next.seq + 1}`, threadTitle: `Mission: ${p.why}`.slice(0, 80), here: selectCurrentWorld(sx) }, rng);
      rng = built.rng;
      emit.push({ type: 'threadOpened', title: built.mission.threadTitle, stakes: p.why, entityRefs: [] }, { type: 'missionAssigned', mission: built.mission });
      notices.push(`Duty: a mission from the story: ${short(built.mission)}.`);
      return { slice: next, rng, emit, notices, interrupt: `A mission assignment: ${short(built.mission)}` };
    }
    // The daily roll, at midnight, while at base and off duty: story days and skips alike.
    const roll = missionRoll(sx);
    if (roll === null || !canBeAssigned(s) || !selectAtHome(sx)) return { slice: next, ...(rng !== s.meta.rngState ? { rng } : {}) };
    [u, rng] = nextFloat(rng);
    // The days at home count from the same point as the duty card (m9-playtest2b item 2, D-650): the latest of the last mission's end,
    // the last return home and the rank's start; the roll's quiet first days stay.
    if (u >= missionChance(day - offDutyFrom(next, s.ranks.since), roll.median, roll)) return { slice: next, rng };
    // The injury check on every assignment (opt-2 D3).
    const hands = allHandsNow(sx);
    const block = injuryBlock(selectWounds(s), hands !== null);
    if (block) {
      const why = `a ${block.severity} wound to the ${PART[block.part] ?? block.part} (${Math.round(block.healProgress * 100)}% healed)`;
      return { slice: next, rng, emit: [{ type: 'missionHeldBack', why }], notices: [`Duty: an assignment was held back: ${why}.`] };
    }
    [u, rng] = nextFloat(rng);
    const [w, rngW] = nextFloat(rng);
    rng = rngW;
    // A battle type is fought only on the war's fronts (m9-playtest5 item 15).
    const fitted = fitWorldToType(sx, pickMissionType(sx, u), pickWorld(sx, base, w), w);
    const type = fitted.type;
    const world = fitted.world;
    const built0 = buildMission(sx, { type, world, base, id: `m${next.seq + 1}`, here: selectCurrentWorld(sx) }, rng);
    // A Padawan's assignment shaped by the master's trust (D-739): a mission of their own, or lent to another Jedi.
    const built = shapeForPadawan(sx, built0.mission, built0.rng, base);
    rng = built.rng;
    const m = built.mission;
    emit.push(...built.emit);
    const stakes = s.character.path === 'jedi' ? 'The assignment the Order has given you.' : s.character.path === 'sith' ? 'The task your superiors have set you.' : 'The assignment your command has given you.';
    emit.push({ type: 'threadOpened', title: m.threadTitle, stakes, entityRefs: [] }, { type: 'missionAssigned', mission: m });
    notices.push(`Duty: a mission assignment, ${short(m)}${built.how ? ` (${built.how})` : ''}${hands ? ` (all hands: ${hands})` : ''}.`);
    return { slice: next, rng, emit, notices, interrupt: `A mission assignment: ${short(m)}` };
  },
  selectors: { line: selectDutyLine, fitness: selectFitnessLine },
  promptSection: (s) => [selectDutyPromptLine(s), selectMissionPromptLine(s), selectPostingPromptLine(s), selectJediCommandLine(s), selectRankRuleLine(s), selectHomeDayLine(s)].filter(Boolean).join('\n') || null,
};
