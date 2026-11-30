// m9-padawan-tune item 6 (Jared, 30 Nov 2026; D-613): the re-measure, 60 seeds, every character on its own timeline. Reported.
import { describe, expect, it } from 'vitest';
import { DAYS_PER_YEAR } from '../../src/engine/calendar';
import { seedRng } from '../../src/engine/rng';
import { selectTrainingAge } from '../../src/features/character/selectors';
import { earlyChoice, rollingMasters, runTournament, talentScore, unconventionality } from '../../src/features/padawanPath/rules';
import type { Profile } from '../../src/features/padawanPath/padawanPath';
import type { GameState } from '../../src/state/gameState';
import { TEMPER } from '../../src/data/padawanPath.config';
import { DESIGN, averageOn, engine, jaredAt, jaredOnDay, liveTo, player, withPriorSelections, withTemperament } from '../support/padawan';
import { devCharacter } from '../support/fightHarness';

const N = 60;

/** P(chosen) at a selection, averaged over N seeded tournaments (record only before the Reformation: no profile). */
function oddsAt(label: string, s: GameState, pre: boolean): { odds: number; reasons: Record<string, number> } {
  let sum = 0;
  const reasons: Record<string, number> = {};
  for (let i = 0; i < N; i++) {
    const si = { ...s, meta: { ...s.meta, rngState: seedRng(`${label}-${i}`) } };
    const p: Profile | null = pre ? null : runTournament(si).profile;
    const r = rollingMasters(si, p);
    sum += r.odds;
    if (r.temperNote) reasons[r.temperNote] = (reasons[r.temperNote] ?? 0) + 1;
  }
  return { odds: sum / N, reasons };
}

function curve(label: string, states: GameState[], pre: boolean, out: string[]): number[] {
  let left = 1;
  const shares: number[] = [];
  const cells: string[] = [];
  for (const [k, s] of states.entries()) {
    const sk = withPriorSelections(s, k);
    const { odds } = oddsAt(`${label}-${k}`, sk, pre);
    shares.push(odds);
    cells.push(`${(odds * 100).toFixed(0)}% at ${selectTrainingAge(s).toFixed(2)} (by then ${((1 - left * (1 - odds)) * 100).toFixed(0)}%)`);
    left *= 1 - odds;
  }
  out.push(`${label}: ${cells.join(' | ')} | never ${(left * 100).toFixed(0)}%`);
  return shares;
}

describe('m9-padawan-tune calibration (reported; 60 seeds)', () => {
  it('the Average and Jared, after and before the Ruusan Reformation; ambition and temper', async () => {
    const t0 = Date.now();
    const out: string[] = [];
    // After the Reformation (100 BBY; the tournament): the Average at 11, 12 and 12.9; Jared born 3,561 years later (tournaments at 10.25, 11.25, 12.25).
    const avgPost = [await averageOn(11, -100), await averageOn(12, -99), await averageOn(12.9, -98)];
    let jp = await jaredAt('cal-post', 3561);
    const jaredPost: GameState[] = [];
    for (const y of [-98, -97, -96]) jaredPost.push((jp = jaredOnDay(jp, y)));
    const a1 = curve('the Average, 100 BBY (tournament)', avgPost, false, out);
    const j1 = curve('Jared, 98 BBY (tournament)', jaredPost, false, out);
    // Before the Reformation (3,661 BBY; record only).
    const avgPre = [await averageOn(11, -3661), await averageOn(12, -3660), await averageOn(12.9, -3659)];
    let jr = await jaredAt('cal-pre', 0);
    const jaredPre: GameState[] = [];
    for (const y of [-3659, -3658, -3657]) jaredPre.push((jr = jaredOnDay(jr, y)));
    const a2 = curve('the Average, 3,661 BBY (record)', avgPre, true, out);
    const j2 = curve('Jared, 3,659 BBY (record)', jaredPre, true, out);
    out.push(`talent scores: the Average ${talentScore(avgPost[0]!, null).toFixed(2)}, Jared ${talentScore(jaredPost[0]!, null).toFixed(2)}`);

    // Ambition: a talented Ambitious Initiate (Jared, Ambitious for Curious): unconventional masters, early selection over a year.
    const amb = withTemperament(jaredPost[0]!, 'ambitious');
    // Over N watching pools (the generated masters are seeded by the campaign): the unconventionality of the masters who roll.
    const unc = (s0: GameState): number => {
      let sum = 0;
      for (let i = 0; i < N; i++) {
        const s = { ...s0, meta: { ...s0.meta, campaignId: `${s0.meta.campaignId}-pool${i}`, rngState: seedRng(`unc-${i}`) } };
        const r = rollingMasters(s, runTournament(s).profile).ranked;
        sum += r.reduce((a, x) => a + unconventionality(x.m), 0) / r.length;
      }
      return sum / N;
    };
    out.push(`unconventionality of the masters who roll for Jared (mean over ${N} pools): ${unc(jaredPost[0]!).toFixed(2)} as he is (Curious), ${unc(amb).toFixed(2)} Ambitious`);
    // The year between tournaments, lived month by month (he trains on), then the monthly check on each seed.
    const months: GameState[] = [];
    let ms = amb;
    for (let m = 0; m < 11; m++) months.push((ms = liveTo(ms, ms.clock.now.day + 31)));
    let early = 0;
    const talents = months.map((s) => talentScore(s, null));
    for (let i = 0; i < N; i++) {
      for (const [m, s] of months.entries()) {
        if (earlyChoice(s, seedRng(`early-${i}-${m}`), m)) {
          early++;
          break;
        }
      }
    }
    out.push(`talented Ambitious (Jared): chosen early by an absent master within the year between tournaments ${((early / N) * 100).toFixed(0)}% (talent ${Math.min(...talents).toFixed(3)}-${Math.max(...talents).toFixed(3)} over the months; the early bar ${TEMPER.earlyAt})`);

    // Temper: an untalented Hot-headed Initiate (the Average, Hot-headed), composed or not, by tournament.
    const hot = withTemperament(avgPost[0]!, 'hotHeaded');
    const free = oddsAt('free', avgPost[0]!, false).odds;
    const first = oddsAt('hot1', hot, false);
    const hot2 = withPriorSelections(withTemperament(avgPost[1]!, 'hotHeaded'), 1);
    const calm = { ...hot2, padawanPath: { ...hot2.padawanPath, temper: [{ day: hot2.clock.now.day - 100, kind: 'calm' as const, why: 'kept calm when a clanmate mocked them' }, { day: hot2.clock.now.day - 30, kind: 'calm' as const, why: 'walked away from a provocation' }] } };
    const angry = { ...hot2, padawanPath: { ...hot2.padawanPath, temper: [{ day: hot2.clock.now.day - 60, kind: 'outburst' as const, why: 'struck a clanmate in anger' }] } };
    const free2 = oddsAt('free2', withPriorSelections(avgPost[1]!, 1), false).odds;
    const c2 = oddsAt('calm2', calm, false);
    const n2 = oddsAt('neutral2', hot2, false);
    const o2 = oddsAt('angry2', angry, false);
    out.push(`untalented Hot-headed (the Average): 1st tournament ${(first.odds * 100).toFixed(1)}% v trait-free ${(free * 100).toFixed(1)}% [${Object.keys(first.reasons).join('; ')}]`);
    out.push(`  2nd tournament: composed year ${(c2.odds * 100).toFixed(1)}%, no record ${(n2.odds * 100).toFixed(1)}%, an outburst ${(o2.odds * 100).toFixed(1)}% v trait-free ${(free2 * 100).toFixed(1)}%`);
    out.push(`  panel reasons: composed [${Object.keys(c2.reasons).join('; ')}] | outburst [${Object.keys(o2.reasons).join('; ')}]`);

    // The Corps encounter (D-612): the share chosen by approach and record, for the Average in the Corps at 12.9.
    const c0 = await devCharacter('initiate', 12.9, { year: -100, month: 1, day: 30 });
    const corps = engine({ ...c0, ranks: { ...c0.ranks, corps: 'medical' } } as GameState, [{ type: 'corpsEncounterBegun' }]).state;
    const corpsAngry = { ...corps, padawanPath: { ...corps.padawanPath, temper: [{ day: corps.clock.now.day - 30, kind: 'outburst' as const, why: 'shouted at the overseer' }] } };
    const share = (s: GameState, approach: string): number => Array.from({ length: N }, (_, i) => player({ ...s, meta: { ...s.meta, rngState: seedRng(`corps-${i}`) } }, [{ type: 'corpsEncounterMet', approach }]).state.ranks.rank === 'padawan').filter(Boolean).length / N;
    out.push(`the Corps encounter (the Average, medical Corps): chosen steady ${(share(corps, 'steady') * 100).toFixed(0)}%, bold ${(share(corps, 'bold') * 100).toFixed(0)}%, wait ${(share(corps, 'wait') * 100).toFixed(0)}%; steady with an outburst on record ${(share(corpsAngry, 'steady') * 100).toFixed(0)}%`);

    // Before the Reformation (D-611): an Initiate Trials attempt is the first test and then the build.
    const trialShare = (s: GameState, label: string): { first: number; both: number } => {
      let first = 0;
      let both = 0;
      for (let i = 0; i < N; i++) {
        const r = player({ ...s, meta: { ...s.meta, rngState: seedRng(`${label}-${i}`) } }, [{ type: 'trialAttempted', trial: 'initiate' }]).state;
        if (r.padawanPath.gathering.status !== 'trialBuild') continue;
        first++;
        if (player(r, [{ type: 'lightsaberDesigned', design: DESIGN() }]).state.flags.set.includes('initiateTrialsPassed')) both++;
      }
      return { first: first / N, both: both / N };
    };
    const unpassed = (s: GameState): GameState => ({ ...s, flags: { ...s.flags, set: s.flags.set.filter((f) => f !== 'initiateTrialsPassed') } });
    const ta = trialShare(unpassed(avgPre[0]!), 'ta');
    const tj = trialShare(unpassed(jaredPre[0]!), 'tj');
    out.push(`3,661 BBY Trials attempt: the Average at 11 first test ${(ta.first * 100).toFixed(0)}%, passed with the build ${(ta.both * 100).toFixed(0)}%; Jared at 10.25 ${(tj.first * 100).toFixed(0)}% and ${(tj.both * 100).toFixed(0)}%`);
    out.push(`runtime ${((Date.now() - t0) / 1000).toFixed(0)} s; a year is ${DAYS_PER_YEAR} days`);
    console.info(`[padawan-tune]\n${out.join('\n')}`);
    // The shape Jared asked for: the Average about 65% at the first tournament; Jared clearly above at the first and by the second.
    expect(a1[0]).toBeGreaterThan(0.55);
    expect(a1[0]).toBeLessThan(0.75);
    expect(j1[0]).toBeGreaterThan(a1[0]! + 0.1);
    expect(j2[0]).toBeGreaterThan(a2[0]!);
    expect(c2.odds).toBeGreaterThan(free2);
    expect(o2.odds).toBeLessThan(free2);
    expect(first.odds).toBeLessThan(free);
  }, 900_000);
});
