import { BUILDINGS, VILLAGE_GOAL, createInitialGameState, performAction, previewAction, type Action, type BuildingType } from "./game.ts";
import { EVENTS } from "./events.ts";
import { DIRECTIONS, borders, indexAt } from "./map.ts";
import { buildingLocations } from "./placement.ts";
import { mountPreview } from "./preview.ts";
import { deserializeGame, serializeGame } from "./save.ts";
import "./style.css";

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function paragraph(text: string): HTMLParagraphElement {
  const p = document.createElement("p");
  p.textContent = text;
  return p;
}

const saveKey = "obzory-historical-v1";
const canvas = element<HTMLCanvasElement>("preview-canvas");
const previewError = element("preview-error");
const dialog = element<HTMLDialogElement>("confirm");
const reportDialog = element<HTMLDialogElement>("report-dialog");
const menuDialog = element<HTMLDialogElement>("menu-dialog");
const seed = element<HTMLInputElement>("seed");
const file = element<HTMLInputElement>("import-save");
const status = element("save-status");
const noCandidates: readonly number[] = [];
let state = createInitialGameState(randomSeed());
let selected = state.valley.start;
let panel: "build" | "tile" | null = null;
let placement: { building: BuildingType; eligible: number[] } | null = null;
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

function schedule(title: string, detail: string, label: string, callback: () => void): void {
  element("confirm-title").textContent = title;
  element("confirm-detail").textContent = detail;
  element("confirm-action").textContent = label;
  confirmed = callback;
  dialog.returnValue = "";
  dialog.showModal();
}

dialog.addEventListener("submit", event => {
  event.preventDefault();
  const submitter = (event as SubmitEvent).submitter;
  const callback = confirmed;
  confirmed = undefined;
  dialog.close();
  if (submitter instanceof HTMLButtonElement && submitter.value === "confirm") callback?.();
});
dialog.addEventListener("cancel", () => { confirmed = undefined; });

function openReport(): void {
  if (!state.report) return;
  if (!reportDialog.open) reportDialog.showModal();
  reportDialog.scrollTop = 0;
  element("report-title").focus();
}

function costLabel(work: number, wood: number): string {
  return wood ? `${work} work · ${wood} wood` : `${work} work`;
}

function submit(action: Action): void {
  const preview = previewAction(state, action);
  if (preview.reason) return;

  const transition = action.type === "end" || preview.work === state.workPoints;
  const apply = () => {
    const next = performAction(state, action);
    if (next === state) return;
    state = next;
    if (action.type === "build" || transition) placement = null;
    if (action.type === "build") panel = "tile";
    persist();
    update();
    if (transition) openReport();
    else if (action.type === "respond") element("report-title").focus({ preventScroll: true });
    else if (action.type === "build") canvas.focus();
  };

  if (transition) {
    const final = state.season === "winter" && state.year === 2;
    const title = final ? "Finish the scenario?" : "Advance to the next season?";
    const cost = action.type === "end" ? "" : `This action spends your last ${costLabel(preview.work, preview.wood)}. `;
    const label = action.type === "end" ? (final ? "Finish scenario" : "End season") : "Confirm action";
    schedule(title, cost + preview.effect, label, apply);
  } else {
    apply();
  }
}

function actionRow(label: string, cost: string, detail: string, run: () => void, unavailable?: string): HTMLElement {
  const row = document.createElement("div");
  row.className = "action-row";
  const button = document.createElement("button");
  button.type = "button";
  button.disabled = Boolean(unavailable);
  button.textContent = `${label} · ${cost}`;
  button.addEventListener("click", run);
  const effect = document.createElement("small");
  effect.textContent = unavailable ?? detail;
  row.append(button, effect);
  return row;
}

function gameActionRow(label: string, action: Action): HTMLElement {
  const preview = previewAction(state, action);
  const advance = !preview.reason && preview.work === state.workPoints;
  const cost = costLabel(preview.work, preview.wood) + (advance ? " · ends season" : "");
  return actionRow(label, cost, preview.effect, () => submit(action), preview.reason);
}

function drawReport(): void {
  const target = element("season-report");
  const report = state.report;
  if (!report) {
    target.replaceChildren();
    return;
  }
  element("report-title").textContent = `${capitalize(report.season)} · Year ${report.year} summary`;
  target.replaceChildren(paragraph(
    `Harvest +${report.harvest} food · Storage loss −${report.storageLoss} · Food used ${report.foodUsed}/${report.foodNeeded} · Fuel used ${report.woodUsed}/${report.woodNeeded} · New households +${report.arrivals}`,
  ));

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
      if (event.pending) list.append(gameActionRow(card.response!.label, { type: "respond", id: event.id }));
    }
    grid.append(list);
  }
  target.append(grid);
}

function drawOutcome(): void {
  const target = element("outcome");
  target.hidden = !state.outcome;
  if (!state.outcome) return;
  const title = document.createElement("h3");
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
  actions.replaceChildren();
  if (tile.terrain === "forest") {
    actions.append(gameActionRow("Gather wood", { type: "gather", tile: selected }));
  } else if (tile.terrain === "meadow" && !tile.road && !building && !state.outcome) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Choose a building";
    button.addEventListener("click", () => showPanel("build"));
    actions.append(button);
  }
}

function drawCatalogue(): void {
  const catalogue = element("build-catalogue");
  catalogue.replaceChildren();
  for (const building of Object.keys(BUILDINGS) as BuildingType[]) {
    const spec = BUILDINGS[building];
    const { ids, reason } = buildingLocations(state, building);
    const advance = !reason && spec.work === state.workPoints ? " · ends season" : "";
    const choose = () => {
      placement = { building, eligible: ids };
      showPanel(null);
      element("placement-hint").textContent = "Choose a highlighted hex.";
      canvas.focus();
    };
    catalogue.append(actionRow(spec.name, costLabel(spec.work, spec.wood) + advance, spec.description, choose, reason));
  }
}

function drawMap(): void {
  view?.show(state, selected, placement?.eligible ?? noCandidates);
}

function drawPanels(): void {
  element("tile-panel").hidden = panel !== "tile";
  element("build-panel").hidden = panel !== "build";
  element("inspect").setAttribute("aria-expanded", String(panel === "tile"));
  element("build").setAttribute("aria-expanded", String(panel === "build"));
  element("placement").hidden = !placement;
  if (placement) {
    const spec = BUILDINGS[placement.building];
    const advance = spec.work === state.workPoints ? " · ends season" : "";
    element("placement-name").textContent = `${spec.name} · ${costLabel(spec.work, spec.wood)}${advance}`;
  }
  if (panel === "tile") drawTile();
  if (panel === "build") drawCatalogue();
  drawMap();
}

function showPanel(next: typeof panel): void {
  if (next) placement = null;
  panel = next;
  drawPanels();
  if (next === "build") element("build-title").focus();
}

function targetTile(id: number, place: boolean): void {
  selected = id;
  if (!placement) {
    showPanel("tile");
    return;
  }

  const action: Action = { type: "build", tile: id, building: placement.building };
  const { reason } = previewAction(state, action);
  if (place && !reason) {
    submit(action);
    return;
  }
  element("placement-hint").textContent = reason ?? "Press Enter to place here, or tap a highlighted hex.";
  drawMap();
}

function cancelPlacement(): void {
  placement = null;
  drawPanels();
  element("build").focus();
}

function update(): void {
  element("season").textContent = `${capitalize(state.season)} · Year ${state.year}`;
  element("work-points").textContent = String(state.workPoints);
  element("food").textContent = String(state.food);
  element("wood").textContent = String(state.wood);
  element("households").textContent = String(state.households);
  drawPanels();
  drawReport();
  drawOutcome();
  element("open-report").hidden = !state.report;
  element<HTMLButtonElement>("end-season").disabled = Boolean(state.outcome);
  element<HTMLButtonElement>("build").disabled = Boolean(state.outcome);
}

element("objective").textContent = `Supply both winters and finish with ${VILLAGE_GOAL.households}+ households, ${VILLAGE_GOAL.food}+ food, and ${VILLAGE_GOAL.wood}+ wood.`;
element("end-season").addEventListener("click", () => submit({ type: "end" }));
element("build").addEventListener("click", () => showPanel(panel === "build" ? null : "build"));
element("inspect").addEventListener("click", () => showPanel(panel === "tile" ? null : "tile"));
element("close-build").addEventListener("click", () => { showPanel(null); element("build").focus(); });
element("close-tile").addEventListener("click", () => { showPanel(null); element("inspect").focus(); });
element("cancel-placement").addEventListener("click", cancelPlacement);
element("game-menu").addEventListener("click", () => menuDialog.showModal());
element("open-report").addEventListener("click", openReport);
element("center").addEventListener("click", () => view?.center());
element("zoom-in").addEventListener("click", () => view?.scaleZoom(0.8));
element("zoom-out").addEventListener("click", () => view?.scaleZoom(1.25));

document.addEventListener("keydown", event => {
  if (event.key !== "Escape" || dialog.open || menuDialog.open || reportDialog.open) return;
  if (placement) cancelPlacement();
  else if (panel) {
    const control = panel === "build" ? "build" : "inspect";
    showPanel(null);
    element(control).focus();
  }
});

canvas.addEventListener("keydown", event => {
  if (placement && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    targetTile(selected, true);
    return;
  }
  const direction = { ArrowRight: 0, ArrowDown: 1, ArrowLeft: 3, ArrowUp: 4 }[event.key];
  if (direction === undefined) return;
  event.preventDefault();
  const tile = state.valley.tiles[selected];
  const [dq, dr] = DIRECTIONS[direction];
  const next = indexAt(tile.q + dq, tile.r + dr);
  if (next !== undefined) {
    targetTile(next, false);
    view?.revealTile(next);
  }
});

function loadState(next: typeof state): void {
  state = next;
  selected = state.valley.start;
  seed.value = String(state.seed);
  panel = null;
  placement = null;
  persist();
  update();
}

element("randomize").addEventListener("click", () => { seed.value = String(randomSeed()); });
element<HTMLFormElement>("new-valley").addEventListener("submit", event => {
  event.preventDefault();
  const nextSeed = seed.valueAsNumber;
  schedule("Start a new valley?", "This replaces the current settlement. Export your save first if you want to keep it.", "Start new valley", () => {
    status.textContent = "New valley started.";
    loadState(createInitialGameState(nextSeed));
    menuDialog.close();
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

element("choose-save").addEventListener("click", () => file.click());
file.addEventListener("change", async () => {
  const selectedFile = file.files?.[0];
  file.value = "";
  if (!selectedFile) return;

  let restored: typeof state;
  try {
    if (selectedFile.size > 200_000) throw new Error("This file is not a supported Obzory save.");
    restored = deserializeGame(await selectedFile.text());
  } catch {
    status.textContent = "This file is not a supported Obzory save. Your settlement is unchanged.";
    return;
  }
  status.textContent = "Save loaded.";
  loadState(restored);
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
  view = await mountPreview(canvas, id => targetTile(id, true));
  showPreview(true);
  drawMap();
} catch (error) {
  showPreview(false);
  console.error("Could not start the 3D map.", error);
}
