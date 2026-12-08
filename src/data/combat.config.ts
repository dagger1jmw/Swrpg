// Duel rules (rolls.md §3-6; M5). Every number here is tunable; the spec values are marked, design
// defaults are logged in docs-v2/decisions.md (D-143 onward). 1 modifier point = 10 levels.
import type { CombatStakes } from './progression.config';

// ---- Advantage track and exchanges (rolls §3) ----
export const ADVANTAGE_MAX = 5;
/** A side at this advantage or more is the striker; the exchange is a strike exchange. */
export const STRIKE_AT = 3;

/** Build-up exchange: net margin -> track movement for the winner. |m| <= 1 moves 1 toward 0. */
export const BUILD_UP = { tieWithin: 1, steps: [[10, 3], [6, 2], [2, 1]] as readonly (readonly [number, number])[] } as const;

export const HIT_QUALITIES = ['graze', 'solid', 'clean', 'critical'] as const;
export type HitQuality = (typeof HIT_QUALITIES)[number];
/** Strike margin -> hit quality (rolls §3): below 4 the defender recovers. */
export const STRIKE_QUALITY: readonly (readonly [number, HitQuality])[] = [
  [16, 'critical'],
  [12, 'clean'],
  [8, 'solid'],
  [4, 'graze'],
];
export const STRIKE_MIN_MARGIN = 4;
/** An aimed strike (Jared, D-171): the strike roll takes this, and the chosen body part replaces the location roll. */
export const AIMED_STRIKE = { attackPenalty: -2 } as const;
/**
 * Cut-down (Jared, D-158): against a minion, a build-up exchange won by this margin (or more) is already a hit (quality
 * by the margin), unless the minion wears saber-resistant armor. Cleave (keeping the advantage after taking a minion
 * out) is recorded for later as a candidate Shii-Cho / Sokan form trait, not built.
 */
export const CUT_DOWN_MARGIN = 6;
/**
 * A strike that misses or is blocked (precognitive defense, a recovery) keeps the pressure: the track moves this
 * many steps toward 0 instead of resetting (D-156, Jared; rolls §3 amended). A landed hit or maneuver still resets.
 * 2 since D-206 (was 1): retuned with PRECOG to bring duel length back after the severed-leg rule (D-198). 3 since
 * D-244: retuned with PRECOG after the weapon-arm rule shortened duels again.
 */
export const MISSED_STRIKE_STEP = 3;
/**
 * A pattern's first use (D-146) jumps toward the strike, but by at most this many track steps in one move (Jared,
 * D-220; combat pass 2 balance row 2: one Push took the track from -3 to +3).
 */
export const FIRST_USE_MAX_GAIN = 4;
/**
 * A sequence strike step against a minion that misses by more than a tie (D-191) gives the minion at most this many
 * build-up steps (Jared, D-229; pass 1 number 4, pass 2 balance row 20).
 */
export const FORCED_MISS_MAX_LOSS = 1;

export const MANEUVERS = ['position', 'knockdown', 'disarm'] as const;
export type Maneuver = (typeof MANEUVERS)[number];
/** Minimum strike margin for a maneuver taken instead of a hit (rolls §3). */
export const MANEUVER_MIN: Record<Maneuver, number> = { position: 2, knockdown: 4, disarm: 8 };
/** What a landed maneuver gives (design defaults, D-143). Knockdown: the next exchange starts at this advantage. */
export const MANEUVER_EFFECT = { positionBonus: 1, knockdownAdvantage: 2, disarmedAttack: -4 } as const;

/** Seconds per exchange, rolled uniformly (rolls §3: 5-10). */
export const EXCHANGE_SECONDS = { min: 5, max: 10 } as const;
/** Physical load per exchange before the form's stamina multiplier (rolls §3, tunable). */
export const EXERTION_PER_EXCHANGE = 0.08;
/**
 * Safety cap (Jared, combat pass 2, D-208): a real fight with no outcome after this many exchanges ends as an exhausted
 * stalemate, both sides Spent. Sparring sessions keep their own exchange budget (D-168) and are exempt.
 */
export const FIGHT_SAFETY_CAP = { exchanges: 200 } as const;
/** Cover (Jared, D-243): a shooter in cover defends at +2 against a ranged attack. */
export const COVER_DEFENSE = 2;
/**
 * The code-written fallback narration (D-197, capped by D-209): a summary of at most maxLines sentences (counts of
 * exchanges, hits and wounds, up to maxKeyEvents key events, the steps, the end state), never the engine's sentences.
 * maxLineChars caps a sentence that lists many wounds.
 */
export const NARRATION_FALLBACK = { maxLines: 10, maxKeyEvents: 5, maxLineChars: 300 } as const;

// ---- Precognitive defense, Force insight, shatterpoint (rolls §3, §6) ----
/**
 * Precognitive defense (rolls §3 as amended by D-156, D-206 and D-244, Jared): chance min(0.5, Force Sense / 200), +0.10
 * centered. Was min(0.5, FS / 200) at first, min(0.25, FS / 400) under D-156; retuned in D-206 with MISSED_STRIKE_STEP
 * after the severed-leg rule (D-198) shortened duels; back to min(0.5, FS / 200) in D-244 after the weapon-arm rule.
 */
export const PRECOG = { load: 0.4, maxChance: 0.5, perForceSense: 1 / 200, centeredBonus: 0.1, maxForceMeter: 1.0 } as const;
export const FORCE_INSIGHT = { minForceSense: 60, gapAtLeast: 15, perForceSense: 1 / 200, lightBonus: 0.1, advantage: 2 } as const;
export const SHATTERPOINT_COMBAT = { dc: 15, advantage: 3, forceLoad: 0.3 } as const;

// ---- Circumstances (rolls §5; d20 points) ----
export const CIRCUMSTANCE = {
  surpriseAdvantage: 3,
  openingAdvantage: 2,
  position: 1,
  decisivePosition: 2,
  unstableFooting: -1,
  confinedFormPenalty: -1,
  perExtraAttacker: 1,
  maxNumbers: 3,
} as const;

/** State of mind in combat (rolls §5): attack / defense points, precog bonus. */
export const STATE_OF_MIND_COMBAT: Readonly<Record<string, { attack: number; defense: number; precog?: number }>> = {
  centered: { attack: 0, defense: 0, precog: 0.1 },
  anger: { attack: 1, defense: -2 },
  hatred: { attack: 1, defense: -2 },
  fear: { attack: -1, defense: -1 },
  despair: { attack: -1, defense: -1 },
  grief: { attack: -1, defense: -1 },
  /** Pride or overconfidence, only against an opponent believed weaker. */
  pride: { attack: 0, defense: -1 },
};

// ---- Beats (rolls §3 as amended by D-143: quiet and narrated beats) ----
export const STANCES = ['aggressive', 'balanced', 'defensive'] as const;
export type Stance = (typeof STANCES)[number];
/** Design defaults (D-143). */
export const STANCE_MODS: Record<Stance, { attack: number; defense: number }> = {
  aggressive: { attack: 1, defense: -1 },
  balanced: { attack: 0, defense: 0 },
  defensive: { attack: -1, defense: 1 },
};
// callMaster (m9-padawan-solo, D-739): a Padawan on work of their own calls the master in; the master arrives at the next beat.
export const TACTICS = ['feint', 'taunt', 'takePosition', 'disengage', 'surrender', 'useEnvironment', 'callMaster'] as const;
export type Tactic = (typeof TACTICS)[number];
/** Form change at a beat costs this many advantage steps toward the opponent (Q32). */
export const FORM_CHANGE_COST = 1;

/**
 * Combat integration by rank (m9-npc-force A2, Jared: NPCs get the CI a player of the same rank and standing would have, so they pay the same
 * Force costs). The CI every measured player start carries at its rank and assumed standing (D-721): a Padawan 10, a Knight or Master 20;
 * the Sith ranks as their Jedi twins (acolyte and apprentice as a Padawan, a Lord as a Knight or Master). The test start reads the same table.
 */
export const RANK_CI: Readonly<Record<string, number>> = { initiate: 0, padawan: 10, acolyte: 10, apprentice: 10, knight: 20, master: 20, lord: 20 };
/** A Force user with no Order rank (a Dark Jedi, a Nightsister): a Knight's. */
export const RANK_CI_DEFAULT = 20;
/** A beat at least every N exchanges (rolls §3). */
export const BEAT_EVERY = 5;
/** Track swing that makes a beat (rolls §3: advantage reaches +/-2). */
export const BEAT_TRACK = 2;

/**
 * Beat classes (Jared, D-143). Quiet beats make no AI call (code template lines and roll cards); narrated
 * beats call the narrator once for every exchange since the last narrated beat.
 */
/** strikeAbsorbed: a hit that only takes Vitality (no wound) is quiet too. */
/** noEffect: nothing could be attempted (a mind trick on a droid, D-194): no exchange, no time, a quiet line. */
/** minionHit: a hit on a minion that leaves it fighting (D-194); quiet like minionDown. */
/** minionDown: a hit on a minion that takes it out (cut-down or strike) is quiet; wounds to the player or a named opponent are narrated. */
/** clarify: the player's input named no move the game could read; no exchange, the beat buttons ask (D-179). */
/** held: a Force user's hold kept another exchange with nothing new (no wound, not broken; m9-sith-vs-mundane 2b): quiet; the held choose again. */
export const QUIET_BEATS = ['trackSwing', 'periodic', 'strikeMissed', 'strikeAbsorbed', 'minionDown', 'minionHit', 'clarify', 'noEffect', 'held'] as const;
/** boutEnded: a sparring bout the player played out ended and the session goes on (D-168). */
export const NARRATED_BEATS = ['woundingHit', 'maneuverLanded', 'spent', 'forceAction', 'sequence', 'incapacitated', 'fightEnded', 'playerNarrate', 'boutEnded'] as const;
export type BeatReason = (typeof QUIET_BEATS)[number] | (typeof NARRATED_BEATS)[number];
export const isNarratedBeat = (r: BeatReason): boolean => (NARRATED_BEATS as readonly string[]).includes(r);
/** Budget target: a 150-exchange duel with default play stays at or under this many calls. */
export const DUEL_CALL_BUDGET = { exchanges: 150, maxCalls: 12 } as const;

// ---- Contests used by tactics (rolls §5) ----
/**
 * Disengage: d20 + Agility/10 (+ position) vs d20 + the opponent's form/10; success ends the fight as fled (D-143). The ruling
 * deleted unread in opt-2 and applied in m9-missions A4: -1 on the disengager's roll for each step the opponent is ahead on the
 * advantage track.
 */
export const DISENGAGE = { advantagePenaltyPerStep: 1 } as const;

// ---- Ranged (rolls §4) ----
/** A defender margin this high redirects a bolt (Soresu / Shien per the lore). */
export const DEFLECT_REDIRECT_MARGIN = 8;

/**
 * Sending the bolts back (Jared, m9-fix-deflect; numbers invented): the player's redirect action against a blaster shooter,
 * the main form (the lightsaber deflection) against the shooter's Blaster roll. Results by the build-up bands: a small win
 * (2-5) deflects the bolts away (+1), a mid win (6-9) gains ground (+2), the strike band (10+, the +3 step) sends a bolt back
 * into the shooter with the shooter's weapon damage; holding the strike (+3), a strike margin of STRIKE_MIN_MARGIN does.
 * Against a minion the cut-down margin (6) is enough (minion groups are mass, D-158).
 */
export const REDIRECT = {
  /** Build-up margin that sends a bolt back into a duelist (the strike band). */
  sendBackMargin: 10,
  /** Build-up margin that sends a bolt back into a minion (CUT_DOWN_MARGIN). */
  sendBackMinionMargin: 6,
  /**
   * The redirect modifier by form, on top of the form's vs-blaster matchup (lore :188, :192): Shien was built to send bolts
   * back at the shooter (+1, so +2 with its matchup); Soresu deflects reliably but redirects poorly (-1, so its +1 matchup
   * nets 0). Every other form 0.
   */
  formMod: { shien: 1, soresu: -1 } as Readonly<Record<string, number>>,
} as const;

/**
 * The defend action (Jared, m9-fix-parry; numbers invented): "parry", "block", "stand my ground", "wait for an opening".
 * One exchange: the opponent's strike (its attack modifiers) against the player's defence (the defence modifiers only, so a
 * defensive stance is all gain). By the existing bands on the player's margin: the opponent's strike band (4+ against the
 * player) lands the blow; inside it the blow is parried and the build-up bands move the track (2-3 lost: pressed back 1;
 * a tie: toward 0; 2-5: +1; 6-9: the opening, +2); the strike band (10+, the +3 step) is a riposte that lands by the strike
 * quality bands. Against a minion the cut-down margin (6) is enough (D-158). When the opponent held the strike, a parried
 * blow recovers at least the missed-strike step.
 */
export const DEFEND = {
  /** The player's margin that ripostes into a duelist (the strike band of the build-up). */
  riposteMargin: 10,
  /** The player's margin that ripostes into a minion (CUT_DOWN_MARGIN). */
  riposteMinionMargin: 6,
} as const;

// ---- Sparring modes (Jared, D-143; D-144; D-172) ----
// Routine sparring uses the rank default below (Sith master and apprentice: controlled live blades). Sith-academy stakes
// (live blades, real wounds) apply to spars at an academy (SITH_ACADEMIES) and to trials; a master can call them for
// one session as a story event (combatStarted sparringMode; Sith path only).
/** A real fight rolls its terrain accidents once per this many exchanges (D-185); a sparring bout rolls once. */
export const TERRAIN_HAZARD_EVERY = 10;
export const SPARRING_MODES = ['trainingSaber', 'controlled', 'academy'] as const;
export type SparringMode = (typeof SPARRING_MODES)[number];
/** Controlled live blades: a would-be strike lands for real as a graze when the margin is this high AND a natural 1 was rolled. */
export const CONTROLLED_ACCIDENT = { minMargin: 16, quality: 'graze' as HitQuality } as const;
/** Default mode by rank (anyone may choose a training saber). */
/**
 * Training-saber spars can injure, mildly (Jared, 27 Nov 2026, m9-tune2 addendum 2: any duel carries an injury chance; the numbers
 * invented): a landed training-saber hit leaves a minor injury (a welt, a light burn, a bruise, a sprain from a fall) with this chance,
 * by the struck fighter's physical strain (meter / capacity): `atRest` at 0, `atCapacity` at 1.0, `atHardLimit` at the collapse
 * limit, linear between. Never worse than minor (W `W`): a serious injury from a spar is never possible.
 */
export const SPAR_INJURY = { atRest: 0.005, atCapacity: 0.03, atHardLimit: 0.1, W: 3, kinds: ['a welt', 'a light burn', 'a bruise', 'a sprain from a fall'] } as const;

/**
 * Push through (Jared, m9-tune2 addendum 3e; the number invented): a setting the player can switch on in any fight or spar. Each
 * exchange costs `strainMult` x the physical strain instead of any roll penalty; the good-form threshold falls with Willpower and a
 * good-form exchange teaches Endurance too (progression.config GOOD_FORM, PUSH_ENDURANCE).
 */
export const PUSH_THROUGH = { strainMult: 2 } as const;

export const SPARRING_DEFAULT_BY_RANK: Readonly<Record<string, SparringMode>> = {
  initiate: 'trainingSaber',
  acolyte: 'trainingSaber',
  padawan: 'controlled',
  knight: 'controlled',
  master: 'controlled',
  apprentice: 'controlled',
  lord: 'controlled',
  none: 'trainingSaber',
  career: 'trainingSaber',
};
/**
 * A sparring session (Jared, D-168; combat-xp §6's 34-exchange spar): bouts until this many exchanges in total, each bout
 * ending by its mode's rule (a point, or Spent). Between bouts each side gets back this share of its maximum Vitality
 * (design default); a side still Spent after that, or a real injury (an accident, an academy wound), ends the session.
 */
export const SPAR_SESSION = { exchanges: 34, recoverBetweenBouts: 0.5 } as const;

/**
 * Sith academies with live-blade sparring (Jared, D-143; checked against Docs/SWRPG lore). Years are BBY
 * as negative numbers would be confusing here, so `fromBby` > `toBby`. A Sith spar at one of these places
 * in these years uses the academy mode; academy trials are lethal stakes.
 */
export interface SithAcademy {
  id: string;
  location: string;
  fromBby: number;
  toBby: number;
  source: string;
  designDefault?: string;
}
export const SITH_ACADEMIES: readonly SithAcademy[] = [
  {
    id: 'korriban-jcw',
    location: 'korriban',
    fromBby: 3959,
    toBby: 3956,
    source: 'Timeline :239 (Revan and Malak "revitalize Sith Academy")',
    designDefault: 'end year 3,956 BBY confirmed by Jared',
  },
  {
    id: 'trayus',
    location: 'malachor-v',
    fromBby: 3954,
    toBby: 3951,
    source: 'Timeline :266, :276 (Trayus Academy, Sith Triumvirate base)',
    designDefault: 'academy attested, training methods not; Sith academy rules by Jared',
  },
  {
    id: 'korriban-ggw',
    location: 'korriban',
    fromBby: 3681,
    toBby: 3636,
    source: 'Timeline slice Part 1 (3,681 BBY: the Sith retake Korriban and re-establish the Academy), Timeline slice Part 2 (3,636 BBY: Eternal Empire raids)',
    designDefault: 'academy era by Jared; end year 3,636 BBY confirmed',
  },
  {
    id: 'korriban-brotherhood',
    location: 'korriban',
    fromBby: 1010,
    toBby: 1000,
    source: 'Timeline :320; Characters_10 :62, :293 (Qordis heads the Korriban academy)',
    designDefault: 'end at Ruusan ~1,000 BBY confirmed by Jared',
  },
];


// ---- The narrator stopping a fight (D-181; D-196) ----
/**
 * The only outside events that may interrupt a fight from the narration (Jared, D-196). Each needs its cause in the same
 * reply (INTERRUPT_CAUSES): an interruption the engine cannot see is refused and the fight goes on.
 */
export const INTERRUPT_CATEGORIES = ['reinforcements', 'environmentCollapse', 'alarmOrAuthorities', 'thirdParty'] as const;
export type InterruptCategory = (typeof INTERRUPT_CATEGORIES)[number];
/**
 * The events that can cause each interruption (Jared, D-196 amended). npcEntered: an npcIntroduced, or a sceneUpdated
 * that adds someone present who is not a fighter and was not present before the reply. The cause must be applied in the
 * same reply as the combatEnded.
 */
export type InterruptCause = 'npcEntered' | 'hazardOccurred' | 'alarmRaised';
export const INTERRUPT_CAUSES: Readonly<Record<InterruptCategory, readonly InterruptCause[]>> = {
  reinforcements: ['npcEntered'],
  thirdParty: ['npcEntered'],
  environmentCollapse: ['hazardOccurred'],
  alarmOrAuthorities: ['alarmRaised', 'npcEntered'],
};
/** A why that only restates the fight is not an outside event ("the combat is still ongoing"); lower case, tested on the whole text. */
export const INTERRUPT_RESTATES: readonly RegExp[] = [
  /\b(combat|fight|fighting|battle|duel|bout|melee|skirmish|exchange)\b.{0,40}\b(still|ongoing|on-going|continues|continuing|goes on|going on|in progress|not over|rages|raging|underway|under way|unresolved|remains)\b/,
  /\b(still|continue|continues|continuing|keep|keeps)\b.{0,30}\b(fighting|fight|combat|battle|duel|ongoing)\b/,
  /^(n\/?a|none|no reason|unknown|ongoing|in progress|interrupted|the fight|combat)\.?$/,
];

// ---- Opponent fate when the player is incapacitated (D-143 design defaults) ----
export type FateKind = 'spared' | 'captured' | 'left' | 'killingStrike';
/** By stakes; lethal and serious roll by the opponent's archetype group. */
export const FATE_BY_STAKES: Record<CombatStakes, FateKind | 'roll'> = { spar: 'spared', skirmish: 'spared', serious: 'roll', lethal: 'roll' };
/** Chances per archetype group. lethal: [killingStrike, captured, left]; serious: [captured, left] (never a killing strike). */
export const FATE_ROLL: Readonly<Record<'sith' | 'jedi' | 'military' | 'underworld' | 'other', { lethal: readonly [number, number, number]; serious: readonly [number, number] }>> = {
  sith: { lethal: [0.7, 0.25, 0.05], serious: [0.6, 0.4] },
  jedi: { lethal: [0, 0.9, 0.1], serious: [0.8, 0.2] },
  military: { lethal: [0.4, 0.55, 0.05], serious: [0.7, 0.3] },
  underworld: { lethal: [0.5, 0.3, 0.2], serious: [0.4, 0.6] },
  other: { lethal: [0.3, 0.4, 0.3], serious: [0.3, 0.7] },
};
/**
 * What a captor does with the player (Jared, D-218 and D-225; design defaults). A surrender is accepted as a capture,
 * except that an archetype with `surrenderExecution` keeps that chance (by stakes) to kill a surrendered foe: the Sith
 * in a lethal fight, a bounty hunter on a dead-or-alive job (lethal stakes until contracts exist). A captured player
 * who is dying is stabilized by the captors (they want a prisoner alive), unless the archetype `capturesToExecute`:
 * the Yuuzhan Vong take captives for sacrifice (Legends). Archetypes not listed: no execution, captives stabilized.
 */
export const CAPTOR_RULES: Readonly<Record<string, { surrenderExecution?: { lethal: number; serious: number }; capturesToExecute?: boolean }>> = {
  sithWarrior: { surrenderExecution: { lethal: 0.3, serious: 0 } },
  sithInquisitor: { surrenderExecution: { lethal: 0.3, serious: 0 } },
  bountyHunter: { surrenderExecution: { lethal: 0.2, serious: 0 } },
  yuuzhanVongWarrior: { capturesToExecute: true },
};

/**
 * Morale (Jared, D-256; design defaults). An NPC opponent, named or minion, checks morale when it takes a severe or worse
 * wound, when it is Spent, and when its side is losing badly (half or more of its side out). A check breaks with the
 * group's chance; a break is a surrender with the group's share, else the fighter disengages and flees. Either ends that
 * fighter's part in the fight; a named fighter's surrender opens the fate choice. The player never checks morale, and a
 * sparring bout has none. `enabled` exists for measurement (the D-256 sever counts ran with it off and on).
 */
export const MORALE_GROUPS = ['early', 'average', 'late', 'never'] as const;
export type MoraleGroup = (typeof MORALE_GROUPS)[number];
export const MORALE = {
  enabled: true,
  /** The chance a check breaks, by group. */
  breakChance: { early: 0.45, average: 0.2, late: 0.06, never: 0 } as Record<MoraleGroup, number>,
  /** A side is losing badly once this share of it is out. */
  losingBadlyShare: 0.5,
};
/** A fighter's morale: its group, and the share of breaks that are surrenders (the rest flee). */
export interface MoraleProfile {
  group: MoraleGroup;
  surrender: number;
}
/**
 * By archetype (design defaults, Jared's list): militia, thugs and mercenaries break early; soldiers average; Sith,
 * Mandalorians and the Yuuzhan Vong late or never; droids never (by minion kind below). Jedi break late and yield rather
 * than run; Sith run rather than yield; a Yuuzhan Vong warrior never breaks (Legends: death in battle is an honour).
 */
export const MORALE_BY_ARCHETYPE: Readonly<Record<string, MoraleProfile>> = {
  civilian: { group: 'early', surrender: 0.4 },
  smuggler: { group: 'early', surrender: 0.3 },
  bountyHunter: { group: 'early', surrender: 0.3 },
  soldier: { group: 'average', surrender: 0.6 },
  // A sniper: a mercenary's morale (D-511, design default).
  sniper: { group: 'early', surrender: 0.3 },
  mandalorian: { group: 'late', surrender: 0.3 },
  jediGuardian: { group: 'late', surrender: 0.8 },
  jediConsular: { group: 'late', surrender: 0.8 },
  jediSentinel: { group: 'late', surrender: 0.8 },
  sithWarrior: { group: 'late', surrender: 0.2 },
  sithInquisitor: { group: 'late', surrender: 0.2 },
  yuuzhanVongWarrior: { group: 'never', surrender: 0 },
  // The melee warrior (D-422): fights on like the Mandalorians, rarely yields (design default).
  warrior: { group: 'late', surrender: 0.2 },
};
/** Minion kinds that differ from their archetype: droids never break; beasts flee and never surrender. */
export const MORALE_BY_MINION_KIND: Readonly<Record<string, MoraleProfile>> = {
  battleDroid: { group: 'never', surrender: 0 },
  superBattleDroid: { group: 'never', surrender: 0 },
  droideka: { group: 'never', surrender: 0 },
  warDroid: { group: 'never', surrender: 0 },
  beast: { group: 'early', surrender: 0 },
};
export const moraleFor = (archetype: string, minionKind: string | null = null): MoraleProfile => (minionKind ? MORALE_BY_MINION_KIND[minionKind] : undefined) ?? MORALE_BY_ARCHETYPE[archetype] ?? { group: 'average', surrender: 0.5 };

/**
 * Strike intent (Jared, D-260; design defaults). Each NPC fighter strikes to kill, to disarm or to capture, set from its
 * archetype and the scene. Kill and disarm shift where its hits land (these weights replace health §5's location roll for
 * that striker); it is not an aimed strike, so there is no -2. The weights name the defender's weapon side ("weaponArm",
 * "weaponHand") and the other side ("offArm", "offHand"). The player strikes with no intent (the base roll) and aims, as
 * before (D-171). Capture (D-262) is not a hit location: a capturing fighter subdues (SUBDUE below).
 */
export const STRIKE_INTENTS = ['kill', 'disarm', 'capture'] as const;
export type StrikeIntent = (typeof STRIKE_INTENTS)[number];
export type IntentPart = 'torso' | 'head' | 'weaponArm' | 'weaponHand' | 'offArm' | 'offHand' | 'leftLeg' | 'rightLeg';
export const INTENT_WEIGHTS: Readonly<Record<'kill' | 'disarm', Readonly<Record<IntentPart, number>>>> = {
  // Torso and head (base: torso 35, head 10, arms 25, legs 25, hands 5).
  kill: { torso: 55, head: 18, weaponArm: 7, offArm: 5, weaponHand: 2, offHand: 1, leftLeg: 6, rightLeg: 6 },
  // The weapon hand and the limbs: the marks of contact (cho mai, cho sun, cho mok; lore §1).
  disarm: { torso: 15, head: 2, weaponArm: 25, offArm: 10, weaponHand: 18, offHand: 4, leftLeg: 13, rightLeg: 13 },
};
/** Default intent by archetype (Jared's list): Jedi disarm, everyone else kills; capture comes from the scene. */
export const INTENT_BY_ARCHETYPE: Readonly<Record<string, StrikeIntent>> = {
  jediGuardian: 'disarm',
  jediConsular: 'disarm',
  jediSentinel: 'disarm',
};

/**
 * Capture by subduing (Jared, D-262; design defaults). Legends: a Jedi is taken by being subdued, not out-fenced. A
 * capturing fighter's landed strikes are subduing attacks that drain Vitality and never wound (no location, no sever, no
 * killing blow), and the fight ends in capture when the player is Spent. The means come from the loadout: a Force user
 * with Force Choke or Force Lightning chokes to unconsciousness or uses low-power lightning; Mandalorians and bounty
 * hunters use nets, whipcords and binders; a stun baton, an electrostaff or a force pike stuns in melee; a blaster pistol
 * or rifle fires on stun. A fighter with none of these (a lightsaber without Choke or lightning, an amphistaff, a heavy
 * repeater, a slugthrower) cannot capture and keeps its archetype's kill or disarm intent.
 */
export const SUBDUE_MODES = ['choke', 'lightning', 'snare', 'stunMelee', 'stunBolt'] as const;
export type SubdueMode = (typeof SUBDUE_MODES)[number];
export const SUBDUE = {
  /** Damage base by mode (health §4's D before the hit multiplier); a stun bolt uses its blaster's own base. */
  base: { choke: 18, lightning: 18, snare: 14, stunMelee: 12 } as Readonly<Record<Exclude<SubdueMode, 'stunBolt'>, number>>,
  /** A net, a whipcord, binders and a choke go around armor; stun bolts, stun batons and lightning are stopped by it as the weapons are. */
  ignoresArmor: ['choke', 'snare'] as readonly SubdueMode[],
  /** A Force user subdues with Choke or lightning from this level of the ability. */
  forceAbilityMin: 10,
  /** Blasters with a stun setting (heavy repeaters have none). */
  stunWeapons: ['blasterPistol', 'blasterRifle'] as readonly string[],
  /** Melee weapons that stun, by name. */
  stunMeleeName: /stun|electro|force pike|shock/i,
  /** Archetypes that carry nets, whipcords and binders. */
  snareArchetypes: ['mandalorian', 'bountyHunter'] as readonly string[],
} as const;
/** The verb for a subduing hit in the log and the narrator's block. */
export const SUBDUE_TEXT: Readonly<Record<SubdueMode, { verb: string; means: string }>> = {
  choke: { verb: 'chokes', means: 'Force Choke to unconsciousness' },
  lightning: { verb: 'shocks', means: 'low-power Force lightning' },
  snare: { verb: 'snares', means: 'nets, whipcords and binders' },
  stunMelee: { verb: 'stuns', means: 'a stun weapon in melee' },
  stunBolt: { verb: 'stuns', means: 'blaster bolts on stun' },
};
/** A fighter's subduing means from its loadout, archetype and Force abilities (null: it cannot capture). */
export function subdueFor(i: { archetype: string; weapon: string; weaponName?: string | null | undefined; forceChoke?: number | undefined; forceLightning?: number | undefined }): SubdueMode | null {
  if ((i.forceChoke ?? 0) >= SUBDUE.forceAbilityMin) return 'choke';
  if ((i.forceLightning ?? 0) >= SUBDUE.forceAbilityMin) return 'lightning';
  if (SUBDUE.snareArchetypes.includes(i.archetype)) return 'snare';
  if (i.weapon === 'melee' && i.weaponName && SUBDUE.stunMeleeName.test(i.weaponName)) return 'stunMelee';
  if (SUBDUE.stunWeapons.includes(i.weapon)) return 'stunBolt';
  return null;
}

/**
 * A fighter's intent: capture when the scene or a contract wants the target alive (a Sith sent to bring them in, a
 * bounty for a live capture) and the fighter has a subduing means (D-262; else it falls back); a Jedi disarms, and kills
 * only in lethal stakes where a life is at stake; all others kill. A spar has no capture.
 */
export function strikeIntentFor(archetype: string, stakes: string, wantsAlive: boolean, subdue: SubdueMode | null): StrikeIntent {
  if (wantsAlive && subdue && stakes !== 'spar') return 'capture';
  const base = INTENT_BY_ARCHETYPE[archetype] ?? 'kill';
  return base === 'disarm' && stakes === 'lethal' ? 'kill' : base;
}

/**
 * Tactical withdrawal (Jared, D-263; design default 30%; triggers narrowed by D-268): separate from panic morale. A named
 * Sith duelist who is losing withdraws with its archetype's chance: it breaks off and escapes, out of the fight, with no
 * fate to choose (Legends: Dooku, Ventress and Grievous fled sometimes, not every time). Losing (D-268): it takes a severe
 * or worse wound or a sever, becomes Spent, or the track swings to TRACK_AT against it while its Vitality is at or below
 * vitalityAtMost of its maximum. One check per trigger event, at most maxChecks a fight; an unwounded Sith above
 * vitalityAtMost never withdraws. Real fights only; `enabled` exists for measurement.
 */
export const TACTICAL_WITHDRAWAL = {
  enabled: true,
  /** The track against the fighter that counts as losing badly (advantage 4 of 5 toward the other side). */
  trackAt: 4,
  /** The track trigger counts only at or below this share of max Vitality (D-268). */
  vitalityAtMost: 0.5,
  /** At most this many withdrawal checks in one fight (D-268). */
  maxChecks: 2,
  /**
   * The Sith presses for the win instead (D-268 amended, M5 final check: a Sith withdrew from a Knight at 1 / 61): no
   * withdrawal while the player is Spent, Dying, or at or below this share of max Vitality.
   */
  pressWhenFoeAtMost: 0.15,
  byArchetype: { sithWarrior: 0.3, sithInquisitor: 0.3 } as Readonly<Record<string, number>>,
};
export const withdrawChanceFor = (archetype: string): number => TACTICAL_WITHDRAWAL.byArchetype[archetype] ?? 0;

/** NPC fate chosen by the player at the NPC's incapacitation. */
export const NPC_FATES = ['spare', 'capture', 'kill'] as const;
/**
 * A fate choice lasts until the next fight, a change of place, or this much game time (design default, combat pass 1
 * issue 18: a choice was still offered two weeks and three fights later).
 */
export const FATE_CHOICE_EXPIRY = { seconds: 3600 } as const;
/** The engine note that carries a chosen fate's act in words ("fate act: kills Duelist 8"), for RESOLVED's fate line. */
export const FATE_ACT_NOTE = 'fate act: ';

/**
 * A long passage told in full (Jared, D-271; design default): the block gives highlights from this many exchanges, and
 * a length of about one paragraph per exchangesPerParagraph exchanges, at most maxParagraphs.
 */
/**
 * Long passages (D-271; M5 final check: about 4 paragraphs asked, 1 written three times). tokensPerParagraph: the prose
 * output budget per asked paragraph, which replaces the pacing cap when larger (a moment's 700 cannot hold four
 * paragraphs and the reply's JSON). wordsPerParagraph: the range the Length line asks for.
 */
export const NARRATION_LENGTH = { highlightsFrom: 10, exchangesPerParagraph: 15, maxParagraphs: 4, maxHighlights: 12, tokensPerParagraph: 260, wordsPerParagraph: [80, 130] } as const;
export type NpcFate = (typeof NPC_FATES)[number];

// ---- heroicAct (flag-registry §2) ----
export const HEROIC_ACT = { gapAtLeast: 10, ranks: ['lord', 'master'] as readonly string[] } as const;

// ---- Recording review (progression-numbers §19) ----
export const RECORDING_REVIEW = { bonus: 0.05, days: 3, everyDays: 7, recordedModes: ['trainingSaber', 'controlled', 'academy'] as readonly SparringMode[] } as const;

/** Words for the fighters themselves: a thirdParty why that uses one describes the fight (D-196). */
export const INTERRUPT_FIGHTER_WORDS: readonly string[] = ['opponent', 'opponents', 'enemy', 'enemies', 'attacker', 'attackers', 'foe', 'foes', 'combatants', 'fighters', 'duelists'];
