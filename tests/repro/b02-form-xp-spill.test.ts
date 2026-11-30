// B2 (REPRO, expected to FAIL on 8cda5ba): a 1 h Shii-Cho drill gives an Initiate XP in Juyo, Vaapad, Tràkata, Jar'Kai,
// Sokan, Dun Möch, Zero-G Combat and Saberstaff. Evidence: play log ("Juyo +0.1 XP → 58.8 / 79.6 (level 2)" ... on the
// transport) and screenshot 05a4d593 (all eight at XP 8.7 / 11.6).
// Root cause: src/engine/synergy.ts:24-25 builds a Shii-Cho 'foundation' link (coef 0.05, ceiling 0.4 x Form I's level)
// to EVERY skill of kind 'form'; `knows` (synergy.ts:68) holds back only Force abilities, so no rank, era or unlock gate
// applies to a form. The Initiate curriculum (data/initiateCurriculum.ts, D-459) is Forms I-VI only, and Vaapad does not
// exist before 40 BBY (features/progression/formAccess.ts:16).
import { describe, expect, it } from 'vitest';
import { SYNERGY_LINKS } from '../../src/engine/synergy';
import { REGISTRY } from '../../src/state/registry';
import { resolveTurn } from '../../src/turn/resolve';
import { jared } from './_jared';

const INITIATE_FORMS = ['shiiCho', 'makashi', 'soresu', 'ataru', 'shien', 'djemSo', 'niman'];
const NOT_FOR_INITIATES = ['juyo', 'vaapad', 'trakata', 'jarKai', 'sokan', 'dunMoch', 'zeroG', 'saberstaff'];

describe('B2: form XP spill', () => {
  it('a 1 h Shii-Cho drill credits an Initiate nothing outside Forms I-VI', async () => {
    const s = await jared('b2');
    const r = resolveTurn(REGISTRY, s.state, { actionType: 'train', targets: [], references: [], unknownNames: [], activity: { activityId: 'shiiChoBasics' }, requestedSpan: { amount: 1, unit: 'hours' } } as never, { text: 'Practice Shii-Cho for an hour' });
    expect(r.draft.training?.ok).toBe(true);
    const credited = (r.draft.training as { card: { credited: Record<string, number> } }).card.credited;
    const leaked = NOT_FOR_INITIATES.filter((f) => (credited[f] ?? 0) > 0);
    expect(leaked, `credited: ${leaked.map((f) => `${f} +${credited[f]}`).join(', ')}`).toEqual([]);
    const xp = r.state.progression.skills as Record<string, { xp: number } | undefined>;
    expect(NOT_FOR_INITIATES.filter((f) => (xp[f]?.xp ?? 0) > 0)).toEqual([]);
  });

  it('the cause: Shii-Cho has a foundation link to every form skill, the eight restricted ones included', () => {
    const targets = SYNERGY_LINKS.filter((l) => l.source === 'shiiCho' && l.relation === 'foundation').map((l) => l.target);
    // Documents the table (passes today): the links exist and nothing in spillover() looks at rank or unlocks.
    expect(targets).toEqual(expect.arrayContaining(NOT_FOR_INITIATES));
    expect(INITIATE_FORMS.filter((f) => f !== 'shiiCho' && f !== 'niman').every((f) => targets.includes(f))).toBe(true);
  });
});
