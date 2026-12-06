import assert from "node:assert/strict";
import { test } from "node:test";
import { AnimationMixer, Group, Mesh } from "three";
import { activityRoutes } from "../src/activity-routes.ts";
import { createInitialGameState, forecastSeason, grainStoreCapacity } from "../src/game.ts";
import { indexAt, neighbors, worldPosition } from "../src/map.ts";
import { createMapActivity } from "../src/map-activity.ts";

function localSettlement() {
  const state = createInitialGameState(42);
  const home = indexAt(5, 10);
  const well = indexAt(7, 10);
  const field = indexAt(5, 12);
  const workshop = indexAt(7, 12);
  const market = indexAt(9, 12);
  const crossing = indexAt(8, 12);
  const meadow = new Set([home, well, field, workshop, market, crossing,
    indexAt(5, 11), indexAt(6, 11), indexAt(7, 13), indexAt(9, 13)]);
  state.valley = {
    start: home,
    tiles: state.valley.tiles.map(({ q, r }, id) => ({
      q, r,
      terrain: id === indexAt(6, 10) ? "river" : meadow.has(id) ? "meadow" : "forest",
    })),
  };
  state.buildings = {
    [home]: { type: "house", sown: false },
    [well]: { type: "well", sown: false },
    [field]: { type: "field", sown: true },
    [workshop]: { type: "workshop", sown: false },
    [market]: { type: "market", sown: false },
  };
  state.households = 2;
  state.food = 3;
  state.stone = 1;
  state.assignments = { [field]: true, [workshop]: true, [market]: true };
  return { state, home, well, field, workshop, market, crossing };
}

function bridgeSettlement() {
  const state = createInitialGameState(42);
  const home = indexAt(3, 10);
  const west = indexAt(4, 10);
  const bridge = indexAt(5, 10);
  const east = indexAt(6, 10);
  const well = indexAt(7, 10);
  const land = new Set([home, west, east, well, indexAt(6, 9), indexAt(7, 9)]);
  const river = new Set([bridge, indexAt(5, 11)]);
  state.valley = {
    start: home,
    tiles: state.valley.tiles.map(({ q, r }, id) => ({ q, r,
      terrain: river.has(id) ? "river" : land.has(id) ? "meadow" : "forest",
    })),
  };
  state.valley.tiles[bridge].riverEdges = [4, 1];
  state.buildings = { [home]: { type: "house", sown: false }, [well]: { type: "well", sown: false } };
  return { state, home, west, bridge, east, well };
}

function timberSettlement() {
  const { state, home, west, bridge, east, well: site } = bridgeSettlement();
  const forest = indexAt(6, 11);
  for (const [id, tile] of state.valley.tiles.entries()) {
    if (![home, west, bridge, east, site, forest].includes(id)) tile.terrain = "hill";
  }
  state.mode = "open-ended";
  state.buildings[site] = { type: "logging", sown: false };
  state.assignments[site] = true;
  state.logs = 4;
  state.forestry.yards = { [home]: state.logs };
  return { state, home, forest, bridge, site };
}

function assertWalkable(state, routes) {
  const centers = state.valley.tiles.map(worldPosition);
  for (const { points } of routes) {
    assert.ok(points.length >= 2);
    for (let step = 1; step < points.length; step++) {
      const [x0, z0] = points[step - 1];
      const [x1, z1] = points[step];
      assert.ok(Math.hypot(x1 - x0, z1 - z0) > 0);
      for (let sample = 0; sample <= 10; sample++) {
        const x = x0 + (x1 - x0) * sample / 10;
        const z = z0 + (z1 - z0) * sample / 10;
        let closest = -1;
        let bestDistance = Infinity;
        for (const [id, [centerX, centerZ]] of centers.entries()) {
          const distance = (x - centerX) ** 2 + (z - centerZ) ** 2;
          if (distance < bestDistance) {
            closest = id;
            bestDistance = distance;
          }
        }
        if (state.buildings[closest]?.type === "bridge") {
          assert.equal(state.valley.tiles[closest].terrain, "river");
          assert.equal(z, centers[closest][1]);
          continue;
        }
        assert.equal(state.valley.tiles[closest].terrain, "meadow");
        assert.equal(state.buildings[closest], undefined);
      }
    }
  }
}

test("starting settlements have a nearby deterministic resident route", () => {
  for (let seed = 0; seed < 12; seed++) {
    const state = createInitialGameState(seed);
    const previous = structuredClone(state);
    const routes = activityRoutes(state);
    assert.deepEqual(routes.map(route => route.role), ["resident"]);
    assert.deepEqual(activityRoutes(state), routes);
    assertWalkable(state, routes);
    assert.deepEqual(state, previous);
    const [homeX, homeZ] = worldPosition(state.valley.tiles[state.valley.start]);
    assert.ok(routes[0].points.every(([x, z]) => Math.hypot(x - homeX, z - homeZ) <= 2.01));
  }
});

test("residents use open land to visit buildings without crossing the river", () => {
  const { state, well } = localSettlement();
  const routes = activityRoutes(state);
  assert.deepEqual(routes.map(route => route.role), ["resident", "farmer", "hauler", "worker"]);
  const approach = worldPosition(state.valley.tiles[indexAt(6, 11)]);
  assert.ok(routes[0].points.some(([x, z]) => x === approach[0] && z === approach[1]));
  const [wellX, wellZ] = worldPosition(state.valley.tiles[well]);
  const [lastX, lastZ] = routes[0].points.at(-1);
  assert.ok(Math.hypot(lastX - wellX, lastZ - wellZ) < 1.3);
  assertWalkable(state, routes);
});

test("a built bridge raises the crossing route and joins only its two open bridgeheads", () => {
  const { state, home, west, bridge, east, well } = bridgeSettlement();
  const [unconnected] = activityRoutes(state);
  const [x, z] = worldPosition(state.valley.tiles[bridge]);
  assert.ok(unconnected.points.every(([pointX]) => pointX < x - 1));
  assertWalkable(state, [unconnected]);

  state.buildings[bridge] = { type: "bridge", sown: false };
  const [connected] = activityRoutes(state);
  const elevated = connected.points.filter(point => point[2] !== undefined);
  assert.deepEqual(elevated[0], [x - 1.14, z, .022]);
  assert.deepEqual(elevated.at(-1), [x + 1.14, z, .022]);
  assert.ok(elevated.every(([, pointZ]) => pointZ === z));
  assert.ok(elevated.some(([pointX, , height]) => pointX === x && height === .220));
  assert.deepEqual(connected.points[1], worldPosition(state.valley.tiles[west]));
  assert.deepEqual(connected.points.at(-2), worldPosition(state.valley.tiles[east]));
  assertWalkable(state, [connected]);

  state.buildings[east] = { type: "granary", sown: false };
  assert.deepEqual(activityRoutes(state)[0], unconnected);
  delete state.buildings[east];

  state.valley.start = well;
  state.buildings[well] = { type: "house", sown: false };
  state.buildings[home] = { type: "well", sown: false };
  const [returning] = activityRoutes(state);
  assert.deepEqual(returning.points.filter(point => point[2] !== undefined), elevated.toReversed());
  assertWalkable(state, [returning]);
});

test("enclosed houses retain a front-yard walk outside the house footprint", () => {
  const state = createInitialGameState(42);
  const { start, tiles } = state.valley;
  for (const id of neighbors(tiles, start)) {
    tiles[id].terrain = "forest";
  }
  const [resident] = activityRoutes(state);
  assert.equal(resident.role, "resident");
  assert.equal(resident.points.length, 4);
  const [homeX, homeZ] = worldPosition(tiles[start]);
  for (const [x, z] of resident.points) {
    assert.ok(Math.hypot(x - homeX, z - homeZ) < 1);
    assert.ok(z - homeZ > .47);
  }
});

test("farmer activity follows assignments, sowing, and season", () => {
  const { state, field } = localSettlement();
  state.assignments = {};
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident"]);
  state.assignments[field] = true;
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident", "farmer"]);
  state.buildings[field].sown = false;
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident"]);
  state.buildings[field].sown = true;
  state.season = "winter";
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident"]);
});

test("industrial routes reflect seasonal production and keep disconnected workers on safe land", () => {
  const { state, field, market, workshop, crossing } = localSettlement();
  state.assignments = { [workshop]: true, [market]: true };
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident", "hauler", "worker"]);

  state.stone = 0;
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident"]);
  state.stone = 1;
  state.valley.tiles[crossing].terrain = "river";
  const separated = activityRoutes(state);
  assert.deepEqual(separated.map(route => route.role), ["resident", "worker", "worker"]);
  assertWalkable(state, separated);

  state.valley.tiles[crossing].terrain = "meadow";
  state.food = 11;
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident", "worker"]);

  state.season = "winter";
  state.food = 3;
  state.assignments[field] = true;
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident"]);
  state.tools = 1;
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident", "worker"]);
});

test("resource changes that leave routes intact preserve actors' progress", () => {
  const { state } = localSettlement();
  const activity = createMapActivity(() => {
    const object = new Group();
    return { object, mixer: new AnimationMixer(object) };
  }, new Mesh());
  activity.show(state);
  const resident = activity.group.children[0];
  const initialPosition = resident.position.toArray();
  activity.tick(1.3);
  const currentPosition = resident.position.toArray();
  assert.notDeepEqual(currentPosition, initialPosition);
  activity.show({ ...state, wood: state.wood + 3 });
  assert.deepEqual(resident.position.toArray(), currentPosition);
});

test("forestry workers haul logs using the forecast route and stop when the yard is full", () => {
  const { state, home, bridge } = timberSettlement();
  assert.ok(activityRoutes(state).every(route => route.role === "resident"));

  state.buildings[bridge] = { type: "bridge", sown: false };
  const route = activityRoutes(state).find(route => route.cargo === "logs");
  assert.ok(route);
  const [x, z] = worldPosition(state.valley.tiles[bridge]);
  assert.deepEqual(route.points.find(point => point[2] !== undefined), [x + 1.14, z, .022]);
  assertWalkable(state, [route]);

  const lumber = new Mesh();
  lumber.name = "Lumber";
  const activity = createMapActivity(() => {
    const object = new Group();
    return { object, mixer: new AnimationMixer(object) };
  }, new Mesh(), { logs: lumber });
  activity.show(state);
  const load = activity.group.getObjectByName("Lumber");
  assert.equal(load.visible, true);
  const length = route.points.slice(1).reduce((sum, [x, z], index) => {
    const [beforeX, beforeZ] = route.points[index];
    return sum + Math.hypot(x - beforeX, z - beforeZ);
  }, 0);
  activity.tick(length / .5 + 1);
  assert.equal(load.visible, false);

  state.logs = 8;
  state.forestry.yards[home] = state.logs;
  assert.ok(activityRoutes(state).every(route => route.role === "resident"));
});

test("a sawmill hauls from its supplying yard and replanting appears only for active work", () => {
  const { state, home, forest, bridge, site } = timberSettlement();
  state.buildings[bridge] = { type: "bridge", sown: false };
  state.buildings[site] = { type: "sawmill", sown: false };
  const [x, z] = worldPosition(state.valley.tiles[bridge]);
  const route = activityRoutes(state).find(route => route.cargo === "logs");
  assert.ok(route);
  assert.deepEqual(route.points.find(point => point[2] !== undefined), [x - 1.14, z, .022]);

  state.season = "winter";
  state.logs = 2;
  state.forestry.yards[home] = state.logs;
  assert.ok(activityRoutes(state).every(route => route.role === "resident"));

  state.season = "spring";
  state.buildings[site] = { type: "logging", sown: false };
  state.forestry.modes[site] = "replant";
  state.forestry.stands[forest] = 0;
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident", "worker"]);
  state.season = "winter";
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident"]);
});

test("harvest hauling follows delivered grain to the receiving storage", () => {
  const { state, home, bridge, well: field } = bridgeSettlement();
  state.mode = "open-ended";
  state.season = "autumn";
  state.grain = 0;
  state.grainStores = {};
  state.buildings[field] = { type: "field", sown: true };
  state.assignments[field] = true;
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident"]);

  state.buildings[bridge] = { type: "bridge", sown: false };
  assert.equal(forecastSeason(state).grain.deliveries[0].store, home);
  const crossing = activityRoutes(state).find(route => route.cargo === "grain");
  assert.ok(crossing);
  const [x, z] = worldPosition(state.valley.tiles[bridge]);
  assert.deepEqual(crossing.points.find(point => point[2] !== undefined), [x + 1.14, z, .022]);
  assertWalkable(state, [crossing]);

  state.grain = grainStoreCapacity(state, home);
  state.grainStores[home] = state.grain;
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident"]);

  const granary = indexAt(7, 9);
  state.buildings[granary] = { type: "granary", sown: false };
  assert.equal(forecastSeason(state).grain.deliveries[0].store, granary);
  const local = activityRoutes(state).find(route => route.cargo === "grain");
  assert.ok(local);
  assert.ok(local.points.every(point => point[2] === undefined));
  const [gx, gz] = worldPosition(state.valley.tiles[granary]);
  const [endX, endZ] = local.points.at(-1);
  assert.ok(Math.hypot(endX - gx, endZ - gz) < 1.2);
  delete state.assignments[field];
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident"]);
});

test("home delivery only appears for externally supplied grain cooked as meals", () => {
  const { state, home, bridge, well: otherHouse } = bridgeSettlement();
  state.mode = "open-ended";
  state.buildings[otherHouse] = { type: "house", sown: false };
  state.households = 2;
  state.food = 0;
  state.grain = 4;
  state.grainStores = { [home]: 4 };
  assert.equal(forecastSeason(state).grain.mealDeliveries[0].house, home);
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident", "resident"]);

  state.buildings[bridge] = { type: "bridge", sown: false };
  assert.ok(forecastSeason(state).grain.mealDeliveries.some(delivery => delivery.house === otherHouse && delivery.store === home));
  const [resident, delivery] = activityRoutes(state);
  const [x, z] = worldPosition(state.valley.tiles[bridge]);
  assert.equal(resident.role, "resident");
  assert.equal(delivery.cargo, "grain");
  assert.deepEqual(delivery.points.find(point => point[2] !== undefined), [x - 1.14, z, .022]);
  assertWalkable(state, [delivery]);

  state.food = 2;
  assert.deepEqual(activityRoutes(state).map(route => route.role), ["resident", "resident"]);
});
