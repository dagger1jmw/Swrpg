// m9-padawan-solo part 3 (Jared, 7 Dec 2026; D-741; spec/combat-scales.md section 10): group fights. Two or more duelists fight the
// player at once: every foe in reach acts each exchange on its own track; attacks from the flanks and behind weigh double and triple on
// the player's split attention (part 2's geometry); minion groups keep D-158's numbers term; a fallen target hands the player the next
// foe's track.
import { describe, expect, it } from 'vitest';
import { CIRCUMSTANCE } from '../../src/data/combat.config';
import { resolveExchange, sideFoes, splitAgainst, startDuel, type DuelState, type Fighter } from '../../src/engine/duel';
import { seedRng } from '../../src/engine/rng';
import { forceUser, REAL } from '../support/duelSim';

const blade = (id: string, level: number, over: Partial<Fighter> = {}): Fighter => forceUser(id, level, { weapon: 'melee', skillId: 'melee', form: null, forceSense: 0, ...over });
const many = <T,>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

describe('every duelist in reach acts each exchange', () => {
  it('a second duelist builds its own pressure and strikes; a minion does not (D-158 numbers only)', () => {
    let sideRecs = 0;
    let sideHits = 0;
    for (let i = 0; i < 200; i++) {
      let s: DuelState = startDuel(forceUser('pc', 50), [blade('b', 50), blade('c', 50)], seedRng(`g${i}`));
      for (let k = 0; k < 12 && !s.end; k++) s = resolveExchange(s, REAL, 0);
      for (const r of s.log) {
        sideRecs += (r.side ?? []).length;
        sideHits += (r.side ?? []).filter((x) => x.hit === true).length;
      }
    }
    expect(sideRecs).toBeGreaterThan(500);
    expect(sideHits).toBeGreaterThan(0);
    const m = startDuel(forceUser('pc', 50), [blade('b', 50), blade('m', 30, { minion: true })], seedRng('m'));
    expect(sideFoes(m, 'b')).toEqual([]);
  });

  it('the split: a front pair +1 as before; a flanker counts double, a foe behind triple; at most +3', () => {
    const s = startDuel(forceUser('pc', 50), [blade('b', 50), blade('c', 50)], seedRng('s'));
    expect(splitAgainst(s, s.opponents[0]!, true)).toBe(1);
    const flank = startDuel(forceUser('pc', 50), [blade('b', 50), blade('c', 50, { flank: true })], seedRng('s'));
    expect(splitAgainst(flank, flank.opponents[0]!, true)).toBe(2);
    // The flanker itself, not faced: its own angle (+1) and the target in front (+1).
    expect(splitAgainst(flank, flank.opponents[1]!, false)).toBe(2);
    const rear = startDuel(forceUser('pc', 50), [blade('b', 50), blade('c', 50, { flank: true, rear: true })], seedRng('s'));
    expect(splitAgainst(rear, rear.opponents[0]!, true)).toBe(3);
    const crowd = startDuel(forceUser('pc', 50), many(5, (i) => blade(`x${i}`, 50, { flank: true, rear: true })), seedRng('s'));
    expect(splitAgainst(crowd, crowd.opponents[0]!, true)).toBe(CIRCUMSTANCE.maxNumbers);
  });

  it('the player only defends against a side foe: its track never goes past even in the player\'s favour', () => {
    for (let i = 0; i < 100; i++) {
      let s: DuelState = startDuel(forceUser('pc', 70), [blade('b', 40), blade('c', 40)], seedRng(`d${i}`));
      for (let k = 0; k < 10 && !s.end; k++) {
        s = resolveExchange(s, REAL, 0);
        for (const v of Object.values(s.sideAdv ?? {})) expect(v).toBeLessThanOrEqual(0);
      }
    }
  });

  it('a pair is harder than one, and a flanking pair harder still', () => {
    const run = (opps: () => Fighter[], tag: string): number => {
      let won = 0;
      for (let i = 0; i < 150; i++) {
        let s: DuelState = startDuel(forceUser('pc', 55), opps(), seedRng(`${tag}${i}`));
        for (let k = 0; k < 200 && !s.end; k++) s = resolveExchange(s, REAL, 0);
        if (s.end?.winner === 'A') won++;
      }
      return won;
    };
    const one = run(() => [blade('b', 50)], 'one');
    const pair = run(() => [blade('b', 50), blade('c', 50)], 'pair');
    const flanked = run(() => [blade('b', 50), blade('c', 50, { flank: true })], 'flank');
    expect(pair).toBeLessThan(one);
    expect(flanked).toBeLessThanOrEqual(pair);
  });

  it('the target falls: the next foe\'s own track becomes the fight\'s', () => {
    let found = false;
    for (let i = 0; i < 300 && !found; i++) {
      let s: DuelState = startDuel(forceUser('pc', 75), [blade('b', 30, { vitality: 5, maxVitality: 5 }), blade('c', 50)], seedRng(`t${i}`));
      for (let k = 0; k < 40 && !s.end; k++) {
        const before = s;
        s = resolveExchange(s, REAL, 0);
        const was = before.sideAdv?.['c'];
        if (before.opponents[0]!.out === false && s.opponents[0]!.out && was !== undefined && was < 0 && s.opponents[s.target]?.id === 'c') {
          expect(s.advantage).toBe(s.log[s.log.length - 1]!.side?.find((x) => x.id === 'c')?.adv ?? was);
          expect(s.sideAdv?.['c']).toBeUndefined();
          found = true;
          break;
        }
      }
    }
    expect(found).toBe(true);
  });
});
