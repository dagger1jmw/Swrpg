// The code-appended forward jump (architecture §8, D-18, D-138). When the story is stale (21+ days at one
// place with nothing new) and not settling in, the choices must include a forward jump; if the AI's do
// not, code appends "Skip ahead: <top open thread>" (a montage). Suggest only: the player decides.
import type { Choice } from '../ai/schemas/compose';
import { SKIP_AHEAD } from '../data/pacing.config';
import { selectStaleness } from '../features/pacing/selectors';
import { selectOpenThreads } from '../features/threads/selectors';
import type { GameState } from '../state/gameState';

const isJump = (c: Choice): boolean => c.pacingHint === 'montage' || c.pacingHint === 'timeSkip';

/** The top open thread: the nearest deadline, else the most recently active one. */
export function topOpenThread(s: GameState) {
  const open = selectOpenThreads(s);
  const withDeadline = open.filter((t) => t.deadlineDay !== null).sort((a, b) => a.deadlineDay! - b.deadlineDay! || a.id.localeCompare(b.id));
  if (withDeadline.length) return withDeadline[0]!;
  return [...open].sort((a, b) => b.lastTurn - a.lastTurn || a.id.localeCompare(b.id))[0] ?? null;
}

export function skipAheadChoice(s: GameState, choices: readonly Choice[]): (Choice & { spanDays: number }) | null {
  if (!selectStaleness(s).stale || choices.some(isJump)) return null;
  const t = topOpenThread(s);
  // Up to the day before the nearest deadline, so the jump never skips past it.
  const untilDeadline = t?.deadlineDay != null ? t.deadlineDay - s.clock.now.day - 1 : Infinity;
  const spanDays = Math.max(SKIP_AHEAD.minDays, Math.min(SKIP_AHEAD.days, untilDeadline));
  return {
    label: t ? `Skip ahead: ${t.title}` : 'Skip ahead',
    // A skip runs the routine like any montage (m9-playtest-fixes A11, D-597): 'rest' made it a rest period that trained nothing.
    intent: { actionType: 'train' },
    pacingHint: 'montage',
    spanDays,
  };
}

/** "Resume the skip" (opt-2 D5b, D5d): offered first at home while a paused skip has days left; never on a mission. */
export function resumeSkipChoice(s: GameState): (Choice & { spanDays: number }) | null {
  const r = s.duty.resume;
  // After any stop (m9-overnight 2C11; a Knight's 1-year skip stopped by "Posted to the Hydian Way front" offered no resume): not while a
  // mission is under way (its own choices decide it); a posting not yet reached is reported to first, then the skip goes on there.
  if (!r || s.duty.status === 'mission') return null;
  // A skip that waited for the Trials ends with them (m9-overnight 2C11: "Resume the skip (12 days left)" after the Initiate Trials were
  // passed): once the character is past the rank it was named for, nothing is left to wait for.
  if (r.label && /\btrials?\b/i.test(r.label) && r.rank !== undefined && r.rank !== s.ranks.rank) return null;
  const left = r.targetDay - s.clock.now.day;
  if (left < 1) return null;
  // A resumed montage keeps its own name (m9-playtest-fixes A10, D-598).
  const name = r.label ? `: ${r.label.replace(/^skip ahead:\s*/i, '')}` : '';
  return { label: `Resume the skip${name} (${left} day${left === 1 ? '' : 's'} left)`.slice(0, 120), intent: { actionType: 'train' }, pacingHint: left >= 7 ? 'timeSkip' : 'montage', spanDays: left };
}

/**
 * The code's choice to answer its own summons (m9-playtest-fixes A6, D-595): a summons rolled in the last day, with its answer,
 * plays the scene (the narrator gets the summons line from the world feature's SUMMONS line).
 */
/** The engine's summons this choice's words answer (m9-playtest2 item 1a, D-634), unanswered, or null. */
export function summonsAnswered(s: GameState, text: string | undefined): { id: string; summary: string } | null {
  if (!text) return null;
  const today = s.clock.now.day;
  const ev = [...s.world.log].reverse().find((e) => e.kind === 'summons' && e.answer === text.trim() && e.answeredTurn === undefined && e.day >= today - 1);
  return ev ? { id: ev.id, summary: ev.summary } : null;
}

export function summonsAnswerChoice(s: GameState): Choice | null {
  const today = s.clock.now.day;
  // Answered (m9-playtest2 item 1a, D-634): the scene was played, the choice is gone.
  const ev = [...s.world.log].reverse().find((e) => e.kind === 'summons' && e.answer && e.answeredTurn === undefined && e.day >= today - 1);
  if (!ev) return null;
  const who = ev.refs.find((r) => r.startsWith('npc:'));
  return { label: ev.answer!, intent: { actionType: 'move', ...(who ? { targetRef: who } : {}) }, pacingHint: 'scene' };
}
