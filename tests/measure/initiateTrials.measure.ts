// m9-overnight 3.6 (report only): the Initiate Trials on the first eligible day, by routine (easy, standard, push), from lifetime runs of
// the Average Jedi on 20 seeds: each check's target and the roll's spread (d20 + level / 10 + readiness), and the pass rate of a first
// attempt by Monte Carlo on that day's levels. Run: npx vitest run --config vitest.measure.config.ts tests/measure/initiateTrials.measure.ts
import { it } from 'vitest';
import { TRIALS } from '../../src/data/ranks.config';
import { rollTrial, initiateFirstTest } from '../../src/features/ranks/rules';
import { selectTrialBlock } from '../../src/features/ranks/selectors';
import { selectUsableLevel } from '../../src/features/progression/selectors';
import { seedRng } from '../../src/engine/rng';
import { dateFromAbsDay } from '../../src/engine/calendar';
import { preRuusan } from '../../src/data/padawanPath.config';
import type { GameState } from '../../src/state/gameState';
import { runLifetime } from '../support/lifetime';
import { AVERAGE } from '../lifetime/profiles';

it('Initiate Trials first attempt by routine', () => {
  const t0 = Date.now();
  const rows: string[] = ['| routine | runs open | age at open | first-attempt pass % (MC 400 each) | checks: target / level / roll mean (min-max of mean+/-) |', '|---|---|---|---|---|'];
  for (const effort of ['easy', 'standard', 'push'] as const) {
    const passes: number[] = [];
    const ages: number[] = [];
    const checks = new Map<string, { dc: number[]; lvl: number[]; total: number[] }>();
    for (let k = 0; k < Number(process.env['K'] ?? 20); k++) {
      let seen: GameState | null = null;
      let age0 = 0;
      runLifetime({ ...AVERAGE, effort, seed: `trials-${effort}-${k}` }, 12, {
        onDay: (s, info) => {
          if (seen || s.ranks.rank !== 'initiate') return;
          // Open: the Trials' own gate lets the Initiate attempt them (selectTrialBlock null).
          if (selectTrialBlock(s, 'initiate') === null) {
            seen = s;
            age0 = info.age;
          }
        },
      });
      if (!seen) continue;
      const s: GameState = seen;
      ages.push(age0);
      const year = dateFromAbsDay(s.clock.now.day).year;
      const def = initiateFirstTest(TRIALS.initiate, preRuusan(year));
      let pass = 0;
      for (let i = 0; i < 400; i++) {
        const r = rollTrial(seedRng(`mc-${effort}-${k}-${i}`), def, (id) => selectUsableLevel(s, id), 0, year);
        if (r.passed) pass++;
        for (const x of r.rolls) {
          const c = checks.get(x.skill) ?? { dc: [], lvl: [], total: [] };
          c.dc.push(x.dc);
          c.lvl.push(x.effectiveLevel);
          c.total.push(x.total);
          checks.set(x.skill, c);
        }
      }
      passes.push(pass / 400);
    }
    const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
    const sd = (a: number[]): number => Math.sqrt(mean(a.map((x) => (x - mean(a)) ** 2)));
    const cs = [...checks.entries()].map(([id, c]) => `${id}: ${mean(c.dc).toFixed(1)} / ${mean(c.lvl).toFixed(1)} / ${mean(c.total).toFixed(1)} (sd ${sd(c.total).toFixed(1)}, ${Math.min(...c.total).toFixed(1)}-${Math.max(...c.total).toFixed(1)})`).join('; ');
    rows.push(`| ${effort} | ${passes.length} of 20 | ${ages.length ? `${Math.min(...ages).toFixed(1)}-${Math.max(...ages).toFixed(1)}` : '-'} | ${passes.length ? `${(100 * mean(passes)).toFixed(1)} (runs ${(100 * Math.min(...passes)).toFixed(0)}-${(100 * Math.max(...passes)).toFixed(0)})` : '-'} | ${cs} |`);
  }
  console.log(rows.join('\n'));
  console.log(`runtime ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}, 7_200_000);
