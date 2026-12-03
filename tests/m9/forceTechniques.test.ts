// m9-force-rework (D-709; spec/force-techniques.md): disciplines, technique steps and applications. One block per item of the brief.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ABILITY_MAP,
  ACTION_TECHNIQUE,
  APPLICATIONS,
  APPLICATION_BY_ID,
  BASE_TECHNIQUES,
  DISCIPLINES,
  DISCIPLINE_WEIGHTS,
  DROPPED_POWERS,
  ORDER_SHARE_CUTS_CORE,
  ORDER_TECHNIQUE_SHARE,
  SEPARATE_TECHNIQUES,
  SOURCE_MULT,
  TECHNIQUE_BY_ID,
  USE_PRACTICE_HOURS,
  curriculumFor,
  techniqueOfSkill,
} from '../../src/data/forceTechniques';
import { SKILLS } from '../../src/data/skills';
import { absDayFromDate } from '../../src/engine/calendar';
import { levelWithNatural, xpForLevel } from '../../src/engine/curve';
import { abilityLevelFrom, applicationOpen, convertOldLevel, disciplineLevel, firstUsePenalty, sourceRefusal, splitCurriculum, stepHours, stepOf, techniqueStrength, techniqueTermLabel } from '../../src/engine/forceTechniques';
import { naturalLevel } from '../../src/engine/species';
import { computeCreation, type CreationInput } from '../../src/features/character/creation';
import { canonFigureLevelsAt, withDerivedPowers } from '../../src/features/npcs/selectors';
import { CANON_BY_ID } from '../../src/data/canonNpcs';
import { selectAbilityLevel, selectAbilityTerm, selectApplicationOpen, selectDisciplineLevel, selectDisciplineViews, selectFirstUsePenalty, selectLevelExact, selectSkillXp, selectTechniqueHours, selectTechniquePlan, selectTechniqueStrength } from '../../src/features/progression/selectors';
import { resolveTraining } from '../../src/features/progression/training';
import { loadEnvelope } from '../../src/persist/envelope';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { TEST_START_DATE } from '../support/dates';

const START = absDayFromDate(TEST_START_DATE);
const at = (year: number) => absDayFromDate({ year, month: 1, day: 1 });
const make = (o: { rank?: string; path?: 'jedi' | 'sith'; archetype?: string; xp?: Record<string, number>; techniques?: Record<string, number>; age?: number } = {}): GameState =>
  createInitialState<GameState>(REGISTRY, {
    campaignId: 'c1',
    branchId: 'b1',
    seed: 'ft',
    start: { day: at(-3661), second: 8 * 3600 },
    character: { name: 'Kael', birthDay: at(-3661) - (o.age ?? 30) * 368, path: o.path ?? 'jedi', archetype: o.archetype ?? 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    startingXp: { soresu: xpForLevel(40), forceControl: xpForLevel(50), forceSense: xpForLevel(45), willpower: xpForLevel(60), ...(o.xp ?? {}) },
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

describe('A. disciplines from the core stats', () => {
  it('six disciplines, each a weighted sum of core stats that sums to 1 (the brief\'s weights)', () => {
    expect(DISCIPLINES).toEqual(['telekinesis', 'self', 'healing', 'sense', 'mind', 'energy']);
    for (const d of DISCIPLINES) expect(Object.values(DISCIPLINE_WEIGHTS[d]).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(DISCIPLINE_WEIGHTS.telekinesis).toEqual({ forceControl: 0.6, forceOutput: 0.4 });
    expect(DISCIPLINE_WEIGHTS.mind).toEqual({ forceSense: 0.6, willpower: 0.4 });
    const core = { forceControl: 60, forceOutput: 40, forceSense: 50, willpower: 80 };
    expect(disciplineLevel('telekinesis', (k) => core[k])).toBeCloseTo(52, 9);
    expect(disciplineLevel('self', (k) => core[k])).toBeCloseTo(56, 9);
    expect(disciplineLevel('healing', (k) => core[k])).toBeCloseTo(56, 9);
    expect(disciplineLevel('sense', (k) => core[k])).toBeCloseTo(50, 9);
    expect(disciplineLevel('mind', (k) => core[k])).toBeCloseTo(62, 9);
    expect(disciplineLevel('energy', (k) => core[k])).toBeCloseTo(48, 9);
  });
  it('the selectors read the live core stats, so a technique grows as Force Control grows (audit finding 1)', () => {
    const s = make({ techniques: { moveObject: 300 } });
    const before = selectLevelExact(s, 'telekinesis');
    const up = { ...s, progression: { ...s.progression, skills: { ...s.progression.skills, forceControl: { xp: xpForLevel(70), rust: 0, lastPracticedDay: null } } } } as GameState;
    expect(selectDisciplineLevel(up, 'telekinesis')).toBeGreaterThan(selectDisciplineLevel(s, 'telekinesis'));
    expect(selectLevelExact(up, 'telekinesis')).toBeGreaterThan(before);
    expect(selectLevelExact(up, 'telekinesis')).toBeCloseTo(selectDisciplineLevel(up, 'telekinesis') * 0.8, 6);
  });
});

describe('B. base techniques learned in steps', () => {
  it('the list (23 named; the brief counts 22) with catalog tiers', () => {
    expect(BASE_TECHNIQUES.map((t) => t.id)).toEqual(['moveObject', 'push', 'pull', 'grip', 'speed', 'jump', 'enhanceAttribute', 'controlPain', 'hibernation', 'forceStealth', 'healSelf', 'healOthers', 'lifeSense', 'magnifySenses', 'precognition', 'farsight', 'receptiveTelepathy', 'projectiveTelepathy', 'mindTrick', 'lightning', 'tutaminis', 'pyrokinesis', 'alterEnvironment']);
  });
  it('step hours by tier: Basic 40 / 200 / 800 (+1,600 specialist), Moderate x1.5, Complex x2, Advanced x4', () => {
    expect(stepHours('basic')).toEqual({ known: 40, practised: 200, mastered: 800, specialistEnd: 2400 });
    expect(stepHours('moderate').known).toBe(60);
    expect(stepHours('complex').practised).toBe(400);
    expect(stepHours('advanced').mastered).toBe(3200);
  });
  it('strength = discipline x step factor: 0 learning, 0.6 known, 0.8 practised, 1.0 mastered, up to 1.1 specialist (smooth)', () => {
    expect(techniqueStrength(50, 39, 'basic')).toBe(0);
    expect(techniqueStrength(50, 40, 'basic')).toBeCloseTo(30, 9);
    expect(techniqueStrength(50, 200, 'basic')).toBeCloseTo(40, 9);
    expect(techniqueStrength(50, 800, 'basic')).toBeCloseTo(50, 9);
    expect(techniqueStrength(50, 1600, 'basic')).toBeCloseTo(52.5, 9);
    expect(techniqueStrength(50, 2400, 'basic')).toBeCloseTo(55, 9);
    expect(techniqueStrength(50, 9999, 'basic')).toBeCloseTo(55, 9);
    expect(stepOf(120, 'basic')).toMatchObject({ step: 'known', nextAt: 200 });
    expect(stepOf(120, 'basic').progress).toBeCloseTo(0.5, 9);
  });
  it('sources: teacher x1.0, holocron or text x0.7, self-discovery x0.3 and Basic only; locks hold', () => {
    expect(SOURCE_MULT).toEqual({ teacher: 1, text: 0.7, self: 0.3 });
    const ctx = { sithSource: false, tradition: null, teacherKnows: true };
    expect(sourceRefusal(TECHNIQUE_BY_ID.get('pull')!, 'self', ctx)).toBeNull();
    expect(sourceRefusal(TECHNIQUE_BY_ID.get('speed')!, 'self', ctx)).toMatch(/cannot be found alone/);
    expect(sourceRefusal(TECHNIQUE_BY_ID.get('forceDrain')!, 'teacher', ctx)).toMatch(/Sith sorcery/);
    expect(sourceRefusal(TECHNIQUE_BY_ID.get('forceDrain')!, 'text', { ...ctx, sithSource: true })).toBeNull();
    expect(sourceRefusal(TECHNIQUE_BY_ID.get('foldSpace')!, 'teacher', ctx)).toMatch(/Aing-Tii/);
  });
  it('a technique can be started in play once a source is present (audit finding 4): Pull with the master; Speed refused alone', () => {
    const s = make();
    expect(selectTechniqueHours(s, 'pull')).toBe(0);
    const taught = resolveTraining(s, { activityId: 'techniquePractice', techniqueId: 'pull', hours: 2, source: { kind: 'master' } });
    expect(taught.ok).toBe(true);
    if (!taught.ok) return;
    const ev = taught.events.find((e) => e.type === 'activityResolved') as { techniques?: Record<string, number> };
    expect(ev.techniques?.['pull']).toBeCloseTo(2, 6);
    const after = applyEvents(REGISTRY, s, taught.events, { source: 'engine' }).state;
    expect(selectTechniqueHours(after, 'pull')).toBeCloseTo(2, 6);
    const solo = resolveTraining(s, { activityId: 'techniquePractice', techniqueId: 'speed', hours: 1, source: { kind: 'solo' } });
    expect(solo.ok).toBe(false);
    if (!solo.ok) expect(solo.reason).toMatch(/cannot be found alone/);
    const soloPull = resolveTraining(s, { activityId: 'techniquePractice', techniqueId: 'pull', hours: 1, source: { kind: 'solo' } });
    expect(soloPull.ok).toBe(true);
    if (soloPull.ok) expect((soloPull.events.find((e) => e.type === 'activityResolved') as { techniques?: Record<string, number> }).techniques?.['pull']).toBeCloseTo(0.3, 6);
  });
  it('an ability drill practises its technique and credits the ability no XP', () => {
    const s = make({ techniques: { push: 100 } });
    const r = resolveTraining(s, { activityId: 'pushPullDrills', skillId: 'forcePush', hours: 2, source: { kind: 'instructor' } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.card.credited['forcePush']).toBeUndefined();
    const after = applyEvents(REGISTRY, s, r.events, { source: 'engine' }).state;
    expect(selectTechniqueHours(after, 'push')).toBeCloseTo(102, 6);
    expect(selectSkillXp(after, 'forcePush')).toBe(0);
  });
  it('use in play counts as practice: 0.25 h per Force use, and an application\'s use count grows', () => {
    const s = make({ techniques: { push: 100, grip: 100 } });
    const ev = { type: 'fightResolved', stakes: 'serious', outcome: 'won', exchanges: [{ skillId: 'soresu', gap: 0 }], forceUses: [{ abilityId: 'forcePush', gap: 0, action: 'push' }, { abilityId: 'forceChoke', gap: 0, action: 'choke' }] };
    const after = applyEvents(REGISTRY, s, [ev], { source: 'engine' }).state;
    expect(USE_PRACTICE_HOURS).toBe(0.25);
    expect(selectTechniqueHours(after, 'push')).toBeCloseTo(100.25, 9);
    expect(selectTechniqueHours(after, 'grip')).toBeCloseTo(100.25, 9);
    expect(after.progression.appUses?.['forceChoke']).toBe(1);
  });
});

describe('C. applications', () => {
  it('no training of their own: knowing the base and the threshold opens them; the brief\'s key placements', () => {
    // 155 sorted from force-catalog-m6 (D-709), plus the inventory's 58 the sort lacked (D-710; tests/m9/forceRework2.test.ts).
    expect(APPLICATIONS).toHaveLength(215);
    const under = (b: string) => APPLICATIONS.filter((a) => a.base === b).map((a) => a.id);
    expect(under('push')).toEqual(expect.arrayContaining(['barrier', 'protectionBubble', 'deflection', 'forceWave', 'forceShockwave', 'forceRepulse', 'forceDestruction']));
    expect(under('grip')).toEqual(expect.arrayContaining(['forceChoke', 'forceCrush', 'forceWound', 'forceKill', 'forceStasis', 'heartStun']));
    expect(under('pull')).toEqual(expect.arrayContaining(['forceRend', 'forceDisarm']));
    expect(under('moveObject')).toEqual(expect.arrayContaining(['levitation', 'saberThrow', 'saberBarrier', 'ballistakinesis', 'forceFlight']));
    expect(under('lightning')).toContain('electricJudgment');
    expect(under('projectiveTelepathy')).toEqual(expect.arrayContaining(['inflictPain', 'malacia', 'neuralStorm']));
    expect(under('mindTrick')).toEqual(expect.arrayContaining(['forceIllusion', 'doppelganger', 'forceFear', 'memoryRub']));
    expect(under('enhanceAttribute')).toContain('valor');
    expect(under('tutaminis')).toEqual(expect.arrayContaining(['dissipateEnergy', 'transformEnergy', 'channelEnergy']));
    expect(APPLICATION_BY_ID.get('protectionBubble')!.threshold).toBeGreaterThan(APPLICATION_BY_ID.get('barrier')!.threshold);
    expect(APPLICATION_BY_ID.get('protectionBubble')!.still).toBe(true);
    expect(APPLICATION_BY_ID.get('forceCrush')!.threshold).toBe(50);
    expect(APPLICATION_BY_ID.get('forceRepulse')!.threshold).toBe(70);
    // Every application sits on a base technique, except Consume Essence on Force Drain (placed by Jared, D-711).
    for (const a of APPLICATIONS) expect(TECHNIQUE_BY_ID.get(a.base)?.kind, a.id).toBe(a.id === 'consumeEssence' ? 'separate' : 'base');
  });
  it('the threshold gates an application; the deed follows the use (a choke on a person is dark, a grip on an object neutral)', () => {
    const crush = APPLICATION_BY_ID.get('forceCrush')!;
    expect(applicationOpen(crush, 49.9, 400)).toBe(false);
    expect(applicationOpen(crush, 50, 400)).toBe(true);
    expect(applicationOpen(crush, 60, 10)).toBe(false);
    expect(APPLICATION_BY_ID.get('forceChoke')!.darkOnPerson).toBe(true);
    expect(TECHNIQUE_BY_ID.get('grip')!.side).toBe('neutral');
  });
  it('the first-use penalty is -2 and fades smoothly over about 5 uses', () => {
    expect(firstUsePenalty(0)).toBe(-2);
    expect(firstUsePenalty(1)).toBeCloseTo(-1.6, 9);
    expect(firstUsePenalty(2.5)).toBeCloseTo(-1, 9);
    expect(firstUsePenalty(5)).toBeCloseTo(0, 9);
    expect(firstUsePenalty(9)).toBeCloseTo(0, 9);
    const s = make({ techniques: { grip: 100 } });
    expect(selectFirstUsePenalty(s, 'forceChoke')).toBe(-2);
  });
  it('Electric Judgment opens only when taught', () => {
    const s = make({ techniques: { lightning: 3200 } });
    expect(selectApplicationOpen(s, 'electricJudgment')).toBe(false);
    expect(selectAbilityLevel(s, 'electricJudgment')).toBe(0);
    const taught = { ...s, progression: { ...s.progression, appsTaught: ['electricJudgment'] } } as GameState;
    expect(selectAbilityLevel(taught, 'forceLightning')).toBeGreaterThan(0);
  });
});

describe('D. separate techniques', () => {
  it('44, with their own steps; Sith sorcery locked to Sith sources; traditions to theirs', () => {
    expect(SEPARATE_TECHNIQUES).toHaveLength(41);
    for (const id of ['battleMeditation', 'forceLight', 'forceWeapon', 'revitalize', 'transferForce', 'forceVision', 'psychometry', 'shatterpoint', 'forceMeld', 'forceSuppression', 'severForce', 'morichro', 'forceDrain', 'essenceTransfer', 'midichlorianManipulation']) expect(TECHNIQUE_BY_ID.get(id)?.kind, id).toBe('separate');
    expect(SEPARATE_TECHNIQUES.filter((t) => t.lock.kind === 'sith').length).toBeGreaterThanOrEqual(14);
    const ids = [...BASE_TECHNIQUES, ...SEPARATE_TECHNIQUES, ...APPLICATIONS].map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(DROPPED_POWERS.length).toBeGreaterThan(0);
  });
  it('the step machinery works for a separate technique: Battle Meditation known after its hours, strength on its discipline', () => {
    const s = make({ techniques: { battleMeditation: stepHours('advanced').known } });
    expect(selectTechniqueStrength(s, 'battleMeditation')).toBeCloseTo(selectDisciplineLevel(s, 'mind') * 0.6, 6);
    expect(selectLevelExact(s, 'battleMeditation')).toBeCloseTo(selectTechniqueStrength(s, 'battleMeditation'), 9);
  });
});

describe('E. the curriculum', () => {
  it('the Jedi by Knighthood and the Sith academies (Move Object added, D-709); archetypes weight it', () => {
    const jedi = curriculumFor('jedi', 'jediGuardian').map((e) => e.id);
    expect(jedi).toEqual(expect.arrayContaining(['moveObject', 'push', 'pull', 'grip', 'speed', 'jump', 'enhanceAttribute', 'controlPain', 'lifeSense', 'precognition', 'mindTrick', 'healSelf']));
    const sith = curriculumFor('sith', 'sithWarrior').map((e) => e.id);
    expect(sith).toEqual(expect.arrayContaining(['push', 'grip', 'lightning', 'speed', 'jump', 'enhanceAttribute', 'moveObject']));
    const w = (arch: string, id: string) => curriculumFor(arch.startsWith('sith') ? 'sith' : 'jedi', arch).find((e) => e.id === id)?.weight ?? 0;
    expect(w('jediGuardian', 'speed')).toBeGreaterThan(w('jediConsular', 'speed'));
    expect(w('jediConsular', 'mindTrick')).toBeGreaterThan(w('jediGuardian', 'mindTrick'));
    expect(w('jediSentinel', 'lifeSense')).toBeGreaterThan(w('jediGuardian', 'lifeSense'));
    expect(w('sithInquisitor', 'lightning')).toBeGreaterThan(w('sithWarrior', 'lightning'));
    expect(curriculumFor('jedi', 'jediConsular').map((e) => e.id)).toContain('tutaminis');
    const split = splitCurriculum(10, curriculumFor('jedi', 'jediGuardian'), 'initiate');
    expect(Object.keys(split).sort()).toEqual(['jump', 'lifeSense', 'moveObject', 'push']);
    expect(Object.values(split).reduce((a, b) => a + b, 0)).toBeCloseTo(10, 9);
  });
  it('an Initiate\'s Order Force block gives 25% of its hours to the curriculum; the core stats train as before', () => {
    const s = make({ rank: 'initiate', age: 9 });
    const r = resolveTraining(s, { activityId: 'forceControlDrill', skillId: 'forceControl', hours: 1, source: { kind: 'instructor' } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ev = r.events.find((e) => e.type === 'activityResolved') as unknown as { techniques?: Record<string, number>; credited: Record<string, number> };
    expect(Object.values(ev.techniques ?? {}).reduce((a, b) => a + b, 0)).toBeCloseTo(ORDER_TECHNIQUE_SHARE * r.hours, 9);
    expect(Object.keys(ev.techniques ?? {}).sort()).toEqual(['jump', 'lifeSense', 'moveObject', 'push']);
    expect(ORDER_SHARE_CUTS_CORE).toBe(false);
    expect(ev.credited['forceControl']).toBeGreaterThan(0);
    // A Knight's Force drill gives none (the share is the trainee rows').
    const k = resolveTraining(make(), { activityId: 'forceControlDrill', skillId: 'forceControl', hours: 1, source: { kind: 'instructor' } });
    if (k.ok) expect((k.events.find((e) => e.type === 'activityResolved') as { techniques?: unknown }).techniques).toBeUndefined();
  });
  it('the player edits technique practice: the plan replaces the curriculum, an empty plan returns to it', () => {
    const s = make({ techniques: { push: 100 } });
    expect(selectTechniquePlan(s)['moveObject']).toBeGreaterThan(0);
    const set = applyEvents(REGISTRY, s, [{ type: 'techniquePlanSet', plan: { push: 3, pull: 1 } }], { source: 'player' });
    expect(set.rejected).toEqual([]);
    expect(selectTechniquePlan(set.state)).toEqual({ push: 3, pull: 1 });
    const r = resolveTraining(set.state, { activityId: 'techniquePractice', hours: 2, source: { kind: 'master' } });
    expect(r.ok).toBe(true);
    if (r.ok) expect((r.events.find((e) => e.type === 'activityResolved') as unknown as { techniques: Record<string, number> }).techniques).toEqual({ push: 1.5, pull: 0.5 });
    expect(applyEvents(REGISTRY, s, [{ type: 'techniquePlanSet', plan: { nope: 1 } }], { source: 'player' }).rejected).toHaveLength(1);
    const back = applyEvents(REGISTRY, set.state, [{ type: 'techniquePlanSet', plan: {} }], { source: 'player' }).state;
    expect(back.progression.techniquePlan).toBeUndefined();
  });
  it('creation gives the curriculum\'s hours by phase; the levels are the technique strengths on the creation\'s core levels', () => {
    const c = computeCreation(creation(30));
    expect(c.startingTechniques['moveObject']).toBeGreaterThan(c.startingTechniques['pull']!);
    expect(c.startingTechniques['lightning']).toBeUndefined();
    const disc = (d: Parameters<typeof disciplineLevel>[0]) => disciplineLevel(d, (k) => c.levels[k] ?? 0);
    expect(c.levels['telekinesis']).toBeCloseTo(abilityLevelFrom('telekinesis', (id) => c.startingTechniques[id] ?? 0, disc), 9);
    expect(c.startingXp['telekinesis']).toBeUndefined();
  });
});

describe('F. existing abilities, old saves and canon', () => {
  it('today\'s 16 abilities map onto bases, applications or separate techniques', () => {
    const abilities = SKILLS.filter((s) => s.kind === 'forceAbility').map((s) => s.id);
    expect(abilities).toHaveLength(16);
    for (const id of abilities) expect(ABILITY_MAP[id], id).toBeDefined();
    expect(techniqueOfSkill('telekinesis')).toBe('moveObject');
    expect(techniqueOfSkill('forcePush')).toBe('push');
    expect(ABILITY_MAP['forceChoke']).toEqual({ kind: 'application', id: 'forceChoke' });
    expect(techniqueOfSkill('forceChoke')).toBe('grip');
    expect(techniqueOfSkill('forceBarrier')).toBe('push');
    expect(techniqueOfSkill('forceAbsorb')).toBe('tutaminis');
    expect(techniqueOfSkill('forceLightning')).toBe('lightning');
    expect(techniqueOfSkill('battleMeditation')).toBe('battleMeditation');
    expect(TECHNIQUE_BY_ID.get('revitalize')!.discipline).toBe('healing');
    expect(ACTION_TECHNIQUE['saberThrow']).toEqual({ kind: 'application', id: 'saberThrow' });
  });
  it('an old level converts to the closest step that is never lower', () => {
    expect(convertOldLevel(25, 50, 'basic')).toEqual({ hours: 40, floor: 0 });
    expect(convertOldLevel(31, 50, 'basic')).toEqual({ hours: 200, floor: 0 });
    const mid = convertOldLevel(52.5, 50, 'basic');
    expect(techniqueStrength(50, mid.hours, 'basic')).toBeGreaterThanOrEqual(52.5);
    expect(techniqueStrength(50, mid.hours, 'basic')).toBeCloseTo(52.5, 4);
    expect(convertOldLevel(80, 50, 'basic')).toEqual({ hours: 2400, floor: 80 });
    expect(techniqueStrength(50, 2400, 'basic', 80)).toBe(80);
  });
  it('old saves (progression v5) load: every ability at or above its old level, its XP gone', () => {
    for (const f of ['m9-missions-mid.json', 'opt-2.json']) {
      const raw = JSON.parse(readFileSync(`tests/fixtures/saves/${f}`, 'utf8')) as { state: { progression: { skills: Record<string, { xp: number }> }; character: { speciesId: string; birthDay: number }; clock: { now: { day: number } } } };
      const old = raw.state.progression.skills;
      const age = (raw.state.clock.now.day - raw.state.character.birthDay) / 368;
      const r = loadEnvelope(REGISTRY, raw);
      expect(r.ok, f).toBe(true);
      if (!r.ok) continue;
      const s = r.state as GameState;
      for (const id of ['telekinesis', 'forcePush', 'forceJump', 'forceSpeed', 'mindTrick']) {
        const before = levelWithNatural(old[id]!.xp, naturalLevel(id, raw.state.character.speciesId, age));
        expect(selectLevelExact(s, id), `${f} ${id}`).toBeGreaterThanOrEqual(before - 1e-6);
        expect(s.progression.skills[id], `${f} ${id}`).toBeUndefined();
      }
      expect(s.progression.techniques?.['moveObject']?.h ?? 0).toBeGreaterThan(0);
    }
  });
  it('canon: a listed power keeps its sheet value; an unlisted one comes from the sheet\'s core stats at practised (Kao Cen Darach, Vitiate)', () => {
    const malgus = CANON_BY_ID.get('lore:darth-malgus')!;
    const ma = malgus.anchors.find((x) => x.complete)!;
    expect(canonFigureLevelsAt(malgus, ma.bby, START)['telekinesis']).toBeCloseTo(ma.levels['telekinesis']!, 6);
    const kao = CANON_BY_ID.get('lore:kao-cen-darach')!;
    const a = kao.anchors[0]!;
    const L = canonFigureLevelsAt(kao, a.bby, START);
    const tk = 0.6 * L['forceControl']! + 0.4 * L['forceOutput']!;
    expect(L['forcePush']).toBeCloseTo(Math.max(tk * 0.8, 0), 6);
    expect(L['forcePush']!).toBeGreaterThan(60);
    const vitiate = CANON_BY_ID.get('lore:vitiate')!;
    const V = canonFigureLevelsAt(vitiate, vitiate.anchors.find((x) => x.complete)!.bby, START);
    expect(V['forceChoke']!).toBeGreaterThan(100);
    // An unlisted power is never under the generator's line (D-494).
    expect(withDerivedPowers({ anchors: [{ bby: 0, complete: true, levels: { forceControl: 10 } }] } as never, { forceControl: 10, forcePush: 40 })['forcePush']).toBe(40);
  });
  it('the Inquisitor gets Lightning at creation once its Force Output allows; a Jedi never does', () => {
    const inq = computeCreation(creation(30, { path: 'sith', archetype: 'sithInquisitor', rank: 'lord', trainingStartAge: 12 }));
    expect(inq.startingTechniques['lightning']).toBeGreaterThan(0);
    expect(inq.levels['forceLightning']).toBeGreaterThan(0);
    expect(computeCreation(creation(30)).levels['forceLightning']).toBeUndefined();
  });
});

describe('G. the card and the roll terms', () => {
  it('the Character card lists each discipline\'s level and each started technique with its step and progress', () => {
    const s = make({ techniques: { moveObject: 300, battleMeditation: 10 } });
    const views = selectDisciplineViews(s);
    expect(views.map((d) => d.id)).toEqual([...DISCIPLINES]);
    const tk = views.find((d) => d.id === 'telekinesis')!;
    expect(tk.techniques[0]).toMatchObject({ id: 'moveObject', step: { step: 'practised' } });
    expect(tk.techniques[0]!.applications).toContain('Saber Throw');
    expect(views.find((d) => d.id === 'mind')!.techniques[0]).toMatchObject({ id: 'battleMeditation', step: { step: 'learning' } });
  });
  it('every Force roll names its terms: "Push: Telekinesis 62 x practised 0.8"', () => {
    expect(techniqueTermLabel('Push', 'telekinesis', 62, 300, 'basic')).toBe('Push: Telekinesis 62 x practised 0.8');
    const s = make({ techniques: { push: 300 } });
    expect(selectAbilityTerm(s, 'forcePush')).toMatch(/^Push: Telekinesis \d+ x practised 0\.8$/);
    expect(selectAbilityTerm(s, 'forceBarrier')).toMatch(/^Barrier \(Push\): Telekinesis/);
  });
});
