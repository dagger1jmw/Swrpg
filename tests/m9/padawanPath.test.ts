// m9-padawan-path (Jared, 29 Nov 2026; D-604 to D-607): the Gathering, the Apprentice Tournament and master selection (Jedi).
import { describe, expect, it } from 'vitest';
import { CURVED_HILT_MAKASHI, GATHERING } from '../../src/data/padawanPath.config';
import { absDayFromDate, DAYS_PER_YEAR } from '../../src/engine/calendar';
import { seedRng } from '../../src/engine/rng';
import { selectTrainingAge } from '../../src/features/character/selectors';
import { buildPlayerFighter } from '../../src/features/combat/selectors';
import { selectGathering, selectTournamentOpen } from '../../src/features/padawanPath/selectors';
import { canonSlotClosed, chooseMaster, fieldLean, initiateType, masterScore, runTournament, tournamentDay, type MasterCandidate } from '../../src/features/padawanPath/rules';
import { selectTrialBlock } from '../../src/features/ranks/selectors';
import { advanceByRoutine } from '../../src/state/advanceRoutine';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { playTurn, type Session } from '../../src/turn/pipeline';
import { devCharacter } from '../support/fightHarness';
import { deps, jared, narrative } from '../repro/_jared';

const player = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'player' });
const engine = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'engine' });
const DESIGN = (style: string) => ({ style, material: 'durasteel', length: 'standard', emitter: 'plain' });

function skipDays(s0: GameState, days: number): GameState {
  return advanceByRoutine(REGISTRY, s0, { untilAbs: (s0.clock.now.day + days) * 86_400 + 6 * 3600, reason: 'montage', jump: true }).state;
}
/** To the Gathering's day (skips resumed after every stop). */
function toGathering(s0: GameState): GameState {
  let s = s0;
  for (let i = 0; i < 400 && selectGathering(s)?.status !== 'due'; i++) s = skipDays(s, 14);
  return s;
}
/** An entrant on this year's tournament day: the Trials passed, the clock on the day. */
function onTournamentDay(s0: GameState, year: number): GameState {
  const s = engine(s0, [{ type: 'flagSet', flag: 'initiateTrialsPassed' }]).state;
  return { ...s, clock: { ...s.clock, now: { day: tournamentDay(year), second: 9 * 3600 } } };
}

describe('the Gathering (D-604)', () => {
  it('happens once, in the training-age window, before the Trials, at Ilum with a crystal of the date', async () => {
    const s = toGathering((await jared('pp-g')).state);
    const g = selectGathering(s)!;
    expect(g.status).toBe('due');
    const t = selectTrainingAge(s);
    expect(t).toBeGreaterThanOrEqual(GATHERING.window[0]);
    expect(t).toBeLessThanOrEqual(GATHERING.window[1] + 0.05);
    expect(selectTrialBlock(s, 'initiate')).not.toBeNull();
    expect(g.site).toBe('Ilum');
    expect(g.invented).toBe(true);
    const c = player(s, [{ type: 'gatheringCaveEntered', approach: 'face' }]);
    expect(c.rejected).toEqual([]);
    const after = selectGathering(c.state)!;
    expect(after.status).toBe('crystal');
    expect(after.crystalId).toBe('ilum');
    expect(['blue', 'green']).toContain(after.colour);
    expect(c.state.flags.set).toContain('gatheringDone');
    // Never again.
    expect(player(c.state, [{ type: 'gatheringCaveEntered', approach: 'face' }]).rejected.length).toBe(1);
    const later = skipDays(c.state, 60);
    expect(selectGathering(later)!.status).not.toBe('due');
  }, 120_000);

  it('the cave nudges a trait by the existing rules when the approach grows past the obstacle, never a stat or skill', async () => {
    const s = toGathering((await jared('pp-n')).state);
    const g = selectGathering(s)!;
    expect(g.obstacle).not.toBeNull();
    const skills = JSON.stringify(s.progression.skills);
    const r = player(s, [{ type: 'gatheringCaveEntered', approach: g.obstacle!.growth ?? 'face' }]);
    expect(JSON.stringify(r.state.progression.skills)).toBe(skills);
    if (g.obstacle!.traitId) expect(r.applied.some((a) => a.event.type === 'traitMoment')).toBe(true);
  }, 120_000);

  it('the build: success gives the character a lightsaber possession; a failure keeps the crystal and rebuilds on the next free day', async () => {
    const s0 = toGathering((await jared('pp-b')).state);
    const s1 = player(s0, [{ type: 'gatheringCaveEntered', approach: 'still' }]).state;
    // A failure: search the dice for one (the flow, not the odds).
    let failed: GameState | null = null;
    let built: GameState | null = null;
    for (let k = 0; k < 200 && (!failed || !built); k++) {
      const r = player({ ...s1, meta: { ...s1.meta, rngState: seedRng(`build-${k}`) } }, [{ type: 'lightsaberDesigned', design: DESIGN('curved') }]).state;
      if (selectGathering(r)!.status === 'rebuild') failed ??= r;
      else built ??= r;
    }
    expect(built).not.toBeNull();
    expect(built!.possessions.items.find((i) => i.lightsaber)?.lightsaber?.design.style).toBe('curved');
    expect(failed).not.toBeNull();
    const g = selectGathering(failed!)!;
    expect(g.crystalId).toBe('ilum');
    expect(g.rebuildDay).toBeGreaterThan(failed!.clock.now.day);
    // The day hook rebuilds on that day (retrying on the next free day if it fails again).
    let s = failed!;
    for (let i = 0; i < 20 && selectGathering(s)!.status === 'rebuild'; i++) s = skipDays(s, 7);
    expect(selectGathering(s)!.status).toBe('built');
    expect(s.possessions.items.some((i) => i.lightsaber)).toBe(true);
  }, 120_000);

  it('a curved hilt adds to Makashi in a real fight with the character\'s own lightsaber; other hilts add nothing', async () => {
    const base = await devCharacter('knight', 30);
    const mk = { ...base, character: { ...base.character, mainFormId: 'makashi' }, progression: { ...base.progression, skills: { ...base.progression.skills, makashi: { xp: 1e6, rust: 0, lastPracticedDay: null } } } } as GameState;
    const withSaber = (style: string) => engine(mk, [{ type: 'lightsaberAdded', crystalId: 'ilum', crystalName: 'Ilum crystal', colour: 'blue', design: DESIGN(style) }]).state;
    const plain = buildPlayerFighter(mk, true);
    expect(plain.skillId).toBe('makashi');
    expect(buildPlayerFighter(withSaber('curved'), true).level - plain.level).toBeCloseTo(CURVED_HILT_MAKASHI, 6);
    for (const style of ['straight', 'ridged', 'flared']) expect(buildPlayerFighter(withSaber(style), true).level).toBeCloseTo(plain.level, 6);
  }, 60_000);
});

describe('the Apprentice Tournament and the choosing (D-605, D-606)', () => {
  it('three rounds, all spars on the duel engine: two one-on-one bouts and a free-for-all', async () => {
    const s = onTournamentDay(await devCharacter('initiate', 11), -3660);
    expect(selectTournamentOpen(s)).toBe(true);
    const t = runTournament(s);
    expect(t.opponents).toHaveLength(3);
    expect(t.profile.bouts).toBeGreaterThanOrEqual(3);
    expect(t.events.every((e) => e.type === 'fightResolved' && e['stakes'] === 'spar')).toBe(true);
    const r = player(s, [{ type: 'tournamentFought' }]);
    expect(r.rejected).toEqual([]);
    expect(r.state.padawanPath.tournaments).toHaveLength(1);
    // Once a year.
    expect(player(r.state, [{ type: 'tournamentFought' }]).rejected.length).toBe(1);
  }, 60_000);

  it('the type always matches, over many seeds', async () => {
    for (const arch of ['jediGuardian', 'jediConsular', 'jediSentinel']) {
      const b = await devCharacter('initiate', 11);
      const s = onTournamentDay({ ...b, character: { ...b.character, archetype: arch } }, -3660);
      const type = initiateType(s);
      for (let i = 0; i < 40; i++) {
        const c = chooseMaster(s, null, seedRng(`type-${arch}-${i}`));
        if (c.master) expect(c.master.type).toBe(type);
      }
    }
  }, 60_000);

  it('a Force-strong, combat-effective Initiate gets a field-heavy master of the same type', async () => {
    const b = await devCharacter('initiate', 12);
    const strong = { ...b, progression: { ...b.progression, skills: { ...b.progression.skills, shiiCho: { xp: 3e5, rust: 0, lastPracticedDay: null }, forceControl: { xp: 2e5, rust: 0, lastPracticedDay: null }, forceSense: { xp: 2e5, rust: 0, lastPracticedDay: null } } } } as GameState;
    const s = onTournamentDay(strong, -3660);
    expect(fieldLean(s, { bouts: 6, won: 5, margin: 0.4, forceUses: 3, restraint: 0.8, composure: 0.7, ffaWon: 1, ffaStood: true })).toBeGreaterThan(0.6);
    let chosen = 0;
    for (let i = 0; i < 40; i++) {
      const c = chooseMaster(s, { bouts: 6, won: 5, margin: 0.4, forceUses: 3, restraint: 0.8, composure: 0.7, ffaWon: 1, ffaStood: true }, seedRng(`fh-${i}`));
      if (!c.master) continue;
      chosen++;
      expect(c.master.type).toBe(initiateType(s));
      expect(c.master.field).toBeGreaterThanOrEqual(0.6);
    }
    expect(chosen).toBeGreaterThan(10);
  }, 60_000);

  it('a hot-headed Initiate scores a patient master above an equal impatient one', async () => {
    const b = await devCharacter('initiate', 11);
    const s = { ...b, traits: { ...b.traits, held: [{ id: 'hotHeaded', since: b.clock.now.day, source: 'creation' as const }] } } as GameState;
    const m = (temperament: string): MasterCandidate => ({ name: temperament, canonId: null, npcId: null, type: 'guardian', field: 0.5, temperament, species: 'human', age: 40 });
    const patient = masterScore(s, m('patient'), null, 0.5);
    const proud = masterScore(s, m('proud'), null, 0.5);
    expect(patient.complement).toBe(true);
    expect(proud.complement).toBe(false);
    expect(patient.score).toBeGreaterThan(proud.score);
  }, 60_000);

  it('a canon master whose canon Padawan is with them at the date has no free slot', () => {
    // Wyellett trained Xerender 3,671-3,660 BBY; Ven Zallow trained Aryn Leneer 3,673-3,662.
    expect(canonSlotClosed('lore:wyellett', 3661)).toBe(true);
    expect(canonSlotClosed('lore:ven-zallow', 3661)).toBe(false);
    expect(canonSlotClosed('lore:ven-zallow', 3665)).toBe(true);
  });
});

describe('the full Jedi Initiate path: creation at 7, the Gathering, the Trials, the tournament, a named master (fixture AI)', () => {
  it('reaches Padawan with the master named and the reason on record', { timeout: 300_000 }, async () => {
    let session: Session = await jared('pp-path');
    const reply = narrative('The days pass at the Temple.');
    const { deps: d } = deps(Array.from({ length: 500 }, () => reply));
    let gathered = false;
    for (let i = 0; i < 150 && session.state.ranks.rank === 'initiate' && session.state.ranks.corps === null; i++) {
      const s = session.state;
      const g = selectGathering(s)!;
      if (g.status === 'due') {
        session = { ...session, state: player(s, [{ type: 'gatheringCaveEntered', approach: g.obstacle?.growth ?? 'face' }]).state };
        gathered = true;
        continue;
      }
      if (g.status === 'crystal') {
        session = { ...session, state: player(s, [{ type: 'lightsaberDesigned', design: DESIGN('straight') }]).state };
        continue;
      }
      if (selectTrialBlock(s, 'initiate') === null) {
        session = { ...session, state: player(s, [{ type: 'trialAttempted', trial: 'initiate' }]).state };
        continue;
      }
      if (selectTournamentOpen(s)) {
        session = { ...session, state: player(s, [{ type: 'tournamentFought' }]).state };
        continue;
      }
      session = (await playTurn(d, session, { kind: 'choice', choice: { label: 'Skip ahead', intent: { actionType: 'train' }, pacingHint: 'montage', spanDays: 31 } as never })).session;
    }
    const s = session.state;
    expect(gathered).toBe(true);
    expect(s.possessions.items.some((i) => i.lightsaber) || selectGathering(s)!.status === 'rebuild').toBe(true);
    expect(s.ranks.rank).toBe('padawan');
    const master = s.npcs.byId[s.ranks.masterId!]!;
    expect(master.factionId).toBe('jediOrder');
    const last = s.padawanPath.tournaments.at(-1)!;
    expect(last.master?.name).toBe(master.name);
    expect(last.reason).toMatch(new RegExp(`^${master.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\(`));
  });
});

describe('calibration (reported): the share chosen at each tournament, and the masters', () => {
  it('the Average and Jared', async () => {
    const out: string[] = [];
    const N = 60;
    const measure = async (label: string, make: (age: number) => Promise<GameState>, ages: number[]) => {
      let left = N;
      const types: Record<string, number> = {};
      const fields: number[] = [];
      for (const [k, age] of ages.entries()) {
        const s0 = await make(age);
        const year = absDayFromDate({ year: -3661 + Math.floor(age - ages[0]!), month: 1, day: 1 }) / DAYS_PER_YEAR;
        void year;
        let chosen = 0;
        for (let i = 0; i < N; i++) {
          const s = onTournamentDay({ ...s0, meta: { ...s0.meta, rngState: seedRng(`${label}-${age}-${i}`) } }, -3661 + k);
          const t = runTournament(s);
          const c = chooseMaster({ ...s, meta: { ...s.meta, rngState: t.rng } }, t.profile, t.rng);
          if (c.master) {
            chosen++;
            types[c.master.type] = (types[c.master.type] ?? 0) + 1;
            fields.push(c.master.field);
          }
        }
        const share = chosen / N;
        out.push(`${label} tournament ${k + 1} (training age ${age}): ${(share * 100).toFixed(0)}% chosen there, ${((left / N) * share * 100).toFixed(0)}% of all`);
        left = left * (1 - share);
      }
      out.push(`${label}: never chosen by 13 ${((left / N) * 100).toFixed(0)}%; master types ${JSON.stringify(types)}; field levels median ${fields.sort((a, b) => a - b)[Math.floor(fields.length / 2)]?.toFixed(2)}`);
    };
    await measure('the Average', (age) => devCharacter('initiate', age), [11, 12, 12.9]);
    const jaredAt = async (age: number): Promise<GameState> => {
      let s = (await jared(`cal-${age}`)).state;
      for (let i = 0; i < 400 && selectTrainingAge(s) < age; i++) s = skipDays(s, 30);
      return s;
    };
    await measure('Jared', jaredAt, [10.3, 11.3, 12.3]);
    console.info(`[padawan-path] ${out.join(' | ')}`);
    expect(out.length).toBeGreaterThan(0);
  }, 600_000);
});
