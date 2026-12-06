import { deliveryRoutes } from "./delivery-routes.ts";
import type { GameState } from "./game.ts";

const PANTRY_CAPACITY = 12;
const GRANARY_CAPACITY = 20;

export interface GrainReport {
  harvested: number;
  delivered: number;
  lost: number;
  cooked: number;
}

interface Harvest extends Omit<GrainReport, "cooked"> {
  reason?: string;
}

interface GrainPlan extends GrainReport {
  stores: Record<number, number>;
  harvests: Record<number, Harvest>;
  deliveries: { field: number; store: number; grain: number; path: number[] }[];
  mealDeliveries: { store: number; house: number; grain: number; path: number[] }[];
  reachableStores: number[];
  reachableBeforeMeals: number;
  reachableAfterMeals: number;
}

interface Demand {
  tile: number;
  amount: number;
  sources: number[];
}

function allocate(demands: readonly Demand[], capacity: (source: number) => number) {
  type Supply = { free: number; allocations: Map<number, number> };
  type Visit = { demand: Demand; amount: number; previous?: { visit: Visit; supply: Supply } };
  const sources = new Map<number, Supply>();
  const demandAt = new Map(demands.map(demand => [demand.tile, demand]));

  function augment(demand: Demand, amount: number): number {
    const queue: Visit[] = [{ demand, amount }];
    const seenDemands = new Set([demand.tile]);
    const seenSources = new Set<number>();
    for (let index = 0; index < queue.length; index++) {
      const visit = queue[index];
      for (const id of visit.demand.sources) {
        if (seenSources.has(id)) continue;
        seenSources.add(id);
        let supply = sources.get(id);
        if (!supply) {
          supply = { free: capacity(id), allocations: new Map() };
          sources.set(id, supply);
        }
        if (supply.free) {
          const added = Math.min(visit.amount, supply.free);
          supply.free -= added;
          let current = visit;
          let source = supply;
          while (true) {
            const tile = current.demand.tile;
            source.allocations.set(tile, (source.allocations.get(tile) ?? 0) + added);
            if (!current.previous) return added;
            const previousSource = current.previous.supply;
            const replaced = previousSource.allocations.get(tile)! - added;
            if (replaced) previousSource.allocations.set(tile, replaced);
            else previousSource.allocations.delete(tile);
            source = previousSource;
            current = current.previous.visit;
          }
        }
        // A full source can serve this demand if an earlier recipient can use another source.
        for (const [tile, assigned] of supply.allocations) {
          if (seenDemands.has(tile)) continue;
          seenDemands.add(tile);
          queue.push({ demand: demandAt.get(tile)!, amount: Math.min(visit.amount, assigned), previous: { visit, supply } });
        }
      }
    }
    return 0;
  }

  for (const demand of demands) {
    let remaining = demand.amount;
    while (remaining) {
      const filled = augment(demand, remaining);
      if (!filled) break;
      remaining -= filled;
    }
  }
  return (tile: number, source: number) => sources.get(source)?.allocations.get(tile) ?? 0;
}

export function usesGrain(state: Pick<GameState, "mode">): boolean {
  return state.mode === "open-ended";
}

export function grainStoreCapacity(state: Pick<GameState, "mode" | "valley" | "buildings">, tile: number): number {
  if (!usesGrain(state)) return 0;
  if (tile === state.valley.start) return PANTRY_CAPACITY;
  return state.buildings[tile]?.type === "granary" ? GRANARY_CAPACITY : 0;
}

function grainStores(state: GameState): number[] {
  return [state.valley.start, ...Object.keys(state.buildings).map(Number).filter(tile => state.buildings[tile].type === "granary")];
}

export function grainCapacity(state: GameState): number {
  return grainStores(state).reduce((total, tile) => total + grainStoreCapacity(state, tile), 0);
}

export function grainAtStore(state: GameState, tile: number): number {
  return state.grainStores[tile] ?? 0;
}

export function grainStoreAccess(state: GameState) {
  return deliveryRoutes(state).search(grainStores(state));
}

function occupiedHomes(state: GameState) {
  let remaining = state.households;
  const home = state.valley.start;
  const houses = [home, ...Object.keys(state.buildings).map(Number).filter(tile => tile !== home && state.buildings[tile].type === "house")];
  return houses.flatMap(tile => {
    if (!remaining) return [];
    const count = Math.min(remaining, state.buildings[tile].level ?? 1);
    remaining -= count;
    return [{ tile, count }];
  });
}

function removeGrain(stores: Record<number, number>, store: number, amount: number): void {
  const remaining = stores[store] - amount;
  if (remaining) stores[store] = remaining;
  else delete stores[store];
}

export function loseGrain(state: GameState, amount: number): number {
  if (!amount || !usesGrain(state)) return 0;
  const stores = { ...state.grainStores };
  let remaining = Math.min(amount, state.grain);
  const loss = remaining;
  for (const [id, stock] of Object.entries(stores)) {
    if (!remaining) break;
    const lost = Math.min(stock, remaining);
    removeGrain(stores, Number(id), lost);
    remaining -= lost;
  }
  state.grain -= loss;
  state.grainStores = stores;
  return loss;
}

export function planGrain(state: GameState, fields: readonly { field: number; amount: number }[]) {
  const grain: GrainPlan = {
    harvested: 0, delivered: 0, lost: 0, cooked: 0, stores: { ...state.grainStores },
    harvests: {}, deliveries: [], mealDeliveries: [], reachableStores: [], reachableBeforeMeals: 0, reachableAfterMeals: 0,
  };
  const noCooking = { cooked: 0, cook: () => undefined };
  if (!usesGrain(state)) return { grain, prepareMeals: () => noCooking };

  const storage = grainStores(state);
  const { path: route } = deliveryRoutes(state);
  const stored = (tile: number) => grain.stores[tile] ?? 0;
  const routesTo = (tile: number) => storage.flatMap(store => {
    const path = route(tile, store);
    return path ? [{ store, path }] : [];
  }).sort((a, b) => a.path.length - b.path.length || a.store - b.store);

  const harvests = fields.map(({ field, amount }) => ({ field, amount, routes: routesTo(field) }));
  const storedHarvest = allocate(harvests.map(({ field, amount, routes }) => ({
    tile: field, amount, sources: routes.map(({ store }) => store),
  })), store => grainStoreCapacity(state, store) - stored(store));

  for (const { field, amount, routes } of harvests) {
    let remaining = amount;
    for (const { store, path } of routes) {
      const accepted = storedHarvest(field, store);
      if (!accepted) continue;
      grain.stores[store] = stored(store) + accepted;
      grain.deliveries.push({ field, store, grain: accepted, path });
      remaining -= accepted;
    }
    const harvest: Harvest = { harvested: amount, delivered: amount - remaining, lost: remaining };
    if (remaining) harvest.reason = routes.length ? "Reachable grain stores are full" : "No walking route to a grain store";
    grain.harvests[field] = harvest;
    grain.harvested += amount;
    grain.delivered += harvest.delivered;
    grain.lost += remaining;
  }

  const homes = occupiedHomes(state).map(home => {
    const routes = routesTo(home.tile);
    return { ...home, routes, available: routes.reduce((total, { store }) => total + stored(store), 0) };
  }).sort((a, b) => a.available - b.available);
  const supply = new Set(homes.flatMap(home => home.routes.map(({ store }) => store)));
  grain.reachableStores = [...supply];
  const accessible = () => grain.reachableStores.reduce((total, store) => total + stored(store), 0);
  grain.reachableBeforeMeals = accessible();
  grain.reachableAfterMeals = grain.reachableBeforeMeals;

  function prepareMeals(readyFood: number, mealsPerHousehold: number) {
    if (readyFood >= state.households * mealsPerHousehold || !grain.reachableBeforeMeals) return noCooking;
    const ready = -1;
    const meals = allocate(homes.map(home => ({
      tile: home.tile, amount: home.count * mealsPerHousehold, sources: [ready, ...home.routes.map(({ store }) => store)],
    })), store => store === ready ? readyFood : stored(store));
    const deliveries: GrainPlan["mealDeliveries"] = [];
    let cooked = 0;
    for (const home of homes) {
      for (const { store, path } of home.routes) {
        const used = meals(home.tile, store);
        if (!used) continue;
        deliveries.push({ store, house: home.tile, grain: used, path: [...path].reverse() });
        cooked += used;
      }
    }
    return {
      cooked,
      cook() {
        for (const { store, grain: used } of deliveries) removeGrain(grain.stores, store, used);
        grain.mealDeliveries = deliveries;
        grain.cooked = cooked;
        grain.reachableAfterMeals = accessible();
      },
    };
  }

  return { grain, prepareMeals };
}
