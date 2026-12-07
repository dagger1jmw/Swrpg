// m9-mandalorian-kit (Jared, 7 Dec 2026; D-738): Mandalorian doctrine and kit against Jedi, and cover against a Push. Both directions:
// the same kit and rules for a Mandalorian player and for any non-Force fighter carrying the tools; the doctrine is Mandalorian only.
import { describe, expect, it } from 'vitest';
import { forceActionOnly } from '../../src/engine/combatForce';
import { resolveExchange, startCover, startDuel, type DuelContext, type DuelState, type Fighter } from '../../src/engine/duel';
import { armForReach, coverWeightAt, doctrineCoverBand, pushMovesImmovable, pushOnCover, whipcordAttack } from '../../src/engine/mandoKit';
import { npcToolTurn } from '../../src/engine/mundaneTools';
import { seedRng } from '../../src/engine/rng';
import { placeTerrain } from '../../src/engine/bands';
import { BASILISK, COVER_PUSH, DOCTRINE, KINETIC_CARRY, SLUG_BLOCK, VIBROBLADE, WHIPCORD } from '../../src/data/mundane.config';
import { TERRAIN_BY_ID } from '../../src/data/terrain';
import { terrainFromWords, minionKindFromWords } from '../../src/data/entityWords';
import { minionKindForYear, minionKindInEra } from '../../src/data/npcGen.config';
import { mandalorianKinetic } from '../../src/data/weapons';
import { mandalorianKit, minionMundane, npcMundane } from '../../src/features/combat/mundane';
import { applyEvents } from '../../src/state/applyEvents';
import { REGISTRY } from '../../src/state/registry';
import { createMemoryStorage } from '../../src/persist/storage';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput } from '../../src/turn/testStart';
import { buildPlayerFighter } from '../../src/features/combat/build';
import { forceUser, REAL } from '../support/duelSim';

const ctxWith = (tags: string[]): DuelContext => ({ ...REAL, bandTerrain: placeTerrain(tags) });
const jedi = (over: Partial<Fighter> = {}): Fighter => forceUser('pc', 58, { name: 'Kel', forceResistance: 50, defense: { barrier: 0, bubble: 0, forceSense: 50, forceControl: 50 }, ...over });
/** A Mandalorian (or any non-Force fighter with the given kit). */
const mando = (over: Partial<Fighter> = {}): Fighter =>
  forceUser('m1', 58, { name: 'Mando', skillId: 'blaster', form: null, weapon: 'blasterPistol', forceSense: 0, forceResistance: 0, tactics: 45, armor: 'heavy', doctrine: 'mandalorian', ...over });
const sith = (over: Partial<Fighter> = {}): Fighter => forceUser('s1', 58, { name: 'Vex', forceResistance: 50, defense: { barrier: 0, bubble: 0, forceSense: 50, forceControl: 50 }, ...over });
const soldierPc = (over: Partial<Fighter> = {}): Fighter => mando({ id: 'pc', name: 'Kara', ...over });

describe('1: cover against a Push, by the weight of what is in the way', () => {
  it('weights by size: light shoved aside or driven, heavy stops it unless the power moves it, rooted stops it', () => {
    expect(pushOnCover(50, 'standard', 'light').result).toBe('shoved');
    expect(pushOnCover(COVER_PUSH.driveFrom, 'standard', 'light').result).toBe('driven');
    expect(pushOnCover(70, 'standard', 'heavy').result).toBe('stopped');
    expect(pushOnCover(60, 'heavy', 'heavy')).toEqual({ result: 'driven', power: 120 });
    expect(pushOnCover(70, 'allOut', 'rooted').result).toBe('stopped');
    expect(pushOnCover(72, 'allOut', 'rooted').result).toBe('driven');
    expect(TERRAIN_BY_ID.get('crates')?.coverWeight).toBe('light');
    expect(TERRAIN_BY_ID.get('cover')?.coverWeight).toBe('heavy');
    expect(TERRAIN_BY_ID.get('rootedCover')?.coverWeight).toBe('rooted');
    expect(terrainFromWords('shipping containers')).toBe('rootedCover');
    expect(terrainFromWords('stacked cargo')).toBe('heavyCover');
    expect(terrainFromWords('barrels')).toBe('lightCover');
    expect(terrainFromWords('crates')).toBe('crates');
    // The heaviest cover at a band counts; broken cover none.
    const t = placeTerrain(['crates', 'cover']);
    expect(coverWeightAt(t, [], 'close')).toBe('heavy');
    expect(coverWeightAt(t, ['close'], 'close')).toBeNull();
  });

  const pushAt = (tags: string[], level: number, effort: 'standard' | 'heavy', seed: string): { s: DuelState; rec: DuelState['log'][number] } => {
    const ctx = ctxWith(tags);
    const foe = startCover({ ...mando(), band: 'close' as const }, false, ctx.bandTerrain);
    const s = startDuel(jedi(), [foe], seedRng(seed));
    const r = forceActionOnly(s, { side: 'A', kind: 'push', level, ci: 60, effort, forceOutput: 50 }, 0, ctx);
    return { s: r.state, rec: r.state.log[r.state.log.length - 1]! };
  };

  it("a Push meets the cover first: heavy cover holds (and stands), light cover is shoved aside, or driven in for a lighter throw", () => {
    let held = 0;
    for (let i = 0; i < 20; i++) {
      const h = pushAt(['cover'], 70, 'standard', `ch${i}`);
      if (h.rec.force!.misfire || h.rec.force!.collapse) continue;
      expect(h.rec.force!.outcome).toBe('coverHeld');
      expect(h.s.coverBroken ?? []).toEqual([]);
      expect(h.s.opponents[0]!.band).toBe('close');
      held++;
    }
    expect(held).toBeGreaterThan(10);
    const shoved = pushAt(['crates'], 40, 'standard', 'cs');
    expect(shoved.rec.force!.outcome).toBe('coverShoved');
    expect(shoved.s.coverBroken).toContain('close');
    expect(shoved.s.opponents[0]!.band).toBe('close');
    // Driven: a strong Push into light cover throws one band less than a direct one, with no knock-down.
    let driven = 0;
    for (let i = 0; i < 20; i++) {
      const d = pushAt(['crates'], 70, 'heavy', `cd${i}`);
      if (!d.rec.force!.success) continue;
      driven++;
      expect(d.rec.notes[0]).toMatch(/driven into Mando/);
      expect(d.s.opponents[0]!.band).toBe('short');
      expect(d.s.opponents[0]!.knockedDown).toBeFalsy();
      expect(d.s.coverBroken).toContain('close');
    }
    expect(driven).toBeGreaterThan(10);
  });

  it("both directions: an NPC's Push on a player soldier in heavy cover is held", () => {
    const ctx = ctxWith(['cover']);
    let held = 0;
    for (let i = 0; i < 20; i++) {
      const pc = startCover(soldierPc(), true, ctx.bandTerrain);
      const s = startDuel(pc, [{ ...sith(), band: 'close' }], seedRng(`nb${i}`));
      const r = forceActionOnly({ ...s, target: 0 }, { side: 'B', kind: 'push', level: 70, ci: 10, effort: 'standard', forceOutput: 50 }, 0, ctx);
      if (r.record.outcome === 'coverHeld') held++;
    }
    expect(held).toBeGreaterThan(10);
  });

  it('Mandalorians take the heaviest cover the place has, out of blade reach (doctrine)', () => {
    const t = placeTerrain(['crates', 'rootedCover']);
    expect(doctrineCoverBand(mando({ band: 'close' }), false, t)).toBe('close');
    const far = placeTerrain(['crates', 'cover'], 'crates close; cover at short');
    const moved = startCover(mando({ band: 'close' }), false, far);
    expect(moved.band).toBe('short');
    expect(moved.coverBand).toBe('short');
    // A non-Mandalorian takes what is where it stands.
    expect(startCover({ ...mando({ band: 'close' }), doctrine: undefined as never }, false, far).band).toBe('close');
  });
});

describe('2: keeping distance (doctrine)', () => {
  it('a regular Mandalorian (Tactics 45, under the old threshold) holds a closing Force user at short range, with the doctrine bonus', () => {
    let tried = 0;
    let bonus = 0;
    for (let i = 0; i < 30; i++) {
      const s = resolveExchange(startDuel(jedi(), [mando({ band: 'short' })], seedRng(`dh${i}`)), REAL, 0, { move: { kind: 'advance' } });
      const line = s.log.flatMap((r) => r.notes).find((n) => /closing move is held off|closes despite/.test(n));
      if (line) tried++;
      if (line && /\+ Mandalorian doctrine \(keeping distance\) 3 /.test(line)) bonus++;
    }
    expect(DOCTRINE.rangeBonus).toBe(3);
    expect(tried).toBe(30);
    expect(bonus).toBe(30);
  });

  it('on foot (no lit jetpack) it falls back to the next cover when the Force user closes; never against a non-Force foe', () => {
    let back = 0;
    for (let i = 0; i < 40; i++) {
      const s = resolveExchange(startDuel(jedi(), [mando({ band: 'close' })], seedRng(`fb${i}`)), REAL, 0);
      if (s.log.some((r) => r.notes.some((n) => /falls back to the next cover/.test(n)))) back++;
      const v = resolveExchange(startDuel(forceUser('pc', 50, { name: 'Trooper', forceSense: 0, forceResistance: 0, weapon: 'melee', skillId: 'melee', form: null }), [mando({ band: 'close' })], seedRng(`fv${i}`)), REAL, 0);
      expect(v.log.some((r) => r.notes.some((n) => /falls back/.test(n)))).toBe(false);
    }
    expect(back).toBeGreaterThan(0);
  });

  it('both directions: a Mandalorian player holds a closing NPC Force user at short range on the doctrine', () => {
    let tried = 0;
    for (let i = 0; i < 30; i++) {
      const s = resolveExchange(startDuel(soldierPc({ tactics: 30 }), [sith({ band: 'short', weapon: 'lightsaber' })], seedRng(`pd${i}`)), REAL, 0);
      if (s.log.some((r) => r.notes.some((n) => /Kara keeps Vex at short range|Vex closes despite Kara/.test(n)))) tried++;
    }
    expect(tried).toBe(30);
  });
});

describe('3: vibroblades', () => {
  it('drawn in blade reach when the melee is as good as firing in melee, the blaster back out of it', () => {
    const m = mando({ blade: { name: 'vibroblade', material: 'ordinary', level: 50 } });
    const drawn = armForReach(m, true);
    expect(drawn.weapon).toBe('melee');
    expect(drawn.level).toBe(50);
    expect(armForReach(drawn, false).weapon).toBe('blasterPistol');
    expect(armForReach(drawn, false).level).toBe(58);
    expect(armForReach(mando({ blade: { name: 'vibroblade', material: 'ordinary', level: 58 - VIBROBLADE.drawGap - 1 } }), true).weapon).toBe('blasterPistol');
  });

  it("an ordinary vibroblade is cut through by a lightsaber: the parry fails and the blade is lost; vambraces or beskar keep it (both directions)", () => {
    const cuts = (over: Partial<Fighter>, pcSaber: boolean): { cut: number; penalty: number } => {
      let cut = 0;
      let penalty = 0;
      for (let i = 0; i < 40; i++) {
        const blade = armForReach(mando({ band: 'engaged', blade: { name: 'vibroblade', material: 'ordinary', level: 58 }, ...over }), true);
        const s0 = pcSaber ? startDuel(jedi(), [blade], seedRng(`vb${i}`)) : startDuel({ ...blade, id: 'pc' }, [{ ...sith(), band: 'engaged' }], seedRng(`vb${i}`));
        const s = resolveExchange({ ...s0, advantage: pcSaber ? 3 : -3 }, REAL, 0);
        const rec = s.log[s.log.length - 1]!;
        if (rec.bladeLost) cut++;
        if ([rec.rollA, rec.rollB].some((r) => r?.modifiers.some((m) => /cut through by the lightsaber/.test(m.source) && m.value === VIBROBLADE.cutParry))) penalty++;
      }
      return { cut, penalty };
    };
    const plain = cuts({}, true);
    expect(plain.cut).toBe(40);
    expect(plain.penalty).toBe(40);
    expect(cuts({ bladeGuard: true }, true).cut).toBe(0);
    expect(cuts({ blade: { name: 'beskar vibroblade', material: 'beskar', level: 58 } }, true).cut).toBe(0);
    // The player's ordinary blade against an NPC's saber.
    expect(cuts({}, false).cut).toBe(40);
  });

  it("the Mandalorian kit: a vibroblade (a vibrosword sometimes), an elite's vambraces and two whipcords, a regular's one", () => {
    const reg = mandalorianKit(false, 40, [0.9, 0.9, 0.9, 0.5]);
    expect(reg).toMatchObject({ doctrine: 'mandalorian', blade: { name: 'vibroblade', material: 'ordinary', level: 40 }, whipcord: WHIPCORD.uses.regular });
    expect(reg.bladeGuard).toBeUndefined();
    expect(mandalorianKit(false, 40, [0.01, 0.9, 0.9, 0.5]).blade!.name).toBe('vibrosword');
    const elite = mandalorianKit(true, 60, [0.9, 0.01, 0.01, 0.1]);
    expect(elite).toMatchObject({ bladeGuard: true, whipcord: WHIPCORD.uses.elite, kinetic: 'slugPistol' });
    expect(elite.blade!.material).not.toBe('ordinary');
    expect(npcMundane('mandalorian', { melee: 30, seed: 'x' }).doctrine).toBe('mandalorian');
    expect(minionMundane('mandalorian', { melee: 30, seed: 'x' }).whipcord).toBe(WHIPCORD.uses.regular);
    // Not Mandalorian: no doctrine and no blade from the archetype.
    expect(npcMundane('bountyHunter').doctrine).toBeUndefined();
  });
});

describe('4: the whipcord', () => {
  it('binds on a hit for the next exchange: no attack, -3 to defend; freed after it', () => {
    let bound = 0;
    for (let i = 0; i < 40; i++) {
      const s0 = startDuel(jedi(), [mando({ band: 'close', whipcord: 1 })], seedRng(`wc${i}`));
      const w = whipcordAttack(s0, 'B', 'm1');
      expect(w.s.opponents[0]!.whipcord).toBe(0);
      if (!w.hit) {
        expect(w.s.a.bound).toBeUndefined();
        continue;
      }
      bound++;
      expect(w.s.a.bound).toEqual({ byId: 'm1' });
      const after = resolveExchange({ ...w.s, advantage: 3 }, REAL, 0, { noNpcForce: true });
      const rec = after.log[after.log.length - 1]!;
      expect(rec.striker === 'A').toBe(false);
      expect([rec.rollA?.modifiers ?? []].flat().some((m) => m.source === 'arms bound by a whipcord' && m.value === WHIPCORD.bindDefence)).toBe(true);
      expect(after.a.bound).toBeUndefined();
    }
    expect(bound).toBeGreaterThan(5);
  });

  it('a Push or a pull on the wielder frees the bound Force user at once', () => {
    const s0 = startDuel({ ...jedi(), bound: { byId: 'm1' } }, [mando({ band: 'close' })], seedRng('wp'));
    const r = forceActionOnly(s0, { side: 'A', kind: 'push', level: 60, ci: 60, effort: 'standard', forceOutput: 50 }, 0, REAL);
    expect(r.state.a.bound).toBeUndefined();
  });

  it('an NPC throws it at a Force user in reach (alone), never at a soldier, and never with an ally still standing', () => {
    let thrown = 0;
    for (let i = 0; i < 60; i++) {
      const t = npcToolTurn(startDuel(jedi(), [mando({ band: 'close', whipcord: 1 })], seedRng(`wn${i}`)), 0, 'm1');
      if (t?.used && t.s.log.some((r) => r.whipcord?.by === 'B')) thrown++;
      expect(npcToolTurn(startDuel(soldierPc(), [mando({ band: 'close', whipcord: 1 })], seedRng(`ws${i}`)), 0, 'm1')).toBeNull();
      const pair = npcToolTurn(startDuel(jedi(), [mando({ band: 'close', whipcord: 1 }), mando({ id: 'm2', band: 'close', whipcord: 1 })], seedRng(`wa${i}`)), 0, 'm1');
      expect(pair?.s.log.some((r) => r.whipcord) ?? false).toBe(WHIPCORD.groupChance > 0 && !!pair?.used);
    }
    expect(thrown).toBeGreaterThan(60 * WHIPCORD.chance * 0.5);
    expect(thrown).toBeLessThan(60);
  });
});

describe('5: slugthrowers and kinetic rounds', () => {
  it('a lightsaber blocks solid rounds at -2 and never sends them back; a blocked slug at close range may spray', () => {
    let sprays = 0;
    let blocked = 0;
    for (let i = 0; i < 150; i++) {
      const s = resolveExchange({ ...startDuel(jedi({ form: 'soresu' }), [mando({ weapon: 'slugPistol', band: 'close' })], seedRng(`sl${i}`)), advantage: -3 }, REAL, 0);
      const rec = s.log[s.log.length - 1]!;
      expect(rec.rollA!.modifiers.some((m) => m.source === 'blocking solid rounds' && m.value === SLUG_BLOCK.blockDefence)).toBe(true);
      expect(rec.hit?.redirected ?? false).toBe(false);
      if (rec.slug === 'blocked') blocked++;
      if (rec.sprayed) {
        sprays++;
        expect(s.a.wounds.every((w) => w.severity === 'minor')).toBe(true);
      }
    }
    expect(blocked).toBeGreaterThan(0);
    expect(sprays).toBeGreaterThan(0);
    expect(sprays).toBeLessThan(blocked);
  });

  it('switches to the slugthrower carried once a Force user sends bolts back (both directions)', () => {
    let switched = 0;
    for (let i = 0; i < 400 && !switched; i++) {
      const s = resolveExchange({ ...startDuel(jedi({ form: 'soresu' }), [mando({ band: 'close', kinetic: 'slugRifle' })], seedRng(`ks${i}`)), advantage: -3 }, REAL, 0);
      if (s.log.some((r) => r.hit?.redirected)) {
        expect(s.opponents[0]!.weapon).toBe('slugRifle');
        switched++;
      }
    }
    expect(switched).toBe(1);
    expect(mandalorianKinetic(false, KINETIC_CARRY.regular - 0.01, 0)).toBe('slugPistol');
    expect(mandalorianKinetic(false, KINETIC_CARRY.regular + 0.01, 0)).toBeNull();
    expect(mandalorianKinetic(true, KINETIC_CARRY.regular + 0.01, 0)).toBe('slugPistol');
  });
});

describe('7: Basilisk war droids', () => {
  it('exist only about 4,017 to 3,960 BBY; none at 3,661 BBY (Mandalorian warriors instead)', () => {
    expect(minionKindInEra(BASILISK.kind, -3990)).toBe(true);
    expect(minionKindInEra(BASILISK.kind, -3960)).toBe(true);
    expect(minionKindInEra(BASILISK.kind, -3661)).toBe(false);
    expect(minionKindInEra(BASILISK.kind, -4100)).toBe(false);
    expect(minionKindForYear(BASILISK.kind, -3661).kind).toBe('mandalorian');
    expect(minionKindFromWords('Basilisk war droids')).toBe(BASILISK.kind);
  });

  it('come with their riders (two targets each), are too heavy to Push directly, and can be crippled', async () => {
    const input = testStartInput({ name: 'Kel', rank: 'knight', age: 32, startDate: { year: -3965, month: 1, day: 1 }, startSecond: DEFAULT_START_SECOND, archetype: 'jediGuardian' });
    const base = (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: 'basilisk', branchId: 'b' }, 'h')).state;
    const s = applyEvents(REGISTRY, base, [{ type: 'combatStarted', opponentRefs: [], minionGroups: [{ kind: 'Basilisk war droids', count: 1 }], stakes: 'lethal', terrainTags: ['open'] }], { source: 'ai' }).state;
    // The fight starts on the next turn (deferred): build it the way the turn does.
    const { resolveTurn } = await import('../../src/turn/resolve');
    const r = resolveTurn(REGISTRY, s, null, { beat: { action: 'narrate' } as never });
    const duel = r.state.combat.active!.duel as DuelState;
    expect(duel.opponents).toHaveLength(2);
    const droid = duel.opponents.find((o) => /Basilisk/.test(o.name) && !/riding/.test(o.name))!;
    const rider = duel.opponents.find((o) => /riding/.test(o.name))!;
    expect(droid.immovable).toBe(true);
    expect(droid.weapon).toBe('heavy');
    expect(rider.doctrine).toBe('mandalorian');
    expect(pushMovesImmovable(70, 'heavy')).toBe(false);
    const push = forceActionOnly({ ...duel, target: duel.opponents.indexOf(droid) }, { side: 'A', kind: 'push', level: 70, ci: 60, effort: 'heavy', forceOutput: 50 }, 0, REAL);
    if (!push.record.misfire && !push.record.collapse) expect(push.record.outcome).toBe('immovable');
  });
});

describe('8: both directions', () => {
  it('a Mandalorian player carries the kit (a named Mandalorian: the elite kit); a soldier player does not', async () => {
    // The test start has no Mandalorian career; a soldier's campaign with the Mandalorian archetype set stands in for one.
    const input = testStartInput({ name: 'Kara', rank: 'knight', age: 30, startDate: { year: -3661, month: 1, day: 1 }, startSecond: DEFAULT_START_SECOND, archetype: 'soldier' });
    const st = (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: 'p-mando', branchId: 'b' }, 'h')).state;
    const mk = async (archetype: 'mandalorian' | 'soldier'): Promise<Fighter> => buildPlayerFighter({ ...st, character: { ...st.character, archetype } });
    const m = await mk('mandalorian');
    expect(m.doctrine).toBe('mandalorian');
    expect(m.blade).toBeDefined();
    expect(m.bladeGuard).toBe(true);
    expect(m.whipcord).toBe(WHIPCORD.uses.elite);
    const s = await mk('soldier');
    expect(s.doctrine).toBeUndefined();
    expect(s.blade).toBeUndefined();
  });
});
