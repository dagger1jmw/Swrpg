// m9-playtest8b (Jared, 4 Dec 2026): display, the checker, the small items and the rulings on m9-playtest8 (D-720). Each item a failing test
// first, then fixed. Report: docs-v2/reports/m9-playtest8b.md.
import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../../src/state/registry';
import type { GameState } from '../../src/state/gameState';
import { absDayFromDate } from '../../src/engine/calendar';
import { seedRng } from '../../src/engine/rng';
import { xpForLevel } from '../../src/engine/curve';
import { forceContest, resolveForceAction, type ForceTarget } from '../../src/engine/combatForce';
import { startDuel, type ExchangeRecord, type Fighter } from '../../src/engine/duel';
import { mergeTerms, rollLine, type BasicRoll } from '../../src/engine/rolls';
import { woundLabel } from '../../src/engine/wounds';
import { AREA_COST } from '../../src/data/forceTechniques';
import { enemyWeaponFromWords, placeInWords } from '../../src/data/combatWords';
import { computeCreation } from '../../src/features/character/creation';
import { selectSkillViews } from '../../src/features/progression/selectors';
import { selectStanding } from '../../src/features/ranks/selectors';
import { selectDutyLine } from '../../src/features/duty/selectors';
import { weatherFromWords } from '../../src/features/battles/groundSetup';
import { ignoredMinor, LAPSED_NOTE, threadsFeature } from '../../src/features/threads';
import { checkNarration } from '../../src/turn/narrationCheck';
import { othersClause, reconcileSteps, type CombatDraft, type CombatFighterView } from '../../src/turn/combatTurn';
import { movedByWords, untilReached, type TurnDraft } from '../../src/turn/resolve';
import { tryMissionStage } from '../../src/turn/missionTurn';
import { runDevCommand } from '../../src/turn/devCommands';
import { createMemoryStorage } from '../../src/persist/storage';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput } from '../../src/turn/testStart';
import { intentSchema } from '../../src/ai/schemas/intent';
import { floorLevelText, orderCardTitle } from '../../src/ui/sidePanel';
import { reflexWhyNot } from '../../src/ui/duelPanel';
import { createInitialState } from '../../src/state/registryTools';
import { at, base } from '../support/schemaSituations';
import { ev } from '../support/playtest7';
import { forceUser, REAL } from '../support/duelSim';

const D3661 = absDayFromDate({ year: -3661, month: 1, day: 1 });
const created = async (archetype: 'jediGuardian' | 'jediConsular' | 'sithWarrior' | 'sithInquisitor', rank: 'padawan' | 'knight' | 'master', age: number): Promise<GameState> =>
  (await createCampaign(REGISTRY, createMemoryStorage(), testStartInput({ name: 'K', rank, age, startDate: { year: -3661, month: 1, day: 1 }, startSecond: DEFAULT_START_SECOND, archetype }), { campaignId: `c-${archetype}-${rank}`, branchId: 'b' }, 'p')).state;
const roll = (o: Partial<BasicRoll>): BasicRoll => ({ d20: 9, natural: null, naturalBonus: 0, effectiveLevel: 0, levelBonus: 0, modifiers: [], total: 0, levelTerms: [], ...o });
/** A roll line's terms and total, read back as numbers ("d20 9 + level 0.3 - fatigue 0.1 ± x 0 = 9.2"). */
const sums = (line: string): { terms: number; total: number } => {
  const [left, right] = line.split(' = ');
  let terms = 0;
  for (const part of left!.split(/ (?=[+\-±] )/)) {
    const n = Number(/(\d+(?:\.\d+)?)\s*$/.exec(part)?.[1] ?? 0);
    terms += /^\s*-/.test(part) ? -n : n;
  }
  return { terms: Math.round(terms * 10) / 10, total: Number(right) };
};

describe('m9-playtest8b item 1: the roll display', () => {
  it('terms add up to the total as shown (9.5 = 9.6 drift)', () => {
    // 9 + 0.25 + 0.27 - 0.02 = 9.50 shown as 9 + 0.3 + 0.3 - 0 = 9.6 before.
    const r = roll({ d20: 9, levelTerms: [{ source: 'level', value: 0.25 }], modifiers: [{ source: 'a', value: 0.27 }, { source: 'b', value: -0.02 }, { source: 'c', value: 0.04 }], total: 9.54 });
    const s = sums(rollLine(r));
    expect(s.terms).toBe(s.total);
    for (let i = 0; i < 200; i++) {
      const v = [((i * 37) % 97) / 40, ((i * 13) % 53) / 30, -((i * 7) % 31) / 50];
      const t = roll({ d20: 1 + (i % 20), levelTerms: [{ source: 'level', value: v[0]! }], modifiers: [{ source: 'x', value: v[1]! }, { source: 'y', value: v[2]! }], total: 1 + (i % 20) + v[0]! + v[1]! + v[2]! });
      const u = sums(rollLine(t));
      expect(u.terms, rollLine(t)).toBeCloseTo(u.total, 6);
    }
  });
  it('Force resistance is labelled Force Control, never "level"', () => {
    const t: ForceTarget = { name: 't', willpower: 40, agility: 40, forceResistance: 45, traits: [], bodySize: 'humanoid', inCover: false, canReact: true, saberLevel: 0 };
    let seen = 0;
    for (let i = 0; i < 40; i++) {
      const [c] = forceContest(seedRng(`fr${i}`), { kind: 'choke', group: 'grip', level: 60, modifiers: [], target: t, negated: false });
      if (!c.resist) continue;
      seen++;
      expect(c.resist.levelTerms?.[0]?.source).toBe('Force Control');
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('a mission stage roll shows its terms', { timeout: 60_000 }, () => {
    const r = runDevCommand(REGISTRY, { ...base({ rank: 'knight' }), character: { ...base({ rank: 'knight' }).character, testCharacter: true } }, '/mission start infiltration Alderaan');
    expect(r.ok, r.line).toBe(true);
    let s = ev(r.state, [{ type: 'locationIntroduced', name: 'Alderaan', kind: 'planet', region: 'Core Worlds', description: '', moveHere: true }, { type: 'missionArrived', where: 'target' }]).state;
    s = ev(s, [{ type: 'missionStageResolved', success: true, why: 'test' }]).state;
    const step = tryMissionStage(REGISTRY, s, intentSchema.parse({ actionType: 'other', targets: [], references: [], unknownNames: [] }), 'reason')!;
    const line = step.report.find((x) => / rolled .* against DC /.test(x))!;
    expect(line).toMatch(/rolled d20 \d+ .*= [\d.]+ against DC/);
  });
  it("the stance shows on a build-up roll where its attack and defense cancel", () => {
    const m = mergeTerms([{ source: 'd20', value: 9 }, { source: 'aggressive stance', value: 1 }, { source: 'aggressive stance', value: -1 }]);
    expect(m.some((x) => x.source.startsWith('aggressive stance'))).toBe(true);
    expect(rollLine(roll({ d20: 9, modifiers: [{ source: 'aggressive stance', value: 1 }, { source: 'aggressive stance', value: -1 }], total: 9 }), true)).toContain('aggressive stance');
  });
});

describe('m9-playtest8b item 2: floors show the trained level', () => {
  it('Charisma under its floor: "30 (floor; trained 18.4)"; the XP shown is the trained XP', () => {
    const make = (xp: number): GameState =>
      createInitialState<GameState>(REGISTRY, { campaignId: 'c', branchId: 'b', seed: 'f', start: { day: D3661, second: 8 * 3600 }, character: { name: 'K', birthDay: D3661 - 30 * 368, path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 }, startingXp: { charisma: xp }, rank: 'knight' } as never);
    const a = selectSkillViews(make(xpForLevel(10))).find((v) => v.id === 'charisma')!;
    const b = selectSkillViews(make(xpForLevel(18.4))).find((v) => v.id === 'charisma')!;
    expect(a.level).toBe(b.level);
    expect(b.trained).toBeCloseTo(18.4, 1);
    expect(floorLevelText(b)).toBe(`${b.level} (floor; trained 18.4)`);
    expect(a.trained!).toBeLessThan(b.trained!);
    const over = selectSkillViews(make(xpForLevel(40))).find((v) => v.id === 'charisma')!;
    expect(over.trained).toBeUndefined();
  });
});

describe('m9-playtest8b item 3: the Sith card and the reflex toggle', () => {
  it("the card is titled by the character's order or faction", () => {
    expect(orderCardTitle('sithEmpire', 'sith')).toBe('The Sith Empire');
    expect(orderCardTitle('sith', 'sith')).toBe('The Sith');
    expect(orderCardTitle('jediOrder', 'jedi')).toBe('The Jedi Order');
  });
  it('a Force user under the reflex strength is told why (the toggle is shown, disabled)', async () => {
    const s = await created('sithInquisitor', 'padawan', 16);
    const { playerDefense } = await import('../../src/features/combat/build');
    const d = playerDefense(s)!;
    expect(d.barrier).toBeLessThan(25);
    expect(reflexWhyNot(d)).toMatch(/automatic from barrier strength 25 \(yours \d+\.\d\)/);
  });
});

// ---- item 4: the checker ----
const rec = (o: Partial<ExchangeRecord>): ExchangeRecord => ({ n: 1, kind: 'buildUp', targetId: 'm', rollA: null, rollB: null, margin: 0, advBefore: 0, advAfter: 0, striker: null, hit: null, maneuver: null, effA: 50, effB: 20, seconds: 6, notes: [], surprise: false, ...o });
const fv = (id: string, name: string, over: Partial<CombatFighterView> = {}): CombatFighterView => ({ id, name, vitality: 50, maxVitality: 50, status: 'Healthy', out: false, engagedElsewhere: false, minion: false, weapon: 'lightsaber', form: null, lostParts: [], ...over });
const combat = (over: Partial<CombatDraft>): CombatDraft => ({ fightId: 'f', started: false, records: [], narrate: [rec({})], beat: 'sequence', quiet: false, quietLine: null, ended: null, session: null, advantage: 0, fighters: [fv('pc', 'Kael Voss'), fv('m', 'Master Quen Darrow')], notes: [], ...over });
const draft = (c: CombatDraft | null, extra: Partial<TurnDraft> = {}): TurnDraft => ({ intent: null, checks: [], training: null, timeAdvanced: null, jump: null, combat: c, pacingLevel: 'moment', notices: [], report: [], resolvedActions: [], rngAfter: seedRng('x'), applied: [], rejected: [], ...extra }) as unknown as TurnDraft;
const kinds = (text: string, d: TurnDraft, wounded = false) => checkNarration(text, d, wounded).map((i) => i.kind);

describe('m9-playtest8b item 4: checker false positives', () => {
  it('hitNotInLog: a flurry of strikes toward your torso and head is an attack coming, not a hit', () => {
    expect(kinds("You weave a sudden sleight of mind through the Force, seizing Varn's thoughts just as he launches a flurry of strikes toward your torso and head.", draft(combat({})))).toEqual([]);
  });
  it('slipNoHazard: the master stumbling after his natural 1; a held wall of the Force', () => {
    const nat = draft(combat({ narrate: [rec({ rollB: { d20: 1, natural: 'nat1' } as never })] }));
    expect(kinds('Master Quen Darrow overextends and stumbles, losing his balance for a heartbeat.', nat)).toEqual([]);
    expect(kinds('He loses his footing for an instant.', nat)).toEqual([]);
    // A fumble is not terrain: a slip on something the block lacks is still caught.
    expect(kinds('He slips on the wet stones.', nat)).toEqual(['slipNoHazard']);
    expect(kinds('You hold the shimmering, invisible wall of the Force, your grip on it faltering as his blows hammer it.', draft(combat({})))).toEqual([]);
    const held = draft(combat({ narrate: [rec({ defense: [{ side: 'A', fighterId: 'pc', power: 'barrier', mode: 'raised', threat: 'saber', up: true, held: true, reaction: null, dc: null, shieldRoll: null, attackRoll: null, load: 0, line: '' }] })] }));
    expect(kinds('You hold the shimmering, invisible wall of the Force as he stumbles back from it.', held)).toEqual([]);
  });
  it('spanWrong: a body mending over the weeks is the wound\'s course', () => {
    for (const done of [5, 31]) {
      const d = draft(null, { jump: { level: 'montage', report: { daysCompleted: done, requestedDays: 31, trainingDays: done, restDays: 0 } } as never });
      expect(kinds('You train through the month, letting your body mend slowly over the weeks.', d, true)).toEqual([]);
    }
    // The span check itself stands: "over the past year" for a 5-day skip.
    expect(kinds('Over the past year you trained hard.', draft(null, { jump: { level: 'montage', report: { daysCompleted: 5, requestedDays: 5, trainingDays: 5, restDays: 0 } } as never }))).toEqual(['spanWrong']);
  });
  it('mechanicalTerms: "steel" of a wall in a saber fight is not the blades', () => {
    expect(kinds('You unleash a broad telekinetic wave designed to throw Master Quen Darrow back against the steel pillar.', draft(combat({})))).toEqual([]);
    expect(kinds('Steel and light meet as your blades clash.', draft(combat({})))).toEqual(['mechanicalTerms']);
  });
  it('the real catch stands: a severing with no severing in the log', () => {
    expect(kinds("Your blade shears through his forearm, severing his hand.", draft(combat({})))).toContain('sever');
  });
});

describe('m9-playtest8b item 5: the small items', () => {
  it('an ignored minor thread lapses quietly at its deadline: no stop, no notice', () => {
    let s = ev(base(), [{ type: 'threadOpened', title: 'A street brawl', stakes: 'a grudge', deadlineHint: 'days', entityRefs: [] }], 'ai').state;
    const id = Object.keys(s.threads.byId)[0]!;
    expect(ignoredMinor(s.threads.byId[id]!)).toBe(true);
    const step = threadsFeature.onTimeAdvanced!(s.threads, { kind: 'day', endsDay: true, toAbs: (s.threads.byId[id]!.deadlineDay! + 1) * 86_400, fromAbs: 0, seconds: 86_400, occupation: 'rest', jump: true } as never, {} as never) as { interrupt?: string; emit?: { type: string; note?: string }[]; notices?: string[] };
    expect(step.interrupt).toBeUndefined();
    expect(step.emit?.[0]).toMatchObject({ type: 'threadResolved', note: LAPSED_NOTE });
    // Progressed once: a live thread, which stops the skip at its deadline as before.
    s = ev(s, [{ type: 'threadProgressed', threadRef: id, note: 'he swore revenge' }], 'ai').state;
    expect(ignoredMinor(s.threads.byId[id]!)).toBe(false);
  });
  it('"Skip until the Trials open" reached is reached, not stopped early', () => {
    const initiate = base({ rank: 'initiate' });
    expect(untilReached('Skip until the Trials open', { ...initiate, ranks: { ...initiate.ranks, rank: 'knight' } })).toBe(true);
    expect(untilReached('Skip ahead 30 days', initiate)).toBe(false);
  });
  it('the header moves with the words: "I go to the lower levels and fight gang enforcers"', () => {
    expect(placeInWords('I go to the lower levels and fight gang enforcers')).toEqual({ name: 'the lower levels', kind: 'district' });
    expect(placeInWords('I go to Master Vash')).toBeNull();
    expect(placeInWords('I head to bed')).toBeNull();
    const s = at(base({ rank: 'padawan' }), 'Jedi Temple', 'building');
    const r = ev(s, movedByWords(s, placeInWords('I go to the lower levels and fight gang enforcers')!) as object[]);
    expect(r.state.locations.byId[r.state.locations.currentId!]!.name).toBe('the lower levels');
    // An Initiate may go too: a place whose region is the home world is on it.
    const i0 = at(base({ rank: 'initiate' }), 'Jedi Temple', 'building');
    const ri = ev(i0, [{ type: 'locationIntroduced', name: 'the lower levels', kind: 'district', region: 'Coruscant', description: '', moveHere: true }], 'ai');
    expect(ri.rejected).toEqual([]);
  });
  it('one wound label: a stabilized mortal wound reads "stabilized critical" on the duty line too', () => {
    expect(woundLabel({ severity: 'mortal', stabilized: true })).toBe('stabilized critical');
    const s0 = base({ rank: 'knight' });
    const s = { ...s0, health: { ...s0.health, wounds: [{ id: 'w1', part: 'torso', severity: 'mortal', W: 30, stabilized: true, healProgress: 0.1, day: s0.clock.now.day, source: 'x' }] } } as GameState;
    expect(selectDutyLine(s)).not.toMatch(/\bmortal\b/);
  });
  it("a created Consular Knight's standing is measured among Consulars (it read 0)", async () => {
    expect(selectStanding(await created('jediConsular', 'knight', 30))).toBeGreaterThan(2);
  });
  it("the player's stated weapons arm the enemies they describe", () => {
    expect(enemyWeaponFromWords('I fight the gang enforcers with blaster rifles')).toBe('blasterRifle');
    expect(enemyWeaponFromWords('three thugs armed with vibroblades jump me')).toBe('melee');
    expect(enemyWeaponFromWords('I fight them with my blaster pistol')).toBeNull();
    const s0 = ev(base(), [{ type: 'combatStarted', opponentRefs: [], minionGroups: [{ kind: 'gang enforcers', count: 3 }], stakes: 'serious', terrainTags: [] }], 'ai').state;
    const s = ev(s0, [{ type: 'pendingMinionsArmed', weapon: 'blasterRifle' }]).state;
    expect(s.combat.pending!.minionGroups[0]!.weapon).toBe('blasterRifle');
  });
  it('no stray rejections: droid words with no droid; a long weather description', () => {
    const r = ev(base(), [{ type: 'droid', what: 'the enemy droid is hit and sparks' }], 'ai');
    expect(r.rejected).toEqual([]);
    expect(weatherFromWords('heavy rain and fog over the ridge')).toBe('fog');
    expect(weatherFromWords('a driving rain')).toBe('rain');
    expect(weatherFromWords('clear')).toBe('clear');
  });
  it('field XP credits the skill the battle says was used', () => {
    const s = base({ rank: 'knight' });
    const r = ev(s, [{ type: 'playXpEarned', source: 'fieldFight', skillId: 'makashi', gaps: [0, 0, 0], stakes: 'lethal', outcome: 'won', why: 'test' }]);
    expect(r.rejected).toEqual([]);
    const gained = Object.keys((r.state.progression.skills as Record<string, { xp: number }>)).filter((k) => (r.state.progression.skills[k]?.xp ?? 0) > (s.progression.skills[k]?.xp ?? 0));
    expect(gained).toContain('makashi');
    expect(gained).not.toContain('soresu');
  });
  it("whose action: \"The Sith ... hurls a Force Push at me\" is not the player's Push", () => {
    expect(othersClause('the sith hurls a force push at me')).toBe(true);
    expect(othersClause('i push him back')).toBe(false);
    expect(othersClause('the force slams him into the wall')).toBe(false);
    expect(reconcileSteps('The Sith … hurls a Force Push at me', [{ kind: 'forceAction', action: 'push' }], 4)).toEqual([]);
    expect(reconcileSteps('As the Sith hurls a Force Push at me, I Force push him back', [{ kind: 'forceAction', action: 'push' }], 4)).toEqual([{ kind: 'forceAction', action: 'push' }]);
  });
});

describe('m9-playtest8b item 6: Lightning for a Sith Inquisitor apprentice', () => {
  const inq = (age: number, talents: Record<string, string> = {}) => computeCreation({ name: 'x', birthDay: D3661 - Math.round(age * 368), startDay: D3661, speciesId: 'human', path: 'sith', archetype: 'sithInquisitor', rank: 'apprentice', trainingStartAge: 10, talents: talents as never, dominantHand: 'right', storyException: true, ignoreTalentLimit: true });
  it('known at creation when count and Output are at least an average apprentice\'s; learning below', () => {
    expect(inq(17).startingTechniques['lightning']).toBeGreaterThanOrEqual(80);
    expect(inq(16, { force: 'gifted' }).startingTechniques['lightning']).toBeGreaterThanOrEqual(80);
    // An average apprentice at 16 is under Lightning's opening (Force Output 20): still learning.
    expect(inq(16).startingTechniques['lightning'] ?? 0).toBeLessThan(80);
  });
});

describe('m9-playtest8b ruling 7b: area applications', () => {
  const minion = (i: number): Fighter => forceUser(`b1:${i}`, 15, { minion: true, weapon: 'blasterRifle', form: null, skillId: 'blaster', forceSense: 0, vitality: 20, maxVitality: 20, forceTraits: ['droid', 'mindImmune'] });
  const knight = (): Fighter => forceUser('pc', 60, { caps: { p: 5, f: 8 } });
  it('Force Wave reaches every engaged foe, each rolling its own; the cost grows with the group; a duel is unchanged', () => {
    let reached = 0;
    for (let i = 0; i < 30; i++) {
      const s = startDuel(knight(), [0, 1, 2, 3].map(minion), seedRng(`aw${i}`));
      const wave = resolveForceAction(s, { side: 'A', kind: 'push', level: 60, ci: 60, effort: 'standard', forceOutput: 40, appId: 'forceWave' }, 0, REAL);
      const push = resolveForceAction(s, { side: 'A', kind: 'push', level: 60, ci: 60, effort: 'standard', forceOutput: 40 }, 0, REAL);
      expect(push.record.areaHits).toBeUndefined();
      if (wave.record.misfire || wave.record.collapse) continue;
      expect(wave.record.load).toBeCloseTo(push.record.load * (1 + AREA_COST.perFoe * 3), 6);
      expect(wave.record.areaHits!.filter((h) => h.targetId !== s.opponents[0]!.id)).toHaveLength(3);
      if (wave.record.areaHits!.some((h) => h.success && h.damage)) reached++;
    }
    expect(reached).toBeGreaterThan(0);
    const duel = startDuel(knight(), [forceUser('d', 50)], seedRng('aw-duel'));
    expect(resolveForceAction(duel, { side: 'A', kind: 'push', level: 60, ci: 60, effort: 'standard', forceOutput: 40, appId: 'forceWave' }, 0, REAL).record.areaHits).toBeUndefined();
  });
});
