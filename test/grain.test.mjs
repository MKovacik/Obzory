import assert from "node:assert/strict";
import { test } from "node:test";
import { buildingStatus, createInitialGameState, forecastSeason, grainAtStore, grainCapacity, performAction, previewAction } from "../src/game.ts";
import { indexAt } from "../src/map.ts";
import { buildingLocations } from "../src/placement.ts";
import { deserializeGame, serializeGame } from "../src/save.ts";

const start = () => createInitialGameState(42, "open-ended");
const end = { type: "end" };

function act(state, action) {
  assert.equal(previewAction(state, action).reason, undefined);
  const next = performAction(state, action);
  assert.deepEqual(deserializeGame(serializeGame(next)), next);
  return next;
}

function build(state, building, tile) {
  return act(state, { type: "build", building, tile });
}

function isolatedValley(home, buildings, progress) {
  const original = start();
  const tiles = original.valley.tiles.map(({ q, r }, tile) => ({ q, r, terrain: buildings[tile] ? "meadow" : "forest" }));
  return {
    ...original, ...progress, buildings, valley: { ...original.valley, tiles, start: home },
    forestry: { ...original.forestry, yards: { [home]: original.logs } },
  };
}

test("meal deliveries preserve shared stock for the household that needs it", () => {
  const first = indexAt(3, 10);
  const second = indexAt(4, 9);
  const shared = indexAt(3, 9);
  const nearFirst = indexAt(2, 10);
  const nearSecond = indexAt(5, 9);
  const state = isolatedValley(first, {
    [first]: { type: "house", sown: false },
    [second]: { type: "house", sown: false, level: 2 },
    [shared]: { type: "granary", sown: false },
    [nearFirst]: { type: "granary", sown: false },
    [nearSecond]: { type: "granary", sown: false },
  }, {
    season: "winter", households: 3, food: 0, grain: 6, wood: 2,
    grainStores: { [shared]: 2, [nearFirst]: 2, [nearSecond]: 2 },
  });
  const plan = forecastSeason(state);
  assert.equal(plan.foodUsed, 6);
  assert.deepEqual(plan.grain.mealDeliveries, [
    { store: nearFirst, house: first, grain: 2, path: [nearFirst, first] },
    { store: shared, house: second, grain: 2, path: [shared, second] },
    { store: nearSecond, house: second, grain: 2, path: [nearSecond, second] },
  ]);
  const spring = performAction(state, end);
  assert.equal(spring.winterShortages, 0);
  assert.equal(spring.report.stock.consumption.grain, 6);
  assert.deepEqual(spring.grainStores, {});
});

test("ready meals can be reassigned to cover a home with less grain than it needs", () => {
  const first = indexAt(3, 10);
  const second = indexAt(7, 10);
  const nearFirst = indexAt(2, 10);
  const nearSecond = indexAt(8, 10);
  const state = isolatedValley(first, {
    [first]: { type: "house", sown: false, level: 2 },
    [second]: { type: "house", sown: false },
    [nearFirst]: { type: "granary", sown: false },
    [nearSecond]: { type: "granary", sown: false },
  }, {
    season: "winter", households: 3, food: 2, grain: 5,
    grainStores: { [nearFirst]: 3, [nearSecond]: 2 },
  });
  const plan = forecastSeason(state);
  assert.equal(plan.foodUsed, 6);
  assert.equal(plan.consumption.food, 2);
  assert.equal(plan.consumption.grain, 4);
  assert.deepEqual(plan.grain.stores, { [nearSecond]: 1 });
});

test("the market trades when grain routes leave some homes without enough meals", () => {
  const first = indexAt(3, 10);
  const second = indexAt(7, 10);
  const store = indexAt(2, 10);
  const market = indexAt(9, 10);
  const state = isolatedValley(first, {
    [first]: { type: "house", sown: false },
    [second]: { type: "house", sown: false },
    [store]: { type: "granary", sown: false },
    [market]: { type: "market", sown: false },
  }, {
    season: "winter", households: 2, food: 0, grain: 12, wood: 4, tools: 1,
    grainStores: { [store]: 12 }, assignments: { [market]: true },
  });

  const withoutTools = { ...state, tools: 0 };
  const shortfall = forecastSeason(withoutTools);
  assert.equal(shortfall.grain.reachableBeforeMeals, 12);
  assert.equal(shortfall.foodUsed, 2);
  assert.equal(shortfall.grain.cooked, 2);
  assert.equal(buildingStatus(withoutTools, market, shortfall), "Awaiting a tool for trade");

  const supplied = forecastSeason(state);
  assert.equal(buildingStatus(state, market, supplied), "Ready to trade 1 tool for 4 food");
  assert.equal(supplied.foodUsed, supplied.foodNeeded);
  assert.equal(supplied.byBuilding[market].production.food, 4);
  assert.equal(supplied.byBuilding[market].consumption.tools, 1);
  assert.equal(supplied.grain.cooked, 0);
  assert.deepEqual(supplied.grain.stores, state.grainStores);

  const spring = performAction(state, end);
  assert.equal(spring.winterShortages, 0);
  assert.equal(spring.report.foodUsed, 4);
  assert.equal(spring.report.stock.production.food, 4);
  assert.equal(spring.report.stock.consumption.tools, 1);
  assert.equal(spring.report.grain.cooked, 0);
});

test("harvest space can be reassigned so a second field can use its only reachable store", () => {
  const home = indexAt(10, 22);
  const first = indexAt(3, 10);
  const second = indexAt(4, 10);
  const shared = indexAt(4, 9);
  const nearFirst = indexAt(2, 10);
  const state = isolatedValley(home, {
    [home]: { type: "house", sown: false },
    [first]: { type: "field", sown: true },
    [second]: { type: "field", sown: true },
    [shared]: { type: "granary", sown: false },
    [nearFirst]: { type: "granary", sown: false },
  }, {
    season: "autumn", assignments: { [first]: true, [second]: true },
    grain: 24, grainStores: { [shared]: 12, [nearFirst]: 12 },
  });
  const plan = forecastSeason(state);
  assert.equal(plan.grain.delivered, 16);
  assert.equal(plan.grain.lost, 0);
  assert.deepEqual(plan.grain.deliveries, [
    { field: first, store: nearFirst, grain: 8, path: [first, nearFirst] },
    { field: second, store: shared, grain: 8, path: [second, shared] },
  ]);
  const winter = performAction(state, end);
  assert.equal(winter.report.stock.production.grain, 16);
  assert.deepEqual(winter.grainStores, { [shared]: 20, [nearFirst]: 20 });
});

test("the seed 42 harvest reaches the pantry and cooks three grain to supply the first winter", () => {
  const fresh = start();
  const home = fresh.valley.start;
  assert.deepEqual([fresh.food, fresh.grain, grainCapacity(fresh)], [9, 2, 12]);
  const sown = build(fresh, "field", 524);
  const logging = build(sown, "logging", 460);
  const summer = build(logging, "house", 491);
  const autumn = act(build(summer, "sawmill", 525), end);
  const harvest = forecastSeason(autumn).grain;
  assert.deepEqual(harvest.deliveries, [{ field: 524, store: home, grain: 8, path: [524, home] }]);
  assert.equal(grainAtStore(autumn, home), 2);

  const winter = act(autumn, end);
  assert.deepEqual(winter.report.grain, { harvested: 8, delivered: 8, lost: 0, cooked: 0 });
  assert.equal(grainAtStore(winter, home), 10);
  const meals = forecastSeason(winter).grain.mealDeliveries;
  assert.deepEqual(meals, [{ store: home, house: home, grain: 1, path: [home] },
    { store: home, house: 491, grain: 2, path: [home, 491] }]);
  const spring = act(winter, end);
  assert.equal(spring.winterShortages, 0);
  assert.equal(spring.report.foodUsed, 4);
  assert.equal(spring.report.stock.consumption.food, 1);
  assert.equal(spring.report.stock.consumption.grain, 3);
  assert.equal(spring.report.grain.cooked, 3);
});

test("the winter preview accounts for meal routes before new events on both season change paths", () => {
  const spring = createInitialGameState(70, "open-ended");
  const summer = act(build(build(spring, "granary", 1004), "field", 1005), end);
  const autumn = act(build(summer, "house", 525), end);
  const lastPoint = { ...autumn, workPoints: 1 };
  const gather = { type: "gather", tile: 460 };
  assert.equal(previewAction(lastPoint, gather).reason, undefined);
  for (const [state, action] of [[autumn, end], [lastPoint, gather]]) {
    let winterPreview;
    const winter = performAction(state, action, next => {
      assert.equal(next.season, "winter");
      assert.deepEqual(next.events, []);
      winterPreview = forecastSeason(next);
    });
    assert.equal(winterPreview.opening.grain, 12);
    assert.equal(winterPreview.foodUsed, 2);
    assert.equal(winterPreview.foodNeeded, 4);
    assert.equal(forecastSeason(winter).foodUsed, 3);
  }
});

test("overflow reports the real loss and a reachable granary can take the rest", () => {
  const summer = act(build(build(start(), "field", 460), "field", 621), end);
  const crowded = forecastSeason(act(summer, end)).grain;
  assert.deepEqual(crowded.harvests[460], { harvested: 8, delivered: 8, lost: 0 });
  assert.deepEqual(crowded.harvests[621], {
    harvested: 10, delivered: 2, lost: 8, reason: "Reachable grain stores are full",
  });
  const larger = build(summer, "granary", 619);
  assert.equal(grainCapacity(larger), 32);
  const autumn = act(larger, end);
  const delivered = forecastSeason(autumn).grain;
  assert.deepEqual(delivered.deliveries.find(delivery => delivery.store === 619),
    { field: 621, store: 619, grain: 10, path: [621, 620, 619] });
  const winter = act(autumn, end);
  assert.deepEqual(winter.report.grain, { harvested: 18, delivered: 18, lost: 0, cooked: 0 });
  assert.equal(winter.report.stock.production.grain, 18);

  const invalid = JSON.parse(serializeGame(winter));
  invalid.progress.grainStores[619] = 21;
  invalid.progress.grain += 11;
  assert.throws(() => deserializeGame(JSON.stringify(invalid)), /not a supported/);
});

test("fields need an open route to grain storage, and old disconnected fields remain importable", () => {
  const fresh = start();
  const field = { type: "build", tile: 13, building: "field" };
  assert.match(previewAction(fresh, field).reason, /walking route to a grain store/);
  assert.equal(performAction(fresh, field), fresh);
  assert.ok(!buildingLocations(fresh, "field").ids.includes(13));
  const granary = build(fresh, "granary", 12);
  assert.deepEqual(buildingLocations(granary, "field", 13), { ids: [13] });

  const saved = JSON.parse(serializeGame(fresh));
  saved.version = 5;
  delete saved.progress.grain;
  delete saved.progress.grainStores;
  saved.progress.buildings[13] = { type: "field", sown: true };
  saved.progress.assignments[13] = true;
  const restored = deserializeGame(JSON.stringify(saved));
  assert.deepEqual(restored.buildings[13], { type: "field", sown: true });
  const autumn = act(act(restored, end), end);
  const plan = forecastSeason(autumn).grain;
  assert.deepEqual(plan.harvests[13], {
    harvested: 10, delivered: 0, lost: 10, reason: "No walking route to a grain store",
  });
  assert.deepEqual(act(autumn, end).report.grain, { harvested: 10, delivered: 0, lost: 10, cooked: 0 });
});

test("a bridge connects an east field to the existing home pantry", () => {
  const fresh = start();
  const home = fresh.valley.start;
  assert.match(buildingLocations(fresh, "field", 560).reason, /Build a bridge/);
  const field = build(build(fresh, "bridge", 558), "field", 560);
  const autumn = act(act(field, end), end);
  const delivery = forecastSeason(autumn).grain.deliveries[0];
  assert.equal(delivery.field, 560);
  assert.equal(delivery.store, home);
  assert.ok(delivery.path.includes(558));
});

test("the existing staffed watermill bonus is delivered as grain", () => {
  const field = build(start(), "field", 524);
  const withMill = {
    ...field, season: "autumn",
    buildings: { ...field.buildings, 525: { type: "watermill", sown: false } },
    assignments: { ...field.assignments, 525: true },
  };
  const plan = forecastSeason(withMill);
  assert.equal(plan.grain.harvested, 10);
  assert.deepEqual(plan.byBuilding[524].production, { grain: 8 });
  assert.deepEqual(plan.byBuilding[525].production, { grain: 2 });
  assert.equal(plan.production.food, 0);
});

test("accessible grain feeds households, counts toward reserve, and supports arrivals", () => {
  const fresh = start();
  const home = fresh.valley.start;
  const house = build(fresh, "house", 491);
  const reserve = { ...house, food: 0, grain: 6, grainStores: { [home]: 6 } };
  const accessible = forecastSeason(reserve);
  assert.equal(accessible.marketNeedsFood, false);
  assert.equal(accessible.foodUsed, 1);
  assert.equal(accessible.grain.reachableAfterMeals, 5);
  assert.equal(act(reserve, end).report.arrivals, 1);

  const granary = build(fresh, "granary", 12);
  const isolated = { ...granary, food: 0, grain: 6, grainStores: { 12: 6 } };
  const unavailable = forecastSeason(isolated);
  assert.equal(unavailable.marketNeedsFood, true);
  assert.equal(unavailable.grain.reachableBeforeMeals, 0);
  assert.equal(unavailable.foodUsed, 0);
  assert.equal(unavailable.closing.grain, 6);
});

test("adverse events can reach grain after ready food and remain exact across a save", () => {
  const fresh = createInitialGameState(0, "open-ended");
  const next = act({ ...fresh, food: 0, grain: 8, grainStores: { [fresh.valley.start]: 8 } }, end);
  assert.equal(next.events.find(event => event.id === "mice").grain, -1);
  assert.deepEqual([next.report.stock.opening.grain, next.report.stock.consumption.grain, next.report.stock.events.grain, next.grain], [8, 1, -1, 6]);
});

test("earlier saves preserve food, historical reports and forestry without creating grain", () => {
  const carryingOver = act(build(start(), "sawmill", 525), end);
  const saved = JSON.parse(serializeGame(carryingOver));
  saved.version = 5;
  delete saved.progress.grain;
  delete saved.progress.grainStores;
  delete saved.progress.report.grain;
  for (const stock of Object.values(saved.progress.report.stock)) delete stock.grain;
  const restored = deserializeGame(JSON.stringify(saved));
  assert.equal(restored.food, carryingOver.food);
  assert.equal(restored.grain, 0);
  assert.deepEqual(restored.grainStores, {});
  assert.deepEqual(restored.forestry, carryingOver.forestry);
  assert.deepEqual(restored.report, { ...carryingOver.report, grain: null, stock: {
    ...carryingOver.report.stock,
    opening: { ...carryingOver.report.stock.opening, grain: 0 }, closing: { ...carryingOver.report.stock.closing, grain: 0 },
  } });
  assert.deepEqual(deserializeGame(serializeGame(restored)), restored);
});
