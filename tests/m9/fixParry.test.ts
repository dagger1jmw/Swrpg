// m9-fix-parry (Jared, 28 Nov 2026): defending is an action, and a fight never stands still.
// Play bug (a live duel): "I'll stand my ground defensively, waiting for an opening to parry his strike", "I'll parry his
// steel to create an opening" and "Parry" each became only "stance (defensive)", shown as "0 exchanges · no effect ·
// Nothing happens"; repeating it did nothing. Root cause: the defend words were a stance-only word group (D-179) and the
// intent read them as a lone stance step; a sequence with only a stance attempted nothing, so the beat was noEffect.
import { withJediPartner } from '../support/spar';
import { describe, expect, it } from 'vitest';
import { DEFEND, MISSED_STRIKE_STEP, STRIKE_AT, STRIKE_MIN_MARGIN } from '../../src/data/combat.config';
import { resolveExchange, startDuel, type DefendOutcome, type DuelState, type ExchangeRecord, type Fighter } from '../../src/engine/duel';
import { seedRng } from '../../src/engine/rng';
import { runSequence, type ForceProfile } from '../../src/engine/sequence';
import { applyEvents } from '../../src/state/applyEvents';
import type { GameState } from '../../src/state/gameState';
import { REGISTRY } from '../../src/state/registry';
import { combatFacts } from '../../src/turn/combatFacts';
import { combatWordsAction, isDefendClause, isStrikeClause, reconcileCombatPayload, type CombatDraft, type CombatFighterView } from '../../src/turn/combatTurn';
import { checkNarration } from '../../src/turn/narrationCheck';
import type { CombatActionInput } from '../../src/turn/record';
import { resolveTurn, type TurnDraft } from '../../src/turn/resolve';
import { DEFEND_ACTION } from '../../src/ui/duelPanel';
import { forceUser, REAL } from '../support/duelSim';
import { devCharacter } from '../support/fightHarness';

const PLAY = ["I'll stand my ground defensively, waiting for an opening to parry his strike", "I'll parry his steel to create an opening", 'Parry'] as const;
/** What the play run's intent returned for each: a lone defensive stance. */
const PLAY_INTENT = { action: 'sequence', steps: [{ kind: 'stance', stance: 'defensive' }] };
const force: ForceProfile = { levelOf: () => 40, ciOf: () => 20, forceOutput: 30, trickLevel: 40 };
const band = (m: number): number => Math.round(m);
const kinds = (p: Record<string, unknown>): string[] => ((p['steps'] as { kind: string; stance?: string }[]) ?? []).map((x) => (x.kind === 'stance' ? `stance:${x.stance}` : x.kind));

describe('the parser: defend wording is the defend action, never a lone stance (items 1-2)', () => {
  it('the three play inputs with the intent the play run returned', () => {
    expect(kinds(reconcileCombatPayload(PLAY[0], PLAY_INTENT, 5))).toEqual(['stance:defensive', 'defend']);
    expect(kinds(reconcileCombatPayload(PLAY[1], PLAY_INTENT, 5))).toEqual(['defend']);
    expect(kinds(reconcileCombatPayload(PLAY[2], PLAY_INTENT, 5))).toEqual(['defend']);
  });
  it('with an empty intent the word list gives the defend action; a stance only when the player names one', () => {
    expect(combatWordsAction('Parry')).toEqual({ action: 'posture', defend: true });
    expect(combatWordsAction(PLAY[1])).toEqual({ action: 'posture', defend: true });
    expect(combatWordsAction(PLAY[0])).toEqual({ action: 'posture', defend: true, stance: 'defensive' });
    // The posture keeps itself (its handler defends); reconciling does not turn it into something else.
    expect(reconcileCombatPayload('Parry', { action: 'posture', defend: true }, 5)).toEqual({ action: 'posture', defend: true });
  });
  it.each([
    'block his blow',
    'I block',
    'stand my ground',
    'hold my ground and let him come',
    'let him come to me',
    'wait for an opening',
    'I wait for his attack',
    'counter his next attack',
    'I keep my guard up',
    'brace myself for the charge',
    'parry the incoming blows',
    'deflect the bolts',
  ])('close variant: %s', (text) => {
    expect(clausesDefend(text)).toBe(true);
    expect(kinds(reconcileCombatPayload(text, { action: 'continue' }, 5))).toEqual(['defend']);
  });
  it('defend and attack in one input keep both, in order; an attack word as a noun is no strike', () => {
    expect(kinds(reconcileCombatPayload('I parry his strike, then slash at his arm', { action: 'continue' }, 5))).toEqual(['defend', 'strike']);
    expect(kinds(reconcileCombatPayload('I cut at him and fall back', { action: 'sequence', steps: [{ kind: 'strike' }] }, 5))).toEqual(['strike', 'defend']);
    expect(isStrikeClause(' parry his strike ')).toBe(false);
  });
  it('the intent misreading a parry as a strike: the words are the authority', () => {
    expect(kinds(reconcileCombatPayload('Parry his strike', { action: 'sequence', steps: [{ kind: 'strike' }] }, 5))).toEqual(['defend']);
  });
  it('a stance the player names is still only a stance in the parse (the turn then spends the moment, item 3)', () => {
    expect(kinds(reconcileCombatPayload('Go defensive', PLAY_INTENT, 5))).toEqual(['stance:defensive']);
    expect(combatWordsAction('I go on the defensive')).toEqual({ action: 'posture', stance: 'defensive' });
  });
  it('a Force gesture or a redirect is not a defend', () => {
    expect(isDefendClause(' i hold out my hand ')).toBe(false);
    expect(isDefendClause(' deflect the bolts back at the thugs ')).toBe(false);
  });
});

function clausesDefend(text: string): boolean {
  return text
    .toLowerCase()
    .split(/,| and | then /)
    .some((c) => isDefendClause(` ${c.replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim()} `));
}

const jedi = (form = 'shiiCho', level = 40, over: Partial<Fighter> = {}): Fighter => ({ ...forceUser('pc', level), name: 'Jared', form, forceSense: 0, ...over });
const duelist = (level = 40, over: Partial<Fighter> = {}): Fighter => forceUser('d1', level, { name: 'Duelist', forceSense: 0, ...over });

/** One defend exchange from the given track. */
const defendOnce = (a: Fighter, b: Fighter, seed: string, advantage = 0): DuelState => resolveExchange({ ...startDuel(a, [b], seedRng(seed)), advantage }, REAL, 0, { defend: true });

/** The outcome the bands give for the player's margin (rolls §3, m9-fix-parry). */
function wantOutcome(pm: number, minion: boolean): DefendOutcome {
  if (pm <= -STRIKE_MIN_MARGIN) return 'blowLanded';
  if (pm >= (minion ? DEFEND.riposteMinionMargin : DEFEND.riposteMargin)) return 'riposte';
  if (pm >= 6) return 'opening';
  if (pm >= 2) return 'parried';
  if (pm >= -1) return 'held';
  return 'pressedBack';
}

describe('the defend exchange: the opponent strikes, the player defends, the existing bands decide (item 2)', () => {
  it('from an even track: a loss lets the blow land, a win parries, a good win opens, the strike band ripostes', () => {
    const seen = new Set<DefendOutcome>();
    for (let i = 0; i < 600; i++) {
      const s = defendOnce(jedi(), duelist(), `ev${i}`);
      const r = s.log[0]!;
      const pm = -band(r.margin);
      expect(r.kind).toBe('strike');
      expect(r.striker).toBe('B');
      expect(r.defend).toBe(wantOutcome(pm, false));
      seen.add(r.defend!);
      switch (r.defend) {
        case 'blowLanded':
          expect(r.maneuver?.by === 'B' || (r.hit?.by === 'B' && !r.hit.avoided)).toBe(true);
          if (!r.maneuver) expect(r.advAfter).toBe(0);
          break;
        case 'riposte':
          expect(r.hit).toMatchObject({ by: 'A', avoided: false });
          expect(r.advAfter).toBe(0);
          break;
        case 'opening':
          expect(r.hit).toBeNull();
          expect(r.advAfter).toBe(2);
          break;
        case 'parried':
          expect(r.advAfter).toBe(1);
          break;
        case 'held':
          expect(r.advAfter).toBe(0);
          break;
        case 'pressedBack':
          expect(r.advAfter).toBe(-1);
          break;
      }
    }
    expect([...seen].sort()).toEqual(['blowLanded', 'held', 'opening', 'parried', 'pressedBack', 'riposte']);
  });
  it('the defence uses the defensive stance as pure gain (defence modifiers only, no attack penalty)', () => {
    const land = (stance: 'balanced' | 'defensive'): number => {
      let n = 0;
      for (let i = 0; i < 1500; i++) if (defendOnce(jedi('shiiCho', 40, { stance }), duelist(), `st${i}`).log[0]!.defend === 'blowLanded') n++;
      return n;
    };
    expect(land('defensive')).toBeLessThan(land('balanced'));
  });
  it('when the opponent holds the strike, a parried blow recovers at least the missed-strike step', () => {
    for (let i = 0; i < 300; i++) {
      const r = defendOnce(jedi(), duelist(), `hs${i}`, -STRIKE_AT).log[0]!;
      if (r.defend === 'blowLanded' || r.defend === 'riposte') continue;
      expect(r.advAfter).toBeGreaterThanOrEqual(Math.min(0, -STRIKE_AT + MISSED_STRIKE_STEP));
    }
  });
  it('against a minion the cut-down margin (6) ripostes; the minion keeps the build-up track', () => {
    let ripostes = 0;
    for (let i = 0; i < 400; i++) {
      const r = defendOnce(jedi('shiiCho', 50), duelist(30, { minion: true, form: null, weapon: 'melee' }), `mn${i}`).log[0]!;
      expect(r.defend).toBe(wantOutcome(-band(r.margin), true));
      if (r.defend === 'riposte') {
        ripostes++;
        expect(r.advAfter).toBeGreaterThan(0);
      }
    }
    expect(ripostes).toBeGreaterThan(0);
  });
  it('against a blaster shooter the riposte is the bolt sent back', () => {
    for (let i = 0; i < 400; i++) {
      const r = defendOnce(jedi('shiiCho', 55), duelist(25, { weapon: 'blasterPistol', form: null }), `bl${i}`).log[0]!;
      if (r.defend === 'riposte') {
        expect(r.hit?.redirected).toBe(true);
        return;
      }
    }
    throw new Error('no riposte in 400 seeds');
  });
  it('as a sequence step: a parry that holds or better keeps the chain going; a landed blow stops it', () => {
    let both = 0;
    for (let i = 0; i < 200; i++) {
      const r = runSequence({ duel: startDuel(jedi(), [duelist()], seedRng(`sq${i}`)), patternUses: {}, objects: {} }, REAL, 0, [{ kind: 'defend' }, { kind: 'strike' }], 3, {}, force);
      const first = r.state.duel.log[0]!;
      expect(r.lines[0]).toMatch(/^step 1 defend \(parry\): (DONE|FAILED) \(/);
      if (first.defend === 'blowLanded' || first.defend === 'pressedBack') expect(r.lines[1]).toMatch(/NOT REACHED/);
      else if (!r.state.duel.end && first.advAfter > -STRIKE_AT) both++;
    }
    expect(both).toBeGreaterThan(0);
  });
});

async function inFight(spar = false): Promise<GameState> {
  let s = await devCharacter('knight', 30);
  s = { ...s, meta: { ...s.meta, rngState: seedRng(spar ? 'parry-spar' : 'parry') } };
  // m9-playtest-fixes A1 (D-589): two thugs are an armed force, never sparring partners; a spar is with a partner of the Order in a salle.
  const partner = spar ? withJediPartner(s) : null;
  if (partner) s = partner.state;
  s = applyEvents(REGISTRY, s, [{ type: 'combatStarted', opponentRefs: partner ? [partner.id] : [], minionGroups: partner ? [] : [{ kind: 'thug', count: 2 }], stakes: spar ? 'spar' : 'serious', terrainTags: ['flatFloor'], ...(spar ? { sparringMode: 'trainingSaber' as const } : {}) }], { source: 'ai' }).state;
  // A spar starts on the turn that acts (a narrate beat would resolve a montage session at once, D-168).
  return spar ? s : resolveTurn(REGISTRY, s, null, { beat: { action: 'narrate' } as CombatActionInput }).state;
}
const duelOf = (s: GameState): DuelState => (s.combat.active?.duel ?? (s.combat.last as unknown as { duel: DuelState }).duel) as DuelState;
const intentOf = (steps: unknown[]) => ({ actionType: 'fight', targets: [], references: [], unknownNames: [], sequence: steps }) as never;

describe('the full turn: typed input to result (items 2-3)', () => {
  it.each(PLAY)('"%s" with the intent the play run returned: one defend exchange, never "no effect"', async (text) => {
    const s = await inFight();
    const from = duelOf(s).log.length;
    const r = resolveTurn(REGISTRY, s, intentOf(PLAY_INTENT.steps), { text });
    const c = r.draft.combat!;
    const mine = duelOf(r.state).log.slice(from);
    expect(mine.length).toBe(1);
    expect(mine[0]!.defend).toBeDefined();
    expect(c.beat).not.toBe('noEffect');
    expect(c.quietLine).not.toBe('Nothing happens.');
    expect(c.notes.some((n) => /^step \d defend \(parry\): (DONE|FAILED) \(/.test(n))).toBe(true);
    expect(r.draft.timeAdvanced?.seconds ?? 0).toBeGreaterThan(0);
  });
  it('the stance changes only when named: "Parry" keeps the stance, the first play input sets defensive', async () => {
    const s = await inFight();
    const stance0 = duelOf(s).a.stance;
    expect(duelOf(resolveTurn(REGISTRY, s, intentOf(PLAY_INTENT.steps), { text: 'Parry' }).state).a.stance).toBe(stance0);
    expect(duelOf(resolveTurn(REGISTRY, s, intentOf(PLAY_INTENT.steps), { text: PLAY[0] }).state).a.stance).toBe('defensive');
  });
  it('repeating it keeps fighting: each turn adds an exchange', async () => {
    let s = await inFight();
    for (let k = 0; k < 3 && s.combat.active; k++) {
      const n = duelOf(s).log.length;
      s = resolveTurn(REGISTRY, s, intentOf(PLAY_INTENT.steps), { text: 'Parry' }).state;
      expect(duelOf(s).log.length).toBe(n + 1);
    }
  });
  it('the same "Parry" with an empty intent (the word list) resolves the same exchange as the Defend button', async () => {
    const s = await inFight();
    const typed = resolveTurn(REGISTRY, s, null, { text: 'Parry' });
    const button = resolveTurn(REGISTRY, s, null, { beat: DEFEND_ACTION as unknown as CombatActionInput });
    const strip = (d: DuelState) => ({ log: d.log.map((x) => ({ ...x, step: undefined })), adv: d.advantage, rng: d.rng });
    expect(strip(duelOf(typed.state))).toEqual(strip(duelOf(button.state)));
  });
});

describe('a fight never stands still (item 3)', () => {
  it('a stance-only turn: the opponent attacks and the player defends in the new stance', async () => {
    const s = await inFight();
    const from = duelOf(s).log.length;
    const r = resolveTurn(REGISTRY, s, intentOf([{ kind: 'stance', stance: 'defensive' }]), { text: 'Go defensive' });
    const d = duelOf(r.state);
    expect(d.log.length).toBe(from + 1);
    expect(d.log[from]!.defend).toBeDefined();
    expect(d.a.stance).toBe('defensive');
    expect(r.draft.combat!.beat).not.toBe('noEffect');
    expect(r.draft.combat!.notes.some((n) => n.startsWith('the moment passes: step 1 defend (parry): '))).toBe(true);
  });
  it('the same stance again (already defensive) still spends the moment', async () => {
    let s = await inFight();
    s = resolveTurn(REGISTRY, s, intentOf([{ kind: 'stance', stance: 'defensive' }]), { text: 'Go defensive' }).state;
    if (!s.combat.active) return;
    const n = duelOf(s).log.length;
    expect(duelOf(resolveTurn(REGISTRY, s, intentOf([{ kind: 'stance', stance: 'defensive' }]), { text: 'Go defensive' }).state).log.length).toBe(n + 1);
  });
  it('a typed stance from the word list ("I fight defensively") does the same', async () => {
    const s = await inFight();
    const n = duelOf(s).log.length;
    const r = resolveTurn(REGISTRY, s, null, { text: 'I fight defensively' });
    expect(duelOf(r.state).log.length).toBe(n + 1);
    expect(duelOf(r.state).log[n]!.defend).toBeDefined();
  });
  it('spars follow the same rule', async () => {
    const s = await inFight(true);
    expect(s.combat.pending?.sparringMode).toBe('trainingSaber');
    const r = resolveTurn(REGISTRY, s, intentOf([{ kind: 'stance', stance: 'defensive' }]), { text: 'Go defensive' });
    expect(r.state.combat.active?.session).toBeTruthy();
    expect(duelOf(r.state).log.length).toBe(1);
    expect(duelOf(r.state).log[0]!.defend).toBeDefined();
    expect(r.draft.combat!.beat).not.toBe('noEffect');
    const p = resolveTurn(REGISTRY, r.state, null, { text: 'Parry' });
    expect(duelOf(p.state).log.length).toBe(2);
    expect(duelOf(p.state).log[1]!.defend).toBeDefined();
  });
  it('the stance buttons stay a setting (D-182): no exchange, no turn', async () => {
    const s = await inFight();
    const n = duelOf(s).log.length;
    const after = applyEvents(REGISTRY, s, [{ type: 'stanceSet', stance: 'aggressive' }], { source: 'player' }).state;
    expect(duelOf(after).log.length).toBe(n);
  });
});

/** A narration draft around one defend record. */
function draftOf(r: ExchangeRecord, a: Fighter, b: Fighter): CombatDraft {
  const view = (f: Fighter): CombatFighterView => ({ id: f.id, name: f.name, vitality: f.vitality, maxVitality: f.maxVitality, status: 'Healthy', out: false, engagedElsewhere: false, minion: f.minion, weapon: f.weapon, form: f.form, lostParts: [], woundParts: [] });
  return { fightId: 'f', started: false, records: [r], narrate: [r], beat: 'sequence', quiet: false, quietLine: null, ended: null, session: null, advantage: r.advAfter, fighters: [view(a), view(b)], notes: [] } as CombatDraft;
}

describe('narration short of the intent (item 4, D-584)', () => {
  const a = { ...jedi(), id: 'pc' };
  const b = duelist();
  const find = (o: DefendOutcome): ExchangeRecord => {
    for (let i = 0; i < 800; i++) {
      const r = defendOnce(a, b, `nr${i}`).log[0]!;
      if (r.defend === o && !r.hit?.severed) return r;
    }
    throw new Error(`no ${o}`);
  };
  it('a parry that gave ground: the block tells the attempt and how it fell short; the check wants the parry told', () => {
    const r = find('pressedBack');
    const c = draftOf(r, a, b);
    const facts = combatFacts(c);
    expect(facts.shortOfIntent).toEqual([expect.objectContaining({ kind: 'defend', goal: "parry Duelist's attack" })]);
    expect(facts.lines[0]).toMatch(/Jared tries to parry Duelist's attack: SHORT OF THE INTENT \(/);
    const t = { combat: c, applied: [] } as unknown as TurnDraft;
    expect(checkNarration('Duelist drives forward and you give ground across the floor.', t, false).map((i) => i.kind)).toContain('intentDropped');
    expect(checkNarration('You raise your blade to parry, but Duelist beats it aside and drives you back a step.', t, false).filter((i) => i.kind === 'intentDropped')).toEqual([]);
  });
  it('a blow that got through: the parry is short of the intent and the hit is still stated', () => {
    const r = find('blowLanded');
    const facts = combatFacts(draftOf(r, a, b));
    expect(facts.shortOfIntent.map((x) => x.kind)).toEqual(['defend']);
    if (r.hit) expect(facts.hits.some((h) => !h.byPlayer)).toBe(true);
  });
  it('a good parry is no shortfall', () => {
    expect(combatFacts(draftOf(find('opening'), a, b)).shortOfIntent).toEqual([]);
  });
});
