import { BUILDINGS, SEASONS, type Building, type DrawnEvent, type GameState, type SeasonReport } from "./game.ts";
import { EVENTS } from "./events.ts";
import { MAP_VERSION, borders, buildable, generateValley } from "./map.ts";

const SAVE_VERSION = 1;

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

function report(value: unknown): value is SeasonReport | null {
  return value === null || (object(value) && season(value.season) && integer(value.year, 1, 2)
    && integer(value.harvest) && integer(value.storageLoss, 0, 1)
    && integer(value.foodNeeded) && integer(value.foodUsed, 0, value.foodNeeded)
    && integer(value.woodNeeded) && integer(value.woodUsed, 0, value.woodNeeded)
    && integer(value.arrivals, 0, 1));
}

export function deserializeGame(text: string): GameState {
  const reject = () => { throw new Error("This file is not a supported Obzory save."); };
  let saved: unknown;
  try {
    saved = JSON.parse(text);
  } catch {
    return reject();
  }

  if (!object(saved) || saved.version !== SAVE_VERSION || saved.mapVersion !== MAP_VERSION || !object(saved.progress)) return reject();
  const data = saved.progress;
  const { seed, rng, year, workPoints, food, wood, households, winterShortages, events, outcome } = data;
  if (!integer(seed, 0, 0xffffffff) || !integer(rng, 0, 0xffffffff) || !season(data.season)
    || !integer(year, 1, 2) || !integer(workPoints, 0, 6) || !integer(food) || !integer(wood)
    || !integer(households, 1) || !integer(winterShortages, 0, 2)
    || !object(data.buildings) || !report(data.report) || !Array.isArray(events) || !events.every(event)
    || (outcome !== null && outcome !== "success" && outcome !== "shortage")) return reject();

  const initial = year === 1 && data.season === "spring";
  if (outcome && (year !== 2 || data.season !== "winter" || workPoints !== 0)) return reject();
  if (!outcome && workPoints === 0) return reject();
  if (initial !== (data.report === null) || events.length !== (initial || outcome ? 0 : 6)) return reject();
  if (new Set(events.map(item => item.id)).size !== events.length) return reject();
  if (events.length && (events.filter(item => EVENTS.find(card => card.id === item.id)?.favorable).length !== 3
    || events.filter(item => EVENTS.find(card => card.id === item.id)?.severe).length > 1
    || events.filter(item => item.pending || item.responded).length > 2)) return reject();

  const valley = generateValley(seed);
  const buildings: Record<number, Building> = {};
  for (const [key, value] of Object.entries(data.buildings)) {
    const id = Number(key);
    if (!integer(id, 0, valley.tiles.length - 1) || String(id) !== key || !buildable(valley.tiles[id])
      || !object(value) || typeof value.type !== "string" || !Object.hasOwn(BUILDINGS, value.type)
      || typeof value.sown !== "boolean" || (value.sown && value.type !== "field")
      || (value.type === "logging" && !borders(valley.tiles, id, "forest"))) return reject();
    buildings[id] = { type: value.type as Building["type"], sown: value.sown };
  }
  if (buildings[valley.start]?.type !== "house" || Object.values(buildings).filter(item => item.type === "house").length < households) return reject();

  return {
    seed, rng, year, season: data.season, workPoints, food, wood, households, winterShortages, valley, buildings,
    events, report: data.report, outcome,
  };
}
