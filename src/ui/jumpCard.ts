// Montage / time-skip card (M4; training-routines §8): the report as a card in the feed, and the live
// day-by-day playback shown while the GM writes the narration. Rendering only.
import { SKILL_BY_ID } from '../data/skills';
import { daysWords, type MontageReport } from '../state/montageReport';
import { el } from './dom';

const title = (r: MontageReport): string => (r.level === 'montage' ? 'Montage' : 'Time skip');

/** The days shown so far (playback) or all of them (the report in the feed). */
function dayLines(r: MontageReport, upTo: number): HTMLElement[] {
  return r.days.slice(0, upTo).map((d) => {
    const parts = [d.label, d.hours ? `${d.hours} h: ${d.trained.join(', ')}` : (d.notes[0] ?? 'rest')];
    const line = el('div', { class: 'day-line', text: parts.join(' · ') });
    const evs = d.events.map((e) => el('div', { class: 'day-event', text: e }));
    return el('div', { class: 'day' }, [line, ...evs]);
  });
}

/** While the narration call runs: the days tick by, events appear as they happen. */

export function renderJumpPlayback(r: MontageReport, shown: number): HTMLElement {
  const n = Math.min(shown, r.days.length);
  const cur = r.days[Math.max(0, n - 1)];
  const done = n >= r.days.length;
  const elapsed = done ? r.daysCompleted : cur ? cur.day - r.fromDay : 0;
  const tail = dayLines(r, n).slice(-6);
  return el('div', { class: 'roll jump live' }, [
    el('div', { class: 'card-title' }, [el('strong', { text: r.until ? `${title(r)} ${r.until}: day ${elapsed}` : `${title(r)}: day ${elapsed} of ${r.requestedDays}` }), el('span', { class: 'rel', text: cur?.label ?? r.fromLabel })]),
    // A skip to an event has no length to fill (m9-playtest3 item 5): its bar follows the days on screen.
    el('div', { class: 'progress' }, [el('span', { class: 'fill', attrs: { style: `width:${Math.round((100 * (r.until ? n : elapsed)) / Math.max(1, r.until ? r.days.length : r.requestedDays))}%` } })]),
    ...tail,
    done && r.interrupted ? el('div', { class: 'outcome interrupt', text: `Stopped on ${r.interrupted.label}: ${r.interrupted.reason}` }) : null,
    done ? el('div', { class: 'hint', text: 'The GM is writing the narration…' }) : null,
  ]);
}

/** The report in the feed (training-routines §8). */
export function renderJumpReport(r: MontageReport): HTMLElement {
  const name = (id: string): string => SKILL_BY_ID.get(id)?.name ?? id;
  const one = (x: number): string => x.toLocaleString('en-US', { maximumFractionDigits: 1 });
  return el('div', { class: `roll jump${r.interrupted && !r.reached ? ' failure' : ' success'}` }, [
    el('div', { class: 'card-title' }, [el('strong', { text: `${title(r)}: ${r.fromLabel} → ${r.toLabel}` }), el('span', { class: 'rel', text: r.until ? `${r.daysCompleted} days, ${r.until}` : `${r.daysCompleted} of ${r.requestedDays} days` })]),
    r.interrupted ? el('div', { class: r.reached ? 'outcome' : 'outcome interrupt', text: r.reached ? `Reached on ${r.interrupted.label}: ${r.interrupted.reason}` : `Stopped early on ${r.interrupted.label}: ${r.interrupted.reason}` }) : null,
    el('div', { text: `${daysWords(r)}${r.hoursTrained ? `, ${one(r.hoursTrained)} hours of training` : ''}${r.breakthroughs ? `, ${r.breakthroughs} breakthroughs` : ''}` }),
    // Willpower once (m9-playtest2 item 14): its skill line is the all-sources total.
    ...r.skills.slice(0, 10).map((s) => el('div', { text: `${s.name} +${one(s.skillId === 'willpower' && r.willpowerXp ? r.willpowerXp : s.xp)} XP${s.skillId === 'willpower' ? ' (all sources)' : ''}${s.levelAfter !== s.levelBefore ? ` · level ${s.levelBefore} → ${s.levelAfter}` : ''}`, class: s.levelAfter !== s.levelBefore ? 'outcome' : '' })),
    r.willpowerXp && !r.skills.slice(0, 10).some((s) => s.skillId === 'willpower') ? el('div', { class: 'hint', text: `Willpower +${one(r.willpowerXp)} XP (all sources)` }) : null,
    // A new form's fundamentals over its first hours (m9-playtest2 item 3, D-636).
    ...(r.fundamentals ?? []).map((f) => el('div', { class: 'hint', text: `${f.name}: fundamentals ${one(f.hours)} of ${f.of} h, +${f.xp.toLocaleString('en-US')} XP so far` })),
    r.rust.cleared.length ? el('div', { class: 'hint', text: `Rust cleared: ${r.rust.cleared.map((x) => name(x.skillId)).join(', ')}` }) : null,
    r.rust.gained.length ? el('div', { class: 'hint', text: `Getting rusty: ${r.rust.gained.map((x) => `${name(x.skillId)} ${Math.round(x.to * 1000) / 10}%`).join(', ')}` }) : null,
    ...r.relationships.map((x) => el('div', { class: 'hint', text: `${x.name}: ${one(x.from)} → ${one(x.to)}` })),
    ...r.events.map((e) => el('div', { class: e.significant ? 'outcome' : 'hint', text: `${e.label}: ${e.text}` })),
    r.adjustments.length ? el('details', { class: 'log' }, [el('summary', { text: `Routine adjustments (${r.adjustments.length})` }), ...r.adjustments.map((a) => el('div', { text: `${a.note} (${a.days} days)` }))]) : null,
    el('details', { class: 'log' }, [el('summary', { text: 'Day by day' }), ...dayLines(r, r.days.length)]),
  ]);
}
