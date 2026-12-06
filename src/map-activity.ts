import { CircleGeometry, Group, Mesh, MeshBasicMaterial, type AnimationMixer, type Object3D } from "three";
import { activityRoutes, type ActivityCargo, type ActivityRole, type ActivityRoute } from "./activity-routes.ts";
import type { GameState } from "./game.ts";

type ActorModel = { object: Group; mixer: AnimationMixer };
type ActorAppearance = ActorModel & { loads: { cargo: ActivityCargo; object: Object3D }[] };
type Actor = ActorAppearance & {
  cargo: ActivityRoute["cargo"];
  points: ActivityRoute["points"];
  distances: number[];
  runLength: number;
  walkTime: number;
  elapsed: number;
};

const PAUSE = .65;
const GROUND_HEIGHT = .022;
const SPEED = { resident: .63, farmer: .48, worker: .53, hauler: .5 };

function sameRoute(a: ActivityRoute, b: ActivityRoute): boolean {
  return a.role === b.role && a.cargo === b.cargo && a.points.length === b.points.length
    && a.points.every(([x, z, y], index) => x === b.points[index][0] && z === b.points[index][1] && y === b.points[index][2]);
}

export function createMapActivity(create: (role: ActivityRole) => ActorModel, wheelbarrow: Mesh, cargoModels: Partial<Record<ActivityCargo, Mesh>> = {}) {
  const group = new Group();
  const actors: Actor[] = [];
  const shadowGeometry = new CircleGeometry(.13, 10).rotateX(-Math.PI / 2);
  const shadowMaterial = new MeshBasicMaterial({ color: 0x26301f, opacity: .31, transparent: true, depthWrite: false });
  const models = new Map<ActivityRole, ActorAppearance[]>();
  let previousRoutes: ActivityRoute[] = [];

  function modelFor(role: ActivityRole, index: number): ActorAppearance {
    const pool = models.get(role) ?? [];
    if (pool[index]) return pool[index];
    const model: ActorAppearance = { ...create(role), loads: [] };
    const shadow = new Mesh(shadowGeometry, shadowMaterial);
    shadow.position.y = .012;
    model.object.add(shadow);
    if (role === "hauler") {
      const cart = wheelbarrow.clone();
      cart.position.z = .39;
      if (cargoModels.logs) {
        const load = cargoModels.logs.clone();
        load.scale.setScalar(.32);
        load.rotation.y = Math.PI / 2;
        load.position.set(0, .11, .047);
        cart.add(load);
        model.loads.push({ cargo: "logs", object: load });
      }
      if (cargoModels.grain) {
        const sacks = new Group();
        for (const x of [-.043, .048]) {
          const sack = cargoModels.grain.clone();
          sack.position.set(x, .115, x < 0 ? .035 : .09);
          sack.rotation.y = x < 0 ? -.32 : .26;
          sacks.add(sack);
        }
        cart.add(sacks);
        model.loads.push({ cargo: "grain", object: sacks });
      }
      model.object.add(cart);
    }
    pool.push(model);
    models.set(role, pool);
    return model;
  }

  function position(actor: Actor, seconds: number): void {
    const oneWay = actor.walkTime + PAUSE;
    const phase = actor.elapsed % (2 * oneWay);
    const outbound = phase < oneWay;
    const time = Math.min(outbound ? phase : phase - oneWay, actor.walkTime);
    for (const { cargo, object } of actor.loads) object.visible = actor.cargo === cargo && outbound && time < actor.walkTime;
    const distance = actor.runLength * (outbound ? time : actor.walkTime - time) / actor.walkTime;
    const end = actor.distances.findIndex(cumulative => cumulative >= distance);
    const index = end >= 1 ? end : end === -1 ? actor.points.length - 1 : 1;
    const start = actor.distances[index - 1];
    const ratio = (distance - start) / (actor.distances[index] - start);
    const [x, z, y = GROUND_HEIGHT] = actor.points[index - 1];
    const [toX, toZ, toY = GROUND_HEIGHT] = actor.points[index];
    const dx = toX - x;
    const dz = toZ - z;
    const heading = Math.atan2(dx, dz) + (outbound ? 0 : Math.PI);
    const angle = heading - actor.object.rotation.y;
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
    actor.object.rotation.y += turn * (seconds ? Math.min(1, seconds * 10) : 1);
    actor.object.position.set(x + dx * ratio, y + (toY - y) * ratio, z + dz * ratio);
    if (time < actor.walkTime) actor.mixer.update(seconds);
  }

  function show(state: GameState): void {
    const routes = activityRoutes(state);
    if (routes.length === previousRoutes.length && routes.every((route, index) => sameRoute(route, previousRoutes[index]))) return;
    previousRoutes = routes;
    group.clear();
    actors.length = 0;
    const used: Record<ActivityRole, number> = { resident: 0, farmer: 0, worker: 0, hauler: 0 };
    for (const { role, points: path, cargo } of routes) {
      const points = path.filter((point, index) => !index || point[0] !== path[index - 1][0] || point[1] !== path[index - 1][1]);
      const distances = [0];
      let runLength = 0;
      for (let index = 1; index < points.length; index++) {
        runLength += Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]);
        distances.push(runLength);
      }
      if (runLength < .05) continue;
      const model = modelFor(role, used[role]++);
      const actor: Actor = { ...model, cargo, points, distances, runLength, walkTime: runLength / SPEED[role], elapsed: actors.length * 1.41 + .38 };
      actors.push(actor);
      position(actor, 0);
      group.add(actor.object);
    }
  }

  function tick(seconds: number): void {
    for (const actor of actors) {
      actor.elapsed += seconds;
      position(actor, seconds);
    }
  }

  return { group, show, tick };
}
