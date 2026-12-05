// Hidden allegiances (traitor marks) and the facts that set a fight's stakes (m9-playtest-fixes A1; D-589).
// A traitor mark is code-owned: who an NPC secretly serves and from when. The narrator never sets or reads it; the player sees
// it only once it is revealed. Three sources: the canon table below (dated), the NPC generator (rare, by era and faction), and
// a betrayal the code records in play (traitorMarked).
import type { FactionId } from './entities.config';

/** A date in the game's calendar (years negative = BBY). */
export interface DatedTurn {
  year: number;
  month: number;
  day: number;
}

export interface CanonAllegiance {
  canonId: string;
  /** Whom they secretly serve (a faction id). */
  serves: FactionId;
  /** From this date (inclusive) ... */
  from: DatedTurn;
  /** ... to this date (exclusive); absent = for good. */
  to?: DatedTurn;
  /** For the narrator once revealed, and for the review. */
  note: string;
  source: string;
}

const on = (bby: number, month = 1, day = 1): DatedTurn => ({ year: -bby, month, day });

/**
 * Canon secret allegiances on record (Legends). Each applies only from its dated turn. An entry whose figure is not in the roster
 * (Anakin: no roster line yet) is inert until the roster has the figure.
 */
export const CANON_ALLEGIANCES: readonly CanonAllegiance[] = [
  {
    canonId: 'lore:darth-karrid',
    serves: 'jediOrder',
    from: on(3652),
    to: on(3645),
    note: "Kana Terrid, sent into the Sith by Gnost-Dural as the Jedi's double agent, as Darth Malgus's apprentice",
    source: 'SW_Characters_09_GGW_ColdWar_Part2.md (Darth Karrid); era09Timeline.ts (years invented, D-502)',
  },
  {
    canonId: 'lore:darth-karrid',
    serves: 'sithEmpire',
    from: on(3645),
    note: 'fallen under Malgus: the Jedi still count her their agent while she passes Republic intelligence to the Empire',
    source: 'era09Timeline.ts, her fall (3,645 invented, D-502)',
  },
  {
    canonId: 'lore:harron-tavus',
    serves: 'sithEmpire',
    from: on(3643),
    note: "Havoc Squad's commander, turned against the Republic over the Ando Prime abandonment; leads the squad's defection",
    source: 'SW_Characters_09_GGW_ColdWar_Part3a.md (Harron Tavus: defection c. 3643 BBY)',
  },
  {
    canonId: 'lore:anakin-skywalker',
    serves: 'sith',
    // Knightfall, 19 BBY (the day is invented: no world network for 19 BBY yet; E.19.knightfall in the draft tags).
    from: on(19, 5, 1),
    note: "Darth Vader, Darth Sidious's apprentice, who leads the 501st into the Jedi Temple (Knightfall)",
    source: 'world-event-tags-1000BBY-4ABY-draft.md (E.19.order66, E.19.knightfall)',
  },
];

/**
 * Generated spies, cultists and Sith sleepers (numbers invented, to tune): the chance a generated NPC of this faction, of age
 * GENERATED_SPY_MIN_AGE or more, secretly serves the era's enemy; doubled while the faction is at war.
 */
export const GENERATED_SPY_RATE: Readonly<Partial<Record<FactionId, number>>> = {
  jediOrder: 0.004,
  republic: 0.008,
  sithEmpire: 0.004,
  sith: 0.003,
};
export const GENERATED_SPY_WAR_MULT = 2;
export const GENERATED_SPY_MIN_AGE = 16;
/** How long before the character first met them a generated spy turned (years, invented). */
export const GENERATED_SPY_YEARS_BEFORE: readonly [number, number] = [1, 8];

/** Timeline events in which the Temple itself is attacked (the instructors' rule does not hold then). */
export const TEMPLE_ATTACKS: readonly { eventId: string; days: number }[] = [
  { eventId: 'E.3653.temple_strike', days: 4 },
  { eventId: 'E.3653.sacking', days: 3 },
  { eventId: 'E.19.knightfall', days: 2 },
];

/** A place where sparring belongs, by its name or kind (a training hall, a salle, a dojo, a practice ring). */
export const TRAINING_PLACE_WORDS = /\b(training|salle|dojo|sparring|practi[cs]e|dueling ring|duelling ring|gymnasium|gym|drill hall|combat ring|arena)\b/i;

/** Relationship at or above this counts as friendly (the relationship labels' friendly band, entities.config). */
export const FRIENDLY_AT = 20;
/** Relationship at or below this is a recorded grudge (the hostile band). */
export const GRUDGE_AT = -60;

/** NPC roles that fight by trade against a stranger (a narrator's fight with one may open serious). */
export const HOSTILE_BY_TRADE_ROLES: readonly string[] = ['criminal', 'bountyHunter', 'smuggler', 'sithLord', 'sithAcolyte', 'darkJedi', 'darkAcolyte', 'inquisitor', 'soldier', 'officer', 'droid'];

/** Striking a sparring partner for real (invented): Order standing lost, and the partner's relationship. */
export const STRIKE_FOR_REAL = { standing: 10, relationship: -12 } as const;

/**
 * A dark deed (m9-playtest8 item 15, D-719): a dark-side use on a person (a choke, Force Lightning, a dark application; D-709 tagged
 * them in data only). One deed a fight; a Jedi loses this much Order standing for it (invented, as striking a partner for real). The
 * dark side's own pressure waits for the alignment system.
 */
export const DARK_DEED = { standing: 10 } as const;
