// m9-overnight 1G18 (report): AI calls per bout when a spar starts with its first bout played (each narrated beat is one call; quiet beats none).
import { it } from 'vitest';
import { REGISTRY } from '../../src/state/registry';
import { resolveTurn } from '../../src/turn/resolve';
import { runDevCommand } from '../../src/turn/devCommands';
import { seedRng } from '../../src/engine/rng';
import type { CombatActionInput } from '../../src/turn/record';
import { devCharacter } from '../support/fightHarness';

it('calls per bout', async () => {
  const rows: string[] = [];
  for (const [rank, age] of [['padawan', 16], ['knight', 30]] as const) {
    const base = await devCharacter(rank, age);
    let calls1 = 0;
    let turns1 = 0;
    let ex1 = 0;
    let rest = 0;
    let restBouts = 0;
    const N = 20;
    for (let i = 0; i < N; i++) {
      let s = runDevCommand(REGISTRY, { ...base, meta: { ...base.meta, rngState: seedRng(`spar${rank}${i}`) } }, '/fight 1 duelist at 0 stakes spar').state;
      let t = 0;
      let calls = 0;
      for (; t < 300; t++) {
        const r = resolveTurn(REGISTRY, s, null, { beat: { action: 'continue' } as CombatActionInput });
        s = r.state;
        if (r.draft.combat && !r.draft.combat.quiet) calls++;
        const sess = s.combat.active?.session ?? s.combat.last?.session;
        if (!s.combat.active || (sess && sess.bouts.length >= 1)) break;
      }
      const sess = s.combat.active?.session ?? s.combat.last?.session;
      calls1 += calls;
      turns1 += t + 1;
      ex1 += sess?.bouts[0]?.exchanges ?? 0;
      if (s.combat.active) {
        const r = resolveTurn(REGISTRY, s, null, { beat: { action: 'resolve' } as CombatActionInput });
        rest += r.draft.combat && !r.draft.combat.quiet ? 1 : 0;
        restBouts += (r.state.combat.last?.session?.bouts.length ?? 1) - 1;
      }
    }
    rows.push(`${rank} ${age} vs a duelist at 0 (n ${N}): first bout played: ${(ex1 / N).toFixed(1)} exchanges in ${(turns1 / N).toFixed(1)} turns, ${(calls1 / N).toFixed(1)} AI calls (narrated beats); Spar it out: ${(rest / N).toFixed(2)} calls for ${(restBouts / N).toFixed(1)} more bouts`);
  }
  console.log(rows.join('\n'));
}, 900000);
