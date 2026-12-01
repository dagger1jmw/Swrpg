// Where the narrator may open a battle (m9-playtest5 ruling f, Jared, 1 Dec 2026): a fleet battle or a front-line fight only on that
// year's front list (FRONTS, dated from the world events), or where a world event of that year puts one (the Sacking of Coruscant,
// 3,653 BBY). Before, D-682 kept the code's own missions on the fronts, but a narrator's combatStarted with ships or its
// groundBattlePlanned was not checked: a Sith fleet battle at Coruscant in 3,656 BBY would have opened. Pure.
import { MENTION_ONLY, PLANETS } from '../../data/galaxyMap';
import { FRONTS } from '../../data/missions.config';
import { WORLD_NETWORK } from '../../data/worldNetwork';
import { dateFromAbsDay } from '../../engine/calendar';
import type { GameState } from '../../state/gameState';
import { mapWorldName, selectCurrentWorld } from './home';

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/**
 * A world event that is a conflict (m9-playtest5c): an all-hands situation, a fight among its conditions (the Coruscant riots, the
 * strike on the Temple), or a title that names fighting (invented list). A peace offer, a treaty, an election or an imprisonment at
 * a place puts no front there.
 */
const CONFLICT_TITLE = /\b(?:battles?|war|invasion|blockade|sacking|strike|fighting|fronts|attack|incursion|uprising|siege|offensive|raid|riots?)\b/i;
const isConflict = (e: (typeof WORLD_NETWORK.events)[number]): boolean =>
  !!(e as { allHands?: unknown }).allHands || CONFLICT_TITLE.test(e.title) || JSON.stringify(e.conditions).includes('"kind":"fight"');

/** Whether a war-scale battle may open at a world this year: a front of any war on the list then, or a conflict world event there that year. */
export function battleWorldAllowed(world: string, year: number): boolean {
  if (FRONTS.some((f) => year >= -f.fromBby && year <= -f.toBby && same(f.world, world))) return true;
  return WORLD_NETWORK.events.some((e) => isConflict(e) && (e.places ?? []).some((p) => same(p, world)) && year >= e.date.year && year <= (e.endDate?.year ?? e.date.year));
}

/**
 * Whether a battle's enemy is war-scale (m9-playtest5c): its words name a state's or a war power's forces (the Republic, an Empire,
 * the Sith, the Mandalorians, the Separatists, the Jedi, the Yuuzhan Vong; invented list). Pirates, hirelings, gangs, beasts and a
 * local conflict's own fighters (the Stark Combine's raiders, the Yinchorri) are not: their battles open anywhere, in any year.
 */
const WAR_POWER = /\b(?:republic|republic's|empire|empire's|imperials?|sith|mandalorians?|mandos?|separatists?|confederacy|confederate|cis|jedi|new republic|galactic alliance|alliance|rebels?|yuuzhan|vong|clones?|grand army|battle droids?|droid army)\b/i;
export const warScaleEnemy = (enemy: string): boolean => WAR_POWER.test(enemy);

/** A map world named inside a site's words ("the plains of Ruusan"), the longest name first; or null. */
function worldIn(site: string): string | null {
  const t = ` ${site.toLowerCase().replace(/[^a-z0-9' -]+/g, ' ')} `;
  const hit = [...PLANETS, ...MENTION_ONLY].filter((p) => p.name.length > 2 && t.includes(` ${p.name.toLowerCase()} `)).sort((a, b) => b.name.length - a.name.length)[0];
  return hit?.name ?? null;
}

/**
 * The refusal for a narrator's battle here (ruling f), or null when it may open. The world is the site's when it names a map world,
 * else the character's own; with no world on record nothing is refused.
 */
export function narratorBattleRefusal(s: GameState, what: 'a fleet battle' | 'a front-line battle', site?: string, enemy?: string): string | null {
  // A mission's battle is fought once (m9-playtest6 item 1): once its battle stage of this kind has closed, won, lost or routed, the
  // narrator never opens it again.
  const m = s.duty?.status === 'mission' ? s.duty.mission : null;
  const ship = what === 'a fleet battle';
  if (m && m.outcome === null && m.stages.some((st) => st.kind === 'battle' && (st.battle === 'ship') === ship && (st.status === 'done' || st.status === 'failed'))) {
    return `${what}: this mission's battle has been fought and is over; narrate its aftermath, never the battle again`;
  }
  // Only a war-scale battle is held to the fronts (m9-playtest5c): an ordinary one opens anywhere.
  if (enemy !== undefined && !warScaleEnemy(enemy)) return null;
  const world = (site ? (mapWorldName(site) ?? worldIn(site)) : null) ?? selectCurrentWorld(s);
  if (!world) return null;
  const year = dateFromAbsDay(s.clock.now.day).year;
  if (battleWorldAllowed(world, year)) return null;
  return `${what} at ${world} in ${year < 0 ? `${-year} BBY` : `${year} ABY`}: ${world} is not a front this year and no world event puts a battle there; narrate no such battle (a skirmish is a fight, combatStarted without ships)`;
}
