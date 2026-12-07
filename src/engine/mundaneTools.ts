// A soldier's tools against a Force user (m9-overnight part 4; data/mundane.config AREA_ATTACK, GAMBIT, RANGE_HOLD, BESKAR): area weapons no
// lightsaber deflects, and the point-blank gambit. Holding range and beskar are read in engine/duel.ts; re-gripping in engine/npcForce.ts.
// Pure: the dice continue the duel's stream.
import { CIRCUMSTANCE, EXCHANGE_SECONDS } from '../data/combat.config';
import { AREA_ATTACK, AREA_TEXT, GAMBIT, NPC_TOOLS, SINGLE_USE_MEANS, WHIPCORD, type AreaMeans, type InterruptMeans } from '../data/mundane.config';
import { whipcordAttack, whipcordReady } from './mandoKit';
import { FORCE_USER_MIN_LEVEL } from '../data/forceResistance.config';
import { harmByForce, type ForceActionRecord } from './combatForce';
import { hazardDamage } from './damage';
import { currentTarget, fighterAgility, fighterEffectiveLevel, settleEnd, windedText, woundHitText, type DuelState, type ExchangeRecord, type Fighter } from './duel';
import { hazardPower, shieldIncoming } from './forceDefense';
import { basicRoll, rollLine, type BasicRoll } from './rolls';
import { nextFloat, nextInt } from './rng';
import { SEVERITIES } from '../data/health.config';

const withFighter = (s: DuelState, f: Fighter): DuelState => (f.id === s.a.id ? { ...s, a: f } : { ...s, opponents: s.opponents.map((o) => (o.id === f.id ? f : o)) });
const isForceUser = (f: Fighter): boolean => (f.forceResistance ?? 0) > 0 || !!f.npcForce || f.forceSense >= FORCE_USER_MIN_LEVEL;
const harmText = (d: NonNullable<ForceActionRecord['damage']>): string => (d.severity ? woundHitText(d.severity, d.part, d.vitalityLost) : windedText(d.vitalityLost ?? 0));

/** What the fighter can throw or fire now: its carried area means with any left, in reach of the band given. */
export function areaMeansReady(f: Fighter, band: string | undefined): AreaMeans[] {
  const kit = f.interrupts;
  if (!kit) return [];
  return (kit.means as readonly InterruptMeans[]).filter((m): m is AreaMeans => m in AREA_ATTACK.bonus).filter((m) => usesLeft(f, m) > 0).filter((m) => band === undefined || AREA_ATTACK.reach[m].includes(band));
}

/** Uses left of an area weapon: single-use charges as carried; rockets and flamethrower fuel by AREA_ATTACK.uses until spent. */
function usesLeft(f: Fighter, m: AreaMeans): number {
  const left = f.interrupts?.left?.[m];
  if (SINGLE_USE_MEANS.includes(m)) return left ?? 0;
  const cap = AREA_ATTACK.uses[m];
  return cap === undefined ? Infinity : (left ?? cap);
}

const spend = (f: Fighter, m: AreaMeans): Fighter => {
  const n = usesLeft(f, m);
  return f.interrupts && Number.isFinite(n) ? { ...f, interrupts: { ...f.interrupts, left: { ...f.interrupts.left, [m]: Math.max(0, n - 1) } } } : f;
};

/** The result of one area attack (for the record's tallies and the report). */
export interface AreaOutcome {
  means: AreaMeans;
  /** hit, clear (the target got clear), barrier (held by a barrier), pushedBack (the blast landed on the thrower's side), torn (a barrier torn: half). */
  result: 'hit' | 'clear' | 'barrier' | 'pushedBack' | 'torn';
}

/**
 * One area attack (brief 2a): the player's ('A', at the target) or an opponent's ('B', at the player). The defender's answer in order: a
 * barrier by reflex (or one held), a rare Push of a thrown charge back, else getting clear (Agility). No lightsaber deflects it.
 */
export function areaAttack(s0: DuelState, by: 'A' | 'B', means: AreaMeans, day: number, attackerId?: string): { s: DuelState; outcome: AreaOutcome } {
  let rng = s0.rng;
  const target = by === 'A' ? currentTarget(s0) : s0.a;
  const attacker0 = by === 'A' ? s0.a : s0.opponents.find((o) => o.id === attackerId) ?? currentTarget(s0);
  if (!target || !attacker0) return { s: s0, outcome: { means, result: 'clear' } };
  let attacker = spend(attacker0, means);
  let victim = target;
  const lvl = fighterEffectiveLevel(attacker);
  const [atk, rAtk] = basicRoll(rng, lvl, [{ source: AREA_TEXT[means], value: AREA_ATTACK.bonus[means] }], [{ source: 'fighting level', value: lvl / 10 }]);
  rng = rAtk;
  const notes: string[] = [];
  let result: AreaOutcome['result'] = 'hit';
  let factor = 1;
  let defRoll: BasicRoll | null = null;
  const threat = 'explosion' as const;
  // 1. A barrier, by reflex or held (the usual rules). The blast meets it with its own size, as a hazard does (hazardPower; the area
  // harm factor included), not the thrower's skill (m9-overnight-followup 3b: the first build put a thrower's fighting level on it).
  if (victim.defense) {
    const blastPower = hazardPower(AREA_ATTACK.hazard[means], AREA_ATTACK.severity[means]) * AREA_ATTACK.harm;
    const sh = shieldIncoming(victim, rng, { side: by === 'A' ? 'B' : 'A', fighterId: victim.id, threat, power: blastPower, label: AREA_TEXT[means], surprised: false, precogFired: false, actingWithForce: false, exchange: s0.exchange });
    rng = sh.rng;
    victim = sh.f;
    if (sh.event) notes.push(sh.event.line);
    if (sh.outcome === 'held') result = 'barrier';
    else if (sh.outcome === 'tornThrough') {
      result = 'torn';
      factor = 0.5;
    }
  }
  // 2. A thrown charge Pushed back, rarely (a Push user, a Push roll against the throw at a penalty).
  const push = victim.npcForce?.powers.push?.level ?? victim.defense?.push ?? 0;
  if (result === 'hit' && push > 0 && SINGLE_USE_MEANS.includes(means)) {
    let u: number;
    [u, rng] = nextFloat(rng);
    if (u < AREA_ATTACK.pushBack.chance) {
      [defRoll, rng] = basicRoll(rng, push, [{ source: 'Pushing a thrown charge back', value: AREA_ATTACK.pushBack.penalty }], [{ source: 'Force Push', value: push / 10 }]);
      if (defRoll.total > atk.total && defRoll.natural !== 'nat1') result = 'pushedBack';
    }
  }
  // 3. Getting clear (Agility), for anyone the charge has not been settled for.
  if (result === 'hit' && defRoll === null && victim.vitality > 0) {
    const ag = fighterAgility(victim);
    [defRoll, rng] = basicRoll(rng, ag, [], [{ source: 'Agility', value: ag / 10 }]);
    if (defRoll.total > atk.total) result = 'clear';
  }
  let damage: NonNullable<ForceActionRecord['damage']> | null = null;
  const harmWho = result === 'pushedBack' ? 'attacker' : result === 'hit' || result === 'torn' ? 'victim' : null;
  if (harmWho) {
    const h0 = hazardDamage(AREA_ATTACK.hazard[means], AREA_ATTACK.severity[means]);
    const who = harmWho === 'attacker' ? attacker : victim;
    const h = harmByForce(who, h0.D * factor * AREA_ATTACK.harm, h0.bypass, rng, day, means);
    rng = h.rng;
    damage = h.damage;
    if (harmWho === 'attacker') attacker = h.f;
    else victim = h.f;
  }
  const verb: Readonly<Record<AreaOutcome['result'], string>> = {
    hit: `hits ${victim.name}`,
    torn: `tears through ${victim.name}'s barrier at half force`,
    barrier: `is held by ${victim.name}'s barrier`,
    clear: `misses: ${victim.name} gets clear`,
    pushedBack: `is Pushed back by ${victim.name}: the blast lands on ${attacker.name}'s side`,
  };
  notes.unshift(`${attacker.name}'s ${AREA_TEXT[means]} (no lightsaber deflects it) ${verb[result]}${damage ? `: ${harmText(damage)}` : ''} (${rollLine(atk)}${defRoll ? ` vs ${rollLine(defRoll)}` : ''})`);
  const [secs, r2] = nextInt(rng, EXCHANGE_SECONDS.min, EXCHANGE_SECONDS.max);
  rng = r2;
  const dir = by === 'A' ? 1 : -1;
  const gain = result === 'hit' || result === 'torn' ? dir * AREA_ATTACK.advantage : result === 'pushedBack' ? -dir * AREA_ATTACK.advantage : 0;
  const advAfter = Math.max(-5, Math.min(5, s0.advantage + gain));
  const hitWho = harmWho === 'victim' ? victim : harmWho === 'attacker' ? attacker : null;
  const rec: ExchangeRecord = {
    n: s0.exchange + 1,
    kind: 'strike',
    targetId: by === 'A' ? victim.id : attacker.id,
    rollA: by === 'A' ? atk : defRoll,
    rollB: by === 'A' ? defRoll : atk,
    margin: atk.total - (defRoll?.total ?? 0),
    advBefore: s0.advantage,
    advAfter,
    striker: by,
    hit: damage && hitWho ? { by: harmWho === 'victim' ? by : by === 'A' ? 'B' : 'A', quality: 'solid', D: damage.D, part: damage.part as never, W: damage.W, severity: damage.severity as never, vitalityLost: damage.vitalityLost ?? 0, severed: false, avoided: false } : null,
    maneuver: null,
    effA: by === 'A' ? lvl : fighterEffectiveLevel(victim),
    effB: by === 'A' ? fighterEffectiveLevel(victim) : lvl,
    seconds: secs,
    notes,
    surprise: false,
    area: { means, result },
  };
  let s: DuelState = withFighter(withFighter({ ...s0, rng }, attacker), victim);
  s = { ...s, advantage: advAfter, exchange: s0.exchange + 1, seconds: s0.seconds + secs, log: [...s0.log, rec], spentNow: null };
  return { s: settleEnd(s), outcome: { means, result } };
}

/**
 * The point-blank gambit (brief 2d): in blade reach, a non-Force fighter sets off a charge between it and a Force user: the player ('A', at
 * the target) or an NPC ('B', at the player; m9-overnight-followup 3). Tactics against the Force user's fighting level; a success: both take
 * a heavy blast, the one who set it off at least as badly hurt; a failure: knocked aside, an opening for the Force user.
 */
export function pointBlankGambit(s0: DuelState, day: number, by: 'A' | 'B' = 'A', attackerId?: string): { s: DuelState; ok: boolean } {
  const self0 = by === 'A' ? s0.a : (s0.opponents.find((o) => o.id === attackerId) ?? currentTarget(s0));
  const foe0 = by === 'A' ? currentTarget(s0) : s0.a;
  const band = by === 'A' ? foe0?.band : self0?.band;
  const charge = self0 ? areaMeansReady(self0, 'engaged').find((m) => SINGLE_USE_MEANS.includes(m)) : undefined;
  if (!foe0 || !self0 || !charge || (band !== undefined && band !== 'engaged')) return { s: s0, ok: false };
  let rng = s0.rng;
  const tactics = self0.tactics ?? 0;
  const lvl = fighterEffectiveLevel(foe0);
  const [a, rA] = basicRoll(rng, tactics, [], [{ source: 'Tactics', value: tactics / 10 }]);
  const [d, rD] = basicRoll(rA, lvl, [], [{ source: `${foe0.name}'s fighting level`, value: lvl / 10 }]);
  rng = rD;
  const ok = a.total >= d.total && a.natural !== 'nat1';
  let self = spend(self0, charge);
  let foe = foe0;
  const notes: string[] = [];
  const dir = by === 'A' ? 1 : -1;
  let advAfter = s0.advantage;
  if (ok) {
    const h0 = hazardDamage('explosion', GAMBIT.severity);
    const hf = harmByForce(foe, h0.D, h0.bypass, rng, day, 'gambit');
    rng = hf.rng;
    foe = hf.f;
    let hp = harmByForce(self, h0.D, h0.bypass, rng, day, 'gambit');
    rng = hp.rng;
    // The one who set it off is hurt at least as badly as the Force user.
    const sevF = SEVERITIES.indexOf((hf.damage.severity ?? 'minor') as (typeof SEVERITIES)[number]);
    const sevP = SEVERITIES.indexOf((hp.damage.severity ?? 'minor') as (typeof SEVERITIES)[number]);
    if (hf.damage.severity && (!hp.damage.severity || sevP < sevF)) {
      hp = harmByForce(self, h0.D * 1.5, Math.min(1, h0.bypass * 1.5), rng, day, 'gambit', hp.damage.part as never);
      rng = hp.rng;
    }
    self = hp.f;
    notes.push(`point-blank gambit: ${self.name} sets off a ${AREA_TEXT[charge]} between them: ${foe.name} takes ${harmText(hf.damage)}; ${self.name} takes ${harmText(hp.damage)} (${rollLine(a)} vs ${rollLine(d)})`);
  } else {
    advAfter = Math.max(-5, Math.min(5, s0.advantage - dir * CIRCUMSTANCE.openingAdvantage));
    notes.push(`point-blank gambit: ${foe.name} knocks the ${AREA_TEXT[charge]} aside before it goes off: an opening (${rollLine(a)} vs ${rollLine(d)})`);
  }
  const [secs, r2] = nextInt(rng, EXCHANGE_SECONDS.min, EXCHANGE_SECONDS.max);
  rng = r2;
  const rec: ExchangeRecord = {
    n: s0.exchange + 1,
    kind: 'buildUp',
    targetId: by === 'A' ? foe.id : self.id,
    rollA: by === 'A' ? a : d,
    rollB: by === 'A' ? d : a,
    margin: dir * (a.total - d.total),
    advBefore: s0.advantage,
    advAfter,
    striker: null,
    hit: null,
    maneuver: null,
    effA: by === 'A' ? tactics : lvl,
    effB: by === 'A' ? lvl : tactics,
    seconds: secs,
    notes,
    surprise: false,
    gambit: { ok, ...(by === 'B' ? { by: 'B' as const } : {}) },
  };
  let s: DuelState = withFighter(withFighter({ ...s0, rng }, self), foe);
  s = { ...s, advantage: advAfter, exchange: s0.exchange + 1, seconds: s0.seconds + secs, log: [...s0.log, rec], spentNow: null };
  return { s: settleEnd(s), ok };
}

/**
 * A non-Force NPC's tools against a Force-user player (m9-overnight-followup 3; NPC_TOOLS): before the exchange's blows, the foe in reach
 * sets off the point-blank gambit when badly hurt in blade reach with a charge and the Tactics for it, else throws or fires an area weapon
 * that reaches the player at NPC_TOOLS.areaChance. The tool is the exchange (as the player's own). `used` false: none this exchange (the
 * state carries the dice drawn for the choice); null when it has none to use.
 */
export function npcToolTurn(s0: DuelState, day: number, foeId: string): { s: DuelState; used: boolean } | null {
  const foe = s0.opponents.find((o) => o.id === foeId);
  if (!foe || foe.out || foe.knockedDown || foe.engagedElsewhere || s0.a.out || s0.hold) return null;
  if (!outsideForce(foe) || outsideForce(s0.a)) return null;
  // The whipcord first (m9-mandalorian-kit 4): at a Force user in its reach, not already bound, nor behind a raised shield; it kills no one,
  // so a capture uses it too.
  let rng0 = s0.rng;
  // With an ally still standing it keeps fire on the Force user, as with the area weapons (WHIPCORD.groupChance).
  const allyUp = s0.opponents.some((o) => o.id !== foe.id && !o.out && !o.engagedElsewhere);
  if (whipcordReady(foe, foe.band) && !s0.a.bound && !s0.a.defense?.shield) {
    let w: number;
    [w, rng0] = nextFloat(rng0);
    if (w < (allyUp ? WHIPCORD.groupChance : WHIPCORD.chance)) return { s: whipcordAttack({ ...s0, rng: rng0 }, 'B', foe.id).s, used: true };
  }
  const s1: DuelState = rng0 === s0.rng ? s0 : { ...s0, rng: rng0 };
  if (!foe.interrupts) return s1 === s0 ? null : { s: s1, used: false };
  // Sent to take the player alive (D-262) or to disarm: no blast or charge that would kill them.
  if (foe.intent === 'capture' || foe.intent === 'disarm') return s1 === s0 ? null : { s: s1, used: false };
  const inReach = foe.band === undefined || foe.band === 'engaged';
  const hurt = foe.vitality <= NPC_TOOLS.gambitHurt * foe.maxVitality;
  if (inReach && hurt && (foe.tactics ?? 0) >= NPC_TOOLS.gambitTacticsFrom && areaMeansReady(foe, 'engaged').some((m) => SINGLE_USE_MEANS.includes(m))) {
    return { s: pointBlankGambit(s1, day, 'B', foe.id).s, used: true };
  }
  const ready = areaMeansReady(foe, foe.band);
  if (!ready.length) return s1 === s0 ? null : { s: s1, used: false };
  // No blast into a barrier the player holds up (m9-overnight-followup 3): the charge is kept for when it is down; the blaster wears it.
  if (NPC_TOOLS.holdForShield && s0.a.defense?.shield) return { s: s1, used: false };
  const [u, rng] = nextFloat(s1.rng);
  // With an ally still standing the soldier keeps fire on the Force user and uses its charges less often (m9-overnight-followup 3).
  const withAlly = s0.opponents.some((o) => o.id !== foe.id && !o.out && !o.engagedElsewhere);
  if (u >= (withAlly ? NPC_TOOLS.groupAreaChance : NPC_TOOLS.areaChance)) return { s: { ...s1, rng }, used: false };
  const means = NPC_TOOLS.order.find((m) => ready.includes(m)) ?? ready[0]!;
  return { s: areaAttack({ ...s1, rng }, 'B', means, day, foe.id).s, used: true };
}

/** Whether a fighter is outside the Force (holding range and the area weapons' value read it). */
export const outsideForce = (f: Fighter): boolean => !isForceUser(f);
