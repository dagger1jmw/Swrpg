// m9-overnight-followup item 3: both directions. A Force-user player (a Jedi Knight, a Sith Lord; each using the Force as an NPC of its
// archetype would, forceMirror) against the four soldier types of mundane2 at the player's fighting level, one soldier and a pair. The
// soldiers carry mundane2's kits (Tactics, armour, beskar, area weapons and charges, a lit jetpack). N soldiers (or pairs) a row, 2 fights
// each. Run: npx vitest run --config vitest.measure.config.ts tests/measure/mundane3.measure.ts --silent=false
import { it } from 'vitest';
import type { DuelState, Fighter } from '../../src/engine/duel';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createMemoryStorage } from '../../src/persist/storage';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput } from '../../src/turn/testStart';
import { buildPlayerFighter } from '../../src/features/combat/build';
import { forceMirror, runFight } from '../support/fightHarness';
import { TEST_START_DATE } from '../support/dates';
import * as MUNDANE from '../../src/data/mundane.config';
import { MANDALORIAN_KIT } from '../../src/data/mundane.config';

// Exploring values (tuning only): TUNE='{"NPC_TOOLS.areaChance":0.3}' sets config values for this run.
for (const [path, v] of Object.entries(JSON.parse(process.env['TUNE'] ?? '{}') as Record<string, unknown>)) {
  const keys = path.split('.');
  let o = MUNDANE as unknown as Record<string, Record<string, unknown>>;
  for (const k of keys.slice(0, -1)) o = o[k] as unknown as Record<string, Record<string, unknown>>;
  (o as Record<string, unknown>)[keys[keys.length - 1]!] = v;
}

const N = Number(process.env['N'] ?? 20);

interface Kind { id: string; label: string; step?: boolean; tactics: number; armor: 'medium' | 'heavy'; beskar: boolean; means: string[]; counts: Record<string, number>; jetpack: boolean; faction: string }
const KINDS: Kind[] = [
  { id: 'ordinary', label: 'ordinary soldier', tactics: 25, armor: 'medium', beskar: false, means: [], counts: {}, jetpack: false, faction: 'republic' },
  { id: 'veteran', label: 'veteran', tactics: 60, armor: 'heavy', beskar: false, means: ['thermalDetonator', 'fragGrenade'], counts: { thermalDetonator: 2, fragGrenade: 2 }, jetpack: false, faction: 'republic' },
  { id: 'mando', label: 'regular Mandalorian', tactics: 45, armor: 'heavy', beskar: true, means: ['flamethrower', 'rocket', 'thermalDetonator'], counts: { ...MANDALORIAN_KIT.regular }, jetpack: true, faction: 'mandalorians' },
  { id: 'elite', step: true, label: 'Mandalorian elite', tactics: 75, armor: 'heavy', beskar: true, means: ['flamethrower', 'rocket', 'thermalDetonator'], counts: { ...MANDALORIAN_KIT.elite }, jetpack: true, faction: 'mandalorians' },
];
const PLAYERS = [
  { id: 'jedi', label: 'Jedi Knight (Guardian)', archetype: 'jediGuardian' as const },
  { id: 'sith', label: 'Sith Lord (Warrior)', archetype: 'sithWarrior' as const },
];

async function player(archetype: 'jediGuardian' | 'sithWarrior'): Promise<GameState> {
  const input = testStartInput({ name: 'Player', rank: 'knight', age: 32, startDate: TEST_START_DATE, startSecond: DEFAULT_START_SECOND, archetype });
  return (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: `mundane3-${archetype}`, branchId: 'b' }, 'h')).state;
}

function addSoldiers(base: GameState, k: Kind, j: number, count: number, level: number): { s: GameState; ids: string[] } {
  let s = base;
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const name = `Soldier ${k.id} ${j}-${i}`;
    s = applyEvents(REGISTRY, s, [{ type: 'npcIntroduced', name, species: 'human', faction: k.faction, role: 'soldier', ageApprox: 30, description: '' }], { source: 'ai' }).state;
    const id = Object.values(s.npcs.byId).find((x) => x.name === name)!.id;
    s = applyEvents(REGISTRY, s, [{ type: 'npcGenerated', npcRef: id }], { source: 'engine' }).state;
    s = applyEvents(REGISTRY, s, [{ type: 'devNpcLevelsSet', npcRef: id, level: Math.round(level * 10) / 10 }], { source: 'dev' }).state;
    ids.push(id);
  }
  return { s, ids };
}

const kitted = (k: Kind) => (d: DuelState): DuelState => ({
  ...d,
  opponents: d.opponents.map((o) => ({
    ...o,
    // The elite's level step (m9-overnight-followup 3): above the matched level by ELITE.step.
    level: o.level + (k.step ? MUNDANE.ELITE.step : 0),
    tactics: k.tactics,
    armor: k.armor,
    saberResistant: k.beskar,
    ...(k.means.length ? { interrupts: { means: [...k.means, 'blaster'] as never, left: { ...k.counts } as never } } : { interrupts: undefined }),
    ...(k.jetpack ? { jetpack: { model: 'twinThruster', thrust: 6, lit: true } } : { jetpack: undefined }),
  }) as Fighter),
});

it('a Force-user player against soldiers', async () => {
  const t0 = Date.now();
  const detail: string[] = [];
  const rows: string[] = [`${N} soldiers (or pairs) x 2 fights a row`, '| player | soldier type | alone win % | pair win % | alone: area / gambit / range held | pair: area / gambit / range held |', '|---|---|---|---|---|---|'];
  for (const p of PLAYERS) {
    const base = await player(p.archetype);
    const lvl = buildPlayerFighter(base).level;
    // The player strikes at the gaps once beskar has held against its saber, as an NPC saber user does (m9-overnight 4.2f); else the
    // NPC policy's Force choices (forceMirror).
    const mirror = forceMirror(base);
    const pattern: typeof mirror = (t, d) => (!d.a.precision && d.log.some((r) => r.beskar === 'held' && r.striker === 'A') ? { action: 'precision' } : mirror(t, d));
    rows.push(`| ${p.label} (fighting level ${lvl.toFixed(1)}) | | | | | |`);
    for (const k of KINDS) {
      const cell = (count: number): { pct: string; tools: string } => {
        let win = 0;
        let n = 0;
        let area = 0;
        let gambit = 0;
        let held = 0;
        const res: Record<string, number> = {};
        let barriers = 0;
        let harmArea = 0;
        let harmOther = 0;
        let boosts = 0;
        let boostFails = 0;
        let pushes = 0;
        for (let j = 0; j < N; j++) {
          const { s, ids } = addSoldiers(base, k, j, count, lvl);
          for (let rep = 0; rep < 2; rep++) {
            const r = runFight(s, { opponentRefs: ids, stakes: 'lethal', setup: kitted(k) }, pattern, `m3:${p.id}:${k.id}:${count}:${j}:${rep}`, 300);
            n++;
            if (r.outcome === 'won') win++;
            for (const rec of r.log) {
              const ar = (rec as { area?: { result: string } }).area;
              const npcArea = !!ar && rec.striker === 'B';
              if (npcArea) {
                area++;
                res[ar!.result] = (res[ar!.result] ?? 0) + 1;
              }
              if ((rec as { gambit?: { by?: string } }).gambit?.by === 'B') gambit++;
              if (rec.force?.side === 'A' && rec.force.kind === 'barrier') barriers++;
              // Harm to the player (Vitality lost and wound points), from NPC area weapons and from everything else.
              const lost = rec.hit && rec.hit.by === 'B' && !rec.hit.avoided ? (rec.hit.vitalityLost ?? 0) + (rec.hit.W ?? 0) : 0;
              if (npcArea) harmArea += lost;
              else harmOther += lost;
              for (const nt of rec.notes) if (/keeps .* at .*: the closing move is held off/.test(nt) && !nt.startsWith('Player')) held++;
              for (const nt of rec.notes) {
                if (/boosts back out of blade reach/.test(nt)) boosts++;
                if (/can boost clear/.test(nt)) boostFails++;
              }
              if (rec.force?.side === 'A' && rec.force.kind === 'push') pushes++;
            }
          }
        }
        detail.push(`${p.id} ${k.id} x${count}: win ${((100 * win) / n).toFixed(1)}; NPC area ${area} ${JSON.stringify(res)}; deliberate barriers ${barriers}; harm to the player from area weapons ${harmArea.toFixed(0)}, from the rest ${harmOther.toFixed(0)}; boosts ${boosts} (failed ${boostFails}); player Pushes ${pushes}`);
        return { pct: ((100 * win) / n).toFixed(1), tools: `${area} / ${gambit} / ${held}` };
      };
      const a = cell(1);
      const b = cell(2);
      rows.push(`| | ${k.label} | ${a.pct} | ${b.pct} | ${a.tools} | ${b.tools} |`);
    }
  }
  console.log(rows.join('\n'));
  console.log(detail.join('\n'));
  console.log(`runtime ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}, 14_400_000);
