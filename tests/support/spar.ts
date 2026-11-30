// Sparring fixtures (m9-playtest-fixes A1, D-589): the code opens a spar only with a partner of the character's own Order (or a
// friend, or the master) in a training place, at the home base or at the master's lesson. Tests that spar give it those facts.
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';

/** The character stands in a training salle (a code move, as a start option seeds its places). */
export function inSalle(s: GameState): GameState {
  const r = applyEvents(REGISTRY, s, [{ type: 'locationIntroduced', name: 'Training salle', kind: 'room', region: '', description: 'a training salle', moveHere: true }] as never, { source: 'engine' });
  if (r.rejected.length) throw new Error(r.rejected.map((x) => x.reason).join('; '));
  return r.state;
}

/** A sparring partner of the Jedi Order, introduced as the narrator introduces one; and the character in a training salle. */
export function withJediPartner(s: GameState, name = 'Bela Tor', role = 'jediKnight', age = 32): { state: GameState; id: string } {
  const r = applyEvents(REGISTRY, inSalle(s), [{ type: 'npcIntroduced', name, species: 'human', faction: 'jediOrder', role, ageApprox: age, description: '' }] as never, { source: 'ai' });
  if (r.rejected.length) throw new Error(r.rejected.map((x) => x.reason).join('; '));
  return { state: r.state, id: Object.values(r.state.npcs.byId).find((n) => n.name === name)!.id };
}
