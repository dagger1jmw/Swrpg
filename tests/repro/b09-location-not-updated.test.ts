// B9 (REPRO, expected to FAIL on 8cda5ba): travel that is narrated does not move the character; montages then run "in the
// Jedi Temple / Chamber of Enclave" while the story has him on a transport or at the Mid Rim staging area.
// When the location changes (all the writers of locations.currentId):
//  1. a narrator event: locationIntroduced with moveHere or locationChanged (src/features/locations/index.ts:53-105);
//  2. the engine's travel rules, only for a 'travel' intent between two worlds ON the galaxy map (src/turn/travel.ts:1-5:
//     "Places not on the map leave the time to the narrator"), applied at the trip's end (src/turn/resolve.ts finish(), :253-258);
//  3. missions, battles and captivity (engine events).
// Chapter close does not move anyone: it is the other way round (src/memory/chapterClose.ts:45-49 closes a chapter BECAUSE the
// major location changed), which is why the player saw the two together.
// Root cause: "Board the transport and depart for the Mid Rim staging areas" is a travel intent with no target on the map,
// so src/turn/travel.ts resolves nothing, the turn runs as a plain 7-day skip of the Temple routine (resolve.ts:511-548), and
// the only thing that could still move the character is an optional narrator event that was not sent. Nothing in
// src/turn/narrationCheck.ts compares narrated travel with the stored location. The montage context then gives the narrator
// the stored place, and the routine keeps scheduling the Temple's instructors (scheduler.ts:270-314 reads the rank, not the place).
import { describe, expect, it } from 'vitest';
import { selectCurrentLocationId } from '../../src/features/locations/selectors';
import { selectDutyLine } from '../../src/features/duty/selectors';
import { advanceByRoutine } from '../../src/state/advanceRoutine';
import { applyEvents } from '../../src/state/applyEvents';
import { REGISTRY } from '../../src/state/registry';
import { playTurn } from '../../src/turn/pipeline';
import { deps, jared, narrative } from './_jared';

const BOARD = { label: 'Board the transport and depart for the Mid Rim staging areas', intent: { actionType: 'travel' }, pacingHint: 'timeSkip', spanDays: 7 };
// Verbatim from the play log.
const TEXT =
  "Over the past seven days, your final hours at the Temple were a blur of intense preparation. You board the sleek Republic transport alongside other initiates and knights bound for the front. As the heavy boarding ramp seals shut, the vessel lifts off from the permacrete pads, punching through Coruscant's endless tiers of traffic and plunging into the black void of hyperspace toward the Mid Rim staging areas.";

describe('B9: narrated travel and the stored location', () => {
  // Corrected for m9-playtest-fixes A7 and A8 (D-594, D-596): a trip with no destination on the map is refused (never a 7-day skip of
  // the Temple routine), an Initiate is never sent away by the story, and the narrated departure is caught against the stored place.
  it('"Board the transport and depart" with no map destination is refused, not skipped; the narrated departure is caught', async () => {
    const s = await jared('b9');
    const reply = narrative(TEXT);
    const { deps: d } = deps([reply, reply]);
    const t = await playTurn(d, s, { kind: 'choice', choice: BOARD as never });
    expect(t.record.draft.jump).toBeNull();
    expect(t.record.draft.report.join(' ')).toMatch(/travel refused: no destination on the galaxy map/);
    expect(t.record.narrative).not.toMatch(/hyperspace|boarding ramp seals|board the sleek/);
    expect(selectCurrentLocationId(t.session.state)).toBe('loc:jedi-temple');
  });

  it('once aboard (the narrator did send the move), the days in transit are not taught by the Temple’s instructors', async () => {
    const s = (await jared('b9')).state;
    const move = [{ type: 'locationIntroduced', key: 'tmp:loc1', name: 'Republic transport', kind: 'ship', region: 'Mid Rim', description: 'a troop transport', moveHere: true }];
    // A code move (an evacuation, a posting's trip): the narrator cannot move an Initiate off the home base (A7).
    const aboard = applyEvents(REGISTRY, s, move, { source: 'engine' }).state;
    expect(selectCurrentLocationId(aboard)).toBe('loc:republic-transport');
    expect(selectDutyLine(aboard)).toMatch(/away from the Jedi Temple/);
    const run = advanceByRoutine(REGISTRY, aboard, { untilAbs: (aboard.clock.now.day + 3) * 86_400 + 6 * 3600, reason: 'montage', jump: true });
    const taught = run.days.flatMap((d) => d.sessions).filter((x) => (x.notes ?? []).some((n) => /Temple instructors/.test(n)));
    expect(taught.map((x) => `${x.activityId} ${x.hours} h`), 'sessions taught by "Temple instructors" aboard the transport').toEqual([]);
  });
});
