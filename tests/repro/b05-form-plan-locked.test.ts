// B5 (REPRO, expected to FAIL on 8cda5ba): the form plan is stuck at "Soresu 2 h, Ataru 1 h" (screenshot 8bb6789e, the sheet's
// "Form plan: Soresu 2 h, Ataru 1 h" on an Initiate who chose nothing).
// Root cause: character.formPlan is written once, by creation (src/turn/campaign.ts:246; features/character/index.ts:31), and
// NO event in the registry changes it afterwards: the character feature's events are trainingPathSet, dominantHandSwitched and
// dominantHandRestored (features/character/index.ts:35-70). The only editor (src/ui/formPlanEditor.ts) is mounted on the
// creation form (src/ui/creationForm.ts:56-57), which hides it for an Initiate (creationForm.ts:234-237: "Form plans open at
// Padawan") and so stores the default (DEFAULT_FORM_PLAN). The sheet shows the stored Knight plan at every rank
// (src/ui/sidePanel.ts:337-343), though an Initiate's plan is not used (scheduler.ts planFor: Shii-Cho only). At Padawan the
// plan becomes 3 fixed hours a day ($planMaster / $planSolo, data/orderRequirements.ts:70-71) with still no way to set it.
// The same holds for mainFormId ("Forms: Shii-Cho"): no event changes it.
import { describe, expect, it } from 'vitest';
import { applyEvents } from '../../src/state/applyEvents';
import { REGISTRY } from '../../src/state/registry';
import { selectPlanForms } from '../../src/features/routines/scheduler';
import { jared } from './_jared';

describe('B5: the form plan', () => {
  it('an Initiate’s stored plan is the creation default, never chosen', async () => {
    const s = (await jared('b5')).state;
    // Passes today: documents the stored default.
    expect(s.character.formPlan).toEqual({ padawan: { soresu: 2, ataru: 1 }, knight: { soresu: 2, ataru: 1 } });
  });

  it('some player event changes the form plan after creation', () => {
    const playerEvents = REGISTRY.flatMap((f) => Object.entries(f.events ?? {}).filter(([, def]) => (def as { sources: readonly string[] }).sources.includes('player')).map(([type]) => type));
    const planEvents = playerEvents.filter((t) => /form.?plan|mainForm/i.test(t));
    expect(planEvents, `player events: ${playerEvents.length}, none names the form plan`).not.toEqual([]);
  });

  it('a Padawan who was created as an Initiate can train the forms they pick (here Makashi 2 h, Shien 1 h)', async () => {
    const s0 = (await jared('b5')).state;
    const s1 = applyEvents(REGISTRY, s0, [{ type: 'rankSet', rank: 'padawan' }], { source: 'engine' }).state;
    // The obvious event shape; anything that sets the plan would do. Today nothing does: the event type does not exist.
    const r = applyEvents(REGISTRY, s1, [{ type: 'formPlanSet', plan: { makashi: 2, shien: 1 } }], { source: 'player' });
    expect.soft(r.rejected.map((x) => x.reason)).toEqual([]);
    expect(selectPlanForms(r.state)).toEqual({ makashi: 2, shien: 1 });
  });
});
