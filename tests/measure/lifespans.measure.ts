// m9-npc-force4 (Jared, 5 Dec 2026; reports/m9-npc-force4.md) item 1, measurement only, on demand (never in npm test or test:all):
// canon figures with no death on record leaving the board (count at each era start, each figure's last year), and Human body ages by
// Force Control (FORCE_EXTENSION), for the before/after of the lifespan ruling.
//   npx vitest run --config vitest.measure.config.ts lifespans   (writes LIFE_OUT, default lifespans.json)
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { FORCE_EXTENSION } from '../../src/data/ageing.config';
import { CANON_NPCS } from '../../src/data/canonNpcs';
import { speciesDef } from '../../src/data/species';
import { SITH_POWERS } from '../../src/data/wars';
import { bodyAge } from '../../src/engine/ageing';
import { canonLastRecordBby, canonOffBoard, pastLifeEnd } from '../../src/engine/canonRoster';
import { bodyCap } from '../../src/engine/species';

const OUT = process.env['LIFE_OUT'] ?? 'lifespans.json';

it('lifespans', () => {
  const seen = new Set<string>();
  const roster = CANON_NPCS.filter((n) => !seen.has(n.canonId) && seen.add(n.canonId));
  const open = roster.filter((n) => n.deathBby === undefined);
  // Each figure's last year on the board by the rule: the first BBY (counting down from its record's end) at which it is past the end.
  const lastYear = open.map((n) => {
    let bby = canonLastRecordBby(n);
    while (bby > -400 && !pastLifeEnd(n, bby)) bby--;
    return { name: n.name, canonId: n.canonId, archetype: n.archetype, born: n.birthBby, record: canonLastRecordBby(n), goneBby: bby > -400 ? bby : null };
  });
  const eras = SITH_POWERS.map((p) => p.fromBby).sort((a, b) => b - a);
  const atEra = eras.map((bby) => ({ bby, onBoard: roster.filter((n) => canonOffBoard(n, bby) === null).length, pastLife: open.filter((n) => bby <= n.birthBby && pastLifeEnd(n, bby)).length }));
  const human = speciesDef('human');
  const fcs = [0, 20, 40, 60, 80, 100, 110];
  const body = fcs.map((fc) => {
    const at = Object.fromEntries([30, 50, 60, 70, 80, 90, 100, 120, 150].map((age) => [age, +bodyAge(human, age, fc).toFixed(1)]));
    const reaches = (b: number) => {
      let a = 30;
      while (a < 400 && bodyAge(human, a, fc) < b) a += 0.5;
      return a;
    };
    return { forceControl: fc, extension: FORCE_EXTENSION.find((x) => x[0] >= fc)?.[1], bodyAt: at, ageAtBody: { 50: reaches(50), 70: reaches(70), 100: reaches(100) }, strengthCapAt70: +bodyCap('human', 'strength', 70, fc).toFixed(1) };
  });
  writeFileSync(OUT, JSON.stringify({ table: FORCE_EXTENSION, atEra, lastYear, body }, null, 1));
});
