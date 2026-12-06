// m9-npc-force2 (Jared, 5 Dec 2026; reports/m9-npc-force2.md) items 1 and 7h, measurement only, on demand (never in npm test or test:all):
//   NPCF2_MODE=created  created players' CI, scores and costs before and after the rank floor (item 1)
//   NPCF2_MODE=tracks   a Consular's two CI tracks over 30 minion fights and a Sith duel, and the fade curve (item 7h)
//   npx vitest run --config vitest.measure.config.ts npcForce2   (writes NPCF2_OUT, default npcf2-<mode>.json)
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { FORCE_BASE_LOAD } from '../../src/data/health.config';
import { CI_TRACK } from '../../src/data/progression.config';
import { ciTrackAt, ciTrackNow, gainCITrack, idleCITrack } from '../../src/engine/appliedExperience';
import { ciTargetOf, combatIntegration } from '../../src/engine/combatForce';
import type { DuelState } from '../../src/engine/duel';
import { forceLoadPerUse } from '../../src/engine/forceMeter';
import { buildNpcFighter, buildPlayerFighter } from '../../src/features/combat/build';
import { selectCI, selectCIEarned, selectCIView, selectLevelExact } from '../../src/features/progression/selectors';
import { createMemoryStorage } from '../../src/persist/storage';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { playerFormLevel } from '../../src/turn/devCommands';
import { testStartInput, type TestStartArchetype, type TestStartRank } from '../../src/turn/testStart';
import { CLONE_WARS_DATE, TEST_START_DATE } from '../support/dates';
import { PATTERNS, runFight, targetInReach, type Pattern } from '../support/fightHarness';
import type { CalendarDate } from '../../src/engine/calendar';

const MODE = process.env['NPCF2_MODE'] ?? 'created';
const OUT = process.env['NPCF2_OUT'] ?? `npcf2-${MODE}.json`;
const COMBAT = ['forcePush', 'telekinesis', 'forceBarrier', 'mindTrick', 'forceChoke', 'forceLightning'] as const;

/** A character from creation: normal creation (`test` dropped: CI from war years only), or the test start (its rank CI). */
async function make(archetype: TestStartArchetype, rank: TestStartRank, age: number, date: CalendarDate, normal: boolean): Promise<GameState> {
  const input = testStartInput({ name: 'Test', rank, age, startDate: date, startSecond: DEFAULT_START_SECOND, archetype });
  const { test, ...plain } = input;
  return (await createCampaign(REGISTRY, createMemoryStorage(), normal ? { ...plain, ...(test?.grants ? { test: { ci: 0, abilities: [], grants: test.grants } } : {}) } : input, { campaignId: `f2-${archetype}-${rank}-${age}`, branchId: 'b' }, 'f2')).state;
}

/** One ability's figures at a CI: effective level, strain multiplier, misfire chance; Push's standard load as a share of the pool. */
function score(level: number, ci: number, pool: number, ability: string) {
  const c = combatIntegration(level, ci);
  const base = FORCE_BASE_LOAD[ability] ?? 0.2;
  return { ci: +ci.toFixed(1), effective: +c.effectiveLevel.toFixed(1), strain: +c.strainMult.toFixed(2), misfire: +(c.misfire * 100).toFixed(1), loadShare: +((forceLoadPerUse(base, 'standard', level, c.strainMult) / pool) * 100).toFixed(2) };
}

async function created() {
  const rows: Record<string, unknown>[] = [];
  for (const [date, when] of [[TEST_START_DATE, '3,661 BBY'], [CLONE_WARS_DATE, 'Clone Wars']] as const)
    for (const archetype of ['jediGuardian', 'jediConsular', 'jediSentinel', 'sithWarrior', 'sithInquisitor'] as const)
      for (const [rank, age] of [['padawan', 16], ['knight', 30], ['master', 50]] as const) {
        let s: GameState;
        try {
          s = await make(archetype, rank, age, date, true);
        } catch (e) {
          rows.push({ when, archetype, rank, age, error: String(e).slice(0, 160) });
          continue;
        }
        const pool = buildPlayerFighter(s, true).caps.f;
        const abilities: Record<string, unknown> = {};
        for (const id of COMBAT) {
          const level = selectLevelExact(s, id);
          if (level <= 0) continue;
          abilities[id] = { level: +level.toFixed(1), before: score(level, selectCIEarned(s, id, 'force'), pool, id), after: score(level, selectCI(s, id, 'force'), pool, id) };
        }
        rows.push({ when, archetype, rank: s.ranks.rank, age, pool: +pool.toFixed(2), abilities });
      }
  return { rows };
}

/** Wave on the group, then a Pull (the duel's Force Disarm: a Pull application with no effect of its own), each at a foe in reach. */
const WAVE_AND_PULL: Pattern = (t, d) => {
  if (d.a.saberLost) return { action: 'force', force: { kind: 'recall' } };
  // Force Wave reaches foes engaged or close (its area); otherwise the Pull at a foe in its reach.
  const near = d.opponents.some((o) => !o.out && !o.engagedElsewhere && (o.band === undefined || o.band === 'engaged' || o.band === 'close'));
  if (t % 2 === 0 && near) return { action: 'sequence', steps: [{ kind: 'forceAction', action: 'push', appId: 'forceWave' }] };
  const id = targetInReach(d, 'pull');
  return id ? { action: 'force', force: { kind: 'pull' }, targetRef: id } : { action: 'continue' };
};

async function tracks() {
  // A Consular Knight at 35 (the test start: CI 20 on both tracks). By the dev command: Force Output 45 (the Telekinesis discipline past
  // Force Wave's 35), Push and Move Object at 55 (the integration line 25 + CI cuts them where the CI is low; a Sith Lord at the Knight's
  // form keeps a defence within 25 of them, so the duel's Pushes stay on the Force-user track).
  let s = await make('jediConsular', 'knight', 35, CLONE_WARS_DATE, false);
  s = applyEvents(REGISTRY, s, [{ type: 'devSkillSet', skillId: 'forceOutput', level: 45 }, { type: 'devSkillSet', skillId: 'forcePush', level: 55 }, { type: 'devSkillSet', skillId: 'telekinesis', level: 55 }], { source: 'dev' }).state;
  const view = (st: GameState) => Object.fromEntries((['forcePush', 'telekinesis'] as const).map((id) => [id, selectCIView(st, id)]));
  const rest = (st: GameState): GameState => applyEvents(REGISTRY, st, [{ type: 'devHealed', lasting: true }, { type: 'devFatigueSet', meter: 'p', fraction: 0 }, { type: 'devFatigueSet', meter: 'm', fraction: 0 }, { type: 'devFatigueSet', meter: 'f', fraction: 0 }], { source: 'dev' }).state;
  const steps: Record<string, unknown>[] = [{ at: 'start', levels: { forcePush: selectLevelExact(s, 'forcePush'), telekinesis: selectLevelExact(s, 'telekinesis') }, ...view(s) }];
  let uses = 0;
  let waves = 0;
  for (let i = 0; i < 30; i++) {
    const f = runFight(rest(s), { minionGroups: [{ kind: 'battleDroid', count: 6 }], terrainTags: ['flatFloor'], stakes: 'lethal' }, WAVE_AND_PULL, `f2-minions:${i}`);
    const mine = f.log.filter((r) => r.kind === 'force' && r.force?.side === 'A');
    uses += mine.length;
    waves += mine.filter((r) => r.force!.appId === 'forceWave').length;
    s = f.state;
    if ([0, 4, 9, 19, 29].includes(i)) steps.push({ at: `after minion fight ${i + 1}`, outcome: f.outcome, uses: mine.length, rejected: [...new Set(f.rejected)].slice(0, 3), kinds: mine.reduce<Record<string, number>>((a, r) => ({ ...a, [`${r.force!.kind}${r.force!.appId ? `/${r.force!.appId}` : ''}`]: (a[`${r.force!.kind}${r.force!.appId ? `/${r.force!.appId}` : ''}`] ?? 0) + 1 }), {}), notes: f.notes.filter((x) => /wave|Wave/.test(x)).slice(0, 2), tracks: mine.map((r) => r.force!.ciTrack).filter((x, k, a) => a.indexOf(x) === k), ...view(s) });
  }
  // The duel: a Sith Lord at the Consular's form level, the mixed pattern (strikes, Push, saber throws).
  const name = 'Track Sith';
  let st = applyEvents(REGISTRY, rest(s), [{ type: 'npcIntroduced', name, species: 'human', faction: 'sithEmpire', role: 'sithLord', ageApprox: 40, description: '' }], { source: 'ai' }).state;
  const id = Object.values(st.npcs.byId).find((x) => x.name === name)!.id;
  st = applyEvents(REGISTRY, st, [{ type: 'devNpcLevelsSet', npcRef: id, level: Math.round(playerFormLevel(st) * 10) / 10 }], { source: 'dev' }).state;
  const before = view(st);
  const lordDefence = ciTargetOf(buildNpcFighter(st, id).fighter, 'push');
  const duel = runFight(st, { opponentRefs: [id], terrainTags: ['flatFloor'], stakes: 'lethal' }, PATTERNS['mixed']!, 'f2-duel:0');
  const d = duel.finalDuel as DuelState;
  const pushes = d.log.filter((r) => r.kind === 'force' && r.force?.side === 'A' && r.force.kind === 'push').map((r) => ({ n: r.n, track: r.force!.ciTrack, effective: +r.force!.ci.effectiveLevel.toFixed(1), terms: (r.force!.user as unknown as { terms?: unknown })?.terms ?? null, note: r.notes[0] }));
  steps.push({ at: 'before the Sith duel', duelPushEffective: combatIntegration(selectLevelExact(st, 'forcePush'), selectCI(st, 'forcePush', 'force')).effectiveLevel, singleTrackWouldBe: combatIntegration(selectLevelExact(st, 'forcePush'), Math.max(selectCI(st, 'forcePush', 'force'), selectCI(st, 'forcePush', 'other'))).effectiveLevel, ...before });
  steps.push({ at: 'after the Sith duel', outcome: duel.outcome, exchanges: duel.exchanges, ...view(duel.state) });
  // The fade curve (item 7c), one ability: a track at CI 40 (its peak), fights of its type with the ability unused; then the regrowth.
  const curve: { fights: number; ci: number }[] = [];
  for (let n = 0; n <= 40; n += 2) curve.push({ fights: n, ci: +ciTrackNow(idleCITrack(ciTrackAt(40), n)).toFixed(2) });
  const regrow = (factor: boolean) => {
    let t = idleCITrack(ciTrackAt(40), 30);
    let k = 0;
    while (ciTrackNow(t) < 40 - 1e-9 && k < 200) {
      t = factor ? gainCITrack(t, 'serious') : { ...gainCITrack({ ...t, peak: 0 }, 'serious'), peak: 40 };
      k++;
    }
    return k;
  };
  return { constants: CI_TRACK, uses, waves, lordDefence, steps, duelPushes: pushes.slice(0, 6), curve, regrowUses: { serious: { withRegrow: regrow(true), plain: regrow(false) } } };
}

it(`m9-npc-force2 measurement (${MODE})`, async () => {
  const t0 = Date.now();
  const out = MODE === 'tracks' ? await tracks() : await created();
  writeFileSync(OUT, JSON.stringify({ mode: MODE, seconds: (Date.now() - t0) / 1000, ...out }, null, 1));
}, 3_600_000);
