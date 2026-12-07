// m9-overnight 4.5 (report): constraint fights by outcome (escaped, killed, captured, won, other), the player trying the one exploit early.
import { it } from 'vitest';
import { applyEvents } from '../../src/state/applyEvents';
import { REGISTRY } from '../../src/state/registry';
import { createMemoryStorage } from '../../src/persist/storage';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput } from '../../src/turn/testStart';
import { buildPlayerFighter } from '../../src/features/combat/build';
import { runFight, type Pattern } from '../support/fightHarness';
import { TEST_START_DATE } from '../support/dates';

const exploit: Pattern = (t, d) => (d.constraint && !d.constraint.used && !d.constraint.tried && !d.hold && t % 2 === 1 ? { action: 'exploit' } : { action: 'continue' });

it('constraint outcomes', async () => {
  const input = testStartInput({ name: 'Trooper', rank: 'knight', age: 30, startDate: TEST_START_DATE, startSecond: DEFAULT_START_SECOND, archetype: 'soldier' });
  const base = (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: 'cons', branchId: 'b' }, 'h')).state;
  const lvl = buildPlayerFighter(base).level;
  const out: Record<string, Record<string, number>> = {};
  for (const [kind, arch] of [['Inquisitor', 'sithInquisitor'], ['Warrior', 'sithWarrior']] as const) {
    const tally: Record<string, number> = {};
    for (let j = 0; j < 30; j++) {
      const name = `Guard ${kind} ${j}`;
      let s = applyEvents(REGISTRY, base, [{ type: 'npcIntroduced', name, species: 'human', faction: 'sithEmpire', role: 'sithLord', ageApprox: 40, description: '' }], { source: 'ai' }).state;
      const id = Object.values(s.npcs.byId).find((x) => x.name === name)!.id;
      s = applyEvents(REGISTRY, s, [{ type: 'npcGenerated', npcRef: id }, { type: 'devNpcArchetypeSet', npcRef: id, archetype: arch }, { type: 'devNpcLevelsSet', npcRef: id, level: lvl }] as never, { source: 'dev' }).state;
      const f = runFight(s, { opponentRefs: [id], stakes: 'lethal', constraint: 'a captive it needs alive', setup: (d) => ({ ...d, a: { ...d.a, tactics: 50 } }) }, exploit, `cons:${kind}:${j}`, 300);
      const k = f.reason === 'escaped' ? 'escaped' : f.outcome === 'won' ? 'won' : f.reason === 'captured' ? 'captured' : f.outcome === 'lost' ? 'killed or down' : `${f.outcome}:${f.reason}`;
      tally[k] = (tally[k] ?? 0) + 1;
    }
    out[kind] = tally;
  }
  console.log(`CONSTRAINT ${JSON.stringify(out)}`);
}, 1_800_000);
