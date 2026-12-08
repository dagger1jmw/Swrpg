// m9-padawan-solo part 1 (report only; D-739): which test holds back a true solo mission. Test-start Padawans (closed-form levels) of each
// archetype at 18-24, trust forced past the bar; for 200 drawn missions of the types one Jedi can take, the share that passes every stage's
// ability test and the first stage that fails. Run: npx vitest run --config vitest.measure.config.ts soloAbility --silent=false
import { it } from 'vitest';
import { MISSION_TYPES } from '../../src/data/missions.config';
import { SOLO } from '../../src/data/padawanSolo.config';
import { seedRng } from '../../src/engine/rng';
import { buildMission } from '../../src/features/duty/missions';
import { soloTest, stageAbility } from '../../src/features/duty/padawanSolo';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createMemoryStorage } from '../../src/persist/storage';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput, type TestStartArchetype } from '../../src/turn/testStart';
import { TEST_START_DATE } from '../support/dates';

it('solo ability by archetype and age', async () => {
  const lines: string[] = [];
  for (const arch of ['jediGuardian', 'jediConsular', 'jediSentinel'] as TestStartArchetype[]) {
    for (const age of [18, 20, 22, 24]) {
      const input = testStartInput({ name: 'P', rank: 'padawan', age, startDate: TEST_START_DATE, startSecond: DEFAULT_START_SECOND, archetype: arch });
      let s: GameState = (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: `solo-${arch}-${age}`, branchId: 'b' }, 'h')).state;
      if (!s.ranks.masterId) {
        s = applyEvents(REGISTRY, s, [{ type: 'npcIntroduced', name: 'Master Probe', species: 'human', faction: 'jediOrder', role: 'jediMaster', ageApprox: 50, description: '' }, { type: 'masterSet', npcRef: 'Master Probe' }], { source: 'engine' }).state;
      }
      s = { ...s, duty: { ...s.duty, padawanWork: { role: { alone: 20, assisted: 0, failed: 0 }, solo: { alone: 0, assisted: 0, failed: 0 }, detached: { alone: 0, assisted: 0, failed: 0 }, captures: 0, serious: 0, noSoloUntil: null, request: null, refusedDay: null, lentTo: [] } } };
      const fails: Record<string, number> = {};
      let pass = 0;
      let n = 0;
      for (const t of SOLO.types)
        for (let i = 0; i < 30; i++) {
          const m = buildMission(s, { type: MISSION_TYPES[t]!, world: 'Alderaan', base: { name: 'Temple', planet: 'Coruscant' }, id: 'm1' }, seedRng(`${t}${i}`)).mission;
          n++;
          const r = soloTest(s, m);
          if (r.ok) pass++;
          else {
            const st = m.stages.find((x) => (x.kind === 'check' || x.kind === 'fight') && !stageAbility(s, x, 'solo').ok);
            const k = st ? `${t}:${st.label} (${st.kind}, ${stageAbility(s, st, 'solo').margin.toFixed(0)} of ${stageAbility(s, st, 'solo').required})` : r.why.slice(0, 40);
            fails[k] = (fails[k] ?? 0) + 1;
          }
        }
      lines.push(`${arch} ${age}: pass ${((100 * pass) / n).toFixed(0)}% of ${n}; fails ${JSON.stringify(Object.fromEntries(Object.entries(fails).sort((a, b) => b[1] - a[1]).slice(0, 6)))}`);
    }
  }
  console.log(['[soloAbility]', ...lines].join('\n'));
}, 0);
