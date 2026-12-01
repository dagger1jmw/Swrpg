// m9-playtest2b (Jared, 30 Nov 2026): the survey's 5 hours (D-649), the mission roll's count (D-650), the Trials projection (D-651).
import { describe, expect, it } from 'vitest';
import { FORM_TRANSFER_HOURS } from '../../src/data/progression.config';
import { missionChance, missionMedian } from '../../src/features/duty/rules';
import { offDutyFrom, selectOffDutyDays } from '../../src/features/duty/selectors';
import { selectExactAge } from '../../src/features/character/selectors';
import { selectTrialBlock } from '../../src/features/ranks/selectors';
import { advanceByRoutine } from '../../src/state/advanceRoutine';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { projectInitiateTrials } from '../../src/state/trialsProjection';
import { jared } from '../repro/_jared';
import { devCharacter } from '../support/fightHarness';
import { base } from '../support/schemaSituations';

const II_VI = ['makashi', 'soresu', 'ataru', 'djemSo', 'niman'].map((skillId) => ({ skillId, weight: 1 }));

describe('item 1: the fundamentals arrive over 5 hours', () => {
  it('FORM_TRANSFER_HOURS is 5', () => expect(FORM_TRANSFER_HOURS).toBe(5));
});

describe('item 2: the daily mission roll counts from the duty card’s point', () => {
  // The day hook rolls missionChance(day - offDutyFrom(duty, ranks.since), median): the same count as the card (D-650).
  const padawan = base({ rank: 'padawan' });
  const median = missionMedian(padawan)!;
  const today = padawan.clock.now.day;
  const chance = (s: GameState): number => missionChance(today - offDutyFrom(s.duty, s.ranks.since), median);
  const at = (homeDays: number, rankDays: number): GameState => ({ ...padawan, duty: { ...padawan.duty, since: today - 1277, homeArrived: today - homeDays }, ranks: { ...padawan.ranks, since: today - rankDays } });
  it('a new Padawan is not at the top of the hazard curve; the quiet first days stay', () => {
    const top = missionChance(1277, median);
    expect(chance(at(1277, 1))).toBe(0);
    expect(chance(at(1, 1277))).toBe(0);
    expect(chance(at(1277, 5))).toBeLessThan(top / 4);
    expect(selectOffDutyDays({ ...at(1277, 5), clock: padawan.clock })).toBe(5);
  });
  it('a long stay at home still raises it', () => {
    expect(chance(at(120, 120))).toBeGreaterThan(chance(at(10, 10)));
    expect(chance(at(120, 120))).toBeGreaterThan(0);
  });
});

describe('item 3: the Trials projection', () => {
  it('names the age the Trials open at on the current routine (Jared, as measured)', async () => {
    const s = (await jared('p2b-3')).state;
    const p = projectInitiateTrials(REGISTRY, s, s.routines.active)!;
    expect(p.openAge).not.toBeNull();
    expect(p.line).toMatch(/^On this routine the Initiate Trials open at about 10\.\d$/);
    expect(p.warning).toBeNull();
    // The real skip agrees.
    let live = s;
    for (let i = 0; i < 400 && (selectExactAge(live) < 9.9 || selectTrialBlock(live, 'initiate') !== null); i++) live = advanceByRoutine(REGISTRY, live, { untilAbs: (live.clock.now.day + 7) * 86_400 + 6 * 3600, reason: 'montage', jump: true }).state;
    expect(Math.abs(selectExactAge(live) - p.openAge!)).toBeLessThan(0.1);
  }, 120_000);
  it('the Average with Forms II-VI as priorities from 7 gets the warning, naming Shii-Cho and the change', async () => {
    const s0 = await devCharacter('initiate', 7, { year: -3661, month: 1, day: 1 });
    const routine = { ...s0.routines.active, priorities: II_VI };
    const s = applyEvents(REGISTRY, s0, [{ type: 'routineSet', routine }] as never, { source: 'player' }).state;
    const p = projectInitiateTrials(REGISTRY, s, routine)!;
    console.info(`[playtest2b] ${p.line}; ${p.warning}`);
    expect(p.openAge).toBeNull();
    expect(p.line).toMatch(/do not open before the Service Corps age \(13\)/);
    expect(p.warning).toMatch(/^Shii-Cho reaches only \d+ by 13 \(24 needed\).*give the saber class back its hour \(no priorities, or Shii-Cho only\) or add Shii-Cho/);
  }, 120_000);
  it('none once the Trials are open or past them', async () => {
    const s = (await devCharacter('padawan', 14));
    expect(projectInitiateTrials(REGISTRY, s, s.routines.active)).toBeNull();
  });
});
