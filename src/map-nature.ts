import { AnimationMixer, Box3, Group, Mesh, MeshStandardMaterial, type Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import deerUrl from "./assets/nature/deer.glb?url&inline";
import bushesUrl from "./assets/nature/berry-bush.glb?url&inline";
import { isBridgeLanding, type GameState } from "./game.ts";
import { neighbors, worldPosition, type Tile } from "./map.ts";

interface Decoration {
  tile: number;
  object: Object3D;
}

interface Deer extends Decoration {
  mixer: AnimationMixer;
  moving: boolean;
  center: [x: number, z: number];
  phase: number;
}

function hexDistance(a: Tile, b: Tile): number {
  const q = a.q - b.q;
  const r = a.r - b.r;
  return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
}

function onGround(model: Object3D, height: number): void {
  const bounds = new Box3().setFromObject(model);
  const scale = height / (bounds.max.y - bounds.min.y);
  model.scale.multiplyScalar(scale);
  model.position.y -= bounds.min.y * scale;
}

function positionDeer(deer: Deer): void {
  const [x, z] = deer.center;
  if (!deer.moving) {
    deer.object.position.set(x, .014, z);
    deer.object.rotation.y = deer.phase;
    return;
  }
  const side = Math.cos(deer.phase);
  const forward = Math.sin(deer.phase);
  deer.object.position.set(x + .37 * side, .014, z + .26 * forward);
  deer.object.rotation.y = Math.atan2(-.37 * forward, .26 * side);
}

export async function loadMapNature() {
  const loader = new GLTFLoader();
  const [deerModel, bushModel] = await Promise.all([loader.loadAsync(deerUrl), loader.loadAsync(bushesUrl)]);
  const walk = deerModel.animations.find(clip => clip.name === "Walk");
  const eat = deerModel.animations.find(clip => clip.name === "Eating") ?? walk;
  if (!walk || !eat) throw new Error("Deer animations are missing.");
  const animations = { walk, eat };
  onGround(deerModel.scene, .83);
  onGround(bushModel.scene, .46);
  bushModel.scene.traverse(part => {
    if (!(part instanceof Mesh && part.material instanceof MeshStandardMaterial)) return;
    part.material.metalness = 0;
    part.material.roughness = .9;
    if (part.material.name === "Berry") {
      part.material.color.setHex(0xe4474d);
      part.material.emissive.setHex(0x651518);
      part.material.emissiveIntensity = .3;
    } else {
      part.material.color.setHex(0x54833a);
    }
  });

  const group = new Group();
  const animals = new Group();
  const plants = new Group();
  group.add(plants, animals);
  let valley: GameState["valley"] | undefined;
  const deer: Deer[] = [];
  const bushes: Decoration[] = [];

  function show(state: GameState): void {
    const { tiles, start } = state.valley;
    if (valley !== state.valley) {
      valley = state.valley;
      animals.clear();
      plants.clear();
      deer.length = 0;
      bushes.length = 0;
      const edges = tiles.flatMap((tile, id) => {
        if (id === start || tile.terrain !== "meadow") return [];
        const forest = neighbors(tiles, id).find(neighbor => tiles[neighbor].terrain === "forest");
        if (forest === undefined) return [];
        const distance = hexDistance(tile, tiles[start]);
        const variation = Math.imul(id ^ state.seed, 0x9e3779b1) >>> 0;
        return [{ id, forest, distance, variation }];
      }).sort((a, b) => Math.min(a.distance, 4) - Math.min(b.distance, 4) || a.variation - b.variation);

      for (const { id, forest, variation } of edges) {
        const tile = tiles[id];
        const [x, z] = worldPosition(tile);
        if (deer.length < 6 && deer.every(animal => hexDistance(tiles[animal.tile], tile) >= 3)) {
          const object = new Group();
          const model = clone(deerModel.scene);
          model.scale.multiplyScalar(.84 + (variation % 100) / 400);
          object.add(model);
          const moving = deer.length % 3 !== 2;
          const mixer = new AnimationMixer(model);
          mixer.clipAction(moving ? animations.walk : animations.eat).setEffectiveTimeScale(moving ? .58 : .7).play();
          const phase = (variation % 100) / 16;
          mixer.update(phase);
          const animal: Deer = { tile: id, object, mixer, moving, center: [x, z], phase };
          deer.push(animal);
          animals.add(object);
          positionDeer(animal);
        }
        if (bushes.length < 28 && bushes.every(bush => hexDistance(tiles[bush.tile], tile) >= 2)) {
          const object = new Group();
          const [forestX, forestZ] = worldPosition(tiles[forest]);
          object.add(bushModel.scene.clone());
          object.position.set(x + .3 * (forestX - x), .008, z + .3 * (forestZ - z));
          object.rotation.y = (variation % 100) / 16;
          plants.add(object);
          bushes.push({ tile: id, object });
        }
      }
    }
    for (const { tile, object } of [...deer, ...bushes]) {
      object.visible = !state.buildings[tile] && !isBridgeLanding(state, tile);
    }
  }

  function tick(seconds: number): void {
    for (const animal of deer) {
      if (!animal.object.visible) continue;
      animal.mixer.update(seconds);
      if (animal.moving) {
        animal.phase += seconds * .82;
        positionDeer(animal);
      }
    }
  }

  return { group, animals, show, tick };
}
