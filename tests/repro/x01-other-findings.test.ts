// Other bugs met while reproducing B1-B12 (expected to FAIL on 8cda5ba). Evidence is from the same play log.
import { describe, expect, it } from 'vitest';
import { advanceTime } from '../../src/state/advanceTime';
import { REGISTRY } from '../../src/state/registry';
import { resolveTurn } from '../../src/turn/resolve';
import { jared, withKalo } from './_jared';

describe('X1: a "Skip ahead" whose choice carries the intent "rest" trains nothing', () => {
  // Log: "Skip ahead / Montage: Day 7 of Month 2 -> Day 21 of Month 2 / 14 of 14 days / 0 training days, 14 rest or recovery days,
  // 0 hours of training", then "Getting rusty: Endurance 0.5%, Strength 0.5%, Agility 0.5%, Force Push 0.1%, Ataru 0.1%".
  // Root cause: the code's own stale-story choice is built with intent { actionType: 'rest' } (src/turn/skipAhead.ts:28), and a
  // jump whose intent is rest, heal or sleep is a rest period with no routine (src/turn/resolve.ts:522, 530-531). A narrator's
  // skip choice tagged "rest" does the same; one tagged "train" runs the routine. The label is identical either way.
  it('a 14-day "Skip ahead" by a healthy character runs the routine', async () => {
    const s = (await jared('x1')).state;
    const r = resolveTurn(REGISTRY, s, { actionType: 'rest', targets: [], references: [], unknownNames: [], requestedPacing: 'montage', requestedSpan: { amount: 14, unit: 'days' } } as never, { text: 'Skip ahead' });
    const rep = r.draft.jump!.report;
    expect(rep.trainingDays, `${rep.daysCompleted} days, ${rep.restDays} rest days, ${rep.hoursTrained} h trained`).toBeGreaterThan(0);
  });
});

describe('X2: a dialogue or investigate check from a choice rolls at level 0', () => {
  // Log: "Persuade check · easy (DC 13) / d20 17 +0 level 0/10 = 17" on every one of nine social rolls, and "Investigate check ·
  // moderate (DC 15) / d20 3 +0 level 0/10". Root cause: src/turn/resolve.ts:614-623 uses intent.skillId only; an action type
  // has no default skill (Charisma for dialogue, Investigation or Intelligence for investigate), so a choice without a skillId
  // rolls a bare d20 whatever the character's levels.
  it('asking with a known NPC as the target uses a skill of the character', async () => {
    const k = withKalo((await jared('x2')).state);
    const s = advanceTime(REGISTRY, k.state, { seconds: 60, reason: 'scene', source: 'turnDraft' }).state;
    // Corrected for m9-playtest-fixes A5 (D-593): a plain question to a friend rolls nothing now, so the check here is a contested
    // one (talking Kalo into something he has reason to refuse).
    const r = resolveTurn(REGISTRY, s, { actionType: 'dialogue', targets: [k.kalo], references: [], unknownNames: [], contested: true } as never, { text: 'Talk Kalo into sneaking out of the Temple with you' });
    const card = r.draft.checks[0]!;
    expect(card, 'a check was rolled').toBeDefined();
    expect(card.skillId, `skill ${card.skillId}, level bonus ${card.levelBonus}`).not.toBeNull();
  });
});
