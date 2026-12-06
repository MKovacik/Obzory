import {
  BUILDINGS, BUILDING_UNLOCKS, MAX_HARVEST_STORAGE_LOSS, MAX_WORK_POINTS, RESOURCE_KEYS, SEASONS, WORKER_BUILDINGS,
  buildingTerrainRestriction, workBudget, workerCapacity, workersAssigned,
  type Building, type DrawnEvent, type GameState, type SeasonReport, type SeasonStock, type Stock,
} from "./game.ts";
import { EVENTS } from "./events.ts";
import { MAP_VERSION, generateValley } from "./map.ts";

const SAVE_VERSION = 3;

function inheritedAssignments(buildings: GameState["buildings"], capacity: number): GameState["assignments"] {
  const sitesOfType = (type: Building["type"]) => Object.entries(buildings).flatMap(([id, building]) => building.type === type ? [Number(id)] : []);
  const industries = (["quarry", "workshop", "market", "watermill", "logging"] as const).map(sitesOfType);
  const priority = [...sitesOfType("field"), ...industries.flatMap(sites => sites.slice(0, 1)), ...industries.flatMap(sites => sites.slice(1))];
  return Object.fromEntries(priority.slice(0, capacity).map(tile => [tile, true] as const));
}

export function serializeGame(state: GameState): string {
  const { valley, ...progress } = state;
  return JSON.stringify({ version: SAVE_VERSION, mapVersion: MAP_VERSION, progress });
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

function event(value: unknown): value is DrawnEvent {
  if (!object(value)) return false;
  const card = EVENTS.find(item => item.id === value.id);
  return Boolean(card && integer(value.food, -3, 3) && integer(value.wood, -3, 3)
    && typeof value.pending === "boolean" && typeof value.responded === "boolean"
    && (!(value.pending || value.responded) || card.response)
    && !(value.pending && value.responded));
}

function report(value: unknown, legacy: boolean): value is (Omit<SeasonReport, "stock"> & { stock?: unknown }) | null {
  return value === null || (object(value) && season(value.season) && integer(value.year, 1, 2)
    && integer(value.harvest) && integer(value.storageLoss, 0, legacy ? 1 : MAX_HARVEST_STORAGE_LOSS)
    && integer(value.foodNeeded) && integer(value.foodUsed, 0, value.foodNeeded)
    && integer(value.woodNeeded) && integer(value.woodUsed, 0, value.woodNeeded)
    && integer(value.arrivals, 0, 1));
}

function stock(value: unknown, min = 0): value is Stock {
  return object(value) && RESOURCE_KEYS.every(key => integer(value[key], min));
}

function seasonStock(value: unknown): value is SeasonStock {
  if (!object(value)) return false;
  const { opening, production, consumption, events, closing } = value;
  if (!stock(opening) || !stock(production) || !stock(consumption) || !stock(events, -10_000) || !stock(closing)) return false;
  return RESOURCE_KEYS.every(key => consumption[key] <= opening[key] + production[key]
    && closing[key] === opening[key] + production[key] - consumption[key] + events[key]);
}

export function deserializeGame(text: string): GameState {
  const reject = () => { throw new Error("This file is not a supported Obzory save."); };
  let saved: unknown;
  try {
    saved = JSON.parse(text);
  } catch {
    return reject();
  }

  if (!object(saved) || (saved.version !== 1 && saved.version !== 2 && saved.version !== SAVE_VERSION)
    || saved.mapVersion !== MAP_VERSION || !object(saved.progress)) return reject();
  const legacy = saved.version === 1;
  const data = saved.progress;
  const { seed, rng, year, workPoints, food, wood, households, winterShortages, events, outcome } = data;
  const stone = legacy ? 0 : data.stone;
  const tools = legacy ? 0 : data.tools;
  if (!integer(seed, 0, 0xffffffff) || !integer(rng, 0, 0xffffffff) || !integer(year, 1, 2) || !season(data.season)
    || !integer(workPoints, 0, legacy ? 6 : MAX_WORK_POINTS) || !integer(food) || !integer(wood) || !integer(stone) || !integer(tools)
    || !integer(households, 1) || !integer(winterShortages, 0, 2)
    || !object(data.buildings) || !report(data.report, legacy) || !Array.isArray(events) || !events.every(event)
    || (outcome !== null && outcome !== "success" && outcome !== "shortage")) return reject();

  const initial = year === 1 && data.season === "spring";
  if (outcome && (year !== 2 || data.season !== "winter" || workPoints !== 0)) return reject();
  if (!outcome && workPoints === 0) return reject();
  if (initial !== (data.report === null) || events.length !== (initial || outcome ? 0 : 6)) return reject();
  if (new Set(events.map(item => item.id)).size !== events.length) return reject();
  if (events.length && (events.filter(item => EVENTS.find(card => card.id === item.id)?.favorable).length !== 3
    || events.filter(item => EVENTS.find(card => card.id === item.id)?.severe).length > 1
    || events.filter(item => item.pending || item.responded).length > 2)) return reject();

  let ledger: SeasonStock | null = null;
  if (!legacy && data.report && data.report.stock !== null) {
    const savedStock = data.report.stock;
    if (!seasonStock(savedStock)
      || savedStock.events.food !== events.reduce((total, item) => total + item.food, 0)
      || savedStock.events.wood !== events.reduce((total, item) => total + item.wood, 0)
      || savedStock.events.stone !== 0 || savedStock.events.tools !== 0
      || savedStock.consumption.food !== data.report.foodUsed + data.report.storageLoss
      || savedStock.consumption.wood < data.report.woodUsed
      || savedStock.production.food < data.report.harvest) return reject();
    ledger = savedStock;
  }

  const valley = generateValley(seed);
  const buildings: Record<number, Building> = {};
  for (const [key, value] of Object.entries(data.buildings)) {
    const id = Number(key);
    if (!integer(id, 0, valley.tiles.length - 1) || String(id) !== key
      || !object(value) || typeof value.type !== "string" || !Object.hasOwn(BUILDINGS, value.type)
      || typeof value.sown !== "boolean" || (value.type !== "field" && value.sown)) return reject();
    buildings[id] = { type: value.type as Building["type"], sown: value.sown };
  }
  const counts = new Map<Building["type"], number>();
  for (const [id, building] of Object.entries(buildings)) {
    if (buildingTerrainRestriction({ valley, buildings }, Number(id), building.type)) return reject();
    counts.set(building.type, (counts.get(building.type) ?? 0) + 1);
  }
  if (buildings[valley.start]?.type !== "house" || (counts.get("house") ?? 0) < households) return reject();
  for (const [type, count] of counts) {
    const unlock = BUILDING_UNLOCKS[type];
    if (unlock && (legacy || households < unlock.households || (unlock.unique && count > 1)
      || (unlock.requires && !counts.has(unlock.requires)))) return reject();
  }

  const capacity = workerCapacity({ households });
  const assignments: GameState["assignments"] = saved.version === SAVE_VERSION ? {} : inheritedAssignments(buildings, capacity);
  if (saved.version === SAVE_VERSION) {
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
    seed, rng, year, season: data.season, workPoints, food, wood, stone, tools, households, winterShortages, valley, buildings, assignments,
    events, report: data.report ? { ...data.report, stock: ledger } : null, outcome,
  };
  if (workPoints > Math.max(6, workBudget(state))) return reject();
  return state;
}
