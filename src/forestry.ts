import type { GameState } from "./game.ts";
import { bridgeBanks, neighbors } from "./map.ts";

export const MAX_FOREST_TIMBER = 8;
export const HOME_TIMBER_CAPACITY = 8;
export const TIMBER_YARD_CAPACITY = 12;

const CUT_LOGS = 3;
const GATHER_LOGS = 2;
const MILL_LOGS = 2;
const MILL_PLANKS = 3;
const REPLANT_GROWTH = 2;

export type LoggingMode = "harvest" | "replant";

export interface Forestry {
  stands: Record<number, number>;
  yards: Record<number, number>;
  cuts: Record<number, true>;
  modes: Record<number, "replant">;
}

interface TimberJob {
  kind: "harvest" | "replant" | "saw";
  forest?: number;
  yard?: number;
  path: number[];
  logs: number;
  planks: number;
  reason?: string;
}

export function initialForestry(start: number, logs = 0): Forestry {
  return { stands: {}, yards: logs ? { [start]: logs } : {}, cuts: {}, modes: {} };
}

export function usesForestry(state: Pick<GameState, "mode">): boolean {
  return state.mode === "open-ended";
}

export function forestTimber(state: GameState, tile: number): number {
  return state.valley.tiles[tile]?.terrain === "forest" ? state.forestry.stands[tile] ?? MAX_FOREST_TIMBER : 0;
}

export function timberYardCapacity(state: Pick<GameState, "mode" | "valley" | "buildings">, tile: number): number {
  if (!usesForestry(state)) return 0;
  if (tile === state.valley.start) return HOME_TIMBER_CAPACITY;
  return state.buildings[tile]?.type === "timberYard" ? TIMBER_YARD_CAPACITY : 0;
}

function yards(state: GameState): number[] {
  return [state.valley.start, ...Object.keys(state.buildings).map(Number).filter(tile => state.buildings[tile].type === "timberYard")];
}

export function timberCapacity(state: GameState): number {
  return yards(state).reduce((total, yard) => total + timberYardCapacity(state, yard), 0);
}

export function timberAtYard(state: GameState, tile: number): number {
  return state.forestry.yards[tile] ?? 0;
}

export function loggingMode(state: GameState, tile: number): LoggingMode {
  return state.forestry.modes[tile] ?? "harvest";
}

function timberRoutes(state: GameState) {
  const { tiles } = state.valley;
  const open = (tile: number) => tiles[tile].terrain === "meadow" && !state.buildings[tile];
  const crossings = new Map<number, readonly [number, number]>();
  for (const [id, building] of Object.entries(state.buildings)) {
    if (building.type !== "bridge") continue;
    const tile = Number(id);
    const banks = bridgeBanks(tiles, tile);
    if (banks?.every(open)) crossings.set(tile, banks);
  }
  const searches = new Map<number, Map<number, number | undefined>>();
  function search(origin: number) {
    const queue = [origin];
    const previous = new Map<number, number | undefined>([[origin, undefined]]);
    for (let index = 0; index < queue.length; index++) {
      const current = queue[index];
      for (const next of crossings.get(current) ?? neighbors(tiles, current)) {
        if (previous.has(next)) continue;
        const crossing = crossings.get(next)?.includes(current);
        const traversable = open(next) || crossing;
        const destination = tiles[next].terrain === "forest" || (state.buildings[next] && tiles[next].terrain === "meadow");
        if (!traversable && !destination) continue;
        previous.set(next, current);
        if (traversable) queue.push(next);
      }
    }
    return previous;
  }
  return (origin: number, destination: number): number[] | undefined => {
    let previous = searches.get(origin);
    if (!previous) {
      previous = search(origin);
      searches.set(origin, previous);
    }
    if (!previous.has(destination)) return;
    const path: number[] = [];
    for (let tile: number | undefined = destination; tile !== undefined; tile = previous.get(tile)) path.push(tile);
    return path.reverse();
  };
}

function closestYard(
  yards: readonly number[],
  forestOrMill: number,
  route: ReturnType<typeof timberRoutes>,
  eligible: (yard: number) => boolean = () => true,
  priority: (yard: number) => number = () => 0,
) {
  const reachable = yards.flatMap(yard => {
    const path = eligible(yard) && route(forestOrMill, yard);
    return path ? [{ yard, path }] : [];
  });
  reachable.sort((a, b) => priority(b.yard) - priority(a.yard) || a.path.length - b.path.length || a.yard - b.yard);
  return reachable[0];
}

function cutStand(forestry: Forestry, tile: number, yard: number, count: number): void {
  forestry.stands[tile] = (forestry.stands[tile] ?? MAX_FOREST_TIMBER) - count;
  forestry.cuts[tile] = true;
  forestry.yards[yard] = (forestry.yards[yard] ?? 0) + count;
}

export function manualTimber(state: GameState, forest: number) {
  const standing = forestTimber(state, forest);
  if (!standing) return { reason: "This stand is depleted. Let it recover or assign a logging worker to replant." };
  const route = timberRoutes(state);
  const storage = yards(state);
  const deliverable = (yard: number) => Math.min(GATHER_LOGS, standing, timberYardCapacity(state, yard) - timberAtYard(state, yard));
  const delivery = closestYard(storage, forest, route, yard => deliverable(yard) > 0, deliverable);
  if (!delivery) {
    return { reason: closestYard(storage, forest, route) ? "Reachable timber yards are full." : "This stand needs a route to a timber yard." };
  }
  return { count: deliverable(delivery.yard), yard: delivery.yard };
}

export function gatherTimber(state: GameState, forest: number, delivery: { yard: number; count: number }): Forestry {
  const forestry = { ...state.forestry, stands: { ...state.forestry.stands }, yards: { ...state.forestry.yards }, cuts: { ...state.forestry.cuts } };
  cutStand(forestry, forest, delivery.yard, delivery.count);
  return forestry;
}

export function planTimber(state: GameState, winterFuel: number) {
  const jobs: Record<number, TimberJob> = {};
  const growth: Record<number, { natural: number; replanted: number }> = {};
  const timber = { jobs, growth, fuelNeeded: 0, fuelReserved: 0, logsUsed: 0, forestry: state.forestry };
  if (!usesForestry(state)) return timber;

  const forestry = { ...state.forestry, stands: { ...state.forestry.stands }, yards: { ...state.forestry.yards }, cuts: { ...state.forestry.cuts } };
  const { tiles } = state.valley;
  const route = timberRoutes(state);
  const storage = yards(state);
  const logging = Object.keys(state.buildings).map(Number).filter(tile => state.buildings[tile].type === "logging");
  const available = (yard: number) => forestry.yards[yard] ?? 0;
  const room = (yard: number) => timberYardCapacity(state, yard) - available(yard);
  const standing = (forest: number) => forestry.stands[forest] ?? MAX_FOREST_TIMBER;
  const adjacentStands = (tile: number) => neighbors(tiles, tile).filter(id => tiles[id].terrain === "forest");

  for (const tile of logging) {
    if (loggingMode(state, tile) !== "harvest") continue;
    const job: TimberJob = jobs[tile] = { kind: "harvest", path: [], logs: 0, planks: 0 };
    if (!state.assignments[tile]) { job.reason = "Waiting for a worker"; continue; }
    const stands = adjacentStands(tile).filter(forest => standing(forest) > 0);
    if (!stands.length) { job.reason = "Nearby stands are depleted"; continue; }
    const deliveries = stands.flatMap(forest => {
      const deliverable = (yard: number) => Math.min(standing(forest), CUT_LOGS, room(yard));
      const delivery = closestYard(storage, forest, route, yard => deliverable(yard) > 0, deliverable);
      if (!delivery) return [];
      return [{ ...delivery, forest, logs: deliverable(delivery.yard) }];
    });
    deliveries.sort((a, b) => b.logs - a.logs || a.path.length - b.path.length || a.forest - b.forest);
    const delivery = deliveries[0];
    if (delivery) {
      const { forest, yard, logs, path } = delivery;
      cutStand(forestry, forest, yard, logs);
      Object.assign(job, { forest, yard, logs, path: [tile, ...path] });
    } else {
      job.reason = stands.some(forest => closestYard(storage, forest, route))
        ? "Reachable timber yards are full" : "No path from a nearby stand to a timber yard";
    }
  }

  let totalLogs = storage.reduce((total, yard) => total + available(yard), 0);
  const fuelReserved = Math.min(winterFuel, totalLogs);
  let plankRoom = Number.MAX_SAFE_INTEGER - state.planks;
  for (const [id, building] of Object.entries(state.buildings)) {
    if (building.type !== "sawmill") continue;
    const tile = Number(id);
    const job: TimberJob = jobs[tile] = { kind: "saw", path: [], logs: 0, planks: 0 };
    if (!state.assignments[tile]) { job.reason = "Waiting for a worker"; continue; }
    if (plankRoom < MILL_PLANKS) { job.reason = "Plank stores are full"; continue; }
    if (totalLogs - fuelReserved < MILL_LOGS) {
      job.reason = fuelReserved ? "Logs are reserved for winter heating" : "Waiting for two delivered logs";
      continue;
    }
    const pickup = closestYard(storage, tile, route, yard => available(yard) >= MILL_LOGS);
    if (!pickup) { job.reason = "No reachable timber yard has two logs"; continue; }
    const remaining = available(pickup.yard) - MILL_LOGS;
    if (remaining) forestry.yards[pickup.yard] = remaining;
    else delete forestry.yards[pickup.yard];
    totalLogs -= MILL_LOGS;
    plankRoom -= MILL_PLANKS;
    Object.assign(job, {
      yard: pickup.yard, logs: MILL_LOGS, planks: MILL_PLANKS,
      path: [...pickup.path, ...pickup.path.slice(0, -1).reverse()],
    });
  }

  for (const tile of logging) {
    if (loggingMode(state, tile) !== "replant") continue;
    const job: TimberJob = jobs[tile] = { kind: "replant", path: [], logs: 0, planks: 0 };
    if (!state.assignments[tile]) { job.reason = "Waiting for a worker"; continue; }
    if (state.season === "winter") { job.reason = "Replanting resumes in spring"; continue; }
    const forest = adjacentStands(tile).filter(id => standing(id) < MAX_FOREST_TIMBER)
      .sort((a, b) => standing(a) - standing(b) || a - b)[0];
    if (forest === undefined) { job.reason = "Nearby stands are fully grown"; continue; }
    const replanted = Math.min(REPLANT_GROWTH, MAX_FOREST_TIMBER - standing(forest));
    forestry.stands[forest] = standing(forest) + replanted;
    growth[forest] = { natural: 0, replanted: (growth[forest]?.replanted ?? 0) + replanted };
    Object.assign(job, { forest, path: [tile, forest] });
  }

  if (state.season !== "winter") {
    for (const [id, count] of Object.entries(forestry.stands)) {
      const tile = Number(id);
      if (!forestry.cuts[tile] && count < MAX_FOREST_TIMBER) {
        forestry.stands[tile]++;
        growth[tile] = { natural: 1, replanted: growth[tile]?.replanted ?? 0 };
      }
      if (forestry.stands[tile] === MAX_FOREST_TIMBER) delete forestry.stands[tile];
    }
  }
  forestry.cuts = {};

  const logsUsed = state.season === "winter" ? fuelReserved : 0;
  let heating = logsUsed;
  for (const yard of storage) {
    if (!heating) break;
    const burn = Math.min(available(yard), heating);
    const remaining = available(yard) - burn;
    if (remaining) forestry.yards[yard] = remaining;
    else delete forestry.yards[yard];
    heating -= burn;
  }
  return { jobs, growth, fuelNeeded: winterFuel, fuelReserved, logsUsed, forestry };
}
