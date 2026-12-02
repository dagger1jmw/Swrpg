// m9-playtest7b (Jared, 1 Dec 2026), item 2: on a time skip, a visitor who brings news and needs no choice is noted in the montage,
// not a stop, like a routine summons (m9-playtest7 item 4). Montages keep stopping for them.
import { describe, expect, it } from 'vitest';
import { REGISTRY } from '../../src/state/registry';
import type { GameState } from '../../src/state/gameState';
import { seedRng } from '../../src/engine/rng';
import { resolveTurn } from '../../src/turn/resolve';
import { base } from '../support/schemaSituations';
import { atYear, ev, skip, start } from '../support/playtest7';

describe('m9-playtest7b item 2: visitors on long skips', () => {
  // In peace (500 BBY), so no posting or war cuts the skips short.
  it('a visitor with news on a time skip is noted, never a stop', { timeout: 300_000 }, () => {
    let noted = 0;
    for (let i = 0; i < 12 && noted === 0; i++) {
      const s0 = ev(start(atYear(base({ rank: 'knight' }), 500), '/home'), [{ type: 'npcIntroduced', name: 'Master Tal Veyra', species: 'human', faction: 'jediOrder', role: 'jediMaster', ageApprox: 60, description: 'a Temple archivist' }]).state;
      let s: GameState = { ...s0, meta: { ...s0.meta, rngState: seedRng(`vis-${i}`) } };
      const end = s.clock.now.day + 400;
      for (let k = 0; k < 20 && s.clock.now.day < end; k++) {
        const r = resolveTurn(REGISTRY, s, skip(end - s.clock.now.day));
        expect(r.draft.timeAdvanced?.interrupted ?? '').not.toMatch(/arrives with/);
        noted += (JSON.stringify(r.draft.jump?.report ?? {}).match(/news: /g) ?? []).length;
        s = r.state;
      }
    }
    expect(noted, 'some visitors were noted').toBeGreaterThan(0);
  });
});
