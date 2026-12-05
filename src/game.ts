import { EVENTS, type Effect, type EventContext } from "./events.ts";
import { borders, buildable, generateValley, randomStep, type Valley } from "./map.ts";

export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = typeof SEASONS[number];
export const VILLAGE_GOAL = { households: 2, food: 4, wood: 4 } as const;

export const BUILDINGS = {
  house: { name: "House", work: 2, wood: 3, description: "Makes room for another household." },
  field: { name: "Field", work: 2, wood: 0, description: "Spring sowing produces food in autumn." },
  logging: { name: "Logging site", work: 2, wood: 2, description: "Improves gathering on nearby forest tiles." },
  granary: { name: "Granary", work: 3, wood: 4, description: "Prevents the autumn storage loss." },
  well: { name: "Well", work: 2, wood: 2, description: "Reduces losses from drought." },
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

function timberGain(state: GameState, tile: number): number {
  const { q, r } = state.valley.tiles[tile];
  const improved = Object.entries(state.buildings).some(([id, building]) => {
    const site = state.valley.tiles[Number(id)];
    const dq = q - site.q;
    const dr = r - site.r;
    return building.type === "logging" && Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)) <= 2;
  });
  return improved ? 4 : 3;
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
      harvest += 8 + (borders(state.valley.tiles, Number(id), "river") ? 2 : 0);
      buildings[Number(id)] = { ...building, sown: false };
    }
  }
  const storageLoss = harvest && !Object.values(buildings).some(building => building.type === "granary") ? 1 : 0;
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
