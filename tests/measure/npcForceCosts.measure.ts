// m9-npc-force-costs (Jared, 5 Dec 2026; reports/m9-npc-force-costs.md): Force action costs against the Force pool, for generated
// Jedi and Sith by rank, the canon figures with sheets, and the created player. Measurement only: reads the real generators and the
// real load formulas (forceMeter.ts, combatForce.ts, forceDefense.ts, duel.ts) and changes nothing.
// On demand: npx vitest run --config vitest.measure.config.ts npcForceCosts  (writes NPC_FORCE_COSTS_OUT, default npc-force-costs.json)
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { CANON_NPCS } from '../../src/data/canonNpcs';
import { FORCE_BASE_LOAD, FORCE_EFFORT, FORCE_METER, type ForceEffort } from '../../src/data/health.config';
import { MIND_TRICK_COMBAT, SABER_THROW } from '../../src/data/forceResistance.config';
import { RAISED, REFLEX } from '../../src/data/forceDefense.config';
import { OBJECT_SIZE_RULES } from '../../src/data/terrain';
import { PRECOG, SHATTERPOINT_COMBAT } from '../../src/data/combat.config';
import { MEDITATION_FORCE_RECOVERY, REST_RECOVERY } from '../../src/data/progression.config';
import { loadoutFor } from '../../src/data/weapons';
import { absDayFromDate } from '../../src/engine/calendar';
import { combatIntegration } from '../../src/engine/combatForce';
import { forceLoadPerUse } from '../../src/engine/forceMeter';
import { rollNpcInputs } from '../../src/engine/npcGen';
import { buildPlayerFighter, fighterFromLevels } from '../../src/features/combat/build';
import { canonFigureLevelsAt, npcLevelsFor } from '../../src/features/npcs/selectors';
import { selectCI, selectLevelExact } from '../../src/features/progression/selectors';
import { TEST_START_DATE } from '../support/dates';
import { createMemoryStorage } from '../../src/persist/storage';
import { REGISTRY } from '../../src/state/registry';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput, type TestStartRank } from '../../src/turn/testStart';

const YEAR = -3661;

/** A created character (as tests/support/fightHarness devCharacter: the real creation path). */
async function created(rank: TestStartRank, age: number) {
  const input = testStartInput({ name: 'Test', rank, age, startDate: TEST_START_DATE, startSecond: DEFAULT_START_SECOND });
  return (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: `fc-${rank}-${age}`, branchId: 'b' }, 'fc')).state;
}
const N = 240;

/** One character's inputs: its levels, its pool, its CI by ability (null = no CI: NPCs have none). */
interface Sheet {
  levels: (id: string) => number;
  pool: number;
  ci: ((ability: string) => number) | null;
  barrier: number;
  bubble: number;
}

/** The actions measured: [label, cost(sheet)]. Every cost reads the same formula the game uses at that call site. */
const ACTIONS: readonly (readonly [string, (s: Sheet) => number | null])[] = (() => {
  // The duel's own load (combatForce.ts resolveForceAction): base x effort x mastery x CI strain (NPCs: no CI, factor 1).
  const act = (base: number, ability: string, effort: ForceEffort = 'standard') => (s: Sheet) => {
    const lvl = s.levels(ability);
    if (lvl <= 0) return null;
    const strain = s.ci ? combatIntegration(lvl, s.ci(ability)).strainMult : 1;
    return forceLoadPerUse(base, effort, lvl, strain);
  };
  // A raised shield is a Force action: its level is the Force Barrier skill (FORCE_ACTION_ABILITY), the shield must be held.
  const shield = (base: number, which: 'barrier' | 'bubble') => (s: Sheet) => {
    const lvl = s.levels('forceBarrier');
    if ((which === 'barrier' ? s.barrier : s.bubble) <= 0 || lvl <= 0) return null;
    const strain = s.ci ? combatIntegration(lvl, s.ci('forceBarrier')).strainMult : 1;
    return forceLoadPerUse(base, 'standard', lvl, strain);
  };
  // forceDefense.ts reflexLoad and sustainLoad: no CI factor.
  const plain = (base: number, which: 'barrier' | 'bubble') => (s: Sheet) => {
    const st = which === 'barrier' ? s.barrier : s.bubble;
    return st > 0 ? forceLoadPerUse(base, 'standard', st) : null;
  };
  return [
    ['barrier raised (1st exchange)', shield(0.2, 'barrier')],
    ['barrier held, per exchange', plain(RAISED.sustain.barrier, 'barrier')],
    ['bubble raised (1st exchange)', shield(0.5, 'bubble')],
    ['bubble held, per exchange', plain(RAISED.sustain.bubble, 'bubble')],
    ['reflex barrier', plain(REFLEX.load.barrier, 'barrier')],
    ['reflex bubble', plain(REFLEX.load.bubble, 'bubble')],
    ['Push', act(FORCE_BASE_LOAD['forcePush']!, 'forcePush')],
    ['Push heavy', act(FORCE_BASE_LOAD['forcePush']!, 'forcePush', 'heavy')],
    ['Push all-out', act(FORCE_BASE_LOAD['forcePush']!, 'forcePush', 'allOut')],
    ['Pull', act(FORCE_BASE_LOAD['telekinesis']!, 'telekinesis')],
    ['Speed (move)', (s) => (s.levels('forceSpeed') > 0 ? FORCE_BASE_LOAD['forceSpeed']! : null)],
    ['Jump (move)', (s) => (s.levels('forceJump') > 0 ? FORCE_BASE_LOAD['forceJump']! : null)],
    ['Lightning', act(FORCE_BASE_LOAD['forceLightning']!, 'forceLightning')],
    ['Choke', act(FORCE_BASE_LOAD['forceChoke']!, 'forceChoke')],
    ['Force throw, small', act(OBJECT_SIZE_RULES.small.forceLoad, 'telekinesis')],
    ['Force throw, medium', act(OBJECT_SIZE_RULES.medium.forceLoad, 'telekinesis')],
    ['Force throw, large', act(OBJECT_SIZE_RULES.large.forceLoad, 'telekinesis')],
    ['saber throw', act(SABER_THROW.baseLoad, 'telekinesis')],
    ['saber recall', act(SABER_THROW.recallLoad, 'telekinesis')],
    ['mind trick', act(MIND_TRICK_COMBAT.baseLoad, 'mindTrick')],
    ['precognition (per fire)', (s) => (s.levels('forceSense') > 0 ? PRECOG.load : null)],
    ['shatterpoint strike', (s) => (s.levels('forceSense') > 0 ? SHATTERPOINT_COMBAT.forceLoad : null)],
    // A pair: the deliberate barrier's raise plus one heavy escape Push (both through the duel's formula).
    ['PAIR barrier + escape Push', (s) => sum(shield(0.2, 'barrier')(s), act(FORCE_BASE_LOAD['forcePush']!, 'forcePush')(s))],
    ['PAIR barrier + heavy escape Push', (s) => sum(shield(0.2, 'barrier')(s), act(FORCE_BASE_LOAD['forcePush']!, 'forcePush', 'heavy')(s))],
    ['PAIR reflex barrier + escape Push', (s) => sum(plain(REFLEX.load.barrier, 'barrier')(s), act(FORCE_BASE_LOAD['forcePush']!, 'forcePush')(s))],
  ];
})();
const sum = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : a + b);

const LEVELS_SHOWN = ['forceControl', 'willpower', 'forceSense', 'forcePush', 'telekinesis', 'forceBarrier', 'forceLightning', 'forceChoke', 'forceSpeed', 'forceJump', 'forceHealSelf', 'forceAbsorb', 'mindTrick'];

interface Row {
  name: string;
  n: number;
  pool: Stat;
  levels: Record<string, Stat>;
  costs: Record<string, { known: number; cost: Stat; pct: Stat; fit: Stat } | null>;
}
interface Stat {
  p10: number;
  med: number;
  p90: number;
}

function stat(xs: number[]): Stat {
  const s = [...xs].sort((a, b) => a - b);
  const q = (p: number): number => {
    if (!s.length) return NaN;
    const i = p * (s.length - 1);
    const lo = Math.floor(i);
    const hi = Math.ceil(i);
    return s[lo]! + (s[hi]! - s[lo]!) * (i - lo);
  };
  return { p10: q(0.1), med: q(0.5), p90: q(0.9) };
}

function rowOf(name: string, sheets: readonly Sheet[]): Row {
  const levels: Record<string, Stat> = {};
  for (const id of LEVELS_SHOWN) levels[id] = stat(sheets.map((s) => s.levels(id)));
  levels['barrier strength'] = stat(sheets.map((s) => s.barrier));
  levels['bubble strength'] = stat(sheets.map((s) => s.bubble));
  const costs: Row['costs'] = {};
  for (const [label, fn] of ACTIONS) {
    const known = sheets.map((s) => ({ s, c: fn(s) })).filter((x): x is { s: Sheet; c: number } => x.c !== null && x.c > 0);
    costs[label] = known.length
      ? { known: known.length / sheets.length, cost: stat(known.map((x) => x.c)), pct: stat(known.map((x) => (100 * x.c) / x.s.pool)), fit: stat(known.map((x) => Math.floor(x.s.pool / x.c + 1e-9))) }
      : null;
  }
  return { name, n: sheets.length, pool: stat(sheets.map((s) => s.pool)), levels, costs };
}

function npcSheet(levels: Readonly<Record<string, number>>, archetype: string): Sheet {
  const f = fighterFromLevels('x', 'x', levels, loadoutFor(archetype, null), { minion: false, vitalityLost: 0, wounds: [], lasting: [], shatterpoint: 0, lightSide: true, archetype });
  return { levels: (id) => levels[id] ?? 0, pool: f.caps.f, ci: null, barrier: f.defense?.barrier ?? 0, bubble: f.defense?.bubble ?? 0 };
}

it('measures Force action costs against the pool', async () => {
  const today = absDayFromDate({ year: YEAR, month: 1, day: 2 });
  const rows: Row[] = [];
  // Generated NPCs by role and archetype (the real generator: rollNpcInputs -> npcLevelsFor -> fighterFromLevels).
  const ROLES: readonly [string, string, string, number, readonly string[]][] = [
    ['Jedi Padawan', 'padawan', 'jediOrder', 16, ['jediGuardian', 'jediConsular', 'jediSentinel']],
    ['Jedi Knight', 'jediKnight', 'jediOrder', 30, ['jediGuardian', 'jediConsular', 'jediSentinel']],
    ['Jedi Master', 'jediMaster', 'jediOrder', 50, ['jediGuardian', 'jediConsular', 'jediSentinel']],
    ['Sith acolyte', 'sithAcolyte', 'sith', 16, ['sithWarrior', 'sithInquisitor']],
    ['Sith Lord', 'sithLord', 'sith', 40, ['sithWarrior', 'sithInquisitor']],
    ['Sith Lord at 60', 'sithLord', 'sith', 60, ['sithWarrior', 'sithInquisitor']],
  ];
  for (const [label, role, faction, age, archs] of ROLES) {
    const by: Record<string, Sheet[]> = Object.fromEntries(archs.map((a) => [a, []]));
    let i = 0;
    // Draw until every archetype has N (the generator picks the archetype by weight).
    while (archs.some((a) => by[a]!.length < N) && i < N * 20) {
      const gen = rollNpcInputs({ campaignSeed: 'npcForceCosts', npcId: `npc:${role}:${i++}`, role, faction, age, year: YEAR });
      const list = by[gen.archetype];
      if (!list || list.length >= N) continue;
      list.push(npcSheet(npcLevelsFor(gen, 'human', age, today), gen.archetype));
    }
    for (const a of archs) rows.push(rowOf(`${label} (${a})`, by[a]!));
    rows.push(rowOf(`${label} (all)`, archs.flatMap((a) => by[a]!)));
  }
  // Canon figures with sheets, at a read date in their prime (the Clone Wars, Vader after Yavin).
  const CANON: readonly [string, RegExp, number][] = [
    ['Dooku', /dooku/i, 20],
    ['Vader', /vader/i, 0],
    ['Yoda', /^yoda$/i, 20],
    ['Palpatine', /palpatine|sidious/i, 20],
    ['Obi-Wan', /obi-wan/i, 20],
    ['Anakin', /^anakin/i, 20],
    ['Ventress', /ventress/i, 20],
    ['Windu', /windu/i, 20],
  ];
  const canonFound: Record<string, string | null> = {};
  for (const [label, re, bby] of CANON) {
    const n = CANON_NPCS.find((c) => re.test(c.name));
    canonFound[label] = n ? `${n.name} (${n.canonId}) at ${bby} BBY` : null;
    if (!n) continue;
    const lv = canonFigureLevelsAt(n, bby, absDayFromDate({ year: -bby, month: 1, day: 2 }));
    rows.push(rowOf(`canon: ${label}`, [npcSheet(lv, n.archetype)]));
  }
  // The roster holds the 3,661 BBY era's figures (and Luke): every sheeted Force user alive then, one row each, and Luke at 4 ABY.
  const yearBby = -YEAR;
  const sheeted = CANON_NPCS.filter((n) => n.anchors.some((a) => a.basis === 'sheet') && n.birthBby - yearBby >= 16 && (n.deathBby === undefined || n.deathBby <= yearBby));
  const canonRows: Row[] = [];
  for (const n of sheeted) {
    const lv = canonFigureLevelsAt(n, yearBby, today);
    if ((lv['forceControl'] ?? 0) < 20) continue;
    canonRows.push(rowOf(`canon 3,661: ${n.name} (${n.archetype}, age ${n.birthBby - yearBby})`, [npcSheet(lv, n.archetype)]));
  }
  canonRows.sort((a, b) => b.pool.med - a.pool.med);
  rows.push(...canonRows);
  const luke = CANON_NPCS.find((c) => /luke skywalker/i.test(c.name));
  if (luke) rows.push(rowOf('canon: Luke Skywalker at 4 ABY', [npcSheet(canonFigureLevelsAt(luke, -4, absDayFromDate({ year: 4, month: 1, day: 2 })), luke.archetype)]));
  // The created player (Guardian), through the real creation and the duel's fighter builder and CI.
  for (const [label, rank, age] of [
    ['player: created Padawan (16)', 'padawan', 16],
    ['player: created Knight (30)', 'knight', 30],
    ['player: created Master (50)', 'master', 50],
  ] as const) {
    const s = await created(rank, age);
    const f = buildPlayerFighter(s, true);
    rows.push(rowOf(label, [{ levels: (id) => selectLevelExact(s, id), pool: f.caps.f, ci: (id) => selectCI(s, id), barrier: f.defense?.barrier ?? 0, bubble: f.defense?.bubble ?? 0 }]));
  }
  const out = process.env['NPC_FORCE_COSTS_OUT'] ?? 'npc-force-costs.json';
  writeFileSync(
    out,
    JSON.stringify(
      {
        year: YEAR,
        perArchetype: N,
        constants: { FORCE_BASE_LOAD, FORCE_EFFORT, FORCE_METER, REFLEX: REFLEX.load, RAISED: RAISED.sustain, PRECOG: PRECOG.load, SHATTERPOINT: SHATTERPOINT_COMBAT.forceLoad, REST_RECOVERY: REST_RECOVERY.f, MEDITATION_FORCE_RECOVERY },
        canonFound,
        rows,
      },
      null,
      1,
    ),
  );
});
