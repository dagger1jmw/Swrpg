// Rank claims in written memory (m9-playtest2 item 1c, D-634): a chapter summary, the arc or a narrator's fact never records a rank,
// a master, a posting or a deployment the state does not hold. Pure: reads the text and the state, says what it contradicts.
import type { GameState } from '../../state/gameState';
import { selectNoMissionsRank } from '../duty/selectors';

/** A promotion told as done (invented list). */
const PROMOTED = [
  /\b(?:became|becomes|become|becoming|was\s+made|is\s+now|was\s+now|now\s+an?|named|chosen\s+as|accepted\s+as|taken\s+as|took\s+(?:him|her|them|you|the\s+character)\s+as|takes\s+(?:him|her|them|you|the\s+character)\s+as|raised\s+to)\s+(?:a\s+|an\s+|the\s+|his\s+|her\s+|their\s+)?(?:padawan|apprentice|jedi\s+knight|knight)\b/i,
  /\b(?:concluded|ended|finished|completed|closed)\s+(?:his|her|their|your|the\s+character's)\s+(?:time|years|days)\s+as\s+an?\s+(?:initiate|acolyte|youngling)\b/i,
  /\b(?:time|years|days)\s+as\s+an?\s+(?:initiate|acolyte|youngling)\s+(?:came\s+to\s+an\s+end|ended|(?:had\s+|have\s+|has\s+)?drawn\s+to\s+a\s+close|concluded|(?:was|were|is|are)\s+over)\b/i,
  /\bno\s+longer\s+an?\s+(?:initiate|acolyte|youngling)\b/i,
];
/** A master of the character's own, told as held (invented). */
const OWN_MASTER = /\b(?:his|her|their|your|the\s+character's)\s+(?:new\s+)?master\b(?!\s+(?:instructor|of\s+the\s+clan))|\b(?:assigned|given)\s+(?:a\s+)?master\b/i;
/** A deployment or posting told as done (invented). */
const DEPLOYED = /\b(?:deployed|posted|stationed|dispatched|shipped\s+out)\s+(?:to|on|at|with)\b|\b(?:sent|left|departed)\s+(?:off\s+)?(?:to|for)\s+(?:the\s+)?(?:front|war|fleet|outer\s+rim|mid\s+rim|field)\b|\b(?:first|new)\s+(?:mission|posting|deployment|assignment)\b/i;

/**
 * What a written text claims against the state (item 1c), or null: for a rank with no promotion from the story (an Initiate, an
 * acolyte: no master), a promotion or the end of that rank told as done, a master of their own, and, for a rank with no missions, a
 * deployment or posting.
 */
export function rankClaimContradiction(text: string, s: GameState): string | null {
  const rank = s.ranks.rank;
  const student = rank === 'initiate' || rank === 'acolyte';
  if (student) {
    for (const re of PROMOTED) {
      const m = re.exec(text);
      if (m) return `"${m[0]}": the character is still ${rank === 'initiate' ? 'an Initiate' : 'an acolyte'}`;
    }
    if (!s.ranks.masterId) {
      const m = OWN_MASTER.exec(text);
      if (m) return `"${m[0]}": the character has no master`;
    }
  }
  if (selectNoMissionsRank(s)) {
    const m = DEPLOYED.exec(text);
    if (m) return `"${m[0]}": the character has never been deployed, posted or sent on a mission`;
  }
  return null;
}

/** The state's rank, master and duty in one line for a summary (item 1c). */
export function rankStateLine(s: GameState, rankName: string, dutyLine: string): string {
  const master = s.ranks.masterId ? (s.npcs.byId[s.ranks.masterId]?.name ?? 'a master') : 'none';
  return `STATE (the code's; record no rank, master, posting or deployment it does not hold): rank ${rankName}; master ${master}; duty: ${dutyLine}.`;
}
