// m9-playtest5 repro (Fable overnight playtest, 1 Dec 2026): items 5 and 13.
// Item 5: a posting ignored for a year with no consequence, leave granted away from the posting, at home, and the day after first
// reaching the front. Item 13: a finished mission's thread stays open (so skips offer it and stop on it), and a skip's rolled events
// name NPCs who are on another world. Repro tests only: no fix is in this change.
import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../../src/state/registry';
import { intentSchema } from '../../src/ai/schemas/intent';
import { seedRng } from '../../src/engine/rng';
import type { Wound } from '../../src/engine/wounds';
import { postingFor } from '../../src/features/duty/missions';
import { selectAtPlace } from '../../src/features/duty/home';
import { selectAtHome, selectCurrentWorld, selectHomeBase, selectNpcHere } from '../../src/features/duty/selectors';
import { selectStanding } from '../../src/features/ranks/selectors';
import { selectOpenThreads } from '../../src/features/threads/selectors';
import { rollWorldEvent } from '../../src/features/world';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { runDevCommand } from '../../src/turn/devCommands';
import { missionAfterTurn } from '../../src/turn/missionTurn';
import { resolveTurn } from '../../src/turn/resolve';
import { topOpenThread } from '../../src/turn/skipAhead';
import { base, masterHere } from '../support/schemaSituations';

const ev = (s: GameState, events: object[], source: 'ai' | 'engine' | 'dev' = 'engine') => applyEvents(REGISTRY, s, events, { source });
const testChar = (s: GameState): GameState => ({ ...s, character: { ...s.character, testCharacter: true } });
const intent = (o: object) => intentSchema.parse({ actionType: 'other', targets: [], references: [], unknownNames: [], ...o });
const skip = (days: number) => intent({ actionType: 'train', requestedPacing: days >= 7 ? 'timeSkip' : 'montage', requestedSpan: { amount: days, unit: 'days' } });
const travel = (world: string) => intent({ actionType: 'travel', unknownNames: [world] });
const rest1h = intent({ actionType: 'rest', requestedSpan: { amount: 1, unit: 'hours' } });
const wound = (severity: Wound['severity']): Wound => ({ id: `w-${severity}`, part: 'leftArm', severity, W: 20, stabilized: true, healProgress: 0, day: 0, source: 'test' }) as Wound;
const hurt = (s: GameState, w: Wound): GameState => ({ ...s, health: { ...s.health, wounds: [...s.health.wounds, w] as GameState['health']['wounds'] } });
const dev = (s: GameState, cmd: string): GameState => {
  const r = runDevCommand(REGISTRY, testChar(s), cmd);
  expect(r.ok, r.line).toBe(true);
  return r.state;
};
const atYear = (s0: GameState, bby: number): GameState => {
  const day = s0.clock.now.day + Math.round((3661 - bby) * 368);
  return { ...s0, clock: { ...s0.clock, now: { ...s0.clock.now, day } }, duty: { ...s0.duty, since: day }, ranks: { ...s0.ranks, since: day } };
};
/** A 500 BBY (peace) Jedi Knight at the Temple. */
const peaceKnight = (): GameState => dev(atYear(base({ rank: 'knight' }), 500), '/home');

interface Passed {
  state: GameState;
  /** Every engine event applied over the days. */
  applied: { type: string; [k: string]: unknown }[];
  notices: string[];
  /** Why each skip stopped (the interruption's words). */
  stops: string[];
  /** Each skip's report (the montage report and the engine notes), as text. */
  reports: string;
}
/** Days passed by skips, resumed after each stop, to the target day. */
function pass(s0: GameState, days: number): Passed {
  let s = s0;
  const target = s0.clock.now.day + days;
  const out: Passed = { state: s, applied: [], notices: [], stops: [], reports: '' };
  for (let guard = 0; s.clock.now.day < target && guard < days * 3 + 6; guard++) {
    const r = resolveTurn(REGISTRY, s, skip(target - s.clock.now.day));
    out.applied.push(...r.draft.applied.map((a) => a.event as { type: string }));
    out.notices.push(...r.draft.notices);
    if (r.draft.timeAdvanced?.interrupted) out.stops.push(r.draft.timeAdvanced.interrupted);
    out.reports += `${JSON.stringify(r.draft.jump?.report ?? null)}\n${r.draft.report.join('\n')}\n`;
    s = r.state;
  }
  out.state = s;
  return out;
}
const types = (p: Passed): string[] => p.applied.map((a) => a.type);
/** Standing lost to conduct or to the duty record, however the fix stores it (ranks.reputationPenalty or duty.record.standing). */
const standingDebt = (s: GameState): number => (s.ranks.reputationPenalty ?? 0) - (s.duty.record?.standing ?? 0);

/**
 * The live case: a Jedi Padawan with a master in 3,656 BBY (the Great Galactic War), posted to a front whose base he has reached,
 * back at the Jedi Temple on Coruscant. `nextLeaveIn` is how many days of service at the posting are left before the next leave.
 */
function postedPadawanAtTemple(nextLeaveIn: number): GameState {
  let s = dev(masterHere(atYear(base({ rank: 'padawan' }), 3656)), '/home');
  const drawn = postingFor(s, 0, 0.5);
  expect(drawn, 'a front for the Order in 3,656 BBY').not.toBeNull();
  expect(drawn!.base.planet).not.toBe('Coruscant');
  s = ev(s, [{ type: 'postingAssigned', posting: { ...drawn!, arrived: true, nextLeaveDay: s.clock.now.day + nextLeaveIn } }]).state;
  expect(s.duty.posting).not.toBeNull();
  return s;
}
/** The same Padawan with a leave that has just ended at the Temple (the live "leave ended Day 20 of Month 12, 3,656 BBY"). */
function leaveJustEnded(nextLeaveIn: number): GameState {
  let s = postedPadawanAtTemple(200);
  s = ev(s, [{ type: 'leaveStarted', untilDay: s.clock.now.day }]).state;
  expect(s.duty.leave).not.toBeNull();
  s = ev(s, [{ type: 'leaveEnded', nextLeaveDay: s.clock.now.day + nextLeaveIn }]).state;
  expect(s.duty.leave).toBeNull();
  expect(selectAtPlace(s, s.duty.posting!.base), 'away from the posting').toBe(false);
  expect(selectCurrentWorld(s)).toBe('Coruscant');
  return s;
}

describe('item 5: a posting ignored after leave ends has consequences', () => {
  it("on Day 3 away the master's summons to the posting is fired", { timeout: 120_000 }, () => {
    const s0 = leaveJustEnded(150);
    const seen = new Set(s0.world.log.map((e) => e.id));
    const two = pass(s0, 2);
    const four = pass(two.state, 2);
    const summons = four.state.world.log.filter((e) => !seen.has(e.id) && e.kind === 'summons' && e.day >= s0.clock.now.day + 3 && e.day <= s0.clock.now.day + 4);
    const told = [...four.notices, ...four.stops].filter((n) => /summon/i.test(n));
    expect(summons.length + told.length, `a summons on day 3 away; notices: ${[...two.notices, ...four.notices].join(' | ') || 'none'}`).toBeGreaterThan(0);
    // The summons is the master's, and calls him back to the posting's base.
    const line = [...summons.map((e) => e.summary), ...told].join(' ');
    expect(line).toMatch(/Orren Vash/);
    expect(line.toLowerCase()).toContain(s0.duty.posting!.base.name.replace(/^the /, '').toLowerCase());
  });

  it('on Day 14 away the master fetches him: he is at the posting base, with standing lost', { timeout: 120_000 }, () => {
    const s0 = leaveJustEnded(150);
    const before = selectStanding(s0);
    const p = pass(s0, 15);
    const s = p.state;
    expect(s.duty.posting, 'still posted').not.toBeNull();
    expect(selectAtPlace(s, s0.duty.posting!.base), `fetched to ${s0.duty.posting!.base.name}; he is on ${selectCurrentWorld(s)}; notices: ${p.notices.join(' | ') || 'none'}`).toBe(true);
    expect(standingDebt(s) - standingDebt(s0), 'standing lost for the days away').toBeGreaterThan(0);
    expect(selectStanding(s)).toBeLessThanOrEqual(before);
  });

  it('the standing lost grows with the days away (a return on Day 6 costs less than the fetch on Day 14)', { timeout: 120_000 }, () => {
    const s0 = leaveJustEnded(150);
    const early = pass(s0, 5).state;
    const back = pass(resolveTurn(REGISTRY, early, travel(s0.duty.posting!.base.planet!)).state, 1).state;
    expect(selectAtPlace(back, s0.duty.posting!.base)).toBe(true);
    const fetched = pass(s0, 15).state;
    const lostEarly = standingDebt(back) - standingDebt(s0);
    const lostLate = standingDebt(fetched) - standingDebt(s0);
    expect(lostLate, 'the fetch on Day 14 costs standing').toBeGreaterThan(0);
    expect(lostLate).toBeGreaterThan(lostEarly);
  });

  it('guard: no new mission is assigned while away from the posting', { timeout: 120_000 }, () => {
    const p = pass(leaveJustEnded(150), 13);
    expect(types(p)).not.toContain('missionAssigned');
    expect(p.state.duty.mission).toBeNull();
  });

  it('no leave is granted while away from the posting (on a third world)', { timeout: 120_000 }, () => {
    let s = leaveJustEnded(4);
    s = resolveTurn(REGISTRY, s, travel('Alderaan')).state;
    expect(selectCurrentWorld(s)).toBe('Alderaan');
    expect(selectAtPlace(s, s.duty.posting!.base)).toBe(false);
    const p = pass(s, 8);
    expect(types(p), `notices: ${p.notices.join(' | ')}`).not.toContain('leaveStarted');
    expect(p.state.duty.leave).toBeNull();
  });

  it('no "Leave: a trip home" while already at home (the Jedi Temple)', { timeout: 120_000 }, () => {
    const s = leaveJustEnded(4);
    // At the Order's home, though the posting's base is the duty home now.
    expect(selectCurrentWorld(s)).toBe('Coruscant');
    const p = pass(s, 8);
    expect([...p.notices, ...p.stops].filter((n) => /trip home/i.test(n))).toEqual([]);
    expect(types(p)).not.toContain('leaveStarted');
  });

  it('leave accrues only at the posting: days away do not bring the next leave closer', { timeout: 120_000 }, () => {
    const s0 = leaveJustEnded(8);
    // Seven of the eight days are spent away at the Temple; then he goes back to the base and serves two days there.
    const away = pass(s0, 7);
    const there = resolveTurn(REGISTRY, away.state, travel(s0.duty.posting!.base.planet!));
    const served = pass(there.state, 2);
    const all = [...types(away), ...there.draft.applied.map((a) => String((a.event as { type: string }).type)), ...types(served)];
    expect(selectAtPlace(served.state, s0.duty.posting!.base) || served.state.duty.leave !== null, 'he reached the base').toBe(true);
    expect(all, `notices: ${[...away.notices, ...served.notices].join(' | ')}`).not.toContain('leaveStarted');
    expect(served.state.duty.leave).toBeNull();
    // Eight days of service were owed and at most two or three were served: the next leave is still days off.
    expect(served.state.duty.posting!.nextLeaveDay - served.state.clock.now.day).toBeGreaterThanOrEqual(4);
  });

  it('leave is not granted the day after first reaching the front: the leave clock starts at arrival', { timeout: 120_000 }, () => {
    // Posted from the Temple, the order not yet taken up; the leave clock set at the assignment runs out before he arrives.
    let s = dev(masterHere(atYear(base({ rank: 'padawan' }), 3656)), '/home');
    const drawn = postingFor(s, 0, 0.5)!;
    expect(drawn.arrived).toBe(false);
    s = ev(s, [{ type: 'postingAssigned', posting: { ...drawn, nextLeaveDay: s.clock.now.day + 5 } }]).state;
    const waited = pass(s, 6);
    expect(types(waited), 'no leave before the base is reached').not.toContain('leaveStarted');
    const trip = resolveTurn(REGISTRY, waited.state, travel(drawn.base.planet!));
    const first = pass(trip.state, 3);
    const all = [...trip.draft.applied.map((a) => String((a.event as { type: string }).type)), ...types(first)];
    expect(first.state.duty.posting?.arrived, 'the base was reached').toBe(true);
    expect(all, `notices: ${[...trip.draft.notices, ...first.notices].join(' | ')}`).not.toContain('leaveStarted');
    // The clock runs from the arrival: the first leave is at least the shortest service away.
    expect(first.state.duty.posting!.nextLeaveDay - first.state.clock.now.day).toBeGreaterThan(30);
  });
});

/** A peace Knight whose strike on Ord Mantell succeeded and who is back at the Temple with it (the code ends it at base). */
function missionDoneAtBase(): { s: GameState; title: string } {
  let s = dev(peaceKnight(), '/mission start strike Ord Mantell');
  const title = s.duty.mission!.threadTitle;
  expect(selectOpenThreads(s).map((t) => t.title)).toContain(title);
  s = ev(s, [{ type: 'missionOutcome', outcome: 'success', why: 'test' }]).state;
  s = { ...s, duty: { ...s.duty, mission: { ...s.duty.mission!, leftHome: true, setOut: true } } };
  const r = resolveTurn(REGISTRY, s, rest1h);
  expect(r.draft.applied.map((a) => (a.event as { type: string }).type)).toContain('missionEnded');
  expect(r.state.duty.mission).toBeNull();
  return { s: r.state, title };
}
const threadOf = (s: GameState, title: string) => Object.values(s.threads.byId).find((t) => t.title === title)!;

describe("item 13: a finished mission's thread is closed", () => {
  it('ended back at base: the thread opened at the assignment is no longer open', { timeout: 120_000 }, () => {
    const { s, title } = missionDoneAtBase();
    expect(threadOf(s, title).status, `"${title}"`).not.toBe('open');
  });

  it('cut short (a severe wound): the thread is no longer open', { timeout: 120_000 }, () => {
    const m = dev(peaceKnight(), '/mission start strike Ord Mantell');
    const title = m.duty.mission!.threadTitle;
    const there = resolveTurn(REGISTRY, m, travel('Ord Mantell')).state;
    const evac = missionAfterTurn(REGISTRY, hurt(there, wound('severe')), null, false).state;
    expect(evac.duty.mission).toBeNull();
    expect(threadOf(evac, title).status, `"${title}"`).not.toBe('open');
  });

  it('never set out (given to someone else): the thread is no longer open', { timeout: 120_000 }, () => {
    const m = dev(peaceKnight(), '/mission start strike Ord Mantell');
    const title = m.duty.mission!.threadTitle;
    let s = m;
    for (let i = 0; i < 12 && s.duty.mission; i++) s = resolveTurn(REGISTRY, s, skip(1)).state;
    expect(s.duty.mission, 'given to someone else').toBeNull();
    expect(threadOf(s, title).status, `"${title}"`).not.toBe('open');
  });

  it('ended with the dev command: the thread is no longer open', () => {
    const m = dev(peaceKnight(), '/mission start strike Ord Mantell');
    const title = m.duty.mission!.threadTitle;
    const s = dev(m, '/mission end success');
    expect(threadOf(s, title).status).not.toBe('open');
  });
});

describe('item 13: a skip never offers or stops on a finished mission', () => {
  it('"Skip ahead: <top open thread>" is not the finished mission', { timeout: 120_000 }, () => {
    const { s, title } = missionDoneAtBase();
    expect(topOpenThread(s)?.title ?? null).not.toBe(title);
  });

  it("a skip's rolled world event never names the finished mission (threadTurn: the situation around it changes)", { timeout: 120_000 }, () => {
    const { s, title } = missionDoneAtBase();
    const named: string[] = [];
    for (let i = 0; i < 600; i++) {
      const r = rollWorldEvent(s, seedRng(`thread-${i}`), s.clock.now.day + 1);
      if (r.event && (r.event.summary.includes(title) || (r.reason ?? '').includes(title))) named.push(`${r.event.kind}: ${r.event.summary}`);
    }
    expect(named.slice(0, 3)).toEqual([]);
  });

  it('through skips: the days after never stop on or report the finished mission', { timeout: 120_000 }, () => {
    const { s, title } = missionDoneAtBase();
    // The mission's own end is in the turn that ended it; from here on nothing names it. Duty is switched off so that no new
    // assignment can reuse the title; four seeds of 30 days each.
    const lines: string[] = [];
    for (const seed of ['t1', 't2', 't3', 't4']) {
      const p = pass({ ...s, duty: { ...s.duty, off: true }, meta: { ...s.meta, rngState: seedRng(seed) } }, 30);
      lines.push(...p.notices, ...p.stops, ...p.applied.filter((a) => a.type === 'worldEventRolled').map((a) => String(a['summary'])));
    }
    expect([...new Set(lines.filter((l) => l.includes(title)))].slice(0, 3)).toEqual([]);
  });
});

describe("item 13: a skip's events use only NPCs at the player's location", () => {
  /** A Knight on a front world (Devaron), who met Valin at the Temple and a Sith trooper on Ord Mantell, with one local on Devaron. */
  function onTheFront(): { s: GameState; valin: string; trooper: string; local: string } {
    let s = dev(atYear(base({ rank: 'knight' }), 3656), '/home');
    const intro = (name: string, role: string, faction: string): string => {
      s = ev(s, [{ type: 'npcIntroduced', name, species: 'human', faction, role, description: '' }], 'ai').state;
      return Object.values(s.npcs.byId).find((n) => n.name === name)!.id;
    };
    const valin = intro('Valin Dray', 'jediKnight', 'jediOrder');
    s = ev(s, [{ type: 'locationIntroduced', name: 'Ord Mantell', kind: 'planet', region: 'Mid Rim', description: '', moveHere: true }], 'ai').state;
    const trooper = intro('Trooper Kessh', 'sithTrooper', 'sithEmpire');
    s = ev(s, [{ type: 'locationIntroduced', name: 'Devaron', kind: 'planet', region: 'Colonies', description: '', moveHere: true }], 'ai').state;
    const local = intro('Sergeant Dax', 'soldier', 'republic');
    s = { ...s, pacing: { ...s.pacing, scene: { ...s.pacing.scene, presentNpcIds: [local] } } };
    return { s, valin, trooper, local };
  }

  it('the presence rule already knows who is elsewhere (guard)', () => {
    const { s, valin, trooper, local } = onTheFront();
    expect(selectCurrentWorld(s)).toBe('Devaron');
    expect(selectAtHome(s), `home: ${selectHomeBase(s)?.name}`).toBe(false);
    expect(selectNpcHere(s, s.npcs.byId[valin]!)).toBe(false);
    expect(selectNpcHere(s, s.npcs.byId[trooper]!)).toBe(false);
    expect(selectNpcHere(s, s.npcs.byId[local]!)).toBe(true);
  });

  it('the daily roll (rollWorldEvent) never picks an NPC on another world', { timeout: 120_000 }, () => {
    const { s, valin, trooper } = onTheFront();
    const wrong: string[] = [];
    for (let i = 0; i < 600; i++) {
      const r = rollWorldEvent(s, seedRng(`npc-${i}`), s.clock.now.day + 1);
      if (!r.event) continue;
      const names = [s.npcs.byId[valin]!.name, s.npcs.byId[trooper]!.name];
      if (r.event.refs.includes(valin) || r.event.refs.includes(trooper) || names.some((n) => r.event!.summary.includes(n))) wrong.push(`${r.event.kind}: ${r.event.summary}`);
    }
    expect([...new Set(wrong)].slice(0, 6)).toEqual([]);
  });

  it("through skips on the front: no event line names Valin (at the Temple) or the Sith trooper (on Ord Mantell)", { timeout: 120_000 }, () => {
    const { s, valin, trooper } = onTheFront();
    const names = [s.npcs.byId[valin]!.name, s.npcs.byId[trooper]!.name];
    const rolled: string[] = [];
    const told: string[] = [];
    // Duty switched off (no posting or mission moves him); four seeds of 30 days each.
    for (const seed of ['n1', 'n2', 'n3', 'n4']) {
      const p = pass({ ...s, duty: { ...s.duty, off: true }, meta: { ...s.meta, rngState: seedRng(seed) } }, 30);
      expect(selectCurrentWorld(p.state)).toBe('Devaron');
      rolled.push(...p.applied.filter((a) => a.type === 'worldEventRolled').map((a) => `${String(a['kind'])}: ${String(a['summary'])}`));
      told.push(...p.notices, ...p.stops);
    }
    expect(rolled.length, 'events were rolled').toBeGreaterThan(0);
    expect([...new Set(rolled.filter((l) => names.some((n) => l.includes(n))))].slice(0, 6)).toEqual([]);
    expect([...new Set(told.filter((l) => names.some((n) => l.includes(n))))].slice(0, 6)).toEqual([]);
  });
});
