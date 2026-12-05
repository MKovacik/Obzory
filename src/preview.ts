import {
  Color, DirectionalLight, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  Object3D, OrthographicCamera, Plane, Raycaster, RingGeometry, Scene, Vector2, Vector3, WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import atlas from "./assets/kaykit/hexagons_medieval.png?inline";
import type { GameState } from "./game.ts";
import { MAP_SIZE, worldPosition, type Tile } from "./map.ts";

const files = import.meta.glob<string>("./assets/kaykit/*.gltf", { query: "?raw", import: "default", eager: true });
const buildings = {
  house: "building_home_A_red", field: "building_grain", logging: "building_lumbermill_red",
  granary: "building_home_B_yellow", well: "building_well_red",
};

function ground(tile: Tile): [string, number] {
  if (tile.riverEdges) {
    const [a, b] = tile.riverEdges;
    const distance = (b - a + 6) % 6;
    if (distance === 3) return ["hex_river_A", -a * Math.PI / 3];
    // KayKit's bend connects the faces at 180 and 300 degrees.
    const first = distance === 2 ? a : b;
    return ["hex_river_B", -(first - 3) * Math.PI / 3];
  }
  if (tile.road) return ["hex_road_A", -Math.PI / 3];
  return [tile.terrain === "lake" ? "hex_water" : "hex_grass", 0];
}

export async function mountPreview(canvas: HTMLCanvasElement, select: (id: number) => void) {
  const context = canvas.getContext("webgl2", { antialias: true });
  if (!context) throw new Error("WebGL 2 is unavailable.");
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const loader = new GLTFLoader();
  const models = new Map<string, Mesh>();
  await Promise.all(Object.entries(files).map(async ([path, source]) => {
    const model = JSON.parse(source);
    model.images[0].uri = atlas;
    const asset = await loader.parseAsync(JSON.stringify(model), "");
    const mesh = asset.scene.children.find(child => child instanceof Mesh);
    if (!mesh) throw new Error(`KayKit model is missing its mesh: ${path}`);
    models.set(path.split("/").at(-1)!.replace(".gltf", ""), mesh);
  }));

  const scene = new Scene();
  const terrain = new Group();
  const settlement = new Group();
  const marker = new Mesh(new RingGeometry(0.94, 1.07, 6, 1, Math.PI / 6), new MeshBasicMaterial({ color: 0xffe6a1, depthTest: false }));
  marker.rotation.x = -Math.PI / 2;
  marker.renderOrder = 2;
  const placementOutline = new RingGeometry(0.86, 1.03, 6, 1, Math.PI / 6).rotateX(-Math.PI / 2);
  const candidates = new InstancedMesh(placementOutline, new MeshBasicMaterial({ color: 0x25462d }), MAP_SIZE ** 2);
  candidates.count = 0;
  candidates.frustumCulled = false;
  candidates.renderOrder = 1;
  let previousCandidates: readonly number[] | undefined;
  const daylight = new DirectionalLight(0xffefd8, 2.4);
  daylight.position.set(-25, 45, 28);
  scene.add(terrain, settlement, candidates, marker, daylight, new HemisphereLight(0xf1fffa, 0x596550, 1.9));

  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 250);
  const focus = new Vector3();
  const rig = new Vector3(12, 24, 21);
  const groundPlane = new Plane(new Vector3(0, 1, 0), 0);
  const ray = new Raycaster();
  let zoom = 13;
  let previousState: GameState | undefined;
  let pickable: { mesh: InstancedMesh; ids: number[] }[] = [];
  let renderPending = false;

  function render(): void {
    renderPending = false;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const aspect = width / height;
    camera.top = zoom;
    camera.bottom = -zoom;
    camera.left = -zoom * aspect;
    camera.right = zoom * aspect;
    camera.position.copy(focus).add(rig);
    camera.lookAt(focus);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    renderer.render(scene, camera);
  }

  function requestRender(): void {
    if (renderPending) return;
    renderPending = true;
    requestAnimationFrame(render);
  }

  function center(): void {
    if (!previousState) return;
    const [x, z] = worldPosition(previousState.valley.tiles[previousState.valley.start]);
    focus.set(x, 0, z);
    zoom = 13;
    requestRender();
  }

  function scaleZoom(factor: number): void {
    zoom = Math.min(37, Math.max(4, zoom * factor));
    requestRender();
  }

  function clear(group: Group): void {
    for (const mesh of group.children) (mesh as InstancedMesh).dispose();
    group.clear();
  }

  type Placement = { name: string; id: number; angle: number; selectable?: boolean };
  function place(group: Group, placements: Placement[], state: GameState): void {
    const byModel = new Map<string, Placement[]>();
    for (const placement of placements) {
      const group = byModel.get(placement.name);
      if (group) group.push(placement);
      else byModel.set(placement.name, [placement]);
    }
    const transform = new Object3D();
    for (const [name, entries] of byModel) {
      const model = models.get(name);
      if (!model) throw new Error(`Model ${name} is unavailable.`);
      const mesh = new InstancedMesh(model.geometry, model.material, entries.length);
      const matrix = new Matrix4();
      for (const [index, entry] of entries.entries()) {
        const [x, z] = worldPosition(state.valley.tiles[entry.id]);
        transform.position.set(x, 0, z);
        transform.rotation.y = entry.angle;
        transform.updateMatrix();
        mesh.setMatrixAt(index, matrix.multiplyMatrices(transform.matrix, model.matrix));
      }
      group.add(mesh);
      if (entries[0].selectable) pickable.push({ mesh, ids: entries.map(entry => entry.id) });
    }
  }

  function show(state: GameState, selected: number, eligible: readonly number[]): void {
    if (previousCandidates !== eligible || previousState?.valley !== state.valley) {
      const matrix = new Matrix4();
      for (const [index, id] of eligible.entries()) {
        const [x, z] = worldPosition(state.valley.tiles[id]);
        candidates.setMatrixAt(index, matrix.makeTranslation(x, 0.035, z));
      }
      candidates.count = eligible.length;
      candidates.instanceMatrix.needsUpdate = true;
      previousCandidates = eligible;
    }
    if (previousState?.valley !== state.valley) {
      pickable = [];
      clear(terrain);
      const placements: Placement[] = [];
      for (const [id, tile] of state.valley.tiles.entries()) {
        const [name, angle] = ground(tile);
        placements.push({ name, angle, id, selectable: true });
        const feature = {
          forest: id % 2 ? "trees_A_medium" : "trees_B_medium",
          hill: "hills_A",
          mountain: "mountain_A_grass",
        }[tile.terrain as "forest" | "hill" | "mountain"];
        if (feature) placements.push({ name: feature, angle: id % 6 * Math.PI / 3, id });
      }
      place(terrain, placements, state);
    }
    if (previousState?.buildings !== state.buildings) {
      clear(settlement);
      place(settlement, Object.entries(state.buildings).map(([id, building]) => ({
        id: Number(id), angle: 0, name: building.type === "field" && !building.sown ? "building_dirt" : buildings[building.type],
      })), state);
    }

    daylight.color.set({ spring: 0xfff0de, summer: 0xffe1b5, autumn: 0xffc48f, winter: 0xe7eeff }[state.season]);
    scene.background = new Color({ spring: 0xc7d6bc, summer: 0xd3dab1, autumn: 0xd6c6a9, winter: 0xc5d5e0 }[state.season]);
    const [x, z] = worldPosition(state.valley.tiles[selected]);
    marker.position.set(x, 0.052, z);
    const newMap = previousState?.valley !== state.valley;
    previousState = state;
    if (newMap) center();
    requestRender();
  }

  function revealTile(id: number): void {
    if (!previousState) return;
    const [x, z] = worldPosition(previousState.valley.tiles[id]);
    const projected = new Vector3(x, 0, z).project(camera);
    if (Math.abs(projected.x) < 0.72 && Math.abs(projected.y) < 0.65) return;
    focus.set(x, 0, z);
    requestRender();
  }

  function cast(x: number, y: number): void {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new Vector2(2 * (x - rect.left) / rect.width - 1, 1 - 2 * (y - rect.top) / rect.height), camera);
  }

  function pointOnGround(point: Vector2): Vector3 | null {
    cast(point.x, point.y);
    return ray.ray.intersectPlane(groundPlane, new Vector3());
  }

  const pointers = new Map<number, Vector2>();
  let origin = new Vector2();
  let dragged = false;
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    const point = new Vector2(event.clientX, event.clientY);
    if (pointers.size === 0) {
      origin = point;
      dragged = false;
    } else {
      dragged = true;
    }
    pointers.set(event.pointerId, point);
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const point = new Vector2(event.clientX, event.clientY);
    pointers.set(event.pointerId, point);
    if (!dragged && origin.distanceTo(point) < 5) return;
    dragged = true;
    if (pointers.size > 1) {
      const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)![1];
      scaleZoom(Math.max(8, before.distanceTo(other)) / Math.max(8, point.distanceTo(other)));
    } else {
      const from = pointOnGround(before);
      const to = pointOnGround(point);
      if (from && to) {
        focus.add(from.sub(to));
        focus.x = Math.min(63, Math.max(0, focus.x));
        focus.z = Math.min(54, Math.max(0, focus.z));
        requestRender();
      }
    }
  });
  canvas.addEventListener("pointerup", event => {
    if (!pointers.delete(event.pointerId) || dragged) return;
    cast(event.clientX, event.clientY);
    const hit = ray.intersectObjects(pickable.map(item => item.mesh), false)[0];
    if (hit && hit.instanceId !== undefined) {
      const target = pickable.find(item => item.mesh === hit.object)!;
      select(target.ids[hit.instanceId]);
    }
  });
  canvas.addEventListener("pointercancel", event => pointers.delete(event.pointerId));
  canvas.addEventListener("lostpointercapture", event => pointers.delete(event.pointerId));
  canvas.addEventListener("wheel", event => {
    event.preventDefault();
    scaleZoom(Math.exp(event.deltaY * (event.deltaMode ? 0.025 : 0.0015)));
  }, { passive: false });
  new ResizeObserver(requestRender).observe(canvas);
  canvas.addEventListener("webglcontextrestored", requestRender);
  return { show, center, scaleZoom, revealTile };
}
