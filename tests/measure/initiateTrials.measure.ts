// m9-overnight 3.6 (report only): the Initiate Trials on the first eligible day, by routine (easy, standard, push), from lifetime runs of
// the Average Jedi on 20 seeds: each check's target and the roll's spread (d20 + level / 10 + readiness), and the pass rate of a first
// attempt by Monte Carlo on that day's levels. Run: npx vitest run --config vitest.measure.config.ts tests/measure/initiateTrials.measure.ts
import { it } from 'vitest';
import { TRIALS } from '../../src/data/ranks.config';
import { buildTrial, rollTrial, initiateFirstTest } from '../../src/features/ranks/rules';
import { INITIATE_TRIALS } from '../../src/data/rankMinimums';
import { selectTrialBlock } from '../../src/features/ranks/selectors';
import { selectUsableLevel } from '../../src/features/progression/selectors';
import { seedRng } from '../../src/engine/rng';
import { dateFromAbsDay } from '../../src/engine/calendar';
import { preRuusan } from '../../src/data/padawanPath.config';
import type { GameState } from '../../src/state/gameState';
import { runLifetime } from '../support/lifetime';
import { AVERAGE } from '../lifetime/profiles';

// m9-overnight-followup 2b: a whole attempt exactly at the minimums (Form I 24, Force Control 19, Forms II-VI at the competence floor 18),
// the target about 64% (m9-padawan-tune2). Before the Ruusan Reformation the attempt is the first test (Form I) and then the build (Force
// Control); from it on, one test with both checks. 100,000 attempts each.
it('Initiate Trials at the minimums', () => {
  const lv = (id: string): number => (id === 'shiiCho' ? INITIATE_TRIALS.minimums.shiiCho : id === 'forceControl' ? INITIATE_TRIALS.minimums.forceControl : 18);
  const n = 100_000;
  let pre = 0;
  let post = 0;
  let first = 0;
  for (let i = 0; i < n; i++) {
    const a = rollTrial(seedRng(`min-pre-${i}`), initiateFirstTest(TRIALS.initiate, true), lv, 0, -3661);
    if (a.passed) first++;
    if (a.passed && rollTrial(a.rng, buildTrial(TRIALS.initiate), lv, 0, -3661).passed) pre++;
    if (rollTrial(seedRng(`min-post-${i}`), TRIALS.initiate, lv, 0, 0).passed) post++;
  }
  console.log(`AT MINIMUMS: pre-Ruusan first test ${((100 * first) / n).toFixed(1)}%, whole attempt (test and build) ${((100 * pre) / n).toFixed(1)}%; post-Ruusan whole attempt ${((100 * post) / n).toFixed(1)}%`);
});

it('Initiate Trials first attempt by routine', () => {
  const t0 = Date.now();
  const rows: string[] = ['| routine | runs open | age at open | first-attempt pass % (MC 400 each) | whole attempt % (with the build) | checks: target / level / roll mean (min-max of mean+/-) |', '|---|---|---|---|---|---|'];
  for (const effort of ['easy', 'standard', 'push'] as const) {
    const passes: number[] = [];
    const wholes: number[] = [];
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
      let whole = 0;
      for (let i = 0; i < 400; i++) {
        const r = rollTrial(seedRng(`mc-${effort}-${k}-${i}`), def, (id) => selectUsableLevel(s, id), 0, year);
        if (r.passed) pass++;
        // The whole attempt: before the Reformation the build follows the first test.
        if (r.passed && (!preRuusan(year) || rollTrial(r.rng, buildTrial(TRIALS.initiate), (id) => selectUsableLevel(s, id), 0, year).passed)) whole++;
        for (const x of r.rolls) {
          const c = checks.get(x.skill) ?? { dc: [], lvl: [], total: [] };
          c.dc.push(x.dc);
          c.lvl.push(x.effectiveLevel);
          c.total.push(x.total);
          checks.set(x.skill, c);
        }
      }
      passes.push(pass / 400);
      wholes.push(whole / 400);
    }
    const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
    const sd = (a: number[]): number => Math.sqrt(mean(a.map((x) => (x - mean(a)) ** 2)));
    const cs = [...checks.entries()].map(([id, c]) => `${id}: ${mean(c.dc).toFixed(1)} / ${mean(c.lvl).toFixed(1)} / ${mean(c.total).toFixed(1)} (sd ${sd(c.total).toFixed(1)}, ${Math.min(...c.total).toFixed(1)}-${Math.max(...c.total).toFixed(1)})`).join('; ');
    rows.push(`| ${effort} | ${passes.length} of 20 | ${ages.length ? `${Math.min(...ages).toFixed(1)}-${Math.max(...ages).toFixed(1)}` : '-'} | ${passes.length ? `${(100 * mean(passes)).toFixed(1)} (runs ${(100 * Math.min(...passes)).toFixed(0)}-${(100 * Math.max(...passes)).toFixed(0)})` : '-'} | ${wholes.length ? (100 * mean(wholes)).toFixed(1) : '-'} | ${cs} |`);
  }
  console.log(rows.join('\n'));
  console.log(`runtime ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}, 7_200_000);
