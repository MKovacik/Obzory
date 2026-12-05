import { AnimationMixer, Group } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import villagerUrl from "./assets/activity/villager.glb?url&inline";
import type { ActivityRole } from "./activity-routes.ts";

export async function loadActivityModels() {
  const { scene, animations } = await new GLTFLoader().loadAsync(villagerUrl);
  const walk = animations.find(clip => clip.name === "Walking_A");
  const workWalk = animations.find(clip => clip.name === "Walking_B");
  if (!walk || !workWalk) throw new Error("Villager walk animations are missing.");

  return {
    create(role: ActivityRole): { object: Group; mixer: AnimationMixer } {
      const object = new Group();
      const person = clone(scene);
      // The pack's characters face +Z and are roughly two units tall unscaled.
      person.scale.setScalar(0.25);
      object.add(person);
      const mixer = new AnimationMixer(person);
      mixer.clipAction(role === "resident" ? walk : workWalk).play();
      mixer.update(0);
      return { object, mixer };
    },
  };
}
