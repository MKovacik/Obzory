import {
  EAST_BANK_RESTRICTION, buildingSiteRestriction, buildingTerrainRestriction, constructionRestriction,
  requiresBridge, type BuildingType, type GameState,
} from "./game.ts";

const missingSite: Partial<Record<BuildingType, string>> = {
  bridge: "No river hex has two clear meadow landings.",
  logging: "No empty meadow borders a forest.",
  quarry: "No empty meadow borders a hill or mountain.",
  watermill: "No empty meadow borders both the river and a field.",
};

export function buildingLocations(state: GameState, building: BuildingType, selectedTile?: number): { ids: number[]; reason?: string } {
  const restriction = constructionRestriction(state, building);
  if (restriction) return { ids: [], reason: restriction };

  if (selectedTile !== undefined) {
    const reason = buildingSiteRestriction(state, selectedTile, building);
    return reason ? { ids: [], reason } : { ids: [selectedTile] };
  }

  const ids = state.valley.tiles.flatMap((_, tile) =>
    buildingSiteRestriction(state, tile, building) ? [] : [tile],
  );

  if (!ids.length) {
    if (building !== "bridge" && state.valley.tiles.some((_, tile) =>
      !state.buildings[tile] && !buildingTerrainRestriction(state, tile, building) && requiresBridge(state, tile))) {
      return { ids, reason: EAST_BANK_RESTRICTION };
    }
    return { ids, reason: missingSite[building] ?? "No empty meadow is available." };
  }
  return { ids };
}
