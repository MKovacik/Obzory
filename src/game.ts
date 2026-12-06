import { DROUGHT_FOOD_LOSS, EVENTS, type Effect, type EventContext } from "./events.ts";
import {
  gatherTimber, initialForestry, loggingMode, manualTimber, planTimber,
  timberAtYard, timberYardAccess, timberYardCapacity, usesForestry,
  type Forestry, type LoggingMode,
} from "./forestry.ts";
import { grainAtStore, grainStoreAccess, grainStoreCapacity, loseGrain, planGrain, usesGrain, type GrainReport } from "./grain.ts";
import { borders, bridgeBanks, buildable, generateValley, neighbors, randomStep, riverBank, type Valley } from "./map.ts";

export {
  MAX_FOREST_TIMBER, forestTimber, loggingMode, timberAtYard, timberCapacity, timberYardCapacity, usesForestry,
} from "./forestry.ts";
export type { LoggingMode } from "./forestry.ts";
export { grainAtStore, grainCapacity, grainStoreCapacity, usesGrain } from "./grain.ts";

export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = typeof SEASONS[number];
export type GameMode = "open-ended" | "scenario";
export const VILLAGE_GOAL = { households: 2, food: 4, wood: 4 } as const;
export const RESOURCE_KEYS = ["food", "grain", "wood", "logs", "planks", "stone", "tools", "blocks"] as const;
export type Resource = typeof RESOURCE_KEYS[number];
export type Stock = Record<Resource, number>;
const FIELD_YIELD = { meadow: 8, riverside: 10 };
const TIMBER_YIELD = { forest: 3, nearLogging: 4 };
const FOOD_PER_STORAGE_LOSS = 8;
export const MAX_HARVEST_STORAGE_LOSS = 3;
const QUARRY_STONE = 2;
const MILL_FOOD = 2;
const WORKSHOP_RECIPE = { wood: 1, stone: 1, tools: 1 };
const MASONRY_RECIPE = { stone: 2, tools: 1, blocks: 2 };
const MARKET_TRADE = { tools: 1, food: 4, reservePerHousehold: 4 };
const NO_MATERIALS = { wood: 0, stone: 0, tools: 0 };
export const MAX_WORK_POINTS = 10;

export const BUILDINGS = {
  bridge: { ...NO_MATERIALS, name: "Bridge", work: 3, wood: 4, description: "Crosses the river and opens the east bank for construction. Build on a river hex with an empty meadow on both sides." },
  house: { ...NO_MATERIALS, name: "House", work: 2, wood: 3, description: "Makes room for 1 more household." },
  field: { ...NO_MATERIALS, name: "Field", work: 2, description: `A staffed field sown in spring yields ${FIELD_YIELD.meadow} food in autumn, or ${FIELD_YIELD.riverside} by a river.` },
  logging: { ...NO_MATERIALS, name: "Logging site", work: 2, wood: 2, description: `Staff to gather ${TIMBER_YIELD.nearLogging} wood per trip from nearby forests. Build beside a forest.` },
  timberYard: { ...NO_MATERIALS, name: "Timber Yard", work: 2, wood: 3, description: "Stores up to 12 logs. Connects nearby forest stands and sawmills to a shared supply." },
  sawmill: { ...NO_MATERIALS, name: "Sawmill", work: 3, wood: 4, description: "A staffed sawmill turns 2 delivered logs into 3 construction planks after fuel is set aside." },
  granary: { ...NO_MATERIALS, name: "Granary", work: 3, wood: 4, description: `Prevents harvest spoilage, saving up to ${MAX_HARVEST_STORAGE_LOSS} food each autumn.` },
  well: { ...NO_MATERIALS, name: "Well", work: 2, wood: 2, description: `Saves ${DROUGHT_FOOD_LOSS.withoutWell - DROUGHT_FOOD_LOSS.withWell} food if summer drought hits.` },
  quarry: { ...NO_MATERIALS, name: "Quarry", work: 2, wood: 2, description: `A staffed quarry extracts ${QUARRY_STONE} stone each season outside winter. Build beside a hill or mountain.` },
  watermill: { ...NO_MATERIALS, name: "Watermill", work: 3, wood: 3, stone: 2, description: `A staffed mill adds ${MILL_FOOD} food at harvest per adjacent staffed field. Build beside the river and a field.` },
  workshop: { ...NO_MATERIALS, name: "Workshop", work: 3, wood: 3, stone: 2, description: "A staffed workshop turns 1 wood and 1 stone into 1 tool each season outside winter." },
  market: { ...NO_MATERIALS, name: "Market", work: 3, wood: 4, tools: 1, description: "A staffed market trades 1 tool for 4 food when stores fall below 4 food per household before meals." },
  townHall: { ...NO_MATERIALS, name: "Town Hall", work: 4, wood: 4, stone: 3, description: "Establishes a township and grants 1 extra work point each season from next season onward." },
  masonry: { ...NO_MATERIALS, name: "Masonry", work: 3, wood: 3, stone: 3, description: "A staffed masonry site uses 2 stone and 1 tool to make 2 dressed stone outside winter, after emergency market trades." },
} as const;
export type BuildingType = keyof typeof BUILDINGS;
export const WORKER_BUILDINGS: ReadonlySet<BuildingType> = new Set(["field", "logging", "sawmill", "quarry", "watermill", "workshop", "market", "masonry"]);
export const BUILDING_UNLOCKS: Partial<Record<BuildingType, {
  households: number;
  requires?: BuildingType;
  requiresLevel?: 2;
  unique?: boolean;
}>> = {
  quarry: { households: 2 },
  watermill: { households: 2, requires: "quarry" },
  workshop: { households: 2, requires: "quarry" },
  market: { households: 2, requires: "workshop", unique: true },
  townHall: { households: 3, requires: "market", unique: true },
  masonry: { households: 4, requires: "townHall", requiresLevel: 2 },
};

const BUILDING_UPGRADES: Partial<Record<BuildingType, {
  name: string;
  work: number;
  wood: number;
  stone: number;
  tools: number;
  description: string;
}>> = {
  house: { ...NO_MATERIALS, name: "House II", work: 3, wood: 3, stone: 2, description: "Makes room for a second household on this hex." },
  townHall: { name: "Town Hall II", work: 4, wood: 4, stone: 4, tools: 2, description: "Establishes a city and unlocks Masonry. Adds 1 more work point at the next season reset." },
};

export interface Building {
  type: BuildingType;
  sown: boolean;
  level?: 2;
}

export interface DrawnEvent {
  id: string;
  food: number;
  grain?: number;
  wood: number;
  pending: boolean;
  responded: boolean;
}

export interface SeasonStock {
  opening: Stock;
  production: Stock;
  consumption: Stock;
  events: Stock;
  closing: Stock;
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
  grain: GrainReport | null;
  stock: SeasonStock | null;
}

export interface GameState extends Stock {
  mode: GameMode;
  seed: number;
  valley: Valley;
  buildings: Record<number, Building>;
  assignments: Record<number, true>;
  forestry: Forestry;
  grainStores: Record<number, number>;
  year: number;
  season: Season;
  workPoints: number;
  households: number;
  winterShortages: number;
  rng: number;
  events: DrawnEvent[];
  report: SeasonReport | null;
  outcome: "success" | "shortage" | null;
}

export function createInitialGameState(seed = 1, mode: GameMode = "scenario"): GameState {
  const valley = generateValley(seed);
  const forestry = usesForestry({ mode });
  const grain = usesGrain({ mode }) ? 2 : 0;
  const logs = forestry ? 4 : 0;
  return {
    mode, seed, valley, buildings: { [valley.start]: { type: "house", sown: false } },
    assignments: {}, forestry: initialForestry(valley.start, logs),
    grainStores: grain ? { [valley.start]: grain } : {},
    year: 1, season: "spring", workPoints: 6, food: 11 - grain, grain, wood: forestry ? 0 : 13,
    logs, planks: forestry ? 9 : 0, stone: 0, tools: 0, blocks: 0, households: 1,
    winterShortages: 0, rng: (seed ^ 0x9e3779b9) >>> 0, events: [], report: null, outcome: null,
  };
}

export type Action =
  | { type: "build"; tile: number; building: BuildingType }
  | { type: "upgrade"; tile: number }
  | { type: "gather"; tile: number }
  | { type: "staff"; tile: number; assigned: boolean }
  | { type: "set-logging"; tile: number; mode: LoggingMode }
  | { type: "move-worker"; from: number; to: number }
  | { type: "respond"; id: string }
  | { type: "end" };

export interface ActionPreview {
  work: number;
  wood: number;
  planks?: number;
  flexibleWood?: number;
  stone: number;
  tools: number;
  effect: string;
  reason?: string;
}

export function buildingLevel(building?: Building): 1 | 2 {
  return building?.level ?? 1;
}

export function houseCapacity(building: Building): number {
  return building.type === "house" ? buildingLevel(building) : 0;
}

export function housingCapacity(state: Pick<GameState, "buildings">): number {
  return Object.values(state.buildings).reduce((total, building) => total + houseCapacity(building), 0);
}

export function completedWinters(state: Pick<GameState, "year" | "outcome">): number {
  return state.year - 1 + Number(state.outcome !== null);
}

export function suppliedWinters(state: Pick<GameState, "year" | "outcome" | "winterShortages">): number {
  return completedWinters(state) - state.winterShortages;
}

function hasBuilding(state: Pick<GameState, "buildings">, type: BuildingType, level: 1 | 2 = 1): boolean {
  return Object.values(state.buildings).some(building => building.type === type && buildingLevel(building) >= level);
}

export function upgradeSpec(building: Building | undefined) {
  return building && buildingLevel(building) === 1 ? BUILDING_UPGRADES[building.type] : undefined;
}

export function upgradeChecks(state: GameState, tile: number): { label: string; met: boolean }[] {
  switch (state.buildings[tile]?.type) {
    case "house": return [
      { label: "Well", met: hasBuilding(state, "well") },
      { label: "Market", met: hasBuilding(state, "market") },
    ];
    case "townHall": return [
      { label: "4 households", met: state.households >= 4 },
      { label: "House II", met: hasBuilding(state, "house", 2) },
      { label: "1 fully supplied winter", met: suppliedWinters(state) >= 1 },
    ];
    default: return [];
  }
}

export function settlementStage(state: GameState): "Homestead" | "Village" | "Township" | "City" {
  if (hasBuilding(state, "townHall", 2)) return "City";
  if (hasBuilding(state, "townHall")) return "Township";
  return state.households >= 2 ? "Village" : "Homestead";
}

export function workBudget(state: GameState): number {
  const seasonalBase = state.season === "winter" ? 5 : 6;
  const townHall = Object.values(state.buildings).find(building => building.type === "townHall");
  return seasonalBase + Math.min(2, state.households - 1) + (townHall ? buildingLevel(townHall) : 0);
}

export function workerCapacity(state: Pick<GameState, "households">): number {
  return state.households * 2;
}

export function workersAssigned(state: Pick<GameState, "assignments">): number {
  return Object.keys(state.assignments).length;
}

export function isStaffed(state: Pick<GameState, "assignments">, tile: number): boolean {
  return state.assignments[tile] === true;
}

function hasFreeWorker(state: GameState): boolean {
  return workersAssigned(state) < workerCapacity(state);
}

function fieldBaseYield(state: GameState, tile: number): number {
  return borders(state.valley.tiles, tile, "river") ? FIELD_YIELD.riverside : FIELD_YIELD.meadow;
}

function supplyingMill(state: GameState, field: number): number | undefined {
  let mill: number | undefined;
  for (const id of neighbors(state.valley.tiles, field)) {
    if (state.buildings[id]?.type === "watermill" && isStaffed(state, id) && (mill === undefined || id < mill)) mill = id;
  }
  return mill;
}

function adjacentFields(state: GameState, tile: number): number[] {
  return neighbors(state.valley.tiles, tile).filter(id => state.buildings[id]?.type === "field");
}

function watermillBenefit(state: GameState, tile: number, existing: boolean): string {
  const fields = adjacentFields(state, tile);
  const crop = usesGrain(state) ? "grain" : "food";
  if (!fields.length) return usesGrain(state) ? "A staffed watermill adds 2 grain at harvest per adjacent staffed field." : BUILDINGS.watermill.description;
  if (existing) {
    const coverage = fields.length === 1 ? "1 adjacent field" : `${fields.length} adjacent fields`;
    return `Can serve ${coverage}. A staffed mill adds ${MILL_FOOD} ${crop} once per staffed field at harvest.`;
  }
  const additional = fields.filter(id => supplyingMill(state, id) === undefined);
  if (!additional.length) return fields.every(id => isStaffed(state, id))
    ? "All adjacent fields already receive the mill bonus."
    : "These fields already have access to a staffed mill.";
  const autumn = additional.filter(id => state.buildings[id].sown).length * MILL_FOOD;
  const fullYield = additional.length * MILL_FOOD;
  const canProduce = hasFreeWorker(state) && additional.every(id => isStaffed(state, id));
  const effect = canProduce ? "Adds" : "With workers at the mill and fields, can add";
  if (autumn === 0) return `${effect} ${fullYield} ${crop} to the autumn harvest after the next spring sowing.`;
  const benefit = `${effect} ${autumn} ${crop} to this autumn's harvest.`;
  if (autumn === fullYield) return benefit;
  const future = canProduce ? `it adds ${fullYield} ${crop} at harvest` : `the potential bonus is ${fullYield} ${crop}`;
  return `${benefit} After the next spring sowing, ${future}.`;
}

export function buildingBenefit(state: GameState, building: BuildingType, tile?: number, existing?: Building): string {
  if (building === "logging" && usesForestry(state)) return "A worker delivers up to 3 logs per season from an adjacent stand or replants it. Needs a path to storage for deliveries.";
  if (building === "workshop" && usesForestry(state)) return "A staffed workshop turns 1 plank and 1 stone into 1 tool outside winter. Flexible wood can substitute for the plank.";
  if (usesGrain(state)) {
    if (building === "granary") return "Stores up to 20 grain from reachable fields. Households can cook meals from stores they can reach.";
    if (building === "market") return "A staffed market trades 1 tool for 4 ready food when reserves fall below 4 meals per household or deliveries leave meals uncovered.";
    if (tile === undefined && building === "field") return "A staffed field sown in spring yields 8 grain in autumn, or 10 by a river, for delivery to a reachable store.";
    if (tile === undefined && building === "watermill") return "A staffed mill adds 2 grain per adjacent staffed field at harvest. Build beside the river and a field.";
  }
  if (!existing && (building === "granary" || building === "well") && hasBuilding(state, building)) {
    return building === "granary" ? "Your granary already prevents harvest storage loss." : "Your well already reduces drought losses.";
  }
  if (existing?.level === 2) {
    if (building === "house") return "Makes room for 2 households.";
    if (building === "townHall") return "Unlocks Masonry and grants 2 civic work points at each season reset.";
  }
  if (tile === undefined) return BUILDINGS[building].description;
  if (building === "watermill") return watermillBenefit(state, tile, Boolean(existing));
  if (building !== "field") return BUILDINGS[building].description;
  const sown = existing?.sown ?? (state.season === "spring");
  const timing = sown ? "this autumn" : "in autumn after the next spring sowing";
  const bonus = supplyingMill(state, tile) === undefined ? 0 : MILL_FOOD;
  const fullYield = fieldBaseYield(state, tile) + bonus;
  const effect = (existing ? isStaffed(state, tile) : hasFreeWorker(state)) ? "Yields" : "With a worker, could yield";
  const millEffect = existing && bonus ? `, including ${bonus} from a staffed mill` : "";
  return `${effect} ${fullYield} ${usesGrain(state) ? "grain" : "food"} ${timing}${millEffect}.`;
}

function timberGain(state: GameState, tile: number): number {
  const { q, r } = state.valley.tiles[tile];
  const improved = Object.entries(state.buildings).some(([id, building]) => {
    if (building.type !== "logging" || !isStaffed(state, Number(id))) return false;
    const site = state.valley.tiles[Number(id)];
    const dq = q - site.q;
    const dr = r - site.r;
    return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)) <= 2;
  });
  return Math.min(Number.MAX_SAFE_INTEGER - state.wood, improved ? TIMBER_YIELD.nearLogging : TIMBER_YIELD.forest);
}

function actionRestriction(state: GameState, work: number, wood = 0, stone = 0, tools = 0): string | undefined {
  if (state.outcome) return "This settlement has finished the scenario.";
  if (state.workPoints < work) return "Not enough work points.";
  if (state.wood < wood - (usesForestry(state) ? Math.min(wood, state.planks) : 0)) {
    return usesForestry(state) ? "Not enough construction planks." : "Not enough wood.";
  }
  if (state.stone < stone) return "Not enough stone.";
  if (state.tools < tools) return "Not enough tools.";
}

export function constructionRestriction(state: GameState, building: BuildingType): string | undefined {
  if (state.outcome) return "This settlement has finished the scenario.";
  if ((building === "sawmill" || building === "timberYard") && !usesForestry(state)) return "Available in open-ended play.";
  const unlock = BUILDING_UNLOCKS[building];
  if (unlock) {
    if (unlock.unique && hasBuilding(state, building)) return `You already have a ${BUILDINGS[building].name}.`;
    if (unlock.requires && unlock.requiresLevel && !hasBuilding(state, unlock.requires, unlock.requiresLevel)) {
      return `Upgrade to ${BUILDINGS[unlock.requires].name} II first.`;
    }
    if (state.households < unlock.households) return `Requires ${unlock.households} households.`;
    if (unlock.requires && !hasBuilding(state, unlock.requires)) return `Build a ${BUILDINGS[unlock.requires].name} first.`;
  }
  const { work, wood, stone, tools } = BUILDINGS[building];
  return actionRestriction(state, work, wood, stone, tools);
}

export function buildingTerrainRestriction(state: Pick<GameState, "valley" | "buildings">, tile: number, building: BuildingType): string | undefined {
  const tiles = state.valley.tiles;
  if (building === "bridge") {
    const banks = bridgeBanks(tiles, tile);
    if (!banks) return "Choose a river hex with meadow banks to its west and east.";
    if (banks.some(bank => state.buildings[bank])) return "Both bridge landings need to be clear.";
    return;
  }
  if (!tiles[tile] || !buildable(tiles[tile])) return "Choose an empty meadow tile.";
  if (building === "logging" && !borders(tiles, tile, "forest")) return "A logging site needs an adjacent forest.";
  if (building === "quarry" && !neighbors(tiles, tile).some(id => tiles[id].terrain === "hill" || tiles[id].terrain === "mountain")) {
    return "A quarry needs an adjacent hill or mountain.";
  }
  if (building === "watermill" && !(borders(tiles, tile, "river") && neighbors(tiles, tile).some(id => state.buildings[id]?.type === "field"))) {
    return "A watermill needs the river and a field on adjacent hexes.";
  }
}

export const EAST_BANK_RESTRICTION = "Build a bridge to reach the east bank.";
export const SAWMILL_YARD_RESTRICTION = "A sawmill needs a walking route to a timber yard.";
export const LOGGING_YARD_RESTRICTION = "A logging site needs a nearby stand with a walking route to a timber yard.";
export const FIELD_STORE_RESTRICTION = "A field needs a walking route to a grain store.";

export function requiresBridge(state: Pick<GameState, "valley" | "buildings">, tile: number): boolean {
  return riverBank(state.valley.tiles, tile) === "east" && !hasBuilding(state, "bridge");
}

export function isBridgeLanding(state: Pick<GameState, "valley" | "buildings">, tile: number): boolean {
  const { tiles } = state.valley;
  return [tile - 1, tile + 1].some(id => state.buildings[id]?.type === "bridge" && bridgeBanks(tiles, id)?.includes(tile));
}

export function buildingSiteChecker(state: GameState, building: BuildingType): (tile: number) => string | undefined {
  const forestrySite = usesForestry(state) && (building === "logging" || building === "sawmill");
  const grainField = usesGrain(state) && building === "field";
  let yardAccess: ReturnType<typeof timberYardAccess> | undefined;
  let grainAccess: ReturnType<typeof grainStoreAccess> | undefined;
  return tile => {
    if (state.buildings[tile]) return building === "bridge" ? "Choose an empty river hex." : "Choose an empty meadow tile.";
    if (building !== "bridge") {
      if (isBridgeLanding(state, tile)) return "Keep this bridge landing clear.";
      if (state.valley.tiles[tile]?.terrain === "meadow" && requiresBridge(state, tile)) return EAST_BANK_RESTRICTION;
    }
    const terrain = buildingTerrainRestriction(state, tile, building);
    if (terrain) return terrain;
    if (forestrySite) {
      yardAccess ??= timberYardAccess(state);
      if (building === "sawmill" && !yardAccess.reaches(tile)) return SAWMILL_YARD_RESTRICTION;
      if (building === "logging" && !yardAccess.reachesForestBeside(tile)) return LOGGING_YARD_RESTRICTION;
    }
    if (grainField && !(grainAccess ??= grainStoreAccess(state)).has(tile)) return FIELD_STORE_RESTRICTION;
  };
}

export function buildingSiteRestriction(state: GameState, tile: number, building: BuildingType): string | undefined {
  return buildingSiteChecker(state, building)(tile);
}

export function previewAction(state: GameState, action: Action): ActionPreview {
  if (state.outcome) return { ...NO_MATERIALS, work: 0, effect: "", reason: "This settlement has finished the scenario." };
  let preview: ActionPreview;
  const timberCost = (wood: number) => {
    if (!usesForestry(state) || !wood) return {};
    const planks = Math.min(wood, state.planks);
    return { planks, flexibleWood: wood - planks };
  };
  switch (action.type) {
    case "end":
      return { ...NO_MATERIALS, work: 0, effect: "Resolve production and consumption for this season." };
    case "build": {
      const { work, wood, stone, tools } = BUILDINGS[action.building];
      const reason = constructionRestriction(state, action.building) ?? buildingSiteRestriction(state, action.tile, action.building);
      return { work, wood, ...timberCost(wood), stone, tools, reason, effect: buildingBenefit(state, action.building, reason ? undefined : action.tile) };
    }
    case "upgrade": {
      const building = state.buildings[action.tile];
      const upgrade = upgradeSpec(building);
      if (!upgrade) {
        const reason = building?.level === 2 ? "Already at level II." : "Choose a House or Town Hall to upgrade.";
        return { ...NO_MATERIALS, work: 0, effect: "", reason };
      }
      const { work, wood, stone, tools, description } = upgrade;
      const missing = upgradeChecks(state, action.tile).find(check => !check.met);
      const reason = missing ? `Requires ${missing.label}.` : actionRestriction(state, work, wood, stone, tools);
      return { work, wood, ...timberCost(wood), stone, tools, reason, effect: description };
    }
    case "gather": {
      if (state.valley.tiles[action.tile]?.terrain !== "forest") {
        return { ...NO_MATERIALS, work: 1, effect: "", reason: "Choose a forest tile." };
      }
      if (usesForestry(state)) {
        const delivery = manualTimber(state, action.tile);
        const effect = delivery.count ? `Deliver ${delivery.count} log${delivery.count === 1 ? "" : "s"} to the timber yard.` : "";
        preview = { ...NO_MATERIALS, work: 1, effect, reason: delivery.reason };
        break;
      }
      const gain = timberGain(state, action.tile);
      preview = { ...NO_MATERIALS, work: 1, effect: `Gain ${gain} wood.`, reason: gain ? undefined : "Wood stores are full." };
      break;
    }
    case "staff": {
      const building = state.buildings[action.tile];
      let reason;
      if (!building || !WORKER_BUILDINGS.has(building.type)) reason = "This site has no worker slot.";
      else if (isStaffed(state, action.tile) === action.assigned) reason = action.assigned ? "Already staffed." : "No worker assigned.";
      else if (action.assigned && !hasFreeWorker(state)) reason = "All workers are assigned.";
      return { ...NO_MATERIALS, work: 0, effect: action.assigned ? "Assign a worker." : "Release the worker.", reason };
    }
    case "set-logging": {
      let reason;
      if (!usesForestry(state) || state.buildings[action.tile]?.type !== "logging") reason = "Choose a logging site in open-ended play.";
      else if (loggingMode(state, action.tile) === action.mode) reason = "This is already the site's current job.";
      const effect = action.mode === "replant" ? "Replant a nearby stand." : "Harvest from nearby stands.";
      return { ...NO_MATERIALS, work: 0, effect, reason };
    }
    case "move-worker": {
      const source = state.buildings[action.from];
      const destination = state.buildings[action.to];
      let reason;
      if (action.from === action.to) reason = "Choose a different destination.";
      else if (!source || !WORKER_BUILDINGS.has(source.type) || !isStaffed(state, action.from)) reason = "The source needs an assigned worker.";
      else if (!destination || !WORKER_BUILDINGS.has(destination.type)) reason = "The destination needs a worker slot.";
      else if (isStaffed(state, action.to)) reason = "The destination already has a worker.";
      return { ...NO_MATERIALS, work: 0, effect: "Move the worker.", reason };
    }
    case "respond": {
      const response = EVENTS.find(event => event.id === action.id)?.response;
      if (!response || !state.events.some(event => event.pending && event.id === action.id)) {
        return { ...NO_MATERIALS, work: 1, effect: "", reason: "This response is no longer available." };
      }
      preview = { ...NO_MATERIALS, work: 1, effect: response.label };
      break;
    }
  }
  preview.reason ??= actionRestriction(state, preview.work, preview.wood);
  return preview;
}

function applyEffect(state: GameState, effect: Effect): Pick<DrawnEvent, "food" | "wood" | "grain"> {
  const food = Math.max(0, state.food + Math.min(effect.food ?? 0, Number.MAX_SAFE_INTEGER - state.food));
  const wood = Math.max(0, state.wood + Math.min(effect.wood ?? 0, Number.MAX_SAFE_INTEGER - state.wood));
  const change = { food: food - state.food, wood: wood - state.wood };
  const grainLoss = loseGrain(state, Math.max(0, change.food - (effect.food ?? 0)));
  Object.assign(state, { food, wood });
  return grainLoss ? { ...change, grain: -grainLoss } : change;
}

function drawEvents(state: GameState): DrawnEvent[] {
  const buildings = Object.entries(state.buildings);
  const context: EventContext = {
    season: state.season,
    riversideField: buildings.some(([id, building]) => building.type === "field" && borders(state.valley.tiles, Number(id), "river")),
    hasWell: buildings.some(([, building]) => building.type === "well"),
    hasLoggingSite: buildings.some(([id, building]) => building.type === "logging" && isStaffed(state, Number(id))),
    food: state.food || state.grain,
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

function emptyStock(): Stock {
  return { food: 0, grain: 0, wood: 0, logs: 0, planks: 0, stone: 0, tools: 0, blocks: 0 };
}

function stockOf({ food, grain, wood, logs, planks, stone, tools, blocks }: GameState): Stock {
  return { food, grain, wood, logs, planks, stone, tools, blocks };
}

export function forecastSeason(state: GameState) {
  const entries = Object.entries(state.buildings);
  const opening = stockOf(state);
  const production = emptyStock();
  const consumption = emptyStock();
  const byBuilding: Record<number, { production: Partial<Stock>; consumption: Partial<Stock> }> = {};
  const winter = state.season === "winter";
  const woodNeeded = winter ? state.households * 2 : 0;
  const winterHouseholds = state.households + Number(state.season === "autumn" && housingCapacity(state) > state.households);
  const timber = planTimber(state, state.season === "autumn" ? winterHouseholds * 2 : woodNeeded);

  function available(resource: Resource): number {
    return opening[resource] + (production[resource] - consumption[resource]);
  }

  function record(tile: number, output: Partial<Stock>, input: Partial<Stock> = {}): void {
    const movement = byBuilding[tile] ??= { production: {}, consumption: {} };
    for (const resource of RESOURCE_KEYS) {
      const made = Math.min(output[resource] ?? 0, Number.MAX_SAFE_INTEGER - available(resource));
      const used = input[resource];
      if (made) {
        production[resource] += made;
        movement.production[resource] = (movement.production[resource] ?? 0) + made;
      }
      if (used) {
        consumption[resource] += used;
        movement.consumption[resource] = (movement.consumption[resource] ?? 0) + used;
      }
    }
  }

  for (const [site, job] of Object.entries(timber.jobs)) {
    if (job.kind === "harvest" && job.logs) record(Number(site), { logs: job.logs });
    if (job.kind === "saw" && job.planks) record(Number(site), { planks: job.planks }, { logs: job.logs });
  }

  if (!winter) {
    for (const [id, building] of entries) {
      const tile = Number(id);
      if (building.type === "quarry" && isStaffed(state, tile)) record(tile, { stone: QUARRY_STONE });
    }
    for (const [id, building] of entries) {
      const tile = Number(id);
      if (building.type !== "workshop" || !isStaffed(state, tile)) continue;
      const timberInput = usesForestry(state) && available("planks") >= WORKSHOP_RECIPE.wood ? "planks" : "wood";
      if (available(timberInput) < WORKSHOP_RECIPE.wood || available("stone") < WORKSHOP_RECIPE.stone
        || available("tools") === Number.MAX_SAFE_INTEGER) break;
      record(tile, { tools: WORKSHOP_RECIPE.tools }, { [timberInput]: WORKSHOP_RECIPE.wood, stone: WORKSHOP_RECIPE.stone });
    }
  }

  const sownFields = state.season === "autumn"
    ? entries.filter(([, building]) => building.type === "field" && building.sown).map(([id]) => Number(id)) : [];
  const fields = sownFields.filter(tile => isStaffed(state, tile)).map(tile => ({
    tile, base: fieldBaseYield(state, tile), mill: supplyingMill(state, tile),
  }));
  const { grain, prepareMeals } = planGrain(state, fields.map(({ tile, base, mill }) => ({
    field: tile, amount: base + (mill === undefined ? 0 : MILL_FOOD),
  })));
  for (const { tile, base, mill } of fields) {
    if (usesGrain(state)) {
      const { delivered } = grain.harvests[tile];
      record(tile, { grain: Math.min(base, delivered) });
      if (mill !== undefined) record(mill, { grain: Math.max(0, delivered - base) });
    } else {
      record(tile, { food: base });
      if (mill !== undefined) record(mill, { food: MILL_FOOD });
    }
  }
  const harvest = production.food;
  const storageLoss = harvest && !hasBuilding(state, "granary")
    ? Math.min(MAX_HARVEST_STORAGE_LOSS, Math.ceil(harvest / FOOD_PER_STORAGE_LOSS)) : 0;
  consumption.food = storageLoss;

  const mealsPerHousehold = winter ? 2 : 1;
  const foodNeeded = state.households * mealsPerHousehold;
  const readyBeforeTrade = Math.min(available("food"), foodNeeded);
  const mealsBeforeTrade = prepareMeals(readyBeforeTrade, mealsPerHousehold);
  const marketNeedsFood = available("food") + grain.reachableBeforeMeals < MARKET_TRADE.reservePerHousehold * state.households
    || readyBeforeTrade + mealsBeforeTrade.cooked < foodNeeded;
  if (marketNeedsFood && available("tools") >= MARKET_TRADE.tools) {
    const market = entries.find(([id, building]) => building.type === "market" && isStaffed(state, Number(id)));
    if (market) record(Number(market[0]), { food: MARKET_TRADE.food }, { tools: MARKET_TRADE.tools });
  }

  if (!winter) {
    const { stone, tools, blocks } = MASONRY_RECIPE;
    for (const [id, building] of entries) {
      const tile = Number(id);
      if (building.type !== "masonry" || !isStaffed(state, tile)) continue;
      if (available("stone") < stone || available("tools") < tools || available("blocks") > Number.MAX_SAFE_INTEGER - blocks) break;
      record(tile, { blocks }, { stone, tools });
    }
  }

  const readyFoodUsed = Math.min(available("food"), foodNeeded);
  const meals = readyBeforeTrade === readyFoodUsed ? mealsBeforeTrade : prepareMeals(readyFoodUsed, mealsPerHousehold);
  meals.cook();
  const foodUsed = readyFoodUsed + grain.cooked;
  const reserveUsed = Math.min(available("wood"), woodNeeded - timber.logsUsed);
  const woodUsed = timber.logsUsed + reserveUsed;
  consumption.food += readyFoodUsed;
  consumption.grain += grain.cooked;
  consumption.wood += reserveUsed;
  consumption.logs += timber.logsUsed;
  const closing = emptyStock();
  for (const key of RESOURCE_KEYS) closing[key] = available(key);
  return { opening, production, consumption, closing, byBuilding, sownFields, harvest, storageLoss, marketNeedsFood, timber, grain,
    foodUsed, foodNeeded, woodUsed, woodNeeded };
}

export function buildingStatus(state: GameState, tile: number, forecast?: ReturnType<typeof forecastSeason>): string {
  const building = state.buildings[tile];
  if (building && WORKER_BUILDINGS.has(building.type) && !isStaffed(state, tile)) return "Waiting for a worker";
  switch (building?.type) {
    case "bridge": return "East bank open for construction";
    case "house": return `${houseCapacity(building)} household capacity`;
    case "field": {
      if (usesGrain(state) && state.season === "autumn" && building.sown) {
        const harvest = (forecast ?? forecastSeason(state)).grain.harvests[tile];
        if (harvest?.reason) return harvest.reason;
        if (harvest) return `Ready to deliver ${harvest.delivered} grain`;
      }
      return building.sown ? "Sown for autumn" : "Awaiting spring sowing";
    }
    case "logging": {
      if (!usesForestry(state)) return "Adds 1 wood to manual gathering within 2 hexes";
      const job = (forecast ?? forecastSeason(state)).timber.jobs[tile];
      return job.reason ?? (job.kind === "replant" ? "Ready to replant a nearby stand" : `Ready to deliver ${job.logs} logs`);
    }
    case "timberYard": return `${timberAtYard(state, tile)} / ${timberYardCapacity(state, tile)} logs in storage`;
    case "sawmill": {
      const job = (forecast ?? forecastSeason(state)).timber.jobs[tile];
      return job?.reason ?? `Ready to cut ${job.logs} logs into ${job.planks} planks`;
    }
    case "granary": return usesGrain(state) ? `${grainAtStore(state, tile)} / ${grainStoreCapacity(state, tile)} grain in storage`
      : "Ready to protect the next harvest";
    case "well": return "Ready to protect against summer drought";
    case "quarry": return state.season === "winter" ? "Idle in winter" : `Produces ${QUARRY_STONE} stone at season end`;
    case "watermill": {
      const sown = adjacentFields(state, tile).filter(id => state.buildings[id].sown);
      if (!sown.length) return "Waiting for spring sowing";
      const staffed = sown.filter(id => isStaffed(state, id));
      if (!staffed.length) return "Waiting for a staffed field";
      const served = staffed.filter(id => supplyingMill(state, id) === tile).length;
      if (!served) return "Another staffed mill supplies these fields";
      return served === 1 ? "1 sown field ready for the mill bonus" : `${served} sown fields ready for the mill bonus`;
    }
    case "workshop": {
      if (state.season === "winter") return "Idle in winter";
      if (state.tools === Number.MAX_SAFE_INTEGER) return "Tool stores are full";
      return (forecast ?? forecastSeason(state)).byBuilding[tile]?.production.tools ? "Ready to make 1 tool"
        : usesForestry(state) ? "Awaiting a plank or stone" : "Awaiting wood or stone";
    }
    case "market": {
      const { marketNeedsFood, byBuilding } = forecast ?? forecastSeason(state);
      if (byBuilding[tile]?.production.food) return "Ready to trade 1 tool for 4 food";
      return marketNeedsFood ? "Awaiting a tool for trade" : "Food reserve is sufficient";
    }
    case "masonry": {
      if (state.season === "winter") return "Idle in winter";
      const plan = forecast ?? forecastSeason(state);
      if (plan.byBuilding[tile]?.production.blocks) return "Ready to make 2 dressed stone";
      if (plan.closing.blocks > Number.MAX_SAFE_INTEGER - MASONRY_RECIPE.blocks) return "Dressed stone stores are full";
      return "Awaiting 2 stone and 1 tool after market trades";
    }
    case "townHall": {
      const civicWork = buildingLevel(building);
      return `Adds ${civicWork} work point${civicWork === 2 ? "s" : ""} at the next season change`;
    }
    default: return "Empty tile";
  }
}

function advanceSeason(state: GameState, beforeEvents?: (next: Readonly<GameState>) => void): GameState {
  const { opening, production, consumption, closing, sownFields, harvest, storageLoss, foodUsed, foodNeeded, woodUsed, woodNeeded, timber, grain } = forecastSeason(state);
  const buildings = { ...state.buildings };
  for (const id of sownFields) buildings[id] = { ...buildings[id], sown: false };
  const winter = state.season === "winter";
  const arrivals = !winter && housingCapacity(state) > state.households && closing.food + grain.reachableAfterMeals >= 5 ? 1 : 0;
  const households = state.households + arrivals;
  const shortage = winter && (foodUsed < foodNeeded || woodUsed < woodNeeded);
  const winterShortages = state.winterShortages + Number(shortage && state.year < Number.MAX_SAFE_INTEGER);
  const next: GameState = {
    ...state, ...closing, buildings, households, winterShortages, events: [], forestry: timber.forestry, grainStores: grain.stores,
  };

  if (state.mode === "scenario" && winter && state.year === 2) {
    const meetsGoal = !winterShortages && households >= VILLAGE_GOAL.households
      && closing.food >= VILLAGE_GOAL.food && closing.wood >= VILLAGE_GOAL.wood;
    next.workPoints = 0;
    next.outcome = meetsGoal ? "success" : "shortage";
  } else {
    next.season = SEASONS[(SEASONS.indexOf(state.season) + 1) % SEASONS.length];
    if (winter) next.year = Math.min(state.year + 1, Number.MAX_SAFE_INTEGER);
    next.workPoints = workBudget(next);
    if (next.season === "spring") {
      for (const [id, building] of Object.entries(buildings)) {
        if (building.type === "field") buildings[Number(id)] = { ...building, sown: true };
      }
    }
    beforeEvents?.(next);
    next.events = drawEvents(next);
  }

  const events = emptyStock();
  for (const event of next.events) {
    events.food += event.food;
    events.grain += event.grain ?? 0;
    events.wood += event.wood;
  }
  next.report = {
    season: state.season, year: state.year, harvest, storageLoss, foodUsed, foodNeeded, woodUsed, woodNeeded, arrivals,
    grain: usesGrain(state) ? { harvested: grain.harvested, delivered: grain.delivered, lost: grain.lost, cooked: grain.cooked } : null,
    stock: { opening, production, consumption, events, closing: stockOf(next) },
  };
  return next;
}

/** On a season change, the observer sees the incoming season before new events affect its stocks. */
export function performAction(state: GameState, action: Action, beforeEvents?: (next: Readonly<GameState>) => void): GameState {
  const { reason, work, wood, planks = 0, flexibleWood = wood, stone, tools } = previewAction(state, action);
  if (reason) return state;
  if (action.type === "end") return advanceSeason(state, beforeEvents);
  if (action.type === "set-logging") {
    const modes = { ...state.forestry.modes };
    if (action.mode === "replant") modes[action.tile] = action.mode;
    else delete modes[action.tile];
    return { ...state, forestry: { ...state.forestry, modes } };
  }
  if (action.type === "staff" || action.type === "move-worker") {
    const assignments = { ...state.assignments };
    if (action.type === "move-worker") {
      delete assignments[action.from];
      assignments[action.to] = true;
    } else if (action.assigned) assignments[action.tile] = true;
    else delete assignments[action.tile];
    return { ...state, assignments };
  }

  const next = {
    ...state, workPoints: state.workPoints - work, wood: state.wood - flexibleWood, planks: state.planks - planks,
    stone: state.stone - stone, tools: state.tools - tools,
  };
  if (action.type === "build") {
    const sown = action.building === "field" && state.season === "spring";
    next.buildings = { ...state.buildings, [action.tile]: { type: action.building, sown } };
    if (WORKER_BUILDINGS.has(action.building) && hasFreeWorker(state)) {
      next.assignments = { ...state.assignments, [action.tile]: true };
    }
  } else if (action.type === "upgrade") {
    next.buildings = { ...state.buildings, [action.tile]: { ...state.buildings[action.tile], level: 2 } };
  } else if (action.type === "gather") {
    if (usesForestry(state)) {
      const delivery = manualTimber(state, action.tile);
      if (!delivery.count || delivery.yard === undefined) return state;
      next.logs += delivery.count;
      next.forestry = gatherTimber(state, action.tile, { count: delivery.count, yard: delivery.yard });
    } else {
      next.wood += timberGain(state, action.tile);
    }
  } else {
    const card = EVENTS.find(event => event.id === action.id)!;
    applyEffect(next, card.response!.effect);
    next.events = state.events.map(event => event.id === action.id ? { ...event, pending: false, responded: true } : event);
  }
  return next.workPoints === 0 ? advanceSeason(next, beforeEvents) : next;
}
