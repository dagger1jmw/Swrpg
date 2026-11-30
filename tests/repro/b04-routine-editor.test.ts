// B4 (REPRO, expected to FAIL on 8cda5ba): the routine takes the same skill twice; a locked "Shien / Djem So basics" block is
// labelled "(Shii-Cho)". Evidence: screenshots e66c00e3 (Strength twice) and cb2a50c7 ("10:00 Shien / Djem So basics
// (Shii-Cho) · 1 h · solo · locked").
// Root causes:
//  - duplicates: src/ui/routineEditor.ts:161 ("Add priority" always appends SKILLS[0], which is Strength, with no check for
//    one already there; the Skill select at line 147 offers every skill for every row) and src/features/routines/index.ts:16-28
//    (checkRoutine has no duplicate check). scheduler.ts:127 then adds the two weights together.
//  - the label: src/features/routines/scheduler.ts:324. A locked block has no skill picker in the editor (routineEditor.ts:
//    168-180 edits activity, start and hours only), so lb.skillId is undefined; for an activity whose primary is a choice
//    (options('shien','djemSo'), data/activities.ts:167) the scheduler falls back to the character's MAIN FORM (Shii-Cho).
//    The session itself then credits Djem So / Shien, so the plan, the preview and the day log all name the wrong skill.
import { describe, expect, it } from 'vitest';
import { SKILLS } from '../../src/data/skills';
import { advanceByRoutine } from '../../src/state/advanceRoutine';
import { applyEvents } from '../../src/state/applyEvents';
import { REGISTRY } from '../../src/state/registry';
import { previewRoutine } from '../../src/state/routinePreview';
import { jared } from './_jared';

const base = { effort: 'push' as const, daysPerWeek: 6, wakeSecond: 6 * 3600, sleepHours: 8, masterRef: null, fillSource: null };

describe('B4: the training routine editor', () => {
  it('a routine naming the same skill twice is refused (or merged)', async () => {
    const s = (await jared('b4')).state;
    // What "Add priority" pressed twice produces (routineEditor.ts:161).
    const twice = [{ skillId: SKILLS[0]!.id, weight: 2 }, { skillId: SKILLS[0]!.id, weight: 2 }];
    expect(SKILLS[0]!.id).toBe('strength');
    const r = applyEvents(REGISTRY, s, [{ type: 'routineSet', routine: { ...base, priorities: twice, lockedBlocks: [] } }], { source: 'player' });
    const stored = r.state.routines.active.priorities ?? [];
    expect(r.rejected.length > 0 || new Set(stored.map((p) => p.skillId)).size === stored.length, `stored: ${stored.map((p) => p.skillId).join(', ')}`).toBe(true);
  });

  it('a locked "Shien / Djem So basics" block is planned and previewed as Shien or Djem So, never Shii-Cho', async () => {
    const s = (await jared('b4')).state;
    const routine = { ...base, priorities: [{ skillId: 'telekinesis', weight: 2 }], lockedBlocks: [{ activityId: 'shienDjemSoBasics', startSecond: 10 * 3600, hours: 1 }] };
    const pv = previewRoutine(REGISTRY, s, routine);
    const block = pv.typicalDay.find((x) => x.locked)!;
    expect(block.label).toBe('Shien / Djem So basics');
    expect(['shien', 'djemSo'], `previewed as (${block.skillId})`).toContain(block.skillId);
  });

  it('the day log names the skill the locked session really trained', async () => {
    const s0 = (await jared('b4')).state;
    const routine = { ...base, priorities: [{ skillId: 'telekinesis', weight: 2 }], lockedBlocks: [{ activityId: 'shienDjemSoBasics', startSecond: 10 * 3600, hours: 1 }] };
    const s = applyEvents(REGISTRY, s0, [{ type: 'routineSet', routine }], { source: 'player' }).state;
    const run = advanceByRoutine(REGISTRY, s, { untilAbs: (s.clock.now.day + 2) * 86_400 + 6 * 3600, reason: 'montage', jump: true });
    const session = run.days.flatMap((d) => d.sessions).find((x) => x.activityId === 'shienDjemSoBasics')!;
    const top = Object.entries(session.credited ?? {}).filter(([k]) => ['shiiCho', 'shien', 'djemSo'].includes(k)).sort((a, b) => b[1] - a[1])[0]![0];
    expect(session.skillId, `logged as ${session.skillId}, credited ${JSON.stringify(session.credited)}`).toBe(top);
  });
});
