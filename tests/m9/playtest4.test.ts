// m9-playtest4 (Jared, 30 Nov 2026; Fable's live run of 1 Dec on 2c3e365): fixes from the third live play-through. Item 1: the master's
// whereabouts and who is with the character (D-656); item 2: the meeting told (D-657); item 3: the rites' facts (D-658); item 4: the
// narration checker's counts and spans (D-659); item 5: the Trials' text (D-660); item 6: Gemini 503s (D-661); item 7: an ignored
// event (D-662); item 8: small fixes (D-663); item 9: NPC sex and pronouns (D-664).
import { describe, expect, it } from 'vitest';
import { CANON_NPCS } from '../../src/data/canonNpcs';
import { CANON_SEX, CANON_SEX_UNSETTLED, GIVEN_NAME_SEX, givenName, MASTER_NAMES_BY_SEX, TIE_NAMES_BY_SEX } from '../../src/data/npcSex';
import { OVERLOAD_RETRY } from '../../src/ai/models.config';
import { createModelRouter } from '../../src/ai/fallback';
import { selectCompanionIds, selectNpcAway } from '../../src/features/duty/home';
import { selectPresentNpcIds } from '../../src/features/pacing/selectors';
import { masterEvents, teachingMaster, type MasterCandidate } from '../../src/features/padawanPath/rules';
import { bareName, selectMasterMeeting, selectMasterStatusLine } from '../../src/features/padawanPath/selectors';
import { migrateNpcsSex, type NpcsSlice } from '../../src/features/npcs/npcs';
import { npcSexOf, seededSex } from '../../src/features/npcs/sex';
import { selectNpcPronouns } from '../../src/features/npcs/selectors';
import { significantContent } from '../../src/features/world/eventContent';
import { tieName } from '../../src/features/traits';
import { checkNarration, settleNarration } from '../../src/turn/narrationCheck';
import { engineOrdered } from '../../src/turn/pipeline';
import { applyEvents } from '../../src/state/applyEvents';
import { REGISTRY } from '../../src/state/registry';
import type { GameState } from '../../src/state/gameState';
import { devCharacter } from '../support/fightHarness';

const engine = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'engine' });
const ai = (s: GameState, events: unknown[]) => applyEvents(REGISTRY, s, events as never, { source: 'ai' });
const oran: MasterCandidate = { name: 'Master Celis Oran', canonId: null, npcId: null, type: 'guardian', field: 0.6, temperament: 'patient', species: 'human', age: 50 };

/**
 * The playtest's setting: an Initiate of 10 at the Temple in 3,658 BBY; the teaching master (Rhyne) gave the crystal and was in the
 * scene; then Oran chooses on the record. Returns the state just after the choosing.
 */
async function chosenAtTemple(): Promise<GameState> {
  let s = await devCharacter('initiate', 10, { year: -3658, month: 6, day: 15 });
  s = engine(s, [{ type: 'npcIntroduced', name: 'Master Taddeus Rhyne', species: 'human', faction: 'jediOrder', role: 'jediMaster', ageApprox: 60, description: "the clan's teaching Jedi Master, who gives the Initiates their crystals for the second trial" }]).state;
  const rhyne = Object.values(s.npcs.byId).find((n) => n.name === 'Master Taddeus Rhyne')!.id;
  s = ai(s, [{ type: 'sceneUpdated', moodTags: [], presentNpcRefs: [rhyne] }]).state;
  s = engine(s, masterEvents(oran, 'Fable', 'chose {who} from the clan on the record')).state;
  return s;
}
const idOf = (s: GameState, name: string): string => Object.values(s.npcs.byId).find((n) => n.name === name)!.id;
const toBalmorra = (s: GameState): GameState => engine(s, [{ type: 'locationIntroduced', name: 'Balmorra', kind: 'planet', region: 'Colonies', description: 'a war-torn factory world', moveHere: true }]).state;

describe('item 1: the master travels with the Padawan; nobody else comes along (D-656)', () => {
  it('a normal pick records the master with the Padawan; at Balmorra the master is with you, the Temple\'s teaching master is not', async () => {
    const s = await chosenAtTemple();
    const o = idOf(s, 'Master Celis Oran');
    const r = idOf(s, 'Master Taddeus Rhyne');
    expect(s.ranks.masterId).toBe(o);
    expect(s.npcs.byId[o]!.whereabouts).toBeUndefined();
    expect(s.npcs.byId[o]!.lastLocationId).toBe(s.locations.currentId);
    expect(selectCompanionIds(s)).toEqual([o]);
    const b = toBalmorra(s);
    // "With:" and the narrator's Present line: the master, never Rhyne carried over from the last scene.
    expect(selectPresentNpcIds(b)).toContain(o);
    expect(selectPresentNpcIds(b)).not.toContain(r);
    expect(selectNpcAway(b, r)).toBe(true);
    // The narrator listing Rhyne present on Balmorra is dropped, and Rhyne is not marked seen there.
    const after = ai(b, [{ type: 'sceneUpdated', moodTags: [], presentNpcRefs: [r] }]);
    expect(after.state.pacing.scene.presentNpcIds).toEqual([o]);
    expect(after.state.npcs.byId[r]!.lastLocationId).toBe(s.npcs.byId[r]!.lastLocationId);
    expect(after.state.npcs.byId[o]!.lastLocationId).toBe(b.locations.currentId);
    expect(after.applied.flatMap((a) => a.notes).join(' ')).toMatch(/Taddeus Rhyne is elsewhere by the code's record/);
  }, 120_000);
});

describe('item 2: the meeting is told (D-657)', () => {
  const plain = { combat: null, applied: [], jump: null } as never;
  const m = { name: 'Master Celis Oran', possessive: 'his' };
  it('naming the master is not enough; the taking stated or said is', () => {
    expect(checkNarration('Master Celis Oran watches you. "No time for wasted breath," he says.', plain, false, { player: [], masterMeeting: m }).map((i) => i.kind)).toContain('masterNotTold');
    expect(checkNarration('Master Celis Oran has taken you as his Padawan.', plain, false, { player: [], masterMeeting: m })).toEqual([]);
    expect(checkNarration('"From today you are my Padawan," Master Oran says.', plain, false, { player: [], masterMeeting: m })).toEqual([]);
  });
  it('still missing after the retry: one short code sentence is appended, nothing else cut', () => {
    const text = 'Master Celis Oran watches you. "No time for wasted breath," he says.';
    const issues = checkNarration(text, plain, false, { player: [], masterMeeting: m });
    const out = settleNarration(text, plain, issues, () => [], m).narrative;
    expect(out).toBe(`${text}\n\nMaster Celis Oran has taken you as his Padawan.`);
  });
  it('THE MASTER line gives the master\'s pronoun and who chooses', async () => {
    const s = await chosenAtTemple();
    const line = selectMasterMeeting(s)!.line;
    expect(line).toMatch(/Master Celis Oran \(he\/him\) has taken you as his Padawan\. Tell this meeting first/);
    expect(line).toMatch(/the Council never chooses or assigns one/);
  }, 120_000);
});

describe('item 3: the rites as the code ran them (D-658)', () => {
  const plain = { combat: null, applied: [], jump: null } as never;
  const rites = { selection: true, crystalGiver: 'Master Taddeus Rhyne', crystalSite: 'Ilum' };
  it('a crystal trek the code never ran, and the Council choosing, are caught', () => {
    expect(checkNarration('Over the seven days following your return from Ilum, you meditated.', plain, false, { player: [], rites }).map((i) => i.kind)).toContain('riteWrong');
    expect(checkNarration('Master Oran stepped from the gathered Council members and named you his Padawan.', plain, false, { player: [], rites }).map((i) => i.kind)).toContain('riteWrong');
    expect(checkNarration('Master Rhyne pressed the crystal into your palm in the quiet hall.', plain, false, { player: [], rites })).toEqual([]);
  });
});

describe('item 4: the checker reads training and rest days, vague spans and the engine\'s own posting (D-659)', () => {
  const skip = (days: number, training: number, rest: number) => ({ combat: null, applied: [], jump: { level: 'timeSkip', report: { daysCompleted: days, trainingDays: training, restDays: rest } } }) as never;
  // The playtest's seven flagged sentences, each matching its skip card.
  const cases: [string, ReturnType<typeof skip>][] = [
    ['You give six full days to rigorous training, pausing for a day of rest.', skip(7, 6, 1)],
    ['Through eighty-three days of grueling forms, you push on.', skip(97, 83, 14)],
    ['Seventy-nine grueling training days and fourteen days of recovery pass.', skip(93, 79, 14)],
    ['Ninety-five rigorous training days and sixteen days of quiet recovery go by.', skip(111, 95, 16)],
    ['Ten grueling training days and two days of rest pass.', skip(12, 10, 2)],
    ['Over months of focused effort, your forms sharpen.', skip(438, 380, 58)],
  ];
  it.each(cases)('"%s" is not flagged', (text, draft) => {
    expect(checkNarration(text, draft, false)).toEqual([]);
  });
  it('the engine\'s own posting is never an offer, and a wrong count is still caught', () => {
    const d = skip(18, 14, 4);
    const posted = 'Fourteen days later, you are posted to the Balmorra front.';
    expect(checkNarration(posted, d, false, { player: [], mission: { engineOrder: true } })).toEqual([]);
    expect(checkNarration(posted, d, false, { player: [], mission: {} }).map((i) => i.kind)).toContain('missionOffered');
    expect(checkNarration('Seventy-one days of drills went by.', skip(12, 10, 2), false).map((i) => i.kind)).toContain('dayCountWrong');
    expect(checkNarration('For a few weeks you drilled.', skip(1, 1, 0), false).map((i) => i.kind)).toContain('spanWrong');
  });
  it('engineOrdered: a new posting during the turn', async () => {
    const s = await devCharacter('padawan', 16, { year: -3658, month: 6, day: 15 });
    const posted = { ...s, duty: { ...s.duty, posting: { front: 'the Balmorra front', base: { name: 'Balmorra forward base', planet: 'Balmorra' } } } } as unknown as GameState;
    expect(engineOrdered(s, posted)).toBe(true);
    expect(engineOrdered(s, s)).toBe(false);
  }, 120_000);
});

describe('item 6: Gemini 503s (D-661)', () => {
  it('a busy reply is retried twice on the same model, then the other available model, even from another call type\'s list', () => {
    expect(OVERLOAD_RETRY.busyRetries).toBe(2);
    let quota = {};
    const router = createModelRouter({ getLists: () => ({ intent: ['gemini-3.5-flash-lite'], narrative: ['gemini-3.8-flash', 'gemini-3.5-flash-lite'] }), getLimits: () => ({}), getUsage: () => ({ days: {}, recent: [] }), getQuota: () => quota, setQuota: (q) => (quota = q), now: () => 0 });
    expect(router.next!('intent', 'gemini-3.5-flash-lite')).toBe('gemini-3.8-flash');
  });
});

describe('item 7: an event the character does not engage passes them by (D-662)', () => {
  it('trouble nearby wounds nobody unless the code\'s draw puts the character in it, and then the stop line says so', async () => {
    const s = await devCharacter('initiate', 10, { year: -3658, month: 6, day: 15 });
    // The share is off until Jared sets it (TROUBLE_HIT_SHARE 0): nothing hits. At a share of 0.25 the hits say so.
    expect(Array.from({ length: 100 }, (_, k) => significantContent(s, 'trouble', s.clock.now.day + k, { summary: '', refs: [] })).some((c) => c.hazard)).toBe(false);
    const out = Array.from({ length: 200 }, (_, k) => significantContent(s, 'trouble', s.clock.now.day + k, { summary: '', refs: [] }, 0.25));
    const hits = out.filter((c) => c.hazard);
    expect(hits.length).toBeGreaterThan(0);
    for (const c of hits) expect(c.summary).toMatch(/^You're caught in /);
    for (const c of out.filter((x) => !x.hazard)) expect(c.summary).toMatch(/^Trouble breaks out nearby: .+; it touches you only if you step in$/);
  }, 120_000);
});

describe('item 8: small fixes (D-663)', () => {
  it('"Your master, Celis Oran"', () => {
    expect(bareName('Master Celis Oran')).toBe('Celis Oran');
    expect(bareName('Knight Dorrin Hale')).toBe('Dorrin Hale');
  });
  it('a re-introduction keyed with the NPC\'s own id is not "invalid temp key"', async () => {
    const s = await chosenAtTemple();
    const o = idOf(s, 'Master Celis Oran');
    const r = ai(s, [{ type: 'npcIntroduced', key: o, name: 'Master Celis Oran', species: 'human', faction: 'Jedi Order', role: 'Jedi Master', description: 'your new master' }]);
    expect(r.rejected.map((x) => x.reason).join(' ')).not.toMatch(/invalid temp key/);
    expect(Object.values(r.state.npcs.byId).filter((n) => n.name === 'Master Celis Oran')).toHaveLength(1);
  }, 120_000);
  it('the visitor\'s news is named, never "news of the galaxy, heard in the Temple halls"', async () => {
    const s = await devCharacter('initiate', 10, { year: -3658, month: 6, day: 15 });
    for (let k = 0; k < 60; k++) expect(significantContent(s, 'visitor', s.clock.now.day + k, { summary: 'A visitor arrives with urgent news', refs: [] }).summary).not.toMatch(/news of the galaxy, heard in the Temple halls/);
  }, 120_000);
});

describe('item 9: NPC sex and pronouns (D-664)', () => {
  it('every canon figure on the roster has its sex from the lore, or is listed as unsettled', () => {
    const ids = [...new Set(CANON_NPCS.map((n) => n.canonId))];
    const missing = ids.filter((id) => !CANON_SEX[id] && !CANON_SEX_UNSETTLED.includes(id));
    expect(missing).toEqual([]);
    expect(CANON_SEX['lore:satele-shan']!.sex).toBe('female');
    expect(CANON_SEX['lore:darth-malgus']!.sex).toBe('male');
    expect(CANON_SEX['lore:syo-bakarn']!.sex).toBe('male');
    expect(npcSexOf({ id: 'npc:satele', name: 'Satele', speciesId: 'human', canonId: 'lore:satele-shan' })).toBe('female');
    expect(npcSexOf({ id: 'npc:t7', name: 'T7-O1', speciesId: 'droid', canonId: 'lore:t7-o1' })).toBe('none');
  });
  it('generated NPCs split about 50/50 over many seeds, each name from the matching pool', () => {
    const names = Array.from({ length: 1000 }, (_, k) => tieName(`seed-${k}`, []));
    const male = names.filter((n) => GIVEN_NAME_SEX.get(givenName(n)) === 'male').length;
    expect(male / names.length).toBeGreaterThan(0.45);
    expect(male / names.length).toBeLessThan(0.55);
    names.forEach((n, k) => expect(GIVEN_NAME_SEX.get(givenName(n))).toBe(seededSex(`tie:seed-${k}`)));
    for (let k = 0; k < 50; k++) {
      const s = { meta: { campaignId: `c-${k}` }, npcs: { byId: {} } } as unknown as GameState;
      expect(MASTER_NAMES_BY_SEX[seededSex(`c-${k}:teacher`)]).toContain(teachingMaster(s).name);
    }
    // Every pooled given name marks one sex only.
    for (const sex of ['male', 'female'] as const) for (const n of TIE_NAMES_BY_SEX[sex]) expect(GIVEN_NAME_SEX.get(givenName(n))).toBe(sex);
  });
  it('an old save\'s generated NPC gets the sex its name implies, the same on every load', () => {
    const npc = (id: string, name: string, description = '') => ({ id, name, speciesId: 'human', canonId: null, description, aliases: [] });
    const old = { byId: { 'npc:kessa-marr': npc('npc:kessa-marr', 'Kessa Marr'), 'npc:celis-oran': npc('npc:celis-oran', 'Master Celis Oran'), 'npc:zorbo-quill': npc('npc:zorbo-quill', 'Zorbo Quill') } } as unknown as NpcsSlice;
    const once = migrateNpcsSex(old);
    expect(once.byId['npc:kessa-marr']!.sex).toBe('female');
    expect(once.byId['npc:celis-oran']!.sex).toBe('male');
    expect(once.byId['npc:zorbo-quill']!.sex).toBe(seededSex('npc:zorbo-quill'));
    expect(migrateNpcsSex(old)).toEqual(once);
  });
  it('the NPC keeps its sex: introduced, People\'s pronouns and the Rank card follow it', async () => {
    const s = await chosenAtTemple();
    const o = idOf(s, 'Master Celis Oran');
    expect(s.npcs.byId[o]!.sex).toBe('male');
    expect(selectNpcPronouns(s, o).possessive).toBe('his');
    // The narrator's word stands where the name's pool does not mark one.
    const r = engine(s, [{ type: 'npcIntroduced', name: 'Quorra Vel', sex: 'woman', species: 'human', role: 'civilian', description: 'a dock worker' }]);
    expect(r.state.npcs.byId[idOf(r.state, 'Quorra Vel')]!.sex).toBe('female');
    expect(selectMasterStatusLine(s) ?? '').not.toMatch(/Your master Master/);
  }, 120_000);
});
