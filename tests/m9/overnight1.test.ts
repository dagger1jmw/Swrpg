// m9-overnight part 1 (Jared, 6 Dec 2026; D-731): playtest 9 fixes. Heavy Push reach and narration (A), the defence order (B), NPC Force
// choices (C), the CI display (D), smaller bugs (E), ageing (F), sparring and the checker (G).
import { describe, expect, it } from 'vitest';
import { normalizeEffort } from '../../src/data/health.config';
import { archetypeFromWords } from '../../src/data/npcGen.config';
import { oldWords } from '../../src/data/lifespan.config';
import { applyDamage } from '../../src/engine/damage';
import { forceShareText, resolveForceAction } from '../../src/engine/combatForce';
import { startDuel, type DuelState, type ExchangeRecord } from '../../src/engine/duel';
import { decideNpc, npcForceKit, npcForceStatus, stopAt } from '../../src/engine/npcForce';
import { patternText } from '../../src/engine/sequence';
import { seedRng } from '../../src/engine/rng';
import { maxVitality, maxVitalityAged } from '../../src/engine/vitality';
import { rollNpcInputs } from '../../src/engine/npcGen';
import { countsOnMeter } from '../../src/turn/pipeline';
import { AiError } from '../../src/ai/provider';
import { forceActionIn, reconcileCombatPayload, reconcileSteps, effortIn } from '../../src/turn/combatTurn';
import { heavyPushMustInclude } from '../../src/turn/combatFacts';
import { checkNarration, pushIssues } from '../../src/turn/narrationCheck';
import { outcomeText } from '../../src/ui/duelPanel';
import { applyEvents } from '../../src/state/applyEvents';
import { REGISTRY } from '../../src/state/registry';
import { selectNpcGen } from '../../src/features/npcs/selectors';
import { selectCIEarned } from '../../src/features/progression/selectors';
import { selectMaxVitality } from '../../src/features/health/selectors';
import type { CombatDraft } from '../../src/turn/combatTurn';
import type { TurnDraft } from '../../src/turn/resolve';
import { devCharacter, runFight } from '../support/fightHarness';
import { forceUser, REAL } from '../support/duelSim';

describe('A1: heavy Push reachability', () => {
  it('strong is heavy and normal is standard; the engine names pass through', () => {
    expect(normalizeEffort('strong')).toBe('heavy');
    expect(normalizeEffort('normal')).toBe('standard');
    expect(normalizeEffort('allOut')).toBe('allOut');
    expect(normalizeEffort(undefined)).toBeUndefined();
  });
  it('"an all-out Force Push, holding nothing back" is an all-out Push, never a redirect (playtest 9)', () => {
    expect(effortIn('an all-out Force Push, holding nothing back')).toBe('allOut');
    expect(effortIn('I unleash a Force push with everything I have')).toBe('allOut');
    expect(effortIn('a heavy Force push at the trooper')).toBe('heavy');
    expect(effortIn('I push him back')).toBeNull();
    // The intent read it as a redirect: the words win.
    const steps = reconcileSteps('An all-out Force Push, holding nothing back', [{ kind: 'redirect' }], 5);
    expect(steps).toEqual([{ kind: 'forceAction', action: 'push', effort: 'allOut' }]);
    // A heavy push in a typed sequence keeps its effort (before: the step schema had no effort and dropped it).
    const seq = reconcileCombatPayload('I slash at him, then a heavy Force push', { action: 'sequence', steps: [{ kind: 'strike' }, { kind: 'forceAction', action: 'push' }] }, 5);
    expect(seq).toEqual({ action: 'sequence', steps: [{ kind: 'strike' }, { kind: 'forceAction', action: 'push', effort: 'heavy' }] });
  });
  it('a typed sequence\'s strong Push reaches the engine as a heavy Push (thrown two bands, knocked down)', async () => {
    const base = await devCharacter('knight', 30);
    let thrown = 0;
    for (let i = 0; i < 6 && !thrown; i++) {
      const f = runFight(base, { minionGroups: [{ kind: 'lineTrooper', count: 3 }], terrainTags: ['flatFloor'] }, (t) => (t < 4 ? { action: 'sequence', steps: [{ kind: 'forceAction', action: 'push', effort: 'strong' }] } : { action: 'continue' }), `heavy-${i}`, 8);
      thrown += f.log.filter((r) => r.force?.side === 'A' && r.force.kind === 'push' && r.force.thrown).length;
    }
    expect(thrown).toBeGreaterThan(0);
  }, 60_000);
});

const PC = { id: 'pc', name: 'Fable Test', vitality: 70, maxVitality: 70, status: 'fighting', out: false, engagedElsewhere: false, minion: false, weapon: 'lightsaber', form: 'soresu', lostParts: [] };
const trooper = (n: number) => ({ id: `t${n}`, name: `Sith trooper ${n}`, vitality: 20, maxVitality: 20, status: 'fighting', out: false, engagedElsewhere: false, minion: true, weapon: 'blasterRifle', form: null, lostParts: [] });
const pushRec = (): ExchangeRecord =>
  ({
    n: 3, kind: 'force', targetId: 't1', rollA: null, rollB: null, margin: 5, advBefore: 0, advAfter: 2, notes: [], surprise: false, seconds: 0,
    force: { kind: 'push', abilityId: 'forcePush', side: 'A', success: true, outcome: 'success', damage: { D: 8, W: 0, part: 'torso', severity: null, vitalityLost: 8 }, thrown: { from: 'close', to: 'medium', landedOn: 'crates and containers', down: true }, bowled: [{ targetId: 't2', damage: { D: 4, W: 0, part: 'torso', severity: null, vitalityLost: 4 }, held: null }, { targetId: 't3', damage: { D: 4, W: 0, part: 'torso', severity: null, vitalityLost: 4 }, held: null }] },
  }) as unknown as ExchangeRecord;
const draftWith = (narrate: ExchangeRecord[]): CombatDraft => ({ fightId: 'f', started: false, records: narrate, narrate, beat: 'forceAction', quiet: false, quietLine: null, ended: null, session: null, advantage: 2, fighters: [PC, trooper(1), trooper(2), trooper(3)], notes: [] }) as unknown as CombatDraft;

describe('A2: a strong Push in RESOLVED and the checker', () => {
  it('the must-include line: the bands, the impact, knocked down, each mate bowled over', () => {
    const line = heavyPushMustInclude(pushRec().force!, 'Sith trooper 1', { t2: 'Sith trooper 2', t3: 'Sith trooper 3' });
    expect(line).toMatch(/^MUST INCLUDE \(strong Push\): Sith trooper 1 is thrown from close to medium range; slams into the crates and containers;/);
    expect(line).toMatch(/lies knocked down and loses its next attack/);
    expect(line).toMatch(/bowls Sith trooper 2 over: Sith trooper 2 is knocked down too/);
    expect(line).toMatch(/bowls Sith trooper 3 over/);
  });
  it('flags the downed trooper firing and the mates left out (playtest 9); passes the told version', () => {
    const c = draftWith([pushRec()]);
    const bad = pushIssues('Your Push hurls Sith trooper 1 into the crates. Sith trooper 1 fires a bolt at your chest from the floor.', c);
    expect(bad.map((x) => x.kind)).toEqual(['pushUntold', 'pushUntold', 'pushUntold']);
    const good = pushIssues('Your Push hurls Sith trooper 1 back into the crates, and he bowls the two troopers behind him off their feet. He lies stunned on the deck.', c);
    expect(good).toEqual([]);
  });
});

describe('B3: the defences in order, stopping at the first that stops it', () => {
  it('a Force-resisted Push never rolls a reflex barrier; a Tutaminis-absorbed bolt neither (playtests 9, 9b)', () => {
    const def = { barrier: 70, bubble: 0, forceSense: 70, forceControl: 70 };
    const b = forceUser('b', 60, { defense: { ...def, tutaminis: 90 }, forceResistance: 70 });
    const s = startDuel(forceUser('a', 60), [b], seedRng('o'));
    for (let i = 0; i < 80; i++) {
      for (const kind of ['push', 'lightning'] as const) {
        const r = resolveForceAction({ ...s, rng: seedRng(`d${kind}${i}`) }, { side: 'A', kind, level: 60, ci: 40, effort: 'standard', forceOutput: 50 }, 0, REAL).record;
        if (r.outcome === 'forceResisted' || r.outcome === 'deflected' || r.outcome === 'absorbed') expect(r.defense ?? []).toEqual([]);
      }
    }
  });
});

describe('C4-C5: NPC Force choices and card states', () => {
  const LEVELS = { forceControl: 60, forceSense: 50, forceOutput: 50, willpower: 70, forcePush: 55, forceBarrier: 55, forceHealSelf: 40, juyo: 70 };
  const kit = npcForceKit({ levels: LEVELS, archetype: 'sithInquisitor', path: 'sith', rank: 'lord', seed: 'k', pronoun: 'she', saber: true, ci: 20 })!;
  const vorn = (over: Partial<DuelState['a']> = {}) => forceUser('b', 60, { npcForce: { ...kit, temperament: 'ordinary' }, defense: { barrier: 55, bubble: 0, forceSense: 50, forceControl: 60 }, forceResistance: 60, ...over });
  it('no escape Push while ahead on the body, though the track is against her; the reason names the track when she is in danger', () => {
    const at = vorn();
    const loaded = { ...at, meters: { p: 0, f: at.caps.f * (stopAt(at.npcForce!) + 0.05) } };
    const pc = forceUser('pc', 60, { vitality: 20 });
    let escapes = 0;
    for (let i = 0; i < 60; i++) {
      const s = { ...startDuel(pc, [loaded], seedRng('v')), advantage: 4 };
      const [d] = decideNpc(s, REAL, 'B', loaded, s.a, seedRng(`e${i}`));
      if (d?.why.startsWith('an escape Push')) escapes++;
    }
    expect(escapes).toBe(0);
    const hurtPc = forceUser('pc', 60);
    const behind = { ...loaded, vitality: loaded.maxVitality * 0.5 };
    let seen = '';
    for (let i = 0; i < 60 && !seen; i++) {
      const s = { ...startDuel(hurtPc, [behind], seedRng('v')), advantage: 4 };
      const [d] = decideNpc(s, REAL, 'B', behind, s.a, seedRng(`f${i}`));
      if (d?.why.startsWith('an escape Push')) seen = d.why;
    }
    expect(seen).toBe('an escape Push, losing badly in blade reach (track 4 against)');
  });
  it('"nearly spent" from the stopping point, "spent" at 1.0 (Vorn read "straining" from 87% to 99%)', () => {
    const f = vorn();
    const stop = stopAt(f.npcForce!);
    const at = (x: number) => npcForceStatus({ ...f, meters: { p: 0, f: f.caps.f * x }, npcForce: { ...f.npcForce!, state: { uses: 3 } } });
    expect(at(stop - 0.1)).toContain('straining');
    expect(at(Math.min(0.99, stop + 0.02))).toEqual(['nearly spent']);
    expect(at(1)).toEqual(['spent']);
  });
});

describe('D6-D8: combat integration display', () => {
  it('the fight summary reads "(counts 79%)", in full at 30%+', () => {
    expect(forceShareText([{ name: 'Force Push', track: 'force', share: 0.21, factor: 0.79 }])).toBe('Force Push 21% of actions vs Force users (counts 79%)');
    expect(forceShareText([{ name: 'Force Push', track: 'other', share: 0.4, factor: 1 }])).toBe('Force Push 40% of actions vs others (counts in full)');
  });
  it('every CI term names its track, the NPC\'s too', () => {
    const k = npcForceKit({ levels: { forceControl: 60, forceSense: 50, forceOutput: 50, forcePush: 80 }, archetype: 'sithWarrior', path: 'sith', rank: 'lord', seed: 'k', pronoun: 'she', saber: true, ci: 0 })!;
    const s = startDuel(forceUser('pc', 60, { forceResistance: 50 }), [forceUser('b', 60, { npcForce: k })], seedRng('c'));
    const r = resolveForceAction({ ...s, target: 0 }, { side: 'B', kind: 'push', level: 80, ci: 0, effort: 'standard', forceOutput: 50 }, 0, REAL).record;
    const terms = (r.user?.levelTerms ?? []).map((t) => t.source);
    expect(terms).toContain('combat integration (vs Force users)');
    expect(terms).not.toContain('combat integration');
  });
  it('a Knight\'s Push gains go to the earned value after a fight against a Force user (the card shows it beside the floor)', async () => {
    let s = await devCharacter('knight', 30);
    const before = selectCIEarned(s, 'forcePush', 'force');
    s = applyEvents(REGISTRY, s, [{ type: 'npcIntroduced', name: 'Ci Duelist', species: 'human', faction: 'sithEmpire', role: 'sithLord', ageApprox: 30, description: '' }], { source: 'ai' }).state;
    const id = Object.values(s.npcs.byId).find((x) => x.name === 'Ci Duelist')!.id;
    const f = runFight(s, { opponentRefs: [id], stakes: 'serious' }, (t) => (t % 2 ? { action: 'force', force: { kind: 'push' } } : { action: 'continue' }), 'ci', 60);
    expect(f.log.some((r) => r.force?.side === 'A' && r.force.kind === 'push')).toBe(true);
    expect(selectCIEarned(f.state, 'forcePush', 'force')).toBeGreaterThan(before);
  }, 60_000);
});

describe('E: smaller bugs', () => {
  it('9: a move pattern reads in words', () => {
    expect(patternText('move:advance')).toBe('advances');
    expect(patternText('move:advance:speed')).toBe('Force Speed advances');
  });
  it('10: deflecting the lightning is a defence, not Force Lightning', () => {
    expect(forceActionIn(' deflect the lightning with your lightsaber ')).toBeNull();
    expect(forceActionIn(' i unleash lightning ')).toBe('lightning');
    expect(reconcileCombatPayload('Deflect the lightning with your lightsaber and press the attack', { action: 'force', force: { kind: 'lightning' } }, 5)).not.toMatchObject({ action: 'force' });
    expect(reconcileSteps('Deflect the lightning with your lightsaber and press the attack', [{ kind: 'forceAction', action: 'lightning' }], 5).some((x) => x.kind === 'forceAction')).toBe(false);
  });
  it('11: a won roll that loses ground says why (the reach cap; the Force)', () => {
    const r = { n: 9, kind: 'buildUp', targetId: 'm', margin: 7, advBefore: 5, advAfter: 3, duringForce: true, reachCap: true, notes: [] } as unknown as ExchangeRecord;
    expect(outcomeText(r, { pc: 'Fable Test', m: 'Mandalorian warrior 1' })).toBe('you win the roll, but Mandalorian warrior 1 is out of your reach: the track holds at +3');
    expect(outcomeText({ ...r, reachCap: false } as ExchangeRecord, { pc: 'Fable Test', m: 'Mandalorian warrior 1' })).toBe('you win the roll, but lose ground while using the Force');
  });
  it('12 (and 2B7): the archetype the words name, when the role can have it', () => {
    expect(archetypeFromWords('jediMaster', undefined, 'Master Teln', 'a Jedi Master, a guardian of the old school')).toBe('jediGuardian');
    expect(archetypeFromWords('sithLord', undefined, 'Imperial Inquisitor', '')).toBe('sithInquisitor');
    expect(archetypeFromWords('soldier', 'inquisitor')).toBeNull();
    const g = rollNpcInputs({ campaignSeed: 'c', npcId: 'n', role: 'sithLord', faction: 'sithEmpire', age: 40, year: -3661, archetype: 'sithInquisitor' });
    expect(g.archetype).toBe('sithInquisitor');
  });
  it('12: an introduced "Imperial Inquisitor" is generated as an Inquisitor', async () => {
    const base = await devCharacter('knight', 30);
    for (let i = 0; i < 6; i++) {
      const s = applyEvents(REGISTRY, base, [{ type: 'npcIntroduced', name: `Imperial Inquisitor ${i}`, species: 'human', faction: 'sithEmpire', role: 'sithLord', ageApprox: 40, description: '' }], { source: 'ai' }).state;
      const id = Object.values(s.npcs.byId).find((x) => x.name === `Imperial Inquisitor ${i}`)!.id;
      expect(selectNpcGen(s, id)!.archetype).toBe('sithInquisitor');
    }
  }, 60_000);
  it('13: the wound tables (a saber graze is Vitality only; a minion\'s last Vitality leaves the rest in the wound)', () => {
    // A graze: D 20, bypass 0 -> no wound, -20 Vitality on a duelist.
    expect(applyDamage(76, 20, 0)).toEqual({ vitality: 56, W: 0, vitalityLost: 20 });
    // A solid hit: D 40, bypass 0.5 -> W 20 (severe), -20 Vitality on a duelist; a minion with 3 left: -3 and W 37 (critical).
    expect(applyDamage(76, 40, 0.5)).toEqual({ vitality: 56, W: 20, vitalityLost: 20 });
    expect(applyDamage(3, 40, 0.5)).toEqual({ vitality: 0, W: 37, vitalityLost: 3 });
  });
  it('14: a timeout counts on the meter (it reached the API)', () => {
    expect(countsOnMeter(new AiError('timeout', 'no reply'))).toBe(true);
    expect(countsOnMeter(new AiError('http', '503', { status: 503 }))).toBe(false);
  });
});

describe('F: ageing', () => {
  it('15: old by years lived, the body beside it', () => {
    expect(oldWords(82, 65)).toBe('old (82), but hale: body reads as a Human of 65');
    expect(oldWords(105, 86.2)).toBe('old (105): body reads as a Human of 86');
    expect(oldWords(79, 60)).toBe('');
  });
  it('16: Vitality takes the body\'s decline on its whole body part', () => {
    const i = { endurance: 100, strength: 90, bodyAbility: 80 };
    expect(maxVitalityAged(i, 0)).toBeCloseTo(maxVitality(i), 9);
    expect(maxVitalityAged(i, 0.25)).toBeCloseTo(20 + (maxVitality(i) - 20) * 0.75, 9);
  });
  it('16: a created Master of 105 has less Vitality than at 82 (110.4 before)', async () => {
    const at82 = selectMaxVitality(await devCharacter('master', 82));
    const at105 = selectMaxVitality(await devCharacter('master', 105));
    expect(at105).toBeLessThan(at82);
    expect(at105).toBeLessThan(95);
  }, 60_000);
});

describe('G19: the checker skips sentences that say no hit landed', () => {
  it('"Neither of you manage to land a wounding blow" is no hit told', () => {
    const c = { ...draftWith([{ n: 1, kind: 'buildUp', targetId: 'n1', margin: 1, advBefore: 0, advAfter: 0, notes: [], surprise: false, seconds: 5 } as unknown as ExchangeRecord]), fighters: [PC, { ...trooper(1), id: 'n1', name: 'Joran Tal', minion: false, weapon: 'lightsaber' }] } as CombatDraft;
    const draft = { intent: null, checks: [], training: null, timeAdvanced: null, jump: null, combat: c, pacingLevel: 'moment', notices: [], report: [], resolvedActions: [], rngAfter: seedRng('x'), applied: [], rejected: [] } as unknown as TurnDraft;
    const said = 'Neither of you manage to land a wounding blow. The exchange ends with neither of you landing a touch.';
    expect(checkNarration(said, draft, false).filter((x) => x.kind === 'hitNotInLog')).toEqual([]);
    expect(checkNarration('You land a clean hit on his shoulder.', draft, false).some((x) => x.kind === 'hitNotInLog')).toBe(true);
  });
});
