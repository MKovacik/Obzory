import type { BuildingType, GameState } from "./game.ts";
import { neighbors, worldPosition, type Tile } from "./map.ts";

export type ActivityRole = "resident" | "farmer" | "hauler";
type Point = [number, number];
export interface ActivityRoute { role: ActivityRole; points: Point[] }

interface Site {
  id: number;
  type: BuildingType;
  sown: boolean;
  approaches: number[];
}

interface WalkableMap {
  tiles: readonly Tile[];
  isOpen: (id: number) => boolean;
}

const MAX_TRIP_STEPS = 6;
const CIVIC_SITES: readonly BuildingType[] = ["well", "market", "townHall"];

function shortestPath(map: WalkableMap, start: number[], goals: ReadonlyMap<number, number>): number[] | undefined {
  if (!goals.size) return;
  const queue = start.map(id => ({ id, steps: 0 }));
  const previous = new Map<number, number | undefined>(start.map(id => [id, undefined]));
  for (let index = 0; index < queue.length; index++) {
    const { id, steps } = queue[index];
    if (goals.has(id)) {
      const path: number[] = [];
      for (let tile: number | undefined = id; tile !== undefined; tile = previous.get(tile)) path.push(tile);
      return path.reverse();
    }
    if (steps === MAX_TRIP_STEPS) continue;
    for (const next of neighbors(map.tiles, id)) {
      if (!map.isOpen(next) || previous.has(next)) continue;
      previous.set(next, id);
      queue.push({ id: next, steps: steps + 1 });
    }
  }
}

function nearSite(tiles: readonly Tile[], openTile: number, site: number): Point {
  const [x, z] = worldPosition(tiles[openTile]);
  const [siteX, siteZ] = worldPosition(tiles[site]);
  // Stop before the shared edge, leaving space between the actor and the building.
  return [x + (siteX - x) * .36, z + (siteZ - z) * .36];
}

function visit(map: WalkableMap, origin: Site, sites: Site[]): Point[] | undefined {
  const goals = new Map<number, number>();
  for (const site of sites) {
    for (const approach of site.approaches) {
      if (!goals.has(approach)) goals.set(approach, site.id);
    }
  }
  const path = shortestPath(map, origin.approaches, goals);
  if (!path) return;
  const first = path[0];
  const last = path[path.length - 1];
  return [nearSite(map.tiles, first, origin.id), ...path.map(id => worldPosition(map.tiles[id])), nearSite(map.tiles, last, goals.get(last)!)];
}

function walkPast(map: WalkableMap, site: Site): Point[] {
  for (const approach of site.approaches) {
    const otherEdge = neighbors(map.tiles, approach).find(id => site.approaches.includes(id));
    if (otherEdge !== undefined) {
      return [nearSite(map.tiles, approach, site.id), worldPosition(map.tiles[approach]),
        worldPosition(map.tiles[otherEdge]), nearSite(map.tiles, otherEdge, site.id)];
    }
  }
  const approach = site.approaches[0];
  return [nearSite(map.tiles, approach, site.id), worldPosition(map.tiles[approach])];
}

function frontYard(tiles: readonly Tile[], home: number): Point[] {
  const [x, z] = worldPosition(tiles[home]);
  // The narrow lane stays inside the hex and outside the house model's footprint.
  return [[x - .66, z + .48], [x - .5, z + .72], [x + .5, z + .72], [x + .66, z + .48]];
}

function haulerDestination(state: GameState, origin: Site): BuildingType | undefined {
  if (origin.type === "workshop" && (state.season !== "winter" || state.tools > 0)) return "market";
  if (state.season !== "winter" && (origin.type === "quarry" || origin.type === "logging")) return "workshop";
  if (state.season === "autumn" && (origin.type === "watermill" || (origin.type === "field" && origin.sown))) return "granary";
}

export function activityRoutes(state: GameState): ActivityRoute[] {
  const tiles = state.valley.tiles;
  const map: WalkableMap = { tiles, isOpen: id => tiles[id].terrain === "meadow" && !state.buildings[id] };
  const sites: Site[] = Object.entries(state.buildings).flatMap(([key, building]) => {
    const id = Number(key);
    const approaches = neighbors(tiles, id).filter(map.isOpen);
    return approaches.length || building.type === "house" ? [{ id, ...building, approaches }] : [];
  });
  const routes: ActivityRoute[] = [];
  const destinations = sites.filter(site => CIVIC_SITES.includes(site.type));
  const firstHome = state.valley.start;
  const houses = sites.filter(site => site.type === "house")
    .sort((a, b) => Number(b.id === firstHome) - Number(a.id === firstHome))
    .slice(0, Math.min(3, state.households));
  for (const house of houses) {
    const points = house.approaches.length
      ? visit(map, house, destinations) ?? walkPast(map, house)
      : frontYard(tiles, house.id);
    routes.push({ role: "resident", points });
  }

  if (state.season !== "winter") {
    const fields = sites.filter(site => site.type === "field" && site.sown).slice(0, 2);
    for (const field of fields) routes.push({ role: "farmer", points: walkPast(map, field) });
  }

  let haulers = 0;
  for (const site of sites) {
    const type = haulerDestination(state, site);
    if (!type) continue;
    const points = visit(map, site, sites.filter(destination => destination.type === type));
    if (!points) continue;
    routes.push({ role: "hauler", points });
    if (++haulers === 2) break;
  }
  return routes;
}
