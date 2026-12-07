// The post-narration check (Jared, D-197; the V170 failure mode): before a narration is committed it is scanned for
// contradictions of the resolved block. Conservative by design: each rule fires only on a narrow, explicit pattern in a
// sentence with no negation ("nearly", "before you can", "misses"), so ordinary prose never trips it. Pure.
//
// Rules: (1) severing or limb loss with no sever in the block and no limb lost earlier; (2) the player's blade landing
// when the player hit nobody, or the player being hit when nobody hit the player; (3) a named minion cut down or
// carved through that was not hit and still stands; (4) a step marked NOT REACHED described as done (by the ability);
// (5) bacta or Force healing with no such care applied; (6) a wounding hit left out; (7) a wound placed on a body
// location the block does not have for that fighter. Rules 8 to 12: D-210, D-211, D-216, D-236. Rules 13 to 17 (D-237):
// a shot or a failed Force step told as done, ground given to the wrong side, "the last one" while several stand, a
// weapon nobody carries, and a fighter who stands on a leg that is gone or uses an arm that is gone.
import { NARRATION_FALLBACK } from '../data/combat.config';
import { partText } from '../engine/duel';
import { reachesBand } from '../engine/bands';
import { BAND_TEXT, type Band } from '../data/bands.config';
import type { WeaponKind } from '../data/health.config';
import { combatFacts, playerShotNotReached, type CombatFacts, type HitFact } from './combatFacts';
import type { CombatDraft } from './combatTurn';
import { careApplied } from './context';
import type { TurnDraft } from './resolve';

export type NarrationIssueKind = 'sever' | 'hitNotInLog' | 'minionNotHit' | 'stepNotReached' | 'healingNotApplied' | 'woundOmitted' | 'woundMisplaced' | 'repeated' | 'slipNoHazard' | 'mechanicalTerms' | 'gearNotInBlock' | 'stepFailed' | 'groundReversed' | 'survivorCount' | 'lastingState' | 'captorsWrong' | 'missionOffered' | 'stageNarrated' | 'intentDropped' | 'travelNotStored' | 'dayCountWrong' | 'spanWrong' | 'masterNotTold' | 'summonsLeft' | 'rankContradicted' | 'riteWrong' | 'missionEndUntold' | 'gearGranted' | 'stageFailedTold' | 'earthMonth' | 'harmNotRolled' | 'rangeWrong' | 'pushUntold' | 'moveNotStored';
export interface NarrationIssue {
  kind: NarrationIssueKind;
  /** The correction for the retry, and the log line. */
  text: string;
  /** The offending sentence. */
  sentence: string;
  /** A "repeated" flag's earlier sentence it matched, and the word overlap (m9-playtest5 ruling c: logged for the next playtest). */
  matched?: { sentence: string; overlap: number };
}

const sentencesOf = (text: string): string[] => text.split(/(?<=[.!?…])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
/** Clauses of a sentence: a miss in one clause does not excuse a hit in another. */
const clausesOf = (sentence: string): string[] => sentence.split(/[,;:—–]|\s+(?:before|but|while|then|until|only to|yet)\s+/i).map((s) => s.trim()).filter(Boolean);

/** Words that make a clause an attempt, a near thing or a miss, not an event. */
const NOT_AN_EVENT = /\b(nearly|almost|narrowly|barely|threaten\w*|aim\w*|tries|try|trying|tried|attempt\w*|fail\w*|would|could|might|meant|seek\w*|hop\w*|intend\w*|miss\w*|avoid\w*|evad\w*|dodg\w*|parr\w+|block\w*|deflect\w*|turn\w* aside|recover\w*|sidestep\w*|out of reach|short of|wide of|harmless\w*|unharmed|uninjured|untouched|no (wound|harm|injury|damage)|without (a |any )?(wound|harm|injury))\b/i;
/** Words that say a planned move did not come off. */
const NOT_DONE = /\b(before (you|he|she|they|it) (can|could|manage\w*)|no (time|chance|room|opening)|never (get|gets|got|reach|reaches|comes|came)|unable|cannot|can't|could not|couldn't|fail\w*|short|too late|denied|instead|not reach\w*|(don't|do not|didn't|did not) get|without (the )?(time|chance)|interrupt\w*|prevent\w*|stops? you|rob\w* you|no follow-?up|dies unspent|goes unused|must wait|have to wait)\b/i;

const SEVER = /\b(sever(s|ed|ing)?|amputat\w*|dismember\w*|decapitat\w*|behead\w*|stump|(cut|cuts|cutting|lop|lops|lopped|lopping|slice|slices|sliced|slicing|shear|shears|sheared|hack|hacks|hacked|take|takes|took|taking)\s+(?:\w+\s+){0,3}(arm|hand|leg|head|limb|foot)\s+off|(cut|cuts|cutting|lop|lops|lopped|slice|slices|sliced|shear|shears|sheared|hack|hacks|hacked)\s+off\s+(?:\w+\s+){0,3}(arm|hand|leg|head|limb|foot)|(arm|hand|leg|limb|head)\s+(falls|drops|clatters|tumbles|spins)\s+(away|free|to the))\b/i;

/** The player's weapon landing on someone. */
const PLAYER_LANDS: readonly RegExp[] = [
  /\byour (blade|lightsaber|saber|strike|blow|cut|thrust|weapon|slash)\b[^.]{0,60}?\b(catches|bites|sears|slices|carves|cuts|cleaves|pierces|burns|connects|strikes home|finds (?:its|his|her|their) (?:mark|target)|lands|scores|scorches|gashes|wounds|opens)\b(?![^.]{0,25}\b(blade|saber|lightsaber|guard|weapon|staff|parry|air|nothing|empty|ground|floor|wall|stone)\b)/i,
  /\byou (?:\w+ ){0,5}(score|scores|land|lands|deliver|delivers)\s+(?:\w+[ ,]+){0,5}(touch|hit|blow|cut|wound|gash|strike)\b/i,
  /\byou (?:\w+ ){0,4}(cut|cuts|slice|slices|carve|carves|cleave|cleaves|slash|slashes|hack|hacks|bisect|bisects)\s+(?:\w+ ){0,3}(through|down|into|apart|in two|in half)\b(?![^.]{0,20}\b(air|nothing|empty|guard|defen[cs]e)\b)/i,
];
/** The player being hit. */
const PLAYER_IS_HIT: readonly RegExp[] = [
  // Not a noun aimed at you (m9-playtest8b item 4: "a flurry of strikes toward your torso and head" is an attack coming, not a hit).
  /(?<!\b(?:of|a|the|his|her|its|their|more|some|two|three|several|quick|rapid|fresh|new)\s)\b(catches|catching|hits|hitting|strikes|striking|sears|searing|burns|burning|grazes|grazing|clips|clipping|slams into|punches into|tears into|cuts into|slices into|bites into|scorches|gashes|wounds)\s+(?:(?!toward\b|towards\b|at\b|for\b)\w+ ){0,2}(you\b(?! (off|by|un|flat))|your (arm|leg|shoulder|side|ribs|chest|back|thigh|torso|flank|hand|head|face|forearm|hip|knee)\b)/i,
  /\byou (?:are|take|suffer)\s+(?:\w+ ){0,3}(hit|struck|wounded|wound|gash|burn|graze)\b/i,
  // "taking a light blow to your own ribs" (D-242; pass 3, with no hit on the player in the block).
  /\b(?:tak(?:e|es|ing)|took|suffer\w*|absorb\w*) (?:\w+[ ,]+){0,3}(?:blow|hit|cut|graze|strike|bolt|shot|impact|slash)s? (?:to|on|into|across|against) your\b/i,
];

/** Nouns after an ordinal that are not a fighter ("the second strike"). */
const NOT_A_FIGHTER = 'strike|blow|cut|bolt|shot|time|attempt|exchange|swing|thrust|step|moment|pass|parry|volley|attack|lunge|wave|round|one of|of';
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const DAMAGE = /\b(carv\w*|cut\w*|slic\w*|cleav\w*|slash\w*|hack\w*|bisect\w*|sever\w*|destroy\w*|shatter\w*|impal\w*|pierc\w*|skewer\w*|fell\w*|drop\w*|kill\w*|slay\w*|finish\w*|dispatch\w*|shear\w*|dismantl\w*|demolish\w*|obliterat\w*|decapitat\w*|wreck\w*|smash\w*|rend\w*|rent|split\w*|(?:tear|tears|tore|rip|rips|ripped) (?:\w+ )?(?:through|apart)|tak\w+ (?:\w+ )?(?:out|down)|took (?:\w+ )?(?:out|down)|goes down|falls?|collaps\w*|crumpl\w*|toppl\w*|disabl\w*|wound\w*|sear\w*|burn\w*|maim\w*)\b/i;

/** How each Force step reads in prose (rule 4). */
const FORCE_PROSE: Readonly<Record<string, RegExp>> = {
  push: /\bforce[- ]push\w*|\b(push|pushes|pushing|shove|shoves|shoving|hurl|hurls|hurling|throw|throws|throwing|fling|flings|blast|blasts|slam|slams)\b[^.]{0,50}\b(with|through|using) the force\b|\b(wave|surge|burst|blast|pulse|wall|shockwave) of (?:\w+ ){0,2}(force|kinetic|telekinetic)\b|\bkinetic (?:force )?(energy|blast|wave)\b|\btelekinetic (push|shove|blast|wave|burst)\b/i,
  lightning: /\blightning\b/i,
  choke: /\b(chok\w+|force[- ]grip|invisible (grip|hand|fingers)|crush\w* (his|her|its|their) (throat|windpipe))\b/i,
  throw: /\b(hurl|fling|throw|launch|send)\w*\b[^.]{0,40}\b(rock|stone|boulder|log|branch|crate|debris|chunk|timber|machinery|slab|rubble)\b/i,
  saberThrow: /\b(throw|hurl|toss|fling|cast)\w*\b[^.]{0,30}\b(lightsaber|saber|blade)\b|\b(spinning|whirling) (lightsaber|saber|blade)\b/i,
  mindTrick: /\bmind[- ]trick\b/i,
};
const FORCE_NAME: Readonly<Record<string, string>> = { push: 'Force push', lightning: 'Force lightning', choke: 'Force choke', throw: 'Force throw', saberThrow: 'saber throw', mindTrick: 'mind trick' };

const BACTA = /\b(bacta|kolto)\b/i;
const FORCE_HEAL = /\bforce[- ](heal\w*|assisted healing)|\bhealing (trance|through the force)|\b(heal\w*|mend\w*|knit\w*)\b[^.]{0,40}\b(with|through|using) the force\b/i;
/**
 * Healing only talked about, wished for, sought, or named as what the character did NOT get ("treated only by medpacs
 * rather than restorative bacta": a false alarm in the re-check, since the block itself tells the narrator there is no
 * bacta).
 */
const HEALING_NOT_APPLIED_TALK = /\b(no|not|nor|never|without|rather than|instead of|in place of|unlike|only by|only with|absent|absence|need\w*|wish\w*|would|should|could|must|seek\w*|find|look\w* for|ask\w*|request\w*|suggest\w*|recommend\w*|offer\w*|if|until|when you reach|lack\w*|out of|luxury)\b/i;

/** A kill or destruction verb (rule 3b): the strong subset of DAMAGE (not "falls" or "wounds"). */
const KILL = /\b(shear\w*|carv\w* (?:\w+ ){0,2}through|cut\w* (?:\w+ ){0,2}(?:down|through|apart|in (?:two|half))|slic\w* (?:\w+ ){0,2}(?:through|apart|in (?:two|half))|cleav\w*|bisect\w*|destroy\w*|fell(?:s|ed)?|drop(?:s|ped|ping)? (?:it|him|her|them|the)\b|dismantl\w*|demolish\w*|obliterat\w*|decapitat\w*|behead\w*|(?:tear|tears|tore|tearing|rip|rips|ripped|ripping) (?:\w+ ){0,2}(?:through|apart)|split\w* (?:it|him|her|them|the \w+) (?:in two|apart|open)|wreck\w*|reduc\w* (?:it|them|the \w+) to (?:scrap|slag|pieces)|cut\w* (?:it|him|her|them) down|shatter\w* (?:its|the) (?:chassis|head|torso))/i;
/** A kill verb as the purpose of a move ("to cut down", "to carve through"): rule 3b skips it. */
const KILL_AIM = new RegExp(`\\b(?:to|meant to|aiming to|trying to) (?:\\w+ )?(?:${KILL.source})`, 'i');
/** Plain negation in a clause (rules 3b and 9): "never slips", "without losing footing", "does not stumble". */
const NEGATED = /\b(no|not|never|nor|without|neither|doesn't|does not|didn't|did not|don't|do not|refus\w*|keep\w* (?:your|his|her|their|its) (?:footing|balance|feet)|regain\w*|steady|steadies|steadied|sure-footed)\b/i;
/**
 * Rule 9 (D-201 in code; rewritten after combat pass 3, D-236): only the body counts. Footing terms are a slip of the
 * feet, the balance or the grip; "your focus slips", "the moment slips away" and "slips past his guard" are not.
 */
const FOOTING: readonly RegExp[] = [
  // A grip on the Force, a barrier or the focus is not the hand's (m9-playtest8b item 4: "your grip on it faltering" of a held wall).
  /\b(?:footing|footwork|balance|feet|foot|grip(?! on (?:the |your |its |that |this )?(?:force|barrier|wall|shield|bubble|it|power|connection|focus|concentration|current|flow)\b)) (?:\w+ ){0,2}?(?:falter\w*|slip\w*|giv\w+ way|gave way|betray\w*|fail\w*|skid\w*)\b/i,
  /\blos(?:e|es|ing|t) (?:\w+ ){0,2}?(?:footing|balance|grip(?! on (?:the |your |its |that |this )?(?:force|barrier|wall|shield|bubble|power|connection|focus|concentration|current|flow)\b))\b/i,
  /\b(?:falter\w*|unsteady) (?:\w+ )?(?:footing|footwork)\b/i,
  /\bslip(?:s|ped|ping)? (?:(?!past|through|under|inside|between|beneath|behind|around|away|free|into|out|by)\w+ ){0,3}?on (?:the|a|an|some|loose|wet|slick|uneven|broken|his|her|its|their|your)\b/i,
  /\btrip(?:s|ped|ping)?\b/i,
  /\bmis-?step\w*\b/i,
  // A stumble on or over something is a slip of the feet whatever else happened ("stumbles over the uneven terrain").
  /\bstumbl\w* (?:\w+ ){0,2}?(?:on|over) (?:the|a|an|some|loose|wet|slick|uneven|broken|his|her|its|their|your)\b/i,
];
/**
 * How a fighter reacts to being hit, pushed, choked or knocked down: fine when the block has that on the fighter.
 * "Off balance" and "staggers" alone never fire ("he catches you off balance" is being outpaced).
 */
// Getting footing back means it was shaken (pass 4 issue 7: "You recover your footing" with nothing on the player in the
// block): a reaction, fine after a hit, Choke or Push on that fighter.
const REACTION = /\b(stumbl\w*|(?:recover\w*|regain\w*) (?:\w+ )?(?:footing|balance)|(?:you|he|she|it|they) (?:fall|falls|fell) (?:to the (?:ground|floor|deck|dirt|stone|grass|snow|ice)|flat|hard|heavily|backwards?|on (?:the|his|her|its|their|your))|drop\w* to (?:one|his|her|its|their|your) knees?)\b/i;
const SECOND_PERSON = /\b(you|your|yours|yourself)\b/;
const THIRD_PERSON = /\b(he|she|it|they|his|her|its|their|him|them|himself|herself|itself|opponent|foe|enemy|adversary)\b/;

/** What the block has on each side that explains a stumble or a fall (rule 9). */
interface SlipCauses {
  /** A terrain accident, a knockdown, a Push or a thrown object: footing really lost. */
  footing: { pc: boolean; opp: boolean };
  /** Those, or any hit, Choke or lightning: stumbling back, off balance, going down. */
  reaction: { pc: boolean; opp: boolean };
  /** A natural 1 in the passage (D-269): that fighter's misstep, stumble or overextension is the block's fumble. */
  fumble: { pc: boolean; opp: boolean };
}

/** The words a fumble may be told with (D-269): only the bare word, never a slip on something ("stumbles over the rocks"). */
const FUMBLE_WORD = /^(?:mis-?step\w*|stumbl\w*|over-?extend\w*)$/i;
/**
 * Losing balance or footing (m9-playtest8b item 4: the master stumbling after his natural 1 was flagged): what a misstep does, so a natural 1
 * explains it too. Never a slip, a trip or footing that falters or gives way on something: terrain the block lacks (D-269 stands).
 */
const FUMBLE_BALANCE = /^los(?:e|es|ing|t) (?:his |her |your |their |its )?(?:balance|footing)$/i;

function slipCauses(c: CombatDraft, facts: CombatFacts): SlipCauses {
  const pcName = (c.fighters.find((f) => f.id === 'pc')?.name ?? '').toLowerCase();
  const footing = { pc: false, opp: false };
  const reaction = { pc: false, opp: false };
  const fumble = { pc: false, opp: false };
  for (const r of c.narrate) {
    if (r.rollA?.natural === 'nat1') fumble.pc = true;
    if (r.rollB?.natural === 'nat1') fumble.opp = true;
    // A Force roll's natural 1 is that side's fumble too.
    if (r.force?.outcome === 'natural1') fumble[r.force.side === 'A' ? 'pc' : 'opp'] = true;
    // A held barrier or bubble (m9-playtest8b item 4): the attacker it stopped may reel back from it ("he stumbles back from it").
    for (const e of r.defense ?? []) if (e.held) reaction[e.side === 'A' ? 'opp' : 'pc'] = true;
  }
  for (const n of c.notes) {
    if (!n.startsWith('terrain: ')) continue;
    if (pcName && n.toLowerCase().includes(pcName)) footing.pc = true;
    else footing.opp = true;
  }
  for (const r of c.narrate) {
    if (r.maneuver?.kind === 'knockdown') footing[r.maneuver.by === 'A' ? 'opp' : 'pc'] = true;
    if (r.force?.success) {
      const on = r.force.side === 'A' ? 'opp' : 'pc';
      if (r.force.kind === 'push' || r.force.kind === 'throw') footing[on] = true;
      if (r.force.kind === 'choke' || r.force.kind === 'lightning') reaction[on] = true;
    }
  }
  for (const h of facts.hits) reaction[h.byPlayer ? 'opp' : 'pc'] = true;
  reaction.pc ||= footing.pc;
  reaction.opp ||= footing.opp;
  return { footing, reaction, fumble };
}

/** Whose body a clause is about at `index`: the last "you" or "he / it / a name" before it, in the clause, else in the sentence. */
function subjectAt(sentence: string, clause: string, index: number, oppNames: RegExp | null): 'pc' | 'opp' {
  const last = (text: string): 'pc' | 'opp' | null => {
    let at = -1;
    let who: 'pc' | 'opp' | null = null;
    for (const [re, side] of [[SECOND_PERSON, 'pc'], [THIRD_PERSON, 'opp'], [oppNames, 'opp']] as const) {
      if (!re) continue;
      for (const m of text.matchAll(new RegExp(re.source, 'gi'))) {
        if (m.index > at) {
          at = m.index;
          who = side;
        }
      }
    }
    return who;
  };
  const start = Math.max(0, sentence.indexOf(clause));
  return last(clause.slice(0, index)) ?? last(sentence.slice(0, start + index)) ?? last(clause) ?? 'pc';
}

/** The slip in a clause that the block does not explain (rule 9), or null. */
function unexplainedSlip(sentence: string, clause: string, causes: SlipCauses, oppNames: RegExp | null): string | null {
  if (NEGATED.test(clause)) return null;
  // A natural 1 in the passage is the block's own mistake (D-269): that fighter may stumble, misstep, lose footing or balance
  // (m9-playtest8b item 4: the master stumbling after his natural 1 was flagged), but never slip on something the block lacks.
  const fumbled = (m: RegExpExecArray, who: 'pc' | 'opp'): boolean => causes.fumble[who] && (FUMBLE_WORD.test(m[0]) || FUMBLE_BALANCE.test(m[0]));
  for (const re of FOOTING) {
    const m = re.exec(clause);
    if (!m) continue;
    const who = subjectAt(sentence, clause, m.index, oppNames);
    if (!causes.footing[who] && !fumbled(m, who)) return m[0];
  }
  const m = REACTION.exec(clause);
  if (!m) return null;
  const who = subjectAt(sentence, clause, m.index, oppNames);
  if (!causes.reaction[who] && !fumbled(m, who)) return m[0];
  return null;
}
/** The outcome list's wording in prose (rule 10): severity labels, margins, tracks, beats, upper-case labels. */
// Labels on any blow (D-242; pass 3: "a severe stroke", "a critical slug", "a severe impact").
const SEVERITY_LABEL = /\b(?:a|an|the|another|one|his|her|its|their|your)\s+(?:[a-z-]+,?\s+){0,2}?(minor|moderate|severe|critical),?\s+(?:[a-z-]+,?\s+)?(wound|strike|blow|hit|cut|graze|injury|burn|gash|stroke|impact|slug|shot|bolt|thrust|slash)s?\b|\bmortal (strike|blow|hit|stroke|shot|thrust)s?\b/i;
/** "drains your stamina", "taxing its stamina", "strains his stamina" (D-242): the block's "stamina only" in prose. */
// The verb only: "a drain on his stamina" (a noun) has no natural swap and is left alone.
// "tests your own endurance" too (pass 5 issue 11).
// "draining your remaining stamina" too (M5 final check).
const STAMINA_PHRASE = /(?<!\b(?:a|an|the) )\b(drain|tax|strain|sap|test|wear|tire)(s|es|ed|ing)?\b(?:\s+(?:on|at|down))?\s+(your|his|her|its|their|the \w+'s)\s+(?:(?:own|remaining|last)\s+)?(?:stamina|endurance)\b/i;
/** "Stamina" anywhere in prose (M5 final check: "rattles your stamina"): the block's word. The repair says "strength". */
const STAMINA_WORD = /\bstamina\b/i;
/**
 * "Outpace" in any form (M5 final check: "you step aside and outpace the strike"): engine wording, except in a passage
 * whose block gives "was outpaced" as a miss reason (the narrator is then telling the block's own reason).
 */
const OUTPACE_WORD = /(?<!\b(?:not|never) )\boutpac(?:e|es|ed|ing)\b/i;
const OUTPACE_SWAP: Readonly<Record<string, string>> = { outpace: 'outmatch', outpaces: 'outmatches', outpaced: 'outmatched', outpacing: 'outmatching' };
/** Natural words for a stamina phrase: "wears you down", "wearing him down". */
function staminaWords(m: RegExpExecArray): string {
  const tense = m[2] === 'ing' ? 'wearing' : m[2] === 'ed' ? 'wore' : m[2] ? 'wears' : 'wear';
  const who: Record<string, string> = { your: 'you', his: 'him', her: 'her', its: 'it', their: 'them' };
  const w = m[3]!.toLowerCase();
  return `${tense} ${who[w] ?? m[3]!.replace(/'s$/, '')} down`;
}
/**
 * The roll cards' phrases with a natural swap (pass 4 issue 5): the repair replaces them in code, no retry. "No wound"
 * is left alone: it is ordinary prose too ("the blow leaves no wound").
 */
const WORD_SWAPS: readonly [RegExp, string][] = [
  [/\b(?:entirely |completely )?out of the fight\b/i, 'unable to fight on'],
  // The card's "is outpaced" only; "outpaced pressure" or "outpacing your guard" is ordinary prose.
  // One word may sit between (pass 5 issue 11: "you are forced outpaced across the uneven floor").
  [/\b(is|are|was|were|being) (?!not |never )(?:[a-z]+ )?outpaced\b/i, '$1 pressed hard'],
  // The block's "stamina only" as a state (pass 5 issue 11: "leaving his stamina taxed"); a bare "your stamina holds" stays.
  [/\byour stamina (?:taxed|drained|sapped|strained|spent)\b/i, 'you worn down'],
  [/\bhis stamina (?:taxed|drained|sapped|strained|spent)\b/i, 'him worn down'],
  [/\bher stamina (?:taxed|drained|sapped|strained|spent)\b/i, 'her worn down'],
  [/\bits stamina (?:taxed|drained|sapped|strained|spent)\b/i, 'it worn down'],
  [/\btheir stamina (?:taxed|drained|sapped|strained|spent)\b/i, 'them worn down'],
];
const ENGINE_TERMS: readonly [RegExp, string][] = [
  [/\bmargin\b/i, 'margin'],
  [/\badvantage track\b|\btrack (?:moves|moved|swings|swung|shifts|shifted)\b/i, 'track'],
  [/\b(?:quiet|narrated|next|this) beat\b/i, 'beat'],
  [/\bexchange (?:#|no\.? ?)?\d+\b|#\d+\b|\bbuild-?up exchange\b/i, 'exchange'],
  [/\b(?:DONE|NO HIT|NOT REACHED|FAILED)\b|\bHIT\b/, 'labels'],
  [/\bstamina only\b|\b(?:the )?roll(?:s|ed)? (?:fell|falls|falling) short\b|\bshort of the difficulty\b|\bDC \d/i, 'engine wording'],
  // "drains your stamina" (D-242); the repair swaps it for natural words. Then the bare word (M5 final check).
  [STAMINA_PHRASE, 'stamina'],
  [STAMINA_WORD, 'stamina'],
  // The step list in prose: "you do not reach your intended strikes", "your remaining sequence" (D-242), "leaving your
  // intended maneuver unreached" (pass 4).
  [/\bintended (?:strikes?|steps?|attacks?|cuts?|maneuvers?|manoeuvres?)\b|\byour (?:remaining|planned|whole) sequence\b|\bunreached\b/i, 'step list'],
  // The cards' own phrases (pass 4 issue 5): "out of the fight", "outpaced"; WORD_SWAPS has the natural words.
  ...WORD_SWAPS.map(([re]) => [re, 'card wording'] as [RegExp, string]),
];
/** The first outcome-list term in a sentence, or null. */
export function mechanicalTerm(sentence: string): string | null {
  const label = SEVERITY_LABEL.exec(sentence);
  if (label) return label[0].trim();
  for (const [re] of ENGINE_TERMS) {
    const m = re.exec(sentence);
    if (m) return m[0];
  }
  return null;
}
/** "Steel" as metal, not "nerves of steel" or "steel yourself" (rule 10b). */
const STEEL_WORD = /\bsteel\b(?!y)(?! (?:yourself|himself|herself|themselves|itself)\b)(?<!\bof steel)(?! (?:wall|walls|door|doors|floor|deck|beam|beams|pillar|pillars|column|columns|bulkhead|bulkheads|railing|rail|girder|girders|frame|crate|crates|panel|panels|catwalk|grate|grating|plate|plating|shutter|hatch|cage|bars|chain|chains|post|stair|stairs|ladder|table|bench)\b)/i;
/**
 * "Steel" told of the blades (rule 10b; m9-playtest8b item 4): only in a sentence about the blades meeting, never a steel pillar or
 * wall the fight goes near ("a telekinetic wave designed to throw Master Quen Darrow back against the steel ...").
 */
const STEEL_BLADES = /\b(?:blade|blades|saber|sabers|lightsaber|lightsabers|clash\w*|ring\w*|meet|meets|met|cross\w*|parr\w+|lock\w*|kiss\w*|scrap\w*|sing\w*|steel on|on steel)\b/i;
const STEEL_TEXT = '"steel": two lightsabers are light and energy, not metal; they hiss and crackle, never ring as steel';
/** The first outcome-list term in a sentence once the words `skip` matches are set aside, or null. */
function mechanicalTermBesides(sentence: string, skip: RegExp): string | null {
  return mechanicalTerm(sentence.replace(new RegExp(skip.source, 'gi'), 'pressed'));
}
/** "two quick cuts", "three swift strikes" (rule 12). */
const COUNTED_STRIKES = /\b(two|three|four|five|both)\s+(?:[a-z-]+,?\s+){0,2}?(cuts|strikes|blows|slashes|thrusts|swings|attacks|lunges)\b/i;
const NUMBER_WORDS: Readonly<Record<string, number>> = { two: 2, both: 2, three: 3, four: 4, five: 5 };
/** Natural words for a severity label in the fallback (rule 10): the severity is kept, the label is not. */
// A small set per severity (M5 final check): the repair takes the first one the passage does not use yet.
const SEVERITY_PROSE: Readonly<Record<string, readonly string[]>> = {
  minor: ['light', 'shallow', 'slight'],
  moderate: ['deep', 'painful', 'nasty'],
  severe: ['grievous', 'savage', 'brutal'],
  critical: ['terrible', 'devastating', 'ruinous'],
  mortal: ['deadly', 'fatal', 'killing'],
};

/** The player character firing a ranged weapon (rule 13): a shot taken, or "your bolt" in the air. */
const PLAYER_FIRES = /\byou\b[^.]{0,120}?\b(?:fire back|return fire|open fire|fire (?:a|an|off|two|three|twice|again|at|toward|towards|into|from|blindly|wildly|once)|shoot|shoots|shooting|squeez\w+ (?:off|the trigger)|snap\w* off (?:a|an|two)|pull\w* the trigger|loos\w+ (?:a|an|two) (?:shot|bolt)s?)\b|\byour (?:\w+ )?(?:bolt|shot|blast)s?\b/i;
/** What a Force action looks like when it worked (rule 14): only the visible effect, never the attempt. */
const FORCE_EFFECT: Readonly<Record<string, RegExp>> = {
  push: /\b(?:hurl\w*|throw\w*|send\w*|sent|slam\w*|knock\w*|fling\w*|flung|toss\w*|blast\w*|shov\w*|driv\w+)\b[^.]{0,50}?\b(?:back(?:ward|wards)?|off (?:his|her|its|their) feet|flying|sprawling|crashing|tumbling|reeling|to the (?:ground|floor|deck)|into the|across the)\b/i,
  choke: /\b(?:gasp\w*|chok\w+ (?:for|on)|claw\w* at (?:his|her|its|their) (?:throat|neck)|lift\w* (?:him|her|it|them) off|(?:throat|windpipe) (?:clos\w+|constrict\w*|crush\w*)|struggl\w+ (?:for|to) breath\w*)\b/i,
  lightning: /\b(?:lightning|bolts?|arcs?)\b[^.]{0,70}?\b(?:strik\w+|struck|slam\w*|lash\w*|sear\w*|burn\w*|scorch\w*|engulf\w*|wrack\w*|convuls\w*|crackl\w+ (?:over|across|through))\b[^.]{0,40}?\b(?:him|her|it|them|his|its|their|the \w+'s)\b/i,
  throw: /\b(?:rock|stone|boulder|log|branch|crate|debris|chunk|timber|machinery|slab|rubble)\b[^.]{0,60}?\b(?:slam\w*|crash\w*|smash\w*|strik\w+|struck|hit|hits|catch\w*|crush\w*)\b[^.]{0,30}?\b(?:him|her|it|them|into|against)\b/i,
  recall: /\b(?:saber|lightsaber|hilt|weapon|blade)\b[^.]{0,60}?\b(?:leap\w*|flies|fly|flew|snap\w*|return\w*|slap\w*|smack\w*|spin\w*|land\w*)\b[^.]{0,20}?\b(?:in|into|to) your (?:\w+ )?(?:hand|palm|grip|grasp)\b/i,
  saberThrow: /\b(?:saber|lightsaber|hilt|weapon|blade)\b[^.]{0,60}?\b(?:loop\w*|return\w*|arc\w*|spin\w*|snap\w*|fl(?:ies|y|ew))\b[^.]{0,20}?\bback (?:in|into|to) your (?:\w+ )?(?:hand|palm|grip|grasp)\b/i,
};
/** A weapon named in prose that nobody in the fight carries (rule 16b): only the unmistakable ones. */
const WEAPON_WORDS: readonly [RegExp, readonly string[], string][] = [
  [/\bscatter ?guns?\b/i, ['scatterGun'], 'a scatter gun'],
  [/\bslugthrowers?\b/i, ['slugPistol', 'slugRifle'], 'a slugthrower'],
];
/** Blades meeting (rule 16c). */
const BLADES_LOCK = /\b(?:lock\w* blades|clash\w* blades|blades? (?:lock|locks|locked|locking|clash|clashes|clashed|clashing|meet|meets|met|meeting|cross|crosses|crossed|crossing))\b/i;
const SURVIVOR_NOUNS = ['opponent', 'foe', 'enemy', 'attacker', 'soldier', 'survivor', 'fighter', 'automaton', 'machine', 'figure'];

function combatIssues(narrative: string, c: CombatDraft, facts: CombatFacts): NarrationIssue[] {
  const out: NarrationIssue[] = [];
  const sentences = sentencesOf(narrative);
  const anyLost = c.fighters.some((f) => f.lostParts.length > 0);
  const playerHitSomeone = facts.hits.some((h) => h.byPlayer);
  const minions = c.fighters.filter((f) => f.minion && f.id !== 'pc');
  const minionHitByPlayer = facts.hits.some((h) => h.byPlayer && minions.some((m) => m.id === h.targetId)) || c.narrate.some((r) => r.force?.stoodDown);
  const minionNouns = [...new Set(minions.flatMap((m) => m.name.toLowerCase().replace(/\s+\d+$/, '').split(/\s+/).slice(-1)))];
  const minionNounRe = minionNouns.length ? new RegExp(`\\b(${[...minionNouns, 'chassis', 'automaton', 'machine'].join('|')})s?\\b`, 'i') : null;
  const causes = slipCauses(c, facts);
  const oppWords = [...new Set(c.fighters.filter((f) => f.id !== 'pc').flatMap((f) => f.name.toLowerCase().split(/[^a-z']+/).filter((w) => w.length >= 4)))];
  const oppNames = oppWords.length ? new RegExp(`\\b(${oppWords.join('|')})s?\\b`) : null;
  const pcView = c.fighters.find((f) => f.id === 'pc');
  const pcUnarmored = pcView?.armor !== undefined && pcView.armor === 'none';
  const strikesMade = facts.steps.filter((st) => /^strike/.test(st.label) && st.status !== 'NOT REACHED').length;
  const strikesNotReached = facts.steps.some((st) => /^strike/.test(st.label) && st.status === 'NOT REACHED');
  // Rules 13 to 16 (D-237).
  const pcName = c.fighters[0]?.name ?? 'the player character';
  const noShot = playerShotNotReached(c);
  const forceUses = c.narrate.filter((r) => r.kind === 'force' && r.force && r.force.side === 'A').map((r) => r.force!);
  // A failed kind with no success of its own in the passage. The saber back in hand is one picture for a throw and a
  // recall, so either one succeeding excuses it for both.
  const saberBack = forceUses.some((f) => f.success && (f.kind === 'recall' || f.kind === 'saberThrow'));
  const failedForce = [...new Set(forceUses.filter((f) => !f.success).map((f) => f.kind as string))].filter((k) => !forceUses.some((f) => f.success && f.kind === k) && !(saberBack && (k === 'recall' || k === 'saberThrow')));
  const playerGained = c.narrate.some((r) => r.advAfter > r.advBefore || r.maneuver?.by === 'A') || playerHitSomeone || forceUses.some((f) => f.success);
  const oppAlt = [...oppWords, 'opponent', 'foe', 'enemy', 'adversary'].join('|');
  const oppGivesGround = new RegExp(
    String.raw`\b(?:he|she|it|they|${oppAlt})\b[^,;.]{0,50}?\b(?:gives?|giving|gave|yields?|yielding|cedes?|ceding) (?:\w+ )?(?:ground|an inch|a step)\b` +
      // "you drive him back", never "to drive him back" (an aim) or "driving you back" (you are the one driven).
      String.raw`|\byou\b[^,;.]{0,50}?(?<!\bto )\b(?:driv\w+|drove|forc\w+|push\w*|press\w*|shov\w*|back\w*) (?:him|her|it|them|the (?:${oppAlt})|${oppAlt})(?: \w+)? back\b` +
      String.raw`|(?<!\b(?:driv\w+|drove|forc\w+|push\w+|press\w+|shov\w+|pin\w*|keep\w*|hold\w*) )\byou (?:\w+ ){0,3}?(?<!\bto )(?:claim\w*|gain\w*|seiz\w+|win|wins|winning|won) (?:\w+ )?ground\b`,
    'i',
  );
  const standing = c.fighters.filter((f) => f.id !== 'pc' && !f.out && !f.engagedElsewhere);
  const survivorNouns = [...new Set([...oppWords, ...SURVIVOR_NOUNS])].join('|');
  const survivor = new RegExp(String.raw`\bthe (?:sole |lone |one |single )?(?:surviving|last|final|only|remaining|lone|sole) (?:\w+ )?(?:${survivorNouns})\b(?!s)|\bthe only one (?:left|standing|remaining)\b|\bthe last (?:one|of them)\b|\bthe (?:lone|sole) survivor\b`, 'i');
  const carried = new Set(c.fighters.map((f) => f.weapon));
  const oppBlade = c.fighters.some((f) => f.id !== 'pc' && ['lightsaber', 'trainingSaber', 'melee'].includes(f.weapon));
  // The block's own miss reason (combatFacts.buildUpLoss): "outpace" in prose then tells it.
  const outpacedReason = facts.lines.some((l) => /\bwas outpaced\b/.test(l));
  const saber = (w: string): boolean => w === 'lightsaber' || w === 'trainingSaber';
  const sabersBothSides = saber(c.fighters[0]?.weapon ?? '') && c.fighters.some((f) => f.id !== 'pc' && saber(f.weapon));
  const add = (kind: NarrationIssueKind, text: string, sentence: string): void => {
    if (!out.some((x) => x.kind === kind && x.sentence === sentence)) out.push({ kind, text, sentence });
  };
  for (const s of sentences) {
    for (const cl of clausesOf(s)) {
      if (NOT_AN_EVENT.test(cl)) continue;
      // 1. Severing with no sever.
      if (!facts.anySevered && !anyLost && SEVER.test(cl)) add('sever', 'no limb was severed in this passage: do not describe any severing or lost limb', s);
      // 2. Hits that are not in the log.
      if (!playerHitSomeone && !HIT_NEGATED.test(cl) && PLAYER_LANDS.some((re) => re.test(cl))) add('hitNotInLog', `${c.fighters[0]?.name ?? 'the player character'} hit nobody in this passage (every strike was NO HIT): the blade must not land, cut or score a touch`, s);
      if (!facts.playerHit && !HIT_NEGATED.test(cl) && PLAYER_IS_HIT.some((re) => re.test(cl))) add('hitNotInLog', `nobody hit ${c.fighters[0]?.name ?? 'the player character'} in this passage: describe no hit, graze or burn on them`, s);
      // 3. A numbered minion that was not hit and still stands, cut down or carved through.
      for (const o of facts.unhitOpponents) {
        if (o.out || !o.minion) continue;
        const m = /^(.*\S)\s+(\d+)$/.exec(o.name);
        if (!m) continue;
        const noun = m[1]!.split(/\s+/).pop()!.toLowerCase();
        const ordinal = ORDINALS[Number(m[2]) - 1];
        const lower = cl.toLowerCase();
        // By name, by "the second battle droid", or by a bare "the second" that is not a second strike or moment.
        const named =
          lower.includes(o.name.toLowerCase()) ||
          (ordinal !== undefined && (new RegExp(`\\b${ordinal}\\b(?:\\s+\\w+){0,3}\\s+${noun}s?\\b`).test(lower) || new RegExp(`\\bthe ${ordinal}\\b(?!\\s+(?:\\w+\\s+)?(?:${NOT_A_FIGHTER})\\b)`).test(lower)));
        if (named && DAMAGE.test(cl)) add('minionNotHit', `${o.name} was NOT hit and is still fighting: do not describe it cut, carved through, wounded or brought down`, s);
      }
    }
    // 3b. A minion cut down when the player hit no minion at all (D-211): "you ... the nearest war droid ... shearing
    // cleanly through its metallic chassis". Unnamed ("the nearest droid", "its chassis"), so read by the minion nouns.
    if (!minionHitByPlayer && minionNouns.length && /\b(you|your)\b/i.test(s) && minionNounRe!.test(s)) {
      // "to cut down the nearest droid" is the aim of a move, not its result.
      const killClause = clausesOf(s).find((cl) => KILL.test(cl) && !KILL_AIM.test(cl) && !NOT_AN_EVENT.test(cl) && !NEGATED.test(cl));
      if (killClause) add('minionNotHit', 'you hit no minion in this passage: no droid, trooper or other minion is cut down, carved through or destroyed', s);
    }
    // 9. A slip of the feet, the balance or the grip that the block does not explain (D-201 enforced; D-211, D-236).
    for (const cl of clausesOf(s)) {
      if (!unexplainedSlip(s, cl, causes, oppNames)) continue;
      add('slipNoHazard', 'the block lists no terrain accident, knockdown or hit that explains it: nobody slips, stumbles, trips or loses footing or grip; explain each miss only with the reason the block gives', s);
      break;
    }
    // 11. The player's armor when the block gives them none (D-216).
    if (pcUnarmored && /\byour (armor|armour|beskar|plating|breastplate|chest plate|vest)\b/i.test(s) && !NEGATED.test(s)) add('gearNotInBlock', 'the player character wears no armor in this fight: describe none', s);
    // 12. More strikes told than the player made (D-216): "two swift cuts ... parries each blow" when the second strike step was NOT REACHED.
    if (strikesNotReached) {
      const m = COUNTED_STRIKES.exec(s);
      if (m && (NUMBER_WORDS[m[1]!.toLowerCase()] ?? 0) > strikesMade && !NOT_DONE.test(s)) add('stepNotReached', `the player character made ${strikesMade} strike${strikesMade === 1 ? '' : 's'} here and the rest were NOT REACHED: describe ${strikesMade === 1 ? 'one' : strikesMade}, not ${m[1]}`, s);
    }
    // 13. A shot the player character never took (D-237): the strike step was NOT REACHED and nothing was fired.
    if (noShot && !NOT_DONE.test(s) && PLAYER_FIRES.test(s)) add('stepNotReached', `${pcName}'s strike was NOT REACHED: no shot was fired in this passage, so describe none (no bolt of theirs flies, hits or misses)`, s);
    // 14. A Force action that FAILED told with its effect (D-237): the push that throws him back, the saber back in hand.
    for (const kind of failedForce) {
      const effect = FORCE_EFFECT[kind];
      if (!effect) continue;
      // The saber's flight spans clauses ("leaps from the floor, spinning into your palm"): read by the sentence.
      const ownSaber = kind === 'recall' || kind === 'saberThrow';
      const clean = (x: string): boolean => effect.test(x) && !NOT_AN_EVENT.test(x) && !NOT_DONE.test(x) && !NEGATED.test(x);
      const shown = ownSaber ? clean(s) : clausesOf(s).some(clean);
      // A push's effect needs the push in the same sentence: a body driven back by a blade is not a Force push.
      const sameAction = ownSaber || (FORCE_PROSE[kind]?.test(s) ?? false);
      if (shown && sameAction) add('stepFailed', `the ${FORCE_NAME[kind] ?? (kind === 'recall' ? 'saber recall' : kind)} FAILED in this passage: it had no effect, so describe none`, s);
    }
    // 15. Ground given to the wrong side (D-237; pass 3: "Kade smoothly gives ground" when Kade gained it).
    if (!playerGained && clausesOf(s).some((x) => oppGivesGround.test(x) && !NOT_AN_EVENT.test(x) && !NEGATED.test(x))) add('groundReversed', `${pcName} gained no ground in this passage (the track never moved their way): the opponent does not give ground, yield or get driven back`, s);
    // 16. "The surviving X", "the last X", "the only one left" while more than one opponent stands (D-237).
    if (standing.length > 1 && survivor.test(s) && !NEGATED.test(s)) add('survivorCount', `${standing.length} opponents are still standing (${standing.map((f) => f.name).join(', ')}): nobody is "the last", "the surviving" or "the only one left"`, s);
    // 16b. A weapon nobody in this fight carries (D-237; pass 3: a scatter gun from the fight before).
    for (const [re, weaponKinds, word] of WEAPON_WORDS) {
      if (re.test(s) && !weaponKinds.some((k) => carried.has(k)) && !NEGATED.test(s)) add('gearNotInBlock', `nobody in this fight carries ${word}: only the weapons the block lists`, s);
    }
    // 16c. Blades locked with an opponent who has none (D-242; pass 3: a B1 "locking blades").
    if (!oppBlade && BLADES_LOCK.test(s) && !NEGATED.test(s)) add('gearNotInBlock', 'no opponent in this fight carries a blade: nobody locks or clashes blades with the player character (they shoot, or fight with what the block lists)', s);
    // 10b. Steel in a lightsaber duel (M5 final check: "as steel and light meet" between two lightsabers): a blade of
    // light is not metal. Reworded in code ("energy"), no retry.
    if (sabersBothSides && STEEL_WORD.test(s) && STEEL_BLADES.test(s)) add('mechanicalTerms', STEEL_TEXT, s);
    // 10. Engine and outcome-list terms in the prose (D-205 R5, enforced D-211). "Outpace" only when the block gives no
    // "was outpaced" reason (M5 final check).
    const found = mechanicalTerm(s) ?? OUTPACE_WORD.exec(s)?.[0] ?? null;
    const term = found && outpacedReason && OUTPACE_WORD.test(found) ? mechanicalTermBesides(s, OUTPACE_WORD) : found;
    if (term) add('mechanicalTerms', `"${term}" is the outcome list's wording, not prose: show the wound and the moment instead (a deep cut, a grievous wound), never margins, tracks, beats or labels`, s);
    // 4. A step NOT REACHED described as done (whole-sentence negation).
    if (!NOT_DONE.test(s)) {
      for (const st of facts.steps) {
        if (st.status !== 'NOT REACHED' || !st.force) continue;
        const re = FORCE_PROSE[st.force];
        if (!re) continue;
        // The same ability really used in this passage makes the prose ambiguous: leave it.
        if (facts.steps.some((x) => x !== st && x.force === st.force && x.status !== 'NOT REACHED')) continue;
        if (re.test(s)) add('stepNotReached', `step ${st.index + 1} (${FORCE_NAME[st.force] ?? st.label}) was NOT REACHED (${st.detail}): it did not happen, so say the character did not get to it`, s);
      }
    }
    // 2b. A touch or a hit scored when nobody was hit at all (whole sentence, no near-miss words in it).
    if (facts.hits.length === 0 && !c.narrate.some((r) => r.hit?.point) && !NOT_AN_EVENT.test(s) && !HIT_NEGATED.test(s) && ANY_TOUCH.test(s)) add('hitNotInLog', 'nobody was hit or touched in this passage (every exchange was NO HIT): describe no touch, hit or point scored', s);
  }
  // 6. A wounding hit on the player or a named opponent that the narration never places (the wound left out).
  const lower = narrative.toLowerCase();
  for (const h of facts.hits) {
    if (!h.severity) continue;
    const victim = c.fighters.find((f) => f.id === h.targetId);
    if (victim?.minion) continue;
    const where = PART_PROSE[h.part.replace(/^(left|right)/, '').toLowerCase()] ?? null;
    if (where && !where.test(lower)) out.push({ kind: 'woundOmitted', text: `#${h.n} HIT ${h.targetName} (${h.part.replace(/([A-Z])/g, ' $1').toLowerCase()}, ${h.severed ? 'severed' : `${h.severity} wound`}): the narration left this wound out; narrate it where and as severe as listed`, sentence: '' });
  }
  out.push(...intentIssues(narrative, c, facts));
  out.push(...rangeIssues(narrative, c));
  out.push(...pushIssues(narrative, c));
  return out;
}

/** An attack or a shot in prose: the foe as its subject acts. */
const ATTACKS = /\b(?:fires?|fired|firing|shoots?|shot at|opens? fire|loos\w+|strikes?|struck at|slash\w*|swings?|swung|lunges?|lunged|thrusts?|attacks?|attacked|hacks?|stabs?)\b/i;
/** A foe going over in prose: a bowled-over mate told without its name ("bowling the two behind him off their feet"). */
const BOWLED_WORDS = /\b(?:bowl\w*|knock\w* (?:\w+ ){0,4}?(?:over|down|flat|off (?:their|his|her|its) feet)|toppl\w*|sprawl\w*|tumbl\w*|crash\w* into|slam\w* into|careen\w* into|bowling|scatter\w*|off (?:their|his|her|its) feet|down in a heap|in a heap)\b/i;

/**
 * A strong Push told against its facts (m9-overnight 1A2; playtest 9): the foe it knocked down attacks or fires in the passage although it
 * made no attack after the Push, or a group-mate it bowled over goes unmentioned. Conservative: an attempt or a negation is no attack, and a
 * mate is mentioned by its name, by "the second trooper", or by a bowled-over sentence that names its kind or "others".
 */
export function pushIssues(narrative: string, c: CombatDraft): NarrationIssue[] {
  const out: NarrationIssue[] = [];
  const sentences = sentencesOf(narrative);
  const lower = narrative.toLowerCase();
  for (const r of c.narrate) {
    const f = r.force;
    if (!f?.success || !f.thrown || f.side !== 'A') continue;
    const foe = c.fighters.find((x) => x.id === r.targetId);
    if (!foe) continue;
    // Knocked down: no attack of its own later in this passage, so none in prose.
    const actedAfter = c.narrate.some((x) => x.n > r.n && x.targetId === foe.id && (x.striker === 'B' || x.hit?.by === 'B' || x.kind === 'buildUp'));
    if (f.thrown.down && !actedAfter) {
      const esc = foe.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const nameRe = new RegExp(`\\b${esc}\\b`, 'i');
      for (const s of sentences) {
        const hit = clausesOf(s).some((cl) => {
          const m = nameRe.exec(cl);
          const a = ATTACKS.exec(cl);
          return m && a && m.index < a.index && !NEGATED.test(cl) && !ATTEMPT_WORDS.test(cl) && !/\b(?:tries|struggl\w*|scrambl\w*|claw\w*)\b/i.test(cl);
        });
        if (hit) out.push({ kind: 'pushUntold', text: `${foe.name} was knocked down by the Push (#${r.n}) and loses its next attack: it does not strike or fire in this passage; tell it down, thrown from ${f.thrown.from} to ${f.thrown.to}`, sentence: s });
      }
    }
    // Each mate bowled over is told.
    for (const b of f.bowled ?? []) {
      if (b.held) continue;
      const mate = c.fighters.find((x) => x.id === b.targetId);
      if (!mate) continue;
      const m = /^(.*\S)\s+(\d+)$/.exec(mate.name);
      const noun = (m ? m[1]! : mate.name).split(/\s+/).pop()!.toLowerCase();
      const ordinal = m ? ORDINALS[Number(m[2]) - 1] : undefined;
      const named = lower.includes(mate.name.toLowerCase()) || (ordinal !== undefined && new RegExp(`\\b${ordinal}\\b(?:\\s+\\w+){0,3}\\s+${noun}`).test(lower));
      const told = named || sentences.some((s) => BOWLED_WORDS.test(s) && new RegExp(`\\b(?:${noun}s|others?|two|both|comrades?|squadmates?|mates?|the rest|behind (?:him|her|it))\\b`, 'i').test(s));
      if (!told) out.push({ kind: 'pushUntold', text: `#${r.n}: ${foe.name} was thrown into ${mate.name} and bowled them over (knocked down, no attack this exchange): tell it`, sentence: '' });
    }
  }
  return out;
}

/** Blade or body contact (m9-distances, D-721): only with a foe engaged. */
const MELEE_CONTACT = /\b(?:slash\w*|hack\w*|cleav\w*|carv\w*|stab\w*|impal\w*|lock\w* blades|blades? (?:lock|clash|meet|met|cross)\w*|kick\w*|punch\w*|grappl\w*|headbutt\w*|tackl\w*|elbow\w* (?:him|her|it|them)|(?:saber|blade|lightsaber) (?:bites|sears|slices|cuts) (?:into|through))\b/i;
/** Words that make a clause something other than contact: closing in, a shot or bolt, the Force, a throw. */
const NOT_CONTACT = /\b(?:toward|towards|closing|close the|closes|charg\w*|rush\w*|advanc\w*|leap\w*|across|bolts?|shots?|blasts?|blaster|fires?|fired|the force|push\w*|throw\w*|hurl\w*|deflect\w*)\b/i;
/** A shot fired. */
const FIRES = /\b(?:fires?|fired|firing|shoots?|shot at|opens? fire|loos\w+ (?:a )?(?:bolt|shot|volley))\b/i;

/**
 * Range bands in prose (m9-distances, D-721; brief F): melee contact narrated with a foe who was never engaged in this passage, and a shot
 * narrated from a foe (or by the player) whose weapon never reached in it. Only for foes with a band; conservative like the other rules.
 */
export function rangeIssues(narrative: string, c: CombatDraft): NarrationIssue[] {
  const out: NarrationIssue[] = [];
  const pc = c.fighters[0];
  const foes = c.fighters.filter((f) => f.id !== 'pc' && f.band !== undefined);
  if (!pc || !foes.length) return out;
  const bandsOf = (id: string): Band[] => [...new Set([c.fighters.find((f) => f.id === id)?.band as Band, ...c.narrate.filter((r) => r.targetId === id && r.band).map((r) => r.band!)])].filter(Boolean);
  const nameRe = (f: (typeof foes)[number]): RegExp => {
    const first = f.name.split(/\s+/)[0]!;
    const alts = [f.name, ...(!f.minion && first.length >= 4 ? [first] : [])].map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp(`\\b(?:${alts.join('|')})\\b`, 'i');
  };
  for (const s of sentencesOf(narrative)) {
    for (const cl of clausesOf(s)) {
      if (NEGATED.test(cl) || ATTEMPT_WORDS.test(cl)) continue;
      for (const f of foes) {
        const m = nameRe(f).exec(cl);
        if (!m) continue;
        const seen = bandsOf(f.id);
        if (MELEE_CONTACT.test(cl) && !NOT_CONTACT.test(cl) && !seen.includes('engaged')) {
          out.push({ kind: 'rangeWrong', text: `${f.name} was never in blade reach in this passage (at ${BAND_TEXT[(f.band as Band) ?? 'close']}): no blade, blow or grapple touches them; tell the distance being closed, a shot or the Force instead`, sentence: s });
          break;
        }
        const fire = FIRES.exec(cl);
        if (!fire) continue;
        // The foe fires when its name comes before the verb; else the player fires at it.
        const shooter: { name: string; weapon: string } = m.index < fire.index ? { name: f.name, weapon: f.weapon } : { name: pc.name, weapon: pc.weapon };
        const ranged = !['unarmed', 'melee', 'lightsaber', 'trainingSaber'].includes(shooter.weapon);
        if (ranged && !seen.some((b) => reachesBand(shooter.weapon as WeaponKind, b))) {
          out.push({ kind: 'rangeWrong', text: `${shooter.name}'s ${shooter.weapon.replace(/([A-Z])/g, ' $1').toLowerCase()} cannot reach ${shooter.name === f.name ? pc.name : f.name} at ${BAND_TEXT[(f.band as Band) ?? 'long']} in this passage: no shot is fired across that distance`, sentence: s });
          break;
        }
      }
    }
  }
  return out;
}

/** The redirect attempt in prose (m9-fix-deflect): the bolts meant to go back at the shooter. */
const REDIRECT_ATTEMPT = /\bback (?:at|toward|towards|into|on|the way)\b|\bredirect\w*|\breflect\w*|\b(?:send|sends|sending|sent|turn\w*|bat\w*|angl\w+|knock\w*|swat\w*) (?:\w+ ){0,4}?back\b|\breturn\w* (?:the |a |his |her |their |its )?(?:bolts?|shots?|fire)\b/i;
/** A bolt told going back into someone (the redirect told as done). */
const REDIRECT_DONE = /\b(?:bolts?|shots?|blasts?)\b[^.]{0,60}?\bback (?:into|through)\b/i;
/** The parry attempt in prose (m9-fix-parry): the blade raised to meet, block, catch or turn the blow. */
const DEFEND_ATTEMPT = /\b(?:parr(?:y|ies|ied|ying)|block\w*|guard\w*|defen[cds]\w*|deflect\w*|meet\w*|met|catch\w*|caught|turn\w* (?:\w+ ){0,3}?aside|brac\w+|ward\w*|stand\w* (?:your|his|her|their) ground)\b/i;
/** Attempt words: the clause tells an attempt or a wish, not a result. */
const ATTEMPT_WORDS = /\b(?:tries|try|trying|tried|attempt\w*|aim\w*|meant|mean|means|want\w*|hop\w*|would|could|might|nearly|almost|seek\w*|intend\w*)\b/i;

/**
 * A step short of its intent (m9-fix-deflect): the narration must tell the attempt and how it fell short. A redirect that
 * sent no bolt back must appear as an attempt (bolts meant to go back) and never as done; a FAILED Force action must
 * appear at all (the Force reached for, or the action named). Other steps keep their own rules (NO HIT, NOT REACHED).
 */
export function intentIssues(narrative: string, c: CombatDraft, facts: CombatFacts): NarrationIssue[] {
  const out: NarrationIssue[] = [];
  const pc = c.fighters[0]?.name ?? 'the player character';
  const short = facts.shortOfIntent;
  if (!short.length) return out;
  const redirects = short.filter((x) => x.kind === 'redirect');
  const sentBack = c.narrate.some((r) => r.redirect === 'sentBack');
  if (redirects.length && !sentBack) {
    if (!REDIRECT_ATTEMPT.test(narrative)) out.push({ kind: 'intentDropped', text: `${pc} tried to send the bolts back (${redirects.map((x) => `#${x.n}: ${x.result}`).join('; ')}): tell the attempt as the player meant it, then how it fell short; the goal must not vanish`, sentence: '' });
    for (const s of sentencesOf(narrative)) {
      if (clausesOf(s).some((cl) => REDIRECT_DONE.test(cl) && !ATTEMPT_WORDS.test(cl) && !NOT_DONE.test(cl) && !NEGATED.test(cl))) out.push({ kind: 'stepFailed', text: `no bolt went back into anyone in this passage (${redirects.map((x) => x.result).join('; ')}): tell the attempt and how it fell short, never a bolt sent home`, sentence: s });
    }
  }
  // A parry short of its intent (m9-fix-parry): the parry must appear as the attempt (blade met, blocked, guarded).
  const parries = short.filter((x) => x.kind === 'defend');
  if (parries.length && !DEFEND_ATTEMPT.test(narrative)) out.push({ kind: 'intentDropped', text: `${pc} tried to parry (${parries.map((x) => `#${x.n}: ${x.result}`).join('; ')}): tell the parry as the player meant it, then how it fell short; the goal must not vanish`, sentence: '' });
  for (const x of short.filter((y) => y.kind !== 'redirect' && y.kind !== 'defend')) {
    const named = FORCE_PROSE[x.kind]?.test(narrative) ?? false;
    const saber = (x.kind === 'saberThrow' || x.kind === 'recall') && /\b(?:saber|lightsaber|hilt)\b/i.test(narrative);
    if (!named && !saber && !/\bthe force\b/i.test(narrative)) out.push({ kind: 'intentDropped', text: `#${x.n} ${pc} tried to ${x.goal.replace(/^uses /, 'use ')} and ${x.result}: tell the attempt and how it failed; the goal must not vanish`, sentence: '' });
  }
  return out;
}

/** A touch or hit scored, whoever the subject is. */
/**
 * A sentence that says no hit landed (m9-overnight 1G19; "Neither of you manage to land a wounding blow", "neither of you lands a touch"):
 * never a hit told. Narrow on purpose: "neither", "nor", "nobody", "not a single", "fails to", "without landing", "does not land".
 */
const HIT_NEGATED = /\b(?:neither|nor|nobody|no one|none of|not a single|not one|fail\w* to|without (?:landing|scoring|touching|connecting)|(?:(?:does|do|did|could|can)(?:n't| not)|cannot) (?:quite )?(?:land|touch|score|connect|find)|never (?:lands?|touch\w*|connects?|scores?|finds?)|no (?:blow|hit|touch|cut|strike) (?:lands|land|landed|connects))\b/i;
const ANY_TOUCH = /\b(score|scores|scoring|land|lands|landing)\s+(a|an|the)\s+(?:[\w-]+[ ,]+){0,4}(touch|hit|point)\b/i;
/** How a wounded location shows up in prose. */
const PART_PROSE: Readonly<Record<string, RegExp>> = {
  arm: /\b(arm|shoulder|elbow|forearm|bicep|wrist)\b/,
  leg: /\b(leg|thigh|knee|shin|calf|hip|ankle)\b/,
  hand: /\b(hand|fingers|wrist|knuckles)\b/,
  torso: /\b(torso|chest|ribs|side|stomach|abdomen|back|body|flank|gut|belly)\b/,
  head: /\b(head|face|skull|temple|jaw|neck|cheek|brow)\b/,
};

/**
 * Rule 7 (Jared, after combat pass 1; the medic-week case: a "deep torso wound" when the wound was the right arm). Body
 * words by location group, narrower than PART_PROSE: "side" and "back" are left out (your back foot, at your side).
 */
const LOCATION_WORDS: Readonly<Record<string, string>> = {
  arm: 'arms?|shoulders?|elbows?|forearms?|biceps?',
  hand: 'hands?|fingers|wrists?|knuckles',
  leg: 'legs?|thighs?|knees?|shins?|calf|calves|ankles?|hips?|feet|foot',
  torso: 'torso|chest|ribs|ribcage|stomach|abdomen|gut|belly|flank',
  head: 'head|face|skull|temple|jaw|cheek|brow|neck|eyes?',
};
/** Groups a wound on a part may be described with (an arm wound may show at the wrist; a hand wound up the arm). */
const LOCATION_ALLOWS: Readonly<Record<string, readonly string[]>> = { arm: ['arm', 'hand'], hand: ['hand', 'arm'], leg: ['leg'], torso: ['torso'], head: ['head'] };
/** Words that make a clause about a wound (its place, its treatment or its pain). */
const WOUND_WORDS = /\b(wound\w*|gash\w*|burn\w*|injur\w*|graz\w*|lacerat\w*|scorch\w*|bleed\w*|blood\w*|bandag\w*|treat\w*|tend\w*|heal\w*|mend\w*|hit|struck|sear\w*|cauteri\w*|pain\w*|ach\w*|throb\w*|stump|cut|slash\w*|stab\w*|pierc\w*)\b/i;
/** Up to three describing words between the possessive and the body word, never another possessive or an article ("your blade cuts his chest" is not your chest). */
/** Clauses that do not place a wound: near misses, aims, hypotheticals, negations (narrower than NOT_AN_EVENT, which also skips "recover"). */
const NOT_PLACED = /\b(nearly|almost|narrowly|barely|threaten\w*|aim\w*|tries|try|trying|tried|attempt\w*|would|could|might|meant|miss\w*|avoid\w*|evad\w*|dodg\w*|parr\w+|block\w*|deflect\w*|turn\w* aside|sidestep\w*|short of|wide of|harmless\w*|unharmed|uninjured|untouched|no (wound|harm|injury|damage)|without (a |any )?(wound|harm|injury)|not|never)\b/i;
const FILLER = String.raw`(?:(?!(?:his|her|their|its|your|the|a|an)\b)[\w-]+\s+){0,3}?`;
const groupOf = (part: string): string => part.replace(/^(left|right)/, '').toLowerCase();

export interface KnownWounds {
  /** Body parts of every wound the player character had before or after the turn (health and this fight). */
  player: readonly string[];
  /** Everyone in the scene whose body has lost something (D-237), from the state. In a fight the fighters' views come first. */
  lasting?: readonly LastingView[];
  /** The player's captors while a prisoner (D-242): their kind and its noun. */
  captors?: { kind: string | null; noun: string; group: string } | null;
  /** A mission's check stage that waited this turn and was not rolled (m9-release A2): its label. */
  stageWaiting?: string | null;
  /** A stage the code rolled and failed this turn (m9-playtest6 item 6): its label; the narration must not tell it as a success. */
  stageFailed?: string | null;
  /** The mission guard's scope (m9-playtest-fixes A6, A7): a rank with no missions; the engine's own summons this turn. */
  mission?: MissionScope;
  /** The stored location changed this turn (m9-playtest-fixes A8): narrated travel is checked against it. */
  locationChanged?: boolean;
  /** The stored place's name, for the travel check's text. */
  placeName?: string;
  /**
   * The reply being checked moves the character with a location event (m9-overnight-followup 5): locationChanged, or locationIntroduced
   * with moveHere. Absent: not read (the move check is off).
   */
  moveRecorded?: boolean;
  /** A new master's meeting the narration must tell (m9-playtest2 item 6, D-639): the master's name. */
  masterMeeting?: MasterMeetingCheck | string | null;
  /**
   * The Order's rites as the code ran them (m9-playtest4 item 3): who chooses Padawans (a Knight or Master, never the Council), and
   * before the Ruusan Reformation the crystal's giver (the teaching master, in the Temple; no trek to the crystal world).
   */
  rites?: { selection: boolean; crystalGiver: string | null; crystalSite: string | null } | null;
  /**
   * A mission that ended, failed or was sent straight on this turn (m9-playtest5 item 1): the code's line, and the world the character
   * is on now when the end moved them. The narration must tell it and leave the mission's scene.
   */
  missionEnd?: { line: string; world: string | null } | null;
  /** Days to the character's dated things (m9-playtest5 item 8): the next leave, leave's end, a deadline, a retake; a count to come that matches one is not the skip's. */
  future?: readonly number[];
  /** Days since the character's dated past (m9-playtest7 item 12): the last assignment, the last mission's end, the return home, the posting. */
  past?: readonly number[];
  /** Whether this reply records an item gained (a trade: buy or issue) (m9-playtest5 item 12); undefined: not checked. */
  gearRecorded?: boolean;
  /** Ships on the sheet now (m9-overnight 2A2): with none, the prose gives the character no ship of their own. Absent = not checked. */
  shipsOwned?: number;
  /** The engine's summons being answered this turn (m9-playtest2 item 1a, D-634): its fixed scene and who calls. */
  summonsScene?: { who: string; line: string } | null;
}

function misplacedIssues(narrative: string, draft: TurnDraft, known: KnownWounds): NarrationIssue[] {
  const out: NarrationIssue[] = [];
  const c = draft.combat;
  const facts = c && !c.quiet ? combatFacts(c) : null;
  // Each fighter's known locations: their wounds (health, earlier passages) and this passage's hits on them.
  const partsOf = (id: string): Set<string> => {
    const parts = new Set<string>();
    const view = c?.fighters.find((f) => f.id === id);
    for (const p of view?.woundParts ?? []) parts.add(groupOf(p));
    for (const p of view?.lostParts ?? []) parts.add(groupOf(p));
    for (const h of facts?.hits ?? []) if (h.targetId === id) parts.add(groupOf(h.part));
    if (id === 'pc') for (const p of known.player) parts.add(groupOf(p));
    return parts;
  };
  const allowed = (parts: Set<string>): Set<string> => new Set([...parts].flatMap((g) => LOCATION_ALLOWS[g] ?? [g]));
  const subjects: { id: string; name: string; possessive: RegExp; mention: RegExp | null }[] = [{ id: 'pc', name: c?.fighters[0]?.name ?? 'the player character', possessive: new RegExp(String.raw`\byour\s+${FILLER}`), mention: null }];
  for (const f of c?.fighters.slice(1) ?? []) {
    if (f.minion) continue;
    const words = f.name.toLowerCase().split(/[^a-z0-9']+/).filter((w) => w.length >= 4);
    if (!words.length) continue;
    subjects.push({ id: f.id, name: f.name, possessive: new RegExp(String.raw`\b(?:his|her|their|its)\s+${FILLER}`), mention: new RegExp(`\\b(${words.join('|')})\\b`, 'i') });
  }
  for (const subj of subjects) {
    const parts = partsOf(subj.id);
    if (!parts.size) continue; // no known wound: placing one is the hit rules' business, not this one
    const ok = allowed(parts);
    for (const s of sentencesOf(narrative)) {
      for (const cl of clausesOf(s)) {
        if (NOT_PLACED.test(cl) || !WOUND_WORDS.test(cl)) continue;
        if (subj.mention && !subj.mention.test(s)) continue;
        for (const [group, words] of Object.entries(LOCATION_WORDS)) {
          if (ok.has(group)) continue;
          const re = new RegExp(subj.possessive.source + `(${words})\\b`, 'i');
          if (!re.test(cl)) continue;
          const where = [...parts].join(', ');
          if (!out.some((x) => x.sentence === s)) out.push({ kind: 'woundMisplaced', text: `${subj.name}'s wounds are on the ${where} only: do not describe a wound on the ${group}`, sentence: s });
        }
      }
    }
  }
  return out;
}

/** Words of taking or holding a prisoner (rule 18). */
const CAPTURE_WORDS = /\b(?:captor\w*|captive\w*|prisoner\w*|seiz\w+|grip\w*|grab\w*|grasp\w*|drag\w*|haul\w*|bind\w*|binders|bound|restrain\w*|shackl\w*|manacl\w*|march\w* you|escort\w*|led away|lead you|take you|takes you|taking you|took you|hold you|holds you|close in|closes in|surround\w*)\b/i;
/** Minion kind nouns (rule 18), as the kinds' labels end. */
const KIND_NOUNS = ['droid', 'trooper', 'warrior', 'thug', 'brawler', 'beast', 'acolyte', 'droideka', 'militia', 'soldier', 'mercenar'];

/**
 * Rule 18 (D-242; pass 3: line troopers captured a Padawan and "the remaining war droids" seized her): a sentence about
 * taking or holding the prisoner names the captors' kind, not another. Only when the captors are a minion kind; a
 * sentence that also names the captors' own noun is left alone.
 */
export function captorIssues(narrative: string, captors: { kind: string | null; noun: string; group: string } | null): NarrationIssue[] {
  if (!captors?.kind) return [];
  const out: NarrationIssue[] = [];
  const own = new RegExp(`\\b${captors.noun}s?\\b`, 'i');
  for (const s of sentencesOf(narrative)) {
    if (!CAPTURE_WORDS.test(s) || own.test(s)) continue;
    const other = KIND_NOUNS.find((n) => n !== captors.noun && new RegExp(`\\b${n}\\w*\\b`, 'i').test(s));
    if (other) out.push({ kind: 'captorsWrong', text: `the player character was captured by ${captors.group}: the captors are ${captors.noun}s, not ${other}s`, sentence: s });
  }
  return out;
}

/** A fighter whose body has lost something (D-237): from the fight's views or the state (context.lastingStates). */
export interface LastingView {
  name: string;
  pc: boolean;
  cannotStand: boolean;
  missing: readonly string[];
}

/** Getting up, in words that can only be about a third person ("pull himself up", "to his feet", "help him up"). */
const STAND_REFLEXIVE_3 = /\b(?:(?:pull|haul|push|lever|lift|climb|clamber|scrambl|stagger|get|rise|rais)\w* (?:(?:himself|herself|itself|themselves) )?(?:(?:back )?(?:up|upright)\b|(?:back )?(?:to|onto) (?:his|her|its|their) feet)|(?:back )?(?:on|onto|to) (?:his|her|its|their) feet|(?:help|haul|pull|lift)\w* (?:him|her|it|them) (?:up|upright|to (?:his|her|its|their) feet))\b/i;
const STAND_REFLEXIVE_2 = /\b(?:(?:pull|haul|push|lever|lift|climb|clamber|scrambl|stagger|get|rise)\w* (?:yourself )?(?:back )?(?:to|onto) your feet|(?:pull|haul|push|lever) yourself (?:up|upright)|(?:back )?(?:on|onto|to) your feet)\b/i;
/** Standing or moving on legs, whoever does it: read with the clause's subject. */
const STAND_PLAIN = /\b(?:stands? up|stands? tall|stands? again|rises?|rising|walks?|walking|strides?|striding|runs?|running|sprints?|sprinting|paces?|pacing|steps? (?:forward|back|toward|towards|away|aside|in|out|closer)|leaps?|leaping|kicks?|kicking|charges?|charging|lunges?|lunging)\b/i;
/** A failed or impossible attempt, or the injury itself: not standing. */
const NOT_STANDING = /\b(?:tr(?:y|ies|ying|ied)|attempt\w*|fail\w*|cannot|can't|unable|struggl\w*|collaps\w*|crumpl\w*|never|not|no|without|would|could|if|stump|sever\w*|missing|gone|lost|drag\w*|crawl\w*)\b/i;
const MISSING_TALK = /\b(?:stump|sever\w*|missing|gone|lost|ruin\w*|cauteri\w*|where|empty|remain\w*|used to|once)\b/i;
const THIRD_ANY = /\b(?:he|she|it|they|his|her|its|their|him|them|himself|herself|itself|themselves)\b/i;
/** A capitalized word after the first: the sentence names someone or somewhere else. */
const namesSomeoneElse = (sentence: string): boolean => /\b(?!I\b)[A-Z][a-z]{2,}\b/.test(sentence.replace(/^\W*\w+/, ''));

/**
 * Rule 17 (D-237; pass 3: a duelist with a severed arm and leg "taking your hand to pull himself up"): a fighter who
 * cannot stand does not stand up, walk, kick or get helped to their feet, and a missing arm or hand is not used. Who a
 * sentence is about: the one fighter named in it, or, for a sentence with only pronouns, the one named just before.
 */
export function lastingIssues(narrative: string, list: readonly LastingView[]): NarrationIssue[] {
  const out: NarrationIssue[] = [];
  if (!list.length) return out;
  // A fighter is named by the full name only (D-247; pass 4: "Duelist 9 steps forward" was read as Duelist 37, who had
  // lost a leg, because the two names share the word "Duelist"). "Duelist 3" is not "Duelist 37" either.
  const named = list
    .filter((l) => !l.pc && l.name.trim().length > 0)
    .map((l) => ({ l, re: new RegExp(`(?<![\\w-])${l.name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![\\w-])`, 'i') }));
  const pc = list.find((l) => l.pc) ?? null;
  const lacks = (l: LastingView, side: string, limb: string): boolean => l.missing.some((p) => p.toLowerCase() === `${side}${limb}`);
  const upper = (l: LastingView): boolean => l.missing.some((p) => /Arm$|Hand$/.test(p));
  const flag = (l: LastingView, what: string, s: string): void => {
    if (!out.some((x) => x.sentence === s)) out.push({ kind: 'lastingState', text: `${l.name} ${what}`, sentence: s });
  };
  let referent: (typeof named)[number] | null = null;
  for (const s of sentencesOf(narrative)) {
    const here = named.filter((n) => n.re.test(s));
    let third: (typeof named)[number] | null = null;
    if (here.length === 1) third = referent = here[0]!;
    else if (here.length > 1) referent = null;
    else if (namesSomeoneElse(s)) referent = null;
    else if (THIRD_ANY.test(s)) third = referent;
    for (const cl of clausesOf(s)) {
      if (third) {
        const t = third.l;
        if (t.cannotStand && !NOT_STANDING.test(cl)) {
          const plain = STAND_PLAIN.exec(cl);
          if (STAND_REFLEXIVE_3.test(cl) || (plain && subjectAt(s, cl, plain.index, third.re) === 'opp')) flag(t, 'cannot stand (a leg is gone): they stay down; no standing up, walking, kicking or being helped to their feet', s);
        }
        if (upper(t) && !MISSING_TALK.test(cl)) {
          const m = /\b(?:his|her|its|their) (right|left) (arm|hand|fist|fingers)\b/i.exec(cl);
          const limb = m && /arm/i.test(m[2]!) ? 'arm' : 'hand';
          if (m && lacks(t, m[1]!.toLowerCase(), limb)) flag(t, `has no ${m[1]!.toLowerCase()} ${limb}: it is not used, raised or gripped with`, s);
          const both = /\b(?:both (?:of (?:his|her|its|their) )?(?:hands|arms|fists)|two-handed|with two hands)\b/i.exec(cl);
          if (both && subjectAt(s, cl, both.index, third.re) === 'opp') flag(t, 'has lost an arm or a hand: nothing is done with both hands', s);
        }
      }
      if (pc) {
        if (pc.cannotStand && !NOT_STANDING.test(cl)) {
          const plain = STAND_PLAIN.exec(cl);
          if (STAND_REFLEXIVE_2.test(cl) || (plain && /\byou\b/i.test(cl) && subjectAt(s, cl, plain.index, null) === 'pc')) flag(pc, 'cannot stand (a leg is gone): no standing up, walking, kicking or getting to their feet', s);
        }
        if (upper(pc) && !MISSING_TALK.test(cl)) {
          const m = /\byour (right|left) (arm|hand|fist|fingers)\b/i.exec(cl);
          const limb = m && /arm/i.test(m[2]!) ? 'arm' : 'hand';
          if (m && lacks(pc, m[1]!.toLowerCase(), limb)) flag(pc, `has no ${m[1]!.toLowerCase()} ${limb}: it is not used`, s);
          if (/\b(?:both (?:of your )?(?:hands|arms|fists)|with two hands)\b/i.test(cl) && /\byour?\b/i.test(cl)) flag(pc, 'has lost an arm or a hand: nothing is done with both hands', s);
        }
      }
    }
  }
  return out;
}

/**
 * Who has lost what, as the narration must respect it (rule 17). In a fight: each fighter's state at the start of the
 * passage (a limb severed in this passage is the hit rules' business; the fighter was whole until then). Outside a
 * fight: the state's list.
 */
function lastingViews(c: CombatDraft | null, fromState: readonly LastingView[]): LastingView[] {
  if (!c) return [...fromState];
  const facts = combatFacts(c);
  const out: LastingView[] = [];
  for (const f of c.fighters) {
    if (!f.lasting?.missing.length) continue;
    const now = facts.hits.filter((h) => h.severed && h.targetId === f.id).map((h) => h.part);
    const justLost = (p: string): boolean => now.some((n) => n === p || (n.endsWith('Arm') && p === n.replace('Arm', 'Hand')));
    const missing = f.lasting.missing.filter((p) => !justLost(p));
    if (missing.length) out.push({ name: f.name, pc: f.id === 'pc', cannotStand: missing.some((p) => p.endsWith('Leg')), missing });
  }
  const names = new Set(c.fighters.map((f) => f.name));
  return [...out, ...fromState.filter((l) => !names.has(l.name))];
}

/** The words of a sentence for the repeat check: lower case letters and digits only. */
const wordsOf = (s: string): string[] => s.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
/** Word overlap of two texts: shared words over the larger set (1.0 = the same words). */
function overlap(a: readonly string[], b: readonly string[]): number {
  if (!a.length || !b.length) return 0;
  const A = new Set(a);
  const B = new Set(b);
  let shared = 0;
  for (const w of A) if (B.has(w)) shared++;
  return shared / Math.max(A.size, B.size);
}
/** A sentence counts as repeated at this word overlap with a sentence of the previous reply (D-210). */
export const REPEAT_SENTENCE = 0.8;
/** The narration repeats the previous reply when this share of its sentences are repeats, or the whole text overlaps this much. */
export const REPEAT_SHARE = 0.6;
/** A reply shorter than this is not checked for repeats (a stock line, a one-sentence beat). */
export const REPEAT_MIN_WORDS = 25;

/**
 * Rule 8 (D-210, combat pass 2 issue 9): the narration repeats the previous reply word for word or nearly (the narrator
 * did so when RESOLVED was empty). One issue per repeated sentence, so the fallback can drop them; only when most of
 * the reply repeats, never for one recurring phrase.
 */
/** The log lines of the "repeated" flags (m9-playtest5 ruling c): each flagged sentence and the earlier sentence it matched. */
export function repeatLogLines(issues: readonly NarrationIssue[]): string[] {
  return issues
    .filter((i) => i.kind === 'repeated' && i.matched)
    .map((i) => `narration check: repeated: "${i.sentence.slice(0, 200)}" matched the previous reply's "${i.matched!.sentence.slice(0, 200)}" (word overlap ${i.matched!.overlap})`);
}

export function repeatedIssues(narrative: string, previous: string): NarrationIssue[] {
  const prevSentences = sentencesOf(previous).filter((x) => wordsOf(x).length >= 5);
  const prev = prevSentences.map(wordsOf);
  const now = sentencesOf(narrative);
  if (!prev.length || !now.length || wordsOf(narrative).length < REPEAT_MIN_WORDS) return [];
  const repeats = now.filter((s) => {
    const w = wordsOf(s);
    return w.length >= 5 && prev.some((p) => overlap(w, p) >= REPEAT_SENTENCE);
  });
  const whole = overlap(wordsOf(narrative), wordsOf(previous));
  if (repeats.length / now.length < REPEAT_SHARE && whole < 0.85) return [];
  const text = 'your narration repeats your previous reply nearly word for word: narrate only what RESOLVED says happened this turn, in new words';
  // The earlier sentence each flagged one matched best (m9-playtest5 ruling c): the pipeline logs both.
  const best = (sentence: string): { sentence: string; overlap: number } => {
    const w = wordsOf(sentence);
    let at = 0;
    for (let i = 1; i < prev.length; i++) if (overlap(w, prev[i]!) > overlap(w, prev[at]!)) at = i;
    return { sentence: prevSentences[at]!, overlap: Math.round(overlap(w, prev[at]!) * 100) / 100 };
  };
  return (repeats.length ? repeats : now).map((sentence) => ({ kind: 'repeated' as const, text, sentence, matched: best(sentence) }));
}

function healingIssues(narrative: string, draft: TurnDraft): NarrationIssue[] {
  const care = new Set(careApplied(draft));
  const out: NarrationIssue[] = [];
  for (const s of sentencesOf(narrative)) {
    if (HEALING_NOT_APPLIED_TALK.test(s)) continue;
    if (!care.has('bacta') && !care.has('kolto') && BACTA.test(s)) out.push({ kind: 'healingNotApplied', text: 'no bacta or kolto was applied this turn: describe no bacta treatment', sentence: s });
    else if (!care.has('forceHealer') && FORCE_HEAL.test(s)) out.push({ kind: 'healingNotApplied', text: 'no Force healing was applied this turn: describe none', sentence: s });
  }
  return out;
}

/**
 * A new mission assigned, offered or hinted at in the prose (m9-missions A7; the opt-2 browser check closed on "a message from the
 * Council regarding your next assignment"). Only the code assigns missions: the words are checked only on a turn whose draft
 * assigned none (invented list).
 */
const MISSION_HINT = /\b(?:your|a|the|another)\s+(?:next|new|fresh|upcoming|coming)\s+(?:assignment|mission|posting)\b|\b(?:regarding|about|concerning)\s+(?:your|a|another)\s+(?:next\s+|new\s+)?(?:assignment|mission|posting)\b|\b(?:you\s+are|you're|you\s+have\s+been|you've\s+been)\s+(?:being\s+)?(?:assigned|reassigned|posted|dispatched)\s+(?:to|on)\b|\b(?:a|another)\s+mission\s+(?:awaits|is\s+waiting|for\s+you)\b/i;
/**
 * A summons or a call from the Council or a commander (m9-release A4; invented list): "a summons from the High Council", "the
 * Council has summoned you", "your presence is requested", "report to the Council Chamber", "new orders". It needs the summons
 * word or the call's verb, so an ordinary line about the Council ("the Council chamber was quiet") is not caught.
 */
const MISSION_SUMMONS = /\bsummons\b|\bsummon(?:ed|ing|s)?\s+(?:you|him|her|them|the\s+knight|the\s+padawan)\b|\bsummon(?:ed|ing|s)?\b[^.!?]{0,40}\b(?:council|masters|command|general|commander)\b|\b(?:council|masters|commander|general)\b[^.!?]{0,30}\b(?:calls?\s+for\s+you|has\s+called\s+(?:for\s+)?you|requests?\s+your\s+presence|wish(?:es)?\s+to\s+see\s+you|wants?\s+to\s+see\s+you|asks?\s+(?:to\s+see|for)\s+you)\b|\byour\s+presence\s+is\s+(?:requested|required)\b|\breport\s+(?:at\s+once\s+|immediately\s+)?to\s+the\s+(?:high\s+)?(?:council|commander|general|command)\b|\b(?:new|fresh)\s+orders\b/i;

/**
 * For a rank that gets no missions (m9-playtest-fixes A7, D-594), the idea's plain cases (invented lists, read only on those turns).
 * m9-playtest2 item 11 (D-645) splits them. Military and field terms that never fit a home-base day are always caught (a deployment,
 * the front, a staging area, transport bays, field assignments or conditions, liaison duties, a station commander, training
 * advanced beyond the sanctuary, a new path among the stars). Words that are as often harmless (a posting, a promotion, an
 * assignment, a departure, leaving, being sent) count only when the character is the one meant (you / your in the sentence), and
 * departure words not at all when the player chose to travel. The idea itself is the rank guard's (item 1b, D-634).
 */
const NO_MISSION_STRONG = /\b(?:deploy(?:ed|ing|ment|ments|s)?|front\s+lines?|(?:to|at|for|toward|towards)\s+the\s+front\b(?!\s+of)|staging\s+(?:areas?|grounds?|points?)|transport\s+(?:bays?|designation)|field\s+(?:assignments?|conditions|dut(?:y|ies)|operations?|deployments?|postings?|service)|liaison\s+dut(?:y|ies)|tactical\s+support|station\s+commander|advance\s+your\s+training|next\s+step\s+in\s+your\s+(?:apprenticeship|training)|beyond\s+the\s+(?:sanctuary|temple|academy)|take\s+you\s+as\s+(?:a\s+|his\s+|her\s+|their\s+)?(?:padawan|apprentice)|where\s+you\s+will\s+be\s+sent|new\s+path\s+awaits|among\s+the\s+stars|(?:years|time|days)\s+as\s+an?\s+(?:initiate|acolyte|youngling)\s+(?:have\s+|has\s+|had\s+)?(?:drawn\s+to\s+a\s+close|come\s+to\s+an\s+end|ended|concluded|are\s+over|is\s+over))\b/i;
const NO_MISSION_WEAK = /\b(?:postings?|posted\s+(?:to|at|on)|promot(?:e|ed|es|ing|ion|ions)|(?:new|next|first|field|long-awaited|official|operational|formal)\s+assignments?|assignments?\s+(?:to|on|with)\s+(?:the\s+)?(?:front|fleet|field|mission|outpost|mid\s+rim|outer\s+rim)|assigned\s+(?:to|as|a\s+master|you)|(?:your|a)\s+new\s+master|sent\s+(?:to|out|straight|away))\b/i;
const NO_MISSION_DEPART = /\b(?:depart(?:ure|ures|s|ed|ing)?|leav(?:e|es|ing)\s+(?:for|the\s+temple|the\s+academy|coruscant))\b/i;
/** The character is the one meant (item 11): a second person, or the character's own possessive. */
const YOU_MEANT = /\b(?:you|your|yours|yourself)\b/i;
/**
 * Any summons of the character, for a no-missions rank: the engine's own summons is exempt (A6). m9-playtest2 item 11 (D-645): the
 * summons itself (a person summoned, somewhere to go), never summoning a dropped lightsaber through the Force.
 */
const ANY_SUMMONS = /\bsummons\b|\bsummon(?:ed|ing|s)?\s+(?:you|him|her|them|initiates?|padawans?|the\s+(?:initiates?|clan|character|padawan))\b|\bsummon(?:ed|ing|s)?\b[^.!?]{0,40}\bto\s+the\b/i;

/**
 * The Order's own rites, which the code runs and the narrator is told to play (m9-playtest3 item 3; invented list): the Initiate
 * Trials (or a trial), the Gathering, the Apprentice Tournament, the masters' choosing. A summons to one is not a mission offer.
 */
const CODE_RITE = /\b(?:initiate\s+trials?|the\s+trials?\b|trial\s+of\b|(?:first|second)\s+(?:test|trial)|the\s+gathering|apprentice\s+tournament|crystal\s+caves?|lightsaber\s+build|the\s+masters?\s+choose)\b/i;

/** What the mission guard reads (A6, A7): a rank with no missions; the engine's own summons in play this turn. */
export interface MissionScope {
  noMissions?: boolean;
  engineSummons?: boolean;
  /** The player chose to travel this turn (m9-playtest2 item 11): departure words tell their own attempt. */
  playerTravel?: boolean;
  /**
   * The engine itself posted the character, assigned a mission or sent a summons this turn (m9-playtest4 item 4: "you are posted to
   * the Balmorra front" was the engine's own posting): telling it is never an offer.
   */
  engineOrder?: boolean;
  /**
   * The character's existing posting, leave and mission, by their names (m9-playtest5 item 8: "you are posted to the Balmorra front"
   * and "your next leave" told an order the code gave long ago): a sentence that names one, or speaks of leave while posted, tells
   * what is, never an offer.
   */
  existing?: { names: readonly string[]; posted: boolean };
}

/** A sentence about what the character already has (item 8): it names the posting, its base or world, or the mission; or leave while posted. */
function tellsExisting(sentence: string, existing: MissionScope['existing']): boolean {
  if (!existing) return false;
  if (existing.posted && /\bleave\b/i.test(sentence)) return true;
  return existing.names.some((n) => n.length >= 3 && new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(sentence));
}

/**
 * Text that assigns, offers or hints at a mission (A7) or calls the character to one (m9-release A4): a narration's sentence or a
 * choice. The scope (m9-playtest-fixes A6, A7) exempts the engine's own summons and, for a rank with no missions, catches the idea.
 */
export const hintsAtMission = (text: string, scope: MissionScope = {}): boolean => {
  if (MISSION_HINT.test(text)) return true;
  // A summons to one of the Order's own rites (m9-playtest3 item 3): the Trials, the Gathering, the tournament are the code's, not a mission.
  if (!scope.engineSummons && !CODE_RITE.test(text) && (MISSION_SUMMONS.test(text) || (scope.noMissions === true && ANY_SUMMONS.test(text)))) return true;
  if (scope.noMissions !== true) return false;
  if (NO_MISSION_STRONG.test(text)) return true;
  return YOU_MEANT.test(text) && (NO_MISSION_WEAK.test(text) || (scope.playerTravel !== true && NO_MISSION_DEPART.test(text)));
};

/**
 * A waiting stage told as decided (m9-release A2): spotted, an alarm, slipping in unseen, when the code rolled nothing on the stage
 * this turn. Being spotted is a failed check's complication, the code's (invented phrase list).
 */
const STAGE_TOLD = /\b(?:(?:you|they)(?:'ve|'re|\s+have|\s+are|\s+were|\s+had)?\s+(?:been\s+)?(?:spotted|seen|discovered|detected|noticed|caught)|(?:spots|spotted|sees|notices|noticed|detects|detected|discovers|discovered)\s+you|(?:raises?|raised|sounds?|sounded|trips?|tripped|triggers?|triggered)\s+(?:the|an)\s+alarm|alarms?\s+(?:blare|blares|sound|sounds|wail|wails|ring|rings|shriek|shrieks)|the\s+alarm\s+is\s+raised|(?:you|they)\s+(?:slip|slipped|get|got|make|made)\s+(?:it\s+)?(?:in|inside|past|through)\s+(?:unseen|undetected|unnoticed))\b/i;

/**
 * A failed stage roll told as a success (m9-playtest6 item 6: a failed "get out" on Alderaan told as reaching the transport): the
 * goal reached, the way out made, the stage done (invented phrase list).
 */
const STAGE_SUCCESS_TOLD = /\b(?:(?:you|they|we)\s+(?:finally\s+|safely\s+)?(?:make|made|get|got)\s+(?:it\s+)?(?:out|away|clear|through|aboard|to\s+the\s+(?:transport|shuttle|ship|extraction|landing|exit|lift))|(?:you|they|we)\s+(?:finally\s+|safely\s+)?(?:reach|reached|board|boarded)\s+the\s+(?:transport|shuttle|ship|extraction|landing|exit|lift)|(?:you|they|we)\s+(?:escape|escaped|slip\s+away|slipped\s+away)|(?:safely|safe)\s+aboard|(?:you|they|we)\s+(?:succeed|succeeded|pull(?:ed)?\s+it\s+off)|the\s+(?:objective|job|stage|work)\s+is\s+done|mission\s+accomplished)\b/i;

/**
 * An Earth month name (m9-playtest6 item 9: "August"): the narration says "Month 8" or the galaxy's own form. "March" and "May" only
 * as dates (a day number or "of", "in" before them, or a year after), never the verbs.
 */
const EARTH_MONTH = /\b(?:January|February|April|June|July|August|September|October|November|December)\b|\b(?:in|of|early|late|mid|since|until|by)\s+(?:March|May)\b|\b(?:March|May)\s+(?:\d{1,2}(?:st|nd|rd|th)?\b|of\b)|\b\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:March|May)\b/;
function earthMonthIssues(narrative: string): NarrationIssue[] {
  const text = 'no Earth month names: a date is "Month 8" or the galaxy\'s own form, as the state block gives it';
  return sentencesOf(narrative).filter((x) => EARTH_MONTH.test(x)).map((sentence) => ({ kind: 'earthMonth' as const, text, sentence }));
}

function stageFailedIssues(narrative: string, stage: string | null | undefined): NarrationIssue[] {
  if (!stage) return [];
  const text = `the stage "${stage}" was rolled this turn and FAILED: never narrate it as a success (the way out made, the goal reached); tell the failure and its complication`;
  return sentencesOf(narrative).filter((x) => STAGE_SUCCESS_TOLD.test(x)).map((sentence) => ({ kind: 'stageFailedTold' as const, text, sentence }));
}

function stageIssues(narrative: string, stage: string | null | undefined): NarrationIssue[] {
  if (!stage) return [];
  const text = `the stage "${stage}" was not rolled this turn: never narrate its success, failure or a discovery (being spotted, an alarm); end before the attempt, and offer its approaches as choices`;
  return sentencesOf(narrative).filter((x) => STAGE_TOLD.test(x)).map((sentence) => ({ kind: 'stageNarrated' as const, text, sentence }));
}

const MISSION_TEXT = 'only the code assigns missions: do not assign, offer or hint at a new mission, assignment or posting (none was assigned this turn)';
const NO_MISSIONS_TEXT = 'this rank gets no missions: the character lives at the home base; never deploy, post, promote, assign a master or send them away (the code alone does)';

function missionIssues(narrative: string, draft: TurnDraft, scope0: MissionScope = {}): NarrationIssue[] {
  if (scope0.engineOrder || draft.applied.some((a) => a.event.type === 'missionAssigned' || a.event.type === 'postingAssigned')) return [];
  // A played trial scene (D-638) is the code's own summons to it (m9-playtest3 item 3).
  const scope = draft.scene ? { ...scope0, engineSummons: true } : scope0;
  return sentencesOf(narrative).filter((s) => hintsAtMission(s, scope) && !tellsExisting(s, scope.existing)).map((sentence) => ({ kind: 'missionOffered' as const, text: scope.noMissions ? NO_MISSIONS_TEXT : MISSION_TEXT, sentence }));
}

/**
 * Departure or arrival words when the stored location did not change (m9-playtest-fixes A8, D-596; invented list): boarding a
 * transport, a lift-off, a jump to hyperspace, setting out for or arriving at another world.
 */
const DEPART_ARRIVE = /\b(?:board(?:s|ed|ing)?\s+(?:the|a|an)\s+(?:\w+\s+){0,2}(?:transport|shuttle|ship|freighter|cruiser|vessel|liner|starship|gunship)|(?:lifts?|lifted|lifting)\s+off|(?:jump(?:s|ed|ing)?|plung(?:e|es|ed|ing)|enter(?:s|ed|ing)?|leap(?:s|t|ed)?)\s+(?:in)?to\s+hyperspace|void\s+of\s+hyperspace|depart(?:s|ed|ing)?\s+for|set(?:s|ting)?\s+out\s+for|bound\s+for\s+the|arriv(?:e|es|ed|ing)\s+(?:at|on)\s+(?:the\s+)?(?:planet|world|staging|station|spaceport|docking|front|fleet))\b/i;

function travelIssues(narrative: string, draft: TurnDraft, known: KnownWounds): NarrationIssue[] {
  if (known.locationChanged !== false || (draft.travel && draft.travel.ok)) return [];
  const text = `the character did not travel: the stored place is still ${known.placeName ?? 'where they were'}; narrate no boarding, lift-off, hyperspace jump or arrival elsewhere`;
  // Boarding a ship on this world with its location event (m9-overnight-followup 5) is a move, not a departure.
  const boardedOnly = (s: string): boolean => known.moveRecorded === true && BOARDING.test(s) && !DEPART_ARRIVE.test(s.replace(BOARDING_G, ''));
  return sentencesOf(narrative).filter((s) => DEPART_ARRIVE.test(s) && !boardedOnly(s)).map((sentence) => ({ kind: 'travelNotStored' as const, text, sentence }));
}

const BOARDING_SRC = String.raw`\bboard(?:s|ed|ing)?\s+(?:the|a|an)\s+(?:\w+\s+){0,2}(?:transport|shuttle|ship|freighter|cruiser|vessel|liner|starship|gunship)\b`;
const BOARDING = new RegExp(BOARDING_SRC, 'i');
const BOARDING_G = new RegExp(BOARDING_SRC, 'gi');

/**
 * The character moved to a new place in the prose (m9-overnight-followup 5; invented list): "you" (alone or with others) going, heading,
 * descending, riding, entering or boarding to a named kind of place: the lower levels, a hangar, a cantina, a district, a ship. The stored
 * place must follow: a location event in the same reply, or the code's own move this turn.
 */
const MOVE_PLACES = String.raw`(?:lower levels|underlevels|undercity|levels below|hangar(?: bay)?|docking bay|landing pad|spaceport|cantina|market(?:place)?|bazaar|plaza|district|sector|quarter|barracks|armou?ry|palace|senate|embassy|warehouse|factory|archives|enclave|academy|outpost|camp|command (?:center|centre)|medbay|med bay|medcenter|infirmary|ship|shuttle|freighter|transport|gunship|starship)`;
const MOVE_VERBS = String.raw`(?:head(?:s|ed|ing)?|walk(?:s|ed|ing)?|go(?:es|ing)?|went|make|makes|made|descend(?:s|ed|ing)?|ride(?:s|rode|riding)?|rode|take(?:s|n)?|took|enter(?:s|ed|ing)?|step(?:s|ped|ping)?|climb(?:s|ed|ing)?|board(?:s|ed|ing)?|hurr(?:y|ies|ied)|slip(?:s|ped)?|move(?:s|d)?|return(?:s|ed)?)`;
const MOVED = new RegExp(String.raw`\byou\b(?:\s+(?:and|with)\s+[^.!?]{1,40}?)?\s+(?:\w+\s+){0,2}?${MOVE_VERBS}\b[^.!?]{0,40}?\b(?:to|into|down to|up to|toward|towards|aboard|inside|across)?\s*(?:the|a|an|your)\s+(?:[\w-]+\s+){0,3}?${MOVE_PLACES}\b`, 'i');

function moveIssues(narrative: string, draft: TurnDraft, known: KnownWounds): NarrationIssue[] {
  if (known.moveRecorded === undefined || known.moveRecorded || known.locationChanged !== false || draft.combat || (draft.travel && draft.travel.ok)) return [];
  const text = `the narration moves the character to a new place, but the stored place is still ${known.placeName ?? 'where they were'}: add the location event in this reply (locationChanged to a known place on this world, or locationIntroduced with moveHere true, its kind, region and parentRef), or keep them where they are`;
  return sentencesOf(narrative).filter((s) => MOVED.test(s)).map((sentence) => ({ kind: 'moveNotStored' as const, text, sentence }));
}

const UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const BELOW_100 = `(?:(?:${TENS.filter(Boolean).join('|')})(?:[-\\s](?:${UNITS.slice(1, 10).join('|')}))?|${[...UNITS].reverse().join('|')})`;
/** A number in words up to the thousands (m9-playtest3 item 3): "seventy-one", "a hundred and ten", "two hundred five". */
const NUMBER_PHRASE = `(?:(?:a|one|two|three|four|five|six|seven|eight|nine)\\s+hundred(?:\\s+(?:and\\s+)?${BELOW_100})?|${BELOW_100})`;
const DAY_COUNT = new RegExp(`\\b(\\d{1,3}(?:,\\d{3})?|\\d{4}|${NUMBER_PHRASE})\\s+(?:full\\s+|long\\s+|more\\s+)?days?\\b`, 'gi');

/** The value of a number written in words or digits (m9-playtest3 item 3); NaN when unread. */
export function numberFromWords(text: string): number {
  const t = text.toLowerCase().replace(/,/g, '').trim();
  if (/^\d+$/.test(t)) return Number(t);
  let total = 0;
  let current = 0;
  for (const w of t.split(/[\s-]+/).filter((x) => x && x !== 'and')) {
    if (w === 'a') current = Math.max(current, 1);
    else if (UNITS.includes(w)) current += UNITS.indexOf(w);
    else if (TENS.includes(w)) current += TENS.indexOf(w) * 10;
    else if (w === 'hundred') current = Math.max(1, current) * 100;
    else if (w === 'thousand') {
      total += Math.max(1, current) * 1000;
      current = 0;
    } else return NaN;
  }
  return total + current;
}

/** A jump's narrated day count that differs from the days it completed (m9-playtest-fixes A10, D-598): "thirteen days" for one. */
/** A count told as still to come (m9-playtest5 item 8; invented list): "in seven days", "next leave in 155 days", "155 days from now". */
const FUTURE_BEFORE = /\b(?:in|within|another|next\s+\w+\s+in|due\s+in|until|for\s+the\s+next)\s+(?:about\s+|some\s+|just\s+|only\s+|another\s+)?$/i;
const FUTURE_AFTER = /^\s*(?:from\s+now|hence|away|left|remain(?:s|ing)?|to\s+go|more\s+to)\b/i;

/** A round day count (a multiple of ten) is right within a tenth of a jump this long or longer (m9-playtest6 item 9; invented). */
const ROUND_COUNT = { fromDays: 30, step: 10, share: 0.1 } as const;

function dayCountIssues(narrative: string, draft: TurnDraft, future: readonly number[] = [], past: readonly number[] = []): NarrationIssue[] {
  const report = draft.jump?.report;
  const done = report?.daysCompleted;
  if (done === undefined) return [];
  // A count is right when it is the span, its training days, its rest days or their sum (m9-playtest4 item 4: "six full days of
  // training ... pausing for a day" for a 7-day week; "seventy-nine training days and fourteen days of recovery" for 93).
  const training = report?.trainingDays ?? done;
  const rest = report?.restDays ?? 0;
  // The jump's actual span on the clock (m9-playtest5 item 8: "Three days slip by" on a 3-day jump was flagged when the day log
  // counted fewer): the time advanced, by day.
  const jumped = draft.timeAdvanced ? draft.timeAdvanced.seconds / 86_400 : null;
  // The jump asked for is right when it ran to its end, or stopped on its last day (m9-playtest6 item 9: "Over the past 16 days" for
  // a 16-day jump was flagged).
  const asked = report?.requestedDays;
  const askedRight = asked !== undefined && (!report?.interrupted || done >= asked - 1);
  const right = new Set([done, training, rest, training + rest, ...(askedRight ? [asked] : []), ...(jumped !== null ? [Math.floor(jumped), Math.round(jumped), Math.ceil(jumped)] : [])]);
  // A round count for a long jump (m9-playtest6 item 9: "three hundred" for 320) is right within a tenth of it.
  const longJump = Math.max(done, jumped ?? 0);
  const roundRight = (n: number): boolean => longJump >= ROUND_COUNT.fromDays && n % ROUND_COUNT.step === 0 && Math.abs(n - longJump) <= longJump * ROUND_COUNT.share;
  const text = `the skip completed ${done} day${done === 1 ? '' : 's'} (${training} of training, ${rest} of rest): never narrate a different number of days`;
  const out: NarrationIssue[] = [];
  for (const s of sentencesOf(narrative)) {
    for (const m of s.matchAll(DAY_COUNT)) {
      const n = numberFromWords(m[1]!);
      // A count still to come that matches a dated event or card (the next leave, a deadline, a mission's days left) is not the skip's.
      const ahead = FUTURE_BEFORE.test(s.slice(0, m.index)) || FUTURE_AFTER.test(s.slice((m.index ?? 0) + m[0].length));
      if (ahead && future.some((f) => Math.abs(f - n) <= 1)) continue;
      // A count since a dated past event (m9-playtest7 item 12: "For twelve days" on D10 M4, the last assignment D29 M3) is right.
      if (past.includes(n)) continue;
      if (Number.isFinite(n) && n > 0 && !right.has(n) && !roundRight(n)) {
        out.push({ kind: 'dayCountWrong', text, sentence: s });
        break;
      }
    }
  }
  return out;
}

/**
 * Number words for spans (item 9), as ranges (m9-playtest3 item 3): "a few weeks" is two to five weeks, "several" three to seven, "a
 * couple of" two or three; an exact word is its own number.
 */
const SPAN_NUMBERS: Readonly<Record<string, readonly [number, number]>> = { a: [1, 1], an: [1, 1], one: [1, 1], two: [2, 2], three: [3, 3], four: [4, 4], five: [5, 5], six: [6, 6], seven: [7, 7], eight: [8, 8], nine: [9, 9], ten: [10, 10], eleven: [11, 11], twelve: [12, 12], several: [3, 7], few: [2, 5], 'a few': [2, 5], 'a couple of': [2, 3], 'couple of': [2, 3] };
/**
 * A unit in the plural with no number (m9-playtest4 item 4; invented): "weeks" two weeks to half a year, "months" two months to two
 * years, "seasons" two to eight, "years" two or more. Vague spans are ranges, not errors, unless all of the range is wrong.
 */
const VAGUE_PLURAL: Readonly<Record<string, readonly [number, number]>> = { week: [2, 26], fortnight: [2, 13], month: [2, 24], season: [2, 8], year: [2, 1000] };
/** A unit's days as a range: a month is 28 to 31 days (the calendar's months are 30 and 31), a season about three months. */
const SPAN_DAYS: Readonly<Record<string, readonly [number, number]>> = { day: [1, 1], week: [7, 7], fortnight: [14, 14], month: [28, 31], season: [84, 96], year: [365, 368] };
/**
 * A span told as having passed (m9-playtest2 item 9, D-643; invented list): "over the past month", "for three weeks", "the weeks
 * passed", "months of training". A unit with no number reads as one (singular) or two (plural).
 */
const SPAN = /\b(?:(?:over|for|during|across|throughout|through|in|after|within)\s+(?:the\s+|these\s+|those\s+)?(?:past\s+|last\s+|following\s+|next\s+|long\s+)?((?:a\s+)?(?:couple\s+of|few)|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|several|\d{1,3})?\s*(day|week|fortnight|month|season|year)(s?)\b|\b(?:the\s+)?(day|week|month|season|year)(s)\s+(?:pass(?:ed|es)?|went\s+by|go\s+by|slip(?:ped)?\s+(?:by|past)|of\s+(?:training|drills|lessons|practice|study)))/gi;

/** A healing verb just before a span: the span is the wound's (it mends over weeks), not the skip's. */
const HEALING_SPAN = /\b(?:mend\w*|heal\w*|knit\w*|recover\w*|recuperat\w*|convalesc\w*)\b[^.]{0,40}$/i;

/**
 * A jump's narrated span that is far from the days it completed (m9-playtest2 item 9, D-643): "over the past month" for a one-day
 * montage. Day counts are A10's exact check (dayCountIssues); weeks, months, seasons and years are caught when more than twice or
 * under half the days done.
 */
function spanIssues(narrative: string, draft: TurnDraft): NarrationIssue[] {
  const report = draft.jump?.report;
  const done = report?.daysCompleted;
  if (done === undefined || done < 1) return [];
  // Every count the day check takes as right (m9-playtest8b item 4): the days done, the training and rest days, the days asked when the
  // jump ran to its end, and the clock's span. A span is wrong only when it is wrong for all of them.
  const asked = report?.requestedDays;
  const jumped = draft.timeAdvanced ? draft.timeAdvanced.seconds / 86_400 : null;
  const counts = [done, (report?.trainingDays ?? done) + (report?.restDays ?? 0), ...(asked !== undefined && (!report?.interrupted || done >= asked - 1) ? [asked] : []), ...(jumped !== null ? [jumped] : [])].filter((x) => x >= 1);
  const text = `the skip completed ${done} day${done === 1 ? '' : 's'}: tell a span of about that length (never "a month" or "weeks" for ${done === 1 ? 'one day' : `${done} days`})`;
  const out: NarrationIssue[] = [];
  for (const s of sentencesOf(narrative)) {
    for (const m of s.matchAll(SPAN)) {
      const unit = (m[2] ?? m[4] ?? '').toLowerCase();
      const plural = (m[3] ?? m[5] ?? '') !== '';
      if (!unit || unit === 'day') continue;
      // A wound's own course (m9-playtest8b item 4: "letting your body mend slowly over the weeks"): healing runs on past the skip.
      if (HEALING_SPAN.test(s.slice(Math.max(0, (m.index ?? 0) - 60), m.index))) continue;
      const w = (m[1] ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
      // A plural with no number reads as two or more (two to five); the range is wrong only when all of it is.
      // A plural with no number is vague (m9-playtest4 item 4: "over months of focused effort" for 438 days): a wide range.
      const n: readonly [number, number] = w === '' ? (plural ? (VAGUE_PLURAL[unit] ?? [2, 5]) : [1, 1]) : /^\d+$/.test(w) ? [Number(w), Number(w)] : (SPAN_NUMBERS[w] ?? [1, 1]);
      const per = SPAN_DAYS[unit]!;
      const lo = n[0] * per[0];
      const hi = n[1] * per[1];
      if (counts.every((d) => lo > d * 2 + 1 || hi * 2 < d - 1)) {
        out.push({ kind: 'spanWrong', text, sentence: s });
        break;
      }
    }
  }
  return out;
}

/** The words of a name that identify it (item 6): not a title. */
const nameWords = (name: string): string[] => name.split(/[\s'-]+/).filter((w) => w.length >= 3 && !/^(master|knight|grand|high|lord|darth|jedi|the|of)$/i.test(w));
/** A name appears in a text (any identifying word of it, whole word, case-blind). */
export function namesIn(text: string, name: string): boolean {
  const words = nameWords(name);
  return words.length > 0 && words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text));
}

/**
 * The taking told (m9-playtest4 item 2; invented list): the narration states that the master has taken the character as Padawan, or
 * the master says so ("you are my Padawan now", "I will train you").
 */
const TAKEN = /\b(?:(?:tak(?:e|es|en|ing)|took|chos(?:e|en)|choos(?:e|es|ing)|accept(?:s|ed|ing)?|claim(?:s|ed)?|name[sd]?)\b[^.!?]{0,40}\bas\s+(?:my|his|her|their|a)\s+(?:padawan|apprentice|student)|(?:you\s+are|you're|you\s+will\s+be|you\s+shall\s+be|you\s+become|you\s+became|you\s+have\s+become)\s+(?:now\s+)?(?:my|his|her|their)\s+(?:padawan|apprentice|student)|\bmy\s+(?:padawan|apprentice)\b|\bI\s+(?:will|shall)\s+(?:train|teach)\s+you\b|\bI\s+(?:have\s+)?(?:chosen|take|choose)\s+you\b)/i;

/** Whether a narration tells the new master's taking (named, and the taking stated or said). */
export const masterTold = (narrative: string, master: string): boolean => namesIn(narrative, master) && TAKEN.test(narrative);

/** The meeting's checked facts (m9-playtest4 item 2): the master's name and possessive ("his"). */
export interface MasterMeetingCheck {
  name: string;
  possessive: string;
}

/**
 * A new master whose meeting the narration leaves out (m9-playtest2 item 6, D-639): THE MASTER line must be played. Since m9-playtest4
 * item 2 naming the master is not enough ("No time for wasted breath..."): the narration must say he has taken the character as his
 * Padawan, or he says so. Retried once; then the code appends one sentence (settleNarration).
 */
function masterIssues(narrative: string, master: MasterMeetingCheck | string | null | undefined): NarrationIssue[] {
  if (!master) return [];
  const m = typeof master === 'string' ? { name: master, possessive: 'their' } : master;
  if (masterTold(narrative, m.name)) return [];
  return [{ kind: 'masterNotTold', text: `${m.name} has taken the character as ${m.possessive} Padawan: tell this meeting now, with ${m.name} saying so in person or the narration stating it (THE MASTER line)`, sentence: '' }];
}

/** The Council choosing, assigning or pairing a Padawan (m9-playtest4 item 3; invented list): masters choose on the record. */
const COUNCIL_CHOSE = /\bcouncil\b[^.!?]{0,120}\b(?:chose|choose|chooses|chosen|choosing|select(?:s|ed|ing)?|assign(?:s|ed|ing)?|appoint(?:s|ed|ing)?|pair(?:s|ed|ing)?|decree[sd]?|decid(?:e|es|ed|ing))\b|\b(?:step(?:s|ped|ping)?|emerg(?:e|es|ed|ing)|came|comes)\s+(?:forward\s+)?(?:from|out\s+of)\s+(?:among\s+)?(?:the\s+)?(?:gathered\s+|assembled\s+|seated\s+)?(?:high\s+|jedi\s+)?council\b/i;
const PADAWAN_WORDS = /\b(?:padawan|apprentice|master|student|you)\b/i;
/**
 * The masters or Knights choosing, with the Council only convening or meeting (m9-playtest6 item 9: "the Council is convening, and
 * the masters choose soon" was flagged): news of the rite, told right.
 */
const MASTERS_CHOOSE = /\b(?:masters?|knights?)\b[^.!?]{0,40}\b(?:chose|choose|chooses|choosing|select(?:s|ed|ing)?)\b/i;
const COUNCIL_ONLY_MEETS = /\bcouncil\b[^.!?]{0,40}\b(?:conven\w*|meet(?:s|ing)?|met|gather\w*|assembl\w*|sit(?:s|ting)?|sat|session)\b/i;
/** The Council itself choosing, a few words on ("the Council has chosen", "the Council will assign"). */
const COUNCIL_VERB = /\bcouncil\b\s+(?:\w+\s+){0,3}(?:chose|chooses|choosing|chosen|selects?|selected|assign\w*|appoint\w*|pair\w*)\b/i;
const councilChose = (x: string): boolean => COUNCIL_CHOSE.test(x) && !(MASTERS_CHOOSE.test(x) && COUNCIL_ONLY_MEETS.test(x) && !COUNCIL_VERB.test(x));

/**
 * The rites told wrong (m9-playtest4 item 3): the Council choosing a Padawan ("Oran stepping from the gathered Council members"), or
 * before the Ruusan Reformation a crystal trek the code never ran ("following your return from Ilum").
 */
function riteIssues(narrative: string, rites: KnownWounds['rites']): NarrationIssue[] {
  if (!rites) return [];
  const out: NarrationIssue[] = [];
  const trip = rites.crystalGiver && rites.crystalSite ? new RegExp(`\\b(?:(?:return(?:ed|ing)?|back|home|came)\\s+from\\s+(?:the\\s+)?(?:${rites.crystalSite}|crystal\\s+caves?)|(?:trip|journey|pilgrimage|trek|expedition|voyage|travel(?:led|ed)?|went|go|gone)\\s+to\\s+(?:the\\s+)?(?:${rites.crystalSite}|crystal\\s+caves?))\\b`, 'i') : null;
  for (const x of sentencesOf(narrative)) {
    if (rites.selection && councilChose(x) && PADAWAN_WORDS.test(x)) out.push({ kind: 'riteWrong', text: 'a Knight or Master chooses a Padawan, on the record: never the Council choosing, assigning or pairing one, and the master does not step from among the Council', sentence: x });
    else if (trip?.test(x)) out.push({ kind: 'riteWrong', text: `the crystal came from ${rites.crystalGiver}, here in the Temple: the character never travelled to ${rites.crystalSite} (no crystal trek before the Ruusan Reformation)`, sentence: x });
  }
  return out;
}

/**
 * Gear gained in the prose (m9-playtest5 item 12; invented lists): issued by a quartermaster, handed over, salvaged, looted or picked
 * up, with a carried thing named. A datapad or a message handed over is reading, not an item.
 */
const GEAR_GAINED = /\b(?:issu(?:e|es|ed|ing)\s+(?:you|him|her|them)\b|(?:hands?|handed|gives?|gave|passes|passed|tosses|tossed)\s+you\b|you(?:'ve|\s+have|\s+are|\s+were)?\s+(?:been\s+)?(?:receive[sd]?|issued|salvag(?:e|ed)|pocket(?:ed)?|loot(?:ed)?|pick(?:ed)?\s+up|take|took|claim(?:ed)?|collect(?:ed)?|scaveng(?:e|ed)|pr(?:y|ied)|strip(?:ped)?|grab(?:bed)?|recover(?:ed)?)\b)[^.!?]{0,60}\b(?:blasters?|pistols?|rifles?|carbines?|vibro-?\w+|knife|knives|armou?r|medpacs?|grenades?|detonators?|power\s+cells?|energy\s+cells?|rations|gear|equipment|supplies|spare\s+parts|components|crystals?|lightsabers?|holocrons?|weapons?|scanners?|macrobinoculars|stim(?:pack)?s?|bacta|credits?|kits?)\b/i;

/** Gear the narration gives with no event for it (item 12): only a trade (buy or issue) records an item. */
function gearIssues(narrative: string, recorded: boolean | undefined): NarrationIssue[] {
  if (recorded !== false) return [];
  const text = 'only the code records items: never state that the character is issued, given, bought, salvaged, looted or picks up gear unless you send the trade event for it (dir issue for an issue by a quartermaster or the Order); after a job or a fight nothing is taken';
  return sentencesOf(narrative).filter((x) => GEAR_GAINED.test(x) && !NEGATED.test(x)).map((sentence) => ({ kind: 'gearGranted' as const, text, sentence }));
}

/** A ship of the character's own, or one handed to them, in prose (m9-overnight 2A2: "your battered light freighter" with "SHIPS | No ships."). */
const OWN_SHIP = /\byour (?:own |old |trusty |battered |beat-up |beaten |aging |ageing |worn |patched |little |faithful |rust\w* |\w+-class |light |armed |modified |souped-up )*(?:ship|freighter|starship|shuttle|starfighter|transport|yacht|vessel|gunship)\b|\b(?:gives?|gave|hands?|handed|signs? over|signed over|turns? over|turned over)\s+you\s+(?:the\s+)?(?:keys|codes|command codes|title)\s+(?:to|of)\s+(?:a|an|the|his|her|their)\b|\byou(?:'ve| have| now)?\s+(?:own|acquire|acquired|inherit|inherited|win|won)\s+(?:a|an|the)\s+(?:\w+\s+){0,3}(?:ship|freighter|starship|shuttle|starfighter|transport|yacht)\b/i;

/** No ship on the sheet (m9-overnight 2A2): the prose gives the character none (a ship comes only by the ship events). */
function shipIssues(narrative: string, owned: number | undefined): NarrationIssue[] {
  if (owned === undefined || owned > 0) return [];
  const text = 'the character owns no ship (SHIPS: none): never call any ship theirs or have one given to them; they travel by passage unless the code records a ship';
  return sentencesOf(narrative).filter((x) => OWN_SHIP.test(x) && !NEGATED.test(x)).map((sentence) => ({ kind: 'gearGranted' as const, text, sentence }));
}

/** Words that tell a mission's end (m9-playtest5 item 1; invented list). */
const MISSION_END_WORDS = /\b(?:mission|assignment|orders?|sent\s+(?:back|home|on)|evacuat\w*|withdraw\w*|recall\w*|pulled\s+out|cut\s+short|fail(?:s|ed|ure)?|over|done|finished|complete[sd]?|heads?\s+back|back\s+(?:at|to|on|in))\b/i;

/**
 * A mission's end left out (m9-playtest5 item 1: "sent back to Balmorra" and the narration still offered "Examine the secure data
 * terminal"): when the end moved the character, the world they are on now is named; otherwise the end is told in words. Retried once;
 * then the code appends its line and drops the narrator's choices (pipeline).
 */
function missionEndIssues(narrative: string, end: KnownWounds['missionEnd']): NarrationIssue[] {
  if (!end) return [];
  const told = end.world ? namesIn(narrative, end.world) : MISSION_END_WORDS.test(narrative);
  return told ? [] : [{ kind: 'missionEndUntold', text: `the mission's end is the code's and happened this turn: tell it now (${end.line}) and leave the mission's scene; offer no choice from it`, sentence: '' }];
}

/** The code's one sentence for a meeting the retry still leaves out (m9-playtest4 item 2). */
export const masterSentence = (m: MasterMeetingCheck): string => `${m.name.replace(/^(?:(?:Jedi|Grand|High)\s+)*(?:Master|Knight)\s+/i, 'Master ')} has taken you as ${m.possessive} Padawan.`;

/** An answered summons the narration leaves (m9-playtest2 item 1a, D-634): the scene is the SCENE line's, with who calls. */
function summonsIssues(narrative: string, scene: { who: string; line: string } | null | undefined): NarrationIssue[] {
  if (!scene) return [];
  const who = scene.who.replace(/^(?:your|the)\s+/i, '');
  const said = namesIn(narrative, who) || (/instructor|battlemaster|overseer|council/i.test(who) && new RegExp(who.split(/\s+/).pop()!, 'i').test(narrative));
  return said ? [] : [{ kind: 'summonsLeft', text: `the character answers the summons: tell exactly this scene (${scene.line}); stay on it`, sentence: '' }];
}

/** The character hurt by something (m9-playtest8 item 12): "the slab clips your shoulder", "a shard cuts your arm". Invented list. */
const HARM_ON_YOU = /\b(?:clips?|clipped|clipping|slams?\s+into|slammed\s+into|smash(?:es|ed)?\s+into|crash(?:es|ed)?\s+into|catch(?:es)?|caught|graz(?:es|ed)|cuts?|gash(?:es|ed)|bruis(?:es|ed)|burns?|burned|burnt|scorch(?:es|ed)|wrench(?:es|ed)|sprain(?:s|ed)|strikes?|struck|hits?|knocks?|knocked)\b[^.!?]{0,40}?\byour\s+(?:\w+\s+)?(?:shoulder|arm|leg|head|side|ribs?|hand|knee|back|chest|hip|ankle|wrist|face|temple|forehead|cheek|foot|feet|fingers?|skull|spine|thigh|shin|elbow)\b|\b(?:you\s+are|you're|you\s+were|you\s+get|you\s+got)\s+(?:\w+\s+)?(?:hurt|injured|wounded|cut|burned|bruised|thrown\s+(?:back|down|against))\b/i;
/** The character failing at what they do (item 12): "your focus slips", "you lose your grip". Invented list. */
const FAIL_YOU = /\byour\s+(?:focus|concentration|grip|hold|control|footing|balance)\s+(?:slips?|slipped|falters?|faltered|breaks?|broke|wavers?|wavered|fails?|failed|gives?\s+way|crumbles?|shatters?|snaps?)\b|\byou\s+(?:lose|lost)\s+(?:your\s+)?(?:grip|focus|concentration|hold|control|footing|balance)\b/i;
/** A harm or failure told as not happening ("nearly clips your shoulder", "your grip never slips"). */
const NOT_HAPPENED = /\b(?:nearly|almost|narrowly|barely|threaten\w*|would|could|might|if|miss\w*|avoid\w*|dodg\w*|parr\w+|block\w*|deflect\w*|sidestep\w*|wide of|short of|harmless\w*|unharmed|uninjured|untouched|no (?:wound|harm|injury|damage)|without (?:a |any )?(?:wound|harm|injury)|not|never|before it can|feel\w* as if|as though)\b/i;

/**
 * An injury, a slip or a failure narrated with nothing behind it (m9-playtest8 item 12: in a Force-only drill "your focus slips ... The
 * slab clips your shoulder", with no hazard, wound or failed roll in the engine log). Outside fights, battles and jumps (their own checks
 * read their records): a hurt needs a hazard or a wound this turn; a failure needs a failed roll (a check, a training session's failure or
 * partial outcome) or a hazard.
 */
export function harmNotRolledIssues(narrative: string, draft: TurnDraft): NarrationIssue[] {
  if ((draft.combat && !draft.combat.quiet) || draft.battle || draft.jump || draft.hold) return [];
  const hurt = (draft.applied ?? []).some((a) => a.event.type === 'hazardResolved' || (a.event.type === 'healthSynced' && ((a.event['addWounds'] as unknown[] | undefined) ?? []).length > 0));
  const failedRoll = hurt || (draft.checks ?? []).some((c) => !c.success) || (draft.training?.ok === true && ['failure', 'partial'].includes(draft.training.card.outcome));
  const out: NarrationIssue[] = [];
  for (const sentence of sentencesOf(narrative)) {
    for (const cl of clausesOf(sentence)) {
      if (NOT_HAPPENED.test(cl)) continue;
      if (!hurt && HARM_ON_YOU.test(cl)) {
        out.push({ kind: 'harmNotRolled', text: "nothing hurt the character this turn (no hazard or wound in the engine log): hazards and injuries are the engine's rolls; do not narrate the character struck, cut or hurt", sentence });
        break;
      }
      if (!failedRoll && FAIL_YOU.test(cl)) {
        out.push({ kind: 'harmNotRolled', text: "no roll failed this turn: a slip or a failure is the engine's roll; do not narrate the character's focus, grip or footing failing", sentence });
        break;
      }
    }
  }
  return out;
}

/**
 * The contradictions between a narration and the turn's resolved block. `woundedOrHealing`: the character has wounds or
 * the turn is a time jump or a healing action (only then is healing prose checked).
 */
export function checkNarration(narrative: string, draft: TurnDraft, woundedOrHealing: boolean, known: KnownWounds = { player: [] }, previous: string | null = null): NarrationIssue[] {
  const issues: NarrationIssue[] = [];
  if (previous) issues.push(...repeatedIssues(narrative, previous));
  if (draft.combat && !draft.combat.quiet) issues.push(...combatIssues(narrative, draft.combat, combatFacts(draft.combat)));
  if (woundedOrHealing) issues.push(...healingIssues(narrative, draft));
  issues.push(...misplacedIssues(narrative, draft, known));
  issues.push(...lastingIssues(narrative, lastingViews(draft.combat && !draft.combat.quiet ? draft.combat : null, known.lasting ?? [])));
  issues.push(...captorIssues(narrative, known.captors ?? null));
  issues.push(...missionIssues(narrative, draft, known.mission ?? {}));
  issues.push(...stageIssues(narrative, known.stageWaiting));
  issues.push(...stageFailedIssues(narrative, known.stageFailed));
  issues.push(...earthMonthIssues(narrative));
  issues.push(...travelIssues(narrative, draft, known));
  issues.push(...moveIssues(narrative, draft, known));
  issues.push(...dayCountIssues(narrative, draft, known.future ?? [], known.past ?? []));
  issues.push(...spanIssues(narrative, draft));
  issues.push(...masterIssues(narrative, known.masterMeeting));
  issues.push(...riteIssues(narrative, known.rites));
  issues.push(...summonsIssues(narrative, known.summonsScene));
  issues.push(...missionEndIssues(narrative, known.missionEnd));
  issues.push(...gearIssues(narrative, known.gearRecorded));
  issues.push(...shipIssues(narrative, known.shipsOwned));
  issues.push(...harmNotRolledIssues(narrative, draft));
  return issues;
}

/** How a narration with issues was settled (the engine log says which). */
export interface NarrationSettled {
  narrative: string;
  how: 'reworded' | 'summary' | 'trimmed';
}
export type Recheck = (text: string) => readonly NarrationIssue[];

/**
 * The narration with only the outcome list's terms swapped (repairWording), when that alone settles every issue: the
 * result is checked again and must be clean (D-236). Null otherwise: the caller retries, then falls back.
 */
export function rewordable(narrative: string, issues: readonly NarrationIssue[], recheck: Recheck): string | null {
  if (!issues.length || !issues.every((i) => i.kind === 'mechanicalTerms')) return null;
  const reworded = repairWording(narrative, { steel: issues.some((i) => i.text === STEEL_TEXT) });
  return reworded !== narrative && recheck(reworded).length === 0 ? reworded : null;
}

/**
 * A narration that still has issues, settled in code (D-197, D-209, D-236). Wording repair only swaps terms and never
 * removes a sentence, and its result is checked again; otherwise the offending sentences are removed, in a fight too
 * (m9-playtest5 item 8), and the rest of the narration stands.
 */
export function settleNarration(narrative: string, draft: TurnDraft, issues: readonly NarrationIssue[], recheck: Recheck, master: MasterMeetingCheck | null = null): NarrationSettled {
  const reworded = rewordable(narrative, issues, recheck);
  if (reworded !== null) return { narrative: reworded, how: 'reworded' };
  // m9-playtest5 item 8 (amends D-209): when both attempts fail only the flagged sentences go and the rest of the narration is shown,
  // never the code-written summary in its place. A fight's omission with no sentence to cut leaves the narration as it is (the fight's
  // cards show the exchanges). Only a fight narration whose every sentence was flagged falls back to the summary (nothing is left).
  const bad = new Set(issues.map((i) => i.sentence).filter(Boolean));
  // Paragraphs kept, as in the repair.
  const kept = paragraphsOf(narrative).map((p) => sentencesOf(p).filter((s) => !bad.has(s)).join(' ')).filter(Boolean);
  if (!kept.length && draft.combat) return { narrative: combatSummary(draft.combat).join(' '), how: 'summary' };
  // The feed never loses a blow (m9-playtest5 ruling b): a cut sentence that held a hit or a kill the fight's cards record, and that
  // nothing kept still tells, gets the code's line for it appended, as a mission's end is.
  if (draft.combat && bad.size) {
    const lines = lostBlows(draft.combat, [...bad], kept.join(' '));
    if (lines.length) kept.push(lines.join(' '));
  }
  // A meeting still left out (m9-playtest4 item 2): one short code sentence appended.
  if (master && issues.some((i) => i.kind === 'masterNotTold')) kept.push(masterSentence(master));
  return { narrative: kept.length ? kept.join('\n\n') : 'Time passes as the engine recorded.', how: 'trimmed' };
}

/** Words that tell a fighter going down for good (ruling b; invented list). */
const DOWN_WORDS = /\b(?:cut(?:s)? down|falls?|fell|dies|died|dead|kill(?:s|ed)?|slain|slays?|collapses?|drops?|crumples?|goes down|is down|destroy(?:s|ed)?|disabl(?:es|ed)|finish(?:es|ed) off)\b/i;

/**
 * The code's lines for the blows a cut took out (m9-playtest5 ruling b): each wounding or severing hit, and each fighter down (dead,
 * dying, incapacitated, destroyed or disabled), that a cut sentence told (the target named, with the wound's place or a down word)
 * and the kept text no longer tells.
 */
export function lostBlows(c: CombatDraft, cut: readonly string[], kept: string): string[] {
  if (!c.fighters?.length) return [];
  const facts = combatFacts(c);
  const pc = c.fighters.find((f) => f.id === 'pc')?.name ?? 'You';
  const names = (id: string, name: string): RegExp => {
    const words = id === 'pc' ? ['you', 'your', name] : [name, name.split(/\s+/)[0] ?? name];
    return new RegExp(`\\b(?:${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i');
  };
  const tells = (text: string, who: RegExp, what: RegExp): boolean => sentencesOf(text).some((s) => who.test(s) && what.test(s));
  const out: string[] = [];
  for (const h of facts.hits) {
    if (!h.severity && !h.severed) continue;
    const where = PART_PROSE[h.part.replace(/^(left|right)/, '').toLowerCase()];
    if (!where) continue;
    const who = names(h.targetId, h.targetName);
    if (!cut.some((s) => who.test(s) && where.test(s)) || tells(kept, who, where)) continue;
    const striker = h.byPlayer ? pc : (c.fighters.find((f) => f.id === c.narrate.find((r) => r.n === h.n)?.targetId)?.name ?? 'The opponent');
    out.push(`${striker} hits ${h.targetName}: ${woundWords(h)}.`);
  }
  for (const f of c.fighters) {
    if (!['Dead', 'Dying', 'Incapacitated', 'Destroyed', 'Disabled'].includes(f.status)) continue;
    const who = names(f.id, f.name);
    if (!cut.some((s) => who.test(s) && DOWN_WORDS.test(s)) || tells(kept, who, DOWN_WORDS)) continue;
    out.push(`${f.id === 'pc' ? 'You are' : `${f.name} is`} ${f.status.toLowerCase()}.`);
  }
  return out;
}

/** settleNarration with the plain re-check (no known wounds, no previous reply). */
export function fallbackNarration(narrative: string, draft: TurnDraft, issues: readonly NarrationIssue[]): string {
  return settleNarration(narrative, draft, issues, (text) => checkNarration(text, draft, false)).narrative;
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
/** A morale break, a withdrawal or a capture in plain words for the code-written summary, or null. */
function leftTheFight(note: string): string | null {
  let m = /^(.+)'s morale breaks: surrenders/.exec(note);
  if (m) return `${m[1]} surrenders.`;
  m = /^(.+)'s morale breaks: disengages and flees/.exec(note);
  if (m) return `${m[1]} flees.`;
  m = /^(.+) withdraws: breaks off the fight and escapes/.exec(note);
  if (m) return `${m[1]} breaks off and escapes.`;
  m = /^(.+) is Spent and subdued: taken captive/.exec(note);
  if (m) return `${m[1]} is subdued and taken captive.`;
  return null;
}
const clipLine = (line: string): string => (line.length <= NARRATION_FALLBACK.maxLineChars ? line : `${line.slice(0, line.lastIndexOf(' ', NARRATION_FALLBACK.maxLineChars - 5))} ...`);
const woundWords = (h: HitFact): string => (h.severed ? `the ${partText(h.part)} severed` : h.severity ? `${h.severity} wound to the ${partText(h.part)}` : `a graze on the ${partText(h.part)}`);
const SEVERITY_RANK: Readonly<Record<string, number>> = { minor: 1, moderate: 2, severe: 3, critical: 4, mortal: 5 };

/**
 * The fallback's summary of a combat passage (D-209): at most NARRATION_FALLBACK.maxLines plain sentences: the count of
 * exchanges, hits and wounds each way, the key events (severed limbs, then the worst wounds, in exchange order), the
 * other wounds by location, the steps, and the end state. It stays short for a 300-exchange Resolve to end and never
 * contradicts the block (every wound's location is named).
 */
export function combatSummary(c: CombatDraft): string[] {
  const facts = combatFacts(c);
  const pc = c.fighters.find((f) => f.id === 'pc')?.name ?? 'You';
  const lines: string[] = [];
  const force = c.narrate.filter((r) => r.kind === 'force').length;
  const by = facts.hits.filter((h) => h.byPlayer);
  const on = facts.hits.filter((h) => !h.byPlayer);
  const wounding = (hs: HitFact[]): number => hs.filter((h) => h.severity || h.severed).length;
  lines.push(`${plural(c.narrate.length, 'exchange')} of fighting${force ? ` (${plural(force, 'use')} of the Force)` : ''}: ${pc} lands ${plural(by.length, 'hit')} (${wounding(by)} wounding) and takes ${plural(on.length, 'hit')} (${wounding(on)} wounding).`);
  // Key events: severed limbs first, then the worst wounds, told in exchange order.
  const ranked = [...facts.hits].filter((h) => h.severity || h.severed).sort((a, b) => Number(b.severed) - Number(a.severed) || (SEVERITY_RANK[b.severity ?? ''] ?? 0) - (SEVERITY_RANK[a.severity ?? ''] ?? 0) || a.n - b.n);
  const key = ranked.slice(0, NARRATION_FALLBACK.maxKeyEvents).sort((a, b) => a.n - b.n);
  const strikerOf = (h: HitFact): string => (h.byPlayer ? pc : (c.fighters.find((f) => f.id === c.narrate.find((r) => r.n === h.n)?.targetId)?.name ?? 'The opponent'));
  for (const h of key) lines.push(`${strikerOf(h)} hits ${h.targetName}: ${woundWords(h)}.`);
  // The other wounds by fighter and location, so none is left out (the check's woundOmitted rule).
  const rest = ranked.slice(NARRATION_FALLBACK.maxKeyEvents);
  if (rest.length) {
    const byTarget = new Map<string, string[]>();
    for (const h of rest.sort((a, b) => a.n - b.n)) byTarget.set(h.targetName, [...(byTarget.get(h.targetName) ?? []), woundWords(h)]);
    lines.push(clipLine(`Other wounds: ${[...byTarget].map(([t, w]) => `${t}, ${w.join(', ')}`).join('; ')}.`));
  }
  const missed = facts.didNotHappen.filter((d) => !d.startsWith('step ')).length;
  if (missed) lines.push(`${plural(missed, 'strike or attempt', 'strikes and attempts')} did not land.`);
  const steps = facts.steps;
  const done = steps.filter((st) => st.status !== 'NOT REACHED').map((st) => `${st.label} ${st.status === 'DONE' ? 'done' : 'failed'}`);
  if (done.length) lines.push(clipLine(`Steps: ${done.join('; ')}.`));
  const notReached = steps.filter((st) => st.status === 'NOT REACHED').map((st) => `${st.label} (${st.detail})`);
  if (notReached.length) lines.push(clipLine(`Not reached: ${notReached.join('; ')}.`));
  // Short of the intent (m9-fix-deflect): the attempt and how it fell short, so the summary keeps the player's goal.
  if (facts.shortOfIntent.length) lines.push(clipLine(`Short of the intent: ${facts.shortOfIntent.map((x) => `${pc} tries to ${x.kind === 'redirect' ? x.goal : x.goal.replace(/^uses /, 'use ')}, but ${x.result}`).join('; ')}.`));
  const standing = c.fighters.filter((f) => f.id !== 'pc' && !f.out && !f.engagedElsewhere).length;
  // Who broke, withdrew or was taken (pass 5 issue 7: Thug 4's surrender was left out), on the end line so the cap keeps it.
  const left = c.narrate.flatMap((r) => r.notes.map(leftTheFight).filter((x): x is string => x !== null));
  const leftText = left.length ? ` ${left.join(' ')}` : '';
  if (c.ended) lines.push(`The fight is over: ${c.ended.outcome}${c.ended.playerFate ? `; the opponent's choice: ${c.ended.playerFate}` : ''}.${leftText}`);
  else lines.push(`The fight goes on: ${plural(standing, 'opponent')} still standing.${leftText}`);
  // The end state always survives the cap.
  if (lines.length > NARRATION_FALLBACK.maxLines) return [...lines.slice(0, NARRATION_FALLBACK.maxLines - 1), lines[lines.length - 1]!];
  return lines;
}

/**
 * Wording repair (D-211, narrowed by D-236): the outcome list's terms are swapped for natural words and nothing else
 * changes. A severity label keeps its severity ("a painful, moderate wound" -> "a painful, deep wound"; "a mortal
 * strike" -> "a deadly strike"), so the wound and its place survive. No sentence is ever removed: one that still has an
 * engine term afterwards is left as it is, and the caller's re-check then falls back to the retry or the summary.
 */
export function repairWording(narrative: string, opts: { steel?: boolean } = {}): string {
  // Words already in the passage, and each one the repair puts in: a severity word is never used twice (M5 final check:
  // "grievous" three times in one paragraph).
  const used = new Set(wordsOf(narrative));
  const severityWord = (severity: string): string => {
    const options = SEVERITY_PROSE[severity.toLowerCase()];
    if (!options) return severity;
    const pick = options.find((w) => !used.has(w)) ?? options[0]!;
    used.add(pick);
    return pick;
  };
  const fixSentence = (sentence: string): string => {
    let fixed = sentence;
    for (let i = 0; i < 4; i++) {
      const m = STAMINA_PHRASE.exec(fixed);
      if (!m) break;
      fixed = fixed.slice(0, m.index) + staminaWords(m) + fixed.slice(m.index + m[0].length);
    }
    // A sentence that already says "unable to" loses the card's "out of the fight" clause instead of saying it twice
    // (M5 final check: "unable to stand, left unable to fight on").
    if (/\bunable to\b/i.test(fixed)) fixed = fixed.replace(/,?\s*(?:and |left |leaving (?:him|her|it|them|you) )?(?:entirely |completely )?out of the fight\b/gi, '');
    for (const [re, words] of WORD_SWAPS) fixed = fixed.replace(new RegExp(re.source, 'gi'), words);
    // The bare word last, after the phrases with natural swaps of their own.
    fixed = fixed.replace(/\bstamina\b/gi, (w) => (w[0] === 'S' ? 'Strength' : 'strength'));
    // Rule 10b: only when the check found steel in a lightsaber duel.
    if (opts.steel) fixed = fixed.replace(new RegExp(STEEL_WORD.source, 'gi'), (w) => (w[0] === 'S' ? 'Energy' : 'energy'));
    fixed = fixed.replace(new RegExp(OUTPACE_WORD.source, 'gi'), (w) => {
      const swap = OUTPACE_SWAP[w.toLowerCase()] ?? w;
      return w[0] === 'O' ? swap[0]!.toUpperCase() + swap.slice(1) : swap;
    });
    // Swap the severity word of each label, one label at a time (a sentence may hold several).
    for (let i = 0; i < 8; i++) {
      const m = SEVERITY_LABEL.exec(fixed);
      if (!m) break;
      const label = m[0].replace(/\b(minor|moderate|severe|critical|mortal)\b/i, (w) => severityWord(w));
      if (label === m[0]) break;
      fixed = fixed.slice(0, m.index) + label + fixed.slice(m.index + m[0].length);
    }
    return fixed;
  };
  // Paragraphs are kept (M5 final check: every reworded long fight came back as one paragraph).
  return paragraphsOf(narrative)
    .map((p) => sentencesOf(p).map(fixSentence).join(' '))
    .join('\n\n');
}

/** The paragraphs of a narration, split on blank lines as the feed renders them. */
const paragraphsOf = (text: string): string[] => text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
