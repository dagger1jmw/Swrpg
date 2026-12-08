// Padawans on their own (Jared, 7 Dec 2026; m9-padawan-solo part 1, D-739; spec/missions.md section 7b). Pure (Golden Rule 2): the
// master's trust (maturity, the record of logged work, the master's temperament; never the player's words), the ability test, and
// which of the three ways a Padawan works without the master applies now: a delegated role on the master's mission, a true solo
// mission (18 and over), a detachment to another Jedi. The player may ask for each; a refusal says why.
import { ABILITY, DELEGABLE_STAGES, DELEGATE, DETACH, FAILURE, MASTER_TEMPERAMENT, REQUEST, ROLE, SOLO, SOLO_AGES, TEMPERAMENT_EFFECT, TRUST, TRUST_BARS } from '../../data/padawanSolo.config';
import { APPROACHES, FORCE_APPROACHES, MISSION_TYPES, type ApproachId } from '../../data/missions.config';
import { FORM_IDS } from '../../data/skills';
import type { GameState } from '../../state/gameState';
import { selectTrainingAge } from '../character/selectors';
import { selectNpc } from '../npcs/selectors';
import { selectLevelExact, selectPerformance } from '../progression/selectors';
import { selectNpcTraitIds } from '../traits/selectors';
import { emptyPadawanWork, masterApartOn, type Mission, type MissionStage, type PadawanWork } from './duty';
import { selectMissionMaster, selectSideWar } from './missions';
import { gridDistance } from '../../engine/travel';
import { PLANETS } from '../../data/galaxyMap';

const isSith = (s: GameState): boolean => s.character.path === 'sith';
const forceUser = (s: GameState): boolean => s.character.path === 'jedi' || s.character.path === 'sith' || s.character.path === 'outsider';
const round1 = (x: number): number => Math.round(x * 10) / 10;

/** The Padawan's record (absent: none yet). */
export const selectPadawanWork = (s: GameState): PadawanWork => s.duty.padawanWork ?? emptyPadawanWork();

/** The master is apart from the Padawan now (a delegated role, a solo mission, a detachment; until called in). */
export const selectMasterApart = (s: GameState): boolean => s.duty?.status === 'mission' && masterApartOn(s.duty.mission);

/** The master's temperament from their traits: -1 protective .. +1 hands-off (MASTER_TEMPERAMENT). */
export const masterTemperament = (s: GameState, masterId: string): number => temperamentOf(selectNpcTraitIds(s, masterId));

/** A temperament from trait ids: the sum of MASTER_TEMPERAMENT, held to -1..1. */
export function temperamentOf(traitIds: readonly string[]): number {
  return Math.max(-1, Math.min(1, traitIds.reduce((a, id) => a + (MASTER_TEMPERAMENT[id] ?? 0), 0)));
}

export interface Trust {
  masterId: string;
  master: string;
  /** 0-100. */
  value: number;
  temperament: number;
  maturity: number;
  credit: number;
  debit: number;
  bars: { delegate: number; solo: number; lend: number };
}

/** The record's credit and debit (TRUST.record; a Sith apprentice's assisted work is worth TRUST.sithAssisted). */
function recordTerms(w: PadawanWork, sith: boolean): { credit: number; debit: number } {
  let credit = 0;
  let debit = 0;
  for (const k of ['role', 'solo', 'detached'] as const) {
    const r = TRUST.record[k];
    credit += w[k].alone * r.alone + w[k].assisted * (sith ? TRUST.sithAssisted : r.assisted);
    debit += w[k].failed * r.failed;
  }
  debit += w.captures * TRUST.capture + w.serious * TRUST.serious;
  return { credit: Math.min(TRUST.creditCap, credit), debit };
}

/**
 * The master's trust in the Padawan (code-owned; never the player's words): base + (1 + rate x temperament) x (maturity + credit) +
 * debit, held to 0-100. Maturity: years past 18 (by the species' training age) plus Willpower, none before 18. The temperament also
 * moves the bars (a protective master's sit higher); a Sith master's are lower. Null without a living master.
 */
export function selectTrust(s: GameState): Trust | null {
  const masterId = s.ranks.masterId;
  if (!masterId || (s.ranks.rank !== 'padawan' && s.ranks.rank !== 'apprentice')) return null;
  const n = selectNpc(s, masterId);
  if (!n || n.status === 'deceased') return null;
  const age = selectTrainingAge(s);
  const maturity = age < SOLO_AGES.maturityFrom ? 0 : Math.min(TRUST.maturityCap, TRUST.maturityPerYear * (age - SOLO_AGES.maturityFrom)) + TRUST.willpowerShare * selectLevelExact(s, 'willpower');
  const temperament = masterTemperament(s, masterId);
  const { credit, debit } = recordTerms(selectPadawanWork(s), isSith(s));
  const value = Math.max(0, Math.min(100, TRUST.base + (1 + TEMPERAMENT_EFFECT.rate * temperament) * (maturity + credit) + debit));
  const shift = -TEMPERAMENT_EFFECT.barShift * temperament - (isSith(s) ? TRUST_BARS.sithOffset : 0);
  return { masterId, master: n.name, value: round1(value), temperament, maturity: round1(maturity), credit: round1(credit), debit: round1(debit), bars: { delegate: TRUST_BARS.delegate + shift, solo: TRUST_BARS.solo + shift, lend: TRUST_BARS.lend + shift } };
}

/** The trust in plain words, for the Rank card ("Master Oor trusts you with work of your own" / "keeps you close for now"). */
export function selectTrustWords(s: GameState): string | null {
  const t = selectTrust(s);
  if (!t) return null;
  const temper = t.temperament <= -0.3 ? ' (a protective master)' : t.temperament >= 0.3 ? ' (a master who lets go readily)' : '';
  const words = t.value >= t.bars.solo ? 'trusts you with missions of your own' : t.value >= t.bars.delegate ? 'trusts you with work of your own' : 'keeps you close for now';
  const until = selectPadawanWork(s).noSoloUntil;
  const wait = until !== null && until > s.clock.now.day && t.value >= t.bars.delegate ? `; no work of your own for ${until - s.clock.now.day} more days after a failure` : '';
  return `${t.master} ${words}${temper}${wait}`;
}

/** The Padawan's best form (the combat ability). */
const bestForm = (s: GameState): number => Math.max(0, ...FORM_IDS.filter((f) => f !== 'jarKai').map((f) => selectPerformance(s, f)));

/** A fight stage's combat need: the bar by the foes' grade. */
const combatBar = (st: MissionStage): number => ABILITY.combatBar[st.foes?.grade ?? 2] ?? 25;

/**
 * The ability test for one stage: a check's best fitting approach against its rating, a fight's best form against the foes' bar. The
 * margin is the ability over the need; `required` the margin the kind of work asks.
 */
export function stageAbility(s: GameState, st: MissionStage, kind: 'delegate' | 'solo', battlefield = false): { margin: number; required: number; ok: boolean; what: string } {
  if (st.kind === 'fight') {
    const required = kind === 'solo' ? ABILITY.fight.solo : battlefield ? ABILITY.fight.battlefield : ABILITY.fight.delegate;
    const margin = round1(bestForm(s) - combatBar(st));
    return { margin, required, ok: margin >= required, what: `your best form ${bestForm(s).toFixed(0)} against foes of grade ${st.foes?.grade ?? 2} (needs ${combatBar(st) + required})` };
  }
  if (st.kind !== 'check') return { margin: 0, required: 0, ok: kind === 'delegate', what: 'not a stage one Jedi can take' };
  const fu = forceUser(s);
  const opts = st.approaches.filter((a) => a in APPROACHES && APPROACHES[a as ApproachId].skill && (fu || !FORCE_APPROACHES.includes(a as ApproachId)));
  const best = Math.max(0, ...opts.map((a) => selectPerformance(s, APPROACHES[a as ApproachId].skill!)));
  const required = kind === 'solo' ? ABILITY.check.solo : ABILITY.check.delegate;
  const margin = round1(best - st.rating);
  return { margin, required, ok: margin >= required, what: `your best approach ${best.toFixed(0)} against its rating ${st.rating} (needs ${st.rating + required})` };
}

/** The delegable kind of work for the mission's current stage, or null (DELEGABLE_STAGES). */
export function delegableWork(m: Mission): string | null {
  const st = m.stages[m.current];
  if (!st || m.phase !== 'onSite' || m.outcome !== null || st.status === 'done' || st.status === 'failed') return null;
  return DELEGABLE_STAGES[m.type]?.[st.id] ?? null;
}

const totalWar = (s: GameState): boolean => selectSideWar(s)?.intensity === 'total';

/**
 * Whether the master may hand the current stage to the Padawan (the age, trust and ability tests; no chance roll): `why` says what
 * holds it back. On the master's own mission only (the master in the party, not a solo or detached mission).
 */
export function delegationTest(s: GameState, m: Mission): { ok: boolean; why: string; what: string | null; trust: Trust | null } {
  const what = delegableWork(m);
  const trust = selectTrust(s);
  if (!trust || m.work || m.party.masterId !== trust.masterId) return { ok: false, why: 'your master is not on this mission', what, trust };
  if (!what) return { ok: false, why: 'this stage needs your master', what, trust };
  const st = m.stages[m.current]!;
  const age = selectTrainingAge(s);
  const battlefield = m.type === 'frontline' && selectSideWar(s) !== null;
  const ab = stageAbility(s, st, 'delegate', battlefield);
  const until = selectPadawanWork(s).noSoloUntil;
  if (until !== null && until > s.clock.now.day) return { ok: false, why: `${trust.master} keeps you close after the last failure (${until - s.clock.now.day} more days)`, what, trust };
  if (age < SOLO_AGES.delegateYoung) return { ok: false, why: `too young (under ${SOLO_AGES.delegateYoung}): a young Padawan serves only at the master's side`, what, trust };
  if (!ab.ok) return { ok: false, why: `not yet able: ${ab.what}`, what, trust };
  if (trust.value < trust.bars.delegate) return { ok: false, why: `${trust.master} keeps you close for now (trust ${trust.value.toFixed(0)} of ${trust.bars.delegate.toFixed(0)})`, what, trust };
  if (age < SOLO_AGES.delegate && !totalWar(s) && !(trust.value >= trust.bars.delegate + TRUST_BARS.youngOver && ab.margin - ab.required >= TRUST_BARS.youngAbility)) {
    return { ok: false, why: `under ${SOLO_AGES.delegate}: only in a total war, or with trust and ability well above the role`, what, trust };
  }
  return { ok: true, why: `${trust.master} trusts you with ${what}`, what, trust };
}

/** The chance the master hands over a role the Padawan qualifies for (DELEGATE). */
export const delegateChance = (t: Trust): number => Math.max(0, Math.min(DELEGATE.max, DELEGATE.from + (t.value - t.bars.delegate) / DELEGATE.per));

/** The age a true solo mission needs: 18 for a Jedi Padawan, about 16 for a Sith apprentice. */
const soloAge = (s: GameState): number => (isSith(s) ? SOLO_AGES.soloSith : SOLO_AGES.solo);

/**
 * A true solo mission (18 and over; a Sith from about 16): all three tests: the master's trust high, the Padawan's skills cover every
 * stage with a margin, the mission needs only one Jedi (SOLO.types). `why` says what holds it back.
 */
export function soloTest(s: GameState, m: Mission | null): { ok: boolean; why: string } {
  const trust = selectTrust(s);
  if (!trust) return { ok: false, why: 'no master' };
  const age = selectTrainingAge(s);
  if (age < soloAge(s)) return { ok: false, why: `a mission of your own comes only from ${soloAge(s)}` };
  const until = selectPadawanWork(s).noSoloUntil;
  if (until !== null && until > s.clock.now.day) return { ok: false, why: `not after the last failure (${until - s.clock.now.day} more days)` };
  if (trust.value < trust.bars.solo) return { ok: false, why: `${trust.master} does not yet trust you with a mission alone (trust ${trust.value.toFixed(0)} of ${trust.bars.solo.toFixed(0)})` };
  if (!m) return { ok: true, why: 'trusted with a mission of your own' };
  if (!SOLO.types.includes(m.type)) return { ok: false, why: `${MISSION_TYPES[m.type]?.name ?? m.type} needs your master` };
  for (const st of m.stages) {
    if (st.kind !== 'check' && st.kind !== 'fight') continue;
    const ab = stageAbility(s, st, 'solo');
    if (!ab.ok) return { ok: false, why: `${st.label}: ${ab.what}` };
  }
  return { ok: true, why: `${trust.master} trusts you with this one alone` };
}

/** The mission types the Padawan could take alone now (for a request: at least one must pass every stage's test). */
export function soloTypesOpen(s: GameState, build: (type: string) => Mission): string[] {
  return SOLO.types.filter((t) => soloTest(s, build(t)).ok);
}

/** Lent to another Jedi (any age): the master agrees unless trust is low. */
export function lendTest(s: GameState): { ok: boolean; why: string } {
  const trust = selectTrust(s);
  if (!trust) return { ok: false, why: 'no master' };
  if (trust.value < trust.bars.lend) return { ok: false, why: `${trust.master} keeps you close for now (trust ${trust.value.toFixed(0)} of ${trust.bars.lend.toFixed(0)})` };
  return { ok: true, why: `${trust.master} agrees` };
}

/** A detachment's chance per assignment (DETACH.chance), when the master agrees. */
export const detachChance = (): number => DETACH.chance;
export const soloChance = (): number => SOLO.chance;

/** A request can be made now (none refused within REQUEST.againDays, none already granted). */
export function requestOpen(s: GameState): boolean {
  const w = selectPadawanWork(s);
  return w.request === null && (w.refusedDay === null || s.clock.now.day - w.refusedDay >= REQUEST.againDays);
}

/**
 * Calling the master in (help in range): on a delegated role after a short delay (ROLE.callHours); on a solo mission only in the base's
 * own system, after the trip between planets (SOLO.sameSystemHours); a detached Padawan's lead is already there. Null hours: no help in
 * range, with why.
 */
export function callInTest(s: GameState): { ok: boolean; hours: number; why: string; master: string } {
  const m = s.duty.mission;
  const master = s.ranks.masterId ? (selectNpc(s, s.ranks.masterId)?.name ?? 'your master') : 'your master';
  if (!m || !masterApartOn(m) || s.duty.status !== 'mission') return { ok: false, hours: 0, why: 'your master is not apart from you', master };
  if (m.work?.kind === 'detached') return { ok: false, hours: 0, why: 'you serve under another Jedi on this mission', master };
  if (m.work?.kind === 'solo') {
    const a = PLANETS.find((p) => p.name.toLowerCase() === (m.base.planet ?? '').toLowerCase());
    const b = PLANETS.find((p) => p.name.toLowerCase() === m.targetWorld.toLowerCase());
    const same = !!a && !!b && (a.name === b.name || gridDistance(a.grid, b.grid) === 0);
    return same ? { ok: true, hours: SOLO.sameSystemHours, why: `${master} comes from ${m.base.name}`, master } : { ok: false, hours: 0, why: `${master} is light-years away at ${m.base.name}`, master };
  }
  return { ok: true, hours: ROLE.callHours, why: `${master} is nearby on the same mission`, master };
}

export type WorkKind = 'role' | 'solo' | 'detached';

/**
 * The record after a piece of work (logged events only): done alone, assisted (the master called in), or failed; a capture and a
 * serious failure on top; a failure starts the months without solo offers (FAILURE).
 */
export function workRecorded(w0: PadawanWork | undefined, kind: WorkKind, outcome: 'alone' | 'assisted' | 'failed', day: number, x: { captured?: boolean; serious?: boolean } = {}): PadawanWork {
  const w = w0 ?? emptyPadawanWork();
  const tally = { ...w[kind], [outcome]: w[kind][outcome] + 1 };
  const serious = x.serious === true || x.captured === true;
  const until = outcome === 'failed' ? Math.max(w.noSoloUntil ?? 0, day + (serious ? FAILURE.seriousDays : FAILURE.days)) : w.noSoloUntil;
  return { ...w, [kind]: tally, captures: w.captures + (x.captured ? 1 : 0), serious: w.serious + (serious ? 1 : 0), noSoloUntil: until };
}

/** The extra standing for work done alone (a solo mission, a delegated role), on top of the mission's own. */
export const aloneStanding = (kind: WorkKind): number => (kind === 'solo' ? SOLO.standingBonus : kind === 'role' ? ROLE.standingBonus : 0);

/** A Padawan's tally in words, for the card: "2 roles alone, 1 with help; 1 solo mission". */
export function workWords(w: PadawanWork): string | null {
  const part = (n: number, one: string, many: string): string | null => (n > 0 ? `${n} ${n === 1 ? one : many}` : null);
  const bits = [
    part(w.role.alone, 'role done alone', 'roles done alone'),
    part(w.role.assisted, 'role with help', 'roles with help'),
    part(w.role.failed, 'role failed', 'roles failed'),
    part(w.solo.alone + w.solo.assisted, 'solo mission', 'solo missions'),
    part(w.solo.failed, 'solo mission failed', 'solo missions failed'),
    part(w.detached.alone + w.detached.assisted + w.detached.failed, 'detachment', 'detachments'),
  ].filter(Boolean);
  return bits.length ? bits.join(', ') : null;
}

/** The master for a Padawan's missions (re-exported for the turn). */
export { selectMissionMaster };
