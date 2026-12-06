import assert from "node:assert/strict";
import { test } from "node:test";
import {
  RESOURCE_KEYS, buildingBenefit, buildingStatus, createInitialGameState, forecastSeason, isStaffed,
  performAction, previewAction, workerCapacity, workersAssigned,
} from "../src/game.ts";
import { borders, neighbors } from "../src/map.ts";
import { buildingLocations } from "../src/placement.ts";
import { deserializeGame, serializeGame } from "../src/save.ts";

const end = state => performAction(state, { type: "end" });
const field = (state, tile) => performAction(state, { type: "build", tile, building: "field" });
const staff = (state, tile, assigned) => performAction(state, { type: "staff", tile, assigned });

test("construction fills open worker slots and a full pool can be redistributed without spending supplies or work points", () => {
  const start = createInitialGameState(42);
  const [first, second, third] = buildingLocations(start, "field").ids;
  const state = field(field(field(start, first), second), third);
  assert.equal(workerCapacity(state), 2);
  assert.equal(workersAssigned(state), 2);
  assert.deepEqual(state.assignments, { [first]: true, [second]: true });
  assert.equal(buildingStatus(state, third), "Waiting for a worker");
  assert.equal(previewAction(state, { type: "staff", tile: third, assigned: true }).reason, "All workers are assigned.");
  assert.equal(staff(state, third, true), state);
  assert.equal(staff(state, first, true), state);
  assert.equal(staff(state, state.valley.start, true), state);

  const moved = staff(staff(state, first, false), third, true);
  assert.deepEqual(moved, { ...state, assignments: { [second]: true, [third]: true } });
  assert.equal(isStaffed(state, first), true);
  assert.equal(isStaffed(moved, third), true);
  assert.deepEqual(deserializeGame(serializeGame(moved)), moved);
  assert.deepEqual(end(moved).assignments, moved.assignments);
  const finished = { ...moved, outcome: "success" };
  assert.equal(staff(finished, second, false), finished);
});

test("a direct move at full capacity replaces only assignments and survives a save round-trip", () => {
  const start = createInitialGameState(42);
  const [source, occupied, destination] = buildingLocations(start, "field").ids;
  const state = field(field(field(start, source), occupied), destination);
  const before = structuredClone(state);
  assert.equal(workersAssigned(state), workerCapacity(state));

  const action = { type: "move-worker", from: source, to: destination };
  const { work, wood, stone, tools, reason } = previewAction(state, action);
  assert.deepEqual({ work, wood, stone, tools, reason }, { work: 0, wood: 0, stone: 0, tools: 0, reason: undefined });
  const moved = performAction(state, action);
  assert.deepEqual(moved, { ...before, assignments: { [occupied]: true, [destination]: true } });
  assert.deepEqual(state, before);
  assert.equal(moved.events, state.events);
  assert.equal(moved.report, state.report);
  assert.equal(JSON.parse(serializeGame(moved)).version, 6);
  assert.deepEqual(deserializeGame(serializeGame(moved)), moved);

  for (const [from, to] of [[source, source], [source, occupied], [destination, source],
    [source, start.valley.start], [start.valley.start, destination], [source, -1], [-1, destination]]) {
    const invalid = { type: "move-worker", from, to };
    assert.ok(previewAction(state, invalid).reason);
    assert.equal(performAction(state, invalid), state);
  }
  const finished = { ...state, outcome: "success" };
  assert.ok(previewAction(finished, action).reason);
  assert.equal(performAction(finished, action), finished);
});

test("a direct move forecasts both buildings and dependent production in the season report", () => {
  const start = { ...createInitialGameState(42), season: "autumn", households: 2, food: 0 };
  const [quarry] = buildingLocations(start, "quarry").ids;
  const [destination, workshop, market] = buildingLocations(start, "field").ids.filter(id => id !== quarry);
  const state = {
    ...start,
    wood: 1,
    buildings: {
      ...start.buildings,
      [quarry]: { type: "quarry", sown: false },
      [destination]: { type: "field", sown: true },
      [workshop]: { type: "workshop", sown: false },
      [market]: { type: "market", sown: false },
    },
    assignments: { [quarry]: true, [workshop]: true, [market]: true },
  };
  const before = forecastSeason(state);
  assert.deepEqual(before.byBuilding, {
    [quarry]: { production: { stone: 2 }, consumption: {} },
    [workshop]: { production: { tools: 1 }, consumption: { wood: 1, stone: 1 } },
    [market]: { production: { food: 4 }, consumption: { tools: 1 } },
  });
  const planned = performAction(state, { type: "move-worker", from: quarry, to: destination });
  const after = forecastSeason(planned);
  const harvest = borders(state.valley.tiles, destination, "river") ? 10 : 8;
  assert.deepEqual(after.byBuilding, { [destination]: { production: { food: harvest }, consumption: {} } });
  const resolved = end(planned);
  const report = resolved.report.stock;
  assert.deepEqual(report.production, after.production);
  assert.deepEqual(report.consumption, after.consumption);
  for (const resource of RESOURCE_KEYS) {
    assert.equal(report.closing[resource], after.closing[resource] + report.events[resource]);
  }
});

test("harvest forecasts attribute overlapping mills once and autumn clears unattended crops", () => {
  const start = createInitialGameState(42);
  const state = {
    ...start, season: "autumn", households: 2,
    buildings: {
      ...start.buildings,
      12: { type: "field", sown: true },
      77: { type: "field", sown: true },
      13: { type: "watermill", sown: false },
      44: { type: "watermill", sown: false },
    },
    assignments: { 12: true, 77: true, 13: true, 44: true },
  };
  const untouched = structuredClone(state);
  const staffed = forecastSeason(state);
  const fieldYield = staffed.byBuilding[12].production.food;
  assert.equal(buildingBenefit(state, "field", 12, state.buildings[12]),
    `Yields ${fieldYield + 2} food this autumn, including 2 from a staffed mill.`);
  assert.deepEqual(staffed.byBuilding[13], { production: { food: 2 }, consumption: {} });
  assert.deepEqual(staffed.byBuilding[44], { production: { food: 2 }, consumption: {} });
  const singleMill = forecastSeason(staff(state, 13, false));
  assert.equal(singleMill.byBuilding[13], undefined);
  assert.equal(singleMill.byBuilding[44].production.food, 4);
  assert.deepEqual(singleMill.production, staffed.production);

  const noMills = staff(staff(state, 13, false), 44, false);
  assert.equal(buildingBenefit(noMills, "field", 12, noMills.buildings[12]), `Yields ${fieldYield} food this autumn.`);
  assert.match(buildingBenefit(noMills, "watermill", 13, noMills.buildings[13]), /A staffed mill adds 2 food/);
  const idleField = staff(noMills, 12, false);
  assert.equal(buildingBenefit(idleField, "field", 12, idleField.buildings[12]), `With a worker, could yield ${fieldYield} food this autumn.`);
  assert.match(buildingBenefit(idleField, "watermill", 13), /With workers at the mill and fields, can add 2 food/);

  const reduced = staff(state, 77, false);
  const forecast = forecastSeason(reduced);
  assert.equal(forecast.byBuilding[77], undefined);
  assert.equal(forecast.production.food, staffed.byBuilding[12].production.food + 2);
  const resolved = end(reduced);
  assert.equal(resolved.buildings[77].sown, false);
  assert.deepEqual(resolved.report.stock.production, forecast.production);
  assert.deepEqual(resolved.report.stock.consumption, forecast.consumption);
  for (const resource of RESOURCE_KEYS) {
    assert.equal(resolved[resource], forecast.closing[resource] + resolved.report.stock.events[resource]);
  }
  assert.deepEqual(state, untouched);
});

test("staffing a quarry can enable a workshop and market in the same forecast", () => {
  const start = createInitialGameState(42);
  const [quarry, workshop, market] = buildingLocations(start, "field").ids;
  const state = {
    ...start, food: 0, wood: 1, season: "summer", households: 2,
    buildings: {
      ...start.buildings,
      [quarry]: { type: "quarry", sown: false },
      [workshop]: { type: "workshop", sown: false },
      [market]: { type: "market", sown: false },
    },
    assignments: { [workshop]: true, [market]: true },
  };
  assert.deepEqual(forecastSeason(state).byBuilding, {});
  const plan = forecastSeason(staff(state, quarry, true));
  assert.deepEqual(plan.byBuilding, {
    [quarry]: { production: { stone: 2 }, consumption: {} },
    [workshop]: { production: { tools: 1 }, consumption: { wood: 1, stone: 1 } },
    [market]: { production: { food: 4 }, consumption: { tools: 1 } },
  });
  assert.deepEqual(plan.closing, { food: 2, grain: 0, wood: 0, logs: 0, planks: 0, stone: 1, tools: 0, blocks: 0 });
});

test("a logging worker affects nearby manual gather but creates no seasonal stock movement", () => {
  const start = createInitialGameState(42);
  const logging = buildingLocations(start, "logging").ids[0];
  const forest = neighbors(start.valley.tiles, logging).find(id => start.valley.tiles[id].terrain === "forest");
  const state = performAction(start, { type: "build", tile: logging, building: "logging" });
  const action = { type: "gather", tile: forest };
  assert.equal(previewAction(state, action).effect, "Gain 4 wood.");
  assert.equal(previewAction(staff(state, logging, false), action).effect, "Gain 3 wood.");
  assert.equal(forecastSeason(state).byBuilding[logging], undefined);
});

test("legacy saves migrate deterministically, while explicit staffing is preserved and validated", () => {
  const start = { ...createInitialGameState(42), households: 3 };
  const [firstQuarry, secondQuarry] = buildingLocations(start, "quarry").ids;
  const used = new Set([12, 13, 77, firstQuarry, secondQuarry]);
  const logging = buildingLocations(start, "logging").ids.find(id => !used.has(id));
  used.add(logging);
  const [houseOne, houseTwo, workshop, market] = buildingLocations(start, "field").ids.filter(id => !used.has(id));
  const legacy = JSON.parse(serializeGame(end(start)));
  legacy.version = 2;
  delete legacy.progress.assignments;
  Object.assign(legacy.progress.buildings, {
    12: { type: "field", sown: true },
    77: { type: "field", sown: true },
    13: { type: "watermill", sown: false },
    [firstQuarry]: { type: "quarry", sown: false },
    [secondQuarry]: { type: "quarry", sown: false },
    [logging]: { type: "logging", sown: false },
    [houseOne]: { type: "house", sown: false },
    [houseTwo]: { type: "house", sown: false },
    [workshop]: { type: "workshop", sown: false },
    [market]: { type: "market", sown: false },
  });
  const restored = deserializeGame(JSON.stringify(legacy));
  assert.deepEqual(restored.assignments, { 12: true, 77: true, 13: true, [firstQuarry]: true, [workshop]: true, [market]: true });
  assert.deepEqual(restored.report, legacy.progress.report);
  const emptyAssignments = { ...restored, assignments: {} };
  assert.deepEqual(deserializeGame(serializeGame(emptyAssignments)), emptyAssignments);

  const current = JSON.parse(serializeGame(restored));
  assert.equal(current.version, 6);
  for (const assignments of [undefined, [], { 12: false }, { "012": true }, { 99999: true },
    { [houseOne]: true }, { ...restored.assignments, [secondQuarry]: true }]) {
    const invalid = { ...current, progress: { ...current.progress, assignments } };
    assert.throws(() => deserializeGame(JSON.stringify(invalid)), /not a supported/);
  }

  const original = JSON.parse(serializeGame(field(field(createInitialGameState(42), 12), 77)));
  original.version = 1;
  delete original.progress.assignments;
  delete original.progress.stone;
  delete original.progress.tools;
  assert.deepEqual(deserializeGame(JSON.stringify(original)).assignments, { 12: true, 77: true });
});
