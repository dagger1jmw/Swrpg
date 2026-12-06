// m9-npc-force measurement (on demand, never in npm test or test:all): the sweep's duel rows, the D-268 withdrawal share and the
// Knight-at-50 minion rows on the sweep's own seeds, plus long duels for NPC Force pacing. Sharded: NPCF_SHARD (0..NPCF_SHARDS-1) runs
// every NPCF_SHARDS-th job; each fight's summary goes to NPCF_OUT/<mode>-<shard>.json. Runs on the build before m9-npc-force too (it reads
// the new record fields only when present), so the before and after rows come from one script.
//   NPCF_MODE=duels|withdraw|minions|long|closers|arch  npx vitest run --config vitest.measure.config.ts npcForce
// m9-npc-force2: `arch` (NPC Force use by archetype and exchange window), the duels' forceMirror rows (NPCF_MIRROR=0 leaves them out) and
// NPCF_NO_NPC_FORCE=1 (NPC Force actions off, item 4).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it, vi } from 'vitest';
import type * as NpcForceModule from '../../src/engine/npcForce';
import type { DuelState, ExchangeRecord, Fighter } from '../../src/engine/duel';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { devCharacter, forceMirror, HEAVY_FORCE_UNAIMED, isWounded, mirrorStats, PATTERNS, runFight, type FightResult, type Pattern } from '../support/fightHarness';
import { CLONE_WARS_DATE, TEST_YEAR } from '../support/dates';
import { minionKindInEra } from '../../src/data/npcGen.config';
import { playerFormLevel } from '../../src/turn/devCommands';
import { buildNpcFighter } from '../../src/features/combat/build';

// m9-npc-force2 item 4: NPCF_NO_NPC_FORCE=1 runs with NPC Force actions off (the A1 acolytes kept), measurement only.
vi.mock('../../src/engine/npcForce', async (orig) => {
  const m = await orig<typeof NpcForceModule>();
  return process.env['NPCF_NO_NPC_FORCE'] === '1' ? { ...m, npcExchangeTurn: () => null } : m;
});

const MODE = process.env['NPCF_MODE'] ?? 'duels';
const SHARD = Number(process.env['NPCF_SHARD'] ?? 0);
const SHARDS = Number(process.env['NPCF_SHARDS'] ?? 1);
const OUT = process.env['NPCF_OUT'] ?? 'npcf-out';

interface Job { key: string; run: () => FightResult; extra?: Record<string, unknown> }

/** The Padawan fights alone (the sweep's masterAway). */
const masterAway = (s: GameState): GameState => {
  const id = s.ranks.masterId;
  const m = id ? s.npcs.byId[id] : undefined;
  return m ? { ...s, npcs: { ...s.npcs, byId: { ...s.npcs.byId, [m.id]: { ...m, whereabouts: { world: 'Ossus', place: null, why: 'away', untilDay: null } } } } } : s;
};
const solo = (rank: string, s: GameState): GameState => (rank === 'padawan' ? masterAway(s) : s);
const RANKS = [['padawan', 16], ['knight', 30], ['knight', 50], ['master', 50]] as const;
const MINIONS: Readonly<Record<string, { kind: string; count: number }>> = {
  '10 B1': { kind: 'battleDroid', count: 10 }, '6 B2': { kind: 'superBattleDroid', count: 6 }, '4 droidekas': { kind: 'droideka', count: 4 },
  '10 militia': { kind: 'militia', count: 10 }, '6 troopers': { kind: 'trooper', count: 6 }, '6 elites': { kind: 'eliteTrooper', count: 6 }, '4 Mandalorians': { kind: 'mandalorian', count: 4 },
};

const introduce = (base: GameState, name: string, role: string, ageApprox: number): { st: GameState; id: string } => {
  const st = applyEvents(REGISTRY, base, [{ type: 'npcIntroduced', name, species: 'human', faction: role === 'jediKnight' || role === 'padawan' || role === 'jediMaster' ? 'jediOrder' : 'sithEmpire', role, ageApprox, description: '' }], { source: 'ai' }).state;
  return { st, id: Object.values(st.npcs.byId).find((x) => x.name === name)!.id };
};

async function jobs(): Promise<Job[]> {
  const out: Job[] = [];
  if (MODE === 'duels') {
    // The sweep's named-duelist section, its seeds and row names.
    for (const [rank, age, withMaster] of [...RANKS.map(([r, a]) => [r, a, false] as const), ['padawan', 16, true] as const]) {
      const base0 = withMaster ? await devCharacter(rank, age) : solo(rank, await devCharacter(rank, age));
      const rowName = `${rank}${age}${withMaster ? '+master' : ''}`;
      for (const [role, ages] of [['sithAcolyte', [16, 25]], ['sithLord', [30, 40, 55, 70]], ['jediKnight', [25, 35, 50]]] as const)
        for (const ageApprox of ages) {
          const { st, id } = introduce(base0, `Duelist ${role} ${ageApprox}`, role, ageApprox);
          // forceMirror (m9-npc-force2 item 3) after the existing patterns, on its own seeds: their fights are unchanged.
          const pats: [string, Pattern][] = [...Object.entries(PATTERNS), ...(process.env['NPCF_MIRROR'] === '0' ? [] : [['forceMirror', forceMirror(st)] as [string, Pattern]])];
          for (const [pk, pat] of pats)
            for (let i = 0; i < 12; i++) out.push({ key: `${rowName}|${role}|${ageApprox}|${pk}`, run: () => runFight(st, { opponentRefs: [id], terrainTags: ['flatFloor'], stakes: 'lethal' }, pat, `${rank}${age}:${role}${ageApprox}:${pk}:${i}`) });
        }
    }
  } else if (MODE === 'withdraw') {
    // D-268 as the sweep runs it.
    const k30 = await devCharacter('knight', 30, CLONE_WARS_DATE);
    const form = playerFormLevel(k30);
    for (const gap of [-10, 0, 10])
      for (let j = 0; j < 20; j++) {
        const name = `Sith ${gap} ${j}`;
        let st = applyEvents(REGISTRY, k30, [{ type: 'npcIntroduced', name, species: 'human', faction: 'sith', role: 'sithLord', ageApprox: 35, description: '' }], { source: 'dev' }).state;
        const id = Object.values(st.npcs.byId).find((x) => x.name === name)!.id;
        st = applyEvents(REGISTRY, st, [{ type: 'devNpcLevelsSet', npcRef: id, level: Math.round((form + gap) * 10) / 10 }], { source: 'dev' }).state;
        for (let i = 0; i < 15; i++) out.push({ key: `withdraw|${gap}`, run: () => runFight(st, { opponentRefs: [id], terrainTags: ['flatFloor'], stakes: 'serious' }, PATTERNS['balanced']!, `wd:${gap}:${j}:${i}`) });
      }
  } else if (MODE === 'minions') {
    const knight = await devCharacter('knight', 50);
    const knightCW = await devCharacter('knight', 50, CLONE_WARS_DATE);
    const knightFor = (kind: string): GameState => (minionKindInEra(kind, TEST_YEAR) ? knight : knightCW);
    const pats: [string, string, Pattern][] = [['balanced', 'balanced', PATTERNS['balanced']!], ['mixed', 'mixed', PATTERNS['mixed']!], ['heavyForce', 'heavyForce', PATTERNS['heavyForce']!], ['heavyForceUnaimed', 'heavyForce', HEAVY_FORCE_UNAIMED]];
    for (const k of Object.keys(MINIONS))
      for (const [name, seedName, pat] of pats)
        for (let i = 0; i < 300; i++) out.push({ key: `knight50|${k}|${name}`, run: () => runFight(knightFor(MINIONS[k]!.kind), { minionGroups: [MINIONS[k]!], terrainTags: ['flatFloor'] }, pat, `rate:${k}:${seedName}:${i}`) });
  } else if (MODE === 'closers') {
    // Closers against pacers of the same archetype (G3): generated Lords (Warriors, Inquisitors) and Jedi Knights (Guardians), searched by
    // name until each archetype has 12 of each, scaled to the Knight at 30's form (gap 0), 10 balanced fights each.
    const k30 = await devCharacter('knight', 30, CLONE_WARS_DATE);
    const form = playerFormLevel(k30);
    const want: Record<string, { closer: string[]; pacer: string[] }> = { sithWarrior: { closer: [], pacer: [] }, sithInquisitor: { closer: [], pacer: [] }, jediGuardian: { closer: [], pacer: [] } };
    let st = k30;
    for (const role of ['sithLord', 'jediKnight'] as const)
      for (let j = 0; j < 1500; j++) {
        const name = `Cl ${role} ${j}`;
        const intro = introduce(st, name, role, 40);
        const f = buildNpcFighter(intro.st, intro.id, true).fighter;
        const arch = f.npcForce?.archetype;
        const bucket = arch ? want[arch] : undefined;
        if (!bucket) continue;
        const list = f.npcForce!.closer ? bucket.closer : bucket.pacer;
        if (list.length >= 12) continue;
        st = applyEvents(REGISTRY, intro.st, [{ type: 'devNpcLevelsSet', npcRef: intro.id, level: Math.round(form * 10) / 10 }], { source: 'dev' }).state;
        list.push(intro.id);
        if (Object.values(want).every((b) => b.closer.length >= 12 && b.pacer.length >= 12)) break;
      }
    for (const [arch, b] of Object.entries(want))
      for (const kind of ['closer', 'pacer'] as const)
        for (const id of b[kind]) for (let i = 0; i < 10; i++) out.push({ key: `closers|${arch}|${kind}`, run: () => runFight(st, { opponentRefs: [id], terrainTags: ['flatFloor'], stakes: 'lethal' }, PATTERNS['balanced']!, `cl:${id}:${i}`) });
  } else if (MODE === 'arch') {
    // NPC Force use by archetype (m9-npc-force2 item 2): generated Lords (Warriors, Inquisitors, the Marauder temperament), Knights (Guardians,
    // Consulars, Sentinels), acolytes and Padawans, each scaled to the player's form (gap 0), balanced play; rates by exchange window.
    for (const [rank, age] of [['knight', 30], ['padawan', 16]] as const) {
      const base0 = solo(rank, await devCharacter(rank, age, CLONE_WARS_DATE));
      const form = playerFormLevel(base0);
      for (const [role, ageApprox, n] of [['sithLord', 40, 40], ['jediKnight', 35, 36], ['sithAcolyte', 16, 20], ['padawan', 16, 20]] as const)
        for (let j = 0; j < n; j++) {
          const intro = introduce(base0, `Arch ${role} ${j}`, role, ageApprox);
          const st = applyEvents(REGISTRY, intro.st, [{ type: 'devNpcLevelsSet', npcRef: intro.id, level: Math.round(form * 10) / 10 }], { source: 'dev' }).state;
          for (let i = 0; i < 4; i++) out.push({ key: `arch|${rank}${age}|${role}`, run: () => runFight(st, { opponentRefs: [intro.id], terrainTags: ['flatFloor'], stakes: 'lethal' }, PATTERNS['balanced']!, `arch:${rank}${age}:${role}:${j}:${i}`) });
        }
    }
  } else if (MODE === 'long') {
    // Long duels for pacing (G2): each player row against each Force archetype of opponent at about its own level, balanced and defensive
    // play, kept to fights of 50+ exchanges in the report.
    for (const [rank, age] of RANKS) {
      const base0 = solo(rank, await devCharacter(rank, age, CLONE_WARS_DATE));
      const form = playerFormLevel(base0);
      for (const [role, ageApprox] of [['sithLord', 40], ['sithLord', 60], ['jediKnight', 35], ['jediMaster', 60], ['sithAcolyte', 16]] as const)
        for (let j = 0; j < 6; j++) {
          const name = `Long ${role} ${ageApprox} ${j}`;
          const intro = introduce(base0, name, role, ageApprox);
          const id = intro.id;
          let st = intro.st;
          st = applyEvents(REGISTRY, st, [{ type: 'devNpcLevelsSet', npcRef: id, level: Math.round(form * 10) / 10 }], { source: 'dev' }).state;
          for (const pk of ['balanced', 'defend'])
            for (let i = 0; i < 5; i++) out.push({ key: `${rank}${age}|${role}|${ageApprox}|${pk}`, run: () => runFight(st, { opponentRefs: [id], terrainTags: ['flatFloor'], stakes: 'lethal' }, pk === 'defend' ? DEFEND : PATTERNS['balanced']!, `long:${rank}${age}:${role}${ageApprox}:${j}:${pk}:${i}`) });
        }
    }
  }
  return out;
}

/** Defensive play: parry every exchange (long fights, for pacing). */
const DEFEND: Pattern = () => ({ action: 'posture', defend: true });

/** One fight's summary: every figure the report reads, from the log (new record fields read only when present). */
function summarize(key: string, f: FightResult): Record<string, unknown> {
  const d = f.finalDuel as DuelState | null;
  const log = (d?.log ?? []) as (ExchangeRecord & Record<string, unknown>)[];
  const opp = d?.opponents[0] as (Fighter & Record<string, unknown>) | undefined;
  const npcForce: { n: number; kind: string; appId?: string; success: boolean; outcome: string; load: number; backlash: number; collapse: boolean; resistKind: string | null; shield?: boolean; tutaminis?: string; note: string }[] = [];
  const playerForce: { n: number; kind: string; success: boolean; outcome: string; resistKind: string | null; shield?: boolean }[] = [];
  for (const r of log) {
    const fr = r.force;
    if (!fr) continue;
    const shieldUp = (fr.defense ?? []).some((e) => e.up);
    if (fr.side === 'B') npcForce.push({ n: r.n, kind: fr.kind, ...(fr.appId ? { appId: fr.appId } : {}), success: fr.success, outcome: fr.outcome, load: fr.load, backlash: fr.backlashMental, collapse: fr.collapse, resistKind: fr.resistKind, ...(shieldUp ? { shield: true } : {}), ...((fr as unknown as { tutaminis?: { outcome: string } }).tutaminis ? { tutaminis: (fr as unknown as { tutaminis: { outcome: string } }).tutaminis.outcome } : {}), note: r.notes[0] ?? '' });
    else playerForce.push({ n: r.n, kind: fr.kind, success: fr.success, outcome: fr.outcome, resistKind: fr.resistKind, ...(shieldUp ? { shield: true } : {}) });
  }
  // The NPC's load (fraction of capacity) by exchange, from the record's snapshot (new builds only).
  const loads: Record<number, number> = {};
  for (const r of log) {
    const l = (r as { npcLoad?: Record<string, number> }).npcLoad;
    if (l && opp && l[opp.id] !== undefined) loads[r.n] = l[opp.id]!;
  }
  const states = log.flatMap((r) => r.notes.filter((n) => /draws deeper|going all in|spent:|shifts into|straining|aggressive stance/.test(n)).map((n) => `#${r.n} ${n}`));
  return {
    key,
    outcome: f.outcome,
    reason: f.reason,
    exchanges: f.exchanges,
    wounded: isWounded(f),
    rejected: f.rejected.length ? [f.rejected.length, ...new Set(f.rejected)].slice(0, 4) : undefined,
    gap: d && opp ? Math.round((opp.level - d.a.level) / 10) * 10 : null,
    withdrew: opp?.yielded === 'withdrew',
    oppArchetype: (opp?.['npcForce'] as { archetype?: string } | undefined)?.archetype ?? null,
    closer: (opp?.['npcForce'] as { closer?: boolean } | undefined)?.closer ?? null,
    temperament: (opp?.['npcForce'] as { temperament?: string } | undefined)?.temperament ?? null,
    discipline: (opp?.['npcForce'] as { discipline?: string } | undefined)?.discipline ?? null,
    reliance: (opp?.['npcForce'] as { reliance?: number } | undefined)?.reliance ?? null,
    npcForce,
    playerForce,
    loads,
    states,
    oppMeter: opp ? { f: opp.meters.f, cap: opp.caps.f } : null,
    playerMeter: d ? { f: d.a.meters.f, cap: d.a.caps.f } : null,
    defenses: log.flatMap((r) => (r.defense ?? []).map((e) => ({ n: r.n, side: e.fighterId === d?.a.id ? 'player' : 'foe', power: e.power, mode: e.mode, held: e.held, threat: e.threat }))),
  };
}

it(`npc force measurement (${MODE}, shard ${SHARD}/${SHARDS})`, async () => {
  const t0 = Date.now();
  const all = await jobs();
  const mine = all.map((j, i) => [i, j] as const).filter(([i]) => i % SHARDS === SHARD);
  const rows: Record<string, unknown>[] = [];
  for (const [i, j] of mine) rows.push({ i, ...summarize(j.key, j.run()) });
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `${MODE}-${SHARD}.json`), JSON.stringify({ mode: MODE, shard: SHARD, shards: SHARDS, jobs: all.length, seconds: (Date.now() - t0) / 1000, mirror: mirrorStats, rows }));
  console.log(`${MODE} shard ${SHARD}: ${rows.length} fights in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}, 7_200_000);
