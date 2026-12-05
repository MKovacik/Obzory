import assert from "node:assert/strict";
import { test } from "node:test";
import { createInitialGameState, performAction, previewAction } from "../src/game.ts";
import { EVENTS } from "../src/events.ts";
import { borders, buildable, findStart, generateValley, neighbors } from "../src/map.ts";
import { deserializeGame, serializeGame } from "../src/save.ts";
import { buildingLocations } from "../src/placement.ts";

function end(state) {
  return performAction(state, { type: "end" });
}

function build(state, tile, building) {
  const action = { type: "build", tile, building };
  assert.equal(previewAction(state, action).reason, undefined);
  return performAction(state, action);
}

test("a new game starts in spring of year one with six work points and one household", () => {
  const { year, season, workPoints, households } = createInitialGameState();
  assert.deepEqual({ year, season, workPoints, households }, { year: 1, season: "spring", workPoints: 6, households: 1 });
});

test("seeded valleys reproduce a connected river and have playable starting land", () => {
  assert.deepEqual(generateValley(42), generateValley(42));
  assert.notDeepEqual(generateValley(42), generateValley(43));
  for (let seed = 0; seed < 100; seed++) {
    const { tiles, start } = generateValley(seed);
    assert.equal(tiles.length, 1024);
    for (const terrain of ["meadow", "forest", "hill", "mountain", "river"]) assert.ok(tiles.some(tile => tile.terrain === terrain));
    const river = tiles.flatMap((tile, index) => tile.terrain === "river" ? [index] : []);
    assert.equal(river.length, 32);
    for (let index = 1; index < river.length; index++) assert.ok(neighbors(tiles, river[index]).includes(river[index - 1]));
    assert.ok(buildable(tiles[start]));
    assert.ok(borders(tiles, start, "river"));
    assert.ok(borders(tiles, start, "forest"));
    assert.ok(neighbors(tiles, start).filter(id => buildable(tiles[id])).length >= 3);
    const road = tiles.flatMap((tile, index) => tile.road ? [index] : []);
    for (let index = 1; index < road.length; index++) assert.ok(neighbors(tiles, road[index]).includes(road[index - 1]));
  }
});

test("the starting-area fallback repairs a valley with no available land", () => {
  const { tiles } = generateValley(7);
  const river = [];
  for (const [id, tile] of tiles.entries()) {
    if (tile.terrain === "river") river.push(id);
    else Object.assign(tile, { terrain: "mountain", road: false });
  }
  const start = findStart(tiles, river);
  assert.ok(buildable(tiles[start]));
  assert.ok(borders(tiles, start, "forest"));
  assert.ok(neighbors(tiles, start).filter(id => buildable(tiles[id])).length >= 3);
});

test("illegal actions preserve state and the last work point advances exactly once", () => {
  const state = createInitialGameState(42);
  assert.equal(performAction(state, { type: "build", tile: state.valley.start, building: "house" }), state);
  const forest = neighbors(state.valley.tiles, state.valley.start).find(id => state.valley.tiles[id].terrain === "forest");
  let next = state;
  for (let index = 0; index < 6; index++) {
    next = performAction(next, { type: "gather", tile: forest });
  }
  assert.equal(next.season, "summer");
  assert.equal(next.report.season, "spring");
  assert.equal(next.workPoints, 6);
  assert.equal(next.report.foodUsed, 1);
});

test("construction highlights agree with placement rules and clear when a tile becomes occupied", () => {
  const state = createInitialGameState(42);
  const field = buildingLocations(state, "field");
  assert.ok(field.ids.length > 0);
  assert.ok(!field.ids.includes(state.valley.start));
  const next = build(state, field.ids[0], "field");
  assert.ok(!buildingLocations(next, "field").ids.includes(field.ids[0]));
  const logging = buildingLocations(state, "logging");
  assert.ok(logging.ids.length > 0);
  assert.ok(logging.ids.every(id => borders(state.valley.tiles, id, "forest")));
});

test("the build catalogue explains why an unaffordable structure is unavailable", () => {
  const state = createInitialGameState(43);
  assert.deepEqual(buildingLocations({ ...state, wood: 0 }, "granary"), { ids: [], reason: "Not enough wood." });
  assert.deepEqual(buildingLocations({ ...state, workPoints: 1 }, "field"), { ids: [], reason: "Not enough work points." });
});

test("the selected hex catalogue validates the chosen site without looking for alternatives", () => {
  const state = createInitialGameState(42);
  const openMeadow = buildingLocations(state, "field").ids.find(id => !borders(state.valley.tiles, id, "forest"));
  assert.deepEqual(buildingLocations(state, "field", openMeadow), { ids: [openMeadow] });
  assert.ok(buildingLocations(state, "logging").ids.length > 0);
  assert.deepEqual(buildingLocations(state, "logging", openMeadow), { ids: [], reason: "A logging site needs an adjacent forest." });
  assert.deepEqual(buildingLocations(state, "field", state.valley.start), { ids: [], reason: "Choose an empty meadow tile." });
  assert.deepEqual(buildingLocations({ ...state, wood: 0 }, "house", openMeadow), { ids: [], reason: "Not enough wood." });
});

test("field placement previews the harvest for the selected hex and sowing season", () => {
  const spring = createInitialGameState(42);
  const summer = end(spring);
  const fields = buildingLocations(spring, "field");
  const places = [[true, 10], [false, 8]];
  for (const [riverside, yieldAmount] of places) {
    const tile = fields.ids.find(id => borders(spring.valley.tiles, id, "river") === riverside);
    const action = { type: "build", building: "field", tile };
    assert.equal(previewAction(spring, action).effect, `Yields ${yieldAmount} food this autumn.`);
    assert.equal(previewAction(summer, action).effect, `Yields ${yieldAmount} food in autumn after the next spring sowing.`);
    assert.equal(end(end(end(performAction(spring, action)))).report.harvest, yieldAmount);
    assert.equal(end(end(performAction(summer, action))).report.harvest, 0);
  }
});

test("an autumn harvest adds food before consumption and a granary prevents storage loss", () => {
  let state = createInitialGameState(42);
  const land = neighbors(state.valley.tiles, state.valley.start).filter(id => buildable(state.valley.tiles[id]));
  state = build(state, land[0], "field");
  state = build(state, land[1], "granary");
  state = end(end(state));
  assert.equal(state.season, "autumn");
  const priorFood = state.food;
  state = end(state);
  assert.ok(state.report.harvest >= 8);
  assert.equal(state.report.storageLoss, 0);
  assert.equal(state.report.foodUsed, 1);
  assert.equal(state.food, priorFood + state.report.harvest - 1 + state.events.reduce((sum, event) => sum + event.food, 0));
});

test("every transition draws three favorable and three adverse events with stable saves", () => {
  for (let seed = 0; seed < 30; seed++) {
    let state = createInitialGameState(seed);
    for (let turn = 0; turn < 7; turn++) {
      const next = end(state);
      assert.deepEqual(next, end(deserializeGame(serializeGame(state))));
      const cards = next.events.map(item => EVENTS.find(card => card.id === item.id));
      assert.equal(new Set(cards).size, 6);
      assert.equal(cards.filter(card => card.favorable).length, 3);
      assert.ok(cards.filter(card => card.severe).length <= 1);
      const pending = next.events.filter(event => event.pending);
      assert.ok(pending.length >= 1 && pending.length <= 2);
      assert.deepEqual(deserializeGame(serializeGame(next)), next);
      const answered = performAction(next, { type: "respond", id: pending[0].id });
      assert.equal(answered.workPoints, 5);
      assert.equal(answered.events.find(event => event.id === pending[0].id).responded, true);
      assert.deepEqual(deserializeGame(serializeGame(answered)), answered);
      state = answered;
    }
  }
});

test("a planned settlement succeeds after two winters on seed 42", () => {
  let state = createInitialGameState(42);
  const land = neighbors(state.valley.tiles, state.valley.start).filter(id => buildable(state.valley.tiles[id]));
  state = build(state, land[0], "field");
  state = build(state, land[1], "field");
  state = build(state, land[2], "house");
  assert.equal(state.season, "summer");
  const forest = neighbors(state.valley.tiles, state.valley.start).find(id => state.valley.tiles[id].terrain === "forest");
  while (!state.outcome) {
    if (state.wood < 14) state = performAction(state, { type: "gather", tile: forest });
    else state = end(state);
  }
  assert.equal(state.outcome, "success");
  assert.equal(state.winterShortages, 0);
  assert.deepEqual(deserializeGame(serializeGame(state)), state);
});

test("a neglected settlement on seed 43 finishes with a supply shortage", () => {
  let state = createInitialGameState(43);
  const land = neighbors(state.valley.tiles, state.valley.start).find(id => buildable(state.valley.tiles[id]));
  state = build(state, land, "house");
  for (let turn = 0; turn < 8; turn++) state = end(state);
  assert.equal(state.outcome, "shortage");
  assert.ok(state.winterShortages > 0);
  assert.equal(state.report.season, "winter");
  assert.equal(performAction(state, { type: "end" }), state);
});

test("malformed and unsupported saves are rejected", () => {
  assert.throws(() => deserializeGame("not JSON"), /not a supported/);
  const saved = JSON.parse(serializeGame(createInitialGameState()));
  assert.throws(() => deserializeGame(JSON.stringify({ ...saved, version: 999 })), /not a supported/);
  saved.progress.buildings[-1] = { type: "house", sown: false };
  assert.throws(() => deserializeGame(JSON.stringify(saved)), /not a supported/);
});
