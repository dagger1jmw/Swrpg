// m9-adaptation (Jared, 2 Dec 2026): every roll term named (A), in-fight adaptation that fades (B), two-way reads (C), lasting
// familiarity between frequent opponents (D), and the fight's Tactics card (E). Invented numbers live in data/adaptation.config.ts
// and data/sequence.config.ts.
import { describe, expect, it } from 'vitest';
import { FAMILIARITY, READ } from '../../src/data/adaptation.config';
import { SEQUENCE_ADAPTATION } from '../../src/data/sequence.config';
import { fighterEffectiveLevel, fighterLevelTerms, resolveExchange, runUntilBeat, startDuel, type DuelContext, type DuelState } from '../../src/engine/duel';
import { resolveForceAction } from '../../src/engine/combatForce';
import { addFamiliarity, decayedExchanges, facedAgainst, familiarityBonus, growRead, halveReads, readBonus, readKey, seedReads } from '../../src/engine/reads';
import { basicRoll, checkRating, effectiveLevel, effectiveLevelTerms, rollLine, rollTerms, type BasicRoll } from '../../src/engine/rolls';
import { seedRng } from '../../src/engine/rng';
import { adaptationOf, halvePatterns, runSequence, usePattern } from '../../src/engine/sequence';
import { afterBout, newSession } from '../../src/engine/sparSession';
import { readLines } from '../../src/ui/duelPanel';
import { duelFamiliarity } from '../../src/ui/sidePanel';
import { forceUser, REAL } from '../support/duelSim';

const SPAR: DuelContext = { sparring: 'trainingSaber', situations: [], footing: 0, dyingRiskStakes: false };
const sum = (r: BasicRoll): number => rollTerms(r).reduce((a, m) => a + m.value, 0);
const allRolls = (d: DuelState): BasicRoll[] => d.log.flatMap((r) => [r.rollA, r.rollB].filter((x): x is BasicRoll => x !== null));

describe('A: every number on a roll shows its source', () => {
  it('A1: a tired, wounded fighter in a style: the level terms are named apart and sum to the effective level', () => {
    const f = forceUser('jared', 25, {
      rust: 0.05,
      meters: { p: 30, f: 0 },
      wounds: [{ id: 'w', part: 'leftArm', severity: 'moderate', W: 20, stabilized: true, healProgress: 0, day: 0, source: 'combat' }],
    });
    const terms = fighterLevelTerms(f);
    const names = terms.map((t) => t.source);
    expect(names[0]).toBe('level');
    expect(terms[0]!.value).toBeCloseTo(2.5, 9);
    expect(names).toContain('fatigue');
    expect(names).toContain('wounds');
    expect(names).toContain('rust');
    expect(terms.reduce((a, t) => a + t.value, 0)).toBeCloseTo(fighterEffectiveLevel(f) / 10, 9);
  });
  it('A1: the duel roll line lists each term with its source, none folded into "level"', () => {
    const a = forceUser('Jared', 25, { meters: { p: 30, f: 0 }, stance: 'aggressive' });
    const d = resolveExchange(startDuel(a, [forceUser('Joran', 25)], seedRng('a1')), REAL, 0);
    const line = rollLine(d.log[0]!.rollA!);
    expect(line).toMatch(/^d20 \d+ \+ level 2\.5 - fatigue \d\.\d/);
    expect(line).toMatch(/aggressive stance/);
  });
  it('A2: every roll in long fights, spars, checks and Force actions sums its listed terms to its total', () => {
    const rolls: BasicRoll[] = [];
    for (let k = 0; k < 20; k++) {
      const a = forceUser('A', 20 + k, { stance: k % 2 ? 'aggressive' : 'defensive', meters: { p: k * 3, f: 0 }, rust: k / 200 });
      const b = forceUser('B', 30 - k / 2, { tactics: 40 });
      rolls.push(...allRolls(runUntilBeat(startDuel(a, [b], seedRng(`a2:${k}`)), k % 3 ? REAL : SPAR, 0, 'toEnd', 120).state));
      const [c] = checkRating(seedRng(`c${k}`), { label: 'x', skillId: null, levelInputs: { level: 30 + k, woundPenalty: 0.1, lasting: 0.05, rust: 0.02, vitalitySpent: k % 2 === 0, fatigueEfficiency: 0.8 }, modifiers: [{ source: 'help from the master', value: 2 }], rating: 50 });
      rolls.push(c);
      const duel = startDuel(forceUser('A', 40, { caps: { p: 30, f: 30 } }), [forceUser('B', 40)], seedRng(`f${k}`));
      const r = resolveForceAction(duel, { side: 'A', kind: 'push', level: 60, ci: 5, effort: 'standard', forceOutput: 40, bonus: 1, targetDefense: 0, firstUse: true }, 0, REAL);
      if (r.record.user) rolls.push(r.record.user as BasicRoll);
    }
    expect(rolls.length).toBeGreaterThan(250);
    for (const r of rolls) expect(Math.abs(sum(r) - r.total)).toBeLessThan(1e-9);
  });
  it('A2: a check names wounds, lasting injuries, rust, Spent and fatigue', () => {
    const i = { level: 40, woundPenalty: 0.1, lasting: 0.05, rust: 0.02, vitalitySpent: true, fatigueEfficiency: 0.8 };
    const t = effectiveLevelTerms(i);
    expect(t.map((x) => x.source)).toEqual(['level', 'wounds', 'lasting injuries', 'rust', 'Spent', 'fatigue']);
    expect(t.reduce((a, x) => a + x.value, 0)).toBeCloseTo(effectiveLevel(i) / 10, 12);
    const [r] = basicRoll(seedRng('x'), 30, []);
    expect(r.levelTerms).toEqual([{ source: 'level', value: 3 }]);
  });
});

describe('B: in-fight adaptation fades', () => {
  it('B3: a step of another pattern takes one use off every other count; B5: the +3 cap stays', () => {
    let u: Record<string, number> = {};
    for (let i = 0; i < 4; i++) u = usePattern(u, 'strike');
    expect(u['strike']).toBe(4);
    expect(adaptationOf(u['strike']!)).toBe(SEQUENCE_ADAPTATION.max);
    u = usePattern(u, 'tactic:feint');
    expect(u).toEqual({ strike: 3, 'tactic:feint': 1 });
    u = usePattern(usePattern(u, 'defend'), 'defend');
    expect(u['strike']).toBe(1);
    // A stance is a setting: it fades nothing.
    expect(usePattern({ strike: 2 }, 'stance', true)['strike']).toBe(2);
  });
  it('B4: a new bout halves every count', () => {
    expect(halvePatterns({ strike: 3, 'tactic:feint': 1 })).toEqual({ strike: 1.5, 'tactic:feint': 0.5 });
  });
  it('B3: a typed sequence carries the fade, and the roll names it "adapted to strikes"', () => {
    const duel = startDuel(forceUser('A', 60), [forceUser('B', 20)], seedRng('b3'));
    const force = { levelOf: () => 0, ciOf: () => 0, forceOutput: 0, trickLevel: 30 };
    const r = runSequence({ duel, patternUses: { strike: 3 }, objects: {} }, REAL, 0, [{ kind: 'tactic', tactic: 'feint' }], 1, {}, force);
    expect(r.state.patternUses).toEqual({ strike: 2, 'tactic:feint': 1 });
    const r2 = runSequence({ duel, patternUses: { strike: 2 }, objects: {} }, REAL, 0, [{ kind: 'strike' }], 1, {}, force);
    const rec = r2.state.duel.log[0]!;
    expect(rec.rollB!.modifiers.some((m) => m.source === 'adapted to strikes' && m.value === 2)).toBe(true);
  });
});

describe('C: two-way reads', () => {
  it('C6: about +1 per few exchanges against the same Form, capped at +2; C8: Force Sense or Tactics speeds it', () => {
    const slow = forceUser('A', 0, { forceSense: 0 });
    const opp = forceUser('B', 30);
    let f = slow;
    for (let i = 0; i < READ.perPoint; i++) f = growRead(f, opp);
    expect(readBonus(f, opp)).toBeCloseTo(1, 9);
    for (let i = 0; i < 40; i++) f = growRead(f, opp);
    expect(readBonus(f, opp)).toBe(READ.cap);
    let fast = forceUser('A', 0, { forceSense: 0, tactics: 50 });
    for (let i = 0; i < READ.perPoint; i++) fast = growRead(fast, opp);
    expect(readBonus(fast, opp)).toBeCloseTo(1.5, 9);
  });
  it('C7: it fades when the opponent switches Form, and halves at a new bout', () => {
    const shii = forceUser('B', 30, { form: 'shiiCho' });
    const soresu = { ...shii, form: 'soresu' };
    let f = forceUser('A', 0, { forceSense: 0 });
    for (let i = 0; i < 8; i++) f = growRead(f, shii);
    expect(readBonus(f, shii)).toBe(2);
    for (let i = 0; i < 3; i++) f = growRead(f, soresu);
    expect(f.reads![readKey('B', 'shiiCho')]).toBe(5);
    expect(readBonus(f, soresu)).toBeCloseTo(0.75, 9);
    expect(halveReads(f).reads![readKey('B', 'shiiCho')]).toBe(2.5);
  });
  it('C6, C9: both sides read each other in a duel, named on the roll ("read B\'s Shii-Cho"); minions never', () => {
    const d = runUntilBeat(startDuel(forceUser('A', 30), [forceUser('B', 30)], seedRng('c9')), REAL, 0, 'toEnd', 12).state;
    const late = d.log[d.log.length - 1]!;
    expect(late.rollA!.modifiers.some((m) => m.source === "read B's Shii-Cho" && m.value > 0)).toBe(true);
    expect(late.rollB!.modifiers.some((m) => m.source === "read A's Shii-Cho" && m.value > 0)).toBe(true);
    const m = runUntilBeat(startDuel(forceUser('A', 30), [forceUser('M', 10, { minion: true })], seedRng('c9m')), REAL, 0, 'toEnd', 12).state;
    expect(m.a.reads ?? {}).toEqual({});
  });
  it('C7: a spar\'s next bout starts with every read halved', () => {
    let d = startDuel(forceUser('A', 30), [forceUser('B', 30)], seedRng('c7'));
    d = runUntilBeat(d, SPAR, 0, 'toEnd', 34).state;
    const key = readKey('B', 'shiiCho');
    const before = d.a.reads![key]!;
    const next = afterBout(newSession(), d).next;
    if (next) expect(next.a.reads![key]).toBeCloseTo(before / 2, 9);
  });
});

describe('D: lasting familiarity', () => {
  it('D10, D13: exchanges add up per Form, and fade by half over FAMILIARITY.halfLifeDays without meeting', () => {
    const rec = addFamiliarity({}, { soresu: 30 }, 100);
    expect(rec['soresu']).toEqual({ n: 30, day: 100 });
    expect(decayedExchanges(rec['soresu']!, 100 + FAMILIARITY.halfLifeDays)).toBeCloseTo(15, 9);
    const more = addFamiliarity(rec, { soresu: 30, ataru: 10 }, 100 + FAMILIARITY.halfLifeDays);
    expect(more['soresu']!.n).toBeCloseTo(45, 9);
    expect(more['ataru']!.n).toBe(10);
  });
  it('D11: grows slowly over many fights, capped at +2', () => {
    expect(familiarityBonus(0)).toBe(0);
    expect(familiarityBonus(34)).toBeLessThan(0.7);
    expect(familiarityBonus(340)).toBeGreaterThan(1.9);
    expect(familiarityBonus(1e6)).toBeLessThanOrEqual(FAMILIARITY.cap);
  });
  it('D11, D12: a fight starts with the read set for every Form seen; a Form never shown starts at 0 and the floor holds', () => {
    const rec = addFamiliarity({}, { soresu: 200 }, 0);
    const b = seedReads(forceUser('B', 30), 'A', rec, 0);
    const inSoresu = forceUser('A', 30, { form: 'soresu' });
    const inAtaru = forceUser('A', 30, { form: 'ataru' });
    expect(readBonus(b, inSoresu)).toBeCloseTo(familiarityBonus(200), 9);
    expect(readBonus(b, inAtaru)).toBe(0);
    // Facing Ataru fades the other reads, but never below lasting familiarity's floor.
    let x = b;
    for (let i = 0; i < 20; i++) x = growRead(x, inAtaru);
    expect(readBonus(x, inSoresu)).toBeCloseTo(familiarityBonus(200), 9);
    expect(facedAgainst(x, 'A')).toEqual({ ataru: 20 });
  });
  it('D13: the People card says what each knows of the other', () => {
    const n = { name: 'Joran', familiarity: { knowsYou: { soresu: { n: 300, day: 0 } }, youKnow: { shiiCho: { n: 40, day: 0 } } } };
    expect(duelFamiliarity(n, 0)).toBe("knows your Soresu well; you know Joran's Shii-Cho a little");
    expect(duelFamiliarity({ name: 'X' }, 0)).toBeUndefined();
  });
});

describe('E: the Tactics card shows both sides\' reads', () => {
  it('E15: "Joran is reading your strikes (+3)", "You\'re reading Joran\'s Shii-Cho", with what familiarity began at', () => {
    const rec = addFamiliarity({}, { shiiCho: 200 }, 0);
    const a = seedReads(forceUser('Jared', 30), 'Joran', addFamiliarity({}, { shiiCho: 60 }, 0), 0);
    const b = seedReads(forceUser('Joran', 30), 'Jared', rec, 0);
    const d = startDuel(a, [b], seedRng('e'));
    const lines = readLines(d, { strike: 3 });
    expect(lines[0]).toBe('Joran is reading your strikes (+3)');
    expect(lines.some((l) => /^Joran is reading your Shii-Cho \(\+1\.7; began the fight at \+1\.7 from earlier fights\)$/.test(l))).toBe(true);
    expect(lines.some((l) => /^You're reading Joran's Shii-Cho \(\+0\.9; began the fight at \+0\.9 from earlier fights\)$/.test(l))).toBe(true);
  });
});
