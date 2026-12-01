// The Knight who chooses an Initiate as their Padawan (m9-playtest-fixes A9, D-599): named, fitted to the character, offered as the
// master in one press. A Knight or Master the character knows (the best relationship first), else one from the canon roster present
// at the date (a Jedi Knight or Master of the character's own archetype family first), else none (the old bare notice). Pure; the
// pick is drawn from its own seed (campaign, day), so the campaign's dice are not moved.
import { CANON_NPCS } from '../../data/canonNpcs';
import { speciesDef, trainingAge } from '../../data/species';
import { canonAgeAt, canonFactionAt, canonOffBoard, canonRoleAt } from '../../engine/canonRoster';
import { dateFromAbsDay } from '../../engine/calendar';
import { nextFloat, seedRng } from '../../engine/rng';
import type { GameState } from '../../state/gameState';
import type { GameEvent } from '../../state/types';
import { creationSpecies, selectNpcs } from '../npcs/selectors';

export interface Chooser {
  /** A known NPC's id, or null when the Knight comes from the roster (introduced first). */
  npcId: string | null;
  name: string;
  /** The events that bring a roster Knight into the campaign (npcIntroduced), before padawanChosen. */
  introduce: GameEvent[];
}

const FAMILY: Readonly<Record<string, string>> = { jediGuardian: 'Guardian', jediSentinel: 'Sentinel', jediConsular: 'Consular' };

export function chooseKnight(s: GameState, day: number): Chooser | null {
  const senior = ['jediKnight', 'jediMaster'];
  const known = selectNpcs(s)
    .filter((n) => n.status === 'active' && n.factionId === 'jediOrder' && senior.includes(n.role))
    .sort((a, b) => (s.relationships.byNpcId[b.id]?.value ?? 0) - (s.relationships.byNpcId[a.id]?.value ?? 0) || a.id.localeCompare(b.id));
  if (known.length) return { npcId: known[0]!.id, name: known[0]!.name, introduce: [] };
  const bby = -dateFromAbsDay(day).year;
  const met = new Set(selectNpcs(s).map((n) => n.canonId).filter((c): c is string => !!c));
  const pool = CANON_NPCS.filter((n) => !met.has(n.canonId) && canonOffBoard(n, bby) === null && canonFactionAt(n, bby) === 'jediOrder' && senior.includes(canonRoleAt(n, bby)) && trainingAge(speciesDef(creationSpecies(n.speciesId)), canonAgeAt(n, bby)) >= 25);
  if (!pool.length) return null;
  const family = FAMILY[s.character.archetype ?? ''];
  const fitted = family ? pool.filter((n) => FAMILY[n.archetype] === family) : [];
  const from = (fitted.length ? fitted : pool).slice().sort((a, b) => a.canonId.localeCompare(b.canonId));
  const [u] = nextFloat(seedRng(`${s.meta.campaignId}:${day}:chooser`));
  const n = from[Math.min(from.length - 1, Math.floor(u * from.length))]!;
  const role = canonRoleAt(n, bby);
  return {
    npcId: null,
    name: n.name,
    introduce: [{ type: 'npcIntroduced', name: n.name, species: n.speciesId, faction: 'jediOrder', role, ageApprox: Math.round(canonAgeAt(n, bby)), description: `a Jedi ${role === 'jediMaster' ? 'Master' : 'Knight'} of the Temple who has chosen ${s.character.name || 'you'} as a Padawan` }],
  };
}
