// Force techniques (m9-force-rework, D-709; docs-v2/spec/force-techniques.md). Six disciplines derived from the core stats,
// base techniques learned in steps, applications that need only their base (a threshold on the discipline level, a first-use
// penalty and a Force cost), and separate techniques with their own steps. Every number here is invented, to tune (Jared,
// 3 Dec 2026). Data only: the math is in engine/forceTechniques.ts.

/** The core stats the disciplines read (they train as before: skills.ts, the routine). */
export const CORE_FORCE_STATS = ['forceControl', 'forceOutput', 'forceSense', 'willpower'] as const;
export type CoreForceStat = (typeof CORE_FORCE_STATS)[number];

export const DISCIPLINES = ['telekinesis', 'self', 'healing', 'sense', 'mind', 'energy'] as const;
export type Discipline = (typeof DISCIPLINES)[number];

export const DISCIPLINE_NAMES: Readonly<Record<Discipline, string>> = { telekinesis: 'Telekinesis', self: 'Self', healing: 'Healing', sense: 'Sense', mind: 'Mind', energy: 'Energy' };

/** A discipline's level is a weighted sum of core stat levels (section A; invented weights). Each row sums to 1. */
export const DISCIPLINE_WEIGHTS: Readonly<Record<Discipline, Readonly<Partial<Record<CoreForceStat, number>>>>> = {
  telekinesis: { forceControl: 0.6, forceOutput: 0.4 },
  self: { forceControl: 0.8, forceOutput: 0.2 },
  healing: { forceControl: 0.6, forceSense: 0.4 },
  sense: { forceSense: 1 },
  mind: { forceSense: 0.6, willpower: 0.4 },
  energy: { forceOutput: 0.6, forceControl: 0.4 },
};

/** The catalog tiers (force-catalog-m6 §2). */
export const TECHNIQUE_TIERS = ['basic', 'moderate', 'complex', 'advanced'] as const;
export type TechniqueTier = (typeof TECHNIQUE_TIERS)[number];
/** Step hours scale by tier (section B): Moderate x1.5, Complex x2, Advanced x4. */
export const TIER_HOURS_MULT: Readonly<Record<TechniqueTier, number>> = { basic: 1, moderate: 1.5, complex: 2, advanced: 4 };

export const STEPS = ['learning', 'known', 'practised', 'mastered', 'specialist'] as const;
export type Step = (typeof STEPS)[number];

/** Practice hours (source-weighted) at which each step starts for a Basic technique; specialist runs a further 1,600 h. */
export const STEP_HOURS_BASIC = { known: 40, practised: 200, mastered: 800, specialistSpan: 1600 } as const;
/** Strength = discipline level x the step factor (section B). Specialist rises smoothly from 1.0 to its maximum over its span. */
export const STEP_FACTOR = { learning: 0, known: 0.6, practised: 0.8, mastered: 1.0, specialistMax: 1.1 } as const;
export const STEP_NAMES: Readonly<Record<Step, string>> = { learning: 'learning', known: 'known', practised: 'practised', mastered: 'mastered', specialist: 'specialist' };

/** Learning sources (section B): practice hours count at this rate. Self-discovery opens Basic techniques only. */
export const TECHNIQUE_SOURCES = ['teacher', 'text', 'self'] as const;
export type TechniqueSource = (typeof TECHNIQUE_SOURCES)[number];
export const SOURCE_MULT: Readonly<Record<TechniqueSource, number>> = { teacher: 1.0, text: 0.7, self: 0.3 };
/**
 * Practising a technique already known without a teacher (Jared, 3 Dec 2026; D-710): x0.8, alone or from a holocron or text. The
 * self rate (x0.3) is only for learning a new technique with no source; a text's x0.7 only for learning one from the text.
 */
export const KNOWN_PRACTICE_MULT = 0.8;
/**
 * The Knight's technique block (Jared, 3 Dec 2026; D-710; invented): from Knighthood on, up to this many hours a day of an Order
 * member's Force work (the routine's Force Control, Force Sense and Force Output sessions) also count as practice of the techniques
 * already known, split by the archetype's curriculum weights (or the player's practice plan). The same hours count for both: the
 * core stats train as before.
 */
export const KNIGHT_TECHNIQUE_HOURS = 1;
export const SOURCE_NAMES: Readonly<Record<TechniqueSource, string>> = { teacher: 'a teacher', text: 'a holocron or text', self: 'self-discovery' };

/** Use in play counts as practice (section B): hours per meaningful use in a scene or a fight, at no source rate. */
export const USE_PRACTICE_HOURS = 0.25;

/** The Order's Initiate and Padawan Force blocks (and the Sith acolyte and apprentice rows): this share of their hours goes to curriculum techniques (section E). */
export const ORDER_TECHNIQUE_SHARE = 0.25;
/**
 * Whether the curriculum share comes out of the core stats' XP. Ruled false (Jared, 3 Dec 2026; D-710): practising a technique also
 * exercises the core stats it reads, so the same hours count for both; the block keeps training the core stats in full.
 */
export const ORDER_SHARE_CUTS_CORE = false;

/** An application's first use (section C): -2 on its roll, fading smoothly to 0 over about 5 uses. */
export const FIRST_USE = { penalty: 2, fadeUses: 5 } as const;
/** An application's Force cost by its tier (force-catalog-m6 §3, instant cost 10 x tier); scale classes raise it. */
export const APP_COST: Readonly<Record<TechniqueTier, number>> = { basic: 10, moderate: 15, complex: 25, advanced: 40 };

/** A canon sheet's unlisted power (section F): derived from the sheet's core stats at "practised". */
export const CANON_UNLISTED_STEP: 'known' | 'practised' | 'mastered' = 'practised';
/** Lightning opens to a Sith once Force Output reaches this (sections E, F; invented). */
export const LIGHTNING_MIN_OUTPUT = 20;

export type TechniqueSide = 'light' | 'neutral' | 'dark';
/** Who may learn it (section D). rare: a teacher who knows it; sith: Sith texts, holocrons or a Sith teacher; tradition: that tradition only; forbidden: D-346. */
export type TechniqueLock = { kind: 'none' } | { kind: 'rare' } | { kind: 'sith' } | { kind: 'tradition'; tradition: string } | { kind: 'forbidden' } | { kind: 'taughtOnly' };

export interface TechniqueDef {
  id: string;
  name: string;
  kind: 'base' | 'separate';
  discipline: Discipline;
  tier: TechniqueTier;
  side: TechniqueSide;
  /** The game's ability skill this technique carries (skills.ts), when one exists. */
  skill?: string;
  lock: TechniqueLock;
}

export interface ApplicationDef {
  id: string;
  name: string;
  base: string;
  /** The discipline level at which it opens (section C; invented). */
  threshold: number;
  tier: TechniqueTier;
  side: TechniqueSide;
  /** The deed follows the use: dark on a person (a choke), neutral on an object (section C). */
  darkOnPerson?: boolean;
  /** Only while the user is still (Protection bubble, section C). */
  still?: boolean;
  skill?: string;
  lock?: TechniqueLock;
  /**
   * Keeps its first-use penalty at creation until first used in play (Jared, 3 Dec 2026; D-711; engine keepsFirstUse). 'rare': a use a
   * character's years would not have exercised, kept for everyone. 'darkOnPerson': a dark-side use on people, kept unless the character
   * has a dark side history (m9-floors item 6, D-712: a Sith starts familiar with it).
   */
  firstUseKept?: 'rare' | 'darkOnPerson';
}

const OPEN: TechniqueLock = { kind: 'none' };
const base = (id: string, name: string, discipline: Discipline, tier: TechniqueTier, side: TechniqueSide = 'neutral', skill?: string): TechniqueDef => ({ id, name, kind: 'base', discipline, tier, side, lock: OPEN, ...(skill ? { skill } : {}) });

/** Base techniques (section B; the brief counts 22, its list names 23). Tiers from force-catalog-m6 §5. */
export const BASE_TECHNIQUES: readonly TechniqueDef[] = [
  base('moveObject', 'Move Object', 'telekinesis', 'basic', 'neutral', 'telekinesis'),
  base('push', 'Push', 'telekinesis', 'basic', 'neutral', 'forcePush'),
  base('pull', 'Pull', 'telekinesis', 'basic'),
  base('grip', 'Grip', 'telekinesis', 'complex'),
  base('speed', 'Speed', 'self', 'moderate', 'neutral', 'forceSpeed'),
  base('jump', 'Jump', 'self', 'basic', 'neutral', 'forceJump'),
  base('enhanceAttribute', 'Enhance Attribute', 'self', 'basic'),
  base('controlPain', 'Control Pain', 'self', 'complex'),
  base('hibernation', 'Hibernation Trance', 'self', 'complex'),
  base('forceStealth', 'Force Stealth', 'self', 'complex'),
  base('healSelf', 'Heal Self', 'healing', 'complex', 'light', 'forceHealSelf'),
  base('healOthers', 'Heal Others', 'healing', 'complex', 'light', 'forceHealOthers'),
  base('lifeSense', 'Life Sense', 'sense', 'basic'),
  base('magnifySenses', 'Magnify Senses', 'sense', 'basic'),
  base('precognition', 'Precognition', 'sense', 'complex'),
  base('farsight', 'Farsight', 'sense', 'complex'),
  base('receptiveTelepathy', 'Receptive Telepathy', 'mind', 'moderate'),
  base('projectiveTelepathy', 'Projective Telepathy', 'mind', 'moderate'),
  base('mindTrick', 'Mind Trick', 'mind', 'basic', 'neutral', 'mindTrick'),
  base('lightning', 'Lightning', 'energy', 'complex', 'dark', 'forceLightning'),
  base('tutaminis', 'Tutaminis', 'energy', 'basic', 'neutral', 'forceAbsorb'),
  base('pyrokinesis', 'Pyrokinesis', 'energy', 'moderate'),
  base('alterEnvironment', 'Alter Environment', 'energy', 'complex'),
];

const sep = (id: string, name: string, discipline: Discipline, tier: TechniqueTier, side: TechniqueSide, lock: TechniqueLock, skill?: string): TechniqueDef => ({ id, name, kind: 'separate', discipline, tier, side, lock, ...(skill ? { skill } : {}) });
const RARE: TechniqueLock = { kind: 'rare' };
const SITH_LOCK: TechniqueLock = { kind: 'sith' };
const trad = (tradition: string): TechniqueLock => ({ kind: 'tradition', tradition });

/**
 * Separate techniques (section D): their own steps, mostly rare or locked. Combat effects only where the game already has them
 * (Battle Meditation's ability, the forbidden powers' narration); the M6 catalog integration adds the rest.
 */
export const SEPARATE_TECHNIQUES: readonly TechniqueDef[] = [
  sep('battleMeditation', 'Battle Meditation', 'mind', 'advanced', 'light', RARE, 'battleMeditation'),
  sep('forceLight', 'Force Light', 'healing', 'complex', 'light', RARE),
  sep('forceWeapon', 'Force Weapon', 'energy', 'moderate', 'neutral', RARE),
  sep('revitalize', 'Revitalize', 'healing', 'complex', 'light', RARE, 'revitalize'),
  sep('transferForce', 'Transfer Force', 'healing', 'complex', 'light', RARE),
  sep('forceVision', 'Force Vision', 'sense', 'advanced', 'neutral', RARE),
  sep('psychometry', 'Psychometry', 'sense', 'complex', 'neutral', RARE),
  sep('shatterpoint', 'Shatterpoint', 'sense', 'advanced', 'neutral', RARE),
  sep('forceMeld', 'Force-meld', 'mind', 'complex', 'light', RARE),
  sep('forceSuppression', 'Force Suppression', 'mind', 'complex', 'neutral', RARE),
  sep('forceBreach', 'Force Breach', 'energy', 'advanced', 'neutral', RARE),
  sep('severForce', 'Sever Force', 'mind', 'advanced', 'light', RARE),
  sep('morichro', 'Morichro', 'self', 'advanced', 'light', { kind: 'forbidden' }, 'morichro'),
  sep('deadlySight', 'Deadly Sight', 'energy', 'advanced', 'dark', { kind: 'forbidden' }, 'deadlySight'),
  sep('wallOfLight', 'Wall of Light', 'healing', 'advanced', 'light', RARE),
  sep('falseLightAura', 'False Light Side Aura', 'mind', 'advanced', 'dark', SITH_LOCK),
  sep('forceEnlightenment', 'Force Enlightenment', 'sense', 'advanced', 'light', RARE),
  sep('forceBond', 'Force Bond', 'mind', 'complex', 'neutral', RARE),
  sep('mechuDeru', 'Mechu-deru', 'energy', 'complex', 'dark', RARE),
  sep('mindWalking', 'Mind Walking', 'sense', 'advanced', 'neutral', RARE),
  sep('forceGhost', 'Force Ghost', 'sense', 'advanced', 'light', RARE),
  sep('teleportation', 'Teleportation', 'energy', 'advanced', 'dark', SITH_LOCK),
  sep('phase', 'Phase', 'self', 'advanced', 'neutral', RARE),
  sep('dimensionShift', 'Dimension Shift', 'telekinesis', 'advanced', 'neutral', RARE),
  sep('artOfTheSmall', 'Art of the Small', 'self', 'advanced', 'neutral', RARE),
  sep('foldSpace', 'Fold Space', 'telekinesis', 'advanced', 'neutral', trad('Aing-Tii')),
  sep('flowWalking', 'Flow-Walking', 'sense', 'advanced', 'neutral', trad('Aing-Tii')),
  // Sith sorcery: Sith texts, holocrons or a Sith teacher only.
  sep('forceDrain', 'Force Drain', 'energy', 'complex', 'dark', SITH_LOCK),
  sep('essenceTransfer', 'Essence Transfer', 'mind', 'advanced', 'dark', SITH_LOCK),
  sep('midichlorianManipulation', 'Midi-chlorian Manipulation', 'healing', 'advanced', 'dark', SITH_LOCK),
  sep('sithAlchemy', 'Sith Alchemy', 'energy', 'advanced', 'dark', SITH_LOCK),
  sep('sithSorcery', 'Sith Sorcery workings', 'mind', 'advanced', 'dark', SITH_LOCK),
  sep('mask', 'Mask', 'mind', 'advanced', 'dark', SITH_LOCK),
  sep('mechuDeruVitae', 'Mechu-deru Vitae', 'energy', 'advanced', 'dark', SITH_LOCK),
  sep('stygianArt', 'Stygian Art', 'mind', 'advanced', 'dark', SITH_LOCK),
  sep('forceWalk', 'Force Walk', 'mind', 'advanced', 'dark', SITH_LOCK),
  sep('supernova', 'Supernova', 'energy', 'advanced', 'dark', SITH_LOCK),
  sep('thoughtBomb', 'Thought Bomb', 'mind', 'advanced', 'dark', SITH_LOCK),
  sep('taint', 'Taint', 'mind', 'complex', 'dark', SITH_LOCK),
  sep('possession', 'Possession', 'mind', 'advanced', 'dark', SITH_LOCK),
  sep('darkTransfer', 'Dark Transfer', 'healing', 'advanced', 'dark', SITH_LOCK),
];

const app = (id: string, name: string, b: string, threshold: number, tier: TechniqueTier, side: TechniqueSide = 'neutral', extra: Partial<ApplicationDef> = {}): ApplicationDef => ({ id, name, base: b, threshold, tier, side, ...extra });
const DARK_ON_PERSON = { darkOnPerson: true } as const;
/** D-711: kept until first used in play: a rare use, for everyone. */
const KEPT: Partial<ApplicationDef> = { firstUseKept: 'rare' };
/** D-711, D-712: a dark-side use on people, kept until first used in play unless the character has a dark side history. */
const KEPT_DARK: Partial<ApplicationDef> = { firstUseKept: 'darkOnPerson' };
const TAUGHT: Partial<ApplicationDef> = { lock: { kind: 'taughtOnly' } };
const tradApp = (t: string): Partial<ApplicationDef> => ({ lock: trad(t) });

/**
 * Applications (section C): no training of their own; knowing the base is enough. Thresholds are on the base's discipline level
 * (invented). Key placements from the brief; the rest sorted from force-catalog-m6 §5-§5l.
 */
export const APPLICATIONS: readonly ApplicationDef[] = [
  // ---- Move Object
  app('forceThrow', 'Force Throw', 'moveObject', 15, 'moderate'),
  app('saberThrow', 'Saber Throw', 'moveObject', 25, 'complex'),
  app('saberRecall', 'Saber Recall', 'moveObject', 10, 'basic'),
  app('levitation', 'Levitation', 'moveObject', 25, 'moderate'),
  app('floatingMeditation', 'Floating Meditation', 'moveObject', 30, 'moderate'),
  app('forceWhirlwind', 'Force Whirlwind', 'moveObject', 50, 'complex'),
  app('ballistakinesis', 'Ballistakinesis', 'moveObject', 55, 'complex'),
  app('saberBarrier', 'Saber Barrier', 'moveObject', 70, 'advanced', 'neutral', KEPT),
  app('telekineticSaberCombat', 'Telekinetic Lightsaber Combat', 'moveObject', 65, 'advanced', 'neutral', KEPT),
  app('forceFlight', 'Force Flight', 'moveObject', 75, 'advanced'),
  app('projectileGuidance', 'Projectile Guidance', 'moveObject', 35, 'moderate', 'neutral', tradApp('Ysanna')),
  // ---- Push
  app('barrier', 'Barrier', 'push', 12, 'basic', 'neutral', { skill: 'forceBarrier' }),
  app('protectionBubble', 'Protection Bubble', 'push', 50, 'complex', 'neutral', { still: true }),
  app('deflection', 'Deflection', 'push', 35, 'complex'),
  app('forceWave', 'Force Wave', 'push', 35, 'moderate'),
  app('forceBlast', 'Force Blast', 'push', 30, 'moderate'),
  app('projectedFighting', 'Projected Fighting', 'push', 35, 'moderate'),
  app('forceBurst', 'Force Burst', 'push', 45, 'complex'),
  app('forceWind', 'Force Wind', 'push', 45, 'complex'),
  app('forceShockwave', 'Force Shockwave', 'push', 55, 'complex'),
  app('forceOrb', 'Force Orb', 'push', 50, 'complex'),
  app('forceSphere', 'Force Sphere', 'push', 55, 'complex'),
  app('forceRepulse', 'Force Repulse', 'push', 70, 'advanced'),
  app('forceDestruction', 'Force Destruction', 'push', 85, 'advanced', 'dark'),
  app('forceBellow', 'Force Bellow', 'push', 20, 'basic'),
  app('forceScream', 'Force Scream', 'push', 50, 'complex', 'dark'),
  // ---- Pull
  app('forceDisarm', 'Force Disarm', 'pull', 20, 'basic'),
  app('forceRend', 'Force Rend', 'pull', 70, 'advanced', 'dark'),
  // ---- Grip
  app('forceChoke', 'Force Choke', 'grip', 20, 'complex', 'neutral', { ...DARK_ON_PERSON, skill: 'forceChoke' }),
  app('crushObject', 'Crush (object)', 'grip', 35, 'complex'),
  app('forceCrush', 'Force Crush', 'grip', 50, 'advanced', 'neutral', DARK_ON_PERSON),
  app('forceWound', 'Force Wound', 'grip', 45, 'complex', 'neutral', DARK_ON_PERSON),
  app('forceKill', 'Force Kill', 'grip', 80, 'advanced', 'dark', KEPT_DARK),
  app('forceStun', 'Force Stun', 'grip', 30, 'moderate'),
  app('forceSlow', 'Force Slow', 'grip', 25, 'basic', 'dark'),
  app('forceStasis', 'Force Stasis', 'grip', 55, 'complex'),
  app('stasisField', 'Stasis Field', 'grip', 80, 'advanced'),
  app('heartStun', 'Heart Stun', 'grip', 75, 'advanced', 'dark', KEPT_DARK),
  app('crushOpposition', 'Crush Opposition', 'grip', 80, 'advanced', 'dark'),
  // ---- Speed and Jump
  app('forceSprint', 'Burst of Speed', 'speed', 15, 'moderate'),
  app('forceReflex', 'Force Reflex', 'speed', 40, 'complex'),
  app('forceLeap', 'Force Leap (combat)', 'jump', 20, 'basic'),
  app('forceSomersault', 'Force Somersault', 'jump', 15, 'basic'),
  // ---- Enhance Attribute
  app('valor', 'Force Valor', 'enhanceAttribute', 40, 'complex'),
  app('removeFatigue', 'Remove Fatigue', 'enhanceAttribute', 30, 'moderate'),
  app('battlemind', 'Battlemind', 'enhanceAttribute', 45, 'complex'),
  app('forceEnrage', 'Force Enrage', 'enhanceAttribute', 35, 'moderate', 'dark'),
  app('hatred', 'Hatred', 'enhanceAttribute', 35, 'moderate', 'dark'),
  app('forceBody', 'Force Body', 'enhanceAttribute', 75, 'advanced'),
  app('alchaka', 'Alchaka', 'enhanceAttribute', 20, 'moderate'),
  // ---- Control Pain
  app('breathControl', 'Breath Control', 'controlPain', 30, 'moderate'),
  app('tapas', 'Tapas', 'controlPain', 30, 'moderate'),
  app('reduceInjury', 'Reduce Injury', 'controlPain', 50, 'complex'),
  app('crucitorn', 'Crucitorn', 'controlPain', 70, 'advanced'),
  app('stunNegation', 'Shrug off a Stun', 'controlPain', 35, 'complex'),
  // The Force resistance aura (D-716 D19): a Self-discipline use (was a Tutaminis application). The passive resistance is Force Control.
  app('forceResistance', 'Force Resistance', 'controlPain', 35, 'moderate'),
  // ---- Hibernation Trance
  app('altusSopor', 'Altus sopor', 'hibernation', 12, 'basic'),
  app('forceSustenance', 'Force Sustenance', 'hibernation', 40, 'complex'),
  app('serenity', 'Serenity (Trance)', 'hibernation', 50, 'complex', 'light'),
  app('palawaTrance', 'Palawa Trance', 'hibernation', 60, 'advanced', 'neutral', tradApp('Followers of Palawa')),
  // ---- Force Stealth
  app('forceClouding', 'Force Clouding', 'forceStealth', 45, 'complex'),
  app('forceScattering', 'Force Scattering', 'forceStealth', 55, 'complex'),
  app('forceCloak', 'Force Cloak', 'forceStealth', 70, 'advanced'),
  app('shadowArmor', 'Shadow Armor', 'forceStealth', 65, 'advanced', 'neutral', tradApp('Disciples of Twilight')),
  // ---- Heal Self
  app('detoxifyPoison', 'Detoxify Poison', 'healSelf', 25, 'moderate', 'light'),
  app('healingTrance', 'Healing Trance', 'healSelf', 30, 'complex', 'light'),
  app('parasiteExpulsion', 'Parasite Expulsion', 'healSelf', 40, 'complex', 'light', tradApp('Korunnai')),
  app('whuffaRevitalization', 'Revitalization of the Whuffa', 'healSelf', 70, 'advanced', 'dark', tradApp('Nightsisters')),
  // ---- Heal Others
  app('cureDisease', 'Cure Disease', 'healOthers', 40, 'moderate', 'light'),
  app('cleanseMind', 'Cleanse Mind', 'healOthers', 45, 'complex', 'light'),
  app('vossHealingRitual', 'Voss Healing Ritual', 'healOthers', 50, 'complex', 'light', tradApp('Voss Mystics')),
  app('forceHarmony', 'Force Harmony', 'healOthers', 70, 'advanced', 'light'),
  app('forceAffliction', 'Force Affliction', 'healOthers', 55, 'complex', 'dark'),
  app('forcePlague', 'Force Plague', 'healOthers', 80, 'advanced', 'dark'),
  // ---- Life Sense
  app('senseForce', 'Sense Force', 'lifeSense', 12, 'basic'),
  app('senseForcePotential', 'Sense Force Potential', 'lifeSense', 40, 'moderate'),
  app('trackByTheForce', 'Track by the Force', 'lifeSense', 30, 'moderate'),
  app('revelation', 'Revelation', 'lifeSense', 50, 'complex', 'light', tradApp('Disciples of Ragnos')),
  app('vongsense', 'Vongsense', 'lifeSense', 60, 'complex', 'neutral', RARE_APP()),
  app('fieldDetection', 'Field Detection', 'lifeSense', 45, 'complex', 'neutral', tradApp('Luka Sene')),
  // ---- Magnify Senses
  app('forceSight', 'Force Sight', 'magnifySenses', 15, 'basic'),
  app('technometry', 'Technometry', 'magnifySenses', 50, 'complex'),
  app('darksight', 'Darksight', 'magnifySenses', 60, 'advanced', 'dark', tradApp('Sorcerers of Rhand')),
  // ---- Precognition
  app('battlePrecognition', 'Battle Precognition', 'precognition', 60, 'advanced'),
  app('instinctiveAstrogation', 'Instinctive Astrogation', 'precognition', 45, 'complex'),
  app('dangerSense', 'Danger Sense', 'precognition', 20, 'complex'),
  app('aynaSeff', 'Ayna-seff', 'precognition', 50, 'complex', 'neutral', tradApp('Baran Do')),
  // Placed by Jared, 3 Dec 2026 (D-711; inventory: an application of Precognition); was a separate technique.
  app('fightingSight', 'Fighting-sight', 'precognition', 65, 'advanced', 'neutral', tradApp('Aing-Tii')),
  // ---- Farsight
  app('farseeing', 'Farseeing (distance)', 'farsight', 50, 'complex'),
  app('locateNexus', 'Locate a Nexus', 'farsight', 40, 'complex'),
  // ---- Receptive Telepathy
  app('forceEmpathy', 'Force Empathy', 'receptiveTelepathy', 12, 'basic'),
  app('comprehendSpeech', 'Comprehend Speech', 'receptiveTelepathy', 25, 'basic'),
  app('mindProbe', 'Mind Probe', 'receptiveTelepathy', 50, 'complex', 'neutral', DARK_ON_PERSON),
  app('animalBond', 'Animal Bond', 'receptiveTelepathy', 20, 'basic'),
  app('forceFamiliar', 'Force Familiar', 'receptiveTelepathy', 40, 'moderate'),
  app('lifeBond', 'Life Bond', 'receptiveTelepathy', 55, 'complex'),
  app('theranListening', 'Theran Force-listening', 'receptiveTelepathy', 60, 'advanced', 'neutral', tradApp('Theran Listeners')),
  // ---- Projective Telepathy
  app('telepathicMessage', 'Projected Message', 'projectiveTelepathy', 15, 'moderate'),
  app('inflictPain', 'Inflict Pain', 'projectiveTelepathy', 35, 'complex', 'dark'),
  app('malacia', 'Malacia', 'projectiveTelepathy', 45, 'complex'),
  app('neuralStorm', 'Neural Storm', 'projectiveTelepathy', 60, 'complex', 'dark'),
  app('mindShard', 'Mind Shard', 'projectiveTelepathy', 50, 'complex'),
  app('memoryWalk', 'Memory Walk', 'projectiveTelepathy', 55, 'complex', 'dark'),
  app('forceCorrupt', 'Force Corrupt', 'projectiveTelepathy', 75, 'advanced', 'dark', KEPT_DARK),
  app('wavesOfDarkness', 'Waves of Darkness', 'projectiveTelepathy', 60, 'complex', 'dark'),
  app('corruption', 'Corruption', 'projectiveTelepathy', 55, 'complex', 'dark'),
  app('inspire', 'Inspire', 'projectiveTelepathy', 45, 'complex', 'light'),
  app('forceScribe', 'Force Scribe', 'projectiveTelepathy', 55, 'complex', 'light', tradApp('Fallanassi')),
  app('controlWeb', 'Control Web', 'projectiveTelepathy', 65, 'advanced', 'dark', tradApp('Nightsisters')),
  // ---- Mind Trick
  app('thoughtShield', 'Thought Shield', 'mindTrick', 15, 'basic'),
  app('forceBlinding', 'Force Blinding', 'mindTrick', 35, 'moderate'),
  app('forcePersuasion', 'Force Persuasion', 'mindTrick', 45, 'complex'),
  app('forceConfusion', 'Force Confusion', 'mindTrick', 45, 'complex'),
  // Summon fear is this application (Jared, 3 Dec 2026, D-711; inventory: Mind trick's fear, "Summon fear"); was a separate technique.
  app('forceFear', 'Force Fear', 'mindTrick', 40, 'complex', 'neutral', DARK_ON_PERSON),
  app('forceIllusion', 'Force Illusion', 'mindTrick', 55, 'advanced'),
  app('doppelganger', 'Dopplegänger (projection)', 'mindTrick', 70, 'advanced'),
  app('memoryRub', 'Memory Rub', 'mindTrick', 65, 'advanced'),
  app('mindTwist', 'Mind Twist', 'mindTrick', 60, 'advanced', 'dark'),
  app('forceHorror', 'Force Horror', 'mindTrick', 65, 'advanced', 'dark'),
  app('forceInsanity', 'Force Insanity', 'mindTrick', 75, 'advanced', 'dark'),
  app('mindControl', 'Mind Control', 'mindTrick', 70, 'advanced', 'dark', KEPT_DARK),
  app('beastControl', 'Beast Control', 'mindTrick', 30, 'moderate'),
  app('suttaChwituskak', 'Sutta Chwituskak', 'mindTrick', 75, 'advanced', 'dark'),
  app('forceImmersion', 'Force Immersion', 'mindTrick', 70, 'advanced', 'light', tradApp('Fallanassi')),
  app('masquerade', 'Masquerade', 'mindTrick', 55, 'complex', 'neutral', tradApp('Sorcerers of Tund')),
  // ---- Lightning
  app('forceShock', 'Force Shock', 'lightning', 12, 'basic', 'dark'),
  app('chainLightning', 'Chain Lightning', 'lightning', 50, 'complex', 'dark'),
  app('forceTempest', 'Force Tempest', 'lightning', 55, 'complex', 'dark'),
  app('sithBarrage', 'Sith Barrage', 'lightning', 50, 'complex', 'dark'),
  app('lightningShield', 'Lightning Shield', 'lightning', 55, 'complex', 'dark'),
  app('lightningGrenade', 'Lightning Grenade', 'lightning', 60, 'advanced', 'dark'),
  app('sithSeeker', 'Sith Seeker', 'lightning', 60, 'advanced', 'dark'),
  app('lightningStream', 'Lightning Stream', 'lightning', 40, 'complex', 'dark'),
  app('forceStormLightning', 'Force Storm (lightning)', 'lightning', 80, 'advanced', 'dark'),
  app('forceMaelstrom', 'Force Maelstrom', 'lightning', 85, 'advanced', 'dark'),
  app('darkshear', 'Darkshear', 'lightning', 75, 'advanced', 'dark'),
  app('electricJudgment', 'Electric Judgment', 'lightning', 60, 'advanced', 'light', { ...TAUGHT, skill: 'electricJudgment' }),
  app('kinetite', 'Kinetite', 'lightning', 70, 'advanced', 'light', TAUGHT),
  // ---- Tutaminis: absorb, then dissipate, transform, or channel into the user's own powers; redirecting outward is deflection (Push).
  app('absorbBlaster', 'Absorb blaster fire', 'tutaminis', 20, 'basic'),
  app('absorbLightning', 'Absorb lightning', 'tutaminis', 45, 'complex'),
  app('dissipateEnergy', 'Dissipate energy', 'tutaminis', 25, 'basic'),
  app('transformEnergy', 'Transform energy', 'tutaminis', 65, 'advanced'),
  app('channelEnergy', 'Channel absorbed energy', 'tutaminis', 55, 'complex'),
  app('energyResistance', 'Energy Resistance', 'tutaminis', 30, 'moderate'),
  app('forceFlash', 'Force-flash', 'tutaminis', 20, 'basic'),
  app('ionize', 'Ionize', 'tutaminis', 45, 'complex'),
  app('electronicManipulation', 'Electronic Manipulation', 'tutaminis', 65, 'advanced'),
  // ---- Pyrokinesis
  app('combustion', 'Combustion', 'pyrokinesis', 70, 'advanced'),
  app('igniteObject', 'Ignite', 'pyrokinesis', 15, 'moderate'),
  app('flameWall', 'Wall of Flame', 'pyrokinesis', 50, 'complex'),
  // ---- Alter Environment
  app('cryokinesis', 'Cryokinesis', 'alterEnvironment', 50, 'complex'),
  app('plantSurge', 'Plant Surge', 'alterEnvironment', 35, 'moderate'),
  app('summonStorm', 'Summon Storm', 'alterEnvironment', 70, 'complex'),
  app('fogAndWind', 'Fog and Whirlwind', 'alterEnvironment', 40, 'complex'),
  app('darkEnergyTrap', 'Dark Energy Trap', 'alterEnvironment', 60, 'complex', 'dark'),
  app('elementalShaping', 'Elemental Shaping', 'alterEnvironment', 55, 'complex', 'neutral', tradApp('Shapers of Kro Var')),

  // ---- m9-force-rework2 (D-710): the sorted inventory's applications (docs-v2/spec/force-power-inventory.md) that the catalog sort
  // lacked, placed as the inventory places them. Thresholds and tiers invented, in line with their neighbours.
  // Move Object
  app('sandLevitation', 'Sand Levitation', 'moveObject', 5, 'basic'),
  // Push
  app('forcePunch', 'Force Punch', 'push', 25, 'moderate'),
  app('forceKick', 'Force Kick', 'push', 25, 'moderate'),
  // Grip
  app('forceStick', 'Force-stick', 'grip', 25, 'moderate'),
  // Jump
  app('artOfMovement', 'Art of Movement', 'jump', 25, 'moderate'),
  // Enhance Attribute
  app('contortEscape', 'Contort/Escape', 'enhanceAttribute', 20, 'basic'),
  app('memoryEnhancement', 'Short-term Memory Enhancement', 'enhanceAttribute', 25, 'moderate'),
  // Control Pain
  app('remainConscious', 'Remain Conscious', 'controlPain', 20, 'moderate'),
  app('controlDisease', 'Control Disease', 'controlPain', 35, 'complex'),
  app('returnToConsciousness', 'Return to Consciousness', 'controlPain', 40, 'complex'),
  // Hibernation Trance
  app('restfulSleep', 'Restful Sleep in Danger', 'hibernation', 30, 'moderate'),
  app('placeInHibernation', 'Place in Hibernation Trance', 'hibernation', 45, 'complex'),
  // Force Stealth
  app('quyTekMeditation', "Quy'Tek Meditation", 'forceStealth', 40, 'complex'),
  app('meditationOfEmptiness', 'Meditation of Emptiness', 'forceStealth', 50, 'complex'),
  // Heal Others
  app('controlAnothersPain', "Control Another's Pain", 'healOthers', 20, 'moderate', 'light'),
  app('removeAnothersFatigue', "Remove Another's Fatigue", 'healOthers', 25, 'moderate', 'light'),
  app('detoxifyAnother', 'Detoxify Poison in Another', 'healOthers', 30, 'moderate', 'light'),
  app('controlAnothersDisease', "Control Another's Disease", 'healOthers', 35, 'complex', 'light'),
  app('purification', 'Purification (healing)', 'healOthers', 55, 'complex', 'light'),
  app('curatoSalva', 'Curato Salva', 'healOthers', 60, 'advanced', 'light'),
  // Life Sense
  app('lifeDetection', 'Life Detection', 'lifeSense', 10, 'basic'),
  app('clearMind', 'Clear Mind', 'lifeSense', 15, 'basic'),
  app('weatherSense', 'Weather Sense', 'lifeSense', 20, 'basic'),
  app('predictDisaster', 'Predict Natural Disaster', 'lifeSense', 50, 'complex'),
  app('lifeWeb', 'Life Web', 'lifeSense', 55, 'complex'),
  app('senseOfTheVeshet', 'Sense of the Veshet', 'lifeSense', 35, 'moderate', 'neutral', tradApp('Nightsisters')),
  // Magnify Senses
  app('forceSmell', 'Force Smell', 'magnifySenses', 15, 'basic'),
  app('shiftSense', 'Shift Sense', 'magnifySenses', 30, 'moderate'),
  app('shadowVision', 'Shadow Vision', 'magnifySenses', 35, 'moderate'),
  app('eyesOfTheForce', 'Eyes of the Force', 'magnifySenses', 40, 'complex'),
  app('earsOfTheChiroptix', 'Ears of the Chiroptix', 'magnifySenses', 30, 'moderate', 'neutral', tradApp('Nightsisters')),
  app('poisonSense', 'Poison Sense', 'magnifySenses', 25, 'moderate', 'neutral', tradApp('tasar crystal bearers')),
  app('hyperthermia', 'Hyperthermia', 'magnifySenses', 35, 'moderate', 'neutral', tradApp('tasar crystal bearers')),
  // Precognition
  app('sensePath', 'Sense Path', 'precognition', 45, 'complex'),
  // Farsight
  app('thoughtfulLooking', 'Thoughtful Looking', 'farsight', 35, 'moderate'),
  app('iceImage', 'Ice Image', 'farsight', 45, 'complex', 'neutral', tradApp('the Doomed')),
  // Receptive Telepathy
  app('animalTelepathy', 'Animal Telepathy', 'receptiveTelepathy', 20, 'moderate'),
  app('beastLanguage', 'Beast Language', 'receptiveTelepathy', 30, 'moderate'),
  app('truthSense', 'Truth-sense', 'receptiveTelepathy', 35, 'moderate'),
  app('mergeSenses', 'Merge Senses', 'receptiveTelepathy', 45, 'complex'),
  // Projective Telepathy
  app('forceCall', 'Force Call', 'projectiveTelepathy', 30, 'moderate'),
  app('mindTouch', 'Mind-touch', 'projectiveTelepathy', 50, 'complex'),
  app('ionGeneration', 'Ion Generation', 'projectiveTelepathy', 35, 'moderate', 'neutral', tradApp('tasar crystal bearers')),
  // Mind Trick
  app('dimOthersSenses', "Dim Other's Senses", 'mindTrick', 30, 'moderate'),
  app('mnemotherapy', 'Mnemotherapy', 'mindTrick', 60, 'advanced'),
  app('dreamscape', 'Dreamscape', 'mindTrick', 65, 'advanced'),
  app('mesmerism', 'Mesmerism', 'mindTrick', 40, 'complex', 'neutral', tradApp('Nightsisters')),
  app('mirrorIllusion', 'Mirror Illusion', 'mindTrick', 55, 'complex', 'neutral', tradApp('Fallanassi')),
  // Lightning
  app('lightningBurst', 'Lightning Burst', 'lightning', 50, 'complex', 'dark'),
  app('sickeningBlast', 'Sickening Blast', 'lightning', 55, 'complex', 'dark'),
  app('hassatDurr', 'Hassat-durr', 'lightning', 65, 'advanced', 'dark'),
  app('lightningBomb', 'Lightning Bomb', 'lightning', 65, 'advanced', 'dark'),
  app('lightningStorm', 'Lightning Storm', 'lightning', 70, 'advanced', 'dark'),
  // Pyrokinesis
  app('convection', 'Convection', 'pyrokinesis', 40, 'moderate'),
  app('fireballBelch', 'Fireball Belch', 'pyrokinesis', 30, 'moderate', 'neutral', tradApp('Thok')),
  // Alter Environment
  app('noiseDampening', 'Noise-dampening Bubble', 'alterEnvironment', 35, 'moderate'),
  app('soundMimicry', 'Sound Mimicry', 'alterEnvironment', 40, 'moderate'),
  app('adiabaticShield', 'Adiabatic Shield', 'alterEnvironment', 45, 'complex'),
  // Force Drain (a separate technique, Sith sorcery). Placed by Jared, 3 Dec 2026 (D-711; inventory: an application of Force drain);
  // was a separate technique. The only application on a separate technique. Threshold invented. A dark-side use on people: kept.
  app('consumeEssence', 'Consume Essence', 'forceDrain', 60, 'advanced', 'dark', KEPT_DARK),
];

function RARE_APP(): Partial<ApplicationDef> {
  return { lock: { kind: 'rare' } };
}

/** Catalog entries not placed (section "drops" of the spec): the core stat itself, crafting, story events and NPC-only rites. */
export const DROPPED_POWERS: readonly { name: string; why: string }[] = [
  { name: 'Force Sense (foundational)', why: 'the core stat itself (Force Sense), not a technique' },
  { name: 'Purification (crystal)', why: 'a crafting technique (D-343), not a power' },
  { name: 'Force Imbuing (gear)', why: 'crafting (Jal Shey), not a power' },
  { name: 'Spirit Ichor', why: 'a Nightsister ritual item, not a power' },
  { name: 'Oneness', why: 'a story event (a surge past the pool ceiling)' },
  { name: 'Force Storm (wormhole)', why: 'story scale (planets and fleets); a story event' },
  { name: 'Sith necromancy', why: 'NPC and story only (D-348)' },
  { name: 'Dark Plague', why: 'NPC and story only (D-348)' },
  { name: 'Ta-Ree powers', why: 'out of scope (catalog §5l)' },
];

export const TECHNIQUES: readonly TechniqueDef[] = [...BASE_TECHNIQUES, ...SEPARATE_TECHNIQUES];
export const TECHNIQUE_BY_ID: ReadonlyMap<string, TechniqueDef> = new Map(TECHNIQUES.map((t) => [t.id, t]));
export const APPLICATION_BY_ID: ReadonlyMap<string, ApplicationDef> = new Map(APPLICATIONS.map((a) => [a.id, a]));

/** Today's 16 ability skills (skills.ts) and what each now is (section F). */
export type AbilityMapping = { kind: 'technique'; id: string } | { kind: 'application'; id: string };
export const ABILITY_MAP: Readonly<Record<string, AbilityMapping>> = Object.fromEntries([
  ...TECHNIQUES.filter((t) => t.skill).map((t) => [t.skill!, { kind: 'technique', id: t.id } as AbilityMapping]),
  ...APPLICATIONS.filter((a) => a.skill).map((a) => [a.skill!, { kind: 'application', id: a.id } as AbilityMapping]),
]);
/** The technique an ability skill's practice and strength go to: its own, or its application's base. */
export function techniqueOfSkill(skill: string): string | null {
  const m = ABILITY_MAP[skill];
  if (!m) return null;
  return m.kind === 'technique' ? m.id : (APPLICATION_BY_ID.get(m.id)?.base ?? null);
}

/** The combat Force actions as applications or bases (combatForce FORCE_ACTION_KINDS): first-use penalties and thresholds read these. */
export const ACTION_TECHNIQUE: Readonly<Record<string, AbilityMapping>> = {
  push: { kind: 'technique', id: 'push' },
  pull: { kind: 'technique', id: 'pull' },
  choke: { kind: 'application', id: 'forceChoke' },
  lightning: { kind: 'technique', id: 'lightning' },
  throw: { kind: 'application', id: 'forceThrow' },
  mindTrick: { kind: 'technique', id: 'mindTrick' },
  saberThrow: { kind: 'application', id: 'saberThrow' },
  recall: { kind: 'application', id: 'saberRecall' },
  // The shields (D-716): Push applications.
  barrier: { kind: 'application', id: 'barrier' },
  bubble: { kind: 'application', id: 'protectionBubble' },
  holdBack: { kind: 'application', id: 'barrier' },
  trap: { kind: 'application', id: 'protectionBubble' },
  ready: { kind: 'application', id: 'barrier' },
};

/**
 * Applications a combat Force action can be (m9-playtest8 item 3, D-719: typed "Force Wave" became a parry or a plain Push though the
 * Knight's Push lists "opens ... Force Wave"). Named in the player's words, the action rolls as that application: its base's strength once
 * the application is open (else the reason), its first-use penalty and use count. The duel has no special effect for most of them
 * (D-709: combat effects only where the game has them); the area ones reach every engaged foe (AREA_APPLICATIONS, D-720).
 */
export const COMBAT_APPLICATIONS: Readonly<Record<string, 'push' | 'choke' | 'lightning' | 'throw'>> = {
  forceWave: 'push',
  forceBlast: 'push',
  forceBurst: 'push',
  forceWind: 'push',
  forceShockwave: 'push',
  forceRepulse: 'push',
  forceBellow: 'push',
  forcePunch: 'push',
  forceKick: 'push',
  forceScream: 'push',
  forceDestruction: 'push',
  forceCrush: 'choke',
  forceWound: 'choke',
  forceShock: 'lightning',
  chainLightning: 'lightning',
  lightningStream: 'lightning',
  forceThrow: 'throw',
};

/**
 * The area applications (m9-playtest8b ruling 7b, Jared): in a fight with more than one engaged foe they reach every engaged foe, each
 * rolling its own resistance or dodge against the user's roll. A Push-family wave throws each foe it beats (an impact of this severity,
 * a body slammed down, on top of the opening the Push gives on the current target); Chain Lightning strikes each foe it beats with the
 * Lightning's own damage. In a duel (one foe) they act on that foe as before. The severities are invented, to tune.
 */
export const AREA_APPLICATIONS: Readonly<Record<string, { effect: 'thrown'; severity: 1 | 2 } | { effect: 'lightning' }>> = {
  forceWave: { effect: 'thrown', severity: 1 },
  forceBlast: { effect: 'thrown', severity: 1 },
  forceBurst: { effect: 'thrown', severity: 1 },
  forceWind: { effect: 'thrown', severity: 1 },
  forceBellow: { effect: 'thrown', severity: 1 },
  forceShockwave: { effect: 'thrown', severity: 1 },
  forceScream: { effect: 'thrown', severity: 1 },
  forceRepulse: { effect: 'thrown', severity: 2 },
  forceDestruction: { effect: 'thrown', severity: 2 },
  chainLightning: { effect: 'lightning' },
};
/**
 * An area application's Force cost (ruling 7b; invented, to tune): the action's load x (1 + perFoe x each foe in its area past the first),
 * counted to at most maxFoes. 0.15 since m9-distances (brief D, D-721; was 0.3): six foes cost 1.75x a single-target use.
 */
export const AREA_COST = { perFoe: 0.15, maxFoes: 6 } as const;

// ---------------------------------------------------------------- the curriculum (section E)

export type CurriculumPhase = 'initiate' | 'padawan';
/** A curriculum entry: the technique, its weight in the share, and the first phase it is taught in. */
export interface CurriculumEntry {
  id: string;
  weight: number;
  from: CurriculumPhase;
}
const c = (id: string, weight: number, from: CurriculumPhase = 'padawan'): CurriculumEntry => ({ id, weight, from });

/**
 * The Jedi Order by Knighthood (section E): Move Object, Push, Pull, Grip (objects), Speed, Jump, Enhance Attribute, Control Pain,
 * Life Sense, Precognition, Mind trick, Heal Self. Barrier is a Push application and opens as soon as Push is known (the Initiates
 * learn it; the lore teaches it to children). Weights invented.
 */
const JEDI: readonly CurriculumEntry[] = [
  c('moveObject', 2, 'initiate'),
  c('push', 1.5, 'initiate'),
  c('jump', 1, 'initiate'),
  c('lifeSense', 1, 'initiate'),
  c('pull', 1),
  c('grip', 1),
  c('speed', 1),
  c('enhanceAttribute', 1),
  c('controlPain', 1),
  c('precognition', 1),
  c('mindTrick', 1),
  c('healSelf', 1),
];
/**
 * The Sith academies (section E): Push, Grip, Lightning (if Force Output allows), Speed, Jump, Enhance Attribute. Move Object is
 * added (D-709; kept by Jared, 3 Dec 2026, D-710: thrown objects and the saber throw, Vader's style).
 */
const SITH_LIST: readonly CurriculumEntry[] = [
  c('moveObject', 1.5, 'initiate'),
  c('push', 1.5, 'initiate'),
  c('jump', 1, 'initiate'),
  c('grip', 1.5),
  c('lightning', 1),
  c('speed', 1),
  c('enhanceAttribute', 1),
];

/** Archetype weights on the curriculum (section E): a multiplier per discipline, plus extra techniques. Invented. */
interface ArchetypeLean {
  disciplines: Partial<Record<Discipline, number>>;
  extra?: readonly CurriculumEntry[];
}
export const ARCHETYPE_LEAN: Readonly<Record<string, ArchetypeLean>> = {
  jediGuardian: { disciplines: { self: 2, telekinesis: 2 } },
  jediConsular: { disciplines: { mind: 2, healing: 2 }, extra: [c('healOthers', 1), c('tutaminis', 1)] },
  jediSentinel: { disciplines: { sense: 2 }, extra: [c('magnifySenses', 1)] },
  sithWarrior: { disciplines: { self: 2, telekinesis: 2 } },
  sithInquisitor: { disciplines: { energy: 3, mind: 2 }, extra: [c('mindTrick', 1)] },
};

/** The curriculum a path and archetype train, weights applied. Jedi and outsiders take the Jedi list; Sith the academies'. */
export function curriculumFor(path: string, archetype: string): readonly CurriculumEntry[] {
  const list = path === 'sith' ? SITH_LIST : path === 'jedi' || path === 'outsider' ? JEDI : [];
  if (!list.length) return [];
  const lean = ARCHETYPE_LEAN[archetype];
  const all = [...list, ...(lean?.extra ?? [])];
  return all.map((e) => {
    const d = TECHNIQUE_BY_ID.get(e.id)!.discipline;
    return { ...e, weight: e.weight * (lean?.disciplines[d] ?? 1) };
  });
}

/** The Order's Force blocks that carry the curriculum share (orderRequirements: the Force group activities of the trainee rows). */
export const CURRICULUM_ROWS: readonly string[] = ['initiate', 'padawan', 'acolyte', 'apprentice'];
export const CURRICULUM_PHASE_OF_ROW: Readonly<Record<string, CurriculumPhase>> = { initiate: 'initiate', acolyte: 'initiate', padawan: 'padawan', apprentice: 'padawan' };
