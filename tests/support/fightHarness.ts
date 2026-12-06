// Scripted fights through the real turn resolver (no AI): a character from creation, a fight begun from combatStarted,
// then beats and typed-style combat actions by a play pattern until the fight ends. For balance measurements (D-158)
// and the combat sweep. Deterministic per seed.
import { TEST_START_DATE } from './dates';
import type { CalendarDate } from '../../src/engine/calendar';
import type { DuelContext, DuelState } from '../../src/engine/duel';
import { BLOCKED, decideNpc, npcForceKit, type NpcForceState, type NpcPower } from '../../src/engine/npcForce';
import { NPC_RELIANCE } from '../../src/data/npcForce.config';
import { SKILLS } from '../../src/data/skills';
import { selectCI, selectLevelExact } from '../../src/features/progression/selectors';
import { bandIndex, forceBandMod } from '../../src/engine/bands';
import { seedRng } from '../../src/engine/rng';
import './precogTrial';
import { createMemoryStorage } from '../../src/persist/storage';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { resolveTurn } from '../../src/turn/resolve';
import { testStartInput, type TestStartRank } from '../../src/turn/testStart';
import type { CombatActionInput } from '../../src/turn/record';

export async function devCharacter(rank: TestStartRank, age: number, startDate: CalendarDate = TEST_START_DATE): Promise<GameState> {
  const input = testStartInput({ name: 'Test', rank, age, startDate, startSecond: DEFAULT_START_SECOND });
  return (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: `h-${rank}-${age}`, branchId: 'b' }, 'h')).state;
}

export type Pattern = (turn: number, duel: DuelState) => Record<string, unknown>;

/**
 * The foe a ranged Force action goes at, as a player would pick it (m9-npc-force A8): the current target when the action reaches it, else
 * the nearest standing foe it does reach; null when it reaches nobody (the pattern then fights on and closes the distance).
 */
export function targetInReach(d: DuelState, kind: string): string | null {
  const standing = d.opponents.filter((o) => !o.out && !o.engagedElsewhere);
  const reaches = (o: DuelState['opponents'][number]): boolean => o.band === undefined || forceBandMod(kind, undefined, o.band) !== null;
  const cur = d.opponents[d.target];
  if (cur && !cur.out && !cur.engagedElsewhere && reaches(cur)) return cur.id;
  const inReach = standing.filter(reaches).sort((a, b) => bandIndex(a.band ?? 'engaged') - bandIndex(b.band ?? 'engaged'));
  return inReach[0]?.id ?? null;
}

/** A Force action aimed at a foe in its reach (A8): the action with its target, or a plain beat when nobody is in reach. */
function aimedForce(d: DuelState, force: Record<string, unknown>): Record<string, unknown> {
  const id = targetInReach(d, String(force['kind']));
  return id ? { action: 'force', force, targetRef: id } : { action: 'continue' };
}

export const PATTERNS: Readonly<Record<string, Pattern>> = {
  balanced: () => ({ action: 'continue' }),
  aggressive: (t) => (t === 0 ? { action: 'posture', stance: 'aggressive' } : { action: 'continue' }),
  /** Strikes, Push and the saber throw (Jared's mixed pattern), recalling a dropped saber first. */
  mixed: (t, d) => {
    if (d.a.saberLost) return { action: 'force', force: { kind: 'recall' } };
    const k = t % 4;
    if (k === 0) return { action: 'sequence', steps: [{ kind: 'strike' }, { kind: 'strike' }, { kind: 'forceAction', action: 'push' }] };
    if (k === 1) return { action: 'force', force: { kind: 'saberThrow' } };
    if (k === 2) return { action: 'force', force: { kind: 'push' } };
    return { action: 'continue' };
  },
  aimed: (t) => (t % 2 === 0 ? { action: 'aim', part: 'torso' } : { action: 'continue' }),
  /**
   * Force every turn until backlash: Push, lightning-free (Jedi), saber throws. Each goes at a foe in its reach, as a player would pick
   * (m9-npc-force A8: m9-distances3 found it throwing at foes at long range, 2,122 dropped throws against Mandalorians).
   */
  heavyForce: (t, d) => (d.a.saberLost ? { action: 'force', force: { kind: 'recall' } } : t % 2 === 0 ? aimedForce(d, { kind: 'push', effort: 'heavy' }) : aimedForce(d, { kind: 'saberThrow', effort: 'heavy' })),
};

/** The heavyForce pattern before A8 (aims at the current target wherever it stands): kept for the before/after measurement only. */
export const HEAVY_FORCE_UNAIMED: Pattern = (t, d) => (d.a.saberLost ? { action: 'force', force: { kind: 'recall' } } : t % 2 === 0 ? { action: 'force', force: { kind: 'push', effort: 'heavy' } } : { action: 'force', force: { kind: 'saberThrow', effort: 'heavy' } });

export interface FightResult {
  outcome: string | null;
  reason: string | null;
  turns: number;
  exchanges: number;
  /** The player's wounds at the end (moderate or worse counts as wounded). */
  wounds: { severity: string; part: string }[];
  finalDuel: DuelState | null;
  rejected: string[];
  notes: string[];
  /** Every exchange record of the fight. */
  log: DuelState['log'];
  /** The game state after the fight. */
  state: GameState;
}

export interface FightSpec {
  minionGroups?: { kind: string; count: number; wantAlive?: boolean }[];
  opponentRefs?: string[];
  stakes?: 'lethal' | 'serious' | 'skirmish' | 'spar';
  terrainTags?: string[];
  /** A scene constraint in the narrator's words (m9-sith-vs-mundane 3). */
  constraint?: string;
  /** Changes to the duel once the fight has begun (m9-sith-vs-mundane: a partner beside the player, a lit jetpack). */
  setup?: (d: DuelState) => DuelState;
}

/** One fight to its end (or maxTurns) with the pattern; `seed` sets the dice. */
export function runFight(base: GameState, spec: FightSpec, pattern: Pattern, seed: string, maxTurns = 400): FightResult {
  let state: GameState = { ...base, meta: { ...base.meta, rngState: seedRng(seed) } };
  state = applyEvents(REGISTRY, state, [{ type: 'combatStarted', opponentRefs: spec.opponentRefs ?? [], minionGroups: spec.minionGroups ?? [], stakes: spec.stakes ?? 'lethal', terrainTags: spec.terrainTags ?? ['flatFloor'], ...(spec.constraint ? { constraint: spec.constraint } : {}) }], { source: 'ai' }).state;
  const rejected: string[] = [];
  const notes: string[] = [];
  // The fight begins on the first turn (deferred start); the first action is a plain beat.
  let r = resolveTurn(REGISTRY, state, null, { beat: { action: 'narrate' } as CombatActionInput });
  state = r.state;
  if (spec.setup && state.combat.active) state = { ...state, combat: { ...state.combat, active: { ...state.combat.active, duel: spec.setup(state.combat.active.duel as DuelState) } } };
  let turns = 0;
  while (state.combat.active && turns < maxTurns) {
    const duel = state.combat.active.duel as DuelState;
    const { targetRef, exchanges, ...payload } = pattern(turns, duel);
    // A pattern's target (A8): set as the player sets one (a setting, no exchange), then the action.
    if (typeof targetRef === 'string' && duel.opponents[duel.target]?.id !== targetRef) state = applyEvents(REGISTRY, state, [{ type: 'targetSet', targetRef }], { source: 'player' }).state;
    // A fixed number of plain exchanges (forceMirror's decision clock, m9-npc-force2 item 3): the dev budget (D-241), else a beat.
    if (typeof exchanges === 'number') {
      const d = applyEvents(REGISTRY, state, [{ type: 'devExchanges', count: exchanges }], { source: 'dev' });
      if (!d.rejected.length) {
        state = d.state;
        turns++;
        continue;
      }
    }
    r = resolveTurn(REGISTRY, state, null, { beat: (typeof exchanges === 'number' ? { action: 'continue' } : payload) as unknown as CombatActionInput });
    rejected.push(...r.draft.rejected.map((x) => x.reason));
    notes.push(...(r.draft.combat?.notes ?? []));
    // A rejected action (an unknown ability, a saber throw without a saber) falls back to a beat so the fight goes on.
    if (r.draft.rejected.length && r.state === state) r = resolveTurn(REGISTRY, state, null, { beat: { action: 'continue' } as CombatActionInput });
    state = r.state;
    turns++;
  }
  const last = state.combat.last;
  const finalDuel = (state.combat.active?.duel ?? last?.duel ?? null) as DuelState | null;
  return {
    outcome: state.combat.active ? null : (last?.outcome ?? null),
    reason: state.combat.active ? 'maxTurns' : (last?.reason ?? null),
    turns,
    exchanges: finalDuel?.exchange ?? 0,
    wounds: (finalDuel?.a.wounds ?? []).map((w) => ({ severity: w.severity, part: w.part })),
    finalDuel,
    rejected,
    notes,
    log: finalDuel?.log ?? [],
    state,
  };
}

export const isWounded = (f: FightResult): boolean => f.wounds.some((w) => w.severity !== 'minor');

/**
 * forceMirror (m9-npc-force2 item 3; measurement only): the player chooses Force actions with the policy NPCs use (engine/npcForce.ts
 * decideNpc), so player and NPC are symmetric. A Jedi player carries the Guardian's reliance; a kit built from the player's own levels,
 * ordinary temperament, never a closer; its own load falls off as an NPC's does. The player's action list has no Heal Self, aura, Speed,
 * leap or Breach: those choices become a plain beat (counted in `mirrorStats`). A reach action goes at a foe in its reach (A8).
 */
export const mirrorStats = { decisions: 0, force: 0, unmapped: 0 };
const MIRROR_CLOCK = 2;
const MIRROR_KIND: Readonly<Partial<Record<NpcPower, string>>> = { push: 'push', pull: 'pull', choke: 'choke', lightning: 'lightning', throw: 'throw', mindTrick: 'mindTrick', saberThrow: 'saberThrow', barrier: 'barrier' };
const MIRROR_CTX = { sparring: null, situations: [], footing: 0, dyingRiskStakes: false } as unknown as DuelContext;
export function forceMirror(base: GameState): Pattern {
  const levels = Object.fromEntries(SKILLS.map((d) => [d.id, selectLevelExact(base, d.id)]));
  const jedi = base.character.path === 'jedi';
  const kit0 = npcForceKit({ levels, archetype: jedi ? 'jediGuardian' : base.character.archetype, path: base.character.path, rank: base.ranks.rank, seed: 'forceMirror', pronoun: 'they', saber: true, ci: selectCI(base, 'forcePush') });
  if (!kit0) return PATTERNS['balanced']!;
  const kit = { ...kit0, temperament: 'ordinary' as const, closer: false, reliance: jedi ? NPC_RELIANCE['jediGuardian']! : kit0.reliance };
  let st: NpcForceState = {};
  let seen = 0;
  return (t, d) => {
    if (t === 0) {
      st = {};
      seen = 0;
    }
    // What the foe stopped since the last turn (the policy's "blocked twice", brief C5).
    for (const r of d.log.slice(seen)) {
      if (r.kind !== 'force' || r.force?.side !== 'A') continue;
      const p = (Object.entries(MIRROR_KIND).find(([, k]) => k === r.force!.kind)?.[0] ?? null) as NpcPower | null;
      if (p && BLOCKED.has(r.force.outcome)) st = { ...st, blocked: { ...(st.blocked ?? {}), [p]: (st.blocked?.[p] ?? 0) + 1 } };
    }
    seen = d.log.length;
    if (d.a.saberLost) return { action: 'force', force: { kind: 'recall' } };
    const foe = d.opponents[d.target];
    if (!foe || foe.out) return { action: 'continue' };
    mirrorStats.decisions++;
    // One decision a turn of MIRROR_CLOCK exchanges: the NPC's clock under the same budget (it starts no two-record Force action on a
    // budget's last exchange, so it too decides once a turn).
    const [dec] = decideNpc(d, MIRROR_CTX, 'A', { ...d.a, npcForce: { ...kit, state: st } }, foe, seedRng(`forceMirror:${t}:${d.exchange}:${JSON.stringify(d.rng)}`));
    if (!dec) return { exchanges: MIRROR_CLOCK };
    const kind = MIRROR_KIND[dec.power];
    if (!kind) {
      mirrorStats.unmapped++;
      return { exchanges: MIRROR_CLOCK };
    }
    mirrorStats.force++;
    st = { ...st, last: dec.power, uses: (st.uses ?? 0) + 1 };
    const force = { kind, ...(dec.effort !== 'standard' ? { effort: dec.effort } : {}) };
    return kind === 'barrier' ? { action: 'force', force } : aimedForce(d, force);
  };
}
