import assert from "node:assert/strict";
import { test } from "node:test";
import { createInitialGameState } from "../src/game.ts";

test("a new game starts in spring of year one with six work points", () => {
  assert.deepEqual(createInitialGameState(), {
    year: 1,
    season: "spring",
    workPoints: 6,
  });
});
