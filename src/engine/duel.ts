// Duels: exchanges and the advantage track (rolls.md §3-6; D-143..D-154). Pure; randomness from the seeded RNG.
// Side A is the player (or the first fighter in tests); B is the current target among A's opponents. Other engaged
// opponents add the numbers modifier (rolls §5) and never attack separately; opponents engaged elsewhere (fighting an
// ally, D-143 E) neither attack nor count. The engine never asks the AI anything: every roll, hit and wound is here.
import {
  ADVANTAGE_MAX,
  INTENT_WEIGHTS,
  MORALE,
  SUBDUE,
  SUBDUE_TEXT,
  TACTICAL_WITHDRAWAL,
  type MoraleProfile,
  type StrikeIntent,
  type SubdueMode,
  BEAT_EVERY,
  BEAT_TRACK,
  BUILD_UP,
  CIRCUMSTANCE,
  CONTROLLED_ACCIDENT,
  DISENGAGE,
  CUT_DOWN_MARGIN,
  DEFLECT_REDIRECT_MARGIN,
  REDIRECT,
  DEFEND,
  EXCHANGE_SECONDS,
  EXERTION_PER_EXCHANGE,
  FIGHT_SAFETY_CAP,
  PUSH_THROUGH,
  SPAR_INJURY,
  COVER_DEFENSE,
  FORCED_MISS_MAX_LOSS,
  FORCE_INSIGHT,
  MANEUVER_EFFECT,
  MANEUVER_MIN,
  MISSED_STRIKE_STEP,
  PRECOG,
  SHATTERPOINT_COMBAT,
  STANCE_MODS,
  STATE_OF_MIND_COMBAT,
  STRIKE_AT,
  STRIKE_MIN_MARGIN,
  AIMED_STRIKE,
  STRIKE_QUALITY,
  isNarratedBeat,
  type BeatReason,
  type HitQuality,
  type Maneuver,
  type SparringMode,
  type Stance,
} from '../data/combat.config';
import { FORM_MATCHUPS, FORM_STAMINA, type MatchupSituation } from '../data/formMatchups';
import { FORCE_BASE_LOAD, LOCATION_WEIGHTS, MINION_FOLDS_WHEN_SPENT, NONSABER_MORTAL, PHYSICAL_COLLAPSE, SEVERING, SEVERITIES, SPENT_LEVEL_FACTOR, WEAPON_BASE, WOUND_FIGHTING, type ArmorKind, type BodyPart, type Severity, type WeaponKind } from '../data/health.config';
import { traitHide } from '../data/speciesTraits';
import { BLASTER_WEAPONS, RANGED_WEAPONS, SLUGTHROWERS, SLUG_SPREAD, SLUG_SPREAD_DEFENSE } from '../data/weapons';
import { applyDamage, bypassFraction, damageOf, isSaber, rollLocation, severityOf, severs } from './damage';
import { fatigueLevelFactor } from './fatigue';
import { addFixedLoad, forceFraction, forceWithin } from './forceMeter';
import { PRECOG_TRIAL, precogUpkeep, trialPool, type PrecogTrialState } from './precogTrial';
import { forceSensePrecog, stackedSkill, styleEdge } from './martialStyles';
import type { StyleEdgeKind } from '../data/martialStyles';
import { isFittedAid, lastingPenalty, lastingState, limbState, type LastingInjury } from './lasting';
import { aidHit, causeOfWeapon, withCondition } from './medicine';
import { basicRoll, levelTermsOf, rollLine, type BasicRoll, type Modifier } from './rolls';
import { nextFloat, nextInt, type RngState } from './rng';
import { effectiveSeverity, isDying, isIncapacitated, killsWhileDying, takesMinionOut, woundPenalty, type Wound } from './wounds';
import type { ForceActionRecord } from './combatForce';
import { barEnd, barWound, breakOff } from './powerBar';
import { FORCE_USER_MIN_LEVEL, type BodySize, type ForceTrait } from '../data/forceResistance.config';
import { rollBoutHazards, slipCheck, type TerrainHazard } from './terrainHazard';
import { growRead, readModifier, reads } from './reads';
import { allyBarrierIncoming, breachContest, shieldIncoming, sustainDefense, weaponPower, weaponThreat, type AllyBarrierState, type DefenseEvent, type FighterDefense } from './forceDefense';
import { RAISED, type ShieldPower } from '../data/forceDefense.config';
import { BAND_TEXT, type Band } from '../data/bands.config';
import { TERRAIN_BY_ID } from '../data/terrain';
import { bandIndex, bandTerm, coverAt, heightAt, moveBands, positionAt, reachesBand, type BandTerrain, type PlayerMove } from './bands';
import { applyForceLoad, rollCollapse } from './forceMeter';
import { npcExchangeTurn, npcLoadSnapshot, type NpcForceKit } from './npcForce';
import { flyingSkill, holdTick, type ForceHold, type InterruptKit, type Jetpack, type Partner, type SceneConstraint } from './forceHold';
import { AIRBORNE, BESKAR, DOCTRINE, JETPACK_MODELS, JETPACK_RECOVERY, RANGE_HOLD, SLUG_BLOCK, VIBROBLADE, WHIPCORD, type BladeMaterial, type InterruptMeans } from '../data/mundane.config';
import { npcToolTurn, outsideForce as outsideForceFighter } from './mundaneTools';
import { angleWeight, deflectionCapacity, fireLoad, overflowChance, type FireLoad } from './fireGeometry';
import { armForReach, doctrinal, doctrineCoverBand, doctrineRoll, firesSlugs, loseBlade, moltenSpray, ordinaryBladeInHand, saberInHand, switchToKinetic } from './mandoKit';

export type SideId = 'A' | 'B';

/** A fighter's melee style in a fight (m8-skills, D-513). */
export interface FighterStyle {
  id: string;
  p: number;
  bonus: number;
  edge: StyleEdgeKind;
  /** Added to the build-up roll against a melee opponent (Teräs Käsi). */
  speed: number;
  /** The anticipation chance against a melee strike (Teräs Käsi at mastery); never stacked with Force Sense. */
  anticipation: number;
}

/** A fighter's trait edges (M8 item 16). */
export interface FighterTraitEdges {
  pressAttack: number;
  defence: number;
  suddenStart: number;
  taunt: number;
}

export interface Fighter {
  id: string;
  name: string;
  /** The skill fought with: a form for sabers, blaster for ranged, melee, or agility unarmed. */
  skillId: string;
  /** Performance level in that skill (before wounds, rust, Spent and fatigue). */
  level: number;
  rust: number;
  /** The lightsaber form in use, or null. */
  form: string | null;
  weapon: WeaponKind;
  armor: ArmorKind;
  saberResistant: boolean;
  /** The weapon's own name where the kind is generic ("amphistaff" for melee), for the panel and the narrator. */
  weaponName?: string;
  /** The armor's own name ("vonduun crab armor"), for the panel and the narrator. */
  armorName?: string;
  /** The species-table id, for the body's own traits (hide, hazards; D-473). */
  speciesId?: string;
  forceSense: number;
  willpower: number;
  /** Active pain suppression's share of the wound penalty (health §8; the player's powers, opt-2 E1). */
  suppression?: number;
  agility: number;
  endurance: number;
  /** Shatterpoint level when the fighter has shatterpoint perception; 0 otherwise. */
  shatterpoint: number;
  /** Light-side philosophy for Force insight's +0.10 (stubLightPhilosophy until M6). */
  lightSide: boolean;
  minion: boolean;
  stateOfMind: string | null;
  stance: Stance;
  vitality: number;
  maxVitality: number;
  wounds: readonly Wound[];
  lasting: readonly LastingInjury[];
  /** Physical and Force meter loads and their capacities; m is the mental load (Force backlash adds to it, D-194). */
  meters: { p: number; f: number; m?: number };
  /** Pushing through (m9-tune2 addendum 3e): each exchange costs PUSH_THROUGH.strainMult x the strain. The player's setting. */
  pushing?: boolean;
  caps: { p: number; f: number };
  /** Position held: 0 none, 1 held, 2 decisive. */
  position: 0 | 1 | 2;
  disarmedFor: number;
  insightUsed: boolean;
  shatterpointUsed: boolean;
  /** Out of the fight (minion taken out, incapacitated, dead, fled). */
  out: boolean;
  /** Fighting an ally: does not attack the player and does not count for numbers (D-143 E). */
  engagedElsewhere: boolean;
  dead: boolean;
  /** The maneuver to take at this fighter's next strike instead of a hit (player choice at a beat). */
  pendingManeuver: Maneuver | null;
  /** Strikes at the gaps in beskar (m9-overnight 4.2f): no +4 for the armour, -2 on the strike. A setting; NPCs switch once beskar held. */
  precision?: boolean;
  /** The next strike aims at this body part (D-171): -2 to that strike, and the location roll is replaced. */
  aim?: BodyPart | null;
  /** Teamwork for the numbers bonus (D-158): minion kinds set it; named fighters count 1. */
  coordination?: number;
  /** A minion kind's accuracy on its attack rolls (D-161: B1 droids shoot poorly); named fighters have none. */
  accuracy?: number;
  /** Force resistance level (D-192 as amended by D-716): Force users only, their Force Control; absent or 0 otherwise. */
  forceResistance?: number;
  /**
   * Force barrier, protection bubble and Force resistance (m9-force-defense, D-716; engine/forceDefense.ts): the shields' strengths,
   * a shield raised on purpose, a readied reaction, the aura, immunity. Absent = none.
   */
  defense?: FighterDefense;
  /** Traits for Force resolution (D-192): a droid, immune to mind abilities, invisible to the Force. */
  forceTraits?: readonly ForceTrait[];
  /**
   * Allies fighting beside this fighter (m9-playtest8 item 4, D-719): "+2 help from Master Quen Darrow" on its attack and defense rolls
   * (the missions' ally rule, B7: +2 an ally, at most +4). Absent = none.
   */
  help?: Modifier;
  /** Build for telekinetic difficulty (D-192); absent = humanoid. */
  bodySize?: BodySize;
  /** The hand the weapon is held in (D-198); absent = right. */
  weaponHand?: 'left' | 'right';
  /**
   * The melee style fought with (m8-skills, D-513; engine/martialStyles): its bonus on the skill (added to the level), its
   * situational edge, Teräs Käsi's speed on the build-up contest and its anticipation (a precognition-like defence in melee).
   */
  style?: FighterStyle;
  /**
   * Starting traits' combat edges (M8 item 16; spec/traits.md section 3), already held to +-2 by the builder: pressing an
   * attack in an aggressive stance (Hot-headed), defending (Reckless), the first exchange of a sudden fight (Patient), and
   * resisting a taunt (Proud). Roll modifiers only: they never move the duel tiers.
   */
  traits?: FighterTraitEdges;
  /** Carries a cortosis shield (an NPC whose description names one; the player once items exist). Darth Desolous's edge needs it. */
  cortosisShield?: boolean;
  /** A weapon in the other hand (D-244): a fighter who loses the weapon arm fights on with it. None until items (M8). */
  offHandWeapon?: WeaponKind | null;
  /** The saber thrown and dropped (D-193): the fighter is unarmed until a recall restores these. */
  saberLost?: { weapon: WeaponKind; skillId: string; level: number; form: string | null } | null;
  /** A lightsaber's blade colour (D-205); absent for other weapons, training sabers and older saves. */
  bladeColor?: string;
  /** Morale (D-256): NPC opponents only; absent = never checks (the player, test fighters). */
  morale?: MoraleProfile;
  /** Strike intent (D-260): NPC fighters only; absent = the base location roll (the player, test fighters). */
  intent?: StrikeIntent;
  /** The fighter's subduing means from its loadout (D-262): what a capture intent strikes with; absent or null = none. */
  subdue?: SubdueMode | null;
  /** Tactical withdrawal chance when losing (D-263): named Sith duelists; absent or 0 = never. */
  withdraw?: number;
  /** Withdrawal checks already rolled in this fight (D-268: at most TACTICAL_WITHDRAWAL.maxChecks). */
  withdrawChecks?: number;
  /** Above the player's power bar (D-491, engine/powerBar.ts): never beaten, only made to break off. Absent = no bar. */
  aboveBar?: boolean;
  /** Left the fight by morale (D-256): fled, or surrendered (a named one's fate is the player's choice); or withdrew (D-263). */
  yielded?: 'fled' | 'surrendered' | 'withdrew';
  /** The M6 precognition trial's pool (engine/precogTrial.ts): set only while the harness-only trial flag is on. */
  precogTrial?: PrecogTrialState;
  /** Tactics level (m9-adaptation C8): speeds the read on an opponent, like Force Sense. Absent = 0. */
  tactics?: number;
  /**
   * Reads on opponents (m9-adaptation C, engine/reads.ts): exchanges' worth of read per `${opponentId}|${style}`; the floor lasting
   * familiarity set at the start (D11); the raw exchanges faced per key (the lasting record, D10). Absent = none yet.
   */
  reads?: Readonly<Record<string, number>>;
  readFloor?: Readonly<Record<string, number>>;
  faced?: Readonly<Record<string, number>>;
  /**
   * The range band relative to the player (m9-distances, D-721; engine/bands.ts): opponents only. Absent = no band rules (fights saved
   * before bands, and fighters built outside a fight): such a fighter reaches and is reached as before.
   */
  band?: Band;
  /** On the player's flank or behind them (D-721): a raised barrier faces one way and does not stop its attacks; a cone misses it. */
  flank?: boolean;
  /** Behind the player (m9-padawan-solo part 2, D-740; set with flank): its fire counts triple against the blade's capacity. */
  rear?: boolean;
  /** Knocked down by an area application (D-721): loses its next attack (no strike, no numbers, no bolts) and does not move. */
  knockedDown?: boolean;
  /** The minion group it came with (m9-distances3, D-723): a heavy Push's thrown foe bowls into its group-mates. Absent = no group. */
  group?: string;
  /**
   * Behind the cover lying at this band of the fight's start (D-721): a shooter who began behind it, until it moves, is thrown, is closed
   * with (engaged) or the cover is broken. Absent = not in cover.
   */
  coverBand?: Band;
  /**
   * An NPC Force user's kit and its fight state (m9-npc-force, D-724; engine/npcForce.ts): the powers it knows, its reliance, temperament,
   * stopping point and whether it is a closer. Absent = no Force actions (the player, minions, non-Force users).
   */
  npcForce?: NpcForceKit;
  /** A spent closer's blade penalty (m9-npc-force D): this value on its rolls for `left` more exchanges. */
  spentPenalty?: { value: number; left: number };
  /** An ally beside the player who can put a barrier on the player (m9-npc-force B): its strength, reliance and its own Force meter. */
  allyBarrier?: AllyBarrierState;
  /**
   * What this fighter can break a Force user's hold with (m9-sith-vs-mundane 2b; engine/forceHold.ts): carried area weapons and how many
   * single-use ones are left. Its blaster and a feint come with it. Absent = only those.
   */
  interrupts?: InterruptKit;
  /** A jetpack (m9-sith-vs-mundane 2c): its thrust rating and whether it is lit. Absent = none. */
  jetpack?: Jetpack;
  /** A partner beside the player (m9-sith-vs-mundane 2b): attacks a Force user who holds the player. Absent = alone. */
  partner?: Partner;
  /** Mandalorian doctrine against Force users (m9-mandalorian-kit 2, D-738; data/mundane.config DOCTRINE). Absent = none. */
  doctrine?: 'mandalorian';
  /**
   * A vibroblade carried beside a ranged weapon (m9-mandalorian-kit 3): drawn in blade reach (engine/mandoKit.ts armForReach), its melee
   * level and material; lost once a lightsaber cuts an ordinary one. Absent = none.
   */
  blade?: { name: string; material: BladeMaterial; level: number; lost?: boolean };
  /** Beskar gauntlets and vambraces (m9-mandalorian-kit 3): an ordinary blade's parry holds against a lightsaber. */
  bladeGuard?: boolean;
  /** The ranged weapon put away while the blade is drawn (m9-mandalorian-kit 3). Absent = none drawn. */
  holstered?: { weapon: WeaponKind; skillId: string; level: number; weaponName?: string };
  /** A slugthrower carried beside the blaster (m9-mandalorian-kit 5): switched to once a Force user deflects bolts back. Absent = none. */
  kinetic?: WeaponKind;
  /** Whipcord uses left this fight (m9-mandalorian-kit 4). Absent or 0 = none. */
  whipcord?: number;
  /** Arms bound by a whipcord for this exchange (m9-mandalorian-kit 4): no attack, a defence penalty; freed after it. Absent = free. */
  bound?: { byId: string };
  /** Too heavy to Push directly (m9-mandalorian-kit 7, a Basilisk war droid): as rooted cover. */
  immovable?: boolean;
}

export interface DuelContext {
  /** Sparring mode, or null for a real fight. */
  sparring: SparringMode | null;
  situations: readonly MatchupSituation[];
  /** Footing modifier for both sides (unstable ground -1). */
  footing: number;
  /** The side the pride state of mind looks down on is the weaker by level. */
  dyingRiskStakes: boolean;
  /** Bout-start terrain accidents (D-144, built in D-184); absent = none. */
  hazards?: TerrainHazard[];
  /** Modifier to take-position attempts from the terrain (slippery -1, D-184); absent = 0. */
  positionAttempt?: number;
  /** A real fight rolls the terrain again every this many exchanges (D-185); null or absent for a sparring bout. */
  hazardEvery?: number | null;
  /** Ranged fighters are behind cover (a cover terrain tag, D-192): it blocks lightning and thrown objects. */
  cover?: boolean;
  /** A Force-null bubble (ysalamiri, D-192): no Force action, precognition or insight works. */
  forceNegated?: boolean;
  /** The fight's terrain tags placed in bands (m9-distances, D-721); absent = no bands (the old whole-place terrain, cover as above). */
  bandTerrain?: BandTerrain | undefined;
  /**
   * The share of the foes' fire aimed at the player (m9-padawan-solo part 2, D-740; engine/fireGeometry.ts fireShare): split with allies at
   * their side, about a third in a battle unless singled out. Absent = 1 (every shooter at the player).
   */
  fireShare?: number | undefined;
}

export interface Hit {
  by: SideId;
  quality: HitQuality;
  D: number;
  part: BodyPart;
  W: number;
  severity: Severity | null;
  vitalityLost: number;
  severed: boolean;
  /** The defender's precognitive defense avoided it (no damage). */
  avoided: boolean;
  /** Controlled live blades: the bout ended on a point instead (D-144). */
  point?: boolean;
  /** A deflected blaster bolt sent back at the shooter (the passive redirect, or the player's redirect action). */
  redirected?: boolean;
  /** A subduing hit (D-262): Vitality only, by this means. */
  stun?: SubdueMode;
  /** The hit landed on a prosthetic limb: Vitality only, no wound (D-164; the card says so, pass 5 issue 10). */
  prosthetic?: boolean;
  /** A Force barrier or bubble absorbed it (D-716): no damage; `avoided` is set too, so the track reads it as a miss. */
  shielded?: ShieldPower;
}

export interface ExchangeRecord {
  n: number;
  kind: 'buildUp' | 'strike' | 'force';
  targetId: string;
  /** Null when the side did not roll (a Force action that misfired). */
  rollA: BasicRoll | null;
  rollB: BasicRoll | null;
  margin: number;
  advBefore: number;
  advAfter: number;
  striker: SideId | null;
  hit: Hit | null;
  maneuver: { by: SideId; kind: Maneuver } | null;
  /** Effective levels this exchange (combat XP gaps, combat-xp §1). */
  effA: number;
  effB: number;
  /**
   * m9-tune2 addendum 3 (absent on older logs): the effective levels with no fatigue (combat XP reads the gap from rested levels),
   * A's natural d20, A's physical strain (meter / capacity) before the exchange, and whether A was pushing through.
   */
  restA?: number;
  restB?: number;
  dieA?: number;
  strainA?: number;
  pushA?: boolean;
  seconds: number;
  notes: string[];
  surprise: boolean;
  /** A Force action exchange (combatForce.ts). */
  force?: ForceActionRecord;
  /** Part of a typed sequence: the step index (sequence.ts). */
  step?: number;
  /** The opponents' exchange while the player used the Force (D-204): the player only defended. */
  duringForce?: boolean;
  /** An area weapon used this exchange (m9-overnight 4.2a): the means and how it went. */
  area?: { means: string; result: string };
  /** A point-blank gambit this exchange (m9-overnight 4.2d): whether it went off. */
  gambit?: { ok: boolean; by?: 'B' };
  /** Beskar met a lightsaber strike this exchange (m9-overnight 4.2f): 'held' (+4 on the defence), or 'gaps' (a precision strike at the gaps). */
  beskar?: 'held' | 'gaps';
  /** A closing move the defender's Tactics held off this exchange (m9-overnight 4.2b). */
  rangeHeld?: boolean;
  /** A whipcord thrown this exchange (m9-mandalorian-kit 4): whether it bound, and whose. */
  whipcord?: { hit: boolean; by: 'A' | 'B' };
  /** A slug fired at a lightsaber this exchange (m9-mandalorian-kit 5): blocked by the blade, or landed. */
  slug?: 'blocked' | 'landed';
  /** A blocked slug's molten spray burned the defender (m9-mandalorian-kit 5). */
  sprayed?: boolean;
  /** An ordinary vibroblade cut through by a lightsaber this exchange (m9-mandalorian-kit 3): whose. */
  bladeLost?: string;

  /**
   * The track held back by the reach rule (D-721; m9-overnight 1E11): the player out of reach of the foe, so the track stops at the strike
   * (STRIKE_AT) even on a won roll. The card's header says so instead of "the foe gains ground".
   */
  reachCap?: boolean;
  /** The player's redirect action this exchange (m9-fix-deflect): how it went against what was asked (send a bolt back). */
  redirect?: RedirectOutcome;
  /** The player's defend action this exchange (m9-fix-parry): how the parry went. */
  defend?: DefendOutcome;
  /** Force barriers and bubbles this exchange (D-716): each reflex, readied or raised shield's rolls and result. */
  defense?: DefenseEvent[];
  /** The foe's band this exchange (m9-distances, D-721): what the narrator's check reads (melee only engaged, a shot only in reach). */
  band?: Band;
  /** Each NPC Force user's load after the exchange, as a fraction of capacity (m9-npc-force G; the measurement reads it). */
  npcLoad?: Record<string, number>;
  /**
   * A shot that landed on the player this exchange (m9-padawan-solo part 2, D-740): the weighted shots aimed at them, the blade's capacity,
   * the overflow, and whether this bolt was one past the blade (the reflex may answer only such a bolt).
   */
  fire?: { shots: number; capacity: number; overflow: number; bolt: boolean };
  /**
   * The other duelists who fought the player at once this exchange (m9-padawan-solo part 3, D-741): each one's roll against the player's
   * defence, its track after, and whether its strike landed.
   */
  side?: { id: string; kind: 'buildUp' | 'strike'; margin: number; adv: number; hit?: boolean }[];
}

/**
 * How a defend went (m9-fix-parry): blowLanded (the opponent's strike got through: short of the intent), pressedBack (parried
 * but the opponent gains ground: short of the intent), held (parried, a tie or a precognitive escape), parried (+1), opening
 * (+2), riposte (a counter that lands, or a bolt sent back by the passive redirect).
 */
export type DefendOutcome = 'blowLanded' | 'pressedBack' | 'held' | 'parried' | 'opening' | 'riposte';

/**
 * How a redirect went (m9-fix-deflect): sentBack (a bolt back into the shooter: the intent), or short of it: gainedGround
 * (a mid win, the bolts turned aside), deflectedAway (a small win), held (a tie), lostGround (the shooter's barrage won),
 * recovered (holding the strike, the margin under the strike minimum: the bolt goes wide).
 */
export type RedirectOutcome = 'sentBack' | 'gainedGround' | 'deflectedAway' | 'held' | 'lostGround' | 'recovered';

export type DuelEnd =
  | { winner: SideId; reason: 'incapacitated' | 'dying' | 'dead' | 'allOut' | 'spent' | 'point' | 'exhausted' | 'opponentsDefeated' | 'yielded' | 'captured' }
  | { winner: null; reason: 'stopped' | 'stalemate' | 'brokeOff' | 'escaped' };

export interface DuelState {
  /**
   * Group fights (m9-padawan-solo part 3, D-741): each duelist besides the target fighting the player at once keeps its own track, from the
   * player's side (negative: the foe pressing; never above 0, the player only defends against it). Absent = none.
   */
  sideAdv?: Readonly<Record<string, number>>;
  /** Terrain accident rolls so far and the exchange of the last (D-185); absent on older duels. */
  hazardRolls?: number;
  lastHazardAt?: number;
  a: Fighter;
  opponents: readonly Fighter[];
  /** Index of the current target among opponents. */
  target: number;
  /** -5..+5, positive favours A. */
  advantage: number;
  exchange: number;
  seconds: number;
  /** The next exchange is a surprise strike by this side (rolls §5). */
  surprise: SideId | null;
  /** Exchanges since the last beat of any kind, and the advantage at that beat. */
  sinceBeat: number;
  advAtBeat: number;
  /** A side became Spent this exchange (for the narrated Spent beat). */
  spentNow: SideId | null;
  end: DuelEnd | null;
  log: readonly ExchangeRecord[];
  rng: RngState;
  /** Taunts the player (side A) made in this duel (D-616: a Proud Initiate's humility record reads them). Absent: none. */
  tauntsA?: number;
  /** Cover broken by a throw or a blast, by band (D-721). Absent: none. */
  coverBroken?: Band[];
  /** Exchanges spent picking a way through difficult ground, by mover ('pc' or an opponent's id) (D-721). Absent: none. */
  moveProgress?: Record<string, number>;
  /** A choke or lightning held on a non-Force fighter (m9-sith-vs-mundane 2b; engine/forceHold.ts). Absent: none. */
  hold?: ForceHold;
  /** The held player's chosen means for the next held exchange (brief 6); spent by it. Absent: the best means. */
  interruptChoice?: InterruptMeans;
  /** A scene constraint on an NPC Force user (m9-sith-vs-mundane 3, the casket rule). Absent: none. */
  constraint?: SceneConstraint;
}

const clampTrack = (v: number): number => Math.max(-ADVANTAGE_MAX, Math.min(ADVANTAGE_MAX, v));
const other = (s: SideId): SideId => (s === 'A' ? 'B' : 'A');

const atLeast = (sev: Severity, min: Severity): boolean => SEVERITIES.indexOf(sev) >= SEVERITIES.indexOf(min);

/**
 * A leg severed and not replaced: the fighter cannot stand (D-198). One reading with the narrator's block and the check
 * (engine/lasting.ts lastingState, D-237): a severed leg whose prosthetic is on record (health fits the path's aid at
 * once, D-164) is whole, so a fitted cybernetic leg stands and fights while the wound heals (D-245; pass 4: every fight
 * ended after one exchange for 40 days and more). A leg severed in this fight has no prosthetic yet.
 */
export function cannotStand(f: Fighter): boolean {
  if (!WOUND_FIGHTING.severedLegOut) return false;
  return lastingState(f.wounds, f.lasting).cannotStand;
}

/** Why a fighter cannot stand, in words ("cannot stand: severed left leg"), for the log; empty when they can. */
export function cannotStandText(f: Fighter): string {
  return lastingState(f.wounds, f.lasting).text.filter((t) => t.startsWith('cannot stand')).join('; ');
}

/**
 * Agility where a fight rolls it (dodging a Force action, a disengage), cut by the lasting injuries that bite on Agility
 * (progression-numbers §18: a lost leg P 0.35 x (1 - adaptation)). D-245: §18's penalty never reached a duel before. An
 * unarmed fighter's level is Agility already and takes it through fighterEffectiveLevel.
 */
export function fighterAgility(f: Fighter): number {
  return f.agility * (1 - lastingPenalty(f.lasting, 'agility'));
}

/**
 * The weapon arm (D-198, D-244): lost when the weapon arm or hand is severed and not replaced (the duel ends for that
 * fighter, D-244), or offHand when the fighter has an off-hand weapon to fight on with (at the off-hand penalty). A limb
 * that already carries a prosthetic is whole. With D-198's hand switch on, an unhealed wound of minSeverity or worse to
 * the weapon arm forces the off hand too.
 */
export function weaponArmState(f: Fighter): 'ok' | 'offHand' | 'lost' {
  if (f.weapon === 'unarmed') return 'ok';
  const side = f.weaponHand ?? 'right';
  const parts = [`${side}Arm`, `${side}Hand`];
  const fitted = new Set(f.lasting.filter((l) => (l.kind === 'lostArm' || l.kind === 'lostHand') && l.aid !== 'none' && l.aid !== 'scarTissue').map((l) => l.part as string));
  const on = f.wounds.filter((w) => parts.includes(w.part) && w.healProgress < 1);
  if ((WOUND_FIGHTING.weaponArmLost || WOUND_FIGHTING.weaponArm) && on.some((w) => w.severed && !fitted.has(w.part))) return f.offHandWeapon ? 'offHand' : 'lost';
  if (!WOUND_FIGHTING.weaponArm) return 'ok';
  return on.some((w) => atLeast(effectiveSeverity(w), WOUND_FIGHTING.minSeverity)) ? 'offHand' : 'ok';
}

/**
 * Collapsed from exhaustion (D-208): the physical meter past PHYSICAL_COLLAPSE.hardLimit x capacity. The fighter is out
 * of the fight with no wound; nobody fights on past the hard limit.
 */
export function collapsedFromExhaustion(f: Fighter): boolean {
  return f.caps.p > 0 && f.meters.p > f.caps.p * PHYSICAL_COLLAPSE.hardLimit;
}

/** Out of the weapon fight by a wound rule (D-198): cannot stand, or the weapon arm is gone. Named fighters only. */
export function cannotDuel(f: Fighter): 'leg' | 'arm' | null {
  if (f.minion) return null;
  return cannotStand(f) ? 'leg' : weaponArmState(f) === 'lost' ? 'arm' : null;
}

/** A fighter's physical strain: the physical meter over its capacity (0 with no capacity). */
export const strainOf = (f: Fighter): number => (f.caps.p > 0 ? f.meters.p / f.caps.p : 0);

/**
 * A flat Force cost (Speed and Jump moves, precognition, shatterpoint) through the backlash check like every other cost (m9-npc-force A5,
 * Jared): over the limit it adds mental load and rolls the collapse (the dice drawn only when over, so a fight under the limit keeps its
 * stream). A collapse takes the fighter out. Before A5 these skipped the check (addFixedLoad).
 */
export function chargeFlatLoad(f: Fighter, load: number, rng: RngState): { f: Fighter; rng: RngState; note: string | null } {
  const fl = applyForceLoad({ p: f.meters.p, m: f.meters.m ?? 0, f: f.meters.f }, f.caps.f, load);
  const [collapse, r] = rollCollapse(rng, fl.overLimit);
  const next: Fighter = { ...f, meters: { ...f.meters, f: fl.meters.f, ...(f.meters.m !== undefined || fl.backlashMental > 0 ? { m: fl.meters.m } : {}) }, out: f.out || collapse };
  const note = collapse ? `${f.name} collapses from Force backlash (over the Force limit): out of the fight` : fl.backlashMental > 0 ? `${f.name} draws past the Force limit: backlash (+${fl.backlashMental.toFixed(2)} mental load)` : null;
  return { f: next, rng: r, note };
}

/**
 * Effective level (rolls §1) with wounds, lasting injuries, rust, Spent and fatigue; the off hand when the weapon arm is badly wounded
 * (D-198). `rested`: the same with no fatigue factor (combat XP's gap, m9-tune2 addendum 3a).
 */
export function fighterEffectiveLevel(f: Fighter, rested = false): number {
  const offHand = !f.minion && weaponArmState(f) === 'offHand' ? 1 - WOUND_FIGHTING.offHandPenalty : 1;
  const wound = woundPenalty(f.wounds, f.skillId, { willpower: f.willpower, suppression: f.suppression ?? 0 });
  const lasting = lastingPenalty(f.lasting, f.skillId);
  // Fatigue keeps biting past 1.0 x capacity, down to 0.4 at the hard limit (D-234).
  const fat = rested ? 1 : fatigueLevelFactor(strainOf(f));
  // m8-skills (D-513): the style adds to the skill (weapon proficiency would multiply it; not built yet).
  // The stacked skill (engine/martialStyles stackedSkill; opt-2 E3): weapon proficiency is not built, so its factor is 1.
  return stackedSkill(f.level, 1, f.style?.bonus ?? 0) * offHand * (1 - wound) * (1 - lasting) * (1 - f.rust) * (f.vitality <= 0 ? SPENT_LEVEL_FACTOR : 1) * fat;
}

/**
 * The effective level as named terms (m9-adaptation A1): the skill level, the style's bonus, then each cut in
 * fighterEffectiveLevel's order (the off hand, wounds, lasting injuries, rust, Spent, fatigue). They sum to its / 10.
 */
export function fighterLevelTerms(f: Fighter, rested = false): Modifier[] {
  const offHand = !f.minion && weaponArmState(f) === 'offHand' ? 1 - WOUND_FIGHTING.offHandPenalty : 1;
  const wound = woundPenalty(f.wounds, f.skillId, { willpower: f.willpower, suppression: f.suppression ?? 0 });
  const lasting = lastingPenalty(f.lasting, f.skillId);
  const fat = rested ? 1 : fatigueLevelFactor(strainOf(f));
  const style = f.style?.bonus ?? 0;
  const head: Modifier[] = [{ source: 'level', value: f.level / 10 }, ...(style ? [{ source: `${f.style!.id} style`, value: style / 10 }] : [])];
  const rest = levelTermsOf(stackedSkill(f.level, 1, style), [
    { source: 'off hand', factor: offHand },
    { source: 'wounds', factor: 1 - wound },
    { source: 'lasting injuries', factor: 1 - lasting },
    { source: 'rust', factor: 1 - f.rust },
    { source: 'Spent', factor: f.vitality <= 0 ? SPENT_LEVEL_FACTOR : 1 },
    { source: 'fatigue', factor: fat },
  ]).slice(1);
  return [...head, ...rest];
}

/** A fighter's trait edges on one roll (M8 item 16): held to +-2 together. */
function traitMods(f: Fighter, roll: 'buildUp' | 'strikeBy' | 'strikeAgainst', exchange: number, surprise: boolean): Modifier[] {
  const t = f.traits;
  if (!t) return [];
  let v = 0;
  if (roll === 'buildUp' && f.stance === 'aggressive') v += t.pressAttack;
  if (roll === 'strikeAgainst') v += t.defence;
  if (exchange === 0 && surprise) v += t.suddenStart;
  v = Math.max(-2, Math.min(2, v));
  return v ? [{ source: 'traits', value: v }] : [];
}

/** A style's modifiers on one roll (m8-skills, D-513): the edge, and Teräs Käsi's speed on a melee build-up contest. */
function styleMods(f: Fighter, opp: Fighter, ctx: DuelContext, exchange: number, roll: 'buildUp' | 'strikeBy' | 'strikeAgainst', surprise: boolean, opponents: number): Modifier[] {
  const st = f.style;
  if (!st) return [];
  const out: Modifier[] = [];
  const edge = styleEdge(st.edge, st.p, {
    exchange,
    roll,
    surprise,
    armoured: f.saberResistant === true || f.armor === 'medium' || f.armor === 'heavy',
    unarmed: f.weapon === 'unarmed',
    oppArmed: opp.weapon !== 'unarmed',
    oppRanged: isRanged(opp),
    oppSaber: hasSaber(opp),
    opponents,
    footing: ctx.footing ?? 0,
    cortosisShield: f.cortosisShield === true,
  });
  if (edge) out.push({ source: `${st.id} (style edge)`, value: edge });
  if (roll === 'buildUp' && st.speed > 0 && !isRanged(opp) && !isRanged(f)) out.push({ source: `${st.id} speed`, value: Math.round(st.speed * 10) / 10 });
  return out;
}

/**
 * Why the player's side won when nobody faces the player any more (D-212): "opponentsDefeated" while an opponent still
 * fights an ally (that duel goes on in the story and is never counted as defeated), else the last fighter's reason.
 */
export function allDownReason(s: DuelState, reason: 'incapacitated' | 'dying' | 'dead' | 'allOut' | 'exhausted' | 'spent'): 'incapacitated' | 'dying' | 'dead' | 'allOut' | 'exhausted' | 'spent' | 'opponentsDefeated' {
  return s.opponents.some((o) => o.engagedElsewhere && !o.out) ? 'opponentsDefeated' : reason;
}

export const engaged = (s: DuelState): Fighter[] => s.opponents.filter((o) => !o.out && !o.engagedElsewhere);
/** The opponent sealed in the player's bubble trap (D-716), or null. */
export const trappedId = (s: DuelState): string | null => (s.a.defense?.shield?.mode === 'trap' ? (s.a.defense.shield.targetId ?? null) : null);
/**
 * The target: the one chosen, else the nearest engaged (by band, D-721; in list order at the same band); one sealed in a bubble trap
 * only when nobody else is left (D-716).
 */
export const currentTarget = (s: DuelState): Fighter | null => {
  const t = s.opponents[s.target];
  const trapped = trappedId(s);
  if (t && !t.out && !t.engagedElsewhere && t.id !== trapped) return t;
  const all = engaged(s);
  return nearest(all.filter((o) => o.id !== trapped)) ?? all[0] ?? null;
};
/** The nearest fighter by band (no band counts as engaged), the first in list order among equals. */
const nearest = (fs: readonly Fighter[]): Fighter | null => fs.reduce<Fighter | null>((best, f) => (best === null || bandIndex(f.band ?? 'engaged') < bandIndex(best.band ?? 'engaged') ? f : best), null);

/** The player's weapon reaches this opponent (D-721): its band within the weapon's reach; no band = as before (yes). */
export const playerReaches = (a: Fighter, o: Fighter): boolean => o.band === undefined || reachesBand(a.weapon, o.band);
/** This opponent can attack the player this exchange (D-721): not knocked down, and the player within its weapon's reach. */
export const reachesPlayer = (o: Fighter): boolean => !o.knockedDown && (o.band === undefined || reachesBand(o.weapon, o.band));

/**
 * In cover against ranged fire, lightning and thrown objects (D-192, D-243, D-721). With bands: an opponent who shoots from a band with
 * unbroken cover (not engaged: a fighter closed with a blade is moved round); the player when shooting with cover at hand (engaged or
 * close). Without bands, the old rule: every shooter in a place with cover.
 */
export function inCover(f: Fighter, isPlayer: boolean, ctx: DuelContext, s: Pick<DuelState, 'coverBroken'>): boolean {
  if (!isRanged(f)) return false;
  if (!ctx.bandTerrain) return ctx.cover === true;
  // The cover a fighter began behind (D-721: cover belongs to where the shooter stands, not to the player's moving frame).
  return f.coverBand !== undefined && !(s.coverBroken ?? []).includes(f.coverBand) && (isPlayer || f.band !== 'engaged');
}

/**
 * Where a shooter starts behind cover or on a height (D-721): cover at its band (the player's: at hand, engaged or close), and the height
 * its band holds as its position. Melee fighters hold neither: they close.
 */
export function startCover<F extends Fighter>(f0: F, isPlayer: boolean, terrain: BandTerrain | undefined): F {
  if (!terrain || !isRanged(f0)) return f0;
  // Mandalorian doctrine (m9-mandalorian-kit 1): the heaviest cover the place has out of blade reach (the player's at hand).
  const dBand = doctrineCoverBand(f0, isPlayer, terrain);
  const f: F = dBand && !isPlayer && f0.band !== undefined && f0.band !== dBand ? { ...f0, band: dBand } : f0;
  const bands: Band[] = dBand ? [dBand] : isPlayer ? ['engaged', 'close'] : f.band ? [f.band] : [];
  const cover = bands.find((b) => coverAt(terrain, [], b));
  const height = !isPlayer && f.band ? heightAt(terrain, f.band) : 0;
  return { ...f, ...(cover ? { coverBand: cover } : {}), ...(height > f.position ? { position: height } : {}) };
}
/** A fighter who moves leaves its cover and its height (D-721). */
export const leavesPlace = <F extends Fighter>(f: F): F => (f.coverBand === undefined && !f.position ? f : (({ coverBand: _c, ...rest }) => ({ ...rest, position: 0 as const }))(f) as F);

export const isRanged = (f: Fighter): boolean => RANGED_WEAPONS.includes(f.weapon);
export const hasSaber = (f: Fighter): boolean => f.weapon === 'lightsaber' || f.weapon === 'trainingSaber';

/** The form matchup for `f` against `opp` in this context (rolls §5; Niman 0, D-122). */
export function matchupFor(f: Fighter, opp: Fighter, ctx: DuelContext, opponentsEngaged: number): Modifier[] {
  if (!f.form) return [];
  const situations = new Set<MatchupSituation>(ctx.situations);
  // Slugs cannot be sent back: the vs-blaster matchups are for energy bolts only (D-200).
  if (BLASTER_WEAPONS.includes(opp.weapon)) situations.add('vsBlasters');
  if (hasSaber(opp) && opponentsEngaged <= 1) situations.add('saberDuel');
  if (opponentsEngaged > 1) situations.add('severalOpponents');
  const out: Modifier[] = [];
  for (const m of FORM_MATCHUPS[f.form] ?? []) {
    if (m.when === 'vsForm' ? m.form === opp.form : situations.has(m.when)) out.push({ source: `${f.form} matchup (${m.when === 'vsForm' ? `vs ${m.form}` : m.when})`, value: m.value });
  }
  return out;
}

interface Mods {
  attack: Modifier[];
  defense: Modifier[];
}

/**
 * A side's modifiers (rolls §5). Stance and state of mind split into attack and defense; circumstances that are
 * "on the side's total" (matchups, position, footing, numbers) count on both attack and defense rolls; a disarmed
 * fighter's penalty is attack only.
 */
function sideMods(f: Fighter, opp: Fighter, ctx: DuelContext, numbersBonus: number, opponentsEngaged: number, bx: BandMods = NO_BANDS): Mods {
  const attack: Modifier[] = [];
  const defense: Modifier[] = [];
  const both: Modifier[] = [];
  const st = STANCE_MODS[f.stance];
  if (st.attack) attack.push({ source: `${f.stance} stance`, value: st.attack });
  if (st.defense) defense.push({ source: `${f.stance} stance`, value: st.defense });
  const som = f.stateOfMind ? STATE_OF_MIND_COMBAT[f.stateOfMind] : undefined;
  if (som && (f.stateOfMind !== 'pride' || opp.level < f.level)) {
    if (som.attack) attack.push({ source: `${STATE_OF_MIND_SOURCE}${f.stateOfMind}`, value: som.attack });
    if (som.defense) defense.push({ source: `${STATE_OF_MIND_SOURCE}${f.stateOfMind}`, value: som.defense });
  }
  for (const m of matchupFor(f, opp, ctx, opponentsEngaged)) both.push(m);
  if (f.position) both.push({ source: f.position === 2 ? 'decisive position' : 'position', value: f.position === 2 ? CIRCUMSTANCE.decisivePosition : CIRCUMSTANCE.position });
  if (ctx.footing) both.push({ source: 'footing', value: ctx.footing });
  if (numbersBonus) both.push({ source: 'numbers', value: numbersBonus });
  if (f.help && f.help.value) both.push(f.help);
  if (f.disarmedFor > 0) attack.push({ source: 'disarmed', value: MANEUVER_EFFECT.disarmedAttack });
  // A closer spent (m9-npc-force D): the blade penalty for a few exchanges after the Force gives out.
  if (f.spentPenalty && f.spentPenalty.left > 0) both.push({ source: 'spent (gave everything to the Force)', value: f.spentPenalty.value });
  // Rapid slugthrower fire and scatter shot: more projectiles than a blade can meet (D-200).
  const spread = SLUG_SPREAD[opp.weapon];
  if (spread && hasSaber(f)) defense.push({ source: spread, value: SLUG_SPREAD_DEFENSE });
  // Solid rounds (m9-mandalorian-kit 5): a lightsaber blocks them at a penalty and never sends them back.
  if (SLUGTHROWERS.includes(opp.weapon) && hasSaber(f)) defense.push({ source: 'blocking solid rounds', value: SLUG_BLOCK.blockDefence });
  if (f.accuracy) attack.push({ source: 'accuracy', value: f.accuracy });
  // The range band (D-721): a shooter's weapon at the band between the two ("medium range -2", "firing in melee -2").
  if (bx.band && isRanged(f)) {
    const t = bandTerm(f.weapon, bx.band);
    if (t) attack.push(t);
  }
  // Cover against ranged attacks (Jared, D-243; pass 3 balance row 4): a shooter in cover defends at +COVER_DEFENSE against a ranged
  // attack. A fighter closing with a blade is not in cover (D-192's rule). With bands, cover lies at a band (D-721).
  if (bx.cover && isRanged(opp)) defense.push({ source: 'cover', value: COVER_DEFENSE });
  return { attack: [...attack, ...both], defense: [...defense, ...both] };
}

/** A side's band facts for one exchange (D-721): the band between the two (undefined = no bands) and whether the side is in cover. */
interface BandMods {
  band: Band | undefined;
  cover: boolean;
}
const NO_BANDS: BandMods = { band: undefined, cover: false };

/** A side's modifiers with its read added once, to attack and defense alike (one object, so a build-up counts it once). */
function withRead(m: Mods, read: Modifier | null): Mods {
  return read ? { attack: [...m.attack, read], defense: [...m.defense, read] } : m;
}

/**
 * Band lookups (build-up steps, strike quality, maneuver thresholds) use the margin rounded to the nearest whole
 * point, so a fraction of a level never tips a band edge (rolls test 5; D-156). The record keeps the exact margin.
 */
const band = (m: number): number => Math.round(m);

/**
 * Build-up modifiers: each side's attack and defense modifiers (net), counting the shared ones once. A state of mind
 * whose two values have the same sign counts once, at the larger of them (Jared, D-221; despair -1 / -1 was -2 on a
 * build-up roll but -1 on a strike); one with opposite signs nets, like the stance (D-205).
 */
function netMods(m: Mods, extra: readonly Modifier[]): Modifier[] {
  const seen = new Set<Modifier>();
  const out: Modifier[] = [];
  for (const x of [...m.attack, ...m.defense]) if (!seen.has(x)) {
    seen.add(x);
    out.push(x);
  }
  const som = out.filter((x) => x.source.startsWith(STATE_OF_MIND_SOURCE));
  if (som.length === 2 && Math.sign(som[0]!.value) === Math.sign(som[1]!.value)) {
    const keep = Math.abs(som[0]!.value) >= Math.abs(som[1]!.value) ? som[0]! : som[1]!;
    return [...out.filter((x) => !som.includes(x) || x === keep), ...extra];
  }
  return [...out, ...extra];
}
const STATE_OF_MIND_SOURCE = 'state of mind: ';

export function qualityOf(margin: number): HitQuality | null {
  for (const [min, q] of STRIKE_QUALITY) if (margin >= min) return q;
  return null;
}

/** The location weights with the given parts removed. */
function withoutParts(w: Readonly<Record<BodyPart, number>>, parts: ReadonlySet<BodyPart>): Record<BodyPart, number> {
  return Object.fromEntries(Object.entries(w).map(([k, v]) => [k, parts.has(k as BodyPart) ? 0 : v])) as Record<BodyPart, number>;
}

/** An intent's location weights on a defender whose weapon is in this hand (D-260). */
export function intentWeights(intent: 'kill' | 'disarm', weaponHand: 'left' | 'right'): Record<BodyPart, number> {
  const w = INTENT_WEIGHTS[intent];
  const off = weaponHand === 'right' ? 'left' : 'right';
  return {
    torso: w.torso,
    head: w.head,
    [`${weaponHand}Arm`]: w.weaponArm,
    [`${weaponHand}Hand`]: w.weaponHand,
    [`${off}Arm`]: w.offArm,
    [`${off}Hand`]: w.offHand,
    leftLeg: w.leftLeg,
    rightLeg: w.rightLeg,
  } as Record<BodyPart, number>;
}

/** Applies a hit's damage to a fighter (health §4-6; minions out on moderate, D-144 sparring modes). */
export function damageFighter(
  f: Fighter,
  quality: HitQuality,
  /** The strike's rounded margin: a non-saber weapon's wound follows it (D-161). */
  margin: number,
  weapon: WeaponKind,
  ctx: DuelContext,
  rng: RngState,
  day: number,
  woundSeq: number,
  vitalityOnly: boolean,
  /** The striker's aimed location (D-171); a part already gone falls back to the roll. */
  aim: BodyPart | null = null,
  /** The striker's intent (D-260): kill and disarm weights replace the base roll (capture subdues instead: subdueFighter). */
  intent: StrikeIntent | null = null,
): { f: Fighter; hit: Omit<Hit, 'by' | 'avoided'>; rng: RngState } {
  const D = damageOf({ weapon, quality, armor: f.armor, saberResistant: f.saberResistant, hide: hideOf(f) });
  // A limb severed earlier in the fight cannot be hit again; a prosthetic takes the hit instead of the body: Vitality
  // only, no wound, no sever (equipment damage arrives with M8; D-164).
  const limbs = limbState(f.wounds, f.lasting);
  const weights = intent === 'kill' || intent === 'disarm' ? intentWeights(intent, f.weaponHand ?? 'right') : LOCATION_WEIGHTS;
  const [part, r1] = aim && !limbs.gone.has(aim) ? [aim, rng] : rollLocation(rng, limbs.gone.size ? withoutParts(weights, limbs.gone) : weights);
  const dmg = applyDamage(f.vitality, D, bypassFraction(weapon, quality, margin), vitalityOnly || limbs.prosthetic.has(part), !isSaber(weapon));
  let W = dmg.W;
  // The non-saber mortal band (D-267): a non-saber hit is mortal only from NONSABER_MORTAL.minMargin.
  if (!isSaber(weapon) && margin < NONSABER_MORTAL.minMargin) W = Math.min(W, 49);
  let severity = severityOf(W);
  let severed = severity !== null && severs(weapon, part, W, { quality, armor: f.armor, forceUser: Math.max(f.forceSense, f.forceResistance ?? 0) >= FORCE_USER_MIN_LEVEL });
  // A sever chance below 1 (measured only, SEVERING.chance; D-256): a qualifying hit that does not sever stays a limb
  // wound of at most critical. At 1 no die is drawn, so the stream is the rule's as it is.
  let rngS = r1;
  if (severed && SEVERING.chance < 1) {
    let u: number;
    [u, rngS] = nextFloat(rngS);
    if (u >= SEVERING.chance) {
      severed = false;
      W = Math.min(W, 49);
      severity = severityOf(W);
    }
  }
  if (severed) {
    W = Math.min(W, 34);
    severity = 'severe';
  }
  // Minions (combatStarted groups) fold when Spent as well as on a moderate wound (health §9 as amended by D-157).
  let next: Fighter = { ...f, vitality: dmg.vitality, out: f.out || (f.minion && MINION_FOLDS_WHEN_SPENT && dmg.vitality <= 0) };
  if (severity) {
    // What made it (D-511): the untreated risks read it once the fight is over.
    const cause = causeOfWeapon(weapon);
    const full: Wound = { id: `${f.id}:w${woundSeq}`, part, severity, W, stabilized: false, healProgress: 0, day, source: 'combat', ...(severed ? { severed: true } : {}), ...(cause ? { cause } : {}) };
    // A fighter above the power bar takes it lighter and breaks off (D-491); the card shows the wound as taken.
    const held = f.aboveBar ? barWound(f, full) : { wound: full, breaksOff: false };
    const wound = held.wound;
    if (held.breaksOff) {
      severed = false;
      severity = wound?.severity ?? null;
      W = wound?.W ?? 0;
    }
    if (wound) next = { ...next, wounds: [...f.wounds, wound], dead: next.dead || killsWhileDying(f.wounds, wound) };
    if (held.breaksOff) next = breakOff(next);
    if (f.minion && severity && takesMinionOut(severity)) next = { ...next, out: true };
  }
  void ctx;
  // A prosthetic took it (pass 5 issue 10: the card read "critical hit · no wound" with no place or reason). The hit is
  // equipment damage (D-511; health §5 left it to M8): the wound it would have done damages or breaks the aid.
  const onProsthetic = !vitalityOnly && limbs.prosthetic.has(part);
  if (onProsthetic) {
    const would = applyDamage(f.vitality, D, bypassFraction(weapon, quality, margin), false, !isSaber(weapon)).W;
    const lasting = next.lasting.map((l) => (l.part === part || (part.endsWith('Hand') && l.part === part.replace('Hand', 'Arm'))) && isFittedAid(l.aid) ? { ...l, ...withCondition(aidHit(would, l.aidCondition)) } : l);
    next = { ...next, lasting };
  }
  return { f: next, hit: { quality, D, part, W, severity, vitalityLost: dmg.vitalityLost, severed, ...(onProsthetic ? { prosthetic: true } : {}) }, rng: rngS };
}

const hideOf = (f: Fighter): number => (f.speciesId ? traitHide(f.speciesId) : 0);

/** The chance a landed training-saber hit injures (SPAR_INJURY), by the struck fighter's strain. */
export function sparInjuryChance(strain: number): number {
  const s = Math.max(0, strain);
  if (s <= 1) return SPAR_INJURY.atRest + (SPAR_INJURY.atCapacity - SPAR_INJURY.atRest) * s;
  const t = Math.min(1, (s - 1) / (PHYSICAL_COLLAPSE.hardLimit - 1));
  return SPAR_INJURY.atCapacity + (SPAR_INJURY.atHardLimit - SPAR_INJURY.atCapacity) * t;
}

/** A training-saber hit's minor injury (m9-tune2 addendum 2), or none: never worse than minor. */
function sparInjury(f: Fighter, rng: RngState, day: number, woundSeq: number): { wound: Wound | null; rng: RngState } {
  const [u, r1] = nextFloat(rng);
  if (u >= sparInjuryChance(strainOf(f))) return { wound: null, rng: r1 };
  const [k, r2] = nextInt(r1, 0, SPAR_INJURY.kinds.length - 1);
  const kind = SPAR_INJURY.kinds[k]!;
  const [part, r3] = rollLocation(r2, kind === 'a sprain from a fall' ? { ...LOCATION_WEIGHTS, head: 0, torso: 0 } : LOCATION_WEIGHTS);
  return { wound: { id: `${f.id}:w${woundSeq}`, part, severity: 'minor', W: SPAR_INJURY.W, stabilized: false, healProgress: 0, day, source: `sparring: ${kind}` }, rng: r3 };
}

/**
 * A subduing hit (D-262): Vitality only, never a wound, a location or a sever. D = the means' base (a stun bolt: its
 * blaster's) x hit quality, less armor unless the means goes around it (a net, binders, a choke). A minion folds when
 * Spent as usual (a stun bolt sent back at its shooter).
 */
export function subdueFighter(f: Fighter, quality: HitQuality, weapon: WeaponKind, mode: SubdueMode): { f: Fighter; hit: Omit<Hit, 'by' | 'avoided'> } {
  const base = mode === 'stunBolt' ? WEAPON_BASE[weapon] : SUBDUE.base[mode];
  const D = damageOf({ weapon: 'unarmed', quality, armor: SUBDUE.ignoresArmor.includes(mode) ? 'none' : f.armor, saberResistant: false, hide: SUBDUE.ignoresArmor.includes(mode) ? 0 : hideOf(f), base });
  const vitality = Math.max(0, f.vitality - D);
  const next: Fighter = { ...f, vitality, out: f.out || (f.minion && MINION_FOLDS_WHEN_SPENT && vitality <= 0) };
  return { f: next, hit: { quality, D, part: 'torso', W: 0, severity: null, vitalityLost: f.vitality - vitality, severed: false, stun: mode } };
}

/** The striker's subduing means when it fights to capture and has one (D-262), else null. */
export const subduingMeans = (f: Fighter): SubdueMode | null => (f.intent === 'capture' && f.subdue ? f.subdue : null);

/**
 * Captured (D-262): the player is Spent while an engaged opponent fights to capture with a subduing means. The fight
 * ends in capture; the player is out with no new wound.
 */
export function capturedNow(s: DuelState): boolean {
  return !s.a.out && s.a.vitality <= 0 && engaged(s).some((o) => subduingMeans(o) !== null);
}

/**
 * The disengage contest (rolls §5 tactics): d20 + Agility / 10 (+ position, - 1 a step behind on the advantage track) against
 * d20 + the current opponent's skill / 10; a win ends the fight as fled. The same contest for the player's typed tactic and the lifetime harness (D-264).
 */
export function disengageContest(d: DuelState): { ok: boolean; mine: BasicRoll; theirs: BasicRoll; duel: DuelState } {
  const target = currentTarget(d)!;
  // Losing ground costs the escape (the ruling behind the old DISENGAGE constant, applied in m9-missions A4): -1 a step the
  // opponent is ahead on the advantage track; being ahead gives no bonus (the position bonus is the fighter's edge).
  const behind = Math.max(0, -d.advantage) * DISENGAGE.advantagePenaltyPerStep;
  const mods = [...(d.a.position ? [{ source: 'position', value: d.a.position }] : []), ...(behind ? [{ source: 'losing ground', value: -behind }] : [])];
  const lame = lastingPenalty(d.a.lasting, 'agility');
  const [mine, r1] = basicRoll(d.rng, fighterAgility(d.a), mods, levelTermsOf(d.a.agility, [{ source: 'lasting injuries', factor: 1 - lame }], 'agility'));
  const [theirs, r2] = basicRoll(r1, target.level, [], [{ source: `${target.name}'s level`, value: target.level / 10 }]);
  return { ok: mine.total > theirs.total, mine, theirs, duel: { ...d, rng: r2 } };
}

function withSide(s: DuelState, side: SideId, f: Fighter): DuelState {
  if (side === 'A') return { ...s, a: f };
  const idx = s.opponents.findIndex((o) => o.id === f.id);
  return { ...s, opponents: s.opponents.map((o, i) => (i === idx ? f : o)) };
}

/** Start-of-exchange chances: Force insight (once per fight, rolls §6). */
function insightCheck(s: DuelState, side: SideId, f: Fighter, opp: Fighter, ctx: DuelContext): { s: DuelState; note: string | null } {
  if (f.insightUsed || f.forceSense < FORCE_INSIGHT.minForceSense) return { s, note: null };
  // No insight inside a Force-null bubble or about a foe outside the Force (D-192).
  if (ctx.forceNegated || opp.forceTraits?.includes('forceInvisible')) return { s, note: null };
  const facing = opp.level - f.level >= FORCE_INSIGHT.gapAtLeast || (ctx.dyingRiskStakes && f.vitality <= 0);
  if (!facing) return { s, note: null };
  const [u, r] = nextFloat(s.rng);
  const chance = f.forceSense * FORCE_INSIGHT.perForceSense + (f.lightSide ? FORCE_INSIGHT.lightBonus : 0);
  let next = { ...s, rng: r };
  if (u < chance) {
    next = withSide(next, side, { ...f, insightUsed: true });
    next = { ...next, advantage: clampTrack(next.advantage + (side === 'A' ? 1 : -1) * FORCE_INSIGHT.advantage) };
    return { s: next, note: `${f.name}: Force insight (+${FORCE_INSIGHT.advantage} advantage)` };
  }
  return { s: next, note: null };
}

/** Shatterpoint (shatterpoint perception only, once per fight, rolls §6): d20 + level/10 vs 15; success jumps to advantage 3. */
export function tryShatterpoint(s: DuelState, side: SideId): { s: DuelState; roll: BasicRoll | null; success: boolean } {
  const f = side === 'A' ? s.a : currentTarget(s);
  if (!f || f.shatterpoint <= 0 || f.shatterpointUsed) return { s, roll: null, success: false };
  const [roll, r0] = basicRoll(s.rng, f.shatterpoint, []);
  const success = roll.total >= SHATTERPOINT_COMBAT.dc;
  // The flat cost through the backlash check (A5).
  const paid = chargeFlatLoad({ ...f, shatterpointUsed: true }, SHATTERPOINT_COMBAT.forceLoad, r0);
  const r = paid.rng;
  let next = withSide({ ...s, rng: r }, side, paid.f);
  if (success) next = { ...next, advantage: side === 'A' ? SHATTERPOINT_COMBAT.advantage : -SHATTERPOINT_COMBAT.advantage };
  return { s: next, roll, success };
}

/**
 * Notes for the roll card only (D-222): kept on the exchange record and shown on its card, never written into the
 * narrator's block (turn/combatFacts.ts drops them).
 */
export const CARD_ONLY_NOTE = 'card: ';
export const precogCardNote = (name: string, avoided: boolean): string => `${CARD_ONLY_NOTE}${name}: precognition${avoided ? '' : ' (the strike still lands)'}: ${PRECOG.load} Force load`;

/** Precognitive defense (rolls §3): chance min(0.5, FS/200) +0.10 centered; 0.4 Force load; never vs surprise or above meter 1.0. */
function precog(f: Fighter, surprise: boolean, rng: RngState, x: { force: boolean; meleeAttack: boolean } = { force: true, meleeAttack: false }): { used: boolean; avoided: boolean; rng: RngState; anticipation?: boolean } {
  if (surprise) return { used: false, avoided: false, rng };
  // Teräs Käsi's anticipation (m8-skills, D-513): no Force, so no Force load and no meter limit; in melee only. The higher of
  // it and the fighter's own precognition applies, never both.
  const anticipation = x.meleeAttack ? (f.style?.anticipation ?? 0) : 0;
  const forceOk = x.force && f.forceSense > 0 && forceWithin(f.meters.f, f.caps.f, PRECOG.maxForceMeter) && !(PRECOG_TRIAL.enabled && f.precogTrial?.dark);
  // The M6 trial (harness only, off by default): senses dark at running on will.
  // The shared rule (engine/martialStyles forceSensePrecog; opt-2 E3: one path), plus the centred bonus.
  const own = forceOk ? forceSensePrecog(f.forceSense) + (f.stateOfMind === 'centered' ? PRECOG.centeredBonus : 0) : 0;
  if (own <= 0 && anticipation <= 0) return { used: false, avoided: false, rng };
  const [u, r] = nextFloat(rng);
  if (anticipation > own) return { used: true, avoided: u < anticipation, rng: r, anticipation: true };
  return { used: true, avoided: u < own, rng: r };
}

/**
 * The M6 precognition trial's upkeep (engine/precogTrial.ts; harness only, off by default): each Force-sensing fighter in
 * this exchange pays precognition's sustained draw, and the strain it gains adds to the Force meter (strain = meter
 * fraction). No dice.
 */
function precogTrialUpkeep(s: DuelState, ctx: DuelContext): DuelState {
  if (ctx.forceNegated) return s;
  let next = s;
  for (const side of ['A', 'B'] as const) {
    const f = side === 'A' ? next.a : currentTarget(next);
    if (!f || f.forceSense <= 0 || !(f.caps.f > 0)) continue;
    const t = f.precogTrial ?? trialPool(f.id, f.forceSense, f.level, f.wounds.length);
    const worst = f.wounds.reduce<Severity | null>((w, x) => (w === null || SEVERITIES.indexOf(x.severity) > SEVERITIES.indexOf(w) ? x.severity : w), null);
    const r = precogUpkeep(t, { strain: forceFraction(f.meters.f, f.caps.f), forceSense: f.forceSense, centered: f.stateOfMind === 'centered', fearful: f.stateOfMind === 'fear' || f.stateOfMind === 'despair', worstWound: worst, newWounds: f.wounds.slice(t.woundsSeen).map((w) => w.severity), woundCount: f.wounds.length, exchange: next.exchange });
    next = withSide(next, side, { ...f, precogTrial: r.t, meters: { ...f.meters, f: addFixedLoad(f.meters.f, r.strainGain * f.caps.f) } });
  }
  return next;
}

// ---------------------------------------------------------------- Group fights (m9-padawan-solo part 3, D-741)

/**
 * The duelists besides the target who fight the player at once this exchange (D-741): standing, in their weapon's reach, not knocked down,
 * bound or sealed in the bubble trap, not `skip` (the foe that used the Force). Minions are not among them: a minion group is D-158's mass,
 * pressing through the numbers term.
 */
export function sideFoes(s: DuelState, targetId: string, skip: string | null = null): Fighter[] {
  const trapped = trappedId(s);
  return engaged(s).filter((o) => o.id !== targetId && o.id !== skip && !o.minion && o.id !== trapped && !o.bound && reachesPlayer(o));
}

/**
 * The player's attention split against one attacker (D-741 on D-158's numbers term and part 2's angles): every other attacker in reach
 * weighs on it, a minion by its kind's coordination, a duelist by its angle (front 1, flank 2, behind 3); an attacker the player does not
 * face (a side foe) by its own angle past the front as well. Rounded down, at most +3.
 */
export function splitAgainst(s: DuelState, attacker: Fighter, faced: boolean): number {
  const trapped = trappedId(s);
  const others = engaged(s).filter((o) => o.id !== attacker.id && o.id !== trapped && reachesPlayer(o));
  const w = others.reduce((sum, o) => sum + (o.minion ? CIRCUMSTANCE.perExtraAttacker * (o.coordination ?? 1) : angleWeight(o)), 0) + (faced ? 0 : angleWeight(attacker) - 1);
  return Math.min(CIRCUMSTANCE.maxNumbers, Math.floor(w + 1e-9));
}

/**
 * The other duelists' exchanges (D-741): each fights the player on its own track, the player only defending (a won roll pushes the foe
 * back to even at most). Its rolls carry the split (splitAgainst) and the usual terms; at -STRIKE_AT it strikes: a margin of
 * STRIKE_MIN_MARGIN lands, by the strike quality bands, through precognition, the shield (a bolt past the blade meets the reflex, part 2)
 * and the damage of the main exchange; a landed strike resets its track, a miss eases it a step.
 */
function sidePressure(x: { s: DuelState; a: Fighter; targetId: string; skip: string | null; ctx: DuelContext; day: number; rng: RngState; notes: string[]; defenseEvents: DefenseEvent[] }): { a: Fighter; rng: RngState; sideAdv: Record<string, number>; recs: NonNullable<ExchangeRecord['side']> } {
  const { s, ctx, day, notes } = x;
  let a = x.a;
  let rng = x.rng;
  const was = s.sideAdv ?? {};
  const sideAdv: Record<string, number> = {};
  const recs: NonNullable<ExchangeRecord['side']> = [];
  for (const X of sideFoes(s, x.targetId, x.skip)) {
    if (a.out || a.vitality <= 0) break;
    const t0 = was[X.id] ?? 0;
    const modsX = withRead(sideMods(X, a, ctx, splitAgainst(s, X, false), 1, { band: X.band, cover: inCover(X, false, ctx, s) }), readModifier(X, a));
    const modsA = withRead(sideMods(a, X, ctx, 0, engaged(s).length, { band: X.band, cover: inCover(a, true, ctx, s) }), readModifier(a, X));
    const strike = t0 <= -STRIKE_AT;
    let rx: BasicRoll;
    let ra: BasicRoll;
    [rx, rng] = basicRoll(rng, fighterEffectiveLevel(X), strike ? modsX.attack : netMods(modsX, []), fighterLevelTerms(X));
    [ra, rng] = basicRoll(rng, fighterEffectiveLevel(a), modsA.defense, fighterLevelTerms(a));
    const m = band(rx.total - ra.total);
    let t: number;
    let hit: boolean | undefined;
    if (strike) {
      if (m >= STRIKE_MIN_MARGIN) {
        const quality = qualityOf(m)!;
        const pc = precog(a, false, rng, { force: !(ctx.forceNegated || X.forceTraits?.includes('forceInvisible')), meleeAttack: !isRanged(X) });
        rng = pc.rng;
        if (pc.used && !pc.anticipation && !PRECOG_TRIAL.enabled) {
          const paid = chargeFlatLoad(a, PRECOG.load, rng);
          a = paid.f;
          rng = paid.rng;
          if (paid.note) notes.push(paid.note);
        }
        // A shooter's bolt (part 2): only a bolt past the blade meets the reflex.
        let bolt = false;
        if (isRanged(X) && !pc.avoided) {
          const load = fireAtPlayer({ ...s, a }, ctx);
          if (load.overflow > 0) {
            let u: number;
            [u, rng] = nextFloat(rng);
            bolt = u < overflowChance(load);
          }
        }
        const sh = pc.avoided ? null : strikeShield(a, X, 'A', rng, ctx, { surprised: false, precogFired: pc.used && !pc.anticipation, actingWithForce: false, overflow: bolt, exchange: s.exchange, fromFlank: X.flank === true || X.rear === true });
        if (sh) {
          rng = sh.rng;
          a = sh.f;
          if (sh.event) {
            x.defenseEvents.push(sh.event);
            notes.push(sh.event.line);
          }
        }
        const from = X.rear ? ' from behind' : X.flank ? ' from the flank' : '';
        if (pc.avoided) notes.push(`${a.name}: precognitive defense against ${X.name}${from}`);
        else if (sh?.outcome === 'held') notes.push(`${X.name} strikes${from}: the ${sh.event!.power} holds`);
        else {
          const torn = sh?.outcome === 'tornThrough';
          const q = torn ? STEP_DOWN[quality] : quality;
          const means = subduingMeans(X);
          const before = a;
          if (means) a = subdueFighter(a, q, X.weapon, means).f;
          else {
            const d = damageFighter(a, q, torn ? Math.min(m, qualityMin(q)) : m, X.weapon, ctx, rng, day, a.wounds.length + 1, X.weapon === 'trainingSaber', X.aim ?? null, X.intent ?? null);
            rng = d.rng;
            a = d.f;
            notes.push(`${X.name} strikes${from} while ${a.name} is engaged: ${hitText({ ...d.hit, vitalityLost: before.vitality - a.vitality }, a.name)}`);
          }
          if (means) notes.push(`${X.name} strikes${from} to subdue ${a.name}`);
          hit = true;
        }
        t = hit ? 0 : t0 - Math.sign(t0) * Math.min(Math.abs(t0), MISSED_STRIKE_STEP);
        hit = hit ?? false;
      } else {
        t = t0 - Math.sign(t0) * Math.min(Math.abs(t0), MISSED_STRIKE_STEP);
        hit = false;
      }
    } else if (Math.abs(m) <= BUILD_UP.tieWithin) t = t0 < 0 ? t0 + 1 : 0;
    else {
      const step = BUILD_UP.steps.find(([min]) => Math.abs(m) >= min)?.[1] ?? 0;
      t = m > 0 ? clampTrack(t0 - step) : Math.min(0, t0 + step);
      if (t <= -STRIKE_AT && t0 > -STRIKE_AT) notes.push(`${X.name} presses ${a.name}${X.rear ? ' from behind' : X.flank ? ' from the flank' : ''}: a strike coming`);
    }
    sideAdv[X.id] = t;
    recs.push({ id: X.id, kind: strike ? 'strike' : 'buildUp', margin: rx.total - ra.total, adv: t, ...(hit !== undefined ? { hit } : {}) });
  }
  // A foe out of reach this exchange keeps its track; a foe out of the fight loses it.
  for (const [id, v] of Object.entries(was)) if (!(id in sideAdv) && id !== x.targetId && s.opponents.some((o) => o.id === id && !o.out)) sideAdv[id] = v;
  return { a, rng, sideAdv, recs };
}

/**
 * The target fell (D-741): the next foe's own track becomes the fight's (the pressure it built while the player fought the other), and its
 * side track ends.
 */
function carrySideTrack(before: DuelState, after: DuelState): DuelState {
  const t0 = currentTarget(before)?.id;
  const t1 = currentTarget(after)?.id;
  const side = after.sideAdv;
  if (!side || !t1 || t0 === t1 || after.end || !after.opponents.some((o) => o.id === t0 && o.out)) return after;
  if (!(t1 in side)) return after;
  const { [t1]: carried, ...rest } = side;
  const next: DuelState = { ...after, advantage: carried! };
  if (Object.keys(rest).length) return { ...next, sideAdv: rest };
  const { sideAdv: _s, ...plain } = next;
  return plain;
}

// ---------------------------------------------------------------- Force barrier and bubble (D-716)

/** A strike torn through a barrier lands one quality step lower (about half, forceDefense.config TORN_THROUGH_SHARE). */
const STEP_DOWN: Readonly<Record<HitQuality, HitQuality>> = { critical: 'clean', clean: 'solid', solid: 'graze', graze: 'graze' };
const qualityMin = (q: HitQuality): number => STRIKE_QUALITY.find(([, x]) => x === q)?.[0] ?? STRIKE_MIN_MARGIN;

/**
 * A landed strike against the defender's shield (D-716 as amended by D-717): a raised or readied shield stops what it can; the
 * reflex only answers a volley (the bolts at the defender this exchange) or a heavy repeating weapon, never a blade, a blow or a
 * single bolt (the exchange roll is the parry and the deflection). None in a spar (an exercise, no threat) or inside a Force-null
 * bubble.
 */
function strikeShield(def: Fighter, atk: Fighter, defSide: SideId, rng: RngState, ctx: DuelContext, x: { surprised: boolean; precogFired: boolean; actingWithForce: boolean; overflow: boolean; exchange: number; fromFlank?: boolean }): ReturnType<typeof shieldIncoming<Fighter>> | null {
  if ((!def.defense && !def.allyBarrier) || ctx.sparring !== null || ctx.forceNegated) return null;
  const threat = weaponThreat(atk.weapon);
  // A barrier faces one way (D-721): an attack from the flank or behind passes it; a bubble covers all round.
  const attack = { side: defSide, fighterId: def.id, threat, power: weaponPower(atk.weapon), label: atk.weaponName ?? (threat === 'saber' ? 'lightsaber' : threat === 'blaster' ? 'blaster' : 'weapon'), weapon: atk.weapon, surprised: x.surprised, precogFired: x.precogFired, actingWithForce: x.actingWithForce, overflow: x.overflow, exchange: x.exchange, ...(x.fromFlank ? { fromFlank: true } : {}) };
  // An ally beside the player may put a barrier over them when their own did not stop it (m9-npc-force B).
  return allyBarrierIncoming(shieldIncoming(def, rng, attack), attack);
}

/**
 * The fire on the player this exchange (m9-padawan-solo part 2, D-740; replaces D-717's volley count): every shooter who can fire at the
 * player (in its weapon's reach, not knocked down, not sealed in the bubble trap) with its weapon's shots and its angle, against the
 * blade's deflection capacity (the player's form and effective level; none without a lightsaber in hand), x the share of fire on the
 * player. The overflow is what the reflex barrier answers.
 */
export function fireAtPlayer(s: DuelState, ctx: DuelContext): FireLoad {
  const trapped = trappedId(s);
  const shooters = engaged(s).filter((o) => o.id !== trapped && isRanged(o) && reachesPlayer(o));
  const capacity = deflectionCapacity({ saberInHand: saberInHand(s.a), form: s.a.form ?? null, effectiveLevel: fighterEffectiveLevel(s.a) });
  return fireLoad(shooters, { capacity, inCover: inCover(s.a, true, ctx, s), share: ctx.fireShare ?? 1 });
}

/**
 * The bubble trap at the start of an exchange (C16): the sealed foe pounds the wall, wearing it by its weapon's weight; a shooter's
 * bolt rebounds into it (a graze with its own weapon); Force Breach may tear the bubble open. The trap is released when the foe is
 * out or the wall is spent. `onlyTrapped`: the sealed foe is the only one left, so the exchange is the wall alone.
 */
function trapTick(s: DuelState, ctx: DuelContext, day: number): { s: DuelState; notes: string[]; onlyTrapped: boolean } {
  const id = trappedId(s);
  const sh = s.a.defense?.shield;
  if (!id || !sh) return { s, notes: [], onlyTrapped: false };
  const release = (st: DuelState): DuelState => ({ ...st, a: { ...st.a, defense: { ...st.a.defense!, shield: null } } });
  let f = s.opponents.find((o) => o.id === id);
  if (!f || f.out) return { s: release(s), notes: [`the bubble trap around ${f?.name ?? 'the foe'} is released`], onlyTrapped: false };
  let rng = s.rng;
  const notes: string[] = [];
  const breach = f.defense?.forceBreach ?? 0;
  if (breach > 0) {
    let b: { broken: boolean };
    [b, rng] = breachContest(rng, breach, sh.strength);
    if (b.broken) {
      const st = release({ ...s, rng });
      return { s: st, notes: [`${f.name} tears the bubble trap open with Force Breach`], onlyTrapped: false };
    }
  }
  const threat = weaponThreat(f.weapon);
  const left = sh.left - (threat === 'saber' || f.weapon === 'heavy' ? RAISED.heavyWeight : 1);
  if (threat === 'blaster' || threat === 'projectile') {
    const d = damageFighter(f, 'graze', STRIKE_MIN_MARGIN, f.weapon, ctx, rng, day, f.wounds.length + 1, false);
    rng = d.rng;
    f = isDying(d.f.wounds) || isIncapacitated(d.f.wounds) || cannotDuel(d.f) || (d.f.minion && d.f.vitality <= 0) ? { ...d.f, out: true } : d.f;
    notes.push(`${f.name} fires inside the bubble trap: the bolt rebounds into ${f.name}${f.out ? ', out of the fight' : ''}`);
  } else notes.push(`${f.name} strikes at the bubble trap's wall`);
  let st: DuelState = { ...s, rng, opponents: s.opponents.map((o) => (o.id === id ? f! : o)) };
  if (left <= 1e-9) {
    st = release(st);
    notes.push(`the bubble trap is worn through: ${f.name} breaks out`);
  } else st = { ...st, a: { ...st.a, defense: { ...st.a.defense!, shield: { ...sh, left } } } };
  const only = trappedId(st) === id && !f.out && engaged(st).every((o) => o.id === id);
  return { s: st, notes, onlyTrapped: only };
}

/**
 * An exchange with only the sealed foe left (C16): no blows pass the wall; the player holds the bubble (its upkeep) and time runs.
 * The track holds.
 */
function trappedExchange(s: DuelState, notes: string[], extras: ExchangeExtras): DuelState {
  const B = currentTarget(s)!;
  const [secs, rng] = nextInt(s.rng, EXCHANGE_SECONDS.min, EXCHANGE_SECONDS.max);
  const u = sustainDefense(s.a);
  const a = { ...u.f, meters: { ...u.f.meters, p: u.f.meters.p + EXERTION_PER_EXCHANGE * 0.5 } };
  const rec: ExchangeRecord = {
    n: s.exchange + 1,
    kind: 'buildUp',
    targetId: B.id,
    rollA: null,
    rollB: null,
    margin: 0,
    advBefore: s.advantage,
    advAfter: s.advantage,
    striker: null,
    hit: null,
    maneuver: null,
    effA: fighterEffectiveLevel(s.a),
    effB: fighterEffectiveLevel(B),
    seconds: extras.duringForce === true ? 0 : secs,
    notes: [...notes, `${s.a.name} holds the bubble trap around ${B.name}`, ...u.notes],
    surprise: false,
    duringForce: true,
    ...(extras.step !== undefined ? { step: extras.step } : {}),
  };
  return settleEnd({ ...s, a, rng, exchange: s.exchange + 1, seconds: s.seconds + rec.seconds, surprise: null, spentNow: null, log: [...s.log, rec] });
}

/** Resolves one exchange between A and the current target (rolls §3-5). `day` stamps new wounds. */
export interface ExchangeExtras {
  /** Extra modifiers on A's roll (sequence chain bonuses). */
  a?: readonly Modifier[];
  /** Extra defense for the target (sequence adaptation). */
  bDefense?: readonly Modifier[];
  step?: number;
  /**
   * A sequence strike step against a minion (D-191): a strike roll, not a build-up contest, unless the opponent holds the
   * strike. A miss by more than a tie gives the minion the build-up step for that margin.
   */
  forceStrike?: boolean;
  /**
   * The opponents act while the player uses the Force (Jared, after combat pass 1; D-204): the player only defends (no
   * strike, no cut-down, the track never moves toward the player), and the exchange takes no time of its own (the Force
   * action's seconds cover it).
   */
  duringForce?: boolean;
  /**
   * The player's redirect action (m9-fix-deflect): A sends the shooter's bolts back with the main form against the shooter's
   * Blaster roll. Needs A's saber and a blaster shooter as the target; otherwise the exchange resolves as a plain one.
   */
  redirect?: boolean;
  /**
   * The player's defend action (m9-fix-parry; rolls §3, combat.config DEFEND): the opponent's strike against A's defence,
   * whatever the track. Ignored on a surprise exchange and while the player uses the Force.
   */
  defend?: boolean;
  /** The player's movement this exchange (m9-distances, D-721): advance, retreat or hold, by foot, Force Speed or Force Jump. Absent = auto. */
  move?: PlayerMove;
  /**
   * No NPC Force action this exchange (m9-npc-force): one takes two records (the action, then the exchange its user only defends), so a run
   * with one exchange of its budget left, or the exchange before the safety cap, stays a blade exchange.
   */
  noNpcForce?: boolean;
}

/**
 * One exchange (resolveExchangeInner), then the whipcords it used up (m9-mandalorian-kit 4): a fighter bound going into this exchange spent
 * it cutting or working free, and is free after it, whatever kind of exchange it was.
 */
export function resolveExchange(initial: DuelState, ctx: DuelContext, day: number, extras: ExchangeExtras = {}): DuelState {
  const out = carrySideTrack(initial, resolveExchangeInner(initial, ctx, day, extras));
  const was = new Set([initial.a, ...initial.opponents].filter((f) => f.bound).map((f) => f.id));
  if (!was.size || out === initial) return out;
  const free = (f: Fighter): Fighter => (was.has(f.id) && f.bound ? (({ bound: _b, ...rest }) => rest)(f) : f);
  return { ...out, a: free(out.a), opponents: out.opponents.map(free) };
}

function resolveExchangeInner(initial: DuelState, ctx: DuelContext, day: number, extras: ExchangeExtras = {}): DuelState {
  if (initial.end) return initial;
  let s = initial;
  const targetNow = currentTarget(s);
  if (!targetNow) return barEnd({ ...s, end: { winner: 'A', reason: 'allOut' } });
  const notes: string[] = [];
  const defenseEvents: DefenseEvent[] = [];
  // The bubble trap (D-716): the sealed foe pounds its wall (a shooter's bolt rebounds into it; Force Breach may tear it open).
  {
    const t = trapTick(s, ctx, day);
    s = t.s;
    notes.push(...t.notes);
    if (t.onlyTrapped) return trappedExchange(s, notes, extras);
  }
  // A choke or lightning held on a non-Force fighter (m9-sith-vs-mundane 2b): the held exchange is the whole exchange (partners attack the
  // user, the victim tries to break it, then the harm); a hold let go or ended before it leaves the exchange to run as usual.
  {
    const t = holdTick(s, ctx, day);
    if (t) {
      s = t.s;
      notes.push(...t.notes);
      if (t.acted) return withNotes(s, notes);
    }
  }
  // Movement (m9-distances, D-721): the player's move, then each opponent's; slips on slippery ground.
  const chosenId = currentTarget(s)?.id ?? null;
  const mv = movementPhase(s, ctx, day, extras);
  s = mv.s;
  notes.push(...mv.notes);
  // The exchange is fought with a foe within reach either way: the target, else the nearest who can fight (a shooter in range while the
  // player closes on a far target); with nobody in reach, a closing exchange with no rolls.
  let foe = exchangeFoe(s, mv.freeStrikeBy);
  // NPC Force users act (m9-npc-force B, D-724; engine/npcForce.ts): the foe this exchange (else the target a Force action can reach where
  // a blade cannot) picks a blade exchange, a Force action or a move; an NPC on the player's side (a hold) does the same. A Force action is
  // its own record; the fighter who used it only defends in the exchange below. Never in a spar, nor at a free strike.
  let bForce = false;
  let aForce = false;
  const npcActorId = foe?.id ?? currentTarget(s)?.id ?? null;
  if (!mv.freeStrikeBy && !extras.noNpcForce && s.exchange + 2 <= FIGHT_SAFETY_CAP.exchanges) {
    const t = npcExchangeTurn(s, ctx, day, npcActorId, extras.duringForce === true);
    if (t) {
      s = t.s;
      notes.push(...t.notes);
      bForce = t.bForce;
      aForce = t.aForce;
      if (s.end) return withNotes(s, notes);
      foe = exchangeFoe(s, null);
    }
  }
  // A non-Force NPC's tools against a Force-user player (m9-overnight-followup 3): the gambit or an area weapon is the exchange.
  if (foe && !foe.out && !bForce && !aForce && !mv.freeStrikeBy && extras.duringForce !== true && ctx.sparring === null && s.surprise === null) {
    const t = npcToolTurn(s, day, foe.id);
    if (t) {
      s = t.s;
      if (t.used) return clearKnockdowns(withNotes(s, notes));
    }
  }
  if (!foe || foe.out) return closingExchange(s, notes, extras);
  const retargeted = foe.id !== currentTarget(s)?.id;
  if (retargeted) s = { ...s, target: s.opponents.findIndex((o) => o.id === foe.id) };
  // Start of exchange: Force insight for either side.
  for (const side of ['A', 'B'] as const) {
    const f = side === 'A' ? s.a : currentTarget(s)!;
    const o = side === 'A' ? currentTarget(s)! : s.a;
    const r = insightCheck(s, side, f, o, ctx);
    s = r.s;
    if (r.note) notes.push(r.note);
  }
  if (PRECOG_TRIAL.enabled) s = precogTrialUpkeep(s, ctx);
  const A = s.a;
  const B = currentTarget(s)!;
  const nEngaged = engaged(s).length;
  // Reach (D-721): the player's weapon on this foe, and the foe's on the player (a free strike as the player backs out of blade reach).
  const freeStrike = mv.freeStrikeBy === B.id;
  const aCan = playerReaches(A, B);
  const bCan = freeStrike || reachesPlayer(B);
  // Numbers (rolls §5 as amended by D-158 and D-741): the player's attention split by every other attacker in reach, a minion by its kind's
  // coordination, a duelist by its angle (front 1, flank 2, behind 3); rounded down, max +3. A foe sealed in the bubble trap cannot reach the
  // player (D-716); nor one out of its weapon's reach or knocked down (D-721).
  // A defender caught by surprise gets no numbers modifier for that strike (D-170): the others cannot cover them.
  const numbersOnA = s.surprise === 'A' ? 0 : splitAgainst(s, B, true);
  // Each side's read on the other's Form or style (m9-adaptation C): on its attack and defense alike.
  // The band between the two (D-721): the shooter's range term and cover (a height a foe began on is its position).
  const bxA: BandMods = { band: B.band, cover: inCover(A, true, ctx, s) };
  const bxB: BandMods = { band: B.band, cover: inCover(B, false, ctx, s) };
  const baseA = withRead(sideMods(A, B, ctx, 0, nEngaged, bxA), readModifier(A, B));
  const baseB = withRead(sideMods(B, A, ctx, numbersOnA, 1, bxB), readModifier(B, A));
  // The redirect action (m9-fix-deflect): the form's redirect modifier on top of its vs-blaster matchup.
  const redirecting = extras.redirect === true && extras.duringForce !== true && hasSaber(A) && !A.saberLost && BLASTER_WEAPONS.includes(B.weapon);
  const redirectMod = redirecting && A.form ? (REDIRECT.formMod[A.form] ?? 0) : 0;
  const aExtra: Modifier[] = [...(extras.a ?? []), ...(redirectMod ? [{ source: `${A.form} redirect`, value: redirectMod }] : [])];
  const modsA: Mods = { attack: [...baseA.attack, ...aExtra], defense: baseA.defense };
  const modsB: Mods = { attack: baseB.attack, defense: [...baseB.defense, ...(extras.bDefense ?? [])] };
  const effA = fighterEffectiveLevel(A);
  const effB = fighterEffectiveLevel(B);
  const termsA = fighterLevelTerms(A);
  const termsB = fighterLevelTerms(B);
  const strainBefore = strainOf(A);
  const advBefore = s.advantage;
  const surprise = s.surprise !== null;
  // Holding a raised barrier or bubble (or a foe in the bubble trap, D-716): the player defends and does not attack, and time runs.
  const holdingShield = extras.duringForce !== true && !!A.defense?.shield;
  // Knocked down by an NPC's strong Push (m9-npc-force B), or an NPC on the player's side that used the Force this exchange: defends only.
  // Bound by a whipcord (m9-mandalorian-kit 4): no attack this exchange, and a penalty to defend.
  const aBound = !!A.bound && !aForce;
  const bBound = !!B.bound && !(bForce && B.id === npcActorId);
  const bindMod = { source: 'arms bound by a whipcord', value: WHIPCORD.bindDefence };
  const defendOnly = extras.duringForce === true || holdingShield || aForce || A.knockedDown === true || aBound;
  // The foe used the Force this exchange or holds a raised shield (m9-npc-force B): it only defends; the track never moves its way.
  const bHoldingShield = B.defense?.shield?.mode === 'self';
  // Only the foe that used the Force (its Push may have left another foe nearest, who fights on as usual).
  const bDefendOnly = (bForce && B.id === npcActorId) || bHoldingShield || bBound;
  // The defend action (m9-fix-parry): the exchange is the opponent's strike against the player's defence.
  const defending = extras.defend === true && !surprise && !defendOnly && !redirecting && bCan && !bDefendOnly;
  let defendOutcome: DefendOutcome | undefined;
  // A side strikes only within its weapon's reach (D-721); a redirect sends bolts back at any band.
  const striker: SideId | null = surprise
    ? s.surprise === 'A' ? (aCan ? 'A' : null) : bCan ? 'B' : null
    : freeStrike ? 'B' : (defending || advBefore <= -STRIKE_AT) && bCan && !bDefendOnly ? 'B' : defendOnly ? null : advBefore >= STRIKE_AT && (aCan || redirecting) ? 'A' : extras.forceStrike && !redirecting && aCan ? 'A' : null;
  if (freeStrike) notes.push(`${B.name} strikes as ${A.name} backs out of blade reach (a free strike)`);
  const redirectStrike = redirecting && striker === 'A';
  let redirectOutcome: RedirectOutcome | undefined;
  // A bolt sent back into the shooter, with the shooter's own weapon (rolls §4); a stun bolt stuns its shooter (D-262).
  const sendBack = (shooter: Fighter, quality: HitQuality, m: number, r0: RngState): { f: Fighter; hit: Omit<Hit, 'by' | 'avoided'>; rng: RngState } =>
    subduingMeans(shooter) === 'stunBolt' ? { ...subdueFighter(shooter, quality, shooter.weapon, 'stunBolt'), rng: r0 } : damageFighter(shooter, quality, m, shooter.weapon, ctx, r0, day, shooter.wounds.length + 1, ctx.sparring !== null);
  const forced = striker === 'A' && !surprise && advBefore < STRIKE_AT;

  let rng = s.rng;
  let rollA: BasicRoll;
  let rollB: BasicRoll;
  let margin: number;
  const exNo = s.log.length;
  const nOpp = engaged(s).length;
  let beskarMet: 'held' | 'gaps' | null = null;
  // m9-mandalorian-kit: the blade cut through this exchange (whose), and a slug fired at a lightsaber (blocked or landed; spray).
  let bladeCut: string | null = null;
  let slugAt: 'blocked' | 'landed' | null = null;
  let sprayed = false;
  // The fire on the player when a shooter's bolt lands (D-740).
  let fire: ExchangeRecord['fire'] | undefined;
  if (striker === null) {
    [rollA, rng] = basicRoll(rng, effA, [...netMods(baseA, aExtra), ...styleMods(A, B, ctx, exNo, 'buildUp', false, nOpp), ...traitMods(A, 'buildUp', exNo, false), ...(aBound ? [bindMod] : [])], termsA);
    [rollB, rng] = basicRoll(rng, effB, [...netMods(baseB, extras.bDefense ?? []), ...styleMods(B, A, ctx, exNo, 'buildUp', false, 1), ...traitMods(B, 'buildUp', exNo, false), ...(bBound ? [bindMod] : [])], termsB);
    margin = rollA.total - rollB.total;
  } else {
    // An aimed strike costs AIMED_STRIKE.attackPenalty on the strike roll (D-171).
    const aiming = redirectStrike ? null : (striker === 'A' ? A : B).aim;
    const atk = [
      ...(striker === 'A' ? modsA.attack : modsB.attack),
      ...(aiming ? [{ source: `aimed at the ${partText(aiming)}`, value: AIMED_STRIKE.attackPenalty }] : []),
      ...(striker === 'A' ? styleMods(A, B, ctx, exNo, 'strikeBy', surprise, nOpp) : styleMods(B, A, ctx, exNo, 'strikeBy', surprise, 1)),
      ...traitMods(striker === 'A' ? A : B, 'strikeBy', exNo, surprise),
    ];
    const def = [...(striker === 'A' ? modsB.defense : modsA.defense), ...(striker === 'A' ? styleMods(B, A, ctx, exNo, 'strikeAgainst', surprise, 1) : styleMods(A, B, ctx, exNo, 'strikeAgainst', surprise, nOpp)), ...traitMods(striker === 'A' ? B : A, 'strikeAgainst', exNo, surprise)];
    // Beskar against a lightsaber (m9-overnight 4.2f): about +4 on the defence, or a precision strike at the gaps, about -2 on the strike.
    const strikerF = striker === 'A' ? A : B;
    const defenderF = striker === 'A' ? B : A;
    if (!redirectStrike && (strikerF.weapon === 'lightsaber') && defenderF.saberResistant === true) {
      if (strikerF.precision) {
        atk.push({ source: 'precision strike at the gaps in the beskar', value: BESKAR.precisionPenalty });
        beskarMet = 'gaps';
      } else {
        def.push({ source: 'beskar', value: BESKAR.defence });
        beskarMet = 'held';
      }
    }
    // Bound by a whipcord (m9-mandalorian-kit 4): the defence at a penalty.
    if ((striker === 'A' && bBound) || (striker === 'B' && aBound)) def.push(bindMod);
    // An ordinary vibroblade meeting a lightsaber's strike (m9-mandalorian-kit 3): the parry fails and the blade is cut through.
    if (!redirectStrike && saberInHand(strikerF) && ordinaryBladeInHand(defenderF)) {
      def.push({ source: `${defenderF.blade!.name} cut through by the lightsaber (the parry fails)`, value: VIBROBLADE.cutParry });
      bladeCut = defenderF.id;
    }
    // Build-up rolls use attack AND defense (net); a strike uses attack vs defense.
    if (striker === 'A') {
      [rollA, rng] = basicRoll(rng, effA, atk, termsA);
      [rollB, rng] = basicRoll(rng, effB, def, termsB);
    } else {
      [rollA, rng] = basicRoll(rng, effA, def, termsA);
      [rollB, rng] = basicRoll(rng, effB, atk, termsB);
    }
    margin = striker === 'A' ? rollA.total - rollB.total : rollB.total - rollA.total;
  }
  const [rolledSecs, r2] = nextInt(rng, EXCHANGE_SECONDS.min, EXCHANGE_SECONDS.max);
  rng = r2;
  // The Force action's own record carries the time of an exchange in which someone used the Force (D-204; NPCs too).
  const secs = extras.duringForce === true || bForce || aForce ? 0 : rolledSecs;

  let advAfter: number;
  let hit: Hit | null = null;
  let contact: { side: SideId; v: number } | null = null;
  let maneuver: { by: SideId; kind: Maneuver } | null = null;
  let aOut = A;
  let bOut = B;
  let end: DuelEnd | null = null;

  if (striker === null) {
    // Build-up exchange.
    const m = Math.abs(band(margin));
    if (m <= BUILD_UP.tieWithin) advAfter = advBefore > 0 ? advBefore - 1 : advBefore < 0 ? advBefore + 1 : 0;
    else {
      const step = BUILD_UP.steps.find(([min]) => m >= min)?.[1] ?? 0;
      advAfter = clampTrack(advBefore + (band(margin) > 0 ? step : -step));
    }
    // An opponent's natural 1 creates an opening (+2 advantage) for the other side.
    if (rollB.natural === 'nat1' && rollA.natural !== 'nat1') {
      advAfter = clampTrack(advAfter + CIRCUMSTANCE.openingAdvantage);
      notes.push(`${B.name} rolled a natural 1: opening for ${A.name}`);
    } else if (rollA.natural === 'nat1' && rollB.natural !== 'nat1') {
      advAfter = clampTrack(advAfter - CIRCUMSTANCE.openingAdvantage);
      notes.push(`${A.name} rolled a natural 1: opening for ${B.name}`);
    }
    // While using the Force the player only defends (D-204): winning the exchange holds the track, never gains.
    if (defendOnly) {
      advAfter = Math.min(advBefore, advAfter);
      notes.push(holdingShield ? `${A.name} holds the ${A.defense!.shield!.mode === 'trap' ? 'bubble trap' : A.defense!.shield!.power} and only defends` : A.knockedDown ? `${A.name} is knocked down and only defends` : aBound ? `${A.name}'s arms are bound: cutting free, only defends` : `${A.name} is using the Force and only defends`);
    }
    // The same for the foe (m9-npc-force B): using the Force or holding its shield, it only defends.
    if (bDefendOnly) {
      advAfter = Math.max(advBefore, advAfter);
      notes.push(bBound ? `${B.name}'s arms are bound: cutting free, only defends` : bHoldingShield && !(bForce && B.id === npcActorId) ? `${B.name} holds the ${B.defense!.shield!.power} and only defends` : `${B.name} is using the Force and only defends`);
    }
    // Cut-down (D-158): against a minion, a build-up margin of 6+ is already a hit, unless the minion wears
    // saber-resistant armor. Minion groups are mass, not duelists.
    if (!defendOnly && !redirecting && aCan && B.minion && !B.saberResistant && band(margin) >= CUT_DOWN_MARGIN) {
      const q = qualityOf(band(margin)) ?? 'graze';
      const d = damageFighter(B, q, band(margin), A.weapon, ctx, rng, day, B.wounds.length + 1, ctx.sparring === 'trainingSaber' || A.weapon === 'trainingSaber');
      rng = d.rng;
      bOut = d.f;
      hit = { by: 'A', ...d.hit, avoided: false };
      // Cut down only when the minion is actually out (D-194); otherwise it is wounded or grazed and fights on.
      notes.push(minionHitNote(A.name, B.name, bOut, hit, isRanged(A)));
    }
    // The redirect action in a build-up (m9-fix-deflect): the bands as above; the strike band (the cut-down margin against a
    // minion) sends a bolt back into the shooter. A duelist hit that way resets the track like a landed strike.
    if (redirecting) {
      const bm = band(margin);
      if (bm >= (B.minion ? REDIRECT.sendBackMinionMargin : REDIRECT.sendBackMargin)) {
        const d = sendBack(B, qualityOf(bm) ?? 'graze', bm, rng);
        rng = d.rng;
        bOut = d.f;
        hit = { by: 'A', ...d.hit, avoided: false, redirected: true };
        if (!B.minion) advAfter = 0;
        redirectOutcome = 'sentBack';
      } else redirectOutcome = bm >= REDIRECT_MID_WIN ? 'gainedGround' : bm > BUILD_UP.tieWithin ? 'deflectedAway' : bm >= -BUILD_UP.tieWithin ? 'held' : 'lostGround';
      notes.push(redirectNote(redirectOutcome, A.name, B.name));
    }
  } else {
    const atkF = striker === 'A' ? A : B;
    let defF = striker === 'A' ? B : A;
    const natural1 = rollA.natural === 'nat1' || rollB.natural === 'nat1';
    const pm = atkF.pendingManeuver;
    // Taking position on bad ground is harder (slippery -1 on the attempt, D-184).
    if (redirectStrike) {
      // The redirect action while holding the strike (m9-fix-deflect): the strike bands send a bolt back into the shooter.
      if (band(margin) >= STRIKE_MIN_MARGIN) {
        const d = sendBack(defF, qualityOf(band(margin))!, band(margin), rng);
        rng = d.rng;
        defF = d.f;
        hit = { by: 'A', ...d.hit, avoided: false, redirected: true };
        redirectOutcome = 'sentBack';
      } else redirectOutcome = 'recovered';
      notes.push(redirectNote(redirectOutcome, A.name, B.name));
    } else if (pm && band(margin + (pm === 'position' ? (ctx.positionAttempt ?? 0) : 0)) >= MANEUVER_MIN[pm]) {
      maneuver = { by: striker, kind: pm };
      notes.push(`${atkF.name}: ${pm}`);
    } else if (band(margin) >= STRIKE_MIN_MARGIN) {
      const quality = qualityOf(band(margin))!;
      // Precognition fails inside a Force-null bubble and against a striker outside the Force (D-192); a Teräs Käsi master's
      // anticipation is no Force power and works there too, in melee (m8-skills, D-513).
      const pc = precog(defF, surprise, rng, { force: !(ctx.forceNegated || atkF.forceTraits?.includes('forceInvisible')), meleeAttack: !isRanged(atkF) });
      rng = pc.rng;
      if (pc.used && pc.anticipation) notes.push(`${defF.name}: Teräs Käsi anticipation${pc.avoided ? '' : ' (the strike still lands)'}`);
      else if (pc.used) {
        // Under the M6 trial the cost is the per-exchange upkeep instead of a load per trigger. The flat cost goes through the backlash check (A5).
        if (!PRECOG_TRIAL.enabled) {
          const paid = chargeFlatLoad(defF, PRECOG.load, rng);
          defF = paid.f;
          rng = paid.rng;
          if (paid.note) notes.push(paid.note);
        }
        // Why the Force meter rises with no Force action (Jared, D-222; pass 2 balance row 6): said on the card.
        notes.push(precogCardNote(defF.name, pc.avoided));
      }
      // A Force barrier or bubble (D-716): raised, readied, or the reflex; never in a spar, nor inside a Force-null bubble.
      // A shooter's bolt on the player (D-740): the blade's capacity against the shots aimed at them; only a bolt past it is the reflex's.
      if (striker === 'B' && isRanged(atkF) && !pc.avoided) {
        const load = fireAtPlayer(s, ctx);
        let bolt = false;
        if (load.overflow > 0) {
          let u: number;
          [u, rng] = nextFloat(rng);
          bolt = u < overflowChance(load);
        }
        fire = { shots: load.shots, capacity: load.capacity, overflow: load.overflow, bolt };
      }
      const sh = pc.avoided ? null : strikeShield(defF, atkF, striker === 'A' ? 'B' : 'A', rng, ctx, { surprised: surprise, precogFired: pc.used && !pc.anticipation, actingWithForce: striker === 'B' && extras.duringForce === true, overflow: fire?.bolt === true, exchange: s.exchange, fromFlank: striker === 'B' && (atkF.flank === true || atkF.rear === true) });
      if (sh) {
        rng = sh.rng;
        defF = sh.f;
        if (sh.event) {
          defenseEvents.push(sh.event);
          notes.push(sh.event.line);
        }
      }
      if (pc.avoided) {
        hit = { by: striker, quality, D: 0, part: 'torso', W: 0, severity: null, vitalityLost: 0, severed: false, avoided: true };
        notes.push(`${defF.name}: precognitive defense`);
      } else if (sh?.outcome === 'held') {
        hit = { by: striker, quality, D: 0, part: 'torso', W: 0, severity: null, vitalityLost: 0, severed: false, avoided: true, shielded: sh.event!.power };
        if (sh.event!.power === 'bubble' && !isRanged(atkF)) contact = { side: striker, v: RAISED.bubbleContactVitality };
      } else if (ctx.sparring === 'controlled' && !(band(margin) >= CONTROLLED_ACCIDENT.minMargin && natural1)) {
        hit = { by: striker, quality, D: 0, part: 'torso', W: 0, severity: null, vitalityLost: 0, severed: false, avoided: false, point: true };
        end = { winner: striker, reason: 'point' };
      } else {
        const accident = ctx.sparring === 'controlled';
        // Torn through a barrier (D-716): the strike lands about half, one quality step lower.
        const torn = sh?.outcome === 'tornThrough';
        const q = accident ? CONTROLLED_ACCIDENT.quality : torn ? STEP_DOWN[quality] : quality;
        const strikeMargin = torn ? Math.min(band(margin), qualityMin(q)) : band(margin);
        if (accident) notes.push('accident: a controlled strike lands for real');
        const vitalityOnly = ctx.sparring === 'trainingSaber' || atkF.weapon === 'trainingSaber';
        const woundSeq = defF.wounds.length + 1;
        // A capturing fighter subdues (D-262): Vitality only, no location, no wound.
        const means = accident ? null : subduingMeans(atkF);
        if (means) {
          const d = subdueFighter(defF, q, atkF.weapon, means);
          defF = d.f;
          hit = { by: striker, ...d.hit, avoided: false };
        } else {
          // An accident lands as a graze: the lowest strike margin.
          const d = damageFighter(defF, q, accident ? STRIKE_MIN_MARGIN : strikeMargin, atkF.weapon, ctx, rng, day, woundSeq, vitalityOnly, accident ? null : (atkF.aim ?? null), accident ? null : (atkF.intent ?? null));
          rng = d.rng;
          defF = d.f;
          hit = { by: striker, ...d.hit, avoided: false };
          // A training-saber hit can leave a minor injury, likelier when the struck fighter is strained (m9-tune2 addendum 2).
          if (vitalityOnly && !accident && ctx.sparring !== null) {
            const sp = sparInjury(defF, rng, day, woundSeq);
            rng = sp.rng;
            if (sp.wound) {
              defF = { ...defF, wounds: [...defF.wounds, sp.wound] };
              hit = { ...hit, W: sp.wound.W, severity: 'minor' };
              notes.push(`${defF.name}: ${sp.wound.source.replace(/^sparring: /, '')} (a minor injury from the spar)`);
            }
          }
        }
      }
    } else if (BLASTER_WEAPONS.includes(atkF.weapon) && hasSaber(defF) && -band(margin) >= DEFLECT_REDIRECT_MARGIN && (defF.form === 'soresu' || defF.form === 'shien')) {
      // A deflected bolt sent back at the shooter (rolls §4): graze at 8-11, solid at 12+.
      const quality: HitQuality = -band(margin) >= 12 ? 'solid' : 'graze';
      const shooter = atkF;
      // A stun bolt sent back stuns its shooter (D-262).
      const stunning = subduingMeans(shooter) === 'stunBolt';
      const d = stunning ? { ...subdueFighter(shooter, quality, shooter.weapon, 'stunBolt'), rng } : damageFighter(shooter, quality, -band(margin), shooter.weapon, ctx, rng, day, shooter.wounds.length + 1, false);
      rng = d.rng;
      hit = { by: other(striker), ...d.hit, avoided: false, redirected: true };
      if (striker === 'A') aOut = d.f;
      else bOut = d.f;
      notes.push(`${defF.name} redirects the bolt`);
    }
    // The defend action (m9-fix-parry): a blow parried by the strike band of the player's own margin is a riposte, landing by
    // the strike quality bands (against a blaster shooter, the bolt sent back); the opponent may still avoid it by precognition.
    if (defending && !hit && !maneuver && (aCan || (BLASTER_WEAPONS.includes(B.weapon) && hasSaber(A) && !A.saberLost)) && -band(margin) >= (B.minion ? DEFEND.riposteMinionMargin : DEFEND.riposteMargin)) {
      const pm = -band(margin);
      const quality = qualityOf(pm) ?? 'graze';
      const pc = precog(bOut, false, rng, { force: !(ctx.forceNegated || A.forceTraits?.includes('forceInvisible')), meleeAttack: !isRanged(A) });
      rng = pc.rng;
      if (pc.used && pc.anticipation) notes.push(`${B.name}: Teräs Käsi anticipation${pc.avoided ? '' : ' (the riposte still lands)'}`);
      else if (pc.used) {
        if (!PRECOG_TRIAL.enabled) {
          const paid = chargeFlatLoad(bOut, PRECOG.load, rng);
          bOut = paid.f;
          rng = paid.rng;
          if (paid.note) notes.push(paid.note);
        }
        notes.push(precogCardNote(B.name, pc.avoided));
      }
      const rsh = pc.avoided ? null : strikeShield(bOut, A, 'B', rng, ctx, { surprised: false, precogFired: pc.used && !pc.anticipation, actingWithForce: false, overflow: false, exchange: s.exchange });
      if (rsh) {
        rng = rsh.rng;
        bOut = rsh.f;
        if (rsh.event) {
          defenseEvents.push(rsh.event);
          notes.push(rsh.event.line);
        }
      }
      if (pc.avoided) {
        hit = { by: 'A', quality, D: 0, part: 'torso', W: 0, severity: null, vitalityLost: 0, severed: false, avoided: true };
        notes.push(`${B.name}: precognitive defense`);
      } else if (rsh?.outcome === 'held') {
        hit = { by: 'A', quality, D: 0, part: 'torso', W: 0, severity: null, vitalityLost: 0, severed: false, avoided: true, shielded: rsh.event!.power };
        if (rsh.event!.power === 'bubble' && !isRanged(A)) contact = { side: 'A', v: RAISED.bubbleContactVitality };
      } else if (ctx.sparring === 'controlled') {
        hit = { by: 'A', quality, D: 0, part: 'torso', W: 0, severity: null, vitalityLost: 0, severed: false, avoided: false, point: true };
        end = { winner: 'A', reason: 'point' };
      } else if (BLASTER_WEAPONS.includes(B.weapon) && hasSaber(A) && !A.saberLost) {
        const d = sendBack(bOut, quality, pm, rng);
        rng = d.rng;
        bOut = d.f;
        hit = { by: 'A', ...d.hit, avoided: false, redirected: true };
      } else {
        const d = damageFighter(bOut, quality, pm, A.weapon, ctx, rng, day, bOut.wounds.length + 1, ctx.sparring === 'trainingSaber' || A.weapon === 'trainingSaber');
        rng = d.rng;
        bOut = d.f;
        hit = { by: 'A', ...d.hit, avoided: false };
      }
    }
    if (striker === 'A') bOut = defF;
    else aOut = defF;
    // A blade or a blow on a bubble stings the striker a little (D-716): Vitality only, no wound.
    if (contact) {
      if (contact.side === 'A') aOut = { ...aOut, vitality: Math.max(0, aOut.vitality - contact.v) };
      else bOut = { ...bOut, vitality: Math.max(0, bOut.vitality - contact.v) };
      notes.push(`${contact.side === 'A' ? A.name : B.name} strikes the bubble and is stung (-${contact.v} Vitality)`);
    }
    // A landed hit or maneuver resets the track; a knockdown starts the next at +2 for the striker; a strike that
    // misses or is blocked keeps the pressure, one step toward 0 (D-156).
    const missed = !maneuver && (!hit || hit.avoided);
    if (maneuver?.kind === 'knockdown') advAfter = striker === 'A' ? MANEUVER_EFFECT.knockdownAdvantage : -MANEUVER_EFFECT.knockdownAdvantage;
    else if (missed && forced && -band(margin) > BUILD_UP.tieWithin) advAfter = clampTrack(advBefore - Math.min(FORCED_MISS_MAX_LOSS, BUILD_UP.steps.find(([min]) => -band(margin) >= min)?.[1] ?? 1));
    else if (missed) advAfter = advBefore - Math.sign(advBefore) * Math.min(Math.abs(advBefore), MISSED_STRIKE_STEP);
    else advAfter = 0;
    if (defending) {
      // The defend action's track (m9-fix-parry): a landed blow (or a maneuver) as above; a riposte resets it like a landed
      // strike (a minion keeps the build-up step); a parried blow moves it by the build-up bands on the player's margin, and
      // never below the missed-strike recovery when the opponent held the strike.
      const pm = -band(margin);
      const buildStep = BUILD_UP.steps.find(([min]) => Math.abs(pm) >= min)?.[1] ?? 0;
      if (maneuver || (hit && hit.by === 'B' && !hit.avoided)) defendOutcome = 'blowLanded';
      else if (hit && hit.by === 'A' && !hit.avoided) {
        defendOutcome = 'riposte';
        advAfter = B.minion ? clampTrack(advBefore + buildStep) : 0;
      } else {
        const escaped = hit?.by === 'B' && hit.avoided;
        const tie = escaped || Math.abs(pm) <= BUILD_UP.tieWithin;
        let t = tie ? advBefore - Math.sign(advBefore) : clampTrack(advBefore + Math.sign(pm) * buildStep);
        if (advBefore <= -STRIKE_AT) t = Math.max(t, Math.min(0, advBefore + MISSED_STRIKE_STEP));
        advAfter = t;
        defendOutcome = tie ? 'held' : pm < 0 ? (t < advBefore ? 'pressedBack' : 'held') : pm >= REDIRECT_MID_WIN ? 'opening' : 'parried';
      }
      notes.push(defendNote(defendOutcome, A.name, B.name));
    }
    if (maneuver?.kind === 'position') {
      // Positions belong to a band (D-721): with heights or doorways in the place, the player takes one only within reach (engaged or
      // close); a place with none keeps the old footing advantage.
      const far = striker === 'A' && ctx.bandTerrain && !positionAt(ctx.bandTerrain, 'engaged') && !positionAt(ctx.bandTerrain, 'close') && Object.values(ctx.bandTerrain).some((ids) => (ids ?? []).some((id) => TERRAIN_BY_ID.get(id)?.position));
      if (far) notes.push(`${A.name} finds no position within reach to take: the heights here are farther off`);
      else if (striker === 'A') aOut = { ...aOut, position: Math.max(aOut.position, MANEUVER_EFFECT.positionBonus) as 0 | 1 | 2 };
      else bOut = { ...bOut, position: Math.max(bOut.position, MANEUVER_EFFECT.positionBonus) as 0 | 1 | 2 };
    }
    if (maneuver?.kind === 'disarm') {
      if (striker === 'A') bOut = { ...bOut, disarmedFor: 2 };
      else aOut = { ...aOut, disarmedFor: 2 };
    }
    if (maneuver) {
      if (striker === 'A') aOut = { ...aOut, pendingManeuver: null };
      else bOut = { ...bOut, pendingManeuver: null };
    }
    // The aim is spent on this strike (D-171); a redirect is not that strike.
    if (striker === 'A' && aOut.aim && !redirectStrike) aOut = { ...aOut, aim: null };
    else if (striker === 'B' && bOut.aim) bOut = { ...bOut, aim: null };
    // An ordinary vibroblade's strike parried by a lightsaber is cut through too (m9-mandalorian-kit 3).
    if (!bladeCut && !redirectStrike && missed && ordinaryBladeInHand(atkF) && saberInHand(striker === 'A' ? B : A)) bladeCut = atkF.id;
    if (bladeCut) {
      if (bladeCut === A.id) aOut = loseBlade(aOut);
      else bOut = loseBlade(bOut);
      notes.push(`${bladeCut === A.id ? A.name : B.name}'s ${(bladeCut === A.id ? A : B).blade!.name} is cut through by the lightsaber: lost, back to the ${bladeCut === A.id ? aOut.weapon : bOut.weapon}`.replace(/blasterPistol|blasterRifle/, 'blaster').replace(/slugPistol|slugRifle|scatterGun/, 'slugthrower'));
    }
    // A slug at a lightsaber (m9-mandalorian-kit 5): blocked by the blade (no strike margin), or landed. A blocked one may spray at close range.
    if (!redirectStrike && firesSlugs(atkF) && hasSaber(striker === 'A' ? B : A)) {
      slugAt = band(margin) >= STRIKE_MIN_MARGIN ? 'landed' : 'blocked';
      const dSide = striker === 'A' ? 'B' : 'A';
      const defNow = dSide === 'A' ? aOut : bOut;
      if (slugAt === 'blocked' && saberInHand(defNow) && !defNow.out) {
        const sp = moltenSpray(defNow, B.band, rng, day);
        rng = sp.rng;
        if (sp.sprayed) {
          sprayed = true;
          if (dSide === 'A') aOut = sp.f;
          else bOut = sp.f;
          if (sp.note) notes.push(sp.note);
        }
      }
    }
  }

  // Exertion for both (rolls §3), by the form's stamina multiplier (D-147).
  const exert = (f: Fighter): Fighter => ({
    ...f,
    meters: { ...f.meters, p: f.meters.p + EXERTION_PER_EXCHANGE * (f.form ? FORM_STAMINA[f.form] ?? 1 : 1) * (f.pushing ? PUSH_THROUGH.strainMult : 1) },
    disarmedFor: Math.max(0, f.disarmedFor - (f.disarmedFor > 0 && maneuver?.kind !== 'disarm' ? 1 : 0)),
    ...(f.spentPenalty ? { spentPenalty: { ...f.spentPenalty, left: Math.max(0, f.spentPenalty.left - 1) } } : {}),
  });
  aOut = exert(aOut);
  bOut = exert(bOut);
  // A raised shield's (or the aura's) upkeep this exchange (D-716): held past the Force limit it drops.
  for (const side of ['A', 'B'] as const) {
    const u = sustainDefense(side === 'A' ? aOut : bOut);
    if (side === 'A') aOut = u.f;
    else bOut = u.f;
    notes.push(...u.notes);
  }

  // Group fights (m9-padawan-solo part 3, D-741): every other duelist in reach fights the player at once, on its own track. Real fights only;
  // none in a surprise exchange; the foe that used the Force this exchange only defends.
  let sideAdvNext: Record<string, number> | undefined = s.sideAdv ? { ...s.sideAdv } : undefined;
  const sideRecs: NonNullable<ExchangeRecord['side']> = [];
  if (ctx.sparring === null && !surprise && !aOut.out) {
    const sp = sidePressure({ s, a: aOut, targetId: B.id, skip: bForce ? npcActorId : null, ctx, day, rng, notes, defenseEvents });
    aOut = sp.a;
    rng = sp.rng;
    sideAdvNext = sp.sideAdv;
    sideRecs.push(...sp.recs);
  }
  const spentNow: SideId | null = A.vitality > 0 && aOut.vitality <= 0 ? 'A' : B.vitality > 0 && bOut.vitality <= 0 ? 'B' : null;
  // End conditions.
  // Down at 0 Vitality (m9-overnight 2B4; playtest 9b: "Fable Test | 0 / 73 | fighting" at exchange 120, the fight ending two exchanges
  // later): every fighter is out of the fight once Spent, as minions already were; a player whose capturer can take them is captured instead.
  const capturable = ctx.sparring === null && capturedNow(withSide({ ...s, a: aOut, rng }, 'B', bOut));
  const status = (f: Fighter, side: SideId): 'dead' | 'dying' | 'allOut' | 'incapacitated' | 'exhausted' | 'spent' | null =>
    f.dead ? 'dead' : isDying(f.wounds) ? 'dying' : f.out ? 'allOut' : isIncapacitated(f.wounds) || cannotDuel(f) ? 'incapacitated' : collapsedFromExhaustion(f) ? 'exhausted' : f.vitality <= 0 && !(side === 'A' && capturable) ? 'spent' : null;
  // Past the physical hard limit (D-208): the fighter collapses and is out, a minion as much as a duelist.
  for (const [f, was] of [[aOut, A], [bOut, B]] as const) {
    if (collapsedFromExhaustion(f) && !collapsedFromExhaustion(was)) notes.push(`${f.name} collapses from exhaustion (physical ${f.meters.p.toFixed(1)} / ${f.caps.p.toFixed(1)}, past the hard limit of ${PHYSICAL_COLLAPSE.hardLimit}x): out of the fight`);
  }
  // A leg or the weapon arm lost in this exchange (D-198): the fighter is out of the weapon fight.
  for (const [f, was] of [[aOut, A], [bOut, B]] as const) {
    const why = cannotDuel(f);
    if (why && !cannotDuel(was)) notes.push(why === 'leg' ? `${f.name} has lost a leg and cannot stand: out of the fight` : `${f.name} has lost the weapon arm: out of the fight`);
    // Came into the fight unable to (D-245; pass 4: out after one exchange with no line saying why).
    else if (why && !was.out) notes.push(why === 'leg' ? `${f.name} ${cannotStandText(f)}: out of the fight` : `${f.name} has no weapon arm: out of the fight`);
    else if (!f.minion && weaponArmState(f) === 'offHand' && weaponArmState(was) !== 'offHand') notes.push(`${f.name} switches the weapon to the off hand (-${Math.round(WOUND_FIGHTING.offHandPenalty * 100)}%)`);
  }
  if (!end && ctx.sparring === 'trainingSaber') {
    if (aOut.vitality <= 0) end = { winner: 'B', reason: 'spent' };
    else if (bOut.vitality <= 0) end = { winner: 'A', reason: 'spent' };
  }
  if (!end) {
    const ra = status(aOut, 'A');
    if (ra === 'spent') notes.push(`${A.name} is Spent (Vitality 0): down, out of the fight`);
    if (ra) {
      aOut = { ...aOut, out: true };
      end = { winner: 'B', reason: ra === 'allOut' ? 'incapacitated' : ra };
    }
  }
  // An NPC saber user that saw beskar hold switches to precision strikes at the gaps (m9-overnight 4.2f).
  if (striker === 'B' && beskarMet === 'held' && !bOut.precision && !(hit && !hit.avoided && hit.severity)) {
    bOut = { ...bOut, precision: true };
    notes.push(`${B.name} has seen the beskar hold: strikes at the gaps from now on`);
  }
  const { sideAdv: _wasSide, ...sNoSide } = s;
  let next: DuelState = { ...sNoSide, a: aOut, rng, ...(sideAdvNext && Object.keys(sideAdvNext).length ? { sideAdv: sideAdvNext } : {}) };
  next = withSide(next, 'B', bOut);
  if (!end) {
    const rb = status(bOut, 'B');
    if (rb === 'spent' && !bOut.minion) notes.push(`${B.name} is Spent (Vitality 0): down`);
    if (rb) {
      next = withSide(next, 'B', { ...bOut, out: true });
      if (engaged(next).length === 0) end = { winner: 'A', reason: allDownReason(next, rb === 'allOut' || bOut.minion ? 'allOut' : rb) };
      else {
        notes.push(`${bOut.name} is out of the fight`);
        advAfter = 0;
      }
    }
  }
  // Spent against a capturing opponent (D-262): subdued and taken.
  if (!end && ctx.sparring === null && capturedNow(next)) {
    next = { ...next, a: { ...next.a, out: true } };
    end = { winner: 'B', reason: 'captured' };
    notes.push(`${A.name} is Spent and subdued: taken captive`);
  }

  // Tactical withdrawal (Jared, D-263, D-268): a losing Sith duelist breaks off and escapes with its archetype's chance,
  // apart from panic morale. Losing: a severe or worse wound or a sever this exchange, Spent this exchange, or the track
  // swinging to TACTICAL_WITHDRAWAL.trackAt against it with Vitality at or below vitalityAtMost. One check per exchange
  // with a trigger, at most maxChecks a fight; an unwounded Sith above vitalityAtMost never withdraws (pass 5: 40 of 58
  // won duels ended this way, most with the Sith unhurt). Real fights only; the dice continue the duel's stream.
  if (!end && ctx.sparring === null && TACTICAL_WITHDRAWAL.enabled) {
    const after = next.opponents.find((o) => o.id === B.id)!;
    const checksLeft = (after.withdrawChecks ?? 0) < TACTICAL_WITHDRAWAL.maxChecks;
    const low = after.vitality <= TACTICAL_WITHDRAWAL.vitalityAtMost * after.maxVitality;
    // The player nearly beaten (D-268 amended): Spent, Dying or at or below pressWhenFoeAtMost: the Sith presses instead.
    const foe = next.a;
    const foeNearlyBeaten = foe.vitality <= 0 || isDying(foe.wounds) || foe.vitality <= TACTICAL_WITHDRAWAL.pressWhenFoeAtMost * foe.maxVitality;
    if (!after.out && !after.dead && (after.withdraw ?? 0) > 0 && checksLeft && !foeNearlyBeaten && (after.wounds.length > 0 || low)) {
      const fresh = after.wounds.slice(B.wounds.length);
      const swung = advAfter >= TACTICAL_WITHDRAWAL.trackAt && advBefore < TACTICAL_WITHDRAWAL.trackAt;
      const losing = fresh.some((w) => w.severed || atLeast(w.severity, 'severe')) || spentNow === 'B' || (swung && low);
      if (losing) {
        const [u, r] = nextFloat(next.rng);
        const checked = { ...after, withdrawChecks: (after.withdrawChecks ?? 0) + 1 };
        next = withSide({ ...next, rng: r }, 'B', checked);
        if (u < after.withdraw!) {
          next = withSide(next, 'B', { ...checked, out: true, yielded: 'withdrew' });
          notes.push(`${after.name} withdraws: breaks off the fight and escapes, out of the fight`);
          advAfter = 0;
          if (engaged(next).length === 0) end = { winner: 'A', reason: 'yielded' };
        }
      }
    }
  }

  // Morale (Jared, D-256): an NPC opponent checks when it takes a severe or worse wound or is Spent this exchange, and
  // every standing one checks when this exchange puts half or more of its side out. A break ends that fighter's part:
  // it surrenders or flees. Real fights only; the dice continue the duel's stream.
  if (!end && ctx.sparring === null && MORALE.enabled) {
    const side = (d: DuelState): Fighter[] => d.opponents.filter((o) => !o.engagedElsewhere);
    const outShare = (d: DuelState): number => side(d).filter((o) => o.out).length / Math.max(1, side(d).length);
    const after = next.opponents.find((o) => o.id === B.id)!;
    const checks = new Set<string>();
    if (!after.out) {
      const fresh = after.wounds.slice(B.wounds.length);
      if (fresh.some((w) => w.severed || atLeast(w.severity, 'severe')) || spentNow === 'B') checks.add(B.id);
    }
    if (side(next).length > 1 && outShare(s) < MORALE.losingBadlyShare && outShare(next) >= MORALE.losingBadlyShare) for (const o of side(next)) if (!o.out) checks.add(o.id);
    let r = next.rng;
    let ops = next.opponents;
    for (const id of checks) {
      const f = ops.find((o) => o.id === id)!;
      const p = f.morale;
      if (!p || f.dead || f.out || f.aboveBar) continue;
      const chance = MORALE.breakChance[p.group];
      if (chance <= 0) continue;
      let u: number;
      [u, r] = nextFloat(r);
      if (u >= chance) continue;
      let v: number;
      [v, r] = nextFloat(r);
      const yielded = v < p.surrender ? ('surrendered' as const) : ('fled' as const);
      ops = ops.map((o) => (o.id === id ? { ...o, out: true, yielded } : o));
      notes.push(yielded === 'surrendered' ? `${f.name}'s morale breaks: surrenders, out of the fight` : `${f.name}'s morale breaks: disengages and flees, out of the fight`);
      if (id === B.id) advAfter = 0;
    }
    next = { ...next, opponents: ops, rng: r };
    if (checks.size && engaged(next).length === 0) end = { winner: 'A', reason: 'yielded' };
  }

  // The safety cap (D-208): a real fight still undecided after FIGHT_SAFETY_CAP exchanges ends as an exhausted
  // stalemate, both sides Spent. Sparring sessions have their own budget (D-168).
  if (!end && ctx.sparring === null && s.exchange + 1 >= FIGHT_SAFETY_CAP.exchanges) {
    end = { winner: null, reason: 'stalemate' };
    next = { ...next, a: { ...next.a, vitality: 0 }, opponents: next.opponents.map((o) => (o.out || o.engagedElsewhere ? o : { ...o, vitality: 0 })) };
    notes.push(`no outcome after ${FIGHT_SAFETY_CAP.exchanges} exchanges: an exhausted stalemate, both sides Spent`);
  }

  // The exchange faced (m9-adaptation C): each side's read on the other's current style grows; the other styles fade.
  {
    const bNow = next.opponents.find((o) => o.id === B.id);
    if (bNow && reads(A, B)) next = withSide({ ...next, a: growRead(next.a, B) }, 'B', growRead(bNow, A));
  }
  if (next.opponents.some((o) => o.id === B.id && o.aboveBar && o.out && o.yielded === 'withdrew') && !notes.some((n) => n.includes('withdraws:'))) notes.push(`${B.name} breaks off and gets away: the player cannot beat them, out of the fight`);
  // Kinetic rounds (m9-mandalorian-kit 5): bolts deflected back are seen; whoever carries a slugthrower switches to it.
  if (hit?.redirected) {
    if (hit.by === 'A') {
      const ops = next.opponents.map((o) => (o.kinetic && !o.out ? switchToKinetic(o) : o));
      for (const o of ops) if (o !== next.opponents.find((x) => x.id === o.id)) notes.push(`${o.name} has seen the bolts sent back: switches to a slugthrower`);
      next = { ...next, opponents: ops };
    } else if (next.a.kinetic && !next.a.out) {
      next = { ...next, a: switchToKinetic(next.a) };
      notes.push(`${A.name} has seen the bolts sent back: switches to a slugthrower`);
    }
  }
  // Out of reach (D-721): a side presses forward but cannot strike from there; the track holds it at the strike until it reaches.
  const reachCap = !aCan && !redirecting && advAfter > STRIKE_AT;
  if (!aCan && !redirecting) advAfter = Math.min(advAfter, STRIKE_AT);
  if (!bCan) advAfter = Math.max(advAfter, -STRIKE_AT);
  // A knock-down lasts one exchange: the foe has lost its attack (D-721).
  next = clearKnockdowns(next);
  const rec: ExchangeRecord = {
    n: s.exchange + 1,
    kind: striker === null ? 'buildUp' : 'strike',
    targetId: B.id,
    rollA,
    rollB,
    margin,
    advBefore,
    advAfter,
    striker,
    hit,
    maneuver,
    effA,
    effB,
    restA: fighterEffectiveLevel(A, true),
    restB: fighterEffectiveLevel(B, true),
    dieA: rollA.d20,
    strainA: strainBefore,
    ...(A.pushing ? { pushA: true } : {}),
    seconds: secs,
    notes,
    surprise,
    ...(extras.step !== undefined ? { step: extras.step } : {}),
    ...(beskarMet ? { beskar: beskarMet } : {}),
    ...(bladeCut ? { bladeLost: bladeCut } : {}),
    ...(slugAt ? { slug: slugAt } : {}),
    ...(sprayed ? { sprayed } : {}),
    ...(defendOnly ? { duringForce: true } : {}),
    ...(reachCap ? { reachCap: true } : {}),
    ...(redirectOutcome ? { redirect: redirectOutcome } : {}),
    ...(defendOutcome ? { defend: defendOutcome } : {}),
    ...(defenseEvents.length ? { defense: defenseEvents } : {}),
    ...(fire ? { fire } : {}),
    ...(sideRecs.length ? { side: sideRecs } : {}),
    ...(B.band ? { band: B.band } : {}),
    ...npcLoadSnapshot(next),
  };
  return barEnd({
    ...next,
    advantage: advAfter,
    exchange: s.exchange + 1,
    seconds: s.seconds + secs,
    surprise: null,
    spentNow,
    end,
    log: [...s.log, rec],
    target: retargeted && chosenId && next.opponents.some((o) => o.id === chosenId && !o.out && !o.engagedElsewhere) ? next.opponents.findIndex((o) => o.id === chosenId) : Math.max(0, next.opponents.findIndex((o) => o.id === (currentTarget(next)?.id ?? ''))),
  });
}

/** Notes from before an early end (an NPC's Force action that ended the fight), added to the last record. */
function withNotes(s: DuelState, notes: readonly string[]): DuelState {
  const last = s.log[s.log.length - 1];
  if (!last || !notes.length) return s;
  return { ...s, log: [...s.log.slice(0, -1), { ...last, notes: [...notes, ...last.notes] }] };
}

/** Knock-downs end with the exchange they cost (D-721). */
function clearKnockdowns(s: DuelState): DuelState {
  // The player knocked down by an NPC's strong Push (m9-npc-force B) loses one exchange's attack the same way.
  const a = s.a.knockedDown ? (({ knockedDown: _k, ...rest }) => rest)(s.a) : s.a;
  if (!s.opponents.some((o) => o.knockedDown)) return a === s.a ? s : { ...s, a };
  return { ...s, a, opponents: s.opponents.map((o) => (o.knockedDown ? (({ knockedDown: _k, ...rest }) => rest)(o) : o)) };
}

/** The foe this exchange is fought with (D-721): the target when either can reach the other, else the nearest who can; null = nobody. */
function exchangeFoe(s: DuelState, freeStrikeBy: string | null): Fighter | null {
  if (freeStrikeBy) return s.opponents.find((o) => o.id === freeStrikeBy) ?? currentTarget(s);
  const t = currentTarget(s);
  if (!t) return null;
  if (playerReaches(s.a, t) || reachesPlayer(t)) return t;
  const trapped = trappedId(s);
  return nearest(engaged(s).filter((o) => o.id !== trapped && (reachesPlayer(o) || playerReaches(s.a, o))));
}

/** A band's terrain that slows the step, by name ("debris"), for the note. */
const difficultName = (ctx: DuelContext): string => {
  const ids = new Set(Object.values(ctx.bandTerrain ?? {}).flatMap((x) => x ?? []));
  return [...ids].map((id) => TERRAIN_BY_ID.get(id)).filter((t) => t?.difficult).map((t) => t!.label)[0] ?? 'rough ground';
};

/**
 * The movement phase (m9-distances, D-721; engine/bands.ts moveBands): the player's move (auto, or the action's), then each opponent's.
 * A fight with no bands moves nobody. Force Speed and Jump cost their base load; a Jump onto a height within its reach takes the position;
 * a step across slippery ground rolls the tag's hazard (the existing hazard rules).
 */
function movementPhase(s: DuelState, ctx: DuelContext, day: number, extras: ExchangeExtras): { s: DuelState; notes: string[]; freeStrikeBy: string | null } {
  if (!s.opponents.some((o) => o.band !== undefined)) return { s, notes: [], freeStrikeBy: null };
  // While using the Force or holding a raised shield the player stands still.
  const move: PlayerMove = extras.duringForce === true || s.a.defense?.shield ? { kind: 'hold' } : (extras.move ?? { kind: 'auto' });
  const t = currentTarget(s);
  const r = moveBands(s.a, s.opponents, t?.id ?? null, move, ctx.bandTerrain, s.moveProgress ?? {});
  const notes: string[] = [];
  // Holding range (m9-overnight 4.2b): a non-Force fighter with the Tactics for it keeps a Force user at short or medium range and in cover:
  // each closing move from there is a Tactics roll against the Force user's fighting level; a success holds it where it was.
  let rngHold = s.rng;
  let rangeHeld = false;
  const pcTactics = s.a.tactics ?? 0;
  const pcOutside = (s.a.forceResistance ?? 0) <= 0 && s.a.forceSense < FORCE_USER_MIN_LEVEL;
  // Mandalorian doctrine (m9-mandalorian-kit 2): from close too, with no Tactics threshold, at the doctrine's bonus.
  const pcDoctrine = s.a.doctrine === 'mandalorian' && pcOutside;
  if (pcOutside && (pcTactics >= RANGE_HOLD.tacticsFrom || pcDoctrine) && !s.a.out) {
    for (const st of r.steps) {
      const o = s.opponents.find((x) => x.id === st.id);
      const byDoctrine = !!o && pcDoctrine && doctrinal(s.a, o);
      if (st.id === 'pc' || st.picking || st.from === st.to || !(byDoctrine ? DOCTRINE.bands : RANGE_HOLD.bands).includes(st.from)) continue;
      if (!o || !(o.npcForce || (o.forceResistance ?? 0) > 0)) continue;
      if (!byDoctrine && pcTactics < RANGE_HOLD.tacticsFrom) continue;
      const coverOn = inCover(s.a, true, ctx, s);
      let a: BasicRoll;
      let d: BasicRoll;
      if (byDoctrine) {
        const dr = doctrineRoll(rngHold, s.a, o, coverOn ? RANGE_HOLD.coverBonus : 0);
        [a, d, rngHold] = [dr.a, dr.d, dr.rng];
      } else {
        [a, rngHold] = basicRoll(rngHold, pcTactics, coverOn ? [{ source: 'in cover', value: RANGE_HOLD.coverBonus }] : [], [{ source: 'Tactics', value: pcTactics / 10 }]);
        const lvl = fighterEffectiveLevel(o);
        [d, rngHold] = basicRoll(rngHold, lvl, [], [{ source: `${o.name}'s fighting level`, value: lvl / 10 }]);
      }
      if (a.total >= d.total && a.natural !== 'nat1') {
        r.bands[o.id] = st.from as Band;
        st.to = st.from;
        st.picking = false;
        rangeHeld = true;
        notes.push(`${s.a.name} keeps ${o.name} at ${BAND_TEXT[st.from as Band]}: the closing move is held off (${rollLine(a)} vs ${rollLine(d)})`);
      } else notes.push(`${o.name} closes despite ${s.a.name}'s fire and footwork (${rollLine(a)} vs ${rollLine(d)})`);
    }
  }
  // Both directions (m9-overnight-followup 3): a non-Force foe with the Tactics for it holds a Force-user player closing from short or
  // medium range the same way (its Tactics, + cover, against the player's fighting level).
  // Mandalorian doctrine (m9-mandalorian-kit 2): a doctrinal holder holds from close too, regulars and elites alike, at its bonus.
  const holder0 = t ? s.opponents.find((o) => o.id === t.id) : undefined;
  const npcDoctrine = !!holder0 && doctrinal(holder0, s.a);
  const pcStep = r.steps.find((x) => x.id === 'pc' && !x.picking && x.from !== x.to && (npcDoctrine ? DOCTRINE.bands : RANGE_HOLD.bands).includes(x.from));
  const holder = pcStep ? holder0 : undefined;
  if (pcStep && holder && !holder.out && !holder.knockedDown && !holder.bound && ((holder.tactics ?? 0) >= RANGE_HOLD.tacticsFrom || npcDoctrine) && outsideForceFighter(holder) && !pcOutside) {
    const coverOn = inCover(holder, false, ctx, s);
    const tac = holder.tactics ?? 0;
    let a: BasicRoll;
    let d: BasicRoll;
    if (npcDoctrine) {
      const dr = doctrineRoll(rngHold, holder, s.a, coverOn ? RANGE_HOLD.coverBonus : 0);
      [a, d, rngHold] = [dr.a, dr.d, dr.rng];
    } else {
      [a, rngHold] = basicRoll(rngHold, tac, coverOn ? [{ source: 'in cover', value: RANGE_HOLD.coverBonus }] : [], [{ source: 'Tactics', value: tac / 10 }]);
      const lvl = fighterEffectiveLevel(s.a);
      [d, rngHold] = basicRoll(rngHold, lvl, [], [{ source: `${s.a.name}'s fighting level`, value: lvl / 10 }]);
    }
    if (a.total >= d.total && a.natural !== 'nat1') {
      const ownStep = new Set(r.steps.filter((x) => x.id !== 'pc').map((x) => x.id));
      for (const o of s.opponents) if (o.band === pcStep.from && !ownStep.has(o.id)) r.bands[o.id] = pcStep.from as Band;
      pcStep.to = pcStep.from;
      r.playerMoved = false;
      rangeHeld = true;
      notes.push(`${holder.name} keeps ${s.a.name} at ${BAND_TEXT[pcStep.from as Band]}: the closing move is held off (${rollLine(a)} vs ${rollLine(d)})`);
    } else notes.push(`${s.a.name} closes despite ${holder.name}'s fire and footwork (${rollLine(a)} vs ${rollLine(d)})`);
  }
  // Fighting airborne (m9-overnight-followup 3, Jared): a non-Force fighter on a lit jetpack boosts back out of blade reach when a Force
  // user closes into it, both directions: flying (the mean of Agility and Tactics) / 10 + the pack's thrust against the Force user's
  // fighting level. A skilled flyer (JETPACK_RECOVERY.skillFrom) always tries, others at AIRBORNE.unskilledChance. Out of blade reach it is
  // airborne, so a Push only ever softens as the recovery rules say (never cancelled, never against one that overpowers the thrust).
  // Mandalorian doctrine (m9-mandalorian-kit 2): they back off when a Force user closes: on a lit jetpack the boost (as above), on foot back to
  // the next cover on the doctrine's roll (Tactics + its bonus against the Force user's fighting level).
  const boost = (flyer: Fighter, closer: Fighter): boolean => {
    const jp = flyer.jetpack;
    if (flyer.out || flyer.knockedDown || flyer.bound || !outsideForceFighter(flyer) || outsideForceFighter(closer)) return false;
    const byDoctrine = doctrinal(flyer, closer);
    if (!jp?.lit) {
      if (!byDoctrine || !DOCTRINE.backOff) return false;
      const dr = doctrineRoll(rngHold, flyer, closer, 0);
      rngHold = dr.rng;
      notes.push(dr.ok ? `${flyer.name} falls back to the next cover out of blade reach (Mandalorian doctrine) (${rollLine(dr.a)} vs ${rollLine(dr.d)})` : `${closer.name} gets inside before ${flyer.name} can fall back (${rollLine(dr.a)} vs ${rollLine(dr.d)})`);
      return dr.ok;
    }
    let u: number;
    [u, rngHold] = nextFloat(rngHold);
    if (u >= (flyingSkill(flyer) >= JETPACK_RECOVERY.skillFrom ? AIRBORNE.skilledChance : AIRBORNE.unskilledChance)) return false;
    const sk = flyingSkill(flyer);
    let a: BasicRoll;
    let d: BasicRoll;
    [a, rngHold] = basicRoll(rngHold, sk, [{ source: `${JETPACK_MODELS[jp.model]?.name ?? 'jetpack'} thrust`, value: jp.thrust }], [{ source: 'flying (Agility and Tactics)', value: sk / 10 }]);
    const lvl = fighterEffectiveLevel(closer);
    [d, rngHold] = basicRoll(rngHold, lvl, [], [{ source: `${closer.name}'s fighting level`, value: lvl / 10 }]);
    const ok = a.total >= d.total && a.natural !== 'nat1';
    notes.push(ok ? `${flyer.name} boosts back out of blade reach on the jetpack (${rollLine(a)} vs ${rollLine(d)})` : `${closer.name} gets inside before ${flyer.name} can boost clear (${rollLine(a)} vs ${rollLine(d)})`);
    return ok;
  };
  {
    const into = r.steps.find((x) => x.id === 'pc' && !x.picking && x.to === 'engaged' && x.from !== 'engaged');
    const flyer = into && t ? s.opponents.find((o) => o.id === t.id) : undefined;
    if (into && flyer && boost(flyer, s.a)) {
      const ownStep = new Set(r.steps.filter((x) => x.id !== 'pc').map((x) => x.id));
      r.bands[flyer.id] = 'close';
      for (const o of s.opponents) if (o.id !== flyer.id && o.band === into.from && !ownStep.has(o.id) && r.bands[o.id] === 'engaged') r.bands[o.id] = 'close';
      into.to = 'close';
    }
    for (const st of r.steps) {
      if (st.id === 'pc' || st.picking || st.to !== 'engaged' || st.from === 'engaged') continue;
      const o = s.opponents.find((x) => x.id === st.id);
      if (o && boost(s.a, o)) {
        r.bands[o.id] = 'close';
        st.to = 'close';
      }
    }
  }
  s = { ...s, rng: rngHold };
  void rangeHeld;
  // A foe that moved itself leaves its cover and height; the player moving leaves the player's.
  const selfMoved = new Set(r.steps.filter((x) => !x.picking && x.id !== 'pc').map((x) => x.id));
  let opponents = s.opponents.map((o) => (o.band !== undefined && r.bands[o.id] !== o.band ? { ...(selfMoved.has(o.id) ? leavesPlace(o) : o), band: r.bands[o.id]! } : o));
  let a = r.playerMoved ? leavesPlace(s.a) : s.a;
  let rng = s.rng;
  const via = move.via === 'speed' ? ' with Force Speed' : move.via === 'jump' ? ' with a Force leap' : '';
  for (const st of r.steps) {
    const who = st.id === 'pc' ? a.name : (opponents.find((o) => o.id === st.id)?.name ?? st.id);
    if (st.picking) notes.push(`${who} picks a way through the ${difficultName(ctx)} (difficult ground: a band takes two exchanges)`);
    else if (st.id === 'pc') {
      const tNow = t ? opponents.find((o) => o.id === t.id) : undefined;
      notes.push(move.kind === 'retreat' ? `${a.name} falls back${via}: every foe a band farther` : `${a.name} closes on ${tNow?.name ?? 'the foe'}${via}: now ${tNow?.band === 'engaged' ? 'engaged (blade reach)' : `at ${BAND_TEXT[tNow?.band ?? 'engaged']}`}`);
    } else notes.push(`${who} closes to ${st.to === 'engaged' ? 'blade reach' : BAND_TEXT[st.to]}`);
    if (st.slip?.hazard) {
      const mover = st.id === 'pc' ? a : opponents.find((o) => o.id === st.id);
      if (!mover || mover.out) continue;
      const x = slipCheck(mover, st.slip, rng, day);
      rng = x.rng;
      if (x.note) notes.push(x.note);
      if (st.id === 'pc') a = x.f;
      else opponents = opponents.map((o) => (o.id === st.id ? x.f : o));
    }
  }
  if (move.via === 'speed' || move.via === 'jump') {
    let paid = r.playerMoved;
    if (move.onto && move.via === 'jump') {
      const pos = Math.max(heightAt(ctx.bandTerrain, 'engaged'), heightAt(ctx.bandTerrain, 'close'), heightAt(ctx.bandTerrain, 'short'), heightAt(ctx.bandTerrain, 'medium')) as 0 | 1 | 2;
      if (pos > 0) {
        a = { ...a, position: Math.max(a.position, pos) as 0 | 1 | 2 };
        notes.push(`${a.name} leaps onto the height: ${pos === 2 ? 'decisive position' : 'position'}`);
        paid = true;
      } else notes.push(`${a.name} finds no height within a leap`);
    }
    // The flat cost through the backlash check (A5).
    if (paid) {
      const c = chargeFlatLoad(a, FORCE_BASE_LOAD[move.via === 'speed' ? 'forceSpeed' : 'forceJump'] ?? 0.1, rng);
      a = c.f;
      rng = c.rng;
      if (c.note) notes.push(c.note);
    }
  }
  // A vibroblade drawn in blade reach, the ranged weapon back out of it (m9-mandalorian-kit 3).
  opponents = opponents.map((o) => (o.blade ? armForReach(o, o.band === 'engaged') : o));
  if (a.blade) {
    const tNow = t ? opponents.find((o) => o.id === t.id) : undefined;
    a = armForReach(a, tNow?.band === 'engaged');
  }
  return { s: { ...s, a, opponents, rng, moveProgress: r.progress }, notes, freeStrikeBy: r.freeStrikeBy };
}

/**
 * An exchange with nobody in reach either way (D-721): the fighters close or hold, nobody rolls, time runs. The track holds.
 */
function closingExchange(s: DuelState, notes: string[], extras: ExchangeExtras): DuelState {
  const B = currentTarget(s)!;
  const [secs, rng] = nextInt(s.rng, EXCHANGE_SECONDS.min, EXCHANGE_SECONDS.max);
  const u = sustainDefense(s.a);
  const a = { ...u.f, meters: { ...u.f.meters, p: u.f.meters.p + EXERTION_PER_EXCHANGE * 0.5 } };
  const rec: ExchangeRecord = {
    n: s.exchange + 1,
    kind: 'buildUp',
    targetId: B.id,
    rollA: null,
    rollB: null,
    margin: 0,
    advBefore: s.advantage,
    advAfter: s.advantage,
    striker: null,
    hit: null,
    maneuver: null,
    effA: fighterEffectiveLevel(s.a),
    effB: fighterEffectiveLevel(B),
    seconds: extras.duringForce === true ? 0 : secs,
    notes: [...notes, `no blow or shot can land: ${B.name} is at ${BAND_TEXT[B.band ?? 'engaged']}, ${B.knockedDown ? 'knocked down (no attack this exchange)' : 'out of reach either way'}`, ...u.notes],
    surprise: false,
    ...(extras.duringForce === true ? { duringForce: true } : {}),
    ...(extras.step !== undefined ? { step: extras.step } : {}),
    ...(B.band ? { band: B.band } : {}),
  };
  return settleEnd(clearKnockdowns({ ...s, a, rng, exchange: s.exchange + 1, seconds: s.seconds + rec.seconds, surprise: null, spentNow: null, log: [...s.log, rec] }));
}

/** The build-up margin of a mid win (the +2 band): a redirect short of the strike band gains ground from here. */
const REDIRECT_MID_WIN = BUILD_UP.steps.find(([, step]) => step === 2)![0];

/**
 * The redirect's result in plain words (m9-fix-deflect). Short of the intent, it says so: the attempt and how it fell short,
 * so the narrator and the card keep the player's goal.
 */
export function redirectNote(o: RedirectOutcome, pc: string, shooter: string): string {
  const tried = `${pc} tries to send ${shooter}'s bolts back`;
  switch (o) {
    case 'sentBack':
      return `${pc} sends a bolt back into ${shooter}`;
    case 'gainedGround':
      return `${tried}: short of the intent, the bolts glance away instead, but ${pc} gains ground`;
    case 'deflectedAway':
      return `${tried}: short of the intent, the bolts are deflected away, not back at ${shooter}`;
    case 'held':
      return `${tried}: short of the intent, the bolts are turned aside and neither gains ground`;
    case 'lostGround':
      return `${tried}: short of the intent, the barrage is too thick to send back and ${shooter} gains ground`;
    case 'recovered':
      return `${tried}: short of the intent, the deflected bolt goes wide of ${shooter}`;
  }
}

/**
 * The defend's result in plain words (m9-fix-parry). Short of the intent (the blow got through, or the parry gave ground), it
 * says so: the attempt and how it fell short (D-584).
 */
export function defendNote(o: DefendOutcome, pc: string, opp: string): string {
  const tried = `${pc} tries to parry ${opp}'s attack`;
  switch (o) {
    case 'blowLanded':
      return `${tried}: short of the intent, the blow gets through`;
    case 'pressedBack':
      return `${tried}: short of the intent, the parry holds only by giving ground, and ${opp} gains ground`;
    case 'held':
      return `${pc} parries ${opp}'s attack: neither gains ground`;
    case 'parried':
      return `${pc} parries ${opp}'s attack and gains ground`;
    case 'opening':
      return `${pc} parries ${opp}'s attack and finds an opening`;
    case 'riposte':
      return `${pc} parries ${opp}'s attack and ripostes`;
  }
}

/** The note for a hit on a minion (D-194): cuts down only when it is out; wounds or grazes when it fights on. */
export function minionHitNote(by: string, minion: string, after: Fighter, hit: Pick<Hit, 'severity'>, ranged = false): string {
  // A shooter shoots a minion down; only a blade cuts it down (D-242; pass 3: "Dax Morrow cuts down Line trooper 1").
  if (after.out) return `${by} ${ranged ? 'shoots down' : 'cuts down'} ${minion}`;
  return hit.severity ? `${by} wounds ${minion} (${hit.severity}); ${after.forceTraits?.includes('droid') ? 'it' : 'they'} fight${after.forceTraits?.includes('droid') ? 's' : ''} on` : `${by} grazes ${minion}; ${after.forceTraits?.includes('droid') ? 'it fights' : 'they fight'} on`;
}

/** Settles the end of the fight after an out-of-band exchange (Force action, sequence step). */
export function settleEnd(s: DuelState): DuelState {
  if (s.end) return s;
  const a = s.a;
  if (a.dead || isDying(a.wounds) || isIncapacitated(a.wounds) || cannotDuel(a) || collapsedFromExhaustion(a) || a.out) {
    const reason = a.dead ? 'dead' : isDying(a.wounds) ? 'dying' : !isIncapacitated(a.wounds) && !cannotDuel(a) && collapsedFromExhaustion(a) ? 'exhausted' : 'incapacitated';
    return { ...s, a: { ...a, out: true }, end: { winner: 'B', reason } };
  }
  // Down at 0 Vitality (m9-overnight 2B4), as in an exchange.
  const opps = s.opponents.map((o) => (!o.out && (o.dead || isDying(o.wounds) || isIncapacitated(o.wounds) || cannotDuel(o) || collapsedFromExhaustion(o) || o.vitality <= 0) ? { ...o, out: true } : o));
  const next = { ...s, opponents: opps };
  if (engaged(next).length === 0) return barEnd({ ...next, end: { winner: 'A', reason: allDownReason(next, 'allOut') } });
  // Spent against a capturing opponent after a Force action or a sequence step (D-262).
  if (capturedNow(next)) return { ...next, a: { ...next.a, out: true }, end: { winner: 'B', reason: 'captured' } };
  if (next.a.vitality <= 0) return { ...next, a: { ...next.a, out: true }, end: { winner: 'B', reason: 'spent' } };
  return { ...next, target: Math.max(0, opps.findIndex((o) => o.id === (currentTarget(next)?.id ?? ''))) };
}

/** The beat (if any) the last exchange produced (rolls §3 as amended by D-145). */
export function beatAfter(s: DuelState): BeatReason | null {
  const rec = s.log[s.log.length - 1];
  if (!rec) return null;
  if (s.end) return s.end.reason === 'incapacitated' || s.end.reason === 'dying' || s.end.reason === 'dead' || s.end.reason === 'exhausted' || s.end.reason === 'captured' ? 'incapacitated' : 'fightEnded';
  // A hold kept another exchange with nothing new (m9-sith-vs-mundane 2b): quiet. Taken, broken, let go or wounding: narrated.
  const held = rec.force?.held;
  if (held && held.exchange > 1 && held.result === 'held' && !held.fatal && !rec.force?.damage?.severity) return 'held';
  if (rec.kind === 'force') return 'forceAction';
  // An NPC's Force action just before this exchange (m9-npc-force): a wounding one is a wounding beat; otherwise the exchange's own beat
  // (each one narrated would break the call budget, DUEL_CALL_BUDGET).
  const prev = s.log[s.log.length - 2];
  if (prev?.kind === 'force' && prev.force?.npc && prev.n === rec.n - 1 && prev.force.damage?.severity) return 'woundingHit';
  const target = s.opponents.find((o) => o.id === rec.targetId);
  if (rec.hit && !rec.hit.avoided && rec.hit.by === 'A' && target?.minion) return target.out ? 'minionDown' : 'minionHit';
  if (rec.hit && !rec.hit.avoided && rec.hit.severity) return 'woundingHit';
  if (rec.maneuver) return 'maneuverLanded';
  if (s.spentNow) return 'spent';
  if (rec.kind === 'strike') return rec.hit && !rec.hit.avoided && rec.hit.vitalityLost > 0 ? 'strikeAbsorbed' : 'strikeMissed';
  if (Math.abs(s.advantage - s.advAtBeat) >= BEAT_TRACK && Math.abs(s.advantage) >= BEAT_TRACK) return 'trackSwing';
  if (s.sinceBeat + 1 >= BEAT_EVERY) return 'periodic';
  return null;
}

export type RunMode = 'beat' | 'fightOn' | 'toEnd';

export interface RunResult {
  state: DuelState;
  records: ExchangeRecord[];
  beat: BeatReason | null;
  /** Every beat passed on the way (quiet beats skipped by Fight on / Resolve to end). */
  beats: BeatReason[];
  /** Terrain accidents rolled on the way (D-185). */
  notes: string[];
}

/**
 * Resolves exchanges until the next beat: any beat ('beat'), the next narrated beat ('fightOn', D-145), or the end
 * of the fight ('toEnd'). `maxExchanges` is a safety stop.
 */
export function runUntilBeat(initial: DuelState, ctx: DuelContext, day: number, mode: RunMode, maxExchanges = 400): RunResult {
  let s = initial;
  const records: ExchangeRecord[] = [];
  const beats: BeatReason[] = [];
  const notes: string[] = [];
  // The budget counts exchanges (records), not calls: an NPC Force action is two (m9-npc-force).
  for (let i = 0; i < maxExchanges && !s.end && s.exchange - initial.exchange < maxExchanges; i++) {
    // A real fight rolls its terrain again at the start of each block of exchanges (D-185): exchanges 10, 20, ...;
    // a block entered inside a sequence or a Force action rolls at the next exchange run here.
    const every = ctx.hazardEvery ?? 0;
    if (every > 0 && ctx.hazards?.length && Math.floor(s.exchange / every) > Math.floor((s.lastHazardAt ?? 0) / every)) {
      const hz = rollBoutHazards(s, ctx.hazards, day);
      notes.push(...hz.notes);
      s = settleEnd(hz.duel);
      if (s.end) return { state: s, records, beat: beatAfter(s), beats, notes };
    }
    const before = s.log.length;
    s = resolveExchange(s, ctx, day, s.exchange - initial.exchange + 1 >= maxExchanges ? { noNpcForce: true } : {});
    records.push(...s.log.slice(before));
    const beat = beatAfter(s);
    if (beat) {
      beats.push(beat);
      s = { ...s, sinceBeat: 0, advAtBeat: s.advantage };
      if (mode === 'beat' || (mode === 'fightOn' && isNarratedBeat(beat)) || s.end) return { state: s, records, beat, beats, notes };
    } else s = { ...s, sinceBeat: s.sinceBeat + 1 };
  }
  return { state: s, records, beat: s.end ? beatAfter(s) : null, beats, notes };
}

export function startDuel(a: Fighter, opponents: readonly Fighter[], rng: RngState, surprise: SideId | null = null): DuelState {
  return {
    a,
    opponents,
    target: 0,
    advantage: surprise === 'A' ? CIRCUMSTANCE.surpriseAdvantage : surprise === 'B' ? -CIRCUMSTANCE.surpriseAdvantage : 0,
    exchange: 0,
    seconds: 0,
    surprise,
    sinceBeat: 0,
    advAtBeat: 0,
    spentNow: null,
    end: null,
    log: [],
    rng,
  };
}

/** Body parts in plain words (logs and the narrator's block never show raw ids; D-197). */
export const PART_TEXT: Readonly<Record<string, string>> = { head: 'head', torso: 'torso', leftArm: 'left arm', rightArm: 'right arm', leftLeg: 'left leg', rightLeg: 'right leg', leftHand: 'left hand', rightHand: 'right hand' };
export const partText = (part: string): string => PART_TEXT[part] ?? part;

/**
 * A landed hit in plain words (D-197): what it did, with the location and the severity. Only real hits say "hits".
 * "hits X: moderate wound to the left arm", "hits X: the right leg is severed", "hits X: no wound (winded)".
 */
export function hitText(hit: Pick<Hit, 'severity' | 'part' | 'severed' | 'stun'> & { vitalityLost?: number }, target: string): string {
  if (hit.stun) return `${SUBDUE_TEXT[hit.stun].verb} ${target}: ${windedText(hit.vitalityLost)}`;
  if (hit.severed) return `hits ${target}: the ${partText(hit.part)} is severed`;
  return hit.severity ? `hits ${target}: ${woundHitText(hit.severity, hit.part, hit.vitalityLost)}` : `hits ${target}: ${windedText(hit.vitalityLost)}`;
}

/**
 * A wounding hit in words with the Vitality it cost (m9-playtest8b item 5: a critical wound left Vitality 70/76 and a severe one cost 5,
 * with nothing saying so): "severe wound to the left arm (-5 vitality)". Wounds and Vitality are apart by design (health.md section 3:
 * only the part of D not bypassed comes off Vitality), so the line says both. The one source for the card, the log and the narrator.
 */
export function woundHitText(severity: string, part: string, vitalityLost?: number): string {
  const v = vitalityLost === undefined ? '' : vitalityLost >= 0.5 ? ` (-${Math.round(vitalityLost)} vitality)` : ' (Vitality untouched)';
  return `${severity} wound to the ${partText(part)}${v}`;
}

/** A hit that leaves no wound, with the Vitality it cost (m9-playtest8 item 5): "no wound (winded, -20 vitality)". */
export const windedText = (vitalityLost?: number): string => (vitalityLost && vitalityLost >= 0.5 ? `no wound (winded, -${Math.round(vitalityLost)} vitality)` : 'no wound (winded)');

/**
 * What one exchange record did for side A as a step outcome (D-197): a real hit, a maneuver, ground gained, or not.
 * Build-up exchanges never say "lands": they gain ground, hold or lose ground.
 */
export function exchangeOutcomeText(rec: ExchangeRecord, targetName: string, targetOut: boolean): { ok: boolean; text: string } {
  if (rec.hit && !rec.hit.avoided && rec.hit.by === 'A' && !rec.hit.point) return { ok: true, text: `${hitText(rec.hit, targetName)}${targetOut ? '; out of the fight' : ''}` };
  if (rec.hit?.point && rec.hit.by === 'A') return { ok: true, text: `lands a touch on ${targetName}: the bout ends on a point` };
  if (rec.maneuver?.by === 'A') return { ok: true, text: rec.maneuver.kind === 'position' ? 'takes the better position' : rec.maneuver.kind === 'knockdown' ? `knocks ${targetName} down` : `disarms ${targetName}` };
  // A defend exchange (m9-fix-parry): the opponent's blow, landed or parried, and the ground.
  if (rec.defend) {
    if (rec.maneuver?.by === 'B') return { ok: false, text: `${targetName} lands a ${rec.maneuver.kind} maneuver` };
    if (rec.hit && rec.hit.by === 'B' && !rec.hit.avoided) return { ok: false, text: `${targetName}'s blow lands: ${rec.hit.stun ? 'stunned, no wound' : rec.hit.severed ? `the ${partText(rec.hit.part)} is severed` : rec.hit.severity ? `${rec.hit.severity} wound to the ${partText(rec.hit.part)}` : windedText(rec.hit.vitalityLost)}` };
    const ground = rec.advAfter > rec.advBefore ? 'gains ground' : rec.advAfter < rec.advBefore ? 'loses ground' : 'holds';
    return { ok: rec.advAfter >= rec.advBefore, text: `${rec.hit?.by === 'A' && rec.hit.avoided ? `the riposte is avoided by ${targetName}; ` : ''}no hit; ${ground}` };
  }
  if (rec.kind === 'strike' && rec.striker === 'A') return { ok: false, text: rec.hit?.avoided ? `misses: ${targetName} avoids the strike` : `misses ${targetName}: no hit` };
  if (rec.kind === 'strike') return { ok: false, text: `${targetName} holds the strike: no opening to attack` };
  if (rec.advAfter > rec.advBefore) return { ok: true, text: 'gains ground; no hit' };
  return { ok: false, text: rec.advAfter < rec.advBefore ? 'loses ground; no hit' : 'holds; no ground gained, no hit' };
}
