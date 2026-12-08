// m9-release A15, m9-tune A (report only): the progression gap with missions on. The six archetype lives of the lifetime suite
// (archetypeLife.ts, the same profiles; seed 0 is npc test 7's own seed, seeds 1-19 are "<id>-<n>"), once with duty off (as test:all
// runs them) and once with LIFETIME_MISSIONS=on (duty on, its missions played by the duty player). Nothing here changes a progression
// number: npm run lifegap, then LIFETIME_MISSIONS=on npm run lifegap. SEEDS (default 20) narrows it for a look, never for a tuning
// decision (CLAUDE.md rule 6).
import { ARCHETYPE_BY_ID } from '../../src/data/archetypes';
import { FRONT_PACE } from '../../src/data/progression.config';
import { DELEGATE, DETACH, SOLO } from '../../src/data/padawanSolo.config';
import { FORM_IDS } from '../../src/data/skills';
import { levelExact } from '../../src/engine/curve';
import { missionStats, resetMissionStats } from '../support/lifetime';
import type { Job } from '../support/parallelRuns';
import { runArchetype } from '../lifetime/archetypeLife';

export const GAP_ARCHETYPES = ['jediGuardian', 'jediConsular', 'jediSentinel', 'sithWarrior', 'sithInquisitor', 'soldier'] as const;
export const GAP_SEEDS = Number(process.env['SEEDS'] ?? 20);
/** FRONT_PACE_W (a JSON map of archetype id to W) runs a candidate front pace without editing the config (m9-tune3; tuning only). */
if (process.env['FRONT_PACE_W']) Object.assign(FRONT_PACE.byArchetype as Record<string, number>, JSON.parse(process.env['FRONT_PACE_W']) as Record<string, number>);
/** PADAWAN_SOLO=off (m9-padawan-solo, D-739; measurement only): no delegated roles, solo missions or detachments, to isolate them. */
if (process.env['PADAWAN_SOLO'] === 'off') {
  (DELEGATE as { max: number }).max = 0;
  (SOLO as { chance: number }).chance = 0;
  (DETACH as { chance: number }).chance = 0;
}

export interface GapRow {
  id: string;
  seed: number;
  mode: string;
  startAge: number;
  /** The main specialty's level at these ages (the day loop's year-end values). */
  main: Record<number, number>;
  forceSense: Record<number, number>;
  /** m9-tune A1: each form's level and XP at the life's end, and the levels of the skills the stage checks read. */
  forms: Record<string, { level: number; xp: number }>;
  skills: Record<string, number>;
  missions: typeof missionStats;
  /** Days with a moderate or worse wound, and days in a bacta tank, over the life. */
  woundedDays: number;
  tankDays: number;
  seconds: number;
  /** The life ended early (a death the harness could not stop): its message. The means leave such a life out and count it. */
  ended?: string;
}

const AGES = [20, 25, 30, 35, 41];
/** The skills mission stages read (missions.config APPROACHES), reported at the life's end. */
export const STAGE_SKILLS = ['charisma', 'investigation', 'stealth', 'tracking', 'piloting', 'tactics', 'intelligence', 'agility', 'willpower', 'forceSense', 'repair'] as const;
const r2 = (x: number): number => Math.round(x * 100) / 100;
const rounded = (o: Record<string, number>): Record<string, number> => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v)]));

/** LIVES (a comma list of archetype ids) narrows the run to those lives, all 20 seeds each (a candidate's look; the final run has all). */
const LIVES = process.env['LIVES']?.split(',').filter(Boolean) ?? null;

export const GAP_JOBS: Job<GapRow>[] = GAP_ARCHETYPES.filter((id) => !LIVES || LIVES.includes(id)).flatMap((id) =>
  Array.from({ length: GAP_SEEDS }, (_, n) => ({
    order: GAP_ARCHETYPES.indexOf(id) * 1000 + n,
    cost: id === 'soldier' ? 1 : 2,
    run: (): GapRow => {
      const a = ARCHETYPE_BY_ID.get(id)!;
      resetMissionStats();
      const t = Date.now();
      let r: ReturnType<typeof runArchetype>;
      try {
        r = runArchetype(a, n === 0 ? a.id : `${a.id}-${n}`);
      } catch (e) {
        // One life's end must not lose the shard's other lives (m9-tune: a death on a mission threw and took 12 more with it).
        return { id, seed: n, mode: process.env['LIFETIME_MISSIONS'] === 'on' ? 'missions on' : 'missions off', startAge: a.startAge, main: {}, forceSense: {}, forms: {}, skills: {}, missions: { ...missionStats }, woundedDays: 0, tankDays: 0, seconds: Math.round((Date.now() - t) / 1000), ended: e instanceof Error ? e.message : String(e) };
      }
      const main: Record<number, number> = {};
      const fs: Record<number, number> = {};
      for (const age of AGES) {
        const k = age - a.startAge - 1;
        if (r.mainByYear[k] !== undefined) main[age] = r2(r.mainByYear[k]!);
        const l = r.levelsByYear[k];
        if (l?.['forceSense'] !== undefined) fs[age] = r2(l['forceSense']);
      }
      const sk = r.state.progression.skills;
      const forms: GapRow['forms'] = {};
      for (const f of FORM_IDS) if ((sk[f]?.xp ?? 0) > 0) forms[f] = { level: r2(levelExact(sk[f]!.xp)), xp: Math.round(sk[f]!.xp) };
      const skills = Object.fromEntries(STAGE_SKILLS.map((k) => [k, r2(levelExact(sk[k]?.xp ?? 0))]));
      const m = missionStats;
      return {
        id,
        seed: n,
        mode: process.env['LIFETIME_MISSIONS'] === 'on' ? 'missions on' : 'missions off',
        startAge: a.startAge,
        main,
        forceSense: fs,
        forms,
        skills,
        woundedDays: Object.values(r.woundedDaysByAge).reduce((x, y) => x + y, 0),
        tankDays: r.tankDays,
        missions: { ...m, bouts: { harness: { ...m.bouts.harness }, duty: { ...m.bouts.duty } }, withdrawals: { ...m.withdrawals }, dutyTrainedHours: Math.round(m.dutyTrainedHours), types: { ...m.types }, dutyFormXp: Math.round(m.dutyFormXp), routineHours: Math.round(m.routineHours), routineFormXp: Math.round(m.routineFormXp), dutyXpBy: rounded(m.dutyXpBy), routineFormXpBy: rounded(m.routineFormXpBy) },
        seconds: Math.round((Date.now() - t) / 1000),
      };
    },
  })),
);

/** The run's means per life (the report's tables): main by age, Force Sense at 41, each form's level and XP, stage skills, mission counts. */
export function summarize(rows: readonly GapRow[]): Record<string, unknown>[] {
  const mean = (xs: readonly number[]): number => (xs.length ? r2(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);
  const out: Record<string, unknown>[] = [];
  for (const id of GAP_ARCHETYPES) {
    const ended = rows.filter((r) => r.id === id && r.ended);
    const rs = rows.filter((r) => r.id === id && !r.ended);
    if (!rs.length) continue;
    const keysOf = (pick: (r: GapRow) => Record<string, unknown>): string[] => [...new Set(rs.flatMap((r) => Object.keys(pick(r))))];
    const avg = (pick: (r: GapRow) => Record<string, number>): Record<string, number> => Object.fromEntries(keysOf(pick).map((k) => [k, mean(rs.map((r) => pick(r)[k] ?? 0))]));
    const sorted41 = rs.map((r) => r.main[41] ?? r.main[35] ?? 0).sort((a, b) => a - b);
    out.push({
      id,
      seeds: rs.length,
      ended: ended.map((r) => `seed ${r.seed}: ${r.ended}`),
      stabilized: mean(rs.map((r) => r.missions.stabilized ?? 0)),
      cared: mean(rs.map((r) => r.missions.cared ?? 0)),
      main: avg((r) => r.main),
      main41Range: [sorted41[0], sorted41[sorted41.length - 1]],
      forceSense41: mean(rs.map((r) => r.forceSense[41] ?? 0)),
      formLevel: avg((r) => Object.fromEntries(Object.entries(r.forms).map(([k, v]) => [k, v.level]))),
      formXp: avg((r) => Object.fromEntries(Object.entries(r.forms).map(([k, v]) => [k, v.xp]))),
      skills: avg((r) => r.skills),
      missions: mean(rs.map((r) => r.missions.missions)),
      failure: mean(rs.map((r) => r.missions.failure)),
      cutShort: mean(rs.map((r) => r.missions.cutShort)),
      dutyDays: mean(rs.map((r) => r.missions.dutyDays)),
      dutyFormXp: mean(rs.map((r) => r.missions.dutyFormXp)),
      dutyXpBy: avg((r) => r.missions.dutyXpBy),
      routineHours: mean(rs.map((r) => r.missions.routineHours)),
      dutyTrainedHours: mean(rs.map((r) => r.missions.dutyTrainedHours)),
      dutyFights: mean(rs.map((r) => r.missions.dutyFights)),
      postedDays: mean(rs.map((r) => r.missions.postedDays)),
      woundedDays: mean(rs.map((r) => r.woundedDays)),
      tankDays: mean(rs.map((r) => r.tankDays)),
      routineFormXp: mean(rs.map((r) => r.missions.routineFormXp)),
      routineFormXpBy: avg((r) => r.missions.routineFormXpBy),
      types: avg((r) => r.missions.types),
      // m9-tune2 items 5 and 7: the duty player's withdrawals, and bouts past 10 exchanges (harness fights and spars; duty's fights).
      withdrawTried: mean(rs.map((r) => r.missions.withdrawals?.tried ?? 0)),
      withdrawAway: mean(rs.map((r) => r.missions.withdrawals?.away ?? 0)),
      bouts: Object.fromEntries((['harness', 'duty'] as const).map((w) => [w, { bouts: mean(rs.map((r) => r.missions.bouts?.[w].bouts ?? 0)), long: mean(rs.map((r) => r.missions.bouts?.[w].long ?? 0)), ramped: mean(rs.map((r) => r.missions.bouts?.[w].ramped ?? 0)) }])),
      seconds: mean(rs.map((r) => r.seconds)),
      padawan: padawanSummary(rs),
    });
  }
  return out;
}

/**
 * m9-padawan-solo (D-739): the work of their own per Padawan-year by whole age, over the life's seeds: Padawan-years, roles, solo
 * missions and detachments a Padawan-year (alone, assisted, failed), the mean trust at the year's start, and the mean best form.
 */
function padawanSummary(rs: readonly GapRow[]): Record<string, unknown> {
  const ages = [...new Set(rs.flatMap((r) => Object.keys(r.missions.padawan?.days ?? {}).map(Number)))].sort((a, b) => a - b);
  const out: Record<string, unknown> = {};
  for (const a of ages) {
    const years = rs.reduce((t, r) => t + (r.missions.padawan?.days[a] ?? 0), 0) / 368;
    if (years <= 0) continue;
    const per = (k: string): number[] => [0, 1, 2].map((i) => r2(rs.reduce((t, r) => t + (r.missions.padawan?.work[a]?.[k]?.[i] ?? 0), 0) / years));
    const trusts = rs.map((r) => r.missions.padawan?.trust[a]).filter((x): x is number => x !== undefined);
    const forms = rs.map((r) => r.missions.padawan?.form[a]).filter((x): x is number => x !== undefined);
    out[a] = { years: r2(years), role: per('role'), solo: per('solo'), detached: per('detached'), trust: trusts.length ? r2(trusts.reduce((x, y) => x + y, 0) / trusts.length) : null, form: forms.length ? r2(forms.reduce((x, y) => x + y, 0) / forms.length) : null };
  }
  return out;
}
