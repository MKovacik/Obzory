import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildingLevel, buildingStatus, completedWinters, createInitialGameState, forecastSeason,
  housingCapacity, isStaffed, performAction, previewAction, settlementStage, suppliedWinters, upgradeChecks, workBudget,
} from "../src/game.ts";
import { generateValley } from "../src/map.ts";
import { buildingLocations } from "../src/placement.ts";
import { deserializeGame, serializeGame } from "../src/save.ts";

const end = { type: "end" };
const house = { type: "upgrade", tile: 492 };
const hall = { type: "upgrade", tile: 34 };
const masonry = 35;

function actions(initial) {
  let state = initial;
  const act = action => {
    assert.equal(previewAction(state, action).reason, undefined);
    state = performAction(state, action);
    assert.deepEqual(deserializeGame(serializeGame(state)), state);
  };
  return {
    get state() { return state; },
    act,
    build(building, tile) { act({ type: "build", building, tile }); },
    staff(tile, assigned) { act({ type: "staff", tile, assigned }); },
    gather(trips) {
      for (let count = 0; count < trips; count++) act({ type: "gather", tile: 6 });
    },
  };
}

function establishTownship() {
  const game = actions(createInitialGameState(42, "open-ended"));
  assert.equal(previewAction(game.state, house).reason, "Requires Well.");
  assert.equal(performAction(game.state, house), game.state);
  assert.equal(buildingLocations(game.state, "masonry").reason, "Upgrade to Town Hall II first.");

  // Both riverside fields sow in spring. The summer quarry output funds the workshop.
  game.build("field", 13);
  game.build("field", 44);
  game.build("house", 2);
  game.build("quarry", 32);
  game.build("quarry", 33);
  game.gather(2);
  game.act(end);
  game.staff(33, false);
  game.build("workshop", 3);
  game.build("well", 4);
  game.build("house", 5);
  game.gather(2);
  game.build("market", 12);
  game.staff(33, true);
  game.staff(12, false);
  game.gather(2);

  assert.equal(suppliedWinters(game.state), 1);
  const spring = game.state;
  const housePlan = previewAction(spring, house);
  assert.deepEqual(housePlan, { work: 3, wood: 3, stone: 2, tools: 0, reason: undefined, effect: "Makes room for a second household on this hex." });
  assert.equal(spring.buildings[house.tile].level, undefined);
  const afterLastWork = performAction({ ...spring, workPoints: housePlan.work }, house);
  assert.equal(afterLastWork.season, "summer");
  assert.equal(afterLastWork.report.arrivals, 1);
  assert.equal(afterLastWork.households, 4);
  game.act(house);
  assert.equal(housingCapacity(game.state), 4);
  assert.equal(game.state.households, 3);
  assert.equal(game.state.workPoints, spring.workPoints - housePlan.work);
  const winter = performAction({ ...game.state, season: "winter" }, end);
  assert.equal(winter.report.arrivals, 0);
  assert.equal(performAction({ ...game.state, food: 0 }, end).report.arrivals, 0);
  game.gather(2);
  game.act(end);
  assert.equal(game.state.households, 4);
  assert.equal(game.state.report.arrivals, 1);
  game.build("townHall", hall.tile);
  game.gather(2);
  game.act(end);
  return game;
}

test("seed 42 reaches City and produces dressed stone after the second winter", () => {
  const game = establishTownship();
  const township = game.state;
  assert.equal(settlementStage(township), "Township");
  assert.equal(upgradeChecks(township, hall.tile).every(check => check.met), true);
  const unsupplied = { ...township, winterShortages: 1 };
  assert.equal(previewAction(unsupplied, hall).reason, "Requires 1 fully supplied winter.");
  assert.equal(performAction(unsupplied, hall), unsupplied);
  assert.equal(previewAction({ ...township, tools: 1 }, hall).reason, "Not enough tools.");
  assert.equal(previewAction({ ...township, stone: 3 }, hall).reason, "Not enough stone.");

  // A last-point confirmation forecasts the same canonical action used on commit.
  const lastWork = { ...township, workPoints: 4 };
  const afterLastWork = performAction(lastWork, hall);
  assert.equal(lastWork.buildings[hall.tile].level, undefined);
  assert.equal(afterLastWork.season, "winter");
  assert.equal(afterLastWork.report.season, "autumn");
  assert.equal(afterLastWork.workPoints, 9);
  assert.deepEqual(deserializeGame(serializeGame(afterLastWork)), afterLastWork);

  game.act(hall);
  assert.equal(buildingLevel(game.state.buildings[hall.tile]), 2);
  assert.equal(previewAction(game.state, hall).reason, "Already at level II.");
  assert.equal(settlementStage(game.state), "City");
  assert.equal(game.state.workPoints, township.workPoints - 4);
  assert.equal(workBudget(game.state), 10);
  assert.equal(buildingLocations(game.state, "masonry").reason, "Not enough stone.");
  game.gather(4);
  game.act(end);
  game.build("masonry", masonry);
  assert.equal(isStaffed(game.state, masonry), true);
  assert.equal(buildingStatus(game.state, masonry), "Idle in winter");
  assert.equal(forecastSeason(game.state).production.blocks, 0);
  game.gather(2);
  game.act(end);
  assert.deepEqual([game.state.year, game.state.season, game.state.workPoints, game.state.outcome], [3, "spring", 10, null]);
  assert.equal(completedWinters(game.state), 2);
  assert.deepEqual(forecastSeason(game.state).byBuilding[masonry], { production: { blocks: 2 }, consumption: { stone: 2, tools: 1 } });
  game.act(end);
  assert.equal(game.state.blocks, 2);
  assert.equal(game.state.report.stock.production.blocks, 2);
  assert.equal(game.state.report.stock.events.blocks, 0);
  assert.equal(game.state.report.stock.closing.blocks, 2);
  for (let season = 0; season < 8; season++) game.act(end);
  assert.equal(settlementStage(game.state), "City");
  assert.ok(game.state.winterShortages > 0);
  assert.ok(game.state.year > 3);
});

test("Masonry obeys worker availability, emergency tool priority, and hex order", () => {
  const game = establishTownship();
  game.act(hall);
  game.gather(4);
  game.act(end);
  game.build("masonry", masonry);
  game.gather(2);
  game.act(end);
  const spring = game.state;
  const extraMasonry = 36;
  const crowded = {
    ...spring,
    food: 0,
    stone: 5,
    tools: 0,
    buildings: { ...spring.buildings, [extraMasonry]: { type: "masonry", sown: false } },
    assignments: { ...spring.assignments, [12]: true, [extraMasonry]: true },
  };
  const before = forecastSeason(crowded);
  assert.equal(before.byBuilding[12].consumption.tools, 1);
  assert.equal(before.production.blocks, 0);
  assert.match(buildingStatus(crowded, masonry, before), /Awaiting/);
  const assignments = { ...crowded.assignments };
  delete assignments[masonry];
  const moved = performAction({ ...crowded, assignments }, {
    type: "move-worker", from: 12, to: masonry,
  });
  assert.equal(isStaffed(moved, 12), false);
  assert.deepEqual(forecastSeason(moved).byBuilding[masonry], { production: { blocks: 2 }, consumption: { stone: 2, tools: 1 } });
  assert.equal(forecastSeason(moved).byBuilding[extraMasonry], undefined);
});

test("explicit v3 staffing and the two-winter ending survive migration", () => {
  const game = actions({ ...createInitialGameState(42), valley: generateValley(42, 1) });
  game.build("field", 13);
  game.build("field", 44);
  game.staff(44, false);
  game.act(end);
  const original = game.state;
  const legacy = JSON.parse(serializeGame(original));
  legacy.version = 3;
  delete legacy.progress.mode;
  delete legacy.progress.blocks;
  for (const ledgerLine of Object.values(legacy.progress.report.stock)) delete ledgerLine.blocks;
  const restored = deserializeGame(JSON.stringify(legacy));
  assert.equal(restored.mode, "scenario");
  assert.equal(restored.blocks, 0);
  for (const ledgerLine of Object.values(restored.report.stock)) assert.equal(ledgerLine.blocks, 0);
  assert.deepEqual(restored.assignments, legacy.progress.assignments);
  assert.deepEqual(restored, original);
  let final = restored;
  for (let season = 0; season < 7; season++) final = performAction(final, end);
  assert.equal(final.year, 2);
  assert.equal(final.season, "winter");
  assert.equal(completedWinters(final), 2);
  assert.ok(final.outcome);
  assert.deepEqual(deserializeGame(serializeGame(final)), final);
});

test("save validation rejects forged levels and mode and keeps maximum stocks representable", () => {
  const seed = createInitialGameState(42, "open-ended");
  const original = JSON.parse(serializeGame(seed));
  for (const tamper of [
    progress => { progress.mode = "other"; },
    progress => { progress.blocks = -1; },
    progress => { progress.buildings[house.tile].level = 2; },
    progress => { progress.buildings[house.tile].level = 3; },
  ]) {
    const invalid = structuredClone(original);
    tamper(invalid.progress);
    assert.throws(() => deserializeGame(JSON.stringify(invalid)), /not a supported/);
  }
  const max = Number.MAX_SAFE_INTEGER;
  const nearCapacity = { ...seed, food: max, wood: max - 1, tools: max, stone: max, blocks: max };
  const gather = { type: "gather", tile: 6 };
  assert.equal(previewAction(nearCapacity, gather).effect, "Gain 1 wood.");
  const full = performAction(nearCapacity, gather);
  assert.equal(performAction(full, gather), full);
  const summer = performAction(full, end);
  assert.deepEqual(deserializeGame(serializeGame(summer)), summer);
  const finalRepresentableWinter = { ...summer, year: max, season: "winter", winterShortages: max - 1, food: 0, wood: 0 };
  const cappedSpring = performAction(finalRepresentableWinter, end);
  assert.equal(cappedSpring.year, max);
  assert.equal(cappedSpring.outcome, null);
  assert.deepEqual(deserializeGame(serializeGame(cappedSpring)), cappedSpring);
});
