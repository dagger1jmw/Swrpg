// m9-adaptation F16 (Jared, 2 Dec 2026): a rivalry of 10 sparring sessions between two equal fighters, a week apart, with lasting
// familiarity carried between them (engine/reads.ts). The 10th session is fought by A in Ataru against B's Shii-Cho in three
// histories: a switch (A fought sessions 1-9 in Soresu, so B has never seen A's Ataru), no switch (A fought all ten in Ataru), and
// a one-off (no history at all). The switch's edge is the switch minus no switch: the same Forms in the last session, only what B
// knows differs. 20 seeds x 100 dice streams of the last session; measured, nothing tuned. Reports A's share of the decided bouts.
import { describe, expect, it } from 'vitest';
import { startDuel, type DuelContext, type Fighter } from '../../src/engine/duel';
import { addFamiliarity, facedAgainst, seedReads, type FamiliarityEntry } from '../../src/engine/reads';
import { seedRng } from '../../src/engine/rng';
import { newSession, runSession } from '../../src/engine/sparSession';
import { forceUser } from '../support/duelSim';

const SPAR: DuelContext = { sparring: 'trainingSaber', situations: [], footing: 0, dyingRiskStakes: false };
const LEVEL = 40;
const fresh = (id: string, form: string): Fighter => forceUser(id, LEVEL, { form, skillId: form, weapon: 'trainingSaber' });

interface Record2 {
  aKnows: Record<string, FamiliarityEntry>;
  bKnows: Record<string, FamiliarityEntry>;
}

/** One session with the familiarity seeded; the record after it, and A's bouts won and lost. */
function session(rec: Record2, aForm: string, day: number, seed: string): { rec: Record2; won: number; lost: number } {
  const a = seedReads(fresh('A', aForm), 'B', rec.aKnows, day);
  const b = seedReads(fresh('B', 'shiiCho'), 'A', rec.bKnows, day);
  const r = runSession(startDuel(a, [b], seedRng(seed)), newSession(), SPAR, day);
  const won = r.session.bouts.filter((x) => x.winner === 'A').length;
  const lost = r.session.bouts.filter((x) => x.winner === 'B').length;
  return { rec: { aKnows: addFamiliarity(rec.aKnows, facedAgainst(r.duel.a, 'B'), day), bKnows: addFamiliarity(rec.bKnows, facedAgainst(r.duel.opponents[0]!, 'A'), day) }, won, lost };
}

function lastSession(history: string | null, seed: string, streams: number): { won: number; lost: number } {
  let rec: Record2 = { aKnows: {}, bKnows: {} };
  if (history) for (let i = 0; i < 9; i++) rec = session(rec, history, i * 7, `${seed}:h${i}`).rec;
  let won = 0;
  let lost = 0;
  for (let k = 0; k < streams; k++) {
    const r = session(rec, 'ataru', 63, `${seed}:last${k}`);
    won += r.won;
    lost += r.lost;
  }
  return { won, lost };
}

describe('F16: a rivalry of 10 sessions, with and without a Form switch in the last', () => {
  it('reports the switch\'s edge (A\'s share of decided bouts in the 10th session)', { timeout: 600_000 }, () => {
    const t0 = Date.now();
    const rows: Record<string, { won: number; lost: number }> = { switch: { won: 0, lost: 0 }, noSwitch: { won: 0, lost: 0 }, oneOff: { won: 0, lost: 0 } };
    for (let s = 0; s < 20; s++) {
      for (const [k, h] of [['switch', 'soresu'], ['noSwitch', 'ataru'], ['oneOff', null]] as const) {
        const r = lastSession(h, `rivalry:${s}`, 100);
        rows[k]!.won += r.won;
        rows[k]!.lost += r.lost;
      }
    }
    const share = (x: { won: number; lost: number }): number => x.won / Math.max(1, x.won + x.lost);
    const out = Object.entries(rows).map(([k, x]) => `${k}: ${(share(x) * 100).toFixed(1)}% of ${x.won + x.lost} decided bouts`);
    console.log(`RIVALRY (level ${LEVEL} each, Force Sense ${LEVEL}): ${out.join('; ')}; switch edge ${((share(rows['switch']!) - share(rows['noSwitch']!)) * 100).toFixed(1)} points; ${Math.round((Date.now() - t0) / 1000)} s`);
    // The switch catches B unprepared: never a loss against no switch.
    expect(share(rows['switch']!)).toBeGreaterThan(share(rows['noSwitch']!));
  });
});
