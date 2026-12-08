// Combat feature (architecture §2-4; rolls.md §3-6; combat-xp.md; D-143..D-157). Owns the fight: a deferred
// combatStarted, the active duel, the player's beat actions, the NPC fates and the last fight's summary. Every roll is
// the engine's (src/engine/duel.ts, combatForce.ts, sequence.ts); the AI only proposes that a fight starts, how it
// ends without wounds (fled, surrendered, interrupted, truce), and which opponents are fighting an ally.
import { ACTION_TECHNIQUE, APPLICATION_BY_ID, TECHNIQUE_BY_ID } from '../../data/forceTechniques';
import { firstUsePenalty, techniqueTermLabel } from '../../engine/forceTechniques';
import { ciFightShares, ciTrackOf, sparGroupLevel, type CiTrack } from '../../engine/appliedExperience';
import { fightExchanges } from '../../engine/combatXp';
import { z } from 'zod';
import { THREATS, type ShieldPower, type ThreatKind } from '../../data/forceDefense.config';
import { STRIKE_AT, strikeIntentFor, INTERRUPT_CATEGORIES, INTERRUPT_CAUSES, INTERRUPT_FIGHTER_WORDS, INTERRUPT_RESTATES, CAPTOR_RULES, FATE_ACT_NOTE, FATE_BY_STAKES, FATE_CHOICE_EXPIRY, FATE_ROLL, HEROIC_ACT, MANEUVERS, NPC_FATES, SPARRING_MODES, STANCES, TACTICS, FORM_CHANGE_COST, isNarratedBeat, type BeatReason, type FateKind, type InterruptCategory, type InterruptCause, type NpcFate } from '../../data/combat.config';
import { afterBout, newSession, runSession, sessionOutcome, type SparSessionState } from '../../engine/sparSession';
import { roundStats } from '../../engine/tournamentStats';
import { hazardOnAll, rollBoutHazards } from '../../engine/terrainHazard';
import { BODY_PARTS, EFFORT_INPUTS, normalizeEffort, WEAPON_KINDS, type BodyPart, type EffortInput, type HazardType, type WeaponKind } from '../../data/health.config';
import { MINION_COUNT, MINION_KIND_IDS, MINION_KINDS, beskarChanceAt, minionKindForYear, minionKindInEra, minionKindPlausible, minionKindPlural } from '../../data/npcGen.config';
import { dateFromAbsDay, toAbsSecond } from '../../engine/calendar';
import { WEAPON_NAMES } from '../../data/weapons';
import { COMBAT_STAKES, type CombatOutcome, type CombatStakes } from '../../data/progression.config';
import { SEQUENCE_SCHEMA_MAX, SEQUENCE_STEP_KINDS } from '../../data/sequence.config';
import { FORM_IDS, SKILL_BY_ID } from '../../data/skills';
import { PLACE_OBJECTS, TERRAIN_BY_ID, TERRAIN_IDS, type ObjectSize } from '../../data/terrain';
import { DEFAULT_MINION_KIND, minionKindFromWords, terrainFromWords } from '../../data/entityWords';
import { groupAsMinions, isGroupNpc } from './groups';
import { ciTargetOf, FORCE_ACTION_ABILITY, forceShareText, FORCE_ACTION_KINDS, type ForceActionKind } from '../../engine/combatForce';
import { fireShare } from '../../engine/fireGeometry';
import { beatAfter, cannotDuel, cannotStandText, currentTarget, disengageContest, resolveExchange, startCover, startDuel, tryShatterpoint, type DuelState, type ExchangeRecord, type Fighter, type RunMode } from '../../engine/duel';
import { placeTerrain, setupBands, startingBand } from '../../engine/bands';
import { whipcordAttack, whipcordReady } from '../../engine/mandoKit';
import { MOVE_KINDS, MOVE_VIA, type MoveKind, type MoveVia } from '../../data/bands.config';
import { rollMinionGrade } from '../../engine/npcGen';
import { basicRoll } from '../../engine/rolls';
import { nextFloat, nextInt, type RngState } from '../../engine/rng';
import { facedAgainst, seedReads } from '../../engine/reads';
import { halvePatterns, movePattern, runPassive, runSequence, sequenceCap, UNKNOWN_PREFIX, usePattern, type ForceProfile, type SequenceResult, type SequenceStep } from '../../engine/sequence';
import { isDying, isIncapacitated, type Wound } from '../../engine/wounds';
import type { GameState } from '../../state/gameState';
import type { ApplyCtx, FeatureModule, GameEvent } from '../../state/types';
import { selectPath } from '../character/selectors';
import { selectNow } from '../clock/selectors';
import { selectFatigue, selectMaxVitality } from '../health/selectors';
import { selectNpc, selectNpcGen, selectNpcLevels } from '../npcs/selectors';
import { selectAbilityTerm, selectApplicationOpen, selectApplicationWhyNot, selectCI, selectDisciplineLevel, selectLevelExact, selectPerformance, selectTechniqueHours, selectUsableLevel } from '../progression/selectors';
import { selectRank } from '../ranks/selectors';
import { buildContext, buildMinionFighter, buildNpcFighter, buildPlayerFighter, sparringModeFor } from './build';
import { fightConstraint, partnerOf } from './mundane';
import { areaAttack, areaMeansReady, outsideForce, pointBlankGambit } from '../../engine/mundaneTools';
import type { AreaMeans } from '../../data/mundane.config';
import { exploitConstraint } from '../../engine/forceHold';
import { BASILISK, INTERRUPT_MEANS, PARTNER, type InterruptMeans } from '../../data/mundane.config';
import { stopAt as npcStopAt } from '../../engine/npcForce';
import { combatSliceSchema, emptyCombat, pendingFightSchema, type ActiveFight, type CombatSlice, type FightSummary, type PendingFight } from './combat';
import { holdAgainst } from '../../engine/who';
import { PLAN, PLAN_KINDS } from '../../data/duelists';
import { beginHold, playerHold } from './holds';
import { trailChance } from '../../engine/holds';
import { TRAIL } from '../../data/holds';
import { seedRng } from '../../engine/rng';
import { selectLocationChain } from '../locations/selectors';
import { pursuitSchema, type Pursuit } from './combat';
import { selectCanBeat, selectCanPlan, selectDuelistBar, selectDuelTier, selectFightSecurity, selectPlanWins } from '../world/selectors';
import { fateIsLive, selectActiveFight, selectCombat, selectPlanReady } from './selectors';
import { decideStakes, instructorsStopFor, selectHostilityBacked } from './stakes';
import { selectEnemyFaction, selectTraitorAgainstPlayer } from '../npcs/selectors';
import { callInTest, selectAtHome, selectCompanionIds } from '../duty/selectors';
import { STAGE_RULES } from '../../data/missions.config';
import { STRIKE_FOR_REAL } from '../../data/allegiances';
import { EXCHANGE_SECONDS } from '../../data/combat.config';

const absNow = (s: GameState): number => s.clock.now.day * 86_400 + s.clock.now.second;
const npcRefKinds = { opponentRef: ['npc'], opponentRefs: ['npc'], engagedElsewhereRefs: ['npc'], wantAliveRefs: ['npc'], npcRef: ['npc'] } as const;

/** Starts a fight from a pending combatStarted or a fight intent (deferred events resolve at the next step b, D-29). */
function startFight(s: GameState, spec0: PendingFight, fightId: string): { active: ActiveFight; rng: RngState; notes: string[]; emit: GameEvent[] } {
  let rng = s.meta.rngState;
  const notes: string[] = [];
  // A group entry is several bodies (m9-playtest5b item 3): fought as a minion group, never one fighter.
  const groupIds = spec0.opponentRefs.filter((id) => { const n = selectNpc(s, id); return n != null && isGroupNpc(n); });
  const spec: PendingFight = groupIds.length
    ? {
        ...spec0,
        opponentRefs: spec0.opponentRefs.filter((id) => !groupIds.includes(id)),
        minionGroups: [
          ...spec0.minionGroups,
          ...groupIds.map((id) => {
            const n = selectNpc(s, id)!;
            const g = groupAsMinions(n);
            notes.push(`${n.name} is a group: fought as ${g.count} ${minionKindPlural(g.kind)} (m9-playtest5b item 3)`);
            return { kind: g.kind, count: g.count, ...((spec0.wantAlive ?? []).includes(id) ? { wantAlive: true } : {}) };
          }),
        ],
      }
    : spec0;
  const emit: GameEvent[] = [];
  const opponents: Fighter[] = [];
  const meta: ActiveFight['meta'] = { pc: { npcId: null, minionKind: null, rank: selectRank(s) } };
  for (const id of spec.opponentRefs) {
    if (!selectNpc(s, id)) continue;
    const b = buildNpcFighter(s, id, spec.stakes !== 'spar');
    // Strike intent from the archetype and the scene (D-260): capture when the scene wants the player alive and the
    // loadout has a subduing means (D-262), else the archetype's kill or disarm.
    const intent = strikeIntentFor(b.archetype, spec.stakes, (spec.wantAlive ?? []).includes(id), b.fighter.subdue ?? null);
    if ((spec.wantAlive ?? []).includes(id) && intent !== 'capture' && spec.stakes !== 'spar') notes.push(`${b.fighter.name} has no way to subdue (${b.fighter.weaponName ?? b.fighter.weapon}): strikes to ${intent}`);
    // The power bar (D-491): whom this player cannot beat breaks off instead. Real fights only; a spar is a lesson.
    const aboveBar = spec.stakes !== 'spar' && !selectCanBeat(s, selectNpc(s, id)!.canonId);
    opponents.push({ ...b.fighter, intent, engagedElsewhere: spec.engagedElsewhere.includes(id), ...(aboveBar ? { aboveBar: true } : {}) });
    meta[id] = { npcId: id, minionKind: null, rank: b.rank };
    if (!selectNpc(s, id)!.gen) emit.push({ type: 'npcGenerated', npcRef: id });
  }
  const year = dateFromAbsDay(s.clock.now.day).year;
  // A named Mandalorian rides a Basilisk war droid into the fight, rarely, in the Mandalorian Wars' years (m9-mandalorian-kit 7, D-738):
  // seeded per fight and rider, so the campaign's dice do not move. The droid is its own target.
  if (spec.stakes !== 'spar' && minionKindInEra(BASILISK.kind, year)) {
    for (const id of spec.opponentRefs) {
      const o = opponents.find((x) => x.id === id);
      if (!o || o.doctrine !== 'mandalorian' || o.engagedElsewhere) continue;
      if (nextFloat(seedRng(`basilisk:${s.meta.campaignId}:${fightId}:${id}`))[0] >= BASILISK.mountChance) continue;
      const [grade] = rollMinionGrade(seedRng(`basilisk-grade:${fightId}:${id}`), BASILISK.kind);
      const droid = buildMinionFighter(s, BASILISK.kind, grade, opponents.length, fightId, false, null, opponents.filter((x) => meta[x.id]?.minionKind === BASILISK.kind).length + 1);
      opponents.push({ ...droid, name: `${o.name}'s ${droid.name}`, intent: strikeIntentFor('soldier', spec.stakes, false, null) });
      meta[droid.id] = { npcId: null, minionKind: BASILISK.kind, rank: null };
      notes.push(`${o.name} rides a Basilisk war droid into the fight: the droid is its own target`);
    }
  }
  for (const [gi, g] of spec.minionGroups.entries()) {
    // Minion kinds are era-gated (D-213): a kind asked for outside its years becomes its era's kind.
    const era0 = minionKindForYear(MINION_KIND_IDS.includes(g.kind) ? g.kind : 'trooper', year);
    // And to the date (m9-overnight 2B8): a war's soldiers only while its war is on.
    const plaus = minionKindPlausible(era0.kind, dateFromAbsDay(s.clock.now.day), selectLocationChain(s, s.locations.currentId).find((l) => l.kind === 'planet' || l.kind === 'moon')?.name ?? null);
    const era = plaus.note ? { kind: plaus.kind, note: plaus.note } : era0;
    const kind = era.kind;
    if (era.note) notes.push(era.note);
    for (let i = 0; i < g.count; i++) {
      let grade: number;
      [grade, rng] = rollMinionGrade(rng, kind);
      // Mandalorians roll beskar one by one, by era (D-158).
      let beskar = false;
      if (MINION_KINDS.find((k) => k.id === kind)?.saberResistant === 'byEra') {
        let u: number;
        [u, rng] = nextFloat(rng);
        beskar = u < beskarChanceAt(dateFromAbsDay(s.clock.now.day).year);
      }
      // A Mandalorian's slugthrower is carried alongside the blaster (m9-mandalorian-kit 5, D-738): the minion's kit, seeded by its id.
      // Numbered within its kind (pass 2: "B1 battle droid 2" was the first droid, after the duelist).
      const number = opponents.filter((o) => meta[o.id]?.minionKind === kind).length + 1;
      // A dev /fight weapon for the group (D-215) overrides the kind's weapon and the Mandalorian slugthrower roll.
      const f = buildMinionFighter(s, kind, grade, opponents.length, fightId, beskar, g.weapon ?? null, number);
      // A minion strikes with its kind's archetype's intent (D-260); a group sent to take the player alive captures
      // when its loadout can subdue (D-262).
      opponents.push({ ...f, group: `g${gi}`, intent: strikeIntentFor(MINION_KINDS.find((k) => k.id === kind)?.archetype ?? 'soldier', spec.stakes, g.wantAlive === true, f.subdue ?? null) });
      meta[f.id] = { npcId: null, minionKind: kind, rank: null };
      // A Basilisk war droid comes with its rider (m9-mandalorian-kit 7, D-738): a Mandalorian minion of the same grade, a separate target.
      if (kind === BASILISK.kind) {
        const rider = buildMinionFighter(s, BASILISK.rider, grade, opponents.length, fightId, beskar, null, opponents.filter((o) => meta[o.id]?.minionKind === BASILISK.rider).length + 1);
        opponents.push({ ...rider, name: `${rider.name} (riding ${f.name})`, group: `g${gi}`, intent: strikeIntentFor('mandalorian', spec.stakes, g.wantAlive === true, rider.subdue ?? null) });
        meta[rider.id] = { npcId: null, minionKind: BASILISK.rider, rank: null };
      }
    }
  }
  // A spar's stakes: the session's story-event choice (D-172; academy stakes only on the Sith path), else the default.
  const asked = spec.sparringMode ?? null;
  if (asked === 'academy' && selectPath(s) !== 'sith') notes.push('academy stakes are Sith only: controlled live blades instead');
  const sparring = spec.stakes === 'spar' ? (asked === 'academy' && selectPath(s) !== 'sith' ? 'controlled' : (asked ?? sparringModeFor(s))) : null;
  let ctx = buildContext(s, spec.terrainTags, spec.stakes, sparring);
  let player = buildPlayerFighter(s, spec.stakes !== 'spar');
  // The master or an ally present fights beside the player (m9-playtest8 item 4, D-719; the help term existed on mission rolls, B7): +2 an
  // ally on the player's rolls, at most +4. Never in a spar (a lesson, one on one), never someone the player is fighting.
  const allies = spec.stakes === 'spar' ? [] : selectCompanionIds(s).filter((id) => !spec.opponentRefs.includes(id) && selectNpc(s, id)?.status === 'active');
  if (allies.length) {
    // Between two non-Force fighters a partner's help is about +1 (m9-overnight-followup 1); beside or as a Force user, +2.
    const each = (id: string): number => (outsideForce(player) && selectNpcGen(s, id) && outsideForce(buildNpcFighter(s, id).fighter) ? PARTNER.helpBetweenMundane : STAGE_RULES.allyBonus);
    const value = Math.min(STAGE_RULES.allyBonusMax, allies.reduce((a, id) => a + each(id), 0));
    player = { ...player, help: { source: `help from ${allies.map((id) => selectNpc(s, id)!.name).join(' and ')}`, value } };
    notes.push(`${allies.map((id) => selectNpc(s, id)!.name).join(' and ')} fight${allies.length === 1 ? 's' : ''} beside the player: +${value} help on the player's rolls`);
    // An ally who knows Barrier may put one over the player (m9-npc-force B): the strongest such ally, with its own meter for the fight.
    const shieldAlly = allies
      .filter((id) => selectNpcGen(s, id))
      .map((id) => buildNpcFighter(s, id).fighter)
      .filter((f) => f.npcForce?.powers.barrier && (f.defense?.barrier ?? 0) > 0)
      .sort((x, y) => y.defense!.barrier - x.defense!.barrier)[0];
    if (shieldAlly) {
      player = { ...player, allyBarrier: { by: shieldAlly.name, strength: shieldAlly.defense!.barrier, f: 0, cap: shieldAlly.caps.f, stopAt: npcStopAt(shieldAlly.npcForce!), reliance: shieldAlly.npcForce!.reliance } };
      notes.push(`${shieldAlly.name} can put a barrier over the player (barrier ${shieldAlly.defense!.barrier.toFixed(0)})`);
    }
    // The partner (m9-sith-vs-mundane 2b): the first ally attacks a Force user who holds the player, to break the hold.
    const partnerId = allies.find((id) => selectNpcGen(s, id));
    if (partnerId) player = { ...player, partner: partnerOf(buildNpcFighter(s, partnerId).fighter) };
  }
  // The share of the foes' fire aimed at the player (m9-padawan-solo part 2, D-740): split with the allies beside them; a battle spreads it.
  {
    const share = fireShare(allies.length, spec.battle ?? null);
    if (share < 1) ctx = { ...ctx, fireShare: share };
  }
  // The reflex toggle carries across fights (D-716).
  if (s.combat.reflexOff && player.defense) player = { ...player, defense: { ...player.defense, reflexOff: true } };
  if (sparring === 'trainingSaber' && (player.weapon === 'lightsaber' || player.weapon === 'trainingSaber')) player = { ...player, weapon: 'trainingSaber' };
  const sparOpps = sparring === 'trainingSaber' ? opponents.map((o) => (o.weapon === 'lightsaber' ? { ...o, weapon: 'trainingSaber' as const } : o)) : opponents;
  // An ambush claim becomes a perception contest (rolls §5): defender d20 + Force Sense / 10 vs attacker d20 + stealth / 10.
  let surprise: 'A' | 'B' | null = null;
  if (spec.ambushClaim && opponents.length) {
    const stealth = Math.max(...spec.opponentRefs.map((id) => selectNpcLevels(s, id)['stealth'] ?? 0), 0);
    const [d, r1] = basicRoll(rng, Math.max(player.forceSense, selectUsableLevel(s, 'investigation')), []);
    const [a, r2] = basicRoll(r1, stealth, []);
    rng = r2;
    if (a.total > d.total) {
      surprise = 'B';
      notes.push(`ambush: perception ${d.total.toFixed(1)} vs stealth ${a.total.toFixed(1)}; the opponent strikes first`);
    } else notes.push(`ambush spotted: perception ${d.total.toFixed(1)} vs stealth ${a.total.toFixed(1)}`);
  }
  // A planned ambush (m9-overnight 4.2c): an ambush the player laid and the code's check passed (planTried, here, still ready) gives the
  // player the first strike, Force user or not.
  if (surprise === null && spec.stakes !== 'spar' && spec.opponentRefs.some((id) => (s.combat.plans ?? []).some((p) => p.npcId === id && p.kind === 'ambush' && p.success) && selectPlanReady(s, id))) {
    surprise = 'A';
    notes.push('ambush: the planned ambush holds; the player strikes first');
  }
  // A plan holds unless the foe struck first (D-493).
  const planned = surprise !== 'B' && spec.stakes !== 'spar' && selectCanPlan(s) ? spec.opponentRefs.filter((id) => selectDuelistBar(s, selectNpc(s, id)?.canonId ?? null) === 'top' && selectPlanReady(s, id)) : [];
  for (const id of planned) notes.push(`the plan against ${selectNpc(s, id)!.name} holds: prepared, the character can buy time, not win`);
  // Lore ruling 3 (25 Nov 2026): against a Master-level foe a plan that holds lets the character win.
  const winning = surprise !== 'B' && spec.stakes !== 'spar' ? spec.opponentRefs.filter((id) => selectPlanWins(s, id)) : [];
  for (const id of winning) notes.push(`the plan against ${selectNpc(s, id)!.name} holds: prepared, the character can win`);
  const fightOpps0 = winning.length ? sparOpps.map((o) => (winning.includes(o.id) ? { ...o, aboveBar: false } : o)) : sparOpps;
  // Range bands (m9-distances, D-721): the narrator's setup words place who stands where; else a duel at close, a squad at short, an
  // ambush by the narrator's setup. Every opponent starts in a band (a spar too: partners face each other a few steps apart).
  const setup = setupBands(spec.ranges ?? null, fightOpps0.map((o) => ({ id: o.id, name: o.name, kind: meta[o.id]?.minionKind ?? null })));
  const bandTerrain = placeTerrain(spec.terrainTags, spec.ranges ?? null);
  // Shooters that start behind cover or on a height hold them (D-721); the player has cover at hand when it lies engaged or close.
  const fightOpps = fightOpps0.map((o) => startCover({ ...o, band: startingBand(o, { surprise, ...(setup.bands[o.id] ? { placed: setup.bands[o.id] } : {}) }), ...(setup.flank.has(o.id) ? { flank: true } : {}), ...(setup.rear.has(o.id) ? { rear: true } : {}) }, false, bandTerrain));
  player = startCover(player, true, bandTerrain);
  // Throwable objects: a seeded supply per terrain tag (D-146).
  const objects: Record<string, number> = {};
  const objectSizes: Record<string, ObjectSize> = {};
  for (const t of spec.terrainTags) {
    const tag = TERRAIN_BY_ID.get(t);
    if (!tag?.objects) continue;
    let n: number;
    [n, rng] = nextInt(rng, tag.objects.supply[0], tag.objects.supply[1]);
    objects[t] = n;
    objectSizes[t] = tag.objects.size;
  }
  // None from the terrain: the place's own (m9-playtest8 item 3, D-719), from the fight's own seed so the campaign's dice do not move.
  const placeTag = Object.keys(objects).length ? null : placeObjectsTag(s);
  const placeDef = placeTag ? TERRAIN_BY_ID.get(placeTag) : undefined;
  if (placeTag && placeDef?.objects) {
    objects[placeTag] = nextInt(seedRng(`objects:${s.meta.campaignId}:${fightId}:${s.clock.now.day}`), placeDef.objects.supply[0], placeDef.objects.supply[1])[0];
    objectSizes[placeTag] = placeDef.objects.size;
  }
  // Lasting familiarity (m9-adaptation D11): each side's read on the other's Forms already seen starts from the record.
  const today = selectNow(s).day;
  let seededPlayer = player;
  const seededOpps = fightOpps.map((o) => {
    const fam = meta[o.id]?.npcId ? selectNpc(s, meta[o.id]!.npcId!)?.familiarity : undefined;
    if (!fam) return o;
    seededPlayer = seedReads(seededPlayer, o.id, fam.youKnow, today);
    return seedReads(o, seededPlayer.id, fam.knowsYou, today);
  });
  // A scene constraint (m9-sith-vs-mundane 3): the narrator's words or the mission stage's, bound to the strongest Force user facing the player.
  const sc = spec.stakes === 'spar' ? { constraint: null, note: null } : fightConstraint(s, spec.constraint, seededOpps, fightId);
  if (sc.note) notes.push(sc.note);
  const duel0 = { ...startDuel(seededPlayer, seededOpps, rng, surprise), ...(sc.constraint ? { constraint: sc.constraint } : {}) };
  // The first bout's terrain accidents (D-144, D-184); a real fight is one bout. Health syncs like any duel damage.
  const hz = rollBoutHazards(duel0, ctx.hazards ?? [], selectNow(s).day);
  const duel = hz.duel;
  notes.push(...hz.notes);
  emit.push(...syncEmits(s, duel0, duel, meta));
  const active: ActiveFight = {
    id: fightId,
    startedAbs: absNow(s),
    stakes: spec.stakes,
    sparring,
    terrainTags: spec.terrainTags,
    ctx: { ...ctx, situations: [...ctx.situations], hazards: ctx.hazards ?? [], positionAttempt: ctx.positionAttempt ?? 0, hazardEvery: ctx.hazardEvery ?? null, cover: ctx.cover ?? false, forceNegated: ctx.forceNegated ?? false, bandTerrain },
    duel,
    patternUses: {},
    objects,
    objectSizes,
    meta,
    exchangeSkills: [],
    lastNarrated: 0,
    segmentStart: 0,
    beat: null,
    hidden: false,
    // A spar is a session of bouts up to 34 exchanges (D-168).
    session: spec.stakes === 'spar' ? newSession() : null,
    truceOffer: null,
    ...(planned.length ? { planned } : {}),
    ...(allies.length ? { allies } : {}),
  };
  notes.push(`fight ${fightId}: ${spec.stakes}${sparring ? ` (${sparring})` : ''} against ${opponents.map((o) => o.name).join(', ') || 'nobody'}`);
  return { active, rng: duel.rng, notes, emit: [...emit, { type: 'pacingSet', level: 'moment' }] };
}

/** The throwables tag of the place the fight is in (PLACE_OBJECTS): the nearest place up the chain whose kind has one. */
function placeObjectsTag(s: GameState): string | null {
  for (const l of selectLocationChain(s, s.locations.currentId)) if (PLACE_OBJECTS[l.kind]) return PLACE_OBJECTS[l.kind]!;
  return null;
}

/** The events that carry a segment's damage back to health (player) and npcs (named opponents). */
function syncEmits(s: GameState, before: DuelState, after: DuelState, meta: ActiveFight['meta']): GameEvent[] {
  const out: GameEvent[] = [];
  const a = after.a;
  const newWounds = a.wounds.slice(before.a.wounds.length) as Wound[];
  const lost = Math.max(0, selectMaxVitality(s) - a.vitality);
  if (newWounds.length || a.vitality !== before.a.vitality || a.meters.p !== before.a.meters.p || a.meters.f !== before.a.meters.f || (a.meters.m ?? 0) !== (before.a.meters.m ?? 0)) {
    // Backlash mental load (health §2, through forceMeter.ts) reaches the character with the other meters (D-194).
    out.push({ type: 'healthSynced', vitalityLost: lost, addWounds: newWounds, meters: { p: a.meters.p, f: a.meters.f, ...(a.meters.m !== undefined ? { m: a.meters.m } : {}) }, cause: 'duel' });
  }
  // A hit on a prosthetic is equipment damage (D-511): the aid's new condition reaches health.
  for (const l of a.lasting) {
    const was = before.a.lasting.find((x) => x.id === l.id);
    if (l.aidCondition && l.aidCondition !== was?.aidCondition) out.push({ type: 'prostheticDamaged', part: l.part, condition: l.aidCondition });
  }
  for (const o of after.opponents) {
    const m = meta[o.id];
    const prev = before.opponents.find((x) => x.id === o.id);
    if (!m?.npcId || !prev || (prev.vitality === o.vitality && prev.wounds.length === o.wounds.length)) continue;
    out.push({ type: 'npcHealthSynced', npcRef: m.npcId, health: { vitalityLost: Math.max(0, o.maxVitality - o.vitality), wounds: o.wounds, lasting: o.lasting } });
  }
  return out;
}

/** The skill used for each new exchange of a segment (combat XP by skill used). */
function withSkills(active: ActiveFight, before: DuelState, after: DuelState): string[] {
  const added = after.log.slice(before.log.length).filter((r) => r.kind !== 'force').length;
  return [...active.exchangeSkills, ...Array.from({ length: added }, () => after.a.skillId)];
}

function fateGroup(archetype: string): keyof typeof FATE_ROLL {
  if (archetype.startsWith('sith')) return 'sith';
  if (archetype.startsWith('jedi')) return 'jedi';
  if (archetype === 'soldier' || archetype === 'mandalorian') return 'military';
  if (archetype === 'smuggler' || archetype === 'bountyHunter') return 'underworld';
  return 'other';
}

/**
 * Concludes a fight (combat-xp §1-3, D-154): the combat branch of computeXp from the real duel log (fightResolved), E
 * and CI, heroicAct, NPC deaths and fates, the opponent's choice when the player is incapacitated, and the summary.
 */
function conclude(slice: CombatSlice, s: GameState, active: ActiveFight, outcome: CombatOutcome, reason: string): { slice: CombatSlice; emit: GameEvent[]; notes: string[]; rng: RngState } {
  const duel = active.duel as DuelState;
  const emit: GameEvent[] = [];
  const notes: string[] = [`fight ${active.id} ends: ${outcome} (${reason})`];
  const strikes = duel.log.filter((r) => r.kind !== 'force');
  // The exchanges for combat XP (m9-tune2): the gap from rested levels, the run against one opponent (a long close run pays more),
  // the track, good form, strain and pushing through.
  const exchanges = fightExchanges(duel.log, { skillAt: (i) => active.exchangeSkills[i] ?? duel.a.skillId, boutLengths: active.session?.bouts.map((x) => x.exchanges) ?? [], willpower: duel.a.willpower });
  // A spar with several partners counts as one at the strongest's level + 10 per extra (D-163); otherwise the largest gap.
  // An opponent who fought an ally the whole time (D-212) is not the player's: no gap, no heroic act, no fate.
  const faced = duel.opponents.filter((o) => !(o.engagedElsewhere && !o.out));
  // The kinds of foe faced (m9-npc-force2 item 7c): the CI tracks' fade counts fights by type.
  const isForceFoe = (o: Fighter): boolean => ciTargetOf(o, 'push').forceUser;
  const foes = { force: faced.some(isForceFoe), other: faced.some((o) => !isForceFoe(o)) };
  // A reflex or readied barrier or bubble is a Force use too (D-716 A5): practice of Push, and its application's use count. Its CI track
  // (item 7a) by what it stopped: a Force attack or a blade in a fight with a Force user counts against Force users, else against the rest.
  const reflexTrack = (threat: string): CiTrack => (foes.force && (['lightning', 'push', 'thrown', 'saber'].includes(threat) || !foes.other) ? 'force' : foes.other ? 'other' : 'force');
  const reflexUses = duel.log.flatMap((r) => (r.defense ?? []).filter((x) => x.side === 'A' && x.mode !== 'raised' && x.mode !== 'ally').map((x) => ({ abilityId: 'forceBarrier', gap: 0, appId: x.power === 'bubble' ? 'protectionBubble' : 'barrier', track: reflexTrack(x.threat) })));
  const forceUses = [...duel.log.filter((r) => r.kind === 'force' && r.force?.side === 'A').map((r) => ({ abilityId: r.force!.abilityId, gap: r.force!.effTarget - r.force!.effUser, action: r.force!.kind, ...(r.force!.appId ? { appId: r.force!.appId } : {}), track: r.force!.ciTrack ?? (foes.force ? 'force' : 'other') })), ...reflexUses];
  // CI by share (m9-npc-force3 item 1): the player's actions against foes of each track (blade, Force, movement; the exchanges the player only
  // defended while using the Force and the NPCs' own Force actions are not the player's), each reflex an action of its power. A Force action
  // counts on its own track as its use does (a far-below Force user counts as everyone else), any other action by its target.
  const targetTrack = (id: string): CiTrack => {
    const o = duel.opponents.find((x) => x.id === id);
    return o && isForceFoe(o) ? 'force' : 'other';
  };
  const trackActions: Record<CiTrack, number> = { force: 0, other: 0 };
  for (const r of duel.log) {
    if (r.duringForce || (r.kind === 'force' && r.force?.side !== 'A')) continue;
    trackActions[r.kind === 'force' ? (r.force!.ciTrack ?? (foes.force ? 'force' : 'other')) : targetTrack(r.targetId)]++;
  }
  for (const u of reflexUses) trackActions[u.track]++;
  const forceShares = ciFightShares(forceUses, trackActions).map((x) => ({ ...x, name: SKILL_BY_ID.get(x.abilityId)?.name ?? x.abilityId, share: Math.round(x.share * 1000) / 1000, factor: Math.round(x.factor * 1000) / 1000 })).sort((a, b) => b.share - a.share);
  if (forceShares.length) notes.push(`the Force in this fight (combat integration, once a fight by share): ${forceShareText(forceShares)}`);
  const opponentGap = active.stakes === 'spar' ? sparGroupLevel(duel.opponents.map((o) => o.level)) - duel.a.level : Math.max(0, ...faced.map((o) => o.level - duel.a.level));
  // The strongest opponent's form (D-427: learning by dueling a stronger opponent).
  const strongest = [...faced].sort((x, y) => y.level - x.level)[0];
  const opponentForm = strongest && FORM_IDS.includes(strongest.skillId) ? strongest.skillId : null;
  // A dark deed (m9-playtest8 item 15, D-719): the fight's first dark-side use of the Force on a person (not a droid), one a fight.
  const dark = duel.log.find((r) => r.kind === 'force' && r.force?.side === 'A' && r.force.user !== null && darkUseOnPerson(r.force.kind, r.force.appId) && !duel.opponents.find((o) => o.id === r.targetId)?.forceTraits?.includes('droid'));
  if (dark) {
    const app = appOfAction(dark.force!.kind, dark.force!.appId);
    emit.push({ type: 'darkDeedRecorded', what: app ? (APPLICATION_BY_ID.get(app)?.name ?? app) : (TECHNIQUE_BY_ID.get(dark.force!.kind)?.name ?? dark.force!.kind), victim: duel.opponents.find((o) => o.id === dark.targetId)?.name ?? 'a person' });
  }
  if (exchanges.length || forceUses.length) emit.push({ type: 'fightResolved', stakes: active.stakes, outcome, exchanges, forceUses, foes, trackActions, opponentGap, ...(opponentForm ? { opponentForm } : {}), ...(reason === 'surrendered' ? { surrendered: true } : {}), ...(active.field ? { field: true } : {}) });
  // m8-skills (D-513): strikes earned by reaching +3 on the advantage track teach a little Tactics; a style fought with grows;
  // a serious or lethal fight won is a deed on a service record.
  const earned = duel.log.filter((r) => r.kind === 'strike' && r.striker === 'A' && !r.surprise && r.advBefore >= STRIKE_AT).length;
  if (earned > 0) emit.push({ type: 'playXpEarned', source: 'strikes', strikes: earned, stakes: active.stakes });
  if (duel.a.style && strikes.length) emit.push({ type: 'styleFought', styleId: duel.a.style.id, stakes: active.stakes });
  if (outcome === 'won' && (active.stakes === 'serious' || active.stakes === 'lethal') && s.ranks.service) emit.push({ type: 'serviceDeedRecorded', why: `a ${active.stakes} fight won` });
  // heroicAct (flag-registry §2): a won lethal fight against an opponent 10+ stronger or of rank Sith Lord / Master.
  if (active.stakes === 'lethal' && outcome === 'won') {
    const heroic = faced.some((o) => o.level - duel.a.level >= HEROIC_ACT.gapAtLeast || HEROIC_ACT.ranks.includes(active.meta[o.id]?.rank ?? ''));
    if (heroic) emit.push({ type: 'flagSet', flag: `heroicAct:${active.id}` });
  }
  // The lasting record (m9-adaptation D10): the exchanges each side faced against the other's Forms, both ways, per named opponent.
  for (const o of duel.opponents) {
    const npcId = active.meta[o.id]?.npcId;
    if (!npcId) continue;
    const knowsYou = facedAgainst(o, duel.a.id);
    const youKnow = facedAgainst(duel.a, o.id);
    if (Object.keys(knowsYou).length || Object.keys(youKnow).length) emit.push({ type: 'familiarityRecorded', npcRef: npcId, knowsYou, youKnow });
  }
  const fates = [...slice.fates];
  for (const o of duel.opponents) {
    const m = active.meta[o.id];
    if (!m?.npcId) continue;
    if (o.dead) emit.push({ type: 'npcDied', npcRef: m.npcId, cause: `killed in fight ${active.id}` });
    // An opponent who cannot stand or has lost the weapon arm (D-198) is down too: spared, captured or finished off.
    // A named opponent who surrendered on morale (D-256) is at the player's mercy too; one who fled is gone.
    else if (outcome === 'won' && (o.yielded === 'surrendered' || isIncapacitated(o.wounds as Wound[]) || isDying(o.wounds as Wound[]) || cannotDuel(o))) fates.push({ npcId: m.npcId, fightId: active.id, options: [...NPC_FATES], atAbs: toAbsSecond(s.clock.now), locationId: s.locations.currentId, dying: isDying(o.wounds as Wound[]) });
  }
  // One stream (D-238): the fight's dice continue the campaign's. The fate roll draws after the last exchange, and the
  // stream after it goes back to meta, so the next fight never replays this one.
  let rng: RngState = duel.rng;
  let playerFate: FateKind | null = null;
  let captors: FightSummary['captors'] = null;
  const playerDown = outcome === 'lost' && (duel.a.out || isIncapacitated(duel.a.wounds as Wound[]) || isDying(duel.a.wounds as Wound[]) || cannotDuel(duel.a) !== null);
  // A surrender puts the player at the opponent's mercy too (D-216; pass 2: nothing was decided): the same fate roll.
  const surrendered = reason === 'surrendered';
  if (playerDown || surrendered) {
    const rule = FATE_BY_STAKES[active.stakes];
    const winner = duel.opponents.find((o) => !o.out) ?? duel.opponents[0]!;
    // A minion captor is its kind's archetype (D-239: Yuuzhan Vong warriors capture to sacrifice, named or not). An
    // execution on surrender stays a named captor's choice (D-218); minions only ever capture.
    const winnerMeta = active.meta[winner.id];
    const archetype = winnerMeta?.npcId ? (selectNpcGen(s, winnerMeta.npcId)?.archetype ?? 'other') : (MINION_KINDS.find((k) => k.id === winnerMeta?.minionKind)?.archetype ?? 'soldier');
    const rules = CAPTOR_RULES[archetype] ?? {};
    const captor = winnerMeta?.npcId ? rules : { ...(rules.capturesToExecute ? { capturesToExecute: true } : {}) };
    // Subdued by a capturing opponent (D-262): taken, whatever the stakes; no roll.
    if (reason === 'captured') playerFate = 'captured';
    else if (rule !== 'roll') playerFate = rule;
    else if (surrendered) {
      // A surrender is a capture by default (Jared, D-218); an archetype with an execution chance may kill instead.
      const chance = captor.surrenderExecution ? (active.stakes === 'lethal' ? captor.surrenderExecution.lethal : captor.surrenderExecution.serious) : 0;
      const [u, r] = nextFloat(rng);
      rng = r;
      playerFate = u < chance ? 'killingStrike' : 'captured';
    } else {
      const table = FATE_ROLL[fateGroup(archetype)];
      const [u, r] = nextFloat(rng);
      rng = r;
      if (active.stakes === 'lethal') playerFate = u < table.lethal[0] ? 'killingStrike' : u < table.lethal[0] + table.lethal[1] ? 'captured' : 'left';
      else playerFate = u < table.serious[0] ? 'captured' : 'left';
    }
    // Never taken captive in the character's own home base, except by a traitor or an enemy force (m9-playtest-fixes A1f, D-589).
    if (playerFate === 'captured' && selectAtHome(s)) {
      const wid = winnerMeta?.npcId ?? null;
      const enemyForce = winnerMeta?.minionKind ? true : wid !== null && (selectTraitorAgainstPlayer(s, wid) !== null || selectEnemyFaction(s, wid) || selectHostilityBacked(s, wid) !== null);
      if (!enemyForce) {
        playerFate = 'left';
        notes.push('no captivity in the home base: the opponent leaves the player where they fell');
      }
    }
    // The master or an ally fighting beside the player steps in before a capture (m9-playtest8 item 4: a Sith took the Padawan with the
    // master standing there).
    const standing = (active.allies ?? []).filter((id) => selectNpc(s, id)?.status === 'active');
    if (playerFate === 'captured' && standing.length) {
      playerFate = 'left';
      notes.push(`${standing.map((id) => selectNpc(s, id)!.name).join(' and ')} step${standing.length === 1 ? 's' : ''} in before the player can be taken: no capture`);
    }
    // Captors want a prisoner alive (Jared, D-225): a dying captive is stabilized, unless the captor captures to execute.
    const stabilized = playerFate === 'captured' && isDying(duel.a.wounds as Wound[]) && !captor.capturesToExecute;
    if (stabilized) emit.push({ type: 'woundsStabilized', by: 'the captors' });
    // A killing strike is a mortal wound, so the dying timer leaves room for a rescue (D-154).
    if (playerFate === 'killingStrike' && !isDying(duel.a.wounds as Wound[])) {
      emit.push({ type: 'healthSynced', vitalityLost: selectMaxVitality(s), addWounds: [{ id: 'fate', part: 'torso', severity: 'mortal', W: 55, stabilized: false, healProgress: 0, day: selectNow(s).day, source: 'a killing strike' }], cause: 'a killing strike' });
    }
    notes.push(`the opponent's choice: ${playerFate}`);
    if (playerFate === 'captured') {
      captors = captorsOf(duel, active, winner, s);
      notes.push(`captured by: ${captors.group}`);
      // One captivity record for fights and blockades; the engine alone ends it (D-471).
      emit.push({ type: 'captivityBegan', source: 'fight', sourceId: active.id, group: captors.group, kind: captors.kind, names: captors.names, weapon: captors.weapon ?? null, security: selectFightSecurity(captors.standing, captors.kind === null), atAbs: captors.atAbs });
    }
  }
  // The end card shows the state after the captors' care (pass 3: "Mira Tane: Dying" after "stabilized by the captors").
  const shown = playerDown || surrendered ? markStabilized(duel, emit) : duel;
  // Standing up to a top or apex duelist (D-489; D-496): the time bought is the fight's clock until the duelist had the way
  // past (D-497). It counts as a hold when it is what those who flee need there (the recorded place); never a win.
  const tier = selectDuelTier(s);
  const stood = active.stakes === 'spar' || outcome === 'won' ? [] : duel.opponents.flatMap((o) => {
    const npcId = active.meta[o.id]?.npcId ?? null;
    const bar = npcId ? selectDuelistBar(s, selectNpc(s, npcId)?.canonId ?? null) : null;
    if (!npcId || o.engagedElsewhere || (bar !== 'top' && bar !== 'apex')) return [];
    const planned = active.planned?.includes(npcId) === true;
    return [{ npcId, length: holdAgainst(tier === 'below' && planned ? 'master' : tier, bar), hold: playerHold(s, npcId, duel.a.level, active.id, duel.log.filter((r) => !r.duringForce).map((r) => r.seconds)) }];
  });
  const heldOff = stood.flatMap((x) => (x.length && x.hold.enough ? [{ npcId: x.npcId, length: x.length }] : []));
  // Against several at once, the time is what the first of them to get past gave.
  const hold = [...stood].sort((x, y) => x.hold.seconds - y.hold.seconds)[0]?.hold;
  if (hold) notes.push(`${selectNpc(s, hold.npcId)?.name ?? hold.npcId} held for about ${Math.round(hold.seconds)} s (${hold.need} s needed here): ${hold.enough ? 'enough' : 'not enough'}; not a win`);
  const last = {
    id: active.id,
    stakes: active.stakes,
    outcome,
    reason,
    exchanges: duel.exchange,
    seconds: duel.seconds,
    playerFate,
    recorded: active.sparring !== null,
    skillId: duel.a.skillId,
    day: selectNow(s).day,
    // The turn it ended in (m9-playtest2 item 14): the finished spar's buttons are offered on the next turn only.
    endedTurn: s.meta.turn,
    locationId: s.locations.currentId,
    duel,
    session: active.session ?? null,
    ...(heldOff.length ? { heldOff } : {}),
    ...(hold ? { hold } : {}),
    ...(forceShares.length ? { forceShares } : {}),
  };
  // An Apprentice Tournament round (D-608): its numbers go to the Padawan path, read from the same log as a round resolved in code.
  if (active.tournament) emit.push({ type: 'tournamentRoundEnded', round: active.tournament.round, stats: roundStats(duel, active.session ?? newSession(), active.tournament.ffa) });
  // A plan is spent by the fight it was for.
  const plans = (slice.plans ?? []).filter((p) => !duel.opponents.some((o) => o.id === p.npcId));
  return { slice: { ...slice, active: null, fates, ...(slice.plans ? { plans } : {}), last: { ...last, duel: shown, captors } }, emit, notes, rng };
}

/**
 * The player's captors (D-242): a named winner by name; a minion winner as its kind's group still standing ("4 line
 * troopers"), with the names, so the following scenes name the right captors.
 */
function captorsOf(duel: DuelState, active: ActiveFight, winner: DuelState['opponents'][number], s: GameState): NonNullable<FightSummary['captors']> {
  const kind = active.meta[winner.id]?.minionKind ?? null;
  const standing = duel.opponents.filter((o) => !o.out && !o.engagedElsewhere && (kind ? active.meta[o.id]?.minionKind === kind : o.id === winner.id));
  const label = kind ? (MINION_KINDS.find((k) => k.id === kind)?.label ?? kind) : winner.name;
  const group = kind ? `${standing.length} ${label}${standing.length === 1 ? '' : 's'}` : winner.name;
  // Their weapon in words (pass 4 issue 4: Mandalorians with slugthrower rifles leveled "a heavy blaster" next scene).
  const w = standing[0] ?? winner;
  const weapon = w.weaponName ? `${w.weaponName}${kind ? 's' : ''}` : WEAPON_NAMES[w.weapon];
  return { group, kind, standing: standing.length, names: standing.map((o) => o.name), atAbs: toAbsSecond(s.clock.now), locationId: s.locations.currentId, weapon };
}

/** The duel with the player's mortal wounds stabilized when the conclusion emitted woundsStabilized. */
function markStabilized(duel: DuelState, emit: readonly GameEvent[]): DuelState {
  // A killing strike's mortal wound is on the card too (pass 4 issue 12: "Varn Kessa: Healthy" after it).
  const fate = emit.flatMap((e) => (e.type === 'healthSynced' && e['cause'] === 'a killing strike' ? ((e['addWounds'] as Wound[] | undefined) ?? []) : []));
  const withFate = fate.length ? { ...duel, a: { ...duel.a, wounds: [...(duel.a.wounds as Wound[]), ...fate] } } : duel;
  if (!emit.some((e) => e.type === 'woundsStabilized')) return withFate;
  return { ...withFate, a: { ...withFate.a, wounds: (withFate.a.wounds as Wound[]).map((w) => (w.severity === 'mortal' && !w.stabilized ? { ...w, stabilized: true } : w)) } };
}

/** Outcome of a duel end for side A. */
const outcomeOf = (d: DuelState): CombatOutcome => (d.end?.winner === 'A' ? 'won' : d.end?.winner === 'B' ? 'lost' : d.end?.reason === 'stalemate' || d.end?.reason === 'brokeOff' ? 'stalemate' : 'fled');

/**
 * The rest of a sparring session resolved in code, like a montage (D-168): every remaining bout to its end, then the
 * conclusion; the turn narrates the whole session once.
 */
function resolveSessionRest(slice: CombatSlice, s: GameState, active: ActiveFight, session: SparSessionState, before: DuelState, duel: DuelState, day: number, notes: string[]): ReturnType<typeof conclude> {
  const r = runSession(duel, session, active.ctx as ActiveFight['ctx'] & { situations: never[] }, day);
  const nextActive: ActiveFight = { ...active, duel: r.duel, session: r.session, exchangeSkills: withSkills(active, before, r.duel), beat: null };
  const c = conclude(slice, s, nextActive, sessionOutcome(r.session), `sparring session (${r.session.ended})`);
  notes.push(...r.notes);
  // The player can always step in (D-177): the next bout with the same named partners, unless someone was really hurt.
  const partners = Object.values(active.meta).map((m) => m.npcId).filter((id): id is string => id !== null && selectNpc(s, id)?.status === 'active');
  const hurt = isIncapacitated(r.duel.a.wounds as Wound[]) || isDying(r.duel.a.wounds as Wound[]) || r.session.ended === 'injury';
  const rematch = partners.length && !hurt ? { opponentRefs: partners, sparringMode: active.sparring } : null;
  const sliceOut = c.slice.last ? { ...c.slice, last: { ...c.slice.last, rematch } } : c.slice;
  return { ...c, slice: sliceOut, emit: [...syncEmits(s, before, r.duel, active.meta), ...c.emit], notes: [...notes, ...c.notes] };
}

/** Applies a segment's result: health sync, skills, beat, and the conclusion when the duel ended. */
function settle(slice: CombatSlice, s: GameState, active: ActiveFight, before: DuelState, after: DuelState, beat: string | null, narrated: boolean, extraNotes: string[] = []): { slice: CombatSlice; emit: GameEvent[]; notes: string[]; rng: RngState } {
  const emit = syncEmits(s, before, after, active.meta);
  const nextActive: ActiveFight = {
    ...active,
    duel: after,
    exchangeSkills: withSkills(active, before, after),
    beat,
    lastNarrated: narrated ? after.exchange : active.lastNarrated,
  };
  if (after.end && nextActive.session) {
    // A sparring bout ended (D-168): the next bout after the recovery, or the end of the session.
    const r = afterBout(nextActive.session, after);
    const boutNote = `bout ${r.session.bouts.length}: ${r.session.bouts[r.session.bouts.length - 1]!.winner === 'A' ? 'won' : r.session.bouts[r.session.bouts.length - 1]!.winner === 'B' ? 'lost' : 'unfinished'}`;
    if (r.next) {
      // The next bout's terrain accidents (D-144, D-184).
      const hz = rollBoutHazards(r.next, active.ctx.hazards ?? [], selectNow(s).day);
      // A new bout halves the opponent's adaptation to the player's patterns (m9-adaptation B4); the reads halve in afterBout.
      return { slice: { ...slice, active: { ...nextActive, duel: hz.duel, session: r.session, beat: 'boutEnded', lastNarrated: after.exchange, patternUses: halvePatterns(nextActive.patternUses) } }, emit: [...emit, ...syncEmits(s, r.next, hz.duel, active.meta)], notes: [...extraNotes, boutNote, ...hz.notes], rng: hz.duel.rng };
    }
    const c = conclude(slice, s, { ...nextActive, session: r.session }, sessionOutcome(r.session), `sparring session (${r.session.ended})`);
    return { ...c, emit: [...emit, ...c.emit], notes: [...extraNotes, boutNote, ...c.notes] };
  }
  if (after.end) {
    const c = conclude(slice, s, nextActive, outcomeOf(after), after.end.reason);
    return { ...c, emit: [...emit, ...c.emit], notes: [...extraNotes, ...c.notes] };
  }
  // Inside the Temple the instructors stop a real fight at the first wound (m9-playtest-fixes A1e, D-589).
  if (nextActive.instructorsStop && woundLanded(before, after)) {
    const c = conclude(slice, s, nextActive, 'interrupted', 'stopped by the Temple instructors at the first wound');
    return { ...c, emit: [...emit, ...c.emit], notes: [...extraNotes, 'the Temple instructors step in at the first wound and stop the fight', ...c.notes] };
  }
  // A marked traitor in a spar turns the bout into an attack (code-timed: the first segment after the mark holds).
  if (nextActive.session && !nextActive.session.ended && Object.values(nextActive.meta).some((m) => m.npcId !== null && selectTraitorAgainstPlayer(s, m.npcId) !== null)) {
    const c = escalateSpar(slice, s, nextActive, after, 'a marked traitor turns the bout into an attack');
    return { ...c, emit: [...emit, ...c.emit], notes: [...extraNotes, ...c.notes] };
  }
  return { slice: { ...slice, active: nextActive }, emit, notes: extraNotes, rng: after.rng };
}

/** Ends a sparring session before its exchange count: the bout in progress is unfinished (Stop sparring, or the story). */
function stopSession(slice: CombatSlice, s: GameState, active: ActiveFight, duel: DuelState, session: SparSessionState, why: 'stopped' | 'interrupted'): ReturnType<typeof conclude> {
  const stopped: SparSessionState = { ...session, bouts: duel.exchange > session.boutStart ? [...session.bouts, { winner: null, reason: why, exchanges: duel.exchange - session.boutStart }] : session.bouts, ended: 'stopped', playing: false };
  return conclude(slice, s, { ...active, duel, session: stopped }, sessionOutcome(stopped), `sparring session (${why})`);
}

/**
 * A spar escalates only by ending (m9-playtest-fixes A1d, D-589): the code closes the spar and opens a serious fight with the same
 * fighters and place, one exchange later, carrying wounds, Vitality, fatigue and the Force meters over. Never an in-place switch.
 */
function escalateSpar(slice: CombatSlice, s: GameState, active: ActiveFight, duel: DuelState, why: string): ReturnType<typeof conclude> {
  const session = active.session ?? newSession();
  const stop = stopSession(slice, s, active, duel, session, 'interrupted');
  const refs = Object.values(active.meta).map((m) => m.npcId).filter((id): id is string => id !== null && selectNpc(s, id)?.status !== 'deceased');
  const sNow: GameState = { ...s, meta: { ...s.meta, rngState: stop.rng } };
  const spec: PendingFight = { opponentRefs: refs, minionGroups: [], stakes: 'serious', terrainTags: active.terrainTags.filter((x) => TERRAIN_IDS.includes(x)), ambushClaim: false, engagedElsewhere: [], sparringMode: null, wantAlive: [] };
  const id = `fight-${stop.slice.seq}`;
  const r = startFight(sNow, spec, id);
  const d = r.active.duel as DuelState;
  const carryA = { ...d.a, vitality: duel.a.vitality, wounds: duel.a.wounds, lasting: duel.a.lasting, meters: { ...duel.a.meters } };
  const carryOpps = d.opponents.map((o) => { const was = duel.opponents.find((x) => x.id === o.id); return was ? { ...o, vitality: was.vitality, wounds: was.wounds, lasting: was.lasting, meters: { ...was.meters } } : o; });
  const gap = Math.round((EXCHANGE_SECONDS.min + EXCHANGE_SECONDS.max) / 2);
  const traitors = refs.filter((ref) => selectTraitorAgainstPlayer(s, ref) !== null);
  const next: ActiveFight = { ...r.active, duel: { ...d, a: carryA, opponents: carryOpps, seconds: gap }, escalatedFrom: active.id, ...(traitors.length ? { betrayal: traitors.map((ref) => selectNpc(s, ref)!.name) } : {}), ...(instructorsStopFor(s, 'serious', traitors, refs) ? { instructorsStop: true } : {}) };
  const reveal: GameEvent[] = traitors.filter((ref) => !selectTraitorAgainstPlayer(s, ref)!.revealed).map((ref) => ({ type: 'allegianceRevealed', npcRef: ref }));
  return { slice: { ...stop.slice, active: next, seq: stop.slice.seq + 1 }, emit: [...stop.emit, ...reveal, ...r.emit], notes: [...stop.notes, `the spar becomes a real fight (${why}): fight ${id}, serious, one exchange later; wounds, fatigue and Force meters carry over`, ...(traitors.length ? [`BETRAYAL: ${traitors.map((ref) => selectNpc(s, ref)!.name).join(', ')} turns the bout into an attack: narrate it as a betrayal`] : []), ...r.notes], rng: r.rng };
}

/** A new wound on anyone this segment (the instructors' first wound, A1e). */
const woundLanded = (before: DuelState, after: DuelState): boolean => after.a.wounds.length > before.a.wounds.length || after.opponents.some((o) => o.wounds.length > (before.opponents.find((x) => x.id === o.id)?.wounds.length ?? 0));

const stepSchema = z.object({
  kind: z.enum(SEQUENCE_STEP_KINDS),
  stance: z.enum(STANCES).optional(),
  tactic: z.enum(['feint', 'taunt']).optional(),
  maneuver: z.enum(MANEUVERS).optional(),
  action: z.enum(FORCE_ACTION_KINDS as unknown as [ForceActionKind, ...ForceActionKind[]]).optional(),
  objectTag: z.string().optional(),
  aim: z.enum(BODY_PARTS).optional(),
  power: z.enum(['barrier', 'bubble']).optional(),
  trigger: z.enum([...THREATS, 'any']).optional(),
  /** How hard (m9-overnight 1A1): the panel's light / normal / strong / all-out, or the engine's names; strong is heavy. */
  effort: z.enum(EFFORT_INPUTS).optional(),
  /** A named application (m9-playtest8 item 3): "Force Wave" on a Push. */
  appId: z.string().max(40).optional(),
});

/** A step from the intent / beat schema to the engine's step (invalid combinations are dropped). */
function toStep(x: z.infer<typeof stepSchema>): SequenceStep | null {
  if (x.kind === 'stance' && x.stance) return { kind: 'stance', stance: x.stance };
  if (x.kind === 'tactic' && x.tactic) return { kind: 'tactic', tactic: x.tactic };
  if (x.kind === 'maneuver' && x.maneuver) return { kind: 'maneuver', maneuver: x.maneuver };
  if (x.kind === 'forceAction' && x.action) return { kind: 'forceAction', action: x.action, ...(normalizeEffort(x.effort) ? { effort: normalizeEffort(x.effort)! } : {}), ...(x.objectTag ? { objectTag: x.objectTag } : {}), ...(x.appId ? { appId: x.appId } : {}), ...(x.action === 'ready' ? { readyPower: x.power ?? 'barrier', trigger: x.trigger ?? 'any' } : {}) };
  if (x.kind === 'strike') return x.aim ? { kind: 'strike', aim: x.aim } : { kind: 'strike' };
  if (x.kind === 'redirect') return { kind: 'redirect' };
  if (x.kind === 'defend') return { kind: 'defend' };
  return null;
}

export const combatFeature: FeatureModule<CombatSlice, GameState> = {
  id: 'combat',
  version: 1,
  initialState: () => emptyCombat(),
  emptyState: () => emptyCombat(),
  stateSchema: combatSliceSchema,
  events: {
    /**
     * DEFERRED (D-29): stored now, resolved at the start of the next turn's step b and narrated then. Opponents must
     * exist (npcIntroduced or a temp key first); an ambush claim becomes a perception contest.
     */
    combatStarted: {
      schema: z.object({
        type: z.literal('combatStarted'),
        opponentRefs: z.array(z.string()).max(6),
        // The minion kind and the terrain as plain words (opt-1 A1, D-529; the D-523 species pattern): the code resolves an exact id
        // or label, then a word list (data/entityWords.ts). Field notes are in contract.md, not here (schema characters).
        minionGroups: z.array(z.object({ kind: z.string().min(1).max(40), count: z.number().int().min(1).max(99), wantAlive: z.boolean().optional() })).max(4).optional(),
        stakes: z.enum(COMBAT_STAKES),
        terrainTags: z.array(z.string().max(40)).max(5),
        ambushClaim: z.boolean().optional(),
        engagedElsewhereRefs: z.array(z.string()).max(6).optional(),
        sparringMode: z.enum(SPARRING_MODES).optional(),
        wantAliveRefs: z.array(z.string()).max(6).optional(),
        // A battle between ships, in plain words (m8-ship-battles, D-517): one field, so the response schema stays under its cap.
        ships: z.string().max(200).optional(),
        // Who stands where, in plain words (m9-distances, D-721): one field, read by the code.
        ranges: z.string().max(200).optional(),
        // What a Force user among the foes must protect (m9-sith-vs-mundane 3): one field, checked by the code.
        constraint: z.string().max(120).optional(),
      }),
      sources: ['ai', 'engine'],
      narrative: (s) => s.combat.active === null && s.combat.pending === null,
      // Situational fields (D-520): a battle between ships only where ships are; a master's sparring stakes in training; allies
      // fighting elsewhere only when someone is here.
      // The capture fields go only with a cue (m8-fixes A2): a bounty, a bounty hunter, a flagged ship, or the player's words.
      partFields: { ships: ['ship', 'command'], sparringMode: 'training', engagedElsewhereRefs: 'people', wantAliveRefs: 'capture', 'minionGroups.wantAlive': 'capture', constraint: 'people' },
      refFields: ['opponentRefs', 'engagedElsewhereRefs', 'wantAliveRefs'],
      refKinds: npcRefKinds,
      handle: (slice, e, ctx) => {
        if (slice.active) return { reject: 'a fight is already in progress' };
        // A ship battle (D-517): the battles feature checks the words against the dated classes and builds it, or refuses.
        const ships = typeof e['ships'] === 'string' ? e['ships'].trim() : '';
        // The narrator's (m9-playtest5 ruling f): the battles feature checks a fleet battle's place against the year's fronts.
        if (ships) return { slice, emit: [{ type: 'shipBattleProposed', what: ships, ...(ctx.source === 'ai' ? { fromNarrator: true } : {}) }], notes: ['a ship battle proposed (the battles feature checks it)'] };
        const notes: string[] = [];
        // Words the code could not read (opt-1 A1): never refused; the fight uses the default kind or leaves the terrain out, and the
        // word goes to the review queue so the word lists can grow.
        const unread: GameEvent[] = [];
        const groups = ((e['minionGroups'] as { kind: string; count: number; wantAlive?: boolean }[] | undefined) ?? []).map((g) => {
          const count = Math.min(MINION_COUNT.max, Math.max(MINION_COUNT.min, g.count));
          if (count !== g.count) notes.push(`minion count ${g.count} clamped to ${count}`);
          const read = minionKindFromWords(g.kind);
          if (read === null) {
            const used = MINION_KINDS.find((k) => k.id === DEFAULT_MINION_KIND)!.label;
            notes.push(`minion kind "${g.kind}" not recognised; fought as ${used} and queued for review`);
            unread.push({ type: 'reviewQueued', name: g.kind.slice(0, 80), context: `a fight's minion kind (combatStarted): fought as ${used}`, kind: 'minion' });
          }
          return { kind: read ?? DEFAULT_MINION_KIND, count, ...(g.wantAlive ? { wantAlive: true } : {}) };
        });
        const terrainTags: string[] = [];
        for (const w of (e['terrainTags'] as string[] | undefined) ?? []) {
          const t = terrainFromWords(w);
          if (t === null) {
            notes.push(`terrain "${w}" not recognised; left out and queued for review`);
            unread.push({ type: 'reviewQueued', name: w.slice(0, 80), context: "a fight's terrain (combatStarted): left out", kind: 'terrain' });
          } else if (!terrainTags.includes(t)) terrainTags.push(t);
        }
        const opponentRefs = e['opponentRefs'] as string[];
        if (!opponentRefs.length && !groups.length) return { reject: 'combatStarted needs opponents' };
        // The code decides the stakes (m9-playtest-fixes A1, D-589): the narrator's are a request, granted only where state allows.
        const decided = decideStakes(ctx.state, { opponentRefs, minionGroups: groups, asked: e['stakes'] as CombatStakes });
        if (decided.stakes !== e['stakes']) notes.push(`stakes: the narrator asked ${String(e['stakes'])}; the code's are ${decided.stakes} (${decided.reason})`);
        const pending = pendingFightSchema.parse({
          opponentRefs,
          minionGroups: groups,
          stakes: decided.stakes,
          terrainTags,
          ambushClaim: e['ambushClaim'] === true,
          engagedElsewhere: (e['engagedElsewhereRefs'] as string[] | undefined) ?? [],
          sparringMode: decided.stakes === 'spar' && e['stakes'] === 'spar' ? ((e['sparringMode'] as PendingFight['sparringMode'] | undefined) ?? null) : null,
          wantAlive: ((e['wantAliveRefs'] as string[] | undefined) ?? []).filter((r) => opponentRefs.includes(r)),
          ...(typeof e['ranges'] === 'string' && e['ranges'].trim() ? { ranges: e['ranges'].trim().slice(0, 200) } : {}),
          ...(typeof e['constraint'] === 'string' && e['constraint'].trim() ? { constraint: e['constraint'].trim().slice(0, 120) } : {}),
        });
        return { slice: { ...slice, pending }, notes: [...notes, 'fight deferred to the next turn (D-29)'], ...(unread.length ? { emit: unread } : {}) };
      },
    },
    /**
     * Engine: a narrator's fight waiting for this turn is set aside (m9-playtest5b item 3): the player's turn opens the mission stage's
     * own fight or battle, which runs first; a narrator-started fight never runs ahead of it in the same turn.
     */
    pendingFightSetAside: {
      schema: z.object({ type: z.literal('pendingFightSetAside'), why: z.string().max(200) }),
      sources: ['engine'],
      handle: (slice, e) => {
        if (!slice.pending || slice.active) return { reject: 'no fight is waiting' };
        return { slice: { ...slice, pending: null }, notes: [`the narrator's fight is set aside: ${String(e['why'])}`] };
      },
    },
    /**
     * Engine: the enemies the player described carry the weapon the player's words gave them (m9-playtest8b item 5: "gang enforcers with
     * blaster rifles" were fought as pistol thugs). The waiting fight's minion groups take it, unless a group already has its own.
     */
    pendingMinionsArmed: {
      schema: z.object({ type: z.literal('pendingMinionsArmed'), weapon: z.enum(WEAPON_KINDS) }),
      sources: ['engine'],
      handle: (slice, e) => {
        if (!slice.pending || slice.active || !slice.pending.minionGroups.length) return { reject: 'no waiting fight with minions' };
        const weapon = e['weapon'] as WeaponKind;
        return { slice: { ...slice, pending: { ...slice.pending, minionGroups: slice.pending.minionGroups.map((g) => (g.weapon ? g : { ...g, weapon })) } }, notes: [`the minions carry the weapon the player named: ${weapon}`] };
      },
    },
    /** Engine: begins the pending fight, or a fight intent's fight (step b). */
    fightBegun: {
      schema: z.object({
        type: z.literal('fightBegun'),
        fromPending: z.boolean(),
        opponentRefs: z.array(z.string()).optional(),
        stakes: z.enum(COMBAT_STAKES).optional(),
        terrainTags: z.array(z.string()).optional(),
        /** The next bout after an auto-resolved spar keeps its mode (D-177). */
        sparringMode: z.enum(SPARRING_MODES).optional(),
        /** A dev sandbox fight (D-180): unnamed opponents by kind, clamped like combatStarted's. */
        minionGroups: z.array(z.object({ kind: z.enum(MINION_KIND_IDS as [string, ...string[]]), count: z.number().int().min(1).max(99), weapon: z.enum(WEAPON_KINDS).optional(), wantAlive: z.boolean().optional() })).max(4).optional(),
        /** A sparring session played out beat by beat from its first exchange (D-180 /spar), not resolved like a montage. */
        playOut: z.boolean().optional(),
        /** Opponents who want the player alive (D-260; dev /fight ... alive). */
        wantAliveRefs: z.array(z.string()).optional(),
        /** A dev command's fight (m9-tune A3: never a field fight). */
        dev: z.boolean().optional(),
        /** A personal fight inside a battle (m9-padawan-solo part 2, D-740): the foes' fire spreads over every target unless the player is singled out. */
        battle: z.object({ singledOut: z.boolean() }).optional(),
        /** The setup in words (m9-distances, D-721): who stands where, flankers and foes behind. */
        ranges: z.string().max(200).optional(),
      }),
      sources: ['engine'],
      handle: (slice, e, ctx) => {
        if (slice.active) return { reject: 'a fight is already in progress' };
        const spec: PendingFight | null = e['fromPending']
          ? slice.pending
          : { opponentRefs: (e['opponentRefs'] as string[]) ?? [], minionGroups: ((e['minionGroups'] as { kind: string; count: number; weapon?: WeaponKind; wantAlive?: boolean }[] | undefined) ?? []).map((g) => ({ kind: g.kind, count: Math.min(MINION_COUNT.max, Math.max(MINION_COUNT.min, g.count)), ...(g.weapon ? { weapon: g.weapon } : {}), ...(g.wantAlive ? { wantAlive: true } : {}) })), stakes: (e['stakes'] as CombatStakes | undefined) ?? decideStakes(ctx.state, { opponentRefs: (e['opponentRefs'] as string[]) ?? [], minionGroups: (e['minionGroups'] as unknown[] | undefined) ?? [] }).stakes, terrainTags: ((e['terrainTags'] as string[]) ?? []).filter((t) => TERRAIN_IDS.includes(t)), ambushClaim: false, engagedElsewhere: [], sparringMode: (e['sparringMode'] as PendingFight['sparringMode'] | undefined) ?? null, wantAlive: (e['wantAliveRefs'] as string[] | undefined) ?? [], ...(e['battle'] ? { battle: e['battle'] as { singledOut: boolean } } : {}), ...(e['ranges'] ? { ranges: String(e['ranges']) } : {}) };
        if (!spec) return { reject: 'no pending fight' };
        // A marked traitor opens serious from the first exchange (m9-playtest-fixes A1c, D-589), whatever began it (a spar, the
        // next bout, the NPC's own request); the opening records the reveal.
        const traitors = spec.opponentRefs.filter((ref) => selectTraitorAgainstPlayer(ctx.state, ref) !== null);
        const opened: PendingFight = traitors.length && (spec.stakes === 'spar' || spec.stakes === 'skirmish') ? { ...spec, stakes: 'serious', sparringMode: null } : spec;
        const id = `fight-${slice.seq}`;
        const r = startFight(ctx.state, opened, id);
        const reveal: GameEvent[] = traitors.filter((ref) => !selectTraitorAgainstPlayer(ctx.state, ref)!.revealed).map((ref) => ({ type: 'allegianceRevealed', npcRef: ref }));
        if (traitors.length) {
          r.active = { ...r.active, betrayal: traitors.map((ref) => selectNpc(ctx.state, ref)!.name) };
          r.notes.push(`BETRAYAL: ${traitors.map((ref) => { const m = selectTraitorAgainstPlayer(ctx.state, ref)!; return `${selectNpc(ctx.state, ref)!.name} secretly serves ${m.serves}${m.note ? ` (${m.note})` : ''}`; }).join('; ')}: narrate the opening as a betrayal`);
        }
        if (instructorsStopFor(ctx.state, opened.stakes, traitors, opened.opponentRefs, opened.minionGroups.length > 0)) r.active = { ...r.active, instructorsStop: true };
        r.emit.unshift(...reveal);
        if (!r.active.duel.opponents.length) return { reject: 'no opponent could join the fight' };
        const played = e['playOut'] === true && r.active.session ? { ...r.active, session: { ...r.active.session, playing: true } } : r.active;
        // A field fight (m9-tune A3): begun on a mission, with real stakes, not a dev command's.
        const field = ctx.state.duty?.status === 'mission' && played.stakes !== 'spar' && e['dev'] !== true;
        const active = field ? { ...played, field: true } : played;
        // A new fight closes every fate choice still open (issue 18).
        const begun = { ...slice, pending: null, active, fates: [], seq: slice.seq + 1 };
        // A player who is dying cannot fight (D-242; pass 3: a typed attack ended the fight at exchange 0, a dev fight let
        // the same player act): the fight ends at once as lost (dying), and the opponent's choice follows.
        const d0 = active.duel as DuelState;
        if (!active.session && isDying(d0.a.wounds as Wound[])) {
          const ended = { ...active, duel: { ...d0, rng: r.rng, a: { ...d0.a, out: true }, end: { winner: 'B' as const, reason: 'dying' } } };
          const c = conclude(begun, ctx.state, ended, 'lost', 'dying');
          return { slice: c.slice, emit: [...r.emit, ...c.emit], notes: [...r.notes, 'the player character is dying and cannot fight: the fight ends at once', ...c.notes], rng: c.rng };
        }
        // The same for a player who cannot stand or has no weapon arm (D-245; pass 4: a fitted leg was put out after one
        // exchange with no reason given). The log says why.
        const why = active.session ? null : cannotDuel(d0.a);
        if (why) {
          const ended = { ...active, duel: { ...d0, rng: r.rng, a: { ...d0.a, out: true }, end: { winner: 'B' as const, reason: 'incapacitated' } } };
          const c = conclude(begun, ctx.state, ended, 'lost', 'incapacitated');
          const text = why === 'leg' ? cannotStandText(d0.a) : 'no weapon arm';
          return { slice: c.slice, emit: [...r.emit, ...c.emit], notes: [...r.notes, `the player character cannot fight (${text}): the fight ends at once`, ...c.notes], rng: c.rng };
        }
        return { slice: begun, emit: r.emit, notes: r.notes, rng: r.rng };
      },
    },
    /**
     * Engine: an Apprentice Tournament round begins on the duel panel (m9-padawan-tune item 1, D-608): a sparring session with
     * training sabers against the round's NPC entrants (built by the Padawan path, not persisted people), played beat by beat.
     */
    tournamentBoutBegun: {
      schema: z.object({ type: z.literal('tournamentBoutBegun'), round: z.number().int().min(0).max(2), ffa: z.boolean(), opponents: z.array(z.any()).min(1).max(3) }),
      sources: ['engine'],
      handle: (slice, e, ctx) => {
        if (slice.active) return { reject: 'a fight is already in progress' };
        const s = ctx.state;
        const opponents = e['opponents'] as Fighter[];
        const dctx = buildContext(s, ['flatFloor'], 'spar', 'trainingSaber');
        const player = { ...buildPlayerFighter(s, false), weapon: 'trainingSaber' as const };
        const duel = startDuel(player, opponents, s.meta.rngState);
        const meta: ActiveFight['meta'] = { pc: { npcId: null, minionKind: null, rank: selectRank(s) } };
        for (const o of opponents) meta[o.id] = { npcId: null, minionKind: null, rank: 'initiate' };
        const id = `fight-${slice.seq}`;
        const active: ActiveFight = {
          id,
          startedAbs: absNow(s),
          stakes: 'spar',
          sparring: 'trainingSaber',
          terrainTags: ['flatFloor'],
          ctx: { ...dctx, situations: [...dctx.situations], hazards: dctx.hazards ?? [], positionAttempt: dctx.positionAttempt ?? 0, hazardEvery: dctx.hazardEvery ?? null, cover: dctx.cover ?? false, forceNegated: dctx.forceNegated ?? false },
          duel,
          patternUses: {},
          objects: {},
          objectSizes: {},
          meta,
          exchangeSkills: [],
          lastNarrated: 0,
          segmentStart: 0,
          beat: null,
          hidden: false,
          session: { ...newSession(), playing: true },
          truceOffer: null,
          tournament: { round: Number(e['round']), ffa: e['ffa'] === true },
        };
        const round = Number(e['round']);
        return {
          slice: { ...slice, pending: null, active, fates: [], seq: slice.seq + 1 },
          rng: duel.rng,
          emit: [{ type: 'pacingSet', level: 'moment' }],
          notes: [`the Apprentice Tournament, round ${round + 1} of 3 (${e['ffa'] === true ? 'the free-for-all' : 'one-on-one'}): ${opponents.map((o) => o.name).join(', ')}; training sabers, played beat by beat (Resolve to end resolves the rest of this round)`],
        };
      },
    },
    /**
     * A spar ends and a real fight opens (m9-playtest-fixes A1d, D-589). player: the player chooses to strike for real (Order
     * standing is lost and the partner records the hostility; the dark side's pressure waits for the alignment system, a stub
     * today). engine: a backed reveal or a traitor's attack.
     */
    sparEscalated: {
      schema: z.object({ type: z.literal('sparEscalated'), why: z.string().max(160), by: z.enum(['player', 'traitor', 'narrator']) }),
      sources: ['player', 'engine'],
      handle: (slice, e, ctx) => {
        const active = slice.active;
        if (!active || active.stakes !== 'spar') return { reject: 'no spar in progress to escalate' };
        const duel = { ...(active.duel as DuelState), rng: ctx.state.meta.rngState };
        const c = escalateSpar(slice, ctx.state, active, duel, String(e['why']));
        const extra: GameEvent[] = [];
        if (e['by'] === 'player') {
          const partners = Object.values(active.meta).map((m) => m.npcId).filter((id): id is string => id !== null);
          for (const id of partners) extra.push({ type: 'hostilityRecorded', npcRef: id, why: 'struck for real in a spar' });
          if (ctx.state.character.path === 'jedi' || ctx.state.character.path === 'sith') extra.push({ type: 'orderStandingLost', cause: 'struck a sparring partner for real', points: STRIKE_FOR_REAL.standing });
        }
        return { slice: c.slice, emit: [...c.emit, ...extra], notes: c.notes, rng: c.rng };
      },
    },
    /**
     * Player: striking a sparring partner for real asked for, or the question dropped (m9-playtest8 item 2): a spar against an ally or the
     * character's own master turns real only on explicit words and a confirming choice (sparStrikeAsked on: the choices ask).
     */
    sparStrikeAsked: {
      schema: z.object({ type: z.literal('sparStrikeAsked'), on: z.boolean() }),
      sources: ['player'],
      handle: (slice, e) => {
        const active = slice.active;
        if (!active || active.stakes !== 'spar') return { reject: 'no spar in progress' };
        const { strikeConfirm: _was, ...rest } = active;
        return { slice: { ...slice, active: e['on'] === true ? { ...rest, strikeConfirm: true } : rest }, notes: [e['on'] === true ? 'strike for real: the choices ask to confirm (m9-playtest8 item 2)' : 'the spar goes on as a spar'] };
      },
    },
    /**
     * The narrator says an NPC's hostility comes out (a sparring partner turns on the player). Accepted only when state backs it (a
     * traitor mark, a recorded hostility or grudge, an enemy faction); refused and logged otherwise. During a spar with that NPC the
     * spar escalates by ending (A1d).
     */
    hostilityRevealed: {
      schema: z.object({ type: z.literal('hostilityRevealed'), npcRef: z.string(), why: z.string().max(160) }),
      sources: ['ai'],
      narrative: (s) => s.combat.active !== null && s.combat.active.stakes === 'spar',
      refFields: ['npcRef'],
      refKinds: npcRefKinds,
      handle: (slice, e, ctx) => {
        const id = String(e['npcRef']);
        const npc = selectNpc(ctx.state, id);
        if (!npc) return { reject: `unknown npc ${id}` };
        const backed = selectHostilityBacked(ctx.state, id);
        if (!backed) return { reject: `hostilityRevealed refused: nothing in state backs a hostility from ${npc.name} (no hidden allegiance, recorded grudge or enemy faction)` };
        const emit: GameEvent[] = [{ type: 'hostilityRecorded', npcRef: id, why: `${String(e['why']).slice(0, 100)} (${backed})` }];
        const active = slice.active;
        if (active && active.stakes === 'spar' && Object.values(active.meta).some((m) => m.npcId === id)) emit.push({ type: 'sparEscalated', why: `${npc.name}'s hostility comes out (${backed})`, by: 'narrator' });
        return { slice, emit, notes: [`${npc.name}'s hostility accepted (${backed})`] };
      },
    },
    /**
     * A beat action (rolls §3 as amended by D-145, D-146): stance, tactic, maneuver, form change, Force action, target,
     * shatterpoint, a typed sequence, Fight on, Narrate, or Resolve to end. Resolves exchanges to the next beat.
     */
    combatAction: {
      schema: z.object({
        type: z.literal('combatAction'),
        // playBout / stopSession: a sparring session's bout played out beat by beat, or the session ended (D-168).
        // posture / clarify: natural combat words read from the player's text, or a question back when none (D-179).
        // A stance is a setting, not an action (D-182): stanceSet, outside the turn.
        // acceptTruce: the player accepts the narrator's truce offer (D-181). target: a setting now (targetSet, D-182).
        action: z.enum(['acceptTruce', 'tactic', 'maneuver', 'aim', 'formChange', 'posture', 'clarify', 'force', 'shatterpoint', 'sequence', 'fightOn', 'narrate', 'resolve', 'continue', 'playBout', 'stopSession', 'move', 'interrupt', 'exploit', 'area', 'gambit', 'precision', 'whipcord']),
        /** interrupt (m9-sith-vs-mundane 6): the means the held player breaks the Force user's concentration with this exchange. */
        means: z.enum(INTERRUPT_MEANS).optional(),
        /** move (m9-distances, D-721): close one band on the target, back off one from everyone, or hold; by foot, Force Speed or Force Jump. */
        move: z.enum(MOVE_KINDS).optional(),
        via: z.enum(MOVE_VIA).optional(),
        /** move: a Force Jump onto a height (a catwalk, a ledge) within its reach. */
        onto: z.boolean().optional(),
        /** posture: a take-position attempt (D-179). */
        position: z.boolean().optional(),
        /** posture: defend wording ("parry", "stand my ground"): the defend action (m9-fix-parry). */
        defend: z.boolean().optional(),
        /** aim: the body part the next strike goes for (D-171). */
        part: z.enum(BODY_PARTS).optional(),
        stance: z.enum(STANCES).optional(),
        tactic: z.enum(TACTICS).optional(),
        maneuver: z.enum(MANEUVERS).optional(),
        form: z.string().optional(),
        force: z.object({ kind: z.enum(FORCE_ACTION_KINDS as unknown as [ForceActionKind, ...ForceActionKind[]]), effort: z.enum(EFFORT_INPUTS).optional(), objectTag: z.string().optional(), power: z.enum(['barrier', 'bubble']).optional(), trigger: z.enum([...THREATS, 'any']).optional() }).optional(),
        targetRef: z.string().optional(),
        steps: z.array(stepSchema).max(SEQUENCE_SCHEMA_MAX).optional(),
      }),
      sources: ['player', 'engine'],
      handle: (slice, e, ctx) => {
        let active = slice.active;
        if (!active) return { reject: 'no fight in progress' };
        const s = ctx.state;
        const day = selectNow(s).day;
        // One stream (D-238): the exchanges draw from the campaign's RNG, never from a copy kept since the fight began.
        const before = { ...(active.duel as DuelState), rng: s.meta.rngState };
        const ctxD = active.ctx as ActiveFight['ctx'] & { situations: never[] };
        let duel: DuelState = { ...before, a: { ...before.a } };
        let action = String(e['action']);
        const notes: string[] = [];
        // Holding a barrier or bubble, the player defends only (D-716): any attack or move lets it drop first.
        if (duel.a.defense?.shield && dropsShield(action, e)) {
          notes.push(`${duel.a.name} lets the ${duel.a.defense.shield.mode === 'trap' ? 'bubble trap' : duel.a.defense.shield.power} drop to act`);
          duel = { ...duel, a: { ...duel.a, defense: { ...duel.a.defense, shield: null } } };
        }
        // A truce offer stands until the player answers it: accepted here, declined by any other action (D-181).
        if (action === 'acceptTruce') {
          if (!active.truceOffer) return { reject: 'no truce has been offered' };
          const c = conclude(slice, s, { ...active, duel }, 'truce', 'truce');
          return { slice: c.slice, emit: [...syncEmits(s, before, duel, active.meta), ...c.emit], notes: [`truce accepted: ${active.truceOffer}`, ...c.notes], rng: c.rng };
        }
        if (active.truceOffer) {
          notes.push('truce offer declined: the fight goes on');
          active = { ...active, truceOffer: null };
        }
        // The master called in last beat arrives (m9-padawan-solo, D-739): beside the player (+2, at most +4 in all) and holding half the
        // foes still standing (the last of them), as a master on the mission holds half a fight stage's foes.
        const extraEmit: GameEvent[] = [];
        if (active.masterCall && !active.masterCall.arrived && !active.session) {
          const standing = duel.opponents.filter((o) => !o.out);
          const held = new Set(standing.slice(standing.length - Math.floor(standing.length / 2)).map((o) => o.id));
          const was = duel.a.help?.value ?? 0;
          const value = Math.min(STAGE_RULES.allyBonusMax, was + STAGE_RULES.allyBonus);
          duel = { ...duel, a: { ...duel.a, help: { source: duel.a.help ? `${duel.a.help.source} and ${active.masterCall.name}` : `help from ${active.masterCall.name}`, value } }, opponents: duel.opponents.map((o) => (held.has(o.id) ? { ...o, out: true } : o)) };
          if (held.has(currentTarget(duel)?.id ?? '')) duel = { ...duel, target: Math.max(0, duel.opponents.findIndex((o) => !o.out)) };
          notes.push(`${active.masterCall.name} arrives and fights beside ${duel.a.name} (+${value} help)${held.size ? `, holding ${held.size} of the foes (${duel.opponents.filter((o) => held.has(o.id)).map((o) => o.name).join(', ')})` : ''}`);
          active = { ...active, masterCall: { ...active.masterCall, arrived: true } };
        }
        // A sparring session (D-168): by default the rest resolves in code with one narration; Play this bout plays the
        // current bout out with the normal beats (any tactical action does too); Stop ends the session.
        const session = active.session;
        if (session && !session.ended) {
          if (action === 'stopSession') {
            const c = stopSession(slice, s, active, duel, session, 'stopped');
            return { slice: c.slice, emit: c.emit, notes: c.notes, rng: c.rng };
          }
          const passive = ['continue', 'fightOn', 'resolve', 'narrate'].includes(action);
          // A tournament round is played beat by beat; Resolve to end resolves the rest of the round in code (D-608). The same in any spar:
          // Resolve to end ends the session, not one bout (m9-playtest8 item 2).
          if ((!session.playing && passive) || action === 'resolve') {
            const c = resolveSessionRest(slice, s, active, session, before, duel, day, notes);
            return { slice: c.slice, emit: c.emit, notes: c.notes, rng: c.rng };
          }
          // A question back (clarify) is not an action: it leaves the session as it was (D-182).
          if (!session.playing && action !== 'clarify') active = { ...active, session: { ...session, playing: true } };
          if (action === 'playBout') action = 'continue';
        } else if (action === 'playBout' || action === 'stopSession') return { reject: 'not in a sparring session' };
        // A Force user's hold (m9-sith-vs-mundane 2b, 6). Held, the player's only answer is to break its concentration: the means chosen, else
        // the best (any other action becomes that attempt). Holding, any action but fighting on lets the hold go first.
        const passiveAct = ['continue', 'fightOn', 'resolve', 'narrate'].includes(action);
        if (duel.hold?.victimId === duel.a.id) {
          if (action === 'interrupt') {
            const m = e['means'] as InterruptMeans | undefined;
            if (m) duel = { ...duel, interruptChoice: m };
            action = 'continue';
          } else if (!passiveAct && action !== 'exploit') {
            notes.push(`held: ${duel.a.name} cannot ${action === 'force' || action === 'sequence' ? 'act' : 'do that'} while held; the only answer is to break the hold (the best means is tried)`);
            action = 'continue';
          }
        } else if (duel.hold?.holderId === duel.a.id && !passiveAct) {
          notes.push(`hold: ${duel.a.name} lets ${duel.hold.kind === 'choke' ? 'the choke' : 'the lightning'} go to act`);
          const { hold: _h, ...rest } = duel;
          duel = rest;
        }
        if (action === 'interrupt') return { reject: 'nothing holds you: no concentration to break' };
        if (action === 'exploit') {
          // Exploiting the constraint (brief 3): its own exchange, outside a hold (a held player's best means includes it).
          if (!duel.constraint || duel.constraint.used) return { reject: 'nothing here for the foe to protect' };
          if (duel.constraint.tried) return { reject: `${duel.opponents.find((o) => o.id === duel.constraint!.npcId)?.name ?? 'the foe'} guards ${duel.constraint.what} now: one try a fight` };
          if (duel.hold?.victimId === duel.a.id) {
            duel = { ...duel, interruptChoice: 'constraint' };
            action = 'continue';
          } else {
            duel = exploitConstraint(duel, ctxD);
            const last = duel.log[duel.log.length - 1];
            if (last) notes.push(...last.notes);
            const settled = settle({ ...slice, active }, s, active, before, duel, beatAfter(duel) ?? 'sequence', true, notes);
            return { slice: settled.slice, emit: settled.emit, notes: settled.notes, rng: settled.rng };
          }
        }
        // A soldier's tools (m9-overnight 4.2): an area weapon (no lightsaber deflects it), the point-blank gambit, precision strikes.
        if (action === 'precision') {
          const on = duel.a.precision !== true;
          const d2 = { ...duel, a: { ...duel.a, precision: on } };
          return { slice: { ...slice, active: { ...active, duel: d2 } }, notes: [on ? 'precision strikes at the gaps in the armour: no beskar bonus to beat, -2 on the strike' : 'ordinary strikes'] };
        }
        // Bound by a whipcord (m9-mandalorian-kit 4): only a Push or a pull on the cord's wielder frees the player with the Force.
        if (duel.a.bound && action === 'force') {
          const fk = (e['force'] as { kind?: string } | undefined)?.kind;
          if (fk !== 'push' && fk !== 'pull') return { reject: 'your arms are bound by a whipcord: cut free (fight on), or Push or pull its wielder' };
        }
        // The whipcord (m9-mandalorian-kit 4): a ranged entangle at short or close range; the cord is the exchange.
        if (action === 'whipcord') {
          const t0 = duel.opponents[duel.target] ?? null;
          if (!whipcordReady(duel.a, t0?.band)) return { reject: (duel.a.whipcord ?? 0) > 0 ? 'the whipcord reaches only a foe at close or short range' : 'no whipcord left' };
          duel = whipcordAttack(duel, 'A').s;
          const last = duel.log[duel.log.length - 1];
          if (last) notes.push(...last.notes);
          const settledW = settle({ ...slice, active }, s, active, before, duel, beatAfter(duel) ?? 'sequence', true, notes);
          return { slice: settledW.slice, emit: settledW.emit, notes: settledW.notes, rng: settledW.rng };
        }
        if (action === 'area' || action === 'gambit') {
          const t0 = duel.opponents[duel.target] ?? null;
          if (action === 'area') {
            const means = (e['means'] as AreaMeans | undefined) ?? areaMeansReady(duel.a, t0?.band)[0];
            if (!means || !areaMeansReady(duel.a, t0?.band).includes(means)) return { reject: 'no area weapon to hand that reaches the target' };
            duel = areaAttack(duel, 'A', means, day).s;
          } else {
            if (t0?.band !== undefined && t0.band !== 'engaged') return { reject: 'a point-blank gambit needs the foe in blade reach' };
            const r0 = pointBlankGambit(duel, day);
            if (r0.s === duel) return { reject: 'no grenade or charge left for a gambit' };
            duel = r0.s;
          }
          const last = duel.log[duel.log.length - 1];
          if (last) notes.push(...last.notes);
          const settledA = settle({ ...slice, active }, s, active, before, duel, beatAfter(duel) ?? 'sequence', true, notes);
          return { slice: settledA.slice, emit: settledA.emit, notes: settledA.notes, rng: settledA.rng };
        }
        let mode: RunMode | null = 'beat';
        let narrated = false;
        let beat: string | null = null;
        if (action === 'maneuver') duel = { ...duel, a: { ...duel.a, pendingManeuver: e['maneuver'] as Fighter['pendingManeuver'] } };
        else if (action === 'posture') {
          // Natural combat words (D-179): a form to switch to (at the usual cost), a stance, a take-position attempt.
          const form = e['form'] as string | undefined;
          if (form && form !== duel.a.form) {
            if (FORM_IDS.includes(form) && form !== 'jarKai' && selectLevelExact(s, form) >= 1) {
              duel = { ...duel, advantage: duel.advantage - FORM_CHANGE_COST, a: { ...duel.a, form, skillId: form, level: selectPerformance(s, form) } };
              notes.push(`form change to ${form} (-${FORM_CHANGE_COST} advantage)`);
            } else notes.push(`cannot fight in ${form}: staying in ${duel.a.form ?? 'the current form'}`);
          }
          if (e['stance']) duel = { ...duel, a: { ...duel.a, stance: e['stance'] as Fighter['stance'] } };
          if (e['position']) duel = { ...duel, a: { ...duel.a, pendingManeuver: 'position' } };
          const set = [e['stance'] ? `${String(e['stance'])} stance` : null, e['position'] ? 'taking position' : null, form ? `in ${form}` : null].filter(Boolean).join(', ');
          if (set || !e['defend']) notes.push(`posture: ${set || 'as before'}`);
          // Defend wording, or a stance or form with no fighting action (m9-fix-parry): the fight never stands still. The
          // moment is the defend action: the opponent attacks and the player defends (in the new stance). A take-position
          // attempt with no defend wording still fights on to the next beat (D-179).
          if (e['defend'] || !e['position']) {
            const r = runSequence({ duel, patternUses: active.patternUses, objects: active.objects }, ctxD, day, [{ kind: 'defend' }], 1, active.objectSizes, forceProfile(s));
            const nextActive = { ...active, patternUses: r.state.patternUses, objects: r.state.objects };
            const settled = settle({ ...slice, active: nextActive }, s, nextActive, before, r.state.duel, 'sequence', true, [...notes, ...r.lines]);
            return { slice: settled.slice, emit: settled.emit, notes: settled.notes, rng: settled.rng };
          }
        } else if (action === 'clarify') {
          // No move the game could read (D-179): no exchange; the beat buttons ask.
          mode = null;
          beat = 'clarify';
          notes.push('combat input not understood: the beat buttons ask what you do');
        } else if (action === 'aim') {
          if (!e['part']) return { reject: 'aim needs a body part' };
          duel = { ...duel, a: { ...duel.a, aim: e['part'] as BodyPart } };
        }
        else if (action === 'formChange') {
          const form = String(e['form'] ?? '');
          if (!FORM_IDS.includes(form) || selectLevelExact(s, form) < 1) return { reject: `cannot fight in ${form}` };
          if (form === 'jarKai') return { reject: "Jar'Kai needs dual blades (until items, M8)" };
          // A form change costs 1 advantage step toward the opponent (Q32).
          duel = { ...duel, advantage: duel.advantage - FORM_CHANGE_COST, a: { ...duel.a, form, skillId: form, level: selectPerformance(s, form) } };
          notes.push(`form change to ${form} (-${FORM_CHANGE_COST} advantage)`);
        } else if (action === 'tactic') {
          const t = String(e['tactic']);
          if (t === 'surrender') {
            const c = conclude(slice, s, { ...active, duel }, 'lost', 'surrendered');
            return { slice: c.slice, emit: [...syncEmits(s, before, duel, active.meta), ...c.emit], notes: c.notes, rng: c.rng };
          }
          if (t === 'callMaster') {
            // A Padawan on work of their own calls the master in (m9-padawan-solo, D-739): the work counts as assisted; the master is
            // there at the next beat. This beat the fight goes on.
            const c = callInTest(s);
            if (active.masterCall) return { reject: `${active.masterCall.name} is already called` };
            if (!c.ok) return { reject: `no help in range: ${c.why}` };
            active = { ...active, masterCall: { name: c.master, arrived: false } };
            extraEmit.push({ type: 'missionMasterCalled', why: c.why });
            notes.push(`${duel.a.name} calls ${c.master} in: ${c.why}; they will be here next beat`);
          } else if (t === 'disengage') {
            // A contest that ends the fight as fled: d20 + Agility/10 (+ position) vs d20 + the opponent's skill/10.
            const dc = disengageContest(duel);
            const u = dc.mine;
            const d = dc.theirs;
            duel = dc.duel;
            if (dc.ok) {
              const c = conclude(slice, s, { ...active, duel }, 'fled', 'disengaged');
              return { slice: c.slice, emit: [...syncEmits(s, before, duel, active.meta), ...c.emit], notes: [`disengage: ${u.total.toFixed(1)} vs ${d.total.toFixed(1)}`, ...c.notes], rng: c.rng };
            }
            notes.push(`disengage failed: ${u.total.toFixed(1)} vs ${d.total.toFixed(1)}`);
          } else if (t === 'feint' || t === 'taunt' || t === 'useEnvironment' || t === 'takePosition') {
            if (t === 'takePosition') duel = { ...duel, a: { ...duel.a, pendingManeuver: 'position' } };
            else {
              const r = runSequence({ duel, patternUses: active.patternUses, objects: active.objects }, ctxD, day, [{ kind: 'tactic', tactic: t === 'taunt' ? 'taunt' : 'feint' }], 1, active.objectSizes, forceProfile(s));
              duel = r.state.duel;
              // The opponent reads the feint too (m9-playtest8 item 13: the button's feint was rolled but its pattern count was dropped).
              active = { ...active, patternUses: r.state.patternUses, objects: r.state.objects };
              notes.push(...r.lines);
            }
          }
        } else if (action === 'force') {
          const f0 = e['force'] as { kind: ForceActionKind; effort?: EffortInput; objectTag?: string; power?: ShieldPower; trigger?: ThreatKind | 'any' };
          const fe = normalizeEffort(f0.effort);
          const f = { ...f0, effort: fe };
          // An ability the character does not know: the step line "FAILED (you don't know X)", a quiet no-effect beat with
          // no exchange and no AI call (D-210), never a rejected event that leaves the narrator nothing to tell.
          const r0 = runSequence({ duel, patternUses: active.patternUses, objects: active.objects }, ctxD, day, [{ kind: 'forceAction', action: f.kind, ...(f.effort ? { effort: f.effort } : {}), ...(f.objectTag ? { objectTag: f.objectTag } : {}), ...(f.kind === 'ready' ? { readyPower: f.power ?? 'barrier', trigger: f.trigger ?? 'any' } : {}) }], 1, active.objectSizes, forceProfile(s));
          const r = spendTheMoment(r0, duel, ctxD, day, active.objectSizes, forceProfile(s));
          const settled = settle({ ...slice, active: { ...active, patternUses: r.state.patternUses, objects: r.state.objects } }, s, { ...active, patternUses: r.state.patternUses, objects: r.state.objects }, before, r.state.duel, ...beatFor(duel, r.state.duel, 'forceAction', r.lines), r.lines);
          return { slice: settled.slice, emit: settled.emit, notes: settled.notes, rng: settled.rng };
        } else if (action === 'shatterpoint') {
          const r = tryShatterpoint(duel, 'A');
          if (!r.roll) return { reject: 'no shatterpoint perception, or the shatterpoint was already read this fight' };
          duel = r.s;
          notes.push(`shatterpoint read: ${r.roll.total.toFixed(1)} vs 15: ${r.success ? 'success (advantage 3)' : 'nothing'}`);
        } else if (action === 'sequence') {
          const raw = (e['steps'] as z.infer<typeof stepSchema>[] | undefined) ?? [];
          const steps = raw.map(toStep).filter((x): x is SequenceStep => x !== null);
          // A step the intent returned incomplete (a stance with no stance, a Force action with no action) is logged, never silently lost (D-191).
          const incomplete = raw.flatMap((x, k) => (toStep(x) ? [] : [`intent step ${k + 1} (${x.kind}) dropped: incomplete (no ${x.kind === 'forceAction' ? 'action' : x.kind})`]));
          if (!steps.length) return { reject: 'an empty sequence' };
          const forceLevels = steps.filter((x) => x.kind === 'forceAction').map((x) => selectLevelExact(s, FORCE_ACTION_ABILITY[(x as { action: ForceActionKind }).action]));
          const fat = selectFatigue(s);
          const cap = sequenceCap({
            rank: selectRank(s),
            mainFormLevel: duel.a.form ? selectLevelExact(s, duel.a.form) : 0,
            forceSkillLevel: forceLevels.length ? Math.min(...forceLevels) : 0,
            hidden: active.hidden,
            mentalFraction: fat.m,
            exhausted: duel.a.vitality <= 0 || fat.p > 1 || fat.f > 1,
          });
          const r = spendTheMoment(runSequence({ duel, patternUses: active.patternUses, objects: active.objects }, ctxD, day, steps, cap, active.objectSizes, forceProfile(s)), duel, ctxD, day, active.objectSizes, forceProfile(s));
          // Every step the intent returned gets a line: resolved, failed, or dropped with the reason (D-191).
          const seqNotes = [...incomplete, ...r.lines];
          const nextActive = { ...active, patternUses: r.state.patternUses, objects: r.state.objects };
          const settled = settle({ ...slice, active: nextActive }, s, nextActive, before, r.state.duel, ...beatFor(duel, r.state.duel, 'sequence', r.lines), seqNotes);
          return { slice: settled.slice, emit: settled.emit, notes: settled.notes, rng: settled.rng };
        } else if (action === 'move') {
          // Moving between bands (m9-distances, D-721): one exchange with the player's move; Force Speed and Jump need the ability.
          let via = (e['via'] as MoveVia | undefined) ?? 'run';
          const ability = via === 'speed' ? 'forceSpeed' : via === 'jump' ? 'forceJump' : null;
          if (ability && selectLevelExact(s, ability) < 1) {
            notes.push(`${UNKNOWN_PREFIX}${ability === 'forceSpeed' ? 'Force Speed' : 'Force Jump'}: moving on foot`);
            via = 'run';
          }
          const kind = (e['move'] as MoveKind | undefined) ?? 'advance';
          duel = resolveExchange(duel, ctxD, day, { move: { kind, via, ...(e['onto'] === true && via === 'jump' ? { onto: true } : {}) } });
          const last = duel.log[duel.log.length - 1];
          if (last) notes.push(...last.notes);
          active = { ...active, patternUses: usePattern(active.patternUses, movePattern(kind, via)) };
          const settled = settle({ ...slice, active }, s, active, before, duel, beatAfter(duel) ?? 'sequence', true, notes);
          return { slice: settled.slice, emit: settled.emit, notes: settled.notes, rng: settled.rng };
        } else if (action === 'fightOn') mode = 'fightOn';
        else if (action === 'resolve') mode = 'toEnd';
        else if (action === 'narrate') {
          mode = null;
          narrated = true;
          beat = 'playerNarrate';
        }
        if (mode) {
          // A dropped saber is recalled first by the passive buttons (D-208); typed play is unchanged.
          const r = runPassive({ duel, patternUses: active.patternUses, objects: active.objects }, ctxD, day, mode, active.objectSizes, forceProfile(s));
          duel = r.state.duel;
          // Every action feeds the opponent's adaptation (m9-playtest8 item 13: Next beat with an aim, a maneuver or To key moment never
          // did): one use of its pattern per action, when it fought an exchange (a strike; a maneuver or taking position by its own name).
          // A feint or taunt fed its own pattern with its roll; a disengage is no pattern.
          const pattern = action === 'maneuver' ? `maneuver:${String(e['maneuver'])}` : action === 'tactic' ? (e['tactic'] === 'takePosition' ? 'maneuver:position' : null) : 'strike';
          const fought = pattern !== null && r.records.some((x) => x.kind !== 'force');
          active = { ...active, patternUses: fought ? usePattern(r.state.patternUses, pattern) : r.state.patternUses, objects: r.state.objects };
          notes.push(...r.lines, ...r.notes);
          beat = r.beat;
          narrated = beat !== null && isNarratedBeat(beat as BeatReason);
        }
        const settled = settle({ ...slice, active }, s, active, before, duel, beat, narrated, notes);
        return { slice: settled.slice, emit: [...extraEmit, ...settled.emit], notes: settled.notes, rng: settled.rng };
      },
    },
    /**
     * Player: the stance (D-182). A setting, not an action: no exchange, no AI call, no time. It stays until changed,
     * across a sparring session's bouts; exchanges resolve only from an action.
     */
    /**
     * Push through (Jared, m9-tune2 addendum 3e): a setting like the stance, in any fight or spar. While on, each exchange costs
     * PUSH_THROUGH.strainMult x the strain; Willpower lowers the good-form threshold and good form teaches Endurance too.
     */
    pushSet: {
      schema: z.object({ type: z.literal('pushSet'), on: z.boolean() }),
      sources: ['player'],
      handle: (slice, e) => {
        const active = slice.active;
        if (!active) return { reject: 'no fight in progress' };
        const duel = active.duel as DuelState;
        const on = e['on'] === true;
        if ((duel.a.pushing === true) === on) return { slice };
        const { pushing: _was, ...a } = duel.a;
        return { slice: { ...slice, active: { ...active, duel: { ...duel, a: on ? { ...a, pushing: true } : a } } }, notes: [on ? 'pushing through: every exchange costs double the strain' : 'no longer pushing through'] };
      },
    },
    /**
     * The Tactics card's reflex toggle (D-716 A3): a setting like Push through, no exchange. Off, the reflex barrier and bubble
     * spend no Force (a raised or readied shield still works). It carries across fights; outside one it only sets the preference.
     */
    reflexSet: {
      schema: z.object({ type: z.literal('reflexSet'), on: z.boolean() }),
      sources: ['player'],
      handle: (slice, e) => {
        const on = e['on'] === true;
        const base = on ? (({ reflexOff: _r, ...rest }) => rest)(slice) : { ...slice, reflexOff: true };
        const active = slice.active;
        const duel = active?.duel as DuelState | undefined;
        if (!active || !duel?.a.defense) return { slice: base, notes: [on ? 'reflex shield on' : 'reflex shield off: no Force spent on reflex barriers'] };
        const { reflexOff: _was, ...d } = duel.a.defense;
        return { slice: { ...base, active: { ...active, duel: { ...duel, a: { ...duel.a, defense: on ? d : { ...d, reflexOff: true } } } } }, notes: [on ? 'reflex shield on' : 'reflex shield off: no Force spent on reflex barriers'] };
      },
    },
    /**
     * The Force resistance aura (D-716 D19): a setting, no exchange. Personal only; +3 on resisting physical and mental powers; 3
     * Force points a round (RESISTANCE.auraSustain a exchange); it drops past the Force limit. Needs the Force Resistance application.
     */
    auraSet: {
      schema: z.object({ type: z.literal('auraSet'), on: z.boolean() }),
      sources: ['player'],
      handle: (slice, e, ctx) => {
        const active = slice.active;
        if (!active) return { reject: 'no fight in progress' };
        const duel = active.duel as DuelState;
        const on = e['on'] === true;
        if (on && (!duel.a.defense || !selectApplicationOpen(ctx.state, 'forceResistance'))) return { reject: 'the Force Resistance application is not open (Control Pain known, Self 35)' };
        if (!duel.a.defense) return { slice };
        return { slice: { ...slice, active: { ...active, duel: { ...duel, a: { ...duel.a, defense: { ...duel.a.defense, aura: on } } } } }, notes: [on ? 'Force resistance aura up: +3 against physical and mental powers, 3 Force a round' : 'Force resistance aura down'] };
      },
    },
    /**
     * The jetpack lit or cut (m9-sith-vs-mundane 2c): a setting, no exchange. Lit, the wearer is airborne, and a skilled flyer may ride out a
     * Push or a Pull; lighting it as the Push lands is too late, so it must already be lit.
     */
    jetpackSet: {
      schema: z.object({ type: z.literal('jetpackSet'), on: z.boolean() }),
      sources: ['player'],
      handle: (slice, e) => {
        const active = slice.active;
        if (!active) return { reject: 'no fight in progress' };
        const duel = active.duel as DuelState;
        if (!duel.a.jetpack) return { reject: 'no jetpack carried' };
        const on = e['on'] === true;
        if (duel.a.jetpack.lit === on) return { slice };
        return { slice: { ...slice, active: { ...active, duel: { ...duel, a: { ...duel.a, jetpack: { ...duel.a.jetpack, lit: on } } } } }, notes: [on ? 'jetpack lit: airborne' : 'jetpack cut: on the ground'] };
      },
    },
    /** Drop a raised barrier, bubble or bubble trap (D-716): a setting, no exchange. */
    shieldDropped: {
      schema: z.object({ type: z.literal('shieldDropped') }),
      sources: ['player'],
      handle: (slice) => {
        const active = slice.active;
        if (!active) return { reject: 'no fight in progress' };
        const duel = active.duel as DuelState;
        const sh = duel.a.defense?.shield;
        if (!sh) return { reject: 'no shield is up' };
        return { slice: { ...slice, active: { ...active, duel: { ...duel, a: { ...duel.a, defense: { ...duel.a.defense!, shield: null } } } } }, notes: [`${duel.a.name} lets the ${sh.mode === 'trap' ? 'bubble trap' : sh.power} drop`] };
      },
    },
    stanceSet: {
      schema: z.object({ type: z.literal('stanceSet'), stance: z.enum(STANCES) }),
      sources: ['player'],
      handle: (slice, e) => {
        const active = slice.active;
        if (!active) return { reject: 'no fight in progress' };
        const duel = active.duel as DuelState;
        const stance = e['stance'] as Fighter['stance'];
        if (duel.a.stance === stance) return { slice };
        return { slice: { ...slice, active: { ...active, duel: { ...duel, a: { ...duel.a, stance } } } }, notes: [`stance: ${stance}`] };
      },
    },
    /** AI: a fight ends without wounds deciding it (fled, surrendered, interrupted, truce); wounds end fights on their own. */
    combatEnded: {
      schema: z.object({
        type: z.literal('combatEnded'),
        reason: z.enum(['fled', 'surrendered', 'interrupted', 'truce']),
        category: z.enum(INTERRUPT_CATEGORIES).optional(),
        why: z.string().min(1).max(200).optional(),
      }),
      sources: ['ai', 'engine'],
      // Applied after the rest of the reply, so the handler sees the event that caused an interruption (D-196).
      phase: 'last',
      narrative: (s) => s.combat.active !== null,
      part: 'fight',
      handle: (slice, e, ctx) => {
        if (!slice.active) return { reject: 'no fight in progress' };
        const reason = String(e['reason']);
        // The narrator cannot end a fight on its own say-so (D-181, extended): only an outside event stops it, with the
        // reason. Fled and surrendered come from the player's beats or an engine-rolled fate; a truce from truceOffered
        // and the player's acceptance.
        if (ctx.source === 'ai') {
          if (reason !== 'interrupted') return { reject: `the narrator cannot end a fight as ${reason}: fled and surrendered come from the player's Disengage and Surrender beats or an engine-rolled fate, and a truce from truceOffered and the player's acceptance; send combatEnded only as interrupted, for an outside event` };
          const why = String(e['why'] ?? '').trim();
          if (!why) return { reject: 'combatEnded interrupted needs a why: the outside event that stops the fight' };
          // An outside event of a listed kind, never the fight restated (D-196).
          if (!e['category']) return { reject: `combatEnded interrupted needs a category: ${INTERRUPT_CATEGORIES.join(', ')}` };
          if (INTERRUPT_RESTATES.some((re) => re.test(why.toLowerCase()))) return { reject: `combatEnded interrupted: "${why}" only describes the fight; an interruption is an outside event (${INTERRUPT_CATEGORIES.join(', ')}). The fight goes on` };
          // The cause must be in the same reply (Jared, D-196 amended): an event the engine can see.
          const category = e['category'] as InterruptCategory;
          const causes = INTERRUPT_CAUSES[category];
          if (!interruptCauseSeen(ctx, slice.active.duel as DuelState, causes)) return { reject: `combatEnded interrupted (${category}) needs its cause in the same reply: ${causes.map((c) => INTERRUPT_CAUSE_TEXT[c]).join(' or ')}. Nothing the engine can see stops the fight, so it goes on` };
          // A third party is someone outside the fighters (D-196, tightened after the re-check): what the opponents or the
          // player do in the fight ("the droids take cover behind the terrain") is the fight, not an interruption.
          if (category === 'thirdParty') {
            const d = slice.active.duel as DuelState;
            const nouns = new Set<string>();
            for (const f of [d.a, ...d.opponents]) for (const w of f.name.toLowerCase().split(/[^a-z]+/)) if (w.length >= 4) nouns.add(w);
            const words = why.toLowerCase().split(/[^a-z]+/);
            const named = words.find((w) => nouns.has(w) || nouns.has(w.replace(/s$/, '')) || INTERRUPT_FIGHTER_WORDS.includes(w));
            if (named) return { reject: `combatEnded interrupted: "${why}" is something the fighters do ("${named}"), not an outside event. The fight goes on; if nothing outside the fight stops it, send no combatEnded` };
          }
        }
        // A sparring session ends by its bouts or when the player stops (D-181): a bout's point is not the end of the
        // session. Only the story stopping it (interrupted) ends it from the narration, with the bouts so far.
        // One stream (D-238): a hazard rolled for everyone and the fate roll continue the campaign's RNG.
        const synced: ActiveFight = { ...slice.active, duel: { ...(slice.active.duel as DuelState), rng: ctx.state.meta.rngState } };
        const session = synced.session;
        if (session && !session.ended) {
          if (reason !== 'interrupted') return { reject: 'a sparring session ends by its bouts or when the player stops; a bout ending is not the end of the session' };
          const c = stopSession(slice, ctx.state, synced, synced.duel as DuelState, session, 'interrupted');
          return { slice: c.slice, emit: c.emit, notes: c.notes, rng: c.rng };
        }
        // An interrupted fight is recorded as interrupted with its real state: never fled, never won (D-196).
        const outcome: CombatOutcome = reason === 'truce' ? 'truce' : reason === 'surrendered' ? 'lost' : reason === 'interrupted' ? 'interrupted' : 'fled';
        const standing = (synced.duel as DuelState).opponents.filter((o) => !o.out).length;
        const label = reason === 'interrupted' ? `${e['category'] ? `${String(e['category'])}: ` : ''}${String(e['why'] ?? 'an outside event')}; ${standing} opponent${standing === 1 ? '' : 's'} still standing` : e['why'] ? `${reason}: ${String(e['why'])}` : reason;
        // A narrator's hazard that ends the fight (Jared, D-217): the engine rolls its damage for everyone still in it by
        // the normal hazard rules; the narrator never sets damage. The wounds reach health and the NPCs before the end.
        const before = synced.duel as DuelState;
        const hazardEvent = reason === 'interrupted' && e['category'] === 'environmentCollapse' ? (ctx.batch ?? []).find((b) => b.event.type === 'hazardOccurred')?.event : undefined;
        if (hazardEvent) {
          const hz = hazardOnAll(before, { type: hazardEvent['hazard'] as HazardType, severity: Number(hazardEvent['severityHint']) as 1 | 2 | 3, cause: String(hazardEvent['cause']) }, selectNow(ctx.state).day);
          const c = conclude(slice, ctx.state, { ...synced, duel: hz.duel }, outcome, label);
          return { slice: c.slice, emit: [...syncEmits(ctx.state, before, hz.duel, synced.meta), ...c.emit], notes: [...hz.notes, ...c.notes], rng: c.rng };
        }
        const c = conclude(slice, ctx.state, synced, outcome, label);
        return { slice: c.slice, emit: c.emit, notes: c.notes, rng: c.rng };
      },
    },
    /** Dev only (D-215): /fall rolls the fight's terrain accidents now, as at the start of a block of exchanges (D-185). */
    devTerrainRolled: {
      schema: z.object({ type: z.literal('devTerrainRolled') }),
      sources: ['dev'],
      handle: (slice, _e, ctx) => {
        const active = slice.active;
        if (!active) return { reject: 'no fight in progress' };
        const hazards = active.ctx.hazards ?? [];
        if (!hazards.length) return { reject: 'this fight has no hazardous terrain (try terrain ice, forest or ruins)' };
        const before = { ...(active.duel as DuelState), rng: ctx.state.meta.rngState };
        const hz = rollBoutHazards(before, hazards, selectNow(ctx.state).day);
        const notes = hz.notes.length ? hz.notes : ['terrain rolled: nobody fell'];
        return { slice: { ...slice, active: { ...active, duel: hz.duel } }, emit: syncEmits(ctx.state, before, hz.duel, active.meta), notes, rng: hz.duel.rng };
      },
    },
    /**
     * Dev only (D-241): /exchanges n resolves up to n exchanges with the current stance, as Resolve to end would, and
     * stops early when the fight ends (the 200-exchange cap among the ways, D-208). No narration of its own.
     */
    devExchanges: {
      // setTo: move the exchange counter to that number first, with no rolls (dev: real duels end long before the
      // 200-exchange cap, so this is the way to test it).
      schema: z.object({ type: z.literal('devExchanges'), count: z.number().int().min(1).max(400), setTo: z.number().int().min(0).max(399).optional() }),
      sources: ['dev'],
      handle: (slice, e, ctx) => {
        const active = slice.active;
        if (!active) return { reject: 'no fight in progress' };
        if (active.session) return { reject: 'not in a sparring session (its bouts have their own budget, D-168)' };
        const s = ctx.state;
        const setTo = e['setTo'] as number | undefined;
        const was = active.duel as DuelState;
        if (setTo !== undefined && setTo < was.exchange) return { reject: `the fight is already at exchange ${was.exchange}` };
        const before = { ...was, rng: s.meta.rngState, ...(setTo !== undefined ? { exchange: setTo } : {}) };
        const ctxD = active.ctx as ActiveFight['ctx'] & { situations: never[] };
        const r = runPassive({ duel: before, patternUses: active.patternUses, objects: active.objects }, ctxD, selectNow(s).day, 'toEnd', active.objectSizes, forceProfile(s), Number(e['count']));
        const next = { ...active, patternUses: r.state.patternUses, objects: r.state.objects };
        const done = r.state.duel.exchange - before.exchange;
        const settled = settle({ ...slice, active: next }, s, next, before, r.state.duel, r.beat, false, [...r.lines, ...r.notes, ...(setTo !== undefined ? [`dev: exchange counter moved ${was.exchange} -> ${setTo} (no rolls)`] : []), `dev: ${done} exchange${done === 1 ? '' : 's'} resolved (asked ${String(e['count'])})`]);
        return { slice: settled.slice, emit: settled.emit, notes: settled.notes, rng: settled.rng };
      },
    },
    /** Dev only (D-241): /stakes sets the current fight's stakes (the execution and fate rules read them at the end). */
    devStakesSet: {
      schema: z.object({ type: z.literal('devStakesSet'), stakes: z.enum(COMBAT_STAKES) }),
      sources: ['dev'],
      handle: (slice, e) => {
        const active = slice.active;
        if (!active) return { reject: 'no fight in progress' };
        const stakes = e['stakes'] as CombatStakes;
        if (stakes === 'spar' || active.stakes === 'spar') return { reject: 'a spar and a real fight are set up differently: start a new one' };
        return { slice: { ...slice, active: { ...active, stakes, ctx: { ...active.ctx, dyingRiskStakes: stakes === 'lethal' || stakes === 'serious' } } }, notes: [`stakes: ${active.stakes} -> ${stakes}`] };
      },
    },
    /** Dev only (D-180; combat pass 1 issue 21): /fatigue during a fight reaches the player's fighter. */
    devDuelMetersSynced: {
      schema: z.object({ type: z.literal('devDuelMetersSynced') }),
      sources: ['engine'],
      handle: (slice, _e, ctx) => {
        if (!slice.active) return { slice };
        const duel = slice.active.duel as DuelState;
        const m = ctx.state.health.meters;
        return { slice: { ...slice, active: { ...slice.active, duel: { ...duel, a: { ...duel.a, meters: { p: m.p, f: m.f, m: m.m } } } } } };
      },
    },
    /**
     * AI: an alarm is raised or the authorities are called (D-196 amended): the cause an alarmOrAuthorities interruption
     * needs in the same reply. It changes no state; the note keeps it in the transcript.
     */
    alarmRaised: {
      schema: z.object({ type: z.literal('alarmRaised'), why: z.string().min(1).max(200) }),
      sources: ['ai'],
      narrative: (s) => s.combat.active !== null,
      part: 'fight',
      handle: (slice, e) => ({ slice, notes: [`alarm raised: ${String(e['why'])}`] }),
    },
    /**
     * AI: the opponent offers a truce (D-181). Nothing ends: the duel panel shows Accept the truce, and any other action
     * declines it. Not in a sparring session (its bouts end it).
     */
    truceOffered: {
      schema: z.object({ type: z.literal('truceOffered'), why: z.string().min(1).max(200) }),
      // dev: /truce makes the opponent offer one, for testing (D-215).
      sources: ['ai', 'dev'],
      narrative: (s) => s.combat.active !== null && !s.combat.active.session,
      part: 'fight',
      handle: (slice, e) => {
        if (!slice.active) return { reject: 'no fight in progress' };
        if (slice.active.session) return { reject: 'a sparring session ends by its bouts or when the player stops' };
        return { slice: { ...slice, active: { ...slice.active, truceOffer: String(e['why']) } }, notes: [`truce offered: ${String(e['why'])}`] };
      },
    },
    /**
     * Player: the target (D-182, extended). A setting like the stance: no exchange, no AI call, no time, no turn. It
     * stays until changed; when that opponent is out the duel falls back to the next engaged one.
     */
    targetSet: {
      schema: z.object({ type: z.literal('targetSet'), targetRef: z.string() }),
      sources: ['player'],
      handle: (slice, e) => {
        const active = slice.active;
        if (!active) return { reject: 'no fight in progress' };
        const duel = active.duel as DuelState;
        const idx = duel.opponents.findIndex((o) => o.id === e['targetRef'] && !o.out && !o.engagedElsewhere);
        if (idx < 0) return { reject: 'no such opponent in the fight' };
        if (duel.target === idx) return { slice };
        return { slice: { ...slice, active: { ...active, duel: { ...duel, target: idx } } }, notes: [`target: ${duel.opponents[idx]!.name}`] };
      },
    },
    /** Engine (the turn's resolve step): one line of a plan against a top duelist, as the check came out (D-493). */
    planTried: {
      schema: z.object({ type: z.literal('planTried'), npcRef: z.string(), kind: z.enum(PLAN_KINDS), success: z.boolean(), total: z.number() }),
      sources: ['engine'],
      targetField: 'npcRef',
      refFields: ['npcRef'],
      refKinds: npcRefKinds,
      handle: (slice, e, ctx) => {
        const day = selectNow(ctx.state).day;
        const npcId = String(e['npcRef']);
        const line = { npcId, kind: e['kind'] as (typeof PLAN_KINDS)[number], locationId: ctx.state.locations.currentId, day, success: e['success'] === true };
        // Stale lines go; what is left is at most a few days of tries.
        const plans = [...(slice.plans ?? []).filter((p) => day - p.day <= PLAN.days), line];
        return { slice: { ...slice, plans }, notes: [`plan against ${selectNpc(ctx.state, npcId)?.name ?? npcId}: ${PLAN.labels[line.kind].toLowerCase()} ${line.success ? 'laid' : 'not laid'}`] };
      },
    },
    /**
     * AI: someone steps in and engages a foe so the player can get away (D-496). The engine resolves their whole duel now
     * and keeps it hidden: nothing here says how it went. The player's next turn is the escape.
     */
    holdBegun: {
      schema: z.object({
        type: z.literal('holdBegun'),
        holderRef: z.string(),
        foeRef: z.string(),
      }),
      sources: ['ai', 'engine'],
      // After the rest of the reply, so someone who arrives in it can step in.
      phase: 'last',
      narrative: (s) => !s.combat.hold && s.combat.active?.session == null && (s.combat.active !== null || s.combat.pending !== null || s.pacing.scene.presentNpcIds.length > 0),
      part: 'people',
      refFields: ['holderRef', 'foeRef'],
      refKinds: npcRefKinds,
      targetField: 'holderRef',
      handle: (slice, e, ctx) => {
        const s = ctx.state;
        const holderId = String(e['holderRef']);
        const foeId = String(e['foeRef']);
        if (slice.hold) return { reject: 'a hold is already under way' };
        if (holderId === foeId) return { reject: 'nobody holds themselves off' };
        for (const id of [holderId, foeId]) {
          const n = selectNpc(s, id);
          if (!n || n.status !== 'active') return { reject: `${id} is not able to fight` };
          if (n.lastSeenDay !== selectNow(s).day || (n.lastLocationId !== null && n.lastLocationId !== s.locations.currentId)) return { reject: `${n.name} is not here` };
        }
        const active = slice.active;
        if (active?.session) return { reject: 'not in a sparring session' };
        const duel = active ? (active.duel as DuelState) : null;
        const inFight = duel?.opponents.find((o) => o.id === foeId) ?? null;
        if (inFight?.out) return { reject: `${inFight.name} is out of the fight` };
        if (duel?.opponents.some((o) => o.id === holderId)) return { reject: `${holderId} is on the other side` };
        const r = beginHold(s, holderId, foeId, inFight);
        const next: CombatSlice = { ...slice, hold: r.hold };
        const emit: GameEvent[] = r.generate.map((id) => ({ type: 'npcGenerated', npcRef: id }));
        const notes = [`${selectNpc(s, holderId)!.name} engages ${selectNpc(s, foeId)!.name}: the player character can get away (the hold is resolved and hidden until it is told)`];
        // The foe leaves the player's own fight; the last one to leave it ends it.
        if (active && duel && inFight) {
          const opponents = duel.opponents.map((o) => (o.id === foeId ? { ...o, engagedElsewhere: true } : o));
          if (opponents.some((o) => !o.out && !o.engagedElsewhere)) return { slice: { ...next, active: { ...active, duel: { ...duel, opponents } } }, emit, notes, rng: r.rng };
          const c = conclude(next, s, { ...active, duel: { ...duel, rng: r.rng, opponents } }, 'interrupted', `${selectNpc(s, holderId)!.name} steps in`);
          return { slice: c.slice, emit: [...emit, ...c.emit], notes: [...notes, ...c.notes], rng: c.rng };
        }
        // A fight with the foe still to begin does not.
        if (slice.pending?.opponentRefs.includes(foeId)) {
          const refs = slice.pending.opponentRefs.filter((x) => x !== foeId);
          next.pending = refs.length || slice.pending.minionGroups.length ? { ...slice.pending, opponentRefs: refs } : null;
        }
        return { slice: next, emit, notes, rng: r.rng };
      },
    },
    /** Engine (the hold turn): the hold has been played out against the escape; what follows the player, if anything. */
    holdTold: {
      schema: z.object({ type: z.literal('holdTold'), escaped: z.boolean(), pursuit: pursuitSchema.nullable() }),
      sources: ['engine'],
      handle: (slice, e) => {
        const p = e['pursuit'] as Pursuit | null;
        const rest = (slice.pursuits ?? []).filter((x) => x.foeId !== slice.hold?.foeId);
        return { slice: { ...slice, hold: null, pursuits: p ? [...rest, p] : rest }, notes: [`the escape: ${e['escaped'] ? 'got away' : 'overtaken'}`] };
      },
    },
    /** AI: an opponent turns to fight an ally, or back (D-143 E); engine-checked against the fight. */
    opponentEngagement: {
      schema: z.object({ type: z.literal('opponentEngagement'), opponentRef: z.string(), engagedElsewhere: z.boolean() }),
      sources: ['ai', 'engine'],
      narrative: (s) => s.combat.active !== null,
      part: 'fight',
      refFields: ['opponentRef'],
      refKinds: npcRefKinds,
      targetField: 'opponentRef',
      handle: (slice, e) => {
        const active = slice.active;
        if (!active) return { reject: 'no fight in progress' };
        const id = String(e['opponentRef']);
        const duel = active.duel as DuelState;
        if (!duel.opponents.some((o) => o.id === id)) return { reject: `${id} is not in the fight` };
        const opponents = duel.opponents.map((o) => (o.id === id ? { ...o, engagedElsewhere: e['engagedElsewhere'] === true } : o));
        if (!opponents.some((o) => !o.out && !o.engagedElsewhere)) return { reject: 'at least one opponent must still face the player' };
        return { slice: { ...slice, active: { ...active, duel: { ...duel, opponents } } } };
      },
    },
    /** Player: an incapacitated NPC's fate (spare, capture, kill); kill is an engine death (D-33). */
    fateChosen: {
      schema: z.object({ type: z.literal('fateChosen'), npcRef: z.string(), fate: z.enum(NPC_FATES) }),
      sources: ['player'],
      targetField: 'npcRef',
      handle: (slice, e, ctx) => {
        const id = String(e['npcRef']);
        const entry = slice.fates.find((f) => f.npcId === id);
        if (!entry) return { reject: `no fate to choose for ${id}` };
        if (!fateIsLive(ctx.state, entry)) return { reject: `the moment to decide ${id}'s fate has passed` };
        const fate = e['fate'] as NpcFate;
        const emit: GameEvent[] = fate === 'kill' ? [{ type: 'npcDied', npcRef: id, cause: 'killed by the player at incapacitation' }] : [];
        // A captured canon figure leaves its canon course (D-419).
        if (fate === 'capture' && ctx.state.npcs.byId[id]?.canonId) emit.push({ type: 'npcCanonDiverged', npcRef: id, reason: 'captured' });
        // The act in plain words, for RESOLVED's fate line (pass 5 issue 13: Kill Duelist 8 was told as an escape from an
        // old captivity, with Jedi who were not there).
        const name = ctx.state.npcs.byId[id]?.name ?? id;
        const act = fate === 'kill' ? `kills ${name}` : fate === 'capture' ? `takes ${name} prisoner` : `spares ${name}`;
        return { slice: { ...slice, fates: slice.fates.filter((f) => f.npcId !== id) }, emit, notes: [`${id}: ${fate}`, `${FATE_ACT_NOTE}${act}`] };
      },
    },
  },
  /**
   * A fate choice that lapses (D-242; pass 3: the dying Jedi stayed "active, here now" two hours later with no word):
   * past FATE_CHOICE_EXPIRY, or once the player has left the place, the choice is gone and the player learns it. A
   * downed opponent is left where they fell; one left dying dies of the wounds (as "Spare (leave dying)" says).
   */
  onTimeAdvanced: (slice0, step, ctx) => {
    const followed = pursuitsAfter(slice0, step, ctx.state);
    const slice = followed.slice;
    if (!slice.fates.length || slice.active) return followed;
    const here = ctx.state.locations.currentId;
    const lapsed = slice.fates.filter((f) => f.atAbs !== undefined && (step.toAbs - f.atAbs > FATE_CHOICE_EXPIRY.seconds || (f.locationId ?? null) !== here));
    if (!lapsed.length) return followed;
    const emit: GameEvent[] = [...followed.emit];
    const notices: string[] = [...followed.notices];
    for (const f of lapsed) {
      const name = ctx.state.npcs.byId[f.npcId]?.name ?? f.npcId;
      if (f.dying) {
        emit.push({ type: 'npcDied', npcRef: f.npcId, cause: 'left dying after the fight' });
        notices.push(`${name} was left dying and did not survive.`);
      } else notices.push(`${name} was left where they fell.`);
    }
    return { slice: { ...slice, fates: slice.fates.filter((f) => !lapsed.includes(f)) }, emit, notices };
  },
  selectors: { combat: selectCombat, active: selectActiveFight },
};

/**
 * Those who follow the player (D-496): a pursuer behind a door comes through in their time, onto the player if they are
 * still in there and else onto the trail; a pursuer on the trail may find it again, each day for some days. Seeded.
 */
function pursuitsAfter(slice: CombatSlice, step: { toAbs: number; endsDay: boolean }, s: GameState): { slice: CombatSlice; emit: GameEvent[]; notices: string[] } {
  const list = slice.pursuits ?? [];
  if (!list.length) return { slice, emit: [], notices: [] };
  const emit: GameEvent[] = [];
  const notices: string[] = [];
  const within = (id: string | null): boolean => selectLocationChain(s, s.locations.currentId).some((l) => l.id === id);
  const day = Math.floor(step.toAbs / 86_400);
  const next: Pursuit[] = [];
  for (const p of list) {
    const foe = selectNpc(s, p.foeId);
    if (!foe || foe.status !== 'active') continue;
    if (p.kind === 'barred') {
      // A barred pursuer without a time comes through at once. Not `?? 0`: second 0 is year 1, so in a BBY campaign (negative
      // seconds) it would wait behind the door forever (m8-skills BBY timer sweep, D-513).
      if (step.toAbs < (p.untilAbs ?? -Infinity) || slice.active || slice.pending) next.push(p);
      else if (within(p.withinId)) {
        notices.push(`${foe.name} comes through the door.`);
        emit.push({ type: 'combatStarted', opponentRefs: [p.foeId], stakes: 'lethal', terrainTags: [] });
      } else next.push({ ...p, kind: 'trail', untilAbs: null, withinId: null });
      continue;
    }
    if (!step.endsDay) next.push(p);
    else if (day - p.day > TRAIL.days) continue;
    else if (nextFloat(seedRng(`${s.meta.campaignId}:trail:${p.foeId}:${day}`))[0] < trailChance(p.search, p.concealed, p.support)) notices.push(`${foe.name} has found the player character's trail again.`);
    else next.push(p);
  }
  return { slice: { ...slice, pursuits: next }, emit, notices };
}

/**
 * A fight never stands still (Jared, m9-fix-parry): a typed action that attempted nothing (a stance only, a mind trick on a
 * droid, an ability the character does not know, a redirect with no blaster fire) still spends the moment: the opponent
 * attacks and the player defends (the defend step, in the stance just set). The reason lines stay; the defend's line follows.
 */
function spendTheMoment(r: SequenceResult, before: DuelState, ctx: Parameters<typeof runSequence>[1], day: number, sizes: Parameters<typeof runSequence>[5], force: ForceProfile): SequenceResult {
  if (r.state.duel.end || attemptedAnything(before, r.state.duel, r.lines)) return r;
  const d = runSequence(r.state, ctx, day, [{ kind: 'defend' }], 1, sizes, force);
  return { ...d, results: [...r.results, ...d.results], lines: [...r.lines, ...d.lines.map((l) => `the moment passes: ${l}`)] };
}

/** Whether a Force action or a sequence attempted anything (an exchange, or a rolled step: D-194, D-199). */
function attemptedAnything(before: DuelState, after: DuelState, lines: readonly string[]): boolean {
  return after.log.length !== before.log.length || lines.some((l) => /: (DONE|FAILED) \(/.test(l) && !/^step \d+ stance /.test(l) && !l.includes(`FAILED (${UNKNOWN_PREFIX}`));
}

/** Shield actions and settings that keep a held shield up (D-716); anything else is an attack or a move, and drops it. */
const KEEPS_SHIELD = new Set(['continue', 'fightOn', 'resolve', 'narrate', 'clarify', 'acceptTruce', 'playBout', 'stopSession', 'posture', 'shatterpoint', 'formChange']);
const KEEPS_SHIELD_FORCE = new Set<string>(['barrier', 'bubble', 'ready']);
function dropsShield(action: string, e: Record<string, unknown>): boolean {
  if (KEEPS_SHIELD.has(action)) return action === 'posture' && e['position'] === true;
  if (action === 'force') return !KEEPS_SHIELD_FORCE.has(String((e['force'] as { kind?: string } | undefined)?.kind));
  if (action === 'sequence') return ((e['steps'] as { kind: string; action?: string }[] | undefined) ?? []).some((x) => !(x.kind === 'stance' || x.kind === 'defend' || (x.kind === 'forceAction' && KEEPS_SHIELD_FORCE.has(String(x.action)))));
  return true;
}

/** The beat after a Force action or a sequence: noEffect (quiet, no exchange) when nothing was attempted (D-194). */
function beatFor(before: DuelState, after: DuelState, beat: 'forceAction' | 'sequence', lines: readonly string[]): [string, boolean] {
  // A feint or taunt rolls dice without an exchange record: it was attempted (D-199).
  const attempted = attemptedAnything(before, after, lines);
  return attempted ? [beat, true] : ['noEffect', false];
}

/** The level of the form (or weapon skill) the player fights with now; 0 out of a fight. */
function fightingFormLevel(s: GameState): number {
  const duel = s.combat.active?.duel as DuelState | undefined;
  return duel ? selectLevelExact(s, duel.a.skillId) : 0;
}

/** A Force action's roll term (D-709): the application's name on its base's discipline and step. */
function actionTerm(s: GameState, a: ForceActionKind, appId?: string): string {
  const m = appId ? { kind: 'application' as const, id: appId } : ACTION_TECHNIQUE[a];
  if (m?.kind !== 'application') return selectAbilityTerm(s, FORCE_ACTION_ABILITY[a]);
  const app = APPLICATION_BY_ID.get(m.id)!;
  const base = TECHNIQUE_BY_ID.get(app.base)!;
  return techniqueTermLabel(`${app.name} (${base.name})`, base.discipline, selectDisciplineLevel(s, base.discipline), selectTechniqueHours(s, base.id), base.tier);
}

/** A dark-side use on a person (D-709): an application dark on people (a choke) or dark itself, or a dark technique (Lightning). */
function darkUseOnPerson(a: ForceActionKind, appId?: string): boolean {
  const app = appOfAction(a, appId);
  if (app) {
    const d = APPLICATION_BY_ID.get(app);
    return d?.darkOnPerson === true || d?.side === 'dark';
  }
  const m = ACTION_TECHNIQUE[a];
  return m?.kind === 'technique' && TECHNIQUE_BY_ID.get(m.id)?.side === 'dark';
}

/** The application a Force action uses: the one named, else the action's own when it is an application (null for a base). */
function appOfAction(a: ForceActionKind, appId?: string): string | null {
  if (appId) return appId;
  const m = ACTION_TECHNIQUE[a];
  return m?.kind === 'application' ? m.id : null;
}

/** The player's Force levels for actions and sequences (CI from progression). */
function forceProfile(s: GameState) {
  return {
    // An application not open yet (its threshold, D-709) reads 0: the action is not known.
    levelOf: (a: ForceActionKind, appId?: string) => {
      const m = appId ? { kind: 'application' as const, id: appId } : ACTION_TECHNIQUE[a];
      return m?.kind === 'application' && !selectApplicationOpen(s, m.id) ? 0 : selectLevelExact(s, FORCE_ACTION_ABILITY[a]);
    },
    ciOf: (a: ForceActionKind) => selectCI(s, FORCE_ACTION_ABILITY[a]),
    // CI by opponent type (m9-npc-force2 item 7b): the target's track (a Force user far below counts as everyone else), the rank floor on it.
    ciFor: (a: ForceActionKind, target: Fighter, level: number) => {
      const track = ciTrackOf(level, ciTargetOf(target, a));
      return { ci: selectCI(s, FORCE_ACTION_ABILITY[a], track), track };
    },
    termOf: (a: ForceActionKind, appId?: string) => actionTerm(s, a, appId),
    // The fight's own uses count toward the fade (m9-playtest8 item 14: still -2 after four uses in one fight; the store's count grows only
    // when the fight ends).
    firstUsePenaltyOf: (a: ForceActionKind, appId?: string, log?: readonly ExchangeRecord[]) => {
      const id = appOfAction(a, appId);
      if (!id) return 0;
      const inFight = (log ?? []).filter((r) => r.kind === 'force' && r.force?.side === 'A' && appOfAction(r.force.kind, r.force.appId) === id).length;
      return firstUsePenalty((s.progression.appUses?.[id] ?? 0) + inFight);
    },
    whyNotApp: (_a: ForceActionKind, appId: string) => selectApplicationWhyNot(s, appId),
    forceOutput: selectLevelExact(s, 'forceOutput'),
    // Feints and taunts: d20 + Charisma, Intelligence or form level / 10 (rolls §5); the form is the one fought with now.
    trickLevel: Math.max(selectLevelExact(s, 'charisma'), selectLevelExact(s, 'intelligence'), fightingFormLevel(s)),
  };
}

const INTERRUPT_CAUSE_TEXT: Readonly<Record<InterruptCause, string>> = {
  npcEntered: 'someone entering the scene (npcIntroduced, or sceneUpdated adding them)',
  hazardOccurred: 'hazardOccurred',
  alarmRaised: 'alarmRaised',
};

/** Whether the reply so far applied one of the causes (D-196 amended). */
function interruptCauseSeen(ctx: ApplyCtx<GameState>, duel: DuelState, causes: readonly InterruptCause[]): boolean {
  const batch = ctx.batch ?? [];
  const fighters = new Set([duel.a.id, ...duel.opponents.map((o) => o.id)]);
  const before = new Set(ctx.batchStart?.pacing.scene.presentNpcIds ?? []);
  return batch.some(({ event }) => {
    if (event.type === 'hazardOccurred') return causes.includes('hazardOccurred');
    if (event.type === 'alarmRaised') return causes.includes('alarmRaised');
    if (!causes.includes('npcEntered')) return false;
    if (event.type === 'npcIntroduced') return true;
    if (event.type === 'sceneUpdated') return ((event['presentNpcRefs'] as string[] | undefined) ?? []).some((id) => !fighters.has(id) && !before.has(id));
    return false;
  });
}

export type { ExchangeRecord };
