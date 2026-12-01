// m9-jedi-command3 (Jared, 30 Nov 2026): advising in every era (outside the Clone Wars at a penalty, only with a part on a mission or
// posting), the Resolute and Admiral Yularen from the lore files and the roster by canon id, and the officer's offer of command
// (earned trust, a weak chain), the player's choice, for the rest of the battle only; the same rules for an NPC Jedi aboard.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CANON_BY_ID } from '../../src/data/canonNpcs';
import { CLONE_WARS_FLAGSHIPS, FLEET_ADVICE, HANDOVER_OFFER } from '../../src/data/jediCommand.config';
import { absDayFromDate } from '../../src/engine/calendar';
import { seedRng } from '../../src/engine/rng';
import { selectJediCommandLine } from '../../src/features/battles/jediCommand';
import { adviceChance, advising, handoverOffer, type Advisor, type Battle } from '../../src/features/battles/rules';
import { selectActiveBattle, selectBattleMenu } from '../../src/features/battles/selectors';
import { LORE_INDEX } from '../../src/lore';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createInitialState } from '../../src/state/registryTools';
import { frontWorld } from '../support/fronts';

const ev = (s: GameState, events: object[], source: 'ai' | 'engine' | 'player' | 'dev' = 'ai') => applyEvents(REGISTRY, s, events, { source });

function jedi(year: number, rank = 'knight'): GameState {
  const day = absDayFromDate({ year, month: 3, day: 1 });
  const s = createInitialState<GameState>(REGISTRY, {
    campaignId: 'c',
    branchId: 'b',
    seed: 'jc3',
    start: { day, second: 9 * 3600 },
    character: { name: 'Kael', birthDay: day - 30 * 368, path: 'jedi', archetype: 'jediGuardian', mainFormId: 'soresu', trainingStartAge: 4 },
    rank,
  });
  return ev(s, [{ type: 'locationIntroduced', name: frontWorld(year), kind: 'planet', region: 'Core Worlds', description: '', moveHere: true }]).state;
}
const posted = (s: GameState): GameState => ({
  ...s,
  duty: { ...s.duty, posting: { frontId: 'ggw.hydian', front: 'the Hydian Way front', warId: 'greatGalacticWar', base: { name: 'the fleet base at Devaron', planet: 'Coruscant' }, sinceDay: s.clock.now.day, nextLeaveDay: s.clock.now.day + 120, arrived: true } },
});
const fleet = (s: GameState, ships: string) => ev(s, [{ type: 'combatStarted', opponentRefs: [], stakes: 'lethal', terrainTags: [], ships }]);
const OLD_FLEET = 'enemy: two Imperial Harrower dreadnoughts; allies: four Thranta corvettes';
const CW_FLEET = 'enemy: three Separatist Munificent frigates; allies: two Venator star destroyers';
const withBattle = (s: GameState, b: Battle): GameState => ({ ...s, battles: { ...s.battles, active: b } });
const order = (s: GameState, orders: object) => ev(s, [{ type: 'battleOrdered', orders }], 'player');
const adv = (o: Partial<Advisor> = {}): Advisor => ({ name: 'Kael', npcId: null, tactics: 60, standing: 0, ship: null, commanderShipId: 's', aboardShipId: 's', chain: [], given: 0, followed: 0, tookCommand: null, penalty: 0, landed: 0, offer: null, declined: false, commanderDown: false, ...o });

describe('advising in every era', () => {
  it('a 3,661 BBY Knight posted to a front advises at the penalty; with no part aboard, only watches', () => {
    const p = posted(jedi(-3661));
    const b = selectActiveBattle(fleet(p, OLD_FLEET).state)!;
    expect(advising(b)).toBe(true);
    expect(b.advisor?.penalty).toBe(FLEET_ADVICE.outsideCloneWars);
    expect(adviceChance(b.advisor!)).toBe(adviceChance({ tactics: b.advisor!.tactics, standing: 0, penalty: 0.15 }));
    expect(adviceChance({ tactics: 70, standing: 0, penalty: 0.15 })).toBeCloseTo(adviceChance({ tactics: 70, standing: 0 }) - 0.15, 6);
    expect(selectBattleMenu(fleet(p, OLD_FLEET).state)!.options.some((o) => o.group === 'advise')).toBe(true);
    // Still within 10-90%.
    expect(adviceChance({ tactics: 0, standing: -100, penalty: 0.15 })).toBe(0.1);
    expect(adviceChance({ tactics: 300, standing: 100, penalty: 0.15 })).toBe(0.9);
    // A passenger with no part (no mission, no posting): no advice.
    expect(selectActiveBattle(fleet(jedi(-3661), OLD_FLEET).state)!.advisor ?? null).toBeNull();
  });
  it('the Clone Wars chance is unchanged', () => {
    const b = selectActiveBattle(fleet(jedi(-21), CW_FLEET).state)!;
    expect(b.advisor?.penalty).toBe(0);
    expect(adviceChance(b.advisor!)).toBe(adviceChance({ tactics: b.advisor!.tactics, standing: b.advisor!.standing }));
    expect(adviceChance({ tactics: 40, standing: 0 })).toBe(0.4);
  });
});

describe('the Resolute and Admiral Yularen come from the lore files and the roster', () => {
  it('the lore files carry them; the roster has him by canon id with dated ranks and posts', () => {
    expect(readFileSync('Docs/SWRPG lore/SW_Starships_Classes.md', 'utf8')).toMatch(/\| \*Resolute\* \| \*Acclamator\*-class assault ship, 22–21 BBY .*\*Venator\*-class Star Destroyer, 20 BBY .*Admiral Wullf Yularen's flagship for most of the war, with Jedi General Anakin Skywalker/);
    expect(LORE_INDEX.entities.find((e) => e.canonId === 'lore:wullf-yularen')?.chunkId).toBe('c12:wullf-yularen');
    const y = CANON_BY_ID.get('lore:wullf-yularen')!;
    expect([y.archetype, y.deathBby]).toEqual(['navalOfficer', 0]);
    // Rewritten from his Wookieepedia page in m9-fix-yularen (D-628); those ranks are tested in tests/m9/fixYularen.test.ts.
    expect(y.locations?.some((l) => l.place === 'the Resolute')).toBe(true);
    expect(CLONE_WARS_FLAGSHIPS[0]).toMatchObject({ ship: 'Resolute', commanderCanonId: 'lore:wullf-yularen' });
    expect(CLONE_WARS_FLAGSHIPS[0]!.source).toMatch(/SW_Starships_Classes\.md/);
  });
  it('matched by canon id, not by name: the linked admiral commands with his standing; a namesake does not', () => {
    let s = ev(jedi(-21), [
      { type: 'npcIntroduced', name: 'Anakin Skywalker', species: 'human', faction: 'jediOrder', role: 'jediKnight', description: '' },
      { type: 'npcIntroduced', name: 'Wullf Yularen', species: 'human', faction: 'republic', role: 'officer', description: '' },
    ]).state;
    const anakin = Object.values(s.npcs.byId).find((n) => n.name === 'Anakin Skywalker')!;
    const yul = Object.values(s.npcs.byId).find((n) => n.name === 'Wullf Yularen')!;
    s = { ...s, npcs: { ...s.npcs, byId: { ...s.npcs.byId, [anakin.id]: { ...anakin, canonId: 'lore:anakin-skywalker' } } }, pacing: { ...s.pacing, scene: { ...s.pacing.scene, presentNpcIds: [anakin.id] } } };
    // Not linked: the record's admiral by its own words, no NPC, no standing.
    const unlinked = selectActiveBattle(fleet(s, CW_FLEET).state)!;
    expect([unlinked.player.commander.name, unlinked.player.commander.npcId]).toEqual(['Admiral Wullf Yularen', null]);
    const linked = ev(s, [{ type: 'npcCanonLinked', npcRef: yul.id, canonId: 'lore:wullf-yularen' }], 'engine').state;
    const liked = ev(linked, [{ type: 'relationshipSeeded', npcRef: yul.id, value: 40, reason: 'served together' }], 'engine').state;
    const b = selectActiveBattle(fleet(liked, CW_FLEET).state)!;
    expect([b.player.commander.name, b.player.commander.npcId, b.fleet!.a.ships[0]!.name]).toEqual(['Wullf Yularen', yul.id, 'Resolute']);
    expect(b.advisor?.standing).toBe(liked.relationships.byNpcId[yul.id]?.value);
    expect(b.advisor!.standing).toBeGreaterThan(0);
  });
});

describe('the officer\'s offer of command', () => {
  it('earned trust: after two followed suggestions that each landed; not after one, or after a failure, or with bad standing', () => {
    const b = selectActiveBattle(fleet(jedi(-21), CW_FLEET).state)!;
    expect(handoverOffer(b, adv({ followed: 1, landed: 1 }))).toBeNull();
    expect(handoverOffer(b, adv({ followed: 2, landed: 2 }))?.kind).toBe('trust');
    expect(handoverOffer(b, adv({ followed: 3, landed: 2 }))).toBeNull();
    expect(handoverOffer(b, adv({ followed: 2, landed: 2, standing: HANDOVER_OFFER.standingMin - 1 }))).toBeNull();
    expect(handoverOffer(b, adv({ followed: 2, landed: 2, declined: true }))).toBeNull();
  });
  it('a weak chain: the commander has fallen and the one commanding now is far below the Jedi', () => {
    const b = selectActiveBattle(fleet(jedi(-21), CW_FLEET).state)!;
    const low = b.player.commander.tactics;
    expect(handoverOffer(b, adv({ commanderDown: true, tactics: low + HANDOVER_OFFER.chainGap }))?.kind).toBe('chain');
    expect(handoverOffer(b, adv({ commanderDown: true, tactics: low + HANDOVER_OFFER.chainGap - 1 }))).toBeNull();
    expect(handoverOffer(b, adv({ commanderDown: false, tactics: low + 50 }))).toBeNull();
  });
  it('in play: the trust offer appears after the second suggestion lands; declined, it never comes back', () => {
    const s0 = fleet(jedi(-21), CW_FLEET).state;
    const b0 = selectActiveBattle(s0)!;
    const focus = b0.fleet!.b.ships[0]!.id;
    let offered: GameState | null = null;
    for (let i = 0; i < 60 && !offered; i++) {
      const b = { ...b0, advisor: { ...b0.advisor!, tactics: 200, standing: 100, given: 1, followed: 1, landed: 1 }, fleet: { ...b0.fleet!, rng: seedRng(`trust${i}`) } } as Battle;
      const r = order(withBattle(s0, b), { advise: { focus } });
      if (selectActiveBattle(r.state)!.advisor!.offer) offered = r.state;
    }
    expect(offered).not.toBeNull();
    const ob = selectActiveBattle(offered!)!;
    expect([ob.advisor!.followed, ob.advisor!.landed, ob.advisor!.offer?.kind]).toEqual([2, 2, 'trust']);
    const menu = selectBattleMenu(offered!)!;
    expect(menu.title).toMatch(/offers you command/);
    expect(menu.options.filter((o) => o.group === 'battle').map((o) => o.label)).toEqual(['Take command', 'Decline']);
    expect(selectJediCommandLine(offered!)).toMatch(/offered the Jedi command for the rest of this battle; the player's choice/);
    // The narrator cannot answer it; declined, no repeat even when the trust holds.
    const declined = order(offered!, { declineCommand: true }).state;
    const db = selectActiveBattle(declined)!;
    expect([db.advisor!.offer ?? null, db.advisor!.declined, db.role]).toEqual([null, true, 'crew']);
    const again = order(withBattle(declined, { ...db, fleet: { ...db.fleet!, rng: seedRng('again') } }), {}).state;
    expect(selectActiveBattle(again)!.advisor!.offer ?? null).toBeNull();
    expect(order(declined, { acceptCommand: true }).rejected[0]?.reason).toMatch(/no offer of command is open/);
  });
  it('taken: the Jedi commands for the rest of this battle only, through the recorded hand-over; it ends with the battle', () => {
    const s0 = fleet(jedi(-21), CW_FLEET).state;
    const b0 = selectActiveBattle(s0)!;
    const open = withBattle(s0, { ...b0, advisor: { ...b0.advisor!, offer: { kind: 'trust', by: 'the admiral', why: 'test' } } });
    const r = order(open, { acceptCommand: true });
    expect(r.applied.map((a) => a.event.type)).toContain('fleetCommandHanded');
    const tb = selectActiveBattle(r.state)!;
    expect([tb.role, tb.command, tb.advisor?.offer ?? null]).toEqual(['commander', 'player', null]);
    expect(selectBattleMenu(r.state)!.now).toMatch(/in command for this battle only/);
    expect(selectJediCommandLine(r.state)).toMatch(/now commands, for the rest of this battle only/);
    // The battle ends: so does the command; the next battle begins aboard as an advisor again.
    const over = order(r.state, { surrender: true }).state;
    expect(selectActiveBattle(over)).toBeNull();
    expect(selectJediCommandLine(over)).not.toMatch(/now commands/);
    expect(selectActiveBattle(fleet(over, CW_FLEET).state)?.role).toBe('crew');
  });
  it('in play: the weak-chain offer when the commander falls and the next officer is far below', () => {
    const s0 = fleet(jedi(-21), CW_FLEET).state;
    const b0 = selectActiveBattle(s0)!;
    const other = b0.fleet!.a.ships[1]!;
    const lost = { ...b0, advisor: { ...b0.advisor!, tactics: 200, commanderShipId: other.id, chain: b0.advisor!.chain.filter((c) => c.shipId !== other.id) }, fleet: { ...b0.fleet!, a: { ...b0.fleet!.a, ships: b0.fleet!.a.ships.map((x) => (x.id === other.id ? { ...x, destroyed: true, hull: 0 } : x)) } } } as Battle;
    const r = order(withBattle(s0, lost), {});
    const nb = selectActiveBattle(r.state)!;
    expect(nb.player.commander.name).toBe('the first officer');
    expect(nb.advisor?.offer?.kind).toBe('chain');
    expect(r.state.battles.step!.big.join(' ')).toMatch(/offers you command for the rest of this battle/);
    expect(nb.role).toBe('crew');
  });
});

describe('an NPC Jedi aboard when the player is not advising', () => {
  it('the same rules: a weak chain hands the NPC Jedi command, decided by the code', () => {
    let s = ev(jedi(-20, 'padawan'), [{ type: 'npcIntroduced', name: 'Master Vel', species: 'human', faction: 'jediOrder', role: 'jediKnight', description: '' }]).state;
    const vel = Object.values(s.npcs.byId).find((n) => n.name === 'Master Vel')!;
    s = { ...s, pacing: { ...s.pacing, scene: { ...s.pacing.scene, presentNpcIds: [vel.id] } } };
    const s0 = fleet(s, CW_FLEET).state;
    const b0 = selectActiveBattle(s0)!;
    expect([b0.advisor ?? null, b0.npcAdvisor?.npcId, b0.npcAdvisor?.penalty]).toEqual([null, vel.id, 0]);
    const other = b0.fleet!.a.ships[1]!;
    const lost = { ...b0, npcAdvisor: { ...b0.npcAdvisor!, tactics: 200, commanderShipId: other.id, chain: b0.npcAdvisor!.chain.filter((c) => c.shipId !== other.id) }, fleet: { ...b0.fleet!, a: { ...b0.fleet!.a, ships: b0.fleet!.a.ships.map((x) => (x.id === other.id ? { ...x, destroyed: true, hull: 0 } : x)) } } } as Battle;
    const r = order(withBattle(s0, lost), {});
    const nb = selectActiveBattle(r.state)!;
    expect([nb.player.commander.npcId, nb.player.commander.jedi, nb.role]).toEqual([vel.id, true, 'crew']);
    expect(nb.npcAdvisor?.tookCommand).toMatch(/a weak chain/);
  });
});
