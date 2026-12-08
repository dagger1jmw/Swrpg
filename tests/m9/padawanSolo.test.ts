// m9-padawan-solo part 1 (Jared, 7 Dec 2026; D-739; spec/missions.md section 7b): Padawans on their own. The master's trust (maturity,
// the record, the temperament; code-owned), delegated roles on the master's mission, true solo missions from 18, detachments to another
// Jedi, help in range (the master called in: assisted), the record and its standing, the player's requests and their reasons, Sith
// apprentices, and the narrator's exclusion from all of it.
import { describe, expect, it } from 'vitest';
import { intentSchema } from '../../src/ai/schemas/intent';
import { MISSION_STANDING, STAGE_RULES } from '../../src/data/missions.config';
import { SOLO_AGES, TEMPERAMENT_EFFECT, TRUST, TRUST_BARS } from '../../src/data/padawanSolo.config';
import { xpForLevel } from '../../src/engine/curve';
import { selectCompanionIds, selectMasterTeacherHere } from '../../src/features/duty/home';
import { allyBonus, stageFoeCount } from '../../src/features/duty/missions';
import { callInTest, delegationTest, lendTest, selectTrust, selectTrustWords, soloTest, temperamentOf, workRecorded } from '../../src/features/duty/padawanSolo';
import { selectLevelExact } from '../../src/features/progression/selectors';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { runDevCommand } from '../../src/turn/devCommands';
import { missionChoices, padawanRequestChoices } from '../../src/turn/missionTurn';
import { resolveTurn } from '../../src/turn/resolve';
import { base, meet } from '../support/schemaSituations';

const ev = (s: GameState, events: object[], source: 'ai' | 'engine' | 'dev' | 'player' = 'engine') => applyEvents(REGISTRY, s, events, { source });
const travel = (world: string) => intentSchema.parse({ actionType: 'travel', targets: [], references: [], unknownNames: [world] });
const other = intentSchema.parse({ actionType: 'other', targets: [], references: [], unknownNames: [] });
const withLevel = (s: GameState, id: string, level: number): GameState => ({ ...s, progression: { ...s.progression, skills: { ...s.progression.skills, [id]: { ...(s.progression.skills[id] ?? {}), xp: xpForLevel(level) } } } }) as GameState;
const able = (s: GameState, level = 60): GameState => ['investigation', 'stealth', 'tactics', 'piloting', 'charisma', 'tracking', 'agility', 'willpower', 'forceSense', 'intelligence', 'repair', 'soresu'].reduce((x, k) => withLevel(x, k, level), s);

/** A Padawan of `age` (Human) in peace (500 BBY) at the Temple, with a master whose temperament comes from a canon record's traits. */
function padawan(age: number, o: { canon?: string; sith?: boolean } = {}): GameState {
  const s0 = o.sith ? base({ path: 'sith', rank: 'apprentice', archetype: 'sithWarrior' }) : base({ rank: 'padawan' });
  const day = s0.clock.now.day + Math.round((3661 - 500) * 368);
  let s: GameState = { ...s0, clock: { ...s0.clock, now: { ...s0.clock.now, day } }, duty: { ...s0.duty, since: day }, character: { ...s0.character, birthDay: day - Math.round(age * 368), testCharacter: true } };
  s = meet(s, [{ name: 'Master Ilo', role: o.sith ? 'sithLord' : 'jediMaster', faction: o.sith ? 'sith' : 'jediOrder' }]);
  const id = Object.values(s.npcs.byId).find((n) => n.name === 'Master Ilo')!.id;
  s = { ...s, npcs: { ...s.npcs, byId: { ...s.npcs.byId, [id]: { ...s.npcs.byId[id]!, canonId: o.canon ?? 'lore:no-traits' } } }, ranks: { ...s.ranks, masterId: id } };
  return runDevCommand(REGISTRY, s, '/home').state;
}
const masterOf = (s: GameState): string => s.ranks.masterId!;
const start = (s: GameState, cmd: string): GameState => {
  const r = runDevCommand(REGISTRY, s, cmd);
  expect(r.ok, r.line).toBe(true);
  return r.state;
};
/** A recon on Alderaan, arrived; the master's own decision cleared so each test sets the delegation it needs. */
function onRecon(s0: GameState): GameState {
  const s = resolveTurn(REGISTRY, start(s0, '/mission start recon Alderaan'), travel('Alderaan')).state;
  const m = s.duty.mission!;
  expect(m.phase).toBe('onSite');
  return { ...s, duty: { ...s.duty, mission: { ...m, delegated: null, considered: -1 } } };
}
/** The current stage far past the Padawan's skills (rating 95). */
const hard = (s: GameState): GameState => {
  const m = s.duty.mission!;
  return { ...s, duty: { ...s.duty, mission: { ...m, stages: m.stages.map((st, i) => (i === m.current ? { ...st, rating: 95 } : st)) } } };
};
const delegate = (s: GameState): GameState => ev(s, [{ type: 'missionDelegation', delegate: true, by: 'master', what: 'scouting ahead', why: 'test' }]).state;

describe('trust: maturity, the record, the temperament (code-owned)', () => {
  it('no maturity before 18; years past 18 and Willpower raise it', () => {
    const t16 = selectTrust(withLevel(padawan(16), 'willpower', 40))!;
    const t22 = selectTrust(withLevel(padawan(22), 'willpower', 40))!;
    expect(t16.maturity).toBe(0);
    expect(t16.value).toBe(TRUST.base);
    const will = selectLevelExact(withLevel(padawan(22), 'willpower', 40), 'willpower');
    expect(t22.maturity).toBeCloseTo(4 * TRUST.maturityPerYear + will * TRUST.willpowerShare, 1);
    expect(t22.value).toBeGreaterThan(t16.value);
  });

  it('the record: work done alone builds trust, assisted less, failures and captures cut it', () => {
    const s = padawan(20);
    const at = (w: GameState['duty']['padawanWork']): number => selectTrust({ ...s, duty: { ...s.duty, padawanWork: w } })!.value;
    const alone = workRecorded(undefined, 'role', 'alone', 0);
    const assisted = workRecorded(undefined, 'role', 'assisted', 0);
    const failed = workRecorded(undefined, 'role', 'failed', 0, { captured: true });
    expect(at(alone)).toBeGreaterThan(at(assisted));
    expect(at(assisted)).toBeGreaterThan(selectTrust(s)!.value);
    expect(at(failed)).toBeLessThan(selectTrust(s)!.value);
    expect(failed.captures).toBe(1);
    expect(failed.noSoloUntil).toBeGreaterThan(0);
  });

  it('the temperament: a protective master holds on longer, a hands-off one lets go sooner', () => {
    expect(temperamentOf(['cautious', 'compassionate'])).toBe(-1);
    expect(temperamentOf(['reckless'])).toBe(1);
    expect(temperamentOf(['witty'])).toBe(0);
    const neutral = selectTrust(padawan(22))!;
    const handsOff = selectTrust(padawan(22, { canon: 'lore:fideltin-rusk' }))!; // reckless (canonTraits)
    expect(handsOff.temperament).toBe(1);
    expect(handsOff.bars.delegate).toBe(neutral.bars.delegate - TEMPERAMENT_EFFECT.barShift);
    expect(handsOff.value).toBeGreaterThan(neutral.value);
  });

  it('a Sith master sets lower bars; the card shows the trust in plain words', () => {
    const jedi = selectTrust(padawan(18))!;
    const sith = selectTrust(padawan(18, { sith: true }))!;
    expect(sith.bars.solo).toBe(jedi.bars.solo - TRUST_BARS.sithOffset);
    expect(selectTrustWords(padawan(16))).toMatch(/Master Ilo (keeps you close for now|trusts you with work of your own)/);
    expect(selectTrustWords(base({ rank: 'knight' }))).toBeNull();
  });
});

describe('delegated roles on the master\'s mission', () => {
  it('the tests: too young under 14, from 16 when trusted and able; refusals say why', { timeout: 60_000 }, () => {
    const young = onRecon(able(padawan(13)));
    expect(delegationTest(young, young.duty.mission!).why).toMatch(/too young/);
    const unable = hard(onRecon(padawan(17)));
    expect(delegationTest(unable, unable.duty.mission!).why).toMatch(/not yet able/);
    const ok = onRecon(able(padawan(17)));
    const t = delegationTest(ok, ok.duty.mission!);
    expect(t.ok).toBe(true);
    expect(t.what).toBe('scouting ahead');
    // 15 in peace: only with trust and ability well above the role.
    const fifteen = onRecon(able(padawan(15), 25));
    expect(delegationTest(fifteen, fifteen.duty.mission!).why).toMatch(/under 16/);
  });

  it('while delegated the master is apart: no help on the roll, no foes held, no teaching, not a companion', { timeout: 60_000 }, () => {
    const s0 = onRecon(able(padawan(18)));
    const id = masterOf(s0);
    expect(selectCompanionIds(s0)).toContain(id);
    expect(allyBonus(s0, s0.duty.mission!, 'investigation', 0).value).toBe(STAGE_RULES.allyBonus);
    const s = delegate(s0);
    const m = s.duty.mission!;
    expect(m.delegated).toMatchObject({ stage: m.current, calledIn: false });
    expect(selectCompanionIds(s)).not.toContain(id);
    expect(allyBonus(s, m, 'investigation', 0).value).toBe(0);
    expect(selectMasterTeacherHere(s)).toBeNull();
    const fight = { ...m.stages[m.current]!, kind: 'fight' as const, foes: { grade: 2, count: [4, 4] as [number, number] } };
    expect(stageFoeCount(fight, m, 0.5)).toBe(4);
    expect(stageFoeCount(fight, s0.duty.mission!, 0.5)).toBe(Math.ceil(4 * (1 - STAGE_RULES.allyHoldsShare)));
  });

  it('done alone goes on the record with extra standing; called in, it is assisted', { timeout: 60_000 }, () => {
    const s = delegate(onRecon(able(padawan(18))));
    const done = ev(s, [{ type: 'missionStageResolved', success: true, why: 'test' }]).state;
    expect(done.duty.padawanWork!.role.alone).toBe(1);
    expect(done.duty.record.standing).toBe(s.duty.record.standing + 1);
    expect(done.duty.mission!.delegated).toBeNull();
    // Called in: the choice is offered, the master comes after the short delay, the work is assisted.
    expect(missionChoices(s).some((c) => c.intent.missionApproach === 'callIn')).toBe(true);
    expect(callInTest(s).ok).toBe(true);
    const called = resolveTurn(REGISTRY, s, other, { mission: 'callIn' }).state;
    expect(called.duty.mission!.delegated!.calledIn).toBe(true);
    expect(selectCompanionIds(called)).toContain(masterOf(s));
    const assisted = ev(called, [{ type: 'missionStageResolved', success: true, why: 'test' }]).state;
    expect(assisted.duty.padawanWork!.role).toMatchObject({ alone: 0, assisted: 1 });
    expect(assisted.duty.record.standing).toBe(called.duty.record.standing);
  });

  it('a failure that inserts a complication: the role moves with its stage; a lost role is on the record', { timeout: 60_000 }, () => {
    const s = delegate(onRecon(able(padawan(18))));
    const i = s.duty.mission!.current;
    const ins = ev(s, [{ type: 'missionStageResolved', success: false, why: 'test', complication: 'spotted', insert: true }]).state;
    expect(ins.duty.mission!.delegated).toMatchObject({ stage: i + 1, extra: i });
    const lost = ev(s, [{ type: 'missionStageResolved', success: false, why: 'test', complication: 'spotted', failMission: true }]).state;
    expect(lost.duty.padawanWork!.role.failed).toBe(1);
    expect(lost.duty.padawanWork!.serious).toBe(1);
    expect(lost.duty.padawanWork!.noSoloUntil).toBeGreaterThan(s.clock.now.day);
  });

  it('the player may ask to take the stage alone: granted when the tests hold, refused with the reason', { timeout: 60_000 }, () => {
    const s = onRecon(able(padawan(18)));
    expect(missionChoices(s).some((c) => c.intent.missionApproach === 'askRole')).toBe(true);
    const granted = resolveTurn(REGISTRY, s, other, { mission: 'askRole' });
    expect(granted.state.duty.mission!.delegated).toMatchObject({ by: 'request' });
    const refused = resolveTurn(REGISTRY, hard(onRecon(padawan(17))), other, { mission: 'askRole' });
    expect(refused.state.duty.mission!.delegated ?? null).toBeNull();
    expect(refused.draft.notices.join(' ')).toMatch(/Refused: not yet able/);
    expect(missionChoices(refused.state).some((c) => c.intent.missionApproach === 'askRole')).toBe(false);
  });

  it('in a fight on a delegated role the master is called in and arrives at the next beat, holding half the foes', { timeout: 60_000 }, () => {
    let s = delegate(onRecon(able(padawan(18))));
    s = ev(s, [{ type: 'fightBegun', fromPending: false, opponentRefs: [], minionGroups: [{ kind: 'thug', count: 4 }], stakes: 'serious', terrainTags: [] }]).state;
    expect(s.combat.active!.allies ?? []).not.toContain(masterOf(s));
    const r1 = ev(s, [{ type: 'combatAction', action: 'tactic', tactic: 'callMaster' }], 'player');
    expect(r1.rejected).toEqual([]);
    expect(r1.state.combat.active?.masterCall).toMatchObject({ arrived: false });
    expect(r1.state.duty.mission!.delegated!.calledIn).toBe(true);
    if (!r1.state.combat.active) return;
    const r2 = ev(r1.state, [{ type: 'combatAction', action: 'continue' }], 'player');
    const notes = r2.applied.flatMap((a) => a.notes).join(' ');
    expect(notes).toMatch(/Master Ilo arrives and fights beside/);
    expect(r2.state.combat.active?.masterCall?.arrived ?? true).toBe(true);
  });
});

describe('true solo missions (18 and over)', () => {
  it('the tests: age, trust, ability on every stage, one Jedi enough', { timeout: 60_000 }, () => {
    expect(soloTest(able(padawan(17)), null).why).toMatch(/only from 18/);
    expect(soloTest(able(padawan(19)), null).why).toMatch(/does not yet trust you/);
    const trusted = (s: GameState): GameState => ({ ...s, duty: { ...s.duty, padawanWork: { ...workRecorded(undefined, 'role', 'alone', 0), role: { alone: 10, assisted: 0, failed: 0 } } } });
    const s = trusted(able(withLevel(padawan(24), 'willpower', 60), 70));
    expect(soloTest(s, null).ok).toBe(true);
    const recon = start(s, '/mission start recon Alderaan').duty.mission!;
    expect(soloTest(s, recon).ok).toBe(true);
    const strike = start(s, '/mission start strike Alderaan').duty.mission!;
    expect(soloTest(s, strike).why).toMatch(/needs your master/);
    // Skills short of a stage (every rating 95): not trusted with it alone.
    expect(soloTest(s, { ...recon, stages: recon.stages.map((st) => ({ ...st, rating: 95 })) }).ok).toBe(false);
    // A Sith apprentice from about 16.
    expect(SOLO_AGES.soloSith).toBe(16);
    expect(soloTest(able(padawan(17, { sith: true })), null).why).not.toMatch(/only from/);
  });

  it('on a solo mission the master stays at base; done alone it builds trust and standing; help only in the same system', { timeout: 60_000 }, () => {
    const s0 = start(able(padawan(22)), '/mission start recon Alderaan');
    const m0 = s0.duty.mission!;
    const s = { ...s0, duty: { ...s0.duty, mission: { ...m0, party: { ...m0.party, masterId: null }, work: { kind: 'solo' as const, masterId: masterOf(s0), leadId: null, calledIn: false } } } };
    expect(selectCompanionIds(s)).not.toContain(masterOf(s));
    expect(selectMasterTeacherHere(s)).toBeNull();
    expect(callInTest(s).why).toMatch(/light-years away/);
    const done = ev(s, [{ type: 'missionEnded', how: 'test', outcome: 'success' }]).state;
    expect(done.duty.padawanWork!.solo.alone).toBe(1);
    expect(done.duty.record.standing).toBe(MISSION_STANDING.success + 1);
    const failed = ev(s, [{ type: 'missionEnded', how: 'test', outcome: 'failure' }]).state;
    expect(failed.duty.padawanWork!.solo.failed).toBe(1);
    expect(failed.duty.padawanWork!.noSoloUntil).toBeGreaterThan(s.clock.now.day);
  });

  it('the player asks for a mission of their own: refused with the reason, or granted for the next assignment', { timeout: 60_000 }, () => {
    const young = padawan(17);
    expect(padawanRequestChoices(young).some((c) => c.intent.missionApproach === 'askSolo')).toBe(false);
    const s = padawan(19);
    expect(padawanRequestChoices(s).some((c) => c.intent.missionApproach === 'askSolo')).toBe(true);
    const r = resolveTurn(REGISTRY, s, other, { mission: 'askSolo' });
    expect(r.draft.notices.join(' ')).toMatch(/Refused: Master Ilo does not yet trust you/);
    expect(r.state.duty.padawanWork!.refusedDay).toBe(s.clock.now.day);
    expect(padawanRequestChoices(r.state)).toEqual([]);
    const trusted = { ...s, duty: { ...s.duty, padawanWork: { ...workRecorded(undefined, 'role', 'alone', 0), role: { alone: 12, assisted: 0, failed: 0 } } } };
    const g = resolveTurn(REGISTRY, able(trusted, 70), other, { mission: 'askSolo' });
    expect(g.state.duty.padawanWork!.request).toMatchObject({ kind: 'solo' });
  });
});

describe('detached to another Jedi', () => {
  it('the master agrees unless trust is low; the lead takes the master\'s place; the record, the form and People', { timeout: 60_000 }, () => {
    expect(lendTest(padawan(13)).ok).toBe(true);
    const low = { ...padawan(16), duty: { ...padawan(16).duty, padawanWork: workRecorded(workRecorded(undefined, 'role', 'failed', 0), 'role', 'failed', 0) } };
    expect(lendTest(low).why).toMatch(/keeps you close/);
    let s = meet(able(padawan(15)), [{ name: 'Knight Luma Ree', role: 'jediKnight', faction: 'jediOrder' }]);
    const lead = Object.values(s.npcs.byId).find((n) => n.name === 'Knight Luma Ree')!.id;
    expect(padawanRequestChoices(s).some((c) => c.intent.missionApproach === `askLend:${lead}`)).toBe(true);
    s = start(s, '/mission start recon Alderaan');
    const m0 = s.duty.mission!;
    s = { ...s, duty: { ...s.duty, mission: { ...m0, party: { ...m0.party, masterId: lead }, work: { kind: 'detached' as const, masterId: masterOf(s), leadId: lead, calledIn: false } } } };
    expect(selectCompanionIds(s)).toContain(lead);
    expect(selectCompanionIds(s)).not.toContain(masterOf(s));
    expect(callInTest(s).ok).toBe(false);
    const done = ev(s, [{ type: 'missionEnded', how: 'test', outcome: 'success' }]).state;
    expect(done.duty.padawanWork!.detached.alone).toBe(1);
    expect(done.duty.padawanWork!.lentTo).toEqual(['Knight Luma Ree']);
  });
});

describe('the narrator never sends any of it', () => {
  it('delegation, calling the master in and answering a request are engine-only', () => {
    const s = delegate(onRecon(able(padawan(18))));
    for (const e of [
      { type: 'missionDelegation', delegate: true, by: 'master', what: 'x', why: 'x' },
      { type: 'missionMasterCalled', why: 'x' },
      { type: 'padawanRequestAnswered', kind: 'solo', granted: true, npcId: null, why: 'x' },
    ]) expect(ev(s, [e], 'ai').rejected.length).toBe(1);
  });
});

describe('Sith apprentices', () => {
  it('calling the master in costs standing with the master', { timeout: 60_000 }, () => {
    const s = delegate(onRecon(able(padawan(18, { sith: true }))));
    const r = ev(s, [{ type: 'missionMasterCalled', why: 'test' }]);
    expect(r.applied.some((a) => a.event.type === 'orderStandingLost')).toBe(true);
  });
});
