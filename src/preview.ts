import {
  Box3, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, DirectionalLight, Float32BufferAttribute, Group,
  HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, OrthographicCamera,
  Plane, Raycaster, RingGeometry, Scene, Vector2, Vector3, WebGLRenderer, type Material,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import atlas from "./assets/kaykit/hexagons_medieval.png?inline";
import { loadActivityModels } from "./activity-models.ts";
import {
  MAX_FOREST_TIMBER, forestTimber, grainAtStore, grainStoreCapacity, timberAtYard, usesForestry, usesGrain,
  type Building, type BuildingType, type GameState,
} from "./game.ts";
import { MAP_SIZE, worldPosition, type Tile } from "./map.ts";
import { createMapActivity } from "./map-activity.ts";
import { loadMapNature } from "./map-nature.ts";

const files = import.meta.glob<string>("./assets/kaykit/*.gltf", { query: "?raw", import: "default", eager: true });
const buildings: Record<BuildingType, string> = {
  house: "building_home_A_red", field: "building_grain", logging: "logging_camp",
  granary: "building_home_B_yellow", well: "building_well_red",
  quarry: "building_mine_yellow", watermill: "building_watermill_blue", workshop: "building_blacksmith_red",
  market: "building_market_green", townHall: "building_tavern_blue", masonry: "building_blacksmith_yellow",
  bridge: "building_bridge_A", timberYard: "timber_yard", sawmill: "building_lumbermill_red",
};
const upgradedBuildings = { "house-2": "building_home_B_red", "townHall-2": "building_castle_blue" };
const resources = {
  "work-points": "wheelbarrow", food: "sack", grain: "sack", wood: "resource_lumber", logs: "resource_lumber", planks: "pallet", stone: "resource_stone",
  tools: "crate_A_big", blocks: "fence_stone_straight", households: buildings.house,
};

function buildingModel(building: Building): string {
  if (building.type === "field" && !building.sown) return "building_dirt";
  if (building.level === 2) {
    if (building.type === "house") return upgradedBuildings["house-2"];
    if (building.type === "townHall") return upgradedBuildings["townHall-2"];
  }
  return buildings[building.type];
}

function timberBuildings(models: Map<string, Mesh>): void {
  const tent = models.get("tent")!;
  const pallet = models.get("pallet")!;
  const cart = models.get("wheelbarrow")!;
  const fence = models.get("fence_wood_straight")!;
  const rail = fence.geometry.clone().translate(1, 0, 0).scale(1, .63, .96);
  const camp = mergeGeometries([
    tent.geometry.clone().scale(1.48, 1.48, 1.48).rotateY(-.22).translate(-.14, 0, -.09),
    cart.geometry.clone().rotateY(.7).translate(.38, 0, .28),
  ]);
  const yard = mergeGeometries([
    rail.clone().translate(-.59, 0, 0), rail.clone().translate(.59, 0, 0),
    rail.rotateY(Math.PI / 2).translate(0, 0, -.53),
    pallet.geometry.clone().scale(2.4, .45, 1.7).translate(0, 0, -.20),
  ]);
  if (!camp || !yard) throw new Error("Forestry buildings could not be assembled.");
  models.set(buildings.logging, new Mesh(camp, tent.material));
  models.set(buildings.timberYard, new Mesh(yard, fence.material));
}

function forestModel(state: GameState, tile: number): string {
  const timber = usesForestry(state) ? forestTimber(state, tile) : MAX_FOREST_TIMBER;
  const cover = timber === 0 ? "cut" : timber < MAX_FOREST_TIMBER ? "small" : "medium";
  return `trees_${tile % 2 ? "A" : "B"}_${cover}`;
}

export interface PlacementPreview {
  building: BuildingType;
  eligible: readonly number[];
  target: number | null;
}

function renderThumbnails(renderer: WebGLRenderer, models: ReadonlyMap<string, Mesh>) {
  const scene = new Scene();
  const subject = new Group();
  const light = new DirectionalLight(0xffefd8, 2.4);
  light.position.set(-3, 5, 4);
  scene.add(subject, light, new HemisphereLight(0xf1fffa, 0x596550, 1.9));
  renderer.setClearColor(0, 0);
  renderer.setSize(192, 144, false);

  function snapshot(name: string, withBase: boolean): string {
    subject.clear();
    if (withBase) subject.add(models.get(name === buildings.bridge ? "hex_water" : "hex_grass")!.clone());
    subject.add(models.get(name)!.clone());
    const bounds = new Box3().setFromObject(subject);
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    const vertical = Math.max(size.y, Math.hypot(size.x, size.z) * .63) * .72;
    const horizontal = vertical * 4 / 3;
    const camera = new OrthographicCamera(-horizontal, horizontal, vertical, -vertical, .1, 25);
    camera.position.copy(center).add(new Vector3(3.2, 4, 5.2));
    camera.lookAt(center);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL();
  }

  const cards = new Map(Object.entries({ ...buildings, ...upgradedBuildings }).map(([type, name]) => [type, snapshot(name, true)]));
  const icons = new Map(Object.entries(resources).map(([type, name]) => [type, snapshot(name, false)]));
  return { cards, icons };
}

function riverGeometry(tiles: readonly Tile[]): BufferGeometry {
  const centers = tiles.filter(tile => tile.terrain === "river").map(tile => {
    const [x, z] = worldPosition(tile);
    return new Vector3(x, 0, z);
  });
  const geometry = new BufferGeometry();
  if (centers.length < 2) return geometry;

  const sections = new CatmullRomCurve3(centers).getPoints((centers.length - 1) * 8);
  const shore = new Color(0x9ca85a);
  const shallow = new Color(0x4ab6db);
  const deep = new Color(0x2583c1);
  const profile: [offset: number, height: number, color: Color][] = [
    [-.87, .007, shore], [-.77, .014, shallow], [-.61, .016, deep], [0, .016, deep],
    [.61, .016, deep], [.77, .014, shallow], [.87, .007, shore],
  ];
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tangent = new Vector3();
  const end = sections.length - 1;

  // Extend the first and last sections to the sawtooth edge of the hex board.
  for (const [row, point] of sections.entries()) {
    tangent.subVectors(sections[Math.min(end, row + 1)], sections[Math.max(0, row - 1)]).normalize();
    for (const [offset, height, color] of profile) {
      const x = point.x - tangent.z * offset;
      let z = point.z + tangent.x * offset;
      if (row === 0 || row === end) {
        const parity = row === 0 ? 0 : (MAP_SIZE - 1) % 2;
        const edge = (2 - Math.abs(x - (Math.round((x - parity) / 2) * 2 + parity))) / Math.sqrt(3);
        z = point.z + (row === 0 ? -edge : edge);
      }
      positions.push(x, height, z);
      colors.push(color.r, color.g, color.b);
    }
    if (row === end) continue;
    for (let column = 0; column < profile.length - 1; column++) {
      const from = row * profile.length + column;
      const to = from + profile.length;
      indices.push(from, from + 1, to, from + 1, to + 1, to);
    }
  }

  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export async function mountPreview(canvas: HTMLCanvasElement, select: (id: number) => void, hover: (id: number | null) => void) {
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) throw new Error("WebGL 2 is unavailable.");
  const renderer = new WebGLRenderer({ canvas, context });

  const people = loadActivityModels().catch(error => {
    console.warn("Could not load map activity.", error);
    return null;
  });
  const scenery = loadMapNature().catch(error => {
    console.warn("Could not load map scenery.", error);
    return null;
  });
  const loader = new GLTFLoader();
  const models = new Map<string, Mesh>();
  await Promise.all(Object.entries(files).map(async ([path, source]) => {
    const model = JSON.parse(source);
    model.images[0].uri = atlas;
    const asset = await loader.parseAsync(JSON.stringify(model), "");
    const parts: Mesh[] = [];
    asset.scene.traverse(part => { if (part instanceof Mesh) parts.push(part); });
    let mesh = parts[0];
    if (!mesh) throw new Error(`KayKit model is missing its mesh: ${path}`);
    if (parts.length > 1) {
      // Bake the wheel and saw positions so assembled buildings can be instanced.
      asset.scene.updateMatrixWorld(true);
      const geometry = mergeGeometries(parts.map(part => part.geometry.clone().applyMatrix4(part.matrixWorld)));
      if (!geometry) throw new Error(`KayKit model parts cannot be combined: ${path}`);
      mesh = new Mesh(geometry, mesh.material);
    }
    const name = path.split("/").at(-1)!.replace(".gltf", "");
    if (name === upgradedBuildings["townHall-2"]) mesh.geometry.scale(.72, .72, .72);
    if (name === buildings.bridge) {
      // The dry land neighbors are on the X axis. Stretch the aligned deck onto both banks.
      mesh.geometry.rotateY(Math.PI / 3).scale(1.24, 1, 1).translate(0, .015, 0);
    }
    models.set(name, mesh);
  }));
  timberBuildings(models);
  const thumbnails = renderThumbnails(renderer, models);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new Scene();
  const terrain = new Group();
  const woodland = new Group();
  const stockProps = new Group();
  const river = new Mesh(new BufferGeometry(), new MeshStandardMaterial({ vertexColors: true, roughness: .88 }));
  const settlement = new Group();
  const [characters, nature] = await Promise.all([people, scenery]);
  const activity = characters && createMapActivity(characters.create, models.get("wheelbarrow")!, {
    logs: models.get("resource_lumber")!, grain: models.get("sack")!,
  });
  if (activity) scene.add(activity.group);
  if (nature) scene.add(nature.group);
  const ghost = new Group();
  const ghostModels = new Map<string, Mesh>();
  const marker = new Mesh(new RingGeometry(0.94, 1.07, 6, 1, Math.PI / 6), new MeshBasicMaterial({ color: 0xffe6a1, depthTest: false }));
  marker.rotation.x = -Math.PI / 2;
  marker.renderOrder = 2;
  const placementOutline = new RingGeometry(0.88, 0.99, 6, 1, Math.PI / 6).rotateX(-Math.PI / 2);
  const placementFill = new CircleGeometry(0.88, 6, Math.PI / 6).rotateX(-Math.PI / 2);
  const candidates = new InstancedMesh(placementOutline, new MeshBasicMaterial({ color: 0xf3d18c }), MAP_SIZE ** 2);
  const candidateFill = new InstancedMesh(placementFill, new MeshBasicMaterial({ color: 0xffd385, transparent: true, opacity: .23, depthWrite: false }), MAP_SIZE ** 2);
  candidates.count = 0;
  candidates.frustumCulled = false;
  candidateFill.count = 0;
  candidateFill.frustumCulled = false;
  candidateFill.renderOrder = 1;
  const activeOutline = new Mesh(marker.geometry, new MeshBasicMaterial({ color: 0xfff4ce, transparent: true, depthWrite: false }));
  activeOutline.rotation.copy(marker.rotation);
  activeOutline.renderOrder = 2;
  let previousCandidates: readonly number[] | undefined;
  const daylight = new DirectionalLight(0xffefd8, 2.4);
  daylight.position.set(-25, 45, 28);
  scene.add(terrain, woodland, river, settlement, stockProps, candidates, candidateFill, marker, activeOutline, ghost, daylight, new HemisphereLight(0xf1fffa, 0x596550, 1.9));

  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 250);
  const focus = new Vector3();
  const rig = new Vector3(12, 24, 21);
  const groundPlane = new Plane(new Vector3(0, 1, 0), 0);
  const ray = new Raycaster();
  let zoom = 13;
  let previousState: GameState | undefined;
  let woodlandAppearance = "";
  let stockAppearance = "";
  let pickable: { mesh: InstancedMesh; ids: number[] }[] = [];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let drawRequested = false;
  let frame: number | null = null;
  let lastMotionFrame: number | null = null;

  function render(): void {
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
    const ratio = renderer.getPixelRatio();
    if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) {
      renderer.setSize(width, height, false);
    }
    renderer.render(scene, camera);
  }

  function activityInView(): boolean {
    if (reducedMotion.matches || canvas.hidden || !canvas.clientHeight || zoom > 23) return false;
    // Include the ground projection of the angled camera and a margin for entering the view.
    const range = zoom * (canvas.clientWidth / canvas.clientHeight + 1.6) + 2;
    const nearby = (child: Object3D) => child.visible && Math.abs(child.position.x - focus.x) < range && Math.abs(child.position.z - focus.z) < range;
    return (activity?.group.children.some(nearby) ?? false) || (nature?.animals.children.some(nearby) ?? false);
  }

  function drawFrame(timestamp: number): void {
    frame = null;
    if (document.hidden) return;
    const animate = activityInView();
    const elapsed = lastMotionFrame === null ? 0 : timestamp - lastMotionFrame;
    const motionDue = animate && (lastMotionFrame === null || elapsed >= 32);
    if (motionDue) {
      const seconds = Math.min(elapsed / 1000, .1);
      activity?.tick(seconds);
      nature?.tick(seconds);
      lastMotionFrame = timestamp;
    } else if (!animate) {
      lastMotionFrame = null;
    }
    if (drawRequested || motionDue) render();
    drawRequested = false;
    if (animate) frame = requestAnimationFrame(drawFrame);
  }

  function requestRender(): void {
    drawRequested = true;
    if (frame === null && !document.hidden) frame = requestAnimationFrame(drawFrame);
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

  type Placement = { name: string; id: number; angle: number; selectable?: boolean; offset?: [x: number, z: number]; scale?: number };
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
        const [dx, dz] = entry.offset ?? [0, 0];
        transform.position.set(x + dx, 0, z + dz);
        transform.rotation.y = entry.angle;
        transform.scale.setScalar(entry.scale ?? 1);
        transform.updateMatrix();
        mesh.setMatrixAt(index, matrix.multiplyMatrices(transform.matrix, model.matrix));
      }
      group.add(mesh);
      if (entries[0].selectable) pickable.push({ mesh, ids: entries.map(entry => entry.id) });
    }
  }

  function showWoodland(state: GameState, newValley: boolean): void {
    const forests = state.valley.tiles.flatMap<Placement>((tile, id) => tile.terrain === "forest"
      ? [{ id, name: forestModel(state, id), angle: id % 6 * Math.PI / 3 }]
      : []);
    const forestAppearance = forests.map(({ id, name }) => `${id}:${name}`).join(",");
    if (newValley || woodlandAppearance !== forestAppearance) {
      clear(woodland);
      place(woodland, forests, state);
      woodlandAppearance = forestAppearance;
    }
  }

  function showStock(state: GameState, newValley: boolean): void {
    const home = state.valley.start;
    const buildings = Object.keys(state.buildings).map(Number);
    const yards = usesForestry(state)
      ? [home, ...buildings.filter(id => state.buildings[id].type === "timberYard")]
      : [];
    const granaries = usesGrain(state) ? [home, ...buildings.filter(id => state.buildings[id].type === "granary")] : [];
    const timber = yards.flatMap<Placement>(id => {
      const count = Math.min(3, Math.ceil(timberAtYard(state, id) / 4));
      const spots: [number, number][] = id === home
        ? [[.66, -.36], [.68, .01], [.63, .41]]
        : [[-.30, .21], [0, .21], [.30, .21]];
      return spots.slice(0, count).map(offset => ({ id, name: "resource_lumber", offset, angle: Math.PI / 2, scale: id === home ? .47 : .74 }));
    });
    const grain = granaries.flatMap<Placement>(id => {
      const capacity = grainStoreCapacity(state, id);
      if (!capacity) return [];
      const count = Math.min(3, Math.ceil(3 * grainAtStore(state, id) / capacity));
      const spots: [number, number][] = id === home
        ? [[-.64, .19], [-.70, -.11], [-.60, -.42]]
        : [[.63, .33], [.68, .01], [.63, -.32]];
      return spots.slice(0, count).map((offset, index) => ({ id, name: "sack", offset, angle: index % 2 ? .4 : -.3, scale: 2.45 }));
    });
    const placements = [...timber, ...grain];
    const appearance = placements.map(({ id, name }) => `${id}:${name}`).join(";");
    if (!newValley && stockAppearance === appearance) return;
    stockAppearance = appearance;
    clear(stockProps);
    place(stockProps, placements, state);
  }

  function show(state: GameState, selected: number, placement: PlacementPreview | null): void {
    const newMap = previousState?.valley !== state.valley;
    const eligible = placement?.eligible;
    if (previousCandidates !== eligible || newMap) {
      const matrix = new Matrix4();
      for (const [index, id] of (eligible ?? []).entries()) {
        const [x, z] = worldPosition(state.valley.tiles[id]);
        candidates.setMatrixAt(index, matrix.makeTranslation(x, 0.035, z));
        candidateFill.setMatrixAt(index, matrix);
      }
      candidates.count = candidateFill.count = eligible?.length ?? 0;
      candidates.instanceMatrix.needsUpdate = true;
      candidateFill.instanceMatrix.needsUpdate = true;
      previousCandidates = eligible;
    }
    if (newMap) {
      pickable = [];
      clear(terrain);
      river.geometry.dispose();
      river.geometry = riverGeometry(state.valley.tiles);
      const placements: Placement[] = [];
      for (const [id, tile] of state.valley.tiles.entries()) {
        placements.push({ name: tile.terrain === "lake" ? "hex_water" : "hex_grass", angle: 0, id, selectable: true });
        const feature = tile.terrain === "hill" ? "hills_A" : tile.terrain === "mountain" ? "mountain_A_grass" : null;
        if (feature) placements.push({ name: feature, angle: id % 6 * Math.PI / 3, id });
      }
      place(terrain, placements, state);
    }
    if (previousState !== state) {
      showWoodland(state, newMap);
      showStock(state, newMap);
    }
    if (previousState?.buildings !== state.buildings) {
      clear(settlement);
      place(settlement, Object.entries(state.buildings).map(([id, building]) => ({
        id: Number(id), angle: 0, name: buildingModel(building),
      })), state);
    }
    if (previousState?.valley !== state.valley || previousState.buildings !== state.buildings) nature?.show(state);

    if (previousState !== state) activity?.show(state);

    if (previousState?.season !== state.season) {
      daylight.color.set({ spring: 0xfff0de, summer: 0xffe1b5, autumn: 0xffc48f, winter: 0xe7eeff }[state.season]);
      scene.background = new Color({ spring: 0xc7d6bc, summer: 0xd3dab1, autumn: 0xd6c6a9, winter: 0xc5d5e0 }[state.season]);
    }
    const [x, z] = worldPosition(state.valley.tiles[selected]);
    marker.position.set(x, 0.052, z);
    marker.visible = !placement;
    ghost.visible = activeOutline.visible = false;
    if (placement && placement.target !== null && placement.eligible.includes(placement.target)) {
      const [x, z] = worldPosition(state.valley.tiles[placement.target]);
      const name = placement.building === "field" && state.season !== "spring" ? "building_dirt" : buildings[placement.building];
      let model = ghostModels.get(name);
      if (!model) {
        model = models.get(name)!.clone();
        const material = model.material;
        const translucent = (source: Material) => {
          const copy = source.clone();
          copy.transparent = true;
          copy.opacity = .76;
          copy.depthWrite = false;
          return copy;
        };
        model.material = Array.isArray(material) ? material.map(translucent) : translucent(material);
        model.renderOrder = 3;
        ghostModels.set(name, model);
      }
      if (ghost.children[0] !== model) ghost.clear().add(model);
      ghost.position.set(x, 0.015, z);
      activeOutline.position.set(x, 0.05, z);
      ghost.visible = activeOutline.visible = true;
    }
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

  function pickTile(x: number, y: number): number | null {
    cast(x, y);
    const hit = ray.intersectObjects(pickable.map(item => item.mesh), false)[0];
    if (!hit || hit.instanceId === undefined) return null;
    return pickable.find(item => item.mesh === hit.object)!.ids[hit.instanceId];
  }

  const pointers = new Map<number, Vector2>();
  let origin = new Vector2();
  let dragged = false;
  let clickedTile: number | null = null;
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    const point = new Vector2(event.clientX, event.clientY);
    if (pointers.size === 0) {
      origin = point;
      dragged = false;
      clickedTile = null;
    } else {
      dragged = true;
    }
    pointers.set(event.pointerId, point);
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    const before = pointers.get(event.pointerId);
    if (!before) {
      if (!pointers.size && candidates.count && event.pointerType !== "touch") {
        hover(pickTile(event.clientX, event.clientY));
      }
      return;
    }
    const point = new Vector2(event.clientX, event.clientY);
    pointers.set(event.pointerId, point);
    if (!dragged && origin.distanceTo(point) < 5) return;
    dragged = true;
    hover(null);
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
    clickedTile = pickTile(event.clientX, event.clientY);
  });
  // Open panels on click so the same tap cannot also activate a newly revealed button.
  canvas.addEventListener("click", () => {
    const tile = clickedTile;
    clickedTile = null;
    if (tile !== null) select(tile);
  });
  canvas.addEventListener("pointerleave", () => hover(null));
  canvas.addEventListener("pointercancel", event => pointers.delete(event.pointerId));
  canvas.addEventListener("lostpointercapture", event => pointers.delete(event.pointerId));
  canvas.addEventListener("wheel", event => {
    event.preventDefault();
    hover(null);
    scaleZoom(Math.exp(event.deltaY * (event.deltaMode ? 0.025 : 0.0015)));
  }, { passive: false });
  new ResizeObserver(requestRender).observe(canvas);
  canvas.addEventListener("webglcontextrestored", requestRender);
  reducedMotion.addEventListener("change", requestRender);
  document.addEventListener("visibilitychange", () => {
    lastMotionFrame = null;
    if (!document.hidden) requestRender();
    else if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
  });
  return { show, center, scaleZoom, revealTile, thumbnails };
}
