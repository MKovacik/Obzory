import { BUILDINGS, VILLAGE_GOAL, createInitialGameState, performAction, previewAction, type Action, type BuildingType } from "./game.ts";
import { EVENTS } from "./events.ts";
import { DIRECTIONS, borders, indexAt } from "./map.ts";
import { mountPreview } from "./preview.ts";
import { deserializeGame, serializeGame } from "./save.ts";
import "./style.css";

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

const saveKey = "obzory-historical-v1";
const canvas = element<HTMLCanvasElement>("preview-canvas");
const previewError = element("preview-error");
const dialog = element<HTMLDialogElement>("confirm");
const seed = element<HTMLInputElement>("seed");
const file = element<HTMLInputElement>("import-save");
const status = element("save-status");
let state = createInitialGameState(randomSeed());
let selected = state.valley.start;
let view: Awaited<ReturnType<typeof mountPreview>> | undefined;
let confirmed: (() => void) | undefined;

try {
  const saved = localStorage.getItem(saveKey);
  if (saved) {
    state = deserializeGame(saved);
    selected = state.valley.start;
    status.textContent = "Local save restored.";
  }
} catch {
  status.textContent = "Automatic restoration was unavailable. You can import a save file.";
}
seed.value = String(state.seed);

function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

function persist(): void {
  try {
    localStorage.setItem(saveKey, serializeGame(state));
  } catch {
    status.textContent = "Automatic saving is unavailable in this browser. Use Export save.";
  }
}

function schedule(title: string, detail: string, callback: () => void): void {
  element("confirm-title").textContent = title;
  element("confirm-detail").textContent = detail;
  confirmed = callback;
  dialog.returnValue = "";
  dialog.showModal();
}

dialog.addEventListener("close", () => {
  const callback = confirmed;
  confirmed = undefined;
  if (dialog.returnValue === "advance") callback?.();
});

function submit(action: Action): void {
  const preview = previewAction(state, action);
  if (preview.reason) return;
  const apply = () => {
    const previousReport = state.report;
    state = performAction(state, action);
    persist();
    update();
    if (previousReport !== state.report) {
      element(state.outcome ? "outcome" : "season-report").scrollIntoView({ block: "nearest" });
    }
  };
  if (action.type === "end" || preview.work === state.workPoints) {
    const title = state.season === "winter" && state.year === 2 ? "Finish the scenario?" : "Advance to the next season?";
    schedule(title, preview.effect, apply);
  } else {
    apply();
  }
}

function actionRow(label: string, action: Action): HTMLElement {
  const preview = previewAction(state, action);
  const container = document.createElement("div");
  container.className = "action-row";
  const button = document.createElement("button");
  button.type = "button";
  button.disabled = Boolean(preview.reason);
  const costs = [`${preview.work} work`];
  if (preview.wood) costs.push(`${preview.wood} wood`);
  if (!preview.reason && preview.work === state.workPoints) costs.push("ends season");
  button.textContent = `${label} · ${costs.join(" · ")}`;
  button.addEventListener("click", () => submit(action));
  const effect = document.createElement("small");
  effect.textContent = preview.reason ?? preview.effect;
  container.append(button, effect);
  return container;
}

function paragraph(text: string): HTMLParagraphElement {
  const p = document.createElement("p");
  p.textContent = text;
  return p;
}

function drawReport(): void {
  const reportElement = element("season-report");
  const report = state.report;
  reportElement.hidden = !report;
  if (!report) return;

  const title = document.createElement("h2");
  title.textContent = `${capitalize(report.season)} · Year ${report.year} summary`;
  const summary = paragraph(
    `Harvest +${report.harvest} food · Storage loss −${report.storageLoss} · Food used ${report.foodUsed}/${report.foodNeeded} · Fuel used ${report.woodUsed}/${report.woodNeeded} · New households +${report.arrivals}`,
  );
  reportElement.replaceChildren(title, summary);

  if (!state.events.length) return;
  const grid = document.createElement("div");
  grid.className = "event-grid";
  for (const favorable of [true, false]) {
    const list = document.createElement("section");
    const heading = document.createElement("h3");
    heading.textContent = favorable ? "Favorable events" : "Adverse events";
    list.append(heading);
    for (const event of state.events) {
      const card = EVENTS.find(item => item.id === event.id)!;
      if (card.favorable !== favorable) continue;
      const changes = [event.food && `${event.food > 0 ? "+" : ""}${event.food} food`, event.wood && `${event.wood > 0 ? "+" : ""}${event.wood} wood`].filter(Boolean);
      list.append(paragraph(`${card.name} · ${changes.join(", ") || "No change to supplies"}${event.responded ? " · Responded" : ""}`));
      if (event.pending) list.append(actionRow(card.response!.label, { type: "respond", id: event.id }));
    }
    grid.append(list);
  }
  reportElement.append(grid);
}

function drawOutcome(): void {
  const target = element("outcome");
  target.hidden = !state.outcome;
  if (!state.outcome) return;
  const title = document.createElement("h2");
  title.textContent = state.outcome === "success" ? "A self-sufficient village" : "The village goal was missed";
  const winters = state.winterShortages === 1 ? "winter" : "winters";
  const shortages = state.winterShortages ? ` Shortages affected ${state.winterShortages} ${winters}.` : " Both winters were supplied.";
  target.replaceChildren(title, paragraph(`After two winters: ${state.households}/${VILLAGE_GOAL.households} households, ${state.food}/${VILLAGE_GOAL.food} food, and ${state.wood}/${VILLAGE_GOAL.wood} wood.${shortages}`));
}

function drawTile(): void {
  const tile = state.valley.tiles[selected];
  const building = state.buildings[selected];
  element("tile-title").textContent = tile.road ? "Road" : capitalize(tile.terrain);
  const occupancy = building ? BUILDINGS[building.type].name : "Unoccupied";
  const riverside = borders(state.valley.tiles, selected, "river") ? " · Riverside" : "";
  element("tile-details").textContent = `Tile ${selected + 1} · ${occupancy}${riverside}`;
  const actions = element("actions");
  if (tile.terrain === "forest") {
    actions.replaceChildren(actionRow("Gather wood", { type: "gather", tile: selected }));
  } else if (tile.terrain === "meadow" && !tile.road && !building) {
    actions.replaceChildren(...(Object.keys(BUILDINGS) as BuildingType[]).map(type =>
      actionRow(BUILDINGS[type].name, { type: "build", tile: selected, building: type })));
  } else {
    actions.replaceChildren();
  }
}

function select(id: number): void {
  selected = id;
  drawTile();
  view?.show(state, selected);
}

function update(): void {
  element("season").textContent = `${capitalize(state.season)} · Year ${state.year}`;
  element("work-points").textContent = String(state.workPoints);
  element("food").textContent = String(state.food);
  element("wood").textContent = String(state.wood);
  element("households").textContent = String(state.households);
  drawTile();
  drawReport();
  drawOutcome();
  element<HTMLButtonElement>("end-season").disabled = Boolean(state.outcome);
  view?.show(state, selected);
}

element("objective").textContent = `Supply both winters and finish with at least ${VILLAGE_GOAL.households} households, ${VILLAGE_GOAL.food} food, and ${VILLAGE_GOAL.wood} wood.`;
element("end-season").addEventListener("click", () => submit({ type: "end" }));
element("center").addEventListener("click", () => view?.center());
element("zoom-in").addEventListener("click", () => view?.scaleZoom(0.8));
element("zoom-out").addEventListener("click", () => view?.scaleZoom(1.25));
canvas.addEventListener("keydown", event => {
  const direction = { ArrowRight: 0, ArrowDown: 1, ArrowLeft: 3, ArrowUp: 4 }[event.key];
  if (direction === undefined) return;
  event.preventDefault();
  const tile = state.valley.tiles[selected];
  const [dq, dr] = DIRECTIONS[direction];
  const next = indexAt(tile.q + dq, tile.r + dr);
  if (next !== undefined) select(next);
});

element("randomize").addEventListener("click", () => { seed.value = String(randomSeed()); });
element<HTMLFormElement>("new-valley").addEventListener("submit", event => {
  event.preventDefault();
  const nextSeed = seed.valueAsNumber;
  schedule("Start a new valley?", "This replaces the current settlement. Export your save first if you want to keep it.", () => {
    state = createInitialGameState(nextSeed);
    selected = state.valley.start;
    status.textContent = "New valley started.";
    persist();
    update();
  });
});

element("export-save").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([serializeGame(state)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `obzory-${state.seed}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status.textContent = "Save exported.";
});

file.addEventListener("change", async () => {
  const selectedFile = file.files?.[0];
  file.value = "";
  if (!selectedFile) return;
  try {
    if (selectedFile.size > 200_000) throw new Error("This file is not a supported Obzory save.");
    const restored = deserializeGame(await selectedFile.text());
    state = restored;
    selected = state.valley.start;
    seed.value = String(state.seed);
    status.textContent = "Save loaded.";
    persist();
    update();
  } catch {
    status.textContent = "This file is not a supported Obzory save. Your settlement is unchanged.";
  }
});

function showPreview(available: boolean): void {
  canvas.hidden = !available;
  previewError.hidden = available;
  element("loading").hidden = true;
}

canvas.addEventListener("webglcontextlost", () => showPreview(false));
canvas.addEventListener("webglcontextrestored", () => showPreview(true));
update();
try {
  view = await mountPreview(canvas, select);
  showPreview(true);
  view.show(state, selected);
} catch (error) {
  showPreview(false);
  console.error("Could not start the 3D map.", error);
}
