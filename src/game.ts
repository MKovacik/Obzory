import { DROUGHT_FOOD_LOSS, EVENTS, type Effect, type EventContext } from "./events.ts";
import { borders, buildable, generateValley, randomStep, type Valley } from "./map.ts";

export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = typeof SEASONS[number];
export const VILLAGE_GOAL = { households: 2, food: 4, wood: 4 } as const;
const FIELD_YIELD = { meadow: 8, riverside: 10 };
const TIMBER_YIELD = { forest: 3, nearLogging: 4 };
const HARVEST_STORAGE_LOSS = 1;

export const BUILDINGS = {
  house: { name: "House", work: 2, wood: 3, description: "Makes room for 1 more household." },
  field: { name: "Field", work: 2, wood: 0, description: `Spring sowing yields ${FIELD_YIELD.meadow} food in autumn, ${FIELD_YIELD.riverside} by a river.` },
  logging: { name: "Logging site", work: 2, wood: 2, description: `Gather ${TIMBER_YIELD.nearLogging} wood from nearby forests per trip. Build beside a forest.` },
  granary: { name: "Granary", work: 3, wood: 4, description: `Keeps ${HARVEST_STORAGE_LOSS} food that would be lost after a harvest.` },
  well: { name: "Well", work: 2, wood: 2, description: `Saves ${DROUGHT_FOOD_LOSS.withoutWell - DROUGHT_FOOD_LOSS.withWell} food if summer drought hits.` },
} as const;
export type BuildingType = keyof typeof BUILDINGS;
export interface Building {
  type: BuildingType;
  sown: boolean;
}

export interface DrawnEvent {
  id: string;
  food: number;
  wood: number;
  pending: boolean;
  responded: boolean;
}

export interface SeasonReport {
  season: Season;
  year: number;
  harvest: number;
  storageLoss: number;
  foodUsed: number;
  foodNeeded: number;
  woodUsed: number;
  woodNeeded: number;
  arrivals: number;
}

export interface GameState {
  seed: number;
  valley: Valley;
  buildings: Record<number, Building>;
  year: number;
  season: Season;
  workPoints: number;
  food: number;
  wood: number;
  households: number;
  winterShortages: number;
  rng: number;
  events: DrawnEvent[];
  report: SeasonReport | null;
  outcome: "success" | "shortage" | null;
}

export function createInitialGameState(seed = 1): GameState {
  const valley = generateValley(seed);
  return {
    seed, valley, buildings: { [valley.start]: { type: "house", sown: false } },
    year: 1, season: "spring", workPoints: 6, food: 11, wood: 13, households: 1,
    winterShortages: 0, rng: (seed ^ 0x9e3779b9) >>> 0, events: [], report: null, outcome: null,
  };
}

export type Action =
  | { type: "build"; tile: number; building: BuildingType }
  | { type: "gather"; tile: number }
  | { type: "respond"; id: string }
  | { type: "end" };

export interface ActionPreview {
  work: number;
  wood: number;
  effect: string;
  reason?: string;
}

function fieldYield(state: GameState, tile: number): number {
  return borders(state.valley.tiles, tile, "river") ? FIELD_YIELD.riverside : FIELD_YIELD.meadow;
}

export function buildingBenefit(state: GameState, building: BuildingType, tile?: number, existing?: Building): string {
  if (!existing && (building === "granary" || building === "well") && Object.values(state.buildings).some(item => item.type === building)) {
    return building === "granary" ? "Your granary already prevents harvest storage loss." : "Your well already reduces drought losses.";
  }
  if (building !== "field" || tile === undefined) return BUILDINGS[building].description;
  const sown = existing?.sown ?? (state.season === "spring");
  const timing = sown ? "this autumn" : "in autumn after the next spring sowing";
  return `Yields ${fieldYield(state, tile)} food ${timing}.`;
}

function timberGain(state: GameState, tile: number): number {
  const { q, r } = state.valley.tiles[tile];
  const improved = Object.entries(state.buildings).some(([id, building]) => {
    const site = state.valley.tiles[Number(id)];
    const dq = q - site.q;
    const dr = r - site.r;
    return building.type === "logging" && Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)) <= 2;
  });
  return improved ? TIMBER_YIELD.nearLogging : TIMBER_YIELD.forest;
}

export function actionRestriction(state: GameState, work: number, wood: number): string | undefined {
  if (state.outcome) return "This settlement has finished the scenario.";
  if (state.workPoints < work) return "Not enough work points.";
  if (state.wood < wood) return "Not enough wood.";
}

export function previewAction(state: GameState, action: Action): ActionPreview {
  if (state.outcome) return { work: 0, wood: 0, effect: "", reason: "This settlement has finished the scenario." };
  let preview: ActionPreview;
  switch (action.type) {
    case "end":
      return { work: 0, wood: 0, effect: "Resolve production and consumption for this season." };
    case "build": {
      const tile = state.valley.tiles[action.tile];
      const building = BUILDINGS[action.building];
      preview = { work: building.work, wood: building.wood, effect: building.description };
      if (!tile || !buildable(tile) || state.buildings[action.tile]) preview.reason = "Choose an empty meadow tile.";
      else if (action.building === "logging" && !borders(state.valley.tiles, action.tile, "forest")) preview.reason = "A logging site needs an adjacent forest.";
      else preview.effect = buildingBenefit(state, action.building, action.tile);
      break;
    }
    case "gather":
      if (state.valley.tiles[action.tile]?.terrain !== "forest") {
        return { work: 1, wood: 0, effect: "", reason: "Choose a forest tile." };
      }
      preview = { work: 1, wood: 0, effect: `Gain ${timberGain(state, action.tile)} wood.` };
      break;
    case "respond": {
      const response = EVENTS.find(event => event.id === action.id)?.response;
      if (!response || !state.events.some(event => event.pending && event.id === action.id)) {
        return { work: 1, wood: 0, effect: "", reason: "This response is no longer available." };
      }
      preview = { work: 1, wood: 0, effect: response.label };
      break;
    }
  }
  preview.reason ??= actionRestriction(state, preview.work, preview.wood);
  return preview;
}

function applyEffect(state: GameState, effect: Effect): Pick<DrawnEvent, "food" | "wood"> {
  const food = Math.max(0, state.food + (effect.food ?? 0));
  const wood = Math.max(0, state.wood + (effect.wood ?? 0));
  const change = { food: food - state.food, wood: wood - state.wood };
  Object.assign(state, { food, wood });
  return change;
}

function drawEvents(state: GameState): DrawnEvent[] {
  const buildings = Object.entries(state.buildings);
  const context: EventContext = {
    season: state.season,
    riversideField: buildings.some(([id, building]) => building.type === "field" && borders(state.valley.tiles, Number(id), "river")),
    hasWell: buildings.some(([, building]) => building.type === "well"),
    hasLoggingSite: buildings.some(([, building]) => building.type === "logging"),
    food: state.food,
  };
  const draws = [];
  for (const favorable of [true, false]) {
    const candidates = EVENTS.filter(event => event.favorable === favorable && (!event.eligible || event.eligible(context)));
    let severe = false;
    let offered = false;
    for (let count = 0; count < 3; count++) {
      const pool = candidates.filter(event => !severe || !event.severe);
      const choices = count === 0 && favorable ? pool.filter(event => event.response) : pool;
      state.rng = randomStep(state.rng);
      const event = choices[Math.floor(state.rng / 0x100000000 * choices.length)];
      candidates.splice(candidates.indexOf(event), 1);
      const pending = Boolean(event.response && !offered);
      if (pending) offered = true;
      if (event.severe) severe = true;
      const effect = typeof event.effect === "function" ? event.effect(context) : event.effect;
      draws.push({ id: event.id, ...applyEffect(state, effect), pending, responded: false });
    }
  }
  return draws;
}

function advanceSeason(state: GameState): GameState {
  const buildings = { ...state.buildings };
  const occupiedCapacity = Object.values(buildings).filter(building => building.type === "house").length;
  const winter = state.season === "winter";
  const autumn = state.season === "autumn";
  let harvest = 0;
  if (autumn) {
    for (const [id, building] of Object.entries(buildings)) {
      if (building.type !== "field" || !building.sown) continue;
      harvest += fieldYield(state, Number(id));
      buildings[Number(id)] = { ...building, sown: false };
    }
  }
  const storageLoss = harvest && !Object.values(buildings).some(building => building.type === "granary") ? HARVEST_STORAGE_LOSS : 0;
  const foodNeeded = state.households * (winter ? 2 : 1);
  const woodNeeded = winter ? state.households * 2 : 0;
  const foodUsed = Math.min(state.food + harvest - storageLoss, foodNeeded);
  const woodUsed = Math.min(state.wood, woodNeeded);
  const food = state.food + harvest - storageLoss - foodUsed;
  const wood = state.wood - woodUsed;
  const arrivals = !winter && occupiedCapacity > state.households && food >= 5 ? 1 : 0;
  const households = state.households + arrivals;
  const winterShortages = state.winterShortages + Number(winter && (foodUsed < foodNeeded || woodUsed < woodNeeded));
  const report = { season: state.season, year: state.year, harvest, storageLoss, foodUsed, foodNeeded, woodUsed, woodNeeded, arrivals };
  const next = { ...state, buildings, food, wood, households, winterShortages, report, events: [] };

  if (winter && state.year === 2) {
    const meetsGoal = !winterShortages && households >= VILLAGE_GOAL.households && food >= VILLAGE_GOAL.food && wood >= VILLAGE_GOAL.wood;
    return { ...next, workPoints: 0, outcome: meetsGoal ? "success" : "shortage" };
  }

  next.season = SEASONS[(SEASONS.indexOf(state.season) + 1) % SEASONS.length];
  next.year += Number(winter);
  next.workPoints = 6;
  if (next.season === "spring") {
    for (const [id, building] of Object.entries(buildings)) {
      if (building.type === "field") buildings[Number(id)] = { ...building, sown: true };
    }
  }
  return { ...next, events: drawEvents(next) };
}

export function performAction(state: GameState, action: Action): GameState {
  const { reason, work, wood } = previewAction(state, action);
  if (reason) return state;
  if (action.type === "end") return advanceSeason(state);

  const next = { ...state, workPoints: state.workPoints - work, wood: state.wood - wood };
  if (action.type === "build") {
    const sown = action.building === "field" && state.season === "spring";
    next.buildings = { ...state.buildings, [action.tile]: { type: action.building, sown } };
  } else if (action.type === "gather") {
    next.wood += timberGain(state, action.tile);
  } else {
    const card = EVENTS.find(event => event.id === action.id)!;
    applyEffect(next, card.response!.effect);
    next.events = state.events.map(event => event.id === action.id ? { ...event, pending: false, responded: true } : event);
  }
  return next.workPoints === 0 ? advanceSeason(next) : next;
}
