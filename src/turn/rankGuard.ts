// The rank guard (m9-playtest2 item 1b, D-634): on turns where the story could promote, deploy or send away a character whose rank
// and duty allow none of it, the code asks a cheap model one yes/no question about the narration, with the state's rank and duty
// line. The phrase lists (narrationCheck's NO_MISSION_IDEA) catch the plain cases; this catches the idea ("your years as an initiate
// have drawn to a close and a new path awaits you among the stars"). It runs only on turns with a summons, a Council scene or a
// skip stop, for a rank with no missions. On a yes the narration is rewritten once; a second yes cuts the sentences it names.
import { z } from 'zod';
import type { Message } from '../ai/provider';
import { selectDutyLine, selectNoMissionsRank, selectRankRuleLine } from '../features/duty/selectors';
import type { GameState } from '../state/gameState';
import type { TurnDraft } from './resolve';

export const rankGuardSchema = z.object({
  breaks: z.boolean().describe('true if the narration promotes the character, assigns them a master, deploys or posts them, or sends them off the home base (or says it has happened or is about to)'),
  sentences: z.array(z.string().max(400)).max(6).describe('The sentences that do it, copied exactly; empty when breaks is false'),
});
export type RankGuardReply = z.infer<typeof rankGuardSchema>;

/** A Council scene in the narration or the player's words (invented list). */
const COUNCIL = /\b(?:high\s+council|council\s+chamber|jedi\s+council|the\s+council|council\s+of\s+(?:first\s+knowledge|reconciliation|reassignment)|dark\s+council)\b/i;

/** Why the guard runs this turn, or null (it runs only where the idea can happen: item 1b). */
export function rankGuardReason(s: GameState, draft: TurnDraft, narrative: string, playerText: string): string | null {
  if (!selectNoMissionsRank(s)) return null;
  const today = s.clock.now.day;
  if (s.world.log.some((e) => e.kind === 'summons' && e.day >= today - 1)) return 'a summons';
  if (draft.jump?.report.interrupted) return 'a skip stop';
  if (COUNCIL.test(narrative) || COUNCIL.test(playerText)) return 'a Council scene';
  return null;
}

export const RANK_GUARD_SYSTEM = [
  'You check one passage of a Star Wars role-playing story against the game state. Answer one question.',
  'Does this narration promote the character, assign them a master, deploy or post them, or send them off their home base (or tell them it has happened, or that it is about to happen now)?',
  'Also answer breaks: true when it says the Council chose, assigned or paired a Padawan with a master, or has the master step from among the Council: a Knight or Master chooses a Padawan alone, on the record.',
  'Answer breaks: true only for that. Praise, lessons, assessments, duties inside the home base, talk about the future in general, and other people being promoted or sent away are not it.',
  'When breaks is true, copy each sentence that does it exactly into sentences.',
].join('\n');

/** The guard's request: the state's rank and duty line, then the narration. */
export function rankGuardMessages(s: GameState, narrative: string): Message[] {
  const rank = selectRankRuleLine(s) ?? '';
  return [{ role: 'user', text: `STATE: ${rank} Duty: ${selectDutyLine(s)}.\n\nNARRATION:\n${narrative}` }];
}

/** The correction for the rewrite. */
export const rankGuardCorrection = (r: RankGuardReply): string => `the rank and duty allow no promotion, master, deployment or departure: remove it (${r.sentences.map((x) => `"${x.slice(0, 160)}"`).join(', ') || 'the promotion or departure'}); the character stays at the home base at their rank`;

/** The narration with the guard's sentences cut (the fallback after the rewrite). */
export function cutSentences(narrative: string, sentences: readonly string[]): string {
  let out = narrative;
  for (const x of sentences) {
    const t = x.trim();
    if (t.length >= 8) out = out.split(t).join('');
  }
  return out.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
