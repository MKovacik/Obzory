import { createInitialGameState } from "./game.ts";
import { mountPreview } from "./preview.ts";
import "./style.css";

const canvas = document.querySelector<HTMLCanvasElement>("#preview-canvas");
const previewError = document.querySelector<HTMLElement>("#preview-error");
const season = document.querySelector<HTMLElement>("#season");
const workPoints = document.querySelector<HTMLElement>("#work-points");

if (!canvas || !previewError || !season || !workPoints) {
  throw new Error("The preview page is missing required elements.");
}

const state = createInitialGameState();
const seasonName = state.season.charAt(0).toUpperCase() + state.season.slice(1);
season.textContent = `${seasonName} · Year ${state.year}`;
workPoints.textContent = String(state.workPoints);

const setPreviewAvailable = (available: boolean): void => {
  canvas.hidden = !available;
  previewError.hidden = available;
};

canvas.addEventListener("webglcontextlost", () => setPreviewAvailable(false));
canvas.addEventListener("webglcontextrestored", () => setPreviewAvailable(true));

try {
  mountPreview(canvas);
} catch (error) {
  setPreviewAvailable(false);
  console.error("Could not start the 3D preview.", error);
}
