// m9-sith-vs-mundane (Jared, 6 Dec 2026): Sith against non-Force fighters. 1 reads need the Force; 2 no resistance without it (holds and
// their interrupts, the jetpack); 3 the scene constraint; 4 the Sith's choices; 5 both directions; 6 display and narration.
import { describe, expect, it } from 'vitest';
import { forceActionOnly, forceContest } from '../../src/engine/combatForce';
import { beatAfter, startDuel, type DuelState, type Fighter } from '../../src/engine/duel';
import { bestMeans, constraintKindFromWords, exploitConstraint, holdsOn, holdTick, interruptChoices, interruptMeans, jetpackOf, jetpackRecovery, sustainLoad, type ForceHold } from '../../src/engine/forceHold';
import { decideNpc, isMundane, npcForceKit, type NpcForceKit } from '../../src/engine/npcForce';
import { canReadPattern, movePattern, patternText } from '../../src/engine/sequence';
import { seedRng } from '../../src/engine/rng';
import { FORCE_FIRST, INTERRUPT_VALUE } from '../../src/data/mundane.config';
import { forceUser, REAL } from '../support/duelSim';
import { readLines } from '../../src/ui/duelPanel';
import { applyEvents } from '../../src/state/applyEvents';
import { REGISTRY } from '../../src/state/registry';
import { createMemoryStorage } from '../../src/persist/storage';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput } from '../../src/turn/testStart';
import { buildPlayerFighter } from '../../src/features/combat/build';
import { fightConstraint } from '../../src/features/combat/mundane';
import { describeCombat } from '../../src/turn/context';
import { combatDraft } from '../../src/turn/combatTurn';
import { resolveTurn } from '../../src/turn/resolve';
import type { CombatActionInput } from '../../src/turn/record';
import type { GameState } from '../../src/state/gameState';
import { TEST_START_DATE } from '../support/dates';

const LEVELS = (over: Record<string, number> = {}): Record<string, number> => ({ forceControl: 60, forceSense: 50, forceOutput: 50, willpower: 70, forcePush: 55, telekinesis: 55, forceBarrier: 55, forceChoke: 55, forceLightning: 55, mindTrick: 40, forceSpeed: 45, juyo: 70, shiiCho: 40, ...over });
const kitFor = (over: Partial<Parameters<typeof npcForceKit>[0]> = {}): NpcForceKit => npcForceKit({ levels: LEVELS(), archetype: 'sithInquisitor', path: 'sith', rank: 'lord', seed: 'k', pronoun: 'she', saber: true, ci: 20, ...over })!;
const sith = (k: NpcForceKit, over: Partial<Fighter> = {}): Fighter => forceUser('vex', 60, { name: 'Vex', npcForce: k, defense: { barrier: 0, bubble: 0, forceSense: 50, forceControl: 60 }, forceResistance: 60, ...over });
/** A non-Force soldier: no Force Sense, no Force resistance, no defences; a blaster rifle. */
const soldier = (over: Partial<Fighter> = {}): Fighter => forceUser('pc', 45, { name: 'Kara', skillId: 'blaster', form: null, weapon: 'blasterRifle', forceSense: 0, willpower: 50, tactics: 50, ...over });
const duelOf = (a: Fighter, b: Fighter, seed = 's'): DuelState => startDuel(a, [b], seedRng(seed));
const chokeHold = (over: Partial<ForceHold> = {}): ForceHold => ({ kind: 'choke', holderId: 'vex', victimId: 'pc', level: 55, ci: 20, effort: 'standard', forceOutput: 50, label: 'Force Choke', exchanges: 1, ...over });

describe('1 reads need the Force', () => {
  it('a Force move is read only with Force Sense; footwork and the blade by anyone', () => {
    expect(patternText(movePattern('advance', 'run'))).toBe('advances');
    expect(patternText(movePattern('advance', 'speed'))).toBe('Force Speed advances');
    expect(canReadPattern({ forceSense: 0 }, 'move:advance')).toBe(true);
    expect(canReadPattern({ forceSense: 0 }, 'move:advance:speed')).toBe(false);
    expect(canReadPattern({ forceSense: 0 }, 'push+strike')).toBe(false);
    expect(canReadPattern({ forceSense: 30 }, 'push+strike')).toBe(true);
    expect(canReadPattern({ forceSense: 0 }, 'strike')).toBe(true);
  });
  it('the Tactics card never shows a Mandalorian reading a Force move (Playtest 9)', () => {
    const d = duelOf(forceUser('pc', 50), forceUser('m1', 40, { name: 'Mandalorian warrior 1', forceSense: 0, skillId: 'blaster', form: null, weapon: 'blasterPistol' }));
    const lines = readLines(d, { 'move:advance:speed': 2, 'push+strike': 2, strike: 2 });
    expect(lines.join('\n')).not.toMatch(/reading your Force/);
    expect(lines.join('\n')).toMatch(/reading your strikes/);
  });
});

describe('2 no resistance without the Force', () => {
  it('a Push, a Pull, lightning or a choke on a non-Force target is never rolled against; a thrown object is still dodged', () => {
    const t = { name: 'Kara', willpower: 80, agility: 90, forceResistance: 0, traits: [], bodySize: 'humanoid' as const, inCover: false, canReact: true, saberLevel: 0 };
    for (const kind of ['push', 'pull', 'lightning'] as const) {
      for (let i = 0; i < 30; i++) {
        const [c] = forceContest(seedRng(`c${kind}${i}`), { kind, group: 'avoidable', level: 60, modifiers: [], target: t, negated: false });
        expect(c.resist).toBeNull();
        expect(['success', 'skillTooLow', 'natural1']).toContain(c.outcome);
      }
    }
    let dodged = 0;
    for (let i = 0; i < 60; i++) if (forceContest(seedRng(`t${i}`), { kind: 'throw', group: 'avoidable', level: 40, modifiers: [], target: t, negated: false, objectSize: 'small' })[0].outcome === 'dodged') dodged++;
    expect(dodged).toBeGreaterThan(0);
  });
  it('a landed choke on a non-Force fighter takes hold; on a Force user it stays one action', () => {
    expect(holdsOn('choke', soldier())).toBe(true);
    expect(holdsOn('choke', forceUser('jedi', 50, { forceResistance: 50 }))).toBe(false);
    expect(holdsOn('choke', soldier({ forceTraits: ['droid'] }))).toBe(false);
    expect(holdsOn('lightning', soldier({ forceTraits: ['droid'] }))).toBe(true);
    let taken = 0;
    for (let i = 0; i < 20; i++) {
      const r = forceActionOnly(duelOf(soldier(), sith(kitFor()), `h${i}`), { side: 'B', kind: 'choke', level: 70, ci: 20, effort: 'standard', forceOutput: 50 }, 0, REAL);
      if (r.record.success) {
        taken++;
        expect(r.record.held?.exchange).toBe(1);
        expect(r.state.hold?.victimId).toBe('pc');
        expect(r.record.resist).toBeNull();
      }
    }
    expect(taken).toBeGreaterThan(10);
  });
  it('each held exchange: the victim tries first (Willpower plus the means against Force Control), then the harm and the load', () => {
    let held = 0;
    let broke = 0;
    for (let i = 0; i < 60; i++) {
      // Force Control 45: under the 50 a blaster stop needs, so every exchange is the victim's roll.
      const s0: DuelState = { ...duelOf(soldier(), sith(kitFor(), { defense: { barrier: 0, bubble: 0, forceSense: 50, forceControl: 45 }, forceResistance: 45 }), `t${i}`), hold: chokeHold() };
      const t = holdTick(s0, REAL, 0)!;
      expect(t.acted).toBe(true);
      const rec = t.s.log[t.s.log.length - 1]!;
      const ev = rec.force!.held!;
      expect(ev.exchange).toBe(2);
      expect(rec.notes[0]).toMatch(/Willpower 5 \+ blaster 2 = .* vs .*Vex's Force Control 4.5/);
      if (ev.result === 'held') {
        held++;
        expect(t.s.a.vitality).toBeLessThan(s0.a.vitality);
        expect(t.s.opponents[0]!.meters.f).toBeCloseTo(sustainLoad(chokeHold()), 6);
        expect(t.s.hold?.exchanges).toBe(2);
        expect(beatAfter(t.s)).toBe(rec.force!.damage?.severity ? 'forceAction' : 'held');
      } else {
        broke++;
        expect(ev.by).toBe('victim');
        expect(t.s.hold).toBeUndefined();
        expect(t.s.opponents[0]!.knockedDown).toBe(true);
      }
    }
    expect(held).toBeGreaterThan(10);
    expect(broke).toBeGreaterThan(10);
  });
  it('the means and their values: area weapons +4, a blaster +2, a feint and a jetpack burst +0; a thermal detonator is spent', () => {
    expect(INTERRUPT_VALUE).toMatchObject({ thermalDetonator: 4, flamethrower: 4, blaster: 2, feint: 0, jetpackBurst: 0, constraint: 6 });
    const pc = soldier({ interrupts: { means: ['thermalDetonator'], left: { thermalDetonator: 1 } }, jetpack: jetpackOf('z6') });
    expect(interruptMeans(pc, 'choke', null, 'vex')).toEqual(['thermalDetonator', 'blaster', 'feint', 'jetpackBurst']);
    expect(interruptMeans(pc, 'lightning', null, 'vex')).not.toContain('jetpackBurst');
    expect(bestMeans(pc, interruptMeans(pc, 'choke', null, 'vex'))).toBe('thermalDetonator');
    const s0: DuelState = { ...duelOf(pc, sith(kitFor()), 'spend'), hold: chokeHold() };
    const t = holdTick(s0, REAL, 0)!;
    expect(t.s.a.interrupts?.left?.thermalDetonator).toBe(0);
    expect(interruptMeans(t.s.a, 'choke', null, 'vex')).not.toContain('thermalDetonator');
  });
  it('a skilled Force user (Force Control 50+) may stop a blaster shot while holding; below it, no roll', () => {
    let stopped = 0;
    for (let i = 0; i < 60; i++) {
      const t = holdTick({ ...duelOf(soldier(), sith(kitFor()), `b${i}`), hold: chokeHold() }, REAL, 0)!;
      if (t.s.log[t.s.log.length - 1]!.force!.held!.stopRoll) stopped++;
    }
    expect(stopped).toBeGreaterThan(0);
    for (let i = 0; i < 30; i++) {
      const t = holdTick({ ...duelOf(soldier(), sith(kitFor(), { defense: { barrier: 0, bubble: 0, forceSense: 40, forceControl: 40 }, forceResistance: 40 }), `c${i}`), hold: chokeHold() }, REAL, 0)!;
      expect(t.s.log[t.s.log.length - 1]!.force!.held!.stopRoll).toBeUndefined();
    }
  });
  it('a partner attacks the holder each exchange: a hit forces it to defend and the hold breaks (no opening)', () => {
    let byPartner = 0;
    for (let i = 0; i < 60; i++) {
      const pc = soldier({ partner: { name: 'Jax', level: 60, weapon: 'blasterRifle', means: ['thermalDetonator'] } });
      const t = holdTick({ ...duelOf(pc, sith(kitFor()), `p${i}`), hold: chokeHold() }, REAL, 0)!;
      const ev = t.s.log[t.s.log.length - 1]!.force!.held!;
      expect(ev.partners?.[0]?.means).toBe('thermalDetonator');
      if (ev.by === 'partner') {
        byPartner++;
        expect(t.s.opponents[0]!.knockedDown).toBeUndefined();
      }
    }
    expect(byPartner).toBeGreaterThan(15);
  });
  it('the NPC lets go at its stopping point; the player at the Force limit', () => {
    const k = kitFor();
    const npcAt = sith(k, { meters: { p: 0, f: 0.8 * sith(k).caps.f } });
    const t = holdTick({ ...duelOf(soldier(), npcAt), hold: chokeHold() }, REAL, 0)!;
    expect(t.acted).toBe(false);
    expect(t.notes[0]).toMatch(/lets the choke on Kara go \(Vex lets go to keep her reserve/);
    const pc = forceUser('pc', 60, { forceResistance: 60, meters: { p: 0, f: 0 } });
    const full = { ...pc, meters: { p: 0, f: pc.caps.f } };
    const t2 = holdTick({ ...startDuel(full, [soldier({ id: 'm1', name: 'Trooper 1' })], seedRng('x')), hold: chokeHold({ holderId: 'pc', victimId: 'm1' }) }, REAL, 0)!;
    expect(t2.acted).toBe(false);
    expect(t2.notes[0]).toMatch(/the hold slips/);
  });
  it('a lit jetpack in the air rides out a Push only for a skilled flyer and never against an overpowering one', () => {
    const lit = soldier({ jetpack: jetpackOf('z6', true), agility: 70, tactics: 70 });
    expect(jetpackRecovery(seedRng('a'), soldier({ jetpack: jetpackOf('z6', false), agility: 70, tactics: 70 }), true, 50, 'standard', 50)[0].attempted).toBe(false);
    expect(jetpackRecovery(seedRng('a'), soldier({ jetpack: jetpackOf('z6', true), agility: 50, tactics: 50 }), true, 50, 'standard', 50)[0].why).toMatch(/not a skilled enough flyer/);
    expect(jetpackRecovery(seedRng('a'), lit, true, 50, 'heavy', 70)[0].why).toMatch(/overpowers/);
    expect(jetpackRecovery(seedRng('a'), lit, true, 95, 'standard', 95)[0].why).toMatch(/overpowers/);
    let ok = 0;
    for (let i = 0; i < 40; i++) {
      const [r] = jetpackRecovery(seedRng(`j${i}`), lit, true, 50, 'standard', 50);
      expect(r.attempted).toBe(true);
      expect(r.roll!.modifiers.some((m) => /thrust/.test(m.source))).toBe(true);
      if (r.success) ok++;
    }
    expect(ok).toBeGreaterThan(10);
  });
});

describe('3 the scene constraint', () => {
  it('reads its kind from words; a bound NPC uses no lightning, thrown object or saber throw, and no heavy effort', () => {
    expect(constraintKindFromWords('the carbonite casket')).toBe('cargo');
    expect(constraintKindFromWords('a prisoner she needs alive')).toBe('captive');
    expect(constraintKindFromWords('the weather')).toBeNull();
    const k = kitFor();
    for (let i = 0; i < 200; i++) {
      const s0: DuelState = { ...duelOf(soldier(), sith(k, { band: 'short' }), `k${i}`), constraint: { npcId: 'vex', kind: 'cargo', what: 'the casket', source: 'narrator' } };
      const [dec] = decideNpc(s0, REAL, 'B', s0.opponents[0]!, s0.a, seedRng(`d${i}`));
      if (!dec) continue;
      expect(['lightning', 'throw', 'saberThrow']).not.toContain(dec.power);
      expect(dec.effort).not.toBe('heavy');
    }
  });
  it('exploited once: Tactics +6 against Force Control; a success makes the NPC break off, a failure leaves it guarding', () => {
    let won = 0;
    let lost = 0;
    for (let i = 0; i < 40; i++) {
      const s0: DuelState = { ...duelOf(soldier(), sith(kitFor()), `e${i}`), constraint: { npcId: 'vex', kind: 'captive', what: 'the captive', source: 'narrator' } };
      const s = exploitConstraint(s0, REAL);
      const rec = s.log[s.log.length - 1]!;
      expect(rec.notes[0]).toMatch(/Tactics 5 \+ what they protect 6/);
      if (s.opponents[0]!.out) {
        won++;
        expect(s.opponents[0]!.yielded).toBe('withdrew');
        expect(s.constraint?.used).toBe(true);
      } else {
        lost++;
        expect(s.constraint?.tried).toBe(true);
        expect(s.advantage).toBe(s0.advantage - 2);
        expect(exploitConstraint(s, REAL)).toBe(s);
        expect(interruptMeans(s.a, 'choke', s.constraint!, 'vex')).not.toContain('constraint');
      }
    }
    expect(won).toBeGreaterThan(0);
    expect(lost).toBeGreaterThan(0);
  });
  it('is refused without a named Force user among the foes or a reading of its words', async () => {
    const s = await careerState();
    expect(fightConstraint(s, 'the casket', [soldier({ id: 'm' })], 'f').note).toMatch(/no named Force user/);
    expect(fightConstraint(s, 'the weather', [sith(kitFor())], 'f').note).toMatch(/not cargo, a captive or cover/);
    expect(fightConstraint(s, 'the casket', [sith(kitFor())], 'f').constraint).toMatchObject({ npcId: 'vex', kind: 'cargo', source: 'narrator' });
  });
});

describe('4 the Sith against non-Force foes', () => {
  it('Inquisitors lean on the Force; Warriors and acolytes are proud or Force first, the composed and strong more often Force first', () => {
    expect(kitFor().vsMundane).toBe('inquisitor');
    expect(kitFor({ rank: 'acolyte' }).vsMundane).not.toBe('inquisitor');
    expect(FORCE_FIRST.byTemperament['marauder']).toBe(0);
    let first = 0;
    for (let i = 0; i < 400; i++) if (kitFor({ archetype: 'sithWarrior', seed: `w${i}` }).vsMundane === 'forceFirst') first++;
    // About a quarter of Warriors (brief 4: about 75% blade pride); FC 60 here, the full Force Control factor.
    expect(first / 400).toBeGreaterThan(0.2);
    expect(first / 400).toBeLessThan(0.5);
    expect(isMundane(soldier())).toBe(true);
    expect(isMundane(sith(kitFor()))).toBe(false);
  });
  it('a proud Warrior stays on the blade against a soldier until pressed; against a Force user pride does not apply', () => {
    let seed = 0;
    let k = kitFor({ archetype: 'sithWarrior', seed: 'p0' });
    while (k.vsMundane !== 'pride') k = kitFor({ archetype: 'sithWarrior', seed: `p${++seed}` });
    let forceVsSoldier = 0;
    let forceVsJedi = 0;
    for (let i = 0; i < 200; i++) {
      const s0 = duelOf(soldier(), sith(k), `w${i}`);
      if (decideNpc(s0, REAL, 'B', s0.opponents[0]!, s0.a, seedRng(`x${i}`))[0]) forceVsSoldier++;
      const s1 = duelOf(forceUser('pc', 60, { forceResistance: 50, defense: { barrier: 0, bubble: 0, forceSense: 60, forceControl: 50 } }), sith(k), `w${i}`);
      if (decideNpc(s1, REAL, 'B', s1.opponents[0]!, s1.a, seedRng(`x${i}`))[0]) forceVsJedi++;
    }
    expect(forceVsSoldier).toBe(0);
    expect(forceVsJedi).toBeGreaterThan(0);
    const pressed = { ...k, state: { pressed: true } };
    let after = 0;
    for (let i = 0; i < 200; i++) {
      const s0 = duelOf(soldier(), sith(pressed), `w${i}`);
      if (decideNpc(s0, REAL, 'B', s0.opponents[0]!, s0.a, seedRng(`x${i}`))[0]) after++;
    }
    expect(after).toBeGreaterThan(0);
  });
  it('an Inquisitor uses the Force on a soldier about twice as often as on a Jedi', () => {
    const k = kitFor();
    let vsSoldier = 0;
    let vsJedi = 0;
    for (let i = 0; i < 600; i++) {
      const s0 = duelOf(soldier(), sith(k), `q${i}`);
      if (decideNpc(s0, REAL, 'B', s0.opponents[0]!, s0.a, seedRng(`y${i}`))[0]) vsSoldier++;
      const s1 = duelOf(forceUser('pc', 60, { forceResistance: 50, defense: { barrier: 0, bubble: 0, forceSense: 60, forceControl: 50 } }), sith(k), `q${i}`);
      if (decideNpc(s1, REAL, 'B', s1.opponents[0]!, s1.a, seedRng(`y${i}`))[0]) vsJedi++;
    }
    expect(vsSoldier / vsJedi).toBeGreaterThan(1.6);
    expect(vsSoldier / vsJedi).toBeLessThan(2.4);
  });
});

async function careerState(items: { priceId: string; qty: number }[] = []): Promise<GameState> {
  const input = testStartInput({ name: 'Kara', rank: 'knight', age: 30, startDate: TEST_START_DATE, startSecond: DEFAULT_START_SECOND, archetype: 'bountyHunter' });
  let s = (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: 'svm-u', branchId: 'b' }, 'svm')).state;
  for (const it of items) s = applyEvents(REGISTRY, s, [{ type: 'itemAcquired', priceId: it.priceId, qty: it.qty }], { source: 'dev' }).state;
  return s;
}

describe('5 and 6: in the game, both directions, the panel and the narrator', () => {
  it('a carried thermal detonator and a jetpack reach the player\'s fighter; the held player sees the choices', async () => {
    const s = await careerState([{ priceId: 'thermalDetonator', qty: 2 }, { priceId: 'jetpack', qty: 1 }]);
    const pc = buildPlayerFighter(s, true);
    expect(pc.interrupts).toEqual({ means: ['thermalDetonator'], left: { thermalDetonator: 2 } });
    expect(pc.jetpack).toMatchObject({ model: 'z6', thrust: 5, lit: false });
    const d: DuelState = { ...duelOf({ ...pc, id: 'pc' }, sith(kitFor())), hold: chokeHold() };
    const labels = interruptChoices(d).map((c) => c.label);
    expect(labels[0]).toMatch(/^thermal detonator \+4 \(2 left\)/);
    expect(labels.some((l) => /^blaster \+2 \(Vex may stop the shot\)/.test(l))).toBe(true);
    expect(labels.some((l) => /^jetpack burst \+0 \(risks a minor wound\)/.test(l))).toBe(true);
  });
  it('a held player\'s turn is the interrupt; the narrator is told the hold and how it broke; a player\'s choke on a soldier holds too', async () => {
    let s = await careerState([{ priceId: 'thermalDetonator', qty: 2 }]);
    s = applyEvents(REGISTRY, s, [{ type: 'npcIntroduced', name: 'Vex', species: 'human', faction: 'sithEmpire', role: 'sithLord', ageApprox: 40, description: '' }], { source: 'ai' }).state;
    const id = Object.values(s.npcs.byId).find((x) => x.name === 'Vex')!.id;
    s = applyEvents(REGISTRY, s, [{ type: 'npcGenerated', npcRef: id }], { source: 'engine' }).state;
    s = applyEvents(REGISTRY, s, [{ type: 'devNpcArchetypeSet', npcRef: id, archetype: 'sithInquisitor' }], { source: 'dev' }).state;
    for (let seed = 0; seed < 40; seed++) {
      let st: GameState = { ...s, meta: { ...s.meta, rngState: seedRng(`g${seed}`) } };
      st = applyEvents(REGISTRY, st, [{ type: 'combatStarted', opponentRefs: [id], stakes: 'lethal', terrainTags: ['flatFloor'] }], { source: 'ai' }).state;
      st = resolveTurn(REGISTRY, st, null, { beat: { action: 'narrate' } as CombatActionInput }).state;
      for (let turn = 0; turn < 60 && st.combat.active; turn++) {
        const d = st.combat.active.duel as DuelState;
        const action: CombatActionInput = d.hold?.victimId === 'pc' ? { action: 'force', force: { kind: 'push' } } : { action: 'continue' };
        const before = st;
        const r = resolveTurn(REGISTRY, st, null, { beat: action });
        st = r.state;
        if (d.hold?.victimId !== 'pc') continue;
        // A Force action asked for while held becomes the attempt to break the hold.
        expect((r.draft.combat?.notes ?? []).some((n) => n.startsWith('held: '))).toBe(true);
        const after = st.combat.active ? (st.combat.active.duel as DuelState) : null;
        const c = combatDraft(before, st, false, r.draft.combat?.notes ?? []);
        if (!c) continue;
        const text = describeCombat({ ...c, quiet: false }).join('\n');
        expect(text).toMatch(/Force hold \(no Force of their own to resist it/);
        expect(text).toMatch(/tries to break Vex's concentration with/);
        if (after?.hold) expect(text).toMatch(/Still held: Vex still holds/);
        return;
      }
    }
    throw new Error('no hold on the player in 40 seeded fights');
  });
});
