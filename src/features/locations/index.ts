// locations feature (architecture §2). New places enter only through locationIntroduced; the
// current location changes only through locationChanged (the single writer, D-46). D-84: the
// architecture's locationChanged{newLocation} is split into locationIntroduced (create, with an
// optional parentRef and moveHere) and locationChanged{locationRef}.
import { z } from 'zod';
import { LIMITS, LOCATION_KINDS } from '../../data/entities.config';
import { mintId, uniqueAliasMatch } from '../../engine/aliases';
import type { GameState } from '../../state/gameState';
import type { FeatureModule } from '../../state/types';
import { selectNow, selectTurnInPlay } from '../clock/selectors';
import { locationsSliceSchema, type Location, type LocationsSlice } from './locations';
import { resolveLocationRef, selectCurrentLocationId, selectLocationChain, selectLocations } from './selectors';
import { sameNamed, selectHomeBase, selectNoMissionsRank } from '../duty/selectors';

export const locationIntroducedSchema = z.object({
  type: z.literal('locationIntroduced'),
  key: z.string().optional(),
  name: z.string().min(1).max(LIMITS.name),
  kind: z.enum(LOCATION_KINDS),
  region: z.string().max(LIMITS.region),
  parentRef: z.string().optional(),
  description: z.string().max(LIMITS.description),
  moveHere: z.boolean(),
});

/** A ship or ground battle is being fought (read loosely: a state built by a test may lack the battles slice). */
const battleRunning = (s: GameState): boolean => {
  const b = (s as { battles?: { active: unknown; ground: unknown } }).battles;
  return !!b && (b.active !== null || b.ground !== null);
};

/**
 * A narrator's move off the home base for a rank that gets no missions (m9-playtest-fixes A7, D-594): an Initiate lives at the
 * Temple, and only the code moves them away (a code-run evacuation). Places inside the home base (its rooms, halls, gardens) are
 * fine. The candidate place: its name, kind, region and parent chain.
 */
function offHomeForbidden(s: GameState, place: { name: string; kind: string; region: string; parentId: string | null }): string | null {
  if (!selectNoMissionsRank(s)) return null;
  const home = selectHomeBase(s);
  if (!home) return null;
  const chain = [place.name, ...selectLocationChain(s, place.parentId).map((l) => l.name)];
  // The home base, or its world at large and places on it (duty's own "at home" reading: selectAtPlace).
  if (chain.some((n) => sameNamed(n, home.name) || (home.planet !== null && sameNamed(n, home.planet)))) return null;
  const here = selectLocationChain(s, s.locations.currentId);
  const sameRegion = !place.region || here.some((l) => sameNamed(l.region || '', place.region)) || (home.planet !== null && sameNamed(place.region, home.planet));
  const inside = ['room', 'building', 'other'].includes(place.kind) && place.parentId === null && sameRegion;
  if (inside) return null;
  // A place whose region is the home world is on it (m9-playtest8b item 5: an Initiate's "the lower levels", region Coruscant, was refused).
  if (home.planet !== null && place.region && sameNamed(place.region, home.planet)) return null;
  return `refused: a ${s.ranks.rank} lives at ${home.label} and is never sent away by the story (no missions, postings or departures at this rank); "${place.name}" is off the home base`;
}

function moveTo(slice: LocationsSlice, id: string, day: number): LocationsSlice {
  const loc = slice.byId[id]!;
  const visited = loc.firstVisitDay === null ? { ...loc, firstVisitDay: day } : loc;
  return { byId: { ...slice.byId, [id]: visited }, currentId: id, currentSinceDay: day };
}

export const locationsFeature: FeatureModule<LocationsSlice, GameState> = {
  id: 'locations',
  version: 2,
  initialState: () => ({ byId: {}, currentId: null, currentSinceDay: null }),
  emptyState: () => ({ byId: {}, currentId: null, currentSinceDay: null }),
  // v2 (M4): the arrival day at the current place; unknown for older saves (staleness counts from the first visit).
  migrations: {
    2: (old) => {
      const o = old as { byId: Record<string, { firstVisitDay: number | null }>; currentId: string | null };
      return { ...o, currentSinceDay: o.currentId ? (o.byId[o.currentId]?.firstVisitDay ?? null) : null };
    },
  },
  stateSchema: locationsSliceSchema,
  refKind: 'loc',
  resolveRef: resolveLocationRef,
  events: {
    locationIntroduced: {
      schema: locationIntroducedSchema,
      // engine: a start option seeds its places (D-401 [2]).
      sources: ['ai', 'engine'],
      phase: 'create',
      refFields: ['parentRef'],
      refKinds: { parentRef: ['loc'] },
      narrative: () => true,
      handle: (slice, e, ctx) => {
        const name = String(e['name']).trim();
        const day = selectNow(ctx.state).day;
        const existing = uniqueAliasMatch(Object.values(slice.byId), (l) => [l.name, ...l.aliases], name);
        if (existing) {
          if (ctx.source === 'ai' && e['moveHere'] === true) {
            const off = offHomeForbidden(ctx.state, { name: existing.name, kind: existing.kind, region: existing.region, parentId: existing.parentId });
            if (off) return { reject: off };
          }
          const next = e['moveHere'] === true ? moveTo(slice, existing.id, day) : slice;
          return { slice: next, mintedId: existing.id, notes: [`"${name}" matched existing ${existing.id} by exact alias; not created again`] };
        }
        const parent = typeof e['parentRef'] === 'string' ? e['parentRef'] : null;
        if (parent !== null && !slice.byId[parent]) return { reject: `unknown parent ${parent}` };
        // While a battle runs, its site wins (m8-fixes C4): a place the narrator introduces is kept, but the player does not move.
        if (ctx.source === 'ai' && e['moveHere'] === true && battleRunning(ctx.state)) e = { ...e, moveHere: false };
        if (ctx.source === 'ai' && e['moveHere'] === true) {
          const off = offHomeForbidden(ctx.state, { name, kind: String(e['kind']), region: String(e['region']), parentId: parent });
          if (off) return { reject: off };
        }
        const id = mintId('loc', name, (x) => x in slice.byId);
        const loc: Location = {
          id,
          name,
          aliases: [],
          kind: e['kind'] as Location['kind'],
          region: String(e['region']),
          parentId: parent,
          description: String(e['description']),
          firstVisitDay: null,
          introducedTurn: selectTurnInPlay(ctx.state),
        };
        const created: LocationsSlice = { ...slice, byId: { ...slice.byId, [id]: loc } };
        return { slice: e['moveHere'] === true ? moveTo(created, id, day) : created, mintedId: id };
      },
    },
    locationChanged: {
      schema: z.object({ type: z.literal('locationChanged'), locationRef: z.string() }),
      // engine: a battle's end puts the player where they end up (m8-fixes C4).
      sources: ['ai', 'dev', 'engine'],
      targetField: 'locationRef',
      refFields: ['locationRef'],
      refKinds: { locationRef: ['loc'] },
      narrative: (s) => selectLocations(s).length > 0,
      handle: (slice, e, ctx) => {
        const id = String(e['locationRef']);
        if (!slice.byId[id]) return { reject: `unknown location ${id}` };
        // While a battle runs, its site wins (m8-fixes C4): the narrator cannot move the player elsewhere.
        if (ctx.source === 'ai' && battleRunning(ctx.state)) return { reject: 'a battle is being fought: the player stays at its site until it ends' };
        if (ctx.source === 'ai') {
          const to = slice.byId[id]!;
          const off = offHomeForbidden(ctx.state, { name: to.name, kind: to.kind, region: to.region, parentId: to.parentId });
          if (off) return { reject: off };
        }
        if (slice.currentId === id) return { slice, notes: [`already at ${id}`] };
        return { slice: moveTo(slice, id, selectNow(ctx.state).day) };
      },
    },
    // A player creates a place from the review queue (name only; kind unknown until the story says).
    locationCreatedByPlayer: {
      schema: z.object({ type: z.literal('locationCreatedByPlayer'), name: z.string().min(1).max(LIMITS.name) }),
      sources: ['player'],
      phase: 'create',
      handle: (slice, e, ctx) => {
        const name = String(e['name']).trim();
        if (resolveLocationRef(ctx.state, name)) return { reject: `${name} already exists` };
        const id = mintId('loc', name, (x) => x in slice.byId);
        const loc: Location = { id, name, aliases: [], kind: 'other', region: '', parentId: null, description: '', firstVisitDay: null, introducedTurn: selectTurnInPlay(ctx.state) };
        return { slice: { ...slice, byId: { ...slice.byId, [id]: loc } }, mintedId: id };
      },
    },
    locationAliasAdded: {
      schema: z.object({ type: z.literal('locationAliasAdded'), locationRef: z.string(), alias: z.string().min(1).max(LIMITS.name) }),
      sources: ['player'],
      targetField: 'locationRef',
      refFields: ['locationRef'],
      refKinds: { locationRef: ['loc'] },
      handle: (slice, e, ctx) => {
        const id = String(e['locationRef']);
        const loc = slice.byId[id];
        if (!loc) return { reject: `unknown location ${id}` };
        const alias = String(e['alias']).trim();
        const owner = resolveLocationRef(ctx.state, alias);
        if (owner && owner !== id) return { reject: `"${alias}" already names ${owner}` };
        if (owner === id) return { slice };
        return { slice: { ...slice, byId: { ...slice.byId, [id]: { ...loc, aliases: [...loc.aliases, alias] } } } };
      },
    },
  },
  selectors: { all: selectLocations, currentId: selectCurrentLocationId },
};
