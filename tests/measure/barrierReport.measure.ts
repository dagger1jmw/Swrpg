// m9-overnight 1H20 (report only): the player's reflex barrier and Tutaminis against generated Sith Lords' Force attacks, by gap, for Knights
// and Masters, and created Consular, Guardian and Sentinel Masters at matched rank. Run with: npx vitest run --config vitest.measure.config.ts
// tests/measure/barrierReport.measure.ts --silent=false
import { it } from 'vitest';
import type { DuelState } from '../../src/engine/duel';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createMemoryStorage } from '../../src/persist/storage';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput, type TestStartArchetype, type TestStartRank } from '../../src/turn/testStart';
import { buildPlayerFighter } from '../../src/features/combat/build';
import { forceMirror, runFight } from '../support/fightHarness';
import { TEST_START_DATE } from '../support/dates';

const N = Number(process.env['N'] ?? 20);

async function player(rank: TestStartRank, age: number, archetype: TestStartArchetype): Promise<GameState> {
  const input = testStartInput({ name: 'Test', rank, age, startDate: TEST_START_DATE, startSecond: DEFAULT_START_SECOND, archetype });
  return (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: `b-${rank}-${age}-${archetype}`, branchId: 'b' }, 'h')).state;
}

function addLord(base: GameState, archetype: string, j: number, level: number | null): { s: GameState; id: string } {
  const name = `Lord ${archetype} ${j}`;
  let s = applyEvents(REGISTRY, base, [{ type: 'npcIntroduced', name, species: 'human', faction: 'sithEmpire', role: 'sithLord', ageApprox: 40, description: '' }], { source: 'ai' }).state;
  const id = Object.values(s.npcs.byId).find((x) => x.name === name)!.id;
  s = applyEvents(REGISTRY, s, [{ type: 'npcGenerated', npcRef: id }], { source: 'engine' }).state;
  s = applyEvents(REGISTRY, s, [{ type: 'devNpcArchetypeSet', npcRef: id, archetype }], { source: 'dev' }).state;
  if (level !== null) s = applyEvents(REGISTRY, s, [{ type: 'devNpcLevelsSet', npcRef: id, level: Math.max(5, Math.round(level * 10) / 10) }], { source: 'dev' }).state;
  return { s, id };
}

interface Row { n: number; win: number; ex: number; attacks: number; reflex: { slow: number; held: number; torn: number }; tut: { absorbed: number; reduced: number }; resisted: number; blade: number[] }
const pct = (a: number, b: number): string => (b ? ((100 * a) / b).toFixed(1) : '-');

it('reflex barrier and Tutaminis outcomes against Sith Lords', async () => {
  const t0 = Date.now();
  const players: [string, TestStartRank, number, TestStartArchetype][] = [
    ['Knight 30 (Guardian)', 'knight', 30, 'jediGuardian'],
    ['Knight 30 (Consular)', 'knight', 30, 'jediConsular'],
    ['Master 50 Guardian', 'master', 50, 'jediGuardian'],
    ['Master 50 Consular', 'master', 50, 'jediConsular'],
    ['Master 50 Sentinel', 'master', 50, 'jediSentinel'],
    ['Master 40 Consular', 'master', 40, 'jediConsular'],
  ];
  const lines: string[] = ['| player (blade) | foe | gap | n | win % | exchanges | NPC Force attacks at the player | resisted by Force Control % | reflex too slow / held / torn through | Tutaminis absorbed / reduced |', '|---|---|---|---|---|---|---|---|---|---|'];
  for (const [label, rank, age, arch] of players) {
    const base = await player(rank, age, arch);
    const pcLevel = buildPlayerFighter(base).level;
    const mirror = forceMirror(base);
    for (const foe of ['sithWarrior', 'sithInquisitor']) {
      for (const gap of [null, -20, 0, 20] as const) {
        const r: Row = { n: 0, win: 0, ex: 0, attacks: 0, reflex: { slow: 0, held: 0, torn: 0 }, tut: { absorbed: 0, reduced: 0 }, resisted: 0, blade: [] };
        for (let j = 0; j < N; j++) {
          const { s, id } = addLord(base, foe, j, gap === null ? null : pcLevel + gap);
          const f = runFight(s, { opponentRefs: [id], stakes: 'lethal' }, mirror, `bar:${label}:${foe}:${gap}:${j}`);
          r.n++;
          if (f.outcome === 'won') r.win++;
          r.ex += f.exchanges;
          const d = f.finalDuel as DuelState | null;
          if (d) r.blade.push(d.opponents[0]!.level);
          for (const rec of f.log) {
            const fx = rec.force;
            if (!fx || fx.side !== 'B' || !['push', 'pull', 'lightning', 'choke'].includes(fx.kind)) continue;
            r.attacks++;
            if (fx.outcome === 'forceResisted') r.resisted++;
            for (const e of fx.defense ?? []) {
              if (e.fighterId !== 'pc' || e.mode !== 'reflex') continue;
              if (!e.up) r.reflex.slow++;
              else if (e.held) r.reflex.held++;
              else r.reflex.torn++;
            }
            if (fx.tutaminis) r.tut[fx.tutaminis.outcome === 'absorbed' ? 'absorbed' : 'reduced']++;
          }
        }
        const reflexN = r.reflex.slow + r.reflex.held + r.reflex.torn;
        const blade = r.blade.length ? (r.blade.reduce((a, b) => a + b, 0) / r.blade.length / 10).toFixed(1) : '-';
        lines.push(`| ${label} (${(pcLevel / 10).toFixed(1)}) | ${foe === 'sithWarrior' ? 'Warrior' : 'Inquisitor'} (${blade}) | ${gap === null ? 'matched rank' : gap >= 0 ? `+${gap}` : gap} | ${r.n} | ${pct(r.win, r.n)} | ${(r.ex / r.n).toFixed(1)} | ${r.attacks} | ${pct(r.resisted, r.attacks)} | ${reflexN ? `${pct(r.reflex.slow, reflexN)} / ${pct(r.reflex.held, reflexN)} / ${pct(r.reflex.torn, reflexN)} (${reflexN})` : 'none'} | ${r.tut.absorbed + r.tut.reduced ? `${r.tut.absorbed} / ${r.tut.reduced}` : 'none'} |`);
      }
    }
  }
  console.log(lines.join('\n'));
  console.log(`runtime ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}, 7_200_000);
