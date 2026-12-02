// m9-playtest7 (Fable's targeted playtest on 6aa92f6, 1 Dec 2026): repro tests, each failing before its fix unless named "guard".
import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../../src/state/registry';
import type { GameState } from '../../src/state/gameState';
import { resolveTurn } from '../../src/turn/resolve';
import { missionChoices } from '../../src/turn/missionTurn';
import { parseShips } from '../../src/features/battles/setup';
import { base } from '../support/schemaSituations';
import { ev, skip, start } from '../support/playtest7';

const onSite = (s: GameState, world: string): GameState => ev(s, [{ type: 'locationIntroduced', name: world, kind: 'planet', region: 'Core Worlds', description: '', moveHere: true }, { type: 'missionArrived', where: 'target' }]).state;

describe('item 1: ship kind words', () => {
  it('"republic patrol ship" in 500 BBY reads as a patrol cruiser; an unknown ship word as the nearest generic kind, never refused', () => {
    const p = parseShips('a republic patrol ship', 'republic', -500);
    expect(p.errors).toEqual([]);
    expect(p.ships.map((x) => x.classId)).toEqual(['genericFrigate']);
    const g = parseShips('two pirate gunships, a smuggler vessel', 'underworld', -500);
    expect(g.errors).toEqual([]);
    expect(g.ships.length).toBe(2);
    expect(g.ships[0]).toEqual({ classId: 'genericCorvette', count: 2 });
    expect(parseShips('a strange alien vessel', 'underworld', -500).ships.length).toBe(1);
  });
});

describe('item 2: a skip that hits an on-site mission', () => {
  it('stops once with "go to it" and "let it lapse"; skipping on lets it lapse and the skip runs on', { timeout: 120_000 }, () => {
    const s0 = onSite(start(base({ rank: 'knight' }), '/mission start investigation Alderaan'), 'Alderaan');
    const day0 = s0.clock.now.day;
    const r1 = resolveTurn(REGISTRY, s0, skip(20));
    expect(r1.draft.timeAdvanced?.interrupted).toMatch(/The mission needs you/);
    const labels = missionChoices(r1.state).map((c) => c.label);
    expect(labels.some((l) => /lapse/.test(l)), labels.join(' | ')).toBe(true);
    expect(labels.some((l) => !/lapse/.test(l))).toBe(true);
    const r2 = resolveTurn(REGISTRY, r1.state, skip(20));
    expect(r2.draft.timeAdvanced?.interrupted ?? '').not.toMatch(/The mission needs you/);
    expect(r2.state.duty.mission).toBeNull();
    expect(r2.state.duty.history.at(-1)!.outcome).toBe('failure');
    expect(r2.state.clock.now.day).toBeGreaterThan(day0 + 1);
  });
});
