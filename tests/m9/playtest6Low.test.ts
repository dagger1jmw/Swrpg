// m9-playtest6 items 10 to 16 (Fable's mission playtest on da91c11): wording, the fleet screen, duplicates, the blade's colour, a
// world thread's stops, the skip's day labels and casualty figures.
import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../../src/state/registry';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { runDevCommand } from '../../src/turn/devCommands';
import { missionEndLine } from '../../src/turn/missionTurn';
import { selectMissionCard } from '../../src/features/duty/selectors';
import { buildShips, genericCrew } from '../../src/features/battles/setup';
import { possessive } from '../../src/features/battles/rules';
import { fleetMap, fleetSide, startFleet } from '../../src/engine/fleetBattle';
import { newShip } from '../../src/engine/ships';
import { seedRng } from '../../src/engine/rng';
import { buildPlayerFighter } from '../../src/features/combat/build';
import { rollWorldEvent } from '../../src/features/world';
import { daysWords } from '../../src/state/montageReport';
import { CASUALTY_SPREAD, casualtyFigure } from '../../src/features/battles/index';
import { base, masterHere } from '../support/schemaSituations';

const ev = (s: GameState, events: object[], source: 'ai' | 'engine' | 'dev' = 'engine') => applyEvents(REGISTRY, s, events, { source });
const start = (s: GameState, cmd: string): GameState => {
  const r = runDevCommand(REGISTRY, { ...s, character: { ...s.character, testCharacter: true } }, cmd);
  expect(r.ok, r.line).toBe(true);
  return r.state;
};

describe('item 10: wording', () => {
  it('a Padawan on a mission with the master serves "alongside your master", never "alongside no military unit"', { timeout: 60_000 }, () => {
    const s = start(masterHere(base({ rank: 'padawan' })), '/mission start investigation Alderaan');
    const role = selectMissionCard(s)?.role ?? '';
    expect(role).not.toMatch(/no military unit/);
    if (/master/.test(role)) expect(role).toBe('alongside your master');
  });
  it('a failed mission "has failed"; a title that names its world is not followed by the world again', { timeout: 60_000 }, () => {
    const s0 = start(base({ rank: 'knight' }), '/mission start strike Alderaan');
    const failed = ev(s0, [{ type: 'missionOutcome', outcome: 'failure', why: 'test' }, { type: 'missionEnded', how: 'back at base', outcome: 'failure' }]).state;
    const line = missionEndLine(s0, failed, [])!.line;
    expect(line).toMatch(/has failed/);
    expect(line).not.toMatch(/is failed/);
    expect(line).not.toMatch(/\(Alderaan\)/);
  });
});

describe('item 11: the fleet screen', () => {
  it('each class is numbered once across a side (Fury 1-5, never Fury 1-3 and Fury 1-2)', () => {
    const names = buildShips('e', [{ classId: 'fury', count: 3 }, { classId: 'fury', count: 2 }], genericCrew('navy'), (_c, i) => `Fury ${i + 1}`).map((x) => x.name);
    expect(names).toEqual(['Fury 1', 'Fury 2', 'Fury 3', 'Fury 4', 'Fury 5']);
  });
  it('the map header keeps both brackets with long side names', () => {
    const a = fleetSide('the Republic task force', [newShip('a0', 'thranta', 50)]);
    const b = fleetSide('the Sith Empire strike group', [newShip('b0', 'fury', 50)], { formation: 'exchange' });
    const header = fleetMap(startFleet(a, b, seedRng('m'))).split('\n')[1]!;
    expect(header.length).toBeLessThanOrEqual(40);
    expect(header).toMatch(/\[Line\]/);
    expect(header.match(/\[/g)!.length).toBe(header.match(/\]/g)!.length);
  });
  it('a possessive of a name in s is never "s\'s"', () => {
    expect(possessive('the Republic ships')).toBe("the Republic ships'");
    expect(possessive('Fury 2')).toBe("Fury 2's");
  });
});

describe('item 12: duplicates', () => {
  it('the mission card lists each complication once', { timeout: 60_000 }, () => {
    let s = start(base({ rank: 'knight' }), '/mission start investigation Alderaan');
    s = ev(s, [{ type: 'locationIntroduced', name: 'Alderaan', kind: 'planet', region: 'Core Worlds', description: '', moveHere: true }, { type: 'missionArrived', where: 'target' }]).state;
    // Two separate turns (one batch merges identical events).
    for (let i = 0; i < 2; i++) s = ev(s, [{ type: 'missionStageResolved', success: false, why: 'x', complication: 'the trail goes cold' }]).state;
    expect(s.duty.mission!.complications).toHaveLength(2);
    expect(selectMissionCard(s)!.complications).toEqual(['the trail goes cold']);
  });
});

describe("item 13: the blade's colour", () => {
  it("the fight reads the character's own lightsaber's colour", () => {
    const s = base({ rank: 'knight' });
    const built = ev(s, [{ type: 'lightsaberAdded', crystalId: 'adegan', crystalName: 'Ilum crystal', colour: 'green', design: { style: 'standard', material: 'steel', length: 'standard', emitter: 'standard' } }]).state;
    expect(buildPlayerFighter(built).bladeColor).toBe('green');
  });
});

describe('item 14: a world thread stops a skip once per change', () => {
  it('a thread that has had its turn rolls no other until the story moves it on', () => {
    let s = ev(base({ rank: 'knight' }), [{ type: 'threadOpened', title: 'Unrest on Devaron', stakes: 'x', entityRefs: [] }], 'ai').state;
    const t = Object.values(s.threads.byId).find((x) => x.title === 'Unrest on Devaron')!;
    const turned = (st: GameState): number => {
      let n = 0;
      for (let i = 0; i < 6000; i++) {
        const r = rollWorldEvent(st, seedRng(`w${i}`), st.clock.now.day + 1);
        if (r.event?.kind === 'threadTurn') n++;
      }
      return n;
    };
    expect(turned(s), 'an open thread can turn').toBeGreaterThan(0);
    s = { ...s, world: { ...s.world, log: [...s.world.log, { id: 'w1', day: s.clock.now.day, kind: 'threadTurn', significant: true, refs: [t.id], summary: 'x', narratedTurn: null }] } };
    expect(turned(s), 'once turned, no other turn until it changes').toBe(0);
    // The story moves it on: it can turn again.
    s = { ...s, world: { ...s.world, log: s.world.log.map((e) => (e.id === 'w1' ? { ...e, narratedTurn: 0 } : e)) }, threads: { ...s.threads, byId: { ...s.threads.byId, [t.id]: { ...t, lastTurn: 3 } } } };
    expect(turned(s)).toBeGreaterThan(0);
  });
});

describe("item 15: the skip's day labels", () => {
  it('days of rest or held prisoner are never called training days', () => {
    expect(daysWords({ trainingDays: 0, restDays: 7 })).toBe('7 days of rest');
    expect(daysWords({ trainingDays: 0, restDays: 0, captiveDays: 5 })).toBe('5 days held prisoner');
    expect(daysWords({ trainingDays: 5, restDays: 2 })).toBe('5 training days, 2 rest or recovery days');
  });
});

describe('item 16: casualty figures', () => {
  it('drawn per battle: the same losses in two battles give different figures, within the spread', () => {
    const a = casualtyFigure(2667, 'c:ground-1:player:casualties');
    const b = casualtyFigure(2667, 'c:ground-2:player:casualties');
    expect(a).not.toBe(b);
    for (const x of [a, b]) expect(Math.abs(x - 2667)).toBeLessThanOrEqual(2667 * CASUALTY_SPREAD + 1);
    expect(casualtyFigure(0, 'x')).toBe(0);
  });
});
