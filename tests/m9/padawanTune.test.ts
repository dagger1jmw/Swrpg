// m9-padawan-tune (Jared, 30 Nov 2026; D-608 to D-612): played tournament bouts, stronger chosen sooner, ambition and temper, the
// Service Corps encounter, and the Initiate's rite before the Ruusan Reformation.
import { describe, expect, it } from 'vitest';
import { SELECTION } from '../../src/data/ranks.config';
import { TEMPER } from '../../src/data/padawanPath.config';
import { seedRng } from '../../src/engine/rng';
import { profileFromRounds, roundStats } from '../../src/engine/tournamentStats';
import { selectTrainingAge } from '../../src/features/character/selectors';
import type { Profile } from '../../src/features/padawanPath/padawanPath';
import { rollingMasters, runTournament, selectionOdds, temperEffect, tournamentDay, unconventionality } from '../../src/features/padawanPath/rules';
import { selectGathering, selectLastMasterReason, selectTournamentOpen } from '../../src/features/padawanPath/selectors';
import { selectTrialBlock } from '../../src/features/ranks/selectors';
import { quizPlan } from '../../src/features/traits/rules';
import type { GameState } from '../../src/state/gameState';
import { devCharacter } from '../support/fightHarness';
import { DESIGN, averageOn, engine, jaredAt, jaredOnDay, liveTo, nextMonthStart, passed, player, withPriorSelections, withTemperament } from '../support/padawan';

const FORMS = ['shiiCho', 'makashi', 'soresu', 'ataru', 'shien', 'djemSo', 'niman'];
const PROFILE: Profile = { bouts: 6, won: 3, margin: 0.1, forceUses: 2, restraint: 0.9, composure: 0.65, ffaWon: 1, ffaStood: true, pushes: 0 };
/** The odds averaged over seeded tournaments (the profile drawn per seed). */
function meanOdds(s: GameState, label: string, n = 20): number {
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const si = { ...s, meta: { ...s.meta, rngState: seedRng(`${label}-${i}`) } };
    sum += selectionOdds(si, runTournament(si).profile);
  }
  return sum / n;
}
/** The skill XP of the forms and the Force scaled (a stronger or weaker record, everything else the same). */
function scaled(s: GameState, f: number): GameState {
  const skills = { ...s.progression.skills };
  for (const k of [...FORMS, 'forceControl', 'forceSense']) if (skills[k]) skills[k] = { ...skills[k]!, xp: skills[k]!.xp * f };
  return { ...s, progression: { ...s.progression, skills } } as GameState;
}

describe('item 1: tournament bouts are played on the duel panel (D-608)', () => {
  it('each round begins as a played sparring session; a played round feeds the profile exactly as a resolved one reads its log', async () => {
    let s = player(await averageOn(11, -100), [{ type: 'tournamentFought' }]).state;
    const rounds = [];
    for (let k = 0; k < 3; k++) {
      const a = s.combat.active!;
      expect(a.tournament?.round).toBe(k);
      expect(a.session?.playing).toBe(true);
      expect(a.sparring).toBe('trainingSaber');
      expect(Object.values(a.meta).every((m) => m.npcId === null)).toBe(true);
      const r = player(s, [{ type: 'combatAction', action: 'resolve' }]);
      expect(r.rejected).toEqual([]);
      s = r.state;
      // The round's numbers are the shared stats function over the round's own log and session (engine/tournamentStats.ts).
      const last = s.combat.last!;
      const stats = roundStats(last.duel, last.session!, k === 2);
      if (k < 2) expect(s.padawanPath.current!.rounds[k]).toEqual(stats);
      rounds.push(stats);
      // Spar XP from the duel's own conclusion, once a round.
      expect(r.applied.filter((x) => x.event.type === 'fightResolved')).toHaveLength(1);
    }
    expect(s.padawanPath.current).toBeNull();
    expect(s.combat.active).toBeNull();
    const rec = s.padawanPath.tournaments.at(-1)!;
    expect(rec.kind).toBe('tournament');
    expect(rec.profile).toEqual(profileFromRounds(rounds));
  }, 120_000);

  it('Resolve to end mid-bout resolves the rest of that round in code, and the next round begins', async () => {
    let s = player(await averageOn(11, -100), [{ type: 'tournamentFought' }]).state;
    for (let i = 0; i < 3; i++) s = player(s, [{ type: 'combatAction', action: 'continue' }]).state;
    const played = (s.combat.active!.duel as { exchange: number }).exchange;
    expect(played).toBeGreaterThan(0);
    expect(s.combat.active!.tournament?.round).toBe(0);
    s = player(s, [{ type: 'combatAction', action: 'resolve' }]).state;
    expect(s.combat.active!.tournament?.round).toBe(1);
    const first = s.padawanPath.current!.rounds[0]!;
    expect(first.bouts).toBeGreaterThanOrEqual(1);
    // The exchanges played beat by beat before the resolve count in the round.
    expect(s.combat.last!.exchanges).toBeGreaterThanOrEqual(played);
  }, 120_000);
});

describe('item 2: stronger is chosen sooner (D-609)', () => {
  it('the chance never falls as the record or the tournament rises', async () => {
    const s = await averageOn(11, -100);
    let prev = 0;
    for (const f of [0.6, 0.8, 1, 1.3, 1.7, 2.5, 4]) {
      const o = selectionOdds(scaled(s, f), PROFILE);
      expect(o, `record x${f}`).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = o;
    }
    prev = 0;
    for (const won of [0, 1, 2, 3, 4, 5, 6]) {
      const o = selectionOdds(s, { ...PROFILE, won, margin: won / 10, ffaStood: won >= 3 });
      expect(o, `${won} bouts won`).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = o;
    }
  }, 120_000);

  it('every type keeps three masters in the field band of any lean (the band never shrinks the pool)', async () => {
    const s = await averageOn(11, -100);
    for (const lean of [0, 0.15, 0.5, 0.85, 1]) {
      const strong = scaled(s, lean === 0 ? 0.3 : lean * 4);
      expect(rollingMasters(strong, PROFILE).ranked).toHaveLength(3);
    }
  }, 120_000);

  it('Jared is chosen sooner than the Average: after the Reformation (tournament) and before it (record)', async () => {
    const avg = await averageOn(11, -100);
    const j = jaredOnDay(await jaredAt('t-jared-post', 3561), -98);
    expect(meanOdds(j, 'jp')).toBeGreaterThan(meanOdds(avg, 'ap') + 0.1);
    const avgPre = await averageOn(11, -3661);
    const jPre = jaredOnDay(await jaredAt('t-jared-pre', 0), -3659);
    expect(selectionOdds(jPre, null)).toBeGreaterThan(selectionOdds(avgPre, null) + 0.2);
  }, 300_000);
});

describe('item 3: ambition and temper (D-610)', () => {
  it('a talented Ambitious Initiate draws more unconventional masters', async () => {
    const j = jaredOnDay(await jaredAt('t-amb', 3561), -98);
    const unc = (s0: GameState): number => {
      let sum = 0;
      for (let i = 0; i < 12; i++) {
        const s = { ...s0, meta: { ...s0.meta, campaignId: `${s0.meta.campaignId}-p${i}` } };
        const r = rollingMasters(s, PROFILE).ranked;
        sum += r.reduce((a, x) => a + unconventionality(x.m), 0) / r.length;
      }
      return sum;
    };
    expect(unc(withTemperament(j, 'ambitious'))).toBeGreaterThan(unc(j));
  }, 300_000);

  it('can be chosen early by an absent master between tournaments, sent to join them by the code (escorted travel), the reason on the Rank card', async () => {
    const j = withTemperament(jaredOnDay(await jaredAt('t-early', 3561), -98), 'ambitious');
    // To the last day of a month, then the monthly check with the dice searched (the flow, not the odds).
    const eve = liveTo(j, nextMonthStart(j.clock.now.day) - 1);
    let chosen: GameState | null = null;
    for (let k = 0; k < 200 && !chosen; k++) {
      const s = liveTo({ ...eve, meta: { ...eve.meta, rngState: seedRng(`early-${k}`) } }, eve.clock.now.day + 2);
      if (s.ranks.rank === 'padawan') chosen = s;
    }
    expect(chosen).not.toBeNull();
    const s = chosen!;
    expect(s.ranks.masterId).not.toBeNull();
    expect(selectLastMasterReason(s)).toMatch(/away on a mission to .+ chose you early: too far ahead to wait another year/);
    const joining = s.padawanPath.joining!;
    if (joining.mode === 'escort') {
      const later = liveTo(s, s.clock.now.day + 2);
      expect(later.duty.mission?.type).toBe('joinMaster');
      expect(later.duty.mission?.targetWorld).toBe(joining.world);
      // The master is on the other end, not on the journey (m9-playtest3 item 1d, D-652): with the Padawan from the arrival.
      expect(later.duty.mission?.party.masterId).toBeNull();
      expect(later.npcs.byId[s.ranks.masterId!]?.whereabouts?.world).toBe(joining.world);
    } else {
      expect(joining.untilDay).toBeGreaterThan(s.clock.now.day);
    }
  }, 300_000);

  it('the master collects the Padawan at the mission\'s end when the duty state does not allow the journey', async () => {
    const j0 = withTemperament(jaredOnDay(await jaredAt('t-collect', 3561), -98), 'ambitious');
    const j = { ...j0, duty: { ...j0.duty, off: true } };
    const eve = liveTo(j, nextMonthStart(j.clock.now.day) - 1);
    let chosen: GameState | null = null;
    for (let k = 0; k < 200 && !chosen; k++) {
      const s = liveTo({ ...eve, meta: { ...eve.meta, rngState: seedRng(`collect-${k}`) } }, eve.clock.now.day + 2);
      if (s.ranks.rank === 'padawan') chosen = s;
    }
    const joining = chosen!.padawanPath.joining!;
    expect(joining.mode).toBe('collect');
    expect(liveTo(chosen!, joining.untilDay + 1).padawanPath.joining).toBeNull();
  }, 300_000);

  it('untalented Hot-headed: lower at the first tournament, above the trait-free chance after a composed year, lower after an outburst', async () => {
    const a1 = await averageOn(11, -100);
    const free1 = meanOdds(a1, 'f1');
    const hot1 = meanOdds(withTemperament(a1, 'hotHeaded'), 'h1');
    expect(hot1).toBeLessThan(free1);
    const a2 = withPriorSelections(await averageOn(12, -99), 1);
    const hot2 = withTemperament(a2, 'hotHeaded');
    const day = hot2.clock.now.day;
    const calm = { ...hot2, padawanPath: { ...hot2.padawanPath, temper: [{ day: day - 100, kind: 'calm' as const, why: 'kept calm when mocked' }, { day: day - 30, kind: 'calm' as const, why: 'walked away from a provocation' }] } };
    const angry = { ...hot2, padawanPath: { ...hot2.padawanPath, temper: [{ day: day - 60, kind: 'outburst' as const, why: 'struck a clanmate in anger' }] } };
    const free2 = meanOdds(a2, 'f2');
    expect(meanOdds(calm, 'c2')).toBeGreaterThan(free2);
    expect(meanOdds(angry, 'o2')).toBeLessThan(free2);
    // What the masters saw, in words for the Rank card.
    expect(rollingMasters(calm, PROFILE).temperNote).toBe('your restraint since last year was noticed');
    expect(rollingMasters(angry, PROFILE).temperNote).toMatch(/noted your temper/);
    // Never denial by trait alone: the worst record keeps a chance, and a talented level-headed Initiate is chosen as often as without the trait.
    expect(selectionOdds(angry, { ...PROFILE, composure: 0, pushes: 30 })).toBeGreaterThan(0.2);
    const j = withTemperament(jaredOnDay(await jaredAt('t-hot-talent', 3561), -98), 'hotHeaded');
    const winning = { ...PROFILE, won: 5, margin: 0.4 };
    const te = temperEffect(j, winning, 1, -Infinity);
    expect(te.talented).toBe(true);
    expect(te.mult).toBe(1);
    expect(selectionOdds(j, winning)).toBeGreaterThan(0.7);
    expect(TEMPER.floor).toBeGreaterThan(0);
  }, 300_000);

  it('the narrator logs a temper moment only for a track Initiate', async () => {
    const a = await averageOn(11, -100);
    const ai = (s: GameState, events: unknown[]) => engine(s, events);
    expect(ai(a, [{ type: 'temperShown', kind: 'calm', why: 'held their tongue' }]).rejected).toHaveLength(1);
    const r = ai(withTemperament(a, 'reckless'), [{ type: 'temperShown', kind: 'outburst', why: 'lashed out' }]);
    expect(r.rejected).toEqual([]);
    expect(r.state.padawanPath.temper).toHaveLength(1);
  }, 60_000);
});

describe('item 4: the Service Corps chance encounter (D-612)', () => {
  const corpsOf = async (id: string): Promise<GameState> => {
    const s = await devCharacter('initiate', 12.9, { year: -100, month: 1, day: 30 });
    return { ...s, meta: { ...s.meta, campaignId: id }, ranks: { ...s.ranks, corps: 'agricultural' } } as GameState;
  };

  it('the Corps chance is 2% a month and growth never raises it: the same months fire with or without growth', async () => {
    expect(SELECTION.corpsChance).toBe(0.02);
    const base = await corpsOf('corps-a');
    const grown = { ...base, padawanPath: { ...base.padawanPath, temper: [{ day: base.clock.now.day - 10, kind: 'calm' as const, why: 'steady' }] }, duty: { ...base.duty, record: { ...base.duty.record, standing: 20 } } } as GameState;
    const fires = (s: GameState): number[] => {
      const out: number[] = [];
      for (let k = 0; k < 150; k++) {
        const t = liveTo({ ...s, meta: { ...s.meta, rngState: seedRng(`corps-${k}`) } }, s.clock.now.day + 2);
        if (t.padawanPath.corps?.status === 'due') out.push(k);
      }
      return out;
    };
    const a = fires(base);
    expect(fires(grown)).toEqual(a);
    expect(a.length).toBeLessThan(15);
  }, 300_000);

  it('the encounter is played: the Knight chooses only when the character shows growth there', async () => {
    const s0 = engine(await corpsOf('corps-b'), [{ type: 'corpsEncounterBegun' }]).state;
    const enc = s0.padawanPath.corps!;
    expect(enc.status).toBe('due');
    expect(['guardian', 'consular', 'sentinel']).toContain(enc.knight.type);
    let steadyChosen = 0;
    for (let i = 0; i < 40; i++) {
      const si = { ...s0, meta: { ...s0.meta, rngState: seedRng(`met-${i}`) } };
      const bold = player(si, [{ type: 'corpsEncounterMet', approach: 'bold' }]).state;
      expect(bold.ranks.rank).toBe('initiate');
      expect(bold.padawanPath.corps!.status).toBe('passed');
      const steady = player(si, [{ type: 'corpsEncounterMet', approach: 'steady' }]).state;
      if (steady.ranks.rank === 'padawan') {
        steadyChosen++;
        expect(steady.ranks.corps).toBeNull();
        expect(steady.npcs.byId[steady.ranks.masterId!]!.name).toBe(enc.knight.name);
        expect(steady.padawanPath.corps!.outcome).toMatch(/growth shown/);
      }
    }
    expect(steadyChosen).toBeGreaterThan(0);
    // A temper still on record (an outburst this year) is no growth: never chosen.
    const angry = { ...s0, padawanPath: { ...s0.padawanPath, temper: [{ day: s0.clock.now.day - 20, kind: 'outburst' as const, why: 'shouted down the overseer' }] } };
    for (let i = 0; i < 20; i++) expect(player({ ...angry, meta: { ...angry.meta, rngState: seedRng(`met-${i}`) } }, [{ type: 'corpsEncounterMet', approach: 'steady' }]).state.ranks.rank).toBe('initiate');
  }, 300_000);
});

describe('item 5: before the Ruusan Reformation (D-611)', () => {
  it('3,661 BBY: no Gathering; the teaching master gives the crystal; the second trial is the build; no tournament; the masters choose on the record', async () => {
    let s = await jaredAt('t-3661', 0);
    s = liveTo(s, s.clock.now.day + Math.round(3.5 * 368));
    expect(selectTrainingAge(s)).toBeGreaterThan(10.5);
    expect(selectGathering(s)!.status).toBe('notHeld');
    expect(s.flags.set).not.toContain('gatheringDone');
    while (selectTrialBlock(s, 'initiate') !== null && selectTrainingAge(s) < 12) s = liveTo(s, s.clock.now.day + 31);
    // The first test passed (dice searched): the build begins with the master's crystal.
    let built: GameState | null = null;
    let failed: GameState | null = null;
    for (let k = 0; k < 300 && (!built || !failed); k++) {
      const r = player({ ...s, meta: { ...s.meta, rngState: seedRng(`t1-${k}`) } }, [{ type: 'trialAttempted', trial: 'initiate' }]).state;
      const g = selectGathering(r)!;
      if (g.status !== 'trialBuild') continue;
      expect(g.givenBy).toBeTruthy();
      expect(Object.values(r.npcs.byId).some((n) => n.name === g.givenBy && n.role === 'jediMaster')).toBe(true);
      expect(g.crystalId).toBe('ilum');
      expect(r.flags.set).not.toContain('initiateTrialsPassed');
      expect(player(r, [{ type: 'trialAttempted', trial: 'initiate' }]).rejected).toHaveLength(1);
      const b = player(r, [{ type: 'lightsaberDesigned', design: DESIGN() }]).state;
      if (selectGathering(b)!.status === 'built') built ??= b;
      else failed ??= b;
    }
    expect(built!.flags.set).toContain('initiateTrialsPassed');
    expect(built!.possessions.items.some((i) => i.lightsaber)).toBe(true);
    // A failed build is a failed Trials attempt with the normal retake; the crystal is kept.
    expect(selectGathering(failed!)!.status).toBe('trialFailed');
    expect(failed!.ranks.trials['initiate']!.fails).toBeGreaterThanOrEqual(1);
    expect(selectTrialBlock(failed!, 'initiate')).not.toBeNull();
    expect(selectGathering(failed!)!.crystalId).toBe('ilum');
    // No tournament: on the day the masters choose on the record.
    let t = built!;
    const target = tournamentDay(-3657);
    t = liveTo(t, target - 1);
    expect(selectTournamentOpen({ ...t, clock: { ...t.clock, now: { ...t.clock.now, day: target } } })).toBe(false);
    if (t.ranks.rank === 'initiate') {
      t = liveTo(t, target + 2);
      const rec = t.padawanPath.tournaments.find((r) => r.year === -3657)!;
      expect(rec.kind).toBe('record');
      expect(rec.profile).toBeNull();
    }
    expect(player(passed({ ...built!, clock: { ...built!.clock, now: { ...built!.clock.now, day: target } } }), [{ type: 'tournamentFought' }]).rejected).toHaveLength(1);
  }, 600_000);

  it('the formative quiz follows the era: the master\'s crystal before 1,000 BBY, the Gathering after', () => {
    const q = { track: 'jedi' as never, fromAge: 7, toAge: 12.5, origin: 'templeRaised', forceSensitive: true, atCoruscant3653: false, seed: 's', milestones: ['initiateTrialsPassed', 'gatheringDone'] };
    const pre = Array.from({ length: 40 }, (_, i) => quizPlan({ ...q, birthYear: -3669, seed: `p${i}` }).events).flat();
    const post = Array.from({ length: 40 }, (_, i) => quizPlan({ ...q, birthYear: -40, seed: `q${i}` }).events).flat();
    expect(pre).not.toContain('init.gathering');
    expect(pre).toContain('init.masterCrystal');
    expect(post).toContain('init.gathering');
    expect(post).not.toContain('init.masterCrystal');
  });

  it('22 BBY as built: the Gathering in the window, the Trials pass without a build, the tournament opens', async () => {
    let s = await jaredAt('t-22', 3639);
    for (let i = 0; i < 60 && selectGathering(s)!.status !== 'due'; i++) s = liveTo(s, s.clock.now.day + 30);
    expect(selectGathering(s)!.status).toBe('due');
    s = liveTo(player(s, [{ type: 'gatheringCaveEntered', approach: 'face' }]).state, s.clock.now.day + 1);
    while (selectTrialBlock(s, 'initiate') !== null && selectTrainingAge(s) < 12) s = liveTo(s, s.clock.now.day + 31);
    let ok: GameState | null = null;
    for (let k = 0; k < 100 && !ok; k++) {
      const r = player({ ...s, meta: { ...s.meta, rngState: seedRng(`t22-${k}`) } }, [{ type: 'trialAttempted', trial: 'initiate' }]).state;
      if (r.flags.set.includes('initiateTrialsPassed')) ok = r;
    }
    expect(selectGathering(ok!)!.status).not.toBe('trialBuild');
    const year = -22 + Math.ceil((ok!.clock.now.day - tournamentDay(-22)) / 368);
    const day = tournamentDay(year);
    const t = day >= ok!.clock.now.day ? liveTo(ok!, day) : liveTo(ok!, tournamentDay(year + 1));
    if (t.ranks.rank === 'initiate') expect(selectTournamentOpen(t)).toBe(true);
  }, 600_000);
});
