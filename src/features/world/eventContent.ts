// What a significant rolled world event is (m9-playtest-fixes A6, D-595): the code picks its content from state (who, why,
// where), fitted to the rank, so the narrator tells it and never invents it. A summons, a visitor's news or trouble nearby for an
// Initiate is a clan master's or instructor's call, an assessment, a Temple duty, the Trials opening, news from the Temple:
// never a mission, a posting, a promotion or a departure (missions come only from duty's roll). The pick is drawn from its own
// seed (campaign, day, kind), so the campaign's dice are not moved by it. The lists are invented.
import { nextFloat, seedRng } from '../../engine/rng';
import type { GameState } from '../../state/gameState';
import { selectAtHome, selectHomeBase, selectNpcHere } from '../duty/selectors';
import { selectLocationChain } from '../locations/selectors';
import { selectNpc, selectNpcs } from '../npcs/selectors';
import { selectTrialBlock } from '../ranks/selectors';
import { WORLD_NETWORK } from '../../data/worldNetwork';
import { selectControl } from './selectors';
import type { HazardType } from '../../data/health.config';

export interface EventContent {
  /** The whole line for the report and the narrator (max 200 characters). */
  summary: string;
  /** The code's choice to answer it (a summons), or null. */
  answer: string | null;
  /** NPCs involved. */
  refs: string[];
  /** Nothing left to bring (m9-playtest5b item 6: every visitor's news already told): no event. Absent = an event. */
  none?: boolean;
  /** Trouble that hits the character directly (m9-playtest4 item 7): the hazard the code resolves; absent = it passes them by. */
  hazard?: { type: HazardType; severity: 1 | 2 | 3; cause: string };
}

/**
 * The share of trouble that catches the character directly (m9-playtest4 item 7; Jared, 1 Dec 2026, m9-playtest4b, D-666): 5%
 * (invented, to tune), doubled in a war zone or on a mission front (TROUBLE_WAR_FACTOR); minor wounds only.
 */
export const TROUBLE_HIT_SHARE = 0.05;
export const TROUBLE_WAR_FACTOR = 2;

/** A war zone (m9-playtest4b item 2): on a mission, posted to a front, or on a world whose control is contested now. */
export function inWarZone(s: GameState): boolean {
  if (s.duty?.status === 'mission' || (s.duty?.posting && !s.duty.leave)) return true;
  const names = selectLocationChain(s, s.locations.currentId).map((l) => l.name);
  return names.length > 0 && selectControl(s, names).some((c) => c.side === 'contested');
}
/** Trouble that can hit the character, as a hazard (the rest, a quarrel or a thief, never wounds them). */
const TROUBLE_HAZARD: Readonly<Record<string, HazardType>> = { 'a training accident in the halls': 'impact', 'a malfunctioning training droid in the salle': 'impact', 'a fire in a workshop': 'fire', 'a speeder crash nearby': 'crash', 'a fire in a nearby building': 'fire' };

/** The latest timeline event on record by a day, in words ("the Treaty of Coruscant is signed"), or null. */
function latestNews(s: GameState, day: number): string | null {
  const rows = Object.entries(s.world.network?.events ?? {}).filter(([, r]) => r.day <= day && r.status !== 'waiting' && r.status !== 'cancelled');
  const last = rows.sort((a, b) => b[1].day - a[1].day)[0];
  const def = last ? WORLD_NETWORK.events.find((e) => e.id === last[0]) : undefined;
  return def ? def.title.replace(/\.$/, '') : null;
}

const pick = <T>(list: readonly T[], u: number): T => list[Math.min(list.length - 1, Math.floor(u * list.length))]!;

/** A senior of the character's own Order whom the character knows: the master first, else a Master or Knight. */
function seniorOf(s: GameState): { id: string | null; name: string } {
  const masterId = s.ranks.masterId;
  if (masterId && selectNpc(s, masterId)?.status === 'active') return { id: masterId, name: selectNpc(s, masterId)!.name };
  // Someone here (m9-playtest5 item 13): a Master at the Temple never summons the character on another world.
  const order = s.character.path === 'sith' ? 'sith' : 'jediOrder';
  const roles = s.character.path === 'sith' ? ['sithLord'] : ['jediMaster', 'jediKnight'];
  const known = selectNpcs(s).filter((n) => n.status === 'active' && n.factionId === order && roles.includes(n.role) && selectNpcHere(s, n)).sort((a, b) => a.id.localeCompare(b.id));
  if (known.length) return { id: known[0]!.id, name: known[0]!.name };
  const r = s.ranks.rank;
  if (s.character.path === 'sith') return { id: null, name: r === 'acolyte' ? 'an Overseer of the academy' : 'your Lord' };
  return { id: null, name: r === 'initiate' ? "your clan's instructor" : r === 'padawan' ? 'the Temple Battlemaster' : 'a member of the Council' };
}

const REASONS: Readonly<Record<string, readonly string[]>> = {
  initiate: ['an assessment of your lightsaber forms', 'an assessment of your Force control', 'a Temple duty: helping in the Archives for the day', 'a Temple duty: tending the Room of a Thousand Fountains', 'a Temple duty: watching over the youngest clan at their lessons', 'a word about your conduct in the training halls'],
  acolyte: ['an assessment of your warblade forms', 'an assessment before the Overseers', 'a duty at the academy: the tomb-keepers need hands', 'a word about your standing among the acolytes'],
  padawan: ['a lesson your master has set aside time for', 'an assessment by the Battlemaster', 'a Temple duty: helping teach a clan of younglings', 'a Temple duty: a shift guarding the Archives'],
  apprentice: ["a lesson from your master", 'a test your master has prepared', 'a duty in your master’s holdings'],
  other: ['a word with you in person', 'an errand that needs a trusted hand', 'a question only you can answer'],
};

const NEWS: Readonly<Record<string, readonly string[]>> = {
  initiate: ['news from the Temple: a clanmate passed the Initiate Trials', 'news from the Temple: an old Master has returned from the field', 'news of the galaxy, heard in the Temple halls', 'news from the Temple: the clans are to be reorganised'],
  acolyte: ['news from the academy: an acolyte was killed in a duel', 'rumours of a Lord seeking apprentices', 'news of the war, heard in the academy halls'],
  other: ['news of the galaxy', 'word of someone you know', 'news from home'],
};

const TROUBLE: Readonly<Record<string, readonly string[]>> = {
  home: ['a training accident in the halls', 'a quarrel among the younglings', 'a malfunctioning training droid in the salle', 'a fire in a workshop'],
  away: ['a brawl in the street', 'a speeder crash nearby', 'a fire in a nearby building', 'a thief caught in the crowd'],
};

/** A posting's summonses (m9-playtest6 item 3): the front's own duties (invented). */
const POSTED_REASONS: readonly string[] = ['a briefing on the enemy’s movements', 'a council of the officers before the next operation', 'a watch on the perimeter', 'a report on the last engagement', 'a word with you about your duties at the front'];
/** Where at a posting's base a summons calls the character: the base itself, by what it is for. */
function postedPlace(baseName: string, why: string): string {
  if (/watch|perimeter/.test(why)) return `the perimeter of ${baseName}`;
  if (/briefing|council|report/.test(why)) return `the command room of ${baseName}`;
  return baseName;
}

/** Where in the home base a summons calls the character (m9-playtest2 item 14): read from its reason (invented). */
function placeFor(why: string): string {
  if (/archives/i.test(why)) return 'the Archives';
  if (/fountains/i.test(why)) return 'the Room of a Thousand Fountains';
  if (/younglings|youngest clan|teach a clan/i.test(why)) return 'the clan rooms';
  if (/force control|overseers|standing/i.test(why)) return /overseers|standing/i.test(why) ? 'the Overseers’ hall' : 'the meditation chambers';
  if (/forms|training halls|battlemaster|warblade|conduct/i.test(why)) return 'the training halls';
  return 'their quarters';
}

export function significantContent(s: GameState, kind: string, day: number, base: { summary: string; refs: string[] }, hitShare?: number): EventContent {
  const [u] = nextFloat(seedRng(`${s.meta.campaignId}:${day}:${kind}:content`));
  const rank = s.ranks.rank;
  const home = selectHomeBase(s);
  const here = selectLocationChain(s, s.locations.currentId)[0]?.name ?? 'here';
  const where = home ? home.name : here;
  if (kind === 'summons') {
    const who = seniorOf(s);
    // Posted to a front (m9-playtest6 item 3: "summons you to the flagship: a Temple duty: helping teach younglings"): a duty of the
    // posting, at the base. Away from the posting, the absence rule's summons is the one; no rolled summons then.
    const posting = s.duty?.posting && !s.duty.leave ? s.duty.posting : null;
    if (posting) {
      if (!selectAtHome(s)) return { summary: base.summary, answer: null, refs: base.refs, none: true };
      const why = pick(POSTED_REASONS, u);
      const sum = `${who.name.charAt(0).toUpperCase()}${who.name.slice(1)} summons you to ${postedPlace(posting.base.name, why)}: ${why}`;
      return { summary: sum.slice(0, 200), answer: `Answer the summons (${who.name})`.slice(0, 80), refs: who.id ? [who.id] : [] };
    }
    // The Trials opening is the summons when they have just opened for an Initiate (A9).
    const trials = rank === 'initiate' && selectTrialBlock(s, 'initiate') === null;
    const why = trials ? 'the Initiate Trials are open to you' : pick(REASONS[rank] ?? REASONS['other']!, u);
    // Already there (m9-playtest2 item 14): "to the training halls", never "to the Jedi Temple" while at the Temple.
    const there = selectAtHome(s);
    const place = there ? placeFor(why) : where;
    const sum = `${who.name.charAt(0).toUpperCase()}${who.name.slice(1)} summons you to ${place}: ${why}`;
    return { summary: sum.slice(0, 200), answer: `Answer the summons (${who.name})`.slice(0, 80), refs: who.id ? [who.id] : [] };
  }
  if (kind === 'visitor') {
    // The news named (m9-playtest4 item 8: "news of the galaxy, heard in the Temple halls" said nothing): the latest timeline event on
    // record by today, else the list's own concrete lines.
    const latest = latestNews(s, day);
    const vague = (x: string): boolean => /news of the (?:galaxy|war)/.test(x);
    const list = NEWS[rank] ?? NEWS['other']!;
    const drawn = pick(list, u);
    const news = vague(drawn) ? (latest ? `news of the galaxy: ${latest}` : pick(list.filter((x) => !vague(x)), u)) : drawn;
    // The same news is brought once (m9-playtest5b item 6: three visitors in a row brought the same timeline line): a line an earlier
    // visitor told is passed over for the next one not yet told; with none left, nobody comes with news (`none`).
    const told = s.world.log.filter((x) => x.kind === 'visitor' || x.kind === 'visitorNoted').map((x) => x.summary);
    const fresh = (x: string): boolean => !told.some((t) => t.endsWith(`with ${x}`));
    const order = [news, ...(latest ? [`news of the galaxy: ${latest}`] : []), ...list.slice(list.indexOf(drawn) + 1), ...list.slice(0, list.indexOf(drawn))].filter((x) => !vague(x) || x.includes(': '));
    const chosen = order.find(fresh);
    if (!chosen) return { summary: base.summary, answer: null, refs: base.refs, none: true };
    return { summary: `${base.summary.replace(/ with urgent news$/, '')} with ${chosen}`.slice(0, 200), answer: null, refs: base.refs };
  }
  if (kind === 'trouble') {
    const atHome = home !== null && selectLocationChain(s, s.locations.currentId).some((l) => l.name === home.name);
    const list = TROUBLE[atHome ? 'home' : 'away']!;
    // m9-playtest4 item 7: trouble nearby passes the character by unless they step in; only the code's own draw puts them in it, and
    // then the stop line says so ("you're caught in a speeder crash") and the code resolves the hazard. The hit is drawn first
    // (m9-playtest4b item 2: the share is of all trouble), then a kind that can hurt.
    const [v] = nextFloat(seedRng(`${s.meta.campaignId}:${day}:trouble:hit`));
    const hurts = list.filter((x) => TROUBLE_HAZARD[x]);
    if (hurts.length && v < (hitShare ?? TROUBLE_HIT_SHARE * (inWarZone(s) ? TROUBLE_WAR_FACTOR : 1))) {
      const what = pick(hurts, u);
      return { summary: `You're caught in ${what.replace(/\s+nearby$/, '')} (${here})`.slice(0, 200), answer: null, refs: [], hazard: { type: TROUBLE_HAZARD[what]!, severity: 1, cause: what } };
    }
    const what = pick(list, u);
    return { summary: `Trouble breaks out nearby: ${what} (${here}); it touches you only if you step in`.slice(0, 200), answer: null, refs: [] };
  }
  return { summary: base.summary, answer: null, refs: base.refs };
}
