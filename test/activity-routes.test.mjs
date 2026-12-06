import assert from "node:assert/strict";
import { test } from "node:test";
import { AnimationMixer, Group, Mesh } from "three";
import { activityRoutes } from "../src/activity-routes.ts";
import { createInitialGameState } from "../src/game.ts";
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
      road: id === indexAt(6, 11),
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

test("residents use open land and roads to visit buildings without crossing the river", () => {
  const { state, well } = localSettlement();
  const routes = activityRoutes(state);
  assert.deepEqual(routes.map(route => route.role), ["resident", "farmer", "hauler", "worker"]);
  const road = worldPosition(state.valley.tiles[indexAt(6, 11)]);
  assert.ok(routes[0].points.some(([x, z]) => x === road[0] && z === road[1]));
  const [wellX, wellZ] = worldPosition(state.valley.tiles[well]);
  const [lastX, lastZ] = routes[0].points.at(-1);
  assert.ok(Math.hypot(lastX - wellX, lastZ - wellZ) < 1.3);
  assertWalkable(state, routes);
});

test("enclosed houses retain a front-yard walk outside the house footprint", () => {
  const state = createInitialGameState(42);
  const { start, tiles } = state.valley;
  for (const id of neighbors(tiles, start)) {
    tiles[id].terrain = "forest";
    tiles[id].road = false;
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
