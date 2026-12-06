// m9-lifespans (Jared, 6 Dec 2026; reports/m9-lifespans.md, D-728), measurement only, on demand (never in npm test or test:all):
// lifespans of generated Humans by class, Jedi by rank and Sith; Human body ages by lifespan; canon figures with no death on record
// leaving the board (count at each era start, each figure's year gone and how, the clamped ones).
//   npx vitest run --config vitest.measure.config.ts lifespans   (writes LIFE_OUT, default lifespans.json)
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { CANON_NPCS } from '../../src/data/canonNpcs';
import { LIFE_CLASSES } from '../../src/data/lifespan.config';
import { speciesDef, speciesTableId } from '../../src/data/species';
import { SITH_POWERS } from '../../src/data/wars';
import { bodyAge } from '../../src/engine/ageing';
import { humanEquivalentAge } from '../../src/data/species';
import { canonLastRecordBby, canonLifeEnd, canonLifespanH, canonLifestyle, canonLivedAgeAt, canonOffBoard, pastLifeEnd } from '../../src/engine/canonRoster';
import { forceScore, lifeDraws, lifespan, lifestyleOf } from '../../src/engine/lifespan';
import { rollNpcInputs } from '../../src/engine/npcGen';
import { npcLevelsFor } from '../../src/features/npcs/selectors';
import { bodyCap } from '../../src/engine/species';
import { FORCE_MAX_H } from '../../src/data/lifespan.config';
import { selectForceScoreNow, selectLifespan } from '../../src/features/progression/selectors';
import { createMemoryStorage } from '../../src/persist/storage';
import { REGISTRY } from '../../src/state/registry';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput } from '../../src/turn/testStart';
import { CLONE_WARS_DATE } from '../support/dates';

const OUT = process.env['LIFE_OUT'] ?? 'lifespans.json';
const N_CLASS = 20_000;
const N_FORCE = Number(process.env['LIFE_N'] ?? 1500);

const summary = (xs: readonly number[]) => {
  const n = xs.length;
  const share = (x: number) => +((100 * xs.filter((v) => v > x).length) / n).toFixed(2);
  const sorted = [...xs].sort((a, b) => a - b);
  return { n, mean: +(xs.reduce((a, b) => a + b, 0) / n).toFixed(1), median: +sorted[Math.floor(n / 2)]!.toFixed(1), min: +sorted[0]!.toFixed(1), max: +sorted[n - 1]!.toFixed(1), past130: share(130), past160: share(160), past180: share(180), past200: share(200), atLeast199: share(199) };
};

it('lifespans', async () => {
  // 1. Generated Humans outside the Force, by class.
  const byClass = Object.fromEntries(
    LIFE_CLASSES.map((c) => {
      const ls = [...Array(N_CLASS).keys()].map((i) => lifespan(lifeDraws(`npc:${c}:${i}`), c, 0));
      return [c, { ...summary(ls.map((l) => l.h)), medicalShare: +((100 * ls.filter((l) => l.medical > 0).length) / N_CLASS).toFixed(1), medicalPast160: +((100 * ls.filter((l) => l.medical > 0 && l.h > 160).length) / N_CLASS).toFixed(2), past250: +((100 * ls.filter((l) => l.h > 250).length) / N_CLASS).toFixed(3) }];
    }),
  );
  // 2. Generated Jedi by rank and Sith (Human, the Clone Wars), at the rank's age and later.
  const sample = (role: string, faction: string, ages: readonly number[]) => {
    const out: Record<string, unknown> = {};
    const gens = [...Array(N_FORCE).keys()].map((i) => rollNpcInputs({ campaignSeed: 'life', npcId: `npc:${role}:${i}`, role, faction, age: ages[0]!, year: -22, species: 'human' }));
    for (const age of ages) {
      const rows = gens.map((g) => {
        const lv = npcLevelsFor(g, 'human', age, 0);
        const score = forceScore(lv['forceControl'] ?? 0, lv['meditation']);
        return { score, h: lifespan(lifeDraws(g.seed), lifestyleOf(g.path, g.archetype, g.rank, g.faction), score).h };
      });
      const scores = rows.map((r) => r.score).sort((a, b) => a - b);
      out[`at${age}`] = { ...summary(rows.map((r) => r.h)), forceScore: { p10: +scores[Math.floor(N_FORCE * 0.1)]!.toFixed(1), median: +scores[Math.floor(N_FORCE / 2)]!.toFixed(1), p90: +scores[Math.floor(N_FORCE * 0.9)]!.toFixed(1), max: +scores[N_FORCE - 1]!.toFixed(1) } };
    }
    return out;
  };
  const force = {
    padawan: sample('padawan', 'jediOrder', [16, 30]),
    jediKnight: sample('jediKnight', 'jediOrder', [30, 50]),
    jediMaster: sample('jediMaster', 'jediOrder', [50, 70, 90]),
    sithAcolyte: sample('sithAcolyte', 'sithEmpire', [18, 40]),
    sithLord: sample('sithLord', 'sithEmpire', [40, 70]),
  };
  // 3. Human body ages by lifespan.
  const human = speciesDef('human');
  const body = [85, 95, 100, 110, 120, 130, 140, 160, 200].map((life) => ({ lifespan: life, bodyAt: Object.fromEntries([50, 64, 70, 75, 80, 90, 100, 120].map((a) => [a, +bodyAge(human, a, life).toFixed(1)])), strengthCapAt70: +bodyCap('human', 'strength', 70, life).toFixed(1) }));
  // 4. Canon figures with no death on record.
  const seen = new Set<string>();
  const roster = CANON_NPCS.filter((n) => !seen.has(n.canonId) && seen.add(n.canonId));
  const open = roster.filter((n) => n.deathBby === undefined);
  const gone = open.map((n) => {
    const record = canonLastRecordBby(n);
    let bby = record;
    while (bby > -400 && !pastLifeEnd(n, bby)) bby--;
    const sp = speciesDef(speciesTableId(n.speciesId));
    const life = canonLifespanH(n);
    const atRecord = humanEquivalentAge(sp, canonLivedAgeAt(n, record));
    const how = bby > -400 ? canonLifeEnd(n, bby) : null;
    const clamp = n.speciesId === 'droid' ? null : n.forceSpirit && bby === n.forceSpirit.fromBby && humanEquivalentAge(sp, canonLivedAgeAt(n, bby)) <= life ? 'spirit date' : atRecord > FORCE_MAX_H ? 'past any natural life: +30 past the record' : atRecord > life ? 'record end' : null;
    return { name: n.name, canonId: n.canonId, species: n.speciesId, style: canonLifestyle(n), lifespanH: +life.toFixed(1), born: n.birthBby, record, goneBby: bby > -400 ? bby : null, ageGone: bby > -400 ? n.birthBby - bby : null, how, clamp };
  });
  const eras = SITH_POWERS.map((p) => p.fromBby).sort((a, b) => b - a);
  const atEra = eras.map((bby) => ({ bby, onBoard: roster.filter((n) => canonOffBoard(n, bby) === null).length, pastLife: open.filter((n) => bby <= n.birthBby && pastLifeEnd(n, bby)).length }));
  // 5. Created players (the Clone Wars): lifespan at creation (it only grows with the Force score) and the body at 50, 70 and 90 on it.
  const players: Record<string, unknown> = {};
  for (const [rank, age] of [['padawan', 16], ['knight', 30], ['master', 50]] as const) {
    const s = (await createCampaign(REGISTRY, createMemoryStorage(), testStartInput({ name: 'Test', rank, age, startDate: CLONE_WARS_DATE, startSecond: DEFAULT_START_SECOND, archetype: 'jediGuardian' }), { campaignId: `life-${rank}`, branchId: 'b' }, `life-${rank}`)).state;
    const l = selectLifespan(s);
    players[rank] = { age, forceScore: +selectForceScoreNow(s).toFixed(1), lifespan: +l.h.toFixed(1), parts: { base: +l.base.toFixed(1), term: l.term, force: +l.force.toFixed(1) }, bodyAt: Object.fromEntries([50, 70, 90].map((a) => [a, +bodyAge(human, a, l.h).toFixed(1)])) };
  }
  writeFileSync(OUT, JSON.stringify({ byClass, force, body, atEra, gone, players }, null, 1));
}, 600_000);
