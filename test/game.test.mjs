import assert from "node:assert/strict";
import { test } from "node:test";
import { RESOURCE_KEYS, buildingStatus, createInitialGameState, isBridgeLanding, isStaffed, performAction, previewAction, requiresBridge, settlementStage, workBudget } from "../src/game.ts";
import { EVENTS } from "../src/events.ts";
import { MAP_VERSION, borders, bridgeBanks, buildable, findStart, generateValley, neighbors, riverBank } from "../src/map.ts";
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
    assert.ok(tiles.every(tile => !Object.hasOwn(tile, "road")));
    assert.ok(river.some(id => {
      const banks = bridgeBanks(tiles, id);
      return banks && !banks.includes(start) && Math.abs(tiles[id].r - tiles[start].r) <= 2;
    }));
  }
});

test("the starting-area fallback repairs a valley with no available land", () => {
  const { tiles } = generateValley(7);
  const river = [];
  for (const [id, tile] of tiles.entries()) {
    if (tile.terrain === "river") river.push(id);
    else tile.terrain = "mountain";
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

test("a bridge opens east-bank construction and keeps both landings clear", () => {
  const state = createInitialGameState(42, "open-ended");
  const { tiles } = state.valley;
  const eastMeadow = 16;
  const crossing = 14;
  const [westLanding, eastLanding] = bridgeBanks(tiles, crossing);
  assert.equal(riverBank(tiles, state.valley.start), "west");
  assert.equal(riverBank(tiles, eastMeadow), "east");
  assert.equal(requiresBridge(state, eastMeadow), true);

  const buildEast = { type: "build", building: "house", tile: eastMeadow };
  assert.equal(previewAction(state, buildEast).reason, "Build a bridge to reach the east bank.");
  assert.equal(performAction(state, buildEast), state);
  assert.ok(!buildingLocations(state, "house").ids.includes(eastMeadow));
  assert.ok(buildingLocations(state, "bridge").ids.includes(crossing));
  assert.match(buildingLocations(state, "bridge", westLanding).reason, /Choose a river hex/);
  const crowded = build(state, westLanding, "house");
  assert.equal(buildingLocations(crowded, "bridge", crossing).reason, "Both bridge landings need to be clear.");

  const bridged = build(state, crossing, "bridge");
  assert.equal(bridged.planks, state.planks - 4);
  assert.equal(bridged.workPoints, state.workPoints - 3);
  assert.equal(isStaffed(bridged, crossing), false);
  assert.ok(!buildingLocations(bridged, "bridge").ids.includes(crossing));
  assert.deepEqual(buildingLocations(bridged, "bridge", 45).ids, [45]);
  for (const landing of [westLanding, eastLanding]) {
    assert.equal(isBridgeLanding(bridged, landing), true);
    assert.equal(buildingLocations(bridged, "house", landing).reason, "Keep this bridge landing clear.");
  }
  assert.equal(requiresBridge(bridged, eastMeadow), false);
  assert.ok(buildingLocations(bridged, "house").ids.includes(eastMeadow));
  const expanded = build(bridged, eastMeadow, "house");
  const saved = serializeGame(expanded);
  assert.equal(JSON.parse(saved).mapVersion, MAP_VERSION);
  assert.deepEqual(deserializeGame(saved), expanded);

  const blockedLanding = JSON.parse(saved);
  blockedLanding.progress.buildings[eastLanding] = { type: "house", sown: false };
  assert.throws(() => deserializeGame(JSON.stringify(blockedLanding)), /not a supported/);
  delete blockedLanding.progress.buildings[eastLanding];
  delete blockedLanding.progress.buildings[crossing];
  assert.throws(() => deserializeGame(JSON.stringify(blockedLanding)), /not a supported/);
});

test("old valleys preserve terrain and existing east-bank buildings when roads disappear", () => {
  const fresh = createInitialGameState(42, "open-ended");
  const legacy = JSON.parse(serializeGame(fresh));
  legacy.mapVersion = 1;
  legacy.progress.buildings[16] = { type: "field", sown: true };
  legacy.progress.assignments[16] = true;
  const imported = deserializeGame(JSON.stringify(legacy));
  assert.equal(imported.valley.start, fresh.valley.start);
  assert.equal(fresh.valley.tiles[456].terrain, "forest");
  assert.equal(imported.valley.tiles[456].terrain, "meadow");
  assert.ok(imported.valley.tiles.every(tile => !Object.hasOwn(tile, "road")));
  assert.deepEqual(imported.buildings[16], { type: "field", sown: true });
  assert.equal(isStaffed(imported, 16), true);
  assert.equal(requiresBridge(imported, 17), true);
  assert.equal(buildingLocations(imported, "field", 17).reason, "Build a bridge to reach the east bank.");

  const bridged = build(imported, 14, "bridge");
  const saved = serializeGame(bridged);
  assert.equal(JSON.parse(saved).mapVersion, 1);
  assert.deepEqual(deserializeGame(saved), bridged);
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

test("an autumn granary protects a scaled harvest and saved reports retain their recorded loss", () => {
  let state = createInitialGameState(42);
  const riverside = buildingLocations(state, "field").ids.filter(id => borders(state.valley.tiles, id, "river"));
  state = end(build(build(state, riverside[0], "field"), riverside[1], "field"));
  const granary = buildingLocations(state, "granary").ids[0];
  const unprotected = end(end(state));
  const protectedHarvest = end(end(build(state, granary, "granary")));
  assert.equal(unprotected.report.harvest, 20);
  assert.equal(protectedHarvest.report.harvest, 20);
  assert.equal(unprotected.report.storageLoss, 3);
  assert.equal(unprotected.report.stock.consumption.food, unprotected.report.foodUsed + 3);
  assert.equal(protectedHarvest.report.storageLoss, 0);
  assert.deepEqual(deserializeGame(serializeGame(unprotected)), unprotected);

  const previous = JSON.parse(serializeGame(unprotected));
  previous.version = 2;
  delete previous.progress.assignments;
  previous.progress.report.storageLoss = 1;
  previous.progress.report.stock.consumption.food -= 2;
  previous.progress.report.stock.closing.food += 2;
  previous.progress.food += 2;
  assert.equal(deserializeGame(JSON.stringify(previous)).report.storageLoss, 1);
  previous.version = 1;
  delete previous.progress.stone;
  delete previous.progress.tools;
  delete previous.progress.report.stock;
  const migrated = deserializeGame(JSON.stringify(previous));
  assert.equal(migrated.report.storageLoss, 1);
  assert.equal(migrated.report.stock, null);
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
      assert.equal(answered.workPoints, next.workPoints - 1);
      assert.equal(answered.events.find(event => event.id === pending[0].id).responded, true);
      assert.deepEqual(answered.report.stock, next.report.stock);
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

test("construction unlocks and costs explain what a settlement needs next", () => {
  const homestead = createInitialGameState(42);
  const occupied = { ...homestead, households: 2 };
  const quarry = buildingLocations(occupied, "quarry").ids[0];
  assert.equal(settlementStage(homestead), "Homestead");
  assert.equal(buildingLocations(homestead, "quarry").reason, "Requires 2 households.");
  assert.equal(performAction(homestead, { type: "build", building: "quarry", tile: quarry }), homestead);
  assert.equal(settlementStage(occupied), "Village");
  assert.equal(buildingLocations(occupied, "workshop").reason, "Build a Quarry first.");
  assert.ok(buildingLocations(occupied, "quarry").ids.every(id =>
    borders(occupied.valley.tiles, id, "hill") || borders(occupied.valley.tiles, id, "mountain")));
  const withQuarry = build(occupied, quarry, "quarry");
  assert.equal(buildingLocations(withQuarry, "workshop").reason, "Not enough stone.");
  assert.equal(buildingLocations({ ...withQuarry, stone: 3 }, "watermill").reason, "No empty meadow borders both the river and a field.");
  assert.equal(buildingLocations(withQuarry, "market").reason, "Build a Workshop first.");
  assert.equal(buildingLocations(withQuarry, "townHall").reason, "Requires 3 households.");
});

test("watermill bonuses affect the field preview and harvest at most once per field", () => {
  const state = { ...createInitialGameState(42), households: 2 };
  const { tiles } = state.valley;
  const millSites = field => neighbors(tiles, field).filter(id => id !== state.valley.start && buildable(tiles[id]) && borders(tiles, id, "river"));
  const field = buildingLocations(state, "field").ids.find(id => millSites(id).length >= 2);
  const [first, second] = millSites(field);
  state.buildings[first] = state.buildings[second] = { type: "watermill", sown: false };
  state.assignments = { [first]: true, [second]: true };
  const expected = borders(tiles, field, "river") ? 12 : 10;
  assert.equal(previewAction(state, { type: "build", building: "field", tile: field }).effect, `Yields ${expected} food this autumn.`);
  const winter = end(end(end(build(state, field, "field"))));
  assert.equal(winter.report.harvest, expected);
  assert.equal(winter.report.stock.production.food, expected);
});

test("watermill placement shows the marginal harvest and separates sown and future fields", () => {
  const state = createInitialGameState(42);
  const [singleSite, doubleSite] = [13, 44];
  const [sharedField, extraField] = [12, 77];
  const autumn = {
    ...state, season: "autumn", households: 2, stone: 4, assignments: { [sharedField]: true, [extraField]: true }, buildings: {
      ...state.buildings,
      2: { type: "quarry", sown: false },
      [sharedField]: { type: "field", sown: true },
      [extraField]: { type: "field", sown: true },
    },
  };
  const preview = (current, tile) => {
    const action = previewAction(current, { tile, type: "build", building: "watermill" });
    assert.equal(action.reason, undefined);
    return action.effect;
  };
  assert.equal(preview(autumn, singleSite), "Adds 2 food to this autumn's harvest.");
  assert.equal(preview(autumn, doubleSite), "Adds 4 food to this autumn's harvest.");
  const enhanced = build(autumn, doubleSite, "watermill");
  assert.equal(preview(enhanced, singleSite), "All adjacent fields already receive the mill bonus.");
  assert.equal(buildingStatus(enhanced, doubleSite), "2 sown fields ready for the mill bonus");
  assert.equal(end(enhanced).report.harvest, end(autumn).report.harvest + 4);
  assert.equal(build(enhanced, singleSite, "watermill").report.harvest, end(enhanced).report.harvest);

  const mixed = { ...autumn, buildings: { ...autumn.buildings, [extraField]: { type: "field", sown: false } } };
  assert.equal(preview(mixed, doubleSite), "Adds 2 food to this autumn's harvest. After the next spring sowing, it adds 4 food at harvest.");
});

test("production prioritizes workshops by hex, trades when short, and pauses quarrying and tools in winter", () => {
  const start = createInitialGameState(42);
  const [quarry, first, second, market, house] = buildingLocations(start, "field").ids;
  const state = {
    ...start, food: 0, wood: 1, season: "summer", households: 2,
    assignments: { [quarry]: true, [first]: true, [second]: true, [market]: true }, buildings: {
      ...start.buildings,
      [house]: { type: "house", sown: false },
      [quarry]: { type: "quarry", sown: false },
      [first]: { type: "workshop", sown: false },
      [second]: { type: "workshop", sown: false },
      [market]: { type: "market", sown: false },
    },
  };
  assert.equal(buildingStatus(state, first), "Ready to make 1 tool");
  assert.equal(buildingStatus(state, second), "Awaiting wood or stone");
  assert.equal(buildingStatus(state, market), "Ready to trade 1 tool for 4 food");
  const next = end(state);
  const stock = next.report.stock;
  assert.deepEqual(stock.opening, { food: 0, grain: 0, wood: 1, logs: 0, planks: 0, stone: 0, tools: 0, blocks: 0 });
  assert.deepEqual(stock.production, { food: 4, grain: 0, wood: 0, logs: 0, planks: 0, stone: 2, tools: 1, blocks: 0 });
  assert.deepEqual(stock.consumption, { food: 2, grain: 0, wood: 1, logs: 0, planks: 0, stone: 1, tools: 1, blocks: 0 });
  for (const key of RESOURCE_KEYS) {
    assert.equal(stock.closing[key], next[key]);
    assert.equal(stock.closing[key], stock.opening[key] + stock.production[key] - stock.consumption[key] + stock.events[key]);
  }
  assert.equal(state.food, 0);
  const winter = { ...state, season: "winter", wood: 6, stone: 2, tools: 1 };
  assert.equal(buildingStatus(winter, quarry), "Idle in winter");
  assert.equal(buildingStatus(winter, first), "Idle in winter");
  const thaw = end(winter).report.stock;
  assert.deepEqual(thaw.production, { food: 4, grain: 0, wood: 0, logs: 0, planks: 0, stone: 0, tools: 0, blocks: 0 });
  assert.deepEqual(thaw.consumption, { food: 4, grain: 0, wood: 4, logs: 0, planks: 0, stone: 0, tools: 1, blocks: 0 });
  const stocked = { ...state, food: 8 };
  assert.equal(buildingStatus(stocked, market), "Food reserve is sufficient");
  assert.equal(end(stocked).report.stock.consumption.tools, 0);
});

test("a settlement can establish a township and survive the two winters on seed 42", () => {
  let state = createInitialGameState(42);
  const { tiles } = state.valley;
  const forest = tiles.findIndex(tile => tile.terrain === "forest");
  const riverSite = buildingLocations(state, "field").ids.find(id => borders(tiles, id, "river")
    && neighbors(tiles, id).some(neighbor => buildingLocations(state, "field", neighbor).ids.length));
  const adjacentField = neighbors(tiles, riverSite).find(id => buildingLocations(state, "field", id).ids.length);
  const construct = (name, site) => {
    const tile = site ?? buildingLocations(state, name).ids.find(id => id !== riverSite && id !== adjacentField);
    state = build(state, tile, name);
    assert.deepEqual(deserializeGame(serializeGame(state)), state);
    return tile;
  };
  const gather = count => {
    for (let index = 0; index < count; index++) state = performAction(state, { type: "gather", tile: forest });
  };

  construct("field", adjacentField);
  construct("field");
  construct("house");
  assert.equal(state.workPoints, 7);
  construct("quarry");
  construct("house");
  gather(3);
  assert.equal(state.workPoints, 8);
  construct("workshop");
  gather(2);
  state = end(state);
  assert.equal(state.workPoints, 7);
  construct("market");
  assert.match(buildingLocations(state, "market").reason, /already/);
  gather(2);
  state = end(state);
  const spareQuarry = construct("quarry");
  gather(2);
  state = end(state);
  const mill = construct("watermill", riverSite);
  assert.equal(isStaffed(state, mill), false);
  state = performAction(state, { type: "staff", tile: spareQuarry, assigned: false });
  state = performAction(state, { type: "staff", tile: mill, assigned: true });
  assert.equal(isStaffed(state, mill), true);
  gather(1);
  state = end(state);
  construct("townHall");
  assert.match(buildingLocations(state, "townHall").reason, /already/);
  assert.equal(settlementStage(state), "Township");
  assert.equal(state.workPoints, 4);
  assert.equal(workBudget(state), 9);
  gather(2);
  state = end(state);
  assert.equal(state.workPoints, 8);
  gather(1);
  state = end(state);
  assert.equal(state.outcome, "success");
  assert.equal(state.winterShortages, 0);
  assert.deepEqual(state.report.stock.closing, { food: 18, grain: 0, wood: 11, logs: 0, planks: 0, stone: 1, tools: 1, blocks: 0 });
  assert.deepEqual(deserializeGame(serializeGame(state)), state);
});

test("v1 winter saves keep their six current points and gain a ledger on the next transition", () => {
  const winter = end(end(end(createInitialGameState(42))));
  assert.equal(winter.workPoints, 5);
  const old = JSON.parse(serializeGame(winter));
  old.version = 1;
  old.progress.workPoints = 6;
  delete old.progress.stone;
  delete old.progress.tools;
  delete old.progress.assignments;
  delete old.progress.report.stock;
  const restored = deserializeGame(JSON.stringify(old));
  assert.equal(restored.workPoints, 6);
  assert.equal(restored.season, "winter");
  assert.equal(restored.stone, 0);
  assert.equal(restored.tools, 0);
  assert.deepEqual(restored.events, winter.events);
  assert.equal(restored.report.stock, null);
  assert.deepEqual(deserializeGame(serializeGame(restored)), restored);
  assert.ok(end(restored).report.stock);
});

test("a save rejects an inconsistent resource ledger and missing v2 stock", () => {
  const state = end(createInitialGameState(42));
  const encoded = JSON.parse(serializeGame(state));
  encoded.progress.report.stock.closing.food += 1;
  assert.throws(() => deserializeGame(JSON.stringify(encoded)), /not a supported/);
  encoded.progress.report.stock.events.food += 1;
  assert.throws(() => deserializeGame(JSON.stringify(encoded)), /not a supported/);
  const incomplete = JSON.parse(serializeGame(state));
  delete incomplete.progress.stone;
  assert.throws(() => deserializeGame(JSON.stringify(incomplete)), /not a supported/);
});
