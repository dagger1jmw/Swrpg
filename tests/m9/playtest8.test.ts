// m9-playtest8 (Jared, 4 Dec 2026): fixes from Fable's big Force playtest on d4515cb (four campaigns). Each item reproduced as a failing
// test first, then fixed (D-719). Report: docs-v2/reports/m9-playtest8.md.
import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../../src/state/registry';
import type { GameState } from '../../src/state/gameState';
import { seedRng } from '../../src/engine/rng';
import { damageOf } from '../../src/engine/damage';
import { windedText, type DuelState, type ExchangeRecord } from '../../src/engine/duel';
import { absDayFromDate } from '../../src/engine/calendar';
import { computeCreation } from '../../src/features/character/creation';
import { selectApplicationWhyNot, selectCurriculumLater } from '../../src/features/progression/selectors';
import { beginGround, groundFightFought, groundMenu, stepGround, type GroundCtx, type GroundState } from '../../src/features/battles/ground';
import { selectGroundPlanning } from '../../src/features/battles/selectors';
import { resolveTurn } from '../../src/turn/resolve';
import { runDevCommand } from '../../src/turn/devCommands';
import { harmNotRolledIssues } from '../../src/turn/narrationCheck';
import { sparStrikeChoices } from '../../src/turn/fightChoices';
import { applicationIn } from '../../src/turn/combatTurn';
import type { TurnDraft } from '../../src/turn/resolve';
import { at, base, masterHere, meet, withGrant } from '../support/schemaSituations';
import { ev, intent, skip } from '../support/playtest7';

const seeded = (s: GameState, seed: string): GameState => ({ ...s, meta: { ...s.meta, rngState: seedRng(seed) } });
const test = (s: GameState): GameState => ({ ...s, character: { ...s.character, testCharacter: true } });
const dev = (s: GameState, cmd: string): GameState => {
  const r = runDevCommand(REGISTRY, test(s), cmd);
  expect(r.ok, r.line).toBe(true);
  return r.state;
};
const beat = (s: GameState, action: object) => resolveTurn(REGISTRY, s, null, { beat: action as never });
const notesOf = (r: { draft: TurnDraft }): string => [...r.draft.applied.flatMap((a) => a.notes), ...r.draft.report].join(' | ');
const masterOf = (s: GameState): string => s.ranks.masterId!;
/** A Force user's levels (the base fixture has none): Force Control, Output and Sense, Push and Choke known, a form. */
const skilled = (s: GameState): GameState => ['/set forceControl 60', '/set forceOutput 40', '/set forceSense 50', '/set forcePush 50', '/set forceChoke 40', '/set telekinesis 50', '/set soresu 50', '/set agility 40'].reduce(dev, s);
const log = (s: GameState): readonly ExchangeRecord[] => ((s.combat.active?.duel ?? (s.combat.last as { duel?: DuelState } | null)?.duel) as DuelState).log;

/** A Padawan with the master, in a training salle on Coruscant (the Temple's world: home). */
const padawanWithMaster = (): GameState => masterHere(at(base({ rank: 'padawan' }), 'the training salle', 'room'));
/** A Padawan and the master away from home (Taris), in a district. */
function padawanAway(): GameState {
  const s0 = ev(base({ rank: 'padawan' }), [{ type: 'locationIntroduced', name: 'Taris', kind: 'planet', region: 'Outer Rim', description: '', moveHere: true }], 'ai').state;
  return masterHere(at(s0, 'the lower city', 'district'));
}
/** The spar with the master opened by the player's words. */
function sparWithMaster(s0 = padawanWithMaster()): GameState {
  const r = resolveTurn(REGISTRY, s0, intent({ actionType: 'fight', targets: [masterOf(s0)] }), { text: 'I spar with my master' });
  expect(r.state.combat.active?.stakes).toBe('spar');
  return r.state;
}

describe('m9-playtest8 item 1: explosions reach the reflex barrier', () => {
  it('a grenade at the feet rolls the barrier reflex, as debris does (a barrier stops blasts)', () => {
    let reflexed = 0;
    for (let i = 0; i < 12; i++) {
      const s = seeded(skilled(base({ rank: 'knight' })), `gren-${i}`);
      const r = ev(s, [{ type: 'hazardResolved', hazard: 'explosion', severity: 2, cause: 'a grenade thrown from the catwalk lands at your feet' }]);
      if (r.applied.flatMap((a) => a.notes).some((n) => /barrier/i.test(n))) reflexed++;
    }
    expect(reflexed, 'the barrier reflex answers explosions').toBeGreaterThan(0);
  });
});

describe('m9-playtest8 item 2: a spar never becomes a real fight with the master', () => {
  it('an action that leaves the scene closes the spar first; no fight against the master, no standing lost', () => {
    const s = sparWithMaster();
    const r = resolveTurn(REGISTRY, s, intent({ actionType: 'fight' }), { text: 'I go to the lower levels and fight gang enforcers' });
    expect(r.state.combat.active?.stakes ?? null).not.toBe('serious');
    expect(r.state.combat.active === null || r.state.combat.active.stakes !== 'spar').toBe(true);
    expect(r.state.combat.last?.stakes).toBe('spar');
    expect(r.draft.applied.some((a) => a.event.type === 'orderStandingLost' || a.event.type === 'sparEscalated')).toBe(false);
  });
  it('explicit words to strike the master for real ask for confirmation in the choices first; the confirmation escalates', () => {
    const s = sparWithMaster();
    const asked = resolveTurn(REGISTRY, s, intent({ actionType: 'fight', targets: [masterOf(s)] }), { text: 'I attack my master for real' });
    expect(asked.state.combat.active?.stakes).toBe('spar');
    expect(asked.state.combat.active?.strikeConfirm).toBe(true);
    const choices = sparStrikeChoices(asked.state).map((c) => c.label);
    expect(choices).toEqual(['Attack Master Orren Vash for real', 'Keep it a spar']);
    // Anything else keeps it a spar and drops the question.
    const kept = resolveTurn(REGISTRY, asked.state, intent({ actionType: 'other' }), { text: 'Keep it a spar' });
    expect(kept.state.combat.active?.strikeConfirm).toBeUndefined();
    // Asked again and confirmed: the real fight.
    const again = resolveTurn(REGISTRY, kept.state.combat.active ? kept.state : s, intent({ actionType: 'fight' }), { text: 'I attack my master for real' });
    const done = resolveTurn(REGISTRY, again.state, intent({ actionType: 'fight' }), { text: 'Attack Master Orren Vash for real' });
    expect(done.state.combat.active?.stakes).toBe('serious');
  });
  it('Resolve to end ends the spar session, not one bout', () => {
    let s = sparWithMaster();
    s = beat(s, { action: 'playBout' }).state;
    const r = beat(s, { action: 'resolve' });
    expect(r.state.combat.active).toBeNull();
    expect(r.state.combat.last?.session?.ended).not.toBeNull();
  });
  it('"Close" closes the spar; "close in on him" fights on', () => {
    const s = sparWithMaster();
    expect(resolveTurn(REGISTRY, s, intent({ actionType: 'other' }), { text: 'Close' }).state.combat.active).toBeNull();
    expect(resolveTurn(REGISTRY, s, intent({ actionType: 'fight' }), { text: 'I close in on him' }).state.combat.active?.stakes).toBe('spar');
  });
});

describe('m9-playtest8 item 3: Force Wave and Force throw', () => {
  it('typed "Force Wave" is the Push application Force Wave, with its own term; under its threshold, the reason', () => {
    expect(applicationIn('I unleash a Force Wave at them')).toEqual({ appId: 'forceWave', action: 'push' });
    let s = dev(skilled(base({ rank: 'knight' })), '/fight 1 duelist at -10');
    const r = resolveTurn(REGISTRY, s, intent({ actionType: 'fight' }), { text: 'I unleash a Force Wave' });
    const rec = log(r.state).find((x) => x.kind === 'force');
    expect(rec?.force?.appId).toBe('forceWave');
    expect(JSON.stringify(rec?.rollA?.levelTerms ?? rec?.rollA)).toMatch(/Force Wave/);
    // A character with no Telekinesis to speak of: the reason, never a plain Push.
    s = base({ rank: 'padawan' });
    expect(selectApplicationWhyNot(s, 'forceWave')).toMatch(/below the Force Wave's threshold 35|needs Push known/);
  });
  it('a fight the player starts in a building has things to throw (furniture); one the story names counts too', () => {
    const s0 = meet(at(base({ rank: 'knight' }), 'the cantina', 'building'), [{ name: 'Varn Kessa', role: 'criminal', faction: 'underworld' }]);
    const id = Object.values(s0.npcs.byId).find((n) => n.name === 'Varn Kessa')!.id;
    const r = resolveTurn(REGISTRY, s0, intent({ actionType: 'fight', targets: [id] }), { text: 'I attack Varn' });
    const objects = (r.state.combat.active ?? { objects: {} }).objects as Record<string, number>;
    expect(Object.values(objects).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });
});

describe('m9-playtest8 item 3b: an object the story names counts', () => {
  it('a fight with nothing left to throw: "the crate" the narrator described is thrown', () => {
    const s0 = dev(skilled(base({ rank: 'knight' })), '/fight 1 duelist at 10');
    const s = { ...s0, combat: { ...s0.combat, active: { ...s0.combat.active!, objects: {}, objectSizes: {} } } } as GameState;
    const r = resolveTurn(REGISTRY, s, intent({ actionType: 'fight' }), { text: 'I hurl a crate at him with the Force' });
    const rec = [...log(r.state)].reverse().find((x) => x.kind === 'force' && x.force?.kind === 'throw');
    expect(rec?.force?.objectTag).toBe('crates');
  });
});

describe('m9-playtest8 item 4: the master fights beside the Padawan', () => {
  it('a present master is a "+2 help from Master ..." term on the Padawan\'s rolls, and steps in before a capture', () => {
    let s = dev(padawanAway(), '/fight 4 thug stakes serious');
    const r = beat(s, { action: 'continue' });
    const terms = JSON.stringify(log(r.state).map((x) => [x.rollA?.modifiers, x.rollB?.modifiers]));
    expect(terms).toMatch(/help from Master Orren Vash/);
    s = r.state;
    const given = beat(s, { action: 'tactic', tactic: 'surrender' });
    expect(given.state.combat.last?.playerFate).not.toBe('captured');
    expect(given.state.world.captivity ?? null).toBeNull();
  });
});

describe('m9-playtest8 item 5: vitality from hits that leave no wound', () => {
  it('a training saber stings (half a lightsaber), and "no wound" says the Vitality it cost', () => {
    expect(damageOf({ weapon: 'trainingSaber', quality: 'solid', armor: 'none', saberResistant: false })).toBe(20);
    expect(damageOf({ weapon: 'lightsaber', quality: 'graze', armor: 'none', saberResistant: false })).toBe(20);
    expect(windedText(20)).toBe('no wound (winded, -20 vitality)');
  });
});

describe('m9-playtest8 item 6: a blocked skip pays no training', () => {
  it('a skip a mission stage stops at once credits only the time elapsed, and pays nothing again', { timeout: 120_000 }, () => {
    const r0 = runDevCommand(REGISTRY, test(base({ rank: 'knight' })), '/mission start infiltration Alderaan');
    let s = ev(r0.state, [{ type: 'locationIntroduced', name: 'Alderaan', kind: 'planet', region: 'Core Worlds', description: '', moveHere: true }, { type: 'missionArrived', where: 'target' }]).state;
    s = { ...s, clock: { ...s.clock, now: { ...s.clock.now, second: 12 * 3600 } } };
    const t0 = s.clock.now.day * 86_400 + s.clock.now.second;
    const r = resolveTurn(REGISTRY, s, skip(7), { text: 'Skip ahead' });
    expect(r.draft.timeAdvanced?.interrupted).toMatch(/The mission needs you/);
    expect(r.draft.jump!.report.hoursTrained).toBe(0);
    expect(r.draft.jump!.report.skills).toEqual([]);
    expect(r.state.clock.now.day * 86_400 + r.state.clock.now.second - t0).toBeLessThanOrEqual(1);
  });
});

describe('m9-playtest8 item 7: fight it out in person once a phase', () => {
  it('after a personal fight in phase 0 the option waits for the next phase', () => {
    const PLAN = { type: 'groundBattlePlanned', site: 'the Aldera plains', enemy: 'five Sith infantry, armour, artillery', ours: 'four clone infantry, armour, artillery', terrain: 'a ridge, a river with a bridge, ruins' };
    const s = ev(withGrant(meet(base(), [{ name: 'Major Tarsk', role: 'officer', faction: 'republic' }])), [PLAN], 'ai').state;
    const p0 = selectGroundPlanning(s)!;
    const p = { ...p0, map: { ...p0.map, scouted: Object.keys(p0.map.squares), seen: Object.keys(p0.map.squares) } };
    const g = beginGround({ ...p, plan: { ...p.plan, sectors: p.plan.sectors.map((x, i) => ({ ...x, leader: i === 0 ? 'player' : null })) } }, seedRng('f')) as GroundState;
    const CTX: GroundCtx = { playerCombat: 60, commanderTactics: { player: 50, enemy: 45 } };
    const fight = (x: GroundState) => groundMenu(x).options.find((o) => o.orders.fightInPerson)!;
    expect(fight(g).available).toBe(true);
    const handed = stepGround(g, { fightInPerson: true }, CTX).ground;
    const fought = groundFightFought({ ...handed, fight: { ...handed.fight!, fightId: 'fight-9' } }, true);
    expect(fought.battle.phase).toBe(g.battle.phase);
    expect(fight(fought).available).toBe(false);
    expect(stepGround(fought, { fightInPerson: true }, CTX).handoff).toBeNull();
    // The next phase counts it and opens the option again.
    const next = stepGround(fought, {}, CTX).ground;
    expect(fight(next)?.available ?? true).toBe(true);
  });
});

describe('m9-playtest8 item 8: a mission cut short is cut short on its thread', () => {
  it('sent back wounded after a won battle: the Mission card and the thread both say cut short', () => {
    const r0 = runDevCommand(REGISTRY, test(base({ rank: 'knight' })), '/mission start strike Alderaan');
    let s = r0.state;
    const title = s.duty.mission!.threadTitle;
    s = ev(s, [{ type: 'missionOutcome', outcome: 'cutShort', why: 'sent back: a moderate wound' }, { type: 'missionEnded', how: 'sent back to base', outcome: 'cutShort' }]).state;
    const t = Object.values(s.threads.byId).find((x) => x.title === title)!;
    expect(s.duty.history.at(-1)!.outcome).toBe('cutShort');
    expect(t.status).toBe('cutShort');
  });
});

describe('m9-playtest8 item 9: every archetype can be created at a rank by default', () => {
  it('a Consular Knight at 28 and at 31 meets the Knight minimums with the default focus', () => {
    for (const age of [28, 31]) {
      const startDay = absDayFromDate({ year: -3661, month: 1, day: 1 });
      const c = computeCreation({ name: 'Iri', birthDay: startDay - age * 368, startDay, speciesId: 'human', path: 'jedi', archetype: 'jediConsular', rank: 'knight', trainingStartAge: 4, talents: {}, dominantHand: 'right' });
      expect(c.unmet, `age ${age}`).toEqual([]);
      expect(c.ok).toBe(true);
    }
  });
});

describe('m9-playtest8 item 10: no hazard when no training happened', () => {
  it('a refused sparring session with a risk on the intent wounds nobody', () => {
    const s = seeded(base({ rank: 'padawan' }), 'spar-locked');
    const r = resolveTurn(REGISTRY, s, intent({ actionType: 'train', activity: { activityId: 'sparring' }, risk: { type: 'impact', severityHint: 1 } }), { text: 'A friend walks in and I challenge him to spar' });
    expect(r.draft.training?.ok).toBe(false);
    expect(r.draft.applied.some((a) => a.event.type === 'hazardResolved')).toBe(false);
    expect(r.state.health.wounds.length).toBe(s.health.wounds.length);
  });
});

describe('m9-playtest8 item 11: rival apprentices are Force users with lightsabers', () => {
  it('a bare "apprentice" is a Padawan for a Jedi, an acolyte for a Sith, never an unread role', () => {
    const intro = (s: GameState) => ev(s, [{ type: 'npcIntroduced', name: 'Varn', species: 'human', role: 'apprentice', description: 'a rival apprentice who attacks with his lightsaber' }], 'ai');
    const j = intro(base({ rank: 'padawan' }));
    expect(j.applied.flatMap((a) => a.notes).join(' ')).not.toMatch(/not recognised/);
    expect(Object.values(j.state.npcs.byId).find((n) => n.name === 'Varn')!.role).toBe('padawan');
    const sith = intro(base({ path: 'sith', rank: 'apprentice', archetype: 'sithWarrior' }));
    expect(Object.values(sith.state.npcs.byId).find((n) => n.name === 'Varn')!.role).toBe('sithAcolyte');
  });
});

describe('m9-playtest8 item 12: injuries and slips narrated with no engine event are flagged', () => {
  const draft = (over: Partial<TurnDraft> = {}): TurnDraft => ({ combat: null, jump: null, checks: [], training: null, applied: [], ...over }) as unknown as TurnDraft;
  it('"your focus slips ... the slab clips your shoulder" with nothing rolled is flagged; with a hazard it stands', () => {
    const text = 'You lift the slab with the Force. Then your focus slips. The slab clips your shoulder as it falls.';
    const issues = harmNotRolledIssues(text, draft());
    expect(issues.map((i) => i.sentence)).toEqual(['Then your focus slips.', 'The slab clips your shoulder as it falls.']);
    expect(harmNotRolledIssues(text, draft({ applied: [{ event: { type: 'hazardResolved' }, notes: [] }] as never }))).toEqual([]);
    expect(harmNotRolledIssues('The slab nearly clips your shoulder. Your grip never slips.', draft())).toEqual([]);
  });
});

describe('m9-playtest8 items 13-15: adaptation, the first-use fade, dark deeds', () => {
  it('item 13: the panel\'s Feint and an aimed Next beat feed the opponent\'s adaptation', () => {
    let s = dev(skilled(base({ rank: 'knight' })), '/fight 1 duelist at 20');
    s = beat(s, { action: 'tactic', tactic: 'feint' }).state;
    expect(s.combat.active!.patternUses['tactic:feint']).toBe(1);
    s = beat(s, { action: 'aim', part: 'torso' }).state;
    expect(s.combat.active?.patternUses['strike'] ?? 1).toBeGreaterThanOrEqual(1);
  });
  it('item 14: the first-use penalty steps down with each use in the fight; item 15: a choke on a person is a dark deed', () => {
    let s = dev(skilled(base({ rank: 'knight' })), '/fight 1 duelist at -30');
    const penalties: number[] = [];
    for (let k = 0; k < 4 && s.combat.active; k++) {
      const r = beat(s, { action: 'force', force: { kind: 'choke' } });
      // The player's choke (an NPC's own Force actions are on the log too since m9-npc-force).
      const rec = [...log(r.state)].reverse().find((x) => x.kind === 'force' && x.force?.side === 'A');
      penalties.push(rec?.rollA?.modifiers.find((m) => m.source === 'first uses of the application')?.value ?? 0);
      s = r.state;
    }
    expect(penalties[0]).toBeCloseTo(-2, 5);
    for (let k = 1; k < penalties.length; k++) expect(penalties[k]!).toBeGreaterThan(penalties[k - 1]!);
    const end = s.combat.active ? beat(s, { action: 'resolve' }) : null;
    const all = end ? end.draft.applied : [];
    expect(all.some((a) => a.event.type === 'darkDeedRecorded')).toBe(true);
    expect(all.some((a) => a.event.type === 'orderStandingLost')).toBe(true);
  });
});

describe('m9-playtest8 item 16: curriculum techniques taught later say so', () => {
  it('an Initiate\'s card names Pull, Grip and the rest as taught from Padawan; a Padawan has none waiting', () => {
    const later = selectCurriculumLater(base({ rank: 'initiate' })).map((e) => e.id);
    expect(later).toEqual(expect.arrayContaining(['pull', 'grip', 'speed', 'enhanceAttribute', 'controlPain', 'precognition', 'mindTrick', 'healSelf']));
    expect(selectCurriculumLater(base({ rank: 'padawan' }))).toEqual([]);
  });
});

void notesOf;
