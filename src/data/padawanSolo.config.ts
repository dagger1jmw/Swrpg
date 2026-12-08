// Padawans on their own (Jared, 7 Dec 2026; m9-padawan-solo part 1; spec/missions.md section 7b). Three ways a Padawan (or Sith
// apprentice) works without the master at their side: a delegated role on the master's own mission, a true solo mission (18 and over),
// and a detachment to another Jedi. Trust is the code's own (never judged from the player's words): maturity, the record of logged
// work, and the master's temperament. Every number here is invented ("about" in the brief), to tune.

/** Ages, by the species' training age (selectTrainingAge). */
export const SOLO_AGES = {
  /** A delegated role, normally from 16. */
  delegate: 16,
  /** Never younger than this (the Clone Wars Commander rule, about 14), and only when the Order is stretched or trust and ability run well ahead. */
  delegateYoung: 14,
  /** A true solo mission: a Jedi Padawan from 18, a Sith apprentice from about 16. */
  solo: 18,
  soloSith: 16,
  /** Maturity counts from here (none before it). */
  maturityFrom: 18,
} as const;

/** Trust, 0-100 (the code's): base + temperament rate x (maturity + the record's credit) + the record's debits. */
export const TRUST = {
  base: 20,
  /** Maturity: this much a year past 18, at most `maturityCap`, plus Willpower x `willpowerShare` (none before 18). */
  maturityPerYear: 5,
  maturityCap: 35,
  willpowerShare: 0.25,
  /** The record's credit is held to this. */
  creditCap: 40,
  /** The record (logged events only): a piece of work done alone, done with the master called in ("assisted"), failed. */
  record: {
    role: { alone: 3, assisted: 1, failed: -6 },
    solo: { alone: 6, assisted: 2, failed: -10 },
    detached: { alone: 2, assisted: 0.5, failed: -3 },
  },
  /** A capture on such work, and a serious failure (captured, or the objective lost badly), on top of the failure itself. */
  capture: -10,
  serious: -8,
  /** A Sith apprentice's call for help: worth nothing (the Sith way), and it costs standing with the master (orderStandingLost). */
  sithAssisted: 0,
  sithCallStanding: 2,
} as const;

/**
 * The master's temperament from their traits (traits.ts ids): below 0 protective (holds on longer: trust grows slower, the bars sit
 * higher), above 0 hands-off (lets go sooner). The sum is held to -1..1.
 */
export const MASTER_TEMPERAMENT: Readonly<Record<string, number>> = {
  cautious: -1, compassionate: -0.5, loyal: -0.4, patient: -0.3, disciplined: -0.2, reserved: -0.2,
  reckless: 1, ambitious: 0.5, proud: 0.4, hotHeaded: 0.3, curious: 0.3, warVeteran: 0.3, idealistic: 0.2,
};
/** Trust's growth x (1 + rate x temperament); every bar - shift x temperament. */
export const TEMPERAMENT_EFFECT = { rate: 0.3, barShift: 10 } as const;

/** The bars trust must reach (before the temperament's shift). A Sith master's are lower by `sithOffset`. */
export const TRUST_BARS = {
  delegate: 20,
  /** A delegated role under 16 without a total war: trust this far over the bar, and ability `youngAbility` over the role's need. */
  youngOver: 25,
  youngAbility: 15,
  solo: 60,
  /** Lent to another Jedi: the master agrees unless trust is low (below this). */
  lend: 15,
  sithOffset: 15,
} as const;

/**
 * The stages that need only one Jedi, by mission type (a security detail while the master negotiates, holding a position on a
 * battlefield, scouting ahead, a separate objective on the same operation). Each names its kind of work for the card.
 */
export const DELEGABLE_STAGES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  strike: { job: 'a separate objective on the same operation' },
  frontline: { hold: 'holding a position on the battlefield' },
  fleet: { scout: 'scouting ahead for the fleet' },
  infiltration: { objective: 'a separate objective inside' },
  manhunt: { trail: 'scouting ahead on the trail' },
  investigation: { lead2: 'following a lead of your own' },
  escort: { ambush: 'the security detail on the convoy' },
  rescue: { locate: 'scouting ahead to find them' },
  recon: { approach: 'scouting ahead' },
  diplomacy: { spoiler: 'the security detail while your master negotiates' },
};

/**
 * The ability test: the Padawan's best approach to a check stage against its rating, and the best form against a fight stage's foes
 * (the bar by minion grade). A delegated role needs the margin `delegate` (a battlefield role in a war `battlefield`); a solo mission
 * `solo` on every stage. A check's margin 0 is already a margin on the roll: d20 + skill / 10 against DC 10 + rating / 10 succeeds 55% of the
 * time at margin 0 (the first life-gap's +10 passed almost nothing: a Padawan's non-Force stage skills sit near their floors, about 20).
 */
export const ABILITY = {
  combatBar: { 1: 15, 2: 25, 3: 35, 4: 45, 5: 55 } as Readonly<Record<number, number>>,
  check: { delegate: 0, solo: 0 },
  fight: { delegate: 5, battlefield: 0, solo: 10 },
} as const;

/** How often the master hands over a delegated role the Padawan qualifies for: min(max, from + (trust - bar) / per). */
export const DELEGATE = { from: 0.2, per: 50, max: 0.6 } as const;

/** A true solo mission: only these types (one Jedi is enough), a chance per assignment once every test holds. */
export const SOLO = {
  types: ['escort', 'investigation', 'recon', 'diplomacy', 'manhunt', 'rescue', 'infiltration'] as readonly string[],
  chance: 0.35,
  /** Help in range only on a mission in the base's own system: the master comes after the trip between planets (hours). */
  sameSystemHours: 6,
  /** Standing for a solo mission done alone, on top of the mission's own (+2): work done alone grows standing more. */
  standingBonus: 1,
} as const;

/** A delegated role: the master is called in after a short delay (hours; a fight: from the next beat). Standing for one done alone. */
export const ROLE = { callHours: 1, standingBonus: 1 } as const;

/** Detached to another Jedi (any age, uncommon): a chance per assignment; the familiarity with the lead's form a detachment gives. */
export const DETACH = { chance: 0.015, familiarity: 30 } as const;

/** A failure: no solo offers for this many days (a serious failure: `seriousDays`). */
export const FAILURE = { days: 90, seriousDays: 180 } as const;

/** A refused request: asked again only after this many days. */
export const REQUEST = { againDays: 30 } as const;
