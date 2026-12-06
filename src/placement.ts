import {
  EAST_BANK_RESTRICTION, FIELD_STORE_RESTRICTION, LOGGING_YARD_RESTRICTION, SAWMILL_YARD_RESTRICTION, buildingSiteChecker,
  buildingTerrainRestriction, constructionRestriction,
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
  const checkSite = buildingSiteChecker(state, building);

  if (selectedTile !== undefined) {
    const reason = checkSite(selectedTile);
    return reason ? { ids: [], reason } : { ids: [selectedTile] };
  }

  let accessReason: string | undefined;
  const ids = state.valley.tiles.flatMap((_, tile) => {
    const reason = checkSite(tile);
    if (reason === SAWMILL_YARD_RESTRICTION || reason === LOGGING_YARD_RESTRICTION || reason === FIELD_STORE_RESTRICTION) accessReason = reason;
    return reason ? [] : [tile];
  });

  if (!ids.length) {
    if (accessReason) return { ids, reason: accessReason };
    if (building !== "bridge" && state.valley.tiles.some((_, tile) =>
      !state.buildings[tile] && !buildingTerrainRestriction(state, tile, building) && requiresBridge(state, tile))) {
      return { ids, reason: EAST_BANK_RESTRICTION };
    }
    return { ids, reason: missingSite[building] ?? "No empty meadow is available." };
  }
  return { ids };
}
