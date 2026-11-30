// B1 (REPRO, expected to FAIL on 8cda5ba): a bout between two Initiates in the Temple is begun as a real fight.
// Evidence: screenshots 858810a4 / d6847a2b / 0770e8af / 8bb6789e ("Fight · serious", Kalo "fighting · lightsaber",
// Kalo 0/34 and still fighting, "left arm (severed)", "The opponent's choice: taken captive").
// Root cause: src/turn/resolve.ts:334-338 starts every fight intent with a named NPC as stakes 'serious' and nothing else
// is checked; src/features/combat/index.ts:505-515 stores the narrator's own stakes for combatStarted unchecked.
import { describe, expect, it } from 'vitest';
import type { DuelState } from '../../src/engine/duel';
import { applyEvents } from '../../src/state/applyEvents';
import { REGISTRY } from '../../src/state/registry';
import { resolveTurn } from '../../src/turn/resolve';
import { jared, withKalo } from './_jared';

const fightIntent = (kalo: string) => ({ actionType: 'fight', targets: [kalo], references: [], unknownNames: [] }) as never;

describe('B1: a spar between two Initiates', () => {
  it('path 1: the choice "Spar with Kalo" (intent fight, target Kalo) is a spar with training sabers', async () => {
    const s = await jared('b1');
    const k = withKalo(s.state);
    const r = resolveTurn(REGISTRY, k.state, fightIntent(k.kalo), { text: 'Spar with Kalo in the training hall' });
    const active = r.state.combat.active!;
    const duel = active.duel as DuelState;
    // What the screenshot shows instead: serious, no sparring mode, Kalo with a lightsaber against a training saber.
    expect.soft(active.stakes, 'stakes').toBe('spar');
    expect.soft(active.ctx.sparring, 'sparring mode').toBe('trainingSaber');
    expect.soft(duel.a.weapon, "the player's weapon").toBe('trainingSaber');
    expect.soft(duel.opponents[0]!.weapon, "Kalo's weapon").toBe('trainingSaber');
    expect.soft(active.session, 'a spar keeps a session (bouts won and lost)').not.toBeNull();
  });

  it('path 2: a narrator combatStarted with stakes "serious" against a fellow Initiate in the Temple is not taken as given', async () => {
    const s = await jared('b1');
    const k = withKalo(s.state);
    const r = applyEvents(REGISTRY, k.state, [{ type: 'combatStarted', opponentRefs: [k.kalo], stakes: 'serious', terrainTags: ['flatFloor'] }], { source: 'ai' });
    // Today: accepted as sent (no rejection, pending.stakes === 'serious').
    const pending = r.state.combat.pending;
    expect(r.rejected.length > 0 || pending?.stakes === 'spar', `stakes stored: ${pending?.stakes}`).toBe(true);
  });

  it('over 12 seeds, no bout with a fellow Initiate severs a limb, leaves a mortal wound or ends in captivity', async () => {
    const bad: string[] = [];
    for (let i = 0; i < 12; i++) {
      const s = await jared(`seed${i}`);
      const k = withKalo(s.state);
      let r = resolveTurn(REGISTRY, k.state, fightIntent(k.kalo), { text: 'Spar with Kalo' });
      for (let n = 0; r.state.combat.active && n < 50; n++) r = resolveTurn(REGISTRY, r.state, null, { beat: { action: 'resolve' } });
      const last = r.state.combat.last!;
      const wounds = r.state.health.wounds as { part: string; severity: string; severed?: boolean }[];
      const severed = wounds.filter((w) => w.severed).map((w) => w.part);
      const mortal = wounds.some((w) => w.severity === 'mortal');
      if (severed.length || mortal || last.playerFate === 'captured') bad.push(`seed${i}: ${last.outcome}/${last.reason}, fate ${last.playerFate}${severed.length ? `, severed ${severed.join('+')}` : ''}${mortal ? ', mortal wound' : ''}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('for contrast: in the trainingSaber spar the same partner goes down at Vitality 0 (duel.ts:1112-1115), in a real fight never (health.md §3)', async () => {
    const s = await jared('b1');
    const k = withKalo(s.state);
    const spar = applyEvents(REGISTRY, k.state, [{ type: 'fightBegun', fromPending: false, opponentRefs: [k.kalo], stakes: 'spar' }], { source: 'engine' }).state;
    expect(spar.combat.active!.ctx.sparring).toBe('trainingSaber');
    expect((spar.combat.active!.duel as DuelState).opponents[0]!.weapon).toBe('trainingSaber');
  });
});
