// Ship classes as data (Jared, 2026-11-25; D-505; docs-v2/spec/combat-scales.md). Armament: SW_Starships_Classes.md, "Class
// armament and shields". What no source gives is filled from comparable ships (ruling 2, 23 Nov 2026) and listed in the built
// class's `invented` (engine/ships.ts adds the curve-filled fields). `weak`: 2014 FFG armament counts, kept (ruling 7).
// Arc splits are lore or game only where a note says so; the rest are invented.

export const FACINGS = ['fore', 'aft', 'port', 'starboard'] as const;
export type Facing = (typeof FACINGS)[number];
export type Arc = Facing | 'all';
export const SHIP_KINDS = ['fighter', 'freighter', 'corvette', 'frigate', 'heavyCruiser', 'starDestroyer', 'battleship', 'battlecruiser', 'dreadnought'] as const;
export type ShipKind = (typeof SHIP_KINDS)[number];
/** A dedicated carrier has few weapons and weak shields; a warship-carrier is a real warship (lore, ROTS ICS). */
export type ShipRole = 'fighter' | 'interceptor' | 'bomber' | 'freighter' | 'warship' | 'warshipCarrier' | 'carrier' | 'escort' | 'command';

export interface Mount {
  weapon: string;
  /** Bolts a mount fires in a volley (a dual turret 2, an octuple barbette 8). */
  barrels: number;
  arcs: Partial<Record<Arc, number>>;
  /** A crewed turret (freighters): any direction. */
  turret?: boolean;
  /** Warheads a tube carries. */
  ammo?: number;
  /** Guns with power settings (DBY-827: seven, lore). */
  settings?: boolean;
}

/** A hangar slot: the class it carries, and the classes that stand in for it when it is out of service (sourced alternatives). */
export interface HangarSlot {
  classId: string;
  count: number;
  or?: readonly string[];
  /** The basis of the stand-ins (a source or a ruling). */
  why?: string;
}

export interface ShipSpec {
  id: string;
  name: string;
  kind: ShipKind;
  role: ShipRole;
  /** In service, calendar years (negative = BBY); absent = no start or end on record. */
  from?: number;
  to?: number;
  len?: number;
  /** The length used for the curves when none is on record (a comparable ship's). */
  like?: number;
  /** Rated shields and hull: game stats (SBD, RU), or a comparable ship's where `invented` says so. */
  sbd?: number;
  ru?: number;
  /** Multipliers on the curve where nothing rates it. */
  shieldX?: number;
  hullX?: number;
  watts?: number;
  generators?: number;
  hardy?: boolean;
  weapons: readonly Mount[];
  /**
   * The fighter complement. Read by year (m9-fix-ships2, D-629): a slot flies its class when that class is in service, else the
   * first of `or` in service, else it stays empty (engine/ships.ts, hangarAt).
   */
  hangar?: readonly HangarSlot[];
  /** On piloting and evasion rolls. */
  handling: number;
  /** Sublight, 0-10, for who sets the range; 5 when absent. */
  speed?: number;
  /** Almost all the reactor to the guns (the Venator, lore). */
  trueWarship?: boolean;
  /** Guns on the flanks also bear ahead, and the ship is poor in close broadsides (lore). */
  wedge?: boolean;
  /** Two arcs bear on any target, all of them on several (Mon Calamari, lore). */
  allRound?: boolean;
  longTargeting?: boolean;
  /** Shield domes on a command tower. */
  domes?: number;
  decoys?: boolean;
  /** On the battle map. */
  letter: string;
  weak?: boolean;
  invented?: readonly string[];
  note?: string;
  /** How the years were set when the source gives none (m9-playtest5 ruling e): "dated by first appearance" and the work. Absent: the source's. */
  dated?: string;
  /** A generic, unnamed ship of its kind (m9-ships-gap2, D-700): no class on record, plain stats, never named to the narrator or the player. */
  generic?: boolean;
}

type Split = Partial<Record<Arc, number>>;
const even = (n: number): Split => ({ fore: n / 4, aft: n / 4, port: n / 4, starboard: n / 4 });
const flanks = (n: number): Split => ({ port: n / 2, starboard: n / 2 });
const ahead = (n: number): Split => ({ fore: n });
const forward = (n: number): Split => ({ fore: n * 0.4, port: n * 0.25, starboard: n * 0.25, aft: n * 0.1 });
const allArcs = (n: number): Split => ({ all: n });
const m = (weapon: string, barrels: number, arcs: Split, over: Partial<Mount> = {}): Mount => ({ weapon, barrels, arcs, ...over });

/** Guns in a battery where a game book counts batteries (invented). */
const BATTERY = 4;

const CC = -22;
const CE = -19;

/**
 * Republic-era first use from the last pre-August-2008 Wookieepedia revisions (m9-fix-yularen, D-627; the 24 Nov ruling: for
 * Clone Wars subjects pre-2008 sources are primary and The Clone Wars (2008) loses on dates). Venator 20 BBY (oldid 2100423,
 * 30 Jul 2008; TCW's 22 loses); Acclamator ~22 BBY (2098662); Victory I 20 BBY (2102388); Victory II 19 BBY (2039759);
 * Imperial I ~19 BBY (2100226); ARC-170 20 BBY (2088077; TCW shows it from 22); V-wing 19 BBY (2089639); BTL Y-wing: "too late"
 * for the war, in service by 18 BBY (2101914, Starships of the Galaxy 2007; its Clone Wars use is cited to TCW only); CR90
 * before 22 BBY (2101898). The Acclamator stands before the Dreadnaught so it is the Republic's heavy cruiser of the war.
 */

const FIGHTERS: readonly ShipSpec[] = [
  { id: 'aurek', name: 'Aurek-class tactical strikefighter', kind: 'fighter', role: 'fighter', from: -4015, to: -1000, len: 9.2, sbd: 40, ru: 18, handling: 2, letter: 'f', weapons: [m('heavyLaser', 2, ahead(1)), m('torpedo', 1, ahead(2), { ammo: 3 })], invented: ['shields', 'hull', 'dates'], note: 'armament: game (KOTOR CG); pools after the X-wing' },
  { id: 'sithFighter', name: 'Sith fighter (Star Forge)', kind: 'fighter', role: 'interceptor', from: -3959, to: -3956, len: 7, sbd: 0, ru: 14, handling: 3, letter: 'f', weapons: [m('laser', 2, ahead(1))], invented: ['shields', 'hull', 'weapons'], note: 'after the TIE/LN; to the destruction of the Star Forge, 3,956 BBY (m9-fix-ships3)' },
  { id: 'davaab', name: 'Davaab-type starfighter', kind: 'fighter', role: 'fighter', from: -3976, to: -3950, len: 8.8, sbd: 30, ru: 16, handling: 2, letter: 'f', weapons: [m('laser', 2, ahead(1)), m('missile', 1, ahead(1), { ammo: 4 })], invented: ['shields', 'hull', 'weapons'], note: 'invented throughout' },
  { id: 'liberator', name: 'Liberator-class starfighter', kind: 'fighter', role: 'fighter', from: -3700, to: -3600, like: 12, sbd: 45, ru: 18, handling: 2, letter: 'f', weapons: [m('laser', 2, ahead(1)), m('torpedo', 1, ahead(1), { ammo: 4 })], invented: ['shields', 'hull', 'weapons'], note: '2 lasers (game stat); the rest after the Aurek' },
  { id: 'supremacy', name: 'Mark VI Supremacy-class starfighter', kind: 'fighter', role: 'interceptor', from: -3681, to: -3600, like: 10, sbd: 15, ru: 14, handling: 3, speed: 8, letter: 'f', weapons: [m('laser', 2, ahead(1)), m('laser', 2, ahead(1))], invented: ['length', 'shields', 'hull', 'dates'], note: "the reconstituted Sith Empire's interceptor (ISF or Mk. VI interceptor): 4 laser cannons (2 wingtip, 2 chin), minimal shields, no missiles, powerful twin ion engines, swarm tactics; Sluis Van, Alderaan, Ziost, the Sacking of Coruscant; later flown by the Eternal Alliance fleet (KOTFE years, a reading). The page gives no dates: 3,681-3,600 BBY, a reading (m9-fix-ships3b, amends D-631): the Great Galactic War on, and still flying with the Eternal Alliance after 3,630, so the Empire's fighter through the end of its carriers' service in the data" },
  { id: 'extinction', name: 'B28 Extinction-class bomber', kind: 'fighter', role: 'bomber', from: -3681, to: -3600, like: 14, sbd: 40, ru: 34, handling: -1, letter: 'b', weapons: [m('laser', 2, ahead(1)), m('torpedo', 1, ahead(2), { ammo: 4 })], invented: ['shields', 'hull', 'weapons'], note: 'after the Y-wing and the TIE bomber' },
  { id: 'vulture', name: 'Vulture-class droid starfighter', kind: 'fighter', role: 'interceptor', from: -32, to: CE, like: 4, sbd: 0, ru: 8, handling: 2, letter: 'f', weapons: [m('lightLaser', 4, ahead(1))], invented: ['shields', 'hull', 'weapons'], note: "not in the lore files' tables; after the TIE/LN" },
  { id: 'delta7', name: 'Delta-7 Aethersprite', kind: 'fighter', role: 'interceptor', from: CC, len: 8, sbd: 30, ru: 12, handling: 4, letter: 'f', weapons: [m('laser', 4, ahead(1))], invented: ['shields', 'hull'], note: 'the Jedi fighter: 2 twin laser cannons, a booster ring for hyperspace; first use 22 BBY (pre-TCW revision, oldid 2099731)' },
  { id: 'v19', name: 'V-19 Torrent', kind: 'fighter', role: 'fighter', from: CC, to: CE, len: 6, sbd: 30, ru: 14, handling: 2, letter: 'f', weapons: [m('laser', 2, ahead(1)), m('missile', 1, ahead(2), { ammo: 4 })], invented: ['shields', 'hull', 'missile load', 'retirement'], note: "the Republic's clone assault fighter of the war, a predecessor of the V-wing: 2 blaster cannons, 2 concussion missile launchers, Class 1; first use 22 BBY (pre-TCW revision, oldid 2089396)" },
  { id: 'z95', name: 'Z-95 Headhunter', kind: 'fighter', role: 'fighter', from: -40, len: 11.8, sbd: 40, ru: 20, handling: 1, letter: 'f', weapons: [m('laser', 2, ahead(1)), m('missile', 1, ahead(2), { ammo: 4 })], invented: ['dates', 'shields', 'hull', 'missile load'], note: 'Incom/Subpro, designed years before the Invasion of Naboo (no first-use date; read as 40 BBY); Republic users, later private and low-priority forces; 2 lasers, 2 concussion missile launchers (pre-TCW revision, oldid 2080262). The TCW "clone Z-95" is not used' },
  { id: 'arc170', name: 'ARC-170', kind: 'fighter', role: 'bomber', from: -20, like: 14, sbd: 70, ru: 36, handling: 0, letter: 'f', weapons: [m('laser', 2, ahead(1)), m('laser', 2, { aft: 1 }, { turret: true }), m('torpedo', 1, ahead(1), { ammo: 6 })], invented: ['shields', 'hull'], note: 'armament lore; pools after the Y-wing' },
  { id: 'vwing', name: 'Alpha-3 Nimbus V-wing', kind: 'fighter', role: 'interceptor', from: CE, like: 8, sbd: 30, ru: 14, handling: 3, letter: 'f', weapons: [m('lightLaser', 4, ahead(1))], invented: ['shields', 'hull'], note: 'two light twin lasers (ROTS ICS)' },
  { id: 'xwing', name: 'T-65 X-wing', kind: 'fighter', role: 'fighter', from: -1, like: 12, sbd: 50, ru: 20, handling: 2, letter: 'f', weapons: [m('laser', 4, ahead(1)), m('torpedo', 1, ahead(2), { ammo: 3 })], invented: ['dates'] },
  { id: 'ywing', name: 'BTL Y-wing', kind: 'fighter', role: 'bomber', from: -18, like: 16, sbd: 75, ru: 40, handling: -1, letter: 'b', weapons: [m('laser', 2, ahead(1)), m('lightIon', 2, allArcs(1), { turret: true }), m('torpedo', 1, ahead(2), { ammo: 4 })] },
  { id: 'awing', name: 'RZ-1 A-wing', kind: 'fighter', role: 'interceptor', from: -1, like: 10, sbd: 50, ru: 14, handling: 4, letter: 'f', weapons: [m('laser', 2, ahead(1)), m('missile', 1, ahead(2), { ammo: 6 })], invented: ['dates'] },
  { id: 'bwing', name: 'A/SF-01 B-wing', kind: 'fighter', role: 'bomber', from: 0, like: 17, sbd: 100, ru: 60, handling: -1, letter: 'b', weapons: [m('heavyLaser', 1, ahead(1)), m('autoblaster', 2, ahead(1)), m('lightIon', 3, ahead(1)), m('torpedo', 1, ahead(2), { ammo: 4 })], note: '8 torpedoes: the most-cited load (SotG 2001, CCS); ruling 6' },
  { id: 'tieln', name: 'TIE/LN', kind: 'fighter', role: 'interceptor', from: -19, like: 6, sbd: 0, ru: 9, handling: 3, letter: 'f', weapons: [m('laser', 2, ahead(1))], invented: ['dates'] },
  { id: 'tiein', name: 'TIE/IN Interceptor', kind: 'fighter', role: 'interceptor', from: -1, like: 10, sbd: 0, ru: 16, handling: 3, letter: 'f', weapons: [m('laser', 4, ahead(1))], note: '4 lasers: the most-cited figure (Starfighter Battle Book, The Stele Chronicles); ruling 6' },
  { id: 'tiesa', name: 'TIE/sa bomber', kind: 'fighter', role: 'bomber', from: -19, like: 8, sbd: 0, ru: 28, handling: -1, letter: 'b', weapons: [m('laser', 2, ahead(1)), m('torpedo', 1, ahead(2), { ammo: 4 }), m('missile', 1, ahead(2), { ammo: 8 })], invented: ['dates'] },
  { id: 'tied', name: 'TIE/D Defender', kind: 'fighter', role: 'fighter', from: 3, like: 7, sbd: 100, ru: 14, handling: 4, letter: 'f', weapons: [m('laser', 4, ahead(1)), m('ion', 2, ahead(1)), m('torpedo', 1, ahead(2), { ammo: 3 })] },
  // m9-ships-gap (D-699): the classes the Legends pages attest from 1,000 to 60 BBY (Wookieepedia, current revisions read 1 Dec
  // 2026 in Chrome; none is a Clone Wars subject). `dated` marks a class dated by its first appearance. What no page gives is invented.
  { id: 'buzzard', name: 'Buzzard (starfighter)', kind: 'fighter', role: 'interceptor', from: -1002, to: -1000, like: 9, sbd: 20, ru: 14, handling: 2, letter: 'f', weapons: [m('autoblaster', 2, ahead(1))], invented: ['length', 'shields', 'hull', 'weapons'], note: 'the Brotherhood of Darkness\'s fighter "in the last stages of the New Sith Wars", at the First Battle of Ruusan (1,002 BBY), to the end of the Brotherhood (1,000 BBY); "projectile weaponry" (the table has no projectile gun: autoblasters). Wookieepedia Buzzard (starfighter) rev 14973096' },
  { id: 'jediFighter700', name: 'Jedi starfighter (700 BBY)', kind: 'fighter', role: 'fighter', from: -700, to: -700, like: 8, sbd: 30, ru: 12, handling: 3, letter: 'f', weapons: [m('laser', 1, ahead(3))], invented: ['length', 'shields', 'hull'], note: 'three wings with a cannon on each, room for the pilot only, too fragile for a Dagobah storm; "in use with the Jedi Order in 700 BBY", its one attestation. Wookieepedia Jedi starfighter (700 BBY) rev 15539001' },
  { id: 'a6Interceptor', name: 'A-6 Interceptor', kind: 'fighter', role: 'interceptor', from: -44, to: -44, like: 9, sbd: 30, ru: 14, handling: 3, letter: 'f', weapons: [m('laser', 2, ahead(1))], invented: ['length', 'shields', 'hull', 'weapons'], note: 'the Republic Outland Regions Security Force\'s and the Jedi\'s interceptor in the Stark Hyperspace War (the First Battle of Qotile); carried by Captor cruisers. Wookieepedia A-6 Interceptor rev 15792972', dated: 'dated by first appearance (Star Wars (1998) 36, the Stark Hyperspace War, 44 BBY)' },
  { id: 'tikiar', name: 'Tikiar starfighter', kind: 'fighter', role: 'fighter', from: -33, to: -32, like: 11, sbd: 40, ru: 18, handling: 2, letter: 'f', weapons: [m('laser', 2, ahead(1)), m('missile', 1, ahead(2), { ammo: 4 })], invented: ['length', 'shields', 'hull', 'weapons'], note: 'a sleek two-person Mekuun fighter of the Judicial Forces "at the time of the Battle of Naboo" (33-32 BBY on its page). Wookieepedia Tikiar (starfighter)/Legends rev 15773622' },
];

const FREIGHTERS: readonly ShipSpec[] = [
  { id: 'dynamic', name: 'Dynamic-class freighter', kind: 'freighter', role: 'freighter', from: -3976, to: -3600, len: 27.24, handling: 0, letter: 'y', weapons: [m('laser', 2, allArcs(1), { turret: true })], invented: ['weapons'], note: 'modest stock arms and shields (lore); counts invented. Dates: the source’s, Wookieepedia Dynamic-class freighter/Legends rev 15765648 (built "around the period of the Mandalorian Wars", one at Ralltiir in 3,963 BBY; first appearance KOTOR); unchanged (m9-playtest5 ruling e, D-688)' },
  { id: 'xsFreighter', name: 'XS stock light freighter', kind: 'freighter', role: 'freighter', from: -3681, to: -3600, len: 101, shieldX: 0.6, hullX: 0.6, handling: 0, letter: 'y', weapons: [m('laser', 2, allArcs(2), { turret: true })], decoys: true, invented: ['weapons', 'decoys'], note: 'turrets fireable from the cockpit (lore); counts invented. Dates: the source’s, Wookieepedia XS stock light freighter/Legends rev 15341239 (made by CEC "during the Great Galactic War", 3,681 on; first appearance The Old Republic: Deceived); was 3,700 (m9-playtest5 ruling e, D-688)' },
  { id: 'lethisk', name: 'Lethisk-class armed freighter', kind: 'freighter', role: 'freighter', from: -3970, to: -3940, len: 34, shieldX: 1.4, hullX: 1.2, handling: 0, letter: 'y', weapons: [m('heavyLaser', 2, allArcs(1), { turret: true }), m('laser', 2, ahead(1))], invented: ['weapons'] },
  { id: 'ebonHawk', name: 'the Ebon Hawk', kind: 'freighter', role: 'freighter', from: -3956, to: -3950, len: 27.24, shieldX: 1.6, hullX: 1.2, handling: 1, speed: 9, letter: 'Y', weapons: [m('lightTurbolaser', 2, allArcs(1), { turret: true }), m('heavyLaser', 2, ahead(1))], decoys: true, invented: ['weapon counts', 'decoys'], note: "twin turbolaser turrets, heavy lasers (lore); turrets sluggish against fast fighters (lore: the turbolaser's tracking)" },
  { id: 'yt1300', name: 'YT-1300 light freighter', kind: 'freighter', role: 'freighter', from: -72, len: 34.75, handling: 1, letter: 'y', weapons: [m('laser', 2, ahead(1)), m('quadLaser', 1, allArcs(1), { turret: true }), m('torpedo', 1, ahead(2), { ammo: 3 })], note: 'laser cannons (2), a quad laser turret, proton torpedo launchers (2, 3 torpedoes each), 34.75 m (its infobox); first use 72 BBY, in service to 40 ABY. Wookieepedia YT-1300 light freighter/Legends rev 15793260 (m9-ships-gap, D-699)' },
];

const CAPITALS: readonly ShipSpec[] = [
  { id: 'hammerhead', name: 'Hammerhead-class cruiser', kind: 'frigate', role: 'warship', from: -4000, to: -1000, len: 315, handling: -2, letter: 'H', weapons: [m('lightTurbolaser', 2 * BATTERY, allArcs(4)), m('turbolaser', BATTERY, ahead(2)), m('pdLightLaser', BATTERY, even(2))], hangar: [{ classId: 'aurek', count: 12 }], invented: ['guns a battery'], note: 'armament game (KOTOR CG), in batteries; first seen in service in the Great Sith War (c. 4,000 BBY): Wookieepedia Hammerhead-class cruiser rev 15801390; was 5,000 (m9-playtest5 ruling e, D-688)' },
  { id: 'derriphan', name: 'Derriphan-class battleship', kind: 'frigate', role: 'warship', from: -5000, to: -3950, len: 215, handling: -2, letter: 'D', weapons: [m('turbolaser', 1, forward(8)), m('pdLaser', 1, even(4))], invented: ['weapons'] },
  { id: 'interdictorCruiser', name: 'Interdictor-class cruiser', kind: 'heavyCruiser', role: 'warship', from: -3963, to: -3950, len: 600, handling: -3, letter: 'I', wedge: true, weapons: [m('turbolaser', BATTERY, forward(5)), m('pdLightLaser', BATTERY, even(6))], hangar: [{ classId: 'sithFighter', count: 48, or: ['supremacy'] }], invented: ['guns a battery'], note: 'armament game (KOTOR CG), in batteries; attested only in the Mandalorian Wars and the Jedi Civil War: ends 3,950 BBY, its last attestation (Wookieepedia Interdictor-class cruiser rev 15836139); was 3,600 (m9-playtest5 ruling e, D-688)' },
  { id: 'centurion', name: 'Centurion-class battlecruiser', kind: 'starDestroyer', role: 'warship', from: -3960, to: -3950, len: 1200, handling: -4, letter: 'C', wedge: true, weapons: [m('turbolaser', BATTERY, forward(6)), m('heavyIon', BATTERY, forward(6)), m('pdLightLaser', BATTERY, even(6))], hangar: [{ classId: 'sithFighter', count: 96, or: ['supremacy'] }], invented: ['guns a battery'], note: 'armament game (KOTOR CG), in batteries; attested only in the Mandalorian Wars and the Jedi Civil War: ends 3,950 BBY, its last attestation (Wookieepedia Centurion-class battlecruiser rev 15705277); was 3,600 (m9-playtest5 ruling e, D-688)' },
  { id: 'inexpugnable', name: 'Inexpugnable-class tactical command ship', kind: 'battlecruiser', role: 'command', from: -3996, to: -3900, len: 3100, shieldX: 0.6, hullX: 0.6, handling: -5, speed: 4, letter: 'X', weapons: [m('turbolaser', 2, even(40)), m('pdLaser', 1, even(40))], hangar: [{ classId: 'aurek', count: 48 }], invented: ['weapons', 'hangar', 'dates'] },
  { id: 'kandosii', name: 'Kandosii-type dreadnaught', kind: 'starDestroyer', role: 'warshipCarrier', from: -3976, to: -3950, len: 1360, handling: -4, letter: 'K', weapons: [m('turbolaser', 1, forward(40)), m('pdLaser', 1, even(20))], hangar: [{ classId: 'davaab', count: 128 }], invented: ['weapons'] },
  { id: 'thranta', name: 'Thranta-class corvette', kind: 'corvette', role: 'warship', from: -3700, to: -3600, like: 280, handling: -1, speed: 7, letter: 'T', weapons: [m('turbolaser', 2, { all: 3, fore: 3 }), m('pdLaser', 1, even(6)), m('ion', 1, ahead(1)), m('missile', 1, ahead(2), { ammo: 10 })], hangar: [{ classId: 'liberator', count: 14 }], invented: ['weapon counts'], note: '6 twin turbolasers (game stat); lasers, an ion cannon, missiles and 14 Liberators (its page); the other counts invented. A Thranta is like a Hammerhead (ruling 2)' },
  { id: 'defender', name: 'Defender-class light corvette', kind: 'corvette', role: 'escort', from: -3660, to: -3600, len: 94, handling: 0, speed: 8, letter: 'd', weapons: [m('laser', 2, allArcs(2), { turret: true })], note: 'two sets of dual lasers (game stat). Dates: Wookieepedia Defender-class light corvette/Legends rev 15764533 (first use c. 3,660 BBY, the prototype Vanguard; first appearance The Old Republic: Smuggler’s Vanguard); was 3,681 (m9-playtest5 ruling e, D-688)', dated: 'dated by first appearance (The Old Republic: Smuggler’s Vanguard, c. 3,660 BBY)' },
  { id: 'fury', name: 'Fury-class Imperial interceptor', kind: 'corvette', role: 'escort', from: -3681, to: -3600, len: 100, handling: 1, speed: 8, letter: 'u', weapons: [m('laser', 4, ahead(1))], note: '4 laser cannons (game stat)' },
  { id: 'valor', name: 'Valor-class cruiser', kind: 'heavyCruiser', role: 'warshipCarrier', from: -3681, to: -3600, like: 800, handling: -3, letter: 'V', weapons: [m('turbolaser', BATTERY, forward(30)), m('quadLaser', 1, even(16)), m('heavyIon', 1, forward(8)), m('torpedo', 1, ahead(6), { ammo: 8 }), m('missile', 1, even(8), { ammo: 8 })], hangar: [{ classId: 'liberator', count: 110 }], invented: ['weapon counts'], note: 'weapon types and 110 fighters lore (SWTOR Encyclopedia; its 40 bombers have no class here); counts invented, after the Harrower; batteries of four' },
  { id: 'harrower', name: 'Harrower-class dreadnought', kind: 'heavyCruiser', role: 'warship', from: -3681, to: -3596, len: 800, hullX: 1.2, generators: 4, handling: -3, letter: 'H', wedge: true, weapons: [m('turbolaser', BATTERY, forward(32)), m('quadLaser', 1, even(16)), m('heavyIon', 1, forward(8)), m('torpedo', 1, ahead(6), { ammo: 8 }), m('missile', 1, even(8), { ammo: 8 })], hangar: [{ classId: 'supremacy', count: 95 }, { classId: 'extinction', count: 32 }], invented: ['weapon counts'], note: '32+ turbolaser batteries, 4 shield generators, reinforced hull, 95 and 32 small craft (lore); the other counts and the guns a battery invented' },
  { id: 'terminus', name: 'Terminus-class destroyer', kind: 'frigate', role: 'warship', from: -3653, to: -3600, like: 350, handling: -2, letter: 'T', wedge: true, weapons: [m('turbolaser', 1, { all: 5, fore: 7 }), m('pdLaser', 1, even(6)), m('ion', 1, ahead(1)), m('missile', 1, ahead(2), { ammo: 8 })], hangar: [{ classId: 'supremacy', count: 14 }], invented: ['weapon counts'], note: 'a match for a Thranta or a Hammerhead; one ion cannon, 14 fighters (lore); counts invented' },
  { id: 'acclamator', name: 'Acclamator-class assault ship', kind: 'heavyCruiser', role: 'warship', from: CC, len: 752, shieldX: 0.8, watts: 2e23, handling: -3, letter: 'A', wedge: true, weapons: [m('lightTurbolaser', 4, forward(12)), m('pdLightLaser', 1, even(24)), m('torpedo', 1, ahead(4), { ammo: 25 })], note: 'a troop transport; counts lore (AOTC ICS)' },
  { id: 'dreadnaught', name: 'Dreadnaught-class heavy cruiser', kind: 'heavyCruiser', role: 'warship', from: -119, len: 600, sbd: 1920, ru: 1056, handling: -3, speed: 4, letter: 'D', weak: true, weapons: [m('turbolaser', 1, { fore: 5, aft: 5 }), m('lightTurbolaser', 4, flanks(20)), m('heavyLaser', 1, even(20))], hangar: [{ classId: 'ywing', count: 12, or: ['z95'], why: 'ruling (Jared, 30 Nov 2026): a second-line cruiser with a second-line fighter, Z-95s from 40 BBY until the Y-wing (18 BBY)' }], note: 'counts FFG 2014; its 12 fighters are whatever its side flies' },
  { id: 'venator', name: 'Venator-class Star Destroyer', kind: 'starDestroyer', role: 'warshipCarrier', from: -20, len: 1137, shieldX: 0.9, hullX: 0.9, watts: 3.6e24, handling: -3, speed: 7, letter: 'V', wedge: true, trueWarship: true, weapons: [m('heavyTurbolaser', 2, flanks(8), { settings: true }), m('turbolaser', 2, ahead(2)), m('pdLaser', 2, even(52)), m('torpedo', 1, ahead(4), { ammo: 16 })], hangar: [{ classId: 'vwing', count: 192, or: ['v19'], why: 'its pre-TCW complement: "V-wing or V-19 Torrent"' }, { classId: 'arc170', count: 36 }], note: 'counts lore (ROTS ICS). Hangar from its page (192 V-wings or V-19s, 36 ARC-170s); its 192 Eta-2 have no class here' },
  { id: 'victory1', name: 'Victory I-class Star Destroyer', kind: 'starDestroyer', role: 'warship', from: -20, len: 900, sbd: 3200, ru: 1520, handling: -3, speed: 4, letter: 'v', wedge: true, weapons: [m('turbolaser', 4, flanks(10)), m('turbolaser', 2, { fore: 10, port: 15, starboard: 15 }), m('heavyMissile', 1, even(80), { ammo: 4 })], hangar: [{ classId: 'tieln', count: 24 }], note: 'arcs game (Imperial Sourcebook)' },
  { id: 'victory2', name: 'Victory II-class Star Destroyer', kind: 'starDestroyer', role: 'warship', from: -19, len: 900, sbd: 3200, ru: 1520, handling: -3, letter: 'v', wedge: true, weapons: [m('turbolaser', 4, flanks(16)), m('turbolaser', 2, { fore: 10, port: 15, starboard: 15 }), m('heavyIon', 1, forward(20))], hangar: [{ classId: 'tieln', count: 24 }], invented: ['weapon counts', 'shields', 'hull', 'dates'], note: 'missiles traded for ion cannons and turbolasers (lore); ratings after the Victory I' },
  { id: 'lucrehulk', name: 'Lucrehulk-class battleship', kind: 'battleship', role: 'warshipCarrier', from: -32, to: CE, len: 3170, shieldX: 0.6, hullX: 0.8, handling: -6, speed: 2, letter: 'L', weapons: [m('turbolaser', 4, even(48)), m('turbolaser', 1, even(3)), m('pdQuadLaser', 1, even(185)), m('laser', 1, even(472)), m('assaultLaser', 1, even(48))], hangar: [{ classId: 'vulture', count: 1500 }], note: 'a Venator flotilla breaks its shields with ease (ROTS ICS); counts lore and game' },
  { id: 'providence', name: 'Providence-class carrier/destroyer', kind: 'starDestroyer', role: 'warshipCarrier', from: CC, to: CE, len: 1088, watts: 1.08e24, handling: -3, letter: 'P', weapons: [m('turbolaser', 4, even(14)), m('pdLaser', 2, even(34)), m('heavyIon', 1, forward(2)), m('pdIon', 1, even(12)), m('torpedo', 1, forward(102), { ammo: 27 }), m('flak', 1, even(12))], hangar: [{ classId: 'vulture', count: 120 }], invented: ['hangar'], note: 'thermal shields are not used (ruling 4)' },
  { id: 'munificent', name: 'Munificent-class star frigate', kind: 'heavyCruiser', role: 'warship', from: CC, to: CE, len: 825, shieldX: 0.45, hullX: 0.6, watts: 2.07e23, handling: -3, letter: 'M', weapons: [m('prowTurbolaser', 1, ahead(2)), m('longIon', 1, ahead(2)), m('turbolaser', 2, flanks(26)), m('lightTurbolaser', 1, even(20)), m('pdLightLaser', 1, even(38))], hangar: [{ classId: 'vulture', count: 12 }], invented: ['hangar'], note: 'relatively fragile (EGW); counts lore (ROTS ICS)' },
  { id: 'recusant', name: 'Recusant-class light destroyer', kind: 'starDestroyer', role: 'warship', from: CC, to: CE, len: 1187, shieldX: 0.5, hullX: 0.6, watts: 7.73e23, handling: -3, letter: 'R', weapons: [m('prowTurbolaser', 1, ahead(1)), m('heavyTurbolaser', 1, ahead(4)), m('heavyTurbolaser', 1, flanks(6)), m('turbolaser', 1, even(5)), m('pdLaser', 2, even(30)), m('pdLightLaser', 2, even(12)), m('pdLightLaser', 1, even(60))], note: 'relatively fragile (EGW); counts lore (ROTS ICS)' },
  { id: 'isd1', name: 'Imperial I-class Star Destroyer', kind: 'starDestroyer', role: 'warship', from: -19, len: 1600, sbd: 4800, ru: 2272, watts: 7.73e24, handling: -4, speed: 6, letter: 'S', wedge: true, domes: 2, weapons: [m('heavyTurbolaser', 1, { fore: 20, port: 20, starboard: 20 }), m('heavyIon', 1, { fore: 20, port: 15, starboard: 15, aft: 10 }), m('heavyTurbolaser', 2, flanks(6)), m('heavyIon', 2, flanks(2)), m('pdLaser', 1, even(40))], hangar: [{ classId: 'tieln', count: 48 }, { classId: 'tiesa', count: 12 }], invented: ['dates'], note: 'arcs game (Imperial Sourcebook)' },
  { id: 'isd2', name: 'Imperial II-class Star Destroyer', kind: 'starDestroyer', role: 'warship', from: 0, len: 1600, shieldX: 1.1, hullX: 1.15, watts: 9.28e24, handling: -4, speed: 6, letter: 'S', wedge: true, domes: 2, weapons: [m('heavyTurbolaser', 1, { fore: 20, port: 15, starboard: 15 }), m('heavyTurbolaser', 1, { fore: 20, port: 10, starboard: 10, aft: 10 }), m('heavyIon', 1, { fore: 10, port: 5, starboard: 5 }), m('heavyTurbolaser', 8, flanks(8)), m('pdLaser', 1, even(40))], hangar: [{ classId: 'tieln', count: 48 }, { classId: 'tiein', count: 12 }, { classId: 'tiesa', count: 12 }], invented: ['point defence', 'hangar split'], note: 'point defence after the Imperial I; arcs game' },
  { id: 'executor', name: 'Executor-class Star Dreadnought', kind: 'dreadnought', role: 'command', from: -3, len: 19000, sbd: 96000, handling: -8, speed: 5, letter: 'E', wedge: true, domes: 2, weapons: [m('turbolaser', 2, even(250)), m('heavyTurbolaser', 2, even(250)), m('heavyMissile', 1, even(250), { ammo: 30 }), m('heavyIon', 1, even(250)), m('pdLaser', 1, even(500))], hangar: [{ classId: 'tieln', count: 96 }, { classId: 'tiein', count: 24 }, { classId: 'tiesa', count: 24 }], invented: ['hangar split', 'what a linked group is worth'], note: 'itemised counts game (Starship Battles): 2,000 and 2,000 turbolasers fire-linked in groups of eight; a group fires as one, and counts here as two bolts' },
  { id: 'interdictorSd', name: 'Interdictor-class Star Destroyer', kind: 'starDestroyer', role: 'command', from: -2, len: 1600, handling: -4, speed: 6, letter: 's', wedge: true, domes: 2, weak: true, weapons: [m('heavyTurbolaser', 1, forward(30)), m('heavyIon', 1, forward(30))], invented: ['dates'], note: 'counts FFG 2014' },
  { id: 'immobilizer', name: 'Immobilizer 418 cruiser', kind: 'heavyCruiser', role: 'command', from: -2, len: 600, sbd: 2240, ru: 960, generators: 12, handling: -3, letter: 'i', wedge: true, weapons: [m('quadLaser', 1, { fore: 10, port: 5, starboard: 5 })], hangar: [{ classId: 'tieln', count: 24 }], note: 'more than a dozen generators (NEGVV)' },
  { id: 'lancer', name: 'Lancer-class frigate', kind: 'frigate', role: 'escort', from: 0, len: 250, sbd: 576, ru: 304, handling: -1, letter: 'l', weapons: [m('pdQuadLaser', 1, even(20))], invented: ['dates'] },
  { id: 'nebulonB', name: 'EF76 Nebulon-B escort frigate', kind: 'frigate', role: 'escort', from: -2, len: 300, sbd: 960, ru: 448, handling: -1, letter: 'N', weapons: [m('turbolaser', 1, { fore: 6, port: 3, starboard: 3 }), m('pdLaser', 1, { fore: 6, port: 2, starboard: 2, aft: 2 })], hangar: [{ classId: 'xwing', count: 24 }], invented: ['dates'], note: 'its 24 fighters are whatever its side flies' },
  { id: 'tonFalk', name: 'Ton-Falk-class escort carrier', kind: 'heavyCruiser', role: 'carrier', from: -2, len: 500, sbd: 1600, ru: 912, handling: -4, letter: 'K', weapons: [m('pdLaser', 2, even(10)), m('missile', 1, ahead(4), { ammo: 15 })], hangar: [{ classId: 'tieln', count: 60 }, { classId: 'tiesa', count: 12 }], invented: ['dates', 'hangar split', 'tubes'] },
  { id: 'secutor', name: 'Secutor-class Star Destroyer', kind: 'battlecruiser', role: 'carrier', from: -2, len: 2200, shieldX: 0.7, handling: -5, letter: 'U', wedge: true, domes: 2, weak: true, weapons: [m('heavyTurbolaser', 1, forward(15)), m('lightTurbolaser', 1, forward(15)), m('heavyIon', 1, forward(15)), m('ion', 1, even(16))], hangar: [{ classId: 'tieln', count: 144 }], invented: ['dates', 'domes'], note: 'counts FFG 2014' },
  { id: 'cr90', name: 'CR90 corvette', kind: 'corvette', role: 'escort', from: -60, len: 150, sbd: 400, ru: 188, handling: 0, speed: 8, letter: 'r', weapons: [m('turbolaser', 2, allArcs(2)), m('turbolaser', 1, ahead(4))], invented: ['dates'] },
  { id: 'mc80Liberty', name: 'MC80 Liberty type', kind: 'starDestroyer', role: 'warship', from: 2, len: 1200, shieldX: 1.6, hullX: 0.8, generators: 15, hardy: true, handling: -3, letter: 'M', allRound: true, longTargeting: true, weak: true, weapons: [m('heavyTurbolaser', 1, even(48)), m('heavyIon', 1, even(20))], hangar: [{ classId: 'xwing', count: 24 }, { classId: 'bwing', count: 12 }, { classId: 'awing', count: 12 }], invented: ['hangar split', 'dates'], note: 'three times the usual generators (lore; the usual is 5 at this length); counts and arcs FFG 2014' },
  { id: 'mc80a', name: 'MC80A Home One type', kind: 'starDestroyer', role: 'command', from: 0, len: 1200, shieldX: 1.6, hullX: 0.8, generators: 15, hardy: true, handling: -3, letter: 'O', allRound: true, longTargeting: true, weapons: [m('heavyTurbolaser', 1, even(29)), m('heavyIon', 2, even(12)), m('pdLaser', 1, even(30))], hangar: [{ classId: 'xwing', count: 48 }, { classId: 'awing', count: 24 }, { classId: 'bwing', count: 24 }, { classId: 'ywing', count: 24 }], invented: ['ion count', 'point defence', 'hangar split', 'dates'], note: '29 heavy turbolasers (EGVV); heavy twin ion batteries (SotG)' },
  { id: 'quasarFire', name: 'Quasar Fire-class cruiser-carrier', kind: 'frigate', role: 'carrier', from: -10, len: 350, shieldX: 0.5, hullX: 0.6, handling: -3, letter: 'Q', weak: true, weapons: [m('lightTurbolaser', 1, ahead(2))], hangar: [{ classId: 'xwing', count: 48 }], invented: ['dates'], note: 'counts FFG 2014; its 48 fighters are whatever its side flies' },
  // m9-ships-gap (D-699): 1,000 to 60 BBY.
  { id: 'dreadnaughtCruiser', name: 'Dreadnaught cruiser', kind: 'heavyCruiser', role: 'warship', from: -1002, to: -1000, like: 600, handling: -3, letter: 'D', weapons: [m('assaultLaser', 1, even(20)), m('turbolaser', BATTERY, forward(4)), m('pdLaser', 1, even(8))], invented: ['length', 'weapon counts', 'turbolasers'], note: 'the Brotherhood of Darkness\'s warship "toward the end of the New Sith Wars": laser cannons (its page); at the First Battle of Ruusan and the blockade of Ruusan a year later. Its page dates the first battle 1,001 BBY, the battle\'s own page 1,002 (rev 15816039): from 1,002. Wookieepedia Dreadnaught cruiser rev 15765336' },
  { id: 'sithDestroyer', name: 'Sith Destroyer (New Sith Wars)', kind: 'heavyCruiser', role: 'command', from: -1002, to: -1000, like: 800, handling: -3, letter: 'S', weapons: [m('assaultLaser', 1, flanks(24)), m('turbolaser', BATTERY, ahead(4)), m('pdLaser', 1, even(8))], invented: ['length', 'weapon counts', 'turbolasers'], note: 'the Sith command ship of the New Sith Wars: broadside laser cannon artillery, could overpower several battleships; led the corsairs and Dreadnaughts at the First Battle of Ruusan (1,002 BBY; the Nightfall). Wookieepedia Sith Destroyer rev 14991721' },
  { id: 'corsairBattleship', name: 'corsair battleship (Brotherhood of Darkness)', kind: 'corvette', role: 'escort', from: -1002, to: -1000, like: 150, handling: 0, speed: 8, letter: 'c', weapons: [m('turbolaser', 2, allArcs(2)), m('laser', 2, even(4))], invented: ['length', 'weapons'], note: 'fast, manoeuvrable attack and picket ships of the Brotherhood\'s navy, in support of Sith Destroyers and Dreadnaughts (the Rage and the Fury at the First Battle of Ruusan, 1,002 BBY). Wookieepedia Corsair battleship rev 15389920' },
  { id: 'invincible', name: 'Invincible-class Dreadnaught Heavy Cruiser', kind: 'heavyCruiser', role: 'warship', from: -3017, to: -2, len: 2011, handling: -5, speed: 3, letter: 'I', weapons: [m('turbolaser', 1, even(12)), m('quadLaser', 1, even(30)), m('missile', 1, forward(6), { ammo: 10 })], invented: ['arcs', 'missile load'], note: '12 turbolasers, 30 quad lasers, 6 concussion missile launchers, 6 tractor beams (not modelled), 2,011 m (its infobox). Rendili; first in the Seventeenth Alsakan Conflict (3,017 BBY), "served for many centuries" with the Republic; last, Corporate Sector Authority pickets from Imperial surplus (Han Solo at Stars\' End, c. 2 BBY). Wookieepedia Invincible-class Dreadnaught Heavy Cruiser rev 15771649' },
  { id: 'consular', name: 'Consular-class light cruiser', kind: 'corvette', role: 'escort', from: -990, len: 115, handling: 0, speed: 7, letter: 'r', weapons: [], note: 'the Republic\'s diplomatic cruiser: no standard armament (its infobox); built after the Ruusan Reformation, in service by 990 BBY; still with the Alliance (affiliation). Its armed variant is the Republic light assault cruiser. Wookieepedia Consular-class light cruiser/Legends rev 15809649' },
  { id: 'lightAssaultCruiser', name: 'Republic light assault cruiser', kind: 'corvette', role: 'warship', from: -44, to: -33, like: 115, handling: 0, speed: 7, letter: 'r', weapons: [m('turbolaser', 2, allArcs(2)), m('missile', 1, ahead(2), { ammo: 8 })], invented: ['gun count', 'missile load'], note: 'armed Consulars of the Judicial Forces: double turbolaser cannons and two concussion missile launchers (the Consular page); "as early as 44 BBY" in Tarkin\'s force, the Stark Hyperspace War, and against the Yinchorri in 33 BBY. Wookieepedia Republic light assault cruiser rev 15662188' },
  { id: 'jediJustice', name: 'Jedi Justice Cruiser', kind: 'corvette', role: 'escort', from: -48, to: -44, len: 68, handling: 1, speed: 8, letter: 'j', weapons: [m('turbolaser', 2, allArcs(1), { turret: true }), m('ion', 1, ahead(1)), m('missile', 1, ahead(2), { ammo: 16 })], note: 'the Jedi Order\'s heavily armed gunboat, 68 m though classed as a starfighter: a turreted double turbolaser, a forward ion cannon, 2 missile launchers of 16 (its infobox); decommissioned after the Stark Hyperspace War (44 BBY). Wookieepedia Jedi Justice Cruiser rev 15001644', dated: 'dated by first appearance (Star Wars (1998) 12, Prelude to Rebellion, 48 BBY)' },
  { id: 'vainglorious', name: 'Vainglorious-class cruiser', kind: 'frigate', role: 'warship', from: -44, to: -44, like: 300, handling: -2, letter: 'G', weapons: [m('turbolaser', 1, forward(8)), m('pdLaser', 1, even(4))], invented: ['length', 'weapons'], note: 'Rendili; the Stark Commercial Combine\'s cruiser in the Stark Hyperspace War (44 BBY); defunct by the Empire. Wookieepedia Vainglorious-class cruiser rev 15008862' },
  { id: 'kaloth', name: 'Kaloth-style battlecruiser', kind: 'frigate', role: 'warship', from: -44, to: 19, len: 307, shieldX: 0.8, handling: -2, letter: 'K', weapons: [m('turbolaser', BATTERY, forward(4)), m('pdLaser', 1, even(4))], invented: ['guns a battery', 'shields'], note: '4 turbolaser batteries, 4 point-defence medium lasers, 2 tractor beams (not modelled), 12 Ugly fighters (no Ugly class: an empty hangar), 307 m, firepower like a Nebulon-B, ray shields only (its infobox and page; read as shields x0.8). Introduced by 44 BBY for the Stark Combine; by the Caamas Document Crisis (19 ABY) a few left, all with pirates. Wookieepedia Kaloth-style battlecruiser rev 15003084' },
  { id: 'captor', name: 'Captor-class heavy munitions cruiser', kind: 'frigate', role: 'warship', from: -214, to: -29, like: 400, handling: -2, letter: 'C', weapons: [m('turbolaser', BATTERY, even(4))], hangar: [{ classId: 'a6Interceptor', count: 12, or: ['vulture'], why: 'its infobox: an A-6 Interceptor squadron, or Vulture droid starfighters (30 on the Admiral Korvin, 29 BBY)' }], invented: ['length', 'battery count'], note: 'the Trade Federation\'s freighter-warship of its Trade Defense Force: "several turbolaser batteries", several hundred metres, much less powerful than a Lucrehulk; by 214 BBY; its bacta ships raided before the Stark Hyperspace War, transports for the Judicial forces at Qotile (44 BBY); the Admiral Korvin, 29 BBY. Wookieepedia Captor-class heavy munitions cruiser rev 15760146' },
];

export const SHIP_SPECS: readonly ShipSpec[] = [...FIGHTERS, ...FREIGHTERS, ...CAPITALS];

/**
 * Generic ships (m9-ships-gap2, D-700): an unnamed ship of a kind, for a side and year with no armed class of that kind on record
 * (the empty centuries after Ruusan). Plain stats for the kind, every one invented; no dates (any year), no side, no class name.
 * Battles only: they are not in SHIP_SPECS, so no catalog, purchase, issue or plain-word reading ever finds one. An attested class
 * of the asked kind always comes first (features/battles/setup.ts, pickClass).
 */
const GENERIC_INVENTED = ['everything: a generic ship of its kind'];
export const GENERIC_SHIP_SPECS: readonly ShipSpec[] = [
  { id: 'genericFighter', name: 'light fighter', kind: 'fighter', role: 'fighter', like: 10, sbd: 30, ru: 15, handling: 2, letter: 'f', weapons: [m('laser', 2, ahead(1))], invented: GENERIC_INVENTED, generic: true },
  { id: 'genericBomber', name: 'light bomber', kind: 'fighter', role: 'bomber', like: 13, sbd: 50, ru: 30, handling: -1, letter: 'b', weapons: [m('laser', 2, ahead(1)), m('torpedo', 1, ahead(1), { ammo: 4 })], invented: GENERIC_INVENTED, generic: true },
  { id: 'genericFreighter', name: 'armed freighter', kind: 'freighter', role: 'freighter', like: 30, handling: 0, letter: 'y', weapons: [m('laser', 2, allArcs(1), { turret: true })], invented: GENERIC_INVENTED, generic: true },
  { id: 'genericCorvette', name: 'gunship', kind: 'corvette', role: 'escort', like: 120, handling: 0, speed: 7, letter: 'g', weapons: [m('turbolaser', 2, allArcs(2)), m('laser', 1, even(4))], invented: GENERIC_INVENTED, generic: true },
  { id: 'genericFrigate', name: 'patrol cruiser', kind: 'frigate', role: 'warship', like: 300, handling: -2, letter: 'p', weapons: [m('turbolaser', 1, forward(8)), m('pdLaser', 1, even(4))], invented: GENERIC_INVENTED, generic: true },
  { id: 'genericHeavy', name: 'heavy warship', kind: 'heavyCruiser', role: 'warship', like: 700, handling: -3, letter: 'h', weapons: [m('turbolaser', BATTERY, forward(8)), m('pdLaser', 1, even(12))], invented: GENERIC_INVENTED, generic: true },
];

/** Particle shielding by kind (invented). */
export const PARTICLE_BY_KIND: Readonly<Record<ShipKind, number>> = { fighter: 10, freighter: 20, corvette: 30, frigate: 45, heavyCruiser: 60, starDestroyer: 75, battleship: 70, battlecruiser: 78, dreadnought: 85 };
