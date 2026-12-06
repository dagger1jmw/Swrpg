// m9-npc-force3 (Jared, 5 Dec 2026; reports/m9-npc-force3.md) item 1, measurement only, on demand (never in npm test or test:all):
//   NPCF3_MODE=sample   the m9-npc-force2 Consular (30 lethal B1 fights, then a Sith duel) and a Guardian Knight through 20 mixed fights:
//                       both CI tracks of each combat ability after each fight, and each fight's Force shares (when the build records them)
//   npx vitest run --config vitest.measure.config.ts npcForce3   (writes NPCF3_OUT, default npcf3-<mode>.json)
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { selectCIView, selectLevelExact } from '../../src/features/progression/selectors';
import { createMemoryStorage } from '../../src/persist/storage';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { playerFormLevel } from '../../src/turn/devCommands';
import { testStartInput, type TestStartArchetype, type TestStartRank } from '../../src/turn/testStart';
import { CLONE_WARS_DATE } from '../support/dates';
import { PATTERNS, runFight, targetInReach, type FightSpec, type Pattern } from '../support/fightHarness';

const MODE = process.env['NPCF3_MODE'] ?? 'sample';
const OUT = process.env['NPCF3_OUT'] ?? `npcf3-${MODE}.json`;
const ABILITIES = ['forcePush', 'telekinesis', 'forceBarrier'] as const;

async function make(archetype: TestStartArchetype, rank: TestStartRank, age: number): Promise<GameState> {
  const input = testStartInput({ name: 'Test', rank, age, startDate: CLONE_WARS_DATE, startSecond: DEFAULT_START_SECOND, archetype });
  return (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: `f3-${archetype}-${rank}-${age}`, branchId: 'b' }, 'f3')).state;
}

const rest = (st: GameState): GameState =>
  applyEvents(REGISTRY, st, [{ type: 'devHealed', lasting: true }, { type: 'devFatigueSet', meter: 'p', fraction: 0 }, { type: 'devFatigueSet', meter: 'm', fraction: 0 }, { type: 'devFatigueSet', meter: 'f', fraction: 0 }], { source: 'dev' }).state;

/** Both tracks of each ability: the value a fight would use (rank floor applied) and the earned value. */
function view(st: GameState) {
  const out: Record<string, string> = {};
  for (const id of ABILITIES) {
    const v = selectCIView(st, id);
    out[id] = `F ${v.force.ci.toFixed(1)} (${v.force.earned.toFixed(1)}) | O ${v.other.ci.toFixed(1)} (${v.other.earned.toFixed(1)})`;
  }
  return out;
}

/** The fight's Force shares as the summary records them (absent before m9-npc-force3). */
function shares(st: GameState): unknown {
  return (st.combat.last as unknown as { forceShares?: unknown } | null)?.forceShares ?? null;
}

/** Wave on the group, then a Pull (m9-npc-force2 item 7h's pattern). */
const WAVE_AND_PULL: Pattern = (t, d) => {
  if (d.a.saberLost) return { action: 'force', force: { kind: 'recall' } };
  const near = d.opponents.some((o) => !o.out && !o.engagedElsewhere && (o.band === undefined || o.band === 'engaged' || o.band === 'close'));
  if (t % 2 === 0 && near) return { action: 'sequence', steps: [{ kind: 'forceAction', action: 'push', appId: 'forceWave' }] };
  const id = targetInReach(d, 'pull');
  return id ? { action: 'force', force: { kind: 'pull' }, targetRef: id } : { action: 'continue' };
};

/** A Sith Lord at the player's form level, introduced and set by the dev command. */
function lord(st: GameState, name: string): { st: GameState; id: string } {
  let s = applyEvents(REGISTRY, st, [{ type: 'npcIntroduced', name, species: 'human', faction: 'sithEmpire', role: 'sithLord', ageApprox: 40, description: '' }], { source: 'ai' }).state;
  const id = Object.values(s.npcs.byId).find((x) => x.name === name)!.id;
  s = applyEvents(REGISTRY, s, [{ type: 'devNpcLevelsSet', npcRef: id, level: Math.round(playerFormLevel(s) * 10) / 10 }], { source: 'dev' }).state;
  return { st: s, id };
}

async function consular() {
  let s = await make('jediConsular', 'knight', 35);
  s = applyEvents(REGISTRY, s, [{ type: 'devSkillSet', skillId: 'forceOutput', level: 45 }, { type: 'devSkillSet', skillId: 'forcePush', level: 55 }, { type: 'devSkillSet', skillId: 'telekinesis', level: 55 }], { source: 'dev' }).state;
  const steps: Record<string, unknown>[] = [{ at: 'start', ...view(s) }];
  for (let i = 0; i < 30; i++) {
    const f = runFight(rest(s), { minionGroups: [{ kind: 'battleDroid', count: 6 }], terrainTags: ['flatFloor'], stakes: 'lethal' }, WAVE_AND_PULL, `f2-minions:${i}`);
    s = f.state;
    const mine = f.log.filter((r) => r.kind === 'force' && r.force?.side === 'A').length;
    if ([0, 4, 9, 19, 29].includes(i)) steps.push({ at: `after minion fight ${i + 1}`, outcome: f.outcome, uses: mine, shares: shares(s), ...view(s) });
  }
  const l = lord(rest(s), 'Track Sith');
  const duel = runFight(l.st, { opponentRefs: [l.id], terrainTags: ['flatFloor'], stakes: 'lethal' }, PATTERNS['mixed']!, 'f2-duel:0');
  steps.push({ at: 'after the Sith duel', outcome: duel.outcome, exchanges: duel.exchanges, shares: shares(duel.state), ...view(duel.state) });
  return steps;
}

async function knight() {
  // A Guardian Knight at 30 (the test start, CI 20 on both tracks), the mixed pattern (strikes, Push, saber throws) through 20 fights:
  // B1 droids, thugs, a Sith Lord at its form level, Sith acolyte minions, super battle droids, four times over.
  let s = await make('jediGuardian', 'knight', 30);
  const steps: Record<string, unknown>[] = [{ at: 'start', levels: Object.fromEntries(ABILITIES.map((id) => [id, +selectLevelExact(s, id).toFixed(1)])), ...view(s) }];
  const kinds: { label: string; spec: (st: GameState, i: number) => { st: GameState; spec: FightSpec } }[] = [
    { label: '6 B1 droids, lethal', spec: (st) => ({ st, spec: { minionGroups: [{ kind: 'battleDroid', count: 6 }], terrainTags: ['flatFloor'], stakes: 'lethal' } }) },
    { label: '3 thugs, serious', spec: (st) => ({ st, spec: { minionGroups: [{ kind: 'thug', count: 3 }], terrainTags: ['flatFloor'], stakes: 'serious' } }) },
    { label: 'a Sith Lord at its form level, lethal', spec: (st, i) => { const l = lord(st, `Mixed Lord ${i}`); return { st: l.st, spec: { opponentRefs: [l.id], terrainTags: ['flatFloor'], stakes: 'lethal' } }; } },
    { label: '2 Sith acolytes, lethal', spec: (st) => ({ st, spec: { minionGroups: [{ kind: 'sithAcolyte', count: 2 }], terrainTags: ['flatFloor'], stakes: 'lethal' } }) },
    { label: '2 super battle droids, lethal', spec: (st) => ({ st, spec: { minionGroups: [{ kind: 'superBattleDroid', count: 2 }], terrainTags: ['flatFloor'], stakes: 'lethal' } }) },
  ];
  for (let i = 0; i < 20; i++) {
    const k = kinds[i % kinds.length]!;
    const x = k.spec(rest(s), i);
    const f = runFight(x.st, x.spec, PATTERNS['mixed']!, `f3-knight:${i}`);
    s = f.state;
    const mine = f.log.filter((r) => r.kind === 'force' && r.force?.side === 'A');
    steps.push({ at: `fight ${i + 1}: ${k.label}`, outcome: f.outcome, exchanges: f.exchanges, uses: mine.length, tracks: [...new Set(mine.map((r) => r.force!.ciTrack))], shares: shares(s), ...view(s) });
  }
  return steps;
}

it(`m9-npc-force3 measurement (${MODE})`, async () => {
  const t0 = Date.now();
  const out = { consular: await consular(), knight: await knight() };
  writeFileSync(OUT, JSON.stringify({ mode: MODE, seconds: (Date.now() - t0) / 1000, ...out }, null, 1));
}, 3_600_000);
