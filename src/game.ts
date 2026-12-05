export type Season = "spring" | "summer" | "autumn" | "winter";

export interface GameState {
  readonly year: number;
  readonly season: Season;
  readonly workPoints: number;
}

export function createInitialGameState(): GameState {
  return {
    year: 1,
    season: "spring",
    workPoints: 6,
  };
}
