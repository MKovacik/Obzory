import type { GameState } from "./game.ts";
import { bridgeBanks, neighbors } from "./map.ts";

/** Reuses the same traversable meadow, endpoint, and built crossing rules for each delivery. */
export function deliveryRoutes(state: Pick<GameState, "valley" | "buildings">) {
  const { tiles } = state.valley;
  const open = (tile: number) => tiles[tile].terrain === "meadow" && !state.buildings[tile];
  const crossings = new Map<number, readonly [number, number]>();
  for (const [id, building] of Object.entries(state.buildings)) {
    if (building.type !== "bridge") continue;
    const tile = Number(id);
    const banks = bridgeBanks(tiles, tile);
    if (banks?.every(open)) crossings.set(tile, banks);
  }
  const searches = new Map<number, Map<number, number | undefined>>();
  function search(origins: readonly number[], blocked?: number) {
    const queue = [...origins];
    const previous = new Map<number, number | undefined>(origins.map(origin => [origin, undefined]));
    for (let index = 0; index < queue.length; index++) {
      const current = queue[index];
      for (const next of crossings.get(current) ?? neighbors(tiles, current)) {
        if (next === blocked || previous.has(next)) continue;
        const crossing = crossings.get(next)?.includes(current);
        const traversable = open(next) || crossing;
        const destination = tiles[next].terrain === "forest" || (state.buildings[next] && tiles[next].terrain === "meadow");
        if (!traversable && !destination) continue;
        previous.set(next, current);
        if (traversable) queue.push(next);
      }
    }
    return previous;
  }
  function path(origin: number, destination: number): number[] | undefined {
    let previous = searches.get(origin);
    if (!previous) {
      previous = search([origin]);
      searches.set(origin, previous);
    }
    if (!previous.has(destination)) return;
    const path: number[] = [];
    for (let tile: number | undefined = destination; tile !== undefined; tile = previous.get(tile)) path.push(tile);
    return path.reverse();
  }
  return { path, search };
}
