// m9-playtest-fixes (Jared's Initiate playtest, 28 Nov 2026): the items the repro files (tests/repro) do not cover by themselves,
// and the full Initiate path from creation at 7 through the Trials to Padawan with a master (fixture AI).
import { describe, expect, it } from 'vitest';
import { orderHoursAt } from '../../src/data/orderRequirements';
import { BUDGET } from '../../src/data/progression.config';
import { interp } from '../../src/engine/interp';
import type { DuelState } from '../../src/engine/duel';
import { migrateRoutinesV1 } from '../../src/features/routines/routines';
import { selectRankRuleLine } from '../../src/features/duty/selectors';
import { selectDaysUntilTrialsOpen, selectInitiateCompetence, selectTrialBlock } from '../../src/features/ranks/selectors';
import { selectTournamentOpen } from '../../src/features/padawanPath/selectors';
import { planDay, selectPlanForms } from '../../src/features/routines/scheduler';
import { significantContent } from '../../src/features/world/eventContent';
import { selectExactAge } from '../../src/features/character/selectors';
import { advanceByRoutine } from '../../src/state/advanceRoutine';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { previewRoutine } from '../../src/state/routinePreview';
import { hintsAtMission } from '../../src/turn/narrationCheck';
import { missionScopeOf, playTurn, type Session } from '../../src/turn/pipeline';
import { resolveTurn } from '../../src/turn/resolve';
import { seedRng } from '../../src/engine/rng';
import { summonsAnswerChoice } from '../../src/turn/skipAhead';
import { deps, jared, narrative, withKalo } from '../repro/_jared';

const player = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'player' });
const engine = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'engine' });
const routine = (effort: 'easy' | 'standard' | 'push', priorities = [{ skillId: 'telekinesis', weight: 2 }]) => ({ priorities, effort, daysPerWeek: 6, wakeSecond: 6 * 3600, sleepHours: 8, lockedBlocks: [], masterRef: null, fillSource: null });

describe('A3: duplicate priorities and the locked block skill', () => {
  it('old saves merge duplicates, keeping the higher weight', () => {
    const r = routine('push', [{ skillId: 'strength', weight: 1 }, { skillId: 'strength', weight: 3 }, { skillId: 'agility', weight: 2 }]);
    const m = migrateRoutinesV1({ active: r, templates: [{ id: 't', name: 't', routine: r }], suggested: null, fillCredit: {}, nextSeq: 2 });
    expect(m.active.priorities).toEqual([{ skillId: 'strength', weight: 3 }, { skillId: 'agility', weight: 2 }]);
    expect(m.templates[0]!.routine.priorities).toHaveLength(2);
  });
  it('a locked block takes its picked option; one the activity does not train is refused', async () => {
    const s = (await jared('a3')).state;
    const pick = (skillId: string) => player(s, [{ type: 'routineSet', routine: { ...routine('push'), lockedBlocks: [{ activityId: 'shienDjemSoBasics', skillId, startSecond: 10 * 3600, hours: 1 }] } }]);
    expect(pick('djemSo').rejected).toEqual([]);
    expect(pick('soresu').rejected[0]?.reason).toMatch(/not soresu/);
    const pv = previewRoutine(REGISTRY, s, { ...routine('push'), lockedBlocks: [{ activityId: 'shienDjemSoBasics', skillId: 'djemSo', startSecond: 10 * 3600, hours: 1 }] });
    expect(pv.typicalDay.find((x) => x.locked)?.skillId).toBe('djemSo');
  });
});

describe('A4: an Initiate always has free hours', () => {
  it('at every Initiate age: standard leaves 1 h or more, push 2 h or more, and easy is never over its budget', () => {
    for (let age = 4; age <= 13; age += 0.25) {
      const order = orderHoursAt('initiate', age);
      const b = { easy: interp(BUDGET.easy, age), standard: interp(BUDGET.standard, age), push: interp(BUDGET.push, age) };
      expect(b.standard - order, `standard at ${age}`).toBeGreaterThanOrEqual(1 - 1e-9);
      expect(b.push - order, `push at ${age}`).toBeGreaterThanOrEqual(2 - 1e-9);
      expect(order, `easy at ${age}`).toBeLessThanOrEqual(b.easy + 1e-9);
    }
  });
  it('the curriculum gets its cut hours back with no priorities or with Shii-Cho only; Shii-Cho plus anything else gets the free hours as drills', async () => {
    const s = (await jared('a4g')).state;
    const day = (priorities: { skillId: string; weight: number }[] | null) => planDay(s, { ...routine('push'), priorities }, {}).items.filter((x) => x.kind === 'train');
    const saber = (items: ReturnType<typeof day>) => items.filter((x) => x.fixed && x.skillId === 'shiiCho').reduce((a, x) => a + x.hours, 0);
    const drills = (items: ReturnType<typeof day>, skill: string) => items.filter((x) => x.fill && x.skillId === skill).reduce((a, x) => a + x.hours, 0);
    // Age 7, push (budget 6 since D-712; was 5): the row is 3 h with a 1 h saber class; the cut hour goes back to the class.
    expect(saber(day(null))).toBe(2);
    const only = day([{ skillId: 'shiiCho', weight: 3 }]);
    expect(saber(only)).toBe(2);
    expect(drills(only, 'shiiCho')).toBe(1);
    // Mixed: the class keeps the row's 1 h; the three free hours are the player's (two before D-712), Shii-Cho's share as drills.
    const mixed = day([{ skillId: 'shiiCho', weight: 1 }, { skillId: 'telekinesis', weight: 1 }]);
    expect(saber(mixed)).toBe(1);
    expect(drills(mixed, 'shiiCho')).toBe(1.5);
    expect(drills(mixed, 'telekinesis')).toBe(1.5);
  });
  it('the preview states the split and names priorities under 1 h a week', async () => {
    const s = (await jared('a4')).state;
    const many = ['telekinesis', 'forcePush', 'forceJump', 'forceSpeed', 'mindTrick', 'meditation', 'djemSo', 'ataru', 'strength', 'agility'].map((skillId) => ({ skillId, weight: 1 }));
    const pv = previewRoutine(REGISTRY, s, routine('easy', many));
    // m9-overnight-followup 2a: the easy day is 4 h, so an Initiate with priorities of their own has 1 h for them (was 0 at 3 h).
    expect(pv.split).toMatch(/^Order 3 h · locked 0 h · your priorities 1 h$/);
    expect(pv.warnings.join(' ')).toMatch(/Under 1 h a week each for your priorities: .*Telekinesis/);
  });
});

describe('A6: the engine’s own summons', () => {
  it('an Initiate is summoned by an instructor or clan master for something at the Temple, never a mission', async () => {
    const s = (await jared('a6')).state;
    for (let day = 0; day < 40; day++) {
      const c = significantContent(s, 'summons', s.clock.now.day + day, { summary: 'The character is summoned', refs: [] });
      // m9-playtest2 item 14: already at the Temple, the summons names a place inside it, never "to the Jedi Temple".
      expect(c.summary).toMatch(/summons you to (?:the training halls|the Archives|the Room of a Thousand Fountains|the clan rooms|the meditation chambers|their quarters):/);
      expect(hintsAtMission(c.summary, { noMissions: true, engineSummons: true }), c.summary).toBe(false);
      expect(c.answer).toMatch(/^Answer the summons/);
      const v = significantContent(s, 'visitor', s.clock.now.day + day, { summary: 'Kalo arrives with urgent news', refs: [] });
      expect(hintsAtMission(v.summary, { noMissions: true }), v.summary).toBe(false);
    }
  });
  it('the summons comes with the code’s choice to answer it, and the guard lets its words through', async () => {
    const s0 = (await jared('a6')).state;
    const s = engine(s0, [{ type: 'worldEventRolled', day: s0.clock.now.day, kind: 'summons', significant: true, refs: [], summary: "your clan's instructor summons the character to the Jedi Temple: an assessment of your lightsaber forms", answer: "Answer the summons (your clan's instructor)" }]).state;
    expect(summonsAnswerChoice(s)?.label).toBe("Answer the summons (your clan's instructor)");
    expect(missionScopeOf(s)).toEqual({ noMissions: true, engineSummons: true });
    expect(hintsAtMission('Your clan instructor has summoned you to the training salle.', missionScopeOf(s))).toBe(false);
    // A Council field deployment is still caught.
    expect(hintsAtMission('The Council is deploying you to the Mid Rim.', missionScopeOf(s))).toBe(true);
  });
});

describe('A7: the rank rule in STATE', () => {
  it('an Initiate lives at the Temple, has no master and is never deployed, posted or promoted by the story', async () => {
    const s = (await jared('a7')).state;
    expect(selectRankRuleLine(s)).toMatch(/^RANK \(the code's\): Initiate: lives at the Jedi Temple; no master; never deployed, posted, promoted/);
  });
});

describe('A8: teachers need to be there', () => {
  it('away from the home base the instructors’ blocks are solo practice', async () => {
    const s0 = (await jared('a8')).state;
    const away = engine(s0, [{ type: 'locationIntroduced', name: 'Republic transport', kind: 'ship', region: 'Mid Rim', description: 'a transport', moveHere: true }]).state;
    const run = advanceByRoutine(REGISTRY, away, { untilAbs: (away.clock.now.day + 2) * 86_400 + 6 * 3600, reason: 'montage', jump: true });
    expect(run.days.flatMap((d) => d.notes).join(' ')).toMatch(/the instructors are not here/);
  });
});

describe('A9: the Trials, told and skippable to', () => {
  it('the block reason and the day count for "Skip until the Trials open"', async () => {
    const s = (await jared('a9')).state;
    expect(selectTrialBlock(s, 'initiate')).toMatch(/^the Initiate Trials open when you have: age 10/);
    // m9-playtest2 item 4 (D-637): the skip runs to the Council of Reassignment's age, and stops on the Trials notice.
    const days = selectDaysUntilTrialsOpen(s)!;
    expect(days).toBeGreaterThan(5 * 368);
    expect(days).toBeLessThan(6 * 368);
  });
});

describe('A12: milestone scenes need the milestone', () => {
  // m9-padawan-path (D-604): the Gathering scene's milestone is the Gathering itself (gatheringDone), no longer the Trials.
  // m9-padawan-tune (D-611): the Gathering is held from the Ruusan Reformation, so the scene is read in a later era (born 40 BBY).
  it('the Gathering is drawn only once the Gathering is played', async () => {
    const { quizPlan } = await import('../../src/features/traits/selectors');
    const q = { track: 'jedi' as never, fromAge: 7, toAge: 12.5, birthYear: -40, origin: 'templeRaised', forceSensitive: true, atCoruscant3653: false, seed: 's' };
    for (let i = 0; i < 30; i++) {
      expect(quizPlan({ ...q, seed: `s${i}` }).events).not.toContain('init.gathering');
    }
    const seen = Array.from({ length: 30 }, (_, i) => quizPlan({ ...q, seed: `s${i}`, milestones: ['gatheringDone'] }).events).flat();
    expect(seen).toContain('init.gathering');
  });
});

describe('A13: the form plan in game', () => {
  it('formPlanSet is checked as creation checks it', async () => {
    const s = (await jared('a13')).state;
    expect(player(s, [{ type: 'formPlanSet', plan: { makashi: 2 } }]).rejected[0]?.reason).toMatch(/must total 3 h/);
    expect(player(s, [{ type: 'formPlanSet', plan: { vaapadX: 3 } }]).rejected[0]?.reason).toMatch(/not a lightsaber form/);
    const r = player(s, [{ type: 'formPlanSet', plan: { soresu: 2, ataru: 1 } }]);
    expect(r.rejected).toEqual([]);
    // An Initiate keeps the curriculum (Shii-Cho) until Padawan.
    expect(selectPlanForms(r.state)).toEqual({ shiiCho: 1 });
  });
});

describe('A14: "Root myself defensively and recenter myself" advances the fight', () => {
  it('spends the moment: one defend exchange, never "Nothing happens"', async () => {
    const k = withKalo((await jared('a14')).state);
    const grudge = engine(k.state, [{ type: 'hostilityRecorded', npcRef: k.kalo, why: 'test' }]).state;
    let r = resolveTurn(REGISTRY, grudge, { actionType: 'fight', targets: [k.kalo], references: [], unknownNames: [] } as never, { text: 'Attack Kalo' });
    expect(r.state.combat.active).not.toBeNull();
    const before = (r.state.combat.active!.duel as DuelState).log.length;
    r = resolveTurn(REGISTRY, r.state, { actionType: 'fight', targets: [], references: [], unknownNames: [], sequence: [{ kind: 'stance', stance: 'defensive' }] } as never, { text: 'Root myself defensively and recenter myself' });
    const duel = (r.state.combat.active?.duel ?? (r.state.combat.last as unknown as { duel: DuelState }).duel) as DuelState;
    expect(duel.log.length).toBeGreaterThan(before);
    expect(r.draft.combat?.beat).not.toBe('noEffect');
  });
});

describe('the full Initiate path: creation at 7, the Trials at 10, Padawan with a master (fixture AI)', () => {
  it('skips to the Trials, passes them, is chosen by a named Knight and accepts them as master in one press', { timeout: 240_000 }, async () => {
    let session: Session = await jared('path');
    const reply = narrative('The days pass at the Temple in drills, lessons and quiet meditation.');
    const { deps: d } = deps(Array.from({ length: 400 }, () => reply));
    const told: string[] = [];
    // Skip until the Trials open (the code's own jump; the skip stops on the day with the notice).
    for (let i = 0; i < 40 && selectTrialBlock(session.state, 'initiate') !== null; i++) {
      const days = selectDaysUntilTrialsOpen(session.state)!;
      const t = await playTurn(d, session, { kind: 'choice', choice: { label: 'Skip until the Trials open', intent: { actionType: 'train' }, pacingHint: 'timeSkip', spanDays: days } as never });
      told.push(...t.record.draft.notices, t.record.draft.jump?.report.interrupted?.reason ?? '', ...(t.record.draft.jump?.report.events ?? []).map((e) => e.text));
      session = t.session;
    }
    expect(selectTrialBlock(session.state, 'initiate')).toBeNull();
    expect(told.some((n) => /may now attempt the Initiate Trials/.test(n)), told.filter(Boolean).join(' | ')).toBe(true);
    // m9-fix-trials (D-602): the Trials open only with every requirement met, the Forms II-VI competence included.
    expect(told.some((n) => /every requirement is met/.test(n)), told.filter((n) => /Trials/.test(n)).map((n) => n.slice(0, 400)).join(' # ')).toBe(true);
    expect(selectExactAge(session.state)).toBeGreaterThanOrEqual(10);
    // The notice states the dueling test's competence in Forms II-VI; the player trains on (the survey) until it is there, then
    // attempts the Trials, retaking them after the year's wait if a roll fails.
    const month = async (): Promise<void> => {
      const t = await playTurn(d, session, { kind: 'choice', choice: { label: 'Skip ahead', intent: { actionType: 'train' }, pacingHint: 'montage', spanDays: 31 } as never });
      session = t.session;
    };
    for (let i = 0; i < 60 && !session.state.flags.set.includes('initiateTrialsPassed') && session.state.ranks.corps === null; i++) {
      const comp = selectInitiateCompetence(session.state)!;
      if (comp.met >= comp.need && selectTrialBlock(session.state, 'initiate') === null) {
        // The flow, not the odds (each attempt is two checks at DC 12, about a third for this Initiate): the dice of a passing
        // attempt, found by search.
        let passed = session.state;
        for (let k = 0; k < 200; k++) {
          let r = player({ ...session.state, meta: { ...session.state.meta, rngState: seedRng(`trial-${k}`) } }, [{ type: 'trialAttempted', trial: 'initiate' }]);
          // m9-padawan-tune (D-611): in 3,661 BBY (before the Ruusan Reformation) the second test is the lightsaber build.
          if (r.state.padawanPath.gathering.status === 'trialBuild') r = player(r.state, [{ type: 'lightsaberDesigned', design: { style: 'straight', material: 'durasteel', length: 'standard', emitter: 'plain' } }]);
          passed = r.state;
          if (r.state.flags.set.includes('initiateTrialsPassed')) break;
        }
        session = { ...session, state: passed };
        break;
      }
      if (!(comp.met >= comp.need && selectTrialBlock(session.state, 'initiate') === null)) await month();
    }
    expect(session.state.flags.set).toContain('initiateTrialsPassed');
    // m9-padawan-path (D-606): months pass to the yearly Apprentice Tournament; the master who chooses is set at once (no accepting).
    for (let i = 0; i < 40 && session.state.ranks.rank === 'initiate'; i++) {
      if (selectTournamentOpen(session.state)) {
        session = { ...session, state: player(session.state, [{ type: 'tournamentFought' }]).state };
        continue;
      }
      const t = await playTurn(d, session, { kind: 'choice', choice: { label: 'Skip ahead', intent: { actionType: 'train' }, pacingHint: 'montage', spanDays: 31 } as never });
      session = t.session;
    }
    const s = session.state;
    expect(s.ranks.rank).toBe('padawan');
    expect(s.ranks.corps).toBeNull();
    const knight = s.ranks.masterId!;
    expect(s.npcs.byId[knight]?.factionId).toBe('jediOrder');
    const accepted = s;
    // The form plan is asked for when chosen, and it trains once set.
    const planned = player(accepted, [{ type: 'formPlanSet', plan: { soresu: 2, shiiCho: 1 } }]).state;
    expect(selectPlanForms(planned)).toEqual({ soresu: 2, shiiCho: 1 });
  });
});
