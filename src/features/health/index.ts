// Health feature (health.md; architecture §2). M3 built the meters; M5 adds Vitality, wounds, lasting injuries,
// dying, death, care and healing over time. Only this feature changes them, through engine events from combat
// resolution, hazards, healing and the clock. The AI never sets a value. Status is derived on every read.
import { addFixedLoad, applyForceLoad, forceWithin, healSelfLoad } from '../../engine/forceMeter';
import { partText } from '../../engine/duel';
import { z } from 'zod';
import { FALL_LOCATION_WEIGHTS, HAZARD_TYPES, ARM_OTHER_SHARE, LEG_FORM_SHARE, LOCATION_WEIGHTS, VITALITY_RECOVERY, type BodyPart } from '../../data/health.config';
import { SKILL_BY_ID } from '../../data/skills';
import { traitHazardFactor } from '../../data/speciesTraits';
import { stubProsthetic } from '../../data/stubs';
import { applyDamage, hazardDamage, rollLocation, severityOf } from '../../engine/damage';
import { afterSleep, rest, sleepCarry } from '../../engine/fatigue';
import { healMultiplier, progressHealing, type CareKind } from '../../engine/healing';
import { adapt, isFittedAid, lastingAffects, lastingKindFor, type LastingInjury } from '../../engine/lasting';
import { causeOfHazard } from '../../engine/medicine';
import { AID_CONDITIONS, SURGERY_PROCEDURES, type CareLevel, type SurgeryProcedure } from '../../data/medicine.config';
import { SEVERITIES, SEVERITY_FROM_W, SUPPRESSION_FORCE_LIMIT, SUPPRESSION_POWERS, TRAIN_INJURED_WORSEN_CHANCE } from '../../data/health.config';
import { nextFloat, type RngState } from '../../engine/rng';
import { locationPenalty, suppressionCrashMental } from '../../engine/wounds';
import { careAtHand, healAll, markCare, riskDay, surgery } from './medicine';
import { dyingMinutes, isDying, killsWhileDying, stabilize, type Wound } from '../../engine/wounds';
import type { GameState } from '../../state/gameState';
import type { FeatureModule, GameEvent } from '../../state/types';
import { DEV_REFUSAL, selectArchetype, selectCharacter, selectIsTestCharacter, selectPath, selectSpeciesId } from '../character/selectors';
import { selectNow } from '../clock/selectors';
import { selectCapacities, selectLevelExact, selectPerformance } from '../progression/selectors';
import { selectPlayerDefense } from '../combat/selectors';
import { hazardShield } from '../../engine/forceDefense';
import { emptyHealth, healthSliceSchema, lastingSchema, metersSchema, migrateHealthV1, woundSchema, type HealthSlice } from './health';
import { selectFatigue, selectMaxVitality, selectMeters, selectStatusLabel, selectVitality } from './selectors';

const absNow = (s: GameState): number => s.clock.now.day * 86_400 + s.clock.now.second;

const AID_WORDS: Readonly<Record<string, string>> = { none: 'no prosthetic', scarTissue: 'scar tissue', basicProsthetic: 'a basic prosthetic', qualityCybernetic: 'a quality cybernetic' };

/** A severed limb is a lasting injury at once, with the prosthetic the stub gives (D-149); losing the dominant hand switches it (Q39). */
function severedLasting(s: GameState, w: Wound, id: string): { lasting: LastingInjury; emit: GameEvent[] } {
  const c = selectCharacter(s);
  const aid = stubProsthetic({ path: selectPath(s), archetype: selectArchetype(s) });
  const lasting: LastingInjury = { id, kind: lastingKindFor(w), part: w.part, adaptation: 0, aid, adaptedToday: 0, adaptDay: -1, day: w.day };
  const dominant = c.dominantHand === 'right' ? ['rightHand', 'rightArm'] : ['leftHand', 'leftArm'];
  // A prosthetic fitted at once counts as whole (Jared, D-253; D-244): the hand switches only when the limb is lost and
  // not replaced (no aid, or scar tissue only).
  const replaced = isFittedAid(aid);
  const emit: GameEvent[] = dominant.includes(w.part) && !replaced ? [{ type: 'dominantHandSwitched', reason: `lost the ${w.part}` }] : [];
  return { lasting, emit };
}

/** Adds wounds and settles dying and death (health §6). */
function addWounds(slice: HealthSlice, s: GameState, wounds: readonly Wound[], cause: string): { slice: HealthSlice; emit: GameEvent[]; notes: string[] } {
  let next = slice;
  const emit: GameEvent[] = [];
  const notes: string[] = [];
  for (const w0 of wounds) {
    const w: Wound = { ...w0, id: `pc:w${next.woundSeq}` };
    const dies = killsWhileDying(next.wounds as Wound[], w);
    let lasting = next.lasting;
    if (w.severed) {
      const r = severedLasting(s, w, `pc:l${next.woundSeq}`);
      lasting = [...lasting, r.lasting];
      emit.push(...r.emit);
      // In words (D-242; pass 3: "rightArm severed: a lasting injury (qualityCybernetic)").
      notes.push(`${partText(w.part)} severed: a lasting injury (${AID_WORDS[r.lasting.aid] ?? r.lasting.aid})`);
    }
    next = { ...next, wounds: [...next.wounds, w], lasting, woundSeq: next.woundSeq + 1 };
    notes.push(`${w.severity} wound to the ${partText(w.part)} (${cause})`);
    if (dies && !next.death) {
      next = { ...next, death: { atAbs: absNow(s), cause: `a second mortal wound while dying (${cause})` }, dying: null };
      emit.push({ type: 'characterDiedNotice', cause });
    }
  }
  if (!next.death && !next.dying && isDying(next.wounds as Wound[])) {
    const until = absNow(s) + dyingMinutes(selectPerformance(s, 'endurance')) * 60;
    next = { ...next, dying: { sinceAbs: absNow(s), untilAbs: until } };
    emit.push({ type: 'pacingSet', level: 'moment' });
    notes.push(`dying: ${dyingMinutes(selectPerformance(s, 'endurance')).toFixed(1)} minutes unless stabilized`);
  }
  return { slice: next, emit, notes };
}

/** The worsening roll for wounds whose part was trained (health §7; opt-2 E2; TRAIN_INJURED_WORSEN_CHANCE, a design default). */
function worsenTrained(slice: HealthSlice, trained: (w: Wound) => boolean, rng0: RngState): { slice: HealthSlice; rng: RngState; rolled: boolean; notices: string[] } {
  let rng = rng0;
  let rolled = false;
  const notices: string[] = [];
  const wounds = (slice.wounds as Wound[]).map((w) => {
    if (!trained(w) || w.severity === 'mortal' || w.severity === 'critical') return w;
    let u: number;
    [u, rng] = nextFloat(rng);
    rolled = true;
    if (u >= TRAIN_INJURED_WORSEN_CHANCE) return w;
    const up = SEVERITIES[SEVERITIES.indexOf(w.severity) + 1]!;
    notices.push(`Training on it has made the ${w.severity} wound to the ${partText(w.part)} worse: it is ${up} now.`);
    return { ...w, severity: up, W: Math.max(w.W, SEVERITY_FLOOR[up] ?? w.W) };
  });
  return { slice: rolled ? { ...slice, wounds: wounds as HealthSlice['wounds'] } : slice, rng, rolled, notices };
}
/** The lowest wound damage of each band (health §5). */
const SEVERITY_FLOOR: Readonly<Record<string, number>> = { minor: 1, moderate: 10, severe: 20, critical: 35, mortal: 50 };

export const healthFeature: FeatureModule<HealthSlice, GameState> = {
  id: 'health',
  version: 2,
  migrations: { 2: migrateHealthV1 },
  initialState: () => emptyHealth(),
  // Saves from M1/M2: fresh meters.
  emptyState: () => emptyHealth(),
  stateSchema: healthSliceSchema,
  events: {
    /** The meters after a resolved activity (computed by computeXp's session stepper). */
    activityLoad: {
      schema: z.object({ type: z.literal('activityLoad'), activityId: z.string(), meters: metersSchema }),
      sources: ['engine'],
      handle: (slice, e) => ({ slice: { ...slice, meters: metersSchema.parse(e['meters']) } }),
    },
    sleepCompleted: {
      schema: z.object({ type: z.literal('sleepCompleted'), hours: z.number().min(0).max(24) }),
      sources: ['engine'],
      handle: (slice, e) => {
        const hours = Number(e['hours']);
        const carry = sleepCarry(hours);
        // 7h+ sleep: full meters and Vitality (health §2, §3; D-52). Wounds heal over days, minor ones too (m9-playtest6 item 8).
        const full = hours >= VITALITY_RECOVERY.fullSleepHours;
        const notes = [carry === 0 ? `slept ${hours} h: meters reset` : `slept ${hours} h: ${Math.round(carry * 100)}% of the tiredness carries over`];
        return { slice: { ...slice, meters: afterSleep(slice.meters, hours), sleepCarry: carry, vitalityLost: full ? 0 : slice.vitalityLost }, notes };
      },
    },
    /** A duel segment's result for the player (combat resolution): Vitality, new wounds, meters. */
    /** Dev sandbox (D-180), test campaigns only: wounds, dying and lost Vitality cleared; lasting injuries too with all. */
    devHealed: {
      schema: z.object({ type: z.literal('devHealed'), lasting: z.boolean().optional() }),
      sources: ['dev'],
      handle: (slice, e, ctx) => {
        if (!selectIsTestCharacter(ctx.state)) return { reject: DEV_REFUSAL };
        if (slice.death) return { reject: 'the character is dead' };
        const all = e['lasting'] === true;
        // Lost limbs back means the hand from before the loss (pass 4 issue 10: the next duel watched the other arm).
        return { slice: { ...slice, wounds: [], vitalityLost: 0, dying: null, ...(all ? { lasting: [] } : {}) }, notes: [`healed${all ? ', lasting injuries cleared' : ''}`], ...(all ? { emit: [{ type: 'dominantHandRestored' }] } : {}) };
      },
    },
    /** Dev sandbox (D-180): a fatigue meter at a fraction of its capacity (0 fresh, 1 at capacity). */
    devFatigueSet: {
      // Up to 5x capacity in dev (D-241): past the physical collapse at 4x (D-208).
      schema: z.object({ type: z.literal('devFatigueSet'), meter: z.enum(['p', 'm', 'f']), fraction: z.number().min(0).max(5) }),
      sources: ['dev'],
      handle: (slice, e, ctx) => {
        if (!selectIsTestCharacter(ctx.state)) return { reject: DEV_REFUSAL };
        const meter = e['meter'] as 'p' | 'm' | 'f';
        const cap = selectFatigue(ctx.state).capacity[meter];
        // During a fight the duel panel reads the fighter's own meters: copy the new value there too (issue 21).
        return { slice: { ...slice, meters: { ...slice.meters, [meter]: Number(e['fraction']) * cap } }, notes: [`${meter} meter at ${Number(e['fraction'])} of capacity`], ...(ctx.state.combat.active ? { emit: [{ type: 'devDuelMetersSynced' }] } : {}) };
      },
    },
    healthSynced: {
      schema: z.object({
        type: z.literal('healthSynced'),
        vitalityLost: z.number().min(0),
        addWounds: z.array(woundSchema),
        meters: z.object({ p: z.number().min(0), f: z.number().min(0), m: z.number().min(0).optional() }).optional(),
        cause: z.string().max(80),
      }),
      sources: ['engine'],
      handle: (slice, e, ctx) => {
        if (slice.death) return { reject: 'the character is dead' };
        const meters = e['meters'] as { p: number; f: number; m?: number } | undefined;
        const base: HealthSlice = { ...slice, vitalityLost: Number(e['vitalityLost']), meters: meters ? { ...slice.meters, ...meters } : slice.meters };
        const r = addWounds(base, ctx.state, e['addWounds'] as Wound[], String(e['cause']));
        return { slice: r.slice, emit: r.emit, notes: r.notes };
      },
    },
    /**
     * AI, DEFERRED (D-29): a hazard the player did not cause. Stored now; the damage is resolved by health rules at the
     * start of the next turn's step b. Hazards the player causes enter as intent.risk.
     */
    hazardOccurred: {
      schema: z.object({ type: z.literal('hazardOccurred'), hazard: z.enum(HAZARD_TYPES), severityHint: z.number().int().min(1).max(3), cause: z.string().min(1).max(200) }),
      sources: ['ai'],
      narrative: (s) => s.health.death === null,
      handle: (slice, e, ctx) => {
        // During a fight the narrator's hazard does no damage of its own (D-212): it is applied as an event (no state
        // change) so it can stand as the cause of an environmentCollapse interruption in the same reply (D-196). When that
        // interruption ends the fight, the engine rolls the hazard for everyone in it by the hazard rules (D-217).
        if (ctx.state.combat.active) return { slice, notes: ['during a fight the narrator\'s hazard does no damage unless it ends the fight (environmentCollapse): then the engine rolls it for everyone in the fight (D-212, D-217)'] };
        // One hazard per reply (D-212): a second one is a duplicate.
        if ((ctx.batch ?? []).some((b) => b.event.type === 'hazardOccurred')) return { reject: 'one hazard per reply: a second hazardOccurred is a duplicate (D-212)' };
        if (slice.pendingHazards.length >= 3) return { reject: 'too many pending hazards' };
        return { slice: { ...slice, pendingHazards: [...slice.pendingHazards, { hazard: e['hazard'] as (typeof HAZARD_TYPES)[number], severity: Number(e['severityHint']), cause: String(e['cause']) }] }, notes: ['hazard deferred to the next turn (D-29)'] };
      },
    },
    /** A hazard the character's action caused, or a deferred hazardOccurred, or a sparring accident (D-149). */
    hazardResolved: {
      schema: z.object({ type: z.literal('hazardResolved'), hazard: z.enum(HAZARD_TYPES), severity: z.number().int().min(1).max(3), cause: z.string().max(200), fromPending: z.boolean().optional(), minorOnly: z.boolean().optional() }),
      sources: ['engine'],
      handle: (slice, e, ctx) => {
        if (slice.death) return { reject: 'the character is dead' };
        const type = e['hazard'] as (typeof HAZARD_TYPES)[number];
        const sev = Number(e['severity']) as 1 | 2 | 3;
        const full = hazardDamage(type, sev);
        // A barrier or bubble against it (D-716 F24): the reflex's two tests; held, no wound; torn through, about half. The reflex's
        // Force load goes on the meter; the line goes to the RESOLVED block for the narrator.
        const shield = hazardShield({ name: selectCharacter(ctx.state).name, defense: selectPlayerDefense(ctx.state), meters: { f: slice.meters.f }, caps: { f: selectCapacities(ctx.state).f } }, ctx.state.meta.rngState, { type, severity: sev });
        const shieldNotes = shield.event ? [shield.event.line] : [];
        const fAfter = shield.f.meters.f;
        const practice: GameEvent[] = shield.event ? [{ type: 'forceReflexUsed', appId: shield.event.power === 'bubble' ? 'protectionBubble' : 'barrier' }] : [];
        if (shield.share === 0) {
          const pendingHazards0 = e['fromPending'] ? slice.pendingHazards.slice(1) : slice.pendingHazards;
          return { slice: { ...slice, pendingHazards: pendingHazards0, meters: { ...slice.meters, f: fAfter } }, emit: practice, notes: [...shieldNotes, `${type} (severity ${sev}): stopped by the ${shield.event!.power}, no harm`], rng: shield.rng };
        }
        const h = { ...full, D: full.D * traitHazardFactor(selectSpeciesId(ctx.state), type) * shield.share };
        const [part, rng] = rollLocation(shield.rng, type === 'fall' ? FALL_LOCATION_WEIGHTS : LOCATION_WEIGHTS);
        const vit = selectVitality(ctx.state);
        const d = applyDamage(vit, h.D, h.bypass, false, true);
        // Minor only (m9-playtest4b item 2: trouble that catches the character): the wound is capped at the minor band's top.
        const W = e['minorOnly'] === true ? Math.min(d.W, (SEVERITY_FROM_W.find(([, sv]) => sv === 'moderate')?.[0] ?? 10) - 1) : d.W;
        const sevName = severityOf(W);
        const lost = Math.min(selectMaxVitality(ctx.state), slice.vitalityLost + d.vitalityLost);
        // What made it (D-511): a poison leaves its toxin in the wound; a severe or worse blast leaves shrapnel.
        const cause = causeOfHazard(type);
        const deep = sevName !== null && SEVERITIES.indexOf(sevName) >= SEVERITIES.indexOf('severe');
        const extra = { ...(cause ? { cause } : {}), ...(type === 'poison' ? { toxin: 'poison' as const } : {}), ...(type === 'explosion' && deep ? { fragments: true } : {}) };
        const wounds: Wound[] = sevName ? [{ id: 'new', part: part as BodyPart, severity: sevName, W, stabilized: false, healProgress: 0, day: selectNow(ctx.state).day, source: `hazard:${type}`, ...extra }] : [];
        const pendingHazards = e['fromPending'] ? slice.pendingHazards.slice(1) : slice.pendingHazards;
        const r = addWounds({ ...slice, vitalityLost: lost, pendingHazards, meters: { ...slice.meters, f: fAfter } }, ctx.state, wounds, String(e['cause']));
        return { slice: r.slice, emit: [...practice, ...(r.emit ?? [])], notes: [...shieldNotes, `${type} (severity ${sev}): D ${h.D.toFixed(1)}${sevName ? '' : ', no wound'}`, ...r.notes], rng };
      },
    },
    /** Stabilizing (a Medicine check, Force Heal (Self) or a healer): mortal wounds become stabilized criticals. */
    woundsStabilized: {
      schema: z.object({ type: z.literal('woundsStabilized'), by: z.string().max(80) }),
      sources: ['engine'],
      handle: (slice, e, ctx) => {
        if (slice.death) return { reject: 'the character is dead' };
        if (!isDying(slice.wounds as Wound[])) return { reject: 'no unstabilized mortal wound' };
        // The character's own Heal Self (m9-npc-force A3): a heavy Push's load for the step healed, through the backlash rule (over the
        // limit it adds mental load).
        if (String(e['by']) === 'Force healing') {
          const load = healSelfLoad(selectLevelExact(ctx.state, 'forceHealSelf'));
          const fl = applyForceLoad({ p: slice.meters.p, m: slice.meters.m ?? 0, f: slice.meters.f }, selectCapacities(ctx.state).f, load);
          return { slice: { ...slice, wounds: stabilize(slice.wounds as Wound[]), dying: null, meters: { ...slice.meters, f: fl.meters.f, ...(slice.meters.m !== undefined || fl.backlashMental > 0 ? { m: fl.meters.m } : {}) } }, notes: [`stabilized by ${String(e['by'])} (Heal Self, Force load +${load.toFixed(2)}${fl.backlashMental > 0 ? `, backlash +${fl.backlashMental.toFixed(2)} mental` : ''})`] };
        }
        return { slice: { ...slice, wounds: stabilize(slice.wounds as Wound[]), dying: null }, notes: [`stabilized by ${String(e['by'])}`] };
      },
    },
    /**
     * Healing care (health §7, D-150; medicine.md §2, D-511): field care dresses every wound (no faster healing, no untreated
     * risks, a bone set); medical care x2 for its days; a kolto tank x4 or a bacta tank x5 for its hours (it replaces medical
     * care); a Force healer x(1 + level / 50) on top for the session. Tanks and Force healing apply at once, and a wound they
     * heal takes its treatment roll. Each wound keeps the best care it had and that care's operator.
     */
    careStarted: {
      schema: z.object({
        type: z.literal('careStarted'),
        kind: z.enum(['field', 'medical', 'kolto', 'bacta', 'forceHealer']),
        hours: z.number().min(0).max(24 * 120),
        healerLevel: z.number().min(0).optional(),
        /** The operator's Medicine (D-511): the named healer's, the character's, or the place's staff. */
        operator: z.number().min(0).optional(),
      }),
      sources: ['engine'],
      handle: (slice, e, ctx) => {
        if (slice.death) return { reject: 'the character is dead' };
        const kind = String(e['kind']);
        const hours = Number(e['hours']);
        const operator = e['operator'] === undefined ? undefined : Number(e['operator']);
        const level: CareLevel | null = kind === 'field' ? 'field' : kind === 'medical' ? 'facility' : kind === 'kolto' ? 'kolto' : kind === 'bacta' ? 'bacta' : null;
        // Any care but a Force healer's dresses the wounds (treated, infection cleared, a bone set) and is kept for the roll.
        const dressed = level ? (slice.wounds as Wound[]).map((w) => markCare(w, level, operator)) : (slice.wounds as Wound[]);
        if (kind === 'field') return { slice: { ...slice, wounds: dressed }, notes: ['field care: wounds dressed, bleeding stopped, bones set; no faster healing (D-511)'] };
        if (kind === 'medical') return { slice: { ...slice, wounds: dressed, care: { kind: 'medical', untilAbs: absNow(ctx.state) + hours * 3600, ...(operator !== undefined ? { operator } : {}) } }, notes: [`under medical care for ${(hours / 24).toFixed(1)} days (x2 healing)`] };
        const medical = slice.care !== null && slice.care.untilAbs > absNow(ctx.state);
        const care: CareKind = kind === 'bacta' || kind === 'kolto' ? kind : medical ? 'medical' : 'none';
        const mult = healMultiplier({ care, healerLevel: kind === 'forceHealer' ? Number(e['healerLevel'] ?? 0) : null });
        const r = healAll({ ...slice, wounds: dressed }, ctx.state, (w) => progressHealing(w, hours / 24, mult), ctx.state.meta.rngState, selectNow(ctx.state).day);
        const what = kind === 'forceHealer' ? 'Force healing' : `${kind} tank`;
        return { slice: r.slice, notes: [`${what} for ${hours} h (x${mult.toFixed(2)} healing)`, ...r.notices], ...(r.rolled ? { rng: r.rng } : {}) };
      },
    },
    /** A toxin cleared from every wound (D-511): an antidote (a medpac or a facility) or a Force purge. */
    toxinsPurged: {
      schema: z.object({ type: z.literal('toxinsPurged'), by: z.string().max(80) }),
      sources: ['engine'],
      handle: (slice, e) => {
        if (!(slice.wounds as Wound[]).some((w) => w.toxin)) return { reject: 'no toxin in any wound' };
        return { slice: { ...slice, wounds: (slice.wounds as Wound[]).map(({ toxin: _t, ...w }) => w) }, notes: [`toxin purged by ${String(e['by'])}`] };
      },
    },
    /**
     * Surgery (D-511; the roll is the resolver's): a prosthetic fitted, an internal injury repaired, a toxin source or shrapnel
     * extracted. Success the full benefit, `weaker` a lesser one, `worse` a complication.
     */
    surgeryDone: {
      schema: z.object({
        type: z.literal('surgeryDone'),
        procedure: z.enum(SURGERY_PROCEDURES),
        result: z.enum(['success', 'weaker', 'worse']),
        aid: z.enum(['basicProsthetic', 'qualityCybernetic']).optional(),
        operator: z.number().min(0),
      }),
      sources: ['engine'],
      handle: (slice, e, ctx) => {
        if (slice.death) return { reject: 'the character is dead' };
        return surgery(slice, ctx.state, e['procedure'] as SurgeryProcedure, e['result'] as 'success' | 'weaker' | 'worse', (e['aid'] as 'basicProsthetic' | 'qualityCybernetic' | undefined) ?? 'basicProsthetic', Number(e['operator']));
      },
    },
    /** A hit on a prosthetic (D-511): the aid damaged or broken (combat sync). */
    prostheticDamaged: {
      schema: z.object({ type: z.literal('prostheticDamaged'), part: z.enum(['leftArm', 'rightArm', 'leftHand', 'rightHand', 'leftLeg', 'rightLeg']), condition: z.enum(AID_CONDITIONS) }),
      sources: ['engine'],
      handle: (slice, e) => {
        const part = String(e['part']);
        const i = slice.lasting.findIndex((l) => l.part === part && isFittedAid(l.aid));
        if (i < 0) return { reject: `no prosthetic on the ${part}` };
        const lasting = slice.lasting.map((l, j) => (j === i ? { ...l, aidCondition: e['condition'] as (typeof AID_CONDITIONS)[number] } : l));
        return { slice: { ...slice, lasting }, notes: [`the prosthetic ${partText(part as BodyPart)} is ${String(e['condition'])}`] };
      },
    },
    /** Damaged or broken prosthetics repaired at a facility (D-511). */
    prostheticRepaired: {
      schema: z.object({ type: z.literal('prostheticRepaired') }),
      sources: ['engine'],
      handle: (slice) => {
        if (!slice.lasting.some((l) => l.aidCondition)) return { reject: 'no damaged prosthetic' };
        return { slice: { ...slice, lasting: slice.lasting.map(({ aidCondition: _c, ...l }) => l) }, notes: ['prosthetics repaired'] };
      },
    },
    /** Training the skills a lasting injury affects (progression-numbers §18): +1% per effective hour, at most 3% a day. */
    adaptationTrained: {
      schema: z.object({ type: z.literal('adaptationTrained'), hours: z.record(z.string(), z.number().min(0)) }),
      sources: ['engine'],
      handle: (slice, e, ctx) => {
        if (!slice.lasting.length) return { slice };
        const day = selectNow(ctx.state).day;
        const hours = e['hours'] as Record<string, number>;
        const lasting = (slice.lasting as LastingInjury[]).map((l) => {
          // A lost leg adapts from lightsaber form drills at LEG_FORM_SHARE (D-230), though its penalty now reaches the
          // forms too (D-251): the share is checked first, so the measured adaptation pace does not change.
          // A lost arm or hand also adapts from every other practice hour at ARM_OTHER_SHARE (M5 balance row 6).
          const arm = l.kind === 'lostArm' || l.kind === 'lostHand';
          const h = Object.entries(hours).reduce((a, [skill, x]) => a + (l.kind === 'lostLeg' && SKILL_BY_ID.get(skill)?.kind === 'form' ? x * LEG_FORM_SHARE : lastingAffects(l, skill) ? x : arm ? x * ARM_OTHER_SHARE : 0), 0);
          return h > 0 ? adapt(l, h, day) : l;
        });
        return { slice: { ...slice, lasting } };
      },
    },
    /** A notice of death for the transcript (death itself is set in the slice by the rules above). */
    characterDiedNotice: {
      schema: z.object({ type: z.literal('characterDiedNotice'), cause: z.string().max(200) }),
      sources: ['engine'],
      handle: (slice, e) => ({ slice, notes: [`the character dies: ${String(e['cause'])}`] }),
    },
    /** Engine: a lasting injury added directly (tests, healed-wound rolls use the day hook). */
    /**
     * Pain suppression begun (health §8; opt-2 E1): Control Pain, Battlemind, Force Valor or dark-side channeling. The player's
     * button, or the narrator when the player asks for it; the code checks the power is the character's and sets the share.
     * Allowed while dying (a commander staying at their post), never once dead.
     */
    suppressionBegun: {
      schema: z.object({ type: z.literal('suppressionBegun'), abilityId: z.enum(Object.keys(SUPPRESSION_POWERS) as [string, ...string[]]) }),
      sources: ['player', 'ai', 'dev'],
      handle: (slice, e, ctx) => {
        const id = String(e['abilityId']);
        const p = SUPPRESSION_POWERS[id]!;
        if (slice.death) return { reject: 'the character is dead' };
        if (slice.suppression.some((a) => a.abilityId === id)) return { reject: `${p.name} is already active` };
        if (selectPath(ctx.state) === 'career') return { reject: `${p.name} is a Force power` };
        if (p.paths && !p.paths.includes(selectPath(ctx.state))) return { reject: `${p.name} is a Sith's power` };
        const level = p.skill ? selectLevelExact(ctx.state, p.skill) : 0;
        if (p.skill && level < Math.max(p.minLevel, 1e-9)) return { reject: `${p.name} needs ${SKILL_BY_ID.get(p.skill)?.name ?? p.skill} ${p.minLevel > 1 ? `${p.minLevel} or more` : 'training'}` };
        const now = ctx.state.clock.now.day * 86_400 + ctx.state.clock.now.second;
        const share = p.skill ? Math.min(p.max, level / p.per) : p.max;
        return { slice: { ...slice, suppression: [...slice.suppression, { abilityId: id, sinceAbs: now, minutes: 0 }] }, notes: [`${p.name}: wound penalties eased by ${Math.round(share * 100)}%`] };
      },
    },
    /** Pain suppression ended: by the player, or by the code (the Force meter spent, no wound left). Battlemind and Force Valor crash (Q41). */
    suppressionEnded: {
      schema: z.object({ type: z.literal('suppressionEnded'), abilityId: z.string(), why: z.string().max(80).optional() }),
      sources: ['player', 'ai', 'engine', 'dev'],
      handle: (slice, e) => {
        const id = String(e['abilityId']);
        const p = SUPPRESSION_POWERS[id];
        if (!p || !slice.suppression.some((a) => a.abilityId === id)) return { reject: `${p?.name ?? id} is not active` };
        const crash = p.crash ? suppressionCrashMental(slice.wounds as Wound[]) : 0;
        const meters = crash > 0 ? { ...slice.meters, m: slice.meters.m + crash } : slice.meters;
        return { slice: { ...slice, meters, suppression: slice.suppression.filter((a) => a.abilityId !== id) }, notes: [`${p.name} ends${e['why'] ? ` (${String(e['why'])})` : ''}${crash > 0 ? `: the pain returns at once (+${crash} mental load)` : ''}`] };
      },
    },
    /** Engine: a training session worked a part a wound penalizes (health §7; opt-2 E2): those wounds are marked for the day. */
    injuredPartTrained: {
      schema: z.object({ type: z.literal('injuredPartTrained'), skills: z.array(z.string()).min(1) }),
      sources: ['engine'],
      handle: (slice, e, ctx) => {
        const skills = e['skills'] as string[];
        const day = ctx.state.clock.now.day;
        const hit = (w: Wound): boolean => !w.severed && skills.some((k) => locationPenalty([w], k) > 0);
        if (!(slice.wounds as Wound[]).some(hit)) return { slice };
        return { slice: { ...slice, wounds: (slice.wounds as Wound[]).map((w) => (hit(w) ? { ...w, trainedDay: day } : w)) as HealthSlice['wounds'] }, notes: ['an injured part was trained: half healing today, and a risk of making it worse'] };
      },
    },
    lastingAdded: {
      schema: z.object({ type: z.literal('lastingAdded'), lasting: lastingSchema }),
      sources: ['engine'],
      handle: (slice, e) => ({ slice: { ...slice, lasting: [...slice.lasting, e['lasting'] as LastingInjury] } }),
    },
  },
  onTimeAdvanced: (slice, step, ctx) => {
    if (slice.death || step.seconds <= 0) return { slice };
    let next = slice;
    const notices: string[] = [];
    const emit: GameEvent[] = [];
    const hours = step.seconds / 3600;
    // Meters recover on rest steps (D-52). Vitality: rest 50% of max per hour, light activity 15%, none in combat;
    // sleep resolves at its end (health §3).
    if (step.occupation === 'rest') next = { ...next, meters: rest(next.meters, hours) };
    // Pain suppression (health §8; opt-2 E1): minutes and Force load accrue; it ends by itself once no wound is left or the
    // Force meter passes its limit (the Battlemind and Valor crash comes with the end).
    if (next.suppression.length) {
      const minutes = step.seconds / 60;
      const load = next.suppression.reduce((a, x) => a + (SUPPRESSION_POWERS[x.abilityId]?.load ?? 0), 0) * minutes;
      next = { ...next, meters: { ...next.meters, f: addFixedLoad(next.meters.f, load) }, suppression: next.suppression.map((x) => ({ ...x, minutes: (x.minutes ?? 0) + minutes })) };
      const cap = selectFatigue(ctx.state).capacity.f;
      const why = !next.wounds.length ? 'no wound left to suppress' : cap > 0 && !forceWithin(next.meters.f, cap, SUPPRESSION_FORCE_LIMIT) ? 'the Force meter is spent' : null;
      if (why) for (const x of next.suppression) if (SUPPRESSION_POWERS[x.abilityId]!.load > 0 || why.startsWith('no wound')) emit.push({ type: 'suppressionEnded', abilityId: x.abilityId, why });
    }
    if (next.vitalityLost > 0 && (step.occupation === 'rest' || step.occupation === 'activity')) {
      const max = selectMaxVitality(ctx.state);
      const rate = step.occupation === 'rest' ? VITALITY_RECOVERY.restPerHour : VITALITY_RECOVERY.lightPerHour;
      next = { ...next, vitalityLost: Math.max(0, next.vitalityLost - rate * max * hours) };
    }
    // The dying timer (health §6): expiry sets Dead.
    if (next.dying && step.toAbs >= next.dying.untilAbs && isDying(next.wounds as Wound[])) {
      next = { ...next, death: { atAbs: next.dying.untilAbs, cause: 'died of their wounds (the dying timer ran out)' }, dying: null };
      notices.push('The character has died of their wounds.');
      emit.push({ type: 'characterDiedNotice', cause: 'the dying timer ran out' });
      return { slice: next, notices, emit, interrupt: 'death' };
    }
    if (next.care && step.toAbs >= next.care.untilAbs) next = { ...next, care: null };
    if (!step.endsDay) return { slice: next, ...(emit.length ? { emit } : {}), ...(notices.length ? { notices } : {}) };
    // Day by day (health §7; medicine.md §3, §5, D-511): first the untreated risks and toxins, then healing progress at the
    // day's multiplier; a healed severe-or-worse wound takes its treatment roll (or health §7's baseline when it had no care).
    const day = Math.floor(step.toAbs / 86_400);
    const medical = slice.care !== null;
    const mult = healMultiplier({ care: medical ? 'medical' : 'none' });
    // Infection needs neglect (m9-playtest7 item 5: a wound infected at the Devaron fleet base): where care is at hand the wounds are
    // dressed before the day's risks, so only a wound left untreated in the field, captive or alone carries them.
    const helper = careAtHand(ctx.state);
    if (helper && (next.wounds as Wound[]).some((w) => !w.treated && !(w.severity === 'mortal' && !w.stabilized))) {
      next = { ...next, wounds: (next.wounds as Wound[]).map((w) => (w.treated || (w.severity === 'mortal' && !w.stabilized) ? w : markCare(w, 'field', undefined))) };
      notices.push(`Your wounds are dressed (${helper}).`);
    }
    const risk0 = riskDay(next, selectSpeciesId(ctx.state), day, selectMaxVitality(ctx.state), ctx.state.meta.rngState);
    // Training the injured part (health §7; opt-2 E2): the day it was trained it heals at half the rate (HEAL_MULT.trainingInjured)
    // and may get worse (TRAIN_INJURED_WORSEN_CHANCE): one band up, its healing kept as a share.
    const trainedYesterday = (w: Wound): boolean => w.trainedDay === day - 1;
    const worse = worsenTrained(risk0.slice, trainedYesterday, risk0.rng);
    const risk = { ...risk0, slice: worse.slice, rng: worse.rng, rolled: risk0.rolled || worse.rolled, notices: [...risk0.notices, ...worse.notices] };
    const halfMult = healMultiplier({ care: medical ? 'medical' : 'none', trainingInjured: true });
    const healed = healAll(risk.slice, ctx.state, (w) => progressHealing(w, 1, trainedYesterday(w) ? halfMult : mult), risk.rng, day);
    next = healed.slice;
    notices.push(...risk.notices, ...healed.notices);
    const rolled = risk.rolled || healed.rolled;
    return { slice: next, ...(notices.length ? { notices } : {}), ...(emit.length ? { emit } : {}), ...(rolled ? { rng: healed.rng } : {}) };
  },
  selectors: { meters: selectMeters, fatigue: selectFatigue, vitality: selectVitality, status: selectStatusLabel },
};
