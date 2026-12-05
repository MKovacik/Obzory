import { actionRestriction, BUILDINGS, previewAction, type BuildingType, type GameState } from "./game.ts";

export function buildingLocations(state: GameState, building: BuildingType, selectedTile?: number): { ids: number[]; reason?: string } {
  const { work, wood } = BUILDINGS[building];
  const restriction = actionRestriction(state, work, wood);
  if (restriction) return { ids: [], reason: restriction };

  if (selectedTile !== undefined) {
    const { reason } = previewAction(state, { type: "build", tile: selectedTile, building });
    return reason ? { ids: [], reason } : { ids: [selectedTile] };
  }

  const ids = state.valley.tiles.flatMap((_, tile) =>
    previewAction(state, { type: "build", tile, building }).reason ? [] : [tile],
  );

  if (!ids.length) {
    return { ids, reason: building === "logging" ? "No empty meadow borders a forest." : "No empty meadow is available." };
  }
  return { ids };
}
