// m9-overnight-followup item 3: both directions. A Force-user player (a Jedi Knight, a Sith Lord; each using the Force as an NPC of its
// archetype would, forceMirror) against the four soldier types of mundane2 at the player's fighting level, one soldier and a pair. The
// soldiers carry mundane2's kits (Tactics, armour, beskar, area weapons and charges, a lit jetpack). N soldiers (or pairs) a row, 2 fights
// each. m9-mandalorian-kit (D-738): the soldiers are matched to the player's fighting level for real (devNpcLevelsSet refuses a soldier, who
// has no lightsaber form: before, they fought at their generated levels), the Mandalorians carry the new kit (doctrine, a vibroblade at the
// matched level, a whipcord, a slugthrower by KINETIC_CARRY, an elite's vambraces), and each row is measured in a place: open ground
// (PLACES=open, the default list is all three), heavy cover (the cover tag) or light cover (crates).
// Run: npx vitest run --config vitest.measure.config.ts tests/measure/mundane3.measure.ts --silent=false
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
import { MANDALORIAN_KIT, VIBROBLADE, WHIPCORD } from '../../src/data/mundane.config';
import { mandalorianKinetic } from '../../src/data/weapons';
import { kitDraws } from '../../src/features/combat/mundane';

// Exploring values (tuning only): TUNE='{"NPC_TOOLS.areaChance":0.3}' sets config values for this run.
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
const PLACES: Record<string, string[]> = { open: ['flatFloor'], heavy: ['cover'], light: ['crates'] };
const PLACE_LIST = (process.env['PLACES'] ?? 'open,heavy,light').split(',');
const KIND_LIST = process.env['KINDS']?.split(',');
const PLAYER_LIST = process.env['PLAYERS']?.split(',');

interface Kind { id: string; label: string; step?: boolean; tactics: number; armor: 'medium' | 'heavy'; beskar: boolean; means: string[]; counts: Record<string, number>; jetpack: boolean; faction: string; mando?: 'regular' | 'elite' }
const KINDS: Kind[] = [
  { id: 'ordinary', label: 'ordinary soldier', tactics: 25, armor: 'medium', beskar: false, means: [], counts: {}, jetpack: false, faction: 'republic' },
  { id: 'veteran', label: 'veteran', tactics: 60, armor: 'heavy', beskar: false, means: ['thermalDetonator', 'fragGrenade'], counts: { thermalDetonator: 2, fragGrenade: 2 }, jetpack: false, faction: 'republic' },
  { id: 'mando', label: 'regular Mandalorian', tactics: 45, armor: 'heavy', beskar: true, means: ['flamethrower', 'rocket', 'thermalDetonator'], counts: { ...MANDALORIAN_KIT.regular }, jetpack: true, faction: 'mandalorians', mando: 'regular' },
  { id: 'elite', step: true, label: 'Mandalorian elite', tactics: 75, armor: 'heavy', beskar: true, means: ['flamethrower', 'rocket', 'thermalDetonator'], counts: { ...MANDALORIAN_KIT.elite }, jetpack: true, faction: 'mandalorians', mando: 'elite' },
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

const kitted = (k: Kind, lvl: number, seed: string) => (d: DuelState): DuelState => ({
  ...d,
  opponents: d.opponents.map((o, i) => {
    // The Mandalorian kit (m9-mandalorian-kit): a vibroblade at the matched level (Mandalorians train the blade as the blaster), an elite's
    // vambraces and its beskar or cortosis blade by share, a whipcord, a slugthrower by KINETIC_CARRY; the doctrine.
    const u = kitDraws(`${seed}:${i}`);
    const lv = (process.env['MATCH'] === 'off' ? o.level : lvl) + (k.step ? MUNDANE.ELITE.step : 0);
    const elite = k.mando === 'elite';
    const kin = k.mando ? mandalorianKinetic(elite, u[2], u[3]) : null;
    const material = elite && u[1] < VIBROBLADE.eliteResistantShare ? 'beskar' : 'ordinary';
    const mando = k.mando
      ? { doctrine: 'mandalorian' as const, blade: { name: `${material === 'ordinary' ? '' : 'beskar '}vibroblade`, material, level: lv + (elite ? Number(process.env['ELITE_MELEE'] ?? ELITE_MELEE) : 0) }, ...(elite ? { bladeGuard: true } : {}), whipcord: elite ? WHIPCORD.uses.elite : WHIPCORD.uses.regular, ...(kin ? { kinetic: kin } : {}) }
      : {};
    const { kinetic: _k, blade: _b, bladeGuard: _g, whipcord: _w, doctrine: _d, holstered: _h, ...plain } = o;
    return {
    ...plain,
    ...mando,
    // Matched for real (m9-mandalorian-kit): the player's fighting level, the elite above it by ELITE.step; the blaster in hand.
    level: lv,
    skillId: 'blaster',
    weapon: k.mando ? 'blasterPistol' : o.weapon === 'unarmed' ? 'blasterRifle' : o.weapon,
    tactics: k.tactics,
    armor: k.armor,
    saberResistant: k.beskar,
    ...(k.means.length ? { interrupts: { means: [...k.means, 'blaster'] as never, left: { ...k.counts } as never } } : { interrupts: undefined }),
    ...(k.jetpack ? { jetpack: { model: 'twinThruster', thrust: 6, lit: true } } : { jetpack: undefined }),
  } as Fighter;
  }),
});

it('a Force-user player against soldiers', async () => {
  const t0 = Date.now();
  const detail: string[] = [];
  const rows: string[] = [`${N} soldiers (or pairs) x 2 fights a row`, '| place | player | soldier type | alone win % | pair win % |', '|---|---|---|---|---|'];
  for (const place of PLACE_LIST) {
  for (const p of PLAYERS.filter((x) => !PLAYER_LIST || PLAYER_LIST.includes(x.id))) {
    const base = await player(p.archetype);
    const lvl = buildPlayerFighter(base).level;
    // The player strikes at the gaps once beskar has held against its saber, as an NPC saber user does (m9-overnight 4.2f); else the
    // NPC policy's Force choices (forceMirror).
    const mirror = forceMirror(base);
    const pattern: typeof mirror = (t, d) => (!d.a.precision && d.log.some((r) => r.beskar === 'held' && r.striker === 'A') ? { action: 'precision' } : mirror(t, d));
    for (const k of KINDS.filter((x) => !KIND_LIST || KIND_LIST.includes(x.id))) {
      const cell = (count: number): string => {
        let win = 0;
        let n = 0;
        const c: Record<string, number> = {};
        const add = (key: string, v = 1): void => {
          c[key] = (c[key] ?? 0) + v;
        };
        for (let j = 0; j < N; j++) {
          const { s, ids } = addSoldiers(base, k, j, count, lvl);
          for (let rep = 0; rep < 2; rep++) {
            const r = runFight(s, { opponentRefs: ids, stakes: 'lethal', terrainTags: PLACES[place]!, setup: kitted(k, lvl, `${p.id}:${k.id}:${count}:${j}`) }, pattern, `m3:${p.id}:${k.id}:${count}:${j}:${rep}`, 300);
            n++;
            if (r.outcome === 'won') win++;
            for (const rec of r.log) {
              const ar = rec.area;
              if (ar && rec.striker === 'B') add(`area ${ar.result}`);
              if (rec.gambit?.by === 'B') add('gambit');
              if (rec.whipcord?.by === 'B') add(rec.whipcord.hit ? 'whipcord binds' : 'whipcord misses');
              if (rec.slug && rec.striker === 'B') add(`slug ${rec.slug}`);
              if (rec.sprayed) add('spray burns');
              if (rec.bladeLost && rec.bladeLost !== 'pc') add('vibroblade lost');
              if (rec.force?.side === 'A' && rec.force.kind === 'push') {
                add('player Pushes');
                if (rec.force.outcome === 'coverHeld') add('Push held by cover');
                if (rec.force.outcome === 'coverShoved') add('Push shoved light cover aside');
                if (rec.notes[0]?.includes('driven into')) add('Push drove the cover in');
              }
              if (rec.force?.side === 'A' && rec.force.kind === 'barrier') add('player barriers');
              for (const nt of rec.notes) {
                if (/keeps Player at .*: the closing move is held off/.test(nt)) add('distance held');
                if (/^Player closes despite/.test(nt)) add('distance lost');
                if (/falls back to the next cover/.test(nt)) add('falls back to cover');
                if (/boosts back out of blade reach on the jetpack/.test(nt)) add('jetpack boosts');
                if (/switches to a slugthrower/.test(nt)) add('switch to slugs');
              }
              if (rec.striker === 'B' && rec.band === 'engaged' && rec.notes.some((nt) => /vibro/.test(nt))) add('vibro strikes');
            }
          }
        }
        detail.push(`${place} ${p.id} ${k.id} x${count}: win ${((100 * win) / n).toFixed(1)}; ${JSON.stringify(c)}`);
        return ((100 * win) / n).toFixed(1);
      };
      const a = cell(1);
      const b = cell(2);
      rows.push(`| ${place} | ${p.label} (${lvl.toFixed(1)}) | ${k.label} | ${a} | ${b} |`);
      console.log(rows[rows.length - 1]);
    }
  }
  }
  console.log(rows.join('\n'));
  console.log(detail.join('\n'));
  console.log(`runtime ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}, 14_400_000);
