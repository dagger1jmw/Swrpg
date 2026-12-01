// B7 (REPRO, expected to FAIL on 8cda5ba).
// (a) "The character is summoned" stops a skip and the summons can never be answered. Root cause: two engine rules that cancel
//     each other. The world roll (src/data/worldEvents.config.ts:35, kind 'summons', paths jedi/sith, NO rank filter, no
//     content: who, why, where) stops the skip (src/features/world/index.ts:321-325) and the narrator is told "Interrupted
//     ...: The character is summoned. End the narration at the moment this begins" (src/turn/context.ts:505). Then the mission
//     guard of m9-release A4 treats any summons as a mission hint when no mission was assigned this turn:
//     src/turn/narrationCheck.ts:742 (MISSION_SUMMONS) + 761-764 (missionIssues) strips the sentence after one retry, and
//     src/turn/pipeline.ts:633-635 drops every choice whose label mentions it. An Initiate gets no missions
//     (features/duty/rules missionMedian null), so for an Initiate the event has nothing behind it at all.
// (b) "Ask Kalo what news he brings" rolled Persuade DC 13; "Read the message from the Temple Courier" rolled Investigate
//     DC 15. Root cause: src/data/checks.config.ts:48 (dialogue: required 'withTargets', default easy) and :57 (investigate:
//     required 'always', default moderate), applied by src/turn/resolve.ts:608 through isCheckRequired
//     (src/engine/rolls.ts:142-145). The rule reads only the action type and whether a known NPC is targeted; the intent
//     schema (src/ai/schemas/intent.ts) has no way to say "this only receives information that is being handed over".
import { describe, expect, it } from 'vitest';
import { seedRng } from '../../src/engine/rng';
import { applyEvents } from '../../src/state/applyEvents';
import { REGISTRY } from '../../src/state/registry';
import { playTurn } from '../../src/turn/pipeline';
import { resolveTurn } from '../../src/turn/resolve';
import { deps, jared, narrative, withKalo } from './_jared';

describe('B7a: a skip stopped by "The character is summoned"', () => {
  it('keeps the summons in the narration and offers a way to answer it', async () => {
    const base = await jared('b7');
    // RNG state s28 rolls the 'summons' world event on day 10 of a 14-day montage (found by search; fixed here).
    const s = { ...base, state: { ...base.state, meta: { ...base.state.meta, rngState: seedRng('s28') } } };
    const text = 'Days pass in drills and study in the Temple. On the last morning a Temple courier finds you in the gardens: the Council has summoned you.';
    const choices = [
      { label: 'Answer the summons', intent: { actionType: 'move' } },
      { label: 'Ask the courier who sent for you', intent: { actionType: 'dialogue' } },
      { label: 'Finish your drill first', intent: { actionType: 'train' } },
    ];
    const reply = narrative(text, [], { choices });
    const { deps: d } = deps([reply, reply, reply]);
    const t = await playTurn(d, s, { kind: 'choice', choice: { label: 'Skip ahead', intent: { actionType: 'train' }, pacingHint: 'montage', spanDays: 14 } as never });
    // m9-playtest2 item 1d (D-634): the stop line is the code's content, the same words as the card ("... summons you to ...").
    expect(t.record.draft.jump?.report.interrupted?.reason).toMatch(/^Your clan's instructor summons you to /);
    // Today: the sentence is removed ("narration check ... missionOffered ... the offending sentences removed") and the choice
    // is dropped ("narrator's choice(s) offering a mission or a summons dropped (m9-release A4)").
    expect.soft(t.record.narrative, 'the narration that reaches the player').toMatch(/summon/i);
    expect.soft(t.record.choices.map((c) => c.label), 'the choices that reach the player').toContain('Answer the summons');
    expect.soft(t.record.draft.report.filter((n) => /summons dropped|offending sentences removed/.test(n))).toEqual([]);
  });
});

describe('B7b: checks on information that is handed to the character', () => {
  it('asking a friend who came with urgent news what the news is rolls nothing', async () => {
    const k = withKalo((await jared('b7')).state);
    const r = resolveTurn(REGISTRY, k.state, { actionType: 'dialogue', targets: [k.kalo], references: [], unknownNames: [] } as never, { text: 'Ask Kalo what news he brings' });
    expect(r.draft.checks.map((c) => `${c.label} ${c.difficulty} DC ${c.dc}`)).toEqual([]);
  });

  it('reading an official datapad a courier hands over rolls nothing', async () => {
    const s0 = (await jared('b7')).state;
    const s = applyEvents(REGISTRY, s0, [{ type: 'npcIntroduced', name: 'Temple Courier', species: 'human', faction: 'jediOrder', role: 'civilian', ageApprox: 30, description: 'a courier of the Temple' }], { source: 'ai' }).state;
    const courier = Object.values(s.npcs.byId).find((n) => n.name === 'Temple Courier')!.id;
    const r = resolveTurn(REGISTRY, s, { actionType: 'investigate', targets: [courier], references: [], unknownNames: [] } as never, { text: 'Read the message from the Temple Courier' });
    expect(r.draft.checks.map((c) => `${c.label} ${c.difficulty} DC ${c.dc}`)).toEqual([]);
  });
});
