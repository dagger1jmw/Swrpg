// m9-playtest3 (Jared, 30 Nov 2026): fixes from the second live play-through. Item 1: a new master's whereabouts, the meeting and the
// settling-in (D-652); item 2: the Trials' scenes (D-653); item 3: the narration checker's number words and the code's summons
// (D-654); items 4 and 5: reading takes minutes, a finished fight's buttons, the header date, the skip's name, "the character" (D-655).
import { describe, expect, it } from 'vitest';
import { SETTLING_IN } from '../../src/data/padawanPath.config';
import { absDayFromDate } from '../../src/engine/calendar';
import { nextFloat, seedRng } from '../../src/engine/rng';
import { selectAtHome, selectHomeBase, selectMasterPresent, selectNpcHere } from '../../src/features/duty/home';
import { padawanPathFeature } from '../../src/features/padawanPath';
import { earlyChoice, masterEvents, tournamentDay } from '../../src/features/padawanPath/rules';
import { selectTrialBlock } from '../../src/features/ranks/selectors';
import { trialRollLine } from '../../src/features/ranks/rules';
import { CRYSTALS } from '../../src/data/crystals';
import { checkNarration, hintsAtMission, numberFromWords } from '../../src/turn/narrationCheck';
import { prepareTurn, usesUnbuiltBlade } from '../../src/turn/pipeline';
import { readsHandedText } from '../../src/turn/resolve';
import { finishedFightButtonsShown } from '../../src/ui/duelPanel';
import { PROMPTS } from '../../src/ai/prompts';
import { deps } from '../repro/_jared';
import { selectAfterTrialsLine, selectMasterMeeting, selectMasterStatusLine } from '../../src/features/padawanPath/selectors';
import { selectSettlingIn, settledDay } from '../../src/features/padawanPath/settling';
import { REGISTRY } from '../../src/state/registry';
import type { GameState } from '../../src/state/gameState';
import { intentSchema } from '../../src/ai/schemas/intent';
import { resolveTurn } from '../../src/turn/resolve';
import { missionChoices } from '../../src/turn/missionTurn';
import { runDevCommand } from '../../src/turn/devCommands';
import { engine, jaredAt, jaredOnDay, liveTo, nextMonthStart, passed, player, withTemperament } from '../support/padawan';

const travel = (world: string) => intentSchema.parse({ actionType: 'travel', targets: [], references: [], unknownNames: [world] });
const master = (s: GameState) => s.npcs.byId[s.ranks.masterId!]!;
const prompt = (s: GameState): string => padawanPathFeature.promptSection!(s) ?? '';

/** A seed whose first draw passes the monthly early-selection gate (8%). */
function gateSeed(): string {
  for (let k = 0; ; k++) if (nextFloat(seedRng(`gate-${k}`))[0] < 0.08) return `gate-${k}`;
}

describe('item 1: early selection by an absent master (D-652)', () => {
  it('a master on Alderaan in a war year: sent to join, the meeting on arrival, the master\'s mission, then settling in before the next', async () => {
    // Jared's playtest: the Initiate Trials passed in month 2 of 3,658 BBY (the Great Galactic War, a total war), an Ambitious talent.
    const t0 = withTemperament(passed(liveTo(await jaredAt('t-p3-early', 0), absDayFromDate({ year: -3658, month: 2, day: 20 }))), 'ambitious');
    const monthStart = nextMonthStart(t0.clock.now.day);
    const eve0 = liveTo(t0, monthStart - 1);
    // A campaign whose early master is on Alderaan with time for the journey (the world is drawn from the campaign; the flow, not the odds).
    const gate = seedRng(gateSeed());
    let eve: GameState | null = null;
    for (let c = 0; c < 400 && !eve; c++) {
      const s = { ...eve0, meta: { ...eve0.meta, campaignId: `p3-${c}` } };
      const e = earlyChoice({ ...s, clock: { ...s.clock, now: { ...s.clock.now, day: monthStart } } }, gate, -3658 * 100 + 3);
      if (e && e.master.away === 'Alderaan' && e.daysLeft >= 30) eve = s;
    }
    expect(eve).not.toBeNull();
    let chosen: GameState | null = null;
    for (let k = 0; k < 200 && !chosen; k++) {
      const s = liveTo({ ...eve!, meta: { ...eve!.meta, rngState: seedRng(`p3e-${k}`) } }, monthStart + 1);
      if (s.ranks.rank === 'padawan') chosen = s;
    }
    let s = chosen!;
    expect(s.padawanPath.joining).toMatchObject({ world: 'Alderaan', mode: 'escort' });
    // The master's location is real state: on Alderaan, not with the Padawan; People shows it; no posting runs on top.
    expect(master(s).whereabouts?.world).toBe('Alderaan');
    expect(master(s).lastLocationId).toBeNull();
    expect(selectMasterPresent(s)).toBe(false);
    expect(selectMasterMeeting(s)).toBeNull();
    expect(selectSettlingIn(s)).toMatch(/is away/);
    expect(selectMasterStatusLine(s)).toMatch(/sent, escorted, to join (?:him|her) there/);
    expect(prompt(s)).toMatch(/THE ABSENT MASTER .*not with you; you have not met yet/);
    // The code sends the journey (no posting): the master is not on it; the choice is the journey's.
    s = liveTo(s, s.clock.now.day + 2);
    expect(s.duty.posting).toBeNull();
    expect(s.duty.mission?.type).toBe('joinMaster');
    expect(s.duty.mission?.targetWorld).toBe('Alderaan');
    expect(s.duty.mission?.party.masterId).toBeNull();
    expect(missionChoices(s)[0]!.label).toMatch(/Alderaan/);
    // Arrival: the master is here, the meeting is the code's scene, and the journey is the master's own mission with the master.
    const r = resolveTurn(REGISTRY, s, travel('Alderaan'));
    s = r.state;
    const m = s.duty.mission!;
    expect(m.type).toBe(chosen!.padawanPath.joining!.missionType);
    expect(m.phase).toBe('onSite');
    expect(m.party.masterId).toBe(s.ranks.masterId);
    expect(m.stages[0]!.status).toBe('done');
    expect(master(s).whereabouts).toBeUndefined();
    expect(selectMasterPresent(s)).toBe(true);
    expect(selectMasterMeeting(s)?.line).toMatch(/has taken you as (?:his|her) Padawan\. Tell this meeting first, before anything else/);
    expect(prompt(s)).toMatch(/THE MASTER \(the code's scene; tell it first/);
    expect(s.duty.posting).toBeNull();
    // The meeting told; the remaining stages done at the master's side; no chain on top; home to base.
    s = engine(s, [{ type: 'masterMeetingTold', npcRef: s.ranks.masterId }]).state;
    for (let i = 0; i < 12 && s.duty.mission?.outcome === null; i++) s = engine(s, [{ type: 'missionStageResolved', success: true, why: 'test' }]).state;
    expect(s.duty.mission?.outcome).toBe('success');
    const homePlanet = selectHomeBase(s)!.planet!;
    s = resolveTurn(REGISTRY, s, travel(homePlanet)).state;
    expect(s.duty.status).toBe('home');
    expect(s.duty.record.chains).toBe(0);
    // The settling-in counts from the mission's end: no mission or posting before it has run, then the war's posting.
    s = liveTo(s, s.clock.now.day + 1);
    const settled = settledDay(s.padawanPath.bond!)!;
    expect(settled).toBeGreaterThanOrEqual(s.duty.history.at(-1)!.endDay + SETTLING_IN.days);
    const before = liveTo(s, settled - 1);
    expect(before.duty.posting).toBeNull();
    expect(before.duty.status).toBe('home');
    expect(before.duty.history).toHaveLength(s.duty.history.length);
    expect(selectSettlingIn(before)).toMatch(/settling in/);
    const after = liveTo(before, settled + 3);
    expect(after.duty.posting !== null || after.duty.history.length > s.duty.history.length || after.duty.status === 'mission').toBe(true);
  }, 600_000);

  it('a normal pick at the Temple: the meeting at once, about two weeks of training at the master\'s side, then the first mission', async () => {
    // At the Temple of the year (the shifted start stands elsewhere; the dev command moves a test character home).
    const j = jaredOnDay(await jaredAt('t-p3-temple', 3561), -98);
    const day0 = runDevCommand(REGISTRY, { ...j, character: { ...j.character, testCharacter: true } }, '/home').state;
    expect(selectAtHome(day0)).toBe(true);
    let s: GameState | null = null;
    for (let k = 0; k < 20 && !s; k++) {
      const r = player({ ...day0, meta: { ...day0.meta, rngState: seedRng(`p3t-${k}`) } }, [{ type: 'tournamentFought', resolve: true }]);
      if (r.state.ranks.rank === 'padawan') s = r.state;
    }
    expect(s).not.toBeNull();
    const chosenDay = s!.clock.now.day;
    expect(s!.padawanPath.bond).toMatchObject({ metDay: chosenDay, settleFrom: chosenDay, joinMission: false });
    expect(selectNpcHere(s!, master(s!))).toBe(true);
    expect(selectMasterMeeting(s!)?.name).toBe(master(s!).name);
    expect(selectSettlingIn(s!)).toMatch(/settling in: training at .+'s side until/);
    const before = liveTo(s!, chosenDay + SETTLING_IN.days - 1);
    expect(before.duty.status).toBe('home');
    expect(before.duty.history).toHaveLength(0);
    expect(before.duty.mission).toBeNull();
    // After the settling-in the daily roll runs as before (peace: a Padawan with a Master, median 42 days).
    const later = liveTo(before, chosenDay + SETTLING_IN.days + 200);
    const first = later.duty.history[0]?.startDay ?? later.duty.mission?.assignedDay;
    expect(first).toBeDefined();
    expect(first!).toBeGreaterThanOrEqual(chosenDay + SETTLING_IN.days);
  }, 600_000);
});

describe('item 2: the Trials\' scenes (D-653)', () => {
  it('before the Ruusan Reformation the first test is its own scene: the check by name and level, what comes next, the crystal\'s real name and source', async () => {
    const s0 = liveTo(await jaredAt('t-p3-trials', 0), tournamentDay(-3659) - 30);
    expect(selectTrialBlock(s0, 'initiate')).toBeNull();
    let r: ReturnType<typeof resolveTurn> | null = null;
    for (let k = 0; k < 40 && !r; k++) {
      const x = resolveTurn(REGISTRY, { ...s0, meta: { ...s0.meta, rngState: seedRng(`p3t2-${k}`) } }, null, { scene: { events: [{ type: 'trialAttempted', trial: 'initiate' }], minutes: 90 } });
      if (x.state.padawanPath.gathering.status === 'trialBuild') r = x;
    }
    expect(r).not.toBeNull();
    const line = r!.draft.scene!.line;
    expect(line).toMatch(/the first test passed \(Shii-Cho \d+: rolled \d+\.\d against \d+\.\d, pass; Forms II-VI at 18\+/);
    expect(line).toMatch(/This scene is the first test only\. Next comes the second test, the lightsaber build, .*the lightsaber is not built yet/);
    expect(line).not.toMatch(/shiiCho|flag set/i);
    const g = r!.state.padawanPath.gathering;
    const origin = CRYSTALS.find((c) => c.id === g.crystalId)!.origin;
    // One "crystal" and one pair of brackets (m9-playtest4 item 5, D-660).
    const shown = origin.replace(/\s*\(([^)]*)\)/g, ', $1');
    expect(line).toContain(shown);
    expect(prompt(r!.state)).toContain(`THE CRYSTAL (the code's; name it exactly so): the ${g.crystalName!.replace(/\s+crystals?$/i, '')} crystal (${shown})`);
    expect(prompt(r!.state)).toMatch(/Not built yet: no lightsaber exists until the build passes/);
    // The narrator's choice to use the unbuilt blade is dropped; once built it is not.
    expect(usesUnbuiltBlade(r!.state, 'Test the new blade in the sparring ring')).toBe(true);
    expect(usesUnbuiltBlade(r!.state, 'Spar with a training saber')).toBe(false);
    expect(usesUnbuiltBlade({ ...r!.state, padawanPath: { ...r!.state.padawanPath, gathering: { ...g, status: 'built' } } }, 'Test the new blade in the sparring ring')).toBe(false);
  }, 600_000);

  it('a passed attempt shows no "flag set" line to the player; after passing the Rank card says what comes next', async () => {
    const s0 = liveTo(await jaredAt('t-p3-flag', 3561), tournamentDay(-98) - 30);
    let r: ReturnType<typeof resolveTurn> | null = null;
    for (let k = 0; k < 40 && !r; k++) {
      const x = resolveTurn(REGISTRY, { ...s0, meta: { ...s0.meta, rngState: seedRng(`p3f-${k}`) } }, null, { scene: { events: [{ type: 'trialAttempted', trial: 'initiate' }], minutes: 90 } });
      if (x.state.flags.set.includes('initiateTrialsPassed')) r = x;
    }
    expect(r).not.toBeNull();
    expect(r!.draft.notices.join(' ')).toMatch(/The Initiate Trials: PASSED \(Shii-Cho \d+: rolled/);
    expect(r!.draft.notices.join(' ')).not.toMatch(/flag set/i);
    expect(r!.draft.scene!.line).not.toMatch(/flag set/i);
    // The flag's note stays in the engine log.
    expect(r!.draft.applied.flatMap((a) => a.notes).join(' ')).toMatch(/flag set: initiateTrialsPassed/);
    expect(selectAfterTrialsLine(r!.state)).toMatch(/^The Initiate Trials are passed\. Next, the masters choose their Padawans: at the Apprentice Tournament on .+; you may be chosen at any time\.$/);
  }, 600_000);

  it('the check reads the real level: the roll (d20 + level / 10 + the readiness bonus) is not a scaled level', () => {
    const line = trialRollLine({ d20: 7, natural: null, naturalBonus: 0, effectiveLevel: 35, levelBonus: 3.5, modifiers: [{ source: 'readiness', value: 2.9 }], total: 13.4, skill: 'shiiCho', dc: 7.4, success: true });
    expect(line).toBe('Shii-Cho 35: rolled 13.4 against 7.4, pass');
  });
});

describe('item 3: the narration checker\'s false positives (D-654)', () => {
  const skip = (days: number) => ({ combat: null, applied: [], jump: { level: 'timeSkip', report: { daysCompleted: days } } }) as never;
  it('day counts in words are read: "a hundred and ten days" for 110, "seventy-one days" for 71', () => {
    expect(checkNarration('A hundred and ten days passed in the training halls.', skip(110), false).map((i) => i.kind)).not.toContain('dayCountWrong');
    expect(checkNarration('Seventy-one days of drills went by.', skip(71), false).map((i) => i.kind)).not.toContain('dayCountWrong');
    expect(checkNarration('Seventy-one days of drills went by.', skip(12), false).map((i) => i.kind)).toContain('dayCountWrong');
    expect(numberFromWords('two hundred five')).toBe(205);
    expect(numberFromWords('a hundred and ten')).toBe(110);
  });
  it('"a month" and "a few weeks" are ranges', () => {
    expect(checkNarration('Over the past month you drilled.', skip(31), false).map((i) => i.kind)).not.toContain('spanWrong');
    expect(checkNarration('For a few weeks you drilled.', skip(30), false).map((i) => i.kind)).not.toContain('spanWrong');
    expect(checkNarration('For a few weeks you drilled.', skip(1), false).map((i) => i.kind)).toContain('spanWrong');
  });
  it('a summons to the Initiate Trials is not a mission offer', () => {
    const sentence = 'Master Lorn summons you to the quiet upper chamber for the Initiate Trials.';
    expect(hintsAtMission(sentence, { noMissions: true })).toBe(false);
    expect(hintsAtMission(sentence, {})).toBe(false);
    expect(hintsAtMission('Master Lorn summons you to the hangar; a ship waits.', { noMissions: true })).toBe(true);
    const draft = { combat: null, applied: [], jump: null } as never;
    expect(checkNarration(sentence, draft, false, { player: [], mission: { noMissions: true } } as never).map((i) => i.kind)).not.toContain('missionOffered');
  });
});

describe('items 4 and 5: reading, a finished fight\'s buttons, the skip\'s name (D-655)', () => {
  it('reading a datapad is minutes and no training even when the intent call named a study activity and an hour', async () => {
    const s = await jaredAt('t-p3-read', 0);
    const intent = { actionType: 'study', skillId: 'intelligence', targets: [], references: [], unknownNames: [], activity: { activityId: 'academicStudy' }, requestedSpan: { amount: 1, unit: 'hours' } } as never;
    const r = resolveTurn(REGISTRY, s, intent, { text: 'Read the datapad Master Lorn handed you' });
    expect(r.draft.training).toBeNull();
    expect(r.draft.timeAdvanced?.seconds).toBe(600);
    expect(readsHandedText(intent, 'Study the datapad for two hours in the Archives')).toBe(false);
  });
  it('a finished fight\'s buttons show only on the turn after it ended, and not once its summary is closed', () => {
    const last = { id: 'fight-1', endedTurn: 7 };
    const at = (turn: number) => ({ meta: { turn } }) as never;
    expect(finishedFightButtonsShown(at(8), last, null)).toBe(true);
    expect(finishedFightButtonsShown(at(8), last, 'fight-1')).toBe(false);
    expect(finishedFightButtonsShown(at(9), last, null)).toBe(false);
  });
  it('"Skip until the Trials open" carries its words, never the cap\'s length', async () => {
    const session = { state: await jaredAt('t-p3-until', 0), history: [], campaign: { campaignId: 't-p3-until', branchId: 'b1' } } as never;
    const { deps: d } = deps([]);
    const p = await prepareTurn(d, session, { kind: 'action', label: 'Skip until the Trials open', intent: { actionType: 'train', targets: [], references: [], unknownNames: [], requestedPacing: 'montage', requestedSpan: { amount: 20, unit: 'days' } } });
    expect(p.resolution.draft.jump?.report.until).toBe('until the Trials open');
  });
  it('the chapter summary names the player character; a master\'s People note names them too', () => {
    expect(PROMPTS.chapterSummary).toMatch(/never "the character"/);
    const ev = masterEvents({ name: 'Master Orla Venn', canonId: null, npcId: null, type: 'guardian', field: 0.7, temperament: null, species: 'human', age: 40 }, 'Fable', 'chose {who} early, from a mission on Alderaan');
    expect(String(ev[0]!['description'])).toMatch(/who chose Fable early/);
  });
});
