import { forecastSeason, isStaffed, usesForestry, type BuildingType, type GameState } from "./game.ts";
import { bridgeBanks, neighbors, worldPosition, type Tile } from "./map.ts";

export type ActivityRole = "resident" | "farmer" | "worker" | "hauler";
type Point = [x: number, z: number, y?: number];
export interface ActivityRoute { role: ActivityRole; points: Point[]; cargo?: "logs" }

interface Site {
  id: number;
  type: BuildingType;
  sown: boolean;
  approaches: number[];
}

interface WalkableMap {
  tiles: readonly Tile[];
  isOpen: (id: number) => boolean;
  crossings: ReadonlyMap<number, readonly [number, number]>;
}

const MAX_TRIP_STEPS = 6;
const MAX_WORKERS = 4;
const CIVIC_SITES: readonly BuildingType[] = ["well", "market", "townHall"];
// Match the west-to-east surface of the fitted bridge model, with foot clearance.
const BRIDGE_PROFILE = [
  [-1.14, .022], [-1.05, .062], [-.90, .138], [-.72, .198], [-.55, .220], [0, .220],
  [.55, .220], [.72, .198], [.90, .138], [1.05, .062], [1.14, .022],
] as const;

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
    for (const next of map.crossings.get(id) ?? neighbors(map.tiles, id)) {
      if (previous.has(next) || !(map.isOpen(next) || map.crossings.get(next)?.includes(id))) continue;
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

function pathPoints(map: WalkableMap, path: number[]): Point[] {
  return path.flatMap<Point>((id, index) => {
    const [x, z] = worldPosition(map.tiles[id]);
    const banks = map.crossings.get(id);
    if (!banks) return [[x, z]];
    const direction = path[index - 1] === banks[0] ? 1 : -1;
    return BRIDGE_PROFILE.map(([offset, y]) => [x + offset * direction, z, y]);
  });
}

function timberApproach(map: WalkableMap, route: number[]): Point[] | undefined {
  if (route.length < 2) return;
  const origin = route[0];
  const destination = route[route.length - 1];
  const openTiles = route.slice(1, -1);
  if (!openTiles.length) {
    // Adjacent stands and buildings hand over at the shared edge, clear of their centers.
    const [x, z] = worldPosition(map.tiles[origin]);
    const [toX, toZ] = worldPosition(map.tiles[destination]);
    const dx = toX - x;
    const dz = toZ - z;
    return [[x + dx * .46 - dz * .14, z + dz * .46 + dx * .14],
      [x + dx * .54 + dz * .14, z + dz * .54 - dx * .14]];
  }
  return [nearSite(map.tiles, openTiles[0], origin), ...pathPoints(map, openTiles),
    nearSite(map.tiles, openTiles[openTiles.length - 1], destination)];
}

function forestryRoute(map: WalkableMap, job: ReturnType<typeof forecastSeason>["timber"]["jobs"][number]): ActivityRoute | undefined {
  if (job.reason) return;
  if (job.kind === "replant") {
    const points = timberApproach(map, job.path);
    if (points) return { role: "worker", points };
  }
  if (!job.logs || job.yard === undefined) return;
  const loadedRoute = job.kind === "harvest" ? job.path.slice(1) : job.path.slice(0, job.path.indexOf(job.yard) + 1).reverse();
  const points = timberApproach(map, loadedRoute);
  if (points) return { role: "hauler", points, cargo: "logs" };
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
  return [nearSite(map.tiles, first, origin.id), ...pathPoints(map, path), nearSite(map.tiles, last, goals.get(last)!)];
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

function haulerDestination(season: GameState["season"], origin: Site): BuildingType | undefined {
  if (origin.type === "workshop") return "market";
  if (origin.type === "quarry" || origin.type === "logging") return "workshop";
  if (season === "autumn" && (origin.type === "watermill" || origin.type === "field")) return "granary";
}

export function activityRoutes(state: GameState): ActivityRoute[] {
  const tiles = state.valley.tiles;
  const forestry = usesForestry(state);
  const isForestryJob = (type: BuildingType) => forestry && (type === "logging" || type === "sawmill");
  const isOpen = (id: number) => tiles[id].terrain === "meadow" && !state.buildings[id];
  const crossings = new Map<number, readonly [number, number]>();
  for (const [key, building] of Object.entries(state.buildings)) {
    if (building.type !== "bridge") continue;
    const id = Number(key);
    const banks = bridgeBanks(tiles, id);
    if (banks?.every(isOpen)) crossings.set(id, banks);
  }
  const map: WalkableMap = { tiles, isOpen, crossings };
  const sites: Site[] = Object.entries(state.buildings).flatMap(([key, building]) => {
    const id = Number(key);
    const approaches = neighbors(tiles, id).filter(map.isOpen);
    return approaches.length || building.type === "house" || isForestryJob(building.type)
      ? [{ id, ...building, approaches }]
      : [];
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

  const staffed = sites.filter(site => isStaffed(state, site.id));
  if (state.outcome || !staffed.length) return routes;

  const { byBuilding, timber } = forecastSeason(state);
  const forestWork = new Map<number, ActivityRoute>();
  for (const [site, job] of Object.entries(timber.jobs)) {
    const route = forestryRoute(map, job);
    if (route) forestWork.set(Number(site), route);
  }
  const active = staffed.filter(site => {
    if (isForestryJob(site.type)) return forestWork.has(site.id);
    if (site.type === "field") return site.sown && state.season !== "winter";
    if (site.type === "logging") return true;
    const movement = byBuilding[site.id];
    return movement && Object.values(movement.production).some(amount => amount > 0);
  });
  const home = tiles[firstHome];
  const distanceFromHome = ({ id }: Site) => {
    const q = tiles[id].q - home.q;
    const r = tiles[id].r - home.r;
    return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
  };
  active.sort((a, b) => Number(forestWork.has(b.id)) - Number(forestWork.has(a.id)) || distanceFromHome(a) - distanceFromHome(b) || a.id - b.id);
  for (const site of active.slice(0, MAX_WORKERS)) {
    const forestryWork = forestWork.get(site.id);
    if (forestryWork) {
      routes.push(forestryWork);
      continue;
    }
    const type = haulerDestination(state.season, site);
    const candidates = type === "granary" ? sites : active;
    const route = type && visit(map, site, candidates.filter(destination => destination.type === type));
    if (route) routes.push({ role: "hauler", points: route });
    else routes.push({ role: site.type === "field" ? "farmer" : "worker", points: walkPast(map, site) });
  }
  return routes;
}
