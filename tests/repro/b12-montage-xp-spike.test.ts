// B12 (LOG ONLY; this file PASSES: it records the cause, it is not a bug repro). The +2,587 Ataru / +2,579 Djem So spike and the
// later Makashi +4,283 / Soresu +4,276 / Shien +4,253 / Niman +3,036 are not a warzone or a master bonus. They are the
// fundamentals transfer (D-119): a form's FIRST session as the primary starts it at 0.75 x the highest form's XP, once per
// form, outside the pace clamp (src/features/progression/training.ts:515-523; src/engine/forms.ts:20-22;
// FORM_TRANSFER_SHARE in src/data/progression.config.ts). Ataru and Djem So got it when the player put them in the routine
// (0.75 x Shii-Cho's ~3,420 XP = ~2,566, the preview's "+2566.8"); Makashi, Soresu, Shien and Niman got it the day after his
// 10th birthday, when the Initiate survey of Forms II-VI starts (data/initiateCurriculum.ts surveyFromAge 10): 0.75 x 5,790 =
// 4,342, less the ~58.8 XP the B2 spill had already put there = 4,283.2, the log's number exactly. Niman's is 0.75 x the
// average of Forms I, III, IV and V. The preview shows it as "a week" because it runs a real week and reports the XP difference
// (src/state/routinePreview.ts:76-80), the one-time transfer included.
import { describe, expect, it } from 'vitest';
import { FORM_TRANSFER_SHARE } from '../../src/data/progression.config';
import { REGISTRY } from '../../src/state/registry';
import { previewRoutine } from '../../src/state/routinePreview';
import { jared } from './_jared';

describe('B12 (log only): the montage XP spike is the one-time fundamentals transfer', () => {
  it('putting Ataru in an Initiate’s routine projects about 0.75 x Shii-Cho’s XP "a week"', async () => {
    const s = (await jared('b12')).state;
    const shiiCho = s.progression.skills['shiiCho']!.xp;
    const pv = previewRoutine(REGISTRY, s, { priorities: [{ skillId: 'ataru', weight: 3 }], effort: 'push', daysPerWeek: 6, wakeSecond: 6 * 3600, sleepHours: 8, lockedBlocks: [], masterRef: null, fillSource: null });
    const ataru = pv.weeklyXp.find((x) => x.skillId === 'ataru')!.xp;
    // m9-playtest2 item 3 (D-636, 5 h since D-649): the transfer arrives over the form's first hours and the week projects only that
    // week's hours of it: with Ataru at push the week holds all 5 h, so the whole transfer plus a week's drills, never more.
    expect(ataru).toBeGreaterThan(FORM_TRANSFER_SHARE * shiiCho);
    expect(ataru).toBeLessThan(FORM_TRANSFER_SHARE * shiiCho * 1.1);
  });
});
