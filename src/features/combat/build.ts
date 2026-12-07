// Building duel fighters from the game state (rolls.md §1: effective levels from the real skill levels, wounds,
// rust, Spent and fatigue). Pure; reads other features only through their selectors.
import { selectOwnLightsaber } from '../possessions/selectors';
import { CURVED_HILT_MAKASHI } from '../../data/padawanPath.config';
import { SITH_ACADEMIES, SPARRING_DEFAULT_BY_RANK, moraleFor, subdueFor, withdrawChanceFor, type SparringMode } from '../../data/combat.config';
import { MINION_KINDS, beskarChanceAt } from '../../data/npcGen.config';
import { nextFloat, seedRng } from '../../engine/rng';
import { CANON_BY_ID } from '../../data/canonNpcs';
import { namedForceBody } from '../../data/canon/sheetScale';
import { FORM_IDS } from '../../data/skills';
import { speciesTableId } from '../../data/species';
import { DROID_MINION_KINDS, HEAVY_MINION_KINDS } from '../../data/forceResistance.config';
import { characterForceTraits, forceResistanceOf, speciesForceTraits } from '../../engine/combatForce';
import { stubLightPhilosophy, STUB_PLAYER_SHATTERPOINT_PERCEPTION } from '../../data/stubs';
import { TERRAIN_BY_ID } from '../../data/terrain';
import { TERRAIN_HAZARD_EVERY } from '../../data/combat.config';
import type { TerrainHazard } from '../../engine/terrainHazard';
import { BLADE_COLORS, RANGED_WEAPONS, bladeColorFor, loadoutFor, weaponSkillKind, type Loadout } from '../../data/weapons';
import { armorNameFromDescription, weaponFromDescription, weaponNameFromDescription } from '../../data/speciesWords';
import type { WeaponKind } from '../../data/health.config';
import type { MatchupSituation } from '../../data/formMatchups';
import { dateFromAbsDay } from '../../engine/calendar';
import type { DuelContext, Fighter } from '../../engine/duel';
import { capacities } from '../../engine/fatigue';
import { npcPerformance } from '../../engine/species';
import { minionInputs, minionWeaponLevel } from '../../engine/npcGen';
import { maxVitality, maxVitalityWithLasting } from '../../engine/vitality';
import type { Wound } from '../../engine/wounds';
import { lastingPenalty, type LastingInjury } from '../../engine/lasting';
import type { GameState } from '../../state/gameState';
import { selectArchetype, selectCharacter, selectPath } from '../character/selectors';
import { selectLasting, selectMaxVitality, selectSuppression, selectVitality, selectWounds } from '../health/selectors';
import { selectCurrentLocation } from '../locations/selectors';
import { npcLevelsFor, selectNpc, selectNpcGen, selectNpcLevels, selectNpcPronouns } from '../npcs/selectors';
import { capacityEndurance, selectCapacities, selectGriefMult, selectLevelExact, selectPerformance, selectRust, selectStateOfMind, selectUsableLevel } from '../progression/selectors';
import { selectRank } from '../ranks/selectors';
import { selectStyles } from '../progression/selectors';
import { fightStyle } from '../../engine/martialStyles';
import { selectNpcTraitHoldings, selectTraitHoldings } from '../traits/selectors';
import { traitRollMod, type TraitHolding } from '../traits/selectors';
import type { FighterTraitEdges } from '../../engine/duel';
import { isImmune, shieldStrength, type FighterDefense } from '../../engine/forceDefense';
import { disciplineLevel } from '../../engine/forceTechniques';
import { APPLICATION_BY_ID } from '../../data/forceTechniques';
import { FORCE_USER_MIN_LEVEL } from '../../data/forceResistance.config';
import { selectApplicationOpen, selectFirstUsePenalty, selectTechniqueStrength } from '../progression/selectors';
import { marauderForm, npcForceKit, type NpcForceKit } from '../../engine/npcForce';
import { RANK_CI, RANK_CI_DEFAULT } from '../../data/combat.config';
import { minionMundane, npcMundane, playerMundane } from './mundane';
import { BASILISK } from '../../data/mundane.config';

/** Sentinels reach Force immunity earlier (D-716 D20; Wookieepedia: Sentinels specialize in Force resistance). */
const SENTINELS: readonly string[] = ['jediSentinel'];

/**
 * A character's Force defenses (D-716): barrier and bubble strength (the Push technique's strength, less each application's first-use
 * penalty while unfamiliar), Force Sense for the reaction, Force Control for resistance and immunity. Undefined for anyone who is not
 * a Force user.
 */
export function playerDefense(s: GameState, reflexOff = false): FighterDefense | undefined {
  const fc = selectLevelExact(s, 'forceControl');
  const fs = selectLevelExact(s, 'forceSense');
  if (Math.max(fc, fs) < FORCE_USER_MIN_LEVEL) return undefined;
  const push = selectTechniqueStrength(s, 'push');
  return {
    barrier: shieldStrength(push, selectApplicationOpen(s, 'barrier'), selectFirstUsePenalty(s, 'barrier')),
    bubble: shieldStrength(push, selectApplicationOpen(s, 'protectionBubble'), selectFirstUsePenalty(s, 'protectionBubble')),
    forceSense: fs,
    forceControl: fc,
    // The Force catch against a single thrown object (D-717): Move Object's strength (the telekinesis ability skill).
    ...(selectLevelExact(s, 'telekinesis') > 0 ? { catchStrength: selectLevelExact(s, 'telekinesis') } : {}),
    // A thrown charge Pushed back (m9-overnight-followup 3): the Push technique's strength.
    ...(push > 0 ? { push } : {}),
    ...(isImmune(fc, SENTINELS.includes(selectArchetype(s))) ? { immune: true } : {}),
    ...(reflexOff ? { reflexOff: true } : {}),
    // Tutaminis against lightning and energy attacks (m9-npc-force E): the forceAbsorb skill's strength. Dissipating (the default).
    ...(selectLevelExact(s, 'forceAbsorb') > 0 ? { tutaminis: selectLevelExact(s, 'forceAbsorb') } : {}),
  };
}

/**
 * An NPC's Force defenses from its levels (D-716): the Barrier skill is the Push technique's strength once Barrier is open (a canon
 * sheet's own value where it lists one); the bubble opens at Telekinesis 50 (0.6 Force Control + 0.4 Force Output). Generated NPCs
 * know their ordinary applications (D-711), so no first-use penalty.
 */
export function npcDefense(levels: Readonly<Record<string, number>>, archetype: string | null): FighterDefense | undefined {
  const lv = (k: string): number => levels[k] ?? 0;
  const fc = lv('forceControl');
  if (Math.max(fc, lv('forceSense')) < FORCE_USER_MIN_LEVEL) return undefined;
  const barrier = lv('forceBarrier');
  const tk = disciplineLevel('telekinesis', (st) => lv(st));
  const bubble = barrier > 0 && tk >= (APPLICATION_BY_ID.get('protectionBubble')?.threshold ?? 50) - 1e-9 ? barrier : 0;
  // Tutaminis (m9-npc-force E): the forceAbsorb skill; an NPC transforms the energy once Transform energy is open (it gives a bonus), else
  // dissipates it.
  const tut = lv('forceAbsorb');
  const transform = tut >= (APPLICATION_BY_ID.get('transformEnergy')?.threshold ?? 65) - 1e-9;
  return { barrier, bubble, forceSense: lv('forceSense'), forceControl: fc, ...(lv('telekinesis') > 0 ? { catchStrength: lv('telekinesis') } : {}), ...(isImmune(fc, archetype !== null && SENTINELS.includes(archetype)) ? { immune: true } : {}), ...(tut > 0 ? { tutaminis: tut, ...(transform ? { tutaminisTransform: true } : {}) } : {}) };
}

/** The fighting skill for a loadout: the best of the given forms for sabers, blaster, melee, or Agility unarmed. */
function fightingSkill(loadout: Loadout, levelOf: (id: string) => number, preferredForm: string | null): { skillId: string; form: string | null } {
  const kind = weaponSkillKind(loadout.weapon);
  if (kind === 'form') {
    if (preferredForm && levelOf(preferredForm) > 0) return { skillId: preferredForm, form: preferredForm };
    let best = 'shiiCho';
    for (const f of FORM_IDS) if (f !== 'jarKai' && levelOf(f) > levelOf(best)) best = f;
    return { skillId: best, form: best };
  }
  if (kind === 'blaster') return { skillId: 'blaster', form: null };
  if (kind === 'melee') return { skillId: 'melee', form: null };
  // Unarmed (m8-skills, D-513): Melee covers unarmed combat (skills-and-activities §2); a fighter trained in it fights with
  // it, else on Agility as before.
  return { skillId: levelOf('melee') > levelOf('agility') ? 'melee' : 'agility', form: null };
}

/** The player's state of mind as a combat modifier key (rolls §5); lingering grief counts when nothing stronger is active. */
function combatState(s: GameState): string | null {
  const st = selectStateOfMind(s);
  if (st !== 'neutral' && st !== 'distracted') return st;
  return selectGriefMult(s) < 1 ? 'grief' : null;
}

/**
 * The player's fighter. `live`: a real fight, where the player carries the rank's real loadout by the same rule as an NPC (D-242:
 * an Initiate or acolyte carries a lightsaber; m9-playtest-fixes A1f, D-589: never one side with a training saber).
 */
export function buildPlayerFighter(s: GameState, live = false): Fighter {
  const c = selectCharacter(s);
  const loadout = loadoutFor(selectArchetype(s), live ? null : selectRank(s));
  // The usable level (D-615): a Temple-trained Jedi's Melee floor counts for fighting unarmed on Melee.
  const { skillId, form } = fightingSkill(loadout, (id) => selectUsableLevel(s, id), c.mainFormId);
  // The character's own lightsaber with a curved hilt adds to the Makashi the duel reads (m9-padawan-path, D-604; invented).
  const own = loadout.weapon === 'lightsaber' ? selectOwnLightsaber(s) : null;
  const hilt = own?.design.style === 'curved' && skillId === 'makashi' ? CURVED_HILT_MAKASHI : 0;
  const caps = selectCapacities(s);
  // The blade's colour is the character's own lightsaber's, from state (m9-playtest6 item 13: built green, narrated blue).
  const blade = loadout.weapon === 'lightsaber' ? (own?.colour ?? bladeColorFor(selectPath(s), selectArchetype(s), c.name)) : null;
  const playerEdges = traitEdges(selectTraitHoldings(s));
  return {
    ...(blade ? { bladeColor: blade } : {}),
    id: 'pc',
    name: c.name,
    skillId,
    level: selectPerformance(s, skillId) + hilt,
    rust: selectRust(s, skillId),
    form,
    weapon: loadout.weapon,
    armor: loadout.armor,
    saberResistant: loadout.saberResistant,
    forceSense: selectLevelExact(s, 'forceSense'),
    // Tactics speeds the read on an opponent (m9-adaptation C8).
    tactics: selectLevelExact(s, 'tactics'),
    willpower: selectLevelExact(s, 'willpower'),
    suppression: selectSuppression(s),
    agility: selectPerformance(s, 'agility'),
    endurance: selectPerformance(s, 'endurance'),
    shatterpoint: STUB_PLAYER_SHATTERPOINT_PERCEPTION ? selectLevelExact(s, 'forceSense') : 0,
    lightSide: stubLightPhilosophy(selectPath(s)),
    minion: false,
    stateOfMind: combatState(s),
    stance: 'balanced',
    vitality: selectVitality(s),
    maxVitality: selectMaxVitality(s),
    wounds: selectWounds(s),
    lasting: selectLasting(s),
    meters: { p: s.health.meters.p, f: s.health.meters.f, m: s.health.meters.m },
    caps: { p: caps.p, f: caps.f },
    position: 0,
    disarmedFor: 0,
    insightUsed: false,
    shatterpointUsed: false,
    out: false,
    engagedElsewhere: false,
    dead: false,
    pendingManeuver: null,
    forceResistance: forceResistanceOf((id) => selectLevelExact(s, id)),
    ...(() => {
      const d = playerDefense(s);
      return d ? { defense: d } : {};
    })(),
    forceTraits: speciesForceTraits(c.speciesId),
    speciesId: c.speciesId,
    weaponHand: c.dominantHand,
    ...styleFor(selectStyles(s), loadout.weapon, skillId, selectUsableLevel(s, 'melee')),
    ...(playerEdges ? { traits: playerEdges } : {}),
    // What the player can break a Force user's hold with, and a jetpack (m9-sith-vs-mundane 2b, 2c): from what they carry.
    ...playerMundane(s, selectPerformance(s, 'melee')),
  };
}

/** A fighter's trait edges (M8 item 16; spec/traits.md section 3): each held to +-2; none when no trait has one. */
export function traitEdges(held: readonly TraitHolding[]): FighterTraitEdges | null {
  const e: FighterTraitEdges = {
    pressAttack: traitRollMod(held, ['pressAttack']).total,
    defence: traitRollMod(held, ['defence']).total,
    suddenStart: traitRollMod(held, ['suddenStart']).total,
    taunt: traitRollMod(held, ['taunt', 'provocation']).total,
  };
  return e.pressAttack || e.defence || e.suddenStart || e.taunt ? e : null;
}

/** The melee style fought with (m8-skills, D-513): only for melee or unarmed fighting on Melee, never sabers or blasters. */
function styleFor(held: Readonly<Record<string, number>>, weapon: WeaponKind, skillId: string, melee: number): { style?: NonNullable<Fighter['style']> } {
  if (skillId !== 'melee' && !(weapon === 'unarmed' && skillId === 'agility')) return {};
  const st = fightStyle(held, weapon === 'unarmed', melee);
  return st ? { style: st } : {};
}

export function fighterFromLevels(id: string, name: string, levels: Readonly<Record<string, number>>, loadout: Loadout, opts: { minion: boolean; vitalityLost: number; wounds: readonly Wound[]; lasting: readonly LastingInjury[]; shatterpoint: number; lightSide: boolean; forceBody?: number; styles?: Readonly<Record<string, number>>; archetype?: string }): Fighter {
  const defense = npcDefense(levels, opts.archetype ?? null);
  const lv = (k: string): number => levels[k] ?? 0;
  const { skillId, form } = fightingSkill(loadout, lv, null);
  // The Force in the body, as the player's is (D-495).
  const body = (k: string): number => npcPerformance(levels, k, opts.forceBody);
  // A lost leg cuts the meters' capacity for an NPC too (D-252).
  const caps = capacities(capacityEndurance(body('endurance'), opts.lasting), lv('willpower'), lv('forceControl'));
  // The lasting injuries' Endurance penalty (D-255), for an NPC as for the player.
  const maxV = maxVitalityWithLasting(maxVitality({ endurance: body('endurance'), strength: body('strength'), bodyAbility: Math.max(lv('forceSpeed'), lv('forceJump')) }), lastingPenalty(opts.lasting, 'endurance'));
  return {
    id,
    name,
    skillId,
    level: skillId === 'agility' ? body(skillId) : lv(skillId),
    rust: 0,
    form,
    weapon: loadout.weapon,
    armor: loadout.armor,
    saberResistant: loadout.saberResistant,
    forceSense: lv('forceSense'),
    tactics: lv('tactics'),
    willpower: lv('willpower'),
    agility: body('agility'),
    endurance: body('endurance'),
    shatterpoint: opts.shatterpoint,
    lightSide: opts.lightSide,
    minion: opts.minion,
    stateOfMind: null,
    stance: 'balanced',
    vitality: Math.max(0, maxV - opts.vitalityLost),
    maxVitality: maxV,
    wounds: opts.wounds,
    lasting: opts.lasting,
    meters: { p: 0, f: 0 },
    caps: { p: caps.p, f: caps.f },
    ...(opts.styles ? styleFor(opts.styles, loadout.weapon, skillId, lv('melee')) : {}),
    position: 0,
    disarmedFor: 0,
    insightUsed: false,
    shatterpointUsed: false,
    out: false,
    engagedElsewhere: false,
    dead: false,
    pendingManeuver: null,
    forceResistance: forceResistanceOf(lv),
    ...(defense ? { defense } : {}),
  };
}

export function buildNpcFighter(s: GameState, npcId: string, live = true): { fighter: Fighter; rank: string | null; archetype: string } {
  const npc = selectNpc(s, npcId)!;
  const gen = selectNpcGen(s, npcId)!;
  const levels = selectNpcLevels(s, npcId);
  const canon = npc.canonId ? CANON_BY_ID.get(npc.canonId) : undefined;
  const archetype = canon?.archetype ?? gen.archetype;
  // A training saber is for practice (D-242; pass 3: a Sith acolyte attacking two Jedi with one): in a real fight an
  // initiate or acolyte carries a lightsaber; a spar's mode sets the blades for everyone.
  let loadout = loadoutFor(archetype, live ? null : gen.rank);
  // Mandalorian armor (D-158): canon armor, else a beskar roll by era, seeded per NPC.
  if (archetype === 'mandalorian') {
    const beskar = canon?.armor ? canon.armor === 'beskar' : nextFloat(seedRng(`${gen.seed}:beskar`))[0] < beskarChanceAt(dateFromAbsDay(s.clock.now.day).year);
    loadout = { ...loadout, saberResistant: beskar };
    // A slugthrower is carried alongside the blaster now (m9-mandalorian-kit 5, D-738; was D-200's roll for one instead): npcMundane's kit.
  }
  if (canon?.weapon) loadout = { ...loadout, weapon: canon.weapon };
  // The weapon the description names (D-239): "amphistaff in hand" is a melee fighter, whatever the role's default.
  else if (RANGED_WEAPONS.includes(loadout.weapon)) {
    const named = weaponFromDescription(npc.description);
    if (named) loadout = { ...loadout, weapon: named };
  }
  const fighter = fighterFromLevels(npcId, npc.name, levels, loadout, {
    minion: false,
    vitalityLost: npc.health?.vitalityLost ?? 0,
    wounds: (npc.health?.wounds ?? []) as Wound[],
    lasting: (npc.health?.lasting ?? []) as LastingInjury[],
    shatterpoint: canon?.specialTalents?.includes('shatterpointPerception') ? (levels['forceSense'] ?? 0) : 0,
    lightSide: gen.path === 'jedi',
    ...(canon ? { forceBody: namedForceBody(canon) } : {}),
    ...(npc.styles ? { styles: npc.styles } : {}),
    archetype,
  });
  const blade = loadout.weapon === 'lightsaber' ? (canon?.bladeColor ?? bladeColorFor(gen.path, archetype, gen.seed)) : null;
  // The weapon's and the armor's own names from the description, or the Vong caste's (pass 4 issue 12).
  const vongKind = archetype === 'yuuzhanVongWarrior' ? MINION_KINDS.find((k) => k.archetype === archetype) : undefined;
  const weaponName = loadout.weapon === 'melee' ? (weaponNameFromDescription(npc.description) ?? vongKind?.weaponName ?? null) : null;
  const armorName = armorNameFromDescription(npc.description) ?? (loadout.saberResistant ? (vongKind?.armorName ?? null) : null);
  // Morale by archetype (D-256); a droid NPC never breaks.
  const morale = npc.speciesId === 'droid' ? moraleFor('', 'battleDroid') : moraleFor(archetype);
  // The subduing means a capture would use (D-262) and a Sith duelist's tactical withdrawal (D-263).
  const subdue = subdueFor({ archetype, weapon: loadout.weapon, weaponName, forceChoke: levels['forceChoke'], forceLightning: levels['forceLightning'] });
  const withdraw = withdrawChanceFor(archetype);
  const edges = traitEdges(selectNpcTraitHoldings(s, npcId));
  const shield = /cortosis shield/i.test(npc.description);
  // NPCs use the Force in fights (m9-npc-force, D-724): the kit from its levels; a canon figure's sheet sets its reliance and favourites.
  // A real fight only: a spar takes no Force (the policy refuses it too).
  const year = dateFromAbsDay(s.clock.now.day).year;
  const sheet = canon ? [...canon.anchors].filter((a) => a.basis === 'sheet').sort((a, b) => Math.abs(a.bby + year) - Math.abs(b.bby + year))[0]?.levels : undefined;
  const kit = live
    ? npcForceKit({ levels, archetype, path: gen.path, rank: gen.rank, seed: canon ? `canon:${canon.canonId}` : gen.seed, ...(sheet ? { sheet } : {}), pronoun: selectNpcPronouns(s, npcId).subject as NpcForceKit['pronoun'], saber: loadout.weapon === 'lightsaber', ci: RANK_CI[gen.rank ?? ''] ?? RANK_CI_DEFAULT })
    : null;
  // A Marauder fights in Juyo or Ataru (A7) when known near its best form.
  const mForm = kit?.temperament === 'marauder' && fighter.form ? marauderForm(kit.forms) : null;
  const formed = mForm && mForm !== fighter.form ? { form: mForm, skillId: mForm, level: levels[mForm] ?? fighter.level } : {};
  // A Mandalorian's kit (m9-mandalorian-kit, D-738): a canon (named) Mandalorian carries the elite's; the rest the regular's. A canon weapon
  // that is already a slugthrower carries none beside it.
  const mando = npcMundane(archetype, { melee: levels['melee'] ?? 0, elite: !!canon, seed: gen.seed });
  if (canon?.weapon && !RANGED_WEAPONS.includes(canon.weapon)) delete mando.kinetic;
  return { fighter: { ...fighter, ...formed, ...mando, ...(kit ? { npcForce: kit } : {}), ...(edges ? { traits: edges } : {}), ...(shield ? { cortosisShield: true } : {}), forceTraits: characterForceTraits(npc.speciesId, canon?.insideForce === true, canon?.ownForceTraits), speciesId: speciesTableId(npc.speciesId), ...(blade ? { bladeColor: blade } : {}), ...(weaponName ? { weaponName } : {}), ...(armorName ? { armorName } : {}), morale, subdue, ...(withdraw > 0 ? { withdraw } : {}) }, rank: gen.rank, archetype };
}

export function buildMinionFighter(s: GameState, kindId: string, grade: number, index: number, fightId: string, beskar = false, weapon: WeaponKind | null = null, number: number = index + 1): Fighter {
  const kind = MINION_KINDS.find((k) => k.id === kindId) ?? MINION_KINDS[0]!;
  const inputs = minionInputs(kindId, grade, `${fightId}:${kindId}:${index}`);
  const base = npcLevelsFor(inputs, 'human', inputs.age, s.clock.now.day);
  // The kind's weapon-skill profile (D-195): the main weapon always has a trained level.
  const w = minionWeaponLevel(kindId, grade);
  const levels = w ? { ...base, [w.skill]: Math.max(base[w.skill] ?? 0, w.level) } : base;
  const loadout: Loadout = { weapon: weapon ?? kind.weapon, armor: kind.armor, saberResistant: kind.saberResistant === true || (kind.saberResistant === 'byEra' && beskar) };
  const f = fighterFromLevels(`${fightId}:${kindId}:${index}`, `${kind.label.charAt(0).toUpperCase()}${kind.label.slice(1)} ${number}`, levels, loadout, { minion: true, vitalityLost: 0, wounds: [], lasting: [], shatterpoint: 0, lightSide: false });
  const v = f.maxVitality * kind.vitalityMult;
  const droid = DROID_MINION_KINDS.includes(kind.id);
  // A Yuuzhan Vong minion is outside the Force like a named one (D-192, D-239).
  const vong = kind.archetype === 'yuuzhanVongWarrior';
  // Sith acolytes carry red blades (D-205).
  const blade = loadout.weapon === 'lightsaber' ? BLADE_COLORS.sith[0] : null;
  // A droid kind dodges no better than it shoots (Jared, D-223; pass 2 balance row 7: a B1 dodged a thrown object at
  // +3.6 but shot at +1.4 - 3): its Agility is min(Agility, weapon level).
  const subdue = subdueFor({ archetype: kind.archetype, weapon: loadout.weapon, weaponName: weapon ? null : (kind.weaponName ?? null), forceChoke: levels['forceChoke'], forceLightning: levels['forceLightning'] });
  return { ...f, ...minionMundane(kind.id, { melee: levels['melee'] ?? 0, seed: `${fightId}:${kindId}:${index}` }), morale: moraleFor(kind.archetype, kind.id), subdue, ...(blade ? { bladeColor: blade } : {}), ...(kind.weaponName && !weapon ? { weaponName: kind.weaponName } : {}), ...(kind.armorName ? { armorName: kind.armorName } : {}), vitality: v, maxVitality: v, coordination: kind.coordination, ...(kind.accuracy ? { accuracy: kind.accuracy } : {}), ...(droid ? { forceTraits: speciesForceTraits('droid'), forceResistance: 0, agility: Math.min(f.agility, f.level) } : {}), ...(vong ? { forceTraits: speciesForceTraits('yuuzhanVong') } : {}), ...(HEAVY_MINION_KINDS.includes(kind.id) ? { bodySize: 'heavy' as const } : {}), ...(kind.id === BASILISK.kind ? { immovable: true } : {}) };
}

/** The duel context from the terrain tags and stakes (rolls §5, D-144). */
export function buildContext(_s: GameState, terrainTags: readonly string[], stakes: string, sparring: SparringMode | null): DuelContext {
  const situations = new Set<MatchupSituation>();
  let footing = 0;
  let positionAttempt = 0;
  const hazards: TerrainHazard[] = [];
  let cover = false;
  let forceNegated = false;
  for (const t of terrainTags) {
    const tag = TERRAIN_BY_ID.get(t);
    if (!tag) continue;
    if (tag.situation) situations.add(tag.situation);
    if (tag.footing) footing = Math.min(footing, tag.footing);
    if (tag.positionAttempt) positionAttempt = Math.min(positionAttempt, tag.positionAttempt);
    if (tag.hazard) hazards.push({ ...tag.hazard, label: tag.label });
    if (tag.cover) cover = true;
    if (tag.forceNegation) forceNegated = true;
  }
  // The sparring accident's floor (D-143; the constant deleted unread in opt-2, applied in m9-missions A4): a spar whose terrain
  // carries no hazard of its own is on a flat floor, about 1 in 200 bouts for a minor injury (the flat floor's hazard, D-185).
  if (sparring !== null && hazards.length === 0) {
    const floor = TERRAIN_BY_ID.get('flatFloor')!;
    hazards.push({ ...floor.hazard!, label: floor.label });
  }
  // A sparring bout rolls its terrain once; a real fight every TERRAIN_HAZARD_EVERY exchanges (D-185).
  return { sparring, situations: [...situations], footing, dyingRiskStakes: stakes === 'lethal' || stakes === 'serious', hazards, positionAttempt, hazardEvery: stakes === 'spar' ? null : TERRAIN_HAZARD_EVERY, ...(cover ? { cover } : {}), ...(forceNegated ? { forceNegated } : {}) };
}

/** Sparring mode (D-144): the rank's default, or the academy mode for the Sith at an academy in its years. */
export function sparringModeFor(s: GameState): SparringMode {
  const rank = selectRank(s);
  if (selectPath(s) === 'sith') {
    const loc = selectCurrentLocation(s);
    const place = `${loc?.name ?? ''} ${loc?.region ?? ''}`.toLowerCase();
    const bby = -dateFromAbsDay(s.clock.now.day).year;
    if (SITH_ACADEMIES.some((a) => bby <= a.fromBby && bby >= a.toBby && place.includes(a.location.replace('-v', ' v').replace('-', ' ')))) return 'academy';
  }
  return SPARRING_DEFAULT_BY_RANK[rank] ?? 'trainingSaber';
}

