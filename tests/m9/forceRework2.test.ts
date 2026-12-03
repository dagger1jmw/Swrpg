// m9-force-rework2 (Jared, 3 Dec 2026; D-710; spec/force-techniques.md): a Jedi's Force Output, the known-technique practice rate,
// the Knight's technique block, Move Object for the Sith and the inventory's applications.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { JEDI_OUTPUT_SHARE, jediOutputShare } from '../../src/data/archetypes';
import { APPLICATIONS, APPLICATION_BY_ID, KNIGHT_TECHNIQUE_HOURS, KNOWN_PRACTICE_MULT, ORDER_SHARE_CUTS_CORE, SOURCE_MULT, curriculumFor } from '../../src/data/forceTechniques';
import { absDayFromDate } from '../../src/engine/calendar';
import { xpForLevel } from '../../src/engine/curve';
import { practiceRate, splitKnown } from '../../src/engine/forceTechniques';
import { computeCreation, type CreationInput } from '../../src/features/character/creation';
import { selectSkillXp } from '../../src/features/progression/selectors';
import { resolveTraining } from '../../src/features/progression/training';
import { planDay } from '../../src/features/routines/scheduler';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { TEST_START_DATE } from '../support/dates';

const START = absDayFromDate(TEST_START_DATE);
const at = (year: number) => absDayFromDate({ year, month: 1, day: 1 });
const make = (o: { rank?: string; path?: 'jedi' | 'sith'; archetype?: string; techniques?: Record<string, number>; age?: number } = {}): GameState =>
  createInitialState<GameState>(REGISTRY, {
    campaignId: 'c2',
    branchId: 'b1',
    seed: 'ft2',
    start: { day: at(-3661), second: 8 * 3600 },
    character: { name: 'Kael', birthDay: at(-3661) - (o.age ?? 30) * 368, path: o.path ?? 'jedi', archetype: o.archetype ?? 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    startingXp: { soresu: xpForLevel(40), forceControl: xpForLevel(50), forceSense: xpForLevel(45), willpower: xpForLevel(60) },
    startingTechniques: o.techniques ?? {},
    rank: o.rank ?? 'knight',
  });
const creation = (age: number, over: Partial<CreationInput> = {}): CreationInput => ({
  name: 'Kael',
  birthDay: START - Math.round(age * 368),
  startDay: START,
  speciesId: 'human',
  path: 'jedi',
  archetype: 'jediGuardian',
  rank: age >= 50 ? 'master' : 'knight',
  trainingStartAge: 4,
  talents: {},
  dominantHand: 'right',
  storyException: true,
  ...over,
});
const resolved = (r: ReturnType<typeof resolveTraining>) => (r.ok ? (r.events.find((e) => e.type === 'activityResolved') as unknown as { techniques?: Record<string, number>; credited: Record<string, number> }) : null);

describe('1. a Jedi\'s Force Output comes with Force Control (the D-191 share rule)', () => {
  it('archetype-weighted shares: Guardians most, Consulars least; none for the Sith (they train Output themselves)', () => {
    expect(JEDI_OUTPUT_SHARE['jediGuardian']).toBeGreaterThan(JEDI_OUTPUT_SHARE['jediSentinel']!);
    expect(JEDI_OUTPUT_SHARE['jediSentinel']).toBeGreaterThan(JEDI_OUTPUT_SHARE['jediConsular']!);
    expect(jediOutputShare('sith', 'sithWarrior')).toBe(0);
    expect(jediOutputShare('career', 'soldier')).toBe(0);
  });
  it('on the loop: every Force Control XP a Jedi gains gives the share to Force Output, on top (Force Control keeps all of it)', () => {
    const s = make();
    const r = resolveTraining(s, { activityId: 'forceControlDrill', skillId: 'forceControl', hours: 1, source: { kind: 'instructor' } });
    expect(r.ok).toBe(true);
    const ev = resolved(r)!;
    const after = applyEvents(REGISTRY, s, r.ok ? r.events : [], { source: 'engine' }).state;
    expect(selectSkillXp(after, 'forceOutput')).toBeCloseTo(JEDI_OUTPUT_SHARE['jediGuardian']! * ev.credited['forceControl']!, 9);
    expect(selectSkillXp(after, 'forceControl') - selectSkillXp(s, 'forceControl')).toBeCloseTo(ev.credited['forceControl']!, 9);
    // A Sith gains no Output from Force Control (the apprentice row has its own Output block).
    const sith = make({ path: 'sith', archetype: 'sithWarrior', rank: 'lord' });
    const rs = resolveTraining(sith, { activityId: 'forceControlDrill', skillId: 'forceControl', hours: 1, source: { kind: 'solo' } });
    const sa = applyEvents(REGISTRY, sith, rs.ok ? rs.events : [], { source: 'engine' }).state;
    expect(selectSkillXp(sa, 'forceOutput')).toBe(selectSkillXp(sith, 'forceOutput'));
  });
  it('at creation: generated Jedi have Force Output, and the Guardian Knight\'s Telekinesis and Push read it', () => {
    for (const arch of ['jediGuardian', 'jediConsular', 'jediSentinel']) expect(computeCreation(creation(30, { archetype: arch })).levels['forceOutput'] ?? 0, arch).toBeGreaterThan(15);
    const g = computeCreation(creation(30)).levels;
    const c = computeCreation(creation(30, { archetype: 'jediConsular' })).levels;
    expect(g['forceOutput']!).toBeGreaterThan(c['forceOutput']!);
    // D-709 had Force Output 0: Telekinesis and Push at 23.5 for this Knight. The Master at 50 is back above the old D-191 kit (53.1 / 45.0).
    expect(g['telekinesis']!).toBeGreaterThan(30);
    expect(g['forcePush']!).toBeGreaterThan(30);
    const m = computeCreation(creation(50)).levels;
    expect(m['telekinesis']!).toBeGreaterThan(53.1);
    expect(m['forcePush']!).toBeGreaterThan(45.0);
  });
});

describe('2-4. curriculum on top; Move Object for the Sith; the known-technique rate', () => {
  it('the curriculum share rides on the block (ruled), and the Sith academies teach Move Object (ruled)', () => {
    expect(ORDER_SHARE_CUTS_CORE).toBe(false);
    expect(curriculumFor('sith', 'sithWarrior').map((e) => e.id)).toContain('moveObject');
  });
  it('rates: a teacher x1.0; a known technique without a teacher x0.8; a new one from a text x0.7, alone x0.3', () => {
    expect(KNOWN_PRACTICE_MULT).toBe(0.8);
    expect(SOURCE_MULT).toEqual({ teacher: 1, text: 0.7, self: 0.3 });
    expect(practiceRate('teacher', true)).toBe(1);
    expect(practiceRate('teacher', false)).toBe(1);
    expect(practiceRate('self', true)).toBe(0.3);
    expect(practiceRate('text', true)).toBe(0.7);
    expect(practiceRate('self', false)).toBe(0.8);
    expect(practiceRate('text', false)).toBe(0.8);
  });
  it('practising a known technique alone counts x0.8; starting one alone x0.3', () => {
    const s = make({ techniques: { push: 100 } });
    const known = resolved(resolveTraining(s, { activityId: 'techniquePractice', techniqueId: 'push', hours: 1, source: { kind: 'solo' } }))!;
    expect(known.techniques?.['push']).toBeCloseTo(0.8, 9);
    const fresh = resolved(resolveTraining(s, { activityId: 'techniquePractice', techniqueId: 'pull', hours: 1, source: { kind: 'solo' } }))!;
    expect(fresh.techniques?.['pull']).toBeCloseTo(0.3, 9);
    const drill = resolved(resolveTraining(s, { activityId: 'pushPullDrills', skillId: 'forcePush', hours: 2, source: { kind: 'solo' } }))!;
    expect(drill.techniques?.['push']).toBeCloseTo(1.6, 9);
  });
});

describe('5. the Knight\'s technique block', () => {
  it('a Knight\'s Force session marked as the block practises the techniques known (x0.8 alone), and the core stats train the same', () => {
    const s = make({ techniques: { moveObject: 300, push: 300, jump: 100, pull: 10 } });
    const plain = resolved(resolveTraining(s, { activityId: 'forceControlDrill', skillId: 'forceControl', hours: 2, source: { kind: 'solo' } }))!;
    const block = resolved(resolveTraining(s, { activityId: 'forceControlDrill', skillId: 'forceControl', hours: 2, source: { kind: 'solo' }, techniqueHours: KNIGHT_TECHNIQUE_HOURS }))!;
    expect(plain.techniques).toBeUndefined();
    expect(block.credited).toEqual(plain.credited);
    const t = block.techniques!;
    expect(Object.values(t).reduce((a, b) => a + b, 0)).toBeCloseTo(KNIGHT_TECHNIQUE_HOURS * KNOWN_PRACTICE_MULT, 9);
    // Pull is still being learned: only the known ones; the Guardian's curriculum weights split them.
    expect(Object.keys(t).sort()).toEqual(['jump', 'moveObject', 'push']);
    expect(t['moveObject']!).toBeGreaterThan(t['push']!);
    expect(t['push']!).toBeGreaterThan(t['jump']!);
  });
  it('the player\'s plan steers it', () => {
    const s0 = make({ techniques: { moveObject: 300, push: 300 } });
    const s = applyEvents(REGISTRY, s0, [{ type: 'techniquePlanSet', plan: { push: 1 } }], { source: 'player' }).state;
    const ev = resolved(resolveTraining(s, { activityId: 'senseAwareness', skillId: 'forceSense', hours: 1, source: { kind: 'solo' }, techniqueHours: 1 }))!;
    expect(ev.techniques).toEqual({ push: KNOWN_PRACTICE_MULT });
  });
  it('the routine marks up to 1 h of a Knight\'s Force work a day; a Padawan\'s day has no block (the curriculum share is theirs)', () => {
    const s = make({ techniques: { moveObject: 300 } });
    const plan = planDay(s, s.routines.active, {});
    const marked = plan.items.filter((x) => x.kind === 'train' && (x as { techniqueHours?: number }).techniqueHours);
    const total = marked.reduce((a, x) => a + ((x as { techniqueHours?: number }).techniqueHours ?? 0), 0);
    if (plan.trainingDay && !plan.recovery) {
      expect(total).toBeGreaterThan(0);
      expect(total).toBeLessThanOrEqual(KNIGHT_TECHNIQUE_HOURS + 1e-9);
    }
    const p = make({ rank: 'padawan', age: 15 });
    expect(planDay(p, p.routines.active, {}).items.some((x) => (x as { techniqueHours?: number }).techniqueHours)).toBe(false);
  });
  it('the closed form gives the Knight years the same practice: a Master at 50 has more hours on every curriculum technique than the Knight at 30', () => {
    const k = computeCreation(creation(30)).startingTechniques;
    const m = computeCreation(creation(50)).startingTechniques;
    for (const id of ['moveObject', 'push', 'jump', 'pull', 'mindTrick']) expect(m[id] ?? 0, id).toBeGreaterThan(k[id] ?? 0);
    // Techniques still being learned at Knighthood stay as they were (the block practises the known ones).
    expect(m['precognition'] ?? 0).toBeCloseTo(k['precognition'] ?? 0, 6);
  });
  it('splitKnown: curriculum weights over the known techniques; one known from outside the curriculum at weight 1', () => {
    expect(splitKnown(4, [{ id: 'push', weight: 3, from: 'initiate' }], ['push', 'pull'])).toEqual({ push: 3, pull: 1 });
    expect(splitKnown(4, [], [])).toEqual({});
  });
});

describe('8. the inventory\'s applications', () => {
  it('every application row of the sorted inventory is in the data, by name or by a listed alias', () => {
    const inv = readFileSync('docs-v2/spec/force-power-inventory.md', 'utf8');
    const rows = inv.split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Power') && !l.startsWith('| ---'));
    const apps = rows.map((l) => l.split('|').map((x) => x.trim())).filter((c) => /application/i.test(c[4] ?? '')).map((c) => c[1]!);
    expect(apps).toHaveLength(166);
    const norm = (x: string) => x.toLowerCase().replace(/\(technique\)|\(ability\)/g, '').replace(/force/g, '').replace(/[^a-z]/g, '');
    const names = new Set(APPLICATIONS.map((a) => norm(a.name)));
    // Aliases of entries already in the data, and applications of separate techniques (not opened yet: an application's base is a base technique).
    const ALIASES: Record<string, string> = {
      'Battle sense (ability)': 'battlePrecognition',
      'Daen nosi': 'locateNexus',
      'Force Track': 'trackByTheForce',
      'Force projection': 'doppelganger',
      'Force storm (weather)': 'summonStorm',
      'Injure/Kill': 'forceKill',
      'Resist Stun': 'stunNegation',
      // Placed by Jared, 3 Dec 2026 (D-711): Summon fear is Mind trick's fear.
      'Summon fear': 'forceFear',
    };
    // Glowball and Golden flash are Force Light's, Mass Force drain Force Drain's, Attune armor Imbue item's (all separate techniques);
    // Consume Essence (Force Drain's) and Fighting-sight (Precognition's) are applications since D-711.
    const ON_SEPARATE = ['Glowball', 'Golden flash', 'Mass Force drain', 'Attune armor'];
    for (const a of apps) {
      if (ON_SEPARATE.includes(a)) continue;
      if (ALIASES[a]) {
        expect(APPLICATION_BY_ID.has(ALIASES[a]!), a).toBe(true);
        continue;
      }
      const n = norm(a);
      expect([...names].some((x) => x === n || x.startsWith(n) || n.startsWith(x)), a).toBe(true);
    }
    expect(APPLICATIONS).toHaveLength(215);
  });
});
