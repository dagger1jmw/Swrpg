// Combat in the turn (architecture §4 step b; D-145, D-146): the combat action a turn resolves, and the draft the
// narration and the UI read. Pure.
import { QUIET_LINES, QUIET_LINES_RANGED, fillLine, type LineSide } from '../data/combatLines';
import { RANGED_WEAPONS } from '../data/weapons';
import { normalizeEffort, type WeaponKind } from '../data/health.config';
import { isNarratedBeat, type BeatReason } from '../data/combat.config';
import type { Intent } from '../ai/schemas/intent';
import type { ForceActionKind } from '../engine/combatForce';
import { inCover, isRanged, partText, type DuelContext, type DuelState, type ExchangeRecord } from '../engine/duel';
import { bandsLine, terrainLine } from '../engine/bands';
import { constraintLine } from '../engine/forceHold';
import { isDying, isIncapacitated, statusLabel, type Wound } from '../engine/wounds';
import { lastingState, type LastingInjury } from '../engine/lasting';
import type { ActiveFight, FightSummary } from '../features/combat/selectors';
import type { GameState } from '../state/gameState';
import type { CombatActionInput } from './record';
import { COMBAT_WORD_GROUPS, EFFORT_WORDS, FORCE_CLAUSE_WORDS, FORCE_GESTURE, FORM_WORDS, MOVE_WORDS, OBJECT_WORDS, REDIRECT_WORDS, SPEECH_WORDS, STRIKE_WORDS } from '../data/combatWords';
import { APPLICATION_BY_ID, COMBAT_APPLICATIONS } from '../data/forceTechniques';

/**
 * Natural combat words (D-179): the typed text (or a choice's label) read against the configured word groups and form
 * names. Returns a posture action (stance, a take-position attempt, the form named: the handler switches or stays; defend
 * wording: the defend action, m9-fix-parry) or null when nothing matches. Whole words and phrases; the earliest stance word
 * wins. Defend words never set a stance: a stance comes only from a stance the player names or the attack and evade groups.
 */
export function combatWordsAction(text: string): Record<string, unknown> | null {
  // A redirect clause ("deflect the bolts back at the thugs") is the redirect action, not a defend word (m9-fix-deflect).
  const all = clausesOf(text);
  if (all.some(isRedirectClause)) text = all.filter((c) => !isRedirectClause(c)).join(' , ');
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9' -]+/g, ' ').replace(/\s+/g, ' ')} `;
  const at = (phrase: string): number => {
    const i = t.indexOf(` ${phrase} `);
    return i < 0 ? Infinity : i;
  };
  // Moving between bands (m9-distances, D-721): backing off, Force Speed, a leap, or closing in with no blow named (a blow named is a strike
  // step, and the strike closes the distance itself).
  const move = moveFromWords(t);
  if (move) return move;
  let stance: { value: string; at: number } | null = null;
  let takePosition = false;
  let defend = false;
  let matched = false;
  for (const g of COMBAT_WORD_GROUPS) {
    const first = Math.min(...g.words.map(at));
    if (first === Infinity) continue;
    matched = true;
    if (g.takePosition) takePosition = true;
    if (g.defend) defend = true;
    if (g.stance && (!stance || first < stance.at)) stance = { value: g.stance, at: first };
  }
  // A stance the player names outright ("defensively", "on the offensive").
  for (const [phrase, value] of Object.entries(NAMED_STANCES)) {
    const i = at(phrase);
    if (i !== Infinity && (!stance || i < stance.at)) stance = { value, at: i };
  }
  if (defend) return { action: 'posture', defend: true, ...(stance ? { stance: stance.value } : {}), ...(takePosition ? { position: true } : {}), ...(formIn(at) ? { form: formIn(at) } : {}) };
  const form = formIn(at);
  if (!matched && !form && !stance) return null;
  return { action: 'posture', ...(stance ? { stance: stance.value } : {}), ...(takePosition ? { position: true } : {}), ...(form ? { form } : {}) };
}

/** A move in the player's words (D-721), or null: retreat, Force Speed or Jump (onto a height), or an advance with no blow named. */
export function moveFromWords(text: string): Record<string, unknown> | null {
  const t = text.startsWith(' ') ? text : ` ${text.toLowerCase().replace(/[^a-z0-9' -]+/g, ' ').replace(/\s+/g, ' ')} `;
  const any = (ws: readonly string[]): boolean => ws.some((w) => t.includes(` ${w} `));
  const retreat = any(MOVE_WORDS.retreat);
  const speed = any(MOVE_WORDS.speed);
  const jump = any(MOVE_WORDS.jump) && !any(MOVE_WORDS.inPlace);
  const advance = any(MOVE_WORDS.advance);
  if (!retreat && !speed && !jump && !advance) return null;
  const via = speed ? 'speed' : jump ? 'jump' : 'run';
  const blow = STRIKE_WORDS.some((w) => t.includes(` ${w} `));
  if (!retreat && via === 'run' && blow) return null;
  const onto = jump && any(MOVE_WORDS.onto);
  return { action: 'move', move: retreat ? 'retreat' : onto && !advance ? 'hold' : 'advance', via, ...(onto ? { onto: true } : {}) };
}

/** Stances named outright (m9-fix-parry): the words, not the defend group, set the stance. */
const NAMED_STANCES: Readonly<Record<string, string>> = {
  aggressive: 'aggressive', aggressively: 'aggressive', 'on the offensive': 'aggressive',
  defensive: 'defensive', defensively: 'defensive', 'on the defensive': 'defensive',
  balanced: 'balanced', 'balanced stance': 'balanced',
};

/** The earliest form the text names (FORM_WORDS), or null. */
function formIn(at: (phrase: string) => number): string | null {
  let form: { id: string; at: number } | null = null;
  for (const [phrase, id] of Object.entries(FORM_WORDS)) {
    const i = at(phrase);
    if (i !== Infinity && (!form || i < form.at)) form = { id, at: i };
  }
  return form?.id ?? null;
}

/** Defend words (m9-fix-parry): a clause with one, and no attack, Force action or redirect, is a defend step. */
const DEFEND_WORDS = COMBAT_WORD_GROUPS.filter((g) => g.defend).flatMap((g) => g.words);
export function isDefendClause(clause: string): boolean {
  // A Force gesture ("hold out my hand") is never a defend word (D-210).
  const c = withoutGestures(clause);
  return !isRedirectClause(clause) && DEFEND_WORDS.some((w) => has(c, w));
}

type StepLike = { kind: string; action?: string } & Record<string, unknown>;

/** The text as clauses in order (split on then, commas, semicolons, full stops and "and"), lower case. */
export function clausesOf(text: string): string[] {
  const t = text.toLowerCase().replace(/[^a-z0-9' -]+/g, (m) => (/[,;.!?]/.test(m) ? ' | ' : ' '));
  return t
    .split(/\||\bthen\b|\band\b|\bbefore\b|\bafter that\b/)
    .map((c) => ` ${c.replace(/\s+/g, ' ').trim()} `)
    .filter((c) => c.trim().length > 0);
}
const has = (clause: string, phrase: string): boolean => clause.includes(` ${phrase} `);
/** A clause with its Force gestures taken out ("i thrust out my hand" -> "i "): a gesture is never a strike (D-210). */
const withoutGestures = (clause: string): string => clause.replace(FORCE_GESTURE, ' ').replace(/\s+/g, ' ');

/** Defend and evade words: a clause with one is not an attack ("I parry his strike"). */
const DEFENSIVE = COMBAT_WORD_GROUPS.filter((g) => g.id === 'defend' || g.id === 'evade').flatMap((g) => g.words);
/** Words before an attack word that make it a noun ("his strike", "the blow"). */
const NOUN_BEFORE = ['his', 'her', 'their', 'its', 'the', 'a', 'an', 'incoming', 'every', 'each'];
/** An attack clause: an attack verb used as a verb, and no defend or evade word. */
export function isStrikeClause(clause: string): boolean {
  const c = withoutGestures(clause);
  if (DEFENSIVE.some((w) => has(c, w))) return false;
  return STRIKE_WORDS.some((w) => has(c, w) && !NOUN_BEFORE.some((n) => has(c, `${n} ${w}`)));
}

/**
 * A clause that sends blaster bolts back at someone (Jared, m9-fix-deflect; data/combatWords REDIRECT_WORDS): "deflect the
 * blaster bolts back at the thugs", "reflect his shots back", "send the fire back at the droid", "redirect the bolts".
 */
export function isRedirectClause(clause: string): boolean {
  const c = ` ${clause.toLowerCase().replace(/[^a-z0-9' -]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
  const w = REDIRECT_WORDS;
  if (w.never.test(c)) return false;
  if (w.always.test(c)) return w.bolt.test(c) || w.back.test(c);
  if (w.deflect.test(c)) return w.back.test(c) || w.aimedAt.test(c);
  return w.withBolt.test(c) && w.bolt.test(c) && w.back.test(c);
}

/** True when the typed text is the player talking (quoted speech or a speech verb), D-216. */
export function saysSpeech(text: string): boolean {
  if (/["\u201c\u201d]/.test(text)) return true;
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9' -]+/g, ' ').replace(/\s+/g, ' ')} `;
  return SPEECH_WORDS.some((w) => t.includes(` ${w} `));
}

/** The terrain tag of an object a clause names ("a heavy rock" -> looseRock), or null (D-216). */
export function objectIn(clause: string): string | null {
  for (const [tag, words] of Object.entries(OBJECT_WORDS)) if (words.some((w) => has(clause, w))) return tag;
  return null;
}

/** The Force step action a clause names, or null. An application named (a Force Wave) is its action (m9-playtest8 item 3). */
export function forceActionIn(raw: string): string | null {
  // Meeting a Force power is a defence, not using it (m9-overnight 1E10: "Deflect the lightning with your lightsaber and press the attack"
  // logged "Force lightning: FAILED (you don't know Force Lightning)").
  if (FORCE_DEFENDED.test(withoutGestures(raw))) return null;
  return forceWordIn(raw);
}

/** The Force action a clause's words name, defended or not. */
function forceWordIn(raw: string): string | null {
  const clause = withoutGestures(raw);
  const app = applicationIn(clause);
  if (app) return app.action;
  for (const [action, words] of Object.entries(FORCE_CLAUSE_WORDS)) if (words.some((w) => has(clause, w))) return action;
  return null;
}

/** How hard the words push a Force action (m9-overnight 1A1, EFFORT_WORDS): allOut, heavy (strong) or light; null when they do not say. */
export function effortIn(text: string): 'allOut' | 'heavy' | 'light' | null {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9' -]+/g, ' ').replace(/\s+/g, ' ')} `;
  for (const [re, e] of EFFORT_WORDS) if (re.test(t)) return e;
  return null;
}

/** A defensive verb against a Force power in the same clause: deflect, catch or absorb the lightning, resist the choke, brace against a Push. */
const FORCE_DEFENDED = /\b(?:deflect\w*|catch\w*|caught|absorb\w*|block\w*|parr(?:y|ies|ied|ying)|resist\w*|brac\w+|withstand\w*|weather\w*|endur\w*|shrug\w* off|dodg\w*|evad\w*|duck\w*|tutaminis|break free|breaking free|fight off|throw off|counter\w*)\b/;

/** Words that open a clause without being its subject ("as the Sith hurls ...", "when he lunges ..."). */
const SUBORDINATE = /^\s*(?:as|when|while|whilst|after|once|if|because|since|just as|even as|so)\s+/;
/** A third-person subject ("the Sith", "he", "Varn" read as a name by the caller's opponents is not needed: a determiner or pronoun). */
const THIRD_SUBJECT = /^\s*(?:he|she|they|it|his|her|their|its|the|a|an|this|that|one|another|both|each|every|all|some|my opponent|my enemy|my foe|my master|the master|master [a-z'-]+|darth [a-z'-]+|lord [a-z'-]+)\b/;
/**
 * A clause that tells someone else's action (m9-playtest8b item 5): a third-person subject first (after "as", "when" and the like) and no
 * "I" in it ("the sith hurls a force push at me"). "I push him back", "push him back" and "my blade sweeps low" are the player's.
 */
export function othersClause(clause: string): boolean {
  const c = ` ${clause.toLowerCase().replace(/[^a-z0-9' -]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
  if (/ (?:i|i'm|i'll|i've|i'd|let me|myself) /.test(c)) return false;
  const body = c.replace(SUBORDINATE, ' ');
  if (/^\s*my (?:blade|saber|lightsaber|hand|hands|fist|fists|foot|strike|power|push|grip)\b/.test(body)) return false;
  // Aimed at the player ("... at me", "... into me") is someone else's whatever the subject.
  if (/ (?:at|into|toward|towards|against|on) me /.test(c)) return true;
  // The player's own power told as the subject ("the Force slams him back", "a wave of force hurls them") is the player's.
  if (/^\s*(?:the|a|an) (?:force|wave|surge|blast|burst|pulse|wall|shockwave|current|push)\b/.test(body)) return false;
  // A Force action named as a noun phrase, with words before it (m9-overnight 1A1: "An all-out Force Push, holding nothing back" read as
  // someone else's Push, so the player's Push step was dropped and the intent's redirect kept): the player's.
  if (/^\s*(?:a|an)\s+(?:[a-z'-]+\s+){0,3}(?:force\s+)?(?:push|wave|blast|pull|shove|choke|grip|lightning|repulse|throw)\b/.test(body)) return false;
  return THIRD_SUBJECT.test(body);
}

/** Each combat application's name in lower case, longest first ("force shockwave" before "force shock"). */
const APP_NAMES: readonly { name: string; appId: string; action: string }[] = Object.entries(COMBAT_APPLICATIONS)
  .map(([appId, action]) => ({ name: (APPLICATION_BY_ID.get(appId)?.name ?? appId).toLowerCase(), appId, action }))
  .sort((a, b) => b.name.length - a.name.length);

/**
 * The application a clause names by its name (m9-playtest8 item 3, D-719): "I unleash a Force Wave" is the Push application Force Wave.
 * Plain words for the base action ("push", "throw a rock") name none.
 */
export function applicationIn(raw: string): { appId: string; action: string } | null {
  const clause = withoutGestures(` ${raw.toLowerCase().replace(/[^a-z0-9' -]+/g, ' ')} `);
  const hit = APP_NAMES.find((a) => has(clause, a.name));
  return hit ? { appId: hit.appId, action: hit.action } : null;
}

/**
 * Attack verbs are strike steps (D-191). The player's text read clause by clause: each clause with an attack verb and no
 * Force action is one strike, in the player's order. When the intent's steps have fewer strikes than the text, the
 * missing strikes are inserted where the text puts them (the intent call sometimes folds "driving heavy strikes" into
 * the aggressive stance). A Force action the text names that the intent left out is added the same way. Returns the
 * steps unchanged when nothing is missing; at most `max` steps.
 */
/** The player's own words for a stance: the word groups' stances (D-179) or the stance named outright. */
const STANCE_NAMED = /\b(aggressive|aggressively|defensive|defensively|balanced|stance|on the offensive|on the defensive)\b/i;

/** The Force actions effort moves (a Push, a throw, a choke, lightning). */
const EFFORT_ACTIONS = new Set(['push', 'throw', 'choke', 'lightning']);

export function reconcileSteps(text: string, steps0: readonly StepLike[], max: number): StepLike[] {
  const mine = clausesOf(text).filter((c) => !othersClause(c));
  const forceClauses = mine.filter((c) => !isRedirectClause(c) && forceActionIn(c) !== null);
  // The intent's redirect with no redirect clause in the words and a Force action named (m9-overnight 1A1: "an all-out Force Push, holding
  // nothing back" read as a redirect) is dropped: the words are the authority.
  const noRedirect = forceClauses.length > 0 && !mine.some(isRedirectClause);
  // A Force power the words only defend against (m9-overnight 1E10) is no step of the player's.
  const defendedOnly = new Set(mine.filter((c) => FORCE_DEFENDED.test(withoutGestures(c))).map(forceWordIn).filter((x): x is string => x !== null && !forceClauses.some((c) => forceActionIn(c) === x)));
  const steps1 = defendedOnly.size ? steps0.filter((x) => !(x.kind === 'forceAction' && defendedOnly.has(String(x.action)))) : steps0;
  const out = reconcileStepsBase(text, noRedirect ? steps1.filter((x) => x.kind !== 'redirect') : steps1, max);
  // How hard (m9-overnight 1A1): the effort its own clause names, else the effort the words name when there is one Force action.
  const perClause = forceClauses.map((c) => effortIn(c));
  const whole = effortIn(mine.join(' '));
  let k = 0;
  const forceSteps = out.filter((x) => x.kind === 'forceAction').length;
  return out.map((x) => {
    if (x.kind !== 'forceAction') return x;
    const e = perClause[k++] ?? (forceSteps === 1 ? whole : null);
    return e && EFFORT_ACTIONS.has(String(x.action)) ? { ...x, effort: e } : x;
  });
}

function reconcileStepsBase(text: string, steps0: readonly StepLike[], max: number): StepLike[] {
  // A stance the intent added that the words never asked for is dropped (D-242; pass 3: "dive behind a stack of
  // crates" and "keep low" became defensive stance steps, which then stayed set). The word groups' stances stay.
  const askedStance = STANCE_NAMED.test(text) || combatWordsAction(text)?.['stance'] !== undefined;
  const all = clausesOf(text);
  // The opponent's actions the words describe (m9-playtest8b item 5: "The Sith ... hurls a Force Push at me" was resolved as the player's
  // own Push): never the player's steps. An intent Force step that only such a clause names is dropped.
  const theirs = all.filter(othersClause);
  const mine = all.filter((c) => !othersClause(c));
  const theirForce = theirs.map((c) => forceActionIn(c)).filter((x): x is string => x !== null);
  const myForce = mine.map((c) => forceActionIn(c)).filter((x): x is string => x !== null);
  let extra = steps0.filter((x) => x.kind === 'forceAction').length - myForce.length;
  const steps = (askedStance ? steps0 : steps0.filter((x) => x.kind !== 'stance')).filter((x) => {
    if (extra <= 0 || x.kind !== 'forceAction' || !theirForce.includes(String(x.action)) || myForce.includes(String(x.action))) return true;
    extra--;
    return false;
  });
  const raw = mine.map((c) => {
    const redirect = isRedirectClause(c);
    const force = redirect ? null : forceActionIn(c);
    const strike = !redirect && isStrikeClause(c);
    // Defending is an action (m9-fix-parry): "parry his strike", "stand my ground", "wait for an opening".
    const defend = !redirect && !force && !strike && isDefendClause(c);
    return { force, strike, redirect, defend, object: objectIn(c), app: force ? applicationIn(c) : null };
  });
  // "lift a heavy rock with the Force and hurl it": the object is named in the clause before the throw (D-216). Defend
  // clauses in a row are one defend ("I stand my ground, waiting for an opening to parry his strike").
  const clauses = raw.map((c, k) => {
    const x = c.force === 'throw' && !c.object && k > 0 && !raw[k - 1]!.force ? { ...c, object: raw[k - 1]!.object } : c;
    return x.defend && k > 0 && raw[k - 1]!.defend ? { ...x, defend: false } : x;
  });
  const wantDefend = clauses.filter((c) => c.defend).length;
  const haveDefend = steps.filter((x) => x.kind === 'defend').length;
  const wantStrikes = clauses.filter((c) => c.strike && !c.force).length;
  const haveStrikes = steps.filter((x) => x.kind === 'strike').length;
  const wantForce = clauses.filter((c) => c.force).length;
  const haveForce = steps.filter((x) => x.kind === 'forceAction').length;
  // Sending the bolts back (m9-fix-deflect): a redirect clause is a redirect step, never a strike at a ranged foe out of reach.
  const wantRedirect = clauses.filter((c) => c.redirect).length;
  // The objects named for throws reach steps the intent made without one (D-216).
  const objects = clauses.filter((c) => c.force === 'throw' && c.object).map((c) => c.object!);
  // The applications named (m9-playtest8 item 3): each goes on the intent's step of its action that has none.
  const apps = clauses.filter((c) => c.app).map((c) => c.app!);
  const withApps = (list: StepLike[]): StepLike[] => {
    const left = [...apps];
    return list.map((x) => {
      if (x.kind !== 'forceAction' || x['appId']) return x;
      const i = left.findIndex((a) => a.action === x['action']);
      return i < 0 ? x : { ...x, appId: left.splice(i, 1)[0]!.appId };
    });
  };
  if (wantStrikes <= haveStrikes && wantForce <= haveForce && wantRedirect === 0 && wantDefend <= haveDefend) {
    let k = 0;
    return withApps(steps.map((x) => (x.kind === 'forceAction' && x.action === 'throw' && !x['objectTag'] && objects[k] ? { ...x, objectTag: objects[k++] } : x)));
  }
  const out: StepLike[] = [];
  const queue = [...steps];
  const takeUntil = (pred: (x: StepLike) => boolean): StepLike | null => {
    const i = queue.findIndex(pred);
    if (i < 0) {
      // Nothing to match: the intent's leading stances, tactics and maneuvers keep their place before the inserted step.
      while (queue[0] && queue[0].kind !== 'forceAction' && queue[0].kind !== 'strike' && queue[0].kind !== 'redirect' && queue[0].kind !== 'defend') out.push(queue.shift()!);
      return null;
    }
    out.push(...queue.splice(0, i)); // steps the intent put before it (stances, maneuvers) keep their place
    return queue.shift()!;
  };
  for (const c of clauses) {
    if (c.force) {
      const f = takeUntil((x) => x.kind === 'forceAction');
      const named = c.force === 'throw' ? c.object : null;
      // A throw keeps the object the player named (D-216), unless the intent named one.
      const step0 = f ? (named && f.action === 'throw' && !f['objectTag'] ? { ...f, objectTag: named } : f) : { kind: 'forceAction', action: c.force, ...(named ? { objectTag: named } : {}) };
      // A named application is the step (a Force Wave the intent read as a parry or a plain Push, m9-playtest8 item 3).
      out.push(c.app ? { ...step0, action: c.app.action, appId: c.app.appId } : step0);
    } else if (c.redirect) {
      // The intent's step for this clause (a redirect, or the strike it misread it as: "stance defensive, strike aimed at
      // the torso" for "deflect the bolts back at the thugs") becomes the redirect.
      takeUntil((x) => x.kind === 'redirect' || x.kind === 'strike');
      out.push({ kind: 'redirect' });
    } else if (c.strike) {
      const st = takeUntil((x) => x.kind === 'strike');
      out.push(st ?? { kind: 'strike' });
    } else if (c.defend) {
      const d = takeUntil((x) => x.kind === 'defend');
      out.push(d ?? { kind: 'defend' });
    }
  }
  // With redirect or defend clauses the text is the authority: no extra redirect or defend, and no strike the words never
  // asked for (m9-fix-deflect, m9-fix-parry).
  out.push(...queue.filter((x) => !((wantRedirect > 0 && x.kind === 'redirect') || (wantDefend > 0 && x.kind === 'defend') || ((wantRedirect > 0 || wantDefend > 0) && x.kind === 'strike' && wantStrikes === 0))));
  return out.slice(0, max);
}

/**
 * The opponent the typed text aims at (D-212): a full name ("Duelist 2", "B1 battle droid 3"), else the kind noun of an
 * opponent who faces the player ("the nearest droid"), preferring a noun inside an attack clause, then the last one
 * named before it. Opponents fighting an ally or out are never picked. Null when the text names none.
 */
export function targetFromText(text: string, opponents: readonly { id: string; name: string; out: boolean; engagedElsewhere: boolean; minion: boolean }[]): string | null {
  const live = opponents.filter((o) => !o.out && !o.engagedElsewhere);
  const nounsOf = (o: (typeof live)[number]): string[] => {
    const words = o.name.toLowerCase().replace(/\s+\d+$/, '').split(/\s+/);
    return o.minion ? [words[words.length - 1]!] : words.filter((w) => w.length >= 4);
  };
  const clauses = clausesOf(text);
  const firstStrike = clauses.findIndex((c) => isStrikeClause(c) || forceActionIn(c) !== null || isRedirectClause(c));
  // A full name ("B1 battle droid 4") outranks a bare noun ("droid") in the same clause.
  const mentions: { id: string; clause: number; at: number; full: boolean }[] = [];
  clauses.forEach((c, k) => {
    for (const o of live) {
      const f = c.indexOf(` ${o.name.toLowerCase()} `);
      if (f >= 0) mentions.push({ id: o.id, clause: k, at: k * 1000 + f, full: true });
      for (const n of nounsOf(o)) {
        const i = Math.max(c.indexOf(` ${n} `), c.indexOf(` ${n}s `));
        if (i >= 0) mentions.push({ id: o.id, clause: k, at: k * 1000 + i, full: false });
      }
    }
  });
  if (!mentions.length) return null;
  const pick = (ms: typeof mentions): string | null => {
    if (!ms.length) return null;
    const clause = ms[0]!.clause;
    const same = ms.filter((m) => m.clause === clause);
    return (same.find((m) => m.full) ?? same[0]!).id;
  };
  const inStrike = pick(mentions.filter((m) => m.clause === firstStrike));
  if (inStrike) return inStrike;
  const before = mentions.filter((m) => firstStrike < 0 || m.clause < firstStrike).sort((a, b) => b.at - a.at);
  return pick(before) ?? pick(mentions)!;
}

/** The combat payload with the text's attack verbs and Force actions made sure of (D-191). */
export function reconcileCombatPayload(text: string | undefined, payload: Record<string, unknown>, max: number): Record<string, unknown> {
  if (!text) return payload;
  const a = payload['action'];
  let steps: StepLike[];
  if (a === 'sequence') steps = (payload['steps'] as StepLike[]) ?? [];
  else if (a === 'force') {
    const f = payload['force'] as { kind: string; effort?: string; objectTag?: string };
    steps = [{ kind: 'forceAction', action: f.kind, ...(f.effort ? { effort: f.effort } : {}), ...(f.objectTag ? { objectTag: f.objectTag } : {}) }];
  } else if (a === 'continue' || a === 'posture' || a === 'clarify' || a === 'aim') steps = [];
  else return payload;
  const next = reconcileSteps(text, steps, max);
  // A Force action the words only defend against, and nothing else asked (m9-overnight 1E10): the next beat, not the power.
  if (a === 'force' && !next.length) return { action: 'continue' };
  // Same steps (not only the same count: a misread strike turned into a redirect keeps the length, m9-fix-deflect).
  if (JSON.stringify(next) === JSON.stringify(steps) && a !== 'posture' && a !== 'clarify' && a !== 'continue' && a !== 'aim') return payload;
  const acts = next.some((x) => x.kind === 'strike' || x.kind === 'forceAction' || x.kind === 'redirect');
  // Defend only (m9-fix-parry): a posture keeps its form and position and defends itself (its defend flag); anything else
  // becomes the defend sequence ("Parry" read by the intent as a lone defensive stance).
  if (!acts && !(next.some((x) => x.kind === 'defend') && a !== 'posture')) return payload;
  // A posture's stance goes first; an aim goes on the first strike.
  const pre: StepLike[] = a === 'posture' && payload['stance'] ? [{ kind: 'stance', stance: payload['stance'] }] : [];
  const aim = a === 'aim' ? payload['part'] : undefined;
  let aimed = false;
  const withAim = next.map((x) => (aim && !aimed && x.kind === 'strike' ? ((aimed = true), { ...x, aim }) : x));
  return { action: 'sequence', steps: [...pre, ...withAim].slice(0, max) };
}

export interface CombatFighterView {
  id: string;
  name: string;
  vitality: number;
  maxVitality: number;
  status: string;
  out: boolean;
  engagedElsewhere: boolean;
  minion: boolean;
  weapon: string;
  form: string | null;
  /** Limbs already severed (this fight or before): the narration may mention them (D-197). */
  lostParts: string[];
  /** Body parts of every wound the fighter has now (the wound location check). Absent on older drafts. */
  woundParts?: string[];
  /** The lightsaber's blade colour while it is in hand (D-205), else null. */
  bladeColor?: string | null;
  /** Body armor (D-216): none, light, medium or heavy, and whether it turns a lightsaber (beskar). Absent on older drafts. */
  armor?: string;
  saberResistant?: boolean;
  /** Strike intent (D-260): kill, disarm or capture; NPC fighters only. */
  intent?: string;
  /** A capturing fighter's subduing means (D-262). */
  subdue?: string;
  /** The weapon's and the armor's own names ("amphistaff", "vonduun crab armor"; pass 4 issue 12). */
  weaponName?: string;
  armorName?: string;
  /** Outside the Force (D-192, D-447: the Yuuzhan Vong): no Push, Choke or mind trick touches them; lightning and thrown objects do. */
  outsideForce?: boolean;
  /** What the body can no longer do (D-237): "cannot stand: severed left leg", "no right arm". Absent on older drafts. */
  lasting?: { cannotStand: boolean; missing: string[]; text: string[] };
  /** The range band from the player (m9-distances, D-721); absent for the player and in fights without bands. */
  band?: string;
}

export interface CombatDraft {
  fightId: string;
  /** The fight began this turn (from a deferred combatStarted or a fight intent). */
  started: boolean;
  /** This turn's exchanges (roll cards). */
  records: ExchangeRecord[];
  /** Every exchange since the last narrated beat (D-145: one narration covers them all). */
  narrate: ExchangeRecord[];
  beat: string | null;
  /** A quiet beat: no AI call; the feed shows the roll cards and `quietLine`. */
  quiet: boolean;
  quietLine: string | null;
  ended: { outcome: string; reason: string; playerFate: string | null; captors?: { group: string; kind: string | null; standing: number; names: string[] }; hold?: FightSummary['hold']; forceShares?: FightSummary['forceShares'] } | null;
  /** A sparring session (D-168): bouts won, lost and unfinished, how it ended, and any real injury. */
  session: { won: number; lost: number; unfinished: number; ended: string | null; injuries: string[]; exchanges?: number } | null;
  advantage: number;
  fighters: CombatFighterView[];
  notes: string[];
  /** Both sides shoot from behind cover (D-243); absent when not. */
  cover?: boolean;
  /** Who stands where (m9-distances, D-721): "2 Line troopers at short range, in cover; Darth Vexis at close". Absent without bands. */
  bands?: string;
  /** The terrain by band (D-721): "close: crates and containers; every band: debris". Absent without bands. */
  terrainBands?: string;
  /** A Force user's hold still on at the end of this passage (m9-sith-vs-mundane 2b): "Darth Vex holds the choke on Kara (exchange 3)". */
  holdNow?: string;
  /** A scene constraint standing (m9-sith-vs-mundane 3): what the foe must protect and what it will not do. */
  constraint?: string;
}

const FORCE_KINDS: Readonly<Record<string, ForceActionKind>> = { forcePush: 'push', forceChoke: 'choke', forceLightning: 'lightning', telekinesis: 'throw', mindTrick: 'mindTrick', saberThrow: 'saberThrow', recall: 'recall' };

/** The combat action an intent asks for in a fight (typed input): a sequence, a Force action, a tactic, or the next beat. */
export function combatActionFromIntent(intent: Intent | null): Record<string, unknown> {
  if (intent?.sequence?.length) return { action: 'sequence', steps: intent.sequence };
  if (intent?.forceAbility && FORCE_KINDS[intent.forceAbility]) return { action: 'force', force: { kind: FORCE_KINDS[intent.forceAbility], ...(normalizeEffort(intent.effort) ? { effort: normalizeEffort(intent.effort) } : {}) } };
  if (intent?.tactic) return { action: 'tactic', tactic: intent.tactic };
  // "Go for his head": the next strike is aimed (D-171).
  if (intent?.aim) return { action: 'aim', part: intent.aim };
  return { action: 'continue' };
}

/** The combatAction event payload for a beat button. */
export function combatActionFromBeat(b: CombatActionInput): Record<string, unknown> {
  const { action, ...rest } = b;
  return { action, ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)) };
}

const view = (f: DuelState['a']): CombatFighterView => ({
  id: f.id,
  name: f.name,
  vitality: Math.round(f.vitality * 10) / 10,
  maxVitality: Math.round(f.maxVitality * 10) / 10,
  // A droid is destroyed or disabled, never dying (issue 21).
  status: f.forceTraits?.includes('droid')
    ? f.dead ? 'Destroyed' : f.out || isDying(f.wounds as Wound[]) || isIncapacitated(f.wounds as Wound[]) ? 'Disabled' : statusLabel(f.wounds as Wound[])
    : f.dead ? 'Dead' : isDying(f.wounds as Wound[]) ? 'Dying' : isIncapacitated(f.wounds as Wound[]) ? 'Incapacitated' : f.yielded === 'surrendered' ? 'Surrendered' : f.yielded === 'fled' ? 'Fled' : f.yielded === 'withdrew' ? 'Withdrew' : f.out ? 'Out of the fight' : statusLabel(f.wounds as Wound[]),
  out: f.out,
  engagedElsewhere: f.engagedElsewhere,
  minion: f.minion,
  weapon: f.weapon,
  form: f.form,
  lostParts: (f.wounds as Wound[]).filter((w) => w.severed).map((w) => w.part),
  woundParts: (f.wounds as Wound[]).map((w) => w.part),
  bladeColor: f.weapon === 'lightsaber' ? (f.bladeColor ?? null) : null,
  armor: f.armor,
  saberResistant: f.saberResistant,
  ...(f.intent ? { intent: f.intent } : {}),
  ...(f.intent === 'capture' && f.subdue ? { subdue: f.subdue } : {}),
  ...(f.weaponName ? { weaponName: f.weaponName } : {}),
  ...(f.armorName ? { armorName: f.armorName } : {}),
  ...(f.forceTraits?.includes('forceInvisible') ? { outsideForce: true } : {}),
  lasting: lastingState(f.wounds as Wound[], (f.lasting ?? []) as LastingInjury[]),
  ...(f.band ? { band: f.band } : {}),
});

function noEffectLine(notes: readonly string[]): string {
  const m = notes.map((n) => /(?:NOT REACHED|FAILED) \((.+)\)$/.exec(n)?.[1]).find((x) => x);
  return m ? `${m[0]!.toUpperCase()}${m.slice(1)}.` : 'Nothing happens.';
}

function quietLineFor(beat: string | null, duel: DuelState, records: readonly ExchangeRecord[]): string | null {
  if (!beat) return null;
  const last = records[records.length - 1];
  // A hold kept (m9-sith-vs-mundane 2b): the engine's own line says it all.
  if (beat === 'held') return last?.notes.find((n) => n.startsWith('hold: '))?.slice(6) ?? null;
  const opp0 = duel.opponents.find((o) => o.id === last?.targetId) ?? duel.opponents[0];
  // A shooter on either side: the ranged lines (D-216), so a blaster is never "blade on blade".
  const ranged = [opp0?.weapon, duel.a.weapon].some((w) => w !== undefined && RANGED_WEAPONS.includes(w as WeaponKind));
  const lines = (ranged ? QUIET_LINES_RANGED[beat as BeatReason] : undefined) ?? QUIET_LINES[beat as BeatReason];
  if (!lines) return null;
  const side: LineSide = last?.hit ? (last.hit.by === 'A' ? 'up' : 'down') : last?.striker ? (last.striker === 'A' ? 'up' : 'down') : duel.advantage > 0 ? 'up' : duel.advantage < 0 ? 'down' : 'even';
  const options = lines[side].length ? lines[side] : lines.even;
  const opp = duel.opponents.find((o) => o.id === last?.targetId) ?? duel.opponents[0];
  return fillLine(options[duel.exchange % options.length]!, duel.a.name, opp?.name ?? 'the opponent');
}

/** Builds the combat draft from the fight before and after this turn's action. */
export function combatDraft(before: GameState, after: GameState, started: boolean, notes: readonly string[]): CombatDraft | null {
  const prev: ActiveFight | null = before.combat.active;
  const active: ActiveFight | null = after.combat.active;
  const last: FightSummary | null = after.combat.last;
  const endedNow = !active && last !== null && (prev?.id === last.id || started);
  const duel = (active?.duel ?? (endedNow ? (last as FightSummary & { duel?: DuelState }).duel : null)) as DuelState | null;
  if (!duel) return null;
  const prevDuel = (prev && prev.id === (active?.id ?? last?.id) ? prev.duel : null) as DuelState | null;
  const fromLog = prevDuel ? prevDuel.log.length : 0;
  const fromNarrated = prev && prevDuel ? prev.lastNarrated : 0;
  const records = duel.log.slice(fromLog);
  const narrateFrom = duel.log.findIndex((r) => r.n > fromNarrated);
  const sess = (active?.session ?? (endedNow ? last!.session : null)) ?? null;
  // A sparring session resolved in code is narrated once from its highlights: hits, points and maneuvers (D-168).
  const all = narrateFrom < 0 ? [] : duel.log.slice(narrateFrom);
  const narrate = sess && endedNow ? all.filter((r) => r.hit !== null || r.maneuver !== null) : all;
  const injuries = sess ? duel.log.filter((r) => r.hit?.severity && r.n > fromNarrated).map((r) => `${r.hit!.severity} wound to the ${partText(r.hit!.part)}`) : [];
  const beat = active?.beat ?? (endedNow ? 'fightEnded' : null);
  const narrated = endedNow || started || (beat !== null && isNarratedBeat(beat as BeatReason));
  return {
    fightId: active?.id ?? last!.id,
    started,
    records,
    narrate,
    beat,
    quiet: !narrated,
    // Nothing attempted (D-194): the reason is the quiet line ("droids can't be mind-tricked").
    quietLine: narrated ? null : beat === 'noEffect' ? noEffectLine(notes) : quietLineFor(beat, duel, records),
    ended: endedNow ? { outcome: last!.outcome, reason: last!.reason, playerFate: last!.playerFate, ...(last!.captors ? { captors: last!.captors } : {}), ...(last!.hold ? { hold: last!.hold } : {}), ...(last!.forceShares ? { forceShares: last!.forceShares } : {}) } : null,
    session: sess
      ? { won: sess.bouts.filter((b) => b.winner === 'A').length, lost: sess.bouts.filter((b) => b.winner === 'B').length, unfinished: sess.bouts.filter((b) => b.winner === null).length, ended: sess.ended, injuries, exchanges: sess.bouts.reduce((a, b) => a + b.exchanges, 0) }
      : null,
    advantage: duel.advantage,
    fighters: [view(duel.a), ...duel.opponents.map(view)],
    notes: [...notes],
    // Cover counts between shooters (D-243): said in the block when the player and an opponent both shoot.
    ...((active ?? prev)?.ctx.cover && isRanged(duel.a) && duel.opponents.some((o) => isRanged(o)) ? { cover: true } : {}),
    // Range bands (D-721): who stands where and the terrain by band, for the block, the card and the check.
    ...bandFacts(duel, (active ?? prev)?.ctx as DuelContext | undefined),
    // A hold still on, and a constraint standing (m9-sith-vs-mundane 2b, 3).
    ...(active && duel.hold ? { holdNow: holdNowLine(duel) } : {}),
    ...(active && constraintLine(duel) ? { constraint: constraintLine(duel)! } : {}),
  };
}

/** The hold still on, in words (m9-sith-vs-mundane 2b). */
function holdNowLine(duel: DuelState): string {
  const h = duel.hold!;
  const name = (id: string): string => (id === duel.a.id ? duel.a.name : (duel.opponents.find((o) => o.id === id)?.name ?? id));
  return `${name(h.holderId)} still holds ${h.kind === 'choke' ? 'the Force choke' : 'Force lightning'} on ${name(h.victimId)} (exchange ${h.exchanges} of it)`;
}

/** The bands in words for the draft (D-721): absent in a fight without bands. */
function bandFacts(duel: DuelState, ctx: DuelContext | undefined): { bands?: string; terrainBands?: string } {
  if (!ctx || !duel.opponents.some((o) => o.band !== undefined)) return {};
  const bands = bandsLine(duel.opponents, (o) => inCover(o, false, ctx, duel));
  const terrainBands = terrainLine(ctx.bandTerrain, duel.coverBroken);
  return { ...(bands ? { bands } : {}), ...(terrainBands ? { terrainBands } : {}) };
}
