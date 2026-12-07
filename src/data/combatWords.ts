// Natural combat words mapped to mechanics (Jared, D-179). The intent call is told the same mapping (intent.md); the
// engine applies this list to the player's typed text (or a choice's label) when the intent carries no combat move, so
// "parry the strike" never falls back to Continue. Grow the lists here; whole words or phrases, lower case.
import type { Stance } from './combat.config';

export interface CombatWordGroup {
  id: string;
  words: readonly string[];
  /** The stance the words ask for. */
  stance?: Stance;
  /** A take-position attempt (the position maneuver on the next strike exchange). */
  takePosition?: boolean;
  /** The defend action (m9-fix-parry): one exchange, the opponent's strike against the player's defence. No stance. */
  defend?: boolean;
}

export const COMBAT_WORD_GROUPS: readonly CombatWordGroup[] = [
  // Defending is an action, not a stance (Jared, m9-fix-parry): a stance is set only when the player names one.
  {
    id: 'defend',
    words: [
      'parry', 'parries', 'parrying', 'parried', 'block', 'blocks', 'blocking', 'blocked', 'defend', 'defends', 'defending', 'hold', 'hold my ground', 'hold your ground', 'hold firm', 'hold the line', 'stand my ground', 'stand your ground', 'standing my ground', 'stand firm', 'stand ready', 'guard', 'on guard', 'keep my guard up', 'guard up', 'brace', 'bracing', 'brace myself', 'deflect', 'deflects', 'deflecting', 'give ground', 'fall back', 'back away',
      'wait for an opening', 'waiting for an opening', 'wait for my opening', 'waiting for my opening', 'watch for an opening', 'watching for an opening', 'await an opening', 'awaiting an opening', 'wait for him', 'wait for her', 'wait for them', 'wait for his attack', 'wait for her attack', 'wait for the attack',
      'let him come', 'let her come', 'let them come', 'let it come', 'let him attack', 'let her attack', 'let them attack', 'let him come to me', 'counter', 'counters', 'countering', 'counter him', 'counter her',
    ],
    defend: true,
  },
  { id: 'attack', words: ['press', 'press the attack', 'attack', 'attacks', 'push forward', 'overwhelm', 'go on the offensive'], stance: 'aggressive' },
  { id: 'evade', words: ['dodge', 'dodges', 'evade', 'evades', 'sidestep', 'sidesteps', 'roll', 'roll away', 'duck'], stance: 'defensive', takePosition: true },
  { id: 'reposition', words: ['circle', 'circles', 'reposition', 'high ground', 'get behind', 'flank', 'outflank'], takePosition: true },
  /** Explicit movement only (D-191): a position contest. */
  { id: 'drive', words: ['push back', 'push him back', 'push her back', 'push them back', 'drive back', 'drive him back', 'drive her back', 'drive them back', 'take ground', 'gain ground', 'force them back'], takePosition: true },
];

/**
 * Sending blaster bolts back (Jared, m9-fix-deflect): "deflect / reflect / redirect / send the bolts back at X" is the redirect
 * action aimed at X, never a strike and never a stance. Read per clause (combatTurn.ts isRedirectClause):
 * - `always`: redirect and reflect with a bolt word or a "back" phrase;
 * - `deflect`: deflect with a "back" phrase, or a bolt word aimed at someone ("deflect the bolts at the thugs");
 * - `withBolt`: other verbs (send, return, bat, turn, bounce, knock, swat, angle) need a bolt word and a "back" phrase.
 * Lightning is never a bolt here (Tutaminis is not this action).
 */
/**
 * How hard a Force action is pushed, in the player's words (m9-overnight 1A1): all-out first, then strong (the heavy effort), then light.
 * "An all-out Force Push, holding nothing back" was read as a redirect; these words are effort, never a redirect.
 */
export const EFFORT_WORDS: readonly (readonly [RegExp, 'allOut' | 'heavy' | 'light'])[] = [
  [/\ball[- ]out\b|\bwith (?:everything|all) (?:i have|i've got|i got|i can muster)\b|\bhold(?:s|ing)? nothing back\b|\beverything i(?:'ve| have) got\b|\bevery ounce\b|\bfull power\b|\ball my (?:power|strength|might)\b/, 'allOut'],
  [/\b(?:heavy|heavily|strong|powerful|mighty|hard|full-force|forceful|massive|huge|great)\s+(?:force\s+)?(?:push|shove|blast|wave)\b|\bpush(?:es|ing)? (?:hard|harder|with real force)\b|\b(?:heavy|strong) effort\b|\bstrongly\b|\bwith all my might\b|\bwith full force\b/, 'heavy'],
  [/\b(?:light|gentle|soft|small|little)\s+(?:force\s+)?(?:push|shove|nudge)\b|\bgently\b|\bnudge\b/, 'light'],
];

export const REDIRECT_WORDS = {
  always: /\b(?:redirect|redirects|redirecting|reflect|reflects|reflecting)\b/,
  deflect: /\b(?:deflect|deflects|deflecting)\b/,
  withBolt: /\b(?:send|sends|sending|return|returns|returning|bat|bats|batting|turn|turns|turning|bounce|bounces|bouncing|knock|knocks|knocking|swat|swats|swatting|angle|angles|angling)\b/,
  bolt: /\b(?:bolts?|shots?|blasts?|blaster fire|fire|barrage|volley|volleys)\b/,
  /** "the bolts back", "them back", or "back at / into / toward / on" someone. */
  back: /\b(?:bolts?|shots?|blasts?|fire|barrage|volley|it|them|one|each)\s+back\b|\bback\s+(?:at|into|toward|towards|on|upon|to|in)\b/,
  /** A bolt word aimed at someone without "back": "deflect the bolts at the thugs". */
  aimedAt: /\b(?:bolts?|shots?|blasts?|fire|barrage|volley)\b.*\b(?:at|toward|towards)\b/,
  never: /\blightning\b/,
} as const;

/**
 * Attack verbs (Jared, D-191): a strike step, never a position contest. Against minions a strike step is a strike roll.
 * Whole words or phrases, lower case; 'attack' and 'press' stay stance words (the attack group above).
 */
export const STRIKE_WORDS: readonly string[] = [
  'strike', 'strikes', 'striking', 'heavy strikes', 'heavy strike', 'cut', 'cuts', 'cutting', 'cut down', 'carve', 'carve through', 'carving', 'slash', 'slashes', 'slashing', 'hack', 'hacks', 'hacking', 'cleave', 'cleaves', 'swing', 'swings', 'swinging', 'thrust', 'thrusts', 'lunge', 'lunges', 'stab', 'stabs', 'slice', 'slices', 'hew', 'chop', 'chops', 'bisect', 'behead', 'hit', 'hits',
];

/**
 * Force gestures (Jared, combat pass 2 issue 3; D-210): "thrust out my hand", "raise my palm", "extend both hands". A
 * gesture is part of the Force action named in the same sentence (or the intent's Force step), never a strike, so
 * "thrust" in "thrust out my hand" is not an attack verb. Matched as: verb, an optional direction, an optional owner
 * and describing word, then a hand word.
 */
export const FORCE_GESTURE = new RegExp(
  `\\b(thrust|thrusts|thrusting|throw|throws|throwing|stretch|stretches|stretching|extend|extends|extending|raise|raises|raising|lift|lifts|lifting|sweep|sweeps|sweeping|hold|holds|holding|reach|reaches|reaching|fling|flings|flinging|jab|jabs|shove|shoves|push|pushes|pushing|splay|splays|open|opens|point|points|pointing|snap|snaps|clench|clenches|clenching|curl|curls|curling|spread|spreads|spreading)` +
    `(?: (?:out|forth|forward|outward|up|upward|toward \\w+))?(?: (?:my|both|one|an|a|the|his|her|their))?(?: (?:open|free|left|right|empty|outstretched|off))? (hand|hands|palm|palms|arm|arms|fingers|fist)\\b`,
  'g',
);

/** Object words in a throw clause -> the terrain tag thrown (D-216; pass 2: "a heavy rock" became "a fallen log"). */
export const OBJECT_WORDS: Readonly<Record<string, readonly string[]>> = {
  looseRock: ['rock', 'rocks', 'stone', 'stones', 'boulder', 'boulders', 'slab'],
  fallenTimber: ['log', 'logs', 'branch', 'branches', 'timber', 'tree', 'trunk'],
  debris: ['debris', 'rubble', 'masonry', 'chunk of masonry', 'pillar'],
  iceChunks: ['ice', 'chunk of ice', 'ice chunk', 'icicle', 'icicles'],
  crates: ['crate', 'crates', 'container', 'containers', 'barrel', 'barrels'],
  machinery: ['machinery', 'machine', 'console', 'generator', 'engine'],
  furniture: ['chair', 'chairs', 'bench', 'benches', 'table', 'tables', 'desk', 'desks', 'stool', 'stools', 'furniture', 'cabinet', 'shelf', 'shelves', 'statue', 'planter', 'lamp'],
};

/** Words that name a Force action in a clause (so an attack verb in it is not a separate strike), by step action. */
export const FORCE_CLAUSE_WORDS: Readonly<Record<string, readonly string[]>> = {
  saberThrow: ['saber throw', 'throw my saber', 'throw my lightsaber', 'throw the saber', 'throw the lightsaber', 'hurl my saber', 'hurl my lightsaber', 'saber toss', 'toss my saber'],
  recall: ['recall my saber', 'call my saber', 'summon my saber', 'call the saber back', 'recall the saber', 'pull my saber back'],
  push: ['force push', 'force-push', 'force pushes', 'push with the force', 'telekinetic push', 'force wave'],
  choke: ['choke', 'force choke', 'grip', 'force grip'],
  lightning: ['lightning', 'force lightning'],
  throw: ['throw a rock', 'throw rocks', 'hurl a rock', 'throw a log', 'throw debris', 'throw a crate', 'telekinesis', 'telekinetically', 'fling', 'hurl'],
  mindTrick: ['mind trick', 'jedi mind trick', 'force persuasion'],
};

/**
 * Form names and well-known Legends techniques -> form id ("use Shii-Cho fundamentals" keeps or switches to Shii-Cho).
 * Form numbers count too (Form I .. Form VII; Form V is Djem So unless Shien is named).
 */
export const FORM_WORDS: Readonly<Record<string, string>> = {
  'shii-cho': 'shiiCho',
  'shii cho': 'shiiCho',
  shiicho: 'shiiCho',
  'form i': 'shiiCho',
  'sun djem': 'shiiCho',
  makashi: 'makashi',
  'form ii': 'makashi',
  soresu: 'soresu',
  'form iii': 'soresu',
  ataru: 'ataru',
  'form iv': 'ataru',
  'hawk-bat swoop': 'ataru',
  shien: 'shien',
  'djem so': 'djemSo',
  'djem-so': 'djemSo',
  'form v': 'djemSo',
  niman: 'niman',
  'form vi': 'niman',
  juyo: 'juyo',
  vaapad: 'vaapad',
  'form vii': 'juyo',
};

/** Words that end a sparring session like the Stop sparring button (Jared, D-199); "solah" is the Legends call to yield a bout. */
export const STOP_SPAR_WORDS: readonly string[] = ['close the spar', 'close the session', 'close the sparring session', 'end the sparring session', 'end the session', 'end the spar', 'end the bout', 'end the match', 'stop sparring', 'stop the spar', 'stop the session', 'stop the bout', "that's enough", 'that is enough', 'enough for today', 'enough for now', 'i yield', 'yield', 'solah', 'call it a day', 'we are done', "we're done", 'i am done', "i'm done"];

/**
 * Words that leave the scene (m9-playtest8 item 2: "I go to the lower levels and fight gang enforcers" with a spar open turned the spar into
 * a real fight against the master): going, heading or leaving for somewhere else. Invented list. "Walk toward him" or "step back" are moves
 * inside the fight, not leaving it.
 */
export const LEAVE_SCENE = new RegExp(String.raw`\b(?:go|goes|going|went|head|heads|heading|headed|leave|leaves|leaving|left the|travel\w*|depart\w*|make (?:my|our) way|set (?:off|out))\b(?:[^.!?]{0,30}?)\b(?:to|for|into|out|down|up|off|away|from|back to|the (?:lower|upper) levels?)\b`, 'i');

/**
 * A local place the player's own words go to (m9-playtest8b item 5: "I go to the lower levels and fight gang enforcers" left the header at
 * the Jedi Temple through the fight and the capture). Invented lists: the verbs of going somewhere, and the place nouns a place must end
 * in, with the kind each gives ("the lower levels", "Dex's Diner"); "Level 1313" too. A person ("go to Master Vash") is never a place.
 */
export const PLACE_NOUN_KINDS: Readonly<Record<string, 'district' | 'building' | 'room' | 'wilderness'>> = {
  levels: 'district', district: 'district', sector: 'district', quarter: 'district', undercity: 'district', underworld: 'district', slums: 'district', streets: 'district', alley: 'district', alleys: 'district', market: 'district', bazaar: 'district', plaza: 'district', docks: 'district', spaceport: 'district', 'landing platform': 'district', 'landing pad': 'district',
  cantina: 'building', bar: 'building', club: 'building', diner: 'building', warehouse: 'building', factory: 'building', palace: 'building', hangar: 'building', 'medical center': 'building', medcenter: 'building', enclave: 'building', academy: 'building', barracks: 'building',
  archives: 'room', library: 'room', salle: 'room', 'training hall': 'room', chamber: 'room', courtyard: 'room', gardens: 'room', refectory: 'room', 'meditation room': 'room',
  forest: 'wilderness', jungle: 'wilderness', desert: 'wilderness', ruins: 'wilderness', caves: 'wilderness', hills: 'wilderness', canyon: 'wilderness', swamp: 'wilderness', plains: 'wilderness',
};
const PLACE_VERB = String.raw`(?:go|goes|going|went|head|heads|heading|headed|make (?:my|our) way|made (?:my|our) way|sneak|sneaks|sneaking|slip|slips|slipping|venture|ventures|venturing|descend|descends|descending|walk|walks|walking|hurry|hurries|hurrying)`;
const PLACE_NOUN_LIST = Object.keys(PLACE_NOUN_KINDS).sort((a, b) => b.length - a.length);
const PLACE_IN_WORDS = new RegExp(String.raw`\b${PLACE_VERB}\s+(?:back\s+|down\s+|out\s+|over\s+|off\s+|up\s+)?(?:to|into|down to|down into|out to|over to|up to|back to)\s+((?:the\s+)?(?:[\w'-]+\s+){0,3}?(?:${PLACE_NOUN_LIST.join('|')})|level\s+\d+)\b`, 'i');

/** The place the words go to, with its kind, or null (m9-playtest8b item 5). */
export function placeInWords(text: string): { name: string; kind: 'district' | 'building' | 'room' | 'wilderness' } | null {
  const m = PLACE_IN_WORDS.exec(text);
  if (!m) return null;
  const name = m[1]!.replace(/\s+/g, ' ').trim();
  if (/^(?:the\s+)?(?:master|knight|padawan|lord|darth)\b/i.test(name)) return null;
  const noun = PLACE_NOUN_LIST.find((n) => new RegExp(String.raw`\b${n}$`, 'i').test(name));
  return { name, kind: noun ? PLACE_NOUN_KINDS[noun]! : 'district' };
}

/**
 * The weapon the player's words give the enemies they describe (m9-playtest8b item 5: "gang enforcers with blaster rifles" were fought as
 * pistol thugs): "with", "armed with", "carrying" or "wielding" and the weapon, or "rifle-armed". Invented list, the most specific first.
 */
const ENEMY_WEAPON_WORDS: readonly (readonly [RegExp, 'blasterRifle' | 'blasterPistol' | 'heavy' | 'slugPistol' | 'slugRifle' | 'scatterGun' | 'melee' | 'unarmed'])[] = [
  [/heavy (?:blasters?|repeaters?|repeating blasters?)|repeating blasters?|rotary blasters?|e-?web|missile launchers?|rocket launchers?/i, 'heavy'],
  [/scatter ?guns?|shotguns?/i, 'scatterGun'],
  [/slug ?rifles?|slugthrower rifles?|hunting rifles?/i, 'slugRifle'],
  [/slug ?pistols?|slugthrowers?|revolvers?/i, 'slugPistol'],
  [/(?:blaster )?rifles?|carbines?|blaster carbines?|sniper rifles?/i, 'blasterRifle'],
  [/(?:blaster )?pistols?|hold-?out blasters?|sidearms?|blasters/i, 'blasterPistol'],
  [/vibro-?(?:blades?|knives|knife|axes?|swords?|staffs?)|force pikes?|electrostaffs?|knives|knife|swords?|clubs?|batons?|staffs?|pipes?|machetes?/i, 'melee'],
  [/bare (?:hands|fists)|their fists|no weapons|unarmed/i, 'unarmed'],
];
const ARMED_WITH = /\b(?:with|armed with|carrying|wielding|toting|bearing)\s+([\w' -]+?)(?=\s*(?:[,.;!?]|$|\s(?:and|to|who|that|in|at|on|from|as|while|before)\b))/gi;

/** The enemies' weapon in the player's words, or null (m9-playtest8b item 5). The player's own ("with my pistol") is not theirs. */
export function enemyWeaponFromWords(text: string): (typeof ENEMY_WEAPON_WORDS)[number][1] | null {
  for (const m of text.matchAll(ARMED_WITH)) {
    const phrase = m[1]!.trim();
    if (/^(?:my|our|your|the force)\b/i.test(phrase)) continue;
    for (const [re, w] of ENEMY_WEAPON_WORDS) if (new RegExp(String.raw`^(?:[\w-]+\s+){0,3}?(?:${re.source})\b`, 'i').test(phrase)) return w;
  }
  const armed = /\b(rifle|pistol|blaster|vibroblade|knife|blade)-armed\b/i.exec(text);
  if (armed) return /rifle/i.test(armed[1]!) ? 'blasterRifle' : /pistol|blaster/i.test(armed[1]!) ? 'blasterPistol' : 'melee';
  return null;
}

/** The quiet line while striking a sparring partner for real waits for confirmation (m9-playtest8 item 2). */
export const SPAR_STRIKE_LINE = 'This is a spar with an ally. To strike for real, choose to attack them for real in the choices; any other action keeps it a spar.';

/** Words that mark talking in a fight (D-216): quoted speech, or a speech verb. */
export const SPEECH_WORDS: readonly string[] = ['say', 'says', 'said', 'call out', 'calls out', 'shout', 'shouts', 'tell', 'tells', 'demand', 'demands', 'offer', 'offers', 'plead', 'pleads', 'order', 'orders', 'yell', 'yells', 'announce', 'announces', 'ask', 'asks', 'negotiate', 'parley', 'talk', 'talks', 'warn', 'warns'];
/** The quiet line when the player only talks in a fight (D-216; pass 2 issue 25): what ends a fight, and what fights on. */
export const SPEECH_LINE = 'Words alone do not stop a fight. To end it: Disengage or Surrender, or accept a truce if the other side offers one. To fight on: a stance, a feint, a strike, a move.';

/** Words that mean "go on as before" (Continue; in a sparring session, play the bout out). */
export const CONTINUE_WORDS: readonly string[] = ['continue', 'keep fighting', 'fight on', 'keep going', 'carry on', 'go on'];

/**
 * Moving between range bands in the player's words (m9-distances, D-721): closing on the target, backing off, Force Speed, a Force leap and
 * a leap onto a height. Whole words and phrases, lower case.
 */
export const MOVE_WORDS = {
  advance: ['close in', 'close the distance', 'close on', 'closing in', 'charge', 'charges', 'rush', 'rush in', 'advance', 'advances', 'move in', 'step in', 'get in close', 'press forward', 'close the gap'],
  retreat: ['fall back', 'falls back', 'back off', 'back away', 'backs away', 'retreat', 'retreats', 'step back', 'steps back', 'get some distance', 'open the distance', 'pull back', 'withdraw a few', 'put distance', 'leap back', 'leaps back', 'jump back', 'jumps back', 'spring back', 'springs back', 'flip back', 'flips back'],
  /** A leap that dodges in place is no move. */
  inPlace: ['aside', 'out of the way', 'over the strike', 'over the blade', 'over the sweep', 'dodge', 'dodges'],
  speed: ['force speed', 'with speed', 'in a blur', 'blur of speed', 'force-enhanced speed', 'force dash'],
  jump: ['leap', 'leaps', 'leaping', 'jump', 'jumps', 'jumping', 'vault', 'vaults', 'spring onto', 'force jump', 'force leap'],
  onto: ['onto', 'up to the', 'up onto', 'on top of'],
} as const;

