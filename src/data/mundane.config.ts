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
  // Mandalorian kit (m9-overnight 4.2e): the flamethrower, wrist rockets and thermal detonators, with the jetpack and beskar by era.
  mandalorian: ['flamethrower', 'rocket', 'thermalDetonator'],
  bountyHunter: ['thermalDetonator'],
  soldier: ['fragGrenade'],
};
export const MEANS_BY_MINION_KIND: Readonly<Record<string, readonly InterruptMeans[]>> = {
  mandalorian: ['flamethrower', 'rocket', 'thermalDetonator'],
  trooper: ['fragGrenade'],
  eliteTrooper: ['thermalDetonator'],
};
/** Grenades and detonators carried: this many of each single-use means (invented). */
export const SINGLE_USE_COUNT = 2;
/**
 * A Mandalorian's kit, used up for the fight (m9-overnight-followup 3, Jared: about 1-2 detonators and one flamethrower tank): uses of each
 * means (a tank is AREA_ATTACK.uses.flamethrower bursts). The game's Mandalorians, named and minions, carry the regular kit; the elite is
 * the measured type (Tactics 75). Was: 2 detonators, 2 rockets and 3 bursts (the elite type 3 detonators, 2 grenades).
 */
export const MANDALORIAN_KIT = {
  regular: { thermalDetonator: 1, rocket: 1, flamethrower: 2 },
  elite: { thermalDetonator: 2, rocket: 2, flamethrower: 2 },
} as const satisfies Readonly<Record<string, Partial<Record<InterruptMeans, number>>>>;
/** The kit counts by archetype or minion kind (the rest: SINGLE_USE_COUNT of each single-use means, the rest as AREA_ATTACK.uses). */
/**
 * An elite fights this many fighting-level points above a matched regular (m9-overnight-followup 3, Jared: the elite level step, both
 * directions; invented, tuned): the measured Mandalorian elite type, the player's elite soldier and the NPC elite alike.
 */
// m9-mandalorian-kit 9 (D-738): 4, was 8. The elite's vambraces and melee (brief 3) made it far stronger in blade reach; at 8 a Knight won
// 58% against one elite (target 70-75) and 8% against two.
export const ELITE = { step: 4 as number };
export const KIT_COUNTS: Readonly<Record<string, Partial<Record<InterruptMeans, number>>>> = { mandalorian: MANDALORIAN_KIT.regular };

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
 * Fighting airborne (m9-overnight-followup 3, Jared): a non-Force fighter on a lit jetpack boosts back out of blade reach when a Force user
 * closes into it (engine/duel.ts movementPhase): a skilled flyer (JETPACK_RECOVERY.skillFrom; the elites) every time it can, others at
 * `unskilledChance` (invented). The recovery limits are unchanged.
 */
export const AIRBORNE = { skilledChance: 1, unskilledChance: 0.5 } as const;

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

// ---------------------------------------------------------------- m9-overnight part 4: a soldier's real chance (Jared, 6 Dec 2026)
// Lore basis: Mandalorians are the template for soldiers against Force users (the biggest arsenal, built to fight Jedi); Jango Fett killed
// several Jedi in quick succession; Jace Malcom closed on Malgus and set off a grenade between them; Fett's casket gambit made Vader break off.

/**
 * Area weapons (brief 2a): no lightsaber deflects them. The thrower's roll: d20 + its fighting level / 10 + `bonus` (invented). The Force
 * user gets clear (an Agility roll, d20 + Agility / 10), raises a barrier (the usual reflex rules, threat `explosion`; fire for a
 * flamethrower), or rarely Pushes a thrown detonator or grenade back: tried with `pushBack.chance` (about rare; invented 0.15) by a Push user,
 * a Push roll against the throw at `pushBack.penalty` (invented -4); a success lands the blast on the thrower's side. A hit is the hazard of
 * `hazard` at `severity` (1-3, the hazard table). Reach: a flamethrower only engaged or close (invented); the rest to medium.
 */
export const AREA_MEANS_ACTIVE = ['thermalDetonator', 'fragGrenade', 'flamethrower', 'rocket'] as const;
export type AreaMeans = (typeof AREA_MEANS_ACTIVE)[number];
export const AREA_ATTACK = {
  // Tuned once (m9-overnight 4.3; first build +2/+1/+2/+1 and severities 3/2/2/2 gave a veteran 37.5% and a regular Mandalorian 50% against a
  // matched Knight-level Warrior, targets about 5-8% and 10%).
  bonus: { thermalDetonator: 0, fragGrenade: 0, flamethrower: 0, rocket: 0 } as Readonly<Record<AreaMeans, number>>,
  severity: { thermalDetonator: 2, fragGrenade: 1, flamethrower: 1, rocket: 1 } as Readonly<Record<AreaMeans, 1 | 2 | 3>>,
  hazard: { thermalDetonator: 'explosion', fragGrenade: 'explosion', flamethrower: 'fire', rocket: 'explosion' } as Readonly<Record<AreaMeans, 'explosion' | 'fire'>>,
  reach: { thermalDetonator: ['engaged', 'close', 'short', 'medium'], fragGrenade: ['engaged', 'close', 'short', 'medium'], flamethrower: ['engaged', 'close'], rocket: ['engaged', 'close', 'short', 'medium', 'long'] } as Readonly<Record<AreaMeans, readonly string[]>>,
  pushBack: { chance: 0.15, penalty: -4 },
  /**
   * A hit's damage times this (m9-overnight-followup 1, invented): tuned so the soldier rows reach their targets alone (1.0 and 1.3 left a
   * veteran at 4.2% against a matched Knight-level foe, target 5-8; 1.6 and 1.7 measured alike; 1.8 jumped to 28% and is past a cliff).
   */
  harm: 1.6 as number,
  /** A hit moves the track this many steps toward the thrower (invented). */
  advantage: 1,
  /** Uses carried of the weapons that are not single-use charges (invented): wrist rockets, flamethrower bursts of fuel. */
  // One flamethrower tank is 2 bursts (m9-overnight-followup 3; was 3).
  uses: { rocket: 2, flamethrower: 2 } as Readonly<Partial<Record<AreaMeans, number>>>,
} as const;
export const AREA_TEXT: Readonly<Record<AreaMeans, string>> = { thermalDetonator: 'thermal detonator', fragGrenade: 'grenade', flamethrower: 'flamethrower', rocket: 'wrist rocket' };

/**
 * A point-blank gambit (brief 2d, Jace Malcom against Malgus): in blade reach, a Tactics roll (d20 + Tactics / 10) against the Force user's
 * (d20 + its fighting level / 10) to set off a grenade or charge between them. A success: both take a heavy blast (`severity`), the user's
 * wound at least as bad as the Force user's. A failure: knocked aside, an opening for the Force user (invented). A last-ditch play: it spends
 * a single-use charge.
 */
export const GAMBIT = { severity: 3 as const };

/**
 * Holding range (brief 2b): a non-Force fighter with Tactics from `tacticsFrom` (invented, 50) keeps a Force user at short or medium range:
 * each closing move from there is a Tactics roll (d20 + Tactics / 10, + `coverBonus` in cover; invented 2) against the Force user's (d20 +
 * its fighting level / 10); a success holds it where it was.
 */
export const RANGE_HOLD = { tacticsFrom: 50, coverBonus: 2, bands: ['short', 'medium'] as readonly string[] } as const;

/**
 * Beskar (brief 2f, preliminary): about +4 on defence rolls against lightsaber strikes for a fighter wearing it (saberResistant armour). A saber
 * user may strike at the gaps: no +4, but about -2 on the strike. NPC saber users switch to precision once they have seen beskar hold.
 */
export const BESKAR = { defence: 4, precisionPenalty: -2 } as const;

/** Re-gripping (brief 4): after a hold is broken, the Force user cannot grip that target again for about this many exchanges. */
export const REGRIP_WAIT = 2;

/**
 * A partner between two non-Force fighters (m9-overnight-followup 1, Jared, 7 Dec 2026): its help on the player's rolls is about +1 (not
 * the +2 of an ally beside a Force user, STAGE_RULES.allyBonus), and it breaks a Force user's hold only with an attack that lands or forces
 * a move: an area weapon's blast or fire in the Force user's position on a won roll, or a blaster shot or a blow that hits (wins by the
 * strike margin, STRIKE_MIN_MARGIN), never any attack.
 */
export const PARTNER = { helpBetweenMundane: 1 } as const;

/**
 * Both directions (m9-overnight-followup 3, Jared, 7 Dec 2026): a non-Force NPC uses the soldier's tools against a Force-user player by the
 * same rules and skill. Before the exchange's blows, badly hurt (Vitality at most `gambitHurt` of its maximum) in blade reach with a charge
 * and Tactics from `gambitTacticsFrom`, it sets off the point-blank gambit; else, with an area weapon that reaches the player, it throws or
 * fires it at `areaChance` an exchange, the first of `order` it has (invented: the measure's player soldier uses one every other exchange
 * and the gambit at 35% Vitality from Tactics 45). Holding range, beskar and precision strikes, the jetpack's recovery and the victim's
 * interrupts on the player's holds read the NPC's own Tactics, armour, pack and kit as they read the player's.
 */
export const NPC_TOOLS = {
  areaChance: 0.2,
  gambitHurt: 0.35,
  gambitTacticsFrom: 45,
  /**
   * The Force user's side (m9-overnight-followup 3): against a non-Force foe with an area weapon left, a deliberate barrier is a choice at
   * this times its usual weight (the NPC policy and the measured player alike; invented). Its costs are the held shield's: the load to raise
   * it, wear by each blast's weight (an explosion counts double), collapse when spent.
   */
  barrierWeight: 2 as number,
  /** No area weapon into a shield the player holds up (invented): a soldier keeps the charge for when it is down. */
  holdForShield: true as boolean,
  /** The area-weapon chance an exchange for a soldier with an ally still standing (invented; tuned for the pair rows). */
  groupAreaChance: 0 as number,
  order: ['thermalDetonator', 'rocket', 'flamethrower', 'fragGrenade'] as readonly AreaMeans[],
} as const;

// ---------------------------------------------------------------- m9-mandalorian-kit (Jared, 7 Dec 2026; D-738)
// Lore basis: Mandalorians fight Jedi from range and with tools built for it; Jango Fett kept his distance from Obi-Wan on Kamino and bound
// his wrists with a whipcord; only elites and named Mandalorians take on a Jedi in melee. Numbers marked "about" are the brief's starting
// values, tuned within their ranges; the rest are invented.

/** Cover's weight by the object's size, not its type (brief 1): light (small crates, barrels, loose debris), heavy (large crates, stacked cargo, consoles), rooted (shipping containers, walls, pillars, bolted machinery, vehicles). */
export type CoverWeight = 'light' | 'heavy' | 'rooted';
export const COVER_RANK: Readonly<Record<CoverWeight, number>> = { light: 0, heavy: 1, rooted: 2 };
/**
 * Cover against a Push (brief 1, the D-737 trial version kept for good): a Push meets the cover before the person behind it. Its power is the
 * Push's level x its effort (FORCE_EFFORT: standard 1, heavy 2, all-out 3.5). Light cover is shoved aside under `driveFrom` (the cover is
 * gone, the person stays), and from it is driven into the person behind: one band less than a direct Push, no knock-down, an impact one
 * severity less. Heavy cover stops a Push under `heavyMoves`; rooted cover under `rootedMoves`; a Push that can move it drives it as light
 * cover is driven (invented, the D-737 values). Both directions.
 */
export const COVER_PUSH = { driveFrom: 60, heavyMoves: 100, rootedMoves: 250 } as const;

/**
 * Mandalorian doctrine against a Force user (brief 2, both directions; the doctrine is Mandalorian only): they hold range at short and
 * medium (`bands`, the holding-range roll's), regulars and elites alike (no Tactics threshold), at +`rangeBonus` (about 3); and they back off
 * when a Force user closes into blade reach (`backOff`): on a lit jetpack the boost (AIRBORNE, as it was: a skilled flyer always, others
 * half the time; tried and dropped: the doctrine always trying it, item 1's regular 14.6% against about 10), on foot back to the next cover
 * on the same roll. They take the heaviest cover the place has out of blade reach where it has any (brief 1).
 */
export const DOCTRINE = { rangeBonus: 3 as number, bands: ['short', 'medium'] as readonly string[], backOff: true as boolean };

/**
 * Vibroblades (brief 3): standard Mandalorian kit; vibroswords rarer (too bulky for everyone; `swordShare`). A fighter whose primary weapon is
 * ranged draws its blade in blade reach when its melee is at least as good as firing in melee (the blade's level at least the ranged
 * level less `drawGap`, the -2 of firing in melee). An ordinary blade (neither cortosis nor beskar) meeting a lightsaber is cut through: its
 * parry fails (`cutParry` on that defence, about a failed parry; invented -4) and the blade is lost; struck with and parried, it is lost too.
 * Beskar gauntlets and vambraces (`guard`, elites and named Mandalorians) turn the saber: the parry holds and the blade is kept. Elites carry a
 * beskar or cortosis blade at `eliteResistantShare`.
 */
export const VIBROBLADE = { drawGap: 20, cutParry: -4 as number, swordShare: 0.15, eliteResistantShare: 0.3 } as const;
export type BladeMaterial = 'ordinary' | 'cortosis' | 'beskar';

/**
 * The whipcord (brief 4; Jango Fett on Kamino): a gauntlet's ranged entangle at short or close range. The roll: d20 + the thrower's fighting
 * level / 10 against the target's d20 + fighting level / 10. A hit binds the target's arms (or saber arm) for the next exchange: no attack, and
 * `bindDefence` (about -3) on its defence. The target frees itself by cutting the cord (that next action, with a lightsaber) or with the
 * Force: a Push or a pull on the cord's wielder frees it at once. `uses` a fight (one or two). An NPC throws it at a Force user in reach at
 * `chance` an exchange (invented), before an area weapon; with an ally still standing at `groupChance` (as NPC_TOOLS.groupAreaChance).
 */
export const WHIPCORD = { bands: ['close', 'short'] as readonly string[], bindDefence: -3 as number, uses: { regular: 1, elite: 2 }, chance: 0.35 as number, groupChance: 0 as number };

/**
 * Slugthrowers and kinetic rounds (brief 5): solid rounds cannot be deflected back. A lightsaber still blocks them at `blockDefence` (about
 * -2; D-200's rapid-fire and scatter-shot -1 on top), and a blocked slug at engaged or close range turns to molten spray: a minor burn at
 * `sprayChance` (invented). Mandalorians carry one alongside the blaster (regulars `carry.regular` of the time, elites `carry.elite`) and
 * switch to it once they have seen a Force user deflect bolts back. Not Mandalorian-only: any fighter with one does the same.
 */
export const SLUG_BLOCK = { blockDefence: -2 as number, sprayChance: 0.25 as number, sprayBands: ['engaged', 'close'] as readonly string[] };
// Tuned (m9-mandalorian-kit 9): regular 0.2 and elite 0.6 (first build 0.4 and 0.85: a Knight won 87% against one regular, 49% one elite).
export const KINETIC_CARRY = { regular: 0.2 as number, elite: 0.6 as number };

/**
 * Basilisk war droids (brief 7; Mandalorian war mounts of the Mandalorian Wars, about 4,017 to 3,960 BBY): the minion kind
 * basiliskWarDroid (data/npcGen.config) inside its years only. Each comes with its rider, a Mandalorian minion in its group: two targets. Too
 * heavy to Push directly (as rooted cover: COVER_PUSH.rootedMoves), but it can be crippled (taken out as a minion is). A named Mandalorian in
 * those years rides one into a fight at `mountChance` (invented, rare), seeded per fight.
 */
export const BASILISK = { kind: 'basiliskWarDroid', rider: 'mandalorian', mountChance: 0.1 as number, eras: [[-4017, -3959]] as readonly (readonly [number, number])[] };
