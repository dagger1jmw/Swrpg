// Sith against non-Force fighters (m9-sith-vs-mundane, Jared, 6 Dec 2026): what each fighter brings to break a Force user's hold (carried
// area weapons, a jetpack), the partner beside the player, and the scene constraint (the casket rule) from a mission's stage or the
// narrator's words, validated here. Pure; reads other features only through their selectors. The rules are engine/forceHold.ts.
import {
  VIBROBLADE,
  WHIPCORD,
  JETPACK_BY_ARCHETYPE,
  JETPACK_BY_MINION_KIND,
  JETPACK_ITEM,
  MEANS_BY_ARCHETYPE,
  MEANS_BY_ITEM,
  MEANS_BY_MINION_KIND,
  MISSION_CONSTRAINTS,
  KIT_COUNTS,
  SINGLE_USE_COUNT,
  SINGLE_USE_MEANS,
  type InterruptMeans,
} from '../../data/mundane.config';
import { constraintKindFromWords, jetpackModel, jetpackOf, type InterruptKit, type Jetpack, type Partner, type SceneConstraint } from '../../engine/forceHold';
import type { Fighter } from '../../engine/duel';
import { mandalorianKinetic } from '../../data/weapons';
import { nextFloat, seedRng } from '../../engine/rng';
import type { GameState } from '../../state/gameState';
import { selectUsableItems } from '../possessions/selectors';

/** A kit from a list of means: single-use ones counted (SINGLE_USE_COUNT each, or the count given). */
function kitOf(means: readonly InterruptMeans[], counts: Partial<Record<InterruptMeans, number>> = {}): InterruptKit | undefined {
  if (!means.length) return undefined;
  const left: Partial<Record<InterruptMeans, number>> = {};
  for (const m of means) if (SINGLE_USE_MEANS.includes(m)) left[m] = counts[m] ?? SINGLE_USE_COUNT;
  // A kit's own count for the rest (a Mandalorian's one rocket: m9-overnight-followup 3); else AREA_ATTACK.uses.
  for (const m of means) if (!SINGLE_USE_MEANS.includes(m) && counts[m] !== undefined) left[m] = counts[m]!;
  return { means: [...new Set(means)], ...(Object.keys(left).length ? { left } : {}) };
}

/**
 * The Mandalorian kit beyond the area weapons (m9-mandalorian-kit 2-5, D-738): the doctrine, a vibroblade (a vibrosword at
 * VIBROBLADE.swordShare; an elite's beskar or cortosis at eliteResistantShare), beskar gauntlets and vambraces for an elite, a whipcord (one
 * use, an elite two), and a slugthrower alongside the blaster (KINETIC_CARRY). `u`: four uniform draws (sword, material, kinetic share,
 * kinetic kind). `melee`: the blade's level (the fighter's Melee).
 */
export type MandoKit = Pick<Fighter, 'doctrine' | 'blade' | 'bladeGuard' | 'whipcord' | 'kinetic'>;
export function mandalorianKit(elite: boolean, melee: number, u: readonly [number, number, number, number]): MandoKit {
  const sword = u[0] < VIBROBLADE.swordShare;
  const material = elite && u[1] < VIBROBLADE.eliteResistantShare ? (u[1] < VIBROBLADE.eliteResistantShare / 2 ? 'beskar' : 'cortosis') : 'ordinary';
  const kinetic = mandalorianKinetic(elite, u[2], u[3]);
  const name = `${material === 'ordinary' ? '' : `${material} `}${sword ? 'vibrosword' : 'vibroblade'}`;
  return { doctrine: 'mandalorian', blade: { name, material, level: melee }, ...(elite ? { bladeGuard: true } : {}), whipcord: elite ? WHIPCORD.uses.elite : WHIPCORD.uses.regular, ...(kinetic ? { kinetic } : {}) };
}
/** Four uniform draws from a seed (a kit's rolls, so the campaign's dice do not move). */
export function kitDraws(seed: string): [number, number, number, number] {
  let r = seedRng(seed);
  const out: number[] = [];
  for (let i = 0; i < 4; i++) {
    let u: number;
    [u, r] = nextFloat(r);
    out.push(u);
  }
  return out as [number, number, number, number];
}

/** The player's means and jetpack from what they carry (only what is with the character can be used); a Mandalorian's kit (D-738). */
export function playerMundane(s: GameState, melee = 0): { interrupts?: InterruptKit; jetpack?: Jetpack } & Partial<MandoKit> {
  const items = selectUsableItems(s);
  const counts: Partial<Record<InterruptMeans, number>> = {};
  for (const i of items) {
    const m = MEANS_BY_ITEM[i.priceId];
    if (m) counts[m] = (counts[m] ?? 0) + 1;
  }
  const kit = kitOf(Object.keys(counts) as InterruptMeans[], counts);
  const pack = items.find((i) => i.priceId === JETPACK_ITEM);
  // A Mandalorian player is a named Mandalorian (m9-mandalorian-kit 3, 8): the elite's kit, seeded per campaign.
  const mando = s.character.archetype === 'mandalorian' ? mandalorianKit(true, melee, kitDraws(`kit:${s.meta.campaignId}`)) : {};
  return { ...(kit ? { interrupts: kit } : {}), ...(pack ? { jetpack: jetpackOf(jetpackModel(pack.name)) } : {}), ...mando };
}

/** A named NPC's means and jetpack by archetype (a Mandalorian's pack is lit: they fight in the air); a Mandalorian's kit (D-738). */
export function npcMundane(archetype: string, x: { melee?: number; elite?: boolean; seed?: string } = {}): { interrupts?: InterruptKit; jetpack?: Jetpack } & Partial<MandoKit> {
  const kit = kitOf(MEANS_BY_ARCHETYPE[archetype] ?? [], KIT_COUNTS[archetype]);
  const model = JETPACK_BY_ARCHETYPE[archetype];
  const mando = archetype === 'mandalorian' ? mandalorianKit(x.elite === true, x.melee ?? 0, kitDraws(`kit:${x.seed ?? archetype}`)) : {};
  return { ...(kit ? { interrupts: kit } : {}), ...(model ? { jetpack: jetpackOf(model, true) } : {}), ...mando };
}

/** A minion's means and jetpack by kind; a Mandalorian minion's regular kit (D-738). */
export function minionMundane(kind: string, x: { melee?: number; seed?: string } = {}): { interrupts?: InterruptKit; jetpack?: Jetpack } & Partial<MandoKit> {
  const kit = kitOf(MEANS_BY_MINION_KIND[kind] ?? [], KIT_COUNTS[kind]);
  const model = JETPACK_BY_MINION_KIND[kind];
  const mando = kind === 'mandalorian' ? mandalorianKit(false, x.melee ?? 0, kitDraws(`kit:${x.seed ?? kind}`)) : {};
  return { ...(kit ? { interrupts: kit } : {}), ...(model ? { jetpack: jetpackOf(model, true) } : {}), ...mando };
}

/** The partner beside the player (brief 2b): an ally's fighter as it attacks a Force user who holds the player. */
export const partnerOf = (f: Fighter): Partner => ({ name: f.name, level: f.level, weapon: f.weapon, means: f.interrupts?.means ?? [] });

/**
 * The fight's scene constraint (brief 3), or null with the reason. The narrator's words name it (refused unless a named Force user is among
 * the opponents and the words read as cargo, a captive or cover); else a mission stage's own (MISSION_CONSTRAINTS), only with a named Force
 * user among the foes, at its seeded chance. It binds the strongest Force user facing the player.
 */
export function fightConstraint(s: GameState, words: string | null | undefined, opponents: readonly Fighter[], fightId: string): { constraint: SceneConstraint | null; note: string | null } {
  const users = opponents.filter((o) => o.npcForce && !o.minion).sort((a, b) => (b.defense?.forceControl ?? 0) - (a.defense?.forceControl ?? 0));
  const w = words?.trim() ?? '';
  if (w) {
    const kind = constraintKindFromWords(w);
    if (!users.length) return { constraint: null, note: `scene constraint refused ("${w}"): no named Force user among the opponents to bind` };
    if (!kind) return { constraint: null, note: `scene constraint refused ("${w}"): not cargo, a captive or cover` };
    return { constraint: { npcId: users[0]!.id, kind, what: w.slice(0, 80), source: 'narrator' }, note: `scene constraint: ${users[0]!.name} must protect ${w.slice(0, 80)}` };
  }
  const m = s.duty.status === 'mission' ? s.duty.mission : null;
  const stage = m?.stages[m.current];
  const rule = m && stage ? MISSION_CONSTRAINTS[`${m.type}:${stage.id}`] : undefined;
  if (!rule || !users.length) return { constraint: null, note: null };
  if (nextFloat(seedRng(`constraint:${s.meta.campaignId}:${fightId}`))[0] >= rule.chance) return { constraint: null, note: null };
  return { constraint: { npcId: users[0]!.id, kind: rule.kind, what: rule.what, source: 'mission' }, note: `scene constraint (the mission): ${users[0]!.name} must protect ${rule.what}` };
}
