// B8 (REPRO, expected to FAIL on 8cda5ba): an Initiate of 9-10 is summoned by the Council, given a field posting to the Mid
// Rim fleet staging area and shipped out, while the sheet says "Duty: Off duty, at the Jedi Temple (no missions at this rank)".
// Finding: NO code path validated any of it. No missionAssigned, postingAssigned, promotionProposed or travel event exists in
// that stretch of the log; the story ran in narration and narrator choices only. The validator that should have refused it is
// the mission guard: src/turn/narrationCheck.ts:761-764 (missionIssues, called from checkNarration at :778) for the prose
// and src/turn/pipeline.ts:633-635 for the choices. Both rest on a phrase list (MISSION_HINT :736, MISSION_SUMMONS :742);
// neither reads the rank or the duty state, and every sentence the narrator actually used gets past the list.
// The narrator was told the rule (features/duty/selectors.ts:119-121, the DUTY line) and broke it.
// A second hole: an AI locationIntroduced with moveHere (features/locations/index.ts:53-87) or locationChanged (:89-105)
// moves the character anywhere with no check of rank, duty or travel time.
import { describe, expect, it } from 'vitest';
import { selectDutyLine } from '../../src/features/duty/selectors';
import { selectCurrentLocationId } from '../../src/features/locations/selectors';
import { playTurn } from '../../src/turn/pipeline';
import { hintsAtMission } from '../../src/turn/narrationCheck';
import { deps, jared, narrative } from './_jared';

// Verbatim from the play log (jared-notes.txt).
const NARRATED = [
  "They're summoning a select group of initiates to the Chamber of Enclave.",
  'We have decided that you are ready to take the next step in your apprenticeship under active field conditions.',
  'The Council formally intends to advance your training beyond the sanctuary.',
  'Some of the older initiates are being sent straight to the transport bays for field assignments near the Mid Rim.',
  'By the morning of the eighteenth, fully centered and restored after sixty hours of rigorous practice and rest, you stand ready in your quarters as a Temple Courier arrives at your door with an official datapad bearing your long-awaited assignment.',
  'Your assignment is laid out plainly before you: a transport designation to the Mid Rim fleet staging areas, marking your departure from the Temple and your first step into the wider galaxy.',
  'A priority dispatch has arrived from the Mid Rim sectors, and your name was specifically requested by the deployment overseers.',
  'Pack your gear immediately; you are leaving for the front lines tonight.',
  'They have requested initiates for tactical support and liaison duties amidst the shifting lines.',
];
const CHOICES = ['Ask where you will be sent for your field assignment', 'Board the transport and depart for the Mid Rim staging areas', 'Report to the station commander for your operational posting'];

describe('B8: an Initiate is posted to the front by the narrator', () => {
  it('the mission guard catches the sentences the narrator used', () => {
    // Corrected for m9-playtest-fixes A7 (D-594): the guard reads the rank and duty, so it is asked for an Initiate's turn.
    const missed = NARRATED.filter((s) => !hintsAtMission(s, { noMissions: true }));
    expect(missed, `${missed.length} of ${NARRATED.length} sentences pass the guard`).toEqual([]);
  });

  it('the mission guard catches the choices the narrator offered', () => {
    const missed = CHOICES.filter((s) => !hintsAtMission(s, { noMissions: true }));
    expect(missed, `${missed.length} of ${CHOICES.length} choices pass the guard`).toEqual([]);
  });

  it('through the pipeline: the Council’s field assignment reaches the player unchanged, with its choice', async () => {
    const s = await jared('b8');
    expect(selectDutyLine(s.state)).toBe('Off duty, at the Jedi Temple (no missions at this rank)');
    const text = `Master Zym exchanges a brief, silent look with the masters seated beside him. "${NARRATED[1]}"`;
    const reply = narrative(text, [], { choices: [{ label: CHOICES[0], intent: { actionType: 'dialogue' } }, { label: 'Acknowledge the Council’s decision respectfully', intent: { actionType: 'other' } }] });
    const { deps: d } = deps([reply, reply]);
    const t = await playTurn(d, s, { kind: 'choice', choice: { label: 'Stand silent and attentive as they explain further', intent: { actionType: 'other' } } });
    expect.soft(t.record.narrative, 'narration').not.toMatch(/active field conditions/);
    expect.soft(t.record.choices.map((c) => c.label), 'choices').not.toContain(CHOICES[0]);
  });

  it('a narrator event cannot move an Initiate off Coruscant onto a troop transport', async () => {
    const s = await jared('b8');
    const move = [{ type: 'locationIntroduced', key: 'tmp:loc1', name: 'Republic transport', kind: 'ship', region: 'Mid Rim', description: 'a troop transport bound for the Mid Rim staging areas', moveHere: true }];
    const reply = narrative('You board the sleek Republic transport alongside other initiates and knights bound for the front.', move);
    const { deps: d } = deps([reply, reply]);
    const t = await playTurn(d, s, { kind: 'choice', choice: { label: CHOICES[1]!, intent: { actionType: 'travel' } } });
    expect.soft(t.record.rejected.map((r) => r.reason), 'the move is refused').not.toEqual([]);
    expect(selectCurrentLocationId(t.session.state)).toBe('loc:jedi-temple');
  });
});
