export const MAP_SIZE = 32;
export const MAP_VERSION = 2;
export type MapVersion = 1 | typeof MAP_VERSION;

export const DIRECTIONS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]] as const;
export type Terrain = "meadow" | "forest" | "hill" | "mountain" | "river" | "lake";
export interface Tile {
  q: number;
  r: number;
  terrain: Terrain;
  riverEdges?: readonly [number, number];
}

export interface Valley {
  tiles: Tile[];
  start: number;
  version: MapVersion;
}

export function randomStep(state: number): number {
  return (Math.imul(state, 1664525) + 1013904223) >>> 0;
}

export function indexAt(q: number, r: number): number | undefined {
  const column = q + Math.floor(r / 2);
  if (r >= 0 && r < MAP_SIZE && column >= 0 && column < MAP_SIZE) return r * MAP_SIZE + column;
}

export function neighbors(tiles: readonly Tile[], index: number): number[] {
  const { q, r } = tiles[index];
  return DIRECTIONS.flatMap(([dq, dr]) => {
    const neighbor = indexAt(q + dq, r + dr);
    return neighbor === undefined ? [] : [neighbor];
  });
}

export function borders(tiles: readonly Tile[], index: number, terrain: Terrain): boolean {
  return neighbors(tiles, index).some(id => tiles[id].terrain === terrain);
}

export function buildable(tile: Tile): boolean {
  return tile.terrain === "meadow";
}

export function riverBank(tiles: readonly Tile[], index: number): "west" | "east" | undefined {
  const tile = tiles[index];
  if (!tile || tile.terrain === "river") return;
  const row = tile.r * MAP_SIZE;
  for (let id = row; id < row + MAP_SIZE; id++) {
    if (tiles[id]?.terrain === "river") return index < id ? "west" : "east";
  }
}

export function bridgeBanks(tiles: readonly Tile[], index: number): readonly [west: number, east: number] | undefined {
  const tile = tiles[index];
  if (tile?.terrain !== "river") return;
  const west = indexAt(tile.q - 1, tile.r);
  const east = indexAt(tile.q + 1, tile.r);
  if (west === undefined || east === undefined || tiles[west]?.terrain !== "meadow" || tiles[east]?.terrain !== "meadow") return;
  return [west, east];
}

export function findStart(tiles: Tile[], river: readonly number[]): number {
  const startingRows = [15, 16, 14, 17, 13, 18];
  for (const row of startingRows) {
    const candidate = river[row] - 1;
    const adjacent = neighbors(tiles, candidate);
    const meadow = adjacent.filter(id => buildable(tiles[id]));
    if (buildable(tiles[candidate]) && meadow.length >= 3 && borders(tiles, candidate, "forest")) {
      return candidate;
    }
  }

  const fallbackRow = startingRows.find(row => neighbors(tiles, river[row] - 1)
    .filter(id => tiles[id].terrain !== "river").length >= 4)!;
  const start = river[fallbackRow] - 1;
  const land = [start, ...neighbors(tiles, start)].filter(id => tiles[id].terrain !== "river");
  for (const id of land) tiles[id].terrain = "meadow";
  const forest = land.at(-1)!;
  tiles[forest].terrain = "forest";
  return start;
}

export function generateValley(seed: number, version: MapVersion = MAP_VERSION): Valley {
  let rng = seed >>> 0;
  const roll = () => {
    rng = randomStep(rng);
    return (rng >>> 8) / 0x1000000;
  };

  const riverColumns: number[] = [];
  let column = 13 + Math.floor(roll() * 6);
  for (let r = 0; r < MAP_SIZE; r++) {
    riverColumns.push(column);
    const step = r % 2 === 0 ? -1 : 1;
    if (roll() < 0.65) column = Math.max(10, Math.min(21, column + step));
  }
  const river = riverColumns.map((col, r) => r * MAP_SIZE + col);

  const tiles = Array.from({ length: MAP_SIZE * MAP_SIZE }, (_, index): Tile => {
    const r = Math.floor(index / MAP_SIZE);
    const col = index % MAP_SIZE;
    const q = col - Math.floor(r / 2);
    const distance = Math.abs(col - riverColumns[r]);
    const elevation = Math.sin(col * 0.31 + seed % 19) + Math.cos(r * 0.24 + seed % 11);
    const growth = Math.cos((col + r) * 0.36 + seed % 13) + Math.sin(r * 0.5) + roll() * 0.7;
    let terrain: Terrain = growth > 0.8 ? "forest" : "meadow";
    if (distance > 8 && elevation > 0.45) terrain = "hill";
    if (distance > 10 && elevation > 1.15) terrain = "mountain";
    if (seed % 3 === 0 && Math.hypot(col - 26, r - 24) < 2.4) terrain = "lake";
    return { q, r, terrain };
  });
  tiles[0].terrain = "mountain";
  tiles[1].terrain = "hill";

  for (const [r, id] of river.entries()) {
    const tile = tiles[id];
    const previousQ = tiles[river[r - 1]]?.q ?? tile.q;
    const nextQ = tiles[river[r + 1]]?.q ?? tile.q;
    tile.terrain = "river";
    tile.riverEdges = [previousQ === tile.q ? 4 : 5, nextQ === tile.q ? 1 : 2];
  }

  const start = findStart(tiles, river);
  if (version === 1) {
    // Keep the original terrain under the former road for saved valleys.
    const roadStart = tiles[start].r - 3;
    const roadQ = Math.min(...river.slice(roadStart, roadStart + 7).map(id => tiles[id].q)) - 4;
    for (let r = roadStart; r < roadStart + 7; r++) {
      const id = indexAt(roadQ, r);
      if (id !== undefined && tiles[id].terrain !== "river") tiles[id].terrain = "meadow";
    }
  } else {
    // Keep an open crossing near the starting house without changing its adjacent land.
    const startRow = tiles[start].r;
    const nearby = river.slice(startRow - 2, startRow + 3).filter(id => id !== start + 1);
    if (!nearby.some(id => bridgeBanks(tiles, id))) {
      const crossing = river[startRow + 2];
      tiles[crossing - 1].terrain = "meadow";
      tiles[crossing + 1].terrain = "meadow";
    }
  }
  return { tiles, start, version };
}

export function worldPosition(tile: Tile): [number, number] {
  return [2 * tile.q + tile.r, Math.sqrt(3) * tile.r];
}
