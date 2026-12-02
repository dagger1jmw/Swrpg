// Report probe (m9-midichlorians3, D-706): generated NPCs' midi-chlorian counts and what they do to the galaxy's fighters.
// Counts over 20,000 seeds per group; levels over LEVEL_N NPCs per role (env LEVEL_N, default 2,000). OUT (env) writes the JSON.
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { FORM_IDS } from '../../src/data/skills';
import { absDayFromDate } from '../../src/engine/calendar';
import { forcePace, generatedTier, npcCountOf, npcForceCount } from '../../src/engine/midichlorians';
import { rollNpcInputs } from '../../src/engine/npcGen';
import { npcLevelsFor } from '../../src/features/npcs/selectors';

const N = 20_000;
const LEVEL_N = Number(process.env['LEVEL_N'] ?? 2_000);
const YEAR = -3661;
const TODAY = absDayFromDate({ year: YEAR, month: 1, day: 1 });

const q = (xs: number[], p: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]!;
};
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const r1 = (x: number): number => Math.round(x * 10) / 10;

type Row = { count: number; tier: string };
const counts = (role: string, faction: string, age: number) =>
  stats(Array.from({ length: N }, (_, i) => {
    const gen = rollNpcInputs({ campaignSeed: 'mc3', npcId: `n${i}`, role, faction, age, year: YEAR });
    return { count: npcCountOf(gen), tier: gen.talents.force ?? 'none' };
  }));
/** A group's curve read directly (the "other" curve has no generated user today: careers draw the hidden career count). */
const curve = (g: 'order' | 'other') => stats(Array.from({ length: N }, (_, i) => { const c = npcForceCount(`c${i}`, g); return { count: c, tier: generatedTier(c) }; }));
function stats(rows: Row[]) {
  const cs = rows.map((r) => r.count);
  const hist = new Map<number, number>();
  for (const c of cs) hist.set(c, (hist.get(c) ?? 0) + 1);
  const mode = [...hist.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  const byTier: Record<string, { share: number; pace: number }> = {};
  for (const t of ['none', 'gifted', 'prodigy', 'exceptional']) {
    const sub = rows.filter((r) => r.tier === t);
    if (sub.length) byTier[t] = { share: sub.length / N, pace: mean(sub.map((r) => forcePace(r.count))) };
  }
  return {
    mean: Math.round(mean(cs)), median: q(cs, 0.5), mode, p5: q(cs, 0.05), p95: q(cs, 0.95),
    at13k: cs.filter((c) => c >= 13_000).length / N, at16k: cs.filter((c) => c >= 16_000).length / N, at19k: cs.filter((c) => c >= 19_000).length / N,
    sensitive: cs.filter((c) => c > 2_500).length / N, pace: mean(cs.map(forcePace)), byTier,
  };
}

function levels(role: string, faction: string, age: number, skills: string[]) {
  const rows = Array.from({ length: LEVEL_N }, (_, i) => {
    const gen = rollNpcInputs({ campaignSeed: 'mc3', npcId: `l${i}`, role, faction, age, year: YEAR });
    const l = npcLevelsFor(gen, 'human', age, TODAY) as Record<string, number>;
    return { ...l, form: Math.max(0, ...FORM_IDS.map((f) => l[f] ?? 0)) } as Record<string, number>;
  });
  return Object.fromEntries(skills.map((k) => { const xs = rows.map((r) => r[k] ?? 0); return [k, { mean: r1(mean(xs)), p50: r1(q(xs, 0.5)), p90: r1(q(xs, 0.9)), p99: r1(q(xs, 0.99)), max: r1(Math.max(...xs)) }]; }));
}

it('m9-midichlorians3 report', () => {
  const t0 = Date.now();
  const out = {
    counts: { order: counts('jediKnight', 'jediOrder', 35), career: counts('soldier', 'republic', 35) },
    curves: process.env['CURVES'] ? { order: curve('order'), other: curve('other') } : null,
    masters: {
      jediMaster55: levels('jediMaster', 'jediOrder', 55, ['form', 'forceControl', 'forceSense', 'forceOutput', 'willpower']),
      sithLord50: levels('sithLord', 'sith', 50, ['form', 'forceControl', 'forceSense', 'forceOutput', 'willpower']),
      jediKnight30: levels('jediKnight', 'jediOrder', 30, ['form', 'forceControl', 'forceSense']),
    },
    careers: {
      pilot40: levels('pilot', 'republic', 40, ['piloting', 'blaster', 'forceControl']),
      soldier35: levels('soldier', 'republic', 35, ['blaster', 'melee', 'forceControl']),
      bountyHunter40: levels('bountyHunter', 'none', 40, ['blaster', 'melee', 'forceControl']),
      mandalorian35: levels('soldier', 'mandalorians', 35, ['blaster', 'melee', 'forceControl']),
    },
  };
  console.info(JSON.stringify(out, null, 1));
  if (process.env['OUT']) writeFileSync(process.env['OUT'], JSON.stringify(out, null, 1));
  console.info(`[mc3] ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}, 3_600_000);
