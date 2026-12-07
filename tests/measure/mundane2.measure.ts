// m9-overnight 4.3 and 4.7 (m9-sith-vs-mundane2): a soldier's real chance against Force users. Four non-Force types (ordinary soldier,
// veteran, regular Mandalorian, Mandalorian elite) against six Force users (a Sith acolyte at its own level; a Knight-level Warrior and
// Inquisitor and a generated Jedi Knight at a matched fighting level; a Lord-level Warrior and Inquisitor 20 above), alone and with one
// partner of the same type (the partner beside the player: its attack breaks holds, and its +2 help). TOOLS=off is the "before" pattern
// (fight on, break holds), for the commit before part 4. N foes a row (default 20), 2 fights each.
// Run: npx vitest run --config vitest.measure.config.ts tests/measure/mundane2.measure.ts --silent=false
import { it } from 'vitest';
import type { DuelState, Fighter } from '../../src/engine/duel';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { createMemoryStorage } from '../../src/persist/storage';
import { createCampaign, DEFAULT_START_SECOND } from '../../src/turn/campaign';
import { testStartInput } from '../../src/turn/testStart';
import { buildPlayerFighter } from '../../src/features/combat/build';
import { runFight, type Pattern } from '../support/fightHarness';
import { TEST_START_DATE } from '../support/dates';
import * as MUNDANE from '../../src/data/mundane.config';
import { MANDALORIAN_KIT } from '../../src/data/mundane.config';
import { PARTNER, VIBROBLADE, WHIPCORD } from '../../src/data/mundane.config';
import { mandalorianKinetic } from '../../src/data/weapons';
import { kitDraws } from '../../src/features/combat/mundane';
import { whipcordReady } from '../../src/engine/mandoKit';

// Exploring values (tuning only): TUNE='{"AREA_ATTACK.severity.fragGrenade":2,"BESKAR.defence":5}' sets config values for this run.
for (const [path, v] of Object.entries(JSON.parse(process.env['TUNE'] ?? '{}') as Record<string, unknown>)) {
  const keys = path.split('.');
  let o = MUNDANE as unknown as Record<string, Record<string, unknown>>;
  for (const k of keys.slice(0, -1)) o = o[k] as unknown as Record<string, Record<string, unknown>>;
  (o as Record<string, unknown>)[keys[keys.length - 1]!] = v;
}

const N = Number(process.env['N'] ?? 20);
/**
 * The measured elite type's Melee against its fighting level (m9-mandalorian-kit 9; a measure kit value, as its Tactics 75): 8 below. Trained
 * in the blade, but the blaster is its weapon; at its full level a Knight won 58% against one (target 70-75), at 20 below 94%.
 */
const ELITE_MELEE = -8;
// The place (m9-mandalorian-kit): open ground by default; PLACE=heavy (the cover tag) or light (crates).
const TERRAIN = ({ open: ['flatFloor'], heavy: ['cover'], light: ['crates'] } as Record<string, string[]>)[process.env['PLACE'] ?? 'open']!;
const KIND_LIST = process.env['KINDS']?.split(',');
const TOOLS = process.env['TOOLS'] !== 'off';

interface Kind { id: string; label: string; step?: boolean; tactics: number; armor: 'medium' | 'heavy'; beskar: boolean; means: string[]; counts: Record<string, number>; jetpack: boolean; mando?: 'regular' | 'elite' }
const KINDS: Kind[] = [
  { id: 'ordinary', label: 'ordinary soldier (low Tactics, no area weapons)', tactics: 25, armor: 'medium', beskar: false, means: [], counts: {}, jetpack: false },
  { id: 'veteran', label: 'veteran (good kit, area weapons, Tactics 60)', tactics: 60, armor: 'heavy', beskar: false, means: ['thermalDetonator', 'fragGrenade'], counts: { thermalDetonator: 2, fragGrenade: 2 }, jetpack: false },
  { id: 'mando', label: 'regular Mandalorian (Mandalorian kit, Tactics 45)', tactics: 45, armor: 'heavy', beskar: true, means: ['flamethrower', 'rocket', 'thermalDetonator'], counts: { ...MANDALORIAN_KIT.regular }, jetpack: true, mando: 'regular' },
  { id: 'elite', step: true, label: 'Mandalorian elite (full kit, Tactics 75)', tactics: 75, armor: 'heavy', beskar: true, means: ['flamethrower', 'rocket', 'thermalDetonator'], counts: { ...MANDALORIAN_KIT.elite }, jetpack: true, mando: 'elite' },
];
const FOES: { id: string; label: string; role: string; faction: string; archetype?: string; age: number; gap: number | null }[] = [
  { id: 'acolyte', label: 'Sith acolyte (its own level)', role: 'sithAcolyte', faction: 'sithEmpire', age: 18, gap: null },
  { id: 'kWarrior', label: 'Knight-level Sith Warrior (matched)', role: 'sithLord', faction: 'sithEmpire', archetype: 'sithWarrior', age: 35, gap: 0 },
  { id: 'kInquisitor', label: 'Knight-level Sith Inquisitor (matched)', role: 'sithLord', faction: 'sithEmpire', archetype: 'sithInquisitor', age: 35, gap: 0 },
  { id: 'jedi', label: 'generated Jedi Knight (matched)', role: 'jediKnight', faction: 'jediOrder', age: 32, gap: 0 },
  { id: 'lWarrior', label: 'Lord-level Sith Warrior (+20)', role: 'sithLord', faction: 'sithEmpire', archetype: 'sithWarrior', age: 50, gap: 20 },
  { id: 'lInquisitor', label: 'Lord-level Sith Inquisitor (+20)', role: 'sithLord', faction: 'sithEmpire', archetype: 'sithInquisitor', age: 50, gap: 20 },
];

async function soldier(): Promise<GameState> {
  const input = testStartInput({ name: 'Trooper', rank: 'knight', age: 30, startDate: TEST_START_DATE, startSecond: DEFAULT_START_SECOND, archetype: 'soldier' });
  return (await createCampaign(REGISTRY, createMemoryStorage(), input, { campaignId: 'mundane2', branchId: 'b' }, 'h')).state;
}

function addFoe(base: GameState, f: (typeof FOES)[number], j: number, level: number): { s: GameState; id: string } {
  const name = `Foe ${f.id} ${j}`;
  let s = applyEvents(REGISTRY, base, [{ type: 'npcIntroduced', name, species: 'human', faction: f.faction, role: f.role, ageApprox: f.age, description: '' }], { source: 'ai' }).state;
  const id = Object.values(s.npcs.byId).find((x) => x.name === name)!.id;
  s = applyEvents(REGISTRY, s, [{ type: 'npcGenerated', npcRef: id }], { source: 'engine' }).state;
  if (f.archetype) s = applyEvents(REGISTRY, s, [{ type: 'devNpcArchetypeSet', npcRef: id, archetype: f.archetype }], { source: 'dev' }).state;
  if (f.gap !== null) s = applyEvents(REGISTRY, s, [{ type: 'devNpcLevelsSet', npcRef: id, level: Math.max(5, Math.round((level + f.gap) * 10) / 10) }], { source: 'dev' }).state;
  return { s, id };
}

const kitted = (k: Kind, partner: boolean, level: number, seed: string) => (d: DuelState): DuelState => {
  const up = k.step ? MUNDANE.ELITE.step : 0;
  // The Mandalorian kit (m9-mandalorian-kit, both directions): the doctrine, a vibroblade at the matched level (an elite's vambraces and its
  // beskar blade by share), a whipcord, a slugthrower by KINETIC_CARRY.
  const u = kitDraws(seed);
  const elite = k.mando === 'elite';
  const kin = k.mando ? mandalorianKinetic(elite, u[2], u[3]) : null;
  const material = elite && u[1] < VIBROBLADE.eliteResistantShare ? 'beskar' : 'ordinary';
  const mando = k.mando ? { doctrine: 'mandalorian' as const, blade: { name: `${material === 'ordinary' ? '' : 'beskar '}vibroblade`, material, level: d.a.level + up + (elite ? Number(process.env['ELITE_MELEE'] ?? ELITE_MELEE) : 0) }, ...(elite ? { bladeGuard: true } : {}), whipcord: elite ? WHIPCORD.uses.elite : WHIPCORD.uses.regular, ...(kin ? { kinetic: kin } : {}) } : {};
  const a: Fighter = {
    ...d.a,
    ...mando,
    level: d.a.level + up,
    tactics: k.tactics,
    armor: k.armor,
    saberResistant: k.beskar,
    ...(k.means.length ? { interrupts: { means: [...k.means, 'blaster'] as never, left: { ...k.counts } as never } } : {}),
    ...(k.jetpack ? { jetpack: { model: 'twinThruster', thrust: 6, lit: true } } : {}),
    ...(partner ? { partner: { name: 'Partner', level: level + up, weapon: 'blasterRifle', means: k.means as never }, help: { source: 'help from Partner', value: PARTNER.helpBetweenMundane } } : {}),
  } as Fighter;
  return { ...d, a };
};

const stats = { whipThrown: 0, whipBound: 0, slugBlocked: 0, slugLanded: 0, sprays: 0, bladesLost: 0, backOffs: 0, backOffFails: 0, pushHeld: 0, pushShoved: 0, pushDriven: 0, area: 0, areaHit: 0, areaClear: 0, areaBarrier: 0, areaTorn: 0, pushedBack: 0, gambit: 0, gambitOk: 0, gambitHurtPc: 0, rangeHeld: 0, rangeTried: 0, beskarHeld: 0, beskarHeldMiss: 0, precision: 0, precisionHit: 0, holds: 0, broken: 0, regripBlocked: 0 };

/** The player with tools: break a hold first; a last-ditch gambit in blade reach when badly hurt; an area weapon every other turn when one reaches; else fight on. */
const toolPattern: Pattern = (t, d) => {
  if (d.hold?.victimId === d.a.id) return { action: 'continue' };
  const foe = d.opponents[d.target];
  const band = foe?.band;
  const hurt = d.a.vitality <= 0.35 * d.a.maxVitality;
  const charges = (['thermalDetonator', 'fragGrenade'] as const).some((m) => (d.a.interrupts?.left?.[m] ?? 0) > 0);
  if (TOOLS && hurt && charges && (band === undefined || band === 'engaged') && (d.a.tactics ?? 0) >= 45) return { action: 'gambit' };
  // The whipcord (m9-mandalorian-kit 4), by the NPC's policy (WHIPCORD.chance, about one exchange in three, here every third turn; none with a
  // partner beside it, as an NPC keeps fire on the Force user with an ally standing): at a Force user at close or short range.
  if (TOOLS && t % 3 === 1 && !d.a.partner && whipcordReady(d.a, band) && !foe?.bound) return { action: 'whipcord' };
  if (TOOLS && t % 2 === 0 && d.a.interrupts) {
    const order = ['thermalDetonator', 'rocket', 'flamethrower', 'fragGrenade'] as const;
    for (const m of order) {
      const ok = d.a.interrupts.means.includes(m as never) && (!['thermalDetonator', 'fragGrenade'].includes(m) || (d.a.interrupts.left?.[m as never] ?? 0) > 0) && (m !== 'flamethrower' || band === undefined || band === 'engaged' || band === 'close');
      if (ok) return { action: 'area', means: m };
    }
  }
  return { action: 'continue' };
};

it('a soldier against Force users', async () => {
  const t0 = Date.now();
  const base = await soldier();
  const pcLevel = buildPlayerFighter(base).level;
  const rows: string[] = [`player fighting level ${pcLevel.toFixed(1)}; tools ${TOOLS ? 'on' : 'off'}; ${N} foes x 2 fights a row`, '| type | foe | alone win % | partner win % | alone: fights ending in escape |', '|---|---|---|---|---|'];
  const summary: string[] = ['| type | matched Knight-level foes, alone % | with a partner % |', '|---|---|---|'];
  for (const k of KINDS.filter((x) => !KIND_LIST || KIND_LIST.includes(x.id))) {
    const matched = { alone: 0, partner: 0, n: 0 };
    for (const f of FOES.filter((x) => process.env['MATCHED'] !== '1' || x.gap === 0)) {
      const cell = (partner: boolean): { win: number; n: number } => {
        let win = 0;
        let n = 0;
        for (let j = 0; j < N; j++) {
          const { s, id } = addFoe(base, f, j, pcLevel);
          for (let rep = 0; rep < 2; rep++) {
            const r = runFight(s, { opponentRefs: [id], stakes: 'lethal', terrainTags: TERRAIN, setup: kitted(k, partner, pcLevel, `m2:${k.id}:${j}`) }, toolPattern, `m2:${k.id}:${f.id}:${partner}:${j}:${rep}`, 300);
            n++;
            if (r.outcome === 'won') win++;
            for (const rec of r.log) {
              const ar = (rec as { area?: { result: string } }).area;
              if (ar) {
                stats.area++;
                if (ar.result === 'hit') stats.areaHit++;
                if (ar.result === 'clear') stats.areaClear++;
                if (ar.result === 'barrier') stats.areaBarrier++;
                if (ar.result === 'torn') stats.areaTorn++;
                if (ar.result === 'pushedBack') stats.pushedBack++;
              }
              if (rec.whipcord?.by === 'A') {
                stats.whipThrown++;
                if (rec.whipcord.hit) stats.whipBound++;
              }
              if (rec.slug && rec.striker === 'A') stats[rec.slug === 'blocked' ? 'slugBlocked' : 'slugLanded']++;
              if (rec.sprayed) stats.sprays++;
              if (rec.bladeLost === 'pc') stats.bladesLost++;
              if (rec.force?.side === 'B' && rec.force.outcome === 'coverHeld') stats.pushHeld++;
              if (rec.force?.side === 'B' && rec.force.outcome === 'coverShoved') stats.pushShoved++;
              if (rec.force?.side === 'B' && rec.notes[0]?.includes('driven into')) stats.pushDriven++;
              for (const nt of rec.notes) {
                if (/^Trooper falls back to the next cover/.test(nt)) stats.backOffs++;
                if (/gets inside before Trooper can fall back/.test(nt)) stats.backOffFails++;
              }
              const g = (rec as { gambit?: { ok: boolean } }).gambit;
              if (g) {
                stats.gambit++;
                if (g.ok) stats.gambitOk++;
              }
              for (const nt of rec.notes) {
                if (/keeps .* at .*: the closing move is held off/.test(nt)) {
                  stats.rangeHeld++;
                  stats.rangeTried++;
                }
                else if (/closes despite .* fire and footwork/.test(nt)) stats.rangeTried++;
              }
              const b = (rec as { beskar?: string }).beskar;
              if (b === 'held') {
                stats.beskarHeld++;
                if (!(rec.hit && !rec.hit.avoided && rec.hit.severity)) stats.beskarHeldMiss++;
              }
              if (b === 'gaps') {
                stats.precision++;
                if (rec.hit && !rec.hit.avoided && rec.hit.severity) stats.precisionHit++;
              }
              const h = rec.force?.held;
              if (h && h.exchange === 1) stats.holds++;
              if (h?.result === 'broken') stats.broken++;
            }
          }
        }
        return { win, n };
      };
      const alone = cell(false);
      const withP = cell(true);
      rows.push(`| ${k.label} | ${f.label} | ${((100 * alone.win) / alone.n).toFixed(1)} | ${((100 * withP.win) / withP.n).toFixed(1)} | |`);
      if (f.gap === 0) {
        matched.alone += alone.win;
        matched.partner += withP.win;
        matched.n += alone.n;
      }
    }
    summary.push(`| ${k.label} | ${((100 * matched.alone) / matched.n).toFixed(1)} | ${((100 * matched.partner) / matched.n).toFixed(1)} |`);
  }
  console.log(summary.join('\n'));
  console.log(rows.join('\n'));
  console.log(`STATS ${JSON.stringify(stats)}`);
  console.log(`runtime ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}, 14_400_000);
