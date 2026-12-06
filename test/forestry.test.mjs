import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_FOREST_TIMBER, createInitialGameState, forecastSeason, forestTimber, loggingMode, performAction,
  previewAction, timberAtYard, timberCapacity, timberYardCapacity,
} from "../src/game.ts";
import { buildingLocations } from "../src/placement.ts";
import { deserializeGame, serializeGame } from "../src/save.ts";

const end = { type: "end" };
const logSite = 460;
const stand = 461;
const mill = 525;
const forestryGame = () => createInitialGameState(42, "open-ended");
const gather = { type: "gather", tile: stand };

function act(state, action) {
  assert.equal(previewAction(state, action).reason, undefined);
  const next = performAction(state, action);
  assert.deepEqual(deserializeGame(serializeGame(next)), next);
  return next;
}

function build(state, building, tile) {
  return act(state, { type: "build", building, tile });
}

test("sawmill placement rejects an isolated meadow and accepts an empty reachable yard", () => {
  const state = build(createInitialGameState(2, "open-ended"), "logging", 461);
  const blocked = { type: "build", building: "sawmill", tile: 428 };
  assert.match(previewAction(state, blocked).reason, /walking route to a timber yard/);
  assert.equal(performAction(state, blocked), state);
  const sites = buildingLocations(state, "sawmill").ids;
  assert.equal(sites.includes(blocked.tile), false);
  assert.equal(sites.includes(492), true);

  const emptyYard = { ...state, logs: 0, forestry: { ...state.forestry, yards: {} } };
  assert.deepEqual(buildingLocations(emptyYard, "sawmill", 492), { ids: [492] });
  const built = build(state, "sawmill", 492);
  assert.deepEqual(forecastSeason(built).timber.jobs[492].path, [492, 493, 492]);
  assert.equal(forecastSeason(built).timber.jobs[492].planks, 3);

  // Previously placed mills remain valid saves even when a route is missing.
  const disconnected = { ...state, buildings: { ...state.buildings, [blocked.tile]: { type: "sawmill", sown: false } } };
  assert.deepEqual(deserializeGame(serializeGame(disconnected)), disconnected);
});

test("logging placement skips disconnected sites and preserves the stand's path after construction", () => {
  const seed = createInitialGameState(2, "open-ended");
  const state = build(build(seed, "field", 461), "house", 428);
  const blocked = { type: "build", building: "logging", tile: 397 };
  assert.match(previewAction(state, blocked).reason, /walking route to a timber yard/);
  assert.equal(performAction(state, blocked), state);
  const sites = buildingLocations(state, "logging").ids;
  assert.equal(sites.includes(blocked.tile), false);
  assert.equal(sites.includes(427), true);
  const summer = build(state, "logging", 427);
  assert.equal(summer.report.stock.production.logs, 3);
  assert.equal(summer.logs, 7);

  const narrowTrail = createInitialGameState(19, "open-ended");
  assert.equal(previewAction(narrowTrail, { type: "gather", tile: 448 }).reason, undefined);
  assert.match(previewAction(narrowTrail, { type: "build", building: "logging", tile: 416 }).reason, /walking route to a timber yard/);
});

test("seed 42 logging reaches the home yard by the shortest productive route and material pays for a new house", () => {
  const initial = forestryGame();
  const home = initial.valley.start;
  assert.equal(timberYardCapacity(initial, home), 8);
  assert.equal(timberAtYard(initial, home), 4);
  assert.equal(initial.planks, 9);
  let state = build(initial, "field", 524);
  state = build(state, "logging", logSite);
  assert.equal(state.logs, 4);
  const cut = forecastSeason(state).timber.jobs[logSite];
  assert.deepEqual(cut, { kind: "harvest", forest: stand, yard: home, path: [logSite, stand, home], logs: 3, planks: 0 });
  assert.equal(forestTimber(state, stand), MAX_FOREST_TIMBER);
  state = build(state, "house", 491);
  assert.equal(state.season, "summer");
  assert.equal(forestTimber(state, stand), MAX_FOREST_TIMBER - 3);
  assert.equal(state.logs, 7);
  state = build(state, "sawmill", mill);
  assert.equal(state.planks, 0);
  const forecast = forecastSeason(state);
  assert.deepEqual(forecast.timber.jobs[mill], { kind: "saw", yard: home, path: [mill, home, mill], logs: 2, planks: 3 });
  assert.deepEqual(forecast.byBuilding[logSite].production, { logs: 1 });
  const finished = act(state, end);
  assert.equal(finished.report.stock.production.logs, 1);
  assert.equal(finished.report.stock.production.planks, 3);
  assert.equal(finished.report.stock.consumption.logs, 2);
  assert.equal(timberAtYard(finished, home), 6);
  assert.equal(build(finished, "house", 557).planks, 0);
});

test("manual and staffed cuts share standing stock, while storage pressure and replanting pause depletion", () => {
  let state = build(forestryGame(), "logging", logSite);
  state = act(act(state, gather), gather);
  assert.equal(state.logs, 8);
  assert.equal(forestTimber(state, stand), MAX_FOREST_TIMBER - 4);
  assert.equal(previewAction(state, gather).reason, "Reachable timber yards are full.");
  assert.equal(performAction(state, gather), state);
  assert.equal(forecastSeason(state).timber.jobs[logSite].reason, "Reachable timber yards are full");

  const replant = act(state, { type: "set-logging", tile: logSite, mode: "replant" });
  assert.equal(replant.workPoints, state.workPoints);
  assert.deepEqual(replant.assignments, state.assignments);
  assert.equal(loggingMode(replant, logSite), "replant");
  assert.deepEqual(forecastSeason(replant).timber.growth[stand], { natural: 0, replanted: 2 });
  state = act(replant, end);
  assert.equal(forestTimber(state, stand), MAX_FOREST_TIMBER - 2);
  state = act(state, { type: "set-logging", tile: logSite, mode: "harvest" });
  assert.deepEqual(forecastSeason(state).timber.growth[stand], { natural: 1, replanted: 0 });
  assert.equal(forestTimber(act(state, end), stand), MAX_FOREST_TIMBER - 1);
});

test("bridges connect deliveries, with storage tracked per yard and capacity validated on load", () => {
  const state = forestryGame();
  const eastStand = { type: "gather", tile: 497 };
  assert.match(previewAction(state, eastStand).reason, /needs a route/);
  const bridged = build(state, "bridge", 558);
  assert.equal(act(bridged, eastStand).logs, 6);
  const expanded = build(bridged, "timberYard", 560);
  assert.equal(timberCapacity(expanded), 20);
  const forecast = forecastSeason(expanded);
  assert.equal(forecast.timber.jobs[560], undefined);
  const saved = JSON.parse(serializeGame(expanded));
  saved.progress.forestry.yards[560] = 13;
  saved.progress.logs += 13;
  assert.throws(() => deserializeGame(JSON.stringify(saved)), /not a supported/);
});

test("logs cover autumn reserves and winter heating before further milling", () => {
  const state = build(forestryGame(), "sawmill", mill);
  const summer = act(state, end);
  assert.equal(summer.logs, 2);
  const autumn = act(act(summer, { type: "staff", tile: mill, assigned: false }), end);
  const staffed = act(autumn, { type: "staff", tile: mill, assigned: true });
  const plan = forecastSeason(staffed);
  assert.equal(plan.timber.fuelReserved, 2);
  assert.match(plan.timber.jobs[mill].reason, /reserved for winter/);
  const winter = act(staffed, end);
  const spring = act(winter, end);
  assert.equal(spring.planks, winter.planks);
  assert.equal(spring.logs, 0);
  assert.equal(spring.report.woodUsed, 2);
  assert.equal(spring.report.stock.consumption.logs, 2);
  assert.equal(spring.report.stock.consumption.wood, 0);
});

test("autumn fuel reserve protects a household that can arrive before winter", () => {
  const established = build(build(forestryGame(), "sawmill", mill), "house", 491);
  const autumn = { ...established, season: "autumn" };
  const plan = forecastSeason(autumn).timber;
  assert.equal(autumn.households, 1);
  assert.equal(plan.fuelNeeded, 4);
  assert.equal(plan.fuelReserved, 4);
  assert.ok(plan.jobs[mill].reason);
  const winter = act(autumn, end);
  assert.equal(winter.households, 2);
  assert.equal(forecastSeason(winter).timber.logsUsed, 4);
});

test("v4 fixtures keep their original wood for heating and construction and their historical report", () => {
  const first = createInitialGameState(42);
  const summer = act(first, end);
  const older = JSON.parse(serializeGame(summer));
  older.version = 4;
  older.progress.mode = "open-ended";
  delete older.progress.forestry;
  delete older.progress.logs;
  delete older.progress.planks;
  for (const stock of Object.values(older.progress.report.stock)) {
    delete stock.logs;
    delete stock.planks;
  }
  const restored = deserializeGame(JSON.stringify(older));
  assert.equal(restored.wood, summer.wood);
  assert.equal(restored.planks, 0);
  assert.equal(restored.logs, 0);
  assert.deepEqual(restored.report, summer.report);
  const house = { type: "build", tile: 491, building: "house" };
  assert.equal(previewAction(restored, house).flexibleWood, 3);
  const winter = act(act(act(restored, house), end), end);
  assert.equal(winter.season, "winter");
  const spring = act(winter, end);
  assert.equal(spring.report.woodUsed, 4);
  assert.equal(spring.report.stock.consumption.wood, 4);
  assert.equal(spring.report.stock.consumption.logs, 0);
  assert.equal(previewAction(first, { type: "build", tile: mill, building: "sawmill" }).reason, "Available in open-ended play.");
});
