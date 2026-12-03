// m9-formplan (Jared, 2 Dec 2026; m9-adaptation G17-G19): an Initiate's saved form plan becomes the main and second form at the
// promotion to Padawan (or Sith apprentice), before the first Padawan training session, so the D-460 specialty transfer, missions'
// "main form" and the mentor's dueling field read the planned main form. With no saved plan, today's default stays.
import { describe, expect, it } from 'vitest';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { jared } from '../repro/_jared';
import { selectPlannedMainForm } from '../../src/features/character/selectors';

const player = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'player' });
const engine = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'engine' });

describe('G17-G18: the plan applies at promotion', () => {
  it('an Initiate who saved Soresu 2 h, Ataru 1 h fights in Soresu from the promotion on', async () => {
    const s0 = (await jared('fp1')).state;
    expect(s0.ranks.rank).toBe('initiate');
    const before = s0.character.mainFormId ?? null;
    const planned = player(s0, [{ type: 'formPlanSet', plan: { soresu: 2, ataru: 1 } }]);
    expect(planned.rejected).toEqual([]);
    // The Initiate keeps the curriculum form until Padawan.
    expect(planned.state.character.mainFormId ?? null).toBe(before);
    const promoted = engine(planned.state, [{ type: 'padawanChosen' }]);
    expect(promoted.rejected).toEqual([]);
    expect(promoted.state.ranks.rank).toBe('padawan');
    expect(promoted.state.character.mainFormId).toBe('soresu');
    expect(promoted.state.character.secondFormId).toBe('ataru');
  });
  it('the same through rankSet', async () => {
    const s0 = (await jared('fp2')).state;
    const planned = player(s0, [{ type: 'formPlanSet', plan: { makashi: 3 } }]).state;
    const promoted = engine(planned, [{ type: 'rankSet', rank: 'padawan' }]).state;
    expect(promoted.character.mainFormId).toBe('makashi');
  });
  it('with no saved plan the default stays', async () => {
    const s0 = (await jared('fp3')).state;
    const none = { ...s0, character: { ...s0.character, formPlan: null } };
    const promoted = engine(none, [{ type: 'padawanChosen' }]).state;
    expect(promoted.character.mainFormId ?? null).toBe(s0.character.mainFormId ?? null);
  });
});

describe('G19: the Character card names the main form from Padawan', () => {
  it("an Initiate's card reads the plan's largest form", async () => {
    const s0 = (await jared('fp4')).state;
    const planned = player(s0, [{ type: 'formPlanSet', plan: { soresu: 2, ataru: 1 } }]).state;
    expect(selectPlannedMainForm(planned)).toBe('soresu');
    expect(selectPlannedMainForm({ ...planned, character: { ...planned.character, formPlan: null } })).toBeNull();
  });
});
