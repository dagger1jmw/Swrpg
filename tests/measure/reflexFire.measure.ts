// m9-padawan-solo part 2 (report only; D-740): how often the reflex barrier fires against blaster fire, by setting: duels (a lone gunman,
// a Sith blade), squads in front, a battle's personal fight (the fire spread over every target), and surrounded (foes on the flanks and
// behind). Runs on the build before part 2 too (it reads the record's `fire` only when present), so the before and after rows come from
// one script. Run: npx vitest run --config vitest.measure.config.ts reflexFire --silent=false   (RF_N fights a cell, default 60)
import { it } from 'vitest';
import type { CombatActionInput } from '../../src/turn/record';
import type { DuelState, ExchangeRecord } from '../../src/engine/duel';
import { seedRng } from '../../src/engine/rng';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { resolveTurn } from '../../src/turn/resolve';
import { devCharacter } from '../support/fightHarness';

const N = Number(process.env['RF_N'] ?? 60);

interface Setting { name: string; groups: { kind: string; count: number }[]; around?: (i: number, n: number) => { flank?: boolean; rear?: boolean }; share?: number; sith?: boolean }
const SETTINGS: Setting[] = [
  { name: 'duel: a lone gunman (elite trooper)', groups: [{ kind: 'eliteTrooper', count: 1 }] },
  { name: 'duel: a Sith Lord', groups: [], sith: true },
  { name: 'squad: 4 troopers in front', groups: [{ kind: 'trooper', count: 4 }] },
  { name: 'squad: 6 troopers in front', groups: [{ kind: 'trooper', count: 6 }] },
  { name: 'squad: 4 Mandalorians in front', groups: [{ kind: 'mandalorian', count: 4 }] },
  { name: 'battle: 6 troopers, fire spread (share 0.35)', groups: [{ kind: 'trooper', count: 6 }], share: 0.35 },
  { name: 'surrounded: 6 troopers (2 front, 2 flank, 2 behind)', groups: [{ kind: 'trooper', count: 6 }], around: (i) => (i < 2 ? {} : i < 4 ? { flank: true } : { flank: true, rear: true }) },
  { name: 'surrounded: 8 troopers (2 front, 3 flank, 3 behind)', groups: [{ kind: 'trooper', count: 8 }], around: (i) => (i < 2 ? {} : i < 5 ? { flank: true } : { flank: true, rear: true }) },
];

function fight(base: GameState, st: Setting, seed: string, sithId: string | null): DuelState | null {
  let s: GameState = { ...base, meta: { ...base.meta, rngState: seedRng(seed) } };
  s = applyEvents(REGISTRY, s, [{ type: 'combatStarted', opponentRefs: sithId ? [sithId] : [], minionGroups: st.groups, stakes: 'lethal', terrainTags: ['flatFloor'] }], { source: 'ai' }).state;
  let r = resolveTurn(REGISTRY, s, null, { beat: { action: 'narrate' } as CombatActionInput });
  s = r.state;
  const a = s.combat.active;
  if (a) {
    const d = a.duel as DuelState;
    const opps = st.around ? d.opponents.map((o, i) => ({ ...o, ...st.around!(i, d.opponents.length) })) : d.opponents;
    s = { ...s, combat: { ...s.combat, active: { ...a, duel: { ...d, opponents: opps }, ...(st.share !== undefined ? { ctx: { ...a.ctx, fireShare: st.share } } : {}) } } };
  }
  for (let t = 0; s.combat.active && t < 400; t++) {
    r = resolveTurn(REGISTRY, s, null, { beat: { action: 'continue' } as CombatActionInput });
    s = r.state;
  }
  return ((s.combat.active?.duel ?? s.combat.last?.duel) as DuelState | null) ?? null;
}

it('reflex barrier against blaster fire, by setting', async () => {
  const t0 = Date.now();
  const lines = ['| player | setting | fights | won % | exchanges | ranged hits landed on the player | of them past the blade | reflex vs fire (attempts) | a fight | per 100 exchanges |', '|---|---|---|---|---|---|---|---|---|---|'];
  for (const [rank, age] of [['padawan', 16], ['knight', 30], ['knight', 50]] as const) {
    let base = await devCharacter(rank, age);
    // The Padawan alone (as the sweep's masterAway).
    const mid = base.ranks.masterId;
    if (rank === 'padawan' && mid) base = { ...base, npcs: { ...base.npcs, byId: { ...base.npcs.byId, [mid]: { ...base.npcs.byId[mid]!, whereabouts: { world: 'Ossus', place: null, why: 'away', untilDay: null } } } } };
    let sithId: string;
    {
      const st = applyEvents(REGISTRY, base, [{ type: 'npcIntroduced', name: 'Lord Measure', species: 'human', faction: 'sithEmpire', role: 'sithLord', ageApprox: 35, description: '' }], { source: 'ai' }).state;
      sithId = Object.values(st.npcs.byId).find((x) => x.name === 'Lord Measure')!.id;
      base = st;
    }
    for (const st of SETTINGS) {
      let won = 0;
      let ex = 0;
      let hits = 0;
      let past = 0;
      let reflex = 0;
      let fights = 0;
      for (let i = 0; i < N; i++) {
        const d = fight(base, st, `rf:${rank}${age}:${st.name}:${i}`, st.sith ? sithId : null);
        if (!d) continue;
        fights++;
        if (d.end?.winner === 'A') won++;
        ex += d.exchange;
        for (const rec of d.log as (ExchangeRecord & { fire?: { bolt: boolean } })[]) {
          if (rec.striker === 'B' && rec.hit && ['blasterPistol', 'blasterRifle', 'heavy', 'slugPistol', 'slugRifle', 'scatterGun'].includes(d.opponents.find((o) => o.id === rec.targetId)?.weapon ?? '')) hits++;
          if (rec.fire?.bolt) past++;
          reflex += (rec.defense ?? []).filter((e) => e.fighterId === d.a.id && e.mode === 'reflex' && (e.threat === 'blaster' || e.threat === 'projectile')).length;
        }
      }
      lines.push(`| ${rank} ${age} | ${st.name} | ${fights} | ${fights ? ((100 * won) / fights).toFixed(1) : '-'} | ${fights ? (ex / fights).toFixed(1) : '-'} | ${hits} | ${past} | ${reflex} | ${fights ? (reflex / fights).toFixed(2) : '-'} | ${ex ? ((100 * reflex) / ex).toFixed(2) : '-'} |`);
    }
  }
  console.log(['[reflexFire]', ...lines, `(${((Date.now() - t0) / 1000).toFixed(1)} s)`].join('\n'));
}, 0);
