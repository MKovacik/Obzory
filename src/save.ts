import {
  BUILDINGS, BUILDING_UNLOCKS, MAX_HARVEST_STORAGE_LOSS, MAX_WORK_POINTS, RESOURCE_KEYS, SEASONS, WORKER_BUILDINGS,
  buildingTerrainRestriction, completedWinters, housingCapacity, requiresBridge, upgradeChecks, workBudget, workerCapacity, workersAssigned,
  type Building, type DrawnEvent, type GameState, type SeasonReport, type SeasonStock, type Stock,
} from "./game.ts";
import { EVENTS } from "./events.ts";
import { MAX_FOREST_TIMBER, initialForestry, timberYardCapacity, type Forestry } from "./forestry.ts";
import { grainStoreCapacity, type GrainReport } from "./grain.ts";
import { MAP_VERSION, generateValley } from "./map.ts";

const SAVE_VERSION = 6;

function inheritedAssignments(buildings: GameState["buildings"], capacity: number): GameState["assignments"] {
  const sitesOfType = (type: Building["type"]) => Object.entries(buildings).flatMap(([id, building]) => building.type === type ? [Number(id)] : []);
  const industries = (["quarry", "workshop", "market", "watermill", "logging"] as const).map(sitesOfType);
  const priority = [...sitesOfType("field"), ...industries.flatMap(sites => sites.slice(0, 1)), ...industries.flatMap(sites => sites.slice(1))];
  return Object.fromEntries(priority.slice(0, capacity).map(tile => [tile, true] as const));
}

export function serializeGame(state: GameState): string {
  const { valley, ...progress } = state;
  return JSON.stringify({ version: SAVE_VERSION, mapVersion: valley.version, progress });
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function integer(value: unknown, min = 0, max = 10_000): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function season(value: unknown): value is GameState["season"] {
  return SEASONS.some(item => item === value);
}

function event(value: unknown, hasGrain: boolean): value is DrawnEvent {
  if (!object(value)) return false;
  const card = EVENTS.find(item => item.id === value.id);
  return Boolean(card && integer(value.food, -3, 3) && integer(value.wood, -3, 3)
    && (value.grain === undefined || (hasGrain && !card.favorable && integer(value.grain, -3, -1) && value.food <= 0
      && value.food + value.grain >= -3))
    && typeof value.pending === "boolean" && typeof value.responded === "boolean"
    && (!(value.pending || value.responded) || card.response)
    && !(value.pending && value.responded));
}

function report(value: unknown, legacy: boolean, currentYear: number): value is (Omit<SeasonReport, "stock" | "grain">
  & { stock?: unknown; grain?: unknown }) | null {
  return value === null || (object(value) && season(value.season) && integer(value.year, 1, currentYear)
    && integer(value.harvest) && integer(value.storageLoss, 0, legacy ? 1 : MAX_HARVEST_STORAGE_LOSS)
    && integer(value.foodNeeded) && integer(value.foodUsed, 0, value.foodNeeded)
    && integer(value.woodNeeded) && integer(value.woodUsed, 0, value.woodNeeded)
    && integer(value.arrivals, 0, 1));
}

function grainReport(value: unknown): GrainReport | undefined {
  if (!object(value)) return;
  const { harvested, delivered, lost, cooked } = value;
  if (!integer(harvested, 0, Number.MAX_SAFE_INTEGER) || !integer(delivered, 0, harvested)
    || !integer(lost, 0, harvested) || harvested - delivered !== lost || !integer(cooked)) return;
  return { harvested, delivered, lost, cooked };
}

function stock(value: unknown, version: number, min = 0): Stock | undefined {
  if (!object(value)) return;
  const { food, wood, stone, tools } = value;
  const blocks = version >= 4 ? value.blocks : 0;
  const logs = version >= 5 ? value.logs : 0;
  const planks = version >= 5 ? value.planks : 0;
  const grain = version >= 6 ? value.grain : 0;
  const max = version >= 4 ? Number.MAX_SAFE_INTEGER : 10_000;
  if (!integer(food, min, max) || !integer(wood, min, max) || !integer(stone, min, max)
    || !integer(tools, min, max) || !integer(blocks, min, max) || !integer(logs, min, max)
    || !integer(planks, min, max) || !integer(grain, min, max)) return;
  return { food, grain, wood, logs, planks, stone, tools, blocks };
}

function seasonStock(value: unknown, version: number): SeasonStock | undefined {
  if (!object(value)) return;
  const opening = stock(value.opening, version);
  const production = stock(value.production, version);
  const consumption = stock(value.consumption, version);
  const events = stock(value.events, version, -10_000);
  const closing = stock(value.closing, version);
  if (!opening || !production || !consumption || !events || !closing) return;
  for (const key of RESOURCE_KEYS) {
    const beforeEvents = opening[key] + (production[key] - consumption[key]);
    if (!integer(beforeEvents, 0, Number.MAX_SAFE_INTEGER) || closing[key] !== beforeEvents + events[key]) return;
  }
  return { opening, production, consumption, events, closing };
}

function restoreForestry(
  value: unknown,
  state: Pick<GameState, "mode" | "valley" | "buildings" | "logs" | "planks">,
): Forestry | undefined {
  if (!object(value)) return;
  const { stands, yards, cuts, modes } = value;
  if (!object(stands) || !object(yards) || !object(cuts) || !object(modes)) return;
  const forestry = initialForestry(state.valley.start);
  if (state.mode === "scenario") {
    if (state.logs || state.planks || [stands, yards, cuts, modes].some(group => Object.keys(group).length)) return;
    return forestry;
  }
  const tileIndex = (key: string) => {
    const tile = Number(key);
    return integer(tile, 0, state.valley.tiles.length - 1) && String(tile) === key ? tile : undefined;
  };
  for (const [key, count] of Object.entries(stands)) {
    const tile = tileIndex(key);
    if (tile === undefined || state.valley.tiles[tile].terrain !== "forest" || !integer(count, 0, MAX_FOREST_TIMBER - 1)) return;
    forestry.stands[tile] = count;
  }
  let total = 0;
  for (const [key, count] of Object.entries(yards)) {
    const tile = tileIndex(key);
    if (tile === undefined || !integer(count, 1, timberYardCapacity(state, tile))) return;
    forestry.yards[tile] = count;
    total += count;
  }
  if (total !== state.logs) return;
  for (const [key, cut] of Object.entries(cuts)) {
    const tile = tileIndex(key);
    if (tile === undefined || !Object.hasOwn(forestry.stands, tile) || cut !== true) return;
    forestry.cuts[tile] = true;
  }
  for (const [key, mode] of Object.entries(modes)) {
    const tile = tileIndex(key);
    if (tile === undefined || state.buildings[tile]?.type !== "logging" || mode !== "replant") return;
    forestry.modes[tile] = mode;
  }
  return forestry;
}

function restoreGrainStores(
  value: unknown,
  state: Pick<GameState, "mode" | "valley" | "buildings" | "grain">,
): Record<number, number> | undefined {
  if (!object(value)) return;
  const stores: Record<number, number> = {};
  let total = 0;
  for (const [key, count] of Object.entries(value)) {
    const tile = Number(key);
    if (!integer(tile, 0, state.valley.tiles.length - 1) || String(tile) !== key
      || !integer(count, 1, grainStoreCapacity(state, tile))) return;
    stores[tile] = count;
    total += count;
  }
  if (total === state.grain) return stores;
}

export function deserializeGame(text: string): GameState {
  const reject = () => { throw new Error("This file is not a supported Obzory save."); };
  let saved: unknown;
  try {
    saved = JSON.parse(text);
  } catch {
    return reject();
  }

  if (!object(saved) || !integer(saved.version, 1, SAVE_VERSION)
    || (saved.mapVersion !== 1 && saved.mapVersion !== MAP_VERSION) || !object(saved.progress)) return reject();
  const { version } = saved;
  const legacy = version === 1;
  const current = version === SAVE_VERSION;
  const data = saved.progress;
  const mode = version >= 4 ? data.mode : "scenario";
  if (mode !== "scenario" && mode !== "open-ended") return reject();
  const { seed, rng, year, workPoints, households, winterShortages, events, outcome } = data;
  const materials = stock(legacy ? { ...data, stone: 0, tools: 0 } : data, version);
  if (!integer(seed, 0, 0xffffffff) || !integer(rng, 0, 0xffffffff)
    || !integer(year, 1, mode === "scenario" ? 2 : Number.MAX_SAFE_INTEGER) || !season(data.season)
    || !integer(workPoints, 0, legacy ? 6 : MAX_WORK_POINTS) || !materials
    || !integer(households, 1) || !object(data.buildings) || !report(data.report, legacy, year)
    || !Array.isArray(events) || !events.every(item => event(item, current && mode === "open-ended"))
    || (outcome !== null && outcome !== "success" && outcome !== "shortage")
    || !integer(winterShortages, 0, completedWinters({ year, outcome }))) return reject();

  const initial = year === 1 && data.season === "spring";
  if (outcome && (mode !== "scenario" || year !== 2 || data.season !== "winter" || workPoints !== 0)) return reject();
  if (!outcome && workPoints === 0) return reject();
  if (initial !== (data.report === null) || events.length !== (initial || outcome ? 0 : 6)) return reject();
  if (new Set(events.map(item => item.id)).size !== events.length) return reject();
  if (events.length && (events.filter(item => EVENTS.find(card => card.id === item.id)?.favorable).length !== 3
    || events.filter(item => EVENTS.find(card => card.id === item.id)?.severe).length > 1
    || events.filter(item => item.pending || item.responded).length > 2)) return reject();

  let grain: GrainReport | null = null;
  if (current && data.report && data.report.grain !== null) {
    const restored = grainReport(data.report.grain);
    if (!restored || mode !== "open-ended" || data.report.harvest || data.report.storageLoss || data.report.stock === null
      || (data.report.season !== "autumn" && restored.harvested) || restored.cooked > data.report.foodUsed) return reject();
    grain = restored;
  }
  let ledger: SeasonStock | null = null;
  if (!legacy && data.report && data.report.stock !== null) {
    const savedStock = seasonStock(data.report.stock, version);
    if (!savedStock
      || savedStock.events.food !== events.reduce((total, item) => total + item.food, 0)
      || savedStock.events.grain !== events.reduce((total, item) => total + (item.grain ?? 0), 0)
      || savedStock.events.wood !== events.reduce((total, item) => total + item.wood, 0)
      || savedStock.events.stone !== 0 || savedStock.events.tools !== 0 || savedStock.events.blocks !== 0
      || savedStock.events.logs !== 0 || savedStock.events.planks !== 0
      || savedStock.consumption.food !== data.report.foodUsed - (grain?.cooked ?? 0) + data.report.storageLoss
      || savedStock.production.grain !== (grain?.delivered ?? 0) || savedStock.consumption.grain !== (grain?.cooked ?? 0)
      || savedStock.consumption.wood + savedStock.consumption.logs < data.report.woodUsed
      || (mode === "scenario" && Object.values(savedStock).some(line => line.logs || line.planks || line.grain))
      || (!grain && Object.values(savedStock).some(line => line.grain))
      || savedStock.production.food < data.report.harvest) return reject();
    ledger = savedStock;
  }

  const valley = generateValley(seed, saved.mapVersion);
  const buildings: Record<number, Building> = {};
  for (const [key, value] of Object.entries(data.buildings)) {
    const id = Number(key);
    if (!integer(id, 0, valley.tiles.length - 1) || String(id) !== key
      || !object(value) || typeof value.type !== "string" || !Object.hasOwn(BUILDINGS, value.type)
      || (value.type === "bridge" && version < 4)
      || ((value.type === "timberYard" || value.type === "sawmill") && (version < 5 || mode !== "open-ended"))
      || typeof value.sown !== "boolean" || (value.type !== "field" && value.sown)) return reject();
    const building: Building = { type: value.type as Building["type"], sown: value.sown };
    if (version >= 4 && value.level !== undefined) {
      if (value.level !== 2 || (building.type !== "house" && building.type !== "townHall")) return reject();
      building.level = 2;
    }
    buildings[id] = building;
  }
  const counts = new Map<Building["type"], number>();
  for (const [id, building] of Object.entries(buildings)) {
    const tile = Number(id);
    if (buildingTerrainRestriction({ valley, buildings }, tile, building.type)
      || (valley.version === MAP_VERSION && requiresBridge({ valley, buildings }, tile))) return reject();
    counts.set(building.type, (counts.get(building.type) ?? 0) + 1);
  }
  if (buildings[valley.start]?.type !== "house" || housingCapacity({ buildings }) < households) return reject();
  for (const [type, count] of counts) {
    const unlock = BUILDING_UNLOCKS[type];
    if (unlock && (legacy || households < unlock.households || (unlock.unique && count > 1)
      || (unlock.requires && !counts.has(unlock.requires))
      || (unlock.requiresLevel && !Object.values(buildings).some(building =>
        building.type === unlock.requires && building.level === unlock.requiresLevel)))) return reject();
  }

  const forestry = version >= 5 ? restoreForestry(data.forestry, { ...materials, mode, valley, buildings }) : initialForestry(valley.start);
  if (!forestry) return reject();
  const grainStores = current ? restoreGrainStores(data.grainStores, { ...materials, mode, valley, buildings }) : {};
  if (!grainStores) return reject();

  const capacity = workerCapacity({ households });
  const explicitStaffing = saved.version >= 3;
  const assignments: GameState["assignments"] = explicitStaffing ? {} : inheritedAssignments(buildings, capacity);
  if (explicitStaffing) {
    if (!object(data.assignments)) return reject();
    for (const [key, value] of Object.entries(data.assignments)) {
      const tile = Number(key);
      const building = buildings[tile];
      if (String(tile) !== key || value !== true || !building || !WORKER_BUILDINGS.has(building.type)) return reject();
      assignments[tile] = true;
    }
    if (workersAssigned({ assignments }) > capacity) return reject();
  }
  const state: GameState = {
    ...materials, mode, seed, rng, year, season: data.season, workPoints, households, winterShortages, valley, buildings, assignments, forestry,
    grainStores, events, report: data.report ? { ...data.report, grain, stock: ledger } : null, outcome,
  };
  if (workPoints > Math.max(6, workBudget(state))
    || Object.entries(buildings).some(([tile, building]) => building.level === 2
      && upgradeChecks(state, Number(tile)).some(check => !check.met))) return reject();
  return state;
}
