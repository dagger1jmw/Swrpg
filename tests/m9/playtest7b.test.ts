// m9-playtest7 items 3 to 12 (Fable's targeted playtest on 6aa92f6): repro tests, each failing before its fix unless named "guard".
import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../../src/state/registry';
import type { GameState } from '../../src/state/gameState';
import { seedRng } from '../../src/engine/rng';
import { advanceTime } from '../../src/state/advanceTime';
import { resolveTurn } from '../../src/turn/resolve';
import { checkNarration } from '../../src/turn/narrationCheck';
import { placesLeftBehind } from '../../src/turn/pipeline';
import { projectInitiateTrials } from '../../src/state/trialsProjection';
import { selectDaysUntilTrialsOpen, TRIALS_SKIP_MARGIN_DAYS } from '../../src/features/ranks/selectors';
import { selectExactAge } from '../../src/features/character/selectors';
import { fitWorldToType, postingFor } from '../../src/features/duty/missions';
import { MISSION_TYPES } from '../../src/data/missions.config';
import { base, masterHere } from '../support/schemaSituations';
import { jared } from '../repro/_jared';
import { atYear, ev, skip, start } from '../support/playtest7';

describe('item 3: the Trials estimate', () => {
  it("the skip plans to the card's projected age (and a week), not to the Service Corps bound", { timeout: 300_000 }, async () => {
    const s = (await jared('p7-trials')).state;
    const bound = selectDaysUntilTrialsOpen(s)!;
    const proj = projectInitiateTrials(REGISTRY, s, s.routines.active)!;
    expect(proj.openAge, proj.line).not.toBeNull();
    const planned = selectDaysUntilTrialsOpen(s, proj.openAge)!;
    expect(planned).toBeLessThan(bound);
    expect(Math.abs(planned - ((proj.openAge! - selectExactAge(s)) * 368 + TRIALS_SKIP_MARGIN_DAYS))).toBeLessThanOrEqual(2);
  });
});

describe('item 4: routine summons in a long skip', () => {
  it("an Initiate's routine Temple summons is attended, noted, and never stops the skip", { timeout: 300_000 }, () => {
    let attended = 0;
    for (let i = 0; i < 12 && attended === 0; i++) {
      const s0 = start(base({ rank: 'initiate' }), '/home');
      let s: GameState = { ...s0, ranks: { ...s0.ranks, told: { trialsOpen: s0.clock.now.day } }, meta: { ...s0.meta, rngState: seedRng(`sum-${i}`) } };
      const end = s.clock.now.day + 300;
      for (let k = 0; k < 20 && s.clock.now.day < end; k++) {
        const r = resolveTurn(REGISTRY, s, skip(end - s.clock.now.day));
        expect(r.draft.timeAdvanced?.interrupted ?? '').not.toMatch(/summons you/);
        // Noted in the montage (the world log keeps only its last 50 entries).
        attended += (JSON.stringify(r.draft.jump?.report ?? {}).match(/attended: /g) ?? []).length + (r.draft.notices.join(' ').match(/attended: /g) ?? []).length;
        s = r.state;
      }
      expect(s.world.log.some((e) => e.kind === 'summons')).toBe(false);
    }
    expect(attended, 'some summons were attended').toBeGreaterThan(0);
  });
});

describe('item 5: infection needs neglect', () => {
  const blade = (day: number) => ({ id: 'w-arm', part: 'leftArm', severity: 'moderate', W: 14, stabilized: false, healProgress: 0, day, source: 'test', cause: 'blade' });
  const day = (s: GameState) => advanceTime(REGISTRY, s, { seconds: 86_400, reason: 't', source: 'turnDraft' }).state;
  it('at a fleet base the wound is dressed and never infects', { timeout: 60_000 }, () => {
    let s = ev(base({ rank: 'knight' }), [{ type: 'locationIntroduced', name: 'Devaron', kind: 'planet', region: 'Colonies', description: '', moveHere: false }, { type: 'locationIntroduced', name: 'the fleet base at Devaron', kind: 'building', region: 'Colonies', parentRef: 'Devaron', description: '', moveHere: true }]).state;
    s = { ...s, health: { ...s.health, wounds: [blade(s.clock.now.day)] } } as GameState;
    for (let i = 0; i < 5; i++) s = day(s);
    const w = s.health.wounds.find((x) => x.id === 'w-arm');
    expect(w, 'still healing').toBeDefined();
    expect(w!.infected ?? false).toBe(false);
    expect(w!.treated).toBe(true);
  });
  it('guard: alone in the wilds the wound stays untreated (it can infect)', { timeout: 60_000 }, () => {
    let s = ev(base({ rank: 'knight' }), [{ type: 'locationIntroduced', name: 'Dantooine', kind: 'planet', region: 'Outer Rim Territories', description: '', moveHere: false }, { type: 'locationIntroduced', name: 'the open plains', kind: 'wilderness', region: 'Outer Rim Territories', parentRef: 'Dantooine', description: '', moveHere: true }]).state;
    s = { ...s, health: { ...s.health, wounds: [blade(s.clock.now.day)] } } as GameState;
    s = day(s);
    expect(s.health.wounds.find((x) => x.id === 'w-arm')!.treated ?? false).toBe(false);
  });
});

describe('item 6: a battle ship is never a location', () => {
  it('after a ship battle in an allied ship, the player is back where they were', { timeout: 120_000 }, () => {
    const s0 = atYear(base({ rank: 'knight' }), 500);
    const where = s0.locations.currentId;
    let s = ev(s0, [{ type: 'shipBattleProposed', what: 'enemy: two pirate gunships; allies: a republic patrol ship' }]).state;
    expect(s.battles.active, 'the battle opened').not.toBeNull();
    expect((s.battles.active as { fromPlaceId?: string | null }).fromPlaceId).toBe(where);
    for (let i = 0; i < 200 && s.battles.active; i++) s = ev(s, [{ type: 'battleOrdered', auto: true }], 'player').state;
    expect(s.battles.active).toBeNull();
    if (!s.world.captivity) expect(s.locations.currentId).toBe(where);
  });
});

describe('item 7: peacetime labels', () => {
  it('a handful of ships is a "Ship fight" under the senior captain, the sides named by their forces; a second start is dropped silently', { timeout: 60_000 }, () => {
    const s0 = atYear(base({ rank: 'knight' }), 500);
    const s = ev(s0, [{ type: 'shipBattleProposed', what: 'enemy: two pirate gunships; allies: a republic patrol ship' }]).state;
    const b = s.battles.active as { shipFight?: boolean; player: { name: string; commander: { name: string } }; enemy: { name: string } };
    expect(b.shipFight).toBe(true);
    expect(b.player.commander.name).toBe('the senior captain');
    expect(b.enemy.name).not.toMatch(/underworld/);
    const again = ev(s, [{ type: 'shipBattleProposed', what: 'enemy: two pirate gunships', fromNarrator: true }]);
    expect(again.rejected).toEqual([]);
  });
});

describe('item 8: the posting summons count', () => {
  it('posted on day N, the summons comes on day N+3 and says 3 days', { timeout: 120_000 }, () => {
    let s = start(masterHere(atYear(base({ rank: 'padawan' }), 3656)), '/home');
    const posted = s.clock.now.day;
    s = ev(s, [{ type: 'postingAssigned', posting: { ...postingFor(s, 0, 0.5)!, nextLeaveDay: posted + 120 } }]).state;
    const r = resolveTurn(REGISTRY, s, skip(10));
    expect(r.draft.timeAdvanced?.interrupted).toMatch(/summons you to report/);
    expect(r.state.clock.now.day).toBe(posted + 3);
    expect(JSON.stringify(r.draft)).toMatch(/3 days since you were posted/);
  });
});

describe('item 9: after a fetch', () => {
  it('no "Resume the skip" from before the fetch; choices naming the Temple are dropped', { timeout: 120_000 }, () => {
    let s = start(masterHere(atYear(base({ rank: 'padawan' }), 3656)), '/home');
    s = ev(s, [{ type: 'postingAssigned', posting: { ...postingFor(s, 0, 0.5)!, nextLeaveDay: s.clock.now.day + 120 } }]).state;
    const before = s;
    let r = resolveTurn(REGISTRY, s, skip(30));
    for (let i = 0; i < 6 && !/fetch/.test(r.draft.timeAdvanced?.interrupted ?? ''); i++) r = resolveTurn(REGISTRY, r.state, skip(30));
    expect(r.draft.timeAdvanced?.interrupted).toMatch(/fetch/);
    expect(r.state.duty.resume).toBeNull();
    expect(placesLeftBehind(before, r.state)).toContain('Temple');
  });
});

describe('item 10: mission targets', () => {
  it('in 3,661 BBY a strike goes to a front, never Corellia or Duro; a rescue may go there', { timeout: 60_000 }, () => {
    const s = start(base({ rank: 'knight' }), '/home');
    for (const world of ['Corellia', 'Duro']) {
      const strike = fitWorldToType(s, MISSION_TYPES['strike']!, world, 0.5);
      expect(strike.world, `a strike drawn for ${world}`).not.toBe(world);
      expect(fitWorldToType(s, MISSION_TYPES['rescue']!, world, 0.5)).toEqual({ type: MISSION_TYPES['rescue'], world });
    }
    expect(ev(s, [{ type: 'missionProposed', missionType: 'strike', world: 'Corellia', why: 'a Sith cell' }], 'ai').rejected.map((x) => x.reason).join(' ')).toMatch(/fronts/);
  });
});

describe('item 12: dayCountWrong on "For twelve days"', () => {
  it('a count of days since the last assignment is right; another count is still caught', () => {
    const d = { combat: null, applied: [], checks: [], intent: null, jump: { level: 'montage', report: { daysCompleted: 3, trainingDays: 3, restDays: 0, requestedDays: 3 } }, timeAdvanced: { seconds: 3 * 86_400, requested: 3 * 86_400, reason: 'x' } } as never;
    expect(checkNarration('For twelve days you have drilled at the Temple.', d, false, { player: [], past: [12] }).map((i) => i.kind)).not.toContain('dayCountWrong');
    expect(checkNarration('For twelve days you have drilled at the Temple.', d, false, { player: [], past: [9] }).map((i) => i.kind)).toContain('dayCountWrong');
  });
});
