// m9-sith-vs-mundane (Jared, 6 Dec 2026): Sith against non-Force fighters. Non-Force player archetypes (soldier, bounty hunter, smuggler)
// against generated Sith Inquisitors, Warriors and acolytes, at a matched and an unmatched gap, by Willpower and Tactics, with and without
// area weapons, alone and with a partner; holds taken, broken and fatal; the Warriors' blade pride; jetpack recovery; the scene constraint;
// the player as the Sith (both directions); how often constraints appear. `npm run sweep` (not part of test or test:all). It fails only on
// broken behaviour; the tables are the report (docs-v2/reports/m9-sith-vs-mundane.md). SVM_N sets the fights per Sith (default 3), SVM_SITH the Sith per row (default 10).
import { describe, expect, it } from 'vitest';
import type { DuelState, ExchangeRecord, Fighter } from '../../src/engine/duel';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createMemoryStorage } from '../../src/persist/storage';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput, type TestStartArchetype } from '../../src/turn/testStart';
import { buildPlayerFighter } from '../../src/features/combat/build';
import { flyingSkill, jetpackOf } from '../../src/engine/forceHold';
import { pickMissionType } from '../../src/features/duty/missions';
import { MISSION_CONSTRAINTS } from '../../src/data/mundane.config';
import { MISSION_TYPES } from '../../src/data/missions.config';
import { PATTERNS, runFight, targetInReach, type FightResult, type Pattern } from '../support/fightHarness';
import { TEST_START_DATE } from '../support/dates';

const N = Number(process.env['SVM_N'] ?? 3);
/** Generated Sith per row: their temperaments and pride vary by seed. */
const SITH_PER_ROW = Number(process.env['SVM_SITH'] ?? 10);

async function careerBase(archetype: TestStartArchetype, wt: number, id: string, items: { priceId: string; qty: number }[] = []): Promise<GameState> {
  const input = testStartInput({ name: 'Kara', rank: 'knight', age: 30, startDate: TEST_START_DATE, startSecond: DEFAULT_START_SECOND, archetype });
  let s = (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: id, branchId: 'b' }, 'svm')).state;
  s = applyEvents(REGISTRY, s, [{ type: 'devSkillSet', skillId: 'willpower', level: wt }, { type: 'devSkillSet', skillId: 'tactics', level: wt }], { source: 'dev' }).state;
  for (const it of items) s = applyEvents(REGISTRY, s, [{ type: 'itemAcquired', priceId: it.priceId, qty: it.qty }], { source: 'dev' }).state;
  return s;
}

const SITH: Readonly<Record<string, { role: string; archetype: string | null; age: number }>> = {
  inquisitor: { role: 'sithLord', archetype: 'sithInquisitor', age: 40 },
  warrior: { role: 'sithLord', archetype: 'sithWarrior', age: 40 },
  acolyte: { role: 'sithAcolyte', archetype: null, age: 17 },
};

function addSith(base: GameState, kind: string, j: number, level: number): { s: GameState; id: string } {
  const def = SITH[kind]!;
  const name = `Sith ${kind} ${j}`;
  let s = applyEvents(REGISTRY, base, [{ type: 'npcIntroduced', name, species: 'human', faction: 'sithEmpire', role: def.role, ageApprox: def.age, description: '' }], { source: 'ai' }).state;
  const id = Object.values(s.npcs.byId).find((x) => x.name === name)!.id;
  s = applyEvents(REGISTRY, s, [{ type: 'npcGenerated', npcRef: id }], { source: 'engine' }).state;
  if (def.archetype) s = applyEvents(REGISTRY, s, [{ type: 'devNpcArchetypeSet', npcRef: id, archetype: def.archetype }], { source: 'dev' }).state;
  s = applyEvents(REGISTRY, s, [{ type: 'devNpcLevelsSet', npcRef: id, level: Math.max(5, Math.round(level * 10) / 10) }], { source: 'dev' }).state;
  return { s, id };
}

/** A partner beside the player: a soldier of the player's level, with the area weapon when the row has them; an ally's +2 help. */
const withPartner = (level: number, area: boolean) => (d: DuelState): DuelState => ({ ...d, a: { ...d.a, partner: { name: 'Partner', level, weapon: 'blasterRifle', means: area ? ['thermalDetonator'] : [] }, help: { source: 'help from Partner', value: 2 } } });

/** Exploit the constraint every other turn while it stands, else fight on. */
const exploitPattern: Pattern = (t, d) => (d.constraint && !d.constraint.used && !d.constraint.tried && !d.hold && t % 2 === 1 ? { action: 'exploit' } : { action: 'continue' });

interface Row { n: number; win: number; ex: number; holds: number; broken: number; fatal: number }
const median = (xs: readonly number[]): string => {
  const v = [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  return v === undefined ? '-' : Number.isFinite(v) ? String(v) : 'never';
};
const rowLine = (k: string, r: Row): string => `${k.padEnd(78)} n ${String(r.n).padStart(4)}  win ${((100 * r.win) / Math.max(1, r.n)).toFixed(1).padStart(5)}  holds ${(r.holds / Math.max(1, r.n)).toFixed(2)}  broken ${(r.broken / Math.max(1, r.n)).toFixed(2)}  fatal ${((100 * r.fatal) / Math.max(1, r.n)).toFixed(1).padStart(5)}%  exchanges ${(r.ex / Math.max(1, r.n)).toFixed(1)}`;

class Tallies {
  rows: Record<string, Row> = {};
  holds: Record<string, { taken: number; brokenVictim: number; brokenPartner: number; brokenConstraint: number; released: number; fatal: number; fatalFirst: number }> = {};
  means: Record<string, { n: number; broke: number }> = {};
  warriors: Record<string, { n: number; pride: number; firstSum: number; firstN: number; never: number; firsts: number[] }> = {};
  jet: Record<string, { n: number; attempted: number; success: number; refused: Record<string, number> }> = {};
  issues: string[] = [];
  record(key: string, group: string, f: FightResult, wt = ''): void {
    const r = (this.rows[key] ??= { n: 0, win: 0, ex: 0, holds: 0, broken: 0, fatal: 0 });
    r.n++;
    if (f.outcome === 'won') r.win++;
    r.ex += f.exchanges;
    const h = (this.holds[group] ??= { taken: 0, brokenVictim: 0, brokenPartner: 0, brokenConstraint: 0, released: 0, fatal: 0, fatalFirst: 0 });
    const d = f.finalDuel;
    if (!d) return void this.issues.push(`no duel: ${key}`);
    let fatalHere = false;
    for (const rec of d.log as ExchangeRecord[]) {
      const ev = rec.force?.held;
      if (!ev) continue;
      if (ev.exchange === 1) {
        h.taken++;
        r.holds++;
      }
      if (ev.result === 'broken') {
        r.broken++;
        if (ev.by === 'partner') h.brokenPartner++;
        else if (ev.by === 'constraint') h.brokenConstraint++;
        else h.brokenVictim++;
      }
      for (const p of ev.partners ?? []) {
        const m = (this.means[`${group} | partner ${p.means}`] ??= { n: 0, broke: 0 });
        m.n++;
        if (p.broke) m.broke++;
      }
      if (ev.exchange > 1 && ev.means && ev.by !== 'partner') {
        const m = (this.means[`${group} | victim ${ev.means}${wt ? ` | W/T ${wt}` : ''}`] ??= { n: 0, broke: 0 });
        m.n++;
        if (ev.result === 'broken') m.broke++;
      }
      if (ev.fatal) {
        h.fatal++;
        if (ev.exchange === 1) h.fatalFirst++;
        fatalHere = true;
      }
      // A non-Force victim never resists with Willpower or the Force (brief 2).
      if (rec.force?.resistKind === 'willpower' || rec.force?.resistKind === 'forceResistance') this.issues.push(`hold resisted by ${rec.force.resistKind}: ${key}`);
    }
    if (fatalHere) r.fatal++;
    for (const rec of d.log as ExchangeRecord[]) {
      const fr = rec.force;
      if (!fr || fr.side !== 'B' || fr.held) continue;
      // No resistance roll without the Force (brief 2): a Push, a Pull, a choke or lightning on the player is never dodged or resisted.
      if (['push', 'pull', 'choke', 'lightning'].includes(fr.kind) && fr.resistKind && fr.resistKind !== 'interrupt' && fr.resistKind !== 'saber') this.issues.push(`${fr.kind} resisted by ${fr.resistKind} (${fr.outcome}): ${key}`);
    }
  }
  warrior(key: string, o: Fighter | undefined): void {
    const k = o?.npcForce;
    if (!k || (k.archetype !== 'sithWarrior' && k.vsMundane === 'inquisitor')) return;
    const w = (this.warriors[`${key} | ${k.vsMundane === 'pride' ? 'blade pride' : 'Force first'}`] ??= { n: 0, pride: 0, firstSum: 0, firstN: 0, never: 0, firsts: [] });
    const all = (this.warriors[`${key} | all`] ??= { n: 0, pride: 0, firstSum: 0, firstN: 0, never: 0, firsts: [] });
    // The first Force exchange, a fight that ended first counting as later than any (for the median).
    const first = k.state.firstForceAt ?? Number.POSITIVE_INFINITY;
    w.firsts.push(first);
    all.firsts.push(first);
    all.n++;
    if (k.vsMundane === 'pride') all.pride++;
    if (k.state.firstForceAt !== undefined) {
      all.firstSum += k.state.firstForceAt;
      all.firstN++;
    } else all.never++;
    w.n++;
    if (k.vsMundane === 'pride') w.pride++;
    if (k.state.firstForceAt !== undefined) {
      w.firstSum += k.state.firstForceAt;
      w.firstN++;
    } else w.never++;
  }
  jetpack(key: string, d: DuelState | null): void {
    if (!d) return;
    for (const rec of d.log as ExchangeRecord[]) {
      const fr = rec.force;
      if (!fr?.jetpack || fr.side !== 'B') continue;
      const strength = fr.user?.effectiveLevel ?? 0;
      const k = `${key} | pusher strength ${strength < 50 ? 'under 50' : strength < 70 ? '50-70' : '70+'}`;
      const j = (this.jet[k] ??= { n: 0, attempted: 0, success: 0, refused: {} });
      j.n++;
      if (fr.jetpack.attempted) {
        j.attempted++;
        if (fr.jetpack.success) j.success++;
      } else {
        const why = (fr.jetpack.why ?? '').replace(/\(.*\)/, '').replace(/the .* jetpack's thrust/, "the pack's thrust").trim();
        j.refused[why] = (j.refused[why] ?? 0) + 1;
      }
    }
  }
}

describe('Sith against non-Force fighters (m9-sith-vs-mundane)', () => {
  it('rows, holds, blade pride, jetpacks, constraints; no non-Force resistance roll', async () => {
    const t0 = Date.now();
    const T = new Tallies();
    let fights = 0;
    const archetypes: TestStartArchetype[] = ['soldier', 'bountyHunter', 'smuggler'];
    const WT: Readonly<Record<string, number>> = { low: 25, mid: 50, high: 75 };
    const levels: Record<string, number> = {};
    for (const arch of archetypes)
      for (const [wtk, wt] of Object.entries(WT))
        for (const area of [false, true]) {
          const base = await careerBase(arch, wt, `svm-${arch}-${wtk}-${area}`, area ? [{ priceId: 'thermalDetonator', qty: 2 }] : []);
          const pc = buildPlayerFighter(base, true);
          levels[arch] = pc.level;
          for (const [sk] of Object.entries(SITH))
            for (const gap of [-20, 0, 20])
              for (const partner of [false, true]) {
                const key = `${arch} ${pc.weapon} ${pc.level.toFixed(0)} | ${sk} gap ${gap >= 0 ? '+' : ''}${gap} | W/T ${wtk} | ${area ? 'area' : 'no area'} | ${partner ? 'partner' : 'alone'}`;
                for (let j = 0; j < SITH_PER_ROW; j++) {
                  const { s, id } = addSith(base, sk, j, pc.level + gap);
                  for (let i = 0; i < N; i++) {
                    const f = runFight(s, { opponentRefs: [id], terrainTags: ['flatFloor'], stakes: 'lethal', ...(partner ? { setup: withPartner(pc.level, area) } : {}) }, PATTERNS['balanced']!, `svm:${key}:${j}:${i}`);
                    fights++;
                    T.record(key, `${sk} | ${partner ? 'partner' : 'solo'}`, f, wtk);
                    if (sk !== 'inquisitor') T.warrior(`${sk} gap ${gap >= 0 ? '+' : ''}${gap} | ${partner ? 'with a partner (group)' : 'one on one'}`, f.finalDuel?.opponents[0]);
                  }
                }
              }
        }
    // The control (no Force at all): the same Sith with their kit taken away, so the blaster against the blade shows apart from the Force.
    const noForce = (d: DuelState): DuelState => ({ ...d, opponents: d.opponents.map((o) => (({ npcForce: _k, ...rest }) => rest)(o)) });
    for (const arch of archetypes) {
      const base = await careerBase(arch, 50, `svm-ctl-${arch}`);
      const pc = buildPlayerFighter(base, true);
      for (const [sk] of Object.entries(SITH))
        for (const gap of [-20, 0, 20]) {
          const key = `${arch} | ${sk} gap ${gap >= 0 ? '+' : ''}${gap} | W/T mid | control: the Sith use no Force`;
          for (let j = 0; j < SITH_PER_ROW; j++) {
            const { s, id } = addSith(base, sk, j, pc.level + gap);
            for (let i = 0; i < N; i++) {
              const f = runFight(s, { opponentRefs: [id], terrainTags: ['flatFloor'], stakes: 'lethal', setup: noForce }, PATTERNS['balanced']!, `svmx:${key}:${j}:${i}`);
              fights++;
              T.record(key, `${sk} | control`, f);
            }
          }
        }
    }
    // The scene constraint (brief 3): the Sith must protect a captive; the player goes for it every other turn.
    for (const arch of archetypes)
      for (const [sk] of Object.entries(SITH)) {
        const base = await careerBase(arch, 50, `svm-c-${arch}`);
        const pc = buildPlayerFighter(base, true);
        const key = `${arch} | ${sk} gap +0 | W/T mid | constraint (a captive), exploited`;
        for (let j = 0; j < SITH_PER_ROW; j++) {
          const { s, id } = addSith(base, sk, j, pc.level);
          for (let i = 0; i < N; i++) {
            const f = runFight(s, { opponentRefs: [id], terrainTags: ['flatFloor'], stakes: 'lethal', constraint: 'the captive she must deliver alive' }, exploitPattern, `svmc:${key}:${j}:${i}`);
            fights++;
            T.record(key, `${sk} | constraint`, f);
            if (!f.finalDuel?.constraint) T.issues.push(`constraint not set: ${key}`);
          }
        }
      }
    // Jetpacks (brief 2c): a bounty hunter with a lit Z-6, flying skill low, mid, high, against Sith Pushes of each strength.
    for (const [fk, fly] of Object.entries({ 'flying 45': 45, 'flying 65': 65, 'flying 85': 85 })) {
      const base = await careerBase('bountyHunter', 50, `svm-j-${fk}`);
      const s0 = applyEvents(REGISTRY, base, [{ type: 'devSkillSet', skillId: 'agility', level: fly }, { type: 'devSkillSet', skillId: 'tactics', level: fly }], { source: 'dev' }).state;
      const pc = buildPlayerFighter(s0, true);
      for (const [sk] of Object.entries(SITH))
        for (const gap of [0, 20]) {
          const key = `bountyHunter | ${fk} (skill ${flyingSkill(pc).toFixed(0)}) | ${sk} gap +${gap}`;
          for (let j = 0; j < SITH_PER_ROW; j++) {
            const { s, id } = addSith(s0, sk, j, pc.level + gap);
            for (let i = 0; i < N; i++) {
              const f = runFight(s, { opponentRefs: [id], terrainTags: ['flatFloor'], stakes: 'lethal', setup: (d) => ({ ...d, a: { ...d.a, jetpack: jetpackOf('z6', true) } }) }, PATTERNS['balanced']!, `svmj:${key}:${j}:${i}`);
              fights++;
              T.record(key, `${sk} | jetpack`, f);
              T.jetpack(`${fk}`, f.finalDuel);
            }
          }
        }
    }
    // Both directions (brief 5): a Sith Inquisitor player chokes troopers, every other turn at the target in reach.
    const sithPlayer = (await createCampaign(REGISTRY, createMemoryStorage(), testStartInput({ name: 'Vex', rank: 'knight', age: 40, startDate: TEST_START_DATE, startSecond: DEFAULT_START_SECOND, archetype: 'sithInquisitor' }), { campaignId: 'svm-sith', branchId: 'b' }, 'svm')).state;
    const chokePattern: Pattern = (t, d) => {
      if (d.hold?.holderId === d.a.id) return { action: 'continue' };
      if (t % 2 === 0) {
        const id = targetInReach(d, 'choke');
        return id ? { action: 'force', force: { kind: 'choke' }, targetRef: id } : { action: 'continue' };
      }
      return { action: 'continue' };
    };
    for (const [gk, g] of Object.entries({ '4 troopers': { kind: 'trooper', count: 4 }, '1 trooper': { kind: 'trooper', count: 1 }, '4 Mandalorians': { kind: 'mandalorian', count: 4 } }))
      for (let i = 0; i < N * 20; i++) {
        const f = runFight(sithPlayer, { minionGroups: [g], terrainTags: ['flatFloor'] }, chokePattern, `svms:${gk}:${i}`);
        fights++;
        T.record(`player Sith Inquisitor 40 chokes | ${gk}`, `player Sith | ${g.count > 1 ? 'group' : 'one'}`, f);
      }
    // How often constraints appear: none in the combat sweep (no fight names one); the sample of generated missions.
    const missionBase = await careerBase('soldier', 50, 'svm-missions');
    const capable: Record<string, number> = {};
    const M = 4000;
    for (let i = 0; i < M; i++) {
      const t = pickMissionType(missionBase, (i + 0.5) / M);
      for (const st of MISSION_TYPES[t.id]?.stages ?? []) if (st.kind === 'fight' && MISSION_CONSTRAINTS[`${t.id}:${st.id}`]) capable[t.id] = (capable[t.id] ?? 0) + 1;
    }
    const capableN = Object.values(capable).reduce((a, b) => a + b, 0);
    const constraintFights = Object.entries(T.rows).filter(([k]) => k.includes('constraint')).reduce((a, [, r]) => a + r.n, 0);
    const pct = (a: number, b: number): string => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;
    console.log(
      [
        `SITH VS MUNDANE: ${fights} fights in ${((Date.now() - t0) / 1000).toFixed(1)} s (${N} fights x ${SITH_PER_ROW} generated Sith a row); player fighting levels ${Object.entries(levels).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}`,
        '',
        'Issues (broken behaviour):',
        ...(T.issues.length ? [...new Set(T.issues)].slice(0, 20).map((x) => `  ${x}`) : ['  none']),
        '',
        'Rows (win = the player won; holds, broken = per fight; fatal = fights where a hold took the victim out):',
        ...Object.entries(T.rows).map(([k, r]) => rowLine(k, r)),
        '',
        'Holds by Sith kind and solo or partner (taken, broken by the victim, a partner or the constraint, fatal):',
        ...Object.entries(T.holds).map(([k, h]) => `  ${k.padEnd(34)} taken ${String(h.taken).padStart(5)}  broken by victim ${String(h.brokenVictim).padStart(4)} (${pct(h.brokenVictim, h.taken)})  by partner ${String(h.brokenPartner).padStart(4)} (${pct(h.brokenPartner, h.taken)})  by constraint ${String(h.brokenConstraint).padStart(3)}  fatal ${String(h.fatal).padStart(4)} (${pct(h.fatal, h.taken)}; ${h.fatalFirst} on the hold's first exchange)`),
        '',
        'Interrupt attempts by means (each held exchange after the first; broke = the hold broke that exchange):',
        ...Object.entries(T.means).sort().map(([k, m]) => `  ${k.padEnd(52)} ${String(m.n).padStart(6)}  broke ${pct(m.broke, m.n).padStart(6)}`),
        '',
        'Warriors and acolytes: blade pride share and the exchange of the first Force action (one on one, and against a group):',
        ...Object.entries(T.warriors).sort().map(([k, w]) => `  ${k.padEnd(44)} n ${String(w.n).padStart(5)}  pride ${pct(w.pride, w.n).padStart(6)}  first Force at exchange ${(w.firstSum / Math.max(1, w.firstN)).toFixed(1).padStart(5)} (mean of ${w.firstN})  never used the Force ${pct(w.never, w.n)}  median (a fight ended first = later) ${median(w.firsts)}`),
        '',
        'Jetpack recovery (a lit Z-6, thrust +5; each Sith Push or Pull on the player):',
        ...Object.entries(T.jet).sort().map(([k, j]) => `  ${k.padEnd(40)} pushes ${String(j.n).padStart(5)}  attempted ${String(j.attempted).padStart(5)}  succeeded ${String(j.success).padStart(5)} (${pct(j.success, j.attempted)})${Object.keys(j.refused).length ? `  no attempt: ${Object.entries(j.refused).map(([w, n]) => `${w} ${n}`).join('; ')}` : ''}`),
        '',
        `Constraints: ${constraintFights} of ${fights} fights here (only the constraint rows name one); 0 in the combat sweep. Generated missions (${M}, a soldier at 30): ${capableN} (${pct(capableN, M)}) have a fight stage that may carry one (${Object.entries(capable).map(([k, n]) => `${k} ${n}`).join(', ')}); at its chance (${Object.values(MISSION_CONSTRAINTS).map((c) => c.chance).join('/')}) and only with a named Force user among that fight's foes, which no generated mission fight fields: realised 0.`,
      ].join('\n'),
    );
    expect([...new Set(T.issues)]).toEqual([]);
  }, 3_600_000);
});
