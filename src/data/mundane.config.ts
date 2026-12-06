// Sith against non-Force fighters (m9-sith-vs-mundane, Jared, 6 Dec 2026). Every number the brief marks "about" is a starting value to
// tune, never tuned past it without asking; the rest is marked invented. Legends basis: Boba Fett against Vader (Vader could not strike
// recklessly while carrying the carbonite casket; Fett survived the choke by sending the casket over the edge, and earlier feigned a fall
// and shot Vader off guard) and the lore's counters to a grip (SW_Force_Powers_Part2a F2, F7: "any break in concentration frees the
// target"; blinding the user, leaping away, Boba Fett's jetpack, pushing or shooting the user). The engine reading these is
// engine/forceHold.ts (holds, interrupts, the jetpack, the scene constraint) and engine/npcForce.ts (the Sith's choices). Pure data.

/**
 * The sustained attacks (brief 2b): a choke, a grip or lightning on someone who is not a Force user is held, exchange after exchange,
 * until it is broken or the victim is out. On a Force user they stay one action (resisted with Force Control, D-716).
 */
export const SUSTAINED_KINDS = ['choke', 'lightning'] as const;

/**
 * No resistance without the Force (brief 2): a non-Force target gets no roll against a choke, a grip, lightning, a Push or a Pull; it avoids
 * them only by line of sight, cover and range (the bands). It still dodges a thrown object or a thrown saber (brief 2a: "as now").
 */
export const NON_FORCE_DODGES: readonly string[] = ['throw', 'saberThrow'];
export type SustainedKind = (typeof SUSTAINED_KINDS)[number];

/**
 * A hold's cost and harm each exchange it is kept (invented). The holder pays `loadShare` of the power's load at standard effort each
 * exchange (through the backlash check). A choke takes `chokeShare` of the victim's maximum Vitality an exchange (x the effort, x the
 * strength factor: strength / `strengthAt`, held to `strengthClamp`); past Vitality the rest goes on as a wound to the throat (the head).
 * Lightning held does the lightning hit's own damage again each exchange.
 */
export const HOLD = { loadShare: 0.5, chokeShare: 0.25, strengthAt: 60, strengthClamp: [0.6, 1.4] as const } as const;

/** The means of breaking a Force user's concentration (brief 2b). */
export const INTERRUPT_MEANS = ['thermalDetonator', 'fragGrenade', 'flamethrower', 'rocket', 'blaster', 'feint', 'jetpackBurst', 'constraint'] as const;
export type InterruptMeans = (typeof INTERRUPT_MEANS)[number];

/**
 * Interrupt values (brief 2b, about): area weapons that force a move are best (thermal detonator, flamethrower, rocket about +4; a
 * grenade is read as one of them, my reading); a blaster is weaker (about +2); a feint about +0; a jetpack burst while choked about +0 and
 * risks a minor wound to the victim. Exploiting a scene constraint is Tactics plus about +6 (brief 3), not Willpower.
 */
export const INTERRUPT_VALUE: Readonly<Record<InterruptMeans, number>> = { thermalDetonator: 4, fragGrenade: 4, flamethrower: 4, rocket: 4, blaster: 2, feint: 0, jetpackBurst: 0, constraint: 6 };
export const INTERRUPT_TEXT: Readonly<Record<InterruptMeans, string>> = {
  thermalDetonator: 'thermal detonator',
  fragGrenade: 'grenade',
  flamethrower: 'flamethrower',
  rocket: 'rocket',
  blaster: 'blaster',
  feint: 'feint',
  jetpackBurst: 'jetpack burst',
  constraint: 'what they protect',
};
/** Area weapons: they force a move whether or not they hit (brief 2b). A thermal detonator is spent when thrown; the rest are not (invented). */
export const AREA_MEANS: readonly InterruptMeans[] = ['thermalDetonator', 'fragGrenade', 'flamethrower', 'rocket'];
export const SINGLE_USE_MEANS: readonly InterruptMeans[] = ['thermalDetonator', 'fragGrenade'];
/**
 * A skilled Force user stops a blaster shot while holding the attack (brief 2b): from Force Control about 50, a roll of the better of its
 * blade (form level, saber in hand) and its Force Control against the shooter's Blaster; a success means no interrupt.
 */
export const BLASTER_STOP = { forceControlFrom: 50 } as const;
/** A jetpack burst while choked (brief 2b): this chance of a minor wound to the victim (impact), win or lose (invented). */
export const JETPACK_BURST_WOUND = 0.35;

/** Possession catalog rows that give an interrupt means (the player's carried items). A heavy repeater is not an area weapon. */
export const MEANS_BY_ITEM: Readonly<Record<string, InterruptMeans>> = { thermalDetonator: 'thermalDetonator', fragGrenade: 'fragGrenade', concussionGrenade: 'fragGrenade', flamethrower: 'flamethrower' };

/**
 * The means NPCs carry (invented, by Legends habit): Mandalorians the flamethrower and a jetpack (Shae Vizla's twin-thruster pack, the GGW
 * armour), bounty hunters a thermal detonator, soldiers and line troopers a grenade (the elites too). Every armed fighter has its blaster
 * when it carries one, and anyone a feint.
 */
export const MEANS_BY_ARCHETYPE: Readonly<Record<string, readonly InterruptMeans[]>> = {
  mandalorian: ['flamethrower'],
  bountyHunter: ['thermalDetonator'],
  soldier: ['fragGrenade'],
};
export const MEANS_BY_MINION_KIND: Readonly<Record<string, readonly InterruptMeans[]>> = {
  mandalorian: ['flamethrower'],
  trooper: ['fragGrenade'],
  eliteTrooper: ['thermalDetonator'],
};
/** Grenades and detonators carried: this many of each single-use means (invented). */
export const SINGLE_USE_COUNT = 2;

/**
 * Jetpacks (brief 2c): a thrust rating by model, in d20 points (invented; Legends names). The Z-6 is Boba Fett's (Mitrinomon), the JT-12
 * Jango Fett's; the twin-thruster pack is Shae Vizla's GGW armour's; a rocket pack is the cheap civilian kind (the price lists' Jumper,
 * DSP-5). A model is read from the item's name; a jetpack with no model named is a Z-6-class pack.
 */
export const JETPACK_MODELS: Readonly<Record<string, { name: string; thrust: number; words: RegExp }>> = {
  twinThruster: { name: 'twin-thruster jetpack', thrust: 6, words: /twin|mandalorian|vizla|beskar/i },
  z6: { name: 'Z-6 jetpack', thrust: 5, words: /z-?6|mitrinomon/i },
  jt12: { name: 'JT-12 jetpack', thrust: 4, words: /jt-?12|jaig/i },
  rocketPack: { name: 'rocket pack', thrust: 2, words: /rocket pack|jumper|dsp|leaper|screamer|swiftsure|whisper/i },
};
export const JETPACK_DEFAULT_MODEL = 'z6';
/** The jetpack's catalog row and the minion kind that flies one by default (Mandalorians, the twin-thruster pack). */
export const JETPACK_ITEM = 'jetpack';
export const JETPACK_BY_MINION_KIND: Readonly<Record<string, string>> = { mandalorian: 'twinThruster' };
export const JETPACK_BY_ARCHETYPE: Readonly<Record<string, string>> = { mandalorian: 'twinThruster' };

/**
 * Jetpack recovery from a Push or a Pull (brief 2c): only already lit and airborne; only a very skilled flyer (no jetpack skill exists:
 * the mean of Agility and Tactics, at least `skillFrom`, about 60); d20 + skill / 10 + thrust against d20 + the Push's power / 10. Never
 * against one that overpowers the thrust: power / 10 at least `overpowerBy` above the thrust (invented), or a heavy or all-out Push from a
 * strong user (strength at least `strongUser`, invented). Never against a choke, lightning or a grip.
 */
export const JETPACK_RECOVERY = { skillFrom: 60, overpowerBy: 4, strongUser: 60 } as const;

/**
 * Scene constraints (brief 3, the casket rule): something the Force user must protect. Uncommon: set only from a mission's stage, a named
 * NPC's scene or the narrator's words, validated by code. While it holds the NPC strikes no reckless blows (no aggressive stance, no
 * heavy effort) and uses no lethal Force that would break it (lightning, a Force throw, a saber throw).
 */
export type ConstraintKind = 'cargo' | 'captive' | 'cover';
export const CONSTRAINT_TEXT: Readonly<Record<ConstraintKind, string>> = { cargo: 'cargo it must keep whole', captive: 'a captive it needs alive', cover: 'cover it must keep' };
export const CONSTRAINT_WORDS: readonly (readonly [RegExp, ConstraintKind])[] = [
  [/\b(captive|prisoner|hostage|alive|charge)\b/i, 'captive'],
  [/\b(cover|disguise|secret|unseen|quiet)\b/i, 'cover'],
  [/\b(cargo|casket|carbonite|crate|holocron|artifact|artefact|package|data|case|relic|device)\b/i, 'cargo'],
];
/** The Force powers a constraint forbids the NPC (lethal around what it protects) and the effort it never uses (reckless). */
export const CONSTRAINT_FORBIDS: readonly string[] = ['lightning', 'throw', 'saberThrow'];
/**
 * Mission stages that may carry one (my reading of "specific missions"): the captor of a rescue needs the captives alive; an ambush on an
 * escort wants the charge alive. Only when a Force user is among that fight's opponents, at this chance (invented, rare).
 */
export const MISSION_CONSTRAINTS: Readonly<Record<string, { kind: ConstraintKind; what: string; chance: number }>> = {
  'rescue:free': { kind: 'captive', what: 'the captives', chance: 0.5 },
  'escort:ambush': { kind: 'captive', what: 'your charge', chance: 0.5 },
};

/**
 * The Sith against non-Force foes (brief 4). Inquisitors fight almost entirely with the Force: their reliance against a non-Force foe is
 * about doubled (`inquisitorMult`, at most `maxReliance`), and attacks that cannot be countered (a choke, lightning, a hard Push into the
 * terrain) are favoured (`uncounterable` on their weight, `counterable` on the rest). Warriors: about 75% have blade pride and open with the
 * blade, turning to the Force only when pressed; the rest, the powerful and composed, go to the Force first (as an Inquisitor, x`forceFirstMult`).
 * Acolytes as Warriors (their smaller meter is the less Force to spend).
 */
export const SITH_VS_MUNDANE = {
  inquisitorMult: 2,
  forceFirstMult: 2,
  maxReliance: 0.9,
  uncounterable: 2,
  counterable: 0.5,
} as const;
/** The powers no non-Force fighter can counter once they land (brief 4): only avoided (cover, range) or interrupted. */
export const UNCOUNTERABLE: readonly string[] = ['choke', 'lightning', 'push'];

/**
 * Blade pride (brief 4, invented shares tuned to about 75% pride): the chance a Warrior (or acolyte) is Force-first by temperament, times
 * a Force Control factor (`fcFloor` at `fcLow` or less, 1 at `fcHigh` or more, linear between). Calm and disciplined fighters are the
 * composed; a Marauder's rage is all blade.
 */
export const FORCE_FIRST = {
  byTemperament: { calm: 1, disciplined: 1, ordinary: 0.6, reckless: 0.2, marauder: 0 } as Readonly<Record<string, number>>,
  fcLow: 25,
  fcHigh: 60,
  fcFloor: 0.5,
} as const;

/**
 * Pressed (brief 4): a proud fighter turns to the Force once pressure reaches `breakAt`; each exchange adds `behind` when the track is
 * against it, `hurt` when badly hurt; an interruption (a hold broken, a constraint exploited) presses it at once. Against a group of
 * non-Force foes the pressure builds `groupMult` times as fast (about twice as soon on average).
 */
export const PRIDE = { breakAt: 3, behind: 1, hurt: 2, groupMult: 2 } as const;
