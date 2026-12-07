// m9-overnight 1F16: created characters' Vitality and its inputs by age (before and after; run with the measure config).
import { it } from 'vitest';
import { selectMaxVitality } from '../../src/features/health/selectors';
import { selectAgeing, selectBodyAbilityLevel, selectLevelExact, selectPerformance } from '../../src/features/progression/selectors';
import { selectHumanAge } from '../../src/features/character/selectors';
import { devCharacter } from '../support/fightHarness';

it('vitality by age', async () => {
  const rows: string[] = ['| rank | age | body age | Endurance level / perf | Strength level / perf | body ability | Endurance loss | Vitality |', '|---|---|---|---|---|---|---|---|'];
  for (const rank of ['knight', 'master'] as const) {
    for (const age of [28, 50, 82, 105]) {
      if (rank === 'master' && age < 35) continue;
      const s = await devCharacter(rank, age);
      const a = selectAgeing(s);
      rows.push(`| ${rank} | ${age} (h ${selectHumanAge(s).toFixed(0)}) | ${a.bodyAge.toFixed(1)} | ${selectLevelExact(s, 'endurance').toFixed(1)} / ${selectPerformance(s, 'endurance').toFixed(1)} | ${selectLevelExact(s, 'strength').toFixed(1)} / ${selectPerformance(s, 'strength').toFixed(1)} | ${selectBodyAbilityLevel(s).toFixed(1)} | ${((a.loss['endurance'] ?? 0) * 100).toFixed(1)}% | ${selectMaxVitality(s).toFixed(1)} |`);
    }
  }
  console.log(rows.join('\n'));
}, 600000);
